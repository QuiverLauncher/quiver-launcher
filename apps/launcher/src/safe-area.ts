/**
 * Room for Android's system bars (status bar, camera cutout, navigation bar) as `--safe-top/right/bottom/left`.
 *
 * The app draws edge to edge (MainActivity), so the page itself must keep clear of the bars. older Android System
 * WebView (109 in the report) gives `env(safe-area-inset-*)` as 0 there, which put the status bar over
 * the top bar (issue 861). MainActivity hands the page the real insets through `window.quiverSafeArea`, in
 * device pixels; each variable takes the larger of those and the webview's own `env()` value. Both are divided by
 * html's zoom (the interface size), which scales every length on the page, env() too, so the bars get the room they
 * take on the screen at any size; store.tsx applies them again as it changes the zoom. Elsewhere (desktop,
 * the browser stand-in) nothing is set and app.css's `:root` defaults, the plain `env()` values, stand.
 */

import { zoom } from "./zoom";

type Insets = { top: number; right: number; bottom: number; left: number };
type Bridge = { get(): string };

const sides = ["top", "right", "bottom", "left"] as const;

function nativeInsets(): Insets | null {
  const bridge = (window as unknown as { quiverSafeArea?: Bridge }).quiverSafeArea;
  if (!bridge || typeof bridge.get !== "function") return null;
  try {
    const raw = JSON.parse(bridge.get()) as Partial<Record<(typeof sides)[number], unknown>>;
    const out = { top: 0, right: 0, bottom: 0, left: 0 };
    for (const side of sides) {
      const v = Number(raw[side]);
      out[side] = Number.isFinite(v) && v > 0 ? v : 0;
    }
    return out;
  } catch {
    return null;
  }
}

/** Sets the `--safe-*` variables from the native insets, if there are any, for the page's current zoom. */
export function applySafeArea() {
  const insets = nativeInsets();
  if (!insets) return;
  const ratio = window.devicePixelRatio || 1;
  const z = zoom();
  const style = document.documentElement.style;
  for (const side of sides) {
    const px = Math.round((insets[side] / ratio / z) * 100) / 100;
    const value = `max(calc(env(safe-area-inset-${side}, 0px) / ${z}), ${px}px)`;
    // Only on a change: a new value restyles the whole page.
    if (style.getPropertyValue(`--safe-${side}`) !== value) style.setProperty(`--safe-${side}`, value);
  }
}

/** Applies the insets now and again whenever Android says they changed (rotation, TV mode, bars shown or hidden). */
export function startSafeArea() {
  applySafeArea();
  window.addEventListener("quiver-safe-area", applySafeArea);
}
