//! The launcher in the notification area, on Windows, as Quiver Launcher 3 had
//! it: with "Close to tray" on, closing the window hides it there, so the
//! launcher keeps running and updating apps; its icon opens it again or quits.
//! "Start with Windows" starts the launcher's window normally as the player
//! signs in (the `--tray` flag remains supported if passed explicitly).
//! Starting the launcher again, from its shortcut or the Start menu, opens the
//! one already running (lib.rs).
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, WebviewWindow, WindowEvent};

/// Optional argument to start the launcher hidden in the tray, not on screen.
pub const ARG: &str = "--tray";
const ID: &str = "main";
/// Where Windows keeps the programs it starts as the player signs in.
const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_VALUE: &str = "Quiver Launcher";

#[derive(Default)]
pub struct Tray {
    /// Closing the window hides it in the tray (the "closeToTray" setting).
    close_to_tray: AtomicBool,
    /// Started in the tray: its icon stays for this run, the one way back to the window.
    started_there: AtomicBool,
    /// The menu's words, in the player's language once the page says them (set).
    labels: Mutex<Labels>,
    /// What the window does as it first shows, after starting in the tray: done unseen, either would show it.
    on_show: Mutex<Option<OnShow>>,
}

struct Labels {
    open: String,
    quit: String,
}

impl Default for Labels {
    fn default() -> Self {
        Self { open: "Open Quiver Launcher".into(), quit: "Quit".into() }
    }
}

/// The window's place as the player left it: maximized, or full screen (with the title bar setting it needs).
pub struct OnShow {
    pub maximize: bool,
    pub fullscreen: Option<bool>,
}

impl Tray {
    pub fn new(close_to_tray: bool, started_there: bool) -> Self {
        Self { close_to_tray: close_to_tray.into(), started_there: started_there.into(), ..Default::default() }
    }

    pub fn wait_to_show(&self, on_show: OnShow) {
        *self.on_show.lock().unwrap_or_else(|e| e.into_inner()) = Some(on_show);
    }

    fn wanted(&self) -> bool {
        self.close_to_tray.load(Ordering::Relaxed) || self.started_there.load(Ordering::Relaxed)
    }
}

/// The tray's icon, made or taken away as it's wanted.
pub fn refresh(app: &AppHandle) -> tauri::Result<()> {
    let tray = app.state::<Tray>();
    if !tray.wanted() {
        app.remove_tray_by_id(ID);
        return Ok(());
    }
    let labels = tray.labels.lock().unwrap_or_else(|e| e.into_inner());
    let open = MenuItem::with_id(app, "open", &labels.open, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", &labels.quit, true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    if let Some(icon) = app.tray_by_id(ID) {
        return icon.set_menu(Some(menu));
    }
    let mut builder = TrayIconBuilder::with_id(ID)
        .tooltip("Quiver Launcher")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => open_window(app),
            "quit" => {
                if let (Some(window), Some(data)) = (app.get_webview_window("main"), app.try_state::<crate::Data>()) {
                    crate::window_state::flush(&window, &data.0);
                }
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|icon, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                open_window(icon.app_handle());
            }
        });
    // The logo on its own, filling the space as the notification area's other icons do: the app icon's dark square
    // would leave it small there, and dark on a dark taskbar.
    builder = builder.icon(tauri::include_image!("icons/tray.png"));
    builder.build(app)?;
    Ok(())
}

/// The window, on screen and in front, as the player left it.
pub fn open_window(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else { return };
    let _ = window.show();
    let _ = window.unminimize();
    // Its screen may have been turned off or unplugged since it was last seen.
    crate::window_state::bring_on_screen(&window);
    if let Some(OnShow { maximize, fullscreen }) = app.state::<Tray>().on_show.lock().unwrap_or_else(|e| e.into_inner()).take() {
        if let Some(title_bar) = fullscreen {
            let _ = crate::fullscreen(&window, true, title_bar);
        } else if maximize {
            let _ = window.maximize();
        }
    }
    let _ = window.set_focus();
}

/// Closing the window hides it in the tray while Close to tray is on. Shutting Windows down still ends the launcher.
pub fn watch(window: &WebviewWindow) {
    let w = window.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            if w.state::<Tray>().close_to_tray.load(Ordering::Relaxed) {
                api.prevent_close();
                let _ = w.hide();
            }
        }
    });
}

/// Close to tray turned on or off, and the menu's words in the player's language.
pub fn set(app: &AppHandle, close_to_tray: bool, open: String, quit: String) -> tauri::Result<()> {
    let tray = app.state::<Tray>();
    tray.close_to_tray.store(close_to_tray, Ordering::Relaxed);
    *tray.labels.lock().unwrap_or_else(|e| e.into_inner()) = Labels { open, quit };
    refresh(app)
}

/// This copy of the launcher, in quotes: what Windows runs as the player signs in.
fn command_for(exe: &Path) -> String {
    format!("\"{}\"", exe.display())
}

/// The older startup entry format that opened the launcher hidden in the tray.
fn legacy_tray_command_for(exe: &Path) -> String {
    format!("\"{}\" {ARG}", exe.display())
}

fn matches_run_value(value: &str, exe: &Path) -> bool {
    let trimmed = value.trim();
    trimmed.eq_ignore_ascii_case(&command_for(exe)) || trimmed.eq_ignore_ascii_case(&legacy_tray_command_for(exe))
}

fn is_legacy_tray_run_value(value: &str, exe: &Path) -> bool {
    value.trim().eq_ignore_ascii_case(&legacy_tray_command_for(exe))
}

/// Upgrades an older `"<exe>" --tray` Run entry for this exact copy to `"<exe>"` so Windows startup opens the window.
/// Never runs in debug builds: a dev build opens a console window and expects the Vite dev server.
pub fn migrate_legacy_run_entry() {
    if cfg!(debug_assertions) {
        return;
    }
    let Ok(exe) = std::env::current_exe() else { return };
    let Ok(run) = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER).open_subkey_with_flags(RUN_KEY, winreg::enums::KEY_READ | winreg::enums::KEY_WRITE)
    else {
        return;
    };
    if let Ok(value) = run.get_value::<String, _>(RUN_VALUE) {
        if is_legacy_tray_run_value(&value, &exe) {
            let _ = run.set_value(RUN_VALUE, &command_for(&exe));
        }
    }
}

/// Whether Windows starts this copy of the launcher as the player signs in (another copy's entry doesn't count).
pub fn starts_with_windows() -> bool {
    let run = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER).open_subkey(RUN_KEY);
    let value = run.and_then(|key| key.get_value::<String, _>(RUN_VALUE));
    matches!((value, std::env::current_exe()), (Ok(value), Ok(exe)) if matches_run_value(&value, &exe))
}

pub fn set_start_with_windows(on: bool) -> Result<(), String> {
    if on && cfg!(debug_assertions) {
        return Err("Start with Windows isn't available in development builds.".into());
    }
    let (run, _) = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER).create_subkey(RUN_KEY).map_err(|e| e.to_string())?;
    if on {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        return run.set_value(RUN_VALUE, &command_for(&exe)).map_err(|e| e.to_string());
    }
    // Only this copy's: turning it off in a portable copy leaves the installed one's.
    if starts_with_windows() {
        run.delete_value(RUN_VALUE).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn startup_command_opens_window_without_tray_flag() {
        let exe = PathBuf::from(r"C:\Users\Player\AppData\Local\Quiver Launcher\quiver-launcher.exe");
        assert_eq!(command_for(&exe), r#""C:\Users\Player\AppData\Local\Quiver Launcher\quiver-launcher.exe""#);
    }

    #[test]
    fn matches_current_and_legacy_tray_run_values_for_same_exe_only() {
        let exe = PathBuf::from(r"C:\Users\Player\AppData\Local\Quiver Launcher\quiver-launcher.exe");
        let other = PathBuf::from(r"D:\Portable\Quiver\quiver-launcher.exe");

        assert!(matches_run_value(&command_for(&exe), &exe));
        assert!(matches_run_value(&command_for(&exe).to_ascii_lowercase(), &exe));
        assert!(matches_run_value(&legacy_tray_command_for(&exe), &exe));
        assert!(matches_run_value(&format!("  {}  ", legacy_tray_command_for(&exe).to_ascii_uppercase()), &exe));
        assert!(!matches_run_value(&command_for(&other), &exe));
        assert!(!matches_run_value(&legacy_tray_command_for(&other), &exe));
    }

    #[test]
    fn detects_only_legacy_tray_entry_for_migration() {
        let exe = PathBuf::from(r"C:\Users\Player\AppData\Local\Quiver Launcher\quiver-launcher.exe");
        let other = PathBuf::from(r"D:\Portable\Quiver\quiver-launcher.exe");

        assert!(is_legacy_tray_run_value(&legacy_tray_command_for(&exe), &exe));
        assert!(is_legacy_tray_run_value(&legacy_tray_command_for(&exe).to_ascii_lowercase(), &exe));
        assert!(!is_legacy_tray_run_value(&command_for(&exe), &exe));
        assert!(!is_legacy_tray_run_value(&legacy_tray_command_for(&other), &exe));
    }

    #[test]
    fn refuses_enabling_start_with_windows_in_debug_builds() {
        if cfg!(debug_assertions) {
            assert!(set_start_with_windows(true).is_err());
        }
    }
}
