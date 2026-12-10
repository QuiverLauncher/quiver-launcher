/**
 * An app's menu, laid out like Steam's library menu: its main action (Play,
 * Get, Try again) first, its update, then "Play with" (which of its programs
 * Play starts), "Add to playlist", "Tags" and "Manage" (its
 * folder, shortcuts, hiding and uninstalling) to the side, and its page.
 * A library card has it behind its ⋯ button; a card or a sidebar row opens it
 * on a right-click, a long press on a touch screen, the Menu key or Shift+F10,
 * or a controller's Options button. A Browse card opens its own, smaller one
 * the same ways.
 */
import { holdOpens } from "./card-touch";
import { createPortal } from "react-dom";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as KeyEvent, type PointerEvent as PointerEv, type PointerEventHandler, type ReactNode } from "react";
import { AppWindow, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, SlidersHorizontal, Clock, CloudDownload, Download, ExternalLink, Folder, FolderOpen, History, Info, ListPlus, Loader, MoreHorizontal, Play, Plus, RotateCw, SkipForward, SquareCheck, Tag, X, MoveHorizontal, SquareMenu, Pencil, FolderPen, FilePlus, FolderInput, FolderDown, Monitor, Gamepad2, Search, RefreshCw, HardDrive, HardDriveDownload, Eye, EyeOff, Trash2, CircleMinus, Settings2, Rocket, Zap, FileSearch, Sparkles, Tags } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { Entry } from "@quiverlauncher/api";
import { canGet, earlyGetOffer, earlyOffer, filesAddable, hasUpdate, locatable, movable, pulledVerified, renamable, updateFor, useJob, useLauncher } from "./store";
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
import { boxZoom, windowBox, zoom } from "./zoom";
import { useTickToggle, useTicked } from "./library-ticking";
import { CUSTOMISE_CARDS } from "./library-view";

/** How long a finger stays down before it's a long press, in ms. */
const LONG_PRESS = 500;

/** At the top of a library card, opening below its ⋯ button; the card around it opens it too. `heading` and `pad`, as GameMenu's. */
export function CardMenu({ entry, onOpen, heading, pad }: { entry: Entry; onOpen: () => void; heading?: string; pad?: boolean }) {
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
  entry: Entry;
  onOpen: () => void;
  target: () => Element | null;
  bare?: boolean;
  where: "card" | "sidebar";
  heading?: string;
  pad?: boolean;
}) {
  // In the Simple layout, a card's menu opens in the card itself, in place of its menu over it.
  // Over its picture, in its buttons' layer: drawn at their size, not grown with the card.
  const [inCard, setInCard] = useState<Element | null>(null);
  const instead = useRef<(() => boolean) | null>(null);
  instead.current = () => {
    const card = where === "card" ? target() : null;
    if (!card?.closest(".bottom-row")) return false;
    setInCard(card);
    return true;
  };
  const opener = useMenuOpener(target, where, pad, instead);
  const escape = useRef<(() => boolean) | null>(null);
  const name = entry.projectName;
  return (
    <>
    {inCard && createPortal(<InCardMenu entry={entry} onOpen={onOpen} label={t({ message: `${name} menu`, comment: "An app's menu, named for the app" })} close={() => setInCard(null)} />, inCard.querySelector(".tile-overlay") ?? inCard)}
    {/* Its ⋯ button too, in the Simple layout: the menu in the card. */}
    <span
      style={{ display: "contents" }}
      onClickCapture={(e) => {
        const button = (e.target as Element).closest(".menu-button");
        if (!button || !e.currentTarget.contains(button) || !instead.current?.()) return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
    <Popover label={t({ message: `${name} menu`, comment: "An app's menu, named for the app" })} icon={<MoreHorizontal size={16} />} bare={bare} role="menu" opener={opener} escape={escape} align="end" panel="card-menu-panel">
      {(close) => (
        <>
          {heading && <div className="game-menu-heading">{heading}</div>}
          <MenuItems entry={entry} onOpen={onOpen} close={close} escape={escape} card={where === "card"} />
        </>
      )}
    </Popover>
    </span>
    </>
  );
}

/**
 * An app's menu in its Simple layout card: its items one after another, fading in down it, less what the card has on
 * it already (its main action, App page, Open folder); a submenu in its place, from the left. Focus goes into it; Back
 * and Escape step out of a submenu, then close it; so does a press outside it.
 */
function InCardMenu({ entry, onOpen, label, close }: { entry: Entry; onOpen: () => void; label: string; close: () => void }) {
  const escape = useRef<(() => boolean) | null>(null);
  return <InCardPanel label={label} close={close} escape={escape}>{(done) => <MenuItems entry={entry} onOpen={onOpen} close={done} escape={escape} card inCard />}</InCardPanel>;
}

/**
 * What a Simple layout card opens in itself (its menu, its ways to play): over its picture, frosted, focus going into
 * it; Back and Escape (after `escape`, a submenu's) and a press outside it close it. No scrollbar: a short button at
 * the top and the foot, each there while the list goes on that way. `children` gets what closes it.
 */
export function InCardPanel({ label, close, escape, className = "", children }: { label: string; close: () => void; escape?: { current: (() => boolean) | null }; className?: string; children: (done: () => void) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  // What had the focus (the card), to have it again once it closes.
  const back = useRef(document.activeElement as HTMLElement | null);
  const done = () => {
    close();
    back.current?.focus({ preventScroll: true });
  };
  const list = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ up: false, down: false });
  const measure = () => {
    const el = list.current;
    if (el) setRoom({ up: el.scrollTop > 1, down: el.scrollTop + el.clientHeight < el.scrollHeight - 1 });
  };
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    if (el.firstElementChild) seen.observe(el.firstElementChild);
    return () => seen.disconnect();
  }, []);
  const scrollBy = (way: number) => list.current?.scrollBy({ top: way * list.current.clientHeight * 0.6, behavior: "smooth" });
  // The pointer on an arrow: the list glides that way while it stays there, as a row's arrows slide it.
  const gliding = useRef(0);
  const glide = (way: number) => {
    cancelAnimationFrame(gliding.current);
    let last = performance.now();
    const frame = (now: number) => {
      const el = list.current;
      if (!el) return;
      el.scrollTop += way * Math.min(50, now - last) * 0.35;
      last = now;
      gliding.current = requestAnimationFrame(frame);
    };
    gliding.current = requestAnimationFrame(frame);
  };
  const stopGlide = () => cancelAnimationFrame(gliding.current);
  useEffect(() => stopGlide, []);
  // The focus moving down it (a controller, the keys): kept two rows from its foot, and its top, scrolling as it nears them.
  const keepInView = (e: { target: EventTarget }) => {
    const el = list.current;
    const item = e.target as HTMLElement;
    if (!el || !(item instanceof HTMLElement) || item === el) return;
    const zoom = el.getBoundingClientRect().height / el.offsetHeight || 1;
    const box = el.getBoundingClientRect();
    const r = item.getBoundingClientRect();
    const ahead = (r.height / zoom) * 2;
    const below = (r.bottom - box.bottom) / zoom + ahead;
    const above = (box.top - r.top) / zoom + ahead;
    if (below > 0) el.scrollBy({ top: below, behavior: "smooth" });
    else if (above > 0) el.scrollBy({ top: -above, behavior: "smooth" });
  };
  // The wheel scrolls the list, not the row of cards under it.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => e.stopPropagation();
    el.addEventListener("wheel", wheel);
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>("[data-item]:not(:disabled, .game-menu-back), button:not(:disabled, .game-menu-back)")?.focus({ preventScroll: true });
    // Not a press in another one opened from this (a way to play's menu, over its list).
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && !(e.target as Element).closest?.(".card-inmenu") && close();
    window.addEventListener("pointerdown", outside, true);
    // The card's buttons' layer shown while it's open (a controller's moves fade it, app.css), those buttons hidden under it.
    const layer = box.current?.closest(".tile-overlay");
    layer?.setAttribute("data-inmenu", "");
    // The mouse off the card: it fades out, and the card is as it was.
    const card = box.current?.closest("article");
    const away = (e: PointerEvent) => e.pointerType === "mouse" && setLeaving(true);
    card?.addEventListener("pointerleave", away);
    // Back (a controller's B, Escape) with the focus somewhere else: closes it all the same.
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || box.current?.contains(document.activeElement) || document.activeElement?.closest(".card-inmenu")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    };
    window.addEventListener("keydown", key, true);
    return () => {
      layer?.removeAttribute("data-inmenu");
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", outside, true);
      card?.removeEventListener("pointerleave", away);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [leaving, setLeaving] = useState(false);
  return (
    <div
      ref={box}
      className={`card-inmenu ${className}`}
      data-leaving={leaving || undefined}
      onAnimationEnd={(e) => leaving && e.target === e.currentTarget && close()}
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          if (!escape?.current?.()) done();
        }
        // Not the row's, under it: its own.
        else if (e.key.startsWith("Arrow")) e.stopPropagation();
      }}
      // Not the card's own click (playing it, opening its page).
      onClick={(e) => e.stopPropagation()}
    >
      <button type="button" className="card-inmenu-scroll" tabIndex={-1} aria-hidden="true" data-off={!room.up || undefined} onClick={() => scrollBy(-1)} onPointerEnter={(e) => e.pointerType === "mouse" && glide(-1)} onPointerLeave={stopGlide}>
        <ChevronUp size={16} />
      </button>
      <div ref={list} className="card-inmenu-list" onScroll={measure} onFocus={keepInView}>
        {children(done)}
      </div>
      <button type="button" className="card-inmenu-scroll" tabIndex={-1} aria-hidden="true" data-off={!room.down || undefined} onClick={() => scrollBy(1)} onPointerEnter={(e) => e.pointerType === "mouse" && glide(1)} onPointerLeave={stopGlide}>
        <ChevronDown size={16} />
      </button>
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
  const opener = useMenuOpener(() => anchor.current?.closest("article") ?? null, "browse");
  const name = entry.projectName;
  return (
    <span ref={anchor} hidden>
      <Popover label={t({ message: `${name} menu`, comment: "An app's menu, named for the app" })} icon={null} bare role="menu" opener={opener} panel="card-menu-panel">
        {(close) => <BrowseMenuItems entry={entry} onOpen={onOpen} close={close} onReadme={onReadme} onFeedback={onFeedback} />}
      </Popover>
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
    <button key={text} type="button" role="menuitem" data-item disabled={disabled} onClick={() => (close(), act())}>
      {text}
    </button>
  );
  return (
    <div className="game-menu" data-arrows="" onKeyDown={menuArrows}>
      {main && <MainItem main={main} onClick={() => (close(), main.act())} />}
      {top.map((i) => item(i.text, i.act))}
      {source === undefined
        ? item(t`View repository`, () => {}, true)
        : source && item(t`View on ${providerName(source.provider, source.host)}`, () => void native.openUrl(source.url))}
      {item(t`Read the README`, onReadme)}
      <hr />
      {item(t`Share feedback…`, onFeedback)}
      <hr />
      {item(hidden ? t`Show in Discover` : t`Hide from Discover`, toggle)}
      {tickToggle && item(ticked ? t({ message: "Unselect", comment: "Menu item: takes an app out of the apps selected in the library" }) : t({ message: "Select", comment: "Menu item: selects an app in the library, to change several at once" }), () => tickToggle([entry.id]))}
    </div>
  );
}

/** In a menu with no submenus: up and down go through its items, round again at the end. */
export function menuArrows(e: KeyEvent<HTMLDivElement>) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  e.preventDefault();
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(":scope > [data-item]:not(:disabled)")];
  const i = items.indexOf(e.target as HTMLElement);
  items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
}

/**
 * Opens a menu over `target` (a card, a sidebar row) on a right-click, a long
 * press, the Menu key or Shift+F10, or a controller's Options button; set as
 * the menu's `opener`; a controller's Options button only with `pad`.
 */
function useMenuOpener(target: () => Element | null, where: "card" | "sidebar" | "browse", pad = true, instead?: { current: (() => boolean) | null }) {
  const opener = useRef<((x: number, y: number) => void) | null>(null);
  useEffect(() => {
    const card = target();
    if (!card) return;
    // Where a controller's Options button looks for a menu (spatial.ts).
    if (pad) card.setAttribute("data-menu", "");
    let pressed = false;
    const open = (x: number, y: number, how: string) => {
      if (!instead?.current?.()) opener.current?.(x, y);
      track("card_menu_opened", { how, where });
    };
    // A point on the screen, as a right-click's is (zoom.ts).
    const at = (el: Element) => {
      const r = el.getBoundingClientRect();
      const s = zoom() / boxZoom();
      return [(r.left + 12) * s, (r.top + 12) * s] as const;
    };
    const contextmenu = (e: Event) => {
      const m = e as MouseEvent;
      m.preventDefault();
      // The keyboard's Menu key fires it at the focused control, not the pointer.
      if (m.button === 0 && m.clientX === 0 && m.clientY === 0) return open(...at(card), "key");
      // Some systems follow a right-click with a click: it doesn't open the app too.
      pressed = true;
      open(m.clientX, m.clientY, "right-click");
    };
    const keydown = (e: Event) => {
      const k = e as KeyboardEvent;
      if (k.key === "ContextMenu" || (k.key === "F10" && k.shiftKey)) {
        k.preventDefault();
        open(...at(document.activeElement && card.contains(document.activeElement) ? document.activeElement : card), "key");
      }
    };
    // A long press opens the menu; the tap that ends it neither opens the app nor, as a click outside, closes the menu.
    // Until the next press, `pressed` holds back that tap.
    let timer: ReturnType<typeof setTimeout> | undefined;
    let start: [number, number] | null = null;
    const anew = () => (pressed = false);
    const swallow = (e: MouseEvent) => pressed && e.stopPropagation();
    const down = (e: Event) => {
      const p = e as PointerEvent;
      if (p.pointerType !== "touch" || !holdOpens(card)) return;
      start = [p.clientX, p.clientY];
      clearTimeout(timer);
      timer = setTimeout(() => {
        pressed = true;
        open(start![0], start![1], "long-press");
      }, LONG_PRESS);
    };
    const move = (e: Event) => {
      const p = e as PointerEvent;
      if (start && Math.hypot(p.clientX - start[0], p.clientY - start[1]) > 10) clearTimeout(timer);
    };
    const up = () => clearTimeout(timer);
    const click = (e: Event) => {
      if (!pressed) return;
      pressed = false;
      e.preventDefault();
      e.stopPropagation();
    };
    card.addEventListener("contextmenu", contextmenu);
    card.addEventListener("keydown", keydown);
    card.addEventListener("pointerdown", down);
    card.addEventListener("pointermove", move);
    card.addEventListener("pointerup", up);
    card.addEventListener("pointercancel", up);
    card.addEventListener("click", click, true);
    window.addEventListener("pointerdown", anew, true);
    window.addEventListener("mousedown", swallow, true);
    return () => {
      window.removeEventListener("pointerdown", anew, true);
      window.removeEventListener("mousedown", swallow, true);
      clearTimeout(timer);
      if (pad) card.removeAttribute("data-menu");
      card.removeEventListener("contextmenu", contextmenu);
      card.removeEventListener("keydown", keydown);
      card.removeEventListener("pointerdown", down);
      card.removeEventListener("pointermove", move);
      card.removeEventListener("pointerup", up);
      card.removeEventListener("pointercancel", up);
      card.removeEventListener("click", click, true);
    };
  }, []);
  return opener;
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
type Sub = { key: "programs" | "add" | "tags" | "manage" | "steam" | "more"; by: "hover" | "click"; focus?: boolean };
type Place = { side: "right" | "left" | "below"; top: number };

/** A program's file name, without the folders it's in. */
export const fileName = (path: string) => path.split(/[/\\]/).pop() || path;

/** An app's main action, as its page has it, and what goes with it at the top of its menus. */
function useMainItems(entry: Entry, onOpen: () => void): { main?: Item; top: Item[] } {
  const { config, library, installs, catalog, settings, get, play, cancel, dismiss, declineUpdate, addToLibrary } = useLauncher();
  const install = installs[entry.id];
  const ownLauncher = useOwnLauncher(entry.slug, install);
  const job = useJob(entry.id);
  const failed = job && "error" in job;
  const busy = job && !failed;
  const latest = catalog[entry.id] ?? entry;
  const percent = busy && job.total ? Math.round((job.received / job.total) * 100) : null;
  const main: Item | undefined = failed
    ? // A local app has nothing to download: Try again plays it again.
      { glyph: <RotateCw size={15} aria-hidden="true" />, text: t`Try again`, act: () => (install?.local ? (dismiss(entry.id), void play(entry.id)) : void get(entry)) }
    : busy
      ? { glyph: <Loader size={15} aria-hidden="true" />, text: job.phase === "installing" ? t`Installing…` : job.phase === "waiting" ? t`Waiting to download…` : percent === null ? t`Downloading…` : t`Downloading ${percent}%`, act: () => {}, disabled: true }
      : install
        ? { text: t({ message: "Play", comment: "Menu item that starts an installed app" }), act: () => void play(entry.id), icon: "play" }
        : canGet(entry, config.os)
          ? // As its button: Add puts it in the library without downloading it, then Install takes its place.
            !library.some((i) => i.id === entry.id)
            ? { text: t({ message: "Add", comment: "Menu item that adds an app to the library without installing it" }), act: () => addToLibrary(entry), icon: "add" }
            : // Its verified release was withdrawn: the app's page has its versions.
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
    <button type="button" role="menuitem" data-item className="game-menu-main" disabled={main.disabled} onClick={onClick} onPointerMove={onPointerMove}>
      {main.icon === "play" && <Play size={15} aria-hidden="true" />}
      {main.icon === "get" && <Download size={15} aria-hidden="true" />}
      {main.icon === "add" && <Plus size={15} aria-hidden="true" />}
      {!main.icon && main.glyph}
      {main.text}
    </button>
  );
}

/** The menu's items, made anew each time it opens. */
/** A card's menu asks for Settings → Navigation at Mouse and rows (its Scroll behavior; App.tsx opens it). */
export const SCROLL_SETTINGS = "quiver-scroll-settings";

/** `card`: a library card's, ending with Customise cards. `inCard`: in the card itself (InCardMenu), each submenu in the menu's place. */
function MenuItems({ entry, onOpen, close, escape, card, inCard }: { entry: Entry; onOpen: () => void; close: () => void; escape: { current: (() => boolean) | null }; card?: boolean; inCard?: boolean }) {
  const { config, installs, jobs, catalog, collections, library, settings, setSettings, get, play, reinstall, cancel, dismiss, confirmUninstall, askRename, askName, askManage, askAddFiles, changeVersion, locateInstall, remove, saveCollection, setNotice, setLaunch, setTags, askPlace, appMoves, consoleNames } = useLauncher();
  const [sub, setSub] = useState<Sub | null>(null);
  // In the card: once into a submenu, its items come back from the right, not down it as when it opened.
  const went = useRef(false);
  if (inCard && sub) went.current = true;
  // More, unfolded: everything past the main items.
  const [more, setMore] = useState(false);
  // Where each submenu sits: beside its menu, or under its item where neither side has room (a phone). Kept for each one so Manage stays put behind Add to Steam.
  const [places, setPlaces] = useState<Partial<Record<Sub["key"], Place>>>({});
  const [name, setName] = useState("");
  const [newTag, setNewTag] = useState("");
  // The programs in the app's folder, looked for as Play with opens.
  const [found, setFound] = useState<string[] | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const subMenu = useRef<HTMLDivElement>(null);
  const steamSubMenu = useRef<HTMLDivElement>(null);
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(pending.current), []);
  const trigger = (key: Sub["key"]) => root.current?.querySelector<HTMLElement>(`[data-sub="${key}"]`);
  // Manage stays open behind its Add to Steam submenu, so its item stays lit and Back steps into it, not out of the menu.
  // What a submenu is in: Add to Steam in Manage, and in the card, More's in More.
  const parentOf = (key?: Sub["key"]): Sub["key"] | undefined => (key === "steam" ? "manage" : inCard && (key === "programs" || key === "add" || key === "tags") ? "more" : undefined);
  const showing = (key: Sub["key"]) => sub?.key === key || parentOf(sub?.key) === key;
  // Escape and Back close an open submenu first, its item keeping focus.
  escape.current = () => {
    if (!sub) return false;
    const key = sub.key;
    // In the card, its item shows again only once the submenu's gone.
    if (inCard) requestAnimationFrame(() => trigger(key)?.focus({ preventScroll: true }));
    else trigger(sub.key)?.focus();
    // Back out of Add to Steam into Manage, rather than shutting the menu.
    const up = parentOf(sub.key);
    setSub(up ? { key: up, by: "click" } : null);
    return true;
  };
  useLayoutEffect(() => {
    if (!sub) return;
    const el = sub.key === "steam" ? steamSubMenu.current : subMenu.current;
    const panel = el?.offsetParent;
    const item = trigger(sub.key);
    if (inCard) {
      if (sub.focus) {
        el?.querySelector<HTMLElement>(":scope > [data-item]:not(.game-menu-back, :disabled)")?.focus({ preventScroll: true });
        setSub({ ...sub, focus: false });
      }
      return;
    }
    if (!el || !panel || !item) return;
    if (!places[sub.key]) {
      // The interface size zooms the page; the submenu's place is set in unzoomed pixels (zoom.ts).
      const [z, box] = [boxZoom(), windowBox()];
      const p = panel.getBoundingClientRect();
      const width = el.offsetWidth * z + 8;
      const side = box.width - p.right >= width ? "right" : p.left >= width ? "left" : "below";
      // Level with its item (less the menu's padding and border), kept above the bottom of the window.
      const boxOfItem = item.getBoundingClientRect();
      const top = Math.max(8 - p.top / z, Math.min((boxOfItem.top - p.top) / z - 7, (box.height - p.top) / z - el.offsetHeight - 8));
      setPlaces((p0) => ({ ...p0, [sub.key]: { side, top } }));
    }
    // Once it shows: a hidden control can't take focus.
    else if (sub.focus) {
      el.querySelector<HTMLElement>("[data-item]")?.focus();
      setSub({ ...sub, focus: false });
    }
  }, [sub, places]);

  const install = installs[entry.id];
  // Play with: for an app in its own folder, not one the player added from where it is, or one its Windows installer put elsewhere.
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
  // The player's own name for it, as its page's Manage tab has under Change name or artwork.
  if (inLibrary) manage.push({ glyph: <Pencil size={15} aria-hidden="true" />, text: t({ message: "Rename…", comment: "Menu item: gives an app in the library a name of the player's own" }), act: () => askName(entry.id) });
  // Open folder: in the menu itself, under App page, rather than in Manage.
  const openFolder: Item | undefined = install && foldersOn(config.os) ? { glyph: <FolderOpen size={15} aria-hidden="true" />, text: t`Open folder`, act: () => void native.openFolder(entry.id).catch((e) => setNotice(String(e), { stays: true })) } : undefined;
  if (renamable(install) && foldersOn(config.os) && !busy) manage.push({ glyph: <FolderPen size={15} aria-hidden="true" />, text: t`Rename folder…`, act: () => askRename(entry) });
  if (filesAddable(install) && foldersOn(config.os) && !busy) manage.push({ glyph: <FilePlus size={15} aria-hidden="true" />, text: t`Add files to folder…`, act: () => askAddFiles(entry) });
  // Its own folder somewhere else: another apps folder, or one the player chooses for it.
  if (foldersOn(config.os) && !busy && !isLocal(entry.id)) {
    if (appMoves[entry.id]) manage.push({ glyph: <Loader size={15} aria-hidden="true" />, text: t`Moving…`, act: () => {}, disabled: true });
    else if (movable(install)) manage.push({ glyph: <FolderInput size={15} aria-hidden="true" />, text: t`Move to…`, act: () => askPlace(entry) });
    else if (!install && canGet(latest, config.os) && !pulledVerified(latest)) manage.push({ glyph: <FolderDown size={15} aria-hidden="true" />, text: t`Install to…`, act: () => askPlace(entry) });
  }
  if (install && shortcutsOn(config.os)) {
    manage.push({ glyph: <Monitor size={15} aria-hidden="true" />, text: t`Desktop shortcut`, act: () => void shortcut(native.createShortcut) });
    // Steam running Quiver can't take a shortcut on Windows (lib.rs): greyed, saying why, rather than failing once it's pressed. On Linux it can.
    if (config.steamRunsUs && config.os !== "linux") manage.push({ glyph: <Gamepad2 size={15} aria-hidden="true" />, text: t`Add to Steam`, act: () => {}, disabled: true, note: steamRunsUsNote() });
    else manage.push({ glyph: <Gamepad2 size={15} aria-hidden="true" />, text: t`Add to Steam`, act: () => {}, sub: "steam" });
  }
  if (install?.installer && !busy) manage.push({ glyph: <RotateCw size={15} aria-hidden="true" />, text: t`Run installer again`, act: () => void reinstall(entry.id) });
  // Every release, verified or not, as the app's page has them: the player's own files have none.
  if (!isLocal(entry.id) && !install?.local && !busy) manage.push({ glyph: <History size={15} aria-hidden="true" />, text: install ? t`Change version…` : t`Choose a version…`, act: () => changeVersion(entry) });
  // Already on this computer, somewhere Quiver doesn't know: played from there, with nothing to download.
  if (locatable(entry.id, install, job) && foldersOn(config.os)) manage.push({ glyph: <Search size={15} aria-hidden="true" />, text: t`Locate existing install…`, act: () => void locateInstall(entry) });
  // On Linux, an app with a build for each: Windows' runs through Wine, which plays some apps better. Switching installs
  // the version Get would, so it's offered once the app is on that one; updates then keep to the build chosen.
  const newest = latest.verified?.version ?? latest.lastReleaseVersion;
  const both = config.os === "linux" && latest.supportedOS.includes("linux") && latest.supportedOS.includes("windows");
  const onNewest = !install || Boolean(newest && bare(install.version) === bare(newest));
  if (both && onNewest && canGet(latest, config.os) && !pulledVerified(latest) && !isLocal(entry.id) && !install?.local && !install?.installer && !busy)
    manage.push({
      glyph: <RefreshCw size={15} aria-hidden="true" />, 
      text: install?.wine ? t`Switch to the Linux version` : install ? t`Switch to the Windows version (Wine)` : t`Install the Windows version (Wine)`,
      act: () => void get(latest, undefined, { platform: install?.wine ? "linux" : "windows" }),
    });
  // While the download cache keeps Selected titles: this one in it or out, as its Manage tab has it (cache-page.tsx).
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
  // Installed only: its installed version's file (every system's, when those are kept) into the cache now.
  if (cache.mode === "installed" && install && !install.local && !isOwn(entry.id) && entry.slug)
    manage.push({
      glyph: <HardDriveDownload size={15} aria-hidden="true" />, 
      text: t({ message: "Cache now", comment: "Menu item: the download cache keeps this installed app's file now" }),
      act: () => requestCache([entry.id]),
    });
  manage.push({
    glyph: hidden ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />,
    text: hidden ? t`Show in library` : t`Hide from library`,
    act: () => setSettings({ ...settings, hidden: hidden ? settings.hidden!.filter((h) => h !== entry.id) : [...(settings.hidden ?? []), entry.id] }),
  });
  // After a line: both ask before deleting the files; taking an app out of the library alone doesn't.
  const leave: Item[] = [];
  if (install && !install.local && !busy) leave.push({ glyph: <Trash2 size={15} aria-hidden="true" />, text: t`Uninstall`, act: () => confirmUninstall({ entry }), kind: "danger" });
  // Asks whether its files go too, or stay where they are.
  if (install && !install.local) leave.push({ glyph: <CircleMinus size={15} aria-hidden="true" />, text: t`Remove from library…`, act: () => confirmUninstall({ entry, remove: true }), kind: "danger" });
  else leave.push({ glyph: <CircleMinus size={15} aria-hidden="true" />, text: t`Remove from library`, act: () => void remove(entry.id), kind: "danger" });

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

  // The mouse opens a submenu by moving onto its item, and moving onto another item of the menu closes it, at once.
  // Only while the pointer heads for the open submenu does that wait, as it crosses other items on its way into it; resting there a moment then switches.
  // Only a moving pointer counts: a menu opening under one that's resting (a right-click, a key, a long press) opens no submenu by itself, so Escape closes the menu.
  const hover = (key?: Sub["key"]) => (e: PointerEv) => {
    // In the card, a submenu takes the menu's place: only a click opens it.
    if (e.pointerType !== "mouse" || inCard) return;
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
    const el = sub?.key === "steam" ? steamSubMenu.current : subMenu.current;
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
  const item = ({ text, act, kind, disabled, note, sub: open, glyph }: Item, inSub = false): ReactNode =>
    open ? (
      <Fragment key={text}>{opens(open, text, glyph)}</Fragment>
    ) : (
      <Fragment key={text}>
        <button type="button" role="menuitem" data-item className={kind} disabled={disabled} onClick={choose(act)} onPointerMove={inSub ? undefined : hover()}>
          {glyph ?? (inCard && <span className="game-menu-spacer" aria-hidden="true" />)}
          {text}
        </button>
        {note && <p className="game-menu-note">{note}</p>}
      </Fragment>
    );
  const opens = (key: Sub["key"], text: string, glyph?: ReactNode) => (
    <button
      type="button"
      role="menuitem"
      data-item
      data-sub={key}
      aria-haspopup="menu"
      aria-expanded={showing(key)}
      // A click opens it; a second one, or Confirm on a controller, closes it. Opened from a key or a controller, its first item takes focus.
      onClick={(e) => {
        const up = parentOf(key);
        if (sub?.key === key && sub.by === "click") setSub(up ? { key: up, by: "click" } : null);
        else if (parentOf(sub?.key) === key) setSub({ key, by: "click" });
        else setSub({ key, by: "click", focus: inCard || e.detail === 0 });
      }}
      onPointerMove={hover(key)}
    >
      {glyph}
      {text}
      <ChevronRight size={14} className="game-menu-arrow" aria-hidden="true" />
    </button>
  );
  const submenu = (key: Sub["key"], label: string, children: ReactNode, className = "") => {
    const here = places[key];
    return (
      showing(key) && (
        <div
          ref={key === "steam" ? steamSubMenu : subMenu}
          className={inCard ? `game-submenu in-card ${className}` : `game-submenu ${here?.side ?? "right"} ${className}`}
          role="menu"
          aria-label={label}
          data-sub-open={inCard && parentOf(sub?.key) === key ? "" : undefined}
          style={inCard ? undefined : here ? (here.side === "below" ? undefined : { top: here.top }) : { visibility: "hidden" }}
          onPointerEnter={() => clearTimeout(pending.current)}
        >
          {/* In the card: back out to the menu, named for the submenu. */}
          {inCard && (
            <button type="button" role="menuitem" data-item className="game-menu-back" onClick={() => escape.current?.()}>
              <ChevronLeft size={15} aria-hidden="true" />
              {label}
            </button>
          )}
          {inCard && <hr />}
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
    const items = [...list.querySelectorAll<HTMLElement>(":scope > [data-item]:not(:disabled), :scope > .game-menu-folded > [data-item]:not(:disabled)")];
    const inSub = list.classList.contains("game-submenu");
    const typing = from instanceof HTMLInputElement;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const i = items.indexOf(from);
      items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
      if (!inSub) setSub(null);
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

  // What More has: in the menu, folded under it; in the card, its own submenu.
  const moreItems = (
    <>
      {top.map((i) => item(i))}
      {programsOn && opens("programs", t`Play with`, <AppWindow size={15} aria-hidden="true" />)}
      {submenu(
        "programs",
        t`Play with`,
        <>
          {/* Ticked, Play starts it; with more than one ticked, Play asks which. */}
          {found === null ? (
            <button type="button" role="menuitem" data-item disabled>
              <Trans>Looking for programs…</Trans>
            </button>
          ) : (
            [...found, ...picked.filter((p) => !found.includes(p))].map((p) => (
              <button key={p} type="button" role="menuitemcheckbox" data-item aria-checked={picked.includes(p)} title={p} onClick={() => togglePlay(p)}>
                <span className="game-menu-check">{picked.includes(p) && <Check size={14} />}</span>
                {fileName(p)}
                {p !== fileName(p) && <span className="game-menu-path">{p.slice(0, -fileName(p).length - 1)}</span>}
              </button>
            ))
          )}
          {found?.length === 0 && picked.length === 0 && (
            <p className="game-menu-note">
              <Trans>No programs found in its folder.</Trans>
            </p>
          )}
          <hr />
          {item({ glyph: <FileSearch size={15} aria-hidden="true" />, text: t`Choose another…`, act: () => void chooseAnother() }, true)}
          {picked.length > 0 && item({ glyph: <Sparkles size={15} aria-hidden="true" />, text: t`Let Quiver choose`, act: () => pick([]) }, true)}
        </>,
      )}
      {opens("add", t({ message: "Add to playlist", comment: "Menu item opening the playlists to add an app to" }), <ListPlus size={15} aria-hidden="true" />)}
      {submenu(
        "add",
        t({ message: "Add to playlist", comment: "Menu item opening the playlists to add an app to" }),
        <>
          {playlists.map((c) => (
            <button key={c.key} type="button" role="menuitemcheckbox" data-item aria-checked={on(c.key)} onClick={() => toggle(c.key)}>
              <span className="game-menu-check">{on(c.key) && <Check size={14} />}</span>
              {c.name}
            </button>
          ))}
          <input
            data-item
            className="game-menu-new"
            aria-label={t`New playlist`}
            placeholder={t`+ New playlist…`}
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addNew())}
          />
        </>,
      )}
      {inLibrary && opens("tags", t({ message: "Tags", comment: "Menu item opening the player's tags for an app" }), <Tag size={15} aria-hidden="true" />)}
      {inLibrary &&
        submenu(
          "tags",
          t({ message: "Tags", comment: "Menu item opening the player's tags for an app" }),
          <>
            {allTags.map((tag) => (
              <button key={tag} type="button" role="menuitemcheckbox" data-item aria-checked={hasTag(tag)} onClick={() => toggleTag(tag)}>
                <span className="game-menu-check">{hasTag(tag) && <Check size={14} />}</span>
                {tag}
              </button>
            ))}
            <input
              data-item
              className="game-menu-new"
              aria-label={t`Add a tag`}
              placeholder={t`+ New tag…`}
              maxLength={50}
              value={newTag}
              onChange={(e) => setNewTag(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addTag())}
            />
            {theirTags.length > 0 && (
              <>
                <div className="game-menu-heading">
                  <Trans comment="Heading in an app's Tags menu, over the tags the catalog gave it">From the catalog</Trans>
                </div>
                {theirTags.map((tag) => (
                  <button key={tag} type="button" role="menuitemcheckbox" data-item aria-checked={!hiddenOnApp(settings.hiddenTags, entry.id, tag)} onClick={() => toggleTheirs(tag)}>
                    <span className="game-menu-check">{!hiddenOnApp(settings.hiddenTags, entry.id, tag) && <Check size={14} />}</span>
                    {tagLabel(tag)}
                  </button>
                ))}
              </>
            )}
            {(allTags.length > 0 || theirTags.length > 0) && (
              <>
                <hr />
                {item({ glyph: <Tags size={15} aria-hidden="true" />, text: t({ message: "Manage tags…", comment: "Menu item: rename or delete the player's tags, in Settings" }), act: manageTags }, true)}
              </>
            )}
          </>,
        )}
      {/* In the library: the first of several apps to change at once (library-ticking.tsx). */}
      {tickToggle && inLibrary && item({ glyph: <SquareCheck size={15} aria-hidden="true" />, text: ticked ? t({ message: "Unselect", comment: "Menu item: takes an app out of the apps selected in the library" }) : t({ message: "Select", comment: "Menu item: selects an app in the library, to change several at once" }), act: () => tickToggle([entry.id]) })}
    </>
  );

  return (
    <div ref={root} className={inCard ? "game-menu in-card" : "game-menu"} data-arrows="" data-sub-open={inCard && sub ? "" : undefined} data-back={went.current || undefined} onKeyDown={keys} onPointerMoveCapture={track}>
      {/* In the card: back out of it, at the top, as its submenus have. */}
      {inCard && (
        <>
          <button type="button" role="menuitem" data-item className="game-menu-back" onClick={close}>
            <ChevronLeft size={15} aria-hidden="true" />
            {t({ message: "More options", comment: "Controller hint: what Options does on a card, opening its menu" })}
          </button>
          <hr />
        </>
      )}
      {/* In the card, not what the card has on it already: its main action, App page and Open folder. */}
      {main && !inCard && <MainItem main={main} onClick={choose(main.act)} onPointerMove={hover()} />}
      {/* Under the main item: App page, Open folder, its repository and Manage; the rest under a line. */}
      {!inCard && item({ glyph: <Info size={15} aria-hidden="true" />, text: t`App page`, act: onOpen })}
      {openFolder && !inCard && item(openFolder)}
      {repo && item(repo)}
      {opens("manage", t({ message: "Manage", comment: "Menu item opening an app's folder, shortcuts and uninstalling" }), <Folder size={15} aria-hidden="true" />)}
      {submenu(
        "manage",
        t({ message: "Manage", comment: "Menu item opening an app's folder, shortcuts and uninstalling" }),
        <>
          {manage.map((i) => (
            <Fragment key={i.text}>
              {item(i, true)}
              {i.sub === "steam" && steamChoices}
            </Fragment>
          ))}
          <hr />
          {leave.map((i) => item(i, true))}
          {/* The rest of what the app's page has under Manage: its mods, launch options, updates and artwork. */}
          {(inLibrary || install) && (
            <>
              <hr />
              {item({ glyph: <Settings2 size={15} aria-hidden="true" />, text: t({ message: "All options…", comment: "Menu item, last under Manage: opens the app's page at its Manage tab" }), act: () => (askManage(entry.id), onOpen()) }, true)}
            </>
          )}
        </>,
      )}
      <hr />
      {/* The rest, folded under More till it's opened, in the menu itself. */}
      {inCard ? (
        // In the card: a submenu in the menu's place, as Manage is.
        <>
          {opens("more", t({ message: "More", comment: "Menu item on an app's menu: unfolds the rest of its items under it" }), <MoreHorizontal size={15} aria-hidden="true" />)}
          {submenu("more", t({ message: "More", comment: "Menu item on an app's menu: unfolds the rest of its items under it" }), moreItems)}
        </>
      ) : (
        <>
      <button type="button" role="menuitem" data-item className="game-menu-more" aria-expanded={more} onClick={(e) => (setSub(null), setMore(!more), e.currentTarget.focus())} onPointerMove={hover()}>
        <MoreHorizontal size={15} aria-hidden="true" />
        {t({ message: "More", comment: "Menu item on an app's menu: unfolds the rest of its items under it" })}
        <ChevronDown size={14} className="game-menu-arrow" aria-hidden="true" />
      </button>
      {more && <div className="game-menu-folded">{moreItems}</div>}
        </>
      )}
      {/* A library card's: Library look, at its Cards. */}
      {card && (
        <>
          <hr />
          {item({ glyph: <SlidersHorizontal size={15} aria-hidden="true" />, text: t({ message: "Custom. card look", comment: "Menu item on a library card's menu, Customise short: opens Library look at its Cards" }), act: () => window.dispatchEvent(new Event(CUSTOMISE_CARDS)) })}
          {item({ glyph: <MoveHorizontal size={15} aria-hidden="true" />, text: t({ message: "Scroll behavior", comment: "Menu item on a library card's menu: opens Settings → Navigation at Mouse and rows" }), act: () => window.dispatchEvent(new Event(SCROLL_SETTINGS)) })}
        </>
      )}
    </div>
  );
}
