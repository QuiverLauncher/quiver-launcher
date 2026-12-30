//! A download that's a Windows setup program, kept in the app's folder as a file because "Run setup programs" is off.
//! The player is asked whether to run it once it's in, and can run it later from the app's page. The folder keeps
//! Quiver's record of which program it is and the files that came with it (`FILE`).
//!
//! To run it, the download's files are first moved out, into a folder of their own beside the app's (`aside`). The
//! setup is then run as it is while installing (setup.rs): what it installs is told from the setup itself, and it can
//! put a program of its own name in the app's folder, which it couldn't while it was running from there. A setup that
//! was closed or failed is put back, to run another time.
use crate::setup::{Kind, Outcome, Setup};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Component, Path, PathBuf};

/// Says an app's folder holds a setup program that hasn't run, and which files are its download's.
pub const FILE: &str = ".quiver-kept-setup";

/// The setup program a download is, and every file of that download, as paths in the app's folder.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Kept {
    pub program: String,
    files: Vec<String>,
}

/// What running a kept setup came to, as the launcher's page reads it.
#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Ran {
    /// A setup installed the app. False: it ran and installed nothing, so the file is the app itself.
    pub setup: bool,
    /// "setup" for one that installed outside the app's folder.
    pub installer: Option<&'static str>,
    /// The program it installed there, when Quiver could tell.
    pub program: Option<String>,
    /// Where it installed, for choosing its program when Quiver couldn't tell.
    pub location: Option<String>,
}

const GONE: &str = "This app's setup program isn't in its folder any more. Install the version again to get it back.";

fn files_in(root: &Path, dir: &Path, out: &mut Vec<String>) {
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        let path = entry.path();
        if entry.file_type().is_ok_and(|t| t.is_dir()) {
            files_in(root, &path, out);
        } else if let Ok(rel) = path.strip_prefix(root) {
            out.push(rel.to_string_lossy().replace('\\', "/"));
        }
    }
}

/// The setup program an unpacked download (`out`) is, for one that's kept rather than run: only on Windows, and only
/// what setup.rs recognises, as it would run it with the setting on.
pub fn found(out: &Path, run_setup: bool, windows: bool) -> Option<Kept> {
    if run_setup || !windows {
        return None;
    }
    let (program, _) = crate::setup::installer_in(out)?;
    let program = program.strip_prefix(out).ok()?.to_string_lossy().replace('\\', "/");
    let mut files = Vec::new();
    files_in(out, out, &mut files);
    Some(Kept { program, files })
}

/// A path the record names, in `dir`: never one that leaves it, or goes through a folder of the player's linked in there.
fn inside(dir: &Path, rel: &str) -> Option<PathBuf> {
    let rel = Path::new(rel);
    if rel.as_os_str().is_empty() || !rel.components().all(|c| matches!(c, Component::Normal(_))) {
        return None;
    }
    let linked = rel.ancestors().skip(1).filter(|a| !a.as_os_str().is_empty()).any(|a| crate::own_copy::is_link(&dir.join(a)));
    (!linked).then(|| dir.join(rel))
}

fn read(dir: &Path) -> Option<Kept> {
    serde_json::from_slice(&fs::read(dir.join(FILE)).ok()?).ok()
}

/// Records what an install just put in the app's folder: the setup it is, or that it isn't one. An earlier release's
/// setup that this one didn't replace goes, so they don't pile up and Play never finds an old one.
pub fn record(dir: &Path, kept: Option<&Kept>) -> Result<(), String> {
    if let Some(old) = read(dir) {
        let replaced = kept.is_some_and(|k| k.files.iter().any(|f| f.eq_ignore_ascii_case(&old.program)));
        let path = inside(dir, &old.program).filter(|p| crate::setup::kind_of(p, true).is_some());
        if let Some(path) = path.filter(|_| !replaced) {
            let _ = fs::remove_file(path);
        }
    }
    let _ = fs::remove_dir_all(aside(dir));
    match kept {
        Some(kept) => fs::write(dir.join(FILE), serde_json::to_vec(kept).map_err(|e| e.to_string())?).map_err(|e| e.to_string()),
        None => {
            let _ = fs::remove_file(dir.join(FILE));
            Ok(())
        }
    }
}

/// Where a kept setup runs from: beside the app's folder, on the same drive, so moving its files there is quick.
fn aside(dir: &Path) -> PathBuf {
    let name = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    dir.with_file_name(format!(".{name}.quiver-setup"))
}

/// Moves the download's files from one folder to the other. `over`: whether one already there is replaced.
fn move_files(kept: &Kept, from: &Path, to: &Path, over: bool) -> Result<(), String> {
    for rel in &kept.files {
        let (Some(source), Some(dest)) = (inside(from, rel), inside(to, rel)) else { continue };
        if fs::symlink_metadata(&source).is_err() || (!over && dest.exists()) {
            continue;
        }
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        fs::rename(&source, &dest).map_err(|e| format!("{rel} couldn't be moved: {e}"))?;
        // Folders it leaves empty go too, up to the one it was moved from.
        for folder in source.ancestors().skip(1).take_while(|a| *a != from) {
            if fs::remove_dir(folder).is_err() {
                break;
            }
        }
    }
    Ok(())
}

/// Puts a setup's files back in the app's folder, and takes away the folder it ran from once all of them are.
fn put_back(kept: &Kept, dir: &Path, over: bool) -> Result<(), String> {
    let aside = aside(dir);
    move_files(kept, &aside, dir, over)?;
    let _ = fs::remove_dir_all(aside);
    Ok(())
}

/// Runs a setup (`install`) with the one kept in the app's folder, if any, out of the way: setup.rs tells what was
/// installed by the programs in there. It goes for good once a setup installed the app, and otherwise is put back.
pub fn out_of_the_way(dir: &Path, install: impl FnOnce() -> Result<Outcome, String>) -> Result<Outcome, String> {
    let Some(kept) = read(dir) else { return install() };
    // Quiver was closed while it ran: its files are still aside. What the setup installed meanwhile is never replaced.
    if aside(dir).is_dir() {
        put_back(&kept, dir, false)?;
    }
    let moved = fs::create_dir_all(aside(dir)).map_err(|e| e.to_string()).and_then(|_| move_files(&kept, dir, &aside(dir), true));
    if let Err(why) = moved {
        let _ = put_back(&kept, dir, true);
        return Err(why);
    }
    let outcome = install();
    if matches!(outcome, Ok(Outcome::Installed(_))) {
        let _ = fs::remove_dir_all(aside(dir));
        let _ = fs::remove_file(dir.join(FILE));
    } else {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        put_back(&kept, dir, true)?;
    }
    outcome
}

/// Runs the setup kept in an app's folder and waits for it. "cancelled" when the player closed it; it stays as it was.
pub fn run(dir: &Path, preferred: &[String], version: &str) -> Result<Ran, String> {
    run_with(dir, &|installer, kind| crate::setup::install(installer, kind, dir, preferred, None, version))
}

fn run_with(dir: &Path, install: &dyn Fn(&Path, Kind) -> Result<Outcome, String>) -> Result<Ran, String> {
    let kept = read(dir).ok_or(GONE)?;
    if aside(dir).is_dir() {
        put_back(&kept, dir, false)?;
    }
    let program = inside(dir, &kept.program).filter(|p| p.is_file()).ok_or(GONE)?;
    let Some(kind) = crate::setup::kind_of(&program, true) else {
        // The game's own program is there under that name now: the setup did run.
        let _ = fs::remove_file(dir.join(FILE));
        return Ok(Ran::default());
    };
    let outcome = out_of_the_way(dir, || match install(&aside(dir).join(&kept.program), kind) {
        // Only Inno Setup's and NSIS's setups say they were closed: another's that installed nothing was.
        Ok(Outcome::Nothing) if kind == Kind::Other => Err(crate::install::CANCELLED.to_string()),
        outcome => outcome,
    })?;
    let Outcome::Installed(Setup { program, location, here }) = outcome else {
        let _ = fs::remove_file(dir.join(FILE));
        return Ok(Ran::default());
    };
    let path = |p: PathBuf| p.to_string_lossy().into_owned();
    Ok(Ran { setup: true, installer: (!here).then_some("setup"), program: program.filter(|_| !here).map(path), location: (!here).then(|| path(location)) })
}

/// Takes away what's left of a setup Quiver was closed during, as its app is uninstalled.
pub fn forget(dir: &Path) {
    let _ = fs::remove_dir_all(aside(dir));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::install::{CANCELLED, VERSION_FILE};

    const NSIS: &[u8] = b"MZ stand-in, not a program: Nullsoft Install System";

    fn file(path: &Path, bytes: &[u8]) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, bytes).unwrap();
    }

    /// An app's folder with a setup kept in it, as an install leaves it, and a save the player has there.
    fn kept(root: &Path, files: &[(&str, &[u8])]) -> PathBuf {
        let (out, dir) = (root.join("out"), root.join("apps/Game"));
        for (name, bytes) in files {
            file(&out.join(name), bytes);
            file(&dir.join(name), bytes);
        }
        file(&dir.join(VERSION_FILE), b"1.0");
        file(&dir.join("saves/slot1.sav"), b"save");
        let found = found(&out, false, true).unwrap();
        record(&dir, Some(&found)).unwrap();
        dir
    }

    #[test]
    fn only_a_recognised_setup_thats_kept_on_windows_is_noted() {
        let root = tempfile::tempdir().unwrap();
        let out = root.path().join("nsis");
        file(&out.join("Game.exe"), NSIS);
        assert_eq!(found(&out, false, true).unwrap().program, "Game.exe", "by its maker's mark, whatever it's called");
        assert_eq!(found(&out, true, true), None, "run while installing instead");
        assert_eq!(found(&out, false, false), None, "Wine opens it as before");
        for (name, bytes) in [("plain/Game.exe", b"MZ a game".as_slice()), ("portable/Game-portable.exe", NSIS), ("named/Game-Setup.exe", b"MZ a game")] {
            file(&root.path().join(name), bytes);
            assert_eq!(found(root.path().join(name).parent().unwrap(), false, true), None, "{name}");
        }
        // A game with tools beside it.
        file(&root.path().join("tools/Game.exe"), NSIS);
        file(&root.path().join("tools/Editor.exe"), b"MZ");
        assert_eq!(found(&root.path().join("tools"), false, true), None);
    }

    #[test]
    fn running_it_leaves_what_it_installed_even_under_its_own_name() {
        let root = tempfile::tempdir().unwrap();
        let dir = kept(root.path(), &[("Game.exe", NSIS), ("data/setup-1.bin", b"part")]);
        let ran = run_with(&dir, &|installer, kind| {
            assert_eq!(kind, Kind::Nsis);
            assert!(!installer.starts_with(&dir) && installer.is_file(), "not from the folder it installs into");
            assert!(installer.with_file_name("data").join("setup-1.bin").is_file(), "with the files that came with it");
            assert!(!dir.join("Game.exe").exists() && !dir.join("data").exists());
            file(&dir.join("Game.exe"), b"MZ the game");
            Ok(Outcome::Installed(Setup { program: Some(dir.join("Game.exe")), location: dir.clone(), here: true }))
        });
        assert_eq!(ran, Ok(Ran { setup: true, ..Ran::default() }));
        assert_eq!(fs::read(dir.join("Game.exe")).unwrap(), b"MZ the game");
        assert_eq!(fs::read(dir.join("saves/slot1.sav")).unwrap(), b"save");
        assert!(!dir.join(FILE).exists() && !aside(&dir).exists());
    }

    #[test]
    fn one_that_installed_elsewhere_says_where() {
        let root = tempfile::tempdir().unwrap();
        let dir = kept(root.path(), &[("Game.exe", NSIS)]);
        let there = root.path().join("Program Files/Game");
        let ran =
            run_with(&dir, &|_, _| Ok(Outcome::Installed(Setup { program: Some(there.join("Play.exe")), location: there.clone(), here: false }))).unwrap();
        assert_eq!(ran.installer, Some("setup"));
        assert_eq!(ran.program, Some(there.join("Play.exe").to_string_lossy().into_owned()));
        assert_eq!(ran.location, Some(there.to_string_lossy().into_owned()));
        assert!(!dir.join("Game.exe").exists(), "the setup is never what Play finds");
    }

    #[test]
    fn a_closed_or_failed_setup_stays_to_run_later() {
        let root = tempfile::tempdir().unwrap();
        let dir = kept(root.path(), &[("Game.exe", NSIS), ("data/setup-1.bin", b"part")]);
        for why in [CANCELLED, "Its installer stopped with error 3, so it didn't install."] {
            let failed = run_with(&dir, &|_, _| {
                file(&dir.join("Game.exe"), b"half");
                Err(why.into())
            });
            assert_eq!(failed, Err(why.to_string()));
            assert_eq!(fs::read(dir.join("Game.exe")).unwrap(), NSIS);
            assert_eq!(fs::read(dir.join("data/setup-1.bin")).unwrap(), b"part");
            assert!(dir.join(FILE).is_file() && dir.join(VERSION_FILE).is_file() && !aside(&dir).exists());
        }
        // And then it runs.
        assert!(run_with(&dir, &|_, _| Ok(Outcome::Installed(Setup { program: None, location: dir.clone(), here: true }))).unwrap().setup);
    }

    #[test]
    fn one_that_installs_nothing_is_the_app_itself_unless_its_maker_never_says_it_was_closed() {
        let root = tempfile::tempdir().unwrap();
        let dir = kept(root.path(), &[("Game.exe", NSIS)]);
        assert_eq!(run_with(&dir, &|_, _| Ok(Outcome::Nothing)), Ok(Ran::default()));
        assert!(dir.join("Game.exe").is_file() && !dir.join(FILE).exists());
        let other = tempfile::tempdir().unwrap();
        let dir = kept(other.path(), &[("Game-Setup.exe", b"MZ InstallShield")]);
        assert_eq!(run_with(&dir, &|_, _| Ok(Outcome::Nothing)), Err(CANCELLED.to_string()));
        assert!(dir.join("Game-Setup.exe").is_file() && dir.join(FILE).is_file());
    }

    #[test]
    fn quiver_closed_while_it_ran_loses_neither_the_setup_nor_the_game() {
        let root = tempfile::tempdir().unwrap();
        let dir = kept(root.path(), &[("Game.exe", NSIS)]);
        let stop = |dir: &Path| {
            fs::create_dir_all(aside(dir)).unwrap();
            fs::rename(dir.join("Game.exe"), aside(dir).join("Game.exe")).unwrap();
        };
        // Before it installed anything: it runs again.
        stop(&dir);
        assert!(run_with(&dir, &|installer, _| if installer.is_file() { Err(CANCELLED.into()) } else { Ok(Outcome::Nothing) }).is_err());
        assert_eq!(fs::read(dir.join("Game.exe")).unwrap(), NSIS);
        // After: the game it installed stays, and nothing runs.
        stop(&dir);
        file(&dir.join("Game.exe"), b"MZ the game");
        assert_eq!(run_with(&dir, &|_, _| panic!("the setup ran already")), Ok(Ran::default()));
        assert_eq!(fs::read(dir.join("Game.exe")).unwrap(), b"MZ the game");
        assert!(!aside(&dir).exists());
    }

    #[test]
    fn an_update_takes_the_last_releases_setup_away_and_never_a_game() {
        let root = tempfile::tempdir().unwrap();
        let dir = kept(root.path(), &[("Game-a.exe", NSIS)]);
        file(&dir.join("Game-b.exe"), NSIS);
        record(&dir, Some(&Kept { program: "Game-b.exe".into(), files: vec!["Game-b.exe".into()] })).unwrap();
        assert!(!dir.join("Game-a.exe").exists() && dir.join("Game-b.exe").is_file());
        // The next release isn't a setup, and its program has the same name.
        file(&dir.join("Game-b.exe"), b"MZ the game");
        record(&dir, None).unwrap();
        assert!(dir.join("Game-b.exe").is_file() && !dir.join(FILE).exists());
        assert_eq!(run_with(&dir, &|_, _| panic!("nothing is kept")), Err(GONE.to_string()));
    }

    #[test]
    fn a_record_never_names_a_file_outside_the_folder() {
        let root = tempfile::tempdir().unwrap();
        let dir = kept(root.path(), &[("Game.exe", NSIS)]);
        file(&root.path().join("apps/theirs.exe"), NSIS);
        for program in ["../theirs.exe", "", "/theirs.exe"] {
            fs::write(dir.join(FILE), serde_json::to_vec(&Kept { program: program.into(), files: vec![program.into()] }).unwrap()).unwrap();
            assert_eq!(run_with(&dir, &|_, _| panic!("never run")), Err(GONE.to_string()));
        }
        assert!(root.path().join("apps/theirs.exe").is_file());
    }
}
