/**
 * The top bar while a controller is in use (spatial.ts): preserves the player's exact button order and alignment
 * (Library and Discover on the left, page/action buttons wherever the player placed them), and slides one underline
 * indicator to the open page as shoulder buttons switch between pages. Not in TV mode (its own look) nor on a phone's
 * narrow bar (its tabs on a row of their own).
 */
import { zoom } from "./zoom";

const OPEN = ':scope > nav [aria-current="page"], :scope > .page-button[aria-current="page"]';
const EASE = "cubic-bezier(0.25, 1, 0.5, 1)";
/** The line's own width, scaled to the page's. */
const LINE = 100;

let watched: HTMLElement | null = null;
let changed: MutationObserver | null = null;
let resized: ResizeObserver | null = null;

const bar = () => document.querySelector<HTMLElement>("header.topbar");
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The line under the open page: placed at once, or sliding there from the page before. */
function slider(el: HTMLElement, glide: boolean, page?: HTMLElement) {
  // In the bar from the start (App.tsx): put on the page here, it restyled every card a :has() rule looks inside.
  const line = el.querySelector<HTMLElement>(":scope > .topbar-slider");
  if (!line) return;
  const at = el.hasAttribute("data-pad-look") ? (page ?? el.querySelector<HTMLElement>(OPEN)) : null;
  if (!at) {
    line.style.transition = "opacity 0.15s ease";
    line.style.opacity = "0";
    return;
  }
  // Where the page's button is drawn, in the bar's own pixels (the interface size, zoom.ts).
  const z = zoom();
  const box = el.getBoundingClientRect();
  const r = at.getBoundingClientRect();
  // Exactly as wide as what's drawn in the button (its icon and name), not its padding, which isn't even each side.
  const range = document.createRange();
  range.selectNodeContents(at);
  const c = range.getBoundingClientRect();
  const [left, width] = c.width ? [c.left, c.width] : [r.left, r.width];
  const x = (left - box.left) / z - el.clientLeft + el.scrollLeft;
  const y = (r.bottom - box.top) / z - el.clientTop - 3;
  const shown = line.style.opacity === "1";
  const moving = glide && shown && !still();
  // Its width by scaleX of a set width, not `width`: a transform alone is the graphics card's to move, so it slides on
  // smoothly while the page it's going to is still being built.
  const scale = Math.max(8, width / z) / LINE;
  // As quick as spatial.ts's BAR_SLIDE, which waits for it before the page changes.
  line.style.transition = moving ? `transform 0.22s ${EASE}` : "opacity 0.2s ease";
  line.style.width = `${LINE}px`;
  line.style.transformOrigin = "0 0";
  line.style.transform = `translate(${x}px, ${y}px) scaleX(${scale})`;
  line.style.opacity = "1";
  return { line, x, y, scale };
}

function watch(el: HTMLElement) {
  if (watched === el) return;
  unwatch();
  watched = el;
  // A page opened, or the buttons changing with it: reposition the underline indicator without shifting header items.
  changed = new MutationObserver(() => {
    requestAnimationFrame(() => slider(el, true));
  });
  changed.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-current"] });
  let first = true;
  resized = new ResizeObserver(() => {
    // Its first call is just the bar being watched: already in place.
    if (first) return void (first = false);
    requestAnimationFrame(() => slider(el, false));
  });
  resized.observe(el);
}

function unwatch() {
  changed?.disconnect();
  resized?.disconnect();
  changed = resized = null;
  watched = null;
}

/** The line on to the page the shoulder buttons are going to, as they're pressed: not once it's open (spatial.ts). */
export function aimSlider(page: HTMLElement) {
  const el = bar();
  if (el?.hasAttribute("data-pad-look") && el.contains(page)) slider(el, true, page);
}

/**
 * The page the shoulder buttons are going to lit at once (app.css's [data-heading]), the one open no longer: not once
 * the page has been built, which held the bar's change up till then. `null`: the open page's own again.
 */
export function headFor(page: HTMLElement | null) {
  const el = bar();
  if (!el) return;
  el.querySelector(":scope [data-heading]")?.removeAttribute("data-heading");
  if (page && el.hasAttribute("data-pad-look") && el.contains(page)) (page.setAttribute("data-heading", ""), el.setAttribute("data-heading", ""));
  else el.removeAttribute("data-heading");
}

let asked: boolean | null = null;

/**
 * Whether the top bar is in (or already queued for) its controller look — not in TV mode or a phone's narrow bar.
 * Checked by spatial.ts so rapid controller presses before the next animation frame sets [data-pad-look] never land
 * d-pad focus on the top bar's page buttons.
 */
export function padLookActive(): boolean {
  const el = bar();
  if (!el || asked === false) return false;
  if (el.hasAttribute("data-pad-look")) return true;
  if (asked !== true) return false;
  const narrow = typeof matchMedia === "function" && matchMedia("(max-width: 520px)").matches;
  return !el.closest(".tv-mode") && !el.querySelector(":scope > .tv-leave") && !narrow;
}

/**
 * The controller's look on (a controller pressed) or off (the mouse moved): on the next frame, so the press's own work
 * (the focus moving, the page scrolling) is done first.
 */
export function setPadLook(on: boolean) {
  const waiting = asked !== null;
  asked = on;
  if (!waiting) requestAnimationFrame(() => {
    const want = asked!;
    asked = null;
    turn(want);
  });
}

function turn(on: boolean) {
  const el = bar();
  if (!el || el.hasAttribute("data-pad-look") === on) return;
  if (on && (el.closest(".tv-mode") || el.querySelector(":scope > .tv-leave") || matchMedia("(max-width: 520px)").matches)) return;
  el.toggleAttribute("data-pad-look", on);
  // The focus on one of its pages as the controller takes over: taken again, so spatial.ts sends it on into the page.
  const at = document.activeElement as HTMLElement | null;
  if (on && at && el.contains(at) && at.matches("nav button, .page-button")) (at.blur(), at.focus());
  if (on) {
    watch(el);
    slider(el, false);
  } else {
    unwatch();
    slider(el, false);
  }
}
