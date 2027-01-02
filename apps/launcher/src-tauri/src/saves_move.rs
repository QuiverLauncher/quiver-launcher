//! An app's save backups and what Quiver knows of its saves, taken over by the app that replaced its listing
//! (move-listing.ts). The saves themselves aren't touched: the game's folder stays where it is. Backups are kept by
//! app, so the new listing gets a copy of each, checked file by file.
//!
//! The copies wait in a folder of their own (the stage, `<new listing>.moving`) until the move counts, which is when
//! installs.json says so. Until then neither listing's backups change, and undoing it all is removing that folder
//! (`undo`). After it, `finish` puts them in place by renames alone and sets the old folder aside. It goes on from
//! wherever it was stopped, and the stage goes last, so no stage means it's done. While there is one, no app's oldest
//! backup makes way for a new one (`saves::kept`). Nothing of the player's is ever deleted or written over.
use crate::saves::{self, Manifest, State};
use std::cell::RefCell;
use std::fs;
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::rc::Rc;

const FAILED: &str = "Couldn't copy your save backups. Close other programs that may be using them, check the disk has space, and try again.";
/// Backups the move itself can add: one of the new listing's own places, and where another computer moved first, its
/// copy and the saves that one takes the place of. None of them pushes out one that was there.
const ROOM: usize = 3;

/// Whether each of `used` is among `places`, or in a folder that is.
fn covered(used: &[String], places: &[String]) -> bool {
    let inside = |a: &str, b: &str| !b.contains('*') && a.to_lowercase().starts_with(&format!("{}/", b.to_lowercase()));
    used.iter().all(|a| places.iter().any(|b| saves::same(a, b) || inside(a, b) || saves::fits(b, a)))
}

/// What the new listing (`to`) remembers of the saves, whose game is now the old one's (`from`). `used`: the places the
/// old one's backups were of. `catalog`: the ones listed for the new one.
fn carried(from: State, to: State, used: &[String], catalog: &[String]) -> State {
    // Backups from before a wider folder gave way to the ones in it (`saves::learn`) count as of those.
    let now = |place: &String| -> Vec<String> {
        let instead: Vec<String> = from.found.iter().filter(|f| covered(std::slice::from_ref(*f), std::slice::from_ref(place))).cloned().collect();
        if from.narrowed.contains(place) && !instead.is_empty() {
            instead
        } else {
            vec![place.clone()]
        }
    };
    let used = &used.iter().flat_map(now).collect::<Vec<_>>();
    let mut state = State {
        narrowed: [from.narrowed.clone(), to.narrowed].concat(),
        chosen: from.chosen,
        found: saves::merge(&from.found, &to.found),
        reported: to.reported,
        warned: to.warned,
        // Its own account and sync folder copies were never compared with these saves: the player is asked when both
        // have some.
        synced: None,
        folder_synced: None,
        cloud_off: from.cloud_off || to.cloud_off,
        anywhere: from.anywhere || to.anywhere,
        fine: from.fine,
        too_big: from.too_big,
        tree: from.tree.or(to.tree),
        keep: to.keep.max(from.keep),
        confirmed: from.confirmed,
        not_now: from.not_now,
        ask: from.ask,
        chosen_asked: from.chosen_asked,
        chosen_by_move: from.chosen_by_move,
    };
    // Every place the saves were backed up from goes on being backed up, whatever the new listing names.
    let (places, _) = saves::places(&state, catalog);
    if !covered(used, &places) {
        let both = saves::merge(used, &places);
        state.chosen = if covered(used, &both) { both } else { used.to_vec() };
        // Kept by the move, not picked by the player: still to be confirmed where Quiver asks first.
        state.chosen_by_move = true;
    }
    state
}

/// Whether a folder is there. An error for anything else by its name: a link's folder is somewhere else, and isn't
/// Quiver's to write in.
fn folder(path: &Path) -> io::Result<bool> {
    match fs::symlink_metadata(path) {
        Ok(at) if at.is_dir() => Ok(true),
        Ok(_) => Err(io::Error::other("a link or a file is where an app's backups go")),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e),
    }
}

fn beside(store: &Path, ending: &str) -> PathBuf {
    // No app's folder has a dot in its name (`saves::store_name`).
    store.with_file_name(format!("{}{ending}", store.file_name().unwrap_or_default().to_string_lossy()))
}

/// The first `<number>.zip` in a folder from `at` up that nothing has.
fn free(store: &Path, at: u64) -> PathBuf {
    (at..).map(|n| store.join(format!("{n}.zip"))).find(|p| fs::symlink_metadata(p).is_err()).unwrap_or_default()
}

/// Whether a folder has this very backup, whole. Two can have the same time and files and still be of other places. One
/// that can't be read isn't taken for it, so both are kept.
fn there(store: &Path, backup: &Manifest) -> io::Result<bool> {
    let same = |m: Manifest| Manifest { app: backup.app.clone(), ..m } == *backup;
    Ok(zips(store)?.iter().any(|file| saves::read_manifest(file).is_some_and(same) && saves::verify(file).is_some()))
}

/// The zips in an app's folder, named as its backups are.
fn zips(store: &Path) -> io::Result<Vec<PathBuf>> {
    let entries = match fs::read_dir(store) {
        Ok(entries) => entries,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(vec![]),
        Err(e) => return Err(e),
    };
    entries
        .map(|e| e.map(|e| e.path()))
        .filter(|path| !path.as_ref().is_ok_and(|p| p.file_name().is_none_or(|n| saves::backup_file(store, &n.to_string_lossy()).is_err())))
        .collect()
}

/// Starts a move to the app whose backups are in `to`: an empty stage. One left from a move that came to nothing
/// goes, as it only holds copies.
pub fn open(to: &Path) -> Result<PathBuf, String> {
    let stage = beside(to, saves::MOVING);
    let opened = (|| {
        folder(to)?;
        if folder(&stage)? {
            fs::remove_dir_all(&stage)?;
        }
        fs::create_dir_all(stage.parent().unwrap_or(&stage))?;
        fs::create_dir(&stage)
    })();
    opened.map(|_| stage).map_err(|_: io::Error| FAILED.into())
}

/// What the launcher knows of an app's saves, where not being able to read it isn't knowing nothing.
pub fn known(store: &Path) -> Result<State, String> {
    match fs::read(store.join("state.json")) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(FAILED.into()),
        _ => Ok(saves::state(store)),
    }
}

/// A file as it's read, and the first thing that went wrong in reading it. What reads a zip makes the same of a file
/// that another program holds as of one that's damaged, and only the second may be left behind.
struct Reading<R> {
    from: R,
    at: u64,
    len: u64,
    failed: Rc<RefCell<Option<io::Error>>>,
}

impl<R> Reading<R> {
    fn note<T>(&self, done: io::Result<T>) -> io::Result<T> {
        done.map_err(|e| {
            let kind = e.kind();
            if kind != io::ErrorKind::Interrupted {
                self.failed.borrow_mut().get_or_insert(e);
            }
            kind.into()
        })
    }
}

impl<R: Read> Read for Reading<R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let read = self.from.read(buf);
        let n = self.note(read)?;
        self.at += n as u64;
        Ok(n)
    }
}

impl<R: Seek> Seek for Reading<R> {
    fn seek(&mut self, to: SeekFrom) -> io::Result<u64> {
        // A damaged zip can name a place no file has. That's the zip's fault, not the disk's.
        let at = match to {
            SeekFrom::Start(n) => Some(n),
            SeekFrom::End(n) => self.len.checked_add_signed(n),
            SeekFrom::Current(n) => self.at.checked_add_signed(n),
        };
        let at = at.filter(|n| i64::try_from(*n).is_ok()).ok_or(io::ErrorKind::InvalidInput)?;
        let moved = self.from.seek(SeekFrom::Start(at));
        self.at = self.note(moved)?;
        Ok(at)
    }
}

type Whole<R> = (zip::ZipArchive<Reading<R>>, Manifest);

/// A backup that's whole (`saves::verify`), or none when what's in it is damaged. An error when it couldn't be read.
fn whole<R: Read + Seek>(mut from: R) -> io::Result<Option<Whole<R>>> {
    let len = from.seek(SeekFrom::End(0))?;
    from.rewind()?;
    let failed = Rc::new(RefCell::new(None));
    let found = zip::ZipArchive::new(Reading { from, at: 0, len, failed: failed.clone() }).ok().and_then(|mut archive| {
        let manifest = saves::verify_in(&mut archive)?;
        Some((archive, manifest))
    });
    let failed = failed.borrow_mut().take();
    failed.map_or(Ok(found), Err)
}

/// Copies one backup to the stage as the app `id`'s, which is the only thing in it that changes. One that's damaged
/// is no backup at all, and is left. One that can't be read is an error: it may be a good one.
fn copy(from: impl Read + Seek, stage: &Path, id: &str) -> io::Result<()> {
    let Some((mut archive, mut manifest)) = whole(from)? else { return Ok(()) };
    manifest.app = id.to_string();
    let target = free(stage, manifest.at);
    let mut zip = zip::ZipWriter::new(fs::File::create_new(&target)?);
    zip.start_file(saves::MANIFEST, zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated))?;
    zip.write_all(&serde_json::to_vec_pretty(&manifest).map_err(io::Error::other)?)?;
    for info in &manifest.files {
        zip.raw_copy_file(archive.by_name(&format!("{}/{}", info.place, info.path))?)?;
    }
    zip.finish()?.sync_all()?;
    if saves::verify(&target).as_ref() == Some(&manifest) {
        Ok(())
    } else {
        Err(io::Error::other("the copy isn't whole"))
    }
}

/// Fills an empty stage with a copy of every backup of the old listing (`from`), and with what the new one (`to`, the
/// app `id`) is to know of the saves. `own` backs the saves up into the stage from the places the new one will, so it
/// has a backup that reads as its own. Neither listing's folder is changed.
pub fn fill(
    stage: &Path,
    from: &Path,
    to: &Path,
    id: &str,
    used: &[String],
    catalog: &[String],
    own: impl FnOnce(&Path) -> Result<(), String>,
) -> Result<(), String> {
    let failed = |_: io::Error| FAILED.to_string();
    let old = zips(from).map_err(failed)?;
    let mut state = carried(known(from)?, known(to)?, used, catalog);
    let count = old.len() + zips(to).map_err(failed)?.len() + ROOM;
    if count > saves::KEEP {
        state.keep = state.keep.max(count);
    }
    saves::set_state(stage, &state).map_err(|_| FAILED)?;
    fs::OpenOptions::new().write(true).open(stage.join("state.json")).and_then(|f| f.sync_all()).map_err(failed)?;
    own(stage)?;
    let own = zips(stage).map_err(failed)?;
    for file in &old {
        fs::File::open(file).and_then(|from| copy(from, stage, id)).map_err(failed)?;
    }
    // The old listing's places are the new one's too: its newest backup does for both.
    for file in own {
        let Some(made) = saves::read_manifest(&file) else { continue };
        let same = |m: Manifest| (&m.places, &m.hash, &m.tree, &m.os) == (&made.places, &made.hash, &made.tree, &made.os);
        if zips(stage).map_err(failed)?.iter().any(|f| *f != file && saves::read_manifest(f).is_some_and(same)) {
            fs::remove_file(&file).map_err(failed)?;
        }
    }
    Ok(())
}

/// The rest of a move that counts: what's staged becomes the new listing's, beside its own. `aside`: the old one isn't
/// installed, and its folder is renamed. Done again, it goes on where it stopped.
pub fn finish(from: &Path, to: &Path, aside: bool) -> Result<(), String> {
    finish_by(from, to, aside, &mut || Ok(())).map_err(|e| format!("Couldn't finish moving the save backups: {e}"))
}

/// `step` comes before each change, for the tests to stop it there.
fn finish_by(from: &Path, to: &Path, aside: bool, step: &mut dyn FnMut() -> io::Result<()>) -> io::Result<()> {
    let stage = beside(to, saves::MOVING);
    if !folder(&stage)? {
        return Ok(());
    }
    folder(to)?;
    fs::create_dir_all(to)?;
    // First, as it says how many backups stay.
    let state = stage.join("state.json");
    if state.try_exists()? {
        step()?;
        fs::rename(&state, to.join("state.json"))?;
    }
    for file in zips(&stage)? {
        let backup = saves::verify(&file).ok_or_else(|| io::Error::other("a copy isn't whole"))?;
        step()?;
        if there(to, &backup)? {
            fs::remove_file(&file)?;
        } else {
            fs::rename(&file, free(to, backup.at))?;
        }
    }
    if aside && from.try_exists()? {
        step()?;
        let name = (1..).map(|n| beside(from, &format!(".moved-{n}"))).find(|p| fs::symlink_metadata(p).is_err());
        fs::rename(from, name.unwrap_or_default())?;
    }
    step()?;
    fs::remove_dir_all(&stage)
}

/// Takes away what moves that never counted left: every stage in the folder of all backups but those of `but`, whose
/// moves do.
pub fn undo(all: &Path, but: &[PathBuf]) -> Result<(), String> {
    for entry in fs::read_dir(all).into_iter().flatten().flatten() {
        let stage = entry.path();
        let ours = entry.file_name().to_string_lossy().ends_with(saves::MOVING) && folder(&stage).unwrap_or(false);
        if ours && !but.iter().any(|to| beside(to, saves::MOVING) == stage) {
            fs::remove_dir_all(&stage).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::saves::{Roots, Stamp, Trust};

    struct World {
        _dir: tempfile::TempDir,
        roots: Roots,
        old: PathBuf,
        new: PathBuf,
    }

    /// The old listing's game with two backups, in `app/saves`.
    fn world() -> World {
        let dir = tempfile::tempdir().unwrap();
        let roots = Roots { app: dir.path().join("apps/Old"), ..Default::default() };
        fs::create_dir_all(roots.app.join("saves")).unwrap();
        let world = World { roots, old: dir.path().join("saves/old"), new: dir.path().join("saves/new"), _dir: dir };
        for text in ["first", "second"] {
            save(&world, text);
            back_up(&world, &world.old, "old");
        }
        world
    }
    fn save(w: &World, text: &str) {
        fs::write(w.roots.app.join("saves/slot.sav"), text).unwrap();
    }
    fn places() -> Vec<String> {
        vec!["app/saves".into()]
    }
    fn back_up(w: &World, store: &Path, app: &str) {
        saves::backup(store, &places(), &w.roots, &[], &Stamp { app, version: Some("1.0"), reason: "played", os: "linux" }).unwrap().unwrap();
    }
    fn hashes(store: &Path) -> Vec<(u64, String)> {
        saves::list(store).into_iter().map(|b| (b.at, b.hash)).collect()
    }
    /// Every file in a folder and what's in it.
    fn everything(store: &Path) -> Vec<(PathBuf, Vec<u8>)> {
        let mut all: Vec<_> = fs::read_dir(store).into_iter().flatten().flatten().map(|e| (e.path(), fs::read(e.path()).unwrap_or_default())).collect();
        all.sort();
        all
    }
    /// The backups in a folder, whole, whichever listing's they say they are.
    fn backups(store: &Path) -> Vec<Manifest> {
        zips(store).unwrap().iter().filter_map(|f| saves::verify(f)).map(|m| Manifest { app: String::new(), ..m }).collect()
    }
    /// Everything up to where the move counts, as `saves_move` does it, with the new listing's places being `catalog`.
    fn stage(w: &World, catalog: &[String]) -> Result<(), String> {
        let stage = open(&w.new)?;
        saves::backup(&w.old, &places(), &w.roots, &[], &Stamp { app: "old", version: None, reason: "update", os: "linux" })?;
        fill(&stage, &w.old, &w.new, "new", &places(), catalog, |stage| {
            let (now, _) = saves::places(&saves::state(stage), catalog);
            saves::backup(stage, &now, &w.roots, &[], &Stamp { app: "new", version: None, reason: "update", os: "linux" }).map(|_| ())
        })
    }
    fn undo_all(w: &World) {
        undo(w.old.parent().unwrap(), &[]).unwrap();
    }

    #[test]
    fn a_folder_in_another_letter_case_is_covered_on_windows() {
        let of = |place: &str| vec![place.to_string()];
        assert!(saves::comparing(true, || covered(&of("app/Saves"), &of("app/saves"))));
        assert!(!saves::comparing(false, || covered(&of("app/Saves"), &of("app/saves"))));
    }

    #[test]
    fn every_backup_is_copied_checked_and_restorable_and_the_old_set_is_only_set_aside() {
        let w = world();
        let before = everything(&w.old);
        stage(&w, &places()).unwrap();
        finish(&w.old, &w.new, true).unwrap();
        for b in saves::list(&w.new) {
            // The sync folder only takes a backup that names its app.
            assert_eq!(saves::verify(&w.new.join(b.name)).unwrap().app, "new");
        }
        assert!(!w.old.exists());
        let aside = w.old.with_file_name("old.moved-1");
        assert_eq!(everything(&aside).into_iter().map(|f| f.1).collect::<Vec<_>>(), before.into_iter().map(|f| f.1).collect::<Vec<_>>(), "set aside as it was");
        assert_eq!(hashes(&w.new), hashes(&aside));
        save(&w, "broken");
        let oldest = saves::list(&w.new).pop().unwrap();
        let known = places();
        let trust = Trust { known: &known, ..Default::default() };
        saves::restore(&w.new, &oldest.name, &w.roots, &[], &Stamp { app: "new", version: None, reason: "manual", os: "linux" }, &trust).unwrap();
        assert_eq!(fs::read_to_string(w.roots.app.join("saves/slot.sav")).unwrap(), "first");
    }

    #[test]
    fn until_the_move_counts_neither_set_changes_and_undoing_it_leaves_no_trace() {
        let w = world();
        save(&w, "the new one's own");
        back_up(&w, &w.new, "new");
        saves::set_state(&w.new, &State { chosen: vec!["app/mine".into()], cloud_off: true, ..Default::default() }).unwrap();
        save(&w, "second");
        let (old, new) = (everything(&w.old), everything(&w.new));
        // Twice, as it's done again after the cloud's copies were looked at.
        stage(&w, &places()).unwrap();
        stage(&w, &places()).unwrap();
        assert!(everything(&w.old) == old && everything(&w.new) == new);
        // Cut short by a crash, or by what can't be written.
        let cut = beside(&w.new, saves::MOVING).join("7.zip");
        fs::write(cut, "half a cop").unwrap();
        undo(w.old.parent().unwrap(), &[w.new.clone()]).unwrap();
        assert!(beside(&w.new, saves::MOVING).exists(), "one that counts stays");
        undo_all(&w);
        undo_all(&w);
        assert!(everything(&w.old) == old && everything(&w.new) == new);
        assert_eq!(fs::read_dir(w.old.parent().unwrap()).unwrap().count(), 2);
    }

    #[test]
    fn a_move_that_comes_to_nothing_costs_no_backup() {
        let w = world();
        for n in 2..saves::KEEP {
            save(&w, &format!("{n}"));
            back_up(&w, &w.old, "old");
        }
        let before = hashes(&w.old);
        assert_eq!(before.len(), saves::KEEP);
        save(&w, "changed since");
        stage(&w, &places()).unwrap();
        // The player brings in the account's copy, then thinks better of it.
        save(&w, "the account's");
        stage(&w, &places()).unwrap();
        undo_all(&w);
        assert!(before.iter().all(|b| hashes(&w.old).contains(b)));
        assert_eq!(hashes(&w.old).len(), saves::KEEP + 2);
        // Backups go on as they always did.
        save(&w, "later");
        back_up(&w, &w.old, "old");
        assert_eq!(hashes(&w.old).len(), saves::KEEP);
    }

    #[test]
    fn stopped_before_any_step_it_is_finished_later_with_every_backup_of_both() {
        for stop in 0.. {
            let w = world();
            save(&w, "the new one's own");
            back_up(&w, &w.new, "new");
            save(&w, "second");
            // Of the same files from other places, so there's one of its own to put in place too.
            let catalog = vec!["app/more".to_string(), "app/saves".to_string()];
            stage(&w, &catalog).unwrap();
            let had: Vec<Manifest> = [backups(&w.old), backups(&w.new)].concat();
            let mut left = stop;
            let done = finish_by(&w.old, &w.new, true, &mut || {
                left -= 1;
                if left < 0 {
                    Err(io::Error::other("stopped"))
                } else {
                    Ok(())
                }
            });
            let all = || [&w.old, &w.new, &beside(&w.new, saves::MOVING), &beside(&w.old, ".moved-1")].into_iter().flat_map(|s| backups(s)).collect::<Vec<_>>();
            assert!(had.iter().all(|b| all().contains(b)), "stopped before step {stop}");
            if done.is_err() {
                // Played before it could be finished: nothing makes way for its backup.
                save(&w, "played meanwhile");
                back_up(&w, &w.new, "new");
            }
            for _ in 0..2 {
                finish(&w.old, &w.new, true).unwrap();
                undo(w.old.parent().unwrap(), &[]).unwrap();
            }
            let now = backups(&w.new);
            assert!(had.iter().all(|b| now.contains(b)), "finished after stopping before step {stop}");
            assert_eq!(now.len(), had.len() + 1 + usize::from(done.is_err()), "none twice");
            assert!(!w.old.exists() && !beside(&w.new, saves::MOVING).exists());
            if done.is_ok() {
                assert!(stop >= 6, "state, four copies, the old folder and the stage");
                return;
            }
        }
    }

    #[test]
    fn a_backup_of_the_new_ones_own_places_comes_with_it() {
        let w = world();
        // The same files by another way: the saves as they are now match no backup of the old one's.
        let catalog = vec!["app/more".to_string(), "app/saves".to_string()];
        stage(&w, &catalog).unwrap();
        finish(&w.old, &w.new, true).unwrap();
        let (now, _) = saves::places(&saves::state(&w.new), &catalog);
        let hash = saves::current_hash(&now, &w.roots, &[]).unwrap().unwrap();
        assert_eq!(saves::list(&w.new)[0].hash, hash);
        assert_eq!(backups(&w.new).len(), 3);
    }

    #[test]
    fn what_cant_be_written_or_backed_up_leaves_both_as_they_were() {
        let w = world();
        let before = everything(&w.old);
        // Nowhere to put them.
        fs::write(&w.new, "a file where the folder goes").unwrap();
        assert_eq!(stage(&w, &places()).unwrap_err(), FAILED);
        fs::remove_file(&w.new).unwrap();
        // The new one's places can't be backed up.
        let at = open(&w.new).unwrap();
        assert_eq!(fill(&at, &w.old, &w.new, "new", &places(), &places(), |_| Err("too big".into())).unwrap_err(), "too big");
        undo_all(&w);
        assert!(everything(&w.old) == before && !w.new.exists());
        stage(&w, &places()).unwrap();
        finish(&w.old, &w.new, true).unwrap();
        assert_eq!(hashes(&w.new).len(), 2);
    }

    #[test]
    fn two_backups_of_the_same_time_and_files_from_other_places_are_both_kept() {
        let w = world();
        let newest = zips(&w.old).unwrap().into_iter().max().unwrap();
        // The new listing's own, of another folder.
        let mut theirs = saves::verify(&newest).unwrap();
        theirs.places[0].template = "app/other".into();
        fs::create_dir_all(&w.new).unwrap();
        let mut zip = zip::ZipWriter::new(fs::File::create_new(w.new.join(newest.file_name().unwrap())).unwrap());
        zip.start_file(saves::MANIFEST, zip::write::SimpleFileOptions::default()).unwrap();
        zip.write_all(&serde_json::to_vec(&theirs).unwrap()).unwrap();
        zip.raw_copy_file(zip::ZipArchive::new(fs::File::open(&newest).unwrap()).unwrap().by_name("0/slot.sav").unwrap()).unwrap();
        zip.finish().unwrap();
        stage(&w, &places()).unwrap();
        finish(&w.old, &w.new, true).unwrap();
        let of: Vec<_> = backups(&w.new).into_iter().filter(|m| m.at == theirs.at).map(|m| m.places[0].template.clone()).collect();
        assert!(of.len() == 2 && of.contains(&"app/other".into()) && of.contains(&"app/saves".into()), "{of:?}");
    }

    #[cfg(unix)]
    #[test]
    fn nothing_is_written_through_a_link() {
        use std::os::unix::fs::symlink;
        let w = world();
        let theirs = w._dir.path().join("theirs");
        fs::create_dir_all(&theirs).unwrap();
        fs::write(theirs.join("file"), "keep").unwrap();
        // The folder itself, and the stage's.
        for link in [w.new.clone(), beside(&w.new, saves::MOVING)] {
            symlink(&theirs, &link).unwrap();
            assert_eq!(stage(&w, &places()).unwrap_err(), FAILED);
            undo_all(&w);
            assert_eq!(everything(&theirs).len(), 1);
            fs::remove_file(link).unwrap();
        }
        // A backup's own name, and the one it had while it was written: neither is taken.
        fs::create_dir_all(&w.new).unwrap();
        for file in zips(&w.old).unwrap() {
            let name = file.file_name().unwrap().to_string_lossy().into_owned();
            symlink(theirs.join("file"), w.new.join(&name)).unwrap();
            symlink(theirs.join("file"), w.new.join(format!("{name}.part"))).unwrap();
        }
        stage(&w, &places()).unwrap();
        // Made a link since: it isn't finished, and the old set stays.
        let real = w.new.with_file_name("elsewhere");
        fs::rename(&w.new, &real).unwrap();
        symlink(&real, &w.new).unwrap();
        assert!(finish(&w.old, &w.new, true).is_err());
        assert_eq!(hashes(&w.old).len(), 2);
        fs::remove_file(&w.new).unwrap();
        fs::rename(&real, &w.new).unwrap();
        finish(&w.old, &w.new, true).unwrap();
        assert_eq!(fs::read_to_string(theirs.join("file")).unwrap(), "keep");
        assert_eq!(hashes(&w.new).len(), 2);
    }

    #[test]
    fn the_old_folder_stays_when_its_app_was_installed_again() {
        let w = world();
        stage(&w, &places()).unwrap();
        finish(&w.old, &w.new, false).unwrap();
        assert_eq!(hashes(&w.old), hashes(&w.new));
    }

    #[test]
    fn a_damaged_backup_is_left_behind_and_doesnt_stop_the_rest() {
        let w = world();
        fs::write(w.old.join("5.zip"), "not a zip").unwrap();
        stage(&w, &places()).unwrap();
        finish(&w.old, &w.new, true).unwrap();
        assert_eq!(zips(&w.new).unwrap().len(), 2);
        assert!(w.old.with_file_name("old.moved-1").join("5.zip").exists());
    }

    /// Saves that don't get smaller in a zip, so a backup of them has a middle far from its directory.
    fn big() -> Vec<u8> {
        let mut n = 1u32;
        (0..300_000).map(|_| (n = n.wrapping_mul(1_664_525).wrapping_add(1_013_904_223), (n >> 24) as u8).1).collect()
    }

    #[cfg(windows)]
    #[test]
    fn a_backup_another_program_locked_part_of_stops_the_move() {
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::Storage::FileSystem::LockFile;
        let w = world();
        fs::write(w.roots.app.join("saves/slot.sav"), big()).unwrap();
        back_up(&w, &w.old, "old");
        let before = everything(&w.old);
        let newest = zips(&w.old).unwrap().into_iter().max().unwrap();
        let held = fs::File::open(&newest).unwrap();
        let middle = held.metadata().unwrap().len() as u32 / 2;
        assert_ne!(unsafe { LockFile(held.as_raw_handle() as _, middle, 0, 1000, 0) }, 0);
        assert!(saves::read_manifest(&newest).is_some(), "its directory can still be read");
        assert_eq!(stage(&w, &places()).unwrap_err(), FAILED);
        undo_all(&w);
        drop(held);
        assert!(everything(&w.old) == before && !w.new.exists());
        stage(&w, &places()).unwrap();
        finish(&w.old, &w.new, true).unwrap();
        assert_eq!(hashes(&w.new).len(), 3);
    }

    /// A file that can't be read at one place, as when another program holds that part of it.
    struct Held {
        file: io::Cursor<Vec<u8>>,
        at: u64,
        how: io::ErrorKind,
        met: Rc<RefCell<bool>>,
    }
    impl Read for Held {
        fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
            let from = self.file.position();
            if (from..from + buf.len() as u64).contains(&self.at) {
                *self.met.borrow_mut() = true;
                return Err(self.how.into());
            }
            self.file.read(buf)
        }
    }
    impl Seek for Held {
        fn seek(&mut self, to: SeekFrom) -> io::Result<u64> {
            self.file.seek(to)
        }
    }

    #[test]
    fn a_backup_that_cant_be_read_somewhere_is_never_taken_for_a_damaged_one() {
        let w = world();
        fs::write(w.roots.app.join("saves/slot.sav"), big()).unwrap();
        back_up(&w, &w.old, "old");
        let bytes = fs::read(zips(&w.old).unwrap().into_iter().max().unwrap()).unwrap();
        let stage = open(&w.new).unwrap();
        let (len, mut stopped) = (bytes.len() as u64, 0);
        // Its start, its manifest, the saves in the middle and its directory at the end, under the kinds a zip's reader
        // gives to damage too.
        for at in (0..20).map(|n| n * len / 20).chain([40, 100, len - 60, len - 1]) {
            for how in [io::ErrorKind::Other, io::ErrorKind::PermissionDenied, io::ErrorKind::UnexpectedEof, io::ErrorKind::InvalidData] {
                let met = Rc::new(RefCell::new(false));
                let copied = copy(Held { file: io::Cursor::new(bytes.clone()), at, how, met: met.clone() }, &stage, "new");
                // A few bytes are never looked at, such as a second copy of a file's name.
                assert_eq!(copied.is_err(), *met.borrow(), "{how:?} at {at} of {len}");
                stopped += usize::from(copied.is_err());
                for made in zips(&stage).unwrap() {
                    assert!(copied.is_ok());
                    fs::remove_file(made).unwrap();
                }
            }
        }
        assert!(stopped >= 20 * 4, "{stopped}");
        copy(io::Cursor::new(bytes), &stage, "new").unwrap();
        assert_eq!(zips(&stage).unwrap().len(), 1);
    }

    #[test]
    fn a_backup_damaged_anywhere_doesnt_stop_the_move() {
        let w = world();
        fs::write(w.roots.app.join("saves/slot.sav"), big()).unwrap();
        back_up(&w, &w.old, "old");
        let bytes = fs::read(zips(&w.old).unwrap().into_iter().max().unwrap()).unwrap();
        let len = bytes.len();
        // Older than the good ones: cut short, other bytes in the middle, and a directory that points nowhere.
        fs::write(w.old.join("5.zip"), &bytes[..len / 2]).unwrap();
        for (name, at) in [("6.zip", len / 2), ("7.zip", len - 6)] {
            let mut bad = bytes.clone();
            bad[at..at + 4].iter_mut().for_each(|b| *b = !*b);
            fs::write(w.old.join(name), bad).unwrap();
        }
        stage(&w, &places()).unwrap();
        finish(&w.old, &w.new, true).unwrap();
        assert_eq!(hashes(&w.new).len(), 3);
        assert_eq!(zips(&beside(&w.old, ".moved-1")).unwrap().len(), 6);
    }

    #[test]
    fn what_is_known_of_the_saves_is_never_dropped_for_not_being_readable() {
        for of in ["old", "new"] {
            let w = world();
            // A folder by its name can't be read on any system.
            fs::create_dir_all(w.old.with_file_name(of).join("state.json")).unwrap();
            assert_eq!(stage(&w, &places()).unwrap_err(), FAILED);
        }
    }

    #[test]
    fn backups_both_had_are_all_kept_through_the_next_ones() {
        let w = world();
        for n in 0..saves::KEEP {
            save(&w, &format!("new {n}"));
            back_up(&w, &w.new, "new");
        }
        save(&w, "second");
        stage(&w, &places()).unwrap();
        finish(&w.old, &w.new, true).unwrap();
        let had = hashes(&w.new);
        assert_eq!(had.len(), saves::KEEP + 2);
        // What the move itself can add pushes none out. After that one goes for each that comes, as ever.
        for n in 0..ROOM {
            save(&w, &format!("after the move {n}"));
            back_up(&w, &w.new, "new");
            assert!(had.iter().all(|b| hashes(&w.new).contains(b)));
        }
        save(&w, "later");
        back_up(&w, &w.new, "new");
        assert_eq!(hashes(&w.new).len(), saves::KEEP + 2 + ROOM);
    }

    #[test]
    fn the_places_the_saves_are_in_stay_known_whatever_the_new_listing_names() {
        let w = world();
        let other = vec!["app/other".to_string()];
        let found = State { found: places(), synced: Some("x".into()), anywhere: true, ..Default::default() };
        saves::set_state(&w.old, &found).unwrap();
        // The new one's own pick was for a game that isn't here any more.
        saves::set_state(&w.new, &State { chosen: vec!["app/gone".into()], synced: Some("y".into()), cloud_off: true, ..Default::default() }).unwrap();
        stage(&w, &other).unwrap();
        finish(&w.old, &w.new, true).unwrap();
        let state = saves::state(&w.new);
        assert_eq!(saves::places(&state, &other).0, ["app/saves", "app/other"]);
        assert!(state.synced.is_none() && state.anywhere && state.cloud_off);
        // Kept by the move, not picked by the player: where Quiver asks first, it still does.
        let (now, from) = saves::places(&state, &other);
        assert!(saves::waits(true, &state, &now, from) && !saves::waits(false, &state, &now, from));
        // Listed for the new one too: the catalog's word goes on counting.
        let w = world();
        stage(&w, &places()).unwrap();
        finish(&w.old, &w.new, true).unwrap();
        assert!(saves::state(&w.new).chosen.is_empty());
    }

    #[test]
    fn a_place_with_a_star_for_a_folder_covers_each_of_them() {
        let of = |all: &[&str]| all.iter().map(|p| p.to_string()).collect::<Vec<_>>();
        let listed = of(&["app/profiles/*/saves"]);
        assert!(covered(&of(&["app/profiles/default/saves", "app/profiles/two/saves"]), &listed) && covered(&listed, &listed));
        assert!(!covered(&of(&["app/profiles/default"]), &listed) && !covered(&listed, &of(&["app/profiles/default/saves"])));
        // The new listing names one profile's folder: every other goes on being backed up.
        let state = carried(State::default(), State::default(), &listed, &of(&["app/profiles/default/saves"]));
        assert!(state.chosen.contains(&listed[0]) && state.chosen_by_move);
    }

    #[test]
    fn a_folder_that_gave_way_to_the_one_in_it_isnt_brought_back_by_a_move() {
        let of = |all: &[&str]| all.iter().map(|p| p.to_string()).collect::<Vec<_>>();
        let from = State { found: of(&["app/data/saves", "app/data/settings.json"]), narrowed: of(&["app/data"]), ..Default::default() };
        let used = of(&["app/data", "app/data/saves"]);
        let state = carried(from.clone(), State::default(), &used, &[]);
        assert_eq!((state.found, state.narrowed), (from.found.clone(), from.narrowed.clone()));
        assert!(state.chosen.is_empty());
        // Listed elsewhere for the new one: what's in the old backups goes on being backed up, in the narrower places.
        let state = carried(from.clone(), State::default(), &used, &of(&["app/other"]));
        assert_eq!(state.chosen, of(&["app/data/saves", "app/data/settings.json", "app/other"]));
        assert_eq!(saves::trusted(&state, &state.chosen, "you").last().unwrap(), "app/data");
    }
}
