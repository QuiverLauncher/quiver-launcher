/**
 * Whether TV mode shows: the player's setting, or by itself in Steam's Game Mode unless they turned it off
 * (tvModeOn). The top bar's TV button turns it on; TV mode's Settings, or its Exit, turn it off.
 */
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { tvModeOn, useLauncher } from "../store";
import { savedTvSettings, tvSettings, type TvSettings } from "./settings";

/**
 * Whether the last input in TV mode (including shared dialogs and the TV file browser rendered above it) came from
 * a controller rather than a keyboard. Kept at module level so `TvMode`, `TvDialogHintBar`, and `TvFileBrowser`
 * always show matching button/key glyphs across transitions.
 */
let tvPadLastValue = false;
const tvPadLastListeners = new Set<() => void>();

export const setTvPadLast = (on: boolean) => {
  if (tvPadLastValue === on) return;
  tvPadLastValue = on;
  for (const l of tvPadLastListeners) l();
};

export const useTvPadLast = () =>
  useSyncExternalStore(
    (l) => {
      tvPadLastListeners.add(l);
      return () => tvPadLastListeners.delete(l);
    },
    () => tvPadLastValue,
  );

/** Dark Night Navy token scope applied to `.tv-picker-layer` and TV-hosted settings panes, even if desktop uses Light theme. */
export const TV_LAYER_TOKENS: Record<string, string> = {
  colorScheme: "dark",
  "--bg": "#090f17",
  "--panel": "#131922",
  "--card": "#141a23",
  "--raised": "#151d29",
  "--field": "#1a2330",
  "--field-hover": "#222d3e",
  "--line": "rgb(255 255 255 / 0.1)",
  "--line-strong": "rgb(255 255 255 / 0.18)",
  "--fg": "#e8eaee",
  "--strong": "#f8fafc",
  "--text-2": "#cbd5e1",
  "--muted": "#8b97a8",
  "--accent": "#38bdf8",
  "--accent-hover": "#5ccbfa",
  "--accent-soft": "#38bdf82e",
  "--on-accent": "#04121b",
  "--link": "#7dd3fc",
  "--green": "#8ac3a2",
  "--danger": "#e38c87",
  "--overlay": "rgb(5 8 14 / 0.78)",
  "--segment-on": "#243247",
  "--shadow": "rgb(0 0 0 / 0.55)",
  "--card-shadow": "rgb(0 0 0 / 0.35)",
};

/**
 * Whether an in-TV screen (such as full Launcher Settings sections) is currently driven by `spatial.ts`
 * so D-pad/analog/keyboard navigation, dropdowns, and live controller/keyboard rebinding work natively.
 */
let tvSpatialOverlayValue = false;
const tvSpatialOverlayListeners = new Set<() => void>();

export const setTvSpatialOverlay = (on: boolean) => {
  if (tvSpatialOverlayValue === on) return;
  tvSpatialOverlayValue = on;
  for (const l of tvSpatialOverlayListeners) l();
};

export const useTvSpatialOverlay = () =>
  useSyncExternalStore(
    (l) => {
      tvSpatialOverlayListeners.add(l);
      return () => tvSpatialOverlayListeners.delete(l);
    },
    () => tvSpatialOverlayValue,
  );

export function useTvMode() {
  const { settings, config, setSettings } = useLauncher();
  const open = tvModeOn(settings, config);
  const set = useCallback((on: boolean) => setSettings((s) => ({ ...s, tvMode: on ? "on" : "off" })), [setSettings]);
  return useMemo(() => ({ open, set }), [open, set]);
}

/** TV mode's settings, in the launcher's (`tv`). */
export function useTvSettings() {
  const { settings, setSettings } = useLauncher();
  const saved = settings.tv;
  const set = useCallback((patch: Partial<TvSettings>) => setSettings((s) => ({ ...s, tv: savedTvSettings(s.tv, patch) })), [setSettings]);
  return {
    settings: useMemo(() => tvSettings(saved), [saved]),
    set,
  };
}
