/**
 * The window resized: everything in it (the top bar, the page, the controller's prompts and focus box) fades out as it
 * starts, and back in once the window has been still a moment. Not as it's moved. Meanwhile Quiver's logo stays centred
 * in the window with CSS (no per-frame chase/bounce) and fades softly in and out.
 */
import { native } from "./native";

/** How long the window stays still before everything comes back (ms). */
const STILL = 200;
/** The logo's size in CSS pixels. */
const LOGO = 64;
/** How long the logo takes to go, before everything comes back (ms). */
const LOGO_OUT = 100;

const phone = /Android|iPhone|iPad/.test(navigator.userAgent);
let out: Animation[] | null = null;
let timer = 0;

/** On the page from the start (not put there as a resize starts, which would restyle the page then). */
let logo: HTMLImageElement | null = null;
let shown: Animation | null = null;
let showing = false;

function showLogo() {
  if (!logo || showing) return;
  showing = true;
  const from = getComputedStyle(logo).opacity;
  shown?.cancel();
  shown = logo.animate([{ opacity: from }, { opacity: 0.85 }], { duration: 140, delay: from === "0" ? 80 : 0, easing: "ease-out", fill: "forwards" });
}

function hideLogo() {
  if (!logo) return;
  showing = false;
  const from = getComputedStyle(logo).opacity;
  shown?.cancel();
  shown = logo.animate([{ opacity: from }, { opacity: 0 }], { duration: LOGO_OUT, easing: "ease-in", fill: "forwards" });
}

/** The window's size last heard: a signal that it was resized that changes nothing (one more as it's let go) does nothing. */
let size = "";

function resized() {
  const now = `${window.innerWidth}x${window.innerHeight}`;
  if (now === size) return;
  size = now;
  // The app, and the controller's focus box over it (spatial.ts's, on the page's body).
  const all = [document.getElementById("root"), document.querySelector<HTMLElement>(".pad-halo")].filter((el): el is HTMLElement => Boolean(el));
  // Not on a phone, where the keyboard coming up resizes it.
  if (!all.length || phone || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (!out) out = all.map((el) => el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: 100, easing: "ease-in", fill: "forwards" }));
  // Again, if it was going (resized once more as it went).
  showLogo();
  clearTimeout(timer);
  // Still: the logo goes, then once it's gone everything comes back. One after the other, never both at once.
  timer = window.setTimeout(() => {
    hideLogo();
    timer = window.setTimeout(() => {
      const was = out ?? [];
      out = null;
      for (const fade of was) {
        fade.cancel();
        // To its own opacity (the focus box hidden while the mouse is used stays hidden).
        const el = (fade.effect as KeyframeEffect | null)?.target;
        if (el) el.animate([{ opacity: 0 }, { opacity: getComputedStyle(el).opacity }], { duration: 150, easing: "ease-out" });
      }
    }, LOGO_OUT);
  }, STILL);
}

export function fadeOnWindowMove() {
  size = `${window.innerWidth}x${window.innerHeight}`;
  if (!phone) {
    logo = document.createElement("img");
    logo.src = "/quiver-icon-96.png";
    logo.alt = "";
    logo.setAttribute("aria-hidden", "true");
    // Centred with CSS rather than an easing chase loop so it never lags or bounces while dragging an edge.
    Object.assign(logo.style, { position: "fixed", left: "50%", top: "50%", transform: "translate(-50%, -50%)", width: `${LOGO}px`, height: `${LOGO}px`, opacity: "0", pointerEvents: "none", zIndex: "2147483647", willChange: "opacity" });
    document.body.appendChild(logo);
  }
  // The page's own, and the window's from the system (a window being dragged larger may tell only that, as it goes).
  window.addEventListener("resize", resized, { passive: true });
  void Promise.resolve().then(() => native.onWindowResized(resized)).catch(() => {});
}
