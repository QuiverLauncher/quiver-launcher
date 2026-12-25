//! Windows: a game's window in front of Quiver. Windows lets a new window come in front only soon after a key or click
//! in the window in front, and only for what that program started, so a game started from a controller, or through
//! a script or a launcher of its own, often opened behind Quiver (TV mode's full screen hiding it). While Quiver is
//! still in front, it gives the front to the game's window — attaching thread input and, if Windows's foreground lock
//! still blocks it after a controller launch, unlocking with a one-shot simulated Alt press (as `tao`'s `set_focus`
//! does) — until the game has kept it a moment, or the player went to another program, or the game never showed one.
use std::collections::HashSet;
use std::path::PathBuf;
use std::time::{Duration, Instant};
use sysinfo::{Pid, System};
use windows_sys::Win32::Foundation::{HWND, LPARAM, RECT};
use windows_sys::Win32::System::Threading::{AttachThreadInput, GetCurrentThreadId};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, IsWindowEnabled, MapVirtualKeyW, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP,
    MAPVK_VK_TO_VSC, VK_LMENU, VK_MENU,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    AllowSetForegroundWindow, BringWindowToTop, EnumWindows, GetClassNameW, GetForegroundWindow, GetWindow, GetWindowLongPtrW, GetWindowRect,
    GetWindowThreadProcessId, IsIconic, IsWindowVisible, SetForegroundWindow, SetWindowPos, ShowWindow, ASFW_ANY, GWL_EXSTYLE, GW_OWNER, HWND_TOP, SWP_NOMOVE,
    SWP_NOSIZE, SWP_SHOWWINDOW, SW_RESTORE, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
};

/// How long a game has to show its window (shaders compiling, a launcher's own window first).
const WAIT: Duration = Duration::from_secs(30);
/// How long the game keeps the front before it's left to it.
const KEPT: Duration = Duration::from_secs(3);
const POLL: Duration = Duration::from_millis(200);

fn process_of(window: HWND) -> u32 {
    let mut process = 0;
    // SAFETY: a window handle (any, even a closed one) and a place for the answer.
    unsafe { GetWindowThreadProcessId(window, &mut process) };
    process
}

fn thread_of(window: HWND) -> u32 {
    // SAFETY: a window handle (any, even a closed one).
    unsafe { GetWindowThreadProcessId(window, std::ptr::null_mut()) }
}

/// A console or Windows Terminal window (a script's): not the game's own.
fn console(window: HWND) -> bool {
    let mut name = [0u16; 64];
    // SAFETY: the buffer's length is given.
    let n = unsafe { GetClassNameW(window, name.as_mut_ptr(), name.len() as i32) };
    let class = String::from_utf16_lossy(&name[..n.max(0) as usize]);
    class == "ConsoleWindowClass" || class == "CASCADIA_HOSTING_WINDOW_CLASS"
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Candidate<T> {
    handle: T,
    unowned: bool,
    area: i64,
    iconic: bool,
}

/// Picks the main window from candidate windows: skips zero-area non-minimized helper windows, prefers unowned top-level
/// windows over owned ones, and breaks ties by largest visible area so splash/dummy helper windows never win over the game.
fn pick_candidate<T: Copy>(candidates: impl IntoIterator<Item = Candidate<T>>) -> Option<T> {
    candidates.into_iter().filter(|c| c.iconic || c.area > 0).max_by_key(|c| (c.unowned, c.area)).map(|c| c.handle)
}

/// The main visible, activatable, non-console window belonging to one of `game`'s processes.
fn game_window(game: &[u32]) -> Option<HWND> {
    unsafe extern "system" fn each(window: HWND, found: LPARAM) -> windows_sys::core::BOOL {
        // SAFETY: `found` is the Vec below, for the length of EnumWindows.
        let found = unsafe { &mut *(found as *mut Vec<HWND>) };
        found.push(window);
        1
    }
    let mut all: Vec<HWND> = Vec::new();
    // SAFETY: the callback only pushes to `all`, which outlives the call.
    unsafe { EnumWindows(Some(each), &mut all as *mut Vec<HWND> as LPARAM) };
    let candidates = all.into_iter().filter_map(|w| {
        if !game.contains(&process_of(w)) || console(w) {
            return None;
        }
        // SAFETY: plain read-only queries on an HWND from EnumWindows.
        unsafe {
            if IsWindowVisible(w) == 0 || IsWindowEnabled(w) == 0 {
                return None;
            }
            let ex = GetWindowLongPtrW(w, GWL_EXSTYLE) as u32;
            if ex & (WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE) != 0 {
                return None;
            }
            let iconic = IsIconic(w) != 0;
            let mut rect: RECT = std::mem::zeroed();
            let area =
                if GetWindowRect(w, &mut rect) != 0 { i64::from((rect.right - rect.left).max(0)) * i64::from((rect.bottom - rect.top).max(0)) } else { 0 };
            let unowned = GetWindow(w, GW_OWNER).is_null();
            Some(Candidate { handle: w, unowned, area, iconic })
        }
    });
    pick_candidate(candidates)
}

/// Whether `pid` is Quiver itself or one of its child processes (such as WebView2's `msedgewebview2.exe`).
fn is_launcher_process(system: &System, pid: u32, me: u32) -> bool {
    if pid == me {
        return true;
    }
    let mut cur = Pid::from_u32(pid);
    for _ in 0..16 {
        let Some(parent) = system.process(cur).and_then(|p| p.parent()) else {
            return false;
        };
        if parent.as_u32() == me {
            return true;
        }
        cur = parent;
    }
    false
}

/// Sends a paired Alt key press+release to clear Windows's foreground lock when no keyboard/mouse input occurred
/// (the same fallback `tao::platform_impl::windows::window::force_window_active` uses). Skipped if Alt is held.
unsafe fn unlock_foreground() {
    // SAFETY: read-only async key state check.
    if unsafe { GetAsyncKeyState(VK_MENU as i32) } < 0 {
        return;
    }
    // SAFETY: pure scancode lookup.
    let alt_sc = unsafe { MapVirtualKeyW(u32::from(VK_MENU), MAPVK_VK_TO_VSC) } as u16;
    let inputs = [
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VK_LMENU, wScan: alt_sc, dwFlags: KEYEVENTF_EXTENDEDKEY, time: 0, dwExtraInfo: 0 } },
        },
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VK_LMENU, wScan: alt_sc, dwFlags: KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP, time: 0, dwExtraInfo: 0 } },
        },
    ];
    // SAFETY: valid array of two INPUT structs with exact element size.
    unsafe { SendInput(inputs.len() as u32, inputs.as_ptr(), std::mem::size_of::<INPUT>() as i32) };
}

/// Brings `window` in front of `front` (Quiver). Returns whether `window` is now the foreground window.
fn activate(window: HWND, front: HWND, try_unlock: bool) -> bool {
    let target_pid = process_of(window);
    // SAFETY: `window` and `front` are valid HWNDs from EnumWindows / GetForegroundWindow.
    unsafe {
        if IsIconic(window) != 0 {
            ShowWindow(window, SW_RESTORE);
        }
        if target_pid != 0 {
            AllowSetForegroundWindow(target_pid);
        }
        AllowSetForegroundWindow(ASFW_ANY);
        SetForegroundWindow(window);
        if GetForegroundWindow() == window {
            return true;
        }
        // Background threads (and fullscreen windows after controller-only input) often need thread-input attachment
        // with the foreground window's GUI thread plus an explicit z-order raise.
        let me_tid = GetCurrentThreadId();
        let front_tid = thread_of(front);
        let target_tid = thread_of(window);
        let attached_front = front_tid != 0 && front_tid != me_tid && AttachThreadInput(me_tid, front_tid, 1) != 0;
        let attached_target = target_tid != 0 && target_tid != me_tid && target_tid != front_tid && AttachThreadInput(me_tid, target_tid, 1) != 0;
        BringWindowToTop(window);
        SetWindowPos(window, HWND_TOP, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
        SetForegroundWindow(window);
        if attached_target {
            AttachThreadInput(me_tid, target_tid, 0);
        }
        if attached_front {
            AttachThreadInput(me_tid, front_tid, 0);
        }
        if GetForegroundWindow() == window {
            return true;
        }
        if try_unlock {
            unlock_foreground();
            if target_pid != 0 {
                AllowSetForegroundWindow(target_pid);
            }
            BringWindowToTop(window);
            SetWindowPos(window, HWND_TOP, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
            SetForegroundWindow(window);
            return GetForegroundWindow() == window;
        }
    }
    false
}

/// Gives the game's window the front while Quiver has it; see the module's comment.
pub fn bring_forward(session: u64, root: Option<u32>, dir: Option<PathBuf>, since: u64) {
    if root.is_none() && dir.is_none() {
        return;
    }
    let me = std::process::id();
    let started = Instant::now();
    let mut kept: Option<Instant> = None;
    let mut unlocked: HashSet<isize> = HashSet::new();
    let mut system = System::new();
    while started.elapsed() < WAIT {
        std::thread::sleep(POLL);
        if !crate::session::is_current(session) {
            return;
        }
        let game: Vec<u32> = crate::session::game_processes(&mut system, root.map(Pid::from_u32), dir.as_deref(), since).iter().map(|p| p.as_u32()).collect();
        // SAFETY: no arguments.
        let front = unsafe { GetForegroundWindow() };
        // Transient null foreground during a window switch: wait for the next poll instead of aborting.
        if front.is_null() {
            kept = None;
            continue;
        }
        let owner = process_of(front);
        if game.contains(&owner) && !console(front) {
            if kept.get_or_insert_with(Instant::now).elapsed() >= KEPT {
                return;
            }
            continue;
        }
        kept = None;
        // Another program in front: the player went there.
        if !is_launcher_process(&system, owner, me) && !(game.contains(&owner) && console(front)) {
            return;
        }
        if let Some(window) = game_window(&game) {
            let try_unlock = unlocked.insert(window as isize);
            let _ = activate(window, front, try_unlock);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn this_tests_own_process_shows_no_window() {
        let me = std::process::id();
        assert!(game_window(&[me]).is_none());
    }

    #[test]
    fn picks_main_game_window_over_helpers_and_owned_splashes() {
        assert_eq!(
            pick_candidate([
                Candidate { handle: 1, unowned: true, area: 0, iconic: false },
                Candidate { handle: 2, unowned: false, area: 1920 * 1080, iconic: false },
                Candidate { handle: 3, unowned: true, area: 320 * 200, iconic: false },
                Candidate { handle: 4, unowned: true, area: 1280 * 720, iconic: false },
            ]),
            Some(4)
        );
        // Falls back to an owned window when the game's main window has a hidden owner.
        assert_eq!(
            pick_candidate([
                Candidate { handle: 10, unowned: true, area: 0, iconic: false },
                Candidate { handle: 11, unowned: false, area: 1280 * 720, iconic: false },
            ]),
            Some(11)
        );
        // Keeps a minimized window even with zero visible area so SW_RESTORE can raise it.
        assert_eq!(pick_candidate([Candidate { handle: 20, unowned: true, area: 0, iconic: true }]), Some(20));
    }

    #[test]
    fn recognizes_own_process_as_launcher() {
        let system = System::new();
        let me = std::process::id();
        assert!(is_launcher_process(&system, me, me));
        assert!(!is_launcher_process(&system, 0, me));
    }
}
