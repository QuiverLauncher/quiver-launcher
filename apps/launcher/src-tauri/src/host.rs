//! Programs outside the launcher, started with the system's environment. An
//! AppImage runs the launcher with its own libraries first: LD_LIBRARY_PATH,
//! PATH and GTK's and GIO's paths point into the AppImage, for the launcher
//! and WebKit's helpers. The system's programs mustn't load those: on a Steam
//! Deck, Flatpak stops at a symbol the AppImage's older GLib lacks, so a page
//! never reached the browser (a Flatpak), a Flatpak app wouldn't install, and
//! an app started from Quiver ran with the wrong libraries.
//!
//! The AppImage's loader (sharun) also takes LD_PRELOAD out, so that what Steam preloads for a game isn't loaded into
//! Quiver, which runs on the AppImage's own libraries. Steam's overlay comes that way, and the game a Steam shortcut
//! starts through Quiver needs it back: without it the game had no overlay and kept the desktop's controller settings,
//! not the shortcut's. So the AppImage's runtime, which starts before the loader, keeps it as
//! QUIVER_LD_PRELOAD (scripts/tauri-cef.sh), and a program of the system's gets it back as LD_PRELOAD.
//!
//! It also gives Quiver a cache folder of its own, AppImage-Cache in the player's. A Quiver started again with that as
//! its XDG_CACHE_HOME made another inside it, and ran on a browser profile that wasn't the player's.
use std::ffi::OsStr;
use std::process::{Command, Stdio};

/// What the AppImage set, to take out for a program of the system's: each a
/// variable and its value as the system had it, or None to remove it. None
/// outside an AppImage.
pub fn changes() -> Vec<(String, Option<String>)> {
    match std::env::var("APPDIR") {
        Ok(appdir) if !appdir.trim_end_matches('/').is_empty() => restored(std::env::vars(), &appdir),
        _ => Vec::new(),
    }
}

/// LD_PRELOAD as it was before the AppImage's loader took it out, which the AppImage's runtime keeps here.
const KEPT_PRELOAD: &str = "QUIVER_LD_PRELOAD";
/// The player's cache folder, which the AppImage's loader keeps here: the XDG_CACHE_HOME they set, or the usual one.
const KEPT_CACHE: &str = "HOST_XDG_CACHE_HOME";

fn restored(vars: impl Iterator<Item = (String, String)>, appdir: &str) -> Vec<(String, Option<String>)> {
    let appdir = appdir.trim_end_matches('/');
    let inside = |entry: &str| entry == appdir || entry.starts_with(&format!("{appdir}/"));
    let vars: Vec<(String, String)> = vars.collect();
    // Unless the player kept LD_PRELOAD in the AppImage too (sharun's SHARUN_ALLOW_LD_PRELOAD).
    let preloads = vars.iter().any(|(name, _)| name == "LD_PRELOAD");
    let kept = vars.iter().find(|(name, _)| name == KEPT_PRELOAD).map(|(_, value)| value.clone());
    let preload = kept.filter(|value| !preloads && !value.trim().is_empty()).map(|value| ("LD_PRELOAD".to_string(), Some(value)));
    let cache = vars.iter().find(|(name, value)| name == KEPT_CACHE && !value.is_empty()).map(|(_, value)| value.clone());
    let restored = vars.into_iter().filter_map(|(name, value)| {
        if let Some(cache) = cache.as_ref().filter(|_| name == "XDG_CACHE_HOME") {
            return (*cache != value).then(|| (name, Some(cache.clone())));
        }
        if name == KEPT_PRELOAD {
            return Some((name, None));
        }
        // The AppImage's own, which a program it starts would take as about itself.
        if ["APPDIR", "APPIMAGE", "ARGV0", "OWD"].contains(&name.as_str()) {
            return Some((name, None));
        }
        if !value.contains(appdir) {
            return None;
        }
        // A list of paths, the AppImage's put in front: the rest, as the system had them. A path that's
        // there again later was put in front with them (XDG_DATA_DIRS gets "/usr/share", ahead of the
        // Flatpak apps', whose Firefox SteamOS's stand-in in /usr/share would otherwise beat).
        let entries: Vec<&str> = value.split(':').filter(|entry| !entry.is_empty() && !inside(entry)).collect();
        let rest: Vec<&str> = entries.iter().enumerate().filter(|&(i, entry)| !entries[i + 1..].contains(entry)).map(|(_, entry)| *entry).collect();
        Some((name, (!rest.is_empty()).then(|| rest.join(":"))))
    });
    restored.chain(preload).collect()
}

/// A program of the system's, to start with the system's environment.
#[cfg_attr(target_os = "android", allow(dead_code))]
pub fn command(program: impl AsRef<OsStr>) -> Command {
    let mut command = Command::new(program);
    for (name, value) in changes() {
        match value {
            Some(value) => command.env(name, value),
            None => command.env_remove(name),
        };
    }
    command
}

/// Opens a file, folder or address with what the system opens it with, as
/// `open::that_detached` does, with the system's environment. `activation`
/// is Wayland's leave for what opens it to come to the front. From a Flatpak,
/// the system's opener on the host (sandbox.rs), as an AppImage would have it:
/// the portal would ask which app opens a steam:// address, and pass no leave.
pub fn open(target: impl AsRef<OsStr>, activation: Option<String>) -> std::io::Result<()> {
    let ours = std::env::var_os("APPDIR").is_some() || activation.is_some() || crate::sandbox::id().is_some();
    if !cfg!(target_os = "linux") || !ours {
        return open::that_detached(target);
    }
    let mut error = None;
    for mut opener in open::commands(target) {
        for (name, value) in changes() {
            match value {
                Some(value) => opener.env(name, value),
                None => opener.env_remove(name),
            };
        }
        if let Some(token) = &activation {
            opener.env("XDG_ACTIVATION_TOKEN", token);
        }
        let mut opener = crate::sandbox::host(opener);
        opener.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
        #[cfg(unix)]
        std::os::unix::process::CommandExt::process_group(&mut opener, 0);
        match opener.spawn() {
            Ok(mut child) => {
                // xdg-open hands it on and ends; waited for, so it doesn't linger.
                std::thread::spawn(move || child.wait());
                return Ok(());
            }
            Err(e) => error = Some(e),
        }
    }
    Err(error.unwrap_or_else(|| std::io::Error::other("nothing to open it with")))
}

#[cfg(test)]
mod tests {
    use super::restored;

    #[test]
    fn takes_the_appimages_paths_out_and_leaves_the_rest() {
        let vars = [
            ("LD_LIBRARY_PATH", "/tmp/.mount_Q/usr/lib/:/tmp/.mount_Q/lib/x86_64-linux-gnu/"),
            ("PATH", "/tmp/.mount_Q/usr/bin/:/usr/local/bin:/usr/bin"),
            ("XDG_DATA_DIRS", "/tmp/.mount_Q/usr/share:/usr/share:/var/lib/flatpak/exports/share:/usr/share"),
            ("GDK_PIXBUF_MODULE_FILE", "/tmp/.mount_Q//usr/lib/gdk-pixbuf-2.0/2.10.0/loaders.cache"),
            ("APPDIR", "/tmp/.mount_Q"),
            ("HOME", "/home/deck"),
            // Another folder whose name starts the same.
            ("SOMEWHERE", "/tmp/.mount_Quiver/x"),
        ]
        .map(|(n, v)| (n.to_string(), v.to_string()));
        let mut changes = restored(vars.into_iter(), "/tmp/.mount_Q/");
        changes.sort();
        assert_eq!(
            changes,
            vec![
                ("APPDIR".into(), None),
                ("GDK_PIXBUF_MODULE_FILE".into(), None),
                ("LD_LIBRARY_PATH".into(), None),
                ("PATH".into(), Some("/usr/local/bin:/usr/bin".into())),
                ("SOMEWHERE".into(), Some("/tmp/.mount_Quiver/x".into())),
                ("XDG_DATA_DIRS".into(), Some("/var/lib/flatpak/exports/share:/usr/share".into())),
            ]
        );
    }

    #[test]
    fn gives_back_what_steam_preloaded_which_the_appimage_took_out() {
        let vars = |extra: &[(&str, &str)]| {
            let mut vars = vec![("APPDIR".to_string(), "/tmp/.mount_Q".to_string())];
            vars.extend(extra.iter().map(|(n, v)| (n.to_string(), v.to_string())));
            let mut changes = restored(vars.into_iter(), "/tmp/.mount_Q");
            changes.sort();
            changes
        };
        let overlay = "/home/p/.local/share/Steam/ubuntu12_32/gameoverlayrenderer.so:/home/p/.local/share/Steam/ubuntu12_64/gameoverlayrenderer.so";
        assert_eq!(
            vars(&[("QUIVER_LD_PRELOAD", overlay)]),
            vec![("APPDIR".into(), None), ("LD_PRELOAD".into(), Some(overlay.into())), ("QUIVER_LD_PRELOAD".into(), None)]
        );
        // Started with nothing preloaded, outside Steam: the runtime kept nothing.
        assert_eq!(vars(&[("QUIVER_LD_PRELOAD", "")]), vec![("APPDIR".into(), None), ("QUIVER_LD_PRELOAD".into(), None)]);
        // The player kept LD_PRELOAD in the AppImage itself: it stays as it is.
        assert_eq!(
            vars(&[("QUIVER_LD_PRELOAD", overlay), ("LD_PRELOAD", "/usr/lib/libmine.so")]),
            vec![("APPDIR".into(), None), ("QUIVER_LD_PRELOAD".into(), None)]
        );
        // An AppImage built before it kept anything.
        assert_eq!(vars(&[]), vec![("APPDIR".into(), None)]);
    }

    #[test]
    fn gives_back_the_players_cache_folder() {
        let cache = |vars: &[(&str, &str)]| {
            let changes = restored(vars.iter().map(|(n, v)| (n.to_string(), v.to_string())), "/tmp/.mount_Q");
            changes.into_iter().find(|(name, _)| name == "XDG_CACHE_HOME").map(|(_, value)| value)
        };
        let kept = |path: &str| Some(Some(path.to_string()));
        assert_eq!(cache(&[("XDG_CACHE_HOME", "/home/p/.cache/AppImage-Cache"), ("HOST_XDG_CACHE_HOME", "/home/p/.cache")]), kept("/home/p/.cache"));
        // One the player set themselves.
        assert_eq!(cache(&[("HOST_XDG_CACHE_HOME", "/big/cache"), ("XDG_CACHE_HOME", "/big/cache/AppImage-Cache")]), kept("/big/cache"));
        // A portable copy's, in a folder beside the AppImage: the new one finds that again itself.
        assert_eq!(cache(&[("XDG_CACHE_HOME", "/games/Quiver.AppImage.cache"), ("HOST_XDG_CACHE_HOME", "/home/p/.cache")]), kept("/home/p/.cache"));
        // The AppImage left it as it was (USE_HOST_XDG_CACHE_HOME), or an AppImage whose loader keeps nothing.
        assert_eq!(cache(&[("XDG_CACHE_HOME", "/big/cache"), ("HOST_XDG_CACHE_HOME", "/big/cache")]), None);
        assert_eq!(cache(&[("XDG_CACHE_HOME", "/big/cache")]), None);
    }

    /// After an update, and to wait for Steam: neither gets the paths into this one's AppImage, and both get back what
    /// Steam preloaded and the player's cache folder.
    #[test]
    fn a_quiver_started_again_gets_the_systems_environment() {
        const INSIDE: &str = "QUIVER_TEST_IN_AN_APPIMAGE";
        // The environment is the whole process's, so the test runs again in one of its own, with an AppImage's.
        if std::env::var_os(INSIDE).is_none() {
            let dir = tempfile::tempdir().unwrap();
            let image = dir.path().join("Quiver.AppImage");
            std::fs::write(&image, "old").unwrap();
            let out = std::process::Command::new(std::env::current_exe().unwrap())
                .args(["--exact", "host::tests::a_quiver_started_again_gets_the_systems_environment", "--nocapture"])
                .env(INSIDE, "1")
                .env("APPIMAGE", &image)
                .env("APPDIR", "/tmp/.mount_old")
                .env("SHARUN_DIR", "/tmp/.mount_old")
                .env("XDG_DATA_DIRS", "/tmp/.mount_old/share:/var/lib/flatpak/exports/share:/usr/share")
                .env("XDG_CACHE_HOME", "/big/cache/AppImage-Cache")
                .env("HOST_XDG_CACHE_HOME", "/big/cache")
                .env("QUIVER_DATA", "/home/p/quiver")
                .env("QUIVER_LD_PRELOAD", "/steam/overlay.so")
                .env_remove("LD_PRELOAD")
                .env_remove("FLATPAK_ID")
                .output()
                .unwrap();
            let said = format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
            assert!(out.status.success() && said.contains("1 passed"), "{said}");
            return;
        }
        let image = std::path::PathBuf::from(std::env::var_os("APPIMAGE").unwrap());
        let updated = crate::update::swap_image(&image, b"new").unwrap();
        assert_eq!(std::fs::read_to_string(&image).unwrap(), "new");
        let waiter = crate::steam_waiter(std::path::Path::new("queued.json")).unwrap();
        assert_eq!(waiter.get_args().collect::<Vec<_>>(), ["--add-to-steam", "queued.json"]);
        // The new version is started by the system's shell, once this one has closed.
        assert_eq!(updated.get_program(), "/bin/sh");
        assert_eq!(updated.get_args().last(), Some(image.as_os_str()));
        assert_eq!(waiter.get_program(), image.as_os_str());
        for command in [updated, waiter] {
            // Some(None): taken out. None: as this process has it.
            let given = |name: &str| command.get_envs().find(|(n, _)| *n == name).map(|(_, v)| v.map(|v| v.to_string_lossy().into_owned()));
            assert_eq!(given("APPDIR"), Some(None));
            assert_eq!(given("SHARUN_DIR"), Some(None));
            assert_eq!(given("XDG_DATA_DIRS"), Some(Some("/var/lib/flatpak/exports/share:/usr/share".into())));
            assert_eq!(given("LD_PRELOAD"), Some(Some("/steam/overlay.so".into())));
            assert_eq!(given("XDG_CACHE_HOME"), Some(Some("/big/cache".into())));
            assert_eq!(given("QUIVER_DATA"), None);
        }
    }
}
