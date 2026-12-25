//! Asking the player for a file or a folder. On a desktop, the system's file
//! dialog. In TV mode or Steam's Game Mode, the page's own browser
//! (file-picker.tsx / TvFileBrowser.tsx) instead: a native OS file dialog can't
//! be operated cleanly with a controller and breaks fullscreen TV mode.
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::{Emitter, Manager};
use tauri_plugin_dialog::DialogExt;

/// What's asked for.
#[derive(Clone, Copy, PartialEq)]
pub enum Want {
    File,
    Folder,
}

/// The page's browser asked, waiting for its answer (`picked`).
#[derive(Default)]
pub struct Picks(Mutex<HashMap<u64, tokio::sync::oneshot::Sender<Option<PathBuf>>>>, AtomicU64);

/// Whether TV mode is currently open: while open, file and folder pickers use Quiver's in-app TV file browser.
static TV_MODE: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub fn tv_picker_mode(on: bool) {
    TV_MODE.store(on, Ordering::Relaxed);
}

/// What the page's browser is asked to show ("pick").
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Ask<'a> {
    id: u64,
    folder: bool,
    title: &'a str,
    dir: Option<String>,
    /// The files it may pick, by extension (lowercase, no dot); empty for any.
    extensions: &'a [&'a str],
}

/// Whether the page's browser asks: in TV mode, Steam's Game Mode, or with
/// `QUIVER_OWN_PICKER` set (end-to-end tests).
fn own() -> bool {
    TV_MODE.load(Ordering::Relaxed) || std::env::var_os("QUIVER_OWN_PICKER").is_some() || crate::keyboard::game_mode(|name| std::env::var(name).ok())
}

/// A file dialog, over the launcher's window on a computer (Android has no
/// windows to sit over).
fn file_dialog(app: &tauri::AppHandle, window: &tauri::WebviewWindow) -> tauri_plugin_dialog::FileDialogBuilder<crate::AppRuntime> {
    let dialog = app.dialog().file();
    #[cfg(desktop)]
    let dialog = dialog.set_parent(window);
    #[cfg(mobile)]
    let _ = window;
    dialog
}

/// `dir`, or the closest folder above it that exists (a moved game's folder, a configured file's folder).
fn nearest_folder(dir: &Path) -> Option<PathBuf> {
    dir.ancestors().filter(|d| !d.as_os_str().is_empty()).find(|d| d.is_dir()).map(Path::to_path_buf)
}

/// Asks for a file or a folder, opening in `dir` when it's one; files only
/// of `filter`'s extensions, when given. None when the player cancels.
pub async fn choose(
    app: &tauri::AppHandle,
    window: &tauri::WebviewWindow,
    want: Want,
    title: &str,
    dir: Option<&Path>,
    filter: Option<(&str, &[&str])>,
) -> Option<PathBuf> {
    // Never the dialog's own last-used folder: the nearest folder that exists, going up from `dir`.
    let dir = dir.and_then(nearest_folder);
    let dir = dir.as_deref();
    let (tx, rx) = tokio::sync::oneshot::channel::<Option<PathBuf>>();
    if own() {
        let picks = app.state::<Picks>();
        let id = picks.1.fetch_add(1, Ordering::Relaxed);
        picks.0.lock().unwrap_or_else(|e| e.into_inner()).insert(id, tx);
        let ask = Ask { id, folder: want == Want::Folder, title, dir: dir.map(|d| d.to_string_lossy().into()), extensions: filter.map_or(&[], |(_, e)| e) };
        if window.emit("pick", ask).is_err() {
            picks.0.lock().unwrap_or_else(|e| e.into_inner()).remove(&id);
            return None;
        }
        return rx.await.ok().flatten();
    }
    let mut dialog = file_dialog(app, window).set_title(title);
    if let Some(dir) = dir {
        dialog = dialog.set_directory(dir);
    }
    if let Some((name, extensions)) = filter {
        dialog = dialog.add_filter(name, extensions);
    }
    let send = move |path: Option<tauri_plugin_dialog::FilePath>| {
        let _ = tx.send(path.and_then(|p| p.into_path().ok()));
    };
    match want {
        Want::File => dialog.pick_file(send),
        // Android has no folder picker; with nothing sent, it reads as a cancel.
        #[cfg(desktop)]
        Want::Folder => dialog.pick_folder(send),
        #[cfg(mobile)]
        Want::Folder => drop(send),
    }
    rx.await.ok().flatten()
}

/// Asks for several files or several folders at once (files only of `filter`'s extensions, when given); none when the
/// player cancels. The page's own browser picks one.
pub async fn choose_many(app: &tauri::AppHandle, window: &tauri::WebviewWindow, want: Want, title: &str, filter: Option<(&str, &[&str])>) -> Vec<PathBuf> {
    if own() {
        return choose(app, window, want, title, None, filter).await.into_iter().collect();
    }
    let (tx, rx) = tokio::sync::oneshot::channel::<Vec<PathBuf>>();
    let mut dialog = file_dialog(app, window).set_title(title);
    if let Some((name, extensions)) = filter {
        dialog = dialog.add_filter(name, extensions);
    }
    let send = move |paths: Option<Vec<tauri_plugin_dialog::FilePath>>| {
        let _ = tx.send(paths.unwrap_or_default().into_iter().filter_map(|p| p.into_path().ok()).collect());
    };
    match want {
        Want::File => dialog.pick_files(send),
        #[cfg(desktop)]
        Want::Folder => dialog.pick_folders(send),
        #[cfg(mobile)]
        Want::Folder => drop(send),
    }
    rx.await.unwrap_or_default()
}

/// The page's browser's answer to "pick" `id`: the path chosen, or None for Cancel.
#[tauri::command]
pub fn picked(picks: tauri::State<Picks>, id: u64, path: Option<String>) {
    if let Some(tx) = picks.0.lock().unwrap_or_else(|e| e.into_inner()).remove(&id) {
        let _ = tx.send(path.map(PathBuf::from));
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    name: String,
    folder: bool,
    /// File size in bytes; omitted for folders.
    #[serde(skip_serializing_if = "Option::is_none")]
    size: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listing {
    path: String,
    parent: Option<String>,
    /// Folders first, then files, each by name; never hidden ones.
    entries: Vec<Entry>,
    /// Where to start looking: Quick access folders, drives with free space, and the Quiver apps folder.
    places: Vec<Place>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Place {
    name: String,
    path: String,
    /// Sidebar group: `"quick"`, `"drive"`, or `"library"`.
    kind: &'static str,
    /// Free bytes on the drive, when known.
    #[serde(skip_serializing_if = "Option::is_none")]
    free: Option<u64>,
}

/// What's in a folder, for the page's browser: `path`, or the home folder.
#[tauri::command]
pub fn browse(data: tauri::State<'_, crate::Data>, path: Option<String>) -> Result<Listing, String> {
    let apps = crate::apps_folder::current(&data.0);
    browse_in(path, Some(&apps))
}

fn browse_in(path: Option<String>, apps_dir: Option<&Path>) -> Result<Listing, String> {
    let home = dirs::home_dir();
    let path = path.map(PathBuf::from).filter(|p| p.is_dir()).or_else(|| home.clone()).ok_or("There's no folder to start in.")?;
    let read = std::fs::read_dir(&path).map_err(|e| format!("That folder can't be opened: {e}"))?;
    let mut entries: Vec<Entry> = read
        .flatten()
        .filter(|e| !e.file_name().to_string_lossy().starts_with('.'))
        .map(|e| {
            // A link to a folder is a folder to go into.
            let p = e.path();
            let folder = p.is_dir();
            let size = if folder { None } else { e.metadata().ok().filter(|m| m.is_file()).map(|m| m.len()) };
            Entry { name: e.file_name().to_string_lossy().into(), folder, size }
        })
        .take(5000)
        .collect();
    entries.sort_by(|a, b| b.folder.cmp(&a.folder).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(Listing {
        path: path.to_string_lossy().into(),
        parent: path.parent().map(|p| p.to_string_lossy().into()),
        entries,
        places: places(home.as_deref(), apps_dir),
    })
}

fn norm_key(path: &Path) -> String {
    let s = path.to_string_lossy();
    let trimmed = if cfg!(windows) && s.len() <= 3 && s.ends_with('\\') { s.as_ref() } else { s.trim_end_matches(['\\', '/']) };
    if cfg!(windows) {
        trimmed.to_lowercase()
    } else {
        trimmed.to_owned()
    }
}

fn places(home: Option<&Path>, apps_dir: Option<&Path>) -> Vec<Place> {
    let mut places = Vec::new();
    let mut seen = HashSet::new();
    let mut add = |name: String, path: PathBuf, kind: &'static str, free: Option<u64>| {
        if path.is_dir() && seen.insert(norm_key(&path)) {
            places.push(Place { name, path: path.to_string_lossy().into(), kind, free });
        }
    };
    // Quick access folders (prefer OS-resolved Desktop/Documents/Downloads so redirected Windows folders work).
    if let Some(p) = dirs::desktop_dir() {
        add("Desktop".into(), p, "quick", None);
    }
    if let Some(p) = dirs::document_dir() {
        add("Documents".into(), p, "quick", None);
    }
    if let Some(p) = dirs::download_dir() {
        add("Downloads".into(), p, "quick", None);
    }
    if let Some(home) = home {
        add("Home".into(), home.to_path_buf(), "quick", None);
        add("Games".into(), home.join("Games"), "quick", None);
    }
    // Drives / mounted volumes with free space.
    #[cfg(windows)]
    {
        use windows_sys::Win32::Storage::FileSystem::{GetDriveTypeW, GetLogicalDrives};
        const DRIVE_NO_ROOT_DIR: u32 = 1;
        // SAFETY: pure bitmask query with no arguments.
        let mask = unsafe { GetLogicalDrives() };
        for i in 0..26u32 {
            if mask & (1 << i) == 0 {
                continue;
            }
            let letter = (b'A' + i as u8) as char;
            let root = format!("{letter}:\\");
            let wide: Vec<u16> = root.encode_utf16().chain([0]).collect();
            // SAFETY: NUL-terminated UTF-16 root path.
            if unsafe { GetDriveTypeW(wide.as_ptr()) } == DRIVE_NO_ROOT_DIR {
                continue;
            }
            let path = PathBuf::from(&root);
            if path.is_dir() {
                let free = crate::apps_folder::free_space(&path);
                add(format!("Drive {letter}:"), path, "drive", free);
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        let root = PathBuf::from("/");
        add("Macintosh HD".into(), root.clone(), "drive", crate::apps_folder::free_space(&root));
        for drive in std::fs::read_dir("/Volumes").into_iter().flatten().flatten() {
            let path = drive.path();
            if path.is_dir() {
                let free = crate::apps_folder::free_space(&path);
                add(drive.file_name().to_string_lossy().into(), path, "drive", free);
            }
        }
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        // Drives plugged in, as SteamOS and other Linux desktops mount them: a Steam Deck's microSD card is one.
        let user = std::env::var("USER").unwrap_or_default();
        for root in [PathBuf::from("/run/media").join(&user), PathBuf::from("/run/media"), PathBuf::from("/media").join(&user)] {
            for drive in std::fs::read_dir(&root).into_iter().flatten().flatten() {
                let path = drive.path();
                if path.is_dir() && path.file_name().is_some_and(|n| *n != *user) {
                    let free = crate::apps_folder::free_space(&path);
                    add(drive.file_name().to_string_lossy().into(), path, "drive", free);
                }
            }
        }
        let root = PathBuf::from("/");
        add("Root".into(), root.clone(), "drive", crate::apps_folder::free_space(&root));
    }
    // Quiver's own apps folder.
    if let Some(apps) = apps_dir {
        if apps.is_dir() {
            let free = crate::apps_folder::free_space(apps);
            add("Quiver Library".into(), apps.to_path_buf(), "library", free);
        }
    }
    places
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_folders_then_files_by_name_without_hidden_ones() {
        let root = tempfile::tempdir().unwrap();
        for dir in ["b-folder", "A-folder", ".hidden"] {
            std::fs::create_dir(root.path().join(dir)).unwrap();
        }
        for file in ["c.txt", "B.sh", ".env"] {
            std::fs::write(root.path().join(file), "hello").unwrap();
        }
        let listing = browse_in(Some(root.path().to_string_lossy().into()), Some(root.path())).unwrap();
        let names: Vec<_> = listing.entries.iter().map(|e| (e.name.as_str(), e.folder, e.size)).collect();
        assert_eq!(names, [("A-folder", true, None), ("b-folder", true, None), ("B.sh", false, Some(5)), ("c.txt", false, Some(5))]);
        assert_eq!(listing.parent.as_deref().map(Path::new), root.path().parent());
        assert!(listing.places.iter().any(|p| p.kind == "library" && p.name == "Quiver Library"));
        #[cfg(windows)]
        assert!(listing.places.iter().any(|p| p.kind == "drive" && p.name.starts_with("Drive ")));
    }

    #[test]
    fn a_folder_that_isnt_there_starts_at_home() {
        let listing = browse_in(Some("/no/such/folder".into()), None);
        assert!(listing.is_ok() == dirs::home_dir().is_some());
    }
}
