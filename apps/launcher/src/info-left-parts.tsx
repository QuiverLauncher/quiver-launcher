import { t } from "@lingui/core/macro";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";

/**
 * The parts on the left of an app's info page that the player can choose: right-click the left side for the list.
 * Each shown part takes its own line. Kept on this computer.
 */
export const LEFT_PARTS = [
  { id: "kind", label: () => t({ message: "Kind", comment: "Info page left side part: what kind of app it is" }) },
  { id: "games", label: () => t({ message: "Games", comment: "Info page left side part: the games it's based on" }) },
  { id: "platforms", label: () => t({ message: "Platforms", comment: "Info page left side part: the operating systems it runs on" }) },
  { id: "version", label: () => t({ message: "Version", comment: "Info page left side part: its verified version" }) },
  { id: "author", label: () => t({ message: "Author", comment: "Info page left side part: who makes it" }) },
  { id: "released", label: () => t({ message: "Release date", comment: "Info page left side part: when its newest verified release came out" }) },
  { id: "links", label: () => t({ message: "Links", comment: "Info page left side part: its repository link" }) },
] as const;

export type LeftPart = (typeof LEFT_PARTS)[number]["id"];

const KEY = "info-left-parts";
const CHANGED = "info-left-parts-now";
/** Shown until the player chooses otherwise: as the page has always been. */
const DEFAULT: LeftPart[] = ["kind", "games"];

export function leftParts(): LeftPart[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return Array.isArray(v) ? v : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

export function useLeftParts(): LeftPart[] {
  const [on, setOn] = useState(leftParts);
  useEffect(() => {
    const now = () => setOn(leftParts());
    window.addEventListener(CHANGED, now);
    return () => window.removeEventListener(CHANGED, now);
  }, []);
  return on;
}

function setLeftParts(parts: LeftPart[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(parts));
  } catch {
    /* Not kept: it still shows the choice until the window closes. */
  }
  window.dispatchEvent(new Event(CHANGED));
}

/**
 * The right-click menu of the left side: a tick for each part. Opens where the pointer is; `children` is the left side.
 */
/** Whether a click at x is on the left half of a banner: there a right-click opens the parts menu, from path to buttons. */
export function onLeftSide(x: number, banner: Element) {
  const b = banner.getBoundingClientRect();
  return x < b.left + b.width / 2;
}

const OPEN = "info-left-parts-open";
/** Opens the parts menu where the pointer is: the info page's banner calls it for a right-click on its left side. */
export function openLeftPartsMenu(x: number, y: number) {
  window.dispatchEvent(new CustomEvent(OPEN, { detail: { x, y } }));
}

export function LeftPartsMenu({ children }: { children: (shown: LeftPart[]) => ReactNode }) {
  const parts = useLeftParts();
  const [menu, setMenu] = useState<{ x: number; y: number }>();
  const menuEl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const open = (e: Event) => setMenu((e as CustomEvent<{ x: number; y: number }>).detail);
    window.addEventListener(OPEN, open);
    return () => window.removeEventListener(OPEN, open);
  }, []);
  useEffect(() => {
    if (!menu) return;
    const down = (e: PointerEvent) => !menuEl.current?.contains(e.target as Node) && setMenu(undefined);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setMenu(undefined);
    addEventListener("pointerdown", down, true);
    addEventListener("keydown", key);
    return () => {
      removeEventListener("pointerdown", down, true);
      removeEventListener("keydown", key);
    };
  }, [menu]);
  useLayoutEffect(() => {
    const el = menuEl.current;
    if (!el || !menu) return;
    const b = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(menu.x, innerWidth - b.width - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(menu.y, innerHeight - b.height - 8))}px`;
  }, [menu]);
  return (
    <div className="info-left">
      {children(parts)}
      {menu &&
        createPortal(
          <div ref={menuEl} className="ov-menu" role="menu" aria-label={t`Left side`} style={{ left: menu.x, top: menu.y }}>
            <div className="ov-menu-group">
              <div className="ov-menu-title">{t({ message: "Shown on the left", comment: "Title of the info page's left-side right-click menu" })}</div>
              {LEFT_PARTS.map((p) => {
                const on = parts.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={on}
                    className="ov-menu-item"
                    data-on={on || undefined}
                    onClick={() => setLeftParts(on ? parts.filter((x) => x !== p.id) : [...parts, p.id])}
                  >
                    <span className="ov-menu-check">{on && <Check size={14} aria-hidden="true" />}</span>
                    {p.label()}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

/**
 * The parts chosen in the left side's menu (other than kind and games, which sit in the path row), each on its own row
 * under the description.
 */
export function LeftLines({ version, author, released, platforms, links }: { version?: string; author?: string; released?: string; platforms: ReactNode; links: ReactNode }) {
  const shown = useLeftParts();
  const rows: [LeftPart, ReactNode][] = [
    ["platforms", platforms],
    ["version", version && <span>{version}</span>],
    ["author", author && <span>{author}</span>],
    ["released", released && <span>{released}</span>],
    ["links", links],
  ];
  const lines = rows.filter(([id, node]) => shown.includes(id) && node);
  if (!lines.length) return null;
  return (
    <div className="info-left-lines info-left-under">
      {lines.map(([id, node]) => (
        <div key={id} className="info-left-line" data-part={id}>
          <span className="info-left-name">{LEFT_PARTS.find((p) => p.id === id)?.label()}</span>
          <div className="info-left-value">{node}</div>
        </div>
      ))}
    </div>
  );
}
