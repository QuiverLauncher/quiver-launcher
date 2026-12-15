/**
 * An app's README in chapters (detail.tsx's Readme): cut at its main headings, each a folded section with an icon
 * picked from its title's words, as Settings' sections look. What comes before the first heading stays open on top.
 *
 * Every README is different, so nothing here knows its chapters: the main heading level is the biggest one it uses
 * more than once (a single # title over ## chapters leaves the title out), and each chapter is its heading and what's
 * under it up to the next. Headings in code blocks aren't headings. Link references ([name]: url), wherever they are,
 * go with every chapter, so a link in one still works.
 */
import { useEffect, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { ChevronsDownUp, ChevronsUpDown, AlertTriangle, Gauge, Minus, Plus, RefreshCw, Shield as ShieldIcon, BookOpen, ChevronDown, Clock, Download, FileText, Gamepad2, Hammer, HelpCircle, Image as ImageIcon, Info, ListChecks, Scale, Settings2, Sparkles, Users, Wrench, Heart, Puzzle, Bug, Code2, Map } from "lucide-react";
import { Markdown } from "@quiverlauncher/ui/markdown";
import { listIcon } from "./readme-list-icons";
import { msg, plural, t } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { i18n } from "@quiverlauncher/i18n";
import { Sparkle } from "lucide-react";
import { Trans } from "@lingui/react/macro";
import { Keyboard, Languages, ListTree, Monitor, Save, Trophy, Volume2, Wifi } from "lucide-react";

type Chapter = { title: string; body: string };

/** Each icon with the words in a chapter's title that pick it, the first that matches winning. */
const ICONS: [RegExp, typeof FileText][] = [
  // A release's notes' chapters (Releases), as changelogs name them.
  [/^(summary|tl;?dr|overview|highlights?)$/i, Info],
  [/breaking|deprecat|warning|important|attention/i, AlertTriangle],
  [/multiplayer|online|netplay|co-?op\b|together|\blan\b|network/i, Wifi],
  [/\bsav(?:e|es|ing)\b|save ?data|memory card|backup/i, Save],
  [/graphic|display|resolution|widescreen|render|video|visual|texture|shader/i, Monitor],
  [/audio|sound|music|volume/i, Volume2],
  [/shortcut|hotkey|keyboard/i, Keyboard],
  [/achievement|trophy|trophies/i, Trophy],
  [/language|translat|locali[sz]/i, Languages],
  [/security|vulnerab/i, ShieldIcon],
  [/performance|speed|optimi[sz]/i, Gauge],
  [/^(new|added|additions?)\b|\badded\b|new features?/i, Plus],
  [/^(changed|changes)\b|\bchanged\b|tweak/i, RefreshCw],
  [/removed|removal/i, Minus],
  [/fixe[sd]|bug ?fix|fixed/i, Wrench],
  [/install|setup|set up|getting started|download|quick ?start/i, Download],
  [/build|compil|from source|develop/i, Hammer],
  [/feature|highlight|what.?s new|improvement/i, Sparkles],
  [/control|usage|how to play|playing|gameplay|keybind|input/i, Gamepad2],
  [/donat|sponsor|support us|support the|funding/i, Heart],
  [/require|prerequisite|dependenc|support|compatib|platform/i, ListChecks],
  [/config|setting|option|customi[sz]/i, Settings2],
  [/faq|question|help/i, HelpCircle],
  [/troubleshoot|known issue|issue|problem|fix/i, Wrench],
  [/bug|report/i, Bug],
  [/\bmods?\b|modding|plugin|addon|add-on/i, Puzzle],
  [/credit|thank|author|contributor|team|acknowledg/i, Users],
  [/licen[cs]e|legal|copyright|disclaimer/i, Scale],
  [/change ?log|release|history|version|update/i, Clock],
  [/screenshot|image|gallery|preview|media/i, ImageIcon],
  [/roadmap|\bplan|\btodo|to do/i, Map],
  [/contribut|\bcode\b|\bapi\b/i, Code2],
  [/about|overview|introduction|description/i, Info],
  [/doc|guide|wiki|manual/i, BookOpen],
];
export const iconFor = (title: string) => ICONS.find(([words]) => words.test(title))?.[1] ?? FileText;

/** A heading's words as they read: its links, emphasis, code marks and images' markup left out. */
const plain = (heading: string) =>
  heading
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+#+\s*$/, "")
    .trim();

/** The README cut into what's before its first chapter and its chapters; none where it has no chapters to cut. */
export function chaptersOf(markdown: string, upTo = false, nested = false): { intro: string; chapters: Chapter[] } {
  const lines = markdown.split(/\r?\n/);
  // Each line's heading level (1–6), or 0: ATX (## Title) or Setext (a line under it of === or ---), not in code.
  const levels: number[] = lines.map(() => 0);
  const titles: string[] = lines.map(() => "");
  let fence: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const opens = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (opens) {
      const mark = opens[1] ?? "";
      if (fence === null) fence = mark[0] ?? null;
      else if (mark[0] === fence) fence = null;
      continue;
    }
    if (fence !== null) continue;
    const atx = line.match(/^\s{0,3}(#{1,6})\s+(.+)$/);
    if (atx) {
      levels[i] = (atx[1] ?? "").length;
      titles[i] = plain(atx[2] ?? "");
      continue;
    }
    // A release's notes (`upTo`): a line that's only bold words is a heading too ("**Fixed**", "__Added:__").
    const bold = upTo ? line.match(/^\s{0,3}(\*\*|__)([^*_]{2,80}?)\1:?\s*$/) : null;
    if (bold) {
      levels[i] = 6;
      titles[i] = plain(bold[2] ?? "").replace(/:$/, "");
      continue;
    }
    const prev = lines[i - 1] ?? "";
    if (i > 0 && levels[i - 1] === 0 && prev.trim() && !/^\s*([-*+>]|\d+\.)\s/.test(prev) && /^\s{0,3}(=+|-+)\s*$/.test(line)) {
      levels[i - 1] = line.trim().startsWith("=") ? 1 : 2;
      titles[i - 1] = plain(prev);
      levels[i] = -1; // Its underline: part of the heading.
    }
  }
  // The main level: the biggest heading used more than once; else the one there is below a single title.
  const count = (l: number) => levels.filter((x) => x === l).length;
  // In a chapter (`nested`): its biggest heading, used once or more, as its sub-chapters.
  let level = nested ? ([1, 2, 3, 4, 5, 6].find((l) => count(l) > 0) ?? 0) : ([1, 2, 3, 4].find((l) => count(l) > 1) ?? 0);
  if (!level) level = [2, 3, 4].find((l) => count(l) > 0) ?? 0;
  if (!level && upTo) level = [1, 2, 3, 4, 5, 6].find((l) => count(l) > 0) ?? 0;
  if (!level) return { intro: markdown, chapters: [] };
  // Link references go with every part, wherever they were.
  const refs = lines.filter((l) => /^\s{0,3}\[[^\]]+\]:\s+\S/.test(l)).join("\n");
  const withRefs = (text: string) => (refs ? `${text}\n\n${refs}` : text);
  const intro: string[] = [];
  const chapters: { title: string; lines: string[] }[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (levels[i] === -1) continue;
    // `upTo` (a release's notes): every heading starts a chapter, whatever its level ("## Summary" over "### Fixed").
    if ((levels[i] === level || (upTo && (levels[i] ?? 0) > 0)) && titles[i]) {
      chapters.push({ title: titles[i] ?? "", lines: [] });
      continue;
    }
    (chapters.at(-1)?.lines ?? intro).push(lines[i] ?? "");
  }
  return {
    intro: intro.join("\n").trim() ? withRefs(intro.join("\n")) : "",
    chapters: chapters.map((c) => ({ title: c.title, body: withRefs(c.lines.join("\n")) })),
  };
}

/** The README as chapters: its intro open on top, then each chapter folded, opened by its title. */
export function ReadmeChapters({
  markdown,
  note,
  links,
  upTo,
  opened,
  label,
  nested,
  query,
  numbered,
  marks,
  remember,
  unfolded,
  ...rest
}: Omit<ComponentProps<typeof Markdown>, "text"> & {
  /** A search: only the chapters that feature it (in their title, or more than once in them). */
  query?: string;
  /** "-": no numbers (release notes). Its chapters' numbers start with this ("2." for chapter 2's sub-chapters, 2.1, 2.2…). Unset: 1, 2… at the top. */
  numbered?: string;
  /** Inside a chapter found by a search: the search, for each sub-chapter's count (none hidden). */
  marks?: string;
  /** Where each long text's Show all is remembered: the app's id (each game its own). Unset: not remembered. */
  remember?: string;
  /** Opened straight at the README ("Read the README"): show its intro whole, not folded. */
  unfolded?: boolean;
  /** Inside a chapter: its own smaller headings are folded chapters too. */
  nested?: boolean;
  markdown: string;
  note?: ReactNode;
  /** The README's own links as buttons (linkListOf), under its logo at the top (or at the top, with none). */
  links?: ReactNode;
  /** Bigger headings start chapters too (chaptersOf). */
  upTo?: boolean;
  /** Which chapters start open, by title. */
  opened?: (title: string) => boolean;
  /** A chapter's title as shown. */
  label?: (title: string) => string;
}) {
  const { intro: whole, chapters } = chaptersOf(markdown, upTo, nested);
  // With links to show: its opening logo (a block of only a picture) first, the links under it, then the rest.
  const [logo, intro] = links ? logoFirst(whole) : ["", whole];
  // Which chapters are open, kept here so the Subchapters row can open or close them all.
  const [opens, setOpens] = useState<boolean[]>(() => {
    // Inside a chapter a search found, its one sub-chapter with the words opens by itself; with more, none does.
    const found = nested && !query?.trim() && marks?.trim() ? chapters.map((c) => hitsIn(c, marks) > 0) : [];
    const one = found.filter(Boolean).length === 1;
    return chapters.map((c, i) => Boolean(opened?.(c.title)) || (one && found[i]));
  });
  const isOpen = (i: number) => opens[i] ?? Boolean(opened?.(chapters[i]?.title ?? ""));
  const allOpen = chapters.length > 0 && chapters.every((_, i) => isOpen(i));
  const searching = Boolean(query?.trim());
  // Inside a chapter a search found: only its sub-chapters that have the words; opened if it's just one.
  const marking = nested && !searching && Boolean(marks?.trim());
  useEffect(() => {
    if (!marking) return;
    const found = chapters.map((c) => hitsIn(c, marks ?? "") > 0);
    const one = found.filter(Boolean).length === 1;
    setOpens(found.map((on) => one && on));
  }, [marks]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = chapters
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => (searching ? features(c.title, c.body, query ?? "") : marking ? hitsIn(c, marks ?? "") > 0 : true))
    // Searching: the most relevant first (the words in its title, then how often they show).
    .map((s) => ({ ...s, score: searching ? relevance(s.c, query ?? "") : 0 }))
    .sort((a, b) => b.score - a.score);
  const list = useRef<HTMLDivElement>(null);
  // A citation's Go to: its chapter opened, then brought into view.
  // A citation's Go to: its chapter opened, then each sub-chapter down to the one it's in (path), as each is drawn;
  // that one brought into view.
  const goTo = (path: number[]) => {
    setOpens(chapters.map((_, j) => j === path[0] || isOpen(j)));
    const step = (scope: Element | null, at: number) =>
      requestAnimationFrame(() => {
        const section = scope?.querySelector(`:scope > [data-chapter="${path[at]}"]`);
        if (!section) return;
        if (at === path.length - 1) {
          section.scrollIntoView({ behavior: "smooth", block: "start" });
          // Its box flashes twice, softly, so it's found at a glance (app.css).
          section.removeAttribute("data-flash");
          void (section as HTMLElement).offsetWidth;
          section.setAttribute("data-flash", "");
          setTimeout(() => section.removeAttribute("data-flash"), 2000);
          return;
        }
        const inner = section.querySelector(".readme-chapters.nested");
        const next = inner?.querySelector<HTMLElement>(`:scope > [data-chapter="${path[at + 1]}"] > .readme-chapter-head`);
        if (next?.getAttribute("aria-expanded") === "false") next.click();
        step(inner ?? null, at + 1);
      });
    step(list.current, 0);
  };
  return (
    <div ref={list} className={nested ? "readme-chapters nested" : "readme-chapters"}>
      {note}
      {searching && !nested && shown.length > 0 && <SearchSummary key={query?.trim()} query={query ?? ""} chapters={shown.map(({ c, i }) => ({ ...c, i, label: label?.(c.title) ?? c.title }))} goTo={goTo} />}
      {links && !searching && (
        <>
          {logo && <Markdown text={logo} listIcon={listIcon} {...rest} />}
          {links}
        </>
      )}
      {intro && !searching && (
        <LongText remember={numbered === "-" ? undefined : remember && `${remember}:${numbered ?? "intro"}`} unfolded={unfolded}>
          <Markdown text={intro} listIcon={listIcon} {...rest} />
        </LongText>
      )}
      {searching && shown.length === 0 && (
        <div className="readme-no-match">
          <p>{t`No chapters mention “${query?.trim() ?? ""}”.`}</p>
        </div>
      )}
      {/* In a chapter, its sub-chapters under a line of their own: an icon, "Subchapters", then the line. */}
      {nested && chapters.length > 0 && (
        <div className="readme-subchapters-title">
          <ListTree size={14} aria-hidden="true" />
          <Trans comment="Over the folded sub-chapters inside a README chapter">Subchapters</Trans>
          {/* Shown on hover: open every sub-chapter, or close them all when they all are. */}
          <button type="button" className="readme-all" onClick={() => setOpens(chapters.map(() => !allOpen))}>
            {allOpen ? <ChevronsDownUp size={14} aria-hidden="true" /> : <ChevronsUpDown size={14} aria-hidden="true" />}
            {allOpen ? <Trans>Collapse all</Trans> : <Trans>Expand all</Trans>}
          </button>
        </div>
      )}
      {shown.map(({ c, i }) => (
        <Chapter key={i} at={i} number={upTo || numbered === "-" ? undefined : numbered ? `${numbered}${i + 1}` : `${i + 1}.`} hits={searching || marks?.trim() ? hitsIn(c, query?.trim() ? query : (marks ?? "")) : 0} title={c.title} shown={label?.(c.title)} open={isOpen(i)} setOpen={(on) => setOpens(chapters.map((_, j) => (j === i ? on : isOpen(j))))}>
          {/* Its own sub-chapters folded in it, each with its icon, as deep as they go. */}
          {chaptersOf(c.body, false, true).chapters.length > 0 ? <ReadmeChapters markdown={c.body} nested remember={remember} marks={query?.trim() ? query : marks} numbered={upTo || numbered === "-" ? "-" : numbered ? `${numbered}${i + 1}.` : `${i + 1}.`} {...rest} /> : (
            <LongText remember={upTo || numbered === "-" ? undefined : remember && `${remember}:${numbered ?? ""}${i + 1}`}>
              <Markdown text={c.body} listIcon={listIcon} {...rest} />
            </LongText>
          )}
        </Chapter>
      ))}
    </div>
  );
}

/** Words that go together, for suggesting one this README has when the one searched isn't in it. */
const RELATED: string[][] = [
  ["resolution", "widescreen", "ultrawide", "4K", "1080p", "1440p", "fullscreen", "windowed", "aspect ratio", "16:9", "display", "monitor", "scaling", "upscaling"],
  ["graphics", "renderer", "Vulkan", "DirectX", "OpenGL", "shaders", "textures", "anti-aliasing", "FPS", "frame rate", "VSync", "performance", "GPU"],
  ["saves", "save file", "backup", "memory card", "progress", "export", "import"],
  ["controller", "gamepad", "Xbox", "PlayStation", "DualSense", "joystick", "input", "keyboard", "mouse", "buttons", "mapping", "gyro"],
  ["install", "download", "release", "setup", "extract", "zip", "exe", "AppImage", "Flatpak", "dmg"],
  ["requirements", "ROM", "BIOS", "firmware", "keys", "dump", "original game", "ISO"],
  ["audio", "sound", "music", "volume", "crackling"],
  ["mods", "texture pack", "patches", "cheats", "plugins"],
  ["troubleshooting", "crash", "error", "bug", "issues", "fix", "black screen", "freeze", "log"],
  ["Linux", "Steam Deck", "SteamOS", "macOS", "Windows", "Proton", "Wine"],
  ["multiplayer", "online", "netplay", "co-op", "LAN"],
  ["build", "compile", "source", "CMake", "dependencies"],
];

/**
 * With nothing found for a search: words that go with it (its group in RELATED, else any) that this README does have
 * a chapter for, a few.
 */
export function suggestionsFor(query: string, chapters: Chapter[], relatedOnly = false): string[] {
  const asked = searchWords(query);
  const like = (word: string) => {
    const words = searchWords(word);
    if (!asked || !words) return false;
    asked.lastIndex = 0;
    words.lastIndex = 0;
    return asked.test(word) || words.test(query);
  };
  const has = (word: string) => !like(word) && chapters.some((c) => features(c.title, c.body, word));
  const near = RELATED.filter((group) => group.some(like)).flat().filter(has);
  return [...new Set(near.length || relatedOnly ? near : RELATED.flat().filter(has))].slice(0, 6);
}

/** Words too general to be a game's own tag. */
const PLAIN_TAG = /^(?:features?|showcase|overview|about|introduction|credits?|license|notes?|cool features|more|other|misc|the|and|or|with|support|quality of life|installation|install|usage|play|how to.*|what you.*|getting started)$/i;

/**
 * A game's own tag words, from its README: its chapters' short titles ("Local Multiplayer") and the bold names its
 * feature lists open with ("Widescreen", "Undub"), each at most three words, its own name and plain words left out.
 * The most often seen first.
 */
export function gameTagsOf(markdown: string): string[] {
  const { chapters } = chaptersOf(markdown);
  const titles = chapters.flatMap((c) => [c.title, ...chaptersOf(c.body, false, true).chapters.map((s) => s.title)]);
  const leads = [...markdown.matchAll(/^\s*(?:[-*+]|\d+\.)\s+(?:\*\*|__)([^*_\n]{2,60}?)(?::)?(?:\*\*|__)/gm)].map((m) => m[1]);
  const pieces = [...titles, ...leads].flatMap((phrase) => {
    const inner = [...phrase.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]);
    const outer = phrase.replace(/\([^)]*\)/g, " ").replace(/[:!?.]+\s*$/, "");
    return [...outer.split(/\s*(?:&|,|\/|\+|\band\b|\bor\b|—|–| - )\s*/i), ...inner];
  });
  // globalThis: Map here is the map icon (lucide), imported above.
  const counts = new globalThis.Map<string, { word: string; n: number }>();
  for (const raw of pieces) {
    const word = raw.replace(/\bsupport\b/i, "").replace(/[`*_#]/g, "").replace(/\s+/g, " ").trim();
    const words = word.split(" ");
    if (word.length < 3 || words.length > 3 || PLAIN_TAG.test(word) || /^\d/.test(word)) continue;
    const key = word.toLowerCase();
    const seen = counts.get(key);
    counts.set(key, { word: seen?.word ?? word, n: (seen?.n ?? 0) + 1 });
  }
  return [...counts.values()].sort((a, b) => b.n - a.n).map((c) => c.word);
}

/** How much a chapter is about a search: its title having the words counts as ten times in it. */
function relevance(chapter: Chapter, query: string): number {
  const words = searchWords(query);
  return hitsIn(chapter, query) + (words && chapter.title.match(words) ? 10 : 0);
}

/** How many times a search shows in a chapter, its title included (the words picked out in yellow). */
function hitsIn(chapter: Chapter, query: string): number {
  const words = searchWords(query);
  return words ? (`${chapter.title}\n${sentencesOf(chapter.body).join(" ")}`.match(words)?.length ?? 0) : 0;
}

/** The usual topics a README is searched for: what's worth knowing of each, over its citations. */
const TOPICS: [RegExp, MessageDescriptor, MessageDescriptor][] = [
  [/^(?:install|setup|set up|download)/i, msg`Installing`, msg`Which file to download for your system, where to put it, and anything to do before the first launch.`],
  [/^sav/i, msg`Saves`, msg`Where your progress is kept, how to back it up or move it, and whether saves from the original game work.`],
  [/^(?:controller|gamepad|input)/i, msg`Controllers`, msg`Which controllers work, how to map buttons, and any known input problems.`],
  [/^mod/i, msg`Mods`, msg`Whether mods are supported, where they go, and how to turn them on or off.`],
  [/^(?:setting|option|config)/i, msg`Settings`, msg`The options you can change, where they're kept, and which matter most.`],
  [/^(?:graphic|video|resolution|render)/i, msg`Graphics`, msg`Resolution, frame rate and visual options, and what your graphics card needs.`],
  [/^(?:audio|sound|music)/i, msg`Audio`, msg`Sound options, and fixes for missing or crackling audio.`],
  [/^(?:linux|steam ?deck|macos|mac)/i, msg`Your system`, msg`What's different on this system: the file to get, extra steps, and known problems.`],
  [/^(?:requirement|need|bios|rom)/i, msg`What you need`, msg`The files, hardware and software you need before it will run.`],
  [/^(?:trouble|crash|issue|problem|error|fix|bug)/i, msg`Troubleshooting`, msg`Known problems and how to fix them, and where to report new ones.`],
  [/^(?:build|compil)/i, msg`Building`, msg`How to build it from its source code yourself, and what tools that takes.`],
  [/^(?:faq|question)/i, msg`Common questions`, msg`Answers to what players ask most often.`],
  [/^(?:multi|online|netplay|coop)/i, msg`Multiplayer`, msg`Whether it can be played together, locally or online, and how to set it up.`],
  [/^(?:shortcut|hotkey|key)/i, msg`Shortcuts`, msg`The keys and buttons that do things quickly while playing.`],
];

const LONG_LINES = 10;
const FOLD_PAST = 20;

/**
 * A chapter's own text, at most ten lines till Show all is clicked (faded at the foot); Show less folds it again. Each
 * one's choice is remembered, for each game (`remember`).
 */
function LongText({ remember, unfolded, children }: { remember?: string; unfolded?: boolean; children: ReactNode }) {
  const key = remember && `readme-long:${remember}`;
  const [all, setAll] = useState(() => Boolean(unfolded || (key && localStorage.getItem(key))));
  const [long, setLong] = useState(false);
  const [foldTop, setFoldTop] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const fold = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const line = parseFloat(getComputedStyle(el).lineHeight) || 24;
      // Only really long text folds: past twenty lines (blank ones counted), not a little past ten.
      setLong(el.scrollHeight > line * FOLD_PAST + 8);
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    if (el.firstElementChild) sizes.observe(el.firstElementChild);
    return () => sizes.disconnect();
  }, []);
  const choose = (on: boolean) => {
    setAll(on);
    if (key) (on ? localStorage.setItem(key, "1") : localStorage.removeItem(key));
  };
  const folded = long && !all && !unfolded;
  return (
    <div className="readme-long" data-folded={folded ? "" : undefined} style={{ "--long-lines": LONG_LINES } as CSSProperties}>
      <div
        ref={box}
        className={folded ? "readme-long-text clipped" : "readme-long-text"}
        onFocus={(e) => folded && e.target.getBoundingClientRect().bottom > e.currentTarget.getBoundingClientRect().bottom && choose(true)}
      >
        {children}
        {long && !folded && <span ref={fold} className="clip-fold" tabIndex={-1} style={{ top: foldTop }} />}
      </div>
      {long && !unfolded && (
        <button
          type="button"
          className="readme-long-toggle"
          aria-expanded={all}
          onClick={(e) => {
            const button = e.currentTarget;
            const keyed = e.detail === 0;
            if (!all && box.current) setFoldTop(box.current.clientHeight);
            choose(!all);
            requestAnimationFrame(() =>
              all ? button.scrollIntoView({ block: "nearest" }) : keyed && fold.current?.focus({ preventScroll: true }),
            );
          }}
        >
          <ChevronDown size={14} aria-hidden="true" style={all ? { transform: "rotate(180deg)" } : undefined} />
          {all ? <Trans>Show less</Trans> : <Trans>Show all</Trans>}
        </button>
      )}
    </div>
  );
}

/** A README's markdown as plain sentences: no links' addresses, code marks, tables' lines or headings' hashes. */
function sentencesOf(markdown: string): string[] {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\[[^\]]*\]/g, "$1")
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, " ")
    .replace(/[|*_`#>]+/g, " ")
    .replace(/^\s*(?:[-+]|\d+\.)\s+/gm, "\n");
  return plain
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length > 24 && s.length < 260);
}

/**
 * Over a search's chapters: what's worth knowing of the topic (when it's a usual one), then a few sentences from the
 * README that say it, each with its chapter to go to.
 */
/** A chapter or sub-chapter, by what it says itself (not its sub-chapters'), its number and its way down (path). */
type Section = { title: string; label: string; number: string; path: number[]; body: string; top: number };

/** A chapter and every sub-chapter in it, each with its own words, as the README's chapters fold them. */
function sectionsOf(chapter: Chapter, label: string, path: number[], number: string): Section[] {
  const { intro, chapters } = chaptersOf(chapter.body, false, true);
  const base = number.replace(/\.$/, "");
  return [
    { title: chapter.title, label, number, path, body: chapters.length ? intro : chapter.body, top: path[0] },
    ...chapters.flatMap((sub, k) => sectionsOf(sub, sub.title, [...path, k], `${base}.${k + 1}`)),
  ];
}

function SearchSummary({ query, chapters, goTo }: { query: string; chapters: (Chapter & { i: number; label: string })[]; goTo: (path: number[]) => void }) {
  const words = searchWords(query);
  const topic = TOPICS.find(([starts]) => starts.test(query.trim()));
  const seen = new Set<string>();
  // Each sentence cited with the chapter or sub-chapter it's in (4.4, not 4): first at most two from each chapter,
  // then the rest, for Show more.
  const all: { text: string; chapter: Section; before: boolean; after: boolean }[] = [];
  for (const top of chapters)
    for (const section of sectionsOf(top, top.label, [top.i], `${top.i + 1}.`).sort((a, b) => relevance(b, query) - relevance(a, query)))
      for (const [n, text, list] of sentencesOf(section.body).map((s, n, list) => [n, s, list] as const)) {
        if (!words || seen.has(text)) continue;
        words.lastIndex = 0;
        if (!words.test(text)) continue;
        seen.add(text);
        // More of the chapter before or after it: an ellipsis there.
        all.push({ text, chapter: section, before: n > 0, after: n < list.length - 1 });
      }
  const firsts = all.filter((c, n) => all.slice(0, n).filter((o) => o.chapter.top === c.chapter.top).length < 2);
  const ordered = [...firsts, ...all.filter((c) => !firsts.includes(c))];
  const [count, setCount] = useState(3);
  const cites = ordered.slice(0, count);
  return (
    <aside className="readme-summary">
      <h3>
        <Sparkle size={15} aria-hidden="true" />
        {/* The topic, or what was searched, as a pill, as the search bar shows it. */}
        <span className="readme-summary-pill">{topic ? i18n._(topic[1]) : query.trim()}</span>
        {/* After its name, softer: what the box is. */}
        <span className="readme-summary-glance">{t({ message: "– at a glance", comment: "After the title of the README search summary box, such as Saves – at a glance" })}</span>
      </h3>
      <p className="readme-summary-text">
        {topic ? i18n._(topic[2]) : plural(chapters.length, { one: "One chapter of this README talks about it.", other: "# chapters of this README talk about it." })}
      </p>
      {cites.length > 0 && (
        <ul className="readme-cites">
          {cites.map(({ text, chapter, before, after }) => (
            <li key={text}>
              {/* Its chapter in a column of its own before the quote: number, icon, name, as its row has them. */}
              <button type="button" className="readme-cite-go" onClick={() => goTo(chapter.path)}>
                <b className="readme-cite-number">{chapter.number}</b>
                {(() => {
                  const Icon = iconFor(chapter.title);
                  return <Icon className="readme-chapter-icon" aria-hidden="true" />;
                })()}
                <span className="readme-cite-name">{chapter.label}</span>
                {/* How often the words show there, at a glance, as its row says. */}
                <span className="readme-hits">{hitsIn(chapter, query)}</span>
              </button>
              <blockquote>
                {before && "… "}
                {text}
                {after && " …"}
              </blockquote>
            </li>
          ))}
        </ul>
      )}
      {/* Many found: three more at a time, or back to three. */}
      {(ordered.length > count || count > 3) && (
        <div className="readme-cites-more">
          {ordered.length > count && (
            <button type="button" onClick={() => setCount(count + 3)}>
              <ChevronDown size={14} aria-hidden="true" />
              {plural(ordered.length - count, { one: "Show # more result", other: "Show # more results" })}
            </button>
          )}
          {count > 3 && (
            <button type="button" onClick={() => setCount(3)}>
              <ChevronDown size={14} aria-hidden="true" style={{ transform: "rotate(180deg)" }} />
              <Trans>Show less</Trans>
            </button>
          )}
        </div>
      )}
    </aside>
  );
}

/**
 * Whether a chapter features a search: each of its words (or one like it: "save" finds "saves", "saving") in its title,
 * or at least twice in what it says.
 */
/** A search's words, each as the start of a word ("save" for "saves"), ready for a pattern. */
function stemsOf(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1)
    .map((w) => w.replace(/(?:ing|ed|es|s)$/, "").replace(/(?<=...)e$/, "").slice(0, Math.max(3, Math.min(w.length, 6))).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
}

/** Every word a search finds ("saves", "saving" for "save"), whole: null with nothing to find. */
export function searchWords(query: string): RegExp | null {
  const stems = stemsOf(query);
  return stems.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${stems.join("|")})[\\p{L}\\p{N}]*`, "giu") : null;
}

export function features(title: string, body: string, query: string): boolean {
  const stems = stemsOf(query);
  if (!stems.length) return true;
  return stems.every((stem) => {
    const word = new RegExp(`(?:^|[^\\p{L}\\p{N}])${stem}`, "giu");
    return word.test(title) || (body.match(word)?.length ?? 0) >= 2;
  });
}

function Chapter({ number, at, hits = 0, title, shown, open, setOpen, children }: { number?: string; at?: number; hits?: number; title: string; shown?: string; open: boolean; setOpen: (open: boolean) => void; children: ReactNode }) {
  // Opened by a click, quick ones after it (or the click opening the release over it) select its words: not left so.
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const selection = window.getSelection();
    if (open && body.current && selection && !selection.isCollapsed && selection.containsNode(body.current, true)) selection.removeAllRanges();
  }, [open]);
  const Icon = iconFor(title);
  return (
    <section className="readme-chapter" data-open={open || undefined} data-chapter={at}>
      <button type="button" className="readme-chapter-head" aria-expanded={open} onMouseDown={(e) => e.detail > 1 && e.preventDefault()} onClick={() => setOpen(!open)}>
        {/* Its number first (worked out from where it is: 1., 2., then 1.1, 1.2 inside), then its icon, then its name. */}
        {number && <b className="readme-number">{number}</b>}
        <Icon className="readme-chapter-icon" aria-hidden="true" />
        <span>
          {shown ?? title}
          {/* Searching: how many times the search shows in it, in a circle beside its name. */}
          {hits > 0 && (
            <span className="readme-hits" title={plural(hits, { one: "# match", other: "# matches" })}>
              {hits}
            </span>
          )}
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {/* Only drawn open: a long README's pictures load as their chapter opens. */}
      {open && (
        <div ref={body} className="readme-chapter-body">
          {children}
        </div>
      )}
    </section>
  );
}

/** An intro's opening block when it's only a picture (a logo, centred or not), and the rest. */
function logoFirst(intro: string): [string, string] {
  const blocks = intro.replace(/^\s+/, "").split(/\n\s*\n/);
  const first = blocks[0] ?? "";
  const onlyPicture =
    /<img\b|!\[/i.test(first) &&
    !first
      .replace(/<[^>]+>/g, " ")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[\s*\]\([^)]*\)/g, " ")
      .trim();
  return onlyPicture ? [first, blocks.slice(1).join("\n\n")] : ["", intro];
}

/**
 * A README's own list of links (Website, Discord, Wiki…) near its start or its end: a list, or a line, of nothing but
 * two or more links, each a few words (no badges). With the README without it, to show them as buttons instead.
 */
export function linkListOf(markdown: string): { links: { name: string; url: string }[]; rest: string } | null {
  const blocks = markdown.split(/\n\s*\n/);
  const near = blocks.map((_, i) => i).filter((i) => i < 8 || i >= blocks.length - 4);
  const LINK = /\[([^\]!][^\]]{0,40})\]\((https?:\/\/[^)\s]+)\)|<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([^<]{1,40})<\/a>/gi;
  for (const i of near) {
    const block = blocks[i].trim();
    if (!block || /^#/.test(block)) continue;
    const links = [...block.matchAll(LINK)].map((m) => ({ name: (m[1] ?? m[4]).trim(), url: m[2] ?? m[3] }));
    if (links.length < 2) continue;
    // Downloads (a system's name, a release, a file), not pages: left in the README as they are.
    const download = ({ name, url }: { name: string; url: string }) =>
      /^(?:windows|win(?:32|64)?|mac(?:os)?|os ?x|linux|android|ios|switch|steam ?deck|x(?:86|64)|arm(?:64)?|download.*|latest|nightly|stable|beta)\b/i.test(name) ||
      /\/releases(?:\/|$)|\/download\/|\/actions\/|nightly\.link|\.(?:zip|7z|rar|exe|msi|dmg|pkg|apk|ipa|appimage|flatpak|deb|rpm|tar\.\w+)(?:$|[?#])/i.test(url);
    if (links.some(download)) continue;
    // Nothing else in it: list marks, separators (| · • ,) and tags only.
    const left = block
      .replace(LINK, " ")
      .replace(/<\/?(?:p|div|ul|li|br|span|strong|b)\b[^>]*>/gi, " ")
      .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, " ")
      .replace(/[|·•,–—-]/g, " ")
      .trim();
    if (left) continue;
    return { links, rest: blocks.filter((_, n) => n !== i).join("\n\n") };
  }
  return null;
}
