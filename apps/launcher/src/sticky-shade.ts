import { useEffect, type RefObject } from "react";

/** Fired when a kept tab or underlying page layer becomes visible or restores its scroll position. */
export const SCREEN_SHOWN_EVENT = "quiver-screen-shown";

/** Notifies mounted sticky-shade observers that their screen just became visible or restored scroll. */
export function notifyScreenShown() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SCREEN_SHOWN_EVENT));
}

/**
 * Keeps a sticky search bar's solid backing shade synced directly on the DOM
 * (zero React re-renders on scroll).
 *
 * Resilient to:
 * - KeptScreen detaching/re-attaching a tab (`box.remove()` / `spot.append(box)`)
 * - Stacked pages hiding `tabLayer` with `hidden` (`display: none`)
 * - Initial mount while detached (e.g. Library mounted while Discover is the startup tab)
 * - Returning to a scrolled tab at the same `scrollTop` (where `scrollTo` fires no `scroll` event)
 * - Layout shifts above the sticky bar (banners appearing/dismissing, Filters toggling)
 */
export function useStickyShade({
  enabled = true,
  sentinelRef,
  boxRef,
  shadeRef,
  deps = [],
}: {
  enabled?: boolean;
  sentinelRef: RefObject<HTMLElement | null>;
  boxRef: RefObject<HTMLElement | null>;
  shadeRef: RefObject<HTMLElement | null>;
  deps?: readonly unknown[];
}) {
  useEffect(() => {
    const sentinel = sentinelRef.current;
    const box = boxRef.current;
    const shade = shadeRef.current;
    if (!enabled) {
      if (shade) shade.style.opacity = "";
      box?.removeAttribute("data-stuck");
      return;
    }
    if (!sentinel || !box || !shade) return;

    let root: HTMLElement | null = null;
    let was: boolean | undefined;
    let raf = 0;

    const sync = () => {
      if (!box.isConnected || !sentinel.isConnected || box.getClientRects().length === 0) return;
      const stuck = box.getBoundingClientRect().top > sentinel.getBoundingClientRect().top + 0.5;
      if (stuck === was) return;
      was = stuck;
      shade.style.opacity = stuck ? "1" : "0";
      box.toggleAttribute("data-stuck", stuck);
    };

    const bindRoot = () => {
      const next = sentinel.closest("main") ?? document.querySelector<HTMLElement>(".shell > main");
      if (next === root) return;
      root?.removeEventListener("scroll", sync);
      root = next;
      root?.addEventListener("scroll", sync, { passive: true });
    };

    const onShown = () => {
      bindRoot();
      // Reset cached state when a screen re-enters so we always reconcile against live layout.
      was = undefined;
      sync();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(sync);
    };

    bindRoot();
    sync();
    raf = requestAnimationFrame(sync);

    window.addEventListener("resize", sync, { passive: true });
    window.addEventListener(SCREEN_SHOWN_EVENT, onShown);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : null;
    ro?.observe(box);
    if (root) ro?.observe(root);

    return () => {
      cancelAnimationFrame(raf);
      root?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      window.removeEventListener(SCREEN_SHOWN_EVENT, onShown);
      ro?.disconnect();
    };
  }, [enabled, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
}
