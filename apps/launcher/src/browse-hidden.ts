/**
 * Apps the player hid from Browse (settings.browseHidden): out of its grid,
 * its front page and More like this, until they're shown again. Apart from
 * the library's own hidden apps, which are in it and only tucked away.
 * Each by its slug too, to ask the site for them alone in Only hidden apps.
 */
import { canonicalGenres, ratingVerdict, type AppQuery, type Entry, type GameCatalogItem, type GameCatalogSort } from "@quiverlauncher/api";
import { hasEasySetup } from "@quiverlauncher/ui";
import { rating } from "./sort";

export type HiddenApp = { id: string; slug: string };

/** `hidden` with the app hidden, or shown again if it was. */
export const toggleHidden = (hidden: readonly HiddenApp[] | undefined, { id, slug }: HiddenApp): HiddenApp[] =>
  hidden?.some((h) => h.id === id) ? hidden.filter((h) => h.id !== id) : [...(hidden ?? []), { id, slug }];

const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Only hidden apps' own search and filters, there being no catalog page to ask: as the site's, every typed word starts a word of the name. */
export function hiddenMatches(
  entry: Entry,
  search: string,
  { projectTypes, consoles, ai, setup, verdicts, formats, genres }: Pick<AppQuery, "projectTypes" | "consoles" | "ai" | "setup" | "verdicts" | "formats" | "genres">,
  /** Each console's maker, for "maker:Nintendo". */
  makers: Record<string, string> = {},
) {
  const name = words(entry.projectName);
  const has = (want: string) => (want.startsWith("maker:") ? Boolean(entry.consoles?.some((id) => makers[id] === want.slice(6))) : Boolean(entry.consoles?.includes(want)));
  const entryGenres = genres?.length ? canonicalGenres(entry.genres) : undefined;
  return (
    words(search).every((typed) => name.some((word) => word.startsWith(typed))) &&
    (!projectTypes?.length || projectTypes.includes(entry.projectType)) &&
    (!consoles?.length || consoles.some(has)) &&
    (ai === "no-ai" ? !entry.aiLevel || entry.aiLevel === "none" : ai !== "no-generated" || entry.aiLevel !== "generated") &&
    (!setup || hasEasySetup(entry)) &&
    (!verdicts?.length || verdicts.includes(ratingVerdict(entry))) &&
    (!formats?.length || Boolean(entry.releaseFormats?.some((f) => formats.includes(f)))) &&
    (!genres?.length || Boolean(entryGenres?.some((g) => genres.includes(g))))
  );
}

/** How Browse treats hidden apps: out of it (the default), in it with the rest, or alone. */
export type HiddenView = "hide" | "show" | "only";

type ShownBy = { owned: ReadonlySet<string>; showOwned: boolean; hidden: ReadonlySet<string>; view: HiddenView };

/**
 * The apps Browse shows of `entries`. `owned`: the apps in the library when
 * their page came, out of it unless `showOwned`. `hidden`: the apps the
 * player hid, as `view` says.
 */
export function browseShown<T extends { id: string }>(
  entries: T[],
  { owned, showOwned, hidden, view }: ShownBy,
): T[] {
  // Only hidden apps: all of them, those in the library too, so none of them seems lost.
  if (view === "only") return entries.filter((e) => hidden.has(e.id));
  return entries.filter((e) => (showOwned || !owned.has(e.id)) && (view === "show" || !hidden.has(e.id)));
}

/**
 * How many of `apps` the filters leave out, for the notes under the list that offer to show them: `left` with the
 * library's apps shown, `hiddenLeft` with the hidden ones. `bothLeft`: when neither filter off alone shows any, those
 * in the library and hidden at once, which only both off show.
 */
export function leftOutOf(apps: { id: string }[], by: ShownBy) {
  const now = browseShown(apps, by).length;
  const more = (off: Partial<ShownBy>) => browseShown(apps, { ...by, ...off }).length - now;
  const left = more({ showOwned: true });
  // Only hidden apps has every hidden one already.
  const hiddenLeft = by.view === "hide" ? more({ view: "show" }) : 0;
  const bothLeft = by.view === "hide" && !left && !hiddenLeft ? more({ showOwned: true, view: "show" }) : 0;
  return { left, hiddenLeft, bothLeft };
}

/** The apps a game of the catalog's can be played with, by id; undefined when the site doesn't say which they are. */
export const waysOf = (game: Pick<GameCatalogItem, "appIds" | "singleApp">): string[] | undefined =>
  game.appIds?.length ? game.appIds : game.singleApp ? [game.singleApp.id] : undefined;

/**
 * The games Browse's Games view shows of `games`, by the same rules: each with only the ways to play it that Browse
 * shows (its count and its one app are of those), and none left with no way at all.
 */
export function gamesShown(games: GameCatalogItem[], by: ShownBy): GameCatalogItem[] {
  return games.flatMap((game) => {
    const ways = waysOf(game);
    // Nothing to go by: better shown than lost.
    if (!ways) return [game];
    const appIds = browseShown(ways.map((id) => ({ id })), by).map((e) => e.id);
    if (!appIds.length) return [];
    if (appIds.length === ways.length) return [game];
    return [{ ...game, appIds, appCount: appIds.length, singleApp: undefined }];
  });
}

type Rated = Pick<GameCatalogItem, "recommended" | "reportIssues" | "reportMinor" | "reportBroken">;
/** How well players rate one, those nobody has rated under them all. */
const score = (e: Rated) => (e.recommended + e.reportIssues + e.reportBroken ? rating(e) : -1);
const under = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Games in the order the site's catalog has them for `sort` (quiverlauncher.com's convex/catalogGames.ts), ties too. */
export function sortGames(games: GameCatalogItem[], sort: GameCatalogSort): GameCatalogItem[] {
  const newest = (a: GameCatalogItem, b: GameCatalogItem) => b.addedAt - a.addedAt || under(b.id, a.id);
  const rated = (a: GameCatalogItem, b: GameCatalogItem) => score(b) - score(a) || newest(a, b);
  const by: Record<GameCatalogSort, (a: GameCatalogItem, b: GameCatalogItem) => number> = {
    added: newest,
    updated: (a, b) => (b.lastReleaseAt ?? 0) - (a.lastReleaseAt ?? 0) || newest(a, b),
    rating: rated,
    name: (a, b) => under(a.title.toLowerCase(), b.title.toLowerCase()) || under(a.id, b.id),
    ways: (a, b) => b.appCount - a.appCount || rated(a, b),
  };
  return [...games].sort(by[sort]);
}

/**
 * Only hidden apps in the Games view: the games the hidden apps play, from the apps themselves, as the catalog's pages
 * could have them anywhere in it. `matches` is hiddenMatches with the search and filters, which finds a game by its
 * title as well as by its app's name.
 */
export function gamesOfHidden(entries: Entry[], matches: (entry: Entry) => boolean): GameCatalogItem[] {
  const games = new Map<string, GameCatalogItem>();
  for (const entry of entries)
    for (const game of entry.games) {
      const genres = game.genres ?? entry.genres;
      if (!matches({ ...entry, genres }) && !matches({ ...entry, genres, projectName: game.title })) continue;
      const before = games.get(game.id);
      // A pack can have the same game twice: one way to play it.
      if (before?.appIds?.includes(entry.id)) continue;
      const appIds = [...(before?.appIds ?? []), entry.id];
      // As the site's: the best rated app's reports, and the newest of their dates.
      const best = before && score(before) >= score(entry) ? before : entry;
      games.set(game.id, {
        id: game.id,
        slug: game.slug,
        title: game.title,
        ...(game.art ? { libraryArt: { capsule: game.art } } : { libraryArt: entry.libraryArt, artwork: entry.artwork }),
        ...before,
        originalSystems: [...new Set([...(before?.originalSystems ?? []), ...(entry.consoles ?? [])])],
        genres,
        appCount: appIds.length,
        appIds,
        singleApp: before ? undefined : { id: entry.id, slug: entry.slug, projectName: entry.projectName },
        supportedOS: [...new Set([...(before?.supportedOS ?? []), ...entry.supportedOS])],
        easySetup: before?.easySetup || hasEasySetup(entry),
        recommended: best.recommended,
        reportIssues: best.reportIssues,
        reportMinor: best.reportMinor,
        reportBroken: best.reportBroken,
        addedAt: Math.max(before?.addedAt ?? 0, entry.addedAt),
        lastReleaseAt: Math.max(before?.lastReleaseAt ?? 0, entry.lastReleaseAt ?? 0) || undefined,
      });
    }
  return [...games.values()];
}
