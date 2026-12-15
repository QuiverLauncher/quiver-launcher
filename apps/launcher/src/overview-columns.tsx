import { useLingui } from "@lingui/react/macro";
import { ArrowDown, ArrowUp, Check, Columns2, Columns3, GripVertical, RectangleHorizontal, Square } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * An app page's tab on a wide page: its boxes in one, two or three columns (picked per tab with a right-click on the
 * page). One: a single middle column. Two: that middle column split in half, each box the whole row or half of it.
 * Three: the middle column with a side column each side, both resizable. Boxes are dragged by their grip; the
 * right-click also lists this tab's boxes, ticked where shown: clicking one takes it away, or adds it nearest the
 * pointer.
 */

export type PageBox = { id: string; category: string; label: string; icon?: ReactNode; node: ReactNode };
type Cols = [string[], string[], string[]];
type Widths = { left: number; right: number };
type Mode = 1 | 2 | 3;

const COLS_KEY = (tab: string) => `page-columns:${tab}`;
const MODE_KEY = (tab: string) => `page-columns-mode:${tab}`;
const HALF_KEY = (tab: string) => `page-columns-half:${tab}`;
/** Each of one, two and three columns its own widths (its side columns', so its middle's too). */
const WIDTHS_KEY = (mode: Mode) => `page-columns-widths:${mode}`;
/** Single column (every page, every player): one wide column, a box under another, each moved by its arrows. */
const SINGLE_KEY = "page-columns-single";
const ORDER_KEY = (tab: string) => `page-columns-order:${tab}`;
/** A player's own order of a tab's boxes (a box header's Move up / Move down), over the tab's default, outside editing. */
const MINE_KEY = (tab: string) => `page-columns-mine:${tab}`;
const MIN = 200;
const MAX = 640;

const clamp = (w: number) => Math.min(MAX, Math.max(MIN, Number.isFinite(w) ? w : 300));

function read<T>(key: string): T | undefined {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? undefined;
  } catch {
    return undefined;
  }
}

const KNOWN_KEY = (tab: string) => `page-columns-known:${tab}`;

/** A layout with the boxes added to the defaults since it was saved, where the defaults put them (ones taken away by
 * hand stay away: they were known). */
function withNew(cols: Cols, defaults: Cols, known: Set<string>): Cols {
  const next = cols.map((c) => [...c]) as Cols;
  defaults.forEach((c, i) =>
    c.forEach((id, j) => {
      if (known.has(id) || next.some((n) => n.includes(id))) return;
      // After the box before it in the defaults, wherever the player put that one; else at its column's end.
      const before = c.slice(0, j).reverse().find((b) => next.some((n) => n.includes(b)));
      const col = before ? next.find((n) => n.includes(before))! : next[i];
      col.splice(before ? col.indexOf(before) + 1 : col.length, 0, id);
    }),
  );
  return next;
}

function loadCols(tab: string, defaults: Cols, ids: string[]): Cols {
  const saved = read<Cols>(COLS_KEY(tab));
  const valid = saved && Array.isArray(saved) && saved.length === 3;
  const known = new Set(read<string[]>(KNOWN_KEY(tab)) ?? (valid ? saved.flat() : defaults.flat()));
  const cols = valid ? withNew(saved, defaults, known) : defaults;
  try {
    // A new box placed is kept placed: saved with the layout, as it's marked known, so it isn't lost.
    if (valid) localStorage.setItem(COLS_KEY(tab), JSON.stringify(cols));
    localStorage.setItem(KNOWN_KEY(tab), JSON.stringify([...new Set([...known, ...defaults.flat()])]));
  } catch {
    /* Nothing kept. */
  }
  // Each box at most once, and only boxes the page has.
  const seen = new Set<string>();
  return cols.map((c) => (Array.isArray(c) ? c : []).filter((id) => ids.includes(id) && !seen.has(id) && seen.add(id))) as Cols;
}

const loadMode = (tab: string): Mode => {
  const m = read<number>(MODE_KEY(tab));
  return m === 1 || m === 2 || m === 3 ? m : 3;
};
const loadHalf = (tab: string) => new Set(read<string[]>(HALF_KEY(tab)) ?? []);

function loadWidths(mode: Mode): Widths {
  const w = read<Widths>(WIDTHS_KEY(mode));
  return { left: clamp(w?.left ?? 300), right: clamp(w?.right ?? 320) };
}

/** How far a box is dragged to move it one place: about a box's title bar. */
const STEP = 48;
/** The room between boxes, and between columns: the same both ways. */
const GAP = 24;

/** A tab's layout as everyone sees it (not editing): made from one set while editing (Make this the default). */
type Default = { mode: Mode; cols: Cols; half: string[]; left: number; right: number; middle?: number; known?: string[] };
const DEFAULT_KEY = (tab: string) => `page-columns-default:${tab}`;

type Drag = { id: string; x: number; y: number; dx: number; dy: number; w: number; h: number; col: number; at: number };
type Menu = { x: number; y: number; col: number; at: number; box?: string };

export function PageColumns({ tab, category, boxes, defaults, editable }: { tab: string; category?: string; boxes: PageBox[]; defaults: Cols; editable: boolean }) {
  const { t } = useLingui();
  const ids = boxes.map((b) => b.id);
  const [cols, setCols] = useState(() => loadCols(tab, defaults, ids));
  const [savedMode, setMode] = useState(() => loadMode(tab));
  const [half, setHalf] = useState(() => loadHalf(tab));
  const [allWidths, setAllWidths] = useState(() => ({ 1: loadWidths(1), 2: loadWidths(2), 3: loadWidths(3) }) as Record<Mode, Widths>);
  const [drag, setDrag] = useState<Drag>();
  const [menu, setMenu] = useState<Menu>();
  // Single column: no longer offered (its right-click item is gone), so only one picked before still has it.
  const [single] = useState(() => localStorage.getItem(SINGLE_KEY) === "1");
  const [order, setOrder] = useState<string[]>(() => read<string[]>(ORDER_KEY(tab)) ?? []);
  const [mine, setMine] = useState(() => read<Cols>(MINE_KEY(tab)));
  const grid = useRef<HTMLDivElement>(null);
  const menuEl = useRef<HTMLDivElement>(null);

  // Another tab: its own columns.
  const shownTab = useRef(tab);
  if (shownTab.current !== tab) {
    shownTab.current = tab;
    setCols(loadCols(tab, defaults, ids));
    setMode(loadMode(tab));
    setHalf(loadHalf(tab));
    setOrder(read<string[]>(ORDER_KEY(tab)) ?? []);
    setMine(read<Cols>(MINE_KEY(tab)));
  }

  const madeTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(madeTimer.current), []);
  // Not editable (Debug's Edit info page off): every player's the same: the tab's default, made while editing, else
  // the tab's multi-column default (main column + right rail when present; empty side columns collapse).
  const [madeRev, setMadeRev] = useState(0);
  const made = useMemo(() => read<Default>(DEFAULT_KEY(tab)), [tab, madeRev]); // eslint-disable-line react-hooks/exhaustive-deps
  const base: Default =
    made && Array.isArray(made.cols)
      ? { ...made, cols: withNew(made.cols, defaults, new Set(made.known ?? made.cols.flat())) }
      : { mode: 3, cols: defaults, half: [], left: 300, right: 320 };
  // Outside editing: the tab's default, in the player's own order where they moved boxes (new boxes as the default has them).
  const own = mine && Array.isArray(mine) && mine.length === 3 ? withNew(mine, base.cols, new Set(mine.flat())) : base.cols;
  const fixed = editable ? cols : (own.map((c) => c.filter((id) => ids.includes(id))) as Cols);
  const mode: Mode = single ? 1 : editable ? savedMode : base.mode;
  const halves = editable ? half : new Set(base.half);
  const used = editable ? allWidths[mode] : { left: base.left, right: base.right };
  // One or two columns: every box in the middle one, in order.
  const all = [...fixed[0], ...fixed[1], ...fixed[2]];
  // Single column: in its own order (its arrows'), any box it hasn't placed yet after.
  const list = [...order.filter((id) => all.includes(id)), ...all.filter((id) => !order.includes(id))];
  const shown: Cols = single ? [[], list, []] : mode === 3 ? fixed : [[], all, []];
  const step = (id: string, by: -1 | 1) => {
    const next = [...list];
    const i = next.indexOf(id);
    const j = i + by;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    setOrder(next);
    localStorage.setItem(ORDER_KEY(tab), JSON.stringify(next));
  };

  const save = (next: Cols) => {
    // Outside editing, the player's own order; editing, the layout itself.
    if (!editable) {
      setMine(next);
      localStorage.setItem(MINE_KEY(tab), JSON.stringify(next));
      return;
    }
    setCols(next);
    localStorage.setItem(COLS_KEY(tab), JSON.stringify(next));
  };
  const pickMode = (m: Mode) => {
    setMode(m);
    localStorage.setItem(MODE_KEY(tab), JSON.stringify(m));
  };
  const toggleHalf = (id: string) => {
    const next = new Set(half);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setHalf(next);
    localStorage.setItem(HALF_KEY(tab), JSON.stringify([...next]));
  };
  const widths = allWidths[mode];
  const setWidths = (f: (w: Widths) => Widths) =>
    setAllWidths((all) => {
      const next = { ...all, [mode]: f(all[mode]) };
      localStorage.setItem(WIDTHS_KEY(mode), JSON.stringify(next[mode]));
      return next;
    });

  // This tab as it is now, everyone's from here on (on this computer; Copy info page layout takes it to the code).
  const [madeNow, setMadeNow] = useState(false);
  const makeDefault = () => {
    const middle = grid.current?.querySelector<HTMLElement>(":scope > .ov-col[data-col=\"1\"]")?.offsetWidth;
    const next: Default = { mode, cols: shown, half: [...half], left: used.left, right: used.right, middle, known: [...new Set([...ids, ...defaults.flat()])] };
    localStorage.setItem(DEFAULT_KEY(tab), JSON.stringify(next));
    setMadeRev((r) => r + 1);
    setMadeNow(true);
    window.clearTimeout(madeTimer.current);
    madeTimer.current = window.setTimeout(() => setMadeNow(false), 1600);
  };

  // Which side columns show anything (a box can be there and show nothing, for this app): the empty ones take no
  // room in everyone's view, so what's left is centred.
  const [sides, setSides] = useState<[boolean, boolean]>(() => [shown[0].length > 0, shown[2].length > 0]);
  const colsKey = `${tab}:${mode}:${shown[0].join(",")}|${shown[2].join(",")}`;
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const scroller = el.closest<HTMLElement>("main");
    const check = () => {
      const filled = (i: number) => [...el.querySelectorAll<HTMLElement>(`:scope > .ov-col[data-col="${i}"] > .ov-box`)].some((b) => b.offsetHeight > 0);
      const next: [boolean, boolean] = [filled(0), filled(2)];
      setSides((was) => (was[0] === next[0] && was[1] === next[1] ? was : next));
      const rightCol = el.querySelector<HTMLElement>(':scope > .ov-col[data-col="2"]');
      if (rightCol && scroller) {
        const fits = !editable && mode === 3 && rightCol.offsetHeight > 0 && rightCol.offsetHeight + 176 <= scroller.clientHeight;
        rightCol.toggleAttribute("data-fits", fits);
      }
    };
    check();
    const watch = new ResizeObserver(check);
    el.querySelectorAll(":scope > .ov-col").forEach((c) => watch.observe(c));
    if (scroller) watch.observe(scroller);
    return () => watch.disconnect();
  }, [colsKey, editable, mode]);

  const byId = new Map(boxes.map((b) => [b.id, b]));

  // Where something put at (x, y) goes: the column nearest the pointer (only the middle one, but in three columns),
  // before the first box past the pointer.
  const target = (x: number, y: number, skip?: string) => {
    const list = [...(grid.current?.querySelectorAll<HTMLElement>(":scope > .ov-col") ?? [])];
    let col = 1;
    if (mode === 3) {
      let best = Infinity;
      list.forEach((c, i) => {
        const r = c.getBoundingClientRect();
        const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
        if (d < best) {
          best = d;
          col = i;
        }
      });
    }
    const items = [...(list[col]?.querySelectorAll<HTMLElement>(":scope > .ov-box") ?? [])].filter((b) => b.dataset.box !== skip);
    let at = items.findIndex((b) => {
      const r = b.getBoundingClientRect();
      // Two columns: boxes side by side, so before one also when on its row, left of its middle.
      // Past a box once over its title row (its top 40px), not its middle: a tall box is passed as soon as reached.
      const row = r.top + Math.min(40, r.height / 2);
      return mode === 2 ? y < r.top || (y <= r.bottom && x < r.left + r.width / 2) : y < row;
    });
    if (at < 0) at = items.length;
    return { col, at };
  };

  // Put `id` at (col, at) of what's shown; one or two columns keep every box in the middle.
  const place = (id: string | undefined, col: number, at: number, remove?: string) => {
    const next = shown.map((c) => c.filter((b) => b !== id && b !== remove)) as Cols;
    if (id) next[col].splice(Math.min(at, next[col].length), 0, id);
    save(next);
  };

  // The right-click on the page: this tab's columns and boxes, instead of the Info page look's.
  const targetRef = useRef(target);
  targetRef.current = target;
  useEffect(() => {
    const page = grid.current?.closest(".app-page");
    // Only while editing: its menu has nothing else (Single column is no longer in it).
    const area = page;
    if (!area || single) return;
    const on = (e: Event) => {
      const ev = e as MouseEvent;
      const el = ev.target as Element | null;
      if (ev.defaultPrevented || el?.closest("input, textarea, [contenteditable], [role=menu], [role=dialog], .own-copy-chip")) return;
      // Not editing: anywhere in a box in these columns, unless something there has its own right-click (links, images, own menus).
      if (!editable && !(el?.closest(".ov-box") && grid.current?.contains(el) && !el.closest("a[href], img, video, [data-own-menu]"))) return;
      ev.preventDefault();
      // On a box: it can be taken away first thing.
      const box = el?.closest<HTMLElement>(".ov-box")?.dataset.box;
      setMenu({ x: ev.clientX, y: ev.clientY, box, ...targetRef.current(ev.clientX, ev.clientY) });
    };
    area.addEventListener("contextmenu", on);
    return () => area.removeEventListener("contextmenu", on);
  }, [single, editable]);

  // The list closes on a click outside it, Escape, or a scroll.
  useEffect(() => {
    if (!menu) return;
    const down = (e: PointerEvent) => {
      if (!menuEl.current?.contains(e.target as Node)) setMenu(undefined);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setMenu(undefined);
    const close = () => setMenu(undefined);
    addEventListener("pointerdown", down, true);
    addEventListener("keydown", key);
    addEventListener("resize", close);
    document.querySelector("main")?.addEventListener("scroll", close);
    return () => {
      removeEventListener("pointerdown", down, true);
      removeEventListener("keydown", key);
      removeEventListener("resize", close);
      document.querySelector("main")?.removeEventListener("scroll", close);
    };
  }, [menu]);

  // Kept inside the window.
  useLayoutEffect(() => {
    const el = menuEl.current;
    if (!el || !menu) return;
    const r = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(menu.x, innerWidth - r.width - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(menu.y, innerHeight - r.height - 8))}px`;
  }, [menu, mode]);

  const toggle = (id: string) => {
    if (!menu) return;
    if (shown.some((c) => c.includes(id))) place(undefined, 0, 0, id);
    else place(id, mode === 3 ? menu.col : 1, menu.at);
  };

  const startDrag = (e: ReactPointerEvent, id: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const box = (e.currentTarget as HTMLElement).closest<HTMLElement>(".ov-box");
    if (!box) return;
    const r = box.getBoundingClientRect();
    let last: Drag = { id, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: Math.min(r.height, 240), ...target(e.clientX, r.top, id) };
    setDrag(last);
    // Where it started: its column, and its place there.
    const from = last.col;
    const start = shown[from].indexOf(id);
    const y0 = e.clientY;
    const move = (ev: PointerEvent) => {
      // In its own column, one place up or down for every title bar's height (STEP) it's dragged; into another
      // column (three columns), where its top edge is.
      const there = target(ev.clientX, ev.clientY - last.dy, id);
      const steps = Math.trunc((ev.clientY - y0) / STEP);
      const at = there.col === from ? Math.max(0, Math.min(shown[from].length - 1, start + steps)) : there.at;
      last = { ...last, x: ev.clientX, y: ev.clientY, col: there.col, at };
      setDrag(last);
    };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      setDrag(undefined);
      place(id, last.col, last.at);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  };

  const startResize = (e: ReactPointerEvent, side: "left" | "right") => {
    if (e.button !== 0) return;
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = widths[side];
    const move = (ev: PointerEvent) => {
      const d = ev.clientX - x0;
      setWidths((w) => ({ ...w, [side]: clamp(side === "left" ? w0 + d : w0 - d) }));
    };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      document.body.style.cursor = "";
    };
    document.body.style.cursor = "col-resize";
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  };

  const column = (i: 0 | 1 | 2) => {
    const items: ReactNode[] = [];
    let count = 0;
    shown[i].forEach((id) => {
      if (drag && drag.col === i && drag.at === count && drag.id !== id) items.push(<div key="drop" className="ov-drop" />);
      if (drag?.id !== id) count++;
      const isHalf = mode === 2 && halves.has(id);
      items.push(
        <div key={id} className="ov-box" data-box={id} data-half={isHalf || undefined} data-dragging={drag?.id === id || undefined}>
          {single && (
            <div className="ov-arrows">
              <button type="button" aria-label={t`Move up`} title={t`Move up`} disabled={list.indexOf(id) === 0} onClick={() => step(id, -1)}>
                <ArrowUp size={14} aria-hidden="true" />
              </button>
              <button type="button" aria-label={t`Move down`} title={t`Move down`} disabled={list.indexOf(id) === list.length - 1} onClick={() => step(id, 1)}>
                <ArrowDown size={14} aria-hidden="true" />
              </button>
            </div>
          )}
          {editable && !single && <div className="ov-handles">
            <button type="button" className="ov-grip" aria-label={t`Move this box`} title={t`Drag to move`} onPointerDown={(e) => startDrag(e, id)}>
              <GripVertical size={14} aria-hidden="true" />
            </button>
            {mode === 2 && (
              <button type="button" className="ov-grip ov-half" aria-pressed={isHalf} aria-label={isHalf ? t`Whole row` : t`Half the row`} title={isHalf ? t`Whole row` : t`Half the row`} onClick={() => toggleHalf(id)}>
                {isHalf ? <RectangleHorizontal size={14} aria-hidden="true" /> : <Columns2 size={14} aria-hidden="true" />}
              </button>
            )}
          </div>}
          {byId.get(id)?.node}
        </div>,
      );
    });
    if (drag && drag.col === i && drag.at >= count) items.push(<div key="drop" className="ov-drop" />);
    return (
      <div className="ov-col" data-col={i}>
        {items}
      </div>
    );
  };

  // The right-click's list: this tab's own boxes, and any other shown on it.
  const listed = boxes.filter((b) => b.node && (b.category === category || shown.some((c) => c.includes(b.id))));
  const modes: [Mode, ReactNode, string][] = [
    [1, <Square size={15} aria-hidden="true" />, t`1 column`],
    [2, <Columns2 size={15} aria-hidden="true" />, t`2 columns`],
    [3, <Columns3 size={15} aria-hidden="true" />, t`3 columns`],
  ];

  const gridCols = editable
    ? `${used.left}px 10px minmax(0, 1fr) 10px ${used.right}px`
    : mode === 3
      ? `${sides[0] ? `minmax(0, ${used.left}px)` : "0px"} ${sides[0] ? `${GAP}px` : "0px"} minmax(0, ${base.middle ? `${base.middle}px` : "1fr"}) ${sides[1] ? `${GAP}px` : "0px"} ${sides[1] ? `minmax(0, ${used.right}px)` : "0px"}`
      : `0px 0px minmax(0, ${base.middle ? `${base.middle}px` : "1fr"}) 0px 0px`;

  return (
    <div ref={grid} className="ov-columns" data-mode={mode} data-dragging={drag ? "" : undefined} data-centred={!editable || undefined} data-single={single || undefined} style={{ gridTemplateColumns: gridCols }}>
      {editable && !single && (
        <button type="button" className="ov-make-default" onClick={makeDefault}>
          {madeNow ? t`Done: this tab's default now` : t`Make this the default`}
        </button>
      )}
      {column(0)}
      <div className="ov-resize" role="separator" aria-orientation="vertical" aria-label={t`Resize the left column`} onPointerDown={(e) => editable && startResize(e, "left")} />
      {column(1)}
      <div className="ov-resize" role="separator" aria-orientation="vertical" aria-label={t`Resize the right column`} onPointerDown={(e) => editable && startResize(e, "right")} />
      {column(2)}
      {drag && createPortal(<div className="ov-ghost" style={{ left: drag.x - drag.dx, top: drag.y - drag.dy, width: drag.w, height: drag.h }} />, document.body)}
      {menu &&
        createPortal(
          <div ref={menuEl} className="ov-menu" role="menu" aria-label={t`This tab's layout`} style={{ left: menu.x, top: menu.y }}>
            {editable && !single && menu.box && byId.get(menu.box) && (
              <div className="ov-menu-group">
                <button type="button" role="menuitem" className="ov-menu-item ov-menu-remove" onClick={() => {
                  place(undefined, 0, 0, menu.box);
                  setMenu(undefined);
                }}>
                  <span className="ov-menu-icon" aria-hidden="true">{byId.get(menu.box)?.icon}</span>
                  {t({ message: `Remove ${byId.get(menu.box)?.label}`, comment: "First in an app page's right-click on one of its boxes: take that box away" })}
                </button>
              </div>
            )}
            {!single && menu.box && byId.get(menu.box) && (
              <div className="ov-menu-group">
            {/* Above or below the box beside it in its column. */}
            {(() => {
              const id = menu.box!;
              const col = shown.findIndex((c) => c.includes(id)) as 0 | 1 | 2;
              if (col < 0) return null;
              const at = shown[col].indexOf(id);
              const label = byId.get(id)?.label;
              return (
                <>
                  <button type="button" role="menuitem" className="ov-menu-item" disabled={at === 0} onClick={() => (place(id, col, at - 1), setMenu(undefined))}>
                    <ArrowUp size={15} className="ov-menu-icon" aria-hidden="true" />
                    {t({ message: `Move ${label} up`, comment: "An app page's right-click on one of its boxes: put it above the box before it" })}
                  </button>
                  <button type="button" role="menuitem" className="ov-menu-item" disabled={at === shown[col].length - 1} onClick={() => (place(id, col, at + 1), setMenu(undefined))}>
                    <ArrowDown size={15} className="ov-menu-icon" aria-hidden="true" />
                    {t({ message: `Move ${label} down`, comment: "An app page's right-click on one of its boxes: put it below the box after it" })}
                  </button>
                </>
              );
            })()}
              </div>
            )}
            {editable && !single && <div className="ov-menu-group">
              <div className="ov-menu-title">{t`Columns`}</div>
              <div className="ov-menu-modes" role="group">
                {modes.map(([m, icon, label]) => (
                  <button key={m} type="button" role="menuitemradio" aria-checked={mode === m} className="ov-menu-mode" data-on={mode === m || undefined} title={label} onClick={() => pickMode(m)}>
                    {icon}
                    <span>{label}</span>
                    {m !== 1 && <small className="ov-menu-exp">{t({ message: "Experimental", comment: "Under the 2 and 3 columns choices of an app page's layout: still being tried out" })}</small>}
                  </button>
                ))}
              </div>
            </div>}
            {editable && <div className="ov-menu-group">
              <div className="ov-menu-title">{category ?? t`Boxes`}</div>
              {listed.map((b) => {
                const on = shown.some((c) => c.includes(b.id));
                return (
                  <button key={b.id} type="button" role="menuitemcheckbox" aria-checked={on} className="ov-menu-item" data-on={on || undefined} onClick={() => toggle(b.id)}>
                    <span className="ov-menu-check">{on && <Check size={14} aria-hidden="true" />}</span>
                    <span className="ov-menu-icon" aria-hidden="true">{b.icon}</span>
                    {b.label}
                  </button>
                );
              })}
            </div>}
          </div>,
          document.body,
        )}
    </div>
  );
}
