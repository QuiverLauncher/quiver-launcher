import type { DescSection } from "./describe";

/**
 * A README's feature lists, from its start: its intro and first few chapters. A list (three items or more) is one, named
 * by the heading or bold label just over it.
 */
const HEADING = /^#{1,6}\s+(.*?)\s*#*\s*$/;
const ITEM = /^( {0,3})(?:[-*+]|\d+[.)])\s+(.*)$/;
/** The first chapters a README's features are looked for in (its intro, then these). */
const CHAPTERS = 3;

/** Markdown and HTML out of an item's words: links' words kept, pictures, marks and tags gone. */
export function plainWords(text: string) {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** A table's header saying it lists features, or not (credits, downloads, platforms…). */
const FEATURE_HEADER = /^(?:features?|what (?:you can do|it does|\w+ does)|description|details|option|options|setting|settings|improvements?|enhancements?|changes?|what's new|highlights?|capabilit(?:y|ies)|function(?:s|ality)?)$/;
const NOT_FEATURE_HEADER = /\b(?:name|author|role|contributors?|credits?|thanks|license|download|link|platform|os|version|file|size|sha|checksum|status|date)\b/;

/** Where a README's start ends: its chapters past the first few. */
function startLines(lines: string[]) {
  let chapters = 0;
  for (const [i, line] of lines.entries()) if (/^#{1,3}\s/.test(line) && ++chapters > CHAPTERS + 1) return i;
  return lines.length;
}

/** Its lists near its start, each with where it is (its lines) and its name. */
function findLists(markdown: string) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const end = startLines(lines);
  const lists: { from: number; to: number; title: string; items: string[]; raw: string[]; numbered: boolean }[] = [];
  let title = "";
  let fence = false;
  // Lists near its start; tables (grids) anywhere in it, as a features table may sit far down, past Credits even.
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence) continue;
    const heading = line.match(HEADING);
    if (heading) {
      title = plainWords(heading[1]);
      continue;
    }
    const label = line.match(/^\s*(?:\*\*|__)([^*_]{2,40})(?:\*\*|__):?\s*$/) ?? line.match(/^\s*([A-Z][^.!?:]{1,38}):\s*$/);
    if (label) {
      title = plainWords(label[1]).replace(/:$/, "");
      continue;
    }
    // A table (a grid): each row one item, "its first cell: the rest", as a list's (its header row left out).
    if (/^\s*\|/.test(line) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] ?? "")) {
      const from = i;
      const rows: string[] = [];
      // Named by its header row when that says it lists features ("Feature | What it does"), whatever chapter it's in.
      const header = line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => plainWords(c.trim()).toLowerCase());
      const named = header.some((c) => FEATURE_HEADER.test(c)) && !header.some((c) => NOT_FEATURE_HEADER.test(c));
      if (!named && i >= end) {
        for (i += 2; i < lines.length && /^\s*\|/.test(lines[i]); i++);
        i--;
        continue;
      }
      for (i += 2; i < lines.length && /^\s*\|/.test(lines[i]); i++) {
        const cells = lines[i].trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim()).filter(Boolean);
        if (cells.length) rows.push(cells.length > 1 ? `${cells[0]}: ${cells.slice(1).join(" ")}` : cells[0]);
      }
      lists.push({ from, to: i, title: named ? "" : title, items: rows.map(plainWords).filter((x) => x.length > 1), raw: rows, numbered: false });
      i--;
      continue;
    }
    if (i >= end || !ITEM.test(line) || ITEM.exec(line)![1].length > 0) continue;
    // A list: its top items, each with the lines under it (its sub-items, its wrapped words).
    const from = i;
    const items: string[] = [];
    for (; i < lines.length; i++) {
      const at = lines[i];
      const top = ITEM.exec(at);
      if (top && top[1].length === 0) items.push(top[2]);
      else if (at.trim() === "" && ITEM.test(lines[i + 1] ?? "") && ITEM.exec(lines[i + 1])![1].length === 0) continue;
      else if (at.trim() === "" || !/^\s+\S/.test(at)) break;
    }
    lists.push({ from, to: i, title, items: items.map(plainWords).filter((x) => x.length > 1), raw: items, numbered: /^\d/.test(lines[from].trim()) });
    i--;
  }
  return { lines, lists: lists.filter((l) => l.items.length >= 3) };
}

/** Its feature lists only: not steps, links, downloads or credits (see featureList). */
function findFeatures(markdown: string) {
  return findLists(markdown).lists.filter(featureList).map((l) => ({ ...l, items: l.items.filter((item, k) => isFeature(item, l.raw[k] ?? item)) }));
}

/** Headings over lists that aren't what it does: how to get it, build it, who made it, its pages. */
const NOT_FEATURES = /download|install|build|compil(e|ing) from|requirement|prerequisite|depend|credit|thank|licen[cs]e|contribut|table of contents|contents|links?$|usage|how to|getting started|setup|faq|known issues|bugs|changelog|roadmap|todo|support|sponsor|donat|contact|community/i;
/** Words a button or link starts with, not a feature. */
const ACTION = /^(?:download|install|get|grab|join|visit|read|see|click|follow|watch|support|donate|buy|open|go to|check out|view|run|launch|clone|build)\b/i;

/**
 * Whether an item is a feature (something it does or has) and not a button or link set out as a list: a download, a
 * file, a link on its own, an order to the reader.
 */
export function isFeature(item: string, raw = item) {
  if (item.length < 3) return false;
  // Mostly a link (or a picture, a badge): a button.
  const linked = [...raw.matchAll(/\[([^\]]*)\]\([^)]*\)/g)].reduce((n, m) => n + m[1].length, 0);
  if (/^\s*!?\[/.test(raw) && linked >= item.length * 0.5) return false;
  if (/<a\s|<img\s|!\[/.test(raw) && item.length < 40) return false;
  if (ACTION.test(item)) return false;
  // A file, an address, a version on its own.
  if (/\.(?:zip|7z|exe|msi|appimage|dmg|apk|tar|gz|deb|rpm|flatpak)\b|https?:\/\/|^v?\d+(?:\.\d+)+$/i.test(item)) return false;
  return true;
}

/** Whether a list is of features: not numbered steps, not under a heading for downloads, credits, links…; mostly features. */
function featureList(list: { title: string; items: string[]; raw: string[]; numbered: boolean }) {
  if (list.numbered || NOT_FEATURES.test(list.title)) return false;
  const kept = list.items.filter((item, k) => isFeature(item, list.raw[k] ?? item));
  return kept.length >= 3 && kept.length >= list.items.length * 0.6;
}

/** A README's feature lists, named; the ones with no name "Features". */
export function readmeFeatures(markdown: string, fallback: string): DescSection[] {
  return findFeatures(markdown).map((l) => ({ title: l.title || fallback, items: l.items }));
}

/** Of a feature list, how many show before the rest fold away: none, the whole list folded at first. */
const SHOWN = 0;

/** What a list is of, by its heading, for its fold's words: "Features" as "feature", "Mods" as "mods"; none, "feature". */
function listOf(title: string) {
  const words = title.replace(/[<>&"]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!words || words.length > 30) return "feature";
  return words.replace(/\bfeatures$/, "feature").replace(/\s+list$/, "");
}

/**
 * A README with its feature lists (near its start) folded: "Show full feature list (7)", opened with a click. `more`
 * gets how many and what the list is of, by its heading ("feature", "mod"…).
 */
export function foldFeatureLists(markdown: string, more: (n: number, of: string) => string) {
  const { lines, lists } = findLists(markdown);
  // Lists only: a table is left whole.
  const long = lists.filter((l) => !/^\s*\|/.test(lines[l.from]) && featureList(l) && l.items.length > SHOWN + 2);
  if (!long.length) return markdown;
  const out = [...lines];
  for (const list of [...long].reverse()) {
    // Its lines, cut where its fifth top item starts.
    let seen = 0;
    let cut = list.from;
    for (let i = list.from; i < list.to; i++) {
      const top = ITEM.exec(lines[i]);
      if (top && top[1].length === 0 && ++seen === SHOWN + 1) {
        cut = i;
        break;
      }
    }
    const rest = lines.slice(cut, list.to);
    out.splice(cut, list.to - cut, "", `<details class="md-more">`, `<summary>${more(list.items.length - SHOWN, listOf(list.title))}</summary>`, "", ...rest, "", "</details>", "");
  }
  return out.join("\n");
}

/**
 * Features a README's opening words list in a sentence, not as bullets: "Higher resolutions, up to 120 fps, keyboard and
 * mouse, online multiplayer and more." Each short part of such a sentence (three or more) is one.
 */
export function readmeIntroFeatures(markdown: string, fallback: string): DescSection[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  // Its start: up to its second heading (a first one is often its name over the logo).
  let headings = 0;
  const intro: string[] = [];
  for (const line of lines) {
    if (/^#{1,6}\s/.test(line) && ++headings > 1) break;
    if (/^#{1,6}\s/.test(line) || ITEM.test(line) || /^\s*(?:>|\||```|<\/?(?:p|div|img|a|picture|h\d)\b)/i.test(line)) continue;
    intro.push(line);
  }
  const items: string[] = [];
  for (const paragraph of intro.join("\n").split(/\n\s*\n/)) {
    const text = plainWords(paragraph).replace(/\s*\([^)]*\)/g, "");
    for (const sentence of text.split(/(?<=[.!?])\s+/)) {
      const parts = sentence
        .replace(/[.!?]+$/, "")
        .split(/,\s*|\s+and\s+(?=[^,]*$)/)
        .map((p) => p.trim().replace(/^(?:and|or|plus|with|also)\s+/i, "").replace(/^(?:an?|the)\s+/i, ""))
        .filter((p) => p && !/^(?:more|much more|lots more|others?)$/i.test(p));
      if (parts.length >= 3 && parts.every((p) => p.length <= 40 && p.split(/\s+/).length <= 6)) items.push(...parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).filter((p) => isFeature(p)));
    }
  }
  return items.length >= 3 ? [{ title: fallback, items }] : [];
}

/**
 * Features these projects (ports, recompilations, emulators) often have, by the words a README says them in, even in a
 * plain sentence or a chapter's name: each its name as the Features list shows it.
 */
const KEY_FEATURES: [string, RegExp][] = [
  // Picture
  ["Widescreen", /\bwide-?screen\b/i],
  ["Ultrawide support", /\bultra-?wide\b|\b21:9\b|\b32:9\b/i],
  ["High resolutions", /\b(?:4k|8k|1440p|2160p|high(?:er)? resolutions?|any resolution|native resolution)\b/i],
  ["Resolution scaling", /\bresolution scal(?:e|ing)\b|\binternal resolution\b|\brender(?:ing)? scale\b|\bdynamic resolution\b/i],
  ["Integer scaling", /\binteger scal(?:e|ing)\b/i],
  ["Frame generation", /\bframe[- ]?gen(?:eration)?\b|\bframegen\b/i],
  ["Unlocked framerate",/\b(?:uncapped|unlocked|high|variable|higher) (?:frame ?rates?|fps)\b|\b(?:60|120|144|240) ?fps\b|\bhigh refresh rates?\b/i],
  ["Frame interpolation", /\b(?:frame|motion) interpolation\b|\binterpolat(?:ed|es) (?:frames|animations?)\b/i],
  ["AMD FSR", /\bfsr\s?\d?\b|\bfidelityfx\b/i],
  ["NVIDIA DLSS", /\bdlss\b/i],
  ["Intel XeSS", /\bxess\b/i],
  ["Upscaling", /\bupscal(?:e|er|ers|ing)\b/i],
  ["Anti-aliasing", /\banti-?aliasing\b|\b(?:msaa|fxaa|smaa|taa)\b/i],
  ["Anisotropic filtering", /\banisotropic\b/i],
  ["HDR", /\bhdr\b|\bhigh dynamic range\b/i],
  ["Ray tracing", /\bray[- ]?trac(?:ing|ed)\b|\bpath[- ]?trac(?:ing|ed)\b/i],
  ["HD texture packs", /\b(?:hd|high[- ]res(?:olution)?) textures?\b|\btexture (?:packs?|replacements?)\b/i],
  ["Extended draw distance", /\bdraw distance\b|\blod\b/i],
  ["V-Sync", /\bv-?sync\b/i],
  ["CRT filters", /\bcrt (?:filters?|shaders?|effects?)\b|\bscanlines?\b/i],
  ["Vulkan", /\bvulkan\b/i],
  ["DirectX 12", /\bdirectx ?12\b|\bd3d12\b|\bdx12\b/i],
  ["Metal", /\bmetal (?:renderer|backend|support)\b/i],
  // Controls
  ["Gyro aiming", /\bgyro(?:scope)?\b|\bmotion (?:controls?|aiming)\b/i],
  ["Controller support", /\b(?:controller|gamepad) (?:support|mappings?|database|profiles?)\b|\bsdl ?(?:controllers?|gamecontrollerdb)\b/i],
  ["Keyboard and mouse", /\bkeyboard (?:and|&|\+) mouse\b|\bmouse (?:aim(?:ing)?|look|camera|controls?|support)\b/i],
  ["Remappable controls", /\b(?:re-?map(?:pable|ping)?|rebind(?:able|ing)?|custom(?:isable|izable) (?:controls|bindings))\b/i],
  ["Rumble", /\brumble\b|\bvibration\b|\bhaptics?\b/i],
  ["Adaptive triggers", /\badaptive triggers?\b/i],
  ["Analog camera", /\b(?:dual[- ]analog|analog|right[- ]stick|free) camera\b/i],
  ["Touch controls", /\btouch ?(?:screen )?controls\b/i],
  ["Steam Deck support", /\bsteam ?deck\b/i],
  // Sound
  ["Surround sound", /\bsurround\b|\b[57]\.1\b/i],
  // Play
  ["Mod support", /\bmod(?:s|ding)? support\b|\bmod (?:loader|manager)\b|\bmodding\b/i],
  ["Cheats", /(?<!anti-?)\bcheats?\b/i],
  ["Randomizer", /\brandomi[sz]er\b/i],
  ["Save states", /\bsave ?states?\b/i],
  ["Rewind", /\brewind\b/i],
  ["Fast forward", /\bfast[- ]forward\b|\bturbo mode\b/i],
  ["Achievements", /\bachievements?\b|\btroph(?:y|ies)\b/i],
  // Both at once: one name for both, not one of them.
  ["Online & local multiplayer", /\b(?:online|internet)\s*(?:&|and|\/|\+|or)\s*local\b|\blocal\s*(?:&|and|\/|\+|or)\s*(?:online|internet)\b/i],
  ["Online multiplayer", /\bnetplay\b|\bonline (?:multiplayer|co-?op|play|backend|servers?)\b|\bseamless co-?op\b|\bco-?op server\b/i],
  ["In-game menu", /\bin-?game (?:menu|overlay|settings)\b|\bdear imgui\b/i],
  ["Local co-op", /\blocal (?:co-?op|multiplayer)\b|\bsplit[- ]?screen\b/i],
  ["Free camera", /\bfree[- ]?cam(?:era)?\b|\bphoto mode\b/i],
  ["Debug menu", /\bdebug (?:menu|mode)\b/i],
  ["Discord Rich Presence", /\brich presence\b/i],
  ["Translations", /\btranslations?\b|\blocali[sz]ations?\b|\bmultiple languages\b/i],
  ["Quality of life improvements", /\bquality[- ]of[- ]life\b|\bqol\b/i],
];

/** The first key feature (KEY_FEATURES, in its order) a feature's words name, as its title: "Frame generation". */
export function keyFeatureIn(text: string) {
  return KEY_FEATURES.find(([, words]) => words.test(text))?.[0];
}

/** Chapters whose words aren't what it has: a feature named there (a bug with gyro, say) isn't one. */
// Credits are read: they often name what it uses (FSR, DLSS, a co-op server…).
const NOT_HAVING = /known issues|issues|bugs|todo|to do|roadmap|planned|not (?:yet )?(?:supported|implemented)|missing|limitations|licen[cs]e|build|compil|contribut|faq|changelog/i;

/**
 * Key features (KEY_FEATURES) a README names anywhere outside its code and the chapters on what it lacks (NOT_HAVING),
 * leaving out those `known` items already say.
 */
export function readmeKeyFeatures(markdown: string, known: string[]): string[] {
  const kept: string[] = [];
  let fence = false;
  let skip = false;
  let skipLevel = 0;
  for (const line of markdown.replace(/\r\n/g, "\n").split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence) continue;
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      if (skip && level > skipLevel) continue;
      skip = NOT_HAVING.test(heading[2]);
      skipLevel = level;
      if (!skip) kept.push(heading[2]);
      continue;
    }
    if (!skip) kept.push(line);
  }
  const text = plainWords(kept.join("\n").replace(/https?:\/\/[^\s)\]]+/g, ""));
  const had = known.join("\n");
  return KEY_FEATURES.filter(([name, words]) => words.test(text) && !words.test(had) && !had.toLowerCase().includes(name.toLowerCase())).map(([name]) => name);
}
