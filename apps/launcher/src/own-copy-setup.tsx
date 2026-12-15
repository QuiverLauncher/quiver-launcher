/**
 * Setting up the player's own copy of an app's game (own-copy.ts, own_copy.rs): a chip in the app page's Play row for each copy it takes, saying
 * whether it's set up, and the dialog that finds the copy where players keep them (or lets them choose
 * it), checks it and puts it where the game reads it. Play opens the dialog when the game still needs a copy.
 */
import { EzSetupIcon, EzShareIcon } from "@quiverlauncher/ui";
import { RotateCcw as BtnRotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Ban, ChevronDown, CircleCheck, CircleDashed, Disc3, FolderOpen, LoaderCircle, Play, ShieldCheck, TriangleAlert, UserCheck, X } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { Entry, SetupFile } from "@quiverlauncher/api";
import { native as realNative, type CheckedCopy, type CopyProgress } from "./native";
import { LauncherOverride, useLauncher, type Install, type OwnCopy } from "./store";
import { createPortal } from "react-dom";
import { PanelFormHead } from "./detail";
import { InfoBox, openBox } from "./info-box";
import { Dialog } from "./library";
import { copiesNeeded, copyFoldersFor, copyNeeded, delivered, EVERY_CONSOLE, ezPillsHidden, ezSetupOff, rankCopies, setupFiles, sizeText, withCopyFolder } from "./own-copy";

const fileName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;
const folderOf = (path: string) => path.slice(0, Math.max(0, path.length - fileName(path).length)).replace(/[\\/]+$/, "");

/** The files whose copy, put in place before, has gone since: a drive unplugged, a file moved. */
function useGone(entry: Entry, install: Install | undefined, files: SetupFile[], native: CopyNative) {
  const [gone, setGone] = useState<Set<string>>(new Set());
  useEffect(() => {
    let current = true;
    const checks = files.map(async (f) => {
      const copy = install?.copies?.[f.id];
      if (!install || !copy || copy.yours || copy.wrong !== undefined) return null;
      // One unpacked from an archive is where it was unpacked, not the archive.
      const there = await native.copyPresent(install.folder, install.dir, Boolean(install.wine), f, copy.placed ?? copy.path).catch(() => true);
      return there ? null : f.id;
    });
    void Promise.all(checks).then((ids) => current && setGone(new Set(ids.filter((id): id is string => !!id))));
    return () => void (current = false);
  }, [entry.id, install?.copies]); // eslint-disable-line react-hooks/exhaustive-deps
  return gone;
}

/**
 * After Setup's title, in blue, while a file the game needs isn't set up (or has gone). Not for extra files alone, nor
 * once all are done.
 */
export function EasySetupNote({ entry, install }: { entry: Entry; install?: Install }) {
  const { config, settings } = useLauncher();
  const files = setupFiles(entry, config.os, install);
  const gone = useGone(entry, install, files, realNative);
  if (!install || ezSetupOff(settings, entry.id) || !files.some((f) => copyNeeded(f, install) || (f.required !== false && gone.has(f.id)))) return null;
  return (
    <span className="easy-setup-note">
      <span aria-hidden="true">-</span>
      <EzSetupIcon size={13} /> {t`EZ setup available`}
    </span>
  );
}

/** A right-click on a pill: that app's page goes to its EZ setup (App.tsx), its boxes open (info-box.tsx), and it flashes. */
export const EASY_SETUP_ASKED = "quiver-easy-setup";
let wanted: string | null = null;
function askEasySetup(id: string) {
  wanted = id;
  for (const box of ["releases-versions", "files-setup", "manage-setup"]) openBox(box);
  window.dispatchEvent(new CustomEvent(EASY_SETUP_ASKED, { detail: id }));
}

/**
 * In an installed app's Play row: a chip for each copy of the game it takes, saying whether the player's is set up,
 * that opens the dialog to set it up or change it. More than two fold into one chip that shows them.
 */
export function OwnCopyChips({ entry, install, native = realNative }: { entry: Entry; install: Install; native?: CopyNative }) {
  const { config, settings, setSettings, setUpCopy } = useLauncher();
  const all = setupFiles(entry, config.os, install);
  const gone = useGone(entry, install, all, native);
  const [open, setOpen] = useState(false);
  // A file the game doesn't strictly need: its pill has an x on hover, and once dismissed it isn't shown.
  const key = (f: SetupFile) => `${entry.id}/${f.id}`;
  const files = all.filter((f) => f.required !== false || !settings.pillsDismissed?.includes(key(f)));
  const dismiss = (f: SetupFile) => setSettings((s) => ({ ...s, pillsDismissed: [...(s.pillsDismissed ?? []).filter((k) => k !== key(f)), key(f)] }));
  if (!files.length || ezSetupOff(settings, entry.id)) return null;
  const toEasySetup = (e: { preventDefault: () => void; stopPropagation: () => void }) => (e.preventDefault(), e.stopPropagation(), askEasySetup(entry.id));
  const chip = (f: SetupFile) => {
    const label = f.label;
    const short = pillName(f);
    const given = install.copies?.[f.id];
    const wrong = given?.wrong !== undefined;
    const copy = wrong ? undefined : given;
    const missing = Boolean(copy && gone.has(f.id));
    const tone = copy && !missing ? "ready" : missing || copyNeeded(f, install) ? "needed" : "";
    const state = wrong ? wrongText(given?.wrong) : copyState(f, copy, missing);
    const action = copy ? t({ message: "Change", comment: "Button: choose another copy of the game" }) : t`Set up your copy`;
    return (
      <button key={f.id} className={`own-copy-chip ${tone}`} title={`${label}: ${state} ${action}`} aria-label={`${label}: ${state} ${action}`} onClick={() => setUpCopy({ id: entry.id, fileId: f.id })} onContextMenu={toEasySetup}>
        {tone === "needed" ? <TriangleAlert size={15} aria-hidden="true" /> : <Disc3 size={15} aria-hidden="true" />}
        <span className="own-copy-name">{tone === "needed" && !missing ? (/^your\b/i.test(short) ? t`Needs ${short.charAt(0).toLowerCase() + short.slice(1)}` : t`Needs your ${short}`) : short}</span>
        {tone !== "needed" && <span className="own-copy-state">{chipState(f, copy)}</span>}
        {tone === "ready" && <CircleCheck size={14} aria-hidden="true" />}
        {f.required === false && (
          <span
            className="own-copy-dismiss"
            role="button"
            tabIndex={-1}
            aria-label={t`Dismiss ${short}`}
            data-tip={t`Hide this pill. The game doesn't strictly need this file.`}
            onClick={(e) => (e.stopPropagation(), dismiss(f))}
          >
            <X size={12} aria-hidden="true" />
          </span>
        )}
      </button>
    );
  };
  if (files.length <= 2) return <>{files.map(chip)}</>;
  // Many copies (one game's discs, a collection's games): one chip with how many are set up, opening the rest.
  const ready = files.filter((f) => install.copies?.[f.id] && install.copies[f.id].wrong === undefined && !gone.has(f.id)).length;
  const total = files.length;
  return (
    <span className="own-copy-fold">
      {open && <div className="own-copy-chips">{files.map(chip)}</div>}
      <button className={`own-copy-chip ${ready === total ? "ready" : "needed"}`} aria-expanded={open} onClick={() => setOpen(!open)} onContextMenu={toEasySetup}>
        <Disc3 size={15} aria-hidden="true" /> {t`Your copies: ${ready} of ${total} set up`}
        <ChevronDown size={14} aria-hidden="true" className={open ? undefined : "flipped"} />
        {ready === total && <CircleCheck size={14} aria-hidden="true" />}
      </button>
    </span>
  );
}

/**
 * My files → Setup → EZ setup, an entry as Launch options is, blue when the game has it (greyed when not): each file
 * the game needs or suggests, whether it's set up and where, and whether the pills show beside Play too.
 */
/**
 * `box`: its own box (Releases tab), always open, its title the box's. `onShare`: Share your setup…, where it can be shared.
 */
export function EasySetup({ entry, install, box: asBox = false, onShare }: { entry: Entry; install?: Install; box?: boolean; onShare?: () => void }) {
  const { config, settings, setSettings, setUpCopy, setCopy } = useLauncher();
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(0);
  const box = useRef<HTMLElement>(null);
  const files = setupFiles(entry, config.os, install);
  const gone = useGone(entry, install, files, realNative);
  useEffect(() => {
    const look = () => {
      if (wanted !== entry.id) return;
      setOpen(true);
      setAsked((n) => n + 1);
    };
    look();
    window.addEventListener(EASY_SETUP_ASKED, look);
    return () => window.removeEventListener(EASY_SETUP_ASKED, look);
  }, [entry.id]);
  // Once the tab and its boxes are there: scrolled to, and flashing.
  useEffect(() => {
    if (!asked) return;
    let done = 0;
    const show = window.setTimeout(() => {
      wanted = null;
      const el = box.current;
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.dataset.flash = "";
      done = window.setTimeout(() => delete el.dataset.flash, 2400);
    }, 350);
    return () => (window.clearTimeout(show), window.clearTimeout(done));
  }, [asked]);
  if (asBox && !files.length) return null;
  if (!files.length && install && onShare)
    return (
      <button className="panel-action easy-setup-action" data-tip={t`This app doesn't have EZ setup yet. Tell Quiver's devs which files it needed, so they can create it.`} onClick={onShare}>
        <EzShareIcon size={16} /> {t`Help create EZ setup for this game…`}
      </button>
    );
  if (!files.length || !install)
    return asBox ? (
      <InfoBox id="ez-setup" icon={<EzSetupIcon size={15} />} title={t`QUIVER'S EZ SETUP`}>
        <p className="muted small">{t`Install the app first`}</p>
      </InfoBox>
    ) : (
      <div className="setup-missing" data-tip={files.length ? t`Install the app first` : t`This app doesn't have EZ setup`}>
        <button className="panel-action" disabled>
          <EzSetupIcon size={16} /> {t`EZ setup`}
        </button>
      </div>
    );
  if (!open && !asBox)
    return (
      <button className="panel-action opens easy-setup-action" onClick={() => setOpen(true)}>
        <EzSetupIcon size={16} /> {t`EZ setup`}
      </button>
    );
  const beside = !ezPillsHidden(settings, entry.id);
  const show = (on: boolean) => setSettings((s) => ({ ...s, setupPillsHidden: [...(s.setupPillsHidden ?? []).filter((id) => id !== entry.id), ...(on ? [] : [entry.id])] }));
  const neverOffered = ezSetupOff(settings, entry.id);
  const neverOffer = (on: boolean) => setSettings((s) => ({ ...s, easySetupOff: [...(s.easySetupOff ?? []).filter((id) => id !== entry.id), ...(on ? [entry.id] : [])] }));
  const yours = files.filter((f) => install.copies?.[f.id]?.yours);
  const body = (
    <>
      <p className="muted small">{ezAbout()}</p>
      <ul className="easy-setup-files">
        {files.map((f) => {
          const copy = install.copies?.[f.id];
          const missing = Boolean(copy && gone.has(f.id));
          const wrong = copy?.wrong !== undefined;
          const ready = Boolean(copy && !wrong && !missing);
          const tone = ready ? "ready" : missing || copyNeeded(f, install) ? "needed" : "";
          const path = copy?.placed ?? copy?.path ?? "";
          return (
            <li key={f.id}>
              <button type="button" className={tone} onClick={() => setUpCopy({ id: entry.id, fileId: f.id })}>
                {ready ? <CircleCheck size={16} aria-label={t`Set up`} /> : tone === "needed" ? <TriangleAlert size={16} aria-label={t`Not set up`} /> : <CircleDashed size={16} aria-label={t`Not set up`} />}
                <span className="easy-setup-file">
                  <span>
                    {f.label} <small>{f.required === false ? t`Suggested` : t`Required`}</small>
                  </span>
                  <span className="easy-setup-path">{copy?.yours ? t`Set up by you` : wrong ? wrongText(copy?.wrong) : missing ? t`Moved or deleted: ${path}` : path || t`Not provided yet`}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {yours.length > 0 && (
        <button type="button" className="panel-action" onClick={() => yours.forEach((f) => setCopy(entry.id, f.id, undefined))}>
          <BtnRotateCcw size={16} aria-hidden="true" /> {t({ message: "Mark as not set up", comment: "Button: undo Mark game as already set up" })}
        </button>
      )}
      <label className="toggle">
        <input type="checkbox" role="switch" checked={neverOffered} onChange={(e) => (e.target.checked ? neverOffer(true) : (neverOffer(false), setSettings((s) => ({ ...s, ezSetupNever: false }))))} />
        <span>
          <Trans comment="Switch: never ask for this game's files">Never offer EZ setup</Trans>
        </span>
      </label>
      {settings.ezSetupNever && <p className="muted small">{t`EZ setup is turned off for every game. Switching this off turns it back on for every game.`}</p>}
      {settings.ezPillsHidden && <p className="muted small">{t`Greyed switches are set for every game in Settings.`}</p>}
      <label className="toggle">
        <input type="checkbox" checked={beside} disabled={settings.ezPillsHidden} onChange={(e) => show(e.target.checked)} />
        <span>
          <Trans>Show beside the Play button</Trans>
        </span>
      </label>
      {/* What this player set up, for Quiver to set the next player up the same way. */}
      {onShare && (
        <button type="button" className="panel-action" onClick={onShare}>
          <EzShareIcon size={16} /> {t({ message: "Help improve EZ setup…", comment: "Button in EZ setup: send Quiver the game files this app needed and where they went, so it can set other players up" })}
        </button>
      )}
    </>
  );
  return asBox ? (
    <InfoBox id="ez-setup" icon={<EzSetupIcon size={15} />} title={t`QUIVER'S EZ SETUP`}>
      <section ref={box} className="easy-setup-form easy-setup-box" aria-label={t`EZ setup`}>
        {body}
      </section>
    </InfoBox>
  ) : (
    <section ref={box} className="panel-form easy-setup-form" aria-label={t`EZ setup`}>
      <PanelFormHead title={t`Quiver's EZ setup`} onClose={() => setOpen(false)} />
      {body}
    </section>
  );
}

/** A pill's name for a file: its own, or when that's very long, only what kind of file it is (the dialog has the rest). */
function pillName(file: SetupFile) {
  if (file.label.length <= 24) return file.label;
  if (/\bbios\b/i.test(file.label)) return t`BIOS`;
  if (/\brom\b/i.test(file.label)) return t`ROM`;
  if (/\b(disc|disk|iso|cd|dvd)\b/i.test(file.label)) return t`disc image`;
  return file.kind === "folder" ? t`game folder` : t`game file`;
}

/** What EZ setup is, in its entry and in Settings. */
export const ezAbout = () => t`Quiver's EZ setup gets your game files ready to play, all through Quiver. You don't need to set anything up in the app's own launcher or any other way. Choose your copy of the game, and Quiver unpacks it if needed, checks it and hands it to the app. Your original is never moved or deleted.`;

/**
 * A file's name, kind and version apart, for the dialog's head: a port's label can be a whole sentence, with them all in
 * it. `rest` is what it says beyond those, or the words for what's asked, with nothing said twice.
 */
function aboutCopy(file: SetupFile) {
  const long = file.label.length > 24;
  // A long label is cut short, its whole words being the prompt's start.
  const source = file.label.endsWith("…") && file.prompt ? file.prompt : file.label;
  const paren = source.match(/\(([^)]*)\)/);
  const listed = file.accepted.map((d) => d.label).filter(Boolean).join(", ");
  const version = paren && /\d\.\d|\bv\d|version|update|region|\busa?\b|europe|japan/i.test(paren[1]) ? paren[1] : "";
  const exts = [...new Set([...(source.match(/(?<![\w.])\.[a-z][a-z0-9]{1,4}\b/gi) ?? []), ...(file.extensions ?? []).map((e) => `.${e.replace(/^\./, "")}`)].map((e) => e.toLowerCase()))];
  const folder = file.kind === "folder" || file.orFolder || (long && /\bfolder\b/i.test(source));
  const kind = long ? (exts.length ? "" : file.kind === "folder" ? "" : pillName(file)) : file.label;
  const what = [kind, exts.join(" / ")].filter(Boolean).join(" ");
  const type = folder && !what ? t`Folder` : what;
  const ownWords = Boolean(file.prompt) && !source.startsWith(file.label.replace(/…$/, ""));
  const beyond = (paren && version ? source.slice((paren.index ?? 0) + paren[0].length) : source).replace(/^[\s,.;:–-]+/, "");
  const repeats = long && (!file.prompt || file.prompt.startsWith(file.label.replace(/…$/, "")));
  const rest = repeats ? beyond.charAt(0).toUpperCase() + beyond.slice(1) : ownWords || file.prompt !== file.label ? (file.prompt ?? "") : "";
  const instead = rest.match(/^or (?:an? |the )?folder\b[\s,:–-]*/i);
  const orFolder = folder && Boolean(what) && !/folder/i.test(what);
  const details = instead ? rest.slice(instead[0].length) : "";
  return { type, version: version || listed, fromAccepted: !version && Boolean(listed), rest: instead ? "" : rest, orFolder: orFolder || Boolean(instead), details: details.charAt(0).toUpperCase() + details.slice(1) };
}

/** A pill of the head: green with a checkmark once what was chosen there passed Quiver's check. */
function CopyPill({ ok, folder, label, detail }: { ok: boolean; folder?: boolean; label: string; detail?: string }) {
  const Icon = ok ? CircleCheck : folder ? FolderOpen : Disc3;
  return (
    <span className={ok ? "copy-head-pill ok" : "copy-head-pill"} role={ok ? "status" : undefined}>
      <Icon size={13} aria-hidden="true" />
      <strong>{label}</strong>
      {detail && <span className="copy-head-type">{detail}</span>}
    </span>
  );
}

/** `ok`: which of the two passed the check, the file or the folder. */
function CopyHead({ file, game, ok, total, fileButton, folderButton, found }: { file: SetupFile; game: string; name?: string; ok?: "file" | "folder"; total?: number; fileButton?: ReactNode; folderButton?: ReactNode; found?: ReactNode }) {
  const about = aboutCopy(file);
  const pillLabel = total && total > 1 ? file.label : game;
  return (
    <>
      <h2 className="copy-head-title">
        <EzSetupIcon size={18} /> <span className="copy-head-label">{t`Quiver's EZ Setup:`}</span>
        {/* A long name is cut short, not left to widen the window. */}
        <span className="copy-head-game" title={total && total > 1 ? `${game} — ${file.label}` : game}>{total && total > 1 ? file.label : game}</span>
      </h2>
      <p className="copy-head-about">{ezAbout()}</p>
      <div className="copy-head">
        <CopyPill ok={ok === "file" || (ok === "folder" && !about.orFolder)} label={pillLabel} detail={about.type} />
        {fileButton}
        {!about.orFolder && folderButton}
      </div>
      {about.orFolder && (
        <>
          <p className="copy-head-or">{t({ message: "or", comment: "Between a file and a folder that will do instead" })}</p>
          <div className="copy-head">
            <CopyPill folder ok={ok === "folder"} label={t`Folder`} detail={about.details} />
            {folderButton}
          </div>
        </>
      )}
      {about.version && (
        <p className="copy-head-version">
          <span>{t`Version`}</span> {about.version}
        </p>
      )}
      {/* What Quiver found in the player's game folders, opened by Choose a file…: under the version. */}
      {found}
      {about.rest && <p>{about.rest}</p>}
    </>
  );
}

/** What the port's setup step said about a file it couldn't use, which may be nothing. */
function wrongText(reason: string | undefined) {
  return [t`Setup couldn't use the one you chose.`, reason].filter(Boolean).join(" ");
}

/** What the chips and the dialog ask of the computer, which Debug's sample pills pretend. */
type CopyNative = Pick<typeof realNative, "findCopies" | "pickCopy" | "pickFolder" | "unpackCopy" | "dropUnpackedCopy" | "checkCopy" | "placeCopy" | "copyInPlace" | "copyPresent" | "onCopyProgress" | "shortcutWindow" | "shortcutRefuse">;

const sampleFile = (id: string, label: string, folder = false): SetupFile => ({ id, label, destination: id, accepted: [], required: true, ...(folder ? { kind: "folder" as const } : {}) });

/** Debug's All setup pills: a made-up app for each kind of blue pill, by its id. */
const SAMPLES: [string, SetupFile[]][] = [
  ["sample-rom", [sampleFile("rom", "ROM")]],
  ["sample-disc", [sampleFile("disc", "disc image")]],
  ["sample-bios", [sampleFile("bios", "BIOS")]],
  ["sample-folder", [sampleFile("folder", "game folder", true)]],
  ["sample-missing", [sampleFile("missing", "Disc 2")]],
  ["sample-many", [sampleFile("one", "Disc 1"), sampleFile("two", "Disc 3"), sampleFile("three", "Disc 4")]],
];
const SAMPLE_GAMES = "C:\\Games";
const soon = <T,>(value: T) => new Promise<T>((done) => setTimeout(() => done(value), 700));
const sampleCopy = (file: SetupFile) => `${SAMPLE_GAMES}\\${file.label}${file.kind === "folder" ? "" : ".bin"}`;

/** Nothing on this computer is read, written or picked: every copy is found and is a good one. */
const SAMPLE_NATIVE: CopyNative = {
  findCopies: (file) => soon([{ path: sampleCopy(file), size: 12_000_000 }]),
  pickCopy: (file) => Promise.resolve(sampleCopy(file)),
  pickFolder: () => Promise.resolve(SAMPLE_GAMES),
  unpackCopy: () => Promise.resolve(null),
  dropUnpackedCopy: () => Promise.resolve(),
  checkCopy: () => soon({ ok: true, verified: true } as CheckedCopy),
  placeCopy: () => soon(null),
  copyInPlace: () => Promise.resolve(null),
  copyPresent: (_folder, _dir, _wine, _file, path) => Promise.resolve(path !== "gone"),
  onCopyProgress: () => Promise.resolve(() => {}),
  shortcutWindow: () => Promise.resolve(),
  shortcutRefuse: () => Promise.resolve(),
};

/** The real pills and their dialog, on made-up apps: a copy set up stays only while the page is open. */
export function SamplePills({ entry }: { entry: Entry }) {
  const live = useLauncher();
  const [asking, setAsking] = useState<{ id: string; fileId?: string } | null>(null);
  const [copies, setCopies] = useState<Record<string, OwnCopy>>({ missing: { path: "gone", at: 1 }, one: { path: `${SAMPLE_GAMES}\\Disc 1.bin`, verified: true, at: 2 } });
  const [folders, setFolders] = useState(() => withCopyFolder(undefined, EVERY_CONSOLE, SAMPLE_GAMES, true));
  const entries = Object.fromEntries(SAMPLES.map(([id, setupFiles]) => [id, { ...entry, id, launcher: { ...entry.launcher, setupFiles, setupSource: "catalog" as const } } as Entry]));
  const installs = Object.fromEntries(SAMPLES.map(([id]) => [id, { folder: id, version: "1.0", copies } as Install]));
  const [off, setOff] = useState<string[]>([]);
  const settings = { ...live.settings, copyFolders: folders, easySetupOff: off };
  const fake: typeof live = {
    ...live,
    catalog: { ...live.catalog, ...entries },
    installs: { ...live.installs, ...installs },
    settings,
    setSettings: (next) => {
      const after = typeof next === "function" ? next(settings) : next;
      setFolders(after.copyFolders ?? folders);
      setOff(after.easySetupOff ?? []);
    },
    settingUpCopy: asking,
    setUpCopy: setAsking,
    setCopy: (_id, fileId, copy) =>
      setCopies((all) => {
        const { [fileId]: _, ...rest } = all;
        return copy ? { ...rest, [fileId]: copy } : rest;
      }),
    play: async () => {},
  };
  return (
    <LauncherOverride value={fake}>
      {SAMPLES.map(([id]) => (
        <OwnCopyChips key={id} entry={entries[id]} install={installs[id]} native={SAMPLE_NATIVE} />
      ))}
      {createPortal(<OwnCopyPrompt native={SAMPLE_NATIVE} />, document.body)}
    </LauncherOverride>
  );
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
export function OwnCopyPrompt({ native = realNative }: { native?: CopyNative } = {}) {
  const { settingUpCopy: asking, setUpCopy, catalog, installs, config, settings, setSettings, setCopy, play } = useLauncher();
  const entry = asking ? catalog[asking.id] : undefined;
  const install = asking ? installs[asking.id] : undefined;
  const files = setupFiles(entry, config.os, install);
  // Those set up or skipped since the dialog opened: out of the queue, and counted in "2 of 4".
  const [handled, setHandled] = useState<string[]>([]);
  // From a chip, the one asked for, then the game's other copies not set up yet (a collection's games, a game's
  // discs), as they were when it opened: a copy changed from its chip is the only one asked for.
  const [after, setAfter] = useState<string[] | null>(null);
  const others = asking?.fileId && !install?.copies?.[asking.fileId] ? files.filter((f) => f.id !== asking.fileId && !install?.copies?.[f.id]).map((f) => f.id) : [];
  const chain = asking?.fileId ? [asking.fileId, ...(after ?? others)] : [];
  // The ones asked for, or each the game still needs in turn: the first left, as each set up drops out.
  const queue = (asking?.fileId ? chain.map((id) => files.find((f) => f.id === id)).filter((f): f is SetupFile => !!f) : files.filter((f) => copyNeeded(f, install))).filter(
    (f) => !handled.includes(f.id),
  );
  // Copies set up since it opened, for which file to pick in the game when it asks for them itself.
  const [placed, setPlaced] = useState<{ file: SetupFile; copy: OwnCopy }[]>([]);
  const [done, setDone] = useState<OwnCopy | null>(null);
  const file = done ? files.find((f) => install?.copies?.[f.id]?.at === done.at) ?? queue[0] : queue[0];
  const [phase, setPhase] = useState<Phase>({ kind: "looking" });
  // Chosen with the folder's button, so it's the folder's pill that turns green.
  const [viaFolder, setViaFolder] = useState(false);
  // Choose a file… opened on what Quiver found in the player's game folders (Settings → Game copies).
  const [listing, setListing] = useState(false);
  useEffect(() => setListing(false), [asking?.id, file?.id]);
  const [progress, setProgress] = useState<CopyProgress | null>(null);
  // Play asked for it: the game starts once its last copy is in place.
  const [launching, setLaunching] = useState(false);
  const open = Boolean(asking && entry && install && file);
  const asked = useRef(0);
  // A copy unpacked from the archive the player chose and not yet placed: taken away if they don't go on with it.
  const unpacked = useRef<{ folder: string; dir?: string; file: SetupFile } | null>(null);

  useEffect(() => {
    setHandled([]);
    setPlaced([]);
    setAfter(asking ? others : null);
    setDone(null);
    setLaunching(false);
  }, [asking?.id, asking?.fileId]); // eslint-disable-line react-hooks/exhaustive-deps
  // Started from here once the store has the copy, so Play sees it and passes it to the game.
  useEffect(() => {
    if (!launching || !asking || !entry || !install) return;
    if (copiesNeeded(entry, install, config.os).length) return;
    setLaunching(false);
    setUpCopy(null);
    void play(asking.id, undefined, false, asking.shortcut);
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

  if (!open || !entry || !install || !file || !asking) return null;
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
  // The player says the game is set up already, their own way: every file not set up here is marked so, and Quiver
  // stops asking at Play. Undone in My files → Setup → EZ setup.
  const markSetUp = () => {
    dropUnpacked();
    for (const f of files) {
      const has = install.copies?.[f.id];
      if (f.id === file.id || !has || has.wrong !== undefined) setCopy(entry.id, f.id, { path: "", yours: true, at: Date.now() });
    }
    if (asking.play) setLaunching(true);
    else close();
  };
  // No EZ setup for this game: no pills, no asking. A switch, here and in My files → Setup → EZ setup.
  const neverOffered = ezSetupOff(settings, entry.id);
  const neverOffer = (on: boolean) => setSettings((s) => ({ ...s, easySetupOff: [...(s.easySetupOff ?? []).filter((id) => id !== entry.id), ...(on ? [entry.id] : [])] }));
  // Not this one, from a chip with more to come: the next. Play's own queue has Play without it instead.
  const skip = () => (dropUnpacked(), setHandled((h) => [...h, file.id]));
  const askAgain = () => (setCopy(entry.id, file.id, undefined), cancel());
  const choose = async (asFolder = false) => {
    const path = await native.pickCopy(asFolder ? { ...file, kind: "folder" } : file).catch(() => null);
    if (!path) return;
    setViaFolder(asFolder);
    void applyCopy(path);
  };
  // The file's button: what Quiver found in the player's game folders first, if anything; else the system's window.
  const chooseFound = () => {
    if (phase.kind === "choose" && phase.found.length) return setListing(!listing);
    void choose();
  };
  const busy = phase.kind === "unpacking" || phase.kind === "checking" || phase.kind === "placing";
  const ranked = phase.kind === "choose" ? rankCopies(phase.found, [...entry.games.map((g) => g.title), entry.name], file.label) : null;
  // Choosing a file is the way on, highlighted and focused for keys and a controller (unless the found-files list is open).
  const chooseNext = !listing && (phase.kind === "looking" || phase.kind === "problem" || phase.kind === "choose");
  const addFolder = async () => {
    const dir = await native.pickFolder(t`Choose a game folder`, folders[0]).catch(() => null);
    if (!dir) return;
    setSettings((s) => ({ ...s, copyFolders: withCopyFolder(s.copyFolders, entry.consoles?.[0] ?? EVERY_CONSOLE, dir, true) }));
  };
  const pct = progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : null;

  return (
    <Dialog label={t`Set up your copy for ${name}`} className="own-copy-prompt" onClose={busy ? () => {} : cancel}>
      <div className="detail-body">
        {phase.kind === "done" ? (
          <>
            <h2>
              <CircleCheck size={18} aria-hidden="true" /> <Trans>Ready to play</Trans>
            </h2>
            <div className="copy-head">
              <CopyPill ok label={entry.games[0]?.title ?? entry.name} detail={aboutCopy(file).type} />
            </div>
            <p>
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
                    <p className="muted">{t`When ${name} asks for them, pick these files:`}</p>
                    <ul className="muted own-copy-picks">
                      {asked.map((p) => (
                        <li key={p.file.id}>
                          {p.file.label}: {p.copy.placed ?? fileName(p.copy.path)}
                        </li>
                      ))}
                    </ul>
                  </>
                );
              return !delivered(file) && <p className="muted">{t`When ${name} asks for it, pick this file: ${phase.copy.placed ?? fileName(phase.copy.path)}`}</p>;
            })()}
            {launching ? (
              <p className="muted" role="status">
                {t`Starting ${name}…`}
              </p>
            ) : (
              <div className="row">
                <button className="primary" autoFocus onClick={() => (close(), void play(entry.id, undefined, false, asking.shortcut))}>
                  <Play size={16} aria-hidden="true" /> {t({ message: "Play", comment: "Button that starts an app" })}
                </button>
                <button onClick={cancel}>{t`Close`}</button>
              </div>
            )}
          </>
        ) : (
          <>
            <CopyHead
              ok={phase.kind === "placing" ? (viaFolder ? "folder" : "file") : undefined}
              found={
                phase.kind === "choose" && listing && !busy && ranked && (
                  <div className="own-copy-found">
                    <div className="own-copy-found-head">
                      <p className="muted small">{t`From your game folders`}</p>
                      <button type="button" className="icon-button" aria-label={t`Close`} data-tip={t`Close`} onClick={() => setListing(false)}>
                        <X size={16} aria-hidden="true" />
                      </button>
                    </div>
                    <div className="choices own-copy-choices">
                      {[...ranked.likely, ...ranked.others].map((f, i) => (
                        <button key={f.path} autoFocus={i === 0} onClick={() => (setListing(false), setViaFolder(false), void applyCopy(f.path))}>
                          <strong>{fileName(f.path)}</strong>
                          <span className="muted">
                            {folderOf(f.path)}
                            {f.size ? ` · ${sizeText(f.size)}` : ""}
                          </span>
                        </button>
                      ))}
                    </div>
                    <div className="row">
                      <button className="link-button" onClick={() => (setListing(false), void choose())}>
                        <FolderOpen size={14} aria-hidden="true" /> {t`Browse elsewhere…`}
                      </button>
                      <button className="link-button" onClick={() => void addFolder()}>
                        <FolderOpen size={14} aria-hidden="true" /> {t`Add a game folder…`}
                      </button>
                    </div>
                  </div>
                )
              }
              file={file}
              name={name}
              game={entry.games[0]?.title ?? entry.name}
              total={queue.length + handled.length}
              // Made anew as the dialog moves on, so autoFocus takes again.
              fileButton={
                <button key={`${file.id}-${phase.kind}`} className={chooseNext ? "primary" : undefined} autoFocus={chooseNext} disabled={busy || phase.kind === "looking"} aria-expanded={phase.kind === "choose" && phase.found.length ? listing : undefined} onClick={chooseFound}>
                {phase.kind === "looking" ? <LoaderCircle size={16} className="spinning" aria-hidden="true" /> : <FolderOpen size={16} aria-hidden="true" />} {folder ? t`Choose a folder…` : t`Choose a file…`}
                </button>
              }
              folderButton={
                file.orFolder && !folder ? (
                  <button className={chooseNext ? "primary" : undefined} disabled={busy} onClick={() => void choose(true)}>
                  <FolderOpen size={16} aria-hidden="true" /> {t`Choose a folder…`}
                  </button>
                ) : null
              }
            />
            {(() => {
              const about = aboutCopy(file);
              const wrong = phase.kind === "problem" ? phase.text : copy?.wrong !== undefined && !busy ? wrongText(copy.wrong) : null;
              const good = Boolean(copy) && copy?.wrong === undefined;
              const Icon = wrong ? TriangleAlert : busy ? LoaderCircle : good ? CircleCheck : CircleDashed;
              return (
                <div className={wrong ? "copy-status wrong" : good && !busy ? "copy-status good" : "copy-status"} role="status">
                  <strong>{[entry.games[0]?.title ?? entry.name, about.type || pillName(file)].join(" · ")}</strong>
                  <p>
                    <Icon size={15} className={busy && !wrong ? "spinning" : undefined} aria-hidden="true" />
                    <span>
                      <b>{t`Setup status:`}</b>{" "}
                      {wrong ? t`Wrong file. ${wrong}` : busy ? t`Checking your file…` : copy?.yours ? t`You marked it as already set up.` : good ? t`Your file is correct.` : t`You haven't added this file yet.`}
                    </span>
                  </p>
                  {copy?.wrong !== undefined && copy.path && phase.kind !== "problem" && <p className="muted small own-copy-path">{copy.path}</p>}
                </div>
              );
            })()}
            {/* Choosing starts it, with no asking again: said first, where Quiver puts the copy in the app's folder. */}
            {file.destination !== undefined && !busy && (
              <p className="own-copy-warning">
                <TriangleAlert size={15} aria-hidden="true" /> {t`Choosing a file starts right away. Quiver may copy or unpack it, which can take time and disk space.`}
              </p>
            )}
            {file.accepted.length > 0 && !aboutCopy(file).fromAccepted && (
              <p className="muted small">
                <ShieldCheck size={14} aria-hidden="true" />{" "}
                {file.accepted.some((d) => d.label) ? t`It takes: ${file.accepted.map((d) => d.label).filter(Boolean).join(", ")}` : t`Quiver checks it's a copy the game takes.`}
              </p>
            )}
            {busy && (
              <div className="progress" role="status">
                <div className="bar" style={{ width: `${pct ?? 0}%` }} />
                <span>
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
                <p>{t`${fileName(phase.archive)} has more than one file in it that could be your copy. Choose the one ${name} needs.`}</p>
                <div className="choices own-copy-choices">
                  {phase.found.map((f, i) => (
                    <button key={f.path} autoFocus={i === 0} onClick={() => void applyCopy(f.path, false, phase.archive)}>
                      <strong>{fileName(f.path)}</strong>
                      <span className="muted">{sizeText(f.size)}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            {phase.kind === "problem" && (
              <div className="own-copy-problem" role="alert">
                <p className="muted small own-copy-path">{phase.path}</p>
                {phase.checked?.sha1 && <p className="muted small own-copy-path">SHA-1 {phase.checked.sha1}</p>}
                {phase.inPlace && <p className="muted small">{t`If ${name} plays fine with it, choose Mark game as already set up below, and Quiver won't ask again.`}</p>}
              </div>
            )}
            {copy?.yours && (
              <p className="muted own-copy-yours">
                <CircleCheck size={14} aria-hidden="true" /> {t`You set it up yourself, so Quiver doesn't ask for it when you play.`}{" "}
                <button className="link-button" disabled={busy} onClick={askAgain}><BtnRotateCcw size={16} aria-hidden="true" />
                  {t({ message: "Ask me again", comment: "Button: have Quiver ask for the player's copy of the game at Play again" })}
                </button>
              </p>
            )}
            {!busy && phase.kind === "choose" && !listing && (
              <button type="button" className="link-button" onClick={() => void addFolder()}>
                <FolderOpen size={14} aria-hidden="true" /> {t`Add a game folder…`}
              </button>
            )}
            {/* One row, all alike: only Cancel is blue, as Done once this file is set up. */}
            <div className="row own-copy-bar">
              {asking.fileId && queue.length > 1 && !busy && (
                <button data-tip={t`Leave this file for now and go on to the next one this game needs.`} onClick={skip}>
                  {t({ message: "Skip", comment: "Button: don't set up this copy of the game now, go on to the next one" })}
                </button>
              )}
              {asking.play && !busy && (
                <button data-tip={t`Start the game now without setting up this file. It may not run without it.`} onClick={() => (close(), void play(entry.id, undefined, true, asking.shortcut))} className="own-copy-launch">
                  <span>
                    <Play size={15} aria-hidden="true" /> {t({ message: "Launch now", comment: "Button: start the game without setting up its file" })}
                  </span>
                  <small>{t({ message: "Skip EZ install for now", comment: "Under the Launch now button" })}</small>
                </button>
              )}
              {!busy && !asking.play && copy?.yours && (
                <button data-tip={t`Ask for this file again when you play.`} onClick={askAgain}>
                  <BtnRotateCcw size={15} aria-hidden="true" />
                  {t({ message: "Mark as not set up", comment: "Button: undo Mark game as already set up" })}
                </button>
              )}
              {!busy && !copy?.yours && (
                <button data-tip={t`You already set this game up yourself. Quiver stops asking for its files when you play. You can undo this in the game's EZ setup.`} onClick={markSetUp}>
                  <UserCheck size={15} aria-hidden="true" />
                  {t({ message: "Mark game as already set up", comment: "Button: the player set up their copy of the game themselves" })}
                </button>
              )}
              {!busy && (
                <button
                  aria-pressed={neverOffered}
                  data-tip={neverOffered ? t`On: Quiver won't offer EZ setup. Click to offer it again.` : t`Stop offering EZ setup for every game: no pills, no asking at Play. You can turn it back on in Settings → EZ setup, or in a game's My installation → EZ setup.`}
                  onClick={() => (neverOffered ? (neverOffer(false), setSettings((s) => ({ ...s, ezSetupNever: false }))) : setSettings((s) => ({ ...s, ezSetupNever: true })))}
                >
                  {neverOffered ? <CircleCheck size={15} aria-hidden="true" /> : <Ban size={15} aria-hidden="true" />}
                  <Trans comment="Button that toggles: never ask for this game's files">Never offer EZ setup</Trans>
                </button>
              )}
              {(() => {
                const ready = Boolean(copy) && copy?.wrong === undefined && phase.kind !== "problem" && !busy;
                return (
                  <button className={ready ? "primary own-copy-done" : "own-copy-cancel"} data-tip={ready ? t`This file is set up. Close this window.` : t`Close this window without setting up the file.`} disabled={busy} onClick={cancel}>
                    {ready ? t`Done` : t`Cancel`}
                  </button>
                );
              })()}
            </div>
            {handled.length + queue.length > 1 && <p className="muted small">{t`${handled.length + 1} of ${handled.length + queue.length}`}</p>}
          </>
        )}
      </div>
    </Dialog>
  );
}
