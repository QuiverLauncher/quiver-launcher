/**
 * An app's menu, laid out like Steam's library menu: its main action (Play,
 * Get, Try again) first, with what goes with it (its update, say); then its
 * page, its folder and "Manage" (its programs, shortcuts, repository, hiding
 * and uninstalling, to the side); then "Add to playlist", "Tags" and "Select".
 * A library card has it behind its ⋯ button; a card or a sidebar row opens it
 * on a right-click, a long press on a touch screen, the Menu key or Shift+F10,
 * or a controller's Options button. A Browse card opens its own, smaller one
 * the same ways.
 */
import { holdOpens } from "./card-touch";
import { createPortal } from "react-dom";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as KeyEvent, type PointerEvent as PointerEv, type PointerEventHandler, type ReactNode } from "react";
import { AppWindow, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleMinus, Clock, CloudDownload, Download, ExternalLink, Eye, EyeOff, FilePlus, FileSearch, Folder, FolderDown, FolderInput, FolderOpen, FolderPen, Gamepad2, HardDrive, HardDriveDownload, History, Info, ListPlus, Loader, Monitor, MoreHorizontal, Pencil, Play, Plus, RefreshCw, Rocket, RotateCw, Search, Settings2, SkipForward, SquareCheck, SquareMenu, Tag, Tags, Trash2, X, Zap } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { Entry } from "@quiverlauncher/api";
import type { LibraryEntry } from "./packs";
import { canAdd, canGet, earlyGetOffer, earlyOffer, filesAddable, hasUpdate, locatable, movable, pulledVerified, renamable, updateFor, useJob, useLauncher } from "./store";
import { Popover, newKey } from "./library";
import { manageTags } from "./tag-settings";
import { foldersOn, providerName, shortcutRequest, shortcutsOn, steamRunsUsNote, useAppDetail, withTag } from "./detail";
import { bare, versionLabel } from "./versions";
import { isLocal, isOwn } from "./custom";
import { cacheOf, isSelected, withSelected } from "./cache";
import { requestCache } from "./cache-signal";
import { toggleHidden } from "./browse-hidden";
import { tagLabel } from "@quiverlauncher/ui";
import { hiddenOnApp, hideOnApp, hideableTags } from "./catalog-tags";
import { native, type ShortcutRequest } from "./native";
import { track } from "./telemetry";
import { opensOwnLauncher, ownLauncherAction, useOwnLauncher } from "./launch-options";
import { bottomInset, boxZoom, safeAreaInsets, windowBox, zoom } from "./zoom";
import { haloMoved } from "./spatial";
import { useTickToggle, useTicked } from "./library-ticking";

/** How long a finger stays down before it's a long press, in ms. */
const LONG_PRESS = 500;

const MENU_ITEM =
  "flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] whitespace-nowrap focus:outline-0 disabled:text-muted enabled:hover:bg-field-hover enabled:focus-visible:bg-field-hover [:root[data-navigating]_&]:enabled:focus:bg-field-hover aria-expanded:bg-field-hover";
const MENU_HR = "mx-1.5 my-1 border-0 border-t border-line";
const MENU_CHECK = "game-menu-check inline-grid w-3.5 place-items-center text-accent";
const MENU_HEADING = "game-menu-heading max-w-[260px] truncate px-2.5 pt-1.5 pb-1 text-xs font-semibold text-muted";
const MENU_NOTE = "game-menu-note px-2.5 py-1.5 text-[13px] text-muted";
const MENU_NEW = "game-menu-new mt-0.5 rounded-lg border border-line bg-transparent px-2.5 py-[7px] text-[13px] text-inherit outline-0 focus:border-accent";
const SUBMENU_SCROLL =
  "game-submenu-list flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain";
const SUBMENU_FOOT = "game-submenu-foot flex shrink-0 flex-col";

/** At the top of a library card, opening below its ⋯ button; the card around it opens it too. `heading` and `pad`, as GameMenu's. */
export function CardMenu({ entry, onOpen, heading, pad }: { entry: LibraryEntry; onOpen: () => void; heading?: string; pad?: boolean }) {
  const anchor = useRef<HTMLSpanElement>(null);
  return (
    <span ref={anchor} className="card-menu">
      <GameMenu entry={entry} onOpen={onOpen} target={() => anchor.current?.closest("article") ?? null} where="card" heading={heading} pad={pad} />
    </span>
  );
}

/**
 * An app's menu over `target` (a card, a sidebar row), which opens it. With
 * `bare`, there's no ⋯ button: closing it puts focus back on what had it.
 * `heading` names the app over its items, where the card has others (a game's).
 * With `pad` false, a controller's Options button leaves `target` to do what
 * it did (a game's card lists its ports).
 */
export function GameMenu({
  entry,
  onOpen,
  target,
  bare,
  where,
  heading,
  pad = true,
}: {
  entry: LibraryEntry;
  onOpen: () => void;
  target: () => Element | null;
  bare?: boolean;
  where: "card" | "sidebar";
  heading?: string;
  pad?: boolean;
}) {
  // In the Simple layout (.bottom-row), a card's menu opens inside the card over its artwork.
  const [inCard, setInCard] = useState<Element | null>(null);
  const [opened, setOpened] = useState<{ kind: "point"; x: number; y: number; back?: HTMLElement | null } | { kind: "button"; keys: boolean } | null>(null);
  const instead = useRef<(() => boolean) | null>(null);
  instead.current = () => {
    const card = where === "card" ? target() : null;
    if (!card?.closest(".bottom-row")) return false;
    setInCard(card);
    return true;
  };
  useDelegatedMenu(target, where, pad, (x, y, back) => {
    if (!instead.current?.()) setOpened({ kind: "point", x, y, back });
  });
  const escape = useRef<(() => boolean) | null>(null);
  const name = entry.projectName;
  const label = t({ message: `${name} menu`, comment: "An app's menu, named for the app" });
  return (
    <>
      {inCard &&
        createPortal(
          <InCardMenu entry={entry} onOpen={onOpen} label={label} close={() => setInCard(null)} />,
          inCard.querySelector(".tile-overlay") ?? inCard,
        )}
      {opened ? (
        <span
          style={{ display: "contents" }}
          onClickCapture={(e) => {
            const button = (e.target as Element).closest(".menu-button");
            if (!button || !e.currentTarget.contains(button) || !instead.current?.()) return;
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <Popover
            label={label}
            icon={<MoreHorizontal size={16} />}
            bare={bare}
            role="menu"
            escape={escape}
            align="end"
            panel="card-menu-panel"
            initialOpen={opened}
            onClose={() => setOpened(null)}
          >
            {(close) => (
              <>
                {heading && <div className={MENU_HEADING}>{heading}</div>}
                <MenuItems entry={entry} onOpen={onOpen} close={close} escape={escape} />
              </>
            )}
          </Popover>
        </span>
      ) : !bare ? (
        <button
          type="button"
          className="menu-button inline-flex items-center justify-center rounded-full p-1.5 text-muted hover:bg-panel hover:text-strong aria-expanded:bg-panel aria-expanded:text-strong in-[.panel-heading]:mr-1 in-[.panel-tab]:mr-1 in-[.panel-tab]:shrink-0 in-[.playlists]:border in-[.playlists]:border-transparent in-[.sidebar-row-tools]:size-[30px] in-[.sidebar-row-tools]:shrink-0"
          aria-label={label}
          title={label}
          aria-haspopup="menu"
          aria-expanded={false}
          onClick={(e) => {
            if (instead.current?.()) {
              e.preventDefault();
              e.stopPropagation();
              return;
            }
            setOpened({ kind: "button", keys: e.detail === 0 });
          }}
        >
          <MoreHorizontal size={16} />
        </button>
      ) : null}
    </>
  );
}

/** In-card menu for Simple layout (.bottom-row) cards. */
function InCardMenu({ entry, onOpen, label, close }: { entry: Entry; onOpen: () => void; label: string; close: () => void }) {
  const escape = useRef<(() => boolean) | null>(null);
  return <InCardPanel label={label} close={close} escape={escape}>{(done) => <MenuItems entry={entry} onOpen={onOpen} close={done} escape={escape} inCard />}</InCardPanel>;
}

/**
 * Frosted dark scrim overlay inside a Simple-layout card (for its menu or ways to play):
 * always uses a high-contrast dark surface + white text (On-Art Exception) so it stays WCAG AA legible in both Dark and Light themes.
 */
export function InCardPanel({
  label,
  close,
  escape,
  className = "",
  children,
}: {
  label: string;
  close: () => void;
  escape?: { current: (() => boolean) | null };
  className?: string;
  children: (done: () => void) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const back = useRef(document.activeElement as HTMLElement | null);
  const done = () => {
    close();
    back.current?.focus({ preventScroll: true });
  };
  const list = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ up: false, down: false });
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const check = () => setEdges({ up: el.scrollTop > 2, down: el.scrollTop + el.clientHeight < el.scrollHeight - 2 });
    check();
    el.addEventListener("scroll", check, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(check) : undefined;
    ro?.observe(el);
    box.current?.querySelector<HTMLElement>("[data-item]:not(:disabled)")?.focus({ preventScroll: true });
    return () => {
      el.removeEventListener("scroll", check);
      ro?.disconnect();
    };
  }, []);
  useEffect(() => {
    const away = (e: Event) => {
      const target = e.target as Node | null;
      if (target && !box.current?.contains(target)) done();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!escape?.current?.()) done();
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const scrollStep = (dir: -1 | 1) => list.current?.scrollBy({ top: dir * 96, behavior: "smooth" });
  return (
    <div
      ref={box}
      role="menu"
      aria-label={label}
      className={`card-inmenu pointer-events-auto absolute inset-0 z-[5] flex flex-col overflow-hidden rounded-lg border border-white/15 bg-[#090f17]/88 p-1.5 text-white shadow-[0_8px_24px_rgb(0_0_0/0.5)] backdrop-blur-md ${className}`}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {edges.up && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={t`Scroll up`}
          className="flex h-5 shrink-0 items-center justify-center rounded bg-white/10 text-white/80 hover:bg-white/20 hover:text-white"
          onClick={() => scrollStep(-1)}
        >
          <ChevronUp size={14} aria-hidden="true" />
        </button>
      )}
      <div ref={list} className="card-inmenu-list flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {children(done)}
      </div>
      {edges.down && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={t`Scroll down`}
          className="flex h-5 shrink-0 items-center justify-center rounded bg-white/10 text-white/80 hover:bg-white/20 hover:text-white"
          onClick={() => scrollStep(1)}
        >
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/**
 * A Browse card's menu, with no ⋯ button of its own: its main action, adding it
 * to the library without getting it, what its page has that an app not got yet
 * can use (its code, README and feedback), and
 * hiding it from Browse (browse-hidden.ts), or showing it again.
 */
export function BrowseMenu({ entry, onOpen, onReadme, onFeedback }: { entry: Entry; onOpen: () => void; onReadme: () => void; onFeedback: () => void }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [opened, setOpened] = useState<{ kind: "point"; x: number; y: number; back?: HTMLElement | null } | null>(null);
  useDelegatedMenu(
    () => anchor.current?.closest("article") ?? null,
    "browse",
    true,
    (x, y, back) => setOpened({ kind: "point", x, y, back }),
  );
  const name = entry.projectName;
  return (
    <span ref={anchor} hidden>
      {opened && (
        <Popover
          label={t({ message: `${name} menu`, comment: "An app's menu, named for the app" })}
          icon={null}
          bare
          role="menu"
          panel="card-menu-panel"
          initialOpen={opened}
          onClose={() => setOpened(null)}
        >
          {(close) => <BrowseMenuItems entry={entry} onOpen={onOpen} close={close} onReadme={onReadme} onFeedback={onFeedback} />}
        </Popover>
      )}
    </span>
  );
}

function BrowseMenuItems({ entry, onOpen, close, onReadme, onFeedback }: { entry: Entry; onOpen: () => void; close: () => void; onReadme: () => void; onFeedback: () => void }) {
  const { settings, setSettings } = useLauncher();
  const { main, top } = useMainItems(entry, onOpen);
  // Where its code lives comes with its page's details, asked for as the menu opens.
  const { source } = useAppDetail(entry);
  const hidden = settings.browseHidden?.some((h) => h.id === entry.id);
  const toggle = () => setSettings({ ...settings, browseHidden: toggleHidden(settings.browseHidden, entry) });
  // Selecting several, on Browse's own cards (browse-ticking.tsx): for a touch screen or a controller, as the library's menu has it.
  const tickToggle = useTickToggle();
  const { ticked } = useTicked([entry.id]);
  const item = (text: string, act: () => void, disabled = false) => (
    <button key={text} type="button" role="menuitem" data-item className={MENU_ITEM} disabled={disabled} onClick={() => (close(), act())}>
      {text}
    </button>
  );
  return (
    <div className="game-menu flex flex-col" data-arrows="" onKeyDown={menuArrows}>
      {main && <MainItem main={main} onClick={() => (close(), main.act())} />}
      {top.map((i) => item(i.text, i.act))}
      {source === undefined
        ? item(t`View repository`, () => {}, true)
        : source && item(t`View on ${providerName(source.provider, source.host)}`, () => void native.openUrl(source.url))}
      {item(t`Read the README`, onReadme)}
      <hr className={MENU_HR} />
      {item(t`Share feedback…`, onFeedback)}
      <hr className={MENU_HR} />
      {item(hidden ? t`Show in Discover` : t`Hide from Discover`, toggle)}
      {tickToggle && item(ticked ? t({ message: "Unselect", comment: "Menu item: takes an app out of the apps selected in the library" }) : t({ message: "Select", comment: "Menu item: selects an app in the library, to change several at once" }), () => tickToggle([entry.id]))}
    </div>
  );
}

/** In a menu with no submenus: up and down go through its items, stopping at the top and bottom. */
export function menuArrows(e: KeyEvent<HTMLDivElement>) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  e.preventDefault();
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(":scope > [data-item]:not(:disabled)")];
  if (!items.length) return;
  const i = items.indexOf(e.target as HTMLElement);
  const next = i < 0 ? (e.key === "ArrowDown" ? 0 : items.length - 1) : Math.max(0, Math.min(items.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
  items[next]?.focus();
}

type MenuEntry = {
  where: "card" | "sidebar" | "browse";
  open: (x: number, y: number, back: HTMLElement | null) => void;
};

const menuRegistry = new WeakMap<Element, MenuEntry>();
let delegatedListeners = 0;
let delegatedCleanup: (() => void) | null = null;

function ensureDelegatedMenuListeners() {
  delegatedListeners++;
  if (delegatedCleanup) return;
  let pressedCard: Element | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let touchStart: [number, number] | null = null;
  let touchCard: Element | null = null;

  const findMenuTarget = (target: EventTarget | null): [Element, MenuEntry] | null => {
    let el = target instanceof Element ? target : null;
    while (el) {
      const reg = menuRegistry.get(el);
      if (reg) return [el, reg];
      el = el.parentElement;
    }
    return null;
  };

  const at = (el: Element) => {
    const r = el.getBoundingClientRect();
    const s = zoom() / boxZoom();
    return [(r.left + 12) * s, (r.top + 12) * s] as const;
  };

  const triggerOpen = (reg: MenuEntry, x: number, y: number, how: string) => {
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    reg.open(x, y, back);
    track("card_menu_opened", { how, where: reg.where });
  };

  const onContextMenu = (e: MouseEvent) => {
    if (e.defaultPrevented) return;
    const hit = findMenuTarget(e.target);
    if (!hit) return;
    const [card, reg] = hit;
    e.preventDefault();
    if (e.button === 0 && e.clientX === 0 && e.clientY === 0) {
      const [x, y] = at(card);
      return triggerOpen(reg, x, y, "key");
    }
    pressedCard = card;
    triggerOpen(reg, e.clientX, e.clientY, "right-click");
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "ContextMenu" && !(e.key === "F10" && e.shiftKey)) return;
    if (e.defaultPrevented) return;
    const hit = findMenuTarget(e.target);
    if (!hit) return;
    const [card, reg] = hit;
    e.preventDefault();
    const focusEl = document.activeElement && card.contains(document.activeElement) ? document.activeElement : card;
    const [x, y] = at(focusEl);
    triggerOpen(reg, x, y, "key");
  };

  const onPointerDown = (e: PointerEvent) => {
    pressedCard = null;
    if (e.pointerType !== "touch") return;
    const hit = findMenuTarget(e.target);
    if (!hit) return;
    const [card, reg] = hit;
    if (!holdOpens(card)) return;
    touchCard = card;
    touchStart = [e.clientX, e.clientY];
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (touchCard !== card || !touchStart) return;
      pressedCard = card;
      triggerOpen(reg, touchStart[0], touchStart[1], "long-press");
    }, LONG_PRESS);
  };

  const onPointerMove = (e: PointerEvent) => {
    if (touchStart && Math.hypot(e.clientX - touchStart[0], e.clientY - touchStart[1]) > 10) {
      clearTimeout(timer);
      touchCard = null;
    }
  };

  const onPointerEnd = () => {
    clearTimeout(timer);
    touchCard = null;
  };

  const onMouseDown = (e: MouseEvent) => {
    if (pressedCard) e.stopPropagation();
  };

  const onClick = (e: MouseEvent) => {
    if (!pressedCard) return;
    const card = pressedCard;
    pressedCard = null;
    if (e.target instanceof Node && card.contains(e.target)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  // Capture on document so card/row menus run AFTER window-capture multi-select (library-ticking.tsx)
  // and BEFORE main.tsx's document-bubble contextmenu default-preventer in production builds.
  document.addEventListener("contextmenu", onContextMenu, true);
  document.addEventListener("keydown", onKeyDown);
  window.addEventListener("pointerdown", onPointerDown, true);
  document.addEventListener("pointermove", onPointerMove, { passive: true });
  document.addEventListener("pointerup", onPointerEnd, { passive: true });
  document.addEventListener("pointercancel", onPointerEnd, { passive: true });
  window.addEventListener("mousedown", onMouseDown, true);
  document.addEventListener("click", onClick, true);

  delegatedCleanup = () => {
    clearTimeout(timer);
    document.removeEventListener("contextmenu", onContextMenu, true);
    document.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("pointerdown", onPointerDown, true);
    document.removeEventListener("pointermove", onPointerMove);
    document.removeEventListener("pointerup", onPointerEnd);
    document.removeEventListener("pointercancel", onPointerEnd);
    window.removeEventListener("mousedown", onMouseDown, true);
    document.removeEventListener("click", onClick, true);
    delegatedCleanup = null;
  };
}

function releaseDelegatedMenuListeners() {
  delegatedListeners = Math.max(0, delegatedListeners - 1);
  if (delegatedListeners === 0) delegatedCleanup?.();
}

/**
 * Registers `target` (a card or sidebar row) with the single delegated menu
 * listener so right-click, long-press, Menu / Shift+F10, and controller Options
 * open its menu without attaching per-element DOM or window listeners.
 */
function useDelegatedMenu(
  target: () => Element | null,
  where: "card" | "sidebar" | "browse",
  pad: boolean,
  open: (x: number, y: number, back: HTMLElement | null) => void,
) {
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    const card = target();
    if (!card) return;
    if (pad) card.setAttribute("data-menu", "");
    menuRegistry.set(card, { where, open: (x, y, back) => openRef.current(x, y, back) });
    ensureDelegatedMenuListeners();
    return () => {
      menuRegistry.delete(card);
      if (pad) card.removeAttribute("data-menu");
      releaseDelegatedMenuListeners();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

/** `icon`: the main action's, as the app's page has it. */
type Item = { text: string; act: () => void; kind?: "danger"; disabled?: boolean; icon?: "play" | "get" | "add"; note?: string; sub?: Sub["key"]; /** Its icon, before its words. */ glyph?: ReactNode };
// A submenu switches as soon as the pointer moves off towards another item; only while it's heading into the open one does it wait.
/** How long the pointer rests on another item, while heading into the open submenu, before that item's submenu opens instead. */
const AIM_RESTS = 80;
/** How many pointer moves back its direction is measured from. */
const AIM_TRAIL = 4;
/** How far above and below the submenu still counts as heading into it, in pixels. */
const AIM_SLACK = 20;
type Sub = { key: "programs" | "add" | "tags" | "manage" | "steam"; by: "hover" | "click"; focus?: boolean };
/** `scrolls`: taller than the window, so it scrolls inside. */
type Place = { side: "right" | "left" | "below"; top: number; maxHeight?: number; scrolls?: boolean };

/** A program's file name, without the folders it's in. */
export const fileName = (path: string) => path.split(/[/\\]/).pop() || path;

/** An app's main action, as its page has it, and what goes with it at the top of its menus. */
function useMainItems(entry: LibraryEntry, onOpen: () => void): { main?: Item; top: Item[] } {
  const { config, library, installs, catalog, settings, get, play, cancel, dismiss, declineUpdate, addToLibrary, runKeptSetup } = useLauncher();
  const install = installs[entry.id];
  const ownLauncher = useOwnLauncher(entry.slug, install);
  const job = useJob(entry.id);
  const failed = job && "error" in job;
  const busy = job && !failed;
  const latest = catalog[entry.id] ?? entry;
  const percent = busy && job.total ? Math.round((job.received / job.total) * 100) : null;
  const pack = entry.packGame ? { portGameId: entry.packGame.portGameId, gameId: entry.packGame.gameId } : undefined;
  const main: Item | undefined = failed
    ? // A local app has nothing to download: Try again plays it again. A setup that failed runs again.
      { glyph: <RotateCw size={15} aria-hidden="true" />, text: t`Try again`, act: () => (job.setup ? void runKeptSetup(entry.id) : install?.local ? (dismiss(entry.id), void play(entry.id, undefined, undefined, undefined, undefined, pack)) : void get(entry.packParent ?? entry)) }
    : busy
      ? { glyph: <Loader size={15} aria-hidden="true" />, text: job.phase === "installing" ? t`Installing…` : job.phase === "waiting" ? t`Waiting to download…` : percent === null ? t`Downloading…` : t`Downloading ${percent}%`, act: () => {}, disabled: true }
      : install
        ? { text: t({ message: "Play", comment: "Menu item that starts an installed app" }), act: () => void play(entry.id, undefined, undefined, undefined, undefined, pack), icon: "play" }
        : // As its button: Add puts it in the library without downloading it, one for another platform too, then Install
          // takes its place where it can install.
          !library.some((i) => i.id === entry.id)
          ? canAdd(entry)
            ? { text: t({ message: "Add", comment: "Menu item that adds an app to the library without installing it" }), act: () => addToLibrary(entry), icon: "add" }
            : undefined
          : canGet(entry, config.os)
            ? // Its verified release was withdrawn: the app's page has its versions.
              pulledVerified(latest)
              ? { glyph: <History size={15} aria-hidden="true" />, text: t`Choose a version…`, act: onOpen }
              : { text: t({ message: "Install", comment: "Menu item that installs an app" }), act: () => void get(entry), icon: "get" }
            : undefined;
  const top: Item[] = [];
  // A port's own launcher window, which Play skips, or straight in when Play opens it (launch-options.tsx).
  if (install && !busy && !failed && ownLauncher) {
    const other = ownLauncherAction(opensOwnLauncher(settings, install));
    top.push({ glyph: other.own ? <SquareMenu size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />, text: other.text, act: () => void play(entry.id, undefined, undefined, undefined, other.own) });
  }
  // Once its files are going in, an install finishes: stopping then could leave the app half there.
  if (busy && job.phase !== "installing") top.push({ glyph: <X size={15} aria-hidden="true" />, text: t`Cancel download`, act: () => cancel(entry.id) });
  // Its file was gone or not the one Quiver checked: the newest other verified release, in its place.
  const instead = job && "error" in job ? job.instead : undefined;
  const other = versionLabel(instead?.version);
  if (instead) top.push({ glyph: <Download size={15} aria-hidden="true" />, text: t`Install ${other} instead`, act: () => void get(latest, instead) });
  if (failed) top.push({ glyph: <X size={15} aria-hidden="true" />, text: t({ message: "Dismiss", comment: "Menu item that clears a failed download" }), act: () => dismiss(entry.id) });
  const update = updateFor(latest, install);
  const newer = versionLabel(update?.version);
  if (update && !job && hasUpdate(latest, install)) {
    top.push({ glyph: <CloudDownload size={15} aria-hidden="true" />, text: t`Update to ${newer}`, act: () => void get(latest) });
    top.push({ glyph: <SkipForward size={15} aria-hidden="true" />, text: t`Skip this update`, act: () => declineUpdate(entry.id, update.version) });
  }
  // Waiting 48 hours for updates: this app's newest release, early, which asks first.
  const early = earlyOffer(latest, install);
  const earlier = versionLabel(early?.version);
  if (early && !job) top.push({ glyph: <Clock size={15} aria-hidden="true" />, text: t`Update early to ${earlier}…`, act: () => void get(latest, undefined, { early: true }) });
  // Not installed, waiting 48 hours: its newest release in the offered one's place, under Install, which asks first.
  const latestToGet = main?.icon === "get" ? earlyGetOffer(latest, install) : undefined;
  const latestVersion = versionLabel(latestToGet?.version);
  if (latestToGet && !job) top.push({ glyph: <Download size={15} aria-hidden="true" />, text: t`Install latest (${latestVersion})…`, act: () => void get(latest, undefined, { early: true }) });
  return { main, top };
}

/** `main`, as the app's page has it. */
function MainItem({ main, onClick, onPointerMove }: { main: Item; onClick: () => void; onPointerMove?: PointerEventHandler }) {
  return (
    <button
      type="button"
      role="menuitem"
      data-item
      className="game-menu-main mb-1 flex min-h-[46px] items-center justify-start gap-[9px] rounded-lg bg-accent px-2.5 py-0 text-left text-base font-medium whitespace-nowrap text-on-accent enabled:hover:bg-accent-hover focus:shadow-[0_0_0_2px_var(--panel),0_0_0_4px_var(--accent)] focus:outline-0 disabled:bg-field disabled:text-text-2"
      disabled={main.disabled}
      onClick={onClick}
      onPointerMove={onPointerMove}
    >
      {main.icon === "play" && <Play size={15} aria-hidden="true" />}
      {main.icon === "get" && <Download size={15} aria-hidden="true" />}
      {main.icon === "add" && <Plus size={15} aria-hidden="true" />}
      {!main.icon && main.glyph}
      {main.text}
    </button>
  );
}

/** The menu's items, made anew each time it opens. */
function MenuItems({ entry, onOpen, close, escape, inCard }: { entry: LibraryEntry; onOpen: () => void; close: () => void; escape: { current: (() => boolean) | null }; inCard?: boolean }) {
  const { config, installs, jobs, catalog, collections, library, settings, setSettings, get, reinstall, confirmUninstall, askRename, askName, askManage, askAddFiles, changeVersion, locateInstall, remove, saveCollection, setNotice, setLaunch, setTags, askPlace, appMoves, consoleNames, hidePackGame } = useLauncher();
  const [sub, setSub] = useState<Sub | null>(null);
  // Where each submenu sits: beside its menu, or under its item where neither side has room (a phone). Kept for each one so Manage stays put behind Add to Steam.
  const [places, setPlaces] = useState<Partial<Record<Sub["key"], Place>>>({});
  const [name, setName] = useState("");
  const [newTag, setNewTag] = useState("");
  // The programs in the app's folder, looked for as Choose executable opens.
  const [found, setFound] = useState<string[] | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const subMenu = useRef<HTMLDivElement>(null);
  const nestedSubMenu = useRef<HTMLDivElement>(null);
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(pending.current), []);
  const trigger = (key: Sub["key"]) => root.current?.querySelector<HTMLElement>(`[data-sub="${key}"]`);
  // Submenus nested under Manage stay beside it while Manage remains visible behind them.
  const isManageChild = (key?: Sub["key"]) => key === "steam" || key === "programs";
  // Manage stays open behind its child submenus (Choose executable, Add to Steam), so its item stays lit and Back steps into it, not out of the menu.
  const showing = (key: Sub["key"]) => sub?.key === key || (key === "manage" && isManageChild(sub?.key));
  // Escape and Back close an open submenu first, its item keeping focus.
  escape.current = () => {
    if (!sub) return false;
    trigger(sub.key)?.focus();
    // Back out of a Manage child submenu into Manage, rather than shutting the menu.
    setSub(isManageChild(sub.key) ? { key: "manage", by: "click" } : null);
    return true;
  };

  const install = installs[entry.id];
  // Choose executable: for an app in its own folder, not one the player added from where it is, or one its Windows installer put elsewhere.
  const programsOn = Boolean(install && !install.program && !install.installer && foldersOn(config.os));
  useEffect(() => {
    if (sub?.key !== "programs" || found || !install) return;
    native.listPrograms(install.folder, install.dir).then(setFound, () => setFound([]));
  }, [sub?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const job = jobs[entry.id];
  const failed = job && "error" in job;
  const busy = job && !failed;
  const latest = catalog[entry.id] ?? entry;
  const hidden = settings.hidden?.includes(entry.id);
  const shortcut = (make: (request: ShortcutRequest) => Promise<string>) =>
    make(shortcutRequest(entry, install!, settings)).then(
      (text) => setNotice(text),
      (e) => setNotice(String(e), { stays: true }),
    );

  const { main, top } = useMainItems(entry, onOpen);
  const tickToggle = useTickToggle();
  const { ticked } = useTicked([entry.id]);
  // Where its code lives, as Discover's menu has it: asked for as the menu opens, greyed till it's known; the player's own files have none.
  const { source } = useAppDetail(entry);
  const repo: Item | undefined =
    source === undefined
      ? { glyph: <ExternalLink size={15} aria-hidden="true" />, text: t`View repository`, act: () => {}, disabled: true }
      : source
        ? { glyph: <ExternalLink size={15} aria-hidden="true" />, text: t`View on ${providerName(source.provider, source.host)}`, act: () => void native.openUrl(source.url) }
        : undefined;

  const inLibrary = library.find((i) => i.id === entry.id);
  const manage: Item[] = [];
  if (programsOn) manage.push({ glyph: <AppWindow size={15} aria-hidden="true" />, text: t`Choose executable`, act: () => {}, sub: "programs" });
  if (inLibrary) manage.push({ glyph: <Pencil size={15} aria-hidden="true" />, text: t({ message: "Rename…", comment: "Menu item: gives an app in the library a name of the player's own" }), act: () => askName(entry.id) });
  const openFolder: Item | undefined = install && foldersOn(config.os) ? { glyph: <FolderOpen size={15} aria-hidden="true" />, text: t`Open folder`, act: () => void native.openFolder(entry.id).catch((e) => setNotice(String(e), { stays: true })) } : undefined;
  if (renamable(install) && foldersOn(config.os) && !busy) manage.push({ glyph: <FolderPen size={15} aria-hidden="true" />, text: t`Rename folder…`, act: () => askRename(entry) });
  if (filesAddable(install) && foldersOn(config.os) && !busy) manage.push({ glyph: <FilePlus size={15} aria-hidden="true" />, text: t`Add files to folder…`, act: () => askAddFiles(entry) });
  if (foldersOn(config.os) && !busy && !isLocal(entry.id)) {
    if (appMoves[entry.id]) manage.push({ glyph: <FolderInput size={15} aria-hidden="true" />, text: t`Moving…`, act: () => {}, disabled: true });
    else if (movable(install)) manage.push({ glyph: <FolderInput size={15} aria-hidden="true" />, text: t`Move to…`, act: () => askPlace(entry) });
    else if (!install && canGet(latest, config.os) && !pulledVerified(latest)) manage.push({ glyph: <FolderDown size={15} aria-hidden="true" />, text: t`Install to…`, act: () => askPlace(entry) });
  }
  if (install && shortcutsOn(config.os)) {
    manage.push({ glyph: <Monitor size={15} aria-hidden="true" />, text: t`Desktop shortcut`, act: () => void shortcut(native.createShortcut) });
    if (config.steamRunsUs && config.os !== "linux") manage.push({ glyph: <Gamepad2 size={15} aria-hidden="true" />, text: t`Add to Steam`, act: () => {}, disabled: true, note: steamRunsUsNote() });
    else manage.push({ glyph: <Gamepad2 size={15} aria-hidden="true" />, text: t`Add to Steam`, act: () => {}, sub: "steam" });
  }
  if (install?.installer && !busy) manage.push({ glyph: <RefreshCw size={15} aria-hidden="true" />, text: t`Run installer again`, act: () => void reinstall(entry.id) });
  if (!isLocal(entry.id) && !install?.local && !busy) manage.push({ glyph: <History size={15} aria-hidden="true" />, text: install ? t`Change version…` : t`Choose a version…`, act: () => changeVersion(entry) });
  if (locatable(entry.id, install, job) && foldersOn(config.os)) manage.push({ glyph: <Search size={15} aria-hidden="true" />, text: t`Locate existing install…`, act: () => void locateInstall(entry) });
  const newest = latest.verified?.version ?? latest.lastReleaseVersion;
  const both = config.os === "linux" && latest.supportedOS.includes("linux") && latest.supportedOS.includes("windows");
  const onNewest = !install || Boolean(newest && bare(install.version) === bare(newest));
  if (both && onNewest && canGet(latest, config.os) && !pulledVerified(latest) && !isLocal(entry.id) && !install?.local && !install?.installer && !busy)
    manage.push({
      glyph: <RefreshCw size={15} aria-hidden="true" />,
      text: install?.wine ? t`Switch to the Linux version` : install ? t`Switch to the Windows version (Wine)` : t`Install the Windows version (Wine)`,
      act: () => void get(latest, undefined, { platform: install?.wine ? "linux" : "windows" }),
    });
  const cache = cacheOf(settings.cache, config.cacheDir ?? "");
  if (cache.mode === "selected" && !isOwn(entry.id) && entry.slug) {
    const kept = isSelected(cache, entry.id);
    manage.push({
      glyph: <HardDrive size={15} aria-hidden="true" />,
      text: kept
        ? t({ message: "Stop keeping in download cache", comment: "Menu item: the download cache no longer keeps this app's newest release" })
        : t({ message: "Keep in download cache", comment: "Toggle on an app's Manage tab: the download cache keeps this app's newest release" }),
      act: () => setSettings((s) => ({ ...s, cache: withSelected(s.cache, entry, !kept) })),
    });
  }
  if (cache.mode === "installed" && install && !install.local && !isOwn(entry.id) && entry.slug)
    manage.push({
      glyph: <HardDriveDownload size={15} aria-hidden="true" />,
      text: t({ message: "Cache now", comment: "Menu item: the download cache keeps this installed app's file now" }),
      act: () => requestCache([entry.id]),
    });
  if (repo) manage.push(repo);
  if (inLibrary)
    manage.push({
      glyph: hidden ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />,
      text: hidden ? t`Show in library` : t`Hide from library`,
      act: () => setSettings({ ...settings, hidden: hidden ? settings.hidden!.filter((h) => h !== entry.id) : [...(settings.hidden ?? []), entry.id] }),
    });
  const leave: Item[] = [];
  const parentEntry = entry.packParent ?? entry;
  if (entry.packGame) {
    const subTitle = entry.packGame.title;
    const subId = entry.packGame.gameId;
    leave.push({
      glyph: <EyeOff size={15} aria-hidden="true" />,
      text: t`Hide ${subTitle} from library`,
      act: () => hidePackGame(entry.id, subId, true),
    });
  }
  if (install && !install.local && !busy)
    leave.push({
      glyph: <Trash2 size={15} aria-hidden="true" />,
      text: entry.packGame ? t`Uninstall ${parentEntry.projectName}` : t`Uninstall`,
      act: () => confirmUninstall({ entry: parentEntry }),
      kind: "danger",
    });
  if (inLibrary) {
    if (install && !install.local)
      leave.push({
        glyph: <CircleMinus size={15} aria-hidden="true" />,
        text: entry.packGame ? t`Remove ${parentEntry.projectName}…` : t`Remove from library…`,
        act: () => confirmUninstall({ entry: parentEntry, remove: true }),
        kind: "danger",
      });
    else if (!entry.packGame)
      leave.push({ glyph: <CircleMinus size={15} aria-hidden="true" />, text: t`Remove from library`, act: () => void remove(entry.id), kind: "danger" });
  } else if (install && !entry.packGame) {
    leave.push({
      glyph: <CircleMinus size={15} aria-hidden="true" />,
      text: t({ message: "Forget install", comment: "Menu item for an app installed on disk but not in the library: removes it from Quiver without deleting its files" }),
      act: () => void remove(entry.id, true),
      kind: "danger",
    });
  }

  const picked = install?.launch?.programs ?? [];
  const pick = (programs: string[]) => install && setLaunch(entry.id, { ...install.launch, programs: programs.length ? programs : undefined });
  const togglePlay = (program: string) => pick(picked.includes(program) ? picked.filter((p) => p !== program) : [...picked, program]);
  const chooseAnother = () =>
    install &&
    native.pickExecutable(install.folder, install.dir).then(
      (path) => path && !picked.includes(path) && pick([...picked, path]),
      (e) => setNotice(String(e), { stays: true }),
    );

  const playlists = collections.filter((c) => !c.follows);
  const on = (key: string) => Boolean(playlists.find((c) => c.key === key)?.apps?.includes(entry.id));
  const toggle = (key: string) => {
    const c = playlists.find((p) => p.key === key)!;
    saveCollection({ ...c, apps: on(key) ? c.apps!.filter((a) => a !== entry.id) : [...(c.apps ?? []), entry.id] });
  };
  const addNew = () => {
    if (!name.trim()) return;
    saveCollection({ key: newKey(), name: name.trim().slice(0, 60), tags: [], consoles: [], apps: [entry.id], order: collections.length });
    setName("");
  };

  // The player's tags: this app's, and those on their other apps, to tick.
  const tags = inLibrary?.overrides?.tags ?? [];
  const hasTag = (tag: string) => tags.some((x) => x.toLowerCase() === tag.toLowerCase());
  const allTags = [...tags, ...library.flatMap((i) => i.overrides?.tags ?? [])].filter((tag, i, all) => all.findIndex((x) => x.toLowerCase() === tag.toLowerCase()) === i);
  const toggleTag = (tag: string) => setTags(entry.id, hasTag(tag) ? tags.filter((x) => x.toLowerCase() !== tag.toLowerCase()) : withTag(tags, tag));
  // The catalog's tags on it, to untick: all but a console's, and those hidden on every app (Settings shows them).
  const theirTags = hideableTags(catalog[entry.id], settings.hiddenTags, consoleNames);
  const toggleTheirs = (tag: string) => setSettings((s) => ({ ...s, hiddenTags: hideOnApp(s.hiddenTags, entry.id, tag, !hiddenOnApp(s.hiddenTags, entry.id, tag)) }));
  const addTag = () => {
    const next = withTag(tags, newTag);
    if (next !== tags) setTags(entry.id, next);
    setNewTag("");
  };

  // Position the active submenu beside its trigger, clamped cleanly between the top of the window and the controller
  // hint bar, with a max-height so long playlist/tag/program lists scroll inside while keeping their footer reachable.
  useLayoutEffect(() => {
    if (!sub) return;
    const key = sub.key;
    const el = isManageChild(key) ? nestedSubMenu.current : subMenu.current;
    const panel = el?.offsetParent;
    const item = trigger(key);
    if (!el || !panel || !item) return;
    const place = () => {
      // The interface size zooms the page; the submenu's place is set in unzoomed pixels (zoom.ts).
      const [z, box, safe] = [boxZoom(), windowBox(), safeAreaInsets()];
      const p = panel.getBoundingClientRect();
      const safeTop = safe.top / z + 8;
      const safeBottom = (box.height - bottomInset()) / z - 8;
      const avail = Math.max(120, safeBottom - safeTop);
      const width = el.offsetWidth * z + 8;
      // A menu too tall for the window scrolls, which would cut off what's beside it: under its item there too.
      const scrolling = getComputedStyle(panel).overflowY === "auto";
      const side = scrolling ? "below" : box.width - safe.right - p.right >= width ? "right" : p.left - safe.left >= width ? "left" : "below";
      if (side === "below") {
        setPlaces((p0) => (p0[key]?.side === "below" ? p0 : { ...p0, [key]: { side: "below", top: 0 } }));
        return;
      }
      // Natural content height, accounting for any inner scrollable list currently constrained by an earlier maxHeight.
      const scroller = el.querySelector<HTMLElement>(".game-submenu-list");
      const inner = scroller ?? el;
      const naturalH = el.offsetHeight + Math.max(0, inner.scrollHeight - inner.clientHeight);
      const h = Math.min(naturalH, avail);
      const boxOfItem = item.getBoundingClientRect();
      const ideal = (boxOfItem.top - p.top) / z - 7;
      const minTop = safeTop - p.top / z;
      const maxTop = safeBottom - p.top / z - h;
      const top = Math.max(minTop, Math.min(ideal, maxTop));
      const maxHeight = Math.max(120, safeBottom - (p.top / z + top));
      const scrolls = naturalH > avail;
      setPlaces((p0) => {
        const prev = p0[key];
        if (prev && prev.side === side && Math.abs(prev.top - top) < 1 && Math.abs((prev.maxHeight ?? 0) - maxHeight) < 1 && prev.scrolls === scrolls) return p0;
        return { ...p0, [key]: { side, top, maxHeight, scrolls } };
      });
    };
    place();
    const sized = typeof ResizeObserver !== "undefined" ? new ResizeObserver(place) : undefined;
    sized?.observe(panel);
    return () => sized?.disconnect();
  }, [sub?.key, playlists.length, allTags.length, theirTags.length, found, picked.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Once a keyboard/controller-opened submenu is positioned and visible, move focus to its first item.
  useLayoutEffect(() => {
    if (!sub?.focus || (!inCard && !places[sub.key])) return;
    const el = isManageChild(sub.key) ? nestedSubMenu.current : subMenu.current;
    const items = el?.querySelectorAll<HTMLElement>("[data-item]:not(:disabled)");
    // In a card, a submenu takes the menu's place, under a row that goes back.
    const first = inCard ? items?.[1] : items?.[0];
    if (first) {
      first.focus();
      first.scrollIntoView?.({ block: "nearest" });
      haloMoved();
    }
    setSub({ ...sub, focus: false });
  }, [sub, places]); // eslint-disable-line react-hooks/exhaustive-deps

  // In a card, the item a submenu opened from comes back as the submenu goes, and takes the focus then.
  const wasIn = useRef<Sub["key"]>(undefined);
  useLayoutEffect(() => {
    const from = wasIn.current;
    wasIn.current = sub?.key;
    if (inCard && from && from !== sub?.key) trigger(from)?.focus();
  }, [sub?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // The mouse opens a submenu by moving onto its item, and moving onto another item of the menu closes it, at once.
  // Only while the pointer heads for the open submenu does that wait, as it crosses other items on its way into it; resting there a moment then switches.
  // Only a moving pointer counts: a menu opening under one that's resting (a right-click, a key, a long press) opens no submenu by itself, so Escape closes the menu.
  const hover = (key?: Sub["key"]) => (e: PointerEv) => {
    if (inCard || e.pointerType !== "mouse") return;
    clearTimeout(pending.current);
    const next = () => setSub((s) => (key ? (s?.key === key ? s : { key, by: "hover" }) : null));
    if (sub && sub.key !== key && heading(e.clientX, e.clientY)) pending.current = setTimeout(next, AIM_RESTS);
    else next();
  };
  // Where the pointer was a few moves ago, to tell which way it's going.
  const trail = useRef<[number, number][]>([]);
  const track = (e: PointerEv) => {
    if (e.pointerType !== "mouse") return;
    trail.current = [...trail.current.slice(-(AIM_TRAIL - 1)), [e.clientX, e.clientY]];
  };
  // Heading for the open submenu: inside the triangle from where the pointer was to the submenu's near edge (a little taller than it, for a hand that isn't steady).
  const heading = (x: number, y: number) => {
    const el = isManageChild(sub?.key) ? nestedSubMenu.current : subMenu.current;
    const place = sub && places[sub.key];
    const from = trail.current[0];
    if (!el || !from || !place || place.side === "below" || (from[0] === x && from[1] === y)) return false;
    const r = el.getBoundingClientRect();
    const edge = place.side === "right" ? r.left : r.right;
    const a: [number, number] = [edge, r.top - AIM_SLACK];
    const b: [number, number] = [edge, r.bottom + AIM_SLACK];
    const side = (p: [number, number], q: [number, number]) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
    const [d1, d2, d3] = [side(from, a), side(a, b), side(b, from)];
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  const choose = (act: () => void) => () => (close(), act());
  const itemClass = inCard
    ? "flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] whitespace-nowrap text-white focus:outline-0 disabled:text-white/45 enabled:hover:bg-white/14 enabled:focus-visible:bg-white/14"
    : MENU_ITEM;
  const hrClass = inCard ? "mx-1 my-1 border-0 border-t border-white/15" : MENU_HR;
  const item = ({ text, act, kind, disabled, note, sub: open, glyph }: Item, inSub: boolean | Sub["key"] = false): ReactNode =>
    open ? (
      <Fragment key={text}>{opens(open, text, glyph)}</Fragment>
    ) : (
      <Fragment key={text}>
        <button
          type="button"
          role="menuitem"
          data-item
          className={`${kind ? `${kind} text-danger ` : ""}${itemClass}`}
          disabled={disabled}
          onClick={choose(act)}
          onPointerMove={inSub === true ? undefined : hover(inSub === false ? undefined : inSub)}
        >
          {glyph}
          <span className="truncate">{text}</span>
        </button>
        {note && <p className={MENU_NOTE}>{note}</p>}
      </Fragment>
    );
  const opens = (key: Sub["key"], text: string, glyph?: ReactNode) => (
    <button
      type="button"
      role="menuitem"
      data-item
      data-sub={key}
      className={itemClass}
      aria-haspopup="menu"
      aria-expanded={showing(key)}
      onClick={(e) => {
        if (sub?.key === key && sub.by === "click") setSub(isManageChild(key) ? { key: "manage", by: "click" } : null);
        else if (key === "manage" && isManageChild(sub?.key)) setSub({ key: "manage", by: "click" });
        else setSub({ key, by: "click", focus: inCard || e.detail === 0 });
      }}
      onPointerMove={hover(key)}
    >
      {glyph}
      <span className="truncate">{text}</span>
      <ChevronRight size={14} className={`game-menu-arrow ml-auto shrink-0 ${inCard ? "text-white/60" : "text-muted"}`} aria-hidden="true" />
    </button>
  );
  const submenu = (key: Sub["key"], label: string, children: ReactNode, className = "", scrollable = false) => {
    if (inCard) {
      if (sub?.key !== key) return null;
      return (
        <div ref={isManageChild(key) ? nestedSubMenu : subMenu} className={`game-submenu in-card flex flex-col ${className}`} role="menu" aria-label={label}>
          <button
            type="button"
            role="menuitem"
            data-item
            className="mb-1 flex items-center gap-1.5 rounded-lg border-b border-white/15 px-2 py-1.5 text-left text-xs font-semibold text-white/80 hover:bg-white/14 hover:text-white"
            onClick={() => setSub(isManageChild(key) ? { key: "manage", by: "click" } : null)}
          >
            <ChevronLeft size={14} aria-hidden="true" />
            <span>{label}</span>
          </button>
          {children}
        </div>
      );
    }
    const here = places[key];
    const side = here?.side ?? "right";
    const isNested = isManageChild(key);
    const subClass =
      side === "below"
        ? `game-submenu below ${className} static flex min-w-0 flex-col border-0 bg-transparent p-0 shadow-none ${isNested ? "z-[2] pl-6" : "z-[1] pl-3"}`
        : `game-submenu ${side} ${className} absolute flex min-w-[190px] flex-col rounded-lg border border-line-strong bg-panel p-1.5 shadow-[0_12px_30px_var(--shadow)] ${scrollable ? "overflow-hidden" : ""} ${isNested ? "z-[2]" : "z-[1]"} ${side === "left" ? "right-[calc(100%-2px)]" : "left-[calc(100%-2px)]"}`;
    return (
      showing(key) && (
        <div
          ref={isNested ? nestedSubMenu : subMenu}
          className={subClass}
          role="menu"
          aria-label={label}
          style={here ? (here.side === "below" ? undefined : { top: here.top, ...(scrollable && here.maxHeight ? { maxHeight: here.maxHeight } : here.scrolls ? { maxHeight: here.maxHeight, overflowY: "auto" } : {}) }) : { visibility: "hidden" }}
          onPointerEnter={() => clearTimeout(pending.current)}
        >
          {children}
        </div>
      )
    );
  };
  // A submenu of Manage, so its choices sit beside the item that opened them and Manage stays visible behind them.
  const steamChoices = submenu(
    "steam",
    t`Add to Steam`,
    <>
      {item({ glyph: <Rocket size={15} aria-hidden="true" />, text: t`Launch through Quiver`, act: () => void shortcut((r) => native.addToSteam(r)) }, true)}
      {item({ glyph: <Zap size={15} aria-hidden="true" />, text: t`Bypass Quiver (no cloud saves)`, act: () => void shortcut((r) => native.addToSteam(r, true)) }, true)}
    </>,
    "steam",
  );

  // Up and down go through the items in the list the focus is in, round again at the end; right goes into a submenu, left back out.
  const keys = (e: KeyEvent<HTMLDivElement>) => {
    const from = e.target as HTMLElement;
    const list = from.closest<HTMLElement>(".game-submenu, .game-menu");
    if (!list) return;
    const items = [...list.querySelectorAll<HTMLElement>("[data-item]:not(:disabled)")].filter((el) => el.closest(".game-submenu, .game-menu") === list);
    const inSub = list.classList.contains("game-submenu");
    const typing = from instanceof HTMLInputElement;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!items.length) return;
      const i = items.indexOf(from);
      const nextIdx = i < 0 ? (e.key === "ArrowDown" ? 0 : items.length - 1) : Math.max(0, Math.min(items.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
      const next = items[nextIdx];
      if (next && next !== from) {
        next.focus();
        next.scrollIntoView?.({ block: "nearest" });
        haloMoved();
      }
      if (!inSub) setSub(null);
      else if (isManageChild(sub?.key) && list === subMenu.current) setSub({ key: "manage", by: "click" });
    } else if (e.key === "ArrowRight" && !typing && from.dataset.sub) {
      e.preventDefault();
      setSub({ key: from.dataset.sub as Sub["key"], by: "click", focus: true });
    } else if (e.key === "ArrowLeft" && inSub && !(typing && e.isTrusted && (from.selectionStart || from.selectionEnd))) {
      // In the new playlist's field, the keyboard's Left moves through the words till it's at their start; a controller's
      // has no caret to move, and with no playlists, nowhere else to go.
      e.preventDefault();
      escape.current?.();
    }
  };

  const inCardSub = inCard && sub !== null;
  const programsPanel = submenu(
    "programs",
    t`Choose executable`,
    <>
      <div className={SUBMENU_SCROLL} onScroll={haloMoved}>
        {found === null ? (
          <button type="button" role="menuitem" data-item className={itemClass} disabled>
            <Trans>Looking for programs…</Trans>
          </button>
        ) : (
          [...found, ...picked.filter((p) => !found.includes(p))].map((p) => (
            <button key={p} type="button" role="menuitemcheckbox" data-item className={itemClass} aria-checked={picked.includes(p)} title={p} onClick={() => togglePlay(p)}>
              <span className={MENU_CHECK}>{picked.includes(p) && <Check size={14} />}</span>
              {fileName(p)}
              {p !== fileName(p) && <span className="game-menu-path min-w-0 max-w-[180px] overflow-hidden text-ellipsis text-xs text-muted">{p.slice(0, -fileName(p).length - 1)}</span>}
            </button>
          ))
        )}
        {found?.length === 0 && picked.length === 0 && (
          <p className={MENU_NOTE}>
            <Trans>No programs found in its folder.</Trans>
          </p>
        )}
      </div>
      <div className={SUBMENU_FOOT}>
        <hr className={hrClass} />
        {item({ glyph: <FileSearch size={15} aria-hidden="true" />, text: t`Choose another…`, act: () => void chooseAnother() }, true)}
        {picked.length > 0 && item({ text: t`Let Quiver choose`, act: () => pick([]) }, true)}
      </div>
    </>,
    "",
    true,
  );
  const managePanel = submenu(
    "manage",
    t({ message: "Manage", comment: "Menu item opening an app's folder, shortcuts and uninstalling" }),
    <>
      {manage.map((i) => (
        <Fragment key={i.text}>
          {item(i, "manage")}
          {!inCard && i.sub === "steam" && steamChoices}
          {!inCard && i.sub === "programs" && programsPanel}
        </Fragment>
      ))}
      {manage.length > 0 && leave.length > 0 && <hr className={hrClass} />}
      {leave.map((i) => item(i, "manage"))}
      {(inLibrary || install) && (
        <>
          <hr className={hrClass} />
          {item({ glyph: <Settings2 size={15} aria-hidden="true" />, text: t({ message: "All options…", comment: "Menu item, last under Manage: opens the app's page at its Manage tab" }), act: () => (askManage(entry.id), onOpen()) }, "manage")}
        </>
      )}
    </>,
  );
  const addPanel = submenu(
    "add",
    t({ message: "Add to playlist", comment: "Menu item opening the playlists to add an app to" }),
    <>
      {playlists.length > 0 && (
        <div className={SUBMENU_SCROLL} onScroll={haloMoved}>
          {playlists.map((c) => (
            <button key={c.key} type="button" role="menuitemcheckbox" data-item className={itemClass} aria-checked={on(c.key)} onClick={() => toggle(c.key)}>
              <span className={MENU_CHECK}>{on(c.key) && <Check size={14} />}</span>
              {c.name}
            </button>
          ))}
        </div>
      )}
      <div className={`${SUBMENU_FOOT} ${playlists.length > 0 ? "mt-1 border-t border-line pt-1" : ""}`}>
        <input
          data-item
          className={MENU_NEW}
          aria-label={t`New playlist`}
          placeholder={t`+ New playlist…`}
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addNew())}
        />
      </div>
    </>,
    "",
    true,
  );
  const tagsPanel =
    inLibrary &&
    submenu(
      "tags",
      t({ message: "Tags", comment: "Menu item opening the player's tags for an app" }),
      <>
        {(allTags.length > 0 || theirTags.length > 0) && (
          <div className={SUBMENU_SCROLL} onScroll={haloMoved}>
            {allTags.map((tag) => (
              <button key={tag} type="button" role="menuitemcheckbox" data-item className={itemClass} aria-checked={hasTag(tag)} onClick={() => toggleTag(tag)}>
                <span className={MENU_CHECK}>{hasTag(tag) && <Check size={14} />}</span>
                {tag}
              </button>
            ))}
            {theirTags.length > 0 && (
              <>
                <div className={MENU_HEADING}>
                  <Trans comment="Heading in an app's Tags menu, over the tags the catalog gave it">From the catalog</Trans>
                </div>
                {theirTags.map((tag) => (
                  <button key={tag} type="button" role="menuitemcheckbox" data-item className={itemClass} aria-checked={!hiddenOnApp(settings.hiddenTags, entry.id, tag)} onClick={() => toggleTheirs(tag)}>
                    <span className={MENU_CHECK}>{!hiddenOnApp(settings.hiddenTags, entry.id, tag) && <Check size={14} />}</span>
                    {tagLabel(tag)}
                  </button>
                ))}
              </>
            )}
          </div>
        )}
        <div className={`${SUBMENU_FOOT} ${allTags.length > 0 || theirTags.length > 0 ? "mt-1 border-t border-line pt-1" : ""}`}>
          <input
            data-item
            className={MENU_NEW}
            aria-label={t`Add a tag`}
            placeholder={t`+ New tag…`}
            maxLength={50}
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addTag())}
          />
          {(allTags.length > 0 || theirTags.length > 0) && (
            <>
              <hr className={hrClass} />
              {item({ glyph: <Tags size={15} aria-hidden="true" />, text: t({ message: "Manage tags…", comment: "Menu item: rename or delete the player's tags, in Settings" }), act: manageTags }, true)}
            </>
          )}
        </div>
      </>,
      "",
      true,
    );

  if (inCardSub) {
    return (
      <div ref={root} className="game-menu flex flex-col" data-arrows="" onKeyDown={keys}>
        {sub.key === "manage" && managePanel}
        {sub.key === "steam" && steamChoices}
        {sub.key === "programs" && programsPanel}
        {sub.key === "add" && addPanel}
        {sub.key === "tags" && tagsPanel}
      </div>
    );
  }

  return (
    <div ref={root} className="game-menu flex flex-col" data-arrows="" onKeyDown={keys} onPointerMoveCapture={track}>
      {!inCard && main && <MainItem main={main} onClick={choose(main.act)} onPointerMove={hover()} />}
      {top.map((i) => item(i))}
      {top.length > 0 && <hr className={hrClass} />}
      {!inCard && item({ glyph: <Info size={15} aria-hidden="true" />, text: t`App page`, act: onOpen })}
      {!inCard && openFolder && item(openFolder)}
      {opens("manage", t({ message: "Manage", comment: "Menu item opening an app's folder, shortcuts and uninstalling" }), <Folder size={15} aria-hidden="true" />)}
      {!inCard && managePanel}
      {inLibrary && (
        <>
          <hr className={hrClass} />
          {opens("add", t({ message: "Add to playlist", comment: "Menu item opening the playlists to add an app to" }), <ListPlus size={15} aria-hidden="true" />)}
          {!inCard && addPanel}
          {opens("tags", t({ message: "Tags", comment: "Menu item opening the player's tags for an app" }), <Tag size={15} aria-hidden="true" />)}
          {!inCard && tagsPanel}
          {tickToggle && item({ glyph: <SquareCheck size={15} aria-hidden="true" />, text: ticked ? t({ message: "Unselect", comment: "Menu item: takes an app out of the apps selected in the library" }) : t({ message: "Select", comment: "Menu item: selects an app in the library, to change several at once" }), act: () => tickToggle([entry.id]) })}
        </>
      )}
    </div>
  );
}
