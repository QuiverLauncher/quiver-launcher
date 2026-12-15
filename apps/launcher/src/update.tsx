/**
 * Quiver Launcher updating itself: checked when it starts and from Settings,
 * offered in a banner above the list with its notes a click away, and installed
 * in one click where this copy can update itself (otherwise the release page opens).
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { NotesDialog } from "./detail";
import { native, type LauncherUpdate } from "./native";
import { useLauncher } from "./store";
import { IconRain } from "./icon-rain";
import { captureFailure, failureKind, reasonOf, track } from "./telemetry";
import { versionLabel } from "./versions";
import { OPEN_POPUP_GALLERY } from "./debug-popups";
import { Bug, BugOff, Copy, Download, LayoutGrid, Pencil, Pill } from "lucide-react";

type State = {
  available: LauncherUpdate | null;
  checking: boolean;
  /** Settings asked, and there's nothing newer. */
  upToDate: boolean;
  dismissed: boolean;
  installing: { done: number; total?: number | null } | null;
  error: string | null;
  /** A pretend update (a right-click on Settings' version number), to see the banner and its notes: nothing installs. */
  test?: boolean;
};

let state: State = { available: null, checking: false, upToDate: false, dismissed: false, installing: null, error: null };
const listeners = new Set<() => void>();
const set = (change: Partial<State>) => {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
};

/** Settings' Debug section shows once the icons have fallen (three clicks on the version number): kept on this computer. */
const DEBUG_KEY = "quiver-debug-unlocked";
const DEBUG_UNLOCKED = "quiver-debug-unlocked-now";
function unlockDebug(on = true) {
  try {
    if (on) localStorage.setItem(DEBUG_KEY, "1");
    else localStorage.removeItem(DEBUG_KEY);
  } catch {
    /* Kept until the window closes. */
  }
  window.dispatchEvent(new CustomEvent(DEBUG_UNLOCKED, { detail: on }));
}
/** Whether Settings' Debug section shows. */
export function useDebugUnlocked() {
  const [unlocked, setUnlocked] = useState(() => localStorage.getItem(DEBUG_KEY) === "1");
  useEffect(() => {
    const now = (e: Event) => setUnlocked((e as CustomEvent<boolean>).detail !== false);
    window.addEventListener(DEBUG_UNLOCKED, now);
    return () => window.removeEventListener(DEBUG_UNLOCKED, now);
  }, []);
  return unlocked;
}
/** Allow info page editing (Debug): app pages' columns, moving boxes, and their right-click list; off, every player's
 * pages are laid out the same, the default way. */
const EDIT_KEY = "quiver-info-page-editing";
const EDIT_CHANGED = "quiver-info-page-editing-now";
function allowInfoEditing(on: boolean) {
  try {
    if (on) localStorage.setItem(EDIT_KEY, "1");
    else localStorage.removeItem(EDIT_KEY);
  } catch {
    /* Kept until the window closes. */
  }
  window.dispatchEvent(new Event(EDIT_CHANGED));
}
/** Whether info pages can be edited: allowed in Debug, and Debug still unlocked. */
export function useInfoPageEditing() {
  const unlocked = useDebugUnlocked();
  const [on, setOn] = useState(() => localStorage.getItem(EDIT_KEY) === "1");
  useEffect(() => {
    const now = () => setOn(localStorage.getItem(EDIT_KEY) === "1");
    window.addEventListener(EDIT_CHANGED, now);
    return () => window.removeEventListener(EDIT_CHANGED, now);
  }, []);
  return unlocked && on;
}
/** Show all setup pills (Debug): every kind of blue "needs your..." pill on app pages, while info pages can be edited. */
const PILLS_KEY = "quiver-debug-setup-pills";
const PILLS_CHANGED = "quiver-debug-setup-pills-now";
function showSetupPills(on: boolean) {
  try {
    if (on) localStorage.setItem(PILLS_KEY, "1");
    else localStorage.removeItem(PILLS_KEY);
  } catch {
    /* Kept until the window closes. */
  }
  window.dispatchEvent(new Event(PILLS_CHANGED));
}
export function useAllSetupPills() {
  const editing = useInfoPageEditing();
  const [on, setOn] = useState(() => localStorage.getItem(PILLS_KEY) === "1");
  useEffect(() => {
    const now = () => setOn(localStorage.getItem(PILLS_KEY) === "1");
    window.addEventListener(PILLS_CHANGED, now);
    return () => window.removeEventListener(PILLS_CHANGED, now);
  }, []);
  return editing && on;
}
/** A pretend update, to see the banner and its notes: nothing installs. */
function pretendUpdate(version: string) {
  set({
    test: true,
    dismissed: false,
    installing: null,
    error: null,
    available: { version: `${version}-test`, notes: "## Test update\n\nPretend notes, to see how What's new looks.\n\n- One change\n- Another change", url: "https://github.com/QuiverLauncher/quiver-launcher/releases", preview: false },
  });
}
/** Settings → Quiver App → Debug: ways to see parts of Quiver that are hard to reach. */
export function DebugSettings() {
  const { config, setSettings } = useLauncher();
  const editing = useInfoPageEditing();
  const pills = useAllSetupPills();
  return (
    <div className="debug-tools">
      <button type="button" aria-pressed={editing} onClick={() => allowInfoEditing(!editing)}>
        <Pencil size={15} aria-hidden="true" />
        {editing ? "Edit info page: on" : "Edit info page: off"}
      </button>
      {editing && (
        <button type="button" aria-pressed={pills} onClick={() => showSetupPills(!pills)}>
          <Pill size={15} aria-hidden="true" />
          {pills ? "All setup pills: on" : "All setup pills: off"}
        </button>
      )}
      {/* Every info page tab's columns, boxes and widths as set here, to make them everyone's defaults. */}
      <button type="button" onClick={() => {
        const all: Record<string, unknown> = {};
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k?.startsWith("page-columns")) {
            try {
              all[k] = JSON.parse(localStorage.getItem(k) ?? "null");
            } catch {
              all[k] = null;
            }
          }
        }
        void navigator.clipboard.writeText(JSON.stringify(all, null, 2));
      }}>
        <Copy size={15} aria-hidden="true" />
        Copy info page layout
      </button>
      <button type="button" onClick={() => (setSettings((x) => ({ ...x, supportBannerFor: config.version })), pretendUpdate(config.version))}>
        <Download size={15} aria-hidden="true" />
        Pretend update
      </button>
      <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_POPUP_GALLERY))}>
        <LayoutGrid size={15} aria-hidden="true" />
        See all popups
      </button>
      <button type="button" className="debug-exit" onClick={() => unlockDebug(false)}>
        <BugOff size={15} aria-hidden="true" />
        Exit debug mode
      </button>
    </div>
  );
}
const useUpdateState = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );

async function check(preview: boolean, asked: boolean) {
  set({ checking: true, error: null, upToDate: false });
  try {
    const available = await native.checkUpdate(preview);
    set({ available, test: false, upToDate: asked && !available, dismissed: asked ? false : state.dismissed });
  } catch (e) {
    // A check that fails on its own is quiet; one the player asked for says why.
    if (asked) set({ error: String(e) });
    captureFailure("launcher_update_check", e, { asked });
  } finally {
    set({ checking: false });
  }
}

async function install(version: string) {
  if (state.test) return;
  set({ installing: { done: 0 }, error: null });
  const off = native.onUpdateProgress((p) => set({ installing: p }));
  track("launcher_update_started", { to: version });
  try {
    // On success this copy closes and the new one starts.
    await native.installUpdate(version);
  } catch (e) {
    set({ installing: null, error: String(e) });
    track("launcher_update_failed", { to: version, reason: reasonOf(e), error: failureKind(e) });
    captureFailure("launcher_update", e, { version });
  } finally {
    void off.then((stop) => stop());
  }
}

/** Checks once when the launcher starts. */
export function useUpdateCheck() {
  const { settings } = useLauncher();
  useEffect(() => void check(Boolean(settings.previewUpdates), false), []); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The launcher's own update, for Downloads: what's out, and installing it. */
export function useLauncherUpdate() {
  const { available, installing, error } = useUpdateState();
  return { available, installing, error, install };
}

const percent = (p: { done: number; total?: number | null }) => (p.total ? Math.floor((p.done / p.total) * 100) : null);

/** The update's page on GitHub, from its notes, as a release's card says it. */
function ReleasePageButton({ update }: { update: LauncherUpdate }) {
  const version = versionLabel(update.version);
  const host = "GitHub";
  return (
    <button type="button" className="changelog-other" onClick={() => void native.openUrl(update.url)}>
      <Trans>
        View {version} on {host}
      </Trans>
    </button>
  );
}

/**
 * The update's notes, over the page: the banner's What's new and Downloads' See changelog.
 * Update now at the end where this copy can update itself; otherwise its page is the way on.
 */
export function LauncherNotes({ update, onClose }: { update: LauncherUpdate; onClose: () => void }) {
  const { error } = useUpdateState();
  const name = "Quiver Launcher";
  return (
    <NotesDialog
      title={t`What's new in ${name}`}
      releases={[{ version: update.version, notes: update.notes }]}
      other={<ReleasePageButton update={update} />}
      update={
        update.manual ? undefined : (
          <button type="button" className="primary" onClick={() => (onClose(), void install(update.version))}>
            {error ? t`Try again` : t`Update now`}
          </button>
        )
      }
      onClose={onClose}
    />
  );
}

/** Above the list while an update is waiting. */
export function UpdateBanner() {
  const { available, dismissed, installing, error } = useUpdateState();
  const [reading, setReading] = useState(false);
  if (!available || dismissed) return null;
  const version = available.version;
  const done = installing && percent(installing);
  return (
    <div className="banner launcher-update" role="status" aria-label={t`Launcher update`}>
      {installing ? (
        <p>
          {done === null
            ? t`Updating to ${version}… Quiver Launcher restarts when it's done.`
            : t`Updating to ${version}… ${done}% Quiver Launcher restarts when it's done.`}
        </p>
      ) : (
        <>
          <p>
            {available.preview ? t`A preview of Quiver Launcher ${version} is out.` : t`Quiver Launcher ${version} is out.`}
            {available.manual ? ` ${available.manual}` : ""}
            {error && <span className="job-error"> {error}</span>}
          </p>
          {available.manual ? (
            <button className="primary" onClick={() => void native.openUrl(available.url)}>
              <Trans>Open the release page</Trans>
            </button>
          ) : (
            <>
              <button className="primary" onClick={() => void install(available.version)}>
                {error ? t`Try again` : t`Update now`}
              </button>
              <button onClick={() => setReading(true)}>
                <Trans>What&apos;s new</Trans>
              </button>
            </>
          )}
          <button onClick={() => set({ dismissed: true })}>
            <Trans>Not now</Trans>
          </button>
          {reading && <LauncherNotes update={available} onClose={() => setReading(false)} />}
        </>
      )}
    </div>
  );
}

/**
 * Settings: Quiver Launcher's version with a way to check for a newer one beside it, then preview updates; the first
 * of App updates (app-updates.tsx).
 */
/** The directions of the lines bursting out of the version number as it's clicked. */
const BURST = [0, 45, 90, 135, 180, 225, 270, 315];

export function UpdateSettings() {
  const { config, settings, setSettings } = useLauncher();
  const { available, checking, upToDate, error, dismissed } = useUpdateState();
  const version = config.version;
  const newer = available?.version;
  // Clicks on the version number, each within a moment of the last: the third starts the icons falling.
  const [clicks, setClicks] = useState({ count: 0, at: 0 });
  const [raining, setRaining] = useState(false);
  const unlocked = useDebugUnlocked();
  // Its burst plays once by itself each time it comes into sight: Quiver updates opened, in two columns or three.
  const versionButton = useRef<HTMLButtonElement>(null);
  const [seenAt, setSeenAt] = useState(0);
  useEffect(() => {
    const el = versionButton.current;
    if (!el) return;
    const watch = new IntersectionObserver((seen) => seen.some((s) => s.isIntersecting) && setSeenAt(Date.now()));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const burstAt = Math.max(clicks.at, seenAt);
  const stopRain = useCallback(() => setRaining(false), []);
  const clicked = () => {
    const now = Date.now();
    const count = now - clicks.at < 1500 ? clicks.count + 1 : 1;
    setClicks({ count: count >= 3 ? 0 : count, at: now });
    if (count >= 3) {
      setRaining(true);
      unlockDebug();
    }
  };
  return (
    <>
      <div className="version-row">
        {/* Not text to select, but to click: three times, and something falls (icon-rain.tsx). */}
        <button
          ref={versionButton}
          type="button"
          className="version-number"
          onClick={clicked}
        >
          <Trans>Version {version}</Trans>
          {/* A burst of lines round it at each click, drawn again each time (a new key). */}
          {burstAt > 0 && (
            <span key={burstAt} className="version-burst" aria-hidden="true">
              {BURST.map((a, i) => (
                <span key={i} style={{ "--a": `${a}deg`, "--reach": i % 2 ? "34px" : "46px" } as CSSProperties} />
              ))}
            </span>
          )}
        </button>
        {unlocked && <span className="debug-unlocked">Debug menu unlocked!</span>}
        {raining && <IconRain onDone={stopRain} />}
        <button disabled={checking} onClick={() => void check(Boolean(settings.previewUpdates), true)}>
          {checking ? t`Checking…` : t`Check for updates`}
        </button>
      </div>
      <label className="toggle">
        <input
          type="checkbox"
          checked={Boolean(settings.previewUpdates)}
          onChange={(e) => setSettings({ ...settings, previewUpdates: e.target.checked })}
        />
        <Trans>Include preview updates</Trans>
      </label>
      {upToDate && (
        <p role="status">
          <Trans>You have the newest version.</Trans>
        </p>
      )}
      {available && !dismissed && (
        <p role="status">
          <Trans>{newer} is ready to install: see the banner above the list.</Trans>
        </p>
      )}
      {error && !available && (
        <p className="job-error" role="status">
          {error}
        </p>
      )}
    </>
  );
}

/** Once the debug menu is unlocked: the top bar's Quiver button, a bug that drops the debug buttons down under it. */
export function DebugBrand() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div ref={box} className="debug-brand" onClick={(e) => e.target instanceof HTMLButtonElement && e.target.closest(".debug-tools") && setOpen(false)}>
      <button type="button" className="brand icon-only" tabIndex={-1} aria-label="Debug" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Bug size={26} aria-hidden="true" />
      </button>
      {open && <DebugSettings />}
    </div>
  );
}
