/**
 * Setting up the player's own copy of an app's game (own-copy.ts, own_copy.rs): a chip in the app page's Play row for each copy it takes, saying
 * whether it's set up, and the dialog that finds the copy where players keep them (or lets them choose
 * it), checks it and puts it where the game reads it. Play opens the dialog when the game still needs a copy.
 */
import { useEffect, useRef, useState } from "react";
import { ChevronDown, CircleCheck, CircleDashed, Disc3, FolderOpen, FolderPlus, ListChecks, LoaderCircle, Play, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { Entry, SetupFile } from "@quiverlauncher/api";
import { SourcedImage, cardSources, heroSources } from "@quiverlauncher/ui";
import { native, type CheckedCopy, type CopyProgress } from "./native";
import { bigTvOn, useLauncher, type Install, type OwnCopy } from "./store";
import { DIALOG_TITLE_CLASS, Dialog } from "./library";
import { optionsOn, useOptionsName } from "./setup-options";
import { copiesNeeded, copyFoldersFor, copyNeeded, copyOffered, delivered, EVERY_CONSOLE, ezPillsHidden, ezSetupOff, rankCopies, setupFiles, sizeText, withCopyFolder } from "./own-copy";

/** Shortens very long setup-file labels for compact hero chips. */
function pillName(file: SetupFile) {
  if (file.label.length <= 24) return file.label;
  if (/\bbios\b/i.test(file.label)) return t`BIOS`;
  if (/\brom\b/i.test(file.label)) return t`ROM`;
  if (/\b(disc|disk|iso|cd|dvd)\b/i.test(file.label)) return t`disc image`;
  return file.kind === "folder" ? t`game folder` : t`game file`;
}

const fileName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;
const folderOf = (path: string) => path.slice(0, Math.max(0, path.length - fileName(path).length)).replace(/[\\/]+$/, "");

/**
 * In an installed app's Play row: a chip for each copy of the game it takes, saying whether the player's is set up,
 * that opens the dialog to set it up or change it. More than two fold into one chip that shows them.
 */
export function OwnCopyChips({ entry, install }: { entry: Entry; install: Install }) {
  const { config, settings, setSettings, setUpCopy } = useLauncher();
  const allFiles = setupFiles(entry, config.os, install);
  const files = allFiles.filter((f) => f.required !== false || !settings.pillsDismissed?.includes(`${entry.id}/${f.id}`));
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  // A copy put in place before may have gone since: a drive unplugged, a file moved.
  useEffect(() => {
    let current = true;
    const checks = allFiles.map(async (f) => {
      const copy = install.copies?.[f.id];
      if (!copy || copy.yours || copy.wrong !== undefined) return null;
      // One unpacked from an archive is where it was unpacked, not the archive.
      const there = await native.copyPresent(install.folder, install.dir, Boolean(install.wine), f, copy.placed ?? copy.path).catch(() => true);
      return there ? null : f.id;
    });
    void Promise.all(checks).then((ids) => current && setGone(new Set(ids.filter((id): id is string => !!id))));
    return () => void (current = false);
  }, [entry.id, install.copies]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!files.length || ezSetupOff(settings, entry.id) || ezPillsHidden(settings, entry.id)) return null;
  const dismissOptional = (fileId: string) => {
    const key = `${entry.id}/${fileId}`;
    setSettings((s) => ({ ...s, pillsDismissed: [...new Set([...(s.pillsDismissed ?? []), key])] }));
  };
  const chip = (f: SetupFile) => {
    const label = pillName(f);
    const given = install.copies?.[f.id];
    const wrong = given?.wrong !== undefined;
    const copy = wrong ? undefined : given;
    const missing = Boolean(copy && gone.has(f.id));
    const tone = copy && !missing ? "ready" : missing || copyNeeded(f, install) ? "needed" : "";
    const state = wrong ? wrongText(given?.wrong) : copyState(f, copy, missing);
    const action = copy ? t({ message: "Change", comment: "Button: choose another copy of the game" }) : t`Set up your copy`;
    const chipTone =
      tone === "needed"
        ? "needed text-accent shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_55%,transparent)]"
        : tone === "ready"
          ? "ready text-text-2 shadow-[inset_0_0_0_1px_var(--line-strong)] [.has-art_&]:text-[#eef3f8]"
          : "text-text-2 shadow-[inset_0_0_0_1px_var(--line-strong)] [.has-art_&]:text-[#eef3f8]";
    return (
      <span key={f.id} className="inline-flex items-center gap-0.5">
        <button
          className={`own-copy-chip inline-flex min-h-[34px] items-center gap-[7px] rounded-full px-3.5 py-0 text-sm whitespace-nowrap [.has-art_&]:bg-[rgb(12_17_25/0.66)] [.has-art_&]:backdrop-blur-[8px] [[data-tv]_&]:min-h-10 [[data-tv]_&]:px-4 [[data-tv]_&]:text-base ${chipTone}`}
          title={`${f.label}: ${state} ${action}`}
          aria-label={`${f.label}: ${state} ${action}`}
          onClick={() => setUpCopy({ id: entry.id, fileId: f.id })}
        >
          {tone === "needed" ? <TriangleAlert size={15} aria-hidden="true" /> : <Disc3 size={15} aria-hidden="true" className={tone === "ready" ? "text-green" : undefined} />}
          <span className="own-copy-name max-w-[220px] overflow-hidden text-ellipsis whitespace-nowrap">
            {tone === "needed" && !missing ? (/^your\b/i.test(label) ? t`Needs ${label.charAt(0).toLowerCase() + label.slice(1)}` : t`Needs your ${label}`) : label}
          </span>
          {tone !== "needed" && <span className={`own-copy-state ${tone === "ready" ? "text-green" : "text-muted"}`}>{chipState(f, copy)}</span>}
          {tone === "ready" && <CircleCheck size={14} aria-hidden="true" className="text-green" />}
        </button>
        {f.required === false && !copy && (
          <button
            type="button"
            className="grid size-6 place-items-center rounded-full text-muted hover:bg-field-hover hover:text-strong"
            title={t`Hide optional file`}
            aria-label={t`Hide optional ${f.label}`}
            onClick={() => dismissOptional(f.id)}
          >
            <X size={12} aria-hidden="true" />
          </button>
        )}
      </span>
    );
  };
  if (files.length <= 2) return <>{files.map(chip)}</>;
  // Many copies (one game's discs, a collection's games): one chip with how many are set up, opening the rest.
  const ready = files.filter((f) => install.copies?.[f.id] && install.copies[f.id].wrong === undefined && !gone.has(f.id)).length;
  const total = files.length;
  const allReady = ready === total;
  // Optional files not given ask for nothing.
  const waits = files.some((f) => gone.has(f.id) || install.copies?.[f.id]?.wrong !== undefined || (f.required !== false && !install.copies?.[f.id]));
  return (
    <>
      <button
        className={`own-copy-chip inline-flex min-h-[34px] items-center gap-[7px] rounded-full px-3.5 py-0 text-sm whitespace-nowrap [.has-art_&]:bg-[rgb(12_17_25/0.66)] [.has-art_&]:backdrop-blur-[8px] [[data-tv]_&]:min-h-10 [[data-tv]_&]:px-4 [[data-tv]_&]:text-base ${allReady ? "ready text-text-2 shadow-[inset_0_0_0_1px_var(--line-strong)] [.has-art_&]:text-[#eef3f8]" : waits ? "needed text-accent shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_55%,transparent)]" : "text-text-2 shadow-[inset_0_0_0_1px_var(--line-strong)] [.has-art_&]:text-[#eef3f8]"}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Disc3 size={15} aria-hidden="true" className={allReady ? "text-green" : undefined} /> {t`Your copies: ${ready} of ${total} set up`}
        <ChevronDown size={14} aria-hidden="true" className={`${open ? "flipped rotate-180" : ""}${allReady ? " text-green" : ""}`.trim() || undefined} />
      </button>
      {open && <div className="own-copy-chips flex basis-full flex-wrap gap-2">{files.map(chip)}</div>}
    </>
  );
}

/** What the port's setup step said about a file it couldn't use, which may be nothing. */
function wrongText(reason: string | undefined) {
  return [t`Setup couldn't use the one you chose.`, reason].filter(Boolean).join(" ");
}

/** A chip's short state, after the copy's name. */
function chipState(file: SetupFile, copy: OwnCopy | undefined) {
  if (copy?.yours) return t({ message: "Set up by you", comment: "The player said they set up their copy of the game themselves" });
  if (copy) return copy.dump ?? (copy.verified ? t`Good copy` : t`Ready`);
  if (!delivered(file)) return t`Check yours`;
  return t`Optional`;
}

function copyState(file: SetupFile, copy: OwnCopy | undefined, missing: boolean) {
  if (missing) return t`It isn't where the game reads it any more. Set it up again.`;
  if (copy?.yours) return t`You set it up yourself, so Quiver doesn't ask for it when you play.`;
  if (copy) {
    const dump = copy.dump;
    if (copy.verified) return dump ? t`Ready: a good copy (${dump})` : t`Ready: a good copy`;
    return t`Ready`;
  }
  if (!delivered(file)) return t`The game asks for it when it starts. Quiver can check yours first.`;
  return file.required === false ? t`Optional` : t`Needed to play`;
}

/** What the dialog asks for, in the words for what it is: a ROM, a disc image, a folder or a file. */
function intro(file: SetupFile, name: string) {
  // The game asks for this one itself: Quiver only checks it, and says which file to pick.
  if (!delivered(file)) {
    if (file.kind === "folder") return t`${name} needs your own copy of the game to run, and asks for it when it starts. Choose the folder with the game's files in it, and Quiver checks it's one ${name} takes.`;
    if (/\brom\b/i.test(file.label)) return t`${name} needs your own copy of the game to run, and asks for it when it starts. Choose the ROM, and Quiver checks it's one ${name} takes.`;
    if (/\b(disc|disk|iso|cd|dvd)\b/i.test(file.label)) return t`${name} needs your own copy of the game to run, and asks for it when it starts. Choose the disc image, and Quiver checks it's one ${name} takes.`;
    return t`${name} needs your own copy of the game to run, and asks for it when it starts. Choose the file, and Quiver checks it's one ${name} takes.`;
  }
  if (file.kind === "folder") return t`${name} needs your own copy of the game to run. Choose the folder with the game's files in it, and Quiver checks it and puts it where ${name} needs it.`;
  if (/\brom\b/i.test(file.label)) return t`${name} needs your own copy of the game to run. Choose the ROM, and Quiver checks it and puts it where ${name} needs it.`;
  if (/\b(disc|disk|iso|cd|dvd)\b/i.test(file.label)) return t`${name} needs your own copy of the game to run. Choose the disc image, and Quiver checks it and puts it where ${name} needs it.`;
  return t`${name} needs your own copy of the game to run. Choose the file, and Quiver checks it and puts it where ${name} needs it.`;
}

type Phase =
  | { kind: "looking" }
  | { kind: "choose"; found: { path: string; size: number; mine?: boolean }[] }
  | { kind: "unpacking"; path: string }
  // An archive with several files that could be the copy: the player says which. `archive` is the one they chose.
  | { kind: "inside"; archive: string; found: { path: string; size: number }[] }
  | { kind: "checking"; path: string }
  | { kind: "placing"; path: string }
  | { kind: "problem"; path: string; checked: CheckedCopy | null; text: string; inPlace?: boolean }
  | { kind: "done"; copy: OwnCopy };

/** The dialog Play and the panel open: one copy at a time, then Ready to play. */
export function OwnCopyPrompt() {
  const { settingUpCopy: asking, setUpCopy, catalog, installs, config, settings, setSettings, consoles, consoleNames, setCopy, setEdition, play } = useLauncher();
  const entry = asking ? catalog[asking.id] : undefined;
  const install = asking ? installs[asking.id] : undefined;
  const allFiles = setupFiles(entry, config.os, install);
  const files = asking?.scopedInputIds?.length
    ? allFiles.filter((f) => asking.scopedInputIds!.includes(f.portInput ?? f.id) || asking.scopedInputIds!.includes(f.id))
    : allFiles;
  // Those set up or skipped since the dialog opened: out of the queue, and counted in "2 of 4".
  const [handled, setHandled] = useState<string[]>([]);
  // Those skipped, kept for the next dialog if Play has more to ask for.
  const [skipped, setSkipped] = useState<string[]>([]);
  // From a chip, the one asked for, then the game's other copies not set up yet (a collection's games, a game's
  // discs), as they were when it opened: a copy changed from its chip is the only one asked for.
  const [after, setAfter] = useState<string[] | null>(null);
  const others = asking?.fileId && !install?.copies?.[asking.fileId] ? files.filter((f) => f.id !== asking.fileId && !install?.copies?.[f.id]).map((f) => f.id) : [];
  const chain = asking?.fileId ? [asking.fileId, ...(after ?? others)] : [];
  // Then the optional ones, which the game starts without: not those whose chip the player hid, nor again after the
  // setup step refused a file, nor one skipped since Play was pressed, in an earlier dialog of the same setup.
  const offered = asking?.play && !asking.neededOnly ? files.filter((f) => copyOffered(f, install) && !asking.skipped?.includes(f.id) && !settings.pillsDismissed?.includes(`${asking.id}/${f.id}`)) : [];
  // The ones asked for, or each the game still needs in turn: the first left, as each set up drops out.
  const queue = (
    asking?.fileId ? chain.map((id) => files.find((f) => f.id === id)).filter((f): f is SetupFile => !!f) : [...files.filter((f) => copyNeeded(f, install)), ...offered]
  ).filter((f) => !handled.includes(f.id));
  // Copies set up since it opened, for which file to pick in the game when it asks for them itself.
  const [placed, setPlaced] = useState<{ file: SetupFile; copy: OwnCopy }[]>([]);
  const [done, setDone] = useState<OwnCopy | null>(null);
  const file = done ? files.find((f) => install?.copies?.[f.id]?.at === done.at) ?? queue[0] : queue[0];
  const [phase, setPhase] = useState<Phase>({ kind: "looking" });
  const [progress, setProgress] = useState<CopyProgress | null>(null);
  // Files whose names don't look like this game stay folded away till asked for.
  const [showOthers, setShowOthers] = useState(false);
  // Play asked for it: the game starts once its last copy is in place.
  const [launching, setLaunching] = useState(false);
  const needsEdition = Boolean(asking?.editions && asking.editions.length >= 2 && asking.leadPortGameId);
  const open = Boolean(asking && entry && install && !asking.options && (needsEdition || file));
  const tv = bigTvOn(settings, config);
  const asked = useRef(0);
  // A copy unpacked from the archive the player chose and not yet placed: taken away if they don't go on with it.
  const unpacked = useRef<{ folder: string; dir?: string; file: SetupFile } | null>(null);

  useEffect(() => {
    setHandled([]);
    setSkipped(asking?.skipped ?? []);
    setPlaced([]);
    setAfter(asking ? others : null);
    setDone(null);
    setLaunching(false);
  }, [asking?.id, asking?.fileId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setShowOthers(false), [asking?.id, file?.id]);
  // Started from here once the store has the copy, so Play sees it and passes it to the game.
  useEffect(() => {
    if (!launching || !asking || !entry || !install) return;
    const stillNeeded = asking.scopedInputIds?.length
      ? files.filter((f) => copyNeeded(f, install))
      : copiesNeeded(entry, install, config.os);
    if (stillNeeded.length) return;
    setLaunching(false);
    setUpCopy(null);
    const pack = asking.portGameId || asking.gameId ? { portGameId: asking.portGameId, gameId: asking.gameId } : undefined;
    void play(asking.id, undefined, false, asking.shortcut, undefined, pack, skipped);
  }, [launching, install?.copies]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const unlisten = native.onCopyProgress(setProgress);
    return () => void unlisten.then((f) => f());
  }, [open]);
  // Only where the player keeps this game's console's copies (Settings → Game copies): nowhere they didn't say.
  const folders = copyFoldersFor(settings.copyFolders, entry?.consoles);
  // Looks for copies as each one is asked for, and again when the player adds a folder. First, one the player already
  // put where the game reads it, following the game's own instructions: checked and kept there, so it isn't asked for
  // again.
  const useInPlace = useRef<(path: string) => void>(() => {});
  useEffect(() => {
    if (!open || !file || !install || done) return;
    const turn = ++asked.current;
    const look = () => {
      if (!folders.length) return setPhase({ kind: "choose", found: [] });
      setPhase({ kind: "looking" });
      native.findCopies(file, folders).then(
        (found) => turn === asked.current && setPhase({ kind: "choose", found }),
        () => turn === asked.current && setPhase({ kind: "choose", found: [] }),
      );
    };
    if (!file.destination || install.copies?.[file.id]) return look();
    setPhase({ kind: "looking" });
    native.copyInPlace(install.folder, install.dir, Boolean(install.wine), file).then(
      (path) => turn === asked.current && (path ? useInPlace.current(path) : look()),
      () => turn === asked.current && look(),
    );
  }, [open, file?.id, asking?.id, folders.join("\n")]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open || !entry || !install || !asking) return null;
  const bannerArt = entry.libraryArt?.hero ?? entry.libraryArt?.capsule ?? entry.artwork ?? null;
  const thumbArt = entry.libraryArt?.capsule ?? entry.artwork ?? null;
  const tvBanner = tv ? (
    <div className="relative flex items-center gap-4 overflow-hidden border-b border-line bg-[#0e1520] px-6 py-4">
      {bannerArt && (
        <SourcedImage
          className="pointer-events-none absolute inset-0 size-full object-cover opacity-22 [filter:blur(12px)_saturate(1.2)]"
          sources={heroSources(bannerArt)}
          alt=""
          onFail={() => {}}
        />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0d141ee6] via-[#0d141ec8] to-[#0d141ee6]" aria-hidden="true" />
      {thumbArt && (
        <SourcedImage
          className="relative z-1 h-16 w-12 shrink-0 rounded-lg border border-white/12 object-cover shadow-md"
          sources={cardSources(thumbArt, "64px")}
          alt=""
          onFail={() => {}}
        />
      )}
      <div className="relative z-1 min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold tracking-[0.08em] text-accent uppercase">
            <Trans>Easy setup</Trans>
          </span>
          {!needsEdition && handled.length + queue.length > 1 && (
            <span className="rounded-full border border-accent/35 bg-accent/14 px-2 py-0.5 text-[11px] font-semibold text-accent">
              {t`${handled.length + 1} of ${handled.length + queue.length}`}
            </span>
          )}
        </div>
        <div className="truncate text-base font-bold text-strong">{entry.projectName}</div>
      </div>
    </div>
  ) : null;
  if (needsEdition && asking.editions && asking.leadPortGameId) {
    const closeEdition = () => {
      setUpCopy(null);
      if (asking.shortcut) void native.shortcutRefuse(asking.shortcut.request, "").catch(() => {});
    };
    return (
      <Dialog label={t`Choose edition for ${entry.projectName}`} size={tv ? "wide" : "md"} className="own-copy-prompt" onClose={closeEdition}>
        {tvBanner}
        <div className="grid gap-4 px-6 pt-5 pb-6">
          <h2 className={DIALOG_TITLE_CLASS}>
            <Disc3 size={18} className="text-accent" aria-hidden="true" />
            <span>{t`Which edition do you have?`}</span>
          </h2>
          <p className="m-0 text-sm text-muted">
            <Trans>Choose the console copy you own for {entry.projectName}. You can switch editions later.</Trans>
          </p>
          <div className="grid gap-2">
            {asking.editions.map((ed, i) => {
              const consoleLabel = consoleNames[ed.console] ?? ed.console.toUpperCase();
              return (
                <button
                  key={ed.id}
                  type="button"
                  autoFocus={i === 0}
                  className={`flex ${tv ? "min-h-12" : ""} cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-field px-3.5 py-3 text-left transition-colors hover:border-accent hover:bg-field-hover focus-visible:border-accent focus-visible:outline-none`}
                  onClick={() => {
                    setEdition(asking.id, asking.leadPortGameId!, ed.id);
                    setUpCopy(null);
                    if (asking.play) {
                      void play(asking.id, undefined, false, asking.shortcut, undefined, { portGameId: ed.id, gameId: asking.gameId });
                    }
                  }}
                >
                  <span className="grid min-w-0 gap-0.5">
                    <strong className="truncate text-sm font-semibold text-strong">{ed.name}</strong>
                    <small className="text-xs text-muted">{consoleLabel}</small>
                  </span>
                  <Play size={15} className="shrink-0 text-accent" aria-hidden="true" />
                </button>
              );
            })}
          </div>
          <div className="flex justify-end">
            <button type="button" className={`rounded-lg border border-line bg-field px-3.5 ${tv ? "min-h-11 py-2" : "py-1.5"} text-sm font-medium text-fg hover:bg-field-hover`} onClick={closeEdition}>
              <Trans>Cancel</Trans>
            </button>
          </div>
        </div>
      </Dialog>
    );
  }
  if (!file) return null;
  const name = entry.projectName;
  const close = () => setUpCopy(null);
  // What was unpacked and not placed doesn't stay in the game's folder, unless it's the copy the game has (one the
  // game is told of, kept where it was unpacked).
  const dropUnpacked = () => {
    const was = unpacked.current;
    unpacked.current = null;
    if (was) void native.dropUnpackedCopy(was.folder, was.dir, was.file, installs[asking.id]?.copies?.[was.file.id]?.placed).catch(() => {});
  };
  // Closed without playing: a shortcut waiting on it hears it won't start, and a Quiver it started goes once its
  // window does (shortcut_play.rs).
  const cancel = () => {
    dropUnpacked();
    const waiting = asking.shortcut;
    close();
    if (!waiting) return;
    const hidden = waiting.hidden ? native.shortcutWindow(false).catch(() => {}) : Promise.resolve();
    void hidden.then(() => native.shortcutRefuse(waiting.request, "")).catch(() => {});
  };
  const folder = file.kind === "folder";

  // `archive`: the .zip, .7z or .rar the player chose, which `path` was unpacked from.
  const applyCopy = async (path: string, inPlace = false, archive?: string): Promise<unknown> => {
    const turn = asked.current;
    setProgress(null);
    // Packed in an archive the game doesn't read: unpacked first, then the copy in it is checked. Of several that could
    // be it (a set's regions, a game's discs), the player picks, the likeliest by name first.
    if (!inPlace && !archive) {
      setPhase({ kind: "unpacking", path });
      let inside: { path: string; size: number }[] | null;
      try {
        inside = await native.unpackCopy(install.folder, install.dir, file, path);
      } catch (e) {
        return turn === asked.current && setPhase({ kind: "problem", path, checked: null, text: String(e) });
      }
      if (inside) unpacked.current = { folder: install.folder, dir: install.dir, file };
      if (turn !== asked.current) return;
      if (inside?.length === 1) return applyCopy(inside[0].path, false, path);
      if (inside) {
        const { likely, others } = rankCopies(inside, [...entry.games.map((g) => g.title), entry.name], file.label);
        return setPhase({ kind: "inside", archive: path, found: [...likely, ...others] });
      }
    }
    setPhase({ kind: "checking", path });
    let checked: CheckedCopy;
    try {
      checked = await native.checkCopy(file, path);
    } catch (e) {
      return turn === asked.current && setPhase({ kind: "problem", path, checked: null, text: String(e), inPlace });
    }
    if (turn !== asked.current) return;
    if (!checked.ok) {
      const why = checked.problem ?? t`That isn't a copy this game takes.`;
      return setPhase({ kind: "problem", path, checked, text: inPlace ? `${t`There's already a file where ${name} reads it.`} ${why}` : why, inPlace });
    }
    // A folder that only holds the game's file: that file is the copy.
    if (checked.path) path = checked.path;
    setProgress(null);
    setPhase({ kind: "placing", path });
    try {
      const placed = await native.placeCopy(install.folder, install.dir, Boolean(install.wine), file, path);
      // Placed: what was unpacked is the copy now, or gone (place_copy sees to it).
      if (unpacked.current?.file.id === file.id) unpacked.current = null;
      const copy: OwnCopy = { path: archive ?? path, ...(placed ? { placed } : {}), ...(checked.dump ? { dump: checked.dump } : {}), ...(checked.verified ? { verified: true } : {}), at: Date.now() };
      setCopy(entry.id, file.id, copy);
      if (turn !== asked.current) return;
      setPlaced((p) => [...p.filter((x) => x.file.id !== file.id), { file, copy }]);
      // The next one, if there is one: it's first in the queue once this one drops out.
      if (queue.length > 1) return setHandled((h) => [...h, file.id]);
      setDone(copy);
      setPhase({ kind: "done", copy });
      if (asking.play) setLaunching(true);
    } catch (e) {
      if (turn === asked.current) setPhase({ kind: "problem", path, checked, text: String(e) });
    }
  };
  useInPlace.current = (path) => void applyCopy(path, true);
  const copy = install.copies?.[file.id];
  // The player says the game has its copy already, set up their own way: Quiver stops asking for it at Play, and
  // its chip says so, where they can have it asked for again.
  const setUpAlready = () => {
    if (unpacked.current?.file.id === file.id) {
      const was = unpacked.current;
      unpacked.current = null;
      void native.dropUnpackedCopy(was.folder, was.dir, was.file).catch(() => {});
    }
    setCopy(entry.id, file.id, { path: "", yours: true, at: Date.now() });
    // The next one, if there is one.
    if (queue.length > 1) return setHandled((h) => [...h, file.id]);
    if (asking.play) setLaunching(true);
    else close();
  };
  const optional = file.required === false;
  // Not this one: the next, from a chip with more to come, or for an optional one. After the last, the game starts when
  // Play asked, and otherwise what was set up is ready. Play's own queue has Play without it for one the game needs.
  const skip = () => {
    dropUnpacked();
    setSkipped((s) => [...s, file.id]);
    // One the setup step refused is let go, so Play doesn't wait for it.
    if (optional && copy?.wrong !== undefined) setCopy(entry.id, file.id, undefined);
    const last = placed[placed.length - 1];
    if (queue.length > 1 || asking.play || !last) setHandled((h) => [...h, file.id]);
    if (queue.length > 1) return;
    if (asking.play) return setLaunching(true);
    if (!last) return close();
    // A search still running for the one skipped has nothing left to say.
    asked.current++;
    setDone(last.copy);
    setPhase({ kind: "done", copy: last.copy });
  };
  const askAgain = () => (setCopy(entry.id, file.id, undefined), cancel());
  const choose = async (asFolder = false) => {
    const path = await native.pickCopy(asFolder ? { ...file, kind: "folder" } : file, folders[0]).catch(() => null);
    if (path) void applyCopy(path);
  };
  // A folder of this game's console's copies (or, for a game on several consoles, of every console's), saved in Settings
  // → Game copies like one added there; the search runs again with it.
  const only = entry.consoles?.length === 1 ? entry.consoles[0] : undefined;
  const consoleName = only ? (consoles.find((c) => c.id === only)?.name ?? only) : undefined;
  const addFolder = async () => {
    const title = consoleName ? t`Choose where you keep your ${consoleName} games` : t`Choose a folder you keep game copies in`;
    const picked = await native.pickFolder(title, folders[0]).catch(() => null);
    if (picked) setSettings((s) => ({ ...s, copyFolders: withCopyFolder(s.copyFolders, only ?? EVERY_CONSOLE, picked, true) }));
  };
  const busy = phase.kind === "unpacking" || phase.kind === "checking" || phase.kind === "placing";
  const ranked = phase.kind === "choose" ? rankCopies(phase.found, [...entry.games.map((g) => g.title), entry.name], file.label) : null;
  // Choosing a file is the way on, highlighted and focused for keys and a controller, until Quiver finds a copy that
  // looks like the game: while it's still looking, when nothing found does, and when what was chosen wasn't it.
  const chooseNext = phase.kind === "looking" || phase.kind === "problem" || (ranked !== null && !ranked.likely.length);
  const pct = progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : null;

  return (
    <Dialog label={t`Set up your copy for ${name}`} size={tv ? "wide" : "md"} className="own-copy-prompt" onClose={busy ? () => {} : cancel}>
      {tvBanner}
      <div className="detail-body flex flex-col gap-3 px-6 pt-5 pb-6">
        {phase.kind === "done" ? (
          <>
            <h2 className={DIALOG_TITLE_CLASS}>
              <CircleCheck size={18} className="text-green" aria-hidden="true" />
              <span>
                <Trans>Ready to play</Trans>
              </span>
            </h2>
            <p className="m-0 text-sm text-fg">
              {placed.length > 1 && placed.every((p) => p.copy.verified) ? (
                <Trans>Your copies are good ones.</Trans>
              ) : !delivered(file) ? (
                phase.copy.verified ? (
                  phase.copy.dump ? (
                    <Trans>Your copy is a good one ({phase.copy.dump}).</Trans>
                  ) : (
                    <Trans>Your copy is a good one.</Trans>
                  )
                ) : (
                  <Trans>Quiver has no list of good copies for {name} to check this one against.</Trans>
                )
              ) : phase.copy.verified ? (
                phase.copy.dump ? (
                  <Trans>
                    Your copy is a good one ({phase.copy.dump}), and it&apos;s where {name} reads it.
                  </Trans>
                ) : (
                  <Trans>Your copy is a good one, and it&apos;s where {name} reads it.</Trans>
                )
              ) : (
                <Trans>Your copy is where {name} reads it.</Trans>
              )}
            </p>
            {/* One unpacked from an archive is in the app's folder, where the player has never looked: all of where. */}
            {(() => {
              const asked = placed.filter((p) => !delivered(p.file));
              if (asked.length > 1)
                return (
                  <>
                    <p className="muted text-[13px] text-muted">{t`When ${name} asks for them, pick these files:`}</p>
                    <ul className="muted own-copy-picks -mt-1 mb-3.5 list-disc pl-5 text-[13px] text-muted [overflow-wrap:anywhere]">
                      {asked.map((p) => (
                        <li key={p.file.id}>
                          {p.file.label}: {p.copy.placed ?? fileName(p.copy.path)}
                        </li>
                      ))}
                    </ul>
                  </>
                );
              return !delivered(file) && <p className="muted text-[13px] text-muted">{t`When ${name} asks for it, pick this file: ${phase.copy.placed ?? fileName(phase.copy.path)}`}</p>;
            })()}
            {launching ? (
              <p className="muted text-[13px] text-muted" role="status">
                {t`Starting ${name}…`}
              </p>
            ) : (
              <div className="row mt-1 grid grid-cols-2 gap-2">
                <button
                  className={`primary inline-flex ${tv ? "min-h-11" : "min-h-9"} items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap text-on-accent hover:bg-accent-hover`}
                  autoFocus
                  onClick={() => (
                    close(),
                    void play(
                      entry.id,
                      undefined,
                      false,
                      asking.shortcut,
                      undefined,
                      asking.portGameId || asking.gameId ? { portGameId: asking.portGameId, gameId: asking.gameId } : undefined,
                      skipped,
                    )
                  )}
                >
                  <Play size={16} aria-hidden="true" /> {t({ message: "Play", comment: "Button that starts an app" })}
                </button>
                <button
                  className={`inline-flex ${tv ? "min-h-11" : "min-h-9"} items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap hover:bg-field-hover hover:text-strong`}
                  onClick={cancel}
                >
                  {t`Close`}
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <h2 className={DIALOG_TITLE_CLASS}>
              <Disc3 size={18} className="text-accent" aria-hidden="true" />
              <span>{optional ? file.label : t`Your copy: ${file.label}`}</span>
              {optional && <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[11px] font-semibold text-muted">{t`Optional`}</span>}
            </h2>
            {(!optional || file.prompt) && <p className="m-0 text-sm text-fg">{file.prompt ?? intro(file, name)}</p>}
            {optional && <p className="m-0 text-sm text-fg">{tv ? t`${name} plays without this.` : t`${name} plays without this. You can add it later from the app's page.`}</p>}
            {copy?.wrong !== undefined && phase.kind !== "problem" && (
              <div className="own-copy-problem my-1 grid gap-1 rounded-lg border border-danger px-3 py-2.5" role="alert">
                <p className="m-0 flex items-start gap-2 text-sm text-fg [&>svg]:mt-[3px] [&>svg]:shrink-0 [&>svg]:text-danger">
                  <TriangleAlert size={15} aria-hidden="true" />
                  <span>{wrongText(copy.wrong)}</span>
                </p>
                {copy.path && <p className="muted small own-copy-path m-0 font-mono text-xs text-muted [overflow-wrap:anywhere]">{copy.path}</p>}
              </div>
            )}
            {file.accepted.length > 0 && (
              <p className="muted small m-0 flex items-start gap-1.5 text-xs text-muted [&>svg]:mt-[2px] [&>svg]:shrink-0">
                <ShieldCheck size={14} aria-hidden="true" />
                <span>
                  {file.accepted.some((d) => d.label) ? t`It takes: ${file.accepted.map((d) => d.label).filter(Boolean).join(", ")}` : t`Quiver checks it's a copy the game takes.`}
                </span>
              </p>
            )}
            <p className="muted small m-0 text-xs text-muted">
              <Trans>Quiver checks your copy, and puts it where the game reads it unless the game asks for it itself. It never downloads game files.</Trans>
            </p>
            {phase.kind === "looking" && (
              <p className="muted own-copy-looking flex items-center gap-2 text-[13px] text-muted" role="status">
                <LoaderCircle size={15} className="spinning flex-none animate-spin motion-reduce:animate-none" aria-hidden="true" /> {t`Looking in your game folders…`}
              </p>
            )}
            {phase.kind === "choose" &&
              (() => {
                const { likely, others } = ranked ?? { likely: [], others: [] };
                const shown = showOthers ? [...likely, ...others] : likely;
                const game = entry.games[0]?.title ?? entry.name;
                return (
                  <>
                    {shown.length > 0 && (
                      <div className="choices own-copy-choices -mx-1.5 my-0 grid max-h-[min(42vh,340px)] gap-2 overflow-y-auto overscroll-contain p-1.5 scroll-py-1.5">
                        {shown.map((f, i) => (
                          <button
                            key={f.path}
                            className="inline-flex min-h-9 flex-col items-start justify-start gap-px rounded-lg bg-field px-3.5 py-2.5 text-left text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
                            autoFocus={i === 0 && likely.length > 0}
                            onClick={() => void applyCopy(f.path)}
                          >
                            <strong>{fileName(f.path)}</strong>
                            <span className="muted text-xs font-normal text-muted [overflow-wrap:anywhere]">
                              {folderOf(f.path)}
                              {f.size ? ` · ${sizeText(f.size)}` : ""}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {(!folders.length || !phase.found.length || !likely.length) && (
                      <div className="flex flex-col items-start gap-1.5">
                        {!folders.length ? (
                          <p className="muted m-0 text-[13px] text-muted">{consoleName ? t`Tell Quiver where you keep your ${consoleName} games, and it finds this copy and the next ones for you.` : t`Tell Quiver where you keep your game copies, and it finds this one and the next ones for you.`}</p>
                        ) : (
                          !phase.found.length && <p className="muted m-0 text-[13px] text-muted">{t`Quiver didn't find one in your game folders.`}</p>
                        )}
                        {!likely.length && (
                          <button
                            className="link-button own-copy-add-folder flex min-h-0 w-auto cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left text-[13px] text-link underline underline-offset-2 hover:text-strong focus-visible:text-strong"
                            onClick={() => void addFolder()}
                          >
                            <FolderPlus size={14} className="shrink-0" aria-hidden="true" />
                            <span>{folders.length ? t`Add another folder…` : consoleName ? t`Add your ${consoleName} games folder…` : t`Add your games folder…`}</span>
                          </button>
                        )}
                        {phase.found.length > 0 && !likely.length && <p className="muted m-0 text-[13px] text-muted">{t`None of the files Quiver found look like ${game}.`}</p>}
                      </div>
                    )}
                    {others.length > 0 && (
                      <button
                        className="link-button own-copy-others self-start cursor-pointer border-0 bg-transparent p-0 text-left text-[13px] text-link underline underline-offset-2 hover:text-strong focus-visible:text-strong"
                        onClick={() => setShowOthers(!showOthers)}
                      >
                        {showOthers ? t`Hide the other files` : plural(others.length, { one: "Show # other file", other: "Show # other files" })}
                      </button>
                    )}
                  </>
                );
              })()}
            {busy && (
              <div className="progress relative my-1 h-8 overflow-hidden rounded-lg bg-field" role="status">
                <div className="bar absolute inset-y-0 left-0 bg-accent/33 transition-[width] duration-200" style={{ width: `${pct ?? 0}%` }} />
                <span className="relative block size-full overflow-hidden px-2 text-center text-xs leading-8 text-ellipsis whitespace-nowrap">
                  {phase.kind === "unpacking"
                    ? t`Unpacking your copy…`
                    : phase.kind === "checking"
                      ? progress && pct !== null
                        ? t`Checking… ${sizeText(progress.done)} of ${sizeText(progress.total)}`
                        : t`Checking your copy…`
                      : t`Putting it in place…`}
                </span>
              </div>
            )}
            {phase.kind === "inside" && (
              <>
                <p className="m-0 text-sm text-fg">{t`${fileName(phase.archive)} has more than one file in it that could be your copy. Choose the one ${name} needs.`}</p>
                <div className="choices own-copy-choices -mx-1.5 my-0 grid max-h-[min(42vh,340px)] gap-2 overflow-y-auto overscroll-contain p-1.5 scroll-py-1.5">
                  {phase.found.map((f, i) => (
                    <button
                      key={f.path}
                      className="inline-flex min-h-9 flex-col items-start justify-start gap-px rounded-lg bg-field px-3.5 py-2.5 text-left text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
                      autoFocus={i === 0}
                      onClick={() => void applyCopy(f.path, false, phase.archive)}
                    >
                      <strong>{fileName(f.path)}</strong>
                      <span className="muted text-xs font-normal text-muted [overflow-wrap:anywhere]">{sizeText(f.size)}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            {phase.kind === "problem" && (
              <div className="own-copy-problem my-1 grid gap-1 rounded-lg border border-danger px-3 py-2.5" role="alert">
                <p className="m-0 flex items-start gap-2 text-sm text-fg [&>svg]:mt-[3px] [&>svg]:shrink-0 [&>svg]:text-danger">
                  <TriangleAlert size={15} aria-hidden="true" />
                  <span>{phase.text}</span>
                </p>
                <p className="muted small own-copy-path m-0 font-mono text-xs text-muted [overflow-wrap:anywhere]">{phase.path}</p>
                {phase.checked?.sha1 && <p className="muted small own-copy-path m-0 font-mono text-xs text-muted [overflow-wrap:anywhere]">SHA-1 {phase.checked.sha1}</p>}
                {phase.inPlace && <p className="muted small m-0 text-xs text-muted">{t`If ${name} plays fine with it, choose I've already set it up below, and Quiver won't ask again.`}</p>}
              </div>
            )}
            {copy?.yours && (
              <p className="muted own-copy-yours flex flex-wrap items-center gap-1.5 text-[13px] text-muted">
                <CircleCheck size={14} className="shrink-0 text-green" aria-hidden="true" /> {t`You set it up yourself, so Quiver doesn't ask for it when you play.`}{" "}
                <button
                  className="link-button inline-flex min-h-0 w-auto cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-[13px] text-link underline underline-offset-2 hover:text-strong focus-visible:text-strong"
                  disabled={busy}
                  onClick={askAgain}
                >
                  {t({ message: "Ask me again", comment: "Button: have Quiver ask for the player's copy of the game at Play again" })}
                </button>
              </p>
            )}
            {(() => {
              const hasFolder = Boolean(file.orFolder && !folder);
              const hasSkip = Boolean(!busy && (asking.fileId ? queue.length > 1 || (optional && placed.length) : optional));
              const hasPlayWithout = Boolean(asking.play && !optional && !busy);
              const count = 2 + Number(hasFolder) + Number(hasSkip) + Number(hasPlayWithout);
              const twoByTwo = count >= 4;
              const btnFlex = twoByTwo || count === 2 ? "w-full" : "flex-auto";
              const btnH = tv ? "min-h-11" : "min-h-9";
              const primaryBtn = chooseNext
                ? `primary inline-flex ${btnH} ${btnFlex} items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap text-on-accent hover:bg-accent-hover`
                : `inline-flex ${btnH} ${btnFlex} items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap hover:bg-field-hover hover:text-strong`;
              const pickerBtn = `inline-flex ${btnH} ${btnFlex} items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap hover:bg-field-hover hover:text-strong`;
              const secondaryBtn = twoByTwo
                ? `inline-flex ${btnH} w-full items-center justify-center gap-1.5 rounded-lg border border-line bg-transparent px-4 py-[7px] text-[13px] font-medium whitespace-nowrap text-text-2 transition-colors hover:border-line-strong hover:bg-field/60 hover:text-strong`
                : `inline-flex ${btnH} ${btnFlex} items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap hover:bg-field-hover hover:text-strong`;
              const pickers = (
                <>
                  {/* Made anew as the dialog moves on, so autoFocus takes again: a found copy takes focus in its place. */}
                  <button key={`${file.id}-${phase.kind}`} className={primaryBtn} autoFocus={chooseNext} disabled={busy} onClick={() => void choose()}>
                    <FolderOpen size={16} aria-hidden="true" /> {folder ? t`Choose a folder…` : t`Choose a file…`}
                  </button>
                  {hasFolder && (
                    <button className={pickerBtn} disabled={busy} onClick={() => void choose(true)}>
                      <FolderOpen size={16} aria-hidden="true" /> {t`Choose a folder…`}
                    </button>
                  )}
                </>
              );
              const secondary = (
                <>
                  {hasSkip && (
                    <button className={secondaryBtn} onClick={skip}>
                      {t({ message: "Skip", comment: "Button: don't set up this copy of the game now, go on to the next one" })}
                    </button>
                  )}
                  {hasPlayWithout && (
                    <button
                      className={secondaryBtn}
                      onClick={() => (
                        close(),
                        void play(
                          entry.id,
                          undefined,
                          true,
                          asking.shortcut,
                          undefined,
                          asking.portGameId || asking.gameId ? { portGameId: asking.portGameId, gameId: asking.gameId } : undefined,
                        )
                      )}
                    >
                      {t`Play without it`}
                    </button>
                  )}
                  <button className={secondaryBtn} disabled={busy} onClick={cancel}>
                    {t`Cancel`}
                  </button>
                </>
              );
              if (twoByTwo) {
                return (
                  <div className="mt-1 flex flex-col gap-3">
                    <div className="row grid grid-cols-2 gap-2 max-[420px]:grid-cols-1">{pickers}</div>
                    <div className="row grid grid-cols-2 gap-2">{secondary}</div>
                  </div>
                );
              }
              return (
                <div className={`row mt-1 ${count === 2 ? "grid grid-cols-2" : "flex flex-wrap items-center"} gap-2`}>
                  {pickers}
                  {secondary}
                </div>
              );
            })()}
            {/* Set up the game's own way already, or disable Easy setup for this app only. */}
            {!copy?.yours && !busy && (
              <div className="mt-1 flex flex-col items-start gap-1.5 border-t border-line pt-3">
                <button
                  className="link-button own-copy-already inline-flex min-h-0 w-auto cursor-pointer items-start gap-1.5 border-0 bg-transparent p-0 text-left text-[13px] text-link underline underline-offset-2 hover:text-strong focus-visible:text-strong [&>svg]:mt-[3px] [&>svg]:shrink-0"
                  onClick={setUpAlready}
                >
                  <CircleCheck size={14} aria-hidden="true" />
                  <span>
                    {t({ message: "I've already set it up / I'll do it myself, don't ask again", comment: "Button: the player set up their copy of the game themselves, or will do it themselves" })}
                  </span>
                </button>
                <button
                  type="button"
                  className="link-button inline-flex min-h-0 w-auto cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left text-xs text-muted hover:text-strong hover:underline"
                  onClick={() => {
                    setSettings((s) => ({ ...s, easySetupOff: [...new Set([...(s.easySetupOff ?? []), entry.id])] }));
                    close();
                  }}
                >
                  <Trans>Never offer Easy setup for this app</Trans>
                </button>
              </div>
            )}
            {handled.length + queue.length > 1 && <p className="muted small m-0 text-xs text-muted">{t`${handled.length + 1} of ${handled.length + queue.length}`}</p>}
          </>
        )}
      </div>
    </Dialog>
  );
}

/** Flat Easy setup management rows inside an app's Manage → Setup card (no extra nested panel). */
export function EasySetupPanel({ entry, install }: { entry: Entry; install: Install }) {
  const { config, settings, setSettings, setCopy, setUpCopy, prepareOptions } = useLauncher();
  const files = setupFiles(entry, config.os, install);
  const options = prepareOptions[entry.id] ?? [];
  const optionsName = useOptionsName(entry.id);
  if (!files.length && !options.length) return null;
  const appOff = Boolean(settings.easySetupOff?.includes(entry.id));
  const pillsHidden = Boolean(settings.setupPillsHidden?.includes(entry.id));
  const toggleAppOff = (off: boolean) =>
    setSettings((s) => ({
      ...s,
      easySetupOff: off ? [...new Set([...(s.easySetupOff ?? []), entry.id])] : s.easySetupOff?.filter((x) => x !== entry.id),
    }));
  const togglePillsHidden = (hide: boolean) =>
    setSettings((s) => ({
      ...s,
      setupPillsHidden: hide ? [...new Set([...(s.setupPillsHidden ?? []), entry.id])] : s.setupPillsHidden?.filter((x) => x !== entry.id),
    }));
  return (
    <div className="easy-setup-panel mt-3 grid gap-2.5 border-t border-line pt-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
          {files.length ? <Trans>Easy setup files</Trans> : <Trans>Easy setup</Trans>}
        </span>
      </div>
      <div className="grid divide-y divide-line">
        {files.map((f) => {
          const copy = install.copies?.[f.id];
          const ready = Boolean(copy && copy.wrong === undefined);
          return (
            <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
              <div className="flex min-w-0 items-start gap-2">
                {ready ? (
                  <CircleCheck size={15} className="mt-0.5 shrink-0 text-green" aria-hidden="true" />
                ) : copy?.wrong !== undefined ? (
                  <TriangleAlert size={15} className="mt-0.5 shrink-0 text-caution" aria-hidden="true" />
                ) : (
                  <CircleDashed size={15} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-fg">{f.label}</div>
                  <div className="truncate font-mono text-xs text-muted">
                    {copy?.yours ? t`Set up by you` : copy?.placed || copy?.path ? fileName(copy.placed ?? copy.path) : f.required === false ? t`Optional` : t`Not set up yet`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  className="inline-flex h-8 items-center rounded-lg bg-field px-2.5 text-xs font-medium text-fg hover:bg-field-hover hover:text-strong"
                  onClick={() => setUpCopy({ id: entry.id, fileId: f.id })}
                >
                  {ready ? t`Change` : t`Set up`}
                </button>
                {copy && (
                  <button
                    type="button"
                    className="inline-flex h-8 items-center rounded-lg bg-field px-2.5 text-xs font-medium text-muted hover:bg-field-hover hover:text-strong"
                    onClick={() => setCopy(entry.id, f.id, undefined)}
                  >
                    <Trans>Clear</Trans>
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {options.map((asked) => (
          <div key={asked.scope ?? ""} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
            <div className="flex min-w-0 items-start gap-2">
              <ListChecks size={15} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-fg">{optionsName(asked)}</div>
                <div className="text-xs text-muted">{optionsOn(asked)}</div>
              </div>
            </div>
            <button
              type="button"
              className="inline-flex h-8 items-center rounded-lg bg-field px-2.5 text-xs font-medium text-fg hover:bg-field-hover hover:text-strong"
              onClick={() => setUpCopy({ id: entry.id, options: asked })}
            >
              {t`Change`}
            </button>
          </div>
        ))}
      </div>
      <div className="grid gap-1.5 border-t border-line pt-2.5 text-[13px]">
        {files.length > 0 && (
          <label className="flex cursor-pointer items-center justify-between gap-3 text-text-2">
            <span>
              <Trans>Show setup chips beside Play</Trans>
            </span>
            <input
              type="checkbox"
              checked={!pillsHidden && !settings.ezPillsHidden}
              disabled={appOff || Boolean(settings.ezSetupNever) || Boolean(settings.ezPillsHidden)}
              onChange={(e) => togglePillsHidden(!e.target.checked)}
            />
          </label>
        )}
        <label className="flex cursor-pointer items-center justify-between gap-3 text-text-2">
          <span>
            <Trans>Never offer Easy setup for this app</Trans>
          </span>
          <input
            type="checkbox"
            checked={appOff || Boolean(settings.ezSetupNever)}
            disabled={Boolean(settings.ezSetupNever)}
            onChange={(e) => toggleAppOff(e.target.checked)}
          />
        </label>
      </div>
    </div>
  );
}
