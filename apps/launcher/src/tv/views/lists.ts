/** What Discover and Downloads list, and the remembered release file. Pure. */
import { compareEntries, ratingScore, type Entry, type EntrySort } from "@quiverlauncher/api";
import { inLibraryView, isInstalled, type TvApp } from "../bridge";
import { isBusy } from "./tileActions";
import { compareApps, type LibrarySort, type SortFacts } from "../../sort";

/** Games in the launcher's order (sort.ts), by the names the player gave them; `years` for release dates (game-years.ts). */
export function sortApps(apps: TvApp[], sort: LibrarySort, years: Record<string, number | null> = {}) {
  const facts = new Map(
    apps.map((app): [string, SortFacts] => [
      app.id,
      { lastPlayed: app.lastPlayed, addedAt: app.addedAt, installedAt: app.installedAt, playTime: app.playTime, year: app.entry.games[0] && years[app.entry.games[0].slug], installed: isInstalled(app) },
    ]),
  );
  return apps
    .map((app) => ({ app, entry: { ...app.entry, projectName: app.title } }))
    .sort((a, b) => compareApps(sort, a.entry, b.entry, (e) => facts.get(e.id)!))
    .map(({ app }) => app);
}

/** Search: every word of the query in the game's names or tags, any case. */
export function matchesSearch(app: Pick<TvApp, "title" | "gameTitle" | "tags">, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = [app.title, app.gameTitle, ...app.tags].join(" ").toLowerCase();
  return words.every((w) => text.includes(w));
}

/** Discover's library filter: what's not in the library yet, what's in it but not installed, or both. */
export type LibraryFilter = "notInLibrary" | "inLibrary" | "all";

/** Whether an app says what `sort` goes by: one the player added themselves has no release, rating or date in the catalog. */
const says = (sort: EntrySort, e: Entry) => sort === "name" || (sort === "rating" ? ratingScore(e) >= 0 : Boolean(sort === "added" ? e.addedAt : e.lastReleaseAt));

/**
 * The library's games (`mine`) among the catalog's in an order an app's entry tells, each by the name the player gave it.
 * The catalog's stay as they came. One that belongs after the last of them waits for the next page, till `whole` says
 * there are no more; those that don't say what the order goes by come last of all, as they were.
 */
function placed(mine: TvApp[], catalog: readonly TvApp[], theirs: readonly TvApp[], sort: EntrySort, whole: boolean): TvApp[] {
  // The catalog's own copy, where it lists the game: that's what put it there.
  const listed = new Map(catalog.map((a) => [a.id, a.entry]));
  const rows = mine.map((app) => ({ app, entry: { ...(listed.get(app.id) ?? app.entry), projectName: app.title } }));
  const known = rows.filter(({ app, entry }) => listed.has(app.id) || says(sort, entry)).sort((a, b) => compareEntries(sort, a.entry, b.entry));
  const shown = new Set(theirs.map((a) => a.id));
  const list: TvApp[] = [];
  let next = 0;
  for (const app of catalog) {
    while (next < known.length && compareEntries(sort, known[next].entry, app.entry) <= 0) list.push(known[next++].app);
    if (shown.has(app.id)) list.push(app);
  }
  if (!whole) return list;
  const places = new Set(known.map(({ app }) => app.id));
  return [...list, ...known.slice(next).map(({ app }) => app), ...mine.filter((a) => !places.has(a.id))];
}

/**
 * Discover: games to get. Games in the library's tabs (installed, or downloading
 * for the first time) aren't here, except those got during this visit (`kept`):
 * they stay where they were, so getting one doesn't move the others. `keptMine`: those
 * of them that were in the library already (uninstalled and kept), which stay among the
 * library's games ahead of the catalog's, whether or not a catalog page lists them.
 * `library` is the library as TV mode shows it; `catalog` the catalog's pages
 * seen as apps, which it narrowed itself: they're a part of its list, so nothing is filtered out of them here.
 * `matches`: Discover's filters on a library game, all of which are at hand.
 * `order` "catalog": an order only the catalog knows (stars). Each library game is then where the catalog lists it, and
 * not shown before its page comes; one the catalog doesn't list comes last, once `whole` says every page is in.
 * `order` a sort an entry tells: the library's games are in it too, among the catalog's (`placed`) or on their own.
 */
export function discoverApps(
  library: readonly TvApp[],
  catalog: readonly TvApp[],
  filter: LibraryFilter,
  matches: (app: TvApp) => boolean = () => true,
  kept: ReadonlySet<string> = new Set(),
  keptMine: ReadonlySet<string> = new Set(),
  { order = "library", whole = false }: { order?: "library" | "catalog" | EntrySort; whole?: boolean } = {},
): TvApp[] {
  const ids = new Set(library.map((a) => a.id));
  // The library's: not in its tabs, or got here from among them. The catalog's: not in the library, or got here from it.
  const mine = library.filter((a) => matches(a) && (keptMine.has(a.id) || (!kept.has(a.id) && !inLibraryView(a))));
  const theirs = catalog.filter((a) => !ids.has(a.id) || (kept.has(a.id) && !keptMine.has(a.id)));
  const sorts = order !== "library" && order !== "catalog";
  if (filter === "inLibrary") return sorts ? placed(mine, [], [], order, true) : mine;
  if (filter === "notInLibrary") return theirs;
  if (order === "library") return [...mine, ...theirs];
  if (sorts) return placed(mine, catalog, theirs, order, whole);
  const here = new Map([...theirs, ...mine].map((a) => [a.id, a]));
  const listed = catalog.flatMap((a) => here.get(a.id) ?? []);
  const places = new Set(listed.map((a) => a.id));
  return [...listed, ...(whole ? mine.filter((a) => !places.has(a.id)) : [])];
}

export type DownloadRow = { kind: "updateAll"; apps: TvApp[] } | { kind: "app"; app: TvApp; status: "active" | "queued" | "failed" | "done" };

/**
 * Downloads: Update all (when there are updates), then what's downloading, what's waiting (in the order they'll start),
 * what failed (a first install, or an update), and what finished since `since` (this session, installs and updates),
 * newest first.
 */
export function downloadRows(apps: readonly TvApp[], since: number): DownloadRow[] {
  const updates = apps.filter((a) => a.state === "updateAvailable");
  const active = apps.filter((a) => a.state === "downloading" || a.state === "updating");
  const queued = apps.filter((a) => a.state === "queued").sort((a, b) => (a.queuePlace ?? 0) - (b.queuePlace ?? 0));
  const downloadFailed = (a: TvApp) => a.state === "error" || (Boolean(a.error) && Boolean(a.downloadFailed));
  const failed = apps.filter((a) => downloadFailed(a) && !isBusy(a));
  const finished = (a: TvApp) => Math.max(a.installedAt ?? 0, a.updatedAt ?? 0);
  const done = apps.filter((a) => isInstalled(a) && !isBusy(a) && !downloadFailed(a) && finished(a) >= since).sort((a, b) => finished(b) - finished(a));
  return [
    ...(updates.length ? [{ kind: "updateAll" as const, apps: updates }] : []),
    ...active.map((app) => ({ kind: "app" as const, app, status: "active" as const })),
    ...queued.map((app) => ({ kind: "app" as const, app, status: "queued" as const })),
    ...failed.map((app) => ({ kind: "app" as const, app, status: "failed" as const })),
    ...done.map((app) => ({ kind: "app" as const, app, status: "done" as const })),
  ];
}

