/**
 * Discover: catalog games and library games not yet installed, with the consoles
 * above them and Filter & sort before those: the catalog's order, the library (not in
 * it / in it / both), makers, and home consoles or handhelds, in a list X opens from
 * anywhere here. Up from the
 * grid's top row goes to the consoles; LB / RB step through them from anywhere, the
 * console's name flashing up as they do. A gets a game: adds it to the library and
 * downloads it in one press. Pages load as focus nears the end.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ChevronDown, Search } from "lucide-react";
import { ARCHS, CATEGORIES, GENRES, SUBTYPES, asksSite, categoryOf, compareEntries, groupsByGame, matchesFilters, narrowsWhole, needsOffer, offeredOnly, onEntries, withCategory, type Arch, type CatalogFilters, type Category, type Genre, type SearchSort, type Sort, type Subtype } from "@quiverlauncher/api";
import { ARCH_LABELS, CATEGORY_LABELS, activeFilters, moreFilterGroups, pressed, typeName, type FilterGroup } from "@quiverlauncher/ui/catalog-filters";
import { OS_NAMES } from "@quiverlauncher/ui";
import { GENRE_LABELS } from "@quiverlauncher/ui/game";
import { useLauncher } from "../../store";
import { useAccount } from "../../account";
import { savedNarrowing, savedSort } from "../../catalog-defaults";
import { useGameYears } from "../../game-years";
import { msg, t } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { i18n } from "@quiverlauncher/i18n";
import { CONSOLE_FORMS, consolesMatching, type ConsoleForm } from "../../console-forms";
import { useTv, useInputHandler } from "../context";
import { inLibraryView, isInstalled, type TvApp } from "../bridge";
import type { InputAction } from "../input/actions";
import { LAYER } from "../input/router";
import { GameHeader } from "./GameHeader";
import { revealInRow } from "./glide";
import { Glyph } from "./Glyph";
import { GridTab, type Back } from "./GridTab";
import { useScrub } from "./scrub";
import { usesX } from "./tileActions";
import { RowList, useRows, type Row } from "./Settings";
import { morePages, noPages, systemQuestions, type CatalogPages } from "./catalog-pages";
import { useAppTargets } from "../../app-targets";
import { FRESH_FOR } from "../../browse-memory";
import { discoverApps, matchesSearch, sortApps, type LibraryFilter } from "./lists";
import { TV_DROPDOWN } from "./TvPrimitives";

/** What an app can do: its graphics, Easy setup, its features, VR and a second screen, and its players, as Browse's More filters has them. */
type Able = Pick<CatalogFilters, "setup" | "features" | "excludeFeatures" | "vr" | "dualScreen" | "gpuApis" | "localPlayers" | "onlinePlayers" | "mpModes">;
/** Those of Browse's groups, each a list of its own. */
const ABLE_GROUPS = ["graphics", "features", "screens", "players"];
type TypePick = { category: Category; subtypes?: readonly Subtype[] };
/** Every type to pick, in Browse's order: Games' subtypes under it, any of them together. */
const TYPES = CATEGORIES.flatMap((category): { category: Category; subtype?: Subtype }[] => [{ category }, ...(category === "games" ? SUBTYPES.map((subtype) => ({ category, subtype })) : [])]);

/** Kept by the shell: Discover comes back as it was left. */
export type DiscoverState = {
  filter: LibraryFilter;
  /** The order without a search: the catalog's, or by release date (here). */
  sort: BrowseSort;
  /** Whether the player picked it; until then it's the account's saved one (catalog-defaults.ts). */
  sortPicked: boolean;
  /** The search's own order, by how well games match till another's picked. The shell puts it back as the search is cleared. */
  searchSort: Sort | SearchSort;
  /** The makers (the catalog's brands) and kinds the consoles are narrowed to; none is any. */
  makers: string[];
  forms: ConsoleForm[];
  /** Canonical genres narrowed to; empty is any, and null the account's saved ones. */
  genres: Genre[] | null;
  /** The catalog's tab, as Browse has them, and Games' subtypes; null is the account's saved types. */
  type: TypePick | null;
  /** The processors narrowed to. */
  archs: Arch[];
  /** What the apps can do; null is the account's saved Easy setup, the only one of these it has. */
  able: Able | null;
  /** The developer whose apps these are, from a game's page. */
  developer: { key: string; name: string } | null;
  /** Clear all filters was pressed: the account's saved ones are off too, till TV mode is left. */
  cleared: boolean;
  consoleId: string | null;
  /** Catalog pages loaded, per question asked of the catalog: what they were asked for, and when the last one came. */
  pages: Map<string, CatalogPages & { filters: CatalogFilters; search: string; sort: Sort | SearchSort; at: number; loading: boolean; error: string | null }>;
};

export const newDiscoverState = (): DiscoverState => ({
  filter: "all", sort: "added", sortPicked: false, searchSort: "relevance", makers: [], forms: [], genres: null, type: null, archs: [], able: null, developer: null, cleared: false, consoleId: null, pages: new Map(),
});

/** The catalog's orders, and by release date, which Discover does itself (the catalog can't). */
type BrowseSort = Sort | "released" | "released-new";
/** Those, and a search's own. */
type DiscoverSort = BrowseSort | SearchSort;
/** By release date: only for the consoles picked, as every game of theirs is loaded to be ordered, and never for a search. */
const byRelease = (sort: DiscoverSort): sort is "released" | "released-new" => sort === "released" || sort === "released-new";

/** Discover with every filter off, the account's saved ones too. The order stays, but for one that needs a console. */
export const clearedDiscover = ({ sort, sortPicked, searchSort, pages }: DiscoverState): DiscoverState => ({
  ...newDiscoverState(), ...(byRelease(sort) ? {} : { sort, sortPicked }), searchSort, pages, cleared: true,
});

/** How long Discover waits for the next press before it asks the catalog: a player stepping along the consoles asks for the one they stop on. */
const STEP_PAUSE = 250;
/** How many things the summary can name before their names are cut off on a 1280 pixel screen, such as a Steam Deck's. */
const NAMED = 4;
/** And how many letters they can have together, each pill's own room counted as some: long ones, such as "4+ players, same device", leave room for fewer. */
const LETTERS = 74;
const PILL = 5;

const LIBRARY_FILTERS: { id: LibraryFilter; label: MessageDescriptor }[] = [
  // First, and where Discover starts: a game uninstalled and kept in the library is to be found here, as one never got is.
  { id: "all", label: msg({ message: "Not installed", comment: "Discover's filter: games not installed, whether in the library or not" }) },
  { id: "notInLibrary", label: msg({ message: "Not in library", comment: "Discover's filter: games not in the library yet" }) },
  { id: "inLibrary", label: msg({ message: "In library", comment: "Discover's filter: games in the library but not installed" }) },
];

const FORM_NAMES: Record<ConsoleForm, MessageDescriptor> = {
  home: msg({ message: "Home consoles", comment: "Discover's filter: consoles played on a TV, not handhelds" }),
  handheld: msg({ message: "Handhelds", comment: "Discover's filter: handheld consoles, such as the Game Boy or PSP" }),
};

/** The catalog's orders, as Browse has them; Discover starts with the newest, and a search with its own. */
const SORT_LABELS: Record<DiscoverSort, MessageDescriptor> = {
  relevance: msg`Most relevant`,
  added: msg`Recently added`,
  updated: msg`Recently updated`,
  rating: msg`Top rated`,
  stars: msg`Most starred`,
  name: msg`Name A–Z`,
  released: msg({ message: "Release date, oldest first", comment: "Library sort: by the year the game an app plays first came out (not the app's own release)" }),
  "released-new": msg({ message: "Release date, newest first", comment: "Library sort: by the year the game an app plays first came out (not the app's own release)" }),
};
const BROWSE_SORTS: readonly DiscoverSort[] = ["added", "updated", "rating", "stars", "name", "released", "released-new"];
/** As on the site. Not by release date: one letter can find most of the catalog, and each game's year is a request. */
const SEARCH_SORTS: readonly DiscoverSort[] = ["relevance", "rating", "stars", "updated", "added", "name"];

const makerName = (brand: string) => (brand === "OtherPlatforms" ? t`Other platforms` : brand);

/** Discover's hint for going back down from the consoles to the games. */
const games = () => t({ message: "Games", comment: "Controller hint on Discover's filters: back down to the games" });
/** And for the shoulder buttons, which step through the consoles there. */
const consolesHint = () => t({ message: "Consoles", comment: "Controller hint on Discover: the shoulder buttons go to the next or previous console" });
/** Filter's name, on its button and as X's hint. */
const filterName = () => t({ message: "Filter/Sort", comment: "Discover's button and X's hint: the order of the games, and narrowing them to the library or not, makers, home consoles or handhelds" });

type Props = {
  state: DiscoverState;
  memory: Map<string, string>;
  active?: boolean;
  onTopEdge?: () => void;
  onPointerFocus?: () => void;
  focused: TvApp | null;
  onFocus: (app: TvApp | null) => void;
  onGlobal: (action: InputAction, repeat?: boolean, app?: TvApp | null) => boolean;
  back?: Back;
  onDetails: (app: TvApp) => void;
  onDownloads: () => void;
  consoleName: (app: TvApp) => string;
  /** A game was got here (the shell may go to it in the library). */
  onGot: (app: TvApp) => void;
  /** The search (the catalog is searched for it, once typing pauses). */
  search: string;
};

/**
 * Filter's list: the library (one of three, left / right), then makers and home consoles or handhelds, each ticked or
 * not with A, any number of them; Category, Genre, Architecture, Graphics, Features, VR and dual screen, and Players open lists of their own, which B comes back from, and B
 * here closes it.
 */
function FilterRows({ rows, onBack, hint }: { rows: Row[]; onBack: () => void; hint: string }) {
  const list = useRows(rows, onBack, LAYER.overlay, true, hint);
  return <RowList rows={rows} {...list} />;
}

/** `value` once it has stayed the same for `ms`. */
function useSettled(value: string, ms: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

function ConsoleFilter({
  filter,
  setFilter,
  sorts,
  sort,
  setSort,
  makers,
  picked,
  forms,
  genres,
  typed,
  setType,
  archs,
  offeredArchs,
  toggleArch,
  clearArchs,
  able,
  offersStars,
  developer,
  clearDeveloper,
  toggleMaker,
  toggleForm,
  toggleGenre,
  clearGenres,
  clear,
  clearAll,
  onClose,
  left,
}: {
  filter: LibraryFilter;
  setFilter: (filter: LibraryFilter) => void;
  /** The orders to pick from: a search has one more. */
  sorts: readonly DiscoverSort[];
  sort: DiscoverSort;
  setSort: (sort: DiscoverSort) => void;
  makers: string[];
  picked: string[];
  forms: ConsoleForm[];
  genres: readonly Genre[];
  /** The filters on, for the types they're of. */
  typed: CatalogFilters;
  setType: (type: TypePick) => void;
  archs: readonly Arch[];
  /** The processors the catalog can filter by; none leaves Architecture out. */
  offeredArchs: readonly Arch[];
  toggleArch: (arch: Arch) => void;
  clearArchs: () => void;
  /** Browse's groups of what an app can do, each a list of its own. */
  able: readonly FilterGroup[];
  /** Whether the catalog can be ordered by stars. */
  offersStars: boolean;
  developer: string | undefined;
  clearDeveloper: () => void;
  toggleMaker: (brand: string) => void;
  toggleForm: (form: ConsoleForm) => void;
  toggleGenre: (genre: Genre) => void;
  clearGenres: () => void;
  clear: () => void;
  /** Takes every filter off, the account's saved ones too; unset with none on. */
  clearAll?: () => void;
  onClose: () => void;
  left: number;
}) {
  const [picking, setPicking] = useState<string | null>(null);
  const tick = (on: boolean) => (on ? "✓" : "");
  const genreSummary = genres.length ? genres.map((g) => i18n._(GENRE_LABELS[g])).join(", ") : t`Any genre`;
  const categoryName = t({ message: "Category", comment: "Names the catalog's tabs: All, Games, Emulators, Tools" });
  const on = categoryOf(typed);
  const typeRow = ({ category, subtype }: (typeof TYPES)[number]): Row => {
    const picked = on?.subtypes ?? [];
    const ticked = subtype ? picked.includes(subtype) : on?.category === category && !picked.length;
    return {
      kind: "action",
      label: typeName(withCategory({}, category, subtype && [subtype])) ?? i18n._(CATEGORY_LABELS.all),
      value: tick(ticked),
      run: () => setType({ category, subtypes: subtype && SUBTYPES.filter((s) => (s === subtype ? !ticked : picked.includes(s))) }),
    };
  };
  const archName = t({ message: "Architecture", comment: "Discover's Filter: the processors an app has downloads for" });
  const anyArch = t({ message: "Any architecture", comment: "Discover's Filter: no processor picked" });
  // Only those there's a row for: one can go while it's open, once the site says it no longer offers any of it.
  const lists: Partial<Record<string, { title: string; about?: string; rows: Row[] }>> = {
    ...Object.fromEntries(
      able.map((group) => [
        group.id,
        {
          title: group.label,
          about: group.hint,
          rows: group.options.map(({ value, label: short, name = short }): Row => ({
            kind: "action",
            label: name,
            value: tick(group.picked.includes(value)),
            run: () => group.onChange(pressed(group, value)),
          })),
        },
      ]),
    ),
    // Emulators and tools have none. One saved on the account beside them is in the summary, and Clear all filters takes it off.
    genres: groupsByGame(typed) ? {
      title: t`Genre`,
      rows: [
        { kind: "action", label: t`Any genre`, value: tick(!genres.length), run: clearGenres },
        ...GENRES.map((g): Row => ({ kind: "action", label: i18n._(GENRE_LABELS[g]), value: tick(genres.includes(g)), run: () => toggleGenre(g) })),
      ],
    } : undefined,
    type: {
      title: categoryName,
      // None ticked for a mix of types no tab has, as an account can have saved: picking one takes its place.
      rows: TYPES.map(typeRow),
    },
    archs: offeredArchs.length || archs.length ? {
      title: archName,
      rows: [
        { kind: "action", label: anyArch, value: tick(!archs.length), run: clearArchs },
        ...offeredArchs.map((a): Row => ({ kind: "action", label: i18n._(ARCH_LABELS[a]), value: tick(archs.includes(a)), run: () => toggleArch(a) })),
      ],
    } : undefined,
  };
  const open = picking ? lists[picking] : undefined;
  // Back on Filter's own list, as B goes, and there to stay should the site offer it again.
  if (picking && !open) setPicking(null);
  const rows: Row[] = open
    ? open.rows
    : [
        {
          kind: "choice",
          label: t({ message: "Sort", comment: "Label of the library's sort order" }),
          options: sorts.filter((s) => s !== "stars" || offersStars || sort === "stars").map((s) => ({ value: s, label: i18n._(SORT_LABELS[s]) })),
          value: sort,
          set: (value) => setSort(value as DiscoverSort),
        },
        {
          kind: "choice",
          label: t({ message: "Games", comment: "Discover's Filter: whether it shows games in the library, games not in it, or both" }),
          options: LIBRARY_FILTERS.map((f) => ({ value: f.id, label: i18n._(f.label) })),
          value: filter,
          set: (value) => setFilter(value as LibraryFilter),
        },
        { kind: "action", label: categoryName, value: typeName(typed) ?? i18n._(CATEGORY_LABELS.all), run: () => setPicking("type") },
        { kind: "action", label: t({ message: "Every console", comment: "Discover's Filter: no maker or kind picked" }), value: tick(!picked.length && !forms.length), run: clear },
        ...makers.map((brand): Row => ({ kind: "action", label: makerName(brand), value: tick(picked.includes(brand)), run: () => toggleMaker(brand) })),
        ...CONSOLE_FORMS.map((f): Row => ({ kind: "action", label: i18n._(FORM_NAMES[f]), value: tick(forms.includes(f)), run: () => toggleForm(f) })),
        ...(lists.genres ? [{ kind: "action", label: t({ message: "Genre", comment: "Discover's Filter: pick one or more game genres" }), value: genreSummary, run: () => setPicking("genres") } satisfies Row] : []),
        ...(lists.archs
          ? [{ kind: "action", label: archName, value: archs.length ? archs.map((a) => i18n._(ARCH_LABELS[a])).join(", ") : anyArch, run: () => setPicking("archs") } satisfies Row]
          : []),
        ...able.map(({ id, label, options, picked }): Row => {
          const names = options.flatMap((o) => (picked.includes(o.value) ? [o.name ?? o.label] : []));
          return { kind: "action", label, value: names.join(", ") || t({ message: "Any", comment: "Discover's Filter: nothing picked under Graphics, Features, VR and dual screen, or Players" }), run: () => setPicking(id) };
        }),
        ...(developer ? [{ kind: "action", label: t`Only by ${developer}`, value: tick(true), run: clearDeveloper } satisfies Row] : []),
        ...(clearAll ? [{ kind: "action", label: t`Clear all filters`, run: clearAll } satisfies Row] : []),
      ];
  const backAction = open ? () => setPicking(null) : onClose;
  const hint = t({ message: "Pick", comment: "Controller hint in Discover's Filter list: ticks or unticks the focused filter" });
  return (
    <>
      <div className="fixed inset-0 z-19" onClick={onClose} aria-hidden="true" />
      <div className={`${TV_DROPDOWN} top-[calc(var(--u)*50)] max-h-[70vh] overflow-y-auto`} role="dialog" aria-label={open ? open.title : filterName()} style={{ left }}>
        {open?.about && <p className="m-0 w-0 min-w-full px-4 pt-1.5 pb-2.5 text-[calc(var(--u)*12.5)] leading-snug text-muted">{open.about}</p>}
        <FilterRows key={open ? picking : "main"} rows={rows} onBack={backAction} hint={hint} />
      </div>
    </>
  );
}

export function Discover({ state, memory, active = true, onTopEdge, onPointerFocus, focused, onFocus, onGlobal, back, onDetails, onDownloads, consoleName, onGot, search: typing }: Props) {
  const { bridge, consoles, tap, touch, router } = useTv();
  const { client, config, settings: launcherSettings, consoles: catalogConsoles, catalogOffers, offersConfirmed, confirmOffers } = useLauncher();
  // Apps the player hid from Browse (browse-hidden.ts) stay out of Discover too.
  const hiddenIds = useMemo(() => new Set((launcherSettings.browseHidden ?? []).map((h) => h.id)), [launcherSettings.browseHidden]);
  const [filter, setFilter] = useState(state.filter);
  // The account's saved catalog filters (as Browse has them): what they narrow to always, their order until one's picked.
  const saved = useAccount().user?.catalogDefaults;
  const [cleared, setCleared] = useState(state.cleared);
  const narrowing = useMemo(() => (cleared ? {} : savedNarrowing(saved)), [cleared, JSON.stringify(saved)]); // eslint-disable-line react-hooks/exhaustive-deps
  const usual: BrowseSort = savedSort(saved) ?? "added";
  const [picked, setPicked] = useState<BrowseSort | null>(state.sortPicked ? state.sort : null);
  // What's picked, less what the site has said it no longer offers, as Browse has it: never a list named for a filter
  // the site would ignore.
  const offered = useCallback(<F extends Parameters<typeof needsOffer>[0]>(f: F) => (offersConfirmed ? offeredOnly(f, catalogOffers) : f), [offersConfirmed, catalogOffers]);
  // The catalog is asked once typing pauses, not at every letter; spaces alone are no search. Its order waits with it,
  // so a search cleared goes back to Discover's own in one step.
  const typed = typing.trim();
  const [search, setSearch] = useState(typed);
  const [searchSort, setSearchSort] = useState(state.searchSort);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed);
      setSearchSort(state.searchSort);
    }, 350);
    return () => clearTimeout(timer);
  }, [typed, state]);
  /** The order in use, a search's or Discover's own. */
  const sort: DiscoverSort = search ? (offered({ sort: searchSort }).sort ?? "relevance") : (offered({ sort: picked ?? usual }).sort ?? usual);
  const [makers, setMakers] = useState(state.makers);
  const [forms, setForms] = useState(state.forms);
  const [genres, setGenres] = useState(state.genres);
  const [type, setType] = useState(state.type);
  const [pickedArchs, setArchs] = useState(state.archs);
  const archs = useMemo(() => offered({ archs: pickedArchs }).archs ?? [], [offered, pickedArchs]);
  const [pickedAble, setAble] = useState(state.able);
  const able = useMemo(() => pickedAble && offered(pickedAble), [offered, pickedAble]);
  const [developer, setDeveloper] = useState(state.developer);
  const [consoleId, setConsoleId] = useState(state.consoleId);
  const [zone, setZone] = useState<"consoles" | "grid">("grid");
  /**
   * A press that moves between the grid and the consoles' row draws at once: the next press can come before React's own
   * render, and went to what had them before (Up then Left went to the last game, not Filter/Sort).
   */
  const moveZone = (to: "consoles" | "grid") => flushSync(() => setZone(to));
  const [focusFilter, showFocusFilter] = useState(false);
  const focusFilterRef = useRef(false);
  const setFocusFilter = (on: boolean) => {
    focusFilterRef.current = on;
    showFocusFilter(on);
  };
  const [choosing, setChoosing] = useState(false);
  const [, setLoaded] = useState(0);
  /** Games got during this visit: they stay put, ticked once installed, until Discover is left. */
  const [kept, setKept] = useState<ReadonlySet<string>>(() => new Set());
  /** Of those, the ones that were in the library already: they stay among its games (lists.ts discoverApps). */
  const [keptMine, setKeptMine] = useState<ReadonlySet<string>>(() => new Set());
  const known = useMemo(() => [...consoles.ids()].map((id) => consoles.get(id)).filter((c) => !c.special).sort(consoles.compare), [consoles]);
  const brands = useMemo(() => [...new Set(known.map((c) => c.brand))], [known]);
  const shown = useMemo(() => consolesMatching(known, makers, forms), [known, makers, forms]);
  const narrowed = makers.length > 0 || forms.length > 0;
  /** The consoles the games are for: the one chosen, or those the filter leaves; null is any. */
  const onConsoles = useMemo(() => (consoleId ? new Set([consoleId]) : narrowed ? new Set(shown.map((c) => c.id)) : null), [consoleId, narrowed, shown]);
  /** The genres on: those picked here, or the account's saved ones. */
  const onGenres = useMemo(() => genres ?? narrowing.genres ?? [], [genres, narrowing]);
  /** Every filter but the consoles': the account's saved ones, with what's picked here over them. */
  const filters = useMemo(
    (): CatalogFilters => ({
      ...(type ? withCategory(narrowing, type.category, type.subtypes) : narrowing),
      genres: onGenres.length ? [...onGenres] : undefined,
      archs: archs.length ? archs : undefined,
      ...able,
      developer: developer?.key,
    }),
    [narrowing, type, onGenres, archs, able, developer],
  );
  /** The same with the consoles: what the catalog's list is of. */
  const query = useMemo((): CatalogFilters => ({ ...filters, ...(onConsoles ? { consoles: [...onConsoles] } : {}) }), [filters, onConsoles]);
  /** No console is of those makers and kinds (an Xbox handheld): nothing to ask for. */
  const none = onConsoles !== null && onConsoles.size === 0;
  /**
   * By release date: every game of the consoles picked is loaded and ordered here, as the catalog can't; not for the
   * whole catalog, which would mean looking up the year of every game in it.
   */
  const byYear = byRelease(sort);
  const asked: Sort | SearchSort = byRelease(sort) ? "name" : sort;
  const key = JSON.stringify([query, search, asked]);
  // Each a question of its own, where there are more consoles than the catalog takes at once (catalog-pages.ts).
  const questions = useMemo(() => (query.consoles ? systemQuestions(query.consoles, catalogConsoles) : [undefined]), [query, catalogConsoles]);
  /** By stars, more consoles than the catalog takes at once can't be put in one order here, as no app says its stars. */
  const tooMany = asked === "stars" && questions.length > 1;
  /** By stars only the catalog can list, so the library alone isn't in that order. */
  const byStars = asked === "stars";
  /** The orders only the catalog can put games in, as an app's entry doesn't say what they go by. */
  const theirs = asked === "stars" || asked === "relevance";
  const pickConsole = (byYear && onConsoles === null) || tooMany;
  if (!state.pages.has(key)) {
    if (state.pages.size >= 24) {
      const oldest = state.pages.keys().next().value;
      if (oldest !== undefined) state.pages.delete(oldest);
    }
    // A whole list that came a moment ago, and says all these filters take, has this one's games: nothing to ask for.
    const makerOf = Object.fromEntries(catalogConsoles.map((c) => [c.id, c.brand]));
    const whole = none ? undefined : [...state.pages.values()].find((p) => p.done && p.search === search && Date.now() - p.at < FRESH_FOR && (!theirs || p.sort === asked) && narrowsWhole(p.filters, query, p.entries));
    const entries = whole?.entries.filter((e) => matchesFilters(e, onEntries(query), { makers: makerOf }));
    if (entries && whole?.sort !== asked && asked !== "stars" && asked !== "relevance") entries.sort((a, b) => compareEntries(asked, a, b));
    state.pages.set(key, { ...noPages(questions.length), ...(entries ? { entries, done: true } : {}), filters: query, search, sort: asked, at: whole?.at ?? 0, loading: false, error: null });
  }
  const page = state.pages.get(key)!;
  // The order too: by release date asks for the same list as another, but for all of it.
  const listKey = `${key}:${sort}`;
  const settledKey = useSettled(listKey, STEP_PAUSE);

  const loadMore = useCallback(() => {
    const p = state.pages.get(key);
    if (!p || p.loading || p.done || none || pickConsole) return;
    p.loading = true;
    // Limit 24 matches packages/api's static R2 CDN shelf snapshot (v1/shelves/os-{os}-24.json) on initial loads.
    // Each answer goes to the question it's of (`p`), so a slow one never lands in another's list.
    let refused = false;
    const more = () =>
      morePages(
        p,
        (question, cursor) => {
          const systems = questions[question];
          return bridge.discover({ ...query, ...(systems ? { consoles: systems } : {}), ...(search ? { search } : {}), sort: asked, cursor, limit: 24 });
        },
        // By stars there's only one question (tooMany), in the order it came; a search's several take turns.
        asked === "stars" || asked === "relevance" ? null : asked,
      );
    // By a filter or an order only some sites take: once the site has said it does. One it doesn't goes from `query`
    // with that answer, so this list isn't asked for.
    const asking = { ...query, sort: asked };
    (needsOffer(asking) ? confirmOffers().then((offers) => void (refused = offeredOnly(asking, offers) !== asking)) : Promise.resolve())
      .then(() => (refused ? {} : more()))
      .then((next) => void Object.assign(p, next, { error: null, at: Date.now() }))
      .catch((e) => void (p.error = e instanceof Error ? e.message : String(e)))
      .finally(() => {
        p.loading = false;
        setLoaded((n) => n + 1);
      });
  }, [bridge, query, questions, none, pickConsole, search, asked, key, state.pages, confirmOffers]);

  // A new list's first page, once the player has stopped on it.
  const settled = settledKey === listKey;
  useEffect(() => {
    if (settled && filter !== "inLibrary" && !page.entries.length) loadMore();
  }, [settled, filter, key, page.entries.length, loadMore]);

  // The library's own games by the same filters. What a game's files are for isn't in its entry (app-targets.ts).
  const waiting = useMemo(() => bridge.apps.filter((a) => !inLibraryView(a) && a.slug).map((a) => a.entry), [bridge.apps]);
  const files = useAppTargets(client, waiting, archs.length > 0);
  // Nor what it can do, which nothing here says: then it's one of those the catalog lists.
  const untold = asksSite(filters);
  const told = useMemo(() => (untold ? new Set(page.entries.map((e) => e.id)) : null), [untold, page.entries]);
  const matches = useCallback(
    (a: TvApp) =>
      (!told || (filter !== "inLibrary" && told.has(a.id))) &&
      (!onConsoles || (a.basedOn !== undefined && onConsoles.has(a.basedOn)) || a.consoles.some((c) => onConsoles.has(c))) &&
      matchesFilters(a.entry, { ...(told ? onEntries(filters) : filters), platforms: filters.archs ? [config.os] : undefined }, { targets: files.targets[a.id] }),
    [onConsoles, filters, config.os, files.targets, told, filter],
  );

  /** Where the library's games go: in the order picked for a search, else ahead of the catalog's, but for one only it knows. */
  const order = byStars ? "catalog" : search && asked !== "relevance" ? asked : "library";
  // A game hidden from Browse that's in the library is still one of its own: where it's among the catalog's, so is its place.
  const catalog = useMemo(() => {
    const own = new Set(order !== "library" ? bridge.apps.map((a) => a.id) : []);
    return page.entries.filter((e) => !hiddenIds.has(e.id) || own.has(e.id)).map((e) => bridge.view(e));
  }, [page.entries, bridge, hiddenIds, order]);
  // No more pages to wait for: they're all in, or the catalog can't be reached, and the library's games are still here.
  const whole = page.done || Boolean(page.error);
  // Memoized: the grid reports the focused app up on every change of identity, so a new copy each render would loop.
  const listed = useMemo(
    () =>
      discoverApps(bridge.apps.filter((a) => matchesSearch(a, search)), catalog, filter, matches, kept, keptMine, { order, whole }).map((a) =>
        kept.has(a.id) && isInstalled(a) ? { ...a, fresh: true } : a,
      ),
    [bridge.apps, catalog, filter, matches, kept, keptMine, search, order, whole],
  );

  // Pages of games already in the library leave little to show: keep loading until there's a screenful. By release
  // date, until there's all of them.
  useEffect(() => {
    if (settled && filter !== "inLibrary" && (listed.length < 24 || byYear) && page.entries.length && !page.done && !page.loading && !page.error) loadMore();
  }, [settled, filter, listed.length, byYear, page.entries.length, page.done, page.loading, page.error, loadMore]);

  // Their years, once they're all there (game-years.ts), and then the order; until then, a moment's wait.
  const allThere = !byYear || pickConsole || filter === "inLibrary" || page.done;
  const years = useGameYears(client, listed.flatMap((a) => (a.entry.games[0]?.slug ? [a.entry.games[0].slug] : [])), byYear && !pickConsole && allThere);
  const sorting = byYear && !pickConsole && (!allThere || listed.some((a) => a.entry.games[0] && !(a.entry.games[0].slug in years)));
  const apps = useMemo(() => ((filter === "inLibrary" ? byStars : tooMany) ? [] : !byRelease(sort) ? listed : pickConsole || sorting ? [] : sortApps(listed, sort, years)), [tooMany, byStars, filter, byYear, pickConsole, sorting, listed, sort, years]);

  /** The filters on, by name: what's picked here and the account's saved ones. */
  const onNames = [
    ...brands.filter((b) => makers.includes(b)).map(makerName),
    ...CONSOLE_FORMS.filter((f) => forms.includes(f)).map((f) => i18n._(FORM_NAMES[f])),
    ...activeFilters(filters, { system: (id) => id, developer: developer?.name, platform: OS_NAMES[config.os] ?? config.os, tab: true }).map((f) => f.label),
  ];
  /**
   * What Filter/Sort has picked, at the top right: the order, the library's choice, then the filters. More than fit
   * leave out the order (but a search's) and the library's choice where nobody changed them, and then give the last filters as a number.
   */
  const orderName = i18n._(SORT_LABELS[sort]);
  const fromLibrary = i18n._(LIBRARY_FILTERS.find((f) => f.id === filter)!.label);
  const tight = onNames.length + 2 > NAMED;
  const first = [...(tight && !search && sort === "added" && usual === "added" ? [] : [orderName]), ...(tight && filter === "all" ? [] : [fromLibrary])];
  const naming = (count: number) => [...first, ...onNames.slice(0, count), ...(onNames.length > count ? [`+${onNames.length - count}`] : [])];
  let named = first.length + onNames.length > NAMED ? NAMED - first.length : onNames.length;
  while (named > 1 && naming(named).reduce((sum, name) => sum + name.length + PILL, 0) > LETTERS) named--;
  const picks = naming(named);
  const consoleChips = useMemo(() => [{ id: null, label: t`All consoles` }, ...shown.map((c) => ({ id: c.id as string | null, label: c.short }))], [shown]);
  /** Held LB / RB glides this preview highlight across console chips without intermediate grid reloads until released. */
  const { scrubbed: scrubConsoleId, scrubbing: scrubConsoleRef, scrubTo: setScrubConsole } = useScrub<string | null>(router, (id) => showConsole(id));
  const shownConsoleId = scrubConsoleId !== undefined ? scrubConsoleId : consoleId;
  const at = Math.max(0, consoleChips.findIndex((c) => c.id === shownConsoleId));

  const showConsole = useCallback(
    (id: string | null) => {
      setScrubConsole(undefined);
      setConsoleId((state.consoleId = id));
    },
    [setScrubConsole, state],
  );
  /**
   * Where the console the last press came to is, from the shell's state (or live scrub preview), which a press changes
   * at once: steps from the render's `at` lost every press that came before the screen had drawn the one before.
   */
  const now = () => {
    const id = scrubConsoleRef.current !== undefined ? scrubConsoleRef.current : state.consoleId;
    return Math.max(0, consoleChips.findIndex((c) => c.id === id));
  };
  /** LB / RB: step along Discover's consoles, stopping cleanly at All consoles and the last console (no wrap-around). */
  const shoulders = (action: InputAction, repeat = false) => {
    if (action !== "tabPrev" && action !== "tabNext") return false;
    setFocusFilter(false);
    const by = action === "tabPrev" ? -1 : 1;
    const nextIdx = Math.min(consoleChips.length - 1, Math.max(0, now() + by));
    const next = consoleChips[nextIdx];
    if (!next) return true;
    if (repeat) setScrubConsole(next.id);
    else showConsole(next.id);
    return true;
  };
  /** X: Filter's list, but on a game that uses X itself. */
  const filterKey = (action: InputAction, game?: TvApp | null) => {
    if (action !== "secondary" || usesX(game)) return false;
    setChoosing(true);
    return true;
  };
  const filterHint = { action: "secondary" as const, label: filterName() };
  const gridGlobal: Props["onGlobal"] = (action, repeat = false, app = focused) => shoulders(action, repeat) || filterKey(action, app) || onGlobal(action, repeat, app);
  /** New makers or kinds: the console shown stays only if it's still among those left. */
  const narrow = (nextMakers: string[], nextForms: ConsoleForm[]) => {
    setMakers((state.makers = nextMakers));
    setForms((state.forms = nextForms));
    if (consoleId && !consolesMatching(known, nextMakers, nextForms).some((c) => c.id === consoleId)) showConsole(null);
  };
  const clearAll = () => {
    Object.assign(state, clearedDiscover(state));
    setCleared(true);
    setPicked(state.sortPicked ? state.sort : null);
    setSearchSort(state.searchSort);
    setFilter(state.filter);
    setMakers(state.makers);
    setForms(state.forms);
    setGenres(state.genres);
    setType(state.type);
    setArchs(state.archs);
    setAble(state.able);
    setDeveloper(null);
    showConsole(null);
  };
  const toggled = <T,>(list: readonly T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  // The consoles' row: Filter/Sort sits to the left of All consoles so D-pad/stick/arrows reach every control.
  useInputHandler(
    {
      onAction(action, repeat) {
        if (shoulders(action, repeat) || filterKey(action) || onGlobal(action, repeat)) return;
        if (action === "up") onTopEdge?.();
        else if (action === "left") {
          if (focusFilterRef.current) return;
          const idx = now();
          if (idx === 0) setFocusFilter(true);
          else showConsole(consoleChips[idx - 1].id);
        } else if (action === "right") {
          if (focusFilterRef.current) setFocusFilter(false);
          else showConsole(consoleChips[Math.min(consoleChips.length - 1, now() + 1)].id);
        } else if (action === "accept") {
          if (focusFilterRef.current) setChoosing(true);
          else moveZone("grid");
        } else if (action === "down" || action === "back") {
          setFocusFilter(false);
          moveZone("grid");
        }
      },
      hints: () => [
        { action: "accept", label: focusFilter ? filterName() : games() },
        ...(focusFilter ? [] : [filterHint]),
        { action: "tabNext", label: consolesHint() },
      ],
    },
    undefined,
    active && zone === "consoles" && !choosing,
  );

  // Filter's list under its button, and the console shown in view.
  const filterButton = useRef<HTMLButtonElement>(null);
  const consoleRowRef = useRef<HTMLDivElement>(null);
  const [dropLeft, setDropLeft] = useState(0);
  useLayoutEffect(() => {
    if (choosing) setDropLeft(filterButton.current?.offsetLeft ?? 0);
  }, [choosing]);
  useEffect(() => {
    // The console the d-pad is on, else the one shown: never Filter, which is "chosen" too while a pick of its is on.
    // At Filter/Sort or the first chip (All consoles), scroll to the row's start so Filter/Sort is always in view.
    const row = consoleRowRef.current;
    if (!row) return;
    if (zone === "consoles" && focusFilter) {
      row.scrollLeft = 0;
      return;
    }
    const chip = row.querySelector(".tv-filter.focused") ?? row.querySelector(".tv-filter.chosen:not(.tv-filter-button)");
    if (chip && chip === row.querySelector(".tv-filter:not(.tv-filter-button)")) row.scrollLeft = 0;
    else revealInRow(row, chip);
  }, [zone, focusFilter, shownConsoleId, at]);

  const loading = (filter !== "inLibrary" && (page.loading || (!settled && !page.done && !none && !pickConsole)) && !page.entries.length) || files.waiting;
  /** What the grid shows: each its own place to come back to. */
  const view = `${filter}:${sort}:${JSON.stringify(query)}|${search}`;
  const emptyText = none
    ? { title: t`No consoles match this filter`, text: t`Change the filter, or choose Every console.` }
    : tooMany && filter !== "inLibrary"
      ? { title: t`Pick fewer consoles to sort by stars`, text: t`LB / RB go through the consoles; Filter/Sort narrows them to makers or kinds.` }
    : byYear && pickConsole
      ? { title: t`Pick a console to sort by release date`, text: t`LB / RB go through the consoles; Filter/Sort narrows them to makers or kinds.` }
      : sorting && !page.error
        ? { title: t`Sorting by release date…`, text: "" }
        : page.error && filter !== "inLibrary"
          ? { title: t`Couldn't reach the catalog`, text: page.error }
          : filter === "inLibrary" && untold
            ? { title: t`Games in your library can't be filtered by this yet`, text: t`Graphics, RetroAchievements, saves, Portable, VR, dual screen and players are only known for the whole catalog. Under Games, pick Not installed or Not in library.` }
          : filter === "inLibrary" && byStars
            ? { title: t`Games in your library can't be sorted by stars yet`, text: t`Stars are only known for the whole catalog. Under Games, pick Not installed or Not in library.` }
          : filter === "inLibrary"
            ? { title: t`Everything in your library is installed`, text: t`Games you add but haven't installed show here.` }
            : search && !loading
              ? { title: t`Nothing in the catalog matches “${search}”`, text: t`Search again, or B to clear the search.` }
              : { title: loading ? t`Loading the catalog…` : t`Nothing to find here`, text: loading ? "" : t`Try another console, or All.` };

  const filterChipBase =
    "tv-filter flex-none border font-[inherit] text-[calc(var(--u)*13)] font-semibold transition-[background-color,box-shadow] duration-140 [.tv-root.tv-pointer_&]:cursor-pointer";
  // Marked for what's picked here: the account's saved filters are the usual ones.
  const filterBtnChosen = narrowed || Boolean(genres?.length || (type && typeName(filters)) || archs.length || (able && activeFilters(able, { system: String }).length) || developer) || filter !== "all" || sort !== (search ? "relevance" : usual);
  const discoverGlyphBtn =
    "tv-discover-bumper inline-grid shrink-0 place-items-center border-0 bg-transparent p-0 text-inherit [.tv-root.tv-pointer_&]:cursor-pointer";

  return (
    <div className="tv-discover relative grid h-full grid-rows-[calc(var(--u)*50)_calc(var(--u)*52)_minmax(0,1fr)]">
      <div className="tv-discover-bar flex min-w-0 items-center gap-3 pr-12">
        <div
          ref={consoleRowRef}
          className={`tv-chip-row consoles flex h-full min-w-0 flex-[0_1_auto] items-center gap-2 overflow-hidden pr-3 pl-12 whitespace-nowrap [mask-image:linear-gradient(90deg,#000_0,#000_calc(100%-calc(var(--u)*18)),transparent)] [-webkit-mask-image:linear-gradient(90deg,#000_0,#000_calc(100%-calc(var(--u)*18)),transparent)] transition-opacity duration-160 ease-in-out${zone === "consoles" ? " active opacity-100" : " opacity-75"}`}
          role="toolbar"
          aria-label={t`Consoles`}
        >
          <button
            ref={filterButton}
            type="button"
            data-focused={active && zone === "consoles" && focusFilter ? "true" : undefined}
            className={`${filterChipBase} tv-filter-button mr-1.5 inline-flex items-center gap-1.5 rounded-[calc(var(--u)*10)] px-3.5 py-1.5 ${
              active && zone === "consoles" && focusFilter
                ? `${filterBtnChosen ? "chosen " : ""}focused border-transparent bg-white text-[#0b1018] shadow-[0_0_calc(var(--u)*16)_var(--tv-glow)]`
                : filterBtnChosen
                  ? "chosen border-transparent bg-accent-soft text-[#e0f2fe]"
                  : "border-white/11 bg-white/5 text-text-2"
            }`}
            aria-haspopup="dialog"
            onClick={() => setChoosing(true)}
          >
            <Glyph action="secondary" size={20} />
            {filterName()}
            <ChevronDown aria-hidden="true" className="tv-filter-caret -mr-1 size-3.5" />
          </button>
          {!touch && (
            <button
              type="button"
              className={`${discoverGlyphBtn} mr-0.5`}
              aria-label={t({ message: "Previous console", comment: "Discover console filter row: LB button that steps to the previous console" })}
              onClick={() => tap("tabPrev")}
            >
              <Glyph action="tabPrev" />
            </button>
          )}
          {consoleChips.map((c, i) => {
            const isChosen = c.id === shownConsoleId;
            const isFocused = active && zone === "consoles" && !focusFilter && i === at;
            return (
              <button
                key={c.id ?? "*"}
                type="button"
                data-scrubbing={scrubConsoleId !== undefined && c.id === scrubConsoleId ? "true" : undefined}
                className={`${filterChipBase} rounded-full px-3.5 py-1.5${isChosen ? " chosen" : ""}${
                  isFocused
                    ? " focused border-transparent bg-white text-[#0b1018] shadow-[0_0_calc(var(--u)*16)_var(--tv-glow)]"
                    : isChosen
                      ? " border-transparent bg-accent text-[#06121f] shadow-[0_0_calc(var(--u)*14)_var(--tv-glow)]"
                      : " border-white/11 bg-white/5 text-text-2"
                }`}
                onClick={() => showConsole(c.id)}
              >
                {c.label}
              </button>
            );
          })}
        </div>
        {!touch && (
          <button
            type="button"
            className={`${discoverGlyphBtn} -ml-2`}
            aria-label={t({ message: "Next console", comment: "Discover console filter row: RB button that steps to the next console" })}
            onClick={() => tap("tabNext")}
          >
            <Glyph action="tabNext" />
          </button>
        )}
        <div className="tv-filter-summary pointer-events-none ml-auto flex max-w-[44%] min-w-0 flex-none flex-nowrap justify-end gap-1.5 overflow-hidden" role="group" aria-label={[filterName(), orderName, fromLibrary, ...onNames].join(", ")}>
          {search && (
            <span className="searched inline-flex min-w-0 flex-[0_1_auto] items-center gap-1.5 truncate rounded-full border border-[#38bdf866] bg-[#0b1018cc] px-[calc(var(--u)*11)] py-1 text-[calc(var(--u)*12.5)] font-semibold whitespace-nowrap text-[#e0f2fe] [&>svg]:size-[calc(var(--u)*13)] [&>svg]:flex-none [&>svg]:text-accent">
              <Search aria-hidden="true" />“{search}”
            </span>
          )}
          {picks.map((pick) => (
            <span
              key={pick}
              className="min-w-0 flex-[0_1_auto] truncate rounded-full border border-[#38bdf84d] bg-[#38bdf81a] px-[calc(var(--u)*11)] py-1 text-[calc(var(--u)*12.5)] font-semibold whitespace-nowrap text-[#bae6fd]"
            >
              {pick}
            </span>
          ))}
        </div>
      </div>
      <GameHeader
        app={zone === "grid" ? focused : null}
        consoleName={focused && zone === "grid" ? consoleName(focused) : ""}
      />
      {choosing && (
        <ConsoleFilter
          filter={filter}
          setFilter={(f) => setFilter((state.filter = f))}
          sorts={search ? SEARCH_SORTS : BROWSE_SORTS}
          sort={sort}
          setSort={(s) => {
            // A search's is its own: Discover's stays as it was, to go back to with the search cleared.
            if (search) {
              if (!byRelease(s)) setSearchSort((state.searchSort = s));
            } else if (s !== "relevance") {
              state.sortPicked = true;
              setPicked((state.sort = s));
            }
          }}
          makers={brands}
          picked={makers}
          forms={forms}
          genres={onGenres}
          typed={filters}
          setType={(to) => {
            setType((state.type = to));
            // No genre stays on where there's none to pick.
            if (!groupsByGame(withCategory({}, to.category))) setGenres((state.genres = []));
          }}
          archs={archs}
          offeredArchs={catalogOffers.architectures ?? []}
          toggleArch={(a) => setArchs((state.archs = ARCHS.filter((x) => toggled(archs, a).includes(x))))}
          clearArchs={() => setArchs((state.archs = []))}
          able={moreFilterGroups(
            filters,
            ({ setup, features, excludeFeatures, vr, dualScreen, gpuApis, localPlayers, onlinePlayers, mpModes }) =>
              setAble((state.able = { setup, features, excludeFeatures, vr, dualScreen, gpuApis, localPlayers, onlinePlayers, mpModes })),
            catalogOffers,
          ).filter((g) => ABLE_GROUPS.includes(g.id))}
          offersStars={Boolean(catalogOffers.sorts?.includes("stars"))}
          developer={developer?.name}
          clearDeveloper={() => setDeveloper((state.developer = null))}
          clearAll={onNames.length || consoleId || filter !== "all" ? clearAll : undefined}
          toggleMaker={(brand) => narrow(toggled(makers, brand), forms)}
          toggleForm={(f) => narrow(makers, toggled(forms, f))}
          toggleGenre={(g) => setGenres((state.genres = toggled(onGenres, g)))}
          clearGenres={() => setGenres((state.genres = []))}
          clear={() => narrow([], [])}
          onClose={() => setChoosing(false)}
          left={dropLeft}
        />
      )}
      <GridTab
        key={view}
        tabId={`discover:${view}`}
        apps={apps}
        memory={memory}
        onFocus={onFocus}
        onGlobal={gridGlobal}
        back={back}
        onDetails={onDetails}
        onDownloads={onDownloads}
        onGet={(app) => {
          setKept((k) => new Set(k).add(app.id));
          if (app.inLibrary && !inLibraryView(app)) setKeptMine((k) => new Set(k).add(app.id));
          onGot(app);
        }}
        active={active && zone === "grid" && !choosing}
        onEdge={(a) => a === "up" && moveZone("consoles")}
        onNearEnd={filter !== "inLibrary" ? loadMore : undefined}
        onPointerFocus={() => {
          onPointerFocus?.();
          setZone("grid");
        }}
        empty={emptyText}
        moreHints={usesX(focused) ? [{ action: "tabNext", label: consolesHint() }] : [filterHint, { action: "tabNext", label: consolesHint() }]}
      />
    </div>
  );
}
