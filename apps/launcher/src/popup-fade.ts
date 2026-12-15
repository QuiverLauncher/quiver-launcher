// Popups fade out as they close: whichever way one goes (a button, Escape, a click outside), a copy of it stays a moment
// over the window, fading, then goes. The copy can't be clicked; the app has already moved on.

const OUT_MS = 180;

function fadeOut(overlay: Element) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const copy = overlay.cloneNode(true) as HTMLElement;
  copy.classList.add("popup-leaving");
  copy.setAttribute("aria-hidden", "true");
  copy.removeAttribute("role");
  copy.removeAttribute("id");
  copy.querySelectorAll("[role=dialog]").forEach((d) => d.removeAttribute("role"));
  copy.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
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
        const overlays = node.classList.contains("overlay")
          ? [node]
          : node.childElementCount > 0
            ? [...node.querySelectorAll(".overlay")]
            : [];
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
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (Math.abs(now.w - from.w) < 2 && Math.abs(now.h - from.h) < 2) return;
    const anim = popup.animate(
      [
        { width: `${from.w}px`, height: `${from.h}px`, overflow: "hidden" },
        { width: `${now.w}px`, height: `${now.h}px`, overflow: "hidden" },
      ],
      { duration: RESIZE_MS, easing: RESIZE_EASE },
    );
    running = anim;
    anim.onfinish = anim.oncancel = () => {
      if (running === anim) running = null;
    };
  });
  // What's inside it changing size is what moves it; its own size changing as it moves is not watched.
  for (const child of popup.children) observer.observe(child);
}

export function startPopupResize() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const check = (node: Element) => {
    if (node.classList.contains("overlay") && !node.classList.contains("popup-leaving")) {
      const detail = node.querySelector<HTMLElement>(":scope > .detail");
      if (detail) smoothResize(detail);
    } else if (node.childElementCount > 0) {
      node.querySelectorAll<HTMLElement>(".overlay:not(.popup-leaving) > .detail").forEach(smoothResize);
    }
  };
  new MutationObserver((changes) => {
    for (const change of changes)
      for (const node of change.addedNodes) if (node instanceof Element) check(node);
  }).observe(document.body, { childList: true, subtree: true });
  document.querySelectorAll<HTMLElement>(".overlay:not(.popup-leaving) > .detail").forEach(smoothResize);
}

// An app's info page: the boxes under its tabs wait faded, fading to black, until the player scrolls down to them.
// Scrolled a little way (or when the page is already short enough not to scroll past 40px), the page says so (`data-scrolled`), and they come up fully.
export function startPageScrollReveal() {
  const revealed = (scroller: HTMLElement) => scroller.scrollTop > 40 || scroller.scrollHeight - scroller.clientHeight <= 40;
  const syncTopbar = (scroller: HTMLElement) => {
    const shell = scroller.closest<HTMLElement>(".shell") ?? document.querySelector<HTMLElement>(".shell");
    if (shell) shell.toggleAttribute("data-topbar-scrolled", scroller.scrollTop > 16);
  };
  const mark = (scroller: Element) => {
    if (!(scroller instanceof HTMLElement)) return;
    if (scroller.classList.contains("app-page")) {
      scroller.toggleAttribute("data-scrolled", revealed(scroller));
      syncTopbar(scroller);
      return;
    }
    // Only check known app-page scrollers (page layer / main / library pane) so scrolling a huge library never walks 15k cards.
    if (!scroller.matches("main, .page-layer, .library-pane, .detail-page")) return;
    const page = scroller.querySelector<HTMLElement>(":scope > .app-page, :scope > .page-body > .app-page, :scope > .page-layer:not([hidden]) > .app-page");
    if (page) {
      page.toggleAttribute("data-scrolled", revealed(scroller));
      syncTopbar(scroller);
    }
  };
  document.addEventListener("scroll", (e) => e.target instanceof Element && mark(e.target), { capture: true, passive: true });
  // Ensure short app pages that cannot scroll past 40px are immediately revealed when mounted, and reset topbar scroll state.
  new MutationObserver((changes) => {
    for (const change of changes)
      for (const node of change.addedNodes) {
        if (!(node instanceof HTMLElement)) continue;
        const page = node.classList.contains("app-page") ? node : node.querySelector<HTMLElement>(".app-page");
        if (!page) continue;
        const scroller = page.closest<HTMLElement>(".page-layer, main, .library-pane") ?? page;
        requestAnimationFrame(() => {
          if (page.isConnected) {
            page.toggleAttribute("data-scrolled", revealed(scroller));
            syncTopbar(scroller);
          }
        });
      }
  }).observe(document.body, { childList: true, subtree: true });
}
