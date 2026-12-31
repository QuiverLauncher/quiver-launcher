//! A download that's a Windows setup program, kept because "Run setup programs" is off. The player is asked whether to
//! run it once it's in, and can run it later from the app's page. Until its setup has succeeded it stays out of the
//! app's folder, as it was downloaded, in the apps folder's `.setups/<app>/<its SHA-256>`: the app there now stays as it
//! is, and nothing that starts apps can find it. Running it is an install as any other (install.rs), with the file taken
//! from here rather than downloaded.
//!
//! Its name says what it has to be: Quiver only takes, or deletes, a file here that still has that SHA-256.
use std::fs;
use std::path::{Path, PathBuf};

const FOLDER: &str = ".setups";

/// A setup program that was kept, as the launcher's page reads it.
#[derive(Debug, serde::Serialize)]
pub struct Kept {
    /// There's nothing to play until it has run: a new app, or one an earlier Quiver kept a setup program as.
    pub alone: bool,
}

fn home(apps: &Path, id: &str) -> PathBuf {
    apps.join(FOLDER).join(crate::install::stage_name(id))
}

/// Keeps a download, whose SHA-256 is `hash`, for the app in `dir`, in place of one kept before it. The app's folder is
/// only made, when there's none, for Quiver to know it as the app's.
pub fn keep(apps: &Path, id: &str, download: &Path, hash: &str, dir: &Path) -> Result<Kept, String> {
    let failed = |e: std::io::Error| format!("Quiver couldn't keep this setup program: {e}");
    let home = home(apps, id);
    fs::create_dir_all(&home).map_err(failed)?;
    fs::rename(download, home.join(hash)).map_err(failed)?;
    forget(&home, Some(hash));
    if !dir.exists() {
        fs::create_dir_all(dir).map_err(failed)?;
        crate::install::write_record(dir, crate::install::VERSION_FILE, "").map_err(failed)?;
    }
    let its_setups = crate::msi::installed(dir) || crate::setup::installed(dir);
    Ok(Kept { alone: !its_setups && (crate::install::programs(dir, "windows").is_empty() || crate::setup::installer_in(dir).is_some()) })
}

/// Copies an app's kept download to `to` for its setup to run from, when it's still the file with this checksum.
pub fn take(apps: &Path, id: &str, checksum: &str, to: &Path) -> Option<String> {
    let hash = crate::cache::hex_of(checksum)?;
    fs::copy(home(apps, id).join(&hash), to).ok()?;
    (crate::cache::hash_file(to).ok()? == hash).then_some(hash)
}

/// Deletes the downloads kept in an app's folder here, but for `except`, and the folder once it's empty.
fn forget(home: &Path, except: Option<&str>) {
    if crate::own_copy::is_link(home) {
        return;
    }
    for entry in fs::read_dir(home).into_iter().flatten().flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let own = entry.file_type().is_ok_and(|t| t.is_file()) && except != Some(name.as_str());
        if own && crate::cache::hash_file(&entry.path()).is_ok_and(|hash| hash == name) {
            let _ = fs::remove_file(entry.path());
        }
    }
    let _ = fs::remove_dir(home);
}

/// Deletes what's kept for an app: its setup has run, or a release that isn't one is installed.
pub fn done(apps: &Path, id: &str) {
    forget(&home(apps, id), None);
}

fn homes(apps: &Path) -> Vec<PathBuf> {
    fs::read_dir(apps.join(FOLDER)).into_iter().flatten().flatten().map(|e| e.path()).collect()
}

/// Deletes what's kept for any app but `ids`, the ones whose setup the launcher still has to run.
pub fn only(apps: &Path, ids: &[String]) {
    let held: Vec<PathBuf> = ids.iter().map(|id| home(apps, id)).collect();
    homes(apps).iter().filter(|h| !held.contains(h)).for_each(|h| forget(h, None));
    let _ = fs::remove_dir(apps.join(FOLDER));
}

/// Takes them along as the apps folder moves. One that can't come is downloaded again when its setup is run.
pub fn move_along(from: &Path, to: &Path) {
    if fs::rename(from.join(FOLDER), to.join(FOLDER)).is_ok() {
        return;
    }
    for home in homes(from) {
        let new = to.join(FOLDER).join(home.file_name().unwrap_or_default());
        let _ = fs::create_dir_all(&new);
        for entry in fs::read_dir(&home).into_iter().flatten().flatten() {
            let _ = fs::copy(entry.path(), new.join(entry.file_name()));
        }
        forget(&home, None);
    }
    let _ = fs::remove_dir(from.join(FOLDER));
}

/// Refuses to start a program that's a kept setup, or one running from an install's staging folder, however it's named.
pub fn refuse(apps: &Path, program: &Path) -> Result<(), String> {
    let program = program.canonicalize().unwrap_or_else(|_| program.into());
    let inside = |folder: &str| apps.join(folder).canonicalize().is_ok_and(|f| program.starts_with(f));
    if inside(FOLDER) || inside(".staging") {
        return Err("That's an app's setup program, not the app. Run its setup from the app's page.".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Keeps `bytes` for an app; where it is then.
    fn kept(apps: &Path, id: &str, bytes: &str) -> PathBuf {
        let download = apps.join("download");
        fs::write(&download, bytes).unwrap();
        let hash = crate::cache::hash_file(&download).unwrap();
        keep(apps, id, &download, &hash, &apps.join("Game")).unwrap();
        home(apps, id).join(hash)
    }

    fn taken(apps: &Path, id: &str, kept: &Path) -> bool {
        take(apps, id, &format!("sha256:{}", kept.file_name().unwrap().to_string_lossy()), &apps.join("copy")).is_some()
    }

    #[test]
    fn only_the_very_file_quiver_kept_is_taken_or_deleted() {
        let apps = tempfile::tempdir().unwrap();
        let first = kept(apps.path(), "github:a/b", "one");
        let next = kept(apps.path(), "github:a/b", "two");
        assert!(!first.exists() && taken(apps.path(), "github:a/b", &next), "a newer one is in its place");
        let theirs = next.with_file_name("notes.txt");
        fs::write(&theirs, "theirs").unwrap();
        fs::write(&next, "changed").unwrap();
        assert!(!taken(apps.path(), "github:a/b", &next));
        done(apps.path(), "github:a/b");
        assert!(theirs.exists() && next.exists());
    }

    #[test]
    fn what_no_app_still_has_to_run_goes() {
        let apps = tempfile::tempdir().unwrap();
        let (a, b) = (kept(apps.path(), "a", "a"), kept(apps.path(), "b", "b"));
        only(apps.path(), &["a".into()]);
        assert!(a.exists() && !b.parent().unwrap().exists());
        only(apps.path(), &[]);
        assert!(!apps.path().join(FOLDER).exists());
    }

    #[test]
    fn they_come_along_when_the_apps_folder_moves() {
        // In one step, and copied where that can't be done.
        for there in [false, true] {
            let (from, to) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
            let a = kept(from.path(), "a", "a");
            if there {
                kept(to.path(), "b", "b");
            }
            move_along(from.path(), to.path());
            assert!(!from.path().join(FOLDER).exists() && taken(to.path(), "a", &a));
        }
    }

    #[test]
    fn a_folder_linked_in_is_left_alone_and_a_link_to_a_kept_setup_isnt_started() {
        let apps = tempfile::tempdir().unwrap();
        let setup = kept(apps.path(), "a", "a");
        let link = |from: &Path, to: &Path| crate::own_copy::link_dir(from, to).unwrap();
        link(setup.parent().unwrap(), &home(apps.path(), "b"));
        done(apps.path(), "b");
        only(apps.path(), &["a".into()]);
        assert!(setup.exists());
        link(setup.parent().unwrap(), &apps.path().join("Game").join("bin"));
        let program = apps.path().join("Game").join("bin").join(setup.file_name().unwrap());
        assert!(program.exists() && refuse(apps.path(), &program).is_err());
        fs::write(apps.path().join("Game").join("Game.exe"), "the game").unwrap();
        assert!(refuse(apps.path(), &apps.path().join("Game").join("Game.exe")).is_ok());
    }
}
