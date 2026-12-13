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
  for (let i = 0; i < end; i++) {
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
    if (!ITEM.test(line) || ITEM.exec(line)![1].length > 0) continue;
    // A list: its top items, each with the lines under it (its sub-items, its wrapped words).
    const from = i;
    const items: string[] = [];
    for (; i < end; i++) {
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

/** Of a long list, how many show before the rest fold away. */
const SHOWN = 4;

/**
 * A README with its long feature lists (more than six items, near its start) kept short: their first few items, and
 * the rest folded under "N more", opened with a click.
 */
export function foldFeatureLists(markdown: string, more: (n: number) => string) {
  const { lines, lists } = findLists(markdown);
  const long = lists.filter((l) => featureList(l) && l.items.length > SHOWN + 2);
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
    out.splice(cut, list.to - cut, "", `<details class="md-more">`, `<summary>${more(list.items.length - SHOWN)}</summary>`, "", ...rest, "", "</details>", "");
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
