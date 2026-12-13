// Popups fade out as they close: whichever way one goes (a button, Escape, a click outside), a copy of it stays a moment
// over the window, fading, then goes. The copy can't be clicked; the app has already moved on.

const OUT_MS = 180;

function fadeOut(overlay: Element) {
  const copy = overlay.cloneNode(true) as HTMLElement;
  copy.classList.add("popup-leaving");
  copy.setAttribute("aria-hidden", "true");
  copy.removeAttribute("role");
  copy.querySelectorAll("[role=dialog]").forEach((d) => d.removeAttribute("role"));
  document.body.appendChild(copy);
  setTimeout(() => copy.remove(), OUT_MS);
}

export function startPopupFade() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  new MutationObserver((changes) => {
    // In the popup viewer, popups change in place: no fading out there.
    if (document.body.classList.contains("debug-gallery-open")) return;
    for (const change of changes)
      for (const node of change.removedNodes) {
        if (!(node instanceof Element) || node.classList.contains("popup-leaving")) continue;
        const overlays = node.matches(".overlay") ? [node] : [...node.querySelectorAll(".overlay")];
        for (const overlay of overlays) if (overlay.querySelector(":scope > .detail")) fadeOut(overlay);
      }
  }).observe(document.body, { childList: true, subtree: true });
}

// Popups resize smoothly: when what's in one changes its size (a page of it swapped for another, a line added), it
// grows or shrinks to the new size in one eased motion, instead of jumping.
const RESIZE_MS = 260;
const RESIZE_EASE = "cubic-bezier(0.4, 0, 0.2, 1)";
const watched = new WeakSet<Element>();

function smoothResize(popup: HTMLElement) {
  if (watched.has(popup)) return;
  watched.add(popup);
  let last = { w: popup.offsetWidth, h: popup.offsetHeight };
  let running: Animation | null = null;
  const observer = new ResizeObserver(() => {
    if (!popup.isConnected) return observer.disconnect();
    // Its natural size now, without the motion's fixed size held on it.
    running?.cancel();
    const now = { w: popup.offsetWidth, h: popup.offsetHeight };
    const from = last;
    last = now;
    if (Math.abs(now.w - from.w) < 2 && Math.abs(now.h - from.h) < 2) return;
    running = popup.animate(
      [
        { width: `${from.w}px`, height: `${from.h}px`, overflow: "hidden" },
        { width: `${now.w}px`, height: `${now.h}px`, overflow: "hidden" },
      ],
      { duration: RESIZE_MS, easing: RESIZE_EASE },
    );
    running.onfinish = running.oncancel = () => (running = null);
  });
  // What's inside it changing size is what moves it; its own size changing as it moves is not watched.
  for (const child of popup.children) observer.observe(child);
}

export function startPopupResize() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const scan = () => document.querySelectorAll<HTMLElement>(".overlay:not(.popup-leaving) > .detail").forEach(smoothResize);
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  scan();
}

// An app's info page: the boxes under its tabs wait faded, fading to black, until the player scrolls down to them.
// Scrolled a little way, the page says so (`data-scrolled`), and they come up fully.
export function startPageScrollReveal() {
  const mark = (scroller: Element) => {
    const pages = scroller.matches?.(".app-page") ? [scroller] : [...(scroller.querySelectorAll?.(".app-page") ?? [])];
    for (const page of pages) page.toggleAttribute("data-scrolled", (scroller as HTMLElement).scrollTop > 40);
  };
  document.addEventListener("scroll", (e) => e.target instanceof Element && mark(e.target), { capture: true, passive: true });
}
