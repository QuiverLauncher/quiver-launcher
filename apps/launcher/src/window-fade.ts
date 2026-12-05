/**
 * The window resized: everything in it (the top bar, the page, the controller's prompts and focus box) fades out as it
 * starts, and back in once the window has been still a moment. Not as it's moved. Meanwhile Quiver's logo shows in
 * the middle of the window, gliding there as its size changes rather than jumping with each step of it.
 */
import { native } from "./native";

/** How long the window stays still before everything comes back (ms). */
const STILL = 350;
/** The logo's size, and how much of the way to the middle it goes each frame (the rest the next). */
const LOGO = 72;
const EASE = 0.22;
/** How long the logo takes to go, before everything comes back (ms). */
const LOGO_OUT = 140;

const phone = /Android|iPhone|iPad/.test(navigator.userAgent);
let out: Animation[] | null = null;
let timer = 0;

/** On the page from the start (not put there as a resize starts, which would restyle the page then). */
let logo: HTMLImageElement | null = null;
let shown: Animation | null = null;
let showing = false;
let frame = 0;
let at: { x: number; y: number } | null = null;

const middle = () => ({ x: (window.innerWidth - LOGO) / 2, y: (window.innerHeight - LOGO) / 2 });
const place = () => logo && at && (logo.style.transform = `translate3d(${at.x}px, ${at.y}px, 0)`);

/** Each frame while it shows: a share of the way to the window's middle, so its jumps as the window's size changes are eased. */
function glide() {
  const to = middle();
  at ??= to;
  at = { x: at.x + (to.x - at.x) * EASE, y: at.y + (to.y - at.y) * EASE };
  if (Math.abs(to.x - at.x) < 0.2 && Math.abs(to.y - at.y) < 0.2) at = to;
  place();
  frame = requestAnimationFrame(glide);
}

function showLogo() {
  if (!logo) return;
  if (!frame) {
    at = middle();
    place();
    frame = requestAnimationFrame(glide);
  }
  if (showing) return;
  showing = true;
  const from = getComputedStyle(logo).opacity;
  shown?.cancel();
  shown = logo.animate([{ opacity: from }, { opacity: 1 }], { duration: 160, delay: from === "0" ? 60 : 0, easing: "ease-out", fill: "forwards" });
}

function hideLogo() {
  if (!logo) return;
  showing = false;
  const from = getComputedStyle(logo).opacity;
  shown?.cancel();
  const going = logo.animate([{ opacity: from }, { opacity: 0 }], { duration: LOGO_OUT, easing: "ease-in", fill: "forwards" });
  shown = going;
  void going.finished.then(
    () => {
      if (shown !== going) return;
      cancelAnimationFrame(frame);
      frame = 0;
      at = null;
    },
    () => {},
  );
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
  if (!out) out = all.map((el) => el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: 120, easing: "ease-in", fill: "forwards" }));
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
        if (el) el.animate([{ opacity: 0 }, { opacity: getComputedStyle(el).opacity }], { duration: 180, easing: "ease-out" });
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
    Object.assign(logo.style, { position: "fixed", left: "0", top: "0", width: `${LOGO}px`, height: `${LOGO}px`, opacity: "0", pointerEvents: "none", zIndex: "2147483647", willChange: "transform, opacity" });
    document.body.appendChild(logo);
  }
  // The page's own, and the window's from the system (a window being dragged larger may tell only that, as it goes).
  window.addEventListener("resize", resized, { passive: true });
  void Promise.resolve().then(() => native.onWindowResized(resized)).catch(() => {});
}
