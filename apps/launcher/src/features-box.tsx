import { t } from "@lingui/core/macro";
import { ChevronDown, ChevronLeft, ChevronRight, CircleHelp, ListChecks } from "lucide-react";
import { createElement, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import type { Entry } from "@quiverlauncher/api";
import { answer, appKey, keptAnswer } from "./app-memory";
import { describe, type DescSection } from "./describe";
import { categoryIcon, featureIcon } from "./hero-info";
import { Accessibility, Gamepad2, Gift, HeartHandshake, Monitor, Package, Save, Users, Volume2, Wrench } from "lucide-react";
import { isFeature, readmeFeatures, readmeIntroFeatures, readmeKeyFeatures } from "./readme-features";
import { split } from "./feature-words";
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
  const by = (way: number) => track.current?.scrollBy({ left: way * track.current.clientWidth * 0.8, behavior: "smooth" });
  const glide = useRef<{ wait?: number; frame?: number }>({});
  const stopGlide = () => {
    clearTimeout(glide.current.wait);
    cancelAnimationFrame(glide.current.frame ?? 0);
    glide.current = {};
  };
  const startGlide = (way: number) => {
    stopGlide();
    glide.current.wait = window.setTimeout(() => {
      let last = performance.now();
      const step = (now: number) => {
        const el = track.current;
        if (!el) return;
        el.scrollLeft += way * (now - last) * 0.32;
        last = now;
        glide.current.frame = requestAnimationFrame(step);
      };
      glide.current.frame = requestAnimationFrame(step);
    }, 1000);
  };
  useEffect(() => stopGlide, []);
  // At the end, its arrow goes, and the glide with it.
  useEffect(() => {
    if (ends.start || ends.end) stopGlide();
  }, [ends.start, ends.end]);
  return (
    <div className="features-box-scroller" data-start={ends.start || undefined} data-end={ends.end || undefined}>
      <div ref={track} className={className}>
        {children}
      </div>
      {!ends.start && (
        <button type="button" className="features-box-arrow" data-way="previous" aria-label={label.previous} onClick={() => by(-1)} onPointerEnter={() => startGlide(-1)} onPointerLeave={stopGlide}>
          <ChevronLeft size={22} aria-hidden="true" />
        </button>
      )}
      {!ends.end && (
        <button type="button" className="features-box-arrow" data-way="next" aria-label={label.next} onClick={() => by(1)} onPointerEnter={() => startGlide(1)} onPointerLeave={stopGlide}>
          <ChevronRight size={22} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

type Icon = ComponentType<{ size?: number }>;
/** A category of features, and its own icon where it's one of the usual ones. */
type Category = DescSection & { icon?: Icon };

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
  ["setup", /launcher|quiver|installer|\binstall(?:s|ation|ations)?\b|portable|auto.?updat|\bupdater\b|\brom\b|decrypt|\bdump/i],
  // Add-ons too: packs (voices, textures), an undub, cheats, new fonts.
  ["mods", /\bmods?\b|modding|mod (?:manager|loader|catalog|support)|\bpacks?\b|\bundub|\bcheats?\b|(?:hd|vector|custom|new) fonts?/i],
  ["graphics", /dlss|\bfsr\b|fidelityfx|xess|upscal|ray.?trac|path.?trac|widescreen|ultrawide|resolution|\bfps\b|frame ?rate|framerate|frame gen|anti.?alias|anisotropic|\bhdr\b|v-?sync|graphics/i],
  ["controls", /gyro|gamepad|controller|keyboard|mouse|rumble|haptic|remap|rebind|dualsense|adaptive trigger/i],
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
    return items ? [{ title: s.title(), items, icon: s.icon }] : [];
  });
  return [...standard, ...own];
}

/**
 * A Features list's categories as tabs along the top, pointing at one shows it. More than fit with their names: their
 * icons only, spread evenly across (each named on pointing).
 */
function FeatureTabs({ sections, at, choose }: { sections: DescSection[]; at: number; choose: (i: number) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const full = useRef(0);
  const [icons, setIcons] = useState(false);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    // How wide they are with their names (measured while they show them), against the room there is.
    const check = () => {
      if (!el.dataset.icons) full.current = el.scrollWidth;
      setIcons(full.current > el.clientWidth + 1);
    };
    delete el.dataset.icons;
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
  return (
    <div ref={row} className="features-box-tabs" role="tablist" data-icons={icons || undefined}>
      {sections.map((s, i) => (
        <button key={s.title + i} type="button" role="tab" aria-selected={i === at} aria-label={icons ? s.title : undefined} title={icons ? s.title : undefined} onPointerEnter={() => choose(i)} onFocus={() => choose(i)} onClick={() => choose(i)}>
          {createElement(icons_[i], { size: icons ? 20 : 17 })}
          {!icons && s.title}
        </button>
      ))}
      <TabSlider at={at} again={icons} />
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
      const tab = row.querySelectorAll<HTMLElement>("[role=tab]")[at];
      if (!tab) return;
      el.style.width = `${tab.offsetWidth - 20}px`;
      el.style.transform = `translateX(${tab.offsetLeft + 10}px)`;
    };
    place();
    const sized = new ResizeObserver(place);
    sized.observe(row);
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
function FeatureGrid({ items }: { items: string[] }) {
  // Each feature its own icon, none the same as another's (while there are enough).
  const icons = useMemo(() => {
    const taken = new Set<ComponentType<{ size?: number }>>();
    return items.map((item) => featureIcon(item, taken));
  }, [items]);
  // A feature cut short: pointing at it a moment shows it whole, in a little card of its own by it.
  const [tip, setTip] = useState<{ i: number; box: DOMRect } | null>(null);
  const wait = useRef(0);
  useEffect(() => () => clearTimeout(wait.current), []);
  const point = (i: number, el: HTMLElement) => {
    clearTimeout(wait.current);
    wait.current = window.setTimeout(() => setTip({ i, box: el.getBoundingClientRect() }), 350);
  };
  const leave = () => {
    clearTimeout(wait.current);
    setTip(null);
  };
  const tipped = tip && split(items[tip.i]);
  return (
    <>
    <SideScroller className="features-box-grid" again={items} label={{ previous: t`Previous features`, next: t`More features` }}>
      {items.map((item, i) => {
        const [name, words] = split(item);
        return (
          <div
            key={i}
            role="listitem"
            className="features-box-item"
            data-plain={!words || undefined}
            style={{ "--i": i } as CSSProperties}
            onPointerEnter={(e) => (shorterName(name) !== name || (words && simpler(words) !== words)) && point(i, e.currentTarget)}
            onPointerLeave={leave}
          >
            <span className="features-box-item-title">
              {createElement(icons[i], { size: 18 })}
              <span>{shorterName(name)}</span>
            </span>
            {words && <small>{simpler(words)}</small>}
          </div>
        );
      })}
    </SideScroller>
    {tip &&
      tipped &&
      createPortal(
        <div
          className="feature-tip"
          role="tooltip"
          style={{
            left: Math.max(8, Math.min(tip.box.left, window.innerWidth - 328)),
            top: tip.box.bottom + 8 + 160 > window.innerHeight ? undefined : tip.box.bottom + 8,
            bottom: tip.box.bottom + 8 + 160 > window.innerHeight ? window.innerHeight - tip.box.top + 8 : undefined,
          }}
        >
          <span className="feature-tip-title">
            {createElement(icons[tip.i], { size: 18 })}
            {tipped[0]}
          </span>
          {tipped[1] &&
            ((points) =>
              points.length > 1 ? (
                <ul className="feature-tip-points">
                  {points.map((p, k) => (
                    <li key={k}>{p}</li>
                  ))}
                </ul>
              ) : (
                <p>{points[0] ?? simpler(tipped[1])}</p>
              ))(tipPoints(tipped[1]))}
        </div>,
        document.body,
      )}
    </>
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
  const sections = useMemo(() => {
    const unnamed = t({ message: "Features", comment: "Name of a features list taken from an app's description or README, when it had none" });
    // The description's lists too, without what's a button or link set out as one.
    const fromDescription = (entry.description ? describe(entry.description).sections : []).map((s) => ({ ...s, items: s.items.filter((item) => isFeature(item)) })).filter((s) => s.items.length >= 3);
    const all: DescSection[] = [...fromDescription, ...(markdown ? readmeFeatures(markdown, unnamed) : []), ...(markdown ? readmeIntroFeatures(markdown, unnamed) : [])];
    // The same list twice (in both): once.
    const seen = new Set<string>();
    const lists = all.filter((s) => {
      const key = s.title.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    // Key features (FSR, gyro…) the README only names in passing, in a sentence or a chapter's name: those not listed yet.
    const key = markdown ? readmeKeyFeatures(markdown, lists.flatMap((s) => s.items)) : [];
    if (key.length) lists.push({ title: unnamed, items: key });
    return mergeAlike(lists);
  }, [entry.description, markdown]);
  const grouped = useMemo(() => {
    const unnamed = t({ message: "Features", comment: "Name of a features list taken from an app's description or README, when it had none" });
    const lists = standardise(sections);
    // Small categories (fewer than 4) together in one, More, at the end.
    if (lists.length < 2) return lists;
    // A category with only one feature goes there too, even one of the standard ones (Graphics, Controls…).
    const isSmall = (s: Category) => s.items.length === 1 || (!s.icon && s.items.length < 4);
    const small = lists.filter(isSmall);
    if (!small.length) return lists;
    const big = lists.filter((s) => !isSmall(s));
    const more = { title: t({ message: "More", comment: "Features list: the category the small categories of features are put together in" }), items: small.flatMap((s) => s.items) };
    return big.length ? [...big, more] : [{ ...more, title: unnamed }];
  }, [sections]);
  const [tab, setTab] = useState(0);
  if (!grouped.length) return null;
  const shown = grouped[Math.min(tab, grouped.length - 1)];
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
            <FeatureTabs sections={grouped} at={Math.min(tab, grouped.length - 1)} choose={setTab} />
            <button type="button" className="eyebrow project-details-toggle features-box-chevron" aria-expanded={open} aria-label={t`Close the features list`} onClick={() => setSettings({ ...settings, featuresClosed: true })}>
              <ChevronDown size={19} aria-hidden="true" />
            </button>
          </>
        )}
      </div>
      {open && (
        <div className="features-box-body">
          <FeatureGrid key={tab} items={shown.items} />
        </div>
      )}
    </section>
  );
}
