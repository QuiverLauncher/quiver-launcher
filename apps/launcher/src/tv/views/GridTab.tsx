/**
 * All and console tabs: a grid of 2:3 tiles. Only the rows near the
 * screen are drawn, so a library of hundreds scrolls smoothly. Focus is the
 * view's own (not the browser's), and the focused tile is scrolled to stay a
 * row away from the edge.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { t } from "@lingui/core/macro";
import { cardSources, warmImage } from "@quiverlauncher/ui";
import { useTv, useInputHandler } from "../context";
import { glideTarget, glideTo } from "./glide";
import type { TvApp } from "../bridge";
import type { InputAction } from "../input/actions";
import type { ButtonHint } from "../input/router";
import { GridNavigator } from "../nav/grid";
import { GameTile } from "./GameTile";
import { tileHints, useTileActions, type Back } from "./tileActions";
import { TV_EMPTY } from "./TvPrimitives";

export type { Back };

type Props = {
  tabId: string;
  apps: TvApp[];
  memory: Map<string, string>;
  onFocus: (app: TvApp | null) => void;
  /** `app`: the game the press is on, which `onFocus` can still be a render behind. */
  onGlobal: (action: InputAction, repeat?: boolean, app?: TvApp | null) => boolean;
  back?: Back;
  onDetails: (app: TvApp) => void;
  onDownloads: () => void;
  /** False while something above the grid has the input (Discover's filter row). */
  active?: boolean;
  /** Pressing past the grid's edge (Up from the top row goes to Discover's filters). */
  onEdge?: (action: InputAction) => void;
  /** Focus is within two rows of the end: time to load more. */
  onNearEnd?: () => void;
  /** A game was got from this grid (Discover). */
  onGet?: (app: TvApp) => void;
  /** The mouse went to a tile while something above had the input: the grid takes it. */
  onPointerFocus?: () => void;
  empty?: { title: string; text: string };
  /** What else the buttons do here, after a tile's own (Discover's shoulder buttons). */
  moreHints?: ButtonHint[];
  /** When sorted alphabetically, right-stick fast scroll jumps letter-by-letter and flashes the letter. */
  letterKey?: (app: TvApp) => string;
  onFlash?: (label: string) => void;
};

/** Sizes at 720p, times the scale. */
export function gridMetrics(scale: number, width: number) {
  const tileW = 150 * scale;
  const tileH = 225 * scale;
  const gap = 22 * scale;
  const padX = 48 * scale;
  const padY = 22 * scale;
  const columns = Math.max(1, Math.floor((width - 2 * padX + gap) / (tileW + gap)));
  return { tileW, tileH, gap, padX, padY, columns, rowH: tileH + gap };
}

export function useElementSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

/** The grid index of the tile under the mouse, if any. */
const tileIndex = (target: EventTarget) => {
  const index = (target as Element).closest?.("[data-index]")?.getAttribute("data-index");
  return index == null ? null : Number(index);
};

/** How many rows past those drawn have their art made ready. */
const WARM_ROWS = 4;
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

export function GridTab({ tabId, apps, memory, onFocus, onGlobal, back, onDetails, onDownloads, active = true, onEdge, onNearEnd, onGet, onPointerFocus, empty, moreHints = [], letterKey, onFlash }: Props) {
  const { scale, settings, pointer } = useTv();
  const actions = useTileActions(onDownloads, onGet);
  const scroller = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(scroller);
  const m = gridMetrics(scale, width);

  // Focus follows the app, not the position: an install or a rename reorders the grid under it.
  const [focus, setFocus] = useState(() => {
    const id = memory.get(tabId);
    return { id, index: Math.max(0, apps.findIndex((a) => a.id === id)) };
  });
  const indexOf = (at: typeof focus) => {
    const found = at.id ? apps.findIndex((a) => a.id === at.id) : -1;
    return found >= 0 ? found : Math.min(at.index, Math.max(0, apps.length - 1));
  };
  const index = indexOf(focus);
  const app = apps[index];
  /**
   * Where the last press went, for the next one: it can come before React has drawn that, and started again from the
   * tile still on the screen (Right twice moved once, Right then A played the game before). Kept beside the state
   * rather than drawn at once (flushSync), as a held direction moves many times a second.
   */
  const latestFocus = useRef(focus);
  const indexNow = () => indexOf(latestFocus.current);

  const focusAt = (i: number) => {
    const next = apps[i];
    if (!next) return;
    setFocus((latestFocus.current = { id: next.id, index: i }));
    memory.set(tabId, next.id);
  };

  useEffect(() => onFocus(app ?? null), [app, onFocus]);

  // Keep the focused row a row away from the top and bottom where there's room for it.
  // Where it's scrolled to, to the row: the grid draws again as a row comes or goes, not with every frame of a glide.
  const [scrollTop, setScrollTop] = useState(0);
  const row = Math.floor(index / m.columns);
  const rows = Math.ceil(apps.length / m.columns);
  const contentHeight = m.padY * 2 + rows * m.rowH;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !height) return;
    const top = m.padY + row * m.rowH;
    const minTop = top + m.tileH + m.rowH - height; // a row below shows
    const maxTop = top - m.rowH; // a row above shows
    // From where it's heading, not where it is: it may still be on its way to the last row.
    let target = glideTarget(el);
    if (minTop > maxTop) target = top - (height - m.tileH) / 2;
    else if (target > maxTop) target = maxTop;
    else if (target < minTop) target = minTop;
    target = Math.max(0, target);
    // As far as it scrolls, from the grid's own height: asking the list (scrollHeight) laid out the page again first.
    glideTo(el, target, settings.reduceMotion, Math.max(0, contentHeight - height));
  }, [row, height, m.rowH, m.tileH, m.padY, contentHeight, settings.reduceMotion]);

  // scrollTop is to the row below where it is: a row's more drawn at the bottom for it.
  const firstRow = Math.max(0, Math.floor(scrollTop / m.rowH) - 2);
  const lastRow = Math.min(rows - 1, Math.ceil((scrollTop + m.rowH + height) / m.rowH) + 2);

  // The art of the rows next to be drawn, either way, fetched and decoded ahead, away from the page (warmImage): a
  // row that comes then shows its pictures at once, rather than decoding them as the list glides, which dropped
  // frames on Discover. The copy each tile asks for (GameTile's cardSources), once per grid.
  const warmed = useRef(new Set<string>());
  useEffect(() => {
    const ahead = [...range(lastRow + 1, Math.min(rows - 1, lastRow + WARM_ROWS)), ...range(Math.max(0, firstRow - WARM_ROWS), firstRow - 1)];
    for (const r of ahead) {
      for (const a of apps.slice(r * m.columns, (r + 1) * m.columns)) {
        const art = a.art.capsule;
        if (!art || warmed.current.has(art)) continue;
        warmed.current.add(art);
        warmImage(cardSources(art, `${Math.round(m.tileW)}px`)[0]);
      }
    }
  }, [firstRow, lastRow, rows, apps, m.columns, m.tileW]);

  useInputHandler({
    onAction(action, repeat) {
      const at = indexNow();
      const app = apps[at];
      if (onGlobal(action, repeat, app ?? null)) return;
      const nav = new GridNavigator().reset(apps.length, m.columns, at);
      switch (action) {
        case "up":
        case "down":
        case "left":
        case "right": {
          const moved = nav.move(action);
          if (moved.moved) focusAt(moved.index);
          else onEdge?.(action);
          return;
        }
        case "accept":
          actions.primary(app);
          return;
        case "secondary":
          actions.update(app);
          return;
        case "details":
          if (app) onDetails(app);
          return;
        case "back":
          back?.go();
          return;
      }
    },
    holdFor: (action) => (action === "secondary" ? actions.holdFor(apps[indexNow()]) : undefined),
    holdTarget: () => apps[indexNow()]?.id,
    onHold: (action) => action === "secondary" && actions.cancel(apps[indexNow()]),
    hints: () => [...tileHints(app, back), ...moreHints],
  }, undefined, active);

  // Right-stick fast scroll (letter jump when sorted alphabetically, else page-of-rows jump) & R3/Home back-to-top.
  const fastRef = useRef({ active, apps, indexNow, columns: m.columns, height, rowH: m.rowH, focusAt, letterKey, onFlash });
  fastRef.current = { active, apps, indexNow, columns: m.columns, height, rowH: m.rowH, focusAt, letterKey, onFlash };
  useEffect(() => {
    const letterOf = (a: TvApp, fn: (a: TvApp) => string) => {
      const ch = fn(a).trim().charAt(0).toUpperCase();
      return /[A-Z]/.test(ch) ? ch : "#";
    };
    const onFastScroll = (e: Event) => {
      const s = fastRef.current;
      if (!s.active || !s.apps.length) return;
      const index = s.indexNow();
      const dir = (e as CustomEvent<number>).detail > 0 ? 1 : -1;
      if (s.letterKey) {
        const curLetter = letterOf(s.apps[index], s.letterKey);
        if (dir > 0) {
          const next = s.apps.findIndex((a, i) => i > index && letterOf(a, s.letterKey!) !== curLetter);
          if (next >= 0) {
            s.focusAt(next);
            s.onFlash?.(letterOf(s.apps[next], s.letterKey));
          }
        } else {
          // Step to the first item of the current letter, or if already there, the first item of the previous letter.
          let firstCur = index;
          while (firstCur > 0 && letterOf(s.apps[firstCur - 1], s.letterKey) === curLetter) firstCur--;
          let target = firstCur;
          if (firstCur === index && firstCur > 0) {
            const prevLetter = letterOf(s.apps[firstCur - 1], s.letterKey);
            target = firstCur - 1;
            while (target > 0 && letterOf(s.apps[target - 1], s.letterKey) === prevLetter) target--;
          }
          if (target !== index) {
            s.focusAt(target);
            s.onFlash?.(letterOf(s.apps[target], s.letterKey));
          }
        }
        return;
      }
      const pageRows = Math.max(2, Math.floor((s.height || 600) / Math.max(1, s.rowH)) - 1);
      const next = Math.max(0, Math.min(s.apps.length - 1, index + dir * pageRows * s.columns));
      if (next !== index) s.focusAt(next);
    };
    const onTop = () => {
      const s = fastRef.current;
      if (!s.active || !s.apps.length || s.indexNow() === 0) return;
      s.focusAt(0);
      if (s.letterKey) s.onFlash?.(letterOf(s.apps[0], s.letterKey));
    };
    window.addEventListener("quiver-tv-fast-scroll", onFastScroll);
    window.addEventListener("quiver-tv-top", onTop);
    return () => {
      window.removeEventListener("quiver-tv-fast-scroll", onFastScroll);
      window.removeEventListener("quiver-tv-top", onTop);
    };
  }, []);

  // More to load when focus nears the end.
  useEffect(() => {
    if (onNearEnd && apps.length && Math.floor(index / m.columns) >= Math.floor((apps.length - 1) / m.columns) - 2) onNearEnd();
  }, [index, apps.length, m.columns, onNearEnd]);

  const tiles: ReactNode[] = [];
  for (let r = firstRow; r <= lastRow; r++) {
    for (let c = 0; c < m.columns; c++) {
      const i = r * m.columns + c;
      const a = apps[i];
      if (!a) break;
      tiles.push(
        <GameTile
          key={a.id}
          app={a}
          focused={active && i === index}
          x={m.padX + c * (m.tileW + m.gap)}
          y={m.padY + r * m.rowH}
          w={m.tileW}
          h={m.tileH}
          index={i}
        />,
      );
    }
  }

  return (
    <div
      className="tv-grid-scroll h-full overflow-x-hidden overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(180deg,transparent_0,#000_calc(var(--u)*14),#000_calc(100%-var(--u)*28),transparent)] [-webkit-mask-image:linear-gradient(180deg,transparent_0,#000_calc(var(--u)*14),#000_calc(100%-var(--u)*28),transparent)]"
      ref={scroller}
      onScroll={(e) => setScrollTop(Math.floor(e.currentTarget.scrollTop / m.rowH) * m.rowH)}
      // The mouse: pointing at a tile focuses it, a click does what A does, a right click opens its details.
      onMouseMove={(e) => {
        const i = tileIndex(e.target);
        if (pointer && i !== null && (i !== index || !active)) {
          focusAt(i);
          if (!active) onPointerFocus?.();
        }
      }}
      onClick={(e) => {
        const i = tileIndex(e.target);
        if (i === null) return;
        focusAt(i);
        if (!active) onPointerFocus?.();
        actions.primary(apps[i]);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        const i = tileIndex(e.target);
        if (i !== null) onDetails(apps[i]);
      }}
    >
      {apps.length ? (
        <div className="tv-grid relative" style={{ height: contentHeight }}>
          {width > 0 && tiles}
        </div>
      ) : (
        <div className={TV_EMPTY}>
          <h2>{empty?.title ?? t`No games here yet`}</h2>
          <p>{empty?.text ?? t`Find something to play in Discover.`}</p>
        </div>
      )}
    </div>
  );
}
