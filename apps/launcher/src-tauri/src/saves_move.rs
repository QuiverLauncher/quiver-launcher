//! An app's save backups and what Quiver knows of its saves, taken over by the app that replaced its listing
//! (move-listing.ts). The saves themselves aren't touched: the game's folder stays where it is. Backups are kept by
//! app, so the new listing's folder gets a copy of each, checked file by file, and the old folder is only set aside
//! once every one is there. Nothing is deleted: the old set stays on the disk, under a name no app has.
//!
//! Each step can be done again: a copy that's there already is left as it is.
use crate::saves::{self, State};
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

const FAILED: &str = "Couldn't copy your save backups. Check the disk has space and try again.";

/// Whether each of `used` is among `places`, or in a folder that is.
fn covered(used: &[String], places: &[String]) -> bool {
    let inside = |a: &str, b: &str| !b.contains('*') && a.to_lowercase().starts_with(&format!("{}/", b.to_lowercase()));
    used.iter().all(|a| places.iter().any(|b| a == b || inside(a, b)))
}

/// What the new listing (`to`) remembers of the saves, whose game is now the old one's (`from`). `used`: the places the
/// old one's backups were of. `catalog`: the ones listed for the new one.
fn carried(from: State, to: State, used: &[String], catalog: &[String]) -> State {
    let mut state = State {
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
    };
    // Every place the saves were backed up from goes on being backed up, whatever the new listing names.
    let (places, _) = saves::places(&state, catalog);
    if !covered(used, &places) {
        let both = saves::merge(used, &places);
        state.chosen = if covered(used, &both) { both } else { used.to_vec() };
    }
    state
}

/// The same backup in `store`, whole.
fn there(store: &Path, at: u64, hash: &str) -> bool {
    saves::list(store).iter().any(|b| b.at == at && b.hash == hash && saves::verify(&store.join(&b.name)).is_some())
}

/// Copies one backup in among `to`'s as the app `id`'s, which is the only thing in it that changes. Where it went, or
/// none when it was there, or when it's damaged and no backup at all.
fn copy(file: &Path, to: &Path, id: &str) -> io::Result<Option<PathBuf>> {
    let mut archive = match zip::ZipArchive::new(fs::File::open(file)?) {
        Ok(archive) => archive,
        Err(zip::result::ZipError::Io(e)) => return Err(e),
        Err(_) => return Ok(None),
    };
    let Some(mut manifest) = saves::verify(file) else { return Ok(None) };
    if there(to, manifest.at, &manifest.hash) {
        return Ok(None);
    }
    manifest.app = id.to_string();
    // Never the name of one that's there.
    let mut number = manifest.at;
    while to.join(format!("{number}.zip")).exists() {
        number += 1;
    }
    let (temp, target) = (to.join(format!("{number}.zip.part")), to.join(format!("{number}.zip")));
    let written = (|| {
        let mut zip = zip::ZipWriter::new(fs::File::create(&temp)?);
        zip.start_file(saves::MANIFEST, zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated))?;
        zip.write_all(&serde_json::to_vec_pretty(&manifest).map_err(io::Error::other)?)?;
        for info in &manifest.files {
            zip.raw_copy_file(archive.by_name(&format!("{}/{}", info.place, info.path))?)?;
        }
        zip.finish()?.sync_all()?;
        let whole = saves::verify(&temp).is_some_and(|m| m.app == id && m.at == manifest.at && m.hash == manifest.hash);
        if !whole {
            return Err(io::Error::other("the copy isn't whole"));
        }
        fs::rename(&temp, &target)
    })();
    if written.is_err() {
        let _ = fs::remove_file(&temp);
    }
    written.map(|_| Some(target))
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

/// Copies every backup of the old listing (`from`) in among the new one's (`to`, the app `id`) and carries over what
/// Quiver knows of the saves. The old set is left as it is. When anything fails, the copies just made are taken away
/// again. How many backups were copied.
pub fn take_over(from: &Path, to: &Path, id: &str, used: &[String], catalog: &[String]) -> Result<usize, String> {
    let mut made = vec![];
    let done = (|| {
        fs::create_dir_all(to)?;
        for file in zips(from)? {
            made.extend(copy(&file, to, id)?);
        }
        let mut state = carried(saves::state(from), saves::state(to), used, catalog);
        // Both had backups: the next one mustn't push out all over the usual number at once.
        let count = saves::list(to).len();
        if count > saves::KEEP {
            state.keep = count;
        }
        saves::set_state(to, &state).map_err(io::Error::other)
    })();
    if done.is_err() {
        for copy in &made {
            let _ = fs::remove_file(copy);
        }
        return Err(FAILED.into());
    }
    Ok(made.len())
}

/// Sets the old listing's folder aside, once the new one has every backup in it. It isn't deleted.
pub fn retire(from: &Path, to: &Path) -> Result<(), String> {
    if !from.is_dir() {
        return Ok(());
    }
    if saves::list(from).iter().any(|b| saves::verify(&from.join(&b.name)).is_some() && !there(to, b.at, &b.hash)) {
        return Err("The new listing doesn't have every backup yet.".into());
    }
    // No app's folder has a dot in its name (`saves::store_name`).
    let name = from.file_name().unwrap_or_default().to_string_lossy().into_owned();
    let free = (1..).map(|n| from.with_file_name(format!("{name}.moved-{n}"))).find(|p| !p.exists());
    fs::rename(from, free.unwrap_or_default()).map_err(|e| e.to_string())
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

    #[test]
    fn every_backup_is_copied_checked_and_restorable_and_the_old_set_is_only_set_aside() {
        let w = world();
        let before = everything(&w.old);
        assert_eq!(take_over(&w.old, &w.new, "new", &places(), &places()).unwrap(), 2);
        assert_eq!(everything(&w.old), before, "the old set is as it was");
        assert_eq!(hashes(&w.new), hashes(&w.old));
        for b in saves::list(&w.new) {
            // The sync folder only takes a backup that names its app.
            assert_eq!(saves::verify(&w.new.join(b.name)).unwrap().app, "new");
        }
        retire(&w.old, &w.new).unwrap();
        assert!(!w.old.exists());
        assert_eq!(everything(&w.old.with_file_name("old.moved-1")).len(), before.len(), "set aside, not deleted");
        save(&w, "broken");
        let oldest = saves::list(&w.new).pop().unwrap();
        let known = places();
        let trust = Trust { known: &known, ..Default::default() };
        saves::restore(&w.new, &oldest.name, &w.roots, &[], &Stamp { app: "new", version: None, reason: "manual", os: "linux" }, &trust).unwrap();
        assert_eq!(fs::read_to_string(w.roots.app.join("saves/slot.sav")).unwrap(), "first");
    }

    #[test]
    fn doing_it_again_copies_nothing_twice() {
        let w = world();
        take_over(&w.old, &w.new, "new", &places(), &places()).unwrap();
        let (backups, state) = (hashes(&w.new), saves::state(&w.new));
        assert_eq!(take_over(&w.old, &w.new, "new", &places(), &places()).unwrap(), 0);
        assert_eq!((hashes(&w.new), saves::state(&w.new)), (backups, state));
    }

    #[test]
    fn a_failure_leaves_the_old_set_and_the_new_ones_own_backups_as_they_were() {
        let w = world();
        let before = everything(&w.old);
        // Nowhere to put them.
        fs::write(&w.new, "a file where the folder goes").unwrap();
        assert_eq!(take_over(&w.old, &w.new, "new", &places(), &places()).unwrap_err(), FAILED);
        fs::remove_file(&w.new).unwrap();
        // Part way: the copies are in, and what's known of the saves can't be written.
        save(&w, "the new one's own");
        back_up(&w, &w.new, "new");
        let own = hashes(&w.new);
        fs::create_dir_all(w.new.join("state.json/in the way")).unwrap();
        assert_eq!(take_over(&w.old, &w.new, "new", &places(), &places()).unwrap_err(), FAILED);
        assert_eq!(hashes(&w.new), own);
        assert_eq!(everything(&w.old), before);
        fs::remove_dir_all(w.new.join("state.json")).unwrap();
        assert_eq!(take_over(&w.old, &w.new, "new", &places(), &places()).unwrap(), 2);
    }

    #[test]
    fn the_old_set_stays_until_the_new_one_has_it_all() {
        let w = world();
        take_over(&w.old, &w.new, "new", &places(), &places()).unwrap();
        let one = saves::list(&w.new).remove(0);
        fs::remove_file(w.new.join(one.name)).unwrap();
        assert!(retire(&w.old, &w.new).is_err());
        assert_eq!(hashes(&w.old).len(), 2);
    }

    #[test]
    fn a_damaged_backup_is_left_behind_and_doesnt_stop_the_rest() {
        let w = world();
        fs::write(w.old.join("5.zip"), "not a zip").unwrap();
        assert_eq!(take_over(&w.old, &w.new, "new", &places(), &places()).unwrap(), 2);
        retire(&w.old, &w.new).unwrap();
        assert!(w.old.with_file_name("old.moved-1").join("5.zip").exists());
    }

    #[test]
    fn backups_both_had_are_all_kept_through_the_next_ones() {
        let w = world();
        for n in 0..saves::KEEP {
            save(&w, &format!("new {n}"));
            back_up(&w, &w.new, "new");
        }
        take_over(&w.old, &w.new, "new", &places(), &places()).unwrap();
        assert_eq!(saves::list(&w.new).len(), saves::KEEP + 2);
        save(&w, "after the move");
        back_up(&w, &w.new, "new");
        assert_eq!(saves::list(&w.new).len(), saves::KEEP + 2, "one went for the one that came, as ever");
    }

    #[test]
    fn the_places_the_saves_are_in_stay_known_whatever_the_new_listing_names() {
        let w = world();
        let other = vec!["app/other".to_string()];
        let found = State { found: places(), synced: Some("x".into()), anywhere: true, ..Default::default() };
        saves::set_state(&w.old, &found).unwrap();
        // The new one's own pick was for a game that isn't here any more.
        saves::set_state(&w.new, &State { chosen: vec!["app/gone".into()], synced: Some("y".into()), cloud_off: true, ..Default::default() }).unwrap();
        take_over(&w.old, &w.new, "new", &places(), &other).unwrap();
        let state = saves::state(&w.new);
        assert_eq!(saves::places(&state, &other).0, ["app/saves", "app/other"]);
        assert!(state.synced.is_none() && state.anywhere && state.cloud_off);
        // Listed for the new one too: the catalog's word goes on counting.
        let w = world();
        take_over(&w.old, &w.new, "new", &places(), &places()).unwrap();
        assert!(saves::state(&w.new).chosen.is_empty());
    }
}
