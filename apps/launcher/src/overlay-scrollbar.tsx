/**
 * The page's scrollbar drawn over the page, not beside it: the page stays as wide with one as without (an app's page,
 * long, and the Single row layout, which doesn't scroll), so nothing shifts sideways going from one to the other, and
 * banners/heroes run out to the window's edge under it. The page's own scrollbar is hidden (app.css's `.shell > main`).
 *
 * Driven on the GPU compositor thread via CSS `scroll-timeline: --page-scroll` (app.css) wherever supported — zero
 * JS per scroll tick and zero frame lag even under heavy `content-visibility` scrolling — with a synchronous,
 * layout-cache-backed scroll fallback for older engines.
 */
import { useEffect, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { boxZoom } from "./zoom";

const SUPPORTS_SCROLL_TIMELINE =
  typeof CSS !== "undefined" &&
  typeof CSS.supports === "function" &&
  CSS.supports("animation-timeline", "scroll()") &&
  CSS.supports("timeline-scope", "--page-scroll");

export function PageScrollbar({ target, screen }: { target: RefObject<HTMLElement | null>; screen: string }) {
  const barRef = useRef<HTMLDivElement>(null);
  const metricsRef = useRef({ track: 0, travel: 0, maxScroll: 0, total: 0, start: -1, tall: -1, visible: false });
  const grabRef = useRef<{ y: number; at: number } | null>(null);
  const measureRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const main = target.current;
    const bar = barRef.current;
    const shell = main?.parentElement;
    if (!main || !bar || !shell) return;

    // Clean up any legacy imperative scrollbar left behind from an older HMR session.
    for (const stale of shell.querySelectorAll<HTMLElement>(":scope > .page-scrollbar")) {
      if (stale !== bar) stale.remove();
    }

    let frame = 0;
    const syncFallbackTransform = () => {
      const m = metricsRef.current;
      if (!m.visible || m.maxScroll <= 0) return;
      const ratio = Math.max(0, Math.min(1, main.scrollTop / m.maxScroll));
      bar.style.transform = `translate3d(0, ${ratio * m.travel}px, 0)`;
    };

    const measure = () => {
      frame = 0;
      const { scrollHeight: total, clientHeight: shown } = main;
      const m = metricsRef.current;
      // Nothing to scroll, Single row (overflowY: hidden), or a modal overlay open (body:has(.overlay)): hide cleanly
      // via inline display + class (avoiding `hidden` attribute which triggers :has([hidden]) restyles).
      if (total <= shown + 1 || getComputedStyle(main).overflowY === "hidden") {
        if (m.visible || bar.style.display !== "none") {
          m.visible = false;
          bar.classList.add("page-scrollbar-off");
          bar.style.display = "none";
        }
        return;
      }
      if (!m.visible) {
        m.visible = true;
        bar.classList.remove("page-scrollbar-off");
        bar.style.display = "";
      }
      const z = boxZoom();
      const mRect = main.getBoundingClientRect();
      const hints = document.querySelector<HTMLElement>(".pad-hints");
      let overlap = 0;
      if (hints) {
        const hRect = hints.getBoundingClientRect();
        if (hRect.height > 0 && mRect.bottom > hRect.top) overlap = (mRect.bottom - hRect.top) / z;
      }
      const track = Math.max(48, shown - overlap - 6);
      const tall = Math.min(track, Math.max(40, (track * shown) / total));
      const travel = Math.max(0, track - tall);
      const start = mRect.top / z + 3;

      m.track = track;
      m.maxScroll = Math.max(1, total - shown);
      m.total = total;

      if (Math.abs(m.start - start) > 0.5) {
        m.start = start;
        bar.style.setProperty("--sb-start", `${start}px`);
      }
      if (Math.abs(m.tall - tall) > 0.5) {
        m.tall = tall;
        bar.style.height = `${tall}px`;
      }
      if (Math.abs(m.travel - travel) > 0.5) {
        m.travel = travel;
        bar.style.setProperty("--sb-travel", `${travel}px`);
      }
      if (!SUPPORTS_SCROLL_TIMELINE) syncFallbackTransform();
    };

    const later = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measureRef.current = later;

    // On scroll:
    // - With GPU scroll-timeline: zero transform writes and zero forced layout; only re-measure thumb height if
    //   content-visibility: auto noticeably changed total scrollHeight.
    // - Fallback engine: synchronous transform update from cached metrics (zero rAF lag, zero getBoundingClientRect).
    const onScroll = () => {
      if (Math.abs(main.scrollHeight - metricsRef.current.total) > 8) later();
      if (!SUPPORTS_SCROLL_TIMELINE) syncFallbackTransform();
    };

    main.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", later);

    const sized = new ResizeObserver(later);
    const childHidden = new MutationObserver(later);
    const watch = () => {
      sized.observe(main);
      childHidden.disconnect();
      for (const el of main.children) {
        sized.observe(el);
        childHidden.observe(el, { attributes: true, attributeFilter: ["hidden"] });
      }
    };
    watch();

    const changed = new MutationObserver(() => (watch(), later()));
    changed.observe(main, { childList: true, attributes: true, attributeFilter: ["style", "class"] });

    // Overlays live on shell or document.body; closing one restores main's overflowY without resizing main.
    const overlays = new MutationObserver(later);
    overlays.observe(shell, { childList: true });
    overlays.observe(document.body, { childList: true });
    overlays.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });

    measure();
    return () => {
      measureRef.current = null;
      cancelAnimationFrame(frame);
      main.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", later);
      sized.disconnect();
      childHidden.disconnect();
      changed.disconnect();
      overlays.disconnect();
    };
  }, [target]);

  // Re-measure immediately whenever the active screen or layout changes.
  useLayoutEffect(() => {
    measureRef.current?.();
  }, [screen]);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const main = target.current;
    const bar = barRef.current;
    if (!main || !bar) return;
    grabRef.current = { y: e.clientY, at: main.scrollTop };
    bar.setPointerCapture(e.pointerId);
    bar.dataset.held = "";
    e.preventDefault();
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const grab = grabRef.current;
    const main = target.current;
    const bar = barRef.current;
    if (!grab || !main || !bar) return;
    const { scrollHeight: total, clientHeight: shown } = main;
    const tall = bar.offsetHeight;
    const z = bar.getBoundingClientRect().height / tall || 1;
    const travel = Math.max(1, (metricsRef.current.track || shown) - tall);
    main.scrollTop = grab.at + ((e.clientY - grab.y) / z) * ((total - shown) / travel);
  };

  const onPointerUp = () => {
    grabRef.current = null;
    if (barRef.current) delete barRef.current.dataset.held;
  };

  return (
    <div
      ref={barRef}
      className="page-scrollbar page-scrollbar-off group/scrollbar fixed top-[var(--sb-start,0px)] right-[var(--safe-right)] z-[9] w-3 touch-none select-none px-[3px]"
      style={{ display: "none" }}
      aria-hidden="true"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div className='h-full w-full rounded-full bg-muted/65 shadow-[0_0_0_1px_rgb(0_0_0/0.28)] transition-colors duration-150 group-hover/scrollbar:bg-text-2/85 group-data-[held]/scrollbar:bg-accent [[data-theme="light"]_&]:bg-muted/55 [[data-theme="light"]_&]:shadow-[0_0_0_1px_rgb(255_255_255/0.5)] [[data-theme="light"]_&]:group-hover/scrollbar:bg-muted/85' />
    </div>
  );
}
