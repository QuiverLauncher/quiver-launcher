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
import { useLauncher, type Settings } from "./store";
import { IconRain } from "./icon-rain";
import { captureFailure, failureKind, reasonOf, track } from "./telemetry";
import { SETTINGS_SWITCH_CLASS, settingsToggleClass } from "./settings-heading";
import { SNOOZE_MS, snoozeLeft } from "./update-snooze";
import { versionLabel } from "./versions";

type State = {
  /** The newest found, whether or not it's offered now (`offered`). */
  available: LauncherUpdate | null;
  /** Settings asked, and there's no answer yet. */
  checking: boolean;
  /** Settings asked, and there's nothing newer. */
  upToDate: boolean;
  installing: { done: number; total?: number | null } | null;
  error: string | null;
};

let state: State = { available: null, checking: false, upToDate: false, installing: null, error: null };
const listeners = new Set<() => void>();
const set = (change: Partial<State>) => {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
};
const useUpdateState = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );

/** The last check started. Only its answer counts: an earlier one's can come after it. */
let latest = 0;

async function check(preview: boolean, asked: boolean) {
  const id = ++latest;
  if (asked) set({ checking: true, error: null, upToDate: false });
  try {
    const found = await native.checkUpdate(preview);
    if (id !== latest) return;
    // The one being installed stays, whatever is out now.
    set(state.installing ? { checking: false } : { available: found, checking: false, error: null, upToDate: asked && !found });
  } catch (e) {
    if (id !== latest) return;
    // A check that fails on its own is quiet; one the player asked for says why.
    if (asked) set({ checking: false, error: String(e) });
    captureFailure("launcher_update_check", e, { asked });
  }
}

/**
 * The update to offer, everywhere at once: none while it's put off, nor a preview once previews are off, unless this copy
 * is one itself, which gets them all the same (update.rs's newest). One being installed always shows.
 */
function offered({ available, installing }: State, settings: Settings, version: string): LauncherUpdate | null {
  if (!available || installing) return available;
  if (available.preview && !settings.previewUpdates && !version.includes("-")) return null;
  return snoozeLeft(settings.launcherUpdateSnoozedUntil, Date.now()) ? null : available;
}

const withoutSnooze = ({ launcherUpdateSnoozedUntil: _, ...rest }: Settings): Settings => rest;

async function install(version: string) {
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

/**
 * Checks once shortly after the launcher starts, past first paint, and again when previews are turned on or off; never
 * by itself with QUIVER_NO_UPDATE_CHECK set (update.rs), which comes with the settings, before anything here runs. A
 * snooze doesn't stop a check, only its offer.
 */
export function useUpdateCheck() {
  const { config, settings, setSettings } = useLauncher();
  const preview = Boolean(settings.previewUpdates);
  const byItself = !config.noUpdateCheck;
  useEffect(() => {
    // An answer still to come is about the other kind of releases: asked again, if the player asked.
    const started = ++latest;
    if (state.checking) return void check(preview, true);
    if (state.upToDate) set({ upToDate: false });
    if (!byItself) return;
    // Unless the player has asked since.
    const timer = window.setTimeout(() => started === latest && void check(preview, false), 600);
    return () => window.clearTimeout(timer);
  }, [preview, byItself]);

  // A snooze that's over (or was never one) goes, so the offer is back in a launcher left open too.
  const until = settings.launcherUpdateSnoozedUntil;
  useEffect(() => {
    if (until === undefined) return;
    const end = () => setSettings((s) => (s.launcherUpdateSnoozedUntil === until ? withoutSnooze(s) : s));
    const left = snoozeLeft(until, Date.now());
    if (!left) return end();
    const timer = window.setTimeout(end, left);
    return () => window.clearTimeout(timer);
  }, [until, setSettings]);
}

/** The launcher's own update, wherever it's offered: what's out, installing it, and putting it off for 7 days. */
export function useLauncherUpdate() {
  const { config, settings, setSettings } = useLauncher();
  const now = useUpdateState();
  const remindLater = () => setSettings((s) => ({ ...s, launcherUpdateSnoozedUntil: Date.now() + SNOOZE_MS }));
  return { available: offered(now, settings, config.version), installing: now.installing, error: now.error, install, remindLater };
}

const percent = (p: { done: number; total?: number | null }) => (p.total ? Math.floor((p.done / p.total) * 100) : null);

/** The update's page on GitHub, from its notes, as a release's card says it. */
function ReleasePageButton({ update }: { update: LauncherUpdate }) {
  const version = versionLabel(update.version);
  const host = "GitHub";
  return (
    <button
      type="button"
      className="changelog-other mr-auto inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
      onClick={() => void native.openUrl(update.url)}
    >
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
          <button
            type="button"
            className="primary inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold text-on-accent transition-colors hover:bg-accent-hover"
            onClick={() => (onClose(), void install(update.version))}
          >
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
  const { available, installing, error, remindLater } = useLauncherUpdate();
  const [reading, setReading] = useState(false);
  if (!available) return null;
  const version = available.version;
  const done = installing && percent(installing);
  return (
    <div
      className="banner launcher-update mb-5 flex flex-wrap items-center gap-4 rounded-lg border border-accent/33 bg-accent/[0.08] px-4 py-3.5 text-sm"
      role="status"
      aria-label={t`Launcher update`}
    >
      {installing ? (
        <p className="m-0 flex-[1_1_220px]">
          {done === null
            ? t`Updating to ${version}… Quiver Launcher restarts when it's done.`
            : t`Updating to ${version}… ${done}% Quiver Launcher restarts when it's done.`}
        </p>
      ) : (
        <>
          <p className="m-0 flex-[1_1_220px]">
            {available.preview ? t`A preview of Quiver Launcher ${version} is out.` : t`Quiver Launcher ${version} is out.`}
            {available.manual ? ` ${available.manual}` : ""}
            {error && <span className="job-error text-danger"> {error}</span>}
          </p>
          {/* Together, so a narrow window moves them all under the text rather than the last alone. */}
          <div className="flex flex-wrap items-center gap-2">
            {available.manual ? (
              <button
                className="primary inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-3.5 py-[7px] text-[13px] font-medium whitespace-nowrap text-on-accent shadow-none transition-colors hover:bg-accent-hover"
                onClick={() => void native.openUrl(available.url)}
              >
                <Trans>Open the release page</Trans>
              </button>
            ) : (
              <>
                <button
                  className="primary inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-3.5 py-[7px] text-[13px] font-medium whitespace-nowrap text-on-accent shadow-none transition-colors hover:bg-accent-hover"
                  onClick={() => void install(available.version)}
                >
                  {error ? t`Try again` : t`Update now`}
                </button>
                <button
                  className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-button px-3.5 py-[7px] text-[13px] font-medium whitespace-nowrap text-strong shadow-[inset_0_0_0_1px_var(--line-strong)] transition-colors hover:bg-button-hover"
                  onClick={() => setReading(true)}
                >
                  <Trans>What&apos;s new</Trans>
                </button>
              </>
            )}
            <button
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-button px-3.5 py-[7px] text-[13px] font-medium whitespace-nowrap text-strong shadow-[inset_0_0_0_1px_var(--line-strong)] transition-colors hover:bg-button-hover"
              onClick={remindLater}
            >
              <Trans comment="Button: puts off Quiver Launcher's own update for 7 days">Remind me later</Trans>
            </button>
          </div>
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
  const { checking, upToDate, error } = useUpdateState();
  const { available } = useLauncherUpdate();
  const version = config.version;
  const newer = available?.version;
  // Clicks on the version number, each within a moment of the last: the third starts the icons falling.
  const [clicks, setClicks] = useState({ count: 0, at: 0 });
  const [raining, setRaining] = useState(false);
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
    if (count >= 3) setRaining(true);
  };
  return (
    <>
      <div className="version-row flex min-h-12 items-center justify-between gap-4 text-sm text-text-2">
        {/* Not text to select, but to click: three times, and something falls (icon-rain.tsx). */}
        <button
          ref={versionButton}
          type="button"
          className="version-number relative min-h-0 cursor-pointer border-0 bg-transparent p-0 text-lg font-semibold text-muted select-none transition-colors duration-250 hover:bg-transparent hover:text-strong"
          onClick={clicked}
        >
          <Trans>Version {version}</Trans>
          {/* A burst of lines round it at each click, drawn again each time (a new key). */}
          {burstAt > 0 && (
            <span key={burstAt} className="version-burst pointer-events-none absolute top-1/2 left-1/2 size-0 motion-reduce:hidden" aria-hidden="true">
              {BURST.map((a, i) => (
                <span
                  key={i}
                  className="absolute -top-[5px] -left-px h-2.5 w-0.5 animate-[version-burst_0.45s_ease-out] rounded-[1px] bg-accent opacity-0 [transform:rotate(var(--a))_translateY(-14px)_scaleY(0.4)]"
                  style={{ "--a": `${a}deg`, "--reach": i % 2 ? "34px" : "46px" } as CSSProperties}
                />
              ))}
            </span>
          )}
        </button>
        {raining && <IconRain onDone={stopRain} />}
        <button
          className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold text-fg transition-colors hover:enabled:bg-field-hover hover:enabled:text-strong"
          disabled={checking}
          onClick={() => {
            setSettings(withoutSnooze);
            void check(Boolean(settings.previewUpdates), true);
          }}
        >
          {checking ? t`Checking…` : t`Check for updates`}
        </button>
      </div>
      <label className={settingsToggleClass(Boolean(settings.previewUpdates))}>
        <input
          className={SETTINGS_SWITCH_CLASS}
          type="checkbox"
          checked={Boolean(settings.previewUpdates)}
          onChange={(e) => setSettings({ ...settings, previewUpdates: e.target.checked })}
        />
        <Trans>Include preview updates</Trans>
      </label>
      {upToDate && (
        <p className="m-0 text-[13px]" role="status">
          <Trans>You have the newest version.</Trans>
        </p>
      )}
      {available && (
        <p className="m-0 text-[13px]" role="status">
          <Trans>{newer} is ready to install: see the banner above the list.</Trans>
        </p>
      )}
      {error && !available && (
        <p className="job-error m-0 text-[13px] text-danger" role="status">
          {error}
        </p>
      )}
    </>
  );
}
