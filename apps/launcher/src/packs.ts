/**
 * Multi-game packs and multi-console editions (`recomplauncher.json` `games[]` and catalog `multiGamePack`):
 * resolves included games against canonical Quiver catalog games, checks per-game readiness, and projects
 * eligible packs into individual library entries according to the player's `Multi-game apps` setting
 * (`One card` | `Smart` | `Every game`).
 */
import type { Entry, Genre, LibraryArt, LinkedGame } from "@quiverlauncher/api";
import type { GameArtEntry } from "./game-art";
import { bestGameCardArt } from "./game-art";
import type { EditionInfo, ManifestGames } from "./native";
import type { Install } from "./store";

/** How multi-game packs appear in Library when Combine same game is on. */
export type SplitPacksMode = "none" | "smart" | "all";

/** Under Smart mode, packs with up to this many games auto-split; larger packs split only set-up or pinned games. */
export const SMALL_PACK_LIMIT = 3;

export type SubGameTarget = {
  /** Canonical Quiver catalog game id when linked, else `${entryId}--${portGameId}`. */
  gameId: string;
  slug?: string;
  title: string;
  art?: string;
  /** Full per-game libraryArt when hydrated from the catalog game page. */
  libraryArt?: LibraryArt;
  /** Per-game square icon when hydrated from the catalog game page. */
  artwork?: string;
  /** Active `recomplauncher.json` `games[].id` (chosen edition id when this game has console editions). */
  portGameId?: string;
  /** Lead `games[].id` when this game has `edition_of` console editions. */
  leadPortGameId?: string;
  console?: string;
  genres?: Genre[];
  hasDirectArgs: boolean;
  editions: EditionInfo[];
  inputs: string[];
  /** Those of `inputs` the game does without. */
  optionalInputs?: string[];
  saves: string[];
};

export type ResolvedPack = {
  kind: "pack" | "editions" | "single";
  /** True for multi-game packs/ports (unless opted out via `multiGamePack: false`), never generic tools/emulators. */
  eligibleToSplit: boolean;
  games: SubGameTarget[];
};

/** A library entry optionally representing one projected sub-game of a multi-game pack. */
export type LibraryEntry = Entry & {
  packGame?: SubGameTarget;
  /** The full parent catalog entry when this entry is a projected sub-game. */
  packParent?: Entry;
};

const normalizeTitle = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const isEngineOrTool = (entry: Pick<Entry, "projectType">) => entry.projectType === "emulator" || entry.projectType === "tool";

/** Resolves an entry's included games and editions from `recomplauncher.json` (when present) and its catalog `games`. */
export function resolvePackGames(
  entry: Entry,
  manifest?: ManifestGames | null,
  install?: Pick<Install, "editions">,
  gameArts?: Readonly<Record<string, GameArtEntry | null | undefined>>,
): ResolvedPack {
  const catalogGames = entry.games ?? [];
  const usedCatalog = new Set<string>();
  const matchCatalog = (id: string, name: string): LinkedGame | undefined => {
    const byId = catalogGames.find((g) => !usedCatalog.has(g.id) && g.portGameId === id);
    if (byId) {
      usedCatalog.add(byId.id);
      return byId;
    }
    const norm = normalizeTitle(name);
    const byTitle = catalogGames.find((g) => !usedCatalog.has(g.id) && normalizeTitle(g.title) === norm);
    if (byTitle) {
      usedCatalog.add(byTitle.id);
      return byTitle;
    }
    return undefined;
  };
  const artOf = (linked?: LinkedGame) => {
    const hydrated = linked?.slug ? gameArts?.[linked.slug] : undefined;
    const art = linked?.art ?? bestGameCardArt(hydrated);
    return { art, libraryArt: hydrated?.libraryArt, artwork: hydrated?.artwork };
  };

  if (manifest && (manifest.kind === "pack" || manifest.kind === "editions") && manifest.games.length > 0) {
    const games: SubGameTarget[] = manifest.games.map((mg) => {
      const linked = matchCatalog(mg.id, mg.name);
      const pickedEditionId = mg.editions.length >= 2 ? install?.editions?.[mg.id] : undefined;
      const activeEdition = pickedEditionId ? mg.editions.find((e) => e.id === pickedEditionId) : undefined;
      const media = artOf(linked);
      return {
        gameId: linked?.id ?? `${entry.id}--${mg.id}`,
        slug: linked?.slug,
        title: linked?.title ?? activeEdition?.name ?? mg.name,
        art: media.art,
        libraryArt: media.libraryArt,
        artwork: media.artwork,
        portGameId: activeEdition?.id ?? mg.id,
        leadPortGameId: mg.editions.length >= 2 ? mg.id : undefined,
        console: activeEdition?.console ?? mg.console ?? undefined,
        ...(linked?.genres?.length ? { genres: linked.genres } : {}),
        hasDirectArgs: activeEdition ? activeEdition.hasArgs : mg.hasArgs,
        editions: mg.editions,
        inputs: activeEdition ? activeEdition.inputs : mg.inputs,
        optionalInputs: (activeEdition ?? mg).optionalInputs,
        saves: activeEdition ? activeEdition.saves : mg.saves,
      };
    });
    return {
      kind: manifest.kind,
      eligibleToSplit: manifest.kind === "pack" && entry.launcher?.multiGamePack !== false && !isEngineOrTool(entry),
      games,
    };
  }

  if (catalogGames.length > 1) {
    return {
      kind: "pack",
      eligibleToSplit: entry.launcher?.multiGamePack !== false && !isEngineOrTool(entry),
      games: catalogGames.map((g) => {
        const media = artOf(g);
        return {
          gameId: g.id,
          slug: g.slug,
          title: g.title,
          art: media.art,
          libraryArt: media.libraryArt,
          artwork: media.artwork,
          portGameId: g.portGameId,
          ...(g.genres?.length ? { genres: g.genres } : {}),
          hasDirectArgs: false,
          editions: [],
          inputs: [],
          saves: [],
        };
      }),
    };
  }

  return { kind: "single", eligibleToSplit: false, games: [] };
}

/** Whether a sub-game has been set up (all of its declared inputs are present in `install.copies`, but for optional ones not given). */
export function isSubGameReady(entry: Pick<Entry, "launcher">, install: Pick<Install, "copies" | "portFiles"> | undefined, target: Pick<SubGameTarget, "inputs" | "optionalInputs">): boolean {
  if (!install?.copies || target.inputs.length === 0) return false;
  const allFiles = [...(entry.launcher?.setupFiles ?? []), ...(install.portFiles ?? [])];
  let given = 0;
  const complete = target.inputs.every((inputId) => {
    const file = allFiles.find((f) => f.portInput === inputId || f.id === inputId || f.id === `port-${inputId}`);
    const copy = file ? install.copies?.[file.id] : install.copies?.[inputId] ?? install.copies?.[`port-${inputId}`];
    if (!copy) return Boolean(target.optionalInputs?.includes(inputId));
    given++;
    return copy.wrong === undefined;
  });
  return complete && given > 0;
}

/** Unique React key for a library entry (distinguishing projected sub-games from the same parent app). */
export const libraryEntryKey = (entry: LibraryEntry) => (entry.packGame ? `${entry.id}::${entry.packGame.gameId}` : entry.id);

/** Enriches an unsplit multi-game entry's `games[]` with hydrated per-game box art (enabling pack collages). */
export function withHydratedGameArts(entry: Entry, gameArts?: Readonly<Record<string, GameArtEntry | null | undefined>>): Entry {
  if (!gameArts || entry.games.length < 2) return entry;
  let changed = false;
  const games = entry.games.map((g) => {
    if (g.art) return g;
    const art = bestGameCardArt(gameArts[g.slug]);
    if (!art) return g;
    changed = true;
    return { ...g, art };
  });
  return changed ? { ...entry, games } : entry;
}

/**
 * Replaces a single-game library entry's box/cover/hero artwork with its linked original game's
 * official artwork (when `Card artwork: Game` is active), while preserving any custom artwork
 * override set by the player and falling back gracefully to the app's own art when the game has none.
 */
export function withGameArtwork(
  entry: LibraryEntry,
  opts: {
    hasCustomArt: boolean;
    gameArts?: Readonly<Record<string, GameArtEntry | null | undefined>>;
  },
): LibraryEntry {
  if (opts.hasCustomArt || entry.games.length !== 1) return entry;
  const game = entry.games[0];
  const hydrated = game.slug ? opts.gameArts?.[game.slug] : undefined;
  const gameLib = hydrated?.libraryArt;
  const nextCapsule = gameLib?.capsule || game.art || entry.libraryArt?.capsule;
  const nextHeader = gameLib?.header || entry.libraryArt?.header;
  const nextHero = gameLib?.hero || entry.libraryArt?.hero;
  const nextLogo = gameLib?.logo || entry.libraryArt?.logo;
  if (
    nextCapsule === entry.libraryArt?.capsule &&
    nextHeader === entry.libraryArt?.header &&
    nextHero === entry.libraryArt?.hero &&
    nextLogo === entry.libraryArt?.logo
  ) {
    return entry;
  }
  const { remoteArt: _parentRemoteArt, ...base } = entry as LibraryEntry & { remoteArt?: unknown };
  void _parentRemoteArt;
  const nextLibraryArt: LibraryArt = {
    ...(nextCapsule ? { capsule: nextCapsule } : {}),
    ...(nextHeader ? { header: nextHeader } : {}),
    ...(nextHero ? { hero: nextHero } : {}),
    ...(nextLogo ? { logo: nextLogo } : {}),
  };
  return {
    ...base,
    libraryArt: Object.keys(nextLibraryArt).length ? nextLibraryArt : entry.libraryArt,
  };
}

/** Projects one sub-game of a multi-game pack into a single-game LibraryEntry for stacks(), sorting, and grouping. */
export function projectSubGame(entry: Entry, sub: SubGameTarget): LibraryEntry {
  // Never stamp games[0]'s inherited cover art onto another game in the pack: use this game's own libraryArt/art
  // (or leave libraryArt unset while its art hydrates, except for the primary game itself).
  const isFirstGame = entry.games[0]?.id === sub.gameId;
  const nextLibraryArt: LibraryArt | undefined = sub.libraryArt
    ? sub.libraryArt
    : sub.art
      ? { capsule: sub.art }
      : isFirstGame
        ? entry.libraryArt
        : undefined;
  const { remoteArt: _parentRemoteArt, ...base } = entry as Entry & { remoteArt?: unknown };
  void _parentRemoteArt;
  return {
    ...base,
    games: [
      {
        id: sub.gameId,
        slug: sub.slug ?? sub.gameId,
        title: sub.title,
        ...(sub.art ? { art: sub.art } : {}),
        ...(sub.portGameId ? { portGameId: sub.portGameId } : {}),
        ...(sub.genres?.length ? { genres: sub.genres } : {}),
      },
    ],
    libraryArt: nextLibraryArt,
    ...(sub.artwork && entry.artworkFromGame ? { artwork: sub.artwork } : {}),
    ...(sub.console ? { consoles: [sub.console], basedOn: { console: sub.console } } : {}),
    ...(sub.genres?.length ? { genres: sub.genres } : {}),
    packGame: sub,
    packParent: entry,
  };
}

/**
 * Expands eligible multi-game packs into individual LibraryEntry items according to `splitPacks`:
 * - `"none"` (or `byGame === false`): keeps every app as one card.
 * - `"all"`: splits every eligible pack into all of its non-hidden games.
 * - `"smart"`: auto-splits small packs (<= 3 games); for 4+ game packs, shows the parent pack card
 *   plus any sub-game the player has set up or explicitly pinned in `packGames`.
 */
export function projectLibraryEntries(
  entries: Entry[],
  opts: {
    byGame: boolean;
    splitPacks: SplitPacksMode;
    manifests: Readonly<Record<string, ManifestGames | null | undefined>>;
    installs: Readonly<Record<string, Install | undefined>>;
    pinned: Readonly<Record<string, string[] | undefined>>;
    hidden: Readonly<Record<string, string[] | undefined>>;
    gameArts?: Readonly<Record<string, GameArtEntry | null | undefined>>;
  },
): LibraryEntry[] {
  if (!opts.byGame || opts.splitPacks === "none") {
    return opts.gameArts ? entries.map((e) => withHydratedGameArts(e, opts.gameArts)) : entries;
  }
  const out: LibraryEntry[] = [];
  for (const rawEntry of entries) {
    const entry = withHydratedGameArts(rawEntry, opts.gameArts);
    const install = opts.installs[entry.id];
    const pack = resolvePackGames(entry, opts.manifests[entry.id], install, opts.gameArts);
    if (!pack.eligibleToSplit || pack.games.length < 2) {
      out.push(entry);
      continue;
    }
    const hiddenSet = new Set(opts.hidden[entry.id] ?? []);
    const pinnedSet = new Set(opts.pinned[entry.id] ?? []);
    if (opts.splitPacks === "all") {
      const shown = pack.games.filter((g) => !hiddenSet.has(g.gameId));
      if (shown.length === 0) out.push(entry);
      else for (const g of shown) out.push(projectSubGame(entry, g));
      continue;
    }
    // Smart mode:
    if (pack.games.length <= SMALL_PACK_LIMIT) {
      const shown = pack.games.filter((g) => !hiddenSet.has(g.gameId));
      if (shown.length === 0) out.push(entry);
      else for (const g of shown) out.push(projectSubGame(entry, g));
    } else {
      const picked = pack.games.filter((g) => !hiddenSet.has(g.gameId) && (pinnedSet.has(g.gameId) || isSubGameReady(entry, install, g)));
      // Keep the parent pack card accessible so the remaining games are always 1 click away,
      // alongside any individually pinned or set-up games from the pack.
      out.push(entry);
      for (const g of picked) out.push(projectSubGame(entry, g));
    }
  }
  return out;
}
