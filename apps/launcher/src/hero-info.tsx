import { Say as Sentences } from "./popup-text";
import { useLibraryView } from "./library-view";
import { plural, t } from "@lingui/core/macro";
import { i18n } from "@quiverlauncher/i18n";
import type { Detail, Entry } from "@quiverlauncher/api";
import { Fish, Snail, Worm, Origami, Ghost, Dog, Cat, Rabbit, Bird, Squirrel, Turtle, Rat, PawPrint, ListChecks, Compass, Anchor, Atom, Award, Bookmark, Brush, Clover, Crown, Dices, Ellipsis, Feather, Flag, Flame, FolderOpen, Gem, Gift, Globe, Hammer, HeartHandshake, Key, Leaf, Lightbulb, Medal, Magnet, Orbit, Shapes, Star, Radio, RefreshCw, Share2, Accessibility, Bug, Camera, Captions, Contrast, Cpu, Crosshair, FastForward, Focus, Gamepad, HardDrive, Headphones, Image, Joystick, Languages, Layers, Map, Maximize, Mic, Mountain, Mouse, Move3d, Music, Palette, Pause, Rewind, ScanLine, Shuffle, Skull, SlidersHorizontal, Smartphone, Sun, Swords, Timer, Tv, Vibrate, Wrench, ZoomIn, Check, Gauge, Keyboard, LayoutGrid, RectangleHorizontal, Save, Trophy, Type, Volume2, Cake, ChevronDown, CircleCheck, Clock, Cloud, CloudOff, Disc3, Download, Gamepad2, Heart, LoaderCircle, MessageCircle, MessagesSquare, Monitor, Package, PartyPopper, Pin, Play, Puzzle, Rocket, Sparkles, Telescope, Users, Zap } from "lucide-react";
import { OS_NAMES } from "@quiverlauncher/ui";
import { FaAndroid, FaApple, FaChrome, FaDiscord, FaGithub, FaLinux, FaPlaystation, FaReddit, FaSteam, FaTwitch, FaVrCardboard, FaWindows, FaXbox, FaYoutube } from "react-icons/fa6";
import { savesOn } from "./saves";
import { modSettings } from "./mods";
import { shortTitle } from "./feature-words";
import { Popover } from "./library";
import { describe } from "./describe";
import { earlyOffer, hasUpdate, updateFor, useLauncher } from "./store";
import { sound } from "./ui-sound";
import { versionLabel } from "./versions";
import { createPortal } from "react-dom";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties, createElement, type ReactNode } from "react";
import { native } from "./native";
import { useAppLinks } from "./detail";
import { HealthGlance } from "./feedback";

/**
 * At a glance, at the top right of an app's page: one thing at a time, fading into the next, said as a person would:
 * what players think, who made it and where to find them, what else they made, how alive it is.
 */

const DAY = 24 * 60 * 60 * 1000;
/** How long each shows: what players think, longer. */
const EVERY = 4000;
const HEALTH_EVERY = 7000;
/** A list's card (its features, what changed): long enough for its first pills, not every one. */
const LIST_FOR = 5500;
const FOLD_KEY = "app-hero-info-folded";
/** Where the kinds of card turned off for an app are kept, by its id. */
const OFF_KEY = "app-hero-info-off:";
/** Kinds turned off for every app (the library banners' right-click menu): OFF_KEY with this in place of an app's id. */
const EVERY_APP = "*";
/** Said as the kinds off for every app change, so each At a glance showing reads them again. */
export const GLANCE_OFF_CHANGED = "quiver-glance-off";
function readList(key: string): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(OFF_KEY + key) ?? "[]");
    return Array.isArray(kept) ? kept.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}
/** Off for this app, and off for every app. */
const readOff = (id: string) => [...new Set([...readList(id), ...readList(EVERY_APP)])];
/** The kinds off for every app. */
export const glanceOffEverywhere = () => readList(EVERY_APP);
/** Turns a kind on or off for every app. */
export function toggleGlanceEverywhere(kind: string) {
  const off = readList(EVERY_APP);
  localStorage.setItem(OFF_KEY + EVERY_APP, JSON.stringify(off.includes(kind) ? off.filter((k) => k !== kind) : [...off, kind]));
  window.dispatchEvent(new Event(GLANCE_OFF_CHANGED));
}
/** Every kind of card, for the banners' menu: its id, icon and name. */
export const GLANCE_KINDS = () => ["install", "health", "changes", "lists", "alive", "time", "saves", "mods", "talk", "based", "runs", "meet-community", "meet-site", "meet-tips", "others", "pioneer", "milestone"].map((k) => [k, ...kindLabel(k)] as const);
/** A card's kind: its copy's facts are one, the description's lists one, each other its own. */
const kindOf = (id: string) => (id.startsWith("install") ? "install" : id.startsWith("list") ? "lists" : id.startsWith("changes") ? "changes" : id);
/** Each kind's name and icon in the box's right-click menu. */
function kindLabel(kind: string): [ReactNode, string] {
  const names: Record<string, [ReactNode, string]> = {
    install: [<Package key="i" size={15} />, t({ message: "Your copy", comment: "At a glance's right-click menu: the cards about the player's installed copy (updates…)" })],
    health: [<Heart key="i" size={15} />, t({ message: "What players think", comment: "At a glance's right-click menu: the reviews card" })],
    "meet-community": [<Users key="i" size={15} />, t({ message: "Community", comment: "At a glance's right-click menu: the community (Discord…) card" })],
    "meet-site": [<Telescope key="i" size={15} />, t({ message: "Website", comment: "At a glance's right-click menu: the developer's website card" })],
    "meet-tips": [<Heart key="i" size={15} />, t({ message: "Tips & support", comment: "At a glance's right-click menu: the tip the developer card" })],
    others: [<Sparkles key="i" size={15} />, t({ message: "More from them", comment: "At a glance's right-click menu: the developer's other projects card" })],
    alive: [<Clock key="i" size={15} />, t({ message: "How active it is", comment: "At a glance's right-click menu: the recent updates card" })],
    time: [<Gamepad2 key="i" size={15} />, t({ message: "Play time", comment: "At a glance's right-click menu" })],
    saves: [<Cloud key="i" size={15} />, t({ message: "Cloud saves", comment: "At a glance's right-click menu" })],
    mods: [<Wrench key="i" size={15} />, t({ message: "Mods", comment: "At a glance's right-click menu" })],
    talk: [<MessagesSquare key="i" size={15} />, t({ message: "Discussions", comment: "At a glance's right-click menu" })],
    based: [<Disc3 key="i" size={15} />, t({ message: "Game it needs", comment: "At a glance's right-click menu: the card for the game it's based on" })],
    runs: [<Monitor key="i" size={15} />, t({ message: "Where it runs", comment: "At a glance's right-click menu" })],
    pioneer: [<Zap key="i" size={15} />, t({ message: "Pioneer mode", comment: "At a glance's right-click menu" })],
    milestone: [<PartyPopper key="i" size={15} />, t({ message: "Milestones", comment: "At a glance's right-click menu: new on Quiver, its birthday" })],
    changes: [<Sparkles key="i" size={15} />, t({ message: "Changelog", comment: "At a glance's right-click menu: the cards about what releases changed" })],
    lists: [<ListChecks key="i" size={15} />, t({ message: "Features", comment: "At a glance's right-click menu: the cards for the features lists" })],
  };
  return names[kind] ?? [<Sparkles key="i" size={15} />, kind];
}

/** "3 days ago", "2 months ago", in the player's language. */
function ago(ms: number) {
  const fmt = new Intl.RelativeTimeFormat(i18n.locale, { numeric: "auto" });
  const days = Math.round((ms - Date.now()) / DAY);
  if (Math.abs(days) < 30) return fmt.format(days, "day");
  if (Math.abs(days) < 365) return fmt.format(Math.round(days / 30), "month");
  return fmt.format(Math.round(days / 365), "year");
}

type Card = { id: string; /** How long it stays, where not the usual. */ ms?: number; long?: boolean; /** Shown more often: an update, one on its way. */ spot?: boolean; /** First of all, and shown more often: an update to play or get, a big one, one after a long quiet spell. */ top?: boolean; key?: string; node: ReactNode };

/** One of them: its icon in a soft circle, a line or two, and what to do about it. */
function Say({ icon, title, children, action, keys, onTitle, fallback }: { icon: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode; /** Its key words (a version, a time, a count), highlighted. */ keys?: (string | number | undefined)[]; /** A click on its title (and its +N). */ onTitle?: () => void; /** Its title when the first doesn't fit whole (cut off with "…"): "What changed". */ fallback?: ReactNode }) {
  // A title that doesn't fit whole: its shorter one (fallback); still too long, or none, on two lines. Never cut off.
  const head = useRef<HTMLParagraphElement>(null);
  const [fit, setFit] = useState<0 | 1 | 2>(0);
  useLayoutEffect(() => setFit(0), [title]);
  useLayoutEffect(() => {
    const p = head.current;
    if (!p || fit === 2) return;
    const words = p.querySelector<HTMLElement>(".glance-title-words") ?? p;
    if (words.scrollWidth > words.clientWidth + 1) setFit(fit === 0 && fallback ? 1 : 2);
  });
  const cut = fit > 0;
  return (
    <div className="glance-say">
      <span className="glance-say-icon">{icon}</span>
      <p ref={head} className="glance-say-title" data-wrap={fit === 2 || undefined} data-link={onTitle ? "" : undefined} role={onTitle ? "button" : undefined} tabIndex={onTitle ? 0 : undefined} onClick={onTitle} onKeyDown={onTitle ? (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onTitle()) : undefined}>
        {cut && fallback ? fallback : title}
      </p>
      {children && <p className="glance-say-text">{typeof children === "string" ? <Sentences lines join={false} keys={keys}>{children}</Sentences> : children}</p>}
      {action && <div className="glance-say-actions">{action}</div>}
    </div>
  );
}

/** A feature's icon, by its words. */
const FEATURE_ICONS: [RegExp, ComponentType<{ size?: number }>][] = [
  // Names first (their own logos), then the most particular.
  [/discord/i, FaDiscord],
  [/steam/i, FaSteam],
  [/twitch|stream/i, FaTwitch],
  [/youtube/i, FaYoutube],
  [/github|open.?source/i, FaGithub],
  [/xbox/i, FaXbox],
  [/playstation|dualsense|dualshock|ps[45]\b/i, FaPlaystation],
  [/android/i, FaAndroid],
  [/apple|macos|\bmac\b|ios\b/i, FaApple],
  [/linux/i, FaLinux],
  [/windows/i, FaWindows],
  [/reddit/i, FaReddit],
  [/\bvr\b|virtual reality|headset/i, FaVrCardboard],
  [/browser|web\b/i, FaChrome],
  [/presence|status|now playing/i, Radio],
  [/share|clip|screenshot/i, Share2],
  [/update|auto.?update/i, RefreshCw],
  [/cloud/i, Cloud],
  [/z.?target|lock.?on|targeting|aim|crosshair|reticle/i, Crosshair],
  [/gyro|motion control|tilt/i, Move3d],
  [/rumble|vibrat|haptic/i, Vibrate],
  [/mouse/i, Mouse],
  [/keyboard|key ?bind|rebind|remap/i, Keyboard],
  [/twin.?stick|analog|joystick|camera stick/i, Joystick],
  [/controller|controls?\b|gamepad|dualsense|switch pro|button|input/i, Gamepad2],
  [/camera|free.?cam|first.?person|view/i, Camera],
  [/ultrawide|widescreen|aspect|16:9|21:9/i, RectangleHorizontal],
  [/fullscreen|window(ed)?\b|borderless/i, Maximize],
  [/\b(4k|8k)\b|resolution|\bhd\b|upscal|internal res/i, ZoomIn],
  [/anti.?alias|msaa|\baf\b|anisotrop|sharp/i, Focus],
  [/shader|lighting|shadow|bloom|reflect/i, Sun],
  [/crt|scanline|filter/i, ScanLine],
  [/texture|pack|hd asset|remaster/i, Image],
  [/color|colour|palette|hdr|contrast|brightness|gamma/i, Contrast],
  [/draw distance|lod|detail|fog/i, Mountain],
  [/interpolat|frame.?gen|smooth/i, Layers],
  [/fps|frame ?rate|uncapped|high.?refresh|hz\b/i, Gauge],
  [/load(ing)? time|fast boot|instant/i, Zap],
  [/native|compil|recomp|machine code|cpu/i, Cpu],
  [/speed|turbo|fast.?forward/i, FastForward],
  [/rewind|undo/i, Rewind],
  [/pause/i, Pause],
  [/save state|quick.?save|save anywhere/i, HardDrive],
  [/save|checkpoint/i, Save],
  [/achiev|trophy|trophies/i, Trophy],
  [/cheat|debug|dev ?mode/i, Bug],
  [/setting|option|config|tweak|toggle/i, SlidersHorizontal],
  [/fix|bug ?fix|patch/i, Wrench],
  [/music|soundtrack|ost/i, Music],
  [/voice|dialog|mic/i, Mic],
  [/surround|spatial|headphone|3d audio/i, Headphones],
  [/audio|sound|volume/i, Volume2],
  [/subtitle|caption/i, Captions],
  [/language|translat|locali[sz]/i, Languages],
  [/font|text|typeface/i, Type],
  [/accessib|colou?r.?blind|assist/i, Accessibility],
  [/map|minimap|waypoint/i, Map],
  [/hud|menu|\bui\b|interface|screen/i, LayoutGrid],
  [/online|multiplayer|co-?op|netplay|split.?screen/i, Users],
  [/mod\b|mods|plugin|custom/i, Wrench],
  [/combat|fight|sword|battle/i, Swords],
  [/difficult|hard mode|challenge/i, Skull],
  [/random|rando/i, Shuffle],
  [/time|clock|day.?night/i, Timer],
  [/mobile|phone|touch|android|ios/i, Smartphone],
  [/steam ?deck|handheld|portable/i, Gamepad],
  [/tv|couch|big ?picture/i, Tv],
  [/linux|windows|mac\b|cross.?platform/i, Monitor],
  [/graphic|visual|render|vector/i, Palette],
  [/new|extra|bonus|secret/i, Sparkles],
  [/quality of life|\bqol\b|convenien/i, HeartHandshake],
  [/^more$/i, Ellipsis],
  [/portable|install|launcher/i, Package],
  [/manager|import|drag/i, FolderOpen],
  [/online|server|network/i, Globe],
];
/** A category of features' icon, by what kind of list it is. */
const CATEGORY_ICONS: [RegExp, ComponentType<{ size?: number }>][] = [
  [/control|input|gamepad|keyboard|mouse/i, Gamepad2],
  [/widescreen|ultrawide|aspect/i, RectangleHorizontal],
  [/graphic|visual|display|video|\bhd\b|render|resolution|look/i, Monitor],
  [/performance|fps|speed|smooth/i, Gauge],
  [/audio|sound|music/i, Volume2],
  [/quality of life|\bqol\b|convenien|comfort/i, HeartHandshake],
  [/texture|pack/i, Image],
  [/mod|custom|plugin/i, Wrench],
  [/online|multiplayer|co-?op|netplay/i, Users],
  [/accessib/i, Accessibility],
  [/camera/i, Camera],
  [/language|translat|locali/i, Languages],
  [/save/i, Save],
  [/setting|option|config/i, SlidersHorizontal],
  [/tool|debug|developer/i, Wrench],
  [/gameplay|combat|battle/i, Swords],
  [/platform|system|port/i, Cpu],
  [/achiev/i, Trophy],
  [/extra|bonus|new/i, Gift],
  [/^more$/i, Ellipsis],
  [/feature|highlight/i, Sparkles],
];

/**
 * A category's icon: by its name, else the icon most of its features have; the first not taken by the ones beside it.
 */
export function categoryIcon(title: string, items: string[], taken?: Set<ComponentType<{ size?: number }>>) {
  const free = (icon: ComponentType<{ size?: number }>) => !taken?.has(icon);
  const byName = CATEGORY_ICONS.filter(([words]) => words.test(title)).map(([, icon]) => icon);
  const counts = new globalThis.Map<ComponentType<{ size?: number }>, number>();
  for (const item of items) {
    const icon = featureIcon(item);
    if (!SPARE_ICONS.includes(icon)) counts.set(icon, (counts.get(icon) ?? 0) + 1);
  }
  const byItems = [...counts].sort((a, b) => b[1] - a[1]).map(([icon]) => icon);
  const icon = [...byName, ...byItems].find(free) ?? featureIcon(title, taken);
  taken?.add(icon);
  return icon;
}

/** Icons for a feature its words don't match: picked by its words, so the same one gets the same. */
const SPARE_ICONS: ComponentType<{ size?: number }>[] = [Sparkles, Star, Gem, Lightbulb, Flag, Compass, Rocket, Shapes, Flame, Leaf, Feather, Award, Gift, Magnet, Key, Bookmark, Atom, Brush, Hammer, Orbit, Clover, Crown, Dices, Medal];

/**
 * A feature's icon, by its words: the first that fits and isn't taken yet (by the others beside it), else a spare one.
 * Never a plain tick.
 */
export function featureIcon(item: string, taken?: Set<ComponentType<{ size?: number }>>) {
  const free = (icon: ComponentType<{ size?: number }>) => !taken?.has(icon);
  // Its name first ("Twin-stick gyro"), then the rest of its words ("…Steam Deck").
  const name = item.replace(/\s*\([^)]*\)/g, "").split(/:\s|\s[—–-]\s/)[0];
  const matching = (text: string) => FEATURE_ICONS.filter(([words]) => words.test(text)).map(([, icon]) => icon);
  const fits = [...new Set([...matching(name), ...matching(item)])];
  let hash = 0;
  for (const ch of item) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const spares = SPARE_ICONS.map((_, i) => SPARE_ICONS[(hash + i) % SPARE_ICONS.length]);
  const icon = fits.find(free) ?? spares.find(free) ?? fits[0] ?? spares[0];
  taken?.add(icon);
  return icon;
}

const PILL_EVERY = 2000;
/** How fast a lit pill's long words scroll, in pixels a second. */
const SCROLL_SPEED = 22;
/** The longest a lit pill's words scroll, in seconds. */
const MAX_SCROLL = 4;
/** How long a pill stays lit: its words' scroll (after a pause), and a moment to read the end. */
const litTime = (over: number) => (over > 1 ? Math.max(PILL_EVERY, 350 + (over / SCROLL_SPEED) * 1000 + 1300) : PILL_EVERY);
/** Before it's measured: about how far a pill's words run past it. */

/** Changes as pills with a short name over what it says: "Crash on load" over "Fixed a crash when loading a save". */
/** Where At a glance is small (a library banner's): at most this many of a card's items shown at a time. */
export const GlanceRows = createContext<number | undefined>(undefined);

function GlanceDetails({ items, rows: asked }: { items: string[]; /** Where its card is cramped: this many at a time, scrolling up one by one (the top one fading away). */ rows?: number }) {
  const few = useContext(GlanceRows);
  const rows = few ? Math.min(asked ?? few, few) : asked;
  const shown = items.slice(0, 3);
  const [lit, setLit] = useState(0);
  useEffect(() => {
    if (shown.length < 2) return;
    const turn = setInterval(() => setLit((i) => (i + 1) % shown.length), 2600);
    return () => clearInterval(turn);
  }, [shown.length]);
  // A few at a time: the list moved up so the one lit is at the top, its box as tall as those it shows.
  const list = useRef<HTMLUListElement>(null);
  const [view, setView] = useState<{ y: number; h: number } | null>(null);
  const windowed = Boolean(rows && shown.length > rows);
  const top = windowed ? Math.min(lit, shown.length - rows!) : 0;
  useLayoutEffect(() => {
    const el = list.current;
    if (!el || !windowed) return setView(null);
    const kids = [...el.children] as HTMLElement[];
    const first = kids[top];
    const last = kids[top + rows! - 1];
    if (first && last) setView({ y: first.offsetTop - kids[0].offsetTop, h: last.offsetTop + last.offsetHeight - first.offsetTop });
  }, [top, windowed, rows, items]);
  const ul = (
    <ul ref={list} className="glance-pills glance-details" style={windowed && view ? { transform: `translateY(${-view.y}px)` } : undefined}>
      {shown.map((item, i) => {
        // A short name of two or three words, over all it says.
        const name = shortTitle(item);
        // A heading over its own points ends on a colon: not shown.
        const words = item.replace(/\s*:\s*$/, "");
        const Icon = featureIcon(item);
        return (
          <li key={i} data-lit={lit === i || undefined} data-out={(windowed && (i < top || i >= top + rows!)) || undefined} style={{ "--i": i } as CSSProperties}>
            <Icon size={18} />
            <span className="glance-detail-words">
              <b>{name}</b>
              {words.toLowerCase() !== name.toLowerCase() && <small>{words}</small>}
            </span>
          </li>
        );
      })}
    </ul>
  );
  return windowed ? (
    <div className="glance-details-window" style={view ? { height: view.h } : undefined}>
      {ul}
    </div>
  ) : (
    ul
  );
}

/** A card's title with how many more there are than it shows, in a round bubble beside it. */
const withMore = (title: string, more: number) => (more > 0 ? <><span className="glance-title-words">{title}</span><span className="glance-more">+{more}</span></> : title);

/** A list's items as pills, each with its icon, coming in one after another from the left (and leaving to the right). */
function GlancePills({ items }: { items: string[] }) {
  // One at a time, each in turn: lit up and bigger, then back, and the next.
  const shownCount = Math.min(items.length, useContext(GlanceRows) ?? 5);
  const [turn, setLit] = useState(-1);
  // The one under the pointer lit instead, for as long as it's there.
  const [hovered, setHovered] = useState<number | null>(null);
  const lit = hovered ?? turn;
  // The lit one's icon and words, each wandering on its own about where it sits: never the same path twice.
  useEffect(() => {
    const pill = list.current?.children[lit] as HTMLElement | undefined;
    if (!pill || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const parts = [pill.querySelector("svg"), pill.querySelector<HTMLElement>(".glance-pill-text")].filter(Boolean) as (HTMLElement | SVGElement)[];
    // Each part, each way: a few slow waves at odd speeds, added up, so it never repeats.
    const waves = parts.map(() => Array.from({ length: 3 }, () => Array.from({ length: 3 }, () => ({ speed: 0.4 + Math.random() * 0.9, phase: Math.random() * 6.3 }))));
    const wander = (w: { speed: number; phase: number }[], s: number) => w.reduce((sum, { speed, phase }) => sum + Math.sin(s * speed + phase), 0) / w.length;
    let frame = 0;
    const tick = (now: number) => {
      const s = now / 1000;
      parts.forEach((part, k) => {
        const [x, y, r] = waves[k];
        // The words a little further and a little tilted, so they plainly drift too.
        part.style.translate = `${(wander(x, s) * (k === 0 ? 2.6 : 4)).toFixed(2)}px ${(wander(y, s) * (k === 0 ? 2.8 : 3.4)).toFixed(2)}px`;
        part.style.rotate = `${(wander(r, s) * (k === 0 ? 9 : 3)).toFixed(1)}deg`;
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      for (const part of parts) {
        part.style.translate = "";
        part.style.rotate = "";
      }
    };
  }, [lit]);
  useEffect(() => {
    // In a random order, each in turn once, never the same one twice running.
    let order: number[] = [];
    let last = -1;
    const start = setTimeout(function step() {
      if (!order.length) {
        order = Array.from({ length: shownCount }, (_, k) => k).sort(() => Math.random() - 0.5);
        if (order[0] === last && order.length > 1) order.push(order.shift()!);
      }
      last = order.shift()!;
      setLit(last);
      // Long enough for its words to scroll slowly through, and a moment at the end.
      timer = setTimeout(step, litTime(overs.current[last] ?? 0));
    }, 700);
    let timer = start;
    return () => clearTimeout(timer);
  }, [shownCount]);
  // How far each one's words run past its pill: that far they scroll while it's lit.
  const list = useRef<HTMLUListElement>(null);
  const overs = useRef<number[]>([]);
  useLayoutEffect(() => {
    for (const [k, box] of [...(list.current?.querySelectorAll<HTMLElement>(".glance-pill-text") ?? [])].entries()) {
      // As far as it scrolls in 4 seconds at most: a long one needn't reach its end.
      const over = Math.min((box.firstElementChild as HTMLElement).scrollWidth - box.clientWidth, SCROLL_SPEED * MAX_SCROLL);
      box.style.setProperty("--over", `${Math.max(0, over)}px`);
      box.style.setProperty("--scroll-time", `${Math.max(0, over) / SCROLL_SPEED}s`);
      overs.current[k] = Math.max(0, over);
      box.toggleAttribute("data-over", over > 1);
    }
  }, [items]);
  return (
    <ul ref={list} className="glance-pills" data-few={items.length <= 3 || undefined}>
      {items.slice(0, 5).map((item, i) => {
        // "High-FPS Playback: Smooth…": its name only. ("16:9" isn't a name.)
        const words = item.match(/^([^:]{2,30}):\s+.+$/)?.[1] ?? item;
        const Icon = featureIcon(item);
        return (
          <li key={i} data-lit={lit === i || undefined} style={{ "--i": i } as CSSProperties} onPointerEnter={() => setHovered(i)} onPointerLeave={() => setHovered((h) => (h === i ? null : h))}>
            <Icon size={18} />
            <span className="glance-pill-text">
              <span>{words}</span>
            </span>
          </li>
        );
      })}
      {items.length > 5 && <li className="glance-pills-more" style={{ "--i": 5 } as CSSProperties}>+{items.length - 5}</li>}
    </ul>
  );
}

/** A list's card title, by what kind of list it is: "Play better with Custom Controls". */
function listTitle(raw: string) {
  // Inside a sentence, its name in the sentence's case: "Quality of Life" as "quality of life", "Ultra HD" and names
  // (Discord, Steam…) kept as they are.
  const name = sentenceCase(raw);
  // Its kind's words with its name, where that fits on one row; else its kind's own short words.
  const fit = (withName: string, alone: string) => (withName.length <= 26 ? withName : alone);
  if (/control|input|keyboard|gamepad|controller/i.test(raw)) return fit(t({ message: `Play better with ${name}`, comment: "At a glance: a list of control features from the description" }), t({ message: "Play your way", comment: "At a glance: a list of control features, short" }));
  if (/widescreen|hd\b|graphic|visual|resolution|display|render/i.test(raw)) return fit(t({ message: `Looking sharp in ${name}`, comment: "At a glance: a list of graphics features from the description" }), t({ message: "Looking sharp", comment: "At a glance: a list of graphics features, short" }));
  if (/fps|performance|speed/i.test(raw)) return t({ message: "Smooth as butter", comment: "At a glance: a list of performance features" });
  if (/audio|sound|music/i.test(raw)) return fit(t({ message: `Sounds better with ${name}`, comment: "At a glance: a list of audio features from the description" }), t({ message: "Sounds great", comment: "At a glance: a list of audio features, short" }));
  if (/quality of life|qol|convenien/i.test(raw)) return t({ message: "Little comforts", comment: "At a glance: a list of quality-of-life features" });
  if (/mod|custom/i.test(raw)) return t({ message: "Make it yours", comment: "At a glance: a list of mod and customisation features" });
  if (/online|multiplayer|co-?op|netplay/i.test(raw)) return t({ message: "Play together", comment: "At a glance: a list of multiplayer features" });
  if (/^features$/i.test(raw)) return t({ message: "Packed with goodies", comment: "At a glance: a list of features from the description" });
  return fit(t({ message: `Check out ${name}`, comment: "At a glance: one of the lists in the app's description (its features…)" }), raw.length <= 26 ? raw : t({ message: "Worth a look", comment: "At a glance: a list of features with a long name, short" }));
}

/** Names kept as written inside a sentence. */
const PROPER = /^(?:discord|steam|vulkan|xbox|playstation|dualsense|switch|nintendo|linux|windows|mac|macos|android|ios|gamebanana|github|twitch|youtube|opengl|directx)$/i;
/** A title-cased name as it reads inside a sentence: small letters, but for short forms (HD, FPS) and names. */
function sentenceCase(text: string) {
  return text
    .split(/(\s+)/)
    .map((word) => (/^[A-Z][a-z']+$/.test(word) && !PROPER.test(word) ? word.toLowerCase() : word))
    .join("");
}

/** A fix in a changelog, by its words. */
const FIX = /\bfix|bug|crash|issue|resolv|correct|patch|no longer|regression/i;
/** A changelog's lines worth saying: its list items (else its sentences), plain, short, not links or credits. */
export function changeLines(notes: string) {
  const plain = (s: string) =>
    s
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, "")
      .replace(/[*_`~]+/g, "")
      .replace(/\s*\((?:#\d+|by @?[\w-]+|@[\w-]+)[^)]*\)/g, "")
      .replace(/\s+(?:by|in) @?[\w-]+(?: in \S+)?$/i, "")
      .replace(/https?:\/\/\S+/g, "")
      .trim();
  // What a player would call a change: not notices, code, downloads or credits (below), each said plainly.
  const body = keptChangeText(notes);
  const items = [...body.matchAll(/^ {0,3}[-*+]\s+(.+)$/gm)].map((m) => plain(m[1]));
  const lines = items.length ? items : body.split(/\n+/).flatMap((p) => (/^#/.test(p) ? [] : plain(p).split(/(?<=[.!])\s+/)));
  const seen = new Set<string>();
  return lines
    .map(tidyChange)
    .filter((l): l is string => {
      if (!l || l.length <= 3 || l.length > 120 || !/\p{L}{3}/u.test(l) || NOT_A_CHANGE.test(l)) return false;
      const key = l.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** Chapters of release notes that aren't changes: how to get it, what's known broken, who helped, its files. */
const NOT_CHANGES = /download|install|how to|getting started|setup|asset|checksum|sha|hash|known issues|known bugs|contributors|thanks|credits|notes?$|requirements|full changelog|support|sponsor/i;
/** Lines that aren't changes: notices about the build, pointers elsewhere, housekeeping. */
const NOT_A_CHANGE = new RegExp(
  [
    "^(?:full changelog|what'?s changed|new contributors|contributors|thanks|thank you|download|sha|checksum|changelog|release notes|assets)\\b",
    "\\b(?:test|testing|nightly|pre-?release|dev(?:elopment)?|in-development|experimental|unstable|automated|ci|beta|alpha) (?:build|release|version)\\b",
    "\\bnot (?:meant|intended|recommended|ready) for\\b|\\bat your own risk\\b|\\bback ?up your\\b|\\bplease (?:report|read|note)\\b",
    "\\bbuilt (?:from|on|at) (?:commit|branch)\\b|\\bthis (?:release|build|version) (?:is|was|contains|includes)\\b",
    "\\bsee (?:below|above|the readme|the wiki|the docs)\\b|\\b(?:read|check) the (?:readme|wiki|docs)\\b",
    "^merge (?:pull request|branch|remote)\\b|^bump(?:ed)? (?:version|to)\\b|^(?:release|version) v?\\d|^v?\\d+(?:\\.\\d+)+$",
    "^[0-9a-f]{7,40}\\b",
  ].join("|"),
  "i",
);

/** Release notes without what isn't a change: comments, code, quoted notices ("> [!WARNING]…"), and chapters (NOT_CHANGES). */
function keptChangeText(notes: string) {
  const out: string[] = [];
  let fence = false;
  let skipLevel = 0;
  for (const raw of notes.replace(/\r\n/g, "\n").replace(/<!--[\s\S]*?-->/g, "").split("\n")) {
    if (/^\s*(```|~~~)/.test(raw)) {
      fence = !fence;
      continue;
    }
    if (fence || /^\s*>/.test(raw) || /^\s*\[!\w+\]/.test(raw)) continue;
    const heading = raw.match(/^(#{1,6})\s+(.*)$/) ?? raw.match(/^\s*(?:\*\*|__)()([^*_]{2,40})(?:\*\*|__):?\s*$/);
    if (heading) {
      const level = heading[1].length || 6;
      if (skipLevel && level > skipLevel) continue;
      skipLevel = NOT_CHANGES.test(heading[2]) ? level : 0;
      out.push(raw);
      continue;
    }
    if (!skipLevel) out.push(raw);
  }
  return out.join("\n");
}

/** A change said plainly: no "feat:"/"fix(ui):" tags (housekeeping ones dropped), no marks before it, a capital first. */
function tidyChange(line: string) {
  let l = line.replace(/^[\s>\-*+•·:|[\]()]+/, "").trim();
  const tag = l.match(/^(feat|feature|fix|perf|chore|ci|docs?|test|tests|refactor|style|build|deps|bump|release|meta|wip)(?:\([^)]*\))?!?:\s+/i);
  if (tag) {
    if (/^(?:chore|ci|docs?|test|tests|refactor|style|build|deps|bump|release|meta|wip)$/i.test(tag[1])) return "";
    // A fix stays one ("fix: crash on load" as "Fixed crash on load"), so it's still counted with the fixes.
    l = (/^fix$/i.test(tag[1]) && !/^fix/i.test(l.slice(tag[0].length)) ? "Fixed " : "") + l.slice(tag[0].length);
  }
  l = l.replace(/[\s.;,]+$/, "");
  return l.charAt(0).toUpperCase() + l.slice(1);
}

/** A controller's buttons and sticks, as the backdrop of the cards about playing. */
const PAD_GLYPHS: (string | ComponentType<{ size?: number; className?: string }>)[] = ["A", "B", "X", "Y", "L", "R", "ZL", "ZR", "+", "−", Gamepad2, Joystick, Mouse, Keyboard, Crosshair];

/**
 * The cards about playing: a controller's buttons (A, B, X, Y, shoulders, sticks…) scattered about, each now and then
 * lighting up, as if pressed, at its own odd times; dimmer behind the card's words.
 */
function GlanceButtons() {
  const [buttons] = useState(() =>
    Array.from({ length: 12 }, (_, i) => ({
      left: (i % 3) * 33 + (Math.floor(i / 3) % 2) * 14 + Math.random() * 8 - 2,
      top: Math.floor(i / 3) * 25 + 3 + Math.random() * 8,
      glyph: PAD_GLYPHS[(i * 7 + Math.floor(Math.random() * 4)) % PAD_GLYPHS.length],
      every: 3.4 + Math.random() * 5.5,
      after: -Math.random() * 8,
    })),
  );
  return (
    <div className="glance-bg glance-bg-chat glance-bg-pad" aria-hidden="true">
      {buttons.map((b, i) => (
        <span
          key={i}
          className="glance-chat-msg glance-pad-button"
          data-behind={(b.top > 26 && b.top < 72) || undefined}
          data-word={typeof b.glyph === "string" || undefined}
          style={{ left: `${b.left}%`, top: `${b.top}%`, animationDuration: `${b.every}s`, animationDelay: `${b.after}s` }}
        >
          {typeof b.glyph === "string" ? b.glyph : createElement(b.glyph, { size: 16 })}
        </span>
      ))}
    </div>
  );
}

/** Its people's faces: animals (and a ghost), never a plain round one. */
const CHAT_FACES: ComponentType<{ size?: number; className?: string }>[] = [Dog, Cat, Rabbit, Bird, Squirrel, Turtle, Rat, PawPrint, Fish, Snail, Bug, Worm, Origami, Ghost];

/**
 * The community card's backdrop: little chat messages scattered about, each now and then lighting up and swelling a little,
 * at its own odd times, as if just sent.
 */
function GlanceChat() {
  const [messages] = useState(() =>
    // Spread over the whole box: a loose grid, each nudged about in its own spot.
    // Bigger (app.css), so fewer and further apart: 5 rows of 2, staggered.
    Array.from({ length: 10 }, (_, i) => ({
      left: (i % 2) * 52 + (Math.floor(i / 2) % 2) * 16 - 2 + Math.random() * 8,
      top: Math.floor(i / 2) * 20 + 2 + Math.random() * 6,
      // Two lines, one, or a short one ("lol").
      lines: ((kind) => (kind < 0.4 ? [40 + Math.random() * 50, 24 + Math.random() * 40] : kind < 0.75 ? [40 + Math.random() * 50] : [14 + Math.random() * 16]))(Math.random()),
      // Now and then an animal for a face, as people have.
      // Each an animal for a face (no two beside each other the same).
      face: CHAT_FACES[(i * 5 + Math.floor(Math.random() * 3)) % CHAT_FACES.length],
      every: 3.2 + Math.random() * 5.5,
      after: -Math.random() * 8,
    })),
  );
  return (
    <div className="glance-bg glance-bg-chat" aria-hidden="true">
      {messages.map((m, i) => (
        <span key={i} className="glance-chat-msg" data-one={m.lines.length === 1 || undefined} data-behind={(m.top > 26 && m.top < 72) || undefined} style={{ left: `${m.left}%`, top: `${m.top}%`, animationDuration: `${m.every}s`, animationDelay: `${m.after}s` }}>
          {m.face ? createElement(m.face, { size: 15, className: "glance-chat-face" }) : <i />}
          <span>
            {m.lines.map((w, k) => (
              <b key={k} style={{ width: `${w}px` }} />
            ))}
          </span>
        </span>
      ))}
    </div>
  );
}

/**
 * Each card's own quiet moving backdrop, behind its words: its versions scrolling by (your copy), chat bubbles rising
 * (who made it), hearts floating up (tips), the other projects drifting past (more from them), a year of releases as
 * bars rising and falling (how alive it is). What players think has its own bubbles.
 */
function GlanceBg({ card, releases, have, others }: { card: string; releases: { version: string; releasedAt: number }[]; have?: string; others: Entry[] }) {
  if (card.startsWith("install") || card.startsWith("changes")) {
    const rows = (releases.length ? releases : have ? [{ version: have, releasedAt: 0 }] : []).slice(0, 8);
    if (!rows.length) return null;
    const list = (copy: number) =>
      rows.map((r, i) => (
        <span key={`${copy}-${i}`} className="glance-bg-row" data-have={(have && versionLabel(r.version) === versionLabel(have)) || undefined} style={{ marginLeft: `${(i % 3) * 14}px` }}>
          <Package size={13} />
          <b>{versionLabel(r.version)}</b>
          {r.releasedAt ? <small>{ago(r.releasedAt)}</small> : null}
        </span>
      ));
    return (
      <div className="glance-bg glance-bg-list" aria-hidden="true">
        <div className="glance-bg-scroll" style={{ animationDuration: `${Math.max(10, rows.length * 2.5)}s` }}>
          {list(0)}
          {list(1)}
        </div>
      </div>
    );
  }
  if (card === "meet-community") return <GlanceChat />;
  // Playing: its time played, the game it needs, its controls.
  if (card === "time" || card === "based" || /^list-\d+-controls$/.test(card)) return <GlanceButtons />;
  if (card.startsWith("meet")) {
    const Icon = card === "meet-tips" ? Heart : MessageCircle;
    return (
      <div className="glance-bg glance-bg-float" data-card={card} aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => (
          <Icon key={i} size={12 + ((i * 7) % 4) * 5} style={{ left: `${4 + ((i * 37) % 88)}%`, animationDelay: `${-((i * 1.3) % 7)}s`, animationDuration: `${6 + ((i * 5) % 4)}s` }} />
        ))}
      </div>
    );
  }
  if (card === "others" && others.length) {
    const names = others.map((o) => o.name);
    const lane = (n: number) => (
      <div key={n} className="glance-bg-lane" style={{ animationDuration: `${16 + n * 6}s`, animationDirection: n % 2 ? "reverse" : "normal" }}>
        {[...names, ...names, ...names, ...names].map((name, i) => (
          <span key={i}>{name}</span>
        ))}
      </div>
    );
    return (
      <div className="glance-bg glance-bg-lanes" aria-hidden="true">
        {[0, 1, 2].map(lane)}
      </div>
    );
  }
  if (card === "alive") {
    // Releases in each of the last 12 months.
    const months = Array.from({ length: 12 }, (_, i) => releases.filter((r) => Math.floor((Date.now() - r.releasedAt) / (30 * DAY)) === 11 - i).length);
    const most = Math.max(1, ...months);
    return (
      <div className="glance-bg glance-bg-bars" aria-hidden="true">
        {months.map((n, i) => (
          <span key={i} style={{ height: `${12 + (n / most) * 70}%`, animationDelay: `${-i * 0.35}s` }} />
        ))}
      </div>
    );
  }
  return null;
}

export function HeroInfo({
  entry,
  detail,
  releases,
  others,
  onOpenApp,
  onOpenRelease,
  icon,
}: {
  entry: Entry;
  detail: Detail | null | undefined;
  releases?: { version: string; releasedAt: number; notes?: string }[];
  /** Other apps by the same developer, in the catalog. */
  others: Entry[];
  onOpenApp: (entry: Entry) => void;
  /** Releases, with this version open. */
  onOpenRelease?: (version: string) => void;
  /** Beside its title, after the telescope: the app's icon (on a library banner). */
  icon?: ReactNode;
}) {
  const links = useAppLinks(entry, detail);
  const dev = entry.developer?.name;
  const newest = releases?.[0]?.releasedAt ?? entry.verified?.releasedAt;
  const lately = releases?.filter((r) => Date.now() - r.releasedAt < 90 * DAY).length ?? 0;

  const cards: Card[] = [];
  // On a library banner (its items cut short there).
  const onBanner = useContext(GlanceRows) !== undefined;
  const { installs, jobs, catalog, client } = useLauncher();
  const install = installs[entry.id];
  const listed = catalog[entry.id];
  const have = install ? versionLabel(install.version) : "";
  const ready = install && listed && hasUpdate(listed, install) ? updateFor(listed, install) : undefined;
  const coming = install && listed ? earlyOffer(listed, install) : undefined;
  // The changelog: what an update waiting brings, what the one just installed changed, else what the newest release did.
  const notesOf = (version?: string) => (version ? releases?.find((r) => r.version === version) : undefined);
  const waiting = notesOf(ready?.version ?? coming?.version);
  const justGot = install && install.updatedAt && Date.now() - install.updatedAt < 14 * DAY ? notesOf(install.version) : undefined;
  const about = waiting ?? justGot ?? releases?.[0];
  const lines = about?.notes ? changeLines(about.notes) : [];
  const label = about ? versionLabel(about.version) : "";
  // A version name too long for the title (it would be cut off, "…"): the title is just "What changed" (Say's fallback).
  const tooLong = label.length > 24;
  const plain = t({ message: "What changed", comment: "At a glance: the changes in a release, when its version name is too long to show" });
  const toRelease = about && onOpenRelease ? () => onOpenRelease(about.version) : undefined;
  const fixes = lines.filter((l) => FIX.test(l));
  const news = lines.filter((l) => !FIX.test(l));
  // Updated, and not played since.
  const unplayed = Boolean(install?.updatedAt && (install.lastPlayed ?? 0) < install.updatedAt && !jobs[entry.id]);
  // The one just installed and not played yet, with what it changed: one card says both ("Ready to play!" and its list).
  const merged = unplayed && Boolean(justGot) && about === justGot;
  // A new release (this last month) after a long quiet spell (three months or more since the one before).
  const back =
    releases && releases.length > 1 && Date.now() - releases[0].releasedAt < 30 * DAY && releases[0].releasedAt - releases[1].releasedAt >= 90 * DAY
      ? { version: releases[0].version, months: Math.round((releases[0].releasedAt - releases[1].releasedAt) / (30 * DAY)) }
      : undefined;
  const backSaid = back && plural(back.months, { one: "First update in # month!", other: "First update in # months!" });
  // Behind by more than one: the versions since theirs.
  const mineAt = install && releases ? releases.findIndex((r) => r.version === install.version) : -1;
  const since = mineAt > 0 && releases ? releases.slice(0, mineAt) : [];

  // How the player's own install is doing, said as a friend would: what's true (up to three), in one card, the most
  // pressing first (an update to play or to get: the first card of all).
  if (install) {
    const recent = (at?: number) => (at && Date.now() - at < 7 * DAY ? at : undefined);
    const hours = coming ? Math.max(1, Math.ceil((coming.releasedAt + 2 * DAY - Date.now()) / (60 * 60 * 1000))) : 0;
    const keys = [have, entry.projectName, ready && versionLabel(ready.version), coming && versionLabel(coming.version), coming && `${hours}`, ago(install.updatedAt ?? 0), ago(install.installedAt ?? 0), since.length > 1 ? `${since.length}` : undefined];
    // Each: its icon and title (a shorter one where that doesn't fit), its words, and its words said under another's.
    type Fact = { icon: ReactNode; title: string; fallback?: string; text: string; line: string; spot?: boolean };
    const facts: Fact[] = [];
    if (jobs[entry.id]) facts.push({ icon: <LoaderCircle key="i" size={20} className="spinning" />, title: t({ message: "Hang tight, almost there!", comment: "At a glance: the app is installing or updating right now" }), text: t`Getting it ready for you.`, line: t`It's being installed now.`, spot: true });
    if (unplayed) {
      const tried = t`Updated ${ago(install.updatedAt!)} and not played yet. Try it out!`;
      const first = back && back.version === install.version ? `${backSaid} ` : "";
      facts.push({ icon: <Play key="i" size={20} />, title: t({ message: `${have} is ready to play!`, comment: "At a glance: an update installed that the player hasn't played yet" }), fallback: t({ message: "Ready to play!", comment: "At a glance: an update installed that the player hasn't played yet, short" }), text: first + tried, line: first + tried, spot: true });
    }
    if (ready) {
      const behind = since.length > 1 ? ` ${plural(since.length, { one: "That's # update since yours.", other: "That's # updates since yours." })}` : "";
      const how = install.updates === "auto" ? t`It installs by itself.` : t`Press Update to get it.`;
      facts.push({ icon: <Download key="i" size={20} />, title: t({ message: `Psst, ${versionLabel(ready.version)} is out!`, comment: "At a glance: an update can be installed" }), fallback: t({ message: "An update is out!", comment: "At a glance: an update can be installed, short" }), text: how + behind, line: t`${versionLabel(ready.version)} is out. ${how}` + behind, spot: true });
    }
    if (coming) facts.push({ icon: <Clock key="i" size={20} />, title: t({ message: `${versionLabel(coming.version)} is almost here`, comment: "At a glance: a newer release is waiting to be verified" }), fallback: t({ message: "An update is almost here", comment: "At a glance: a newer release is waiting to be verified, short" }), text: t`Verified in about ${hours} hours.`, line: t`${versionLabel(coming.version)} is verified in about ${hours} hours.`, spot: true });
    if (install.updates === "pinned") facts.push({ icon: <Pin key="i" size={20} />, title: t({ message: `Sticking with ${have}`, comment: "At a glance: the player pinned the app to its version" }), fallback: t({ message: "Version pinned", comment: "At a glance: the player pinned the app to its version, short" }), text: t`Unpin it to get updates.`, line: t`It's pinned to ${have}: unpin it to get updates.` });
    const allSet = !ready && !coming && !jobs[entry.id];
    if (!unplayed && recent(install.updatedAt)) facts.push({ icon: <Sparkles key="i" size={20} />, title: t({ message: "Fresh off an update!", comment: "At a glance: the app updated lately" }), text: allSet ? t`Updated ${ago(install.updatedAt!)}. ${have} is the newest.` : t`Updated ${ago(install.updatedAt!)}.`, line: t`Updated ${ago(install.updatedAt!)}.` });
    else if (!unplayed && recent(install.installedAt)) facts.push({ icon: <Sparkles key="i" size={20} />, title: t({ message: "Welcome aboard!", comment: "At a glance: the app was installed lately" }), text: t`Installed ${ago(install.installedAt!)}.`, line: t`Installed ${ago(install.installedAt!)}.` });
    if (allSet && !recent(install.updatedAt) && !unplayed) facts.push({ icon: <CircleCheck key="i" size={20} />, title: t({ message: "You're all set!", comment: "At a glance: the installed app needs nothing" }), text: t`${have} is the newest.`, line: t`${have} is the newest.` });
    const [first, ...more] = facts;
    if (first) {
      // "Ready to play!" (first: nothing's installing) with what that version changed.
      const withNews = merged && news.length > 0;
      cards.push({
        id: "install-0",
        spot: facts.some((f) => f.spot),
        top: unplayed || Boolean(ready),
        ms: withNews ? LIST_FOR : undefined,
        node: (
          <Say icon={first.icon} title={withNews ? withMore(first.title, news.length - 3) : first.title} fallback={first.fallback && (withNews ? withMore(first.fallback, news.length - 3) : first.fallback)} keys={keys} onTitle={withNews ? toRelease : undefined} action={withNews ? <GlanceDetails items={news} rows={2} /> : undefined}>
            {[first.text, ...more.slice(0, 2).map((f) => f.line)].join(" ")}
          </Say>
        ),
      });
    }
  }
  // The changelog's cards: high in the spotlight when it's about the player's own update; first of all when it brings a
  // lot (five things new or more). Its new things are in the install card when that says "Ready to play!".
  {
    const spot = Boolean(waiting || justGot);
    const tone = tooLong
      ? plain
      : waiting
      ? t({ message: `What's new in ${label}`, comment: "At a glance: the changes an update waiting for the player brings" })
      : justGot
        ? t({ message: `What ${label} changed`, comment: "At a glance: the changes in the update the player just installed" })
        : t({ message: `Latest in ${label}`, comment: "At a glance: the changes in the app's newest release" });
    const pills = (items: string[]) => <GlancePills items={items} />;
    if (about && news.length && !merged)
      cards.push({ id: "changes-new", spot, top: spot && news.length >= 5, ms: LIST_FOR, node: <Say icon={<Sparkles size={20} />} title={withMore(tone, news.length - 3)} fallback={withMore(plain, news.length - 3)} onTitle={toRelease} action={<GlanceDetails items={news} />} /> });
    if (about && fixes.length)
      cards.push({
        id: "changes-fixes",
        spot,
        ms: LIST_FOR,
        node: <Say icon={<Wrench size={20} />} title={withMore(news.length && !tooLong ? t({ message: `Fixed in ${label}`, comment: "At a glance: the fixes in a release" }) : tone, fixes.length - 3)} fallback={withMore(plain, fixes.length - 3)} onTitle={toRelease} action={<GlanceDetails items={fixes} />} />,
      });
    // After a long quiet spell: first of all, so it's noticed (said in the install card instead, when that's this one to play).
    if (back && !(unplayed && install?.version === back.version)) {
      const latest = versionLabel(back.version);
      cards.push({
        id: "changes-back",
        spot: true,
        top: true,
        node: (
          <Say icon={<PartyPopper size={20} />} keys={[latest, `${back.months}`]} title={backSaid!} fallback={t({ message: "Back with an update!", comment: "At a glance: the first update after a long quiet spell, short" })} onTitle={onOpenRelease ? () => onOpenRelease(back.version) : undefined}>
            {t`${latest} came out ${ago(releases![0].releasedAt)}, after a long quiet spell.`}
          </Say>
        ),
      });
    }
    // Behind by more than one, with an update only on its way (one ready says how many in the install card).
    if (!ready && coming && since.length > 1)
      cards.push({
        id: "changes-behind",
        spot: true,
        node: (
          <Say icon={<Rocket size={20} />} keys={[`${since.length}`]} title={t({ message: "You're missing out!", comment: "At a glance: the player's copy is several updates behind" })} action={pills(since.slice(0, 5).map((r) => versionLabel(r.version)))}>
            {plural(since.length, { one: "# update since yours.", other: "# updates since yours." })}
          </Say>
        ),
      });
  }
  // Lots of players saying how it runs lately: five or more this last week.
  const [lately7, setLately7] = useState(0);
  useEffect(() => {
    let live = true;
    setLately7(0);
    client.reviews(entry.slug, null, 30).then(
      (page) => live && setLately7(page.items.filter((r) => Date.now() - r.createdAt < 7 * DAY).length),
      () => {},
    );
    return () => void (live = false);
  }, [client, entry.slug]);
  if (lately7 >= 5)
    cards.push({
      id: "health-buzz",
      spot: true,
      node: (
        <Say icon={<MessagesSquare size={20} />} keys={[`${lately7}`]} title={t({ message: "People are talking!", comment: "At a glance: many players reviewed the app this last week" })}>
          {lately7 >= 30 ? t`Over 30 players said how it runs this week.` : t`${lately7} players said how it runs this week.`}
        </Say>
      ),
    });
  // What players think, as Overall health says it (its bubbles too); with few or no reviews yet, it says so.
  cards.push({ id: "health", long: (entry.recommended ?? 0) + (entry.reportIssues ?? 0) + (entry.reportBroken ?? 0) >= 5, node: <HealthGlance entry={entry} /> });
  // Who made it: where to say hello, their site, and tips, each that there is, one after another.
  const meet = links.find((l) => ["discord", "reddit", "bluesky", "mastodon", "x", "twitch", "youtube"].includes(l.kind));
  const support = links.find((l) => ["kofi", "patreon", "coffee", "sponsors", "paypal"].includes(l.kind));
  const site = links.find((l) => ["website", "wiki", "docs"].includes(l.kind));
  const button = (l: { url: string; name: string; Icon: ComponentType<{ size?: number }> }, label: string) => (
    <button type="button" className="glance-link" onClick={() => void native.openUrl(l.url)}>
      <l.Icon size={14} /> {label}
    </button>
  );
  if (dev && meet)
    cards.push({
      id: "meet-community",
      spot: true,
      node: (
        <Say icon={<Users size={20} />} keys={[dev]} title={t({ message: "Join the community!", comment: "At a glance: the app's developer has a Discord or the like" })} action={<span className="glance-community" data-community={meet.kind}>{button(meet, t`Say hi on their ${meet.name}`)}</span>}>
          {t`Tips, help and good company.`}
        </Say>
      ),
    });
  if (dev && site)
    cards.push({
      id: "meet-site",
      node: (
        <Say icon={<Users size={20} />} keys={[dev]} title={t({ message: "Want to know more?", comment: "At a glance: the app's developer has a website" })} action={button(site, t`Visit their ${site.name.toLowerCase()}`)}>
          {t`Their site has the details.`}
        </Say>
      ),
    });
  if (dev && support)
    cards.push({
      id: "meet-tips",
      spot: true,
      node: (
        <Say icon={<Heart size={20} />} keys={[dev]} title={t({ message: "Enjoying it?", comment: "At a glance: the app's developer can be supported (Ko-fi, Patreon…)" })} action={button(support, t`Support them on ${support.name}`)}>
          {t`${dev} makes this for free. Tips help!`}
        </Say>
      ),
    });
  // What else they made.
  if (dev && others.length > 0)
    cards.push({
      id: "others",
      node: (
        <Say
          keys={[`${others.length}`]}
          icon={<Sparkles size={20} />}
          title={t({ message: "They made more!", comment: "At a glance: other apps by the same developer" })}
          action={
            <span className="glance-apps">
              {others.slice(0, 3).map((o) => (
                <button key={o.id} type="button" className="glance-link" onClick={() => onOpenApp(o)}>
                  {o.name}
                </button>
              ))}
            </span>
          }
        >
          {others.length === 1 ? t`1 more project to try.` : t`${others.length} more projects to try.`}
        </Say>
      ),
    });
  // How alive it is, in words.
  if (newest)
    cards.push({
      id: "alive",
      node: (
        <Say
          keys={[ago(newest), lately >= 3 ? `${lately}` : undefined]}
          icon={<Rocket size={20} />}
          title={
            lately >= 3
              ? t({ message: "Lots going on lately!", comment: "At a glance: the app had several releases lately" })
              : Date.now() - newest < 180 * DAY
                ? t({ message: "Still getting some love", comment: "At a glance: the app had a release in the last six months" })
                : t({ message: "Done and dusted", comment: "At a glance: the app hasn't had a release in a long while" })
          }
        >
          {lately >= 3 ? t`${lately} updates in 3 months.` : t`Last updated ${ago(newest)}.`}
        </Say>
      ),
    });

  // More about it, each when it applies.
  const { cloudSavesFor, config, setNotice, setSettings } = useLauncher();
  if (install?.playTime && install.playTime >= 60) {
    const hrs = Math.floor(install.playTime / 3600);
    const time = hrs >= 1 ? plural(hrs, { one: "# hour", other: "# hours" }) : plural(Math.round(install.playTime / 60), { one: "# minute", other: "# minutes" });
    cards.push({
      id: "time",
      node: (
        <Say icon={<Gamepad2 size={20} />} keys={[time, install.lastPlayed ? ago(install.lastPlayed) : undefined]} title={hrs >= 20 ? t({ message: "You two go way back!", comment: "At a glance: the player has played the app a lot" }) : t({ message: "Your time with it", comment: "At a glance: how long the player has played it" })}>
          {install.lastPlayed ? t`${time} played. Last time ${ago(install.lastPlayed)}.` : t`${time} played.`}
        </Say>
      ),
    });
  }
  if (install && savesOn(config.os))
    cards.push({
      id: "saves",
      node: cloudSavesFor(entry.id) ? (
        <Say icon={<Cloud size={20} />} title={t({ message: "Your saves are safe", comment: "At a glance: cloud saves are on for this app" })}>
          {t`Backed up after every play.`}
        </Say>
      ) : (
        <Say icon={<CloudOff size={20} />} title={t({ message: "Back up your saves?", comment: "At a glance: cloud saves are off" })}>
          {t`Turn on cloud saves in Settings.`}
        </Say>
      ),
    });
  if (install && modSettings(entry))
    cards.push({
      id: "mods",
      node: (
        <Say icon={<Wrench size={20} />} keys={[t`Mods`]} title={t({ message: "Mods welcome!", comment: "At a glance: the app can have mods" })}>
          {t`Find them under Mods.`}
        </Say>
      ),
    });
  const talks = detail?.discussionCount ?? 0;
  if (talks > 0)
    cards.push({
      id: "talk",
      node: (
        <Say icon={<MessagesSquare size={20} />} keys={[`${talks}`]} title={t({ message: "People are talking", comment: "At a glance: the app has discussions" })}>
          {talks >= 100 ? t`100+ discussions to join.` : plural(talks, { one: "# discussion to join.", other: "# discussions to join." })}
        </Say>
      ),
    });
  if (entry.games.length > 0) {
    const game = entry.games[0].title;
    cards.push({
      id: "based",
      node: (
        <Say icon={<Disc3 size={20} />} keys={[game]} title={t({ message: "Bring your own copy", comment: "At a glance: the game the app is based on" })}>
          {t`Needs ${game}. Quiver helps set it up.`}
        </Say>
      ),
    });
  }
  if (entry.supportedOS.length > 0) {
    const names = entry.supportedOS.map((os) => OS_NAMES[os] ?? os);
    const here = (entry.supportedOS as string[]).includes(config.os);
    cards.push({
      id: "runs",
      node: (
        <Say icon={<Monitor size={20} />} keys={names} title={here ? t({ message: "Made for your system", comment: "At a glance: the app runs on the player's system" }) : t({ message: "Where it runs", comment: "At a glance: which systems the app runs on" })}>
          {t`Runs on ${new Intl.ListFormat(i18n.locale, { type: "conjunction" }).format(names)}.`}
        </Say>
      ),
    });
  }
  // The description's lists (its features, its controls…): a card each, a few of its items as pills.
  // Not on a library banner, where its pills don't show: there it would be a title alone ("Make it yours").
  for (const [i, section] of (entry.description && !onBanner ? describe(entry.description).sections : []).entries())
    cards.push({
      // A list about controls says so in its id: its backdrop is a controller's buttons.
      id: `list-${i}${/control|input|keyboard|gamepad|controller|gyro/i.test(section.title) ? "-controls" : ""}`,
      ms: LIST_FOR,
      node: (
        <Say icon={createElement(categoryIcon(section.title, section.items), { size: 20 })} title={listTitle(section.title)} action={<GlancePills items={section.items} />} />
      ),
    });
  if (catalog[entry.id]?.early?.now)
    cards.push({
      id: "pioneer",
      node: (
        <Say icon={<Zap size={20} />} title={t({ message: "You're a pioneer!", comment: "At a glance: Pioneer mode is on for this app" })}>
          {t`New releases reach you first. Thanks for testing!`}
        </Say>
      ),
    });
  if (entry.addedAt) {
    const age = Date.now() - entry.addedAt;
    const years = Math.round(age / (365 * DAY));
    const nearBirthday = years >= 1 && Math.abs(age - years * 365 * DAY) < 7 * DAY;
    if (age < 30 * DAY || nearBirthday)
      cards.push({
        id: "milestone",
        node: nearBirthday ? (
          <Say icon={<Cake size={20} />} keys={[plural(years, { one: "# year", other: "# years" })]} title={t({ message: "Happy Quiver birthday!", comment: "At a glance: the app's anniversary on Quiver" })}>
            {plural(years, { one: "# year on Quiver this week.", other: "# years on Quiver this week." })}
          </Say>
        ) : (
          <Say icon={<PartyPopper size={20} />} keys={[ago(entry.addedAt)]} title={t({ message: "New on Quiver!", comment: "At a glance: the app joined Quiver lately" })}>
            {t`Joined ${ago(entry.addedAt)}.`}
          </Say>
        ),
      });
  }

  // Which kinds of card the player turned off for this app (a right-click on the box): left out of its turns.
  const [off, setOff] = useState<string[]>(() => readOff(entry.id));
  useEffect(() => {
    setOff(readOff(entry.id));
    const again = () => setOff(readOff(entry.id));
    window.addEventListener(GLANCE_OFF_CHANGED, again);
    return () => window.removeEventListener(GLANCE_OFF_CHANGED, again);
  }, [entry.id]);
  const kinds = [...new Set(cards.map((c) => kindOf(c.id)))];
  const toggleKind = (kind: string) => {
    const next = off.includes(kind) ? off.filter((k) => k !== kind) : [...off, kind];
    // Never all of them: one at least stays.
    if (kinds.every((k) => next.includes(k))) return;
    setOff(next);
    localStorage.setItem(OFF_KEY + entry.id, JSON.stringify(next.filter((k) => !readList(EVERY_APP).includes(k))));
  };
  const menu = useRef<((x: number, y: number) => void) | null>(null);
  const libraryView = useLibraryView();
  if (kinds.some((k) => !off.includes(k))) cards.splice(0, cards.length, ...cards.filter((c) => !off.includes(kindOf(c.id))));

  // The spotlight: an update or one on its way, and what players think, come round between every other card.
  // The top ones (an update to play or get, a big one…) first of all, and in the spotlight too.
  const isSpot = (c: Card) => c.id === "health" || c.spot || c.top;
  const tops = cards.filter((c) => c.top);
  const spots = [...tops, ...cards.filter((c) => !c.top && isSpot(c))];
  const rest = cards.filter((c) => !isSpot(c));
  const order: Card[] = [...tops, ...(spots.length && rest.length ? rest.flatMap((c, i) => [spots[i % spots.length], c]) : cards.filter((c) => !c.top))];
  cards.length = 0;
  cards.push(...order.map((c, i) => ({ ...c, id: c.id, key: `${c.id}-${i}` })));

  const [at, setAtNow] = useState(0);
  // A card leaving first (its pills off to the right), then the next.
  const [leaving, setLeaving] = useState(false);
  const setAt = (next: number | ((i: number) => number)) => {
    setLeaving(true);
    setTimeout(() => {
      setAtNow(next);
      setLeaving(false);
    }, 220);
  };
  const [held, setHeld] = useState(false);
  const [folded, setFolded] = useState(() => localStorage.getItem(FOLD_KEY) === "1");
  const fold = (on: boolean) => {
    setFolded(on);
    localStorage.setItem(FOLD_KEY, on ? "1" : "0");
  };
  const shown = cards[at % Math.max(cards.length, 1)];
  useEffect(() => {
    if (held || folded || cards.length < 2) return;
    const next = setTimeout(() => setAt((i) => (i + 1) % cards.length), shown?.ms ?? (shown?.long ? HEALTH_EVERY : EVERY));
    return () => clearTimeout(next);
  }, [at, held, folded, cards.length, shown?.long]);

  // From the top of the path above the app's name down to the bottom of its buttons, wherever the banner puts them.
  const box = useRef<HTMLElement>(null);
  // Pinned (its pin, beside the fold arrow): as the page scrolls down past it, it stays on screen at the top right.
  const [pinned, setPinned] = useState(() => localStorage.getItem("glance-pinned") === "1");
  const pin = () => {
    const next = !pinned;
    setPinned(next);
    // Turned on: said to be experimental.
    if (next) setNotice(t({ message: "Pinned At a glance is experimental. It may not always stay where you expect.", comment: "Popup when the player pins At a glance so it stays on screen as they scroll" }));
    try {
      localStorage.setItem("glance-pinned", next ? "1" : "0");
    } catch {
      /* Not kept. */
    }
  };
  // Its spot in the page: a dot at its parent's corner, and where it sits from there (measured while in the page).
  const anchor = useRef<HTMLSpanElement>(null);
  const spot = useRef<{ dx: number; dy: number; w: number; h: number } | null>(null);
  // Scrolled past while pinned: shown from a layer over the page, which doesn't scroll (as the top bar doesn't), at the
  // same size and across from the same spot, 12px under the top of what scrolls.
  const [float, setFloat] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  useEffect(() => {
    if (!pinned || onBanner) return setFloat(null);
    // Where it is on screen as the page opens (or as it's pinned): held right there, not moving, once the page scrolls.
    let held: { left: number; top: number; width: number; height: number } | null = null;
    const place = () => {
      const a = anchor.current;
      if (!a) return;
      const origin = a.getBoundingClientRect();
      const el = box.current;
      if (el && !el.closest(".hero-info-float")) {
        const r = el.getBoundingClientRect();
        spot.current = { dx: r.left - origin.left, dy: r.top - origin.top, w: r.width, h: r.height };
        if (!held) held = { left: Math.round(r.left), top: Math.round(r.top), width: r.width, height: r.height };
      }
      const s = spot.current;
      if (!s || !held) return;
      const next = Math.round(origin.top + s.dy) < held.top ? held : null;
      setFloat((was) => (was === next ? was : next));
    };
    // The window resized: measured again, from where it is then.
    const resized = () => {
      held = null;
      setFloat(null);
      requestAnimationFrame(place);
    };
    place();
    document.addEventListener("scroll", place, { capture: true, passive: true });
    window.addEventListener("resize", resized);
    return () => {
      document.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", resized);
      setFloat(null);
    };
  }, [pinned, onBanner]);
  useLayoutEffect(() => {
    const el = box.current;
    const page = el?.closest(".app-page");
    const top = page?.querySelector<HTMLElement>(".app-path") ?? page?.querySelector<HTMLElement>(".app-hero h1");
    const bottom = page?.querySelector<HTMLElement>(".app-main-actions") ?? page?.querySelector<HTMLElement>(".app-actions");
    const parent = el?.offsetParent;
    if (!el || !top || !parent) return;
    const place = () => {
      // Only where it floats over the banner (wide windows); in the flow on narrow ones, its own size.
      if (getComputedStyle(el).position !== "absolute") return void ((el.style.top = ""), (el.style.height = ""));
      const from = parent.getBoundingClientRect().top;
      // Reaching a little past them, above and below.
      // Level with the top of the app's icon (inside its box's padding); without one, a little above the path row.
      const icon = page?.querySelector<HTMLElement>(".app-hero > .artwork");
      const y = icon ? icon.getBoundingClientRect().top + parseFloat(getComputedStyle(icon).paddingTop) - from : Math.max(12, top.getBoundingClientRect().top - from - 48);
      el.style.top = `${y}px`;
      if (bottom && !folded) el.style.height = `${Math.max(240, bottom.getBoundingClientRect().bottom + 48 - from - y)}px`;
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(parent);
    watch.observe(top);
    if (bottom) watch.observe(bottom);
    return () => watch.disconnect();
  });
  // The mouse wheel over it turns its cards: down the next, up the one before; one turn per flick, the page not scrolling.
  const count = cards.length;
  useEffect(() => {
    const el = box.current;
    if (!el || count < 2) return;
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      if (!e.deltaY) return;
      e.preventDefault();
      const now = Date.now();
      if (now - last < 350) return;
      last = now;
      sound("rowSlide");
      setAt((i) => (i + (e.deltaY > 0 ? 1 : count - 1)) % count);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [count, folded, float !== null]);
  if (!shown) return null;
  const name = t({ message: "At a glance", comment: "Info box at the top right of an app's page: a few friendly facts about it" });
  if (folded)
    return (
      <button ref={box as never} type="button" className="hero-info-folded" aria-expanded={false} onClick={() => fold(false)}>
        <Telescope size={15} aria-hidden="true" />
        {name}
      </button>
    );
  const node = (
    <aside
      ref={box}
      className="hero-info"
      data-card={shown.id}
      aria-label={name}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onContextMenu={(e) => {
        // Its own menu only: not the banner's too.
        e.preventDefault();
        e.stopPropagation();
        e.nativeEvent.stopImmediatePropagation();
        menu.current?.(e.clientX, e.clientY);
      }}
    >
      {/* A right-click: the kinds of card it goes through, each turned on (ticked) or off for this app. */}
      <Popover label={t({ message: "At a glance", comment: "Title of the hero section of an app page, which rotates through short facts about the app" })} icon={null} role="menu" opener={menu} panel="group-color-menu banner-menu glance-menu" bare>
        {() => (
          <>
            <div className="menu-title" aria-hidden="true">{t({ message: "Show in At a glance", comment: "Title of At a glance's right-click menu: which kinds of card it shows for this app" })}</div>
            <hr className="menu-divider" />
            {/* At a glance itself, on or off, as the banner's own menu has it: on a library banner, or an info page. */}
            {(
              <>
                <button type="button" role="menuitemcheckbox" aria-checked={onBanner ? libraryView.view.bannerGlance : true} onClick={() => (onBanner ? libraryView.set({ bannerGlance: !libraryView.view.bannerGlance }) : setSettings((s) => ({ ...s, infoGlanceOff: true })))}>
                  <Telescope size={15} aria-hidden="true" />
                  {t({ message: "Show At a glance", comment: "At a glance's right-click menu on a library banner: shows or hides At a glance there" })}
                  <span className="game-menu-check glance-menu-check">{(onBanner ? libraryView.view.bannerGlance : true) && <Check size={15} />}</span>
                </button>
                <hr className="menu-divider" />
              </>
            )}
            {kinds.map((kind) => {
              const [icon, label] = kindLabel(kind);
              const on = !off.includes(kind);
              return (
                <button key={kind} type="button" role="menuitemcheckbox" aria-checked={on} onClick={() => toggleKind(kind)}>
                  {icon}
                  {label}
                  <span className="game-menu-check glance-menu-check">{on && <Check size={15} />}</span>
                </button>
              );
            })}
          </>
        )}
      </Popover>
      <button type="button" className="hero-info-head" aria-expanded onClick={() => fold(true)} title={t`Fold`}>
        <Telescope size={15} aria-hidden="true" />
        {icon}
        <span>{name}</span>
        {/* A hint: the mouse wheel goes through its cards. */}
        {cards.length > 1 && <small className="hero-info-hint">{t({ message: "Scroll to check", comment: "At a glance: small hint beside its title that scrolling the mouse wheel over it goes through its cards" })}</small>}
        {/* Its pin: not on a library banner. A part of the title bar, its click its own (not folding it). */}
        {!onBanner && (
          <span
            role="button"
            tabIndex={0}
            className="hero-info-pin"
            data-on={pinned || undefined}
            aria-pressed={pinned}
            aria-label={pinned ? t`Unpin: scroll away with the page` : t`Pin: stay on screen as you scroll`}
            data-tip={pinned ? t`Unpin` : t`Pin: stays on screen as you scroll down`}
            onClick={(e) => (e.stopPropagation(), pin())}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), e.stopPropagation(), pin())}
          >
            <Pin size={14} aria-hidden="true" />
          </span>
        )}
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <div className="hero-info-slide" key={shown.id} data-card={shown.id} data-leaving={leaving || undefined}>
        {/* The card's moving backdrop, with it: reaching up behind the title and down behind the dots. */}
        <GlanceBg card={shown.id} releases={releases ?? []} have={installs[entry.id]?.version} others={others} />
        {shown.node}
      </div>
      {/* Where it is among its cards: a little carousel of dots, the one shown in the middle in the card's colour, the rest
          fading away to each side; each slides along as the cards turn, and a click goes to that card. */}
      {cards.length > 1 && (
        <div className="glance-dots" aria-hidden="true">
          {Array.from({ length: 7 }, (_, k) => k - 3).map((offset) => {
            const abs = at + offset;
            if (abs < 0) return null;
            return (
              <button
                key={abs}
                type="button"
                tabIndex={-1}
                className="glance-dot"
                data-at={offset === 0 || undefined}
                style={{ transform: `translateX(${offset * 16}px) scale(${offset === 0 ? 1 : 1 - Math.abs(offset) * 0.18})`, opacity: offset === 0 ? 1 : 0.75 - Math.abs(offset) * 0.22 }}
                onClick={() => setAt(abs)}
              />
            );
          })}
        </div>
      )}
    </aside>
  );
  return (
    <>
      <span ref={anchor} className="hero-info-anchor" aria-hidden="true" />
      {float
        ? createPortal(
            <div className="app-page hero-info-float" style={{ left: float.left, top: float.top, width: float.width, height: float.height }}>
              {node}
            </div>,
            document.body,
          )
        : node}
    </>
  );
}
