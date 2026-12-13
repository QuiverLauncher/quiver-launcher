import { t } from "@lingui/core/macro";
import { ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Info, ListChecks } from "lucide-react";
import { createElement, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import type { Entry } from "@quiverlauncher/api";
import { answer, appKey, keptAnswer } from "./app-memory";
import { describe, type DescSection } from "./describe";
import { categoryIcon, featureIcon } from "./hero-info";
import { Accessibility, Gamepad2, Gift, HeartHandshake, Monitor, Package, Save, Users, Volume2, Wrench } from "lucide-react";
import { isFeature, keyFeatureIn, readmeFeatures, readmeIntroFeatures, readmeKeyFeatures } from "./readme-features";
import { changeLines } from "./hero-info";
import { sound } from "./ui-sound";
import { split } from "./feature-words";
import { featureTags } from "./detail";
import { useLauncher } from "./store";
import { createPortal } from "react-dom";


/**
 * A row that runs on sideways: no scrollbar, arrows at its sides instead (only where there's more that way), what's
 * under them fading out. Resting on an arrow a second, it glides on that way by itself.
 */
function SideScroller({ className, label, children, again }: { className: string; label: { previous: string; next: string }; children: ReactNode; again?: unknown }) {
  const track = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const check = () => setEnds({ start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 4 });
    check();
    el.addEventListener("scroll", check, { passive: true });
    const sized = new ResizeObserver(check);
    sized.observe(el);
    return () => {
      el.removeEventListener("scroll", check);
      sized.disconnect();
    };
  }, [again]);
  // Only its arrows move it (and a finger, the row scrolling by itself).
  // On an arrow: one step that way at once, then another every 0.3 seconds while it stays there.
  const pulse = useRef(0);
  // One step: one column of features (a box and the gap after it), as simple mode's cards move one at a time.
  const jump = (way: number) => {
    const el = track.current;
    // A whoosh with each step, as a row's; none once it's at that end.
    if (!el || (way < 0 ? el.scrollLeft < 4 : el.scrollLeft + el.clientWidth > el.scrollWidth - 4)) return;
    sound("rowSlide");
    el.scrollBy({ left: way * ((el.querySelector<HTMLElement>(".features-box-item")?.offsetWidth ?? 150) + parseFloat(getComputedStyle(el).columnGap || "8")), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const glide = (way: number) => {
    clearInterval(pulse.current);
    jump(way);
    pulse.current = window.setInterval(() => jump(way), 300);
  };
  const stop = () => clearInterval(pulse.current);
  useEffect(() => stop, []);
  return (
    <div className="features-box-scroller" data-start={ends.start || undefined} data-end={ends.end || undefined}>
      <div ref={track} className={className}>
        {children}
      </div>
      {/* Small arrows at its ends, while there's more that way: pointed at, the row steps that way, again every 0.3 s. */}
      {!ends.start && (
        <span className="features-box-arrow features-box-nudge" data-way="previous" aria-hidden="true" onPointerEnter={() => glide(-1)} onPointerLeave={stop}>
          <ChevronLeft size={16} />
        </span>
      )}
      {!ends.end && (
        <span className="features-box-arrow features-box-nudge" data-way="next" aria-hidden="true" onPointerEnter={() => glide(1)} onPointerLeave={stop}>
          <ChevronRight size={16} />
        </span>
      )}
    </div>
  );
}

type Icon = ComponentType<{ size?: number }>;
/** A category of features, and its own icon where it's one of the usual ones. */
type Category = DescSection & { icon?: Icon; id?: string };

/** Each category's colour, the same in every app: its tab when chosen, and a tint on its features. */
const CATEGORY_COLOURS: Record<string, string> = {
  graphics: "#4f9dff",
  controls: "#a678ff",
  online: "#3ccf8e",
  audio: "#ff9f43",
  saves: "#f5c451",
  mods: "#ff6fae",
  setup: "#5fc8d8",
  qol: "#9be15d",
  access: "#2ec4b6",
  extras: "#ff6b6b",
};
/** A category's colour; one of its own or More, a quiet grey. */
const colourOf = (c?: Category) => (c?.id && CATEGORY_COLOURS[c.id]) || "#9aa4b2";

/**
 * The usual categories every game's features are sorted into, each its plain icon: in the order a feature is tried
 * against them (the most particular first), and shown in.
 */
const STANDARD: { id: string; words: RegExp; icon: Icon; title: () => string }[] = [
  { id: "mods", words: /\bmods?\b|modding|texture pack|plugin|mod manager/i, icon: Wrench, title: () => t({ message: "Mods", comment: "Features list category" }) },
  { id: "online", words: /online|multiplayer|co-?op|netplay|split.?screen|discord|presence|leaderboard/i, icon: Users, title: () => t({ message: "Online & friends", comment: "Features list category" }) },
  { id: "controls", words: /control|gamepad|keyboard|mouse|gyro|rumble|haptic|remap|rebind|input|stick|\baim|target|dualsense|button/i, icon: Gamepad2, title: () => t({ message: "Controls", comment: "Features list category" }) },
  { id: "audio", words: /audio|sound|music|voice|volume|surround|soundtrack/i, icon: Volume2, title: () => t({ message: "Sound", comment: "Features list category" }) },
  { id: "access", words: /accessib|subtitle|caption|colou?r.?blind|language|translat|locali[sz]|font/i, icon: Accessibility, title: () => t({ message: "Accessibility & languages", comment: "Features list category" }) },
  { id: "saves", words: /\bsaves?\b|save state|checkpoint|cloud|backup/i, icon: Save, title: () => t({ message: "Saves", comment: "Features list category" }) },
  { id: "graphics", words: /dlss|\bfsr\b|fidelityfx|xess|upscal|ray.?trac|path.?trac|v-?sync|anisotropic|scaling|vulkan|directx|\bmetal\b|fps|frame|performance|smooth|interpolat|uncapped|load(ing)? time|latency|\blag\b|native (?:pc|port|code|performance)|\bcompil(?:ed|ation)\b|\brecompil|machine code|quality|preset|camera|widescreen|ultrawide|aspect|resolution|\b[48]k\b|\bhd\b|graphic|visual|texture|shader|lighting|shadow|anti.?alias|\baa\b|\baf\b|render|crt|filter|hdr|colou?r|\bfov\b|draw distance|display|screen/i, icon: Monitor, title: () => t({ message: "Graphics", comment: "Features list category" }) },
  { id: "setup", words: /install|setup|launcher|portable|update|\brom\b|decrypt|extract|version|dump|platform|windows|linux|mac/i, icon: Package, title: () => t({ message: "Setup", comment: "Features list category" }) },
  { id: "qol", words: /quality of life|\bqol\b|skip|fast.?forward|rewind|pause|menu|\bhud\b|\bui\b|convenien|shortcut/i, icon: HeartHandshake, title: () => t({ message: "Quality of life", comment: "Features list category" }) },
  { id: "extras", words: /achiev|cheat|debug|bonus|extra|secret|randomi[sz]|challenge|difficult/i, icon: Gift, title: () => t({ message: "Extras", comment: "Features list category" }) },
];
/**
 * Words that say a category for certain, tried before the looser ones above: "RecompLauncher" is about the launcher
 * (Setup), not a recompilation (Graphics).
 */
const CERTAIN: [string, RegExp][] = [
  // The launcher's own tools too: moving saves in or out, a changelog to read in it.
  ["setup", /launcher|quiver|installer|\binstall(?:s|ation|ations)?\b|portable|auto.?updat|\bupdater\b|\brom\b|decrypt|\bdump|\bimport|\bexport|changelog|release notes|patch notes|in-app/i],
  // Add-ons too: packs (voices, textures), an undub, cheats, new fonts.
  ["mods", /\bmods?\b|modding|mod (?:manager|loader|catalog|support)|\bpacks?\b|\bundub|\bcheats?\b|(?:hd|vector|custom|new) fonts?/i],
  ["graphics", /dlss|\bfsr\b|fidelityfx|xess|upscal|ray.?trac|path.?trac|widescreen|ultrawide|resolution|\bfps\b|frame ?rate|framerate|frame gen|anti.?alias|anisotropic|\bhdr\b|v-?sync|graphics/i],
  // Moves too: what the player does with them (a barrel roll, a dodge, flying by hand).
  ["controls", /gyro|gamepad|controller|keyboard|mouse|rumble|haptic|remap|rebind|dualsense|adaptive trigger|\bmoves?\b|barrel roll|\bdodg|\bdash\b|\bjump|strafe|lock.?on|manoeuv|maneuv|\bcombos?\b|\bparry|\bmanual(?! save)/i],
  ["audio", /audio|sound|music|surround|soundtrack/i],
  ["online", /online|multiplayer|netplay|co-?op|split.?screen|rich presence/i],
  ["saves", /\bsaves?\b|save (?:state|profile|slot|backup)|cloud save/i],
  ["access", /accessib|subtitle|colou?r.?blind|translat|locali[sz]/i],
];

/** A feature's category: by a certain word in its name, else the looser words in its name, then its words, then its list's. */
function categoryOf(name: string, item: string, listTitle: string) {
  const certain = CERTAIN.find(([, words]) => words.test(name))?.[0];
  if (certain) return STANDARD.find((s) => s.id === certain);
  return STANDARD.find((s) => s.words.test(name)) ?? CERTAIN.map(([id, words]) => (words.test(item) ? STANDARD.find((s) => s.id === id) : undefined)).find(Boolean) ?? STANDARD.find((s) => s.words.test(item)) ?? STANDARD.find((s) => s.words.test(listTitle));
}

/** The order they're shown in. */
const SHOWN_ORDER = ["graphics", "controls", "audio", "online", "mods", "saves", "access", "qol", "setup", "extras"];

/**
 * Every feature sorted into the usual categories, by its name (else its words, else the category it came in): the
 * same few for every game. A feature fitting none stays in its own category, under its own name.
 */
/** Whether two features say the same thing: most of the shorter one's telling words are in the other. */
function overlap(a: string, b: string) {
  const x = wordsOf(a);
  const y = wordsOf(b);
  if (!x.size || !y.size) return false;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  const fewer = Math.min(x.size, y.size);
  return fewer <= 2 ? both >= 1 && both / fewer >= 0.5 : both / fewer >= 0.6;
}

/** Features that overlap as one: the one that says more (its name and its words), in the place of the first. */
function mergeOverlaps(lists: DescSection[]): DescSection[] {
  const kept: { list: DescSection; at: number; item: string }[] = [];
  const out = lists.map((l) => ({ title: l.title, items: [...l.items] }));
  out.forEach((list) =>
    list.items.forEach((item, at) => {
      const same = kept.find((k) => overlap(k.item, item));
      if (!same) return void kept.push({ list, at, item });
      // The fuller one stays, where the first was; the other goes.
      if (item.length > same.item.length) same.list.items[same.at] = same.item = item;
      list.items[at] = "";
    }),
  );
  return out.map((l) => ({ ...l, items: l.items.filter(Boolean) })).filter((l) => l.items.length);
}

function standardise(all: DescSection[]): Category[] {
  const lists = mergeOverlaps(all);
  const into = new globalThis.Map<string, string[]>();
  const own: DescSection[] = [];
  for (const list of lists)
    for (const item of list.items) {
      const name = split(item)[0];
      const fit = categoryOf(name, item, list.title);
      if (fit) into.set(fit.id, [...(into.get(fit.id) ?? []), item]);
      else {
        const mine = own.find((o) => o.title === list.title);
        if (mine) mine.items.push(item);
        else own.push({ title: list.title, items: [item] });
      }
    }
  const standard = SHOWN_ORDER.flatMap((id) => {
    const s = STANDARD.find((x) => x.id === id)!;
    const items = into.get(id);
    return items ? [{ title: s.title(), items, icon: s.icon, id: s.id }] : [];
  });
  return [...standard, ...own];
}

/**
 * A Features list's categories as tabs along the top, pointing at one shows it. More than fit with their names: their
 * icons only, spread evenly across (each named on pointing).
 */
function FeatureTabs({ sections, at, choose }: { sections: Category[]; at: number | null; choose: (i: number | null) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const full = useRef(0);
  const [icons, setIcons] = useState(true);
  // Icons only: the room left beside them, for the pointed-at one's name.
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    // How wide they are with their names (measured while they show them), against the room there is.
    const check = () => {
      if (!el.dataset.icons) full.current = el.scrollWidth;
      // Always icons only: the pointed-at one shows its name.
      setIcons(true);
      setRoom(el.clientWidth - sections.length * 48);
    };
    full.current = 0;
    check();
    const sized = new ResizeObserver(check);
    sized.observe(el);
    return () => sized.disconnect();
  }, [sections]);
  // Each category its own icon, none the same as another's.
  const icons_ = useMemo(() => {
    const taken = new Set<ComponentType<{ size?: number }>>();
    return sections.map((s) => {
      const own = (s as Category).icon;
      if (own) taken.add(own);
      return own ?? categoryIcon(s.title, s.items, taken);
    });
  }, [sections]);
  // Another tab, by pointing, a click or the keys: a whoosh as it changes.
  const go = (i: number | null) => {
    if (i !== null && i !== at) sound("tabSlider");
    choose(i);
  };
  return (
    <div ref={row} className="features-box-tabs" role="tablist" data-icons={icons || undefined} data-none={at === null || undefined} style={{ "--cat": colourOf(at === null ? undefined : sections[at]) } as CSSProperties} onPointerLeave={() => go(null)} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && go(null)}>
      {sections.map((s, i) => (
        <button key={s.title + i} type="button" role="tab" style={{ "--cat": colourOf(s) } as CSSProperties} aria-selected={i === at} aria-label={icons ? s.title : undefined} onPointerEnter={() => go(i)} onFocus={() => go(i)} onClick={() => go(i)}>
          {createElement(icons_[i], { size: icons ? 20 : 17 })}
          {/* Icons only: the pointed-at one shows its name too, where there's room for it. */}
          <span className="features-box-tab-name" data-shut={(icons && !(i === at && s.title.length * 8.5 + 14 <= room)) || undefined}>{s.title}</span>
        </button>
      ))}

    </div>
  );
}

/** The line under the chosen tab, sliding over to the next one chosen. */
function TabSlider({ at, again }: { at: number; again?: unknown }) {
  const line = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = line.current;
    const row = el?.parentElement;
    if (!el || !row) return;
    const place = () => {
      // Right under the chosen tab's icon, a little wider than it: the icon stays put as the tab widens for its name.
      const tab = row.querySelectorAll<HTMLElement>("[role=tab]")[at];
      const icon = tab?.querySelector("svg");
      if (!tab || !icon) return;
      const box = icon.getBoundingClientRect();
      const left = box.left - row.getBoundingClientRect().left + row.scrollLeft - 6;
      el.style.width = `${box.width + 12}px`;
      el.style.transform = `translateX(${left}px)`;
    };
    place();
    const sized = new ResizeObserver(place);
    sized.observe(row);
    // As a tab widens or narrows (its name in or out), the icons shift in the centred row: the line follows each frame.
    row.querySelectorAll("[role=tab]").forEach((tab) => sized.observe(tab));
    return () => sized.disconnect();
  }, [at, again]);
  return <span ref={line} className="features-box-tab-line" aria-hidden="true" />;
}

/** Words to compare by: lower case, no marks, no small words. */
const wordsOf = (text: string) =>
  new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !["and", "the", "with", "for"].includes(w)),
  );
const alike = (a: Set<string>, b: Set<string>) => {
  if (!a.size || !b.size) return false;
  let both = 0;
  for (const w of a) if (b.has(w)) both++;
  return both / Math.min(a.size, b.size) >= 0.6;
};
const nameKey = (item: string) => split(item)[0].toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** What a feature from App details is called in a README or description: its tag's other names. */
const DETAIL_LIKE: Record<string, RegExp> = {
  "widescreen": /widescreen|16:9|aspect ratio/i,
  "ultrawide": /ultra-?wide|21:9|32:9/i,
  "unlocked framerate": /\bfps\b|frame ?rate|refresh rate|uncapped/i,
  "increased internal resolution": /resolution|\b[48]k\b|upscal/i,
  "controller support": /controller|gamepad|joypad/i,
  "keyboard and mouse": /keyboard|mouse/i,
  "online co-op": /co-?op/i,
  "split-screen co-op": /split-?screen/i,
  "split screen": /split-?screen/i,
  "online multiplayer": /multiplayer|netplay|online play/i,
  "vr": /\bvr\b|virtual reality/i,
  "mod support": /\bmods?\b|modding/i,
};

/**
 * Categories saying the same thing as one: ones named alike, or sharing most of their features. A feature that only
 * names another category (a summary list) goes; and a feature in more than one, only in the first.
 */
function mergeAlike(lists: DescSection[]): DescSection[] {
  const out: DescSection[] = [];
  for (const list of lists) {
    const same = out.find((o) => {
      if (alike(wordsOf(o.title), wordsOf(list.title))) return true;
      const theirs = new Set(o.items.map(nameKey));
      const shared = list.items.filter((i) => theirs.has(nameKey(i))).length;
      return shared / Math.min(list.items.length, o.items.length) >= 0.5;
    });
    if (same) same.items = [...same.items, ...list.items];
    else out.push({ title: list.title, items: [...list.items] });
  }
  const titles = out.map((o) => wordsOf(o.title));
  const seen = new Set<string>();
  return out
    .map((o, k) => ({
      ...o,
      items: o.items.filter((item) => {
        const key = nameKey(item);
        if (seen.has(key)) return false;
        seen.add(key);
        return !titles.some((words, j) => j !== k && item.length < 40 && alike(words, wordsOf(item)));
      }),
    }))
    .filter((o) => o.items.length);
}

/** Long words' usual short forms. */
const SHORTER: [RegExp, string][] = [
  [/\band\b/gi, "&"],
  [/\bconfiguration\b/gi, "config"],
  [/\binformation\b/gi, "info"],
  [/\bapplication\b/gi, "app"],
  [/\bmultiplayer\b/gi, "multiplayer"],
  [/\bresolution\b/gi, "res"],
  [/\banti-?aliasing\b/gi, "AA"],
  [/\banisotropic filtering\b/gi, "AF"],
  [/\bframes per second\b/gi, "FPS"],
  [/\b(?:keyboard & mouse|mouse & keyboard)\b/gi, "Mouse & KB"],
  [/(\d+:\d+)\s+widescreen\s*&\s*(\d+:\d+)\s+ultrawide/gi, "$1 & $2 wide"],
  [/\bultra-?wide\b/gi, "ultrawide"],
  [/\bwidescreen\b/gi, "wide"],
  [/\bcontroller\b/gi, "pad"],
  [/\bhardware\b/gi, "HW"],
  [/\bwith\b/gi, "w/"],
  [/\bsupport(ed)? for\b\s*/gi, ""],
  [/\b(?:full|native|built-in|complete)\s+/gi, ""],
];

/** A feature's name kept short when it's long: no asides in brackets, then the usual short forms. */
function shorterName(name: string) {
  if (name.length <= 26) return name;
  let text = name.replace(/\s*\([^)]*\)/g, "").trim();
  for (const [long, short] of SHORTER) {
    if (text.length <= 26) break;
    text = text.replace(long, short).replace(/\s+/g, " ").trim();
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A feature's words kept short: no asides in brackets, its first sentence, and cut at a pause past about 80 letters. */
function simpler(words: string) {
  let text = words.replace(/\s*\([^)]*\)/g, "").split(/(?<=[.!?])\s/)[0].replace(/[.;:,]+$/, "").trim();
  if (text.length <= 80) return text;
  const pause = Math.max(text.lastIndexOf(", ", 80), text.lastIndexOf(" / ", 80), text.lastIndexOf("; ", 80));
  text = pause > 30 ? text.slice(0, pause) : text.slice(0, text.lastIndexOf(" ", 78)) + "…";
  return text;
}

/**
 * A feature's words for its hover card: a few short points, not all of it. No asides in brackets, links or file
 * paths; each sentence cut at its first pause (";", ":") or near 90 letters; its first three that say something.
 */
function tipPoints(words: string) {
  const text = words
    .replace(/\s*\([^()]*(?:\([^()]*\)[^()]*)*\)/g, "")
    .replace(/\b[a-z][\w+.-]*:\/\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const points: string[] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    let point = sentence.split(/;\s|:\s/)[0].replace(/[.;:,]+$/, "").trim();
    if (point.length > 90) {
      const pause = Math.max(point.lastIndexOf(", ", 90), point.lastIndexOf(" / ", 90));
      point = pause > 35 ? point.slice(0, pause) : `${point.slice(0, point.lastIndexOf(" ", 88))}…`;
    }
    if (point.split(/\s+/).length >= 3) points.push(point.charAt(0).toUpperCase() + point.slice(1));
    if (points.length === 3) break;
  }
  return points;
}

/** Features as boxes, two rows across: each its icon and name, big, and what it says under, smaller and fainter. */
/**
 * A feature whose words are only a list of others, three or more short ones by commas ("Native mouse & keyboard,
 * gyro, Z-targeting"): those, each a feature of its own; any other as it is.
 */
/** A name that only gathers others: Modern controls, Quality of life, Enhancements, Controls, Extras… */
const UMBRELLA = /^(?:modern|new|improved|enhanced|better|extra|more|various|other|misc\w*|general)\b|\b(?:improvements?|enhancements?|quality[- ]of[- ]life|qol|extras|additions|tweaks|features?|options|controls?|settings|graphics|audio|gameplay)$/i;

function apart(item: string, about: (part: string) => string = () => "", fewest = 3): string[] {
  const [title, words] = split(item);
  if (!words) return [item];
  // Its parts: by commas, semicolons or full stops, asides in brackets left out (they hold commas of their own).
  const parts = words
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/[.;]+$/, "")
    .split(/\s*(?:[,;]|\.\s+)\s*(?:and\s+|&\s+)?/)
    .map((p) => p.trim())
    .filter(Boolean)
    // A part that goes on from the one before ("…, or 60 fps in the overworld", "…, but not online"): one with it.
    .reduce<string[]>((all, p) => (all.length && /^(?:or|but|nor|then|which|so|except|though|although)\b/i.test(p) ? [...all.slice(0, -1), `${all[all.length - 1]}, ${p}`] : [...all, p]), []);
  // Under a gathering name, two are enough; else three. Each short, a thing's name rather than a sentence.
  if (parts.length < (UMBRELLA.test(title) ? 2 : fewest) || parts.some((p) => p.length > 60 || p.split(/\s+/).length > 9 || /[:!?]/.test(p))) return [item];
  return parts.map((p) => {
    const name = p.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
    const said = about(p);
    return said ? `${name}: ${said}` : name;
  });
}

/**
 * A feature's name and words, the words not saying the name again. Words that start with it lose it; then a few words
 * left ("Optional Manual Air Battle" over "Optional Manual Air Battle Barrel Roll") are the name, whole, its key words
 * kept and a leading "Optional" dropped; words that are only the name, none.
 */
function unrepeated(item: string): [string, string] {
  const [name, words] = split(item);
  if (!words) return [name, words];
  const flat = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (flat(words) === flat(name)) return [name, ""];
  if (!flat(words).startsWith(flat(name) + " ")) return [name, words];
  // What follows the name in the words, by as many words as the name has.
  const rest = words.split(/\s+/).slice(name.split(/\s+/).length).join(" ").replace(/^[\s:,.;—–-]+/, "");
  if (rest.split(/\s+/).length <= 3) return [words.replace(/^optional\s+/i, "").replace(/[.;]+$/, "").replace(/^\p{Ll}/u, (c) => c.toUpperCase()), ""];
  return [name, rest.replace(/^\p{Ll}/u, (c) => c.toUpperCase())];
}

/** Kinds of play that make one feature each when named together: "Online & local multiplayer". */
const KINDS = /^(?:online|local|offline|lan|couch|split-?screen|single-?player|solo|competitive|cooperative|co-?op|versus|ranked|casual)$/i;

/** A feature that's two in one, each its own: "Online & local multiplayer" as Online and Local multiplayer; else a short list in its words. */
function fill(item: string, about: (part: string) => string): string[] {
  const [name] = split(item);
  const both = name.match(/^([\w-]+)\s*(?:&|and|\/|\+|or)\s*([\w-]+)\s+(.{3,30})$/i);
  if (both && KINDS.test(both[1]) && KINDS.test(both[2]))
    return [both[1], both[2]].map((kind) => {
      const one = `${kind.charAt(0).toUpperCase()}${kind.slice(1).toLowerCase()} ${both[3].toLowerCase()}`;
      const said = about(one);
      return said ? `${one}: ${said}` : one;
    });
  return apart(item, about, 2);
}

/** A feature's key in the list of new ones: its name. */
const newKey = (item: string) => split(item)[0].toLowerCase();
/** A change that adds something: Added…, New…, Support for…. */
const ADDED = /^(?:added|adds?|new|implemented|introduced|now supports?|support for)\b/i;

/**
 * A feature's words cut down to the gist: no asides in brackets or after a dash, its first sentence, then its first
 * clause once that says enough (past ~30 letters), and at most ~70 letters, ended at a whole word.
 */
function brief(text: string) {
  let out = text.replace(/\s*\([^)]*\)/g, "").replace(/\s+[—–]\s+.*$/, "").split(/(?<=[.!?])\s+/)[0].trim();
  const pause = out.slice(30).search(/[,;:]\s/);
  if (pause >= 0) out = out.slice(0, 30 + pause);
  if (out.length > 70) out = out.slice(0, 70).replace(/\s+\S*$/, "") + "…";
  return out.replace(/[.,;:]+$/, "").replace(/^\p{Ll}/u, (c) => c.toUpperCase());
}

/** Words in a feature's name that say little (and, for, support, mode…): never its key words. */
const FILLER = /^(?:a|an|the|and|&|or|of|for|to|in|on|with|w\/|by|at|from|via|per|as|into|support(?:ed|s)?|option(?:s|al)?|mode|setting(?:s)?|feature(?:s)?|ability|able|can|be|is|full|native|built-in|improved|better|new|custom|extended|increased|enhanced|added|more)$/i;
/** A feature's name with only its key words (one or two) standing out: names (FSR, 4K) first, then the longest. */
function keyWords(name: string) {
  const parts = name.split(/(\s+)/);
  const ranked = parts
    .map((w, k) => ({ w: w.replace(/[^\p{L}\p{N}+-]/gu, ""), k }))
    .filter(({ w }) => w && !FILLER.test(w))
    .sort((x, y) => Number(/^[\p{Lu}\p{N}]{2,}$/u.test(y.w)) - Number(/^[\p{Lu}\p{N}]{2,}$/u.test(x.w)) || y.w.length - x.w.length);
  // Usually one or two: names in capitals (FSR, 4K) alone when it has them, else its two longest words.
  const names = ranked.filter(({ w }) => /^[\p{Lu}\p{N}]{2,}$/u.test(w));
  const keys = new Set((names.length ? names : ranked).slice(0, 2).map(({ k }) => k));
  return parts.map((w, k) => (keys.has(k) || !w.trim() ? w : <span key={k} className="features-box-filler">{w}</span>));
}

/** A feature pointed at, told in the title row: its name, what it says, its category's colour. */
type Told = { name: string; text: string; colour?: string; icon: ComponentType<{ size?: number }> };

function FeatureGrid({ items, fresh, groups = [], colours = [], lit = null, onTell }: { items: string[]; fresh: Set<string>; groups?: number[]; colours?: string[]; lit?: number | null; onTell?: (told: Told | null) => void }) {
  // A tab pointed at: the row slides to its first feature.
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = grid.current?.querySelector<HTMLElement>(".features-box-grid");
    const group = lit === null || !row ? [] : [...row.querySelectorAll<HTMLElement>(`[data-group="${lit}"]`)];
    if (!row || !group.length) return;
    // Its features in the middle of the row, as far as there are others either side to let them (the row stops at its ends).
    const at = row.getBoundingClientRect();
    const from = Math.min(...group.map((g) => g.getBoundingClientRect().left));
    const to = Math.max(...group.map((g) => g.getBoundingClientRect().right));
    // The first tab's from the very start, its first feature first.
    row.scrollTo({ left: lit === 0 ? 0 : row.scrollLeft + (from + to) / 2 - (at.left + at.width / 2), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [lit]);
  // Each feature its own icon, none the same as another's (while there are enough).
  const icons = useMemo(() => {
    const taken = new Set<ComponentType<{ size?: number }>>();
    return items.map((item) => featureIcon(item, taken));
  }, [items]);
  // A feature pointed at: what it says, told where the tabs are (the box's title row), in their place a moment.
  const wait = useRef(0);
  useEffect(() => () => clearTimeout(wait.current), []);
  const point = (i: number) => {
    clearTimeout(wait.current);
    wait.current = window.setTimeout(() => {
      const [name, words] = unrepeated(items[i]);
      const points = tipPoints(words);
      onTell?.({ name, text: brief(points[0] ?? simpler(words)), colour: colours[i], icon: icons[i] });
    }, 60);
  };
  const leave = () => {
    clearTimeout(wait.current);
    onTell?.(null);
  };
  return (
    <div ref={grid} className="features-box-page" data-lit={lit === null ? undefined : ""}>
    <SideScroller className="features-box-grid" again={items} label={{ previous: t`Previous features`, next: t`More features` }}>
      {items.map((item, i) => {
        const [name, words] = unrepeated(item);
        return (
          <div
            key={i}
            role="listitem"
            className="features-box-item"
            data-plain={!words || undefined}
            data-long={name.length > 22 || undefined}
            data-group={groups[i]}
            data-on={(lit !== null && groups[i] === lit) || undefined}
            style={{ "--i": i, "--cat": colours[i] } as CSSProperties}
            onPointerEnter={() => (words ? point(i) : leave())}
            onPointerLeave={leave}
          >
            <span className="features-box-item-title">
              <span className="features-box-item-icon">
                {createElement(icons[i], { size: 20 })}
              </span>
              <span className="features-box-item-name">{keyWords(name.length > 30 ? shorterName(name) : name)}</span>
              {words && <Info className="features-box-info" size={12} aria-hidden="true" />}
            </span>
          </div>
        );
      })}
    </SideScroller>
    </div>
  );
}

/**
 * An app's Features list (an Overview box): the feature lists in its description and at the start of its README, as
 * tabs of pills, each with its icon. Nothing to show, no box.
 */
export function FeaturesBox({ entry }: { entry: Entry }) {
  const { client, settings, setSettings } = useLauncher();
  const [markdown, setMarkdown] = useState<string | null>(() => keptAnswer<{ markdown: string } | null>(appKey.readme(entry.slug))?.markdown ?? null);
  useEffect(() => {
    let live = true;
    answer(appKey.readme(entry.slug), () => client.readme(entry.slug)).then(
      (r) => live && setMarkdown(r?.markdown ?? null),
      () => {},
    );
    return () => void (live = false);
  }, [client, entry.slug]);
  // What its releases of the last 30 days added, for the features that are new.
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    client.releases(entry.slug, 10, null, true).then(
      (page) => live && setRecent(page.items.filter((r) => Date.now() - r.releasedAt < 30 * 24 * 3600 * 1000).flatMap((r) => (r.notes ? changeLines(r.notes) : []))),
      () => {},
    );
    return () => void (live = false);
  }, [client, entry.slug]);
  // A sentence of the README naming a feature, to say more of it: not a list again, nor the name it starts with.
  const about = useMemo(() => {
    const sentences = (markdown ?? "")
      .replace(/```[\s\S]*?```/g, "")
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[*_`#>|]+/g, " ")
      .split(/(?<=[.!?])\s+|\n+/)
      .map((l) => l.replace(/^\s*[-+]\s+/, "").replace(/\s+/g, " ").trim());
    return (part: string) => {
      const name = part.toLowerCase();
      const line = sentences.find((l) => l.length >= 25 && l.length <= 160 && l.toLowerCase().includes(name) && l.split(",").length < 3) ?? "";
      return line.replace(/^[^:]{2,40}:\s+/, "");
    };
  }, [markdown]);
  const { sections, fresh } = useMemo(() => {
    const unnamed = t({ message: "Features", comment: "Name of a features list taken from an app's description or README, when it had none" });
    // The description's lists too, without what's a button or link set out as one.
    const fromDescription = (entry.description ? describe(entry.description).sections : []).map((s) => ({ ...s, items: s.items.filter((item) => isFeature(item)) })).filter((s) => s.items.length >= 3);
    const all: DescSection[] = [...fromDescription, ...(markdown ? readmeFeatures(markdown, unnamed) : []), ...(markdown ? readmeIntroFeatures(markdown, unnamed) : [])];
    // A feature that only sums up others (Modern controls: mouse & keyboard, gyro, Z-targeting): each its own.
    // Each with its own words where the README says more of it: a sentence naming it, not that list again.
    for (const list of all) list.items = list.items.flatMap((item) => apart(item, about));
    // The same list twice (in both): once.
    const seen = new Set<string>();
    const lists = all.filter((s) => {
      const key = s.title.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    // App details' features (chosen for the app, so the surer): one the lists name too takes its name, the lists' words
    // its description; the rest added as they are, first.
    const fromDetails: string[] = [];
    for (const [tag, name] of featureTags(entry)) {
      const like = DETAIL_LIKE[tag];
      let hit = false;
      for (const list of lists) {
        list.items = list.items.map((item) => {
          const [title, words] = split(item);
          if (hit || !like?.test(title)) return item;
          hit = true;
          return `${name}: ${words || title}`;
        });
        if (hit) break;
      }
      if (!hit) fromDetails.push(name);
    }
    if (fromDetails.length) lists.unshift({ title: unnamed, items: fromDetails });
    // Key features (FSR, gyro…) the README only names in passing, in a sentence or a chapter's name: those not listed yet.
    const key = markdown ? readmeKeyFeatures(markdown, lists.flatMap((s) => s.items)) : [];
    if (key.length) lists.push({ title: unnamed, items: key });
    // New in the last 30 days: what a release added that's a feature. One the lists have is marked; the rest added.
    const fresh = new Set<string>();
    const added: string[] = [];
    for (const line of recent) {
      if (!ADDED.test(line) || !isFeature(line) || line.length > 80) continue;
      const text = line.replace(/^(?:added|adds?|new|implemented|introduced|now supports?)\s+(?:support for\s+)?|^support for\s+/i, "").replace(/[.!]+$/, "").replace(/^\p{Ll}/u, (c) => c.toUpperCase());
      if (text.length < 3) continue;
      const key = keyFeatureIn(text);
      const words = wordsOf(text);
      const hit = lists.flatMap((l) => l.items).find((item) => (key && keyFeatureIn(item) === key) || alike(wordsOf(split(item)[0]), words));
      if (hit) fresh.add(newKey(hit));
      else if (!added.some((a) => alike(wordsOf(a), words))) (added.push(text), fresh.add(newKey(text)));
    }
    if (added.length) lists.push({ title: unnamed, items: added });
    return { sections: mergeAlike(lists), fresh };
  }, [entry, markdown, recent, about]);
  const grouped = useMemo(() => {
    const unnamed = t({ message: "Features", comment: "Name of a features list taken from an app's description or README, when it had none" });
    // A tab with few features (under 3): any that are two or more in one, each its own (Online & local multiplayer as
    // Online and Local multiplayer; a short list in its words), so it has 3 to 5 if it fairly can; nothing made up.
    const lists = standardise(sections).map((c) => {
      if (c.items.length >= 3) return c;
      const items: string[] = [];
      for (const item of c.items) for (const one of fill(item, about)) if (!items.some((i) => newKey(i) === newKey(one))) items.push(one);
      return { ...c, items: items.slice(0, Math.max(5, c.items.length)) };
    });
    // Every standard category with a feature has its tab, even one; small ones of their own (under 4) together in More.
    if (lists.length < 2) return lists;
    const isSmall = (s: Category) => !s.icon && s.items.length < 4;
    const small = lists.filter(isSmall);
    if (!small.length) return lists;
    const big = lists.filter((s) => !isSmall(s));
    const more = { title: t({ message: "More", comment: "Features list: the category the small categories of features are put together in" }), items: small.flatMap((s) => s.items) };
    return big.length ? [...big, more] : [{ ...more, title: unnamed }];
  }, [sections, about]);
  // The feature pointed at, its words told where the tabs are.
  const [told, setTellNow] = useState<Told | null>(null);
  // The last one told, kept as it fades out (state, so what's shown is always the one pointed at now).
  const [lastTold, setLastTold] = useState<Told | null>(null);
  const setTold = (next: Told | null) => {
    setTellNow(next);
    if (next) setLastTold(next);
  };
  // The tab pointed at, whose features light up: none till one is.
  const [tab, setTab] = useState<number | null>(null);
  // Its features lit for a moment (0.7 seconds) as a tab is pointed at, then plain again, the tab still chosen.
  const [lit, setLit] = useState<number | null>(null);
  useEffect(() => {
    setLit(tab);
    if (tab === null) return;
    const done = window.setTimeout(() => setLit(null), 700);
    return () => clearTimeout(done);
  }, [tab]);
  // Every feature on one page, in the tabs' order, each knowing its category and colour.
  // The same feature twice ("Translations" and "Translation", "Fan translations" after "Translations"): once, the first.
  const page = useMemo(() => {
    const stems = (text: string) => new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w && !FILLER.test(w)).map((w) => w.replace(/(?:es|s)$/, "")));
    // A name that says nothing of what it is ("Several at once", "Many fixes"): its words tell it instead.
    const VAGUE = /^(?:several|many|various|multiple|all|other|others|things?|stuff|once|lots?|more|misc|general|extras?|fixes|changes|tweaks|faster|better)$/;
    const vague = (words: Set<string>) => [...words].every((w) => VAGUE.test(w));
    const kept: { words: Set<string>; text: Set<string>; k: number }[] = [];
    const items: string[] = [];
    const groups: number[] = [];
    const colours: string[] = [];
    grouped.forEach((g, k) =>
      g.items.forEach((item) => {
        const [name, words] = split(item);
        const mine = { words: stems(name), text: stems(`${name} ${words}`), k };
        const within = (a: Set<string>, b: Set<string>) => a.size > 0 && [...a].every((w) => b.has(w));
        const at = kept.findIndex((other) => {
          if (!mine.words.size || !other.words.size) return false;
          // The same words; or, in one category, one word that the other has too (Translations, Fan translations).
          if (within(mine.words, other.words) && within(other.words, mine.words)) return true;
          if (other.k === k && ((within(mine.words, other.words) && mine.words.size === 1) || (within(other.words, mine.words) && other.words.size === 1))) return true;
          // A vague one whose words name the other ("Several at once: fan translations…" and Translations).
          return (vague(other.words) && within(mine.words, other.text) && mine.words.size <= 2) || (vague(mine.words) && within(other.words, mine.text) && other.words.size <= 2);
        });
        if (at < 0) {
          kept.push(mine);
          items.push(item);
          groups.push(k);
          colours.push(colourOf(g));
        } else if (vague(kept[at].words) && !vague(mine.words)) {
          // The one kept was the vague one: this, with the clearer name, in its place.
          kept[at] = mine;
          items[at] = item;
          groups[at] = k;
          colours[at] = colourOf(g);
        }
      }),
    );
    // In each category, features of a like length side by side: the two in a column (one over the other) alike, so a
    // long name's wider column holds another long one rather than a short one left with room to spare.
    const order = items.map((_, i) => i).sort((x, y) => groups[x] - groups[y] || split(items[y])[0].length - split(items[x])[0].length);
    return { items: order.map((i) => items[i]), groups: order.map((i) => groups[i]), colours: order.map((i) => colours[i]) };
  }, [grouped]);
  if (!grouped.length) return null;
  const open = !settings.featuresClosed;
  return (
    <section className="panel content-panel features-box" data-open={open || undefined} aria-label={t`Features list`}>
      {/* Its title row: opened, its categories as tabs in it, between the title and the arrow; closed, no tabs. */}
      <div className="features-box-head" data-tabs={(open && grouped.length > 1) || undefined}>
        <button type="button" className="eyebrow project-details-toggle" aria-expanded={open} onClick={() => setSettings({ ...settings, featuresClosed: open || undefined })}>
          <span className="section-title">
            <ListChecks size={15} aria-hidden="true" />
            {t({ message: "FEATURES LIST", comment: "Title of an app page's box of its features, in capitals like the other boxes' titles" })}
            {/* How its features are found, and where: on pointing. */}
            <span
              className="features-box-help"
              data-tip={t({ message: "How features are found", comment: "Tooltip title of the ? beside an app page's Features list title" })}
              data-tip-desc={t({
                message: "Collected automatically from the app's description and its README (its project page), both written by its developer. It may miss some features or include a few that aren't quite right.",
                comment: "Tooltip text of the ? beside an app page's Features list title",
              })}
              onClick={(e) => e.stopPropagation()}
            >
              <CircleHelp size={14} aria-hidden="true" />
            </span>
          </span>
          {!(open && grouped.length > 1) && <ChevronDown size={19} aria-hidden="true" />}
        </button>
        {open && grouped.length > 1 && (
          <>
            {/* A feature pointed at: its words fade in here, over the tabs, which fade out a moment. */}
            <div className="features-box-tabs-place" data-told={told ? "" : undefined}>
              <FeatureTabs sections={grouped} at={tab === null ? null : Math.min(tab, grouped.length - 1)} choose={setTab} />
              {lastTold && (
                <div className="features-box-told" style={{ "--cat": lastTold.colour } as CSSProperties} aria-live="polite">
                  {createElement(lastTold.icon, { size: 18 })}
                  <span>{lastTold.text}</span>
                </div>
              )}
            </div>
            <button type="button" className="eyebrow project-details-toggle features-box-chevron" aria-expanded={open} aria-label={t`Close the features list`} onClick={() => setSettings({ ...settings, featuresClosed: true })}>
              <ChevronDown size={19} aria-hidden="true" />
            </button>
          </>
        )}
      </div>
      {open && (
        <div className="features-box-body">
          <FeatureGrid items={page.items} fresh={fresh} groups={page.groups} colours={page.colours} lit={lit} onTell={setTold} />
        </div>
      )}
    </section>
  );
}
