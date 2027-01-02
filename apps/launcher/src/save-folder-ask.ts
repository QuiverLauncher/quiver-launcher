/**
 * "Ask me before using a save folder" (Settings, Apps, Saves): after an app closes, the player is shown the folder
 * Quiver backs its saves up from, and confirms it, picks another, or says "Not now". Until they confirm it, its
 * backups stay on this computer. Which apps wait, and that nothing is sent meanwhile, is the Rust side's (saves.rs
 * `waits`, `asks`, `sendable`); here is when the question shows, and what its answers do. The desktop's dialog is
 * save-folder-prompt.tsx, TV mode's tv/programs/SaveFolderPrompt.tsx.
 *
 * One app at a time, only ones that closed, and never while an app runs, over another dialog, or in a window that isn't
 * on screen: a Quiver a shortcut started doesn't open one for it. Rust keeps the question on the disk, so it comes
 * the next time the player has Quiver open.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "@lingui/core/macro";
import { native, type SavesInfo, type SavesOf } from "./native";
import type { SaveCorrection } from "./save-correction";
import { savesChanged } from "./saves";

/** The app asked about, and its places as the question shows them: none when Quiver found no folder. */
export type SaveFolderAsk = {
  of: SavesOf;
  name: string;
  info: SavesInfo;
  /** "Use this folder", for the places shown. Rejects with what to say. */
  confirm: () => Promise<void>;
  /** The player's own folder. Rejects with why it can't be used; the question stays for another. */
  choose: () => Promise<void>;
  /** Not asked again about these places. */
  notNow: () => void;
  /** The player chose a folder in place of Quiver's: it's in use, and they can say the suggestion was wrong. */
  chosen?: { path: string; correction: SaveCorrection; close: () => void };
};

/** How long after Quiver opens it first looks: what a start shows first (setup, an announcement) is up by then. */
const AT_START_MS = 1500;
/** How often it looks whether the dialog in its way has closed. */
const AGAIN_MS = 800;
/** A dialog in the question's way. In TV mode its pages are dialogs too, which the question goes over as TV mode's others do. */
const OPEN = '[role="dialog"]';
const OPEN_TV = '.tv-root :is([aria-modal="true"], .tv-dialog-backdrop, .tv-dropdown), .tv-picker-layer [role="dialog"]';

export function useSaveFolderAsk(via: {
  on: boolean;
  tv: () => boolean;
  apps: () => SavesOf[];
  nameOf: (id: string) => string;
  /** An app is on its way to starting. */
  busy: () => boolean;
  /** The player confirmed or chose the folder. */
  settled: (id: string) => void;
  /** What the player can tell Quiver about the suggestion their folder replaced. */
  correction: (id: string, info: SavesInfo | null) => SaveCorrection | null;
}): { asked: SaveFolderAsk | null; look: () => void; aside: () => void } {
  const [asked, setAsked] = useState<SaveFolderAsk | null>(null);
  const now = useRef({ via, asked });
  now.current = { via, asked };
  /** The latest look: an older one that's still waiting for an answer stops. */
  const turn = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const look = useCallback((after = 0) => {
    const mine = ++turn.current;
    clearTimeout(timer.current);
    const blocked = () => now.current.via.busy() || Boolean(document.querySelector(now.current.via.tv() ? OPEN_TV : OPEN));
    const ask = async () => {
      const { via, asked } = now.current;
      if (!via.on || asked || mine !== turn.current) return;
      const apps = via.apps();
      const [id] = (await native.savesToAsk(apps)) ?? [];
      const of = apps.find((app) => app.id === id);
      // Not on screen: it looks again when the player opens the window.
      if (!of || !(await native.windowVisible())) return;
      const info = await native.savesInfo(of);
      if (mine !== turn.current || !info?.ask) return;
      if (blocked()) return wait();
      const close = () => setAsked(null);
      const shown = (info: SavesInfo): SaveFolderAsk => ({
        of,
        name: now.current.via.nameOf(of.id),
        info,
        async confirm() {
          const after = await native.savesConfirm(of, info.places.map((p) => p.template));
          // Its places changed while the question was open: the player sees the ones it has now.
          if (after?.waiting) return setAsked(shown(after));
          close();
          now.current.via.settled(of.id);
          look(AGAIN_MS);
        },
        async choose() {
          const path = await native.pickFolder(t`Choose where this app saves`, info.places.find((p) => p.exists)?.path, [of.folder, of.dir]);
          if (!path) return;
          const after = await native.savesChoose(of, path);
          const correction = now.current.via.correction(of.id, after);
          now.current.via.settled(of.id);
          const done = () => (close(), look(AGAIN_MS));
          // Not when the question was taken away meanwhile: an app is starting.
          if (!correction || !now.current.asked) return done();
          setAsked({ ...shown(info), chosen: { path: after?.places[0]?.path || path, correction, close: done } });
        },
        notNow() {
          close();
          void native
            .savesNotNow(of, info.places.map((p) => p.template))
            .then(() => (savesChanged(of.id), look(AGAIN_MS)))
            .catch(() => {});
        },
      });
      setAsked(shown(info));
    };
    const wait = () => {
      timer.current = setTimeout(() => (blocked() ? wait() : void ask().catch(() => {})), AGAIN_MS);
    };
    if (after) timer.current = setTimeout(() => void ask().catch(() => {}), after);
    else void ask().catch(() => {});
  }, []);

  useEffect(() => {
    if (!via.on) return setAsked(null);
    look(AT_START_MS);
    const back = () => document.visibilityState === "visible" && look();
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => {
      turn.current += 1;
      clearTimeout(timer.current);
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", back);
    };
  }, [via.on, look]);

  return {
    asked,
    look: useCallback(() => look(), [look]),
    /** Takes the question away unanswered: an app is starting. */
    aside: useCallback(() => {
      turn.current += 1;
      clearTimeout(timer.current);
      setAsked(null);
    }, []),
  };
}

/** One answer at a time, and what kept the last one from working. For both modes' dialogs. */
export function useSaveFolderAnswers(asked: SaveFolderAsk | null) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = asked?.of.id;
  useEffect(() => (setBusy(false), setError(null)), [id]);
  const run = (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    work()
      .catch((e) => setError(typeof e === "string" ? e : t`Couldn't use that folder. Choose another.`))
      .finally(() => setBusy(false));
  };
  return {
    busy,
    error,
    confirm: () => asked && run(asked.confirm),
    choose: () => asked && run(asked.choose),
    // The folder window's own Escape closes that, not the question under it.
    notNow: () => void (!busy && asked?.notNow()),
  };
}

/** Who said where the app saves. */
export const savesFrom = (from: SavesInfo["from"]) =>
  from === "catalog" ? t`From Quiver's catalog.` : from === "found" ? t`Quiver saw the app save here.` : t`Chosen for this app.`;

/** The button that confirms an app's save folders: all of those shown. */
export const confirmFolderLabel = (folders: number) => (folders > 1 ? t`Use these folders` : t`Use this folder`);

/** On a backup made while its folder wasn't confirmed. */
export const notConfirmedLabel = () => t({ message: "Folder not confirmed", comment: "On a save backup's row: the player hasn't confirmed the folder it was made from, so it stays on this computer" });
