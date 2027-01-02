/**
 * The catalog's filters, for Quiver Launcher and quiverlauncher.com: what each can be, how it's written in the API's
 * address, and the rules to filter a list that's already whole without asking for it again. Words for them are in
 * @quiverlauncher/ui/catalog-filters.
 */
import { GENRES, canonicalGenres, type Genre } from "./genres";
import type { AppQuery, Architecture, Entry, Facets, Os, ProjectType, Sort } from "./index";

/** Player-report verdicts in the catalog's canonical order (quiverlauncher.com convex/verdicts.ts). */
export const VERDICTS = ["runs", "minor", "major", "broken", "unrated"] as const;
export type Verdict = (typeof VERDICTS)[number];
/** Downloadable release asset formats in canonical order (quiverlauncher.com convex/releaseFormats.ts). */
export const RELEASE_FORMATS = ["archive", "exe", "msi", "appimage", "flatpak", "dmg", "apk"] as const;
export type ReleaseFormat = (typeof RELEASE_FORMATS)[number];
/** The processors the catalog filters by (quiverlauncher.com convex/architectures.ts). */
export const ARCHS = ["x64", "x86", "arm64", "arm"] as const;
export type Arch = (typeof ARCHS)[number];
/** The kinds of port the catalog filters by (quiverlauncher.com convex/portKinds.ts). */
export const PORT_KINDS = ["recomp", "sourcePort", "recreation"] as const;
export type PortKind = (typeof PORT_KINDS)[number];
export const PROJECT_TYPES = ["port", "tool", "emulator", "game"] as const satisfies readonly ProjectType[];
/** What an app can do, which the catalog filters by (quiverlauncher.com convex/catalogFlags.ts). An app that needs VR has "vr-only", and never "vr-support" too; the same for a second screen. */
export const FEATURES = ["retroachievements", "save-states", "portable", "vr-only", "vr-support", "dual-screen-only", "dual-screen-support"] as const;
export type Feature = (typeof FEATURES)[number];
/** The graphics an app can draw with, which the catalog filters by (quiverlauncher.com convex/gpuApis.ts). */
export const GPU_APIS = ["vulkan", "directx", "opengl", "metal", "software"] as const;
export type GpuApi = (typeof GPU_APIS)[number];
/** The ways to play together, and alone (quiverlauncher.com convex/multiplayer.ts). An app can have one and no known number of players. */
export const MP_MODES = ["single", "local", "online", "coop", "split-screen"] as const;
export type MpMode = (typeof MP_MODES)[number];
/** At least this many players, on the same device and online: the only numbers the site takes. */
export const LOCAL_PLAYERS = [2, 3, 4, 8] as const;
export type LocalPlayers = (typeof LOCAL_PLAYERS)[number];
export const ONLINE_PLAYERS = [2, 4, 8, 16] as const;
export type OnlinePlayers = (typeof ONLINE_PLAYERS)[number];
/** The catalog's orders. The grouped games have "ways" too. */
export const SORTS = ["added", "updated", "rating", "stars", "name"] as const;
export const AI_FILTERS = ["no-generated", "no-ai"] as const;
/** The most consoles and makers the catalog takes at once (the site's catalogFilters.ts). */
export const MAX_SYSTEMS = 8;

/**
 * The filters that take several values, any of which an app may match (but every one of `mpModes`): what each is called in the API's address with
 * several picked, and with one (the older parameter, which shares its cached answers).
 */
export const LIST_FILTERS = {
  platforms: { several: "platforms", one: "os", values: ["windows", "linux", "macos", "android", "ios", "unknown"] satisfies Os[] },
  projectTypes: { several: "projectTypes", one: "projectType", values: PROJECT_TYPES },
  verdicts: { several: "verdicts", one: "verdict", values: VERDICTS },
  formats: { several: "formats", one: "format", values: RELEASE_FORMATS },
  genres: { several: "genres", one: "genre", values: GENRES },
  archs: { several: "archs", one: "arch", values: ARCHS },
  kinds: { several: "kinds", one: "kinds", values: PORT_KINDS },
  gpuApis: { several: "gpuApis", one: "gpuApi", values: GPU_APIS },
  mpModes: { several: "mpModes", one: "mpMode", values: MP_MODES },
} as const;
export type ListFilter = keyof typeof LIST_FILTERS;

/** What narrows a catalog list: everything in a query but its search, order and page. */
export type CatalogFilters = Pick<AppQuery, "platforms" | "archs" | "kinds" | "projectTypes" | "consoles" | "genres" | "ai" | "setup" | "verdicts" | "formats" | "developer" | AskedOnly>;

/** The filters on facts an entry doesn't say: only the site can answer them. */
const ASKED_ONLY = ["features", "excludeFeatures", "vr", "dualScreen", "gpuApis", "localPlayers", "onlinePlayers", "mpModes"] as const satisfies readonly (keyof AppQuery)[];
type AskedOnly = (typeof ASKED_ONLY)[number];
const on = (value: string | number | readonly string[] | undefined) => (typeof value === "number" ? true : Boolean(value?.length));
/** Whether the filters have one on a fact an entry doesn't say, so that no list here can be filtered by them. A processor is apart: an app's files say it (targetsOf). */
export const asksSite = (filters: Pick<CatalogFilters, AskedOnly>) => ASKED_ONLY.some((key) => on(filters[key]));
/** The filters an entry says enough for: what's left to check in a list the site has already narrowed by the rest. */
export const onEntries = <F extends CatalogFilters>(filters: F): F => ({ ...filters, archs: undefined, ...Object.fromEntries(ASKED_ONLY.map((key) => [key, undefined])) });

/** What the site can filter and order its catalog by, from its facets. What it doesn't name it would ignore or refuse, so it isn't offered. */
export type CatalogOffers = Pick<Facets, "architectures" | "features" | "sorts" | "vr" | "dualScreen" | "gpuApis" | "localPlayerBuckets" | "onlinePlayerBuckets" | "mpModes">;
export const offersOf = ({ architectures, features, sorts, vr, dualScreen, gpuApis, localPlayerBuckets, onlinePlayerBuckets, mpModes }: CatalogOffers): CatalogOffers => ({
  architectures, features, sorts, vr, dualScreen, gpuApis, localPlayerBuckets, onlinePlayerBuckets, mpModes,
});
/** The filters and the order not every site takes. */
type Offered = Pick<CatalogFilters, "archs" | AskedOnly> & { sort?: string };
/**
 * The filters and order less those the site doesn't offer, which it would ignore, listing every app, or refuse. The
 * same object when it offers them all.
 */
export function offeredOnly<F extends Offered>(filters: F, offers: CatalogOffers): F {
  const { archs, features, excludeFeatures, vr, dualScreen, gpuApis, localPlayers, onlinePlayers, mpModes, sort } = filters;
  const kept = <T extends string>(picked: readonly T[] | undefined, offered: readonly string[] | undefined) => {
    const left = picked?.filter((value) => offered?.includes(value));
    return left?.length === picked?.length ? picked : left?.length ? left : undefined;
  };
  const left = {
    archs: kept(archs, offers.architectures),
    features: kept(features, offers.features),
    excludeFeatures: kept(excludeFeatures, offers.features),
    vr: vr && offers.vr?.includes(vr) ? vr : undefined,
    dualScreen: dualScreen && offers.dualScreen?.includes(dualScreen) ? dualScreen : undefined,
    gpuApis: kept(gpuApis, offers.gpuApis),
    localPlayers: localPlayers && offers.localPlayerBuckets?.includes(localPlayers) ? localPlayers : undefined,
    onlinePlayers: onlinePlayers && offers.onlinePlayerBuckets?.includes(onlinePlayers) ? onlinePlayers : undefined,
    mpModes: kept(mpModes, offers.mpModes),
    sort: sort === "stars" && !offers.sorts?.includes(sort) ? undefined : sort,
  };
  return (Object.keys(left) as (keyof typeof left)[]).every((key) => left[key] === filters[key] || !on(filters[key])) ? filters : { ...filters, ...left };
}
/** Whether the filters or order have one only some sites take: a list by them is asked for once the site has said it does (offeredOnly). */
export const needsOffer = (filters: Offered) => offeredOnly(filters, {}) !== filters;

/** Writes one of LIST_FILTERS into an address. */
export function setListFilter(params: URLSearchParams, filter: ListFilter, picked: readonly string[] | undefined) {
  if (!picked?.length) return;
  const { several, one } = LIST_FILTERS[filter];
  params.set(picked.length > 1 ? several : one, picked.join(","));
}

/**
 * Writes the filters only the site can answer into an address, in one order whichever they were picked in. Every one of
 * `features` and `mpModes` is needed, none of `excludeFeatures`, and any of `gpuApis`.
 */
export function setFeatureFilters(params: URLSearchParams, { features, excludeFeatures, vr, dualScreen, gpuApis, localPlayers, onlinePlayers, mpModes }: Pick<AppQuery, AskedOnly>) {
  for (const [name, picked] of [["features", features], ["excludeFeatures", excludeFeatures]] as const)
    if (picked?.length) params.set(name, FEATURES.filter((f) => picked.includes(f)).join(","));
  if (vr) params.set("vr", vr);
  if (dualScreen) params.set("dualScreen", dualScreen);
  setListFilter(params, "gpuApis", GPU_APIS.filter((api) => gpuApis?.includes(api)));
  if (localPlayers) params.set("localPlayers", String(localPlayers));
  if (onlinePlayers) params.set("onlinePlayers", String(onlinePlayers));
  setListFilter(params, "mpModes", MP_MODES.filter((mode) => mpModes?.includes(mode)));
}

/** The catalog's tabs. */
export const CATEGORIES = ["all", "games", "emulators", "tools"] as const;
export type Category = (typeof CATEGORIES)[number];
/** What Games is narrowed to, any of them: kinds of port, and the games that aren't ports of another. */
export const SUBTYPES = [...PORT_KINDS, "original"] as const;
export type Subtype = (typeof SUBTYPES)[number];
type TypeFilters = Pick<AppQuery, "kinds" | "projectTypes">;
const CATEGORY_TYPES: Record<Category, ProjectType[] | undefined> = { all: undefined, games: ["port", "game"], emulators: ["emulator"], tools: ["tool"] };
const NO_SUBTYPES: readonly Subtype[] = [];

/**
 * The filters with this tab picked, and in Games any of its subtypes: none, or all four, is every game. The site adds
 * project types and kinds of port together, so originals go beside the kinds as "game", but never "port", which would
 * list every port. In one order, so the same picks are the same question. Emulators and tools have no genre to pick,
 * so theirs goes too.
 */
export function withCategory<F extends TypeFilters & Pick<AppQuery, "genres">>(filters: F, category: Category, subtypes = NO_SUBTYPES): F {
  const typed = { ...filters, projectTypes: CATEGORY_TYPES[category], kinds: undefined };
  if (category === "emulators" || category === "tools") return { ...typed, genres: undefined };
  const picked = SUBTYPES.filter((s) => subtypes.includes(s));
  if (category !== "games" || !picked.length || picked.length === SUBTYPES.length) return typed;
  const kinds = PORT_KINDS.filter((kind) => picked.includes(kind));
  return { ...typed, projectTypes: picked.includes("original") ? ["game"] : undefined, kinds: kinds.length ? kinds : undefined };
}
/**
 * The tab the filters are on, and the subtypes picked in Games (none is all of them), or undefined for a mix no tab has
 * (ports and tools, say, as an account can have saved).
 */
export function categoryOf({ kinds, projectTypes }: TypeFilters): { category: Category; subtypes: readonly Subtype[] } | undefined {
  const original = sameSet(projectTypes, ["game"]);
  if (original || (kinds?.length && !projectTypes?.length)) {
    const picked = SUBTYPES.filter((s) => (s === "original" ? original : kinds?.includes(s)));
    return { category: "games", subtypes: picked.length === SUBTYPES.length ? NO_SUBTYPES : picked };
  }
  const category = kinds?.length ? undefined : CATEGORIES.find((c) => sameSet(projectTypes, CATEGORY_TYPES[c]));
  return category && { category, subtypes: NO_SUBTYPES };
}
/** Whether the list is of games: it can be grouped by them, and has genres. Emulators and tools are for no one game, and a mix has some of them. */
export const groupsByGame = (filters: TypeFilters) => ["all", "games"].includes(categoryOf(filters)?.category ?? "");

const KIND_TAGS: Record<PortKind, readonly string[]> = {
  recomp: ["recomp", "recompilation"],
  sourcePort: ["decomp", "decompilation"],
  recreation: ["recreation"],
};
/** A port's kind by the site's own rule (convex/portKinds.ts portKind); undefined for tools, emulators and standalone games. */
export function portKind(app: Pick<Entry, "projectType" | "projectName" | "tags">): PortKind | undefined {
  if (app.projectType !== "port") return undefined;
  const tags = app.tags.map((t) => t.toLowerCase());
  const tagged = PORT_KINDS.find((kind) => KIND_TAGS[kind].some((t) => tags.includes(t)));
  if (tagged) return tagged;
  if (tags.some((t) => t.trim().replace(/[-_\s]+/g, " ") === "source port")) return "sourcePort";
  return /recomp/i.test(app.projectName) ? "recomp" : "recreation";
}

/**
 * The system and processor pairs these release files run on, such as "linux:arm64", by the site's rule
 * (convex/architectures.ts): a universal file runs on x64 and ARM64, and one whose system or processor isn't known
 * counts for none.
 */
export function targetsOf(files: readonly { os: Os; architecture: Architecture }[]): Set<string> {
  const targets = new Set<string>();
  for (const { os, architecture } of files) {
    if (os === "unknown" || architecture === "unknown") continue;
    for (const arch of architecture === "universal" ? ["x64", "arm64"] : [architecture]) targets.add(`${os}:${arch}`);
  }
  return targets;
}
/** Whether any of `targets` is one of these processors on one of these platforms (none picked is any). */
export const runsOnTarget = (targets: ReadonlySet<string>, platforms: readonly string[] | undefined, archs: readonly Arch[]) =>
  [...targets].some((target) => {
    const [os, arch] = target.split(":") as [Os, Arch];
    return archs.includes(arch) && (!platforms?.length || platforms.includes(os));
  });

/**
 * The single verdict on an app's card (`Score`), as quiverlauncher.com's `ratingVerdict` (convex/verdicts.ts) has it:
 * what most reports said, and on a tie the more careful tier wins (`broken` > `major` > `minor` > `runs`).
 */
export function ratingVerdict(e: { recommended: number; reportIssues: number; reportMinor?: number; reportBroken: number }): Verdict {
  const runs = e.recommended;
  const minor = e.reportMinor ?? 0;
  const major = Math.max(0, e.reportIssues - minor);
  const broken = e.reportBroken;
  if (runs + e.reportIssues + broken === 0) return "unrated";
  const max = Math.max(runs, minor, major, broken);
  if (broken === max) return "broken";
  if (major === max) return "major";
  if (minor === max) return "minor";
  return "runs";
}

/** What an app is filtered by besides what its entry says. */
export type FilterFacts = {
  /** Each console's maker, for "maker:Nintendo". */
  makers?: Record<string, string>;
  /** The system and processor pairs its files run on (targetsOf). An entry doesn't say, so without them no processor matches. */
  targets?: ReadonlySet<string>;
};

/**
 * Whether an app passes the catalog's filters, by the site's rules (convex/catalogSearch.ts passesFilters). With a filter
 * on what an entry doesn't say (asksSite) none does, as there's no telling.
 */
export function matchesFilters(entry: Entry, f: CatalogFilters, { makers = {}, targets }: FilterFacts = {}): boolean {
  const onSystem = (want: string) =>
    want.startsWith("maker:") ? Boolean(entry.consoles?.some((id) => makers[id] === want.slice(6))) : Boolean(entry.consoles?.includes(want));
  const kind = f.kinds?.length ? portKind(entry) : undefined;
  return (
    !asksSite(f) &&
    (f.archs?.length
      ? runsOnTarget(targets ?? new Set(), f.platforms, f.archs)
      : !f.platforms?.length || f.platforms.some((os) => entry.supportedOS.includes(os))) &&
    ((!f.projectTypes?.length && !f.kinds?.length) || Boolean(f.projectTypes?.includes(entry.projectType)) || Boolean(kind && f.kinds?.includes(kind))) &&
    (!f.consoles?.length || f.consoles.some(onSystem)) &&
    (f.ai === "no-ai" ? !entry.aiLevel || entry.aiLevel === "none" : f.ai !== "no-generated" || entry.aiLevel !== "generated") &&
    (!f.setup || Boolean(entry.launcher?.setupFiles?.length)) &&
    (!f.verdicts?.length || f.verdicts.includes(ratingVerdict(entry))) &&
    (!f.formats?.length || Boolean(entry.releaseFormats?.some((x) => f.formats!.includes(x)))) &&
    (!f.genres?.length || canonicalGenres(entry.genres).some((g: Genre) => f.genres!.includes(g))) &&
    (!f.developer || entry.developer?.key === f.developer)
  );
}

const sameSet = (a: unknown, b: unknown) => {
  const list = (v: unknown) => (Array.isArray(v) ? [...v].sort() : v === undefined ? [] : [v]);
  return JSON.stringify(list(a)) === JSON.stringify(list(b));
};

/** What project types and kinds of port let through together, a port as each of its kinds: so Recomps is part of Games. */
const typesIn = ({ projectTypes, kinds }: TypeFilters) =>
  new Set<string>([...(projectTypes?.length || kinds?.length ? (projectTypes ?? []) : PROJECT_TYPES), ...(kinds ?? [])].flatMap((type) => (type === "port" ? PORT_KINDS : [type])));

/**
 * Whether the list for `to` can be made from the whole list for `from` without asking the site: every filter is as it
 * was, or is a new one on something all of `entries` say, or a type within the ones it had. Never for a processor or a feature, which an entry doesn't say, nor for a
 * fact some entry lacks (an older site's, say): those are asked for. `entries` must be all of `from`'s pages.
 */
export function narrowsWhole(from: CatalogFilters, to: CatalogFilters, entries: readonly Entry[]): boolean {
  const same = (key: keyof CatalogFilters) => sameSet(from[key], to[key]);
  const open = (key: keyof CatalogFilters) => sameSet(from[key], undefined);
  const said = (fact: keyof Entry) => entries.every((e) => e[fact] !== undefined);
  // A processor goes with its platform, and a kind with the project types: each two are one filter.
  if (!same("archs") || (to.archs?.length && !same("platforms"))) return false;
  if (!ASKED_ONLY.every(same)) return false;
  const [had, wanted] = [typesIn(from), typesIn(to)];
  return (
    (same("platforms") || open("platforms")) &&
    [...wanted].every((type) => had.has(type)) &&
    (same("consoles") || (open("consoles") && said("consoles"))) &&
    (same("genres") || (open("genres") && said("genres"))) &&
    (same("ai") || (open("ai") && said("aiLevel"))) &&
    (same("setup") || open("setup")) &&
    (same("verdicts") || open("verdicts")) &&
    (same("formats") || (open("formats") && said("releaseFormats"))) &&
    (same("developer") || (open("developer") && said("developer")))
  );
}

/**
 * Where "Top rated" puts an app: the lower bound of the 95% Wilson score interval of its share of good reports, as
 * the site works it out (convex/lib.ts ratingScore), and -1 for one nobody has rated.
 */
export function ratingScore(e: Pick<Entry, "recommended" | "reportIssues" | "reportMinor" | "reportBroken">): number {
  const minor = e.reportMinor ?? 0;
  const n = e.recommended + e.reportIssues + e.reportBroken;
  if (!n) return -1;
  const p = (e.recommended + 0.75 * minor + 0.5 * (e.reportIssues - minor)) / n;
  const z2 = 1.96 ** 2;
  return (p + z2 / (2 * n) - Math.sqrt(z2 * ((p * (1 - p)) / n + z2 / (4 * n * n)))) / (1 + z2 / n);
}

/** The orders an entry says enough for; its stars only the site has. */
export type EntrySort = Exclude<Sort, "stars">;
/** Two apps in the order the catalog lists them for `sort`, ties too (convex/catalogMerge.ts ORDERS). */
export function compareEntries(sort: EntrySort, a: Entry, b: Entry): number {
  const under = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);
  const newest = () => b.addedAt - a.addedAt || under(b.id, a.id);
  switch (sort) {
    case "added":
      return newest();
    case "updated":
      return (b.lastReleaseAt ?? 0) - (a.lastReleaseAt ?? 0) || under(b.id, a.id);
    case "rating":
      return ratingScore(b) - ratingScore(a) || newest();
    case "name":
      return under(a.projectName.toLowerCase(), b.projectName.toLowerCase()) || under(a.id, b.id);
  }
}
