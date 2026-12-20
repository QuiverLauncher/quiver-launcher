/**
 * The catalog searched on the device: the whole catalog the site publishes once an hour as CDN files
 * (`v1/catalog/added/1.json` and the run's later files), matched here rather than asked of the site for each search.
 * Pure: the files come in, the matches go out; `createClient` fetches the files and falls back to the site.
 */
import { RELEASE_FORMATS, type AppQuery, type Entry, type GameMatch, type Verdict } from "./index";

/** The first of the whole-catalog files; its `nextCursor` names the next (`fileAfter`). */
export const CATALOG_FIRST_FILE = "v1/catalog/added/1.json";

/** The file after one whose `nextCursor` is `cdn-<run>-<n>` (quiverlauncher.com convex/cdnPaths.ts), or null for any other cursor. */
export function fileAfter(nextCursor: string | null | undefined): string | null {
  const m = /^cdn-([a-z0-9]+)-(\d+)$/.exec(nextCursor ?? "");
  return m ? `v1/catalog/added/${m[1]}/${m[2]}.json` : null;
}

/** Lower case, without accents, in words: "Pokémon: Sword" → ["pokemon", "sword"]. */
export function words(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** How much a word found in each field counts: names first, then game titles, then tags and consoles, then the description. */
const WEIGHTS = { name: 8, game: 4, tag: 2, description: 1 } as const;
type Field = keyof typeof WEIGHTS;

/**
 * The words the site's search finds a port by its kind (quiverlauncher.com convex/portKinds.ts): a recompilation by
 * its tags or project name, a decompilation's source port by its tags, any other port as a recreation.
 */
function portKindWords(e: Entry): string {
  if (e.projectType !== "port") return "";
  const tags = e.tags.map((t) => t.toLowerCase());
  if (tags.includes("recomp") || tags.includes("recompilation")) return "recomp recompilation recompiled";
  if (tags.includes("decomp") || tags.includes("decompilation")) return "source port";
  if (tags.includes("recreation")) return "recreation";
  return /recomp/i.test(e.projectName) ? "recomp recompilation recompiled" : "recreation";
}

/**
 * The verdict the site's list filters an app by (quiverlauncher.com convex/verdicts.ts): what most reports said, and
 * on a tie the more careful one. Not this package's `ratingVerdict`, which breaks a tie with "broken" another way.
 */
function listVerdict(e: Entry): Verdict {
  const runs = e.recommended;
  const minor = e.reportMinor ?? 0;
  const major = Math.max(0, e.reportIssues - minor);
  const broken = e.reportBroken;
  if (runs + e.reportIssues + broken === 0) return "unrated";
  const max = Math.max(runs, minor, major, broken);
  return broken === max ? "broken" : major === max ? "major" : minor === max ? "minor" : "runs";
}

/** `at`: where it is in the files, newest first; `short`: how many words its name has. */
type Card = { entry: Entry; fields: [Field, string[]][]; at: number; short: number };

/** The whole catalog, ready to search. */
export type CatalogIndex = { cards: Card[]; size: number };

/**
 * The catalog's cards, ready to search; `consoleNames` (console id → name, the site's facets) lets "Nintendo 64"
 * find what the card only has as "n64".
 */
export function indexCatalog(entries: Entry[], consoleNames: Record<string, string> = {}): CatalogIndex {
  const seen = new Set<string>();
  const cards: Card[] = [];
  for (const entry of entries) {
    // A card moved between files while the run was walked comes twice: the first is the newer.
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    const consoles = (entry.consoles ?? []).flatMap((c) => [c, consoleNames[c] ?? ""]);
    cards.push({
      entry,
      at: cards.length,
      short: words(entry.name).length,
      fields: [
        ["name", words(`${entry.name} ${entry.projectName}`)],
        ["game", words(entry.games.map((g) => g.title).join(" "))],
        ["tag", words([...entry.tags, ...consoles, portKindWords(entry)].join(" "))],
        ["description", words(entry.description)],
      ],
    });
  }
  return { cards, size: cards.length };
}

/**
 * How well a card matches the searched words, 0 for not at all. Every word must be found, in any order; the last
 * as the start of a word too, as it may be half typed (as the site's full-text search has it). A word counts as much
 * as the best field it is in, and a whole word a little more than the start of one.
 */
function score(card: Card, wanted: string[]): number {
  let total = 0;
  for (let i = 0; i < wanted.length; i++) {
    const want = wanted[i]!;
    const prefix = i === wanted.length - 1;
    let best = 0;
    for (const [field, have] of card.fields) {
      const weight = WEIGHTS[field];
      if (weight <= best) continue;
      for (const word of have) {
        if (word === want) {
          best = weight;
          break;
        }
        if (prefix && word.startsWith(want)) best = Math.max(best, weight * 0.75);
      }
    }
    if (!best) return 0;
    total += best;
  }
  return total;
}

/** Whether a card passes the query's filters, as the site's catalog list applies them (convex/catalog.ts). */
export function passes(entry: Entry, q: AppQuery): boolean {
  const oses = q.platforms ?? (q.os ? [q.os] : []);
  if (oses.length && !oses.some((os) => entry.supportedOS.includes(os))) return false;
  const types = q.projectTypes ?? (q.projectType ? [q.projectType] : []);
  if (types.length && !types.includes(entry.projectType)) return false;
  const systems = q.consoles ?? (q.console ? [q.console] : []);
  if (systems.length) {
    const makers = (entry as Entry & { makers?: string[] }).makers ?? [];
    const consoles = entry.consoles ?? [];
    if (!systems.some((s) => (s.startsWith("maker:") ? makers.includes(s.slice(6)) : consoles.includes(s)))) return false;
  }
  if (q.ai === "no-ai" && entry.aiLevel && entry.aiLevel !== "none") return false;
  if (q.ai === "no-generated" && entry.aiLevel === "generated") return false;
  if (q.setup === "easy" && !entry.launcher.setupFiles?.length) return false;
  const verdicts = q.verdicts ?? (q.verdict ? [q.verdict] : []);
  if (verdicts.length && !verdicts.includes(listVerdict(entry))) return false;
  const formats = q.formats ?? (q.format ? [q.format] : []);
  // Every format is no filter, as on the site: apps with no downloads listed too.
  if (formats.length && RELEASE_FORMATS.some((f) => !formats.includes(f)) && !formats.some((f) => entry.releaseFormats?.includes(f))) return false;
  if (q.developer) return entry.developer?.key === q.developer;
  if (q.hideDevelopers?.length && entry.developer && q.hideDevelopers.includes(entry.developer.key)) return false;
  return true;
}

/** Every card matching `q.search` and passing `q`'s filters, best first. */
export function searchCatalog(index: CatalogIndex, q: AppQuery): Entry[] {
  const wanted = words(q.search ?? "");
  if (!wanted.length) return [];
  const found: { card: Card; score: number }[] = [];
  for (const card of index.cards) {
    if (!passes(card.entry, q)) continue;
    const s = score(card, wanted);
    if (s) found.push({ card, score: s });
  }
  // Of two as good, the shorter name (more of it is what was typed), then the newer.
  found.sort((a, b) => b.score - a.score || a.card.short - b.card.short || a.card.at - b.card.at);
  return found.map((f) => f.card.entry);
}

/**
 * The games whose titles match a search, with how many apps play each: only games an app plays, as the cards are
 * all the catalog file has of them.
 */
export function matchGames(index: CatalogIndex, search: string, hideDevelopers: string[] = []): GameMatch[] {
  const wanted = words(search);
  if (!wanted.length) return [];
  const games = new Map<string, { slug: string; title: string; apps: number; score: number }>();
  for (const { entry } of index.cards) {
    if (entry.developer && hideDevelopers.includes(entry.developer.key)) continue;
    for (const g of entry.games) {
      const known = games.get(g.id);
      if (known) {
        known.apps++;
        continue;
      }
      const title = words(g.title);
      const all = wanted.every((w, i) => title.some((word) => (i === wanted.length - 1 ? word.startsWith(w) : word === w)));
      if (all) games.set(g.id, { slug: g.slug, title: g.title, apps: 1, score: title.length });
      // Not matched once is not matched: the same game's title is the same on every card.
      else games.set(g.id, { slug: g.slug, title: g.title, apps: -Infinity, score: 0 });
    }
  }
  return [...games.values()]
    .filter((g) => g.apps > 0)
    .sort((a, b) => a.score - b.score || b.apps - a.apps || a.title.localeCompare(b.title))
    .map(({ slug, title, apps }) => ({ slug, title, apps }));
}
