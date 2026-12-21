import { useCallback, useLayoutEffect, useState, type Ref } from "react";
import { t } from "@lingui/core/macro";

let measureCtx: CanvasRenderingContext2D | null | undefined;

function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (measureCtx !== undefined) return measureCtx;
  if (typeof document === "undefined") return (measureCtx = null);
  try {
    measureCtx = document.createElement("canvas").getContext("2d");
  } catch {
    measureCtx = null;
  }
  return measureCtx;
}

/**
 * True when `text` fits inside `el`'s inner content width without clipping.
 * Falls back to `true` in headless environments without layout/canvas text metrics.
 */
export function placeholderFits(el: HTMLInputElement, text: string, measure?: (value: string, font: string) => number | null): boolean {
  const width = el.clientWidth;
  if (width <= 0) return true;
  const style = getComputedStyle(el);
  const pad = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
  const available = width - pad;
  if (available <= 0) return false;
  const font = style.font?.trim() || `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  let needed: number | null;
  if (measure) {
    needed = measure(text, font);
  } else {
    const ctx = getMeasureCtx();
    if (!ctx) return true;
    ctx.font = font;
    needed = ctx.measureText(text).width;
  }
  if (needed === null) return true;
  // Small margin for kerning/subpixel rounding across WebView, WebKit, and Chromium.
  return needed + 2 <= available;
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (!ref) return;
  if (typeof ref === "function") ref(value);
  else (ref as { current: T | null }).current = value;
}

/**
 * Returns a callback `ref` and `placeholder` for a search input: uses `full`
 * whenever it fits inside the input's content width, and falls back to `compact`
 * (default `"Search…"`) whenever `full` would be clipped.
 */
export function useFittingPlaceholder(
  full: string,
  options?: {
    compact?: string;
    ref?: Ref<HTMLInputElement>;
    /** Extra value (e.g. search font size setting) that should trigger re-measuring. */
    watch?: unknown;
  },
) {
  const compact = options?.compact ?? t({ message: "Search…", comment: "Short placeholder for a search field when its full placeholder does not fit" });
  const externalRef = options?.ref;
  const watch = options?.watch;
  const [el, setEl] = useState<HTMLInputElement | null>(null);
  const [fits, setFits] = useState(true);

  const ref = useCallback(
    (node: HTMLInputElement | null) => {
      setEl(node);
      assignRef(externalRef, node);
    },
    [externalRef],
  );

  useLayoutEffect(() => {
    if (!el) return;
    const check = () => setFits(placeholderFits(el, full));
    check();
    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(check);
      ro.observe(el);
    }
    let alive = true;
    document.fonts?.ready.then(() => {
      if (alive) check();
    });
    return () => {
      alive = false;
      ro?.disconnect();
    };
  }, [el, full, watch]);

  return { ref, placeholder: fits ? full : compact };
}
