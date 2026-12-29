/**
 * The top bar's buttons, right of the tabs, as the player arranges them in Settings → General → Top Bar: each shown
 * or hidden, in the order they put them in. Settings always shows, last, so the page to show the rest again is never
 * out of reach; it has no button there.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AppWindow, ArrowLeftRight, Blend, CaseSensitive, CircleUser, Download, Droplets, Expand, EyeOff, Gamepad, LayoutGrid, Megaphone, MessagesSquare, Minimize, MonitorCog, Moon, Palette, PanelLeft, PanelTop, Plus, RectangleHorizontal, Settings as SettingsIcon, Square, SquareDashed, Sun, SunMoon, Trash2, Tv, UserRound, Volume2, VolumeX } from "lucide-react";
import { staticAvatarUrl } from "@quiverlauncher/ui";
import { menuArrows } from "./card-menu";
import { safeAreaInsets, zoom } from "./zoom";
import { t } from "@lingui/core/macro";
import {
  HOME_CHOICE_CLASS,
  HOME_CHOICE_LABEL_CLASS,
  HOME_CHOICE_ROW_CLASS,
  HOME_SEG_BTN_CLASS,
  HOME_SEGMENTED_CLASS,
  OptionText,
  SETTINGS_SECTION_CLASS,
  SETTINGS_SWITCH_CLASS,
  SettingsGroup,
  SettingsHeading,
  settingsToggleClass,
} from "./settings-heading";
import { Trans } from "@lingui/react/macro";
import { tvModeOn, useLauncher } from "./store";
import { native } from "./native";
import { DEFAULT_KEYS, DEFAULT_PAD, label as bindingLabel, withDefaults } from "./spatial";
import { usePadLabels, usePads } from "./pad-hints";

export type TopBarButton = "account" | "layout" | "grid" | "row" | "tv" | "theme" | "fullscreen" | "sound" | "community" | "announcements" | "downloads" | "settings";
// The buttons that act, then those that open a page.
export const TOP_BAR_BUTTONS: TopBarButton[] = ["account", "layout", "grid", "row", "tv", "theme", "fullscreen", "sound", "announcements", "community", "downloads", "settings"];
/** How many dividers the top bar takes, so Settings' row of its buttons stays one line. */
const MAX_DIVIDERS = 4;
/** A thin line the player puts between buttons, each with its own id. */
export type TopBarDivider = `divider:${string}`;
export type TopBarItem = TopBarButton | TopBarDivider;
export const isDivider = (item: string): item is TopBarDivider => item.startsWith("divider:");
/** Action button text label in `.topbar`: hidden once space tightens to compact level 2 or 3. */
export const TOPBAR_ACTION_NAME_CLASS = 'topbar-name text-[13px] font-medium whitespace-nowrap [[data-compact="2"]_&]:hidden [[data-compact="3"]_&]:hidden';

/** Page button text label in `.topbar` (Downloads, Community, Settings): stays visible through level 2, hides at level 3. */
export const TOPBAR_PAGE_NAME_CLASS = 'topbar-name text-[13px] font-medium whitespace-nowrap [[data-compact="3"]_&]:hidden';

/** Tailwind classes for a non-page icon button in `.topbar` (handles compact, overflow, phone, named, and transparent bar states). */
export function topbarIconClass(extra: string, named?: boolean) {
  return named
    ? `icon named ${extra} inline-flex h-9 w-auto flex-none items-center justify-center gap-1.5 rounded-lg border-0 bg-transparent px-2.5 py-0 text-text-2 transition-[background-color,color] duration-150 hover:bg-field hover:text-strong max-[520px]:size-8 max-[520px]:p-0 [[data-compact="2"]_&]:size-9 [[data-compact="2"]_&]:p-0 [[data-compact="3"]_&]:size-8 [[data-compact="3"]_&]:p-0 [[data-color="match"]_&]:bg-transparent data-[topbar-overflow]:hidden`
    : `icon ${extra} grid size-9 flex-none place-items-center rounded-lg border-0 bg-transparent p-0 text-text-2 transition-[background-color,color] duration-150 hover:bg-field hover:text-strong max-[520px]:size-8 [[data-compact="3"]_&]:size-8 [[data-color="match"]_&]:bg-transparent data-[topbar-overflow]:hidden`;
}

/** Tailwind classes for a page button in `.topbar` (Community, Downloads, Settings). */
export function topbarPageBtnClass(extra: string, active: boolean, named?: boolean) {
  return `icon page-button ${extra}${active ? " active" : ""}${named ? " named inline-flex items-center justify-center gap-1.5 px-3" : " grid place-items-center px-2"} relative h-9 w-auto min-w-9 flex-none rounded-lg border-0 bg-transparent py-0 text-text-3 transition-[background-color,color] duration-180 hover:bg-field hover:text-strong [&.active]:bg-field [&.active]:text-strong [&>svg]:transition-colors [&>svg]:duration-180 [&.active>svg:not(.downloads-ring)]:text-accent after:absolute after:inset-x-2 after:bottom-px after:h-0.5 after:scale-x-0 after:rounded after:bg-[color-mix(in_srgb,var(--text-3)_40%,transparent)] after:opacity-0 after:transition-[transform,opacity] after:duration-180 after:content-[''] hover:after:scale-x-100 hover:after:opacity-100 [&.active]:after:scale-x-100 [&.active]:after:bg-accent [&.active]:after:opacity-100 [[data-compact="2"]_&]:px-2.5 [[data-compact="3"]_&]:h-8 [[data-compact="3"]_&]:min-w-8 [[data-compact="3"]_&]:px-0 [[data-color="match"]_&]:bg-transparent [[data-pad-look]_&]:isolate [[data-pad-look]_&]:bg-transparent [[data-pad-look]_&]:transition-none [[data-pad-look]_&]:after:hidden [[data-pad-look]_&>svg]:transition-none [[data-pad-look][data-heading]_&]:[&.active:not([data-heading])]:text-text-3 [[data-pad-look][data-heading]_&]:[&.active:not([data-heading])>svg:not(.downloads-ring)]:text-inherit [[data-pad-look][data-heading]_&]:data-[heading]:text-strong [[data-pad-look][data-heading]_&]:data-[heading]:[&>svg:not(.downloads-ring)]:text-accent in-[.tv-mode]:[&.active]:after:hidden data-[topbar-overflow]:hidden`;
}

/** The buttons that open a page, as the Library and Discover tabs do. */
export const isPageButton = (b: TopBarButton) => b === "community" || b === "downloads" || b === "settings";
/** Until the player arranges them: Account sits just left of the divider, and Community precedes Downloads. */
const DEFAULT_ORDER: TopBarItem[] = ["layout", "grid", "row", "tv", "announcements", "theme", "fullscreen", "sound", "account", "divider:pages", "community", "downloads", "settings"];

/** The buttons and dividers in the player's order: any button they haven't placed (one added since) where it comes by default. */
export function topBarOrder(saved: string[] | undefined): TopBarItem[] {
  if (!saved) return DEFAULT_ORDER;
  const known = (saved ?? []).filter((b): b is TopBarItem => isDivider(b) || TOP_BAR_BUTTONS.includes(b as TopBarButton));
  const order = [...new Set(known)];
  for (const b of TOP_BAR_BUTTONS) if (!order.includes(b)) order.splice(TOP_BAR_BUTTONS.indexOf(b), 0, b);
  return order;
}

/**
 * The buttons and dividers the player hid. Until they choose: Full screen and Sound stay in the top bar's right-click
 * menu, while the Layout switch (`layout`), TV mode, Announcements, Theme, Account, Community, Downloads and Settings
 * all show. (`grid` stays tucked behind the Layout switch by default.) Settings always stays visible.
 */
const DEFAULT_HIDDEN = ["grid", "fullscreen", "sound"];
export const topBarHidden = (saved: string[] | undefined, _os: string): string[] => saved ?? DEFAULT_HIDDEN;
/** Whether the combined 3-way Layout switch (List, Grid, Simple) is enabled; defaults to on. */
export const topBarLayoutTabsOn = (saved: boolean | undefined): boolean => saved ?? true;
/** What to save as the hidden buttons: none hidden is kept as an empty list, so the default ones stay shown. */
const savedHidden = (list: string[], _os: string) => list;

/** Whether the Full screen button can do anything: not on a phone, nor in Steam's Game Mode, which is always full screen. */
export const fullscreenToggles = (config: { os: string; gameMode?: boolean }) => config.os !== "android" && !config.gameMode;

/** Whether a button or divider shows in the top bar. Settings always shows. */
export const topBarShows = (hidden: string[] | undefined, b: TopBarItem) => b === "settings" || !hidden?.includes(b);

const ICONS: Record<TopBarButton, ReactNode> = {
  account: <CircleUser size={16} aria-hidden="true" />,
  layout: <PanelLeft size={16} aria-hidden="true" />,
  grid: <LayoutGrid size={16} aria-hidden="true" />,
  row: <Gamepad size={16} aria-hidden="true" />,
  tv: <Tv size={16} aria-hidden="true" />,
  theme: <SunMoon size={16} aria-hidden="true" />,
  fullscreen: <Expand size={16} aria-hidden="true" />,
  sound: <Volume2 size={16} aria-hidden="true" />,
  community: <MessagesSquare size={16} aria-hidden="true" />,
  announcements: <Megaphone size={16} aria-hidden="true" />,
  downloads: <Download size={16} aria-hidden="true" />,
  settings: null,
};

/** The Layout switch's name, on its chip in Settings → Top Bar. */
const switchLabel = () => t({ message: "Layout switch", comment: "Settings → Top Bar: the chip of the List, Grid and Simple switch, in the top bar's buttons" });

/** A button's name, as Settings → Top Bar and the menu list it, and the top bar shows it with Show button names. */
export const topBarLabel = (b: TopBarButton) => label(b);
function label(b: TopBarButton) {
  switch (b) {
    case "account":
      return t({ message: "Account", comment: "Top bar button, in Settings → Top Bar" });
    case "layout":
      return t({ message: "List", comment: "Top bar button that turns the library's List layout on or off, in Settings → Top Bar" });
    case "grid":
      return t({ message: "Grid", comment: "Top bar button that turns the library's Grid layout on or off, in Settings → Top Bar" });
    case "row":
      return t({ message: "Simple", comment: "Top bar button that turns the library's Single row layout on or off, in Settings → Top Bar" });
    case "tv":
      return t({ message: "TV mode", comment: "Top bar button, in Settings → Top Bar" });
    case "theme":
      return t({ message: "Theme", comment: "Top bar button that switches between the system's theme, light and dark, in Settings → Top Bar" });
    case "fullscreen":
      return t({ message: "Full screen", comment: "Top bar button that enters or leaves full screen, in Settings → Top Bar" });
    case "sound":
      return t({ message: "Sound", comment: "Top bar button that mutes or unmutes all of Quiver's sounds and music, in Settings → Top Bar" });
    case "community":
      return t({ message: "Community", comment: "Top bar button, in Settings → Top Bar" });
    case "announcements":
      return t({ message: "Announcements", comment: "Top bar button, in Settings → Top Bar" });
    case "downloads":
      return t({ message: "Downloads", comment: "Top bar button, in Settings → Top Bar" });
    case "settings":
      return t({ message: "Settings", comment: "Top bar button, its name beside its icon with Settings → Top Bar's Show button names" });
  }
}

/** A button as the top bar's right-click menu lists it: what pressing it does. `tv`: TV mode's on; `full`: full screen's on. */
function actionLabel(b: TopBarButton, tv: boolean, full: boolean, muted = false) {
  switch (b) {
    case "account":
      return t({ message: "Show account", comment: "Top bar's right-click menu: opens the account menu" });
    case "layout":
      return t({ message: "List on or off", comment: "Top bar's right-click menu: turns the library's List layout on or off" });
    case "grid":
      return t({ message: "Grid on or off", comment: "Top bar's right-click menu: turns the library's Grid layout on or off" });
    case "row":
      return t({ message: "Simple on or off", comment: "Top bar's right-click menu: turns the library's Single row layout on or off" });
    case "tv":
      return tv ? t({ message: "Leave TV mode", comment: "Top bar's right-click menu, while TV mode is on" }) : t({ message: "Activate TV mode", comment: "Top bar's right-click menu" });
    case "theme":
      return t({ message: "Change theme", comment: "Top bar's right-click menu: switches between the system's theme, light and dark" });
    case "fullscreen":
      return full ? t({ message: "Leave full screen", comment: "Top bar's right-click menu, while full screen is on" }) : t({ message: "Full screen", comment: "Top bar's right-click menu: makes the launcher fill the screen" });
    case "sound":
      return muted ? t({ message: "Unmute sound", comment: "Top bar's right-click menu, while Quiver's sound is muted" }) : t({ message: "Mute sound", comment: "Top bar's right-click menu: mutes all of Quiver's sounds and music" });
    case "community":
      return t({ message: "Open community", comment: "Top bar's right-click menu: opens the Community page" });
    case "announcements":
      return t({ message: "Show announcements", comment: "Top bar's right-click menu" });
    case "downloads":
      return t({ message: "Show downloads", comment: "Top bar's right-click menu: opens the Downloads page" });
    case "settings":
      return t({ message: "Open settings", comment: "Top bar's right-click menu" });
  }
}

/** How the top bar shows its home button: the logo and name, the logo alone, or not at all. Named when shown, in the language picked. */
const HOME_CHOICES: ["full" | "icon" | "none", () => string][] = [
  ["full", () => t({ message: "Full", comment: "Home button setting: Quiver Launcher's logo and name" })],
  ["icon", () => t({ message: "Icon", comment: "Home button setting: just Quiver Launcher's logo" })],
  ["none", () => t({ message: "None", comment: "Home button setting: no home button" })],
];

/** Each Home button choice's picture: the logo with its name (a wide box), the logo alone (a square), none. */
const HOME_ICONS: Record<"full" | "icon" | "none", ReactNode> = {
  full: <RectangleHorizontal size={15} aria-hidden="true" />,
  icon: <Square size={15} aria-hidden="true" />,
  none: <EyeOff size={15} aria-hidden="true" />,
};

/** The top bar's colours: flat (the usual), see-through (kept as "match"), or the usual fading out downwards. Named when shown. */
const COLOR_CHOICES: ["flat" | "match" | "gradient" | "acrylic", () => string][] = [
  ["flat", () => t({ message: "Flat", comment: "Top bar colour setting: its usual solid colour" })],
  ["match", () => t({ message: "Transparent", comment: "Top bar colour setting: see-through, the background behind it showing, with no line under it" })],
  ["gradient", () => t({ message: "Gradient", comment: "Top bar colour setting: its usual colour, fading out towards its bottom" })],
  ["acrylic", () => t({ message: "Acrylic", comment: "Top bar colour setting: frosted glass, what's behind it blurred" })],
];

/** Each colour choice's picture: a solid bar, a dashed (see-through) one, a blend. */
const COLOR_ICONS: Record<"flat" | "match" | "gradient" | "acrylic", ReactNode> = {
  flat: <PanelTop size={15} aria-hidden="true" />,
  match: <SquareDashed size={15} aria-hidden="true" />,
  gradient: <Blend size={15} aria-hidden="true" />,
  acrylic: <Droplets size={15} aria-hidden="true" />,
};

/** How far a press moves before it's a drag (a mouse), or a scroll that isn't one (a finger, before its hold is up). */
const DRAG_START = 5;
const TOUCH_SLOP = 10;
/** How long a finger holds a button before it's picked up, so a swipe still scrolls the page. */
const TOUCH_HOLD = 450;

/**
 * Settings → General → Top Bar: a button for each, pressed to show or hide it, and picked up to move it: dragged with a
 * mouse, held then dragged with a finger, or with a controller or the keys, Options (Y, or O) to pick it up, left and
 * right to move it and Confirm to put it down.
 */
export function TopBarSettings({ shown }: { shown?: boolean }) {
  const { settings, setSettings, config } = useLauncher();
  // Opened from the top bar's menu: open (unfolded, or open beside the list in three columns) and at the page's top.
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!shown) return;
    // Once Settings has marked its parts folded or not (settings-page.tsx's useFolding).
    const frame = requestAnimationFrame(() => {
      const el = section.current;
      if (!el) return;
      const h = el.querySelector<HTMLElement>(":scope > h3");
      const name = (h?.querySelector(".heading-title") ?? h)?.textContent ?? "";
      const side = [...document.querySelectorAll<HTMLElement>(".settings-side-item")].find((b) => b.dataset.key?.endsWith(`/${name}`));
      if (side) {
        if (!el.hasAttribute("data-side-open")) side.click();
      } else if (el.dataset.folded === "true") h?.click();
      (side ?? el).scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [shown]);
  const saved = topBarOrder(settings.topBarOrder);
  const hidden = topBarHidden(settings.topBarHidden, config.os);
  // The order while a button is held, saved when it's put down.
  const [draft, setDraft] = useState<TopBarItem[] | null>(null);
  const order = draft ?? saved;
  // The Layout switch on (below): Change layout's chip stands for the switch, and Simple's has none, kept where it was in
  // the order so that, turned off again, it's back in its place. Account stays in the strip so it can be reordered,
  // while remaining locked on (cannot be hidden).
  const tabsOn = topBarLayoutTabsOn(settings.topBarLayoutTabs);
  const tucked = (o: TopBarItem) => o === "grid" || o === "row";
  const locked = (o: TopBarItem) => (tabsOn && tucked(o)) || (o === "fullscreen" && !fullscreenToggles(config));
  const chipsOf = (list: TopBarItem[]) => list.filter((o) => o !== "settings" && !locked(o));
  const keepRow = (list: TopBarItem[], next: TopBarItem[]) => {
    const all = list.filter((o) => o !== "settings");
    const out = [...next];
    for (const [i, o] of all.entries()) if (locked(o)) out.splice(Math.min(i, out.length), 0, o);
    return out;
  };
  const [held, setHeld] = useState<{ b: TopBarItem; by: "pointer" | "keys" } | null>(null);
  // A divider held over the + button, which takes it away when it's put down there.
  const [removing, setRemoving] = useState(false);
  const removingNow = useRef(false);
  const remove = (on: boolean) => ((removingNow.current = on), setRemoving(on));
  // What a pointer's listeners, added as it went down, read when they run.
  const now = useRef({ order, held, settings, setSettings });
  now.current = { order, held, settings, setSettings };
  const chips = useRef(new Map<TopBarItem, HTMLButtonElement>());
  const row = useRef<HTMLDivElement>(null);
  // The click that ends a drag isn't a press.
  const dragged = useRef(false);

  // The button pressed last, which animates to its new look (app.css).
  const [toggled, setToggled] = useState<TopBarItem | null>(null);
  const toggle = (b: TopBarItem) => {
    if (b === "settings") return;
    setToggled(b);
    const next = hidden.includes(b) ? hidden.filter((h) => h !== b) : [...hidden, b];
    setSettings({ ...settings, topBarHidden: savedHidden(next, config.os) });
  };
  // A new divider, last of the buttons (before Settings), shown.
  // Few enough that the row stays one line: four dividers at most.
  const full = order.filter(isDivider).length >= MAX_DIVIDERS;
  const addDivider = () => {
    if (full) return;
    const id: TopBarDivider = `divider:${Date.now().toString(36)}`;
    const next = order.filter((o) => o !== "settings");
    setToggled(id);
    setSettings({ ...settings, topBarOrder: [...next, id, "settings"] });
  };
  // A divider's right-click menu, at the pointer.
  const [dividerMenu, setDividerMenu] = useState<{ id: TopBarDivider; x: number; y: number } | null>(null);
  const closeDividerMenu = useCallback(() => setDividerMenu(null), []);
  const removeDivider = (id: TopBarDivider) => {
    const left = hidden.filter((h) => h !== id);
    setSettings({ ...settings, topBarOrder: order.filter((o) => o !== id), topBarHidden: savedHidden(left, config.os) });
  };
  // The order as moved so far, ahead of the next draw: a drop can come before it.
  const live = useRef<TopBarItem[] | null>(null);
  const moveTo = (b: TopBarItem, target: TopBarItem) => {
    const list = live.current ?? now.current.order;
    if (b === target) return;
    const next = list.filter((o) => o !== b);
    next.splice(list.indexOf(target), 0, b);
    live.current = next;
    setDraft(next);
  };
  /**
   * Where a dragged button goes: past another once the pointer crosses its middle. Measured against the others alone,
   * which move away from the pointer as it swaps, so a button wider or narrower than the one it swaps with doesn't swap
   * straight back and flicker. In rows above the pointer's, every button is passed; in rows below, none.
   */
  const place = (b: TopBarItem, x: number, y: number) => {
    const whole = live.current ?? now.current.order;
    const list: TopBarItem[] = chipsOf(whole);
    const at = list.indexOf(b);
    const others = list.filter((o) => o !== b);
    let passed = 0;
    others.forEach((o) => {
      const r = chips.current.get(o)?.getBoundingClientRect();
      if (!r) return;
      const middle = (r.left + r.right) / 2;
      const before = list.indexOf(o) < at;
      const past = y > r.bottom ? true : y < r.top ? false : before ? x >= middle : x > middle;
      if (past) passed++;
    });
    if (passed === at) return;
    const next = [...others];
    next.splice(passed, 0, b);
    live.current = [...keepRow(whole, next), "settings"];
    setDraft(live.current);
  };
  const step = (b: TopBarItem, by: -1 | 1) => {
    // A divider moved on past the last button is over the + button; back again, it isn't.
    if (removingNow.current) return void (by < 0 && remove(false));
    const list: TopBarItem[] = chipsOf(live.current ?? now.current.order);
    const target = list[list.indexOf(b) + by];
    if (target) moveTo(b, target);
    else if (by > 0 && isDivider(b)) remove(true);
  };
  const drop = () => {
    const { settings, setSettings, held } = now.current;
    const order = live.current ?? now.current.order;
    const gone = removingNow.current && held && isDivider(held.b) ? held.b : null;
    live.current = null;
    remove(false);
    setHeld(null);
    setDraft(null);
    if (gone) {
      const hidden = topBarHidden(settings.topBarHidden, config.os).filter((h) => h !== gone);
      setSettings({ ...settings, topBarOrder: order.filter((o) => o !== gone), topBarHidden: savedHidden(hidden, config.os) });
    } else if (order.join() !== topBarOrder(settings.topBarOrder).join()) setSettings({ ...settings, topBarOrder: order });
  };

  // Held by the keys or a controller, the button keeps the focus as it moves.
  useLayoutEffect(() => {
    if (held?.by === "keys") chips.current.get(held.b)?.focus();
  }, [held, order]);

  const press = (b: TopBarItem, e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    dragged.current = false;
    const start = { x: e.clientX, y: e.clientY };
    const touch = e.pointerType !== "mouse";
    const id = e.pointerId;
    let started = false;
    const begin = () => {
      started = true;
      dragged.current = true;
      now.current.held = { b, by: "pointer" };
      setHeld({ b, by: "pointer" });
    };
    const timer = touch ? window.setTimeout(begin, TOUCH_HOLD) : 0;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      const far = Math.hypot(ev.clientX - start.x, ev.clientY - start.y);
      if (!started) {
        // A finger that moves before its hold is up is scrolling.
        if (touch) return far > TOUCH_SLOP ? end() : undefined;
        if (far < DRAG_START) return;
        begin();
      }
      const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>(".top-bar-chip, .top-bar-add");
      // A divider over the + button is let go of there to take it away.
      if (over?.classList.contains("top-bar-add")) return void (isDivider(b) && remove(true));
      remove(false);
      place(b, ev.clientX, ev.clientY);
    };
    // Held, a finger drags the button, not the page.
    const still = (ev: TouchEvent) => started && ev.cancelable && ev.preventDefault();
    const end = () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("touchmove", still);
      if (started) drop();
      // Past the click that ends it, if one comes.
      window.setTimeout(() => (dragged.current = false));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    window.addEventListener("touchmove", still, { passive: false });
  };

  return (
    <section ref={section} className={SETTINGS_SECTION_CLASS} aria-label={t`Top Bar`}>
      <SettingsHeading
        icon={<PanelTop size={17} aria-hidden="true" />}
        title={<Trans comment="Settings section: which of the top bar's buttons show, and their order">Top Bar</Trans>}
        summary={t({ message: "Customise the main window bar", comment: "Settings: short description under the Top Bar heading" })}
        details={t({ message: "Choose which buttons the top bar shows and in what order, add dividers, show names beside the icons, pick the home button, and use the system's title bar.", comment: "Settings: description under the Top Bar heading, while it's open" })}
      />
      <SettingsGroup icon={<Palette size={16} aria-hidden="true" />} title={<Trans comment="Settings → Top Bar: the group of how the top bar looks, its home button (Quiver's logo) and its style">Look</Trans>} />
      {/* Three side by side, each its picture and name, as the library's Card image is: the logo and name, the logo alone, none. */}
      <div className={HOME_CHOICE_CLASS}>
        <div className={HOME_CHOICE_ROW_CLASS}>
          <span className={HOME_CHOICE_LABEL_CLASS}>
            <Trans comment="Setting: how the top bar shows the Quiver Launcher logo, which goes to the library">Home button</Trans>
          </span>
          <div className={HOME_SEGMENTED_CLASS} role="group" aria-label={t({ message: "Home button", comment: "Setting: how the top bar shows the Quiver Launcher logo, which goes to the library" })}>
            {HOME_CHOICES.map(([value, name]) => (
              <button key={value} type="button" className={HOME_SEG_BTN_CLASS} aria-pressed={(settings.topBarHome ?? "icon") === value} onClick={() => setSettings({ ...settings, topBarHome: value === "icon" ? undefined : value })}>
                {HOME_ICONS[value]}
                {name()}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className={`${HOME_CHOICE_CLASS} top-bar-colors`}>
        <div className={HOME_CHOICE_ROW_CLASS}>
          <span className={HOME_CHOICE_LABEL_CLASS}>
            <Trans comment="Setting: the top bar's look: flat, matching the page, or fading out">Style</Trans>
          </span>
          <div className={HOME_SEGMENTED_CLASS} role="group" aria-label={t({ message: "Style", comment: "Setting: the top bar's look: flat, matching the page, or fading out" })}>
            {COLOR_CHOICES.map(([value, name]) => (
              <button key={value} type="button" className={HOME_SEG_BTN_CLASS} aria-pressed={(settings.topBarColor ?? "match") === value} onClick={() => setSettings({ ...settings, topBarColor: value === "match" ? undefined : value })}>
                {COLOR_ICONS[value]}
                {name()}
              </button>
            ))}
          </div>
        </div>
      </div>
      <SettingsGroup icon={<ArrowLeftRight size={16} aria-hidden="true" />} title={<Trans comment="Settings → Top Bar: the group of which buttons show, and their order">Buttons - reorder and hide</Trans>} />
      <p className="muted text-[13px] text-muted">
        <TopBarHelp />
      </p>
      <div
        ref={row}
        className="top-bar-chips flex flex-wrap justify-center gap-2 rounded-xl border border-line bg-[color-mix(in_srgb,var(--strong)_5%,transparent)] p-3"
        // One setting for Settings' search: a button's name finds this row, not the whole of Top Bar.
        data-setting=""
        // Held, left and right move the button rather than the focus (spatial.ts).
        data-arrows={held?.by === "keys" ? "x" : undefined}
        data-search={t({ message: "buttons header toolbar hide show order", comment: "Extra words, separated by spaces, that a search in Settings finds this setting by, besides its name: Top Bar" })}
        // The focus gone elsewhere (up or down, or a click away) puts a held button down where it is.
        onBlur={() =>
          window.setTimeout(() => {
            if (held?.by === "keys" && !row.current?.contains(document.activeElement)) drop();
          })
        }
      >
        {/* Settings always shows last; all other buttons and dividers can be toggled and reordered here. */}
        {chipsOf(order)
          .map((b) => {
            const on = topBarShows(hidden, b);
            const isHeld = held?.b === b;
            const divider = isDivider(b);
            const page = !divider && isPageButton(b as TopBarButton);
            const isSwitch = !divider && tabsOn && b === "layout";
            const hasInitial = !divider && !isSwitch && (page ? (settings.topBarPageNames ?? true) : Boolean(settings.topBarNames));
            const chipLabel = divider
              ? t({ message: "Divider", comment: "Settings → Top Bar: a thin line between the top bar's buttons" })
              : isSwitch
                ? switchLabel()
                : label(b);
            return (
              <button
                key={b}
                ref={(el) => void (el ? chips.current.set(b, el) : chips.current.delete(b))}
                type="button"
                className={`top-bar-chip${divider ? " divider-chip" : ""}${page ? " page-chip" : ""}${on ? " on" : ""}${isHeld ? " held" : ""}${toggled === b ? " toggled" : ""} relative inline-flex h-[38px] min-h-[38px] shrink-0 cursor-pointer items-center justify-center rounded-[10px] border-0 font-medium select-none transition-[opacity,background-color,color] duration-[60ms] after:pointer-events-none after:absolute after:bottom-[calc(100%+8px)] after:left-1/2 after:z-[5] after:-translate-x-1/2 after:translate-y-1 after:rounded-lg after:border after:border-line-strong after:bg-panel after:px-2.5 after:py-[5px] after:text-xs after:font-medium after:whitespace-nowrap after:text-strong after:opacity-0 after:shadow-[0_6px_18px_var(--shadow)] after:transition-[opacity,transform] after:duration-[120ms] after:content-[attr(data-tooltip)] hover:after:translate-y-0 hover:after:opacity-100 focus-visible:after:translate-y-0 focus-visible:after:opacity-100 ${
                  isSwitch ? "w-16 p-0" : hasInitial ? "w-auto gap-1 px-2.5" : "w-[38px] p-0"
                } ${
                  on
                    ? 'bg-[color-mix(in_srgb,var(--accent)_35%,transparent)] text-white opacity-100 hover:bg-[color-mix(in_srgb,#22d3ee_50%,transparent)] [[data-theme="light"]_&]:bg-accent [[data-theme="light"]_&]:hover:bg-[color-mix(in_srgb,var(--accent)_85%,#000)]'
                    : 'bg-transparent text-text-3 opacity-55 hover:bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] hover:text-strong hover:opacity-80 [[data-theme="light"]_&]:bg-[color-mix(in_srgb,var(--strong)_6%,transparent)] [[data-theme="light"]_&]:text-text-2 [[data-theme="light"]_&]:opacity-80 [[data-theme="light"]_&]:hover:bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] [[data-theme="light"]_&]:hover:text-strong [[data-theme="light"]_&]:hover:opacity-100'
                }${page ? ` before:pointer-events-none before:absolute before:bottom-[3px] before:left-1/2 before:h-[3px] before:w-3 before:-translate-x-1/2 before:rounded-[3px] before:content-[''] ${on ? "before:bg-current" : "before:bg-accent"}` : ""}${
                  isHeld ? " cursor-grabbing outline-2 outline-offset-2 outline-dashed outline-accent" : ""
                }`}
                aria-pressed={on}
                // Its icon alone: its name on hover, in a tooltip (app.css), and for a screen reader.
                aria-label={chipLabel}
                data-tooltip={chipLabel}
                data-button={b}
                data-reorder
                data-held={isHeld || undefined}
                onPointerDown={(e) => press(b, e)}
                // A finger's hold is a pick-up, not the page's menu; a right-click on a divider opens its own.
                onContextMenu={(e) => {
                  e.preventDefault();
                  if (divider && !dragged.current && !held) setDividerMenu({ id: b, x: e.clientX, y: e.clientY });
                }}
                onClick={() => {
                  if (dragged.current) return;
                  if (held?.by === "keys") return drop();
                  toggle(b);
                }}
                onKeyDown={(e) => {
                  // Options (a controller's Y, or O) comes as the menu key (spatial.ts).
                  if (e.key === "ContextMenu") {
                    e.preventDefault();
                    if (isHeld) drop();
                    else setHeld({ b, by: "keys" });
                    return;
                  }
                  if (!isHeld) return;
                  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                    e.preventDefault();
                    step(b, e.key === "ArrowLeft" ? -1 : 1);
                  } else if (e.key === "Escape") drop();
                }}
              >
                {divider ? (
                  <span className="divider-line block h-[18px] w-0.5 rounded-[1px] bg-current" aria-hidden="true" />
                ) : isSwitch ? (
                  // The Layout switch: its three icons as one.
                  <span className="chip-switch inline-flex items-center gap-[3px]" aria-hidden="true">
                    <PanelLeft size={13} />
                    <LayoutGrid size={13} />
                    <Gamepad size={13} />
                  </span>
                ) : (
                  <>
                    {ICONS[b]}
                    {/* With its names on in the top bar (Show button or page names), its name's first letter here, cut short. */}
                    {hasInitial && <span className="chip-initial text-[12.5px] font-semibold">{label(b).charAt(0)}</span>}
                  </>
                )}
              </button>
            );
          })}
        {/* Adds a divider; a divider dragged onto it (red then) is taken away. */}
        <button
          type="button"
          className={`top-bar-add${held && isDivider(held.b) ? " removes" : ""}${removing ? " over" : ""} inline-grid size-[34px] min-h-[34px] shrink-0 cursor-pointer place-items-center rounded-lg border border-dashed p-0 transition-[background-color,color,border-color] duration-[60ms] aria-disabled:cursor-not-allowed aria-disabled:opacity-40 ${
            removing
              ? "border-[#ef4444] bg-[color-mix(in_srgb,#ef4444_35%,transparent)] text-white"
              : held && isDivider(held.b)
                ? "border-[#ef4444] bg-[color-mix(in_srgb,#ef4444_12%,transparent)] text-[#ef4444]"
                : "border-line-strong bg-field text-text-2 hover:bg-field-hover hover:text-strong"
          }`}
          aria-label={held && isDivider(held.b) ? t({ message: "Remove the divider", comment: "Settings → Top Bar: the + button while a divider is dragged onto it" }) : t({ message: "Add a divider", comment: "Settings → Top Bar: the + button after the top bar's buttons" })}
          data-tooltip={held && isDivider(held.b) ? t({ message: "Remove the divider", comment: "Settings → Top Bar: the + button while a divider is dragged onto it" }) : full ? t({ message: "Four dividers at most", comment: "Settings → Top Bar: the + button's tooltip once there are as many dividers as there can be" }) : t({ message: "Add a divider", comment: "Settings → Top Bar: the + button after the top bar's buttons" })}
          aria-disabled={full && !(held && isDivider(held.b)) ? true : undefined}
          onClick={addDivider}
        >
          <Plus size={16} aria-hidden="true" />
        </button>
      </div>
      <label className={settingsToggleClass(tabsOn)}>
        <input type="checkbox" className={SETTINGS_SWITCH_CLASS} checked={tabsOn} onChange={(e) => setSettings({ ...settings, topBarLayoutTabs: e.target.checked ? undefined : false })} />
        <OptionText
          name={<Trans comment="Setting in Settings → Top Bar: the Change layout and Simple buttons shown as one switch of three icons">Layout switch</Trans>}
          description={<Trans comment="Under the Layout switch setting in Settings → Top Bar">Show List, Grid and Simple as one switch, in place of the Change layout and Simple buttons.</Trans>}
        />
      </label>
      <SettingsGroup icon={<CaseSensitive size={16} aria-hidden="true" />} title={<Trans comment="Settings → Top Bar: the group of the buttons' names beside their icons">Names</Trans>} />
      <label className={settingsToggleClass(Boolean(settings.topBarNames))}>
        <input type="checkbox" className={SETTINGS_SWITCH_CLASS} checked={Boolean(settings.topBarNames)} onChange={(e) => setSettings({ ...settings, topBarNames: e.target.checked || undefined })} />
        <Trans comment="Setting: the top bar's buttons that act (Change layout, TV mode, Announcements) show their names beside their icons">Show button names</Trans>
      </label>
      <label className={settingsToggleClass(settings.topBarPageNames ?? true)}>
        <input type="checkbox" className={SETTINGS_SWITCH_CLASS} checked={settings.topBarPageNames ?? true} onChange={(e) => setSettings({ ...settings, topBarPageNames: e.target.checked ? undefined : false })} />
        <Trans comment="Setting: the top bar's buttons that open a page (Community, Downloads, Settings) show their names beside their icons">Show page names</Trans>
      </label>
      {/* The system's title bar over the window, in place of the window's buttons at the top bar's end. */}
      {(config.os === "windows" || config.os === "linux") && <SettingsGroup icon={<AppWindow size={16} aria-hidden="true" />} title={<Trans comment="Settings → Top Bar: the group of the window's own title bar">Window</Trans>} />}
      {(config.os === "windows" || config.os === "linux") && (
        <label className={settingsToggleClass(Boolean(settings.systemTitleBar))}>
          <input
            type="checkbox"
            className={SETTINGS_SWITCH_CLASS}
            checked={Boolean(settings.systemTitleBar)}
            onChange={(e) => {
              setSettings({ ...settings, systemTitleBar: e.target.checked });
              void native.setSystemTitleBar(e.target.checked);
            }}
          />
          <OptionText name={<Trans comment="Setting: the system's title bar over the window, instead of Quiver's own window buttons">System title bar</Trans>} description={<Trans comment="Under the System title bar setting">Use your system's title bar instead of Quiver's window buttons.</Trans>} />
        </label>
      )}
      {(config.os === "windows" || config.os === "linux") && (
        <label className={settingsToggleClass(Boolean(settings.windowButtonsFullscreenOff))}>
          <input
            type="checkbox"
            className={SETTINGS_SWITCH_CLASS}
            checked={Boolean(settings.windowButtonsFullscreenOff)}
            onChange={(e) => setSettings({ ...settings, windowButtonsFullscreenOff: e.target.checked || undefined })}
          />
          <OptionText
            name={<Trans comment="Setting: in full screen, the Minimize and Close window buttons are hidden">Hide window buttons</Trans>}
            description={<Trans comment="Under the Hide window buttons setting">Hide Minimize and Close when the window fills the display.</Trans>}
          />
        </label>
      )}
      {dividerMenu &&<DividerMenu x={dividerMenu.x} y={dividerMenu.y} onRemove={() => removeDivider(dividerMenu.id)} onClose={closeDividerMenu} />}
    </section>
  );
}

/**
 * A right-click on the top bar past its tabs: its buttons that act, a line, those that open a page, a line, and a way
 * to the Top Bar settings; whether each button shows or not. At the pointer, kept in the window; Escape, a click away
 * or a scroll closes it. `active`: the button whose page is open, lit here as in the top bar.
 */
export function TopBarMenu({ x, y, active, onAct, onSettings, onClose }: { x: number; y: number; active?: TopBarButton; onAct: (b: TopBarButton) => void; onSettings: () => void; onClose: () => void }) {
  const { settings, config } = useLauncher();
  const tv = tvModeOn(settings, config);
  const full = Boolean(settings.fullscreen);
  const muted = Boolean(settings.soundMuted);
  // Only what isn't on the top bar already: the buttons the player hid there. When the combined Layout switch is on
  // and shown, Grid and Simple are already reachable inside it rather than hidden.
  const hidden = topBarHidden(settings.topBarHidden, config.os);
  const switchShown = topBarLayoutTabsOn(settings.topBarLayoutTabs) && topBarShows(hidden, "layout");
  const off = (list: readonly TopBarButton[]) =>
    list.filter((b) => !(switchShown && (b === "grid" || b === "row")) && !topBarShows(hidden, b));
  const acts = off(["account", "layout", "grid", "row", "tv", "theme", ...(fullscreenToggles(config) ? (["fullscreen"] as const) : []), "sound", "announcements"]);
  const pages = off(["community", "downloads"]);
  const row = (pick: (go: () => void) => () => void) => (b: TopBarButton) => (
    <button
      key={b}
      type="button"
      role="menuitem"
      data-item
      className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] whitespace-nowrap focus-visible:bg-field-hover [:root:not([data-navigating])_&]:hover:bg-field-hover [&>svg]:shrink-0 ${
        b === active ? "active bg-field text-strong [&>svg]:text-accent" : "[&>svg]:text-text-3"
      }`}
      aria-current={b === active ? "page" : undefined}
      onClick={pick(() => onAct(b))}
    >
      {ICONS[b]}
      <span>{actionLabel(b, tv, full, muted)}</span>
    </button>
  );
  return (
    <FloatingMenu x={x} y={y} className="top-bar-menu min-w-[240px] animate-[top-bar-menu-in_0.12s_ease-out] rounded-xl border-line-strong bg-panel" label={t`Top Bar`} onClose={onClose}>
      {(pick) => (
        <>
          {/* Its name, over a line. */}
          <div className="menu-title flex items-center gap-1.5 px-2.5 pt-1.5 pb-1 text-[11px] font-[650] tracking-[0.05em] whitespace-nowrap text-muted uppercase" aria-hidden="true">{t({ message: "Top bar menu", comment: "Title at the top of the top bar's right-click menu" })}</div>
          <hr role="separator" className="mx-1.5 my-[5px] rounded-[1px] border-0 border-t-2 border-[color-mix(in_srgb,var(--strong)_35%,transparent)]" />
          {/* The hidden buttons that act, then under a line those that open a page; a line after them. */}
          {acts.map(row(pick))}
          {acts.length > 0 && pages.length > 0 && <hr key="pages" role="separator" className="mx-1.5 my-[5px] rounded-[1px] border-0 border-t-2 border-[color-mix(in_srgb,var(--strong)_35%,transparent)]" />}
          {pages.map(row(pick))}
          {acts.length + pages.length > 0 && <hr role="separator" className="mx-1.5 my-[5px] rounded-[1px] border-0 border-t-2 border-[color-mix(in_srgb,var(--strong)_35%,transparent)]" />}
          <button type="button" role="menuitem" data-item className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] whitespace-nowrap focus-visible:bg-field-hover [:root:not([data-navigating])_&]:hover:bg-field-hover [&>svg]:shrink-0 [&>svg]:text-text-3" onClick={pick(onSettings)}>
            <SettingsIcon size={16} aria-hidden="true" />
            <span>
              <Trans comment="Menu item: opens Settings at the Top Bar section">Top bar settings</Trans>
            </span>
          </button>
        </>
      )}
    </FloatingMenu>
  );
}

/**
 * Overflow menu opened by the top bar's More (`···`) button when more buttons are selected than fit cleanly in the
 * current window width. Lists only the buttons folded out of the bar, in the player's own order, with live state and
 * waiting counts, plus a quick link to Top bar settings.
 */
export function TopBarOverflowMenu({
  x,
  y,
  items,
  activePage,
  activeLayout,
  sidebarFits,
  themeName,
  accountName,
  accountAvatar,
  badges,
  onAct,
  onSettings,
  onClose,
}: {
  x: number;
  y: number;
  items: readonly string[];
  activePage?: TopBarButton;
  activeLayout?: "sidebar" | "grid" | "row";
  sidebarFits: boolean;
  themeName: string;
  accountName?: string;
  accountAvatar?: string;
  badges?: Partial<Record<TopBarButton, number>>;
  onAct: (b: TopBarButton) => void;
  onSettings: () => void;
  onClose: () => void;
}) {
  const { settings, config } = useLauncher();
  const [brokenAvatar, setBrokenAvatar] = useState<string | null>(null);
  const tv = tvModeOn(settings, config);
  const full = Boolean(settings.fullscreen);
  const muted = Boolean(settings.soundMuted);
  // Expand the combined Layout switch into its individual layout buttons inside the menu.
  const expanded: TopBarButton[] = [];
  for (const id of items) {
    if (id === "layout-tabs") {
      if (sidebarFits) expanded.push("layout");
      expanded.push("grid", "row");
    } else if (TOP_BAR_BUTTONS.includes(id as TopBarButton)) {
      expanded.push(id as TopBarButton);
    }
  }
  const acts = expanded.filter((b) => !isPageButton(b));
  const pages = expanded.filter((b) => isPageButton(b));
  const avatarSrc = staticAvatarUrl(accountAvatar);
  const iconOf = (b: TopBarButton): ReactNode => {
    if (b === "account" && avatarSrc && brokenAvatar !== avatarSrc) {
      return (
        <img
          src={avatarSrc}
          alt=""
          className="size-4 shrink-0 rounded-full object-cover"
          onError={() => setBrokenAvatar(avatarSrc)}
        />
      );
    }
    if (b === "account" && accountName) {
      return (
        <span className="inline-flex size-4 shrink-0 items-center justify-center rounded-full border border-line bg-field text-muted">
          <UserRound size={10} aria-hidden="true" />
        </span>
      );
    }
    if (b === "sound" && muted) return <VolumeX size={16} aria-hidden="true" />;
    if (b === "fullscreen" && full) return <Minimize size={16} aria-hidden="true" />;
    if (b === "theme") return settings.theme === "light" ? <Sun size={16} aria-hidden="true" /> : settings.theme === "dark" ? <Moon size={16} aria-hidden="true" /> : <MonitorCog size={16} aria-hidden="true" />;
    return ICONS[b];
  };
  const labelOf = (b: TopBarButton): string => {
    if (b === "theme") return themeName;
    if (b === "account") {
      const name = accountName;
      return name ? t`Account: ${name}` : t`Sign in`;
    }
    return actionLabel(b, tv, full, muted);
  };
  const isOn = (b: TopBarButton): boolean =>
    b === activePage ||
    (b === "layout" && activeLayout === "sidebar") ||
    (b === "grid" && activeLayout === "grid") ||
    (b === "row" && activeLayout === "row") ||
    (b === "sound" && muted) ||
    (b === "fullscreen" && full);
  const row = (pick: (go: () => void) => () => void) => (b: TopBarButton) => {
    const on = isOn(b);
    const count = badges?.[b] ?? 0;
    return (
      <button
        key={b}
        type="button"
        role="menuitem"
        data-item
        data-overflow-action={b}
        className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] whitespace-nowrap focus-visible:bg-field-hover [:root:not([data-navigating])_&]:hover:bg-field-hover [&>svg]:shrink-0 ${
          on ? "active bg-field text-strong [&>svg]:text-accent" : "[&>svg]:text-text-3"
        }`}
        aria-current={b === activePage ? "page" : undefined}
        onClick={pick(() => onAct(b))}
      >
        {iconOf(b)}
        <span className="min-w-0 flex-1 truncate">{labelOf(b)}</span>
        {count > 0 && (
          <span className="ml-2 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-on-accent" aria-hidden="true">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>
    );
  };
  return (
    <FloatingMenu x={x} y={y} alignRight className="top-bar-menu top-bar-overflow-menu min-w-[220px] animate-[top-bar-menu-in_0.12s_ease-out] rounded-xl border-line-strong bg-panel" label={t({ message: "More top bar buttons", comment: "Accessible label for the overflow menu opened by the top bar's More button" })} onClose={onClose}>
      {(pick) => (
        <>
          {acts.map(row(pick))}
          {acts.length > 0 && pages.length > 0 && <hr key="pages" role="separator" className="mx-1.5 my-[5px] border-0 border-t border-line" />}
          {pages.map(row(pick))}
          {expanded.length > 0 && <hr role="separator" className="mx-1.5 my-[5px] border-0 border-t border-line" />}
          <button type="button" role="menuitem" data-item className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] whitespace-nowrap focus-visible:bg-field-hover [:root:not([data-navigating])_&]:hover:bg-field-hover [&>svg]:shrink-0 [&>svg]:text-text-3" onClick={pick(onSettings)}>
            <SettingsIcon size={16} aria-hidden="true" />
            <span>
              <Trans comment="Menu item: opens Settings at the Top Bar section">Top bar settings</Trans>
            </span>
          </button>
        </>
      )}
    </FloatingMenu>
  );
}

/** A small menu at the pointer, kept in the window; Escape, a click away or a scroll closes it. */
function FloatingMenu({ x, y, alignRight = false, className, label: name, onClose, children }: { x: number; y: number; alignRight?: boolean; className: string; label: string; onClose: () => void; children: (pick: (go: () => void) => () => void) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  // The pointer's on the screen; the menu's place is in the page's pixels (zoom.ts).
  const [at, setAt] = useState({ left: x / zoom(), top: y / zoom() });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const z = zoom();
    const safe = safeAreaInsets();
    const [w, h] = [window.innerWidth / z, window.innerHeight / z];
    const [minL, maxR, minT, maxB] = [safe.left / z + 8, w - safe.right / z - 8, safe.top / z + 8, h - safe.bottom / z - 8];
    const desiredLeft = alignRight ? x / z - el.offsetWidth : x / z;
    setAt({ left: Math.max(minL, Math.min(desiredLeft, maxR - el.offsetWidth)), top: Math.max(minT, Math.min(y / z, maxB - el.offsetHeight)) });
    el.querySelector<HTMLElement>("[data-item]")?.focus({ preventScroll: true });
  }, [x, y, alignRight]);
  useEffect(() => {
    const away = (e: Event) => !box.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("blur", onClose);
    document.addEventListener("scroll", away, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("blur", onClose);
      document.removeEventListener("scroll", away, true);
    };
  }, [onClose]);
  const pick = (go: () => void) => () => (onClose(), go());
  return createPortal(
    <div ref={box} className={`menu floating fixed z-20 flex flex-col border p-1.5 shadow-[0_12px_30px_var(--shadow)] ${className}`} role="menu" aria-label={name} style={at} onKeyDown={menuArrows} onContextMenu={(e) => e.preventDefault()}>
      {children(pick)}
    </div>,
    document.body,
  );
}

/** A divider's right-click menu in Settings → Top Bar: Remove, in red. */
function DividerMenu({ x, y, onRemove, onClose }: { x: number; y: number; onRemove: () => void; onClose: () => void }) {
  return (
    <FloatingMenu x={x} y={y} className="top-bar-menu divider-menu min-w-0 rounded-xl border-[color-mix(in_srgb,#ef4444_45%,transparent)] bg-[color-mix(in_srgb,#ef4444_14%,var(--panel))]" label={t({ message: "Divider", comment: "Settings → Top Bar: a thin line between the top bar's buttons" })} onClose={onClose}>
      {(pick) => (
        <button type="button" role="menuitem" data-item className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] whitespace-nowrap text-[#f87171] hover:bg-[color-mix(in_srgb,#ef4444_22%,transparent)] focus-visible:bg-[color-mix(in_srgb,#ef4444_22%,transparent)] [&>svg]:shrink-0 [&>svg]:text-[#f87171]" onClick={pick(onRemove)}>
          <Trash2 size={16} aria-hidden="true" />
          <span>
            <Trans comment="Menu item: takes a divider out of the top bar">Remove</Trans>
          </span>
        </button>
      )}
    </FloatingMenu>
  );
}

/** The instructions, for what the player has: a controller, a touch screen, or a mouse and the keys. */
function TopBarHelp() {
  const { settings } = useLauncher();
  const pads = usePads();
  const labels = usePadLabels();
  if (pads.length && !settings.padOff) {
    const pad = withDefaults(settings.pad, DEFAULT_PAD);
    const confirm = pad.confirm[0] ? bindingLabel("pad", pad.confirm[0], labels) : "";
    const options = pad.options[0] ? bindingLabel("pad", pad.options[0], labels) : "";
    return (
      <Trans comment="Settings → Top Bar's instructions with a controller; {confirm} and {options} are its buttons, such as A and Y">
        Press {confirm} to show or hide a button in the top bar. To move one, press {options}, move it left or right, then press {confirm}. + adds a divider; move a divider onto + to remove it.
      </Trans>
    );
  }
  if (window.matchMedia("(pointer: coarse)").matches)
    return <Trans comment="Settings → Top Bar's instructions on a touch screen">Tap a button to show or hide it in the top bar. To move one, touch and hold it, then drag it. + adds a divider; drag a divider onto + to remove it.</Trans>;
  const keys = withDefaults(settings.keys, DEFAULT_KEYS);
  const options = keys.options[0] ? bindingLabel("keys", keys.options[0]) : "";
  return (
    <Trans comment="Settings → Top Bar's instructions with a mouse; {options} is a key, such as O">
      Click a button to show or hide it in the top bar. Drag a button to change its place, or press {options} on it, then the arrow keys and Enter. + adds a divider; drag a divider onto + to remove it.
    </Trans>
  );
}
