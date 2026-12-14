// Debug: every popup, one at a time, with made-up data and buttons that do nothing (Settings → Quiver updates,
// right-click the version number → See all popups). A strip along the top, as the setup's timeline, picks one.
import { createPortal } from "react-dom";
import { Component, useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, ArchiveRestore, Bug, Clock, Cloud, CloudOff, Disc, Download, File, FilePlus, Folder, FolderInput, Info, Library, ListPlus, Loader, LogIn, Megaphone, MessageSquare, MinusCircle, Pencil, Play, Plus, Puzzle, Rocket, Save, Settings2, Share2, ShieldAlert, Sparkles, Square, Tags, Trash2, Wrench, X, Zap, ZapOff, type LucideIcon } from "lucide-react";
import type { Entry } from "@quiverlauncher/api";
import { LauncherOverride, useLauncher } from "./store";
import {
  AddFilesPrompt,
  ChooseFileDialog,
  Notice,
  PlaceAppPrompt,
  ProgramPrompt,
  RenameFolderPrompt,
  RenamePrompt,
  SavesConflictPrompt,
  SavesFullPrompt,
  SavesPlacesPrompt,
  SetupPromptDialog,
  SignIn,
  UninstallPrompt,
  UnverifiedPromptDialog,
} from "./App";
import { AnnouncementsDialog } from "./announcements-ui";
import { AddApp } from "./own";
import { TagsDialog } from "./tag-settings";
import { NotesDialog, PioneerDialog } from "./detail";
import { ModsDialog } from "./mods";
import { UninstallTicked } from "./library-ticking";
import { FollowDialog, ShareDialog } from "./library";
import { GameFailed } from "./game-report-prompt";
import { Failed, Running } from "./port-prepare";
import { Browser } from "./file-picker";
import { OwnCopyPrompt } from "./own-copy-setup";

export const OPEN_POPUP_GALLERY = "quiver-debug-popups";

type Launcher = ReturnType<typeof useLauncher>;

/** Each group's and popup's icon, on its square in the strip. */
const ICONS: Record<string, LucideIcon> = {
  "Account & messages": MessageSquare, Installing: Download, "Managing an app": Wrench, Saves: Save, Library, Other: Square,
  "Sign in": LogIn, Notice: Info, Announcements: Megaphone,
  "Choose a download": Download, "Install unverified": ShieldAlert, "Install early": Clock, "Set up after install": Settings2, "Set up your copy": Disc, "Pioneer on": Rocket, "Pioneer off": Rocket, "What's new": Sparkles, Preparing: Loader, "Preparing failed": AlertTriangle,
  Play, Uninstall: Trash2, Remove: MinusCircle, "Rename folder": Folder, Rename: Pencil, Move: FolderInput, "Add files": FilePlus, Mods: Puzzle, "Choose a file": File, "Game crashed": Bug,
  "Cloud saves full": CloudOff, "Which saves": Cloud, "Restore to this folder": ArchiveRestore,
  "Add an app": Plus, "Manage tags": Tags, "Uninstall apps": Trash2, "Remove apps": MinusCircle, "Share a playlist": Share2, "Add a shared playlist": ListPlus,
};
function Icon({ of }: { of: string }) {
  const I = ICONS[of] ?? Square;
  return <I size={18} aria-hidden="true" />;
}

/** The popups by kind: a group picked in the strip's first row shows its popups in the second. */
const GROUPS: [string, string[]][] = [
  ["Account & messages", ["Sign in", "Notice", "Announcements"]],
  ["Installing", ["Choose a download", "Install unverified", "Install early", "Set up after install", "Set up your copy", "Pioneer on", "Pioneer off", "What's new", "Preparing", "Preparing failed"]],
  ["Managing an app", ["Play", "Uninstall", "Remove", "Rename folder", "Rename", "Move", "Add files", "Mods", "Choose a file", "Game crashed"]],
  ["Saves", ["Cloud saves full", "Which saves", "Restore to this folder"]],
  ["Library", ["Add an app", "Manage tags", "Uninstall apps", "Remove apps", "Share a playlist", "Add a shared playlist"]],
];
const noop = (() => Promise.resolve()) as never;

/** One popup that couldn't be drawn with made-up data says so, instead of taking the viewer down with it. */
class Catch extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  render() {
    return this.state.error ? <p className="debug-gallery-error">This popup can&apos;t be shown with sample data ({this.state.error}).</p> : this.props.children;
  }
}

/** Nothing in a popup does anything here: its buttons, links, forms and Enter are stopped before they reach it. */
function useFakeButtons(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const stop = (e: Event) => {
      const at = e.target instanceof Element ? e.target : null;
      if (!at || at.closest(".debug-gallery-bar")) return;
      if (!at.closest('[role="dialog"], .overlay')) return;
      if (e.type === "keydown" && (e as KeyboardEvent).key !== "Enter") return;
      if (e.type === "click" && !at.closest("button, a, [role='button'], [role='menuitem'], [role='radio'], [role='switch'], input[type='checkbox'], input[type='radio'], label")) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const kinds = ["click", "submit", "keydown", "auxclick"];
    kinds.forEach((k) => document.addEventListener(k, stop, true));
    return () => kinds.forEach((k) => document.removeEventListener(k, stop, true));
  }, [on]);
}

function Gallery({ onClose }: { onClose: () => void }) {
  const live = useLauncher();
  const [at, setAt] = useState(0);
  // Real: its buttons do what they say, on this computer (uninstall, move, rename, install...): nothing stops them.
  const [real, setReal] = useState(false);
  useFakeButtons(!real);
  const catalog = live.catalog as Record<string, Entry>;
  const id = Object.keys(live.installs).find((k) => catalog[k]) ?? Object.keys(catalog)[0];
  const entry = catalog[id];
  // The launcher as a popup should see it: made-up questions, and none of what would really install, move or delete.
  const fake = (fields: Partial<Launcher>): Launcher =>
    ({
      ...live,
      ...(real
        ? {}
        : {
            uninstall: noop, remove: noop, renameFolder: noop, moveApp: noop, get: noop, play: noop, chooseProgram: noop, customize: noop,
            setCopy: noop, setUpCopy: noop, cloudCatchUp: noop, setSettings: noop, setNotice: noop,
          }),
      ...fields,
    }) as Launcher;
  const ids = live.library.slice(0, 3).map((i) => i.id);
  const now = Date.now();
  const preparing = { id, name: entry?.projectName ?? "App", label: "Game data", failed: null, hidden: false, hide: noop, cancel: noop };
  const slides: [string, () => ReactNode][] = !entry
    ? []
    : [
        ["Sign in", () => <SignIn onClose={noop} />],
        ["Notice", () => <LauncherOverride value={fake({ notice: { text: "Something went wrong. This is a sample notice to read.", stays: true } })}><Notice /></LauncherOverride>],
        ["Cloud saves full", () => <LauncherOverride value={fake({ savesFull: id })}><SavesFullPrompt onFreeUp={noop} /></LauncherOverride>],
        ["Which saves", () => (
          <LauncherOverride value={fake({ savesConflict: { entry, answer: noop, cloud: { id: "s", size: 2_400_000, hash: "", os: "windows", device: "Other PC", files: 12, version: "1.2", reason: "played", madeAt: now - 3_600_000, createdAt: now - 3_600_000 }, here: { name: "b", at: now - 86_400_000, size: 1_800_000, files: 10, version: "1.1", reason: "played" } as never } })}>
            <SavesConflictPrompt />
          </LauncherOverride>
        )],
        ["Restore to this folder", () => <LauncherOverride value={fake({ savesPlaces: { name: entry.projectName, answer: noop, places: [{ template: "{appdata}/Game", path: "C:\\Users\\You\\AppData\\Roaming\\Game", exists: false }] } })}><SavesPlacesPrompt /></LauncherOverride>],
        ["Play", () => (
          <LauncherOverride value={fake({ choosingProgram: id, installs: { ...live.installs, [id]: { ...live.installs[id], launch: { ...(live.installs[id] as never as { launch?: object })?.launch, programs: ["Game.exe", "Editor.exe", "Server.exe"] } } as never } })}>
            <ProgramPrompt />
          </LauncherOverride>
        )],
        ["Uninstall", () => <LauncherOverride value={fake({ confirming: { entry } })}><UninstallPrompt /></LauncherOverride>],
        ["Remove", () => <LauncherOverride value={fake({ confirming: { entry, remove: true } })}><UninstallPrompt /></LauncherOverride>],
        ["Rename folder", () => <LauncherOverride value={fake({ renaming: entry })}><RenameFolderPrompt /></LauncherOverride>],
        ["Rename", () => <LauncherOverride value={fake({ naming: live.library[0]?.id ?? id })}><RenamePrompt /></LauncherOverride>],
        ["Move", () => <LauncherOverride value={fake({ placing: { entry } })}><PlaceAppPrompt /></LauncherOverride>],
        ["Add files", () => <LauncherOverride value={fake({ addingFiles: entry })}><AddFilesPrompt /></LauncherOverride>],
        ["Choose a download", () => <ChooseFileDialog choice={{ entry, version: "1.0", assets: [], all: [], unapproved: [], resolve: noop }} />],
        ["Install unverified", () => <UnverifiedPromptDialog asking={{ entry, version: "1.0", reasons: ["It hasn't been checked yet."], resolve: noop }} />],
        ["Install early", () => <UnverifiedPromptDialog asking={{ entry, version: "1.0", reasons: [], early: "asked", resolve: noop }} />],
        ["Set up after install", () => <SetupPromptDialog question={{ id: 1, entries: [entry], update: false, resolve: noop }} />],
        ["Set up your copy", () => <LauncherOverride value={fake({ settingUpCopy: { id } })}><OwnCopyPrompt /></LauncherOverride>],
        ["Announcements", () => <AnnouncementsDialog onClose={noop} />],
        ["Add an app", () => <AddApp onClose={noop} onOpen={noop} />],
        ["Manage tags", () => <TagsDialog tab="yours" onClose={noop} />],
        ["Pioneer on", () => <PioneerDialog turning="on" everywhere={false} onClose={noop} onConfirm={noop} />],
        ["Pioneer off", () => <PioneerDialog turning="off" everywhere={false} onClose={noop} onConfirm={noop} />],
        ["What's new", () => <NotesDialog title="What's new" releases={[{ version: "1.4", releasedAt: now, notes: "## Sample notes\n\n- One change\n- Another change" }]} other={null} onClose={noop} />],
        ["Mods", () => <ModsDialog name={entry.projectName} slug={entry.slug} folder="" mods={{} as never} onClose={noop} />],
        ["Uninstall apps", () => <UninstallTicked ids={ids} remove={false} onClose={noop} onDone={noop} />],
        ["Remove apps", () => <UninstallTicked ids={ids} remove onClose={noop} onDone={noop} />],
        ["Share a playlist", () => <ShareDialog collection={{ key: "sample", name: "My playlist", tags: [], consoles: [] } as never} entries={Object.values(catalog).slice(0, 5)} onSignIn={noop} onClose={noop} />],
        ["Add a shared playlist", () => <FollowDialog onClose={noop} />],
        ["Game crashed", () => <GameFailed failure={{ id, folder: "Test Port", kind: "crashed", code: -1073741819, what: "access violation", line: null }} entry={entry} onClose={noop} />],
        ["Preparing", () => <Running preparing={preparing as never} />],
        ["Preparing failed", () => <Failed preparing={{ ...preparing, failed: { message: "Sample failure", log: "" } } as never} />],
        ["Choose a file", () => <Browser ask={{ id: 1, folder: false, title: "Choose a file", extensions: [] }} onDone={noop} />],
      ];
  // In the groups' order, each popup with its group; any not in a group last, under Other.
  const grouped = GROUPS.flatMap(([group, names]) => names.flatMap((name) => slides.filter(([n]) => n === name).map((sl) => [group, ...sl] as const)));
  const list = [...grouped, ...slides.filter(([n]) => !grouped.some((g) => g[1] === n)).map((sl) => ["Other", ...sl] as const)];
  const groups = [...new Set(list.map(([g]) => g))];
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setAt((n) => Math.min(n + 1, list.length - 1));
      else if (e.key === "ArrowLeft") setAt((n) => Math.max(n - 1, 0));
      else if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [list.length, onClose]);
  const shown = list[at];
  // One dim of its own behind every popup, so moving between them only changes the popup, not the dim.
  useEffect(() => {
    document.body.classList.add("debug-gallery-open");
    return () => document.body.classList.remove("debug-gallery-open");
  }, []);
  return (
    <>
      {createPortal(<div className="debug-gallery-dim" aria-hidden="true" />, document.body)}
      {/* In the window's top layer, as the dim is, so every popup draws above the dim. */}
      {createPortal(<Catch key={at}>{shown?.[2]()}</Catch>, document.body)}
      {createPortal(
      <nav className="debug-gallery-bar" aria-label="All popups">
        <div className="debug-gallery-rows">
          <ol>
            {groups.map((group) => (
              <li key={group} data-at={shown?.[0] === group || undefined}>
                <button type="button" onClick={() => setAt(list.findIndex(([g]) => g === group))}>
                  <Icon of={group} />
                  <span>{group}</span>
                </button>
              </li>
            ))}
          </ol>
          <ol>
            {list.map(([group, name], i) =>
              group !== shown?.[0] ? null : (
                <li key={name} data-at={i === at || undefined}>
                  <button type="button" onClick={() => setAt(i)} onMouseEnter={() => setAt(i)}>
                    <Icon of={name} />
                    <span>{name}</span>
                  </button>
                </li>
              ),
            )}
          </ol>
        </div>
        {import.meta.env.DEV && (
          <button type="button" className="debug-gallery-real" aria-pressed={real} title={real ? "Buttons are real: they really install, move, rename and delete" : "Buttons are fake: nothing happens"} onClick={() => setReal(!real)}>
            {real ? <Zap size={20} aria-hidden="true" /> : <ZapOff size={20} aria-hidden="true" />}
            <span>{real ? "Real" : "Fake"}</span>
          </button>
        )}
        <button type="button" className="debug-gallery-close" aria-label="Close" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
        {!entry && <p className="debug-gallery-error">No apps to make sample popups with.</p>}
      </nav>,
      document.body,
      )}
    </>
  );
}

/** Mounted once in the window: opens when the debug menu asks. */
export function PopupGallery() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_POPUP_GALLERY, show);
    return () => window.removeEventListener(OPEN_POPUP_GALLERY, show);
  }, []);
  return open ? <Gallery onClose={() => setOpen(false)} /> : null;
}
