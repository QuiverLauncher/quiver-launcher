/**
 * Discover's pages of the catalog, for any number of consoles. The catalog takes at most MAX_SYSTEMS at once, so more
 * than that are several questions, each paged to its own end and put together in the order the catalog has for all of
 * them: no game is missing for being on a page nobody asked for, as when a page of everything was narrowed here. Pure.
 */
import { MAX_SYSTEMS, compareEntries, type Console, type Entry, type EntrySort, type Page } from "@quiverlauncher/api";

/** The consoles `ids` as the catalog's filters, a maker's as one when they're all there; each list is one question. */
export function systemQuestions(ids: readonly string[], consoles: readonly Pick<Console, "id" | "brand">[]): string[][] {
  if (ids.length <= MAX_SYSTEMS) return [[...ids]];
  const picked = new Set(ids);
  const brands = [...new Set(consoles.map((c) => c.brand))];
  const whole = new Set(brands.filter((b) => consoles.every((c) => c.brand !== b || picked.has(c.id))));
  const brandOf = new Map(consoles.map((c) => [c.id, c.brand]));
  const systems = [...new Set(ids.map((id) => (whole.has(brandOf.get(id) ?? "") ? `maker:${brandOf.get(id)}` : id)))];
  return Array.from({ length: Math.ceil(systems.length / MAX_SYSTEMS) }, (_, i) => systems.slice(i * MAX_SYSTEMS, (i + 1) * MAX_SYSTEMS));
}

/** One question's pages: `next`, the apps that came and aren't listed yet, as another question's may go before them. */
type Asked = { next: Entry[]; cursor: string | null; done: boolean };
export type CatalogPages = { asked: Asked[]; entries: Entry[]; done: boolean };

export const noPages = (questions: number): CatalogPages => ({ asked: Array.from({ length: questions }, () => ({ next: [], cursor: null, done: false })), entries: [], done: false });

/**
 * The list with more of it. Each question out of apps is asked for its next page; then what's listed is only what no
 * page still to come could go before. `sort` is the catalog's order, or null for a search's, by relevance, which the
 * catalog doesn't say: then the questions take turns.
 */
export async function morePages(pages: CatalogPages, ask: (question: number, cursor: string | null) => Promise<Page<Entry>>, sort: EntrySort | null): Promise<CatalogPages> {
  const asked = pages.asked.map((a) => ({ ...a, next: [...a.next] }));
  const entries = [...pages.entries];
  const listed = new Set(entries.map((e) => e.id));
  const before = entries.length;
  const open = () => asked.some((a) => a.next.length || !a.done);
  while (entries.length === before && open()) {
    await Promise.all(
      asked.map(async (a, i) => {
        if (a.next.length || a.done) return;
        const page = await ask(i, a.cursor);
        a.next = page.items;
        a.cursor = page.nextCursor;
        a.done = page.isDone || !page.nextCursor;
      }),
    );
    while (asked.every((a) => a.next.length || a.done) && asked.some((a) => a.next.length)) {
      const ready = asked.filter((a) => a.next.length);
      const from = sort ? ready.reduce((first, a) => (compareEntries(sort, a.next[0], first.next[0]) < 0 ? a : first)) : ready[0];
      for (const a of sort ? [from] : ready) {
        const entry = a.next.shift();
        if (entry && !listed.has(entry.id)) (listed.add(entry.id), entries.push(entry));
      }
    }
  }
  return { asked, entries, done: !open() };
}
