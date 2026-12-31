//! A download that's a Windows setup program, kept in the app's folder as a file because "Run setup programs" is off.
//! The player is asked whether to run it once it's in, and can run it later from the app's page. The folder keeps
//! Quiver's record of which program it is and the files that came with it (`FILE`).
//!
//! To run it, the download's files are first moved out, into a folder of their own beside the app's (`aside`). The
//! setup is then run as it is while installing (setup.rs): what it installs is told from the setup itself, and it can
//! put a program of its own name in the app's folder, which it couldn't while it was running from there. A setup that
//! was closed or failed is put back, to run another time.
//!
//! The record is only believed as far as the files bear it out: it can be from an earlier release, edited, or a link.
//! Quiver moves, runs and deletes a file only while it's the very one it put there, by its SHA-256.
use crate::setup::{Kind, Outcome, Setup};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, Instant};

/// Says an app's folder holds a setup program that hasn't run, and which files are its download's.
pub const FILE: &str = ".quiver-kept-setup";

/// The setup program a download is, and every file of that download, as paths in the app's folder.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Kept {
    pub program: String,
    files: Vec<Part>,
}

/// One of the download's files, as Quiver put it in the app's folder.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Part {
    path: String,
    sha256: String,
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
const CHANGED: &str = "This app's setup program isn't the file Quiver downloaded any more, so Quiver won't run it. Install the version again to get it back.";

/// How long a file in use is waited for: antivirus software looks through a program that just came in, and a setup
/// that was just closed can take a moment to let go of its own.
const PATIENCE: Duration = Duration::from_secs(if cfg!(test) { 1 } else { 10 });

/// Does something with a file, again while another program has it open, until `until`.
fn patiently<T>(rel: &str, until: Instant, act: impl Fn() -> io::Result<T>) -> Result<T, String> {
    loop {
        match act() {
            Ok(done) => return Ok(done),
            // Windows' "access denied", "in use" and "locked".
            Err(e) if cfg!(windows) && matches!(e.raw_os_error(), Some(5 | 32 | 33)) => {
                if Instant::now() >= until {
                    return Err(format!(
                        "{rel} is in use. Close the app's setup if it's still open, or wait for your antivirus to finish with it, then try again."
                    ));
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            Err(e) => return Err(format!("{rel} couldn't be moved: {e}")),
        }
    }
}

fn files_in(root: &Path, dir: &Path, out: &mut Vec<Part>) -> Result<(), String> {
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let (path, kind) = (entry.path(), entry.file_type().map_err(|e| e.to_string())?);
        if kind.is_dir() {
            files_in(root, &path, out)?;
        } else if let (true, Ok(rel)) = (kind.is_file(), path.strip_prefix(root)) {
            let rel = rel.to_string_lossy().replace('\\', "/");
            let sha256 = patiently(&rel, Instant::now() + PATIENCE, || crate::cache::hash_file(&path))?;
            out.push(Part { path: rel, sha256 });
        }
    }
    Ok(())
}

/// The setup program an unpacked download (`out`) is, for one that's kept rather than run: only on Windows, and only
/// what setup.rs recognises, as it would run it with the setting on.
pub fn found(out: &Path, run_setup: bool, windows: bool) -> Result<Option<Kept>, String> {
    if run_setup || !windows {
        return Ok(None);
    }
    let Some((program, _)) = crate::setup::installer_in(out) else { return Ok(None) };
    let Ok(program) = program.strip_prefix(out) else { return Ok(None) };
    let program = program.to_string_lossy().replace('\\', "/");
    let mut files = Vec::new();
    files_in(out, out, &mut files)?;
    Ok(Some(Kept { program, files }))
}

/// A path the record names, in `dir`: never one that leaves it, or goes through a folder of the player's linked in
/// there, nor one of Quiver's own files.
fn inside(dir: &Path, rel: &str) -> Option<PathBuf> {
    let rel = Path::new(rel);
    if rel.as_os_str().is_empty() || !rel.components().all(|c| matches!(c, Component::Normal(_))) {
        return None;
    }
    // "Game.exe:part" is a hidden part of Game.exe to Windows, not a file.
    let text = rel.to_string_lossy().to_lowercase();
    if text.contains(':') || crate::install::own_file(&text) {
        return None;
    }
    let linked = rel.ancestors().skip(1).filter(|a| !a.as_os_str().is_empty()).any(|a| crate::own_copy::is_link(&dir.join(a)));
    (!linked).then(|| dir.join(rel))
}

/// A file itself, not a folder or a link to one somewhere else.
fn is_file(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|m| m.is_file())
}

fn there(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok()
}

impl Part {
    /// Where it is in `dir`, while it's still the file Quiver put there.
    fn unchanged(&self, dir: &Path, until: Instant) -> Result<Option<PathBuf>, String> {
        let Some(path) = inside(dir, &self.path).filter(|p| is_file(p)) else { return Ok(None) };
        let hash = patiently(&self.path, until, || crate::cache::hash_file(&path))?;
        Ok((hash == self.sha256).then_some(path))
    }
}

impl Kept {
    fn part(&self) -> Option<&Part> {
        self.files.iter().find(|f| f.path == self.program)
    }
}

fn read(dir: &Path) -> Option<Kept> {
    let file = dir.join(FILE);
    is_file(&file).then(|| serde_json::from_slice(&fs::read(file).ok()?).ok()).flatten()
}

/// The setup kept in an app's folder that hasn't run, for Play to leave alone. Off Windows it's a file as any other.
pub fn waiting(dir: &Path) -> Option<PathBuf> {
    if !cfg!(windows) {
        return None;
    }
    inside(dir, &read(dir)?.program).filter(|p| is_file(p))
}

/// Whether two paths name one file to Windows, where "GAME.exe" is Game.exe.
pub fn same(a: &Path, b: &Path) -> bool {
    a.components().count() == b.components().count() && a.components().zip(b.components()).all(|(a, b)| a.as_os_str().eq_ignore_ascii_case(b.as_os_str()))
}

fn write(dir: &Path, kept: &Kept) -> io::Result<()> {
    crate::install::write_record(dir, FILE, &serde_json::to_string(kept)?)
}

/// Records what an install just put in the app's folder: the setup it is, or that it isn't one. An earlier release's
/// setup that this one didn't replace goes, so they don't pile up and Play never finds an old one.
pub fn record(dir: &Path, kept: Option<&Kept>) -> Result<(), String> {
    let old = read(dir);
    match kept {
        Some(kept) => write(dir, kept).map_err(|e| format!("Quiver couldn't note that this download is a setup program: {e}"))?,
        None => {
            let _ = fs::remove_file(dir.join(FILE));
        }
    }
    if let Some(old) = old.as_ref().and_then(Kept::part) {
        let replaced = kept.is_some_and(|k| k.files.iter().any(|f| f.path.eq_ignore_ascii_case(&old.path)));
        if let (false, Ok(Some(path))) = (replaced, old.unchanged(dir, Instant::now() + PATIENCE)) {
            crate::install::writable(&path);
            let _ = fs::remove_file(path);
        }
    }
    clear(&aside(dir));
    Ok(())
}

/// Where a kept setup runs from: beside the app's folder, on the same drive, so moving its files there is quick.
fn aside(dir: &Path) -> PathBuf {
    let name = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    dir.with_file_name(format!(".{name}.quiver-setup"))
}

/// Takes the folder a setup ran from away; of a link by its name, only the link.
fn clear(aside: &Path) {
    let until = Instant::now() + PATIENCE / 5;
    let remove = || {
        if crate::own_copy::is_link(aside) {
            fs::remove_dir(aside).or_else(|_| fs::remove_file(aside))
        } else if there(aside) {
            fs::remove_dir_all(aside)
        } else {
            Ok(())
        }
    };
    let _ = patiently("", until, remove);
}

/// Moves the download's files out of the app's folder. One the player changed since is theirs, and stays.
fn move_out(kept: &Kept, dir: &Path, aside: &Path) -> Result<(), String> {
    clear(aside);
    // One that's still there is only in use, as the folder a program the last setup opened was started in.
    if crate::own_copy::is_link(aside) {
        return Err("Quiver couldn't make a folder to run the setup from. Install the version again, then try again.".into());
    }
    fs::create_dir_all(aside).map_err(|e| format!("Quiver couldn't make a folder to run the setup from: {e}"))?;
    let until = Instant::now() + PATIENCE;
    for part in &kept.files {
        if let (Some(source), Some(dest)) = (part.unchanged(dir, until)?, inside(aside, &part.path)) {
            move_file(part, dir, &source, &dest, until)?;
        }
    }
    Ok(())
}

fn move_file(part: &Part, from: &Path, source: &Path, dest: &Path, until: Instant) -> Result<(), String> {
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    crate::install::writable(dest);
    patiently(&part.path, until, || fs::rename(source, dest))?;
    // Folders it leaves empty go too, up to the one it was moved from.
    for folder in source.ancestors().skip(1).take_while(|a| *a != from) {
        if fs::remove_dir(folder).is_err() {
            break;
        }
    }
    Ok(())
}

/// Puts a setup's files back in the app's folder, and takes away the folder it ran from once all of them are. `over`:
/// whether a file that's there by then is replaced. A folder never is: the setup's file waits where it is.
fn put_back(kept: &Kept, dir: &Path, over: bool) -> Result<(), String> {
    let aside = aside(dir);
    let until = Instant::now() + PATIENCE;
    for part in &kept.files {
        let Some(source) = inside(&aside, &part.path).filter(|p| is_file(p)) else { continue };
        let dest = inside(dir, &part.path).filter(|d| !fs::symlink_metadata(d).is_ok_and(|m| m.is_dir()));
        let Some(dest) = dest else {
            return Err(format!("The app's folder has a folder named {} where its setup program goes. Rename or move that folder, then try again.", part.path));
        };
        if over || !there(&dest) {
            move_file(part, &aside, &source, &dest, until)?;
        }
    }
    clear(&aside);
    Ok(())
}

/// Puts a setup's files back when Quiver was closed while it ran, which left them aside. What the setup installed
/// meanwhile is never replaced. Fails while the setup is still open.
pub fn settle(dir: &Path) -> Result<(), String> {
    let aside = aside(dir);
    match read(dir) {
        Some(kept) if aside.is_dir() && !crate::own_copy::is_link(&aside) => {
            if let Some(program) = inside(&aside, &kept.program).filter(|p| is_file(p)) {
                closed(&kept.program, &program)?;
            }
            put_back(&kept, dir, false)
        }
        _ => Ok(()),
    }
}

/// Waits for a setup that may still be open to close. Windows moves a running program's file when asked to, Inno
/// Setup's for one, and a second window of it would open beside the first; it never opens one to write to.
fn closed(rel: &str, program: &Path) -> Result<(), String> {
    crate::install::writable(program);
    patiently(rel, Instant::now() + PATIENCE, || fs::OpenOptions::new().write(true).open(program).map(drop))
}

/// Runs a setup (`install`) with the one kept in the app's folder, if any, out of the way: setup.rs tells what was
/// installed by the programs in there. It goes for good once a setup installed the app, and otherwise is put back.
pub fn out_of_the_way(dir: &Path, install: impl FnOnce() -> Result<Outcome, String>) -> Result<Outcome, String> {
    settle(dir)?;
    let Some(kept) = read(dir) else { return install() };
    if let Err(why) = move_out(&kept, dir, &aside(dir)) {
        let _ = put_back(&kept, dir, false);
        return Err(why);
    }
    let outcome = install();
    if matches!(outcome, Ok(Outcome::Installed(_))) {
        let _ = fs::remove_file(dir.join(FILE));
        clear(&aside(dir));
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
    settle(dir)?;
    let kept = read(dir).ok_or(GONE)?;
    let part = kept.part().ok_or(GONE)?;
    let program = inside(dir, &part.path).filter(|p| is_file(p)).ok_or(GONE)?;
    let unchanged = part.unchanged(dir, Instant::now() + PATIENCE)?.is_some();
    let kind = match crate::setup::kind_of(&program, true) {
        Some(kind) if unchanged => kind,
        Some(_) => return Err(CHANGED.into()),
        None => {
            // The game's own program is there under that name now: the setup did run.
            let _ = fs::remove_file(dir.join(FILE));
            return Ok(Ran::default());
        }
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

/// Takes away what's left of a setup Quiver was closed during, as its app is uninstalled. Fails while it's still open.
pub fn forget(dir: &Path) -> Result<(), String> {
    clear(&aside(dir));
    if there(&aside(dir)) {
        return Err("This app's setup is still open. Close it, then uninstall the app.".into());
    }
    Ok(())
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
        let found = found(&out, false, true).unwrap().unwrap();
        record(&dir, Some(&found)).unwrap();
        dir
    }

    #[test]
    fn only_a_recognised_setup_thats_kept_on_windows_is_noted() {
        let root = tempfile::tempdir().unwrap();
        let out = root.path().join("nsis");
        file(&out.join("Game.exe"), NSIS);
        let found = |out: &Path, run_setup, windows| found(out, run_setup, windows).unwrap();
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
        record(&dir, Some(&noted("Game-b.exe", NSIS))).unwrap();
        assert!(!dir.join("Game-a.exe").exists() && dir.join("Game-b.exe").is_file());
        // The next release isn't a setup, and its program has the same name.
        file(&dir.join("Game-b.exe"), b"MZ the game");
        record(&dir, None).unwrap();
        assert!(dir.join("Game-b.exe").is_file() && !dir.join(FILE).exists());
        assert_eq!(run_with(&dir, &|_, _| panic!("nothing is kept")), Err(GONE.to_string()));
    }

    /// A record naming one file, holding `bytes`.
    fn noted(path: &str, bytes: &[u8]) -> Kept {
        let copy = tempfile::NamedTempFile::new().unwrap();
        fs::write(copy.path(), bytes).unwrap();
        Kept { program: path.into(), files: vec![Part { path: path.into(), sha256: crate::cache::hash_file(copy.path()).unwrap() }] }
    }

    fn installs(dir: &Path) -> Result<Outcome, String> {
        Ok(Outcome::Installed(Setup { program: None, location: dir.to_path_buf(), here: true }))
    }

    /// A link to a file or a folder; false where Windows won't make one without the right to.
    fn link(to: &Path, at: &Path) -> bool {
        #[cfg(unix)]
        std::os::unix::fs::symlink(to, at).unwrap();
        #[cfg(windows)]
        {
            let made = if to.is_dir() { std::os::windows::fs::symlink_dir(to, at) } else { std::os::windows::fs::symlink_file(to, at) };
            if let Err(e) = made {
                eprintln!("no links without the right to make them: {e}");
                return false;
            }
        }
        true
    }

    #[test]
    fn a_record_never_names_a_file_outside_the_folder() {
        let root = tempfile::tempdir().unwrap();
        let dir = kept(root.path(), &[("Game.exe", NSIS)]);
        let theirs = root.path().join("apps/theirs.exe");
        file(&theirs, NSIS);
        let whole = theirs.to_string_lossy().into_owned();
        for program in ["../theirs.exe", "", "/theirs.exe", "saves/../../theirs.exe", &whole] {
            fs::write(dir.join(FILE), serde_json::to_vec(&noted(program, NSIS)).unwrap()).unwrap();
            assert_eq!(run_with(&dir, &|_, _| panic!("never run")), Err(GONE.to_string()), "{program}");
            record(&dir, None).unwrap();
            assert!(theirs.is_file(), "nor deleted, by {program}");
        }
    }

    #[test]
    fn a_file_the_player_changed_or_put_there_is_never_run_moved_or_deleted() {
        let root = tempfile::tempdir().unwrap();
        let dir = kept(root.path(), &[("Game.exe", NSIS), ("settings.ini", b"theirs to change")]);
        // Their own setup under the kept one's name.
        file(&dir.join("Game.exe"), b"MZ their own: Nullsoft Install System");
        assert_eq!(run_with(&dir, &|_, _| panic!("never run")), Err(CHANGED.to_string()));
        record(&dir, None).unwrap();
        assert!(dir.join("Game.exe").is_file());
        // A record edited to name a save, and one of the download's files the player changed: both outlive the setup.
        file(&dir.join("Game.exe"), NSIS);
        file(&dir.join("settings.ini"), b"changed");
        let mut edited = noted("Game.exe", NSIS);
        for path in ["saves/slot1.sav", "settings.ini", VERSION_FILE] {
            edited.files.push(Part { path: path.into(), sha256: "0".repeat(64) });
        }
        write(&dir, &edited).unwrap();
        let ran = run_with(&dir, &|_, _| {
            assert!(dir.join("saves/slot1.sav").is_file() && dir.join("settings.ini").is_file());
            installs(&dir)
        });
        assert!(ran.unwrap().setup);
        assert_eq!(fs::read(dir.join("saves/slot1.sav")).unwrap(), b"save");
        assert_eq!(fs::read(dir.join("settings.ini")).unwrap(), b"changed");
        assert!(dir.join(VERSION_FILE).is_file() && !dir.join("Game.exe").exists());
    }

    #[test]
    fn a_record_that_cant_be_read_is_no_record() {
        let root = tempfile::tempdir().unwrap();
        let dir = kept(root.path(), &[("Game.exe", NSIS)]);
        for bytes in [b"".as_slice(), b"{", br#"{"program":"Game.exe","files":["Game.exe"]}"#] {
            fs::write(dir.join(FILE), bytes).unwrap();
            assert_eq!(run_with(&dir, &|_, _| panic!("never run")), Err(GONE.to_string()));
        }
        fs::remove_file(dir.join(FILE)).unwrap();
        // A folder by its name: an install says so rather than leaving a setup that Play would open.
        file(&dir.join(FILE).join("theirs.txt"), b"theirs");
        assert!(record(&dir, Some(&noted("Game.exe", NSIS))).is_err());
        assert!(dir.join(FILE).join("theirs.txt").is_file() && dir.join("Game.exe").is_file());
    }

    #[test]
    fn links_are_never_followed() {
        let root = tempfile::tempdir().unwrap();
        let dir = kept(root.path(), &[("Game.exe", NSIS)]);
        let outside = root.path().join("outside");
        file(&outside.join("record"), &fs::read(dir.join(FILE)).unwrap());
        for name in [FILE.to_string(), format!("{FILE}.part")] {
            let _ = fs::remove_file(dir.join(&name));
            if !link(&outside.join("record"), &dir.join(&name)) {
                return;
            }
            if name == FILE {
                assert_eq!(run_with(&dir, &|_, _| panic!("never run")), Err(GONE.to_string()));
            }
            record(&dir, Some(&noted("Game.exe", NSIS))).unwrap();
            assert!(is_file(&dir.join(FILE)), "a file of its own, through {name}");
            assert!(fs::read_to_string(outside.join("record")).unwrap().contains("Game.exe"));
        }
        // The folder a setup runs from, made to be somewhere else.
        file(&outside.join("theirs.txt"), b"theirs");
        assert!(link(&outside, &aside(&dir)));
        assert!(
            run_with(&dir, &|installer, _| {
                assert!(!crate::own_copy::is_link(installer.parent().unwrap()));
                installs(&dir)
            })
            .unwrap()
            .setup
        );
        assert!(outside.join("theirs.txt").is_file() && outside.join("record").is_file());
        // The program itself.
        let dir = kept(&root.path().join("second"), &[("Game.exe", NSIS)]);
        file(&outside.join("Game.exe"), NSIS);
        fs::remove_file(dir.join("Game.exe")).unwrap();
        assert!(link(&outside.join("Game.exe"), &dir.join("Game.exe")));
        assert_eq!(run_with(&dir, &|_, _| panic!("never run")), Err(GONE.to_string()));
        record(&dir, None).unwrap();
        assert!(outside.join("Game.exe").is_file());
    }

    #[test]
    fn a_folder_where_the_setup_goes_back_loses_neither() {
        let root = tempfile::tempdir().unwrap();
        let dir = kept(root.path(), &[("Game.exe", NSIS)]);
        let failed = run_with(&dir, &|_, _| {
            file(&dir.join("Game.exe/theirs.txt"), b"theirs");
            Err(CANCELLED.into())
        });
        assert!(failed.unwrap_err().contains("folder named Game.exe"));
        // Nor does trying again, or moving the app, before the folder's out of the way.
        assert!(run_with(&dir, &|_, _| panic!("never run")).is_err() && settle(&dir).is_err());
        assert!(dir.join("Game.exe/theirs.txt").is_file() && aside(&dir).join("Game.exe").is_file());
        fs::rename(dir.join("Game.exe"), dir.join("Theirs")).unwrap();
        settle(&dir).unwrap();
        assert_eq!(fs::read(dir.join("Game.exe")).unwrap(), NSIS);
        assert!(!aside(&dir).exists());
    }

    #[cfg(windows)]
    #[test]
    fn a_file_in_use_is_waited_for_and_then_left_as_it_was() {
        use std::os::windows::fs::OpenOptionsExt;
        let root = tempfile::tempdir().unwrap();
        let dir = kept(root.path(), &[("a.bin", b"part"), ("Game.exe", NSIS)]);
        // As antivirus software opens one: to itself, or letting others read it but not move it.
        for share in [0, 1] {
            let open = || fs::OpenOptions::new().read(true).share_mode(share).open(dir.join("Game.exe")).unwrap();
            let held = open();
            assert!(run_with(&dir, &|_, _| panic!("never run")).unwrap_err().contains("Game.exe is in use"));
            assert!(dir.join("a.bin").is_file() && dir.join("Game.exe").is_file() && !aside(&dir).exists());
            drop(held);
            // Let go of in a moment: it runs.
            let held = open();
            let soon = std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(300));
                drop(held);
            });
            assert_eq!(run_with(&dir, &|_, _| Err(CANCELLED.into())), Err(CANCELLED.to_string()));
            soon.join().unwrap();
        }
        // Still open from before Quiver closed: nothing is lost, and the app isn't half uninstalled.
        fs::create_dir(aside(&dir)).unwrap();
        fs::rename(dir.join("Game.exe"), aside(&dir).join("Game.exe")).unwrap();
        let held = fs::OpenOptions::new().read(true).share_mode(1).open(aside(&dir).join("Game.exe")).unwrap();
        assert!(run_with(&dir, &|_, _| panic!("never run")).is_err() && settle(&dir).is_err() && forget(&dir).is_err());
        assert!(aside(&dir).join("Game.exe").is_file());
        drop(held);
        forget(&dir).unwrap();
        assert!(!aside(&dir).exists());
    }

    #[cfg(windows)]
    #[test]
    fn a_setup_still_open_from_before_isnt_opened_twice() {
        let root = tempfile::tempdir().unwrap();
        let dir = kept(root.path(), &[("Game.exe", NSIS)]);
        fs::create_dir(aside(&dir)).unwrap();
        fs::remove_file(dir.join("Game.exe")).unwrap();
        // Running, though its file could be moved: any program that waits.
        let program = aside(&dir).join("Game.exe");
        fs::copy(Path::new(&std::env::var("SystemRoot").unwrap()).join("System32/ping.exe"), &program).unwrap();
        let mut open = std::process::Command::new(&program).args(["-n", "30", "127.0.0.1"]).stdout(std::process::Stdio::null()).spawn().unwrap();
        let tried = run_with(&dir, &|_, _| panic!("never run"));
        assert!(program.is_file() && !dir.join("Game.exe").exists());
        open.kill().unwrap();
        open.wait().unwrap();
        assert!(tried.unwrap_err().contains("Game.exe is in use"));
        settle(&dir).unwrap();
        assert!(dir.join("Game.exe").is_file() && !aside(&dir).exists());
    }
}
