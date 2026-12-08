//! Relative path support for portable copies (and hand-edited relative paths in config files).
//!
//! When Quiver Launcher runs in portable mode (`portable.txt` beside the executable, with its state in `<root>/data`),
//! paths saved to `apps-folder.json`, `installs.json`, and `settings.json` that live on the same drive/volume as
//! `<root>` are written as portable relative paths (`"."`, `"./..."`, `"../..."`) using `/` separators, and resolved
//! back to full absolute paths on read. That way plugging an external drive into another computer with a different
//! drive letter, or moving the whole portable pack to another folder, keeps every app, ROM copy, cache, and setting
//! working without re-locating anything.
//!
//! Fields that already use plain relative names for another base (`settings.consoleFolders` relative to `appsDir`,
//! `install.launch.*` relative to the app's own folder) only resolve paths with an explicit portable prefix (`"."`,
//! `"./"`, `"../"`, or a Windows drive-root path like `"/Apps"`), leaving plain names untouched.

use serde_json::Value;
use std::path::{Component, Path, PathBuf};

/// The portable pack's root folder (the folder holding `portable.txt` and `data/`), if `data` is a portable copy's
/// `data` folder.
pub fn portable_root(data: &Path) -> Option<PathBuf> {
    if data.file_name().is_some_and(|n| n.eq_ignore_ascii_case("data")) {
        if let Some(parent) = data.parent().filter(|p| p.join("portable.txt").exists()) {
            return Some(parent.to_path_buf());
        }
    }
    None
}

/// The base directory relative paths in `apps-folder.json` and `settings.json` resolve against: the portable root in
/// portable mode, else `data` itself.
pub fn base_for(data: &Path) -> PathBuf {
    portable_root(data).unwrap_or_else(|| data.to_path_buf())
}

/// Drops Windows' `\\?\` extended-path prefix (converting `\\?\UNC\server\share` to `\\server\share`) so canonical
/// and user-facing paths compare and format identically.
pub fn strip_verbatim(path: &Path) -> PathBuf {
    let text = path.to_string_lossy();
    if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
        PathBuf::from(format!(r"\\{rest}"))
    } else if let Some(rest) = text.strip_prefix(r"\\?\") {
        PathBuf::from(rest)
    } else {
        path.to_path_buf()
    }
}

/// Whether `raw` is a full absolute path (including drive letter or UNC on Windows, or leading `/` on Unix).
pub fn is_full_absolute(raw: &str) -> bool {
    let b = raw.as_bytes();
    let win_drive = b.len() >= 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && (b[2] == b'\\' || b[2] == b'/');
    let unc = raw.starts_with(r"\\") || raw.starts_with("//");
    if cfg!(windows) {
        win_drive || unc
    } else {
        raw.starts_with('/') || win_drive || unc
    }
}

/// On Windows, a path starting with a single `/` or `\` (e.g. `"/Apps"` or `"\Games\Apps"`) names a folder from the
/// current drive's root without hardcoding a drive letter.
fn is_windows_drive_root_relative(raw: &str) -> bool {
    cfg!(windows)
        && ((raw.starts_with('/') && !raw.starts_with("//")) || (raw.starts_with('\\') && !raw.starts_with(r"\\")))
}

/// Whether `raw` uses an explicit portable-relative prefix (`"."`, `"./"`, `"../"`, or Windows drive-root `"/..."`),
/// distinguishing it from plain names relative to an app folder (`"sm64.exe"`) or `appsDir` (`"Ports/N64"`).
fn is_explicit_portable_relative(raw: &str) -> bool {
    raw == "."
        || raw.starts_with("./")
        || raw.starts_with(".\\")
        || raw.starts_with("../")
        || raw.starts_with("..\\")
        || is_windows_drive_root_relative(raw)
}

/// Lexically cleans `.` and `..` components without touching the filesystem, never popping past the root/prefix.
fn normalize(path: &Path) -> PathBuf {
    let clean = strip_verbatim(path);
    let mut prefix: Option<std::ffi::OsString> = None;
    let mut rooted = false;
    let mut parts: Vec<std::ffi::OsString> = Vec::new();
    for comp in clean.components() {
        match comp {
            Component::Prefix(p) => prefix = Some(p.as_os_str().to_os_string()),
            Component::RootDir => rooted = true,
            Component::CurDir => {}
            Component::ParentDir => {
                if let Some(last) = parts.last() {
                    if last != ".." {
                        parts.pop();
                        continue;
                    }
                }
                if !rooted && prefix.is_none() {
                    parts.push("..".into());
                }
            }
            Component::Normal(seg) => parts.push(seg.to_os_string()),
        }
    }
    let mut out = PathBuf::new();
    if let Some(p) = prefix {
        out.push(p);
    }
    if rooted {
        out.push(std::path::MAIN_SEPARATOR_STR);
    }
    for seg in parts {
        out.push(seg);
    }
    if out.as_os_str().is_empty() {
        PathBuf::from(".")
    } else {
        out
    }
}

/// Appends a relative string whose segments may use either `/` or `\`, normalizing `.` and `..`.
fn join_relative(base: &Path, rel: &str) -> PathBuf {
    let mut joined = strip_verbatim(base);
    for seg in rel.split(['/', '\\']) {
        if seg.is_empty() || seg == "." {
            continue;
        }
        joined.push(seg);
    }
    normalize(&joined)
}

/// Resolves `raw` against `base`: full absolute paths stay as they are; Windows drive-root paths (`"/Apps"`) resolve
/// against `base`'s drive root; relative paths (`"Apps"`, `"./Apps"`, `"../Apps"`) resolve against `base`.
pub fn resolve(raw: &str, base: &Path) -> PathBuf {
    let trimmed = raw.trim();
    if trimmed.is_empty() || is_full_absolute(trimmed) {
        return PathBuf::from(trimmed);
    }
    if is_windows_drive_root_relative(trimmed) {
        let clean_base = strip_verbatim(base);
        if let Some(Component::Prefix(p)) = clean_base.components().next() {
            let mut root = PathBuf::from(p.as_os_str());
            root.push(std::path::MAIN_SEPARATOR_STR);
            return join_relative(&root, trimmed.trim_start_matches(['/', '\\']));
        }
        return PathBuf::from(trimmed);
    }
    join_relative(base, trimmed)
}

/// Resolves a path from `apps-folder.json` or `settings.json` against the portable root (or `data` when installed).
pub fn resolve_for_data(raw: &str, data: &Path) -> Option<PathBuf> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let resolved = resolve(trimmed, &base_for(data));
    resolved.is_absolute().then_some(resolved)
}

/// Whether `a` and `b` live on the same volume/filesystem so a relative path between them stays valid when the volume
/// moves.
fn same_volume(a: &Path, b: &Path) -> bool {
    #[cfg(windows)]
    {
        let root = |p: &Path| match p.components().next() {
            Some(Component::Prefix(pre)) => Some(pre.as_os_str().to_string_lossy().to_ascii_lowercase()),
            _ => None,
        };
        matches!((root(a), root(b)), (Some(x), Some(y)) if x == y)
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        let dev = |p: &Path| p.ancestors().find(|anc| anc.exists()).and_then(|anc| std::fs::metadata(anc).ok()).map(|m| m.dev());
        matches!((dev(a), dev(b)), (Some(x), Some(y)) if x == y)
    }
    #[cfg(not(any(windows, unix)))]
    {
        let _ = (a, b);
        false
    }
}

/// Expresses `path` relative to `base` using `/` separators (`"."`, `"./..."`, or `"../..."`) when both are absolute
/// and on the same volume/filesystem; returns `None` otherwise so callers keep the absolute path.
pub fn relativize(path: &Path, base: &Path) -> Option<String> {
    let path = normalize(path);
    let base = normalize(base);
    if !path.is_absolute() || !base.is_absolute() || !same_volume(&path, &base) {
        return None;
    }
    let normals = |p: &Path| -> Option<Vec<String>> {
        p.components()
            .filter_map(|c| match c {
                Component::Normal(s) => Some(s.to_str().map(str::to_string)),
                _ => None,
            })
            .collect()
    };
    let a = normals(&base)?;
    let b = normals(&path)?;
    let eq = |x: &str, y: &str| if cfg!(windows) { x.eq_ignore_ascii_case(y) } else { x == y };
    let common = a.iter().zip(b.iter()).take_while(|(x, y)| eq(x, y)).count();
    let mut out: Vec<&str> = Vec::with_capacity((a.len() - common) + (b.len() - common));
    for _ in common..a.len() {
        out.push("..");
    }
    for seg in &b[common..] {
        out.push(seg.as_str());
    }
    if out.is_empty() {
        Some(".".into())
    } else if out[0] == ".." {
        Some(out.join("/"))
    } else {
        Some(format!("./{}", out.join("/")))
    }
}

/// Formats `path` for writing to `apps-folder.json`: relative to the portable root in portable mode when on the same
/// volume, otherwise absolute.
pub fn format_apps_folder(path: &Path, data: &Path) -> String {
    if let Some(root) = portable_root(data) {
        if let Some(rel) = relativize(path, &root) {
            return rel;
        }
    }
    path.to_string_lossy().into_owned()
}

fn resolve_str(slot: &mut Value, base: &Path, explicit_only: bool) {
    let Some(raw) = slot.as_str() else { return };
    let trimmed = raw.trim();
    if trimmed.is_empty() || is_full_absolute(trimmed) {
        return;
    }
    if explicit_only && !is_explicit_portable_relative(trimmed) {
        return;
    }
    let resolved = resolve(trimmed, base);
    if resolved.is_absolute() {
        *slot = Value::String(resolved.to_string_lossy().into_owned());
    }
}

fn relativize_str(slot: &mut Value, root: &Path) {
    let Some(raw) = slot.as_str() else { return };
    if !is_full_absolute(raw) {
        return;
    }
    if let Some(rel) = relativize(Path::new(raw), root) {
        *slot = Value::String(rel);
    }
}

/// Resolves relative paths in `installs.json` into full absolute paths for in-memory use.
pub fn resolve_installs(value: &mut Value, data: &Path, apps_dir: &Path) {
    let Some(map) = value.as_object_mut() else { return };
    let portable = portable_root(data);
    let base = portable.as_deref().unwrap_or(apps_dir);
    for install in map.values_mut() {
        let Some(obj) = install.as_object_mut() else { continue };
        for key in ["dir", "program"] {
            if let Some(slot) = obj.get_mut(key) {
                resolve_str(slot, base, false);
            }
        }
        if let Some(copies) = obj.get_mut("copies").and_then(Value::as_object_mut) {
            for copy in copies.values_mut() {
                if let Some(copy_obj) = copy.as_object_mut() {
                    for key in ["path", "placed"] {
                        if let Some(slot) = copy_obj.get_mut(key) {
                            resolve_str(slot, base, false);
                        }
                    }
                }
            }
        }
        if let Some(root) = portable.as_deref() {
            if let Some(launch) = obj.get_mut("launch").and_then(Value::as_object_mut) {
                for key in ["executable", "prefix"] {
                    if let Some(slot) = launch.get_mut(key) {
                        resolve_str(slot, root, true);
                    }
                }
                if let Some(programs) = launch.get_mut("programs").and_then(Value::as_array_mut) {
                    for slot in programs.iter_mut() {
                        resolve_str(slot, root, true);
                    }
                }
            }
        }
    }
}

/// In portable mode, rewrites same-volume absolute paths in `installs.json` to portable-relative paths before saving.
pub fn relativize_installs(value: &mut Value, data: &Path) {
    let Some(root) = portable_root(data) else { return };
    let Some(map) = value.as_object_mut() else { return };
    for install in map.values_mut() {
        let Some(obj) = install.as_object_mut() else { continue };
        for key in ["dir", "program"] {
            if let Some(slot) = obj.get_mut(key) {
                relativize_str(slot, &root);
            }
        }
        if let Some(copies) = obj.get_mut("copies").and_then(Value::as_object_mut) {
            for copy in copies.values_mut() {
                if let Some(copy_obj) = copy.as_object_mut() {
                    for key in ["path", "placed"] {
                        if let Some(slot) = copy_obj.get_mut(key) {
                            relativize_str(slot, &root);
                        }
                    }
                }
            }
        }
        if let Some(launch) = obj.get_mut("launch").and_then(Value::as_object_mut) {
            for key in ["executable", "prefix"] {
                if let Some(slot) = launch.get_mut(key) {
                    relativize_str(slot, &root);
                }
            }
            if let Some(programs) = launch.get_mut("programs").and_then(Value::as_array_mut) {
                for slot in programs.iter_mut() {
                    relativize_str(slot, &root);
                }
            }
        }
    }
}

/// Resolves relative paths in `settings.json` into full absolute paths for in-memory use, leaving plain
/// `appsDir`-relative `consoleFolders` names (`"Ports/N64"`) untouched.
pub fn resolve_settings(value: &mut Value, data: &Path) {
    let Some(obj) = value.as_object_mut() else { return };
    let base = base_for(data);
    if let Some(slot) = obj.get_mut("syncFolder") {
        resolve_str(slot, &base, false);
    }
    if let Some(cache) = obj.get_mut("cache").and_then(Value::as_object_mut) {
        if let Some(slot) = cache.get_mut("dir") {
            resolve_str(slot, &base, false);
        }
    }
    if let Some(folders) = obj.get_mut("copyFolders").and_then(Value::as_object_mut) {
        for list in folders.values_mut() {
            if let Some(arr) = list.as_array_mut() {
                for slot in arr.iter_mut() {
                    resolve_str(slot, &base, false);
                }
            }
        }
    }
    if let Some(consoles) = obj.get_mut("consoleFolders").and_then(Value::as_object_mut) {
        for slot in consoles.values_mut() {
            resolve_str(slot, &base, true);
        }
    }
}

/// In portable mode, rewrites same-volume absolute paths in `settings.json` to portable-relative paths before saving,
/// leaving plain `appsDir`-relative `consoleFolders` names untouched.
pub fn relativize_settings(value: &mut Value, data: &Path) {
    let Some(root) = portable_root(data) else { return };
    let Some(obj) = value.as_object_mut() else { return };
    if let Some(slot) = obj.get_mut("syncFolder") {
        relativize_str(slot, &root);
    }
    if let Some(cache) = obj.get_mut("cache").and_then(Value::as_object_mut) {
        if let Some(slot) = cache.get_mut("dir") {
            relativize_str(slot, &root);
        }
    }
    if let Some(folders) = obj.get_mut("copyFolders").and_then(Value::as_object_mut) {
        for list in folders.values_mut() {
            if let Some(arr) = list.as_array_mut() {
                for slot in arr.iter_mut() {
                    relativize_str(slot, &root);
                }
            }
        }
    }
    if let Some(consoles) = obj.get_mut("consoleFolders").and_then(Value::as_object_mut) {
        for slot in consoles.values_mut() {
            relativize_str(slot, &root);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::fs;

    fn make_portable(root: &Path) -> PathBuf {
        let data = root.join("data");
        fs::create_dir_all(&data).unwrap();
        fs::write(root.join("portable.txt"), "").unwrap();
        data
    }

    #[test]
    fn resolves_relative_and_parent_paths_and_round_trips_in_portable_mode() {
        let tmp = tempfile::tempdir().unwrap();
        let pack = tmp.path().join("QuiverPack");
        let data = make_portable(&pack);
        assert_eq!(portable_root(&data).as_deref(), Some(pack.as_path()));

        // Inside portable root -> "./..."
        let apps = pack.join("Apps");
        assert_eq!(relativize(&apps, &pack).as_deref(), Some("./Apps"));
        assert_eq!(resolve("./Apps", &pack), apps);
        assert_eq!(resolve("Apps", &pack), apps);

        // Sibling outside portable root on same volume -> "../..."
        let sibling = tmp.path().join("SharedGames").join("Apps");
        assert_eq!(relativize(&sibling, &pack).as_deref(), Some("../SharedGames/Apps"));
        assert_eq!(resolve("../SharedGames/Apps", &pack), sibling);

        // Portable root itself -> "."
        assert_eq!(relativize(&pack, &pack).as_deref(), Some("."));
        assert_eq!(resolve(".", &pack), normalize(&pack));
    }

    #[cfg(windows)]
    #[test]
    fn windows_handles_drive_root_paths_and_keeps_other_drives_absolute() {
        let base = Path::new(r"G:\Packs\Quiver Launcher");
        assert_eq!(resolve("/Apps", base), PathBuf::from(r"G:\Apps"));
        assert_eq!(resolve(r"\Games\Apps", base), PathBuf::from(r"G:\Games\Apps"));
        assert_eq!(resolve("./Apps", base), PathBuf::from(r"G:\Packs\Quiver Launcher\Apps"));
        assert_eq!(resolve("../Apps", base), PathBuf::from(r"G:\Packs\Apps"));
        // Same drive (case-insensitive) relativizes; different drive returns None so absolute path stays.
        assert_eq!(relativize(Path::new(r"g:\Packs\Apps"), base).as_deref(), Some("../Apps"));
        assert_eq!(relativize(Path::new(r"C:\Games\Apps"), base), None);
        // Extended \\?\ prefix is stripped cleanly.
        assert_eq!(relativize(Path::new(r"\\?\G:\Packs\Quiver Launcher\Apps"), base).as_deref(), Some("./Apps"));
    }

    #[test]
    fn portable_pack_survives_moving_to_a_different_folder_without_touching_plain_relative_fields() {
        let tmp = tempfile::tempdir().unwrap();
        let pack_a = tmp.path().join("DriveE").join("Quiver");
        let data_a = make_portable(&pack_a);
        let apps_a = pack_a.join("Apps");

        // Save installs & settings while located in DriveE/Quiver.
        let mut installs = json!({
            "sm64": {
                "folder": "sm64",
                "dir": apps_a.join("Ports").join("N64").join("sm64").to_string_lossy(),
                "inApps": true,
                "group": "Ports/N64",
                "copies": {
                    "rom": {
                        "path": pack_a.join("ROMs").join("sm64.z64").to_string_lossy(),
                        "placed": apps_a.join("Ports").join("N64").join("sm64").join("baserom.z64").to_string_lossy()
                    }
                },
                "launch": {
                    "executable": "sm64.exe",
                    "prefix": ".steam-compat-data",
                    "programs": ["bin/sm64.exe", pack_a.join("Tools").join("helper.exe").to_string_lossy()]
                }
            }
        });
        relativize_installs(&mut installs, &data_a);
        assert_eq!(installs["sm64"]["dir"], "./Apps/Ports/N64/sm64");
        assert_eq!(installs["sm64"]["copies"]["rom"]["path"], "./ROMs/sm64.z64");
        assert_eq!(installs["sm64"]["copies"]["rom"]["placed"], "./Apps/Ports/N64/sm64/baserom.z64");
        // App-relative launch paths stay untouched; absolute same-drive path becomes portable-relative.
        assert_eq!(installs["sm64"]["launch"]["executable"], "sm64.exe");
        assert_eq!(installs["sm64"]["launch"]["prefix"], ".steam-compat-data");
        assert_eq!(installs["sm64"]["launch"]["programs"][0], "bin/sm64.exe");
        assert_eq!(installs["sm64"]["launch"]["programs"][1], "./Tools/helper.exe");

        let mut settings = json!({
            "syncFolder": pack_a.join("Saves").to_string_lossy(),
            "cache": { "dir": pack_a.join("Cache").to_string_lossy() },
            "copyFolders": { "n64": [pack_a.join("ROMs").to_string_lossy()] },
            "consoleFolders": {
                "port:n64": "Ports/N64",
                "port:ps1": pack_a.join("PS1Games").to_string_lossy()
            }
        });
        relativize_settings(&mut settings, &data_a);
        assert_eq!(settings["syncFolder"], "./Saves");
        assert_eq!(settings["cache"]["dir"], "./Cache");
        assert_eq!(settings["copyFolders"]["n64"][0], "./ROMs");
        assert_eq!(settings["consoleFolders"]["port:n64"], "Ports/N64");
        assert_eq!(settings["consoleFolders"]["port:ps1"], "./PS1Games");

        // Now move the entire pack to DriveG/Packs/Quiver and reload!
        let pack_b = tmp.path().join("DriveG").join("Packs").join("Quiver");
        let data_b = make_portable(&pack_b);
        let apps_b = pack_b.join("Apps");

        resolve_installs(&mut installs, &data_b, &apps_b);
        assert_eq!(installs["sm64"]["dir"], apps_b.join("Ports").join("N64").join("sm64").to_string_lossy().as_ref());
        assert_eq!(installs["sm64"]["copies"]["rom"]["path"], pack_b.join("ROMs").join("sm64.z64").to_string_lossy().as_ref());
        assert_eq!(installs["sm64"]["copies"]["rom"]["placed"], apps_b.join("Ports").join("N64").join("sm64").join("baserom.z64").to_string_lossy().as_ref());
        assert_eq!(installs["sm64"]["launch"]["executable"], "sm64.exe");
        assert_eq!(installs["sm64"]["launch"]["prefix"], ".steam-compat-data");
        assert_eq!(installs["sm64"]["launch"]["programs"][0], "bin/sm64.exe");
        assert_eq!(installs["sm64"]["launch"]["programs"][1], pack_b.join("Tools").join("helper.exe").to_string_lossy().as_ref());

        resolve_settings(&mut settings, &data_b);
        assert_eq!(settings["syncFolder"], pack_b.join("Saves").to_string_lossy().as_ref());
        assert_eq!(settings["cache"]["dir"], pack_b.join("Cache").to_string_lossy().as_ref());
        assert_eq!(settings["copyFolders"]["n64"][0], pack_b.join("ROMs").to_string_lossy().as_ref());
        assert_eq!(settings["consoleFolders"]["port:n64"], "Ports/N64");
        assert_eq!(settings["consoleFolders"]["port:ps1"], pack_b.join("PS1Games").to_string_lossy().as_ref());
    }

    #[test]
    fn non_portable_installs_keep_saving_absolute_paths() {
        let tmp = tempfile::tempdir().unwrap();
        let data = tmp.path().join("appdata");
        fs::create_dir_all(&data).unwrap();
        assert_eq!(portable_root(&data), None);

        let dir = tmp.path().join("Games").join("sm64").to_string_lossy().into_owned();
        let mut installs = json!({ "sm64": { "folder": "sm64", "dir": dir } });
        relativize_installs(&mut installs, &data);
        assert_eq!(installs["sm64"]["dir"], dir);
    }
}
