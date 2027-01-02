# Cloud saves

A signed-in player's save backups are also kept with their Quiver account, so they follow them to another
computer. It rides on save backups (`apps/launcher/src-tauri/src/saves.rs`): the copy sent is a backup's own zip,
and a copy from the account is taken in as a backup and put in place by the same Restore, with the same checks.

A player who'd rather not use an account, or wants a second place, can have backups kept in a folder of their own
that Dropbox, OneDrive or Syncthing syncs: see [Sync folder](sync-folder.md).

## What is sent

One zip per backup: the save files and a manifest naming the app, when the backup was made, the app's version, the
computer's name and system, each save folder as a path under one of the system's folders (`app/saves`,
`localData/Game`) or, for one the player chose elsewhere, its full path, and a checksum of every file. Nothing else
from the computer.

It goes straight to quiverlauncher.com's private storage through a link the site signs for that one file, which
works for 2 minutes. The site keeps the record: which account, which app, the size, the checksum, the computer's
name. Only that account can list, download or remove its copies.

Only apps from the catalog have cloud saves, only while signed in, and not for an app or a launcher it's switched
off for (Settings, or the app's Saves tab). An app whose save folder waits for the player's OK sends nothing
([Confirming the save folder](#confirming-the-save-folder)).

## When

- **After a backup** (after playing, before an update or an uninstall, or "Back up now"): the backup is sent
  (`sendBackup` in `apps/launcher/src/cloud-saves.ts`). If the account already has the same saves, nothing is
  uploaded.
- **Before an app starts** (`beforePlay`): the account's newest copy is compared with the saves on the computer.

| Saves here | Account's newest copy | What happens |
| --- | --- | --- |
| The same | | The app starts |
| None yet, or unchanged since they last matched | Different | The copy is downloaded and put in place, then the app starts |
| Changed since they last matched | What they last matched | The app starts; these go up after playing |
| Changed | Changed too, or they never matched | The player chooses which to keep |

"Last matched" is one checksum per app, kept beside its backups (`state.json`, `synced`). Putting a copy in place
first backs up the saves that are there, so either choice can be undone from the Saves tab.

A copy made by a newer version of the app than the one installed is never put in place by itself before play
(`fromNewer`): an older app may not load it, or may write over it. The same question says both versions, and when
the app has an update it offers it first ("Update to v1.1.0"), which starts nothing and leaves the saves as they
are; after the update, Play puts the copy in place as usual. Only at play: a restore from the Saves tab is the
player's own choice and isn't asked about. Versions compare as numbers; one that isn't a number never asks.

A copy made on another system (Windows, Linux, macOS) is only put in place by itself when the app's saves load on any
system. The catalog's word counts, yes or no. Where it doesn't say, the player can switch on "These saves work on my
other systems too" in the app's Saves tab, shown while cloud saves or a sync folder are in use. That switch is kept
with the app's backups on the computer (`anywhere` in its `state.json`), so each computer says it for itself. The
player can still restore any copy from the Saves tab.

The check never holds an app back for long: when the account can't be reached within a few seconds, the app starts
with the saves on the computer.

## A `*` for a folder in the catalog

A catalog location can name every folder in one with a `*`: `app/profiles/*/saves` is each profile's saves, and
`app/profiles/*/modpacks/*/saves` each of its mod packs'. The rules are in `valid_template` (`saves.rs`), and the same
on the website (`savePathError` and `sensitiveSaveError` in `convex/saveLocations.ts`):

- The `*` is the folder's whole name, with at most two in a location, and never the last part. A `*` within the last
  part (`saves/*.sav`) is a pattern for files, as before.
- What's before it must be a folder that could be a location itself: not `data/*`, nor one every app shares
  (`documents/My Games/*`). Staff name the app's own folder first. None for a folder picked on Android.

On the computer (`expand`, `current`):

- **Each folder is a place of its own.** A backup names it in full (`app/profiles/default/saves`) and never holds the
  `*`, so a launcher from before this can restore it, and a backup naming a `*` is refused.
- **Every rule for a place holds for what it stands for.** Links aren't followed from the first `*` on, in a backup or
  a restore. Before it, the app's own folder may be a link (the app's folder itself, or the first folder that's its own
  in the system's, like `.config/game`), and so may what's above it: players move a whole one to another disk. A link
  below that is followed only while it leads to somewhere in that folder (`stays_in_own_folder`). Folders for keys are left out. The size and file limits of one place count for all its folders together.
- **At most 16 places fit in a backup.** With more, no backup is made and the Saves tab says the folder is too big:
  a profile is never left out unsaid.
- **A restore touches only the folders the backup names.** A profile made since, or only on this computer, stays as it
  is. So a profile deleted on one computer comes back from another that still has it.
- **Two folders that differ only in capitals** (`Anna` and `anna`) are never mixed. Where the disk takes them for one, a
  backup with both isn't restored, nor one with `Anna` where `anna` is. The disk is asked, not the system.
- **The folders' names count in the checksum** the account and the sync folder know the saves by (`Manifest::id`), so a
  renamed profile is a change. The names are kept in the manifest (`key`) beside the location's number, which is the
  same on every system. A folder with no saves isn't a place, and changes nothing. Apps with no such location keep the
  checksum they had.
- **A backup from before the location had a `*`** keeps its own checksum. While the saves are the same files in the same
  folders, they go by it (`current_known`), so nothing is sent again or asked about until they change.
- **On another system** each name goes where that system's location has its `*` (`moves`), when both have as many.
- **Confirming the location confirms all its folders**, also ones made later.

Launchers up to 4.4 leave such a location out. When it's all an app has for a system, they use what they found
themselves. When there are others, they use only those.
They can restore a backup made with one, but not take it from the account ("couldn't be downloaded whole", and the saves
stay as they are) or see it in the sync folder, as they know backups only by the checksum without names.

## Which folder Quiver finds

For an app with no places in the catalog and none the player chose, Quiver looks at what the app wrote while it ran
(`watch_end` in `saves.rs`).

- **A folder named for saves wins.** When a written file is in a folder called `saves`, `SaveGames`, `save_data` or the
  like (`SAVE_DIRS`), that folder is the place, inside the app's folder and in the system's folders alike. Folders
  named so for other profiles beside it are places too.
- **Otherwise it's by size:** the highest folder over the file that's small and has no programs in it, or the file.
- **What else was written** next to a folder named for saves is found as a place of its own, a folder or a file, and
  never as the folder around them all. When that makes more than 8 places, the folder around them is used instead.

An app Quiver already remembers a wider folder for changes over the next time it writes to the folder named for saves
(`learn`). Every save file the wider folder was backing up stays backed up, as a place of its own if need be, and the
wider folder stays when that would take more than 8 places. It also stays when the player confirmed it or said "These
are my saves", or when a path in it is too long to be a place. Older backups of it still go back without a question
(`narrowed` in `state.json`, `trusted`). When one puts saves back that none of the places hold, the wider folder is a
place again (`widen`), until the app next saves.

With usage data on, found folders are reported once each. One with a profile's name in its path
(`profiles/Anna/saves`), or the name of the player's account on the computer, is left out.

## Confirming the save folder

"Ask me before using a save folder" (Settings, Apps, Saves; off by default, computers only) holds an app's backups on
the computer until the player has confirmed the folder they come from. With it off, nothing here applies.

It's about folders the catalog names or Quiver found. One the player chose is already their answer. After such an app
closes, Quiver shows each place, where it came from, and "Use this folder", "Choose another folder" and "Not now"
(`save-folder-ask.ts`, and TV mode's own dialog). When no folder was found, it asks for one. It asks about one app that
closed, never the whole library, and not while an app runs, over another dialog, or in a window that isn't on screen.
A Quiver a shortcut started doesn't open one to ask; the question is kept (`ask` in `state.json`) for the next time the
player has Quiver open.

While an app waits:

- Backups on the computer carry on, marked `unconfirmed`, and the Saves tab says "Folder not confirmed". Restoring one
  works as ever, and the app starts as ever.
- Nothing goes to the account or the [sync folder](sync-folder.md), and nothing from either is put in place before Play.
  The Rust side refuses to send (`sendable` in `saves.rs`), whichever way it was asked to.

Which apps wait is worked out in one place (`waits` in `saves.rs`) from the setting and what the player confirmed:

- **Only the player's click on this computer confirms.** A downloaded copy, the catalog or a link never does. What was
  confirmed is kept in `state.json` (`confirmed`) as the set of places, apart from `chosen`, so catalog updates still
  apply. When the set changes, the app waits again.
- **Letter case** doesn't make another place on Windows (`same` in `saves.rs`), whatever the language: a folder renamed
  or listed with other capitals isn't asked about or backed up twice. Places keep the spelling they were written with.
  On Linux, also for a Windows app in Wine, and on macOS, whose disk can tell them apart, they stay two places.
- **"Not now"** is remembered for that set of places (`not_now`). It's asked again only when the set changes or a folder
  is found.
- **Confirming isn't "These are my saves".** When the files don't look like saves, uploads by themselves stay paused
  until the player says that too. This goes for a folder chosen or confirmed through the question, and stays so with
  the setting off again. Folders chosen before the setting was on are left as they were.
- **A folder chosen in the question** goes through `saves_choose`, with the same refusals and the limits on size, type
  and number of files. Outside the system's folders, such as on another drive, one in a folder for keys or for programs
  that start by themselves is refused too (`NEVER_ANYWHERE`). Its path isn't reported to Quiver staff or the catalog,
  unless the player ticks the box for it (below).
  The player's own backups do record it, in full when it's outside the system's folders, and so do their cloud copies
  and sync folder.
- **The same files in another folder** are backed up again while the setting is on, so the folder the player picked has a
  backup that can be sent.

Confirming sends the newest backup once, unless the account has a newer copy from another computer: then Play asks
which to keep. "These are my saves" sends by the same rule. Whether an app waits is looked at again as a copy is put in
place before Play, so turning the setting on meanwhile counts. Turning the setting off ends the wait for every app.

## Telling Quiver a suggestion was wrong

When the player chooses a folder in place of one the catalog names or Quiver found, they can tell Quiver the suggestion
was wrong: in the question once the folder is chosen, beside the folder on the Saves tab, and in TV mode
(`save-correction.ts`). The folder is in use straight away, whatever they answer.

- **The box starts unticked every time**, and that it was ticked is never kept. Nothing is sent unless it's ticked and
  the player presses Done. Closing it, Escape or Back sends nothing.
- **What's shown is what's sent.** `correction` in `saves.rs` makes the request's body as the choice is made, before the
  suggestion is replaced, and the window shows that value: the app, the system, who suggested it ("catalog" or
  "found"), the suggested folders and the player's. From the catalog, the folders are its own list for that system, the
  first 8 in its order and spelling, as the site only counts those.
- **The player's folder is left out**, and the text says so, when it's outside the system's folders or the app's, or is
  the app's whole folder, or when its path could name the player: a folder called after their account on the computer,
  one in a Wine prefix's users, a long number or code, or an address. Other names a player made, such as a profile's,
  can't be told apart, so they're shown and sent. Found folders with such names are left out too, as are lone files.
- **Who it's offered to:** players who share usage data, on a computer, for a catalog app. The setting is looked at again
  as it's sent. Not offered when nothing was suggested, when the player had chosen a folder before, or when they chose
  the suggested folder again (by the same letter case rule as above).
- **Sent once.** It goes to one host and isn't tried again or kept for later. When it fails the player is told, and their
  folder stays. It has no account, sign-in or identifier for the computer.

## From a shortcut

A desktop shortcut, and a Steam shortcut made with **Launch through Quiver**, start the game through Quiver
(`apps/launcher/src-tauri/src/shortcut_play.rs`), so the same happens as with Play: the saves are brought in line
before the game starts, and backed up and sent after it closes. The shortcut runs `quiver --launch <app>`. That finds
the Quiver that's open, or starts one with no window, which works out the game's command as Play would, with the
player's launch options as they are now. Anything the player adds to the shortcut's own arguments goes after the
game's.

The shortcut starts the game itself, not Quiver: Steam ties its overlay, the shortcut's controller settings, its
"playing" status and its Stop to the program it started and what that starts. A game started by another program has
none of them, and Game Mode doesn't show it at all.

**Bypass Quiver (no cloud saves)** instead writes a Steam shortcut naming the game itself. Steam's overlay, controller
settings, "playing" status and Stop belong to the game, but no saves are brought in or backed up and sent. On Linux a
Windows game in one of these shortcuts keeps Steam's own Proton.

- **A question to ask** (both sides changed): a Quiver the shortcut started shows its window for it, then hides it
  again. In Game Mode that works because that Quiver runs among the shortcut's processes, which Game Mode shows.
- **What Play would ask first:** for the player's copy of the game, the window shows the same question, and setting it
  up, Play without it and "I've already set it up" all start the game through the shortcut; Cancel tells it not to.
  With several programs, the shortcut starts the first; for the program a Windows installer put somewhere, it says to
  play it from Quiver once.
- **Steam's Stop (Windows)** ends the shortcut and the game at once. A Quiver the shortcut starts there runs outside
  Steam's processes, so it's still there to back up and send the saves.
- **Steam's Exit Game (Linux)** asks the shortcut's processes to stop and ends them two seconds later. The shortcut
  starts a Quiver outside Steam's processes at once (`systemd-run --user`, or `flatpak run` on the host for the Flatpak)
  with `--upload-saves`, which backs up the saves once the game has closed, sends them and quits. Offline, the backup
  waits on the computer, and the next start of the app sends it.

Shortcuts made by earlier versions that name the game itself, and desktop shortcuts, are left as they are: Quiver
doesn't change a shortcut without being asked. Pick **Launch through Quiver** or **Bypass Quiver (no cloud saves)**
again to change one; picking the kind it already has leaves Steam's files as they are and says "That shortcut
already exists." The change keeps the shortcut's name, artwork, collections and play time. While Steam is open,
Quiver writes it once Steam closes, so it takes effect the next time Steam starts; a change an earlier version left
waiting is discarded when Quiver starts. On Windows the running Quiver waits for Steam to close itself, one wait for
everything queued, and picks it up again when it next starts if it was closed first; on Linux and macOS a separate
copy of Quiver waits. Selecting several apps and picking **Add selected to Steam** does the same for each installed
one, saying together what happened to them: their artwork is fetched several games at a time, and Steam's file is
written once for the whole selection, with one backup.

A Quiver a shortcut started quits once the saves are sent, unless the player opened its window. Each step is noted in
`quiver.log` ("shortcut: …"). Quiver listens for
shortcuts on 127.0.0.1, at a port written to `shortcuts.json` in its data folder with a token only the player's own
programs can read.

## Limits

The site sets them, and the launcher shows what the site says: by default 250 MB an account, the 5 newest copies of
each app, 100 MB a copy. Quiver can change them, give one app a bigger copy or one account more room. Over the limit,
the backup stays on the computer and the Saves tab says the account is full.

Quiver can also pause uploads for everyone, or stop one account's. Nothing is sent then, and the launcher says which
it is. Copies already in the account can still be restored and removed, and backups on the computer carry on.

## When a backup doesn't get there

A send that fails (no connection, the site busy, an upload cut off) is tried again after 1, 5, 15 and 60 minutes
(`retries` in `cloud-saves.ts`). After that the next backup, or the next start of the app, sends what's newest.

When the account has no room, the backup stays on the computer and the launcher says so once, in a dialog with two
ways to make room: "Free up space" opens Settings at Cloud saves, and "Turn off cloud saves" for the app keeping the
most switches it off on this computer and removes its copies from the account. It isn't said again until a backup
gets there. Once copies are removed in the launcher, the backups that didn't fit are sent by themselves.

## The whole account

Settings has a Cloud saves section (`cloud-saves-page.tsx`) with everything the account keeps: a bar of the room used
and each app that has copies, biggest first, with how many copies, their size, and when and from which computer it
last synced. An app opens to its copies. Any copy can be removed, and all of an app's after a question. For an app
installed on this computer, a copy can be restored, its saves sent now, and its save folder opened. The switch for
cloud saves as a whole is there too.

## Safety

A copy from the account is treated as a file from a stranger: the site never looks inside one, so anyone who got
into the account, or the storage behind it, could have put it there. It goes through the same checks as any backup
being restored (`restore` in `saves.rs`):

- **It never chooses where its files go.** A backup names the places its saves were in, but files are only written
  into places this computer already keeps the app's saves in: the folder the player chose, the catalog's, or the
  ones the launcher found here. A backup that names another folder is not restored by itself. The player is shown
  the folder as it is on this computer and agrees to it first (before play, in the "which saves" question), and
  only a folder inside the app's own, or one named like the app, can be offered at all. Agreeing remembers the
  folder as a place the app saves. A downloaded copy sets no save places by itself.
- Never a folder that holds keys, another program's data, or files a system runs when it starts, however the name
  is written (a dot or a space at the end, or Windows's short names, are refused).
- Only files that pass as saves, each checked against its checksum. Programs, scripts and shortcuts are never
  backed up, removed or put back, so a backup can't swap the script an app starts with.
- No more than saves hold: a backup naming too many files, or too much in them, isn't unpacked.

A copy that isn't whole, or isn't the one asked for, is thrown away and the saves on the computer are left as they
were.

## Android

Android keeps an app's files from other apps, so save backups there reach an app's saves in one of two ways, and
nowhere else (`saves_at`, `saves_reach` in `lib.rs`; `SavesPlugin.kt`):

- **Shared storage** (root `storage`): a folder of the device's own storage the catalog names, like `SOH/Save`. The
  player allows Quiver all files access once, on the Saves tab; Quiver then reads it like any folder.
  `Android/data` and `Android/obb` are refused: Android keeps those from other apps whatever is allowed.
- **A picked folder** (root `picked`): a folder the player picks in Android's file picker, where an app can offer
  its own files (a documents provider). Android only lets it be read through itself, so its save files are copied
  to `saves/<app>/picked` (`pull`) before a backup or a comparison, and copied back after a restore (`push`), by the
  same rules for what a save is (`saves::tree_rules`). The catalog can name places inside it (`picked/save`); a
  folder the player picks for an app the catalog says nothing of is the place itself (`picked`).

A place Quiver isn't let read yet is an error, never a place with no saves: nothing is backed up, compared or put in
place until the player allows it, and the app starts as it is. A backup remembers which picked folder it was of
(`Manifest.tree`) and isn't restored into another.

Android doesn't say when an app closes, so the backup after playing is made when the player comes back to Quiver.
A copy made on Android can be used on a computer, and a computer's on Android, when the catalog says the app's saves
load on any system and lists its places on both, as many on each (`acrossAndroid`). An app's Android build keeps its
saves in other places, so a backup from the other system is put in this system's place for the same saves: the
catalog's places pair up in the order they're listed, a system's first with the other's first (`moves` in saves.rs).
Without that the two stay apart in the account. The player's "These saves work on my other systems too" is about
their computers and isn't offered on Android. There is no sync folder on Android, and nothing about where apps save is reported from it.

## An app moved to its new listing

When staff name the listing that replaced an archived one, the player can move their install to it from the old one's
page (`apps/launcher/src/move-listing.ts`). Copies in the account belong to one listing, so:

- **Before the move**, once the new listing was found, the saves here are backed up and then brought in line with the old
  listing's copies, with the same check and question as Play (`inLineBefore`). The site says `allowed: false` for an
  archived app, which Play leaves at that; the move reads the copies anyway. It never sends or removes any there. The
  account and the sync folder are each checked on their own. When one can't be, nothing is moved until the player, told
  which, says to go on without the check; signed out, the question says so from the start.
- **The backups on the computer** are copied, each checked, to a folder of their own, `<new app>.moving`
  (`saves_move.rs`). With them goes a backup of the saves as the new listing's places read them. Neither listing's own
  backups change, and none is dropped for a newer one while that folder is there. The move counts once `installs.json`
  says so. Until then everything is undone by removing that folder.
- **Once it counts**, the library, playlists and settings follow, the copies are put in among the new listing's, and the
  old set is set aside as `<app>.moved-1` beside it. Nothing of the player's is deleted. The app's `unfinishedMove` says
  this is left to do, and goes last: what failed, or was cut short, is done at the next start. Nothing is sent before
  then. Where the app saves, cloud saves being off for it, and the switch for other systems come along.
- **After that**, the backup of the new listing's own places is sent to it (`inLineAfter`, `sentAfter`). When another
  computer moved first and sent its own, the player is asked as before play. Until the two have been compared, no backup
  of this computer's is sent over them (`unmet`): Play asks again. One that couldn't be sent goes with the next backup or
  Play, and the player is told.

The old listing's copies stay in the account until the player removes them.
