/**
 * Apps the player hid from Browse (settings.browseHidden): out of its grid,
 * its front page and More like this, until they're shown again. Apart from
 * the library's own hidden apps, which are in it and only tucked away.
 * Each by its slug too, to ask the site for them alone in Only hidden apps.
 */
import { canonicalGenres, ratingVerdict, type AppQuery, type Entry } from "@quiverlauncher/api";
import { hasEasySetup } from "@quiverlauncher/ui";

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

/**
 * The apps Browse shows of `entries`. `owned`: the apps in the library when
 * their page came, out of it unless `showOwned`. `hidden`: the apps the
 * player hid, as `view` says.
 */
export function browseShown<T extends { id: string }>(
  entries: T[],
  { owned, showOwned, hidden, view }: { owned: ReadonlySet<string>; showOwned: boolean; hidden: ReadonlySet<string>; view: HiddenView },
): T[] {
  // Only hidden apps: all of them, those in the library too, so none of them seems lost.
  if (view === "only") return entries.filter((e) => hidden.has(e.id));
  return entries.filter((e) => (showOwned || !owned.has(e.id)) && (view === "show" || !hidden.has(e.id)));
}

/** A game card's apps: those of its ways to play that match the filters. */
export const gameApps = (game: { appIds?: string[]; singleApp?: { id: string } }) => (game.appIds?.length ? game.appIds : game.singleApp ? [game.singleApp.id] : []);

/** A game whose every way to play the player hid: hidden as its apps are. One with an app still shown stays, as hiding one port isn't hiding the game. */
export const gameHidden = (game: { appIds?: string[]; singleApp?: { id: string } }, hidden: ReadonlySet<string>) => {
  const apps = gameApps(game);
  return apps.length > 0 && apps.every((id) => hidden.has(id));
};

/**
 * The games Discover's Games view shows of `games`, as `browseShown` does for
 * apps. `owned`: the apps in the library when the games' page came; a game
 * with any of them is in the library (its card's "In library"). `hidden`: the
 * apps the player hid; a game is hidden once all its apps are.
 */
export function gamesShown<T extends { id: string; appIds?: string[]; singleApp?: { id: string } }>(
  games: T[],
  { owned, showOwned, hidden, view }: { owned: ReadonlySet<string>; showOwned: boolean; hidden: ReadonlySet<string>; view: HiddenView },
): T[] {
  if (view === "only") return games.filter((g) => gameHidden(g, hidden));
  return games.filter((g) => (showOwned || !gameApps(g).some((id) => owned.has(id))) && (view === "show" || !gameHidden(g, hidden)));
}
