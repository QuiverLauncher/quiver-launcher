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
import { ChevronDown, Search } from "lucide-react";
import { GENRES, type Entry, type Genre, type Sort } from "@quiverlauncher/api";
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
import { usesX } from "./tileActions";
import { RowList, useRows, type Row } from "./Settings";
import { discoverApps, matchesSearch, sortApps, type LibraryFilter } from "./lists";
import { TV_DROPDOWN } from "./TvPrimitives";

/** Kept by the shell: Discover comes back as it was left. */
export type DiscoverState = {
  filter: LibraryFilter;
  /** The order: the catalog's (not while searching, which is by how well games match), or by release date (here). */
  sort: DiscoverSort;
  /** Whether the player picked it; until then it's the account's saved one (catalog-defaults.ts). */
  sortPicked: boolean;
  /** The makers (the catalog's brands) and kinds the consoles are narrowed to; none is any. */
  makers: string[];
  forms: ConsoleForm[];
  /** Canonical genres narrowed to; empty is any. */
  genres: Genre[];
  consoleId: string | null;
  /** Catalog pages loaded, per question asked of the catalog. */
  pages: Map<string, { entries: Entry[]; cursor: string | null; done: boolean; loading: boolean; error: string | null }>;
};

export const newDiscoverState = (): DiscoverState => ({ filter: "all", sort: "added", sortPicked: false, makers: [], forms: [], genres: [], consoleId: null, pages: new Map() });

/** The catalog's orders, and by release date, which Discover does itself (the catalog can't). */
type DiscoverSort = Sort | "released" | "released-new";

/** The most consoles the catalog takes in one question (App.tsx's MAX_SYSTEMS). */
const MAX_CONSOLES = 8;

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

/** The catalog's orders, as Browse has them; Discover starts with the newest. */
const CATALOG_SORTS: { id: DiscoverSort; label: MessageDescriptor }[] = [
  { id: "added", label: msg`Recently added` },
  { id: "updated", label: msg`Recently updated` },
  { id: "rating", label: msg`Top rated` },
  { id: "name", label: msg`Name A–Z` },
  { id: "released", label: msg({ message: "Release date, oldest first", comment: "Library sort: by the year the game an app plays first came out (not the app's own release)" }) },
  { id: "released-new", label: msg({ message: "Release date, newest first", comment: "Library sort: by the year the game an app plays first came out (not the app's own release)" }) },
];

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
  onGlobal: (action: InputAction, repeat?: boolean) => boolean;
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
 * Filter's list: the library (one of three, left / right), then makers and kinds, each ticked or not with A, any
 * number of them; B closes it.
 */
function FilterRows({ rows, onBack, hint }: { rows: Row[]; onBack: () => void; hint: string }) {
  const list = useRows(rows, onBack, LAYER.overlay, true, hint);
  return <RowList rows={rows} {...list} />;
}

function ConsoleFilter({
  filter,
  setFilter,
  sort,
  setSort,
  makers,
  picked,
  forms,
  genres,
  toggleMaker,
  toggleForm,
  toggleGenre,
  clearGenres,
  clear,
  onClose,
  left,
}: {
  filter: LibraryFilter;
  setFilter: (filter: LibraryFilter) => void;
  sort: DiscoverSort;
  setSort: (sort: DiscoverSort) => void;
  makers: string[];
  picked: string[];
  forms: ConsoleForm[];
  genres: Genre[];
  toggleMaker: (brand: string) => void;
  toggleForm: (form: ConsoleForm) => void;
  toggleGenre: (genre: Genre) => void;
  clearGenres: () => void;
  clear: () => void;
  onClose: () => void;
  left: number;
}) {
  const [pickingGenres, setPickingGenres] = useState(false);
  const tick = (on: boolean) => (on ? "✓" : "");
  const genreSummary = genres.length ? genres.map((g) => i18n._(GENRE_LABELS[g])).join(", ") : t`Any genre`;
  const rows: Row[] = pickingGenres
    ? [
        { kind: "action", label: t`Any genre`, value: tick(!genres.length), run: clearGenres },
        ...GENRES.map((g): Row => ({ kind: "action", label: i18n._(GENRE_LABELS[g]), value: tick(genres.includes(g)), run: () => toggleGenre(g) })),
      ]
    : [
        {
          kind: "choice",
          label: t({ message: "Sort", comment: "Label of the library's sort order" }),
          options: CATALOG_SORTS.map((s) => ({ value: s.id, label: i18n._(s.label) })),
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
        { kind: "action", label: t({ message: "Every console", comment: "Discover's Filter: no maker or kind picked" }), value: tick(!picked.length && !forms.length), run: clear },
        ...makers.map((brand): Row => ({ kind: "action", label: makerName(brand), value: tick(picked.includes(brand)), run: () => toggleMaker(brand) })),
        ...CONSOLE_FORMS.map((f): Row => ({ kind: "action", label: i18n._(FORM_NAMES[f]), value: tick(forms.includes(f)), run: () => toggleForm(f) })),
        { kind: "action", label: t({ message: "Genre", comment: "Discover's Filter: pick one or more game genres" }), value: genreSummary, run: () => setPickingGenres(true) },
      ];
  const backAction = pickingGenres ? () => setPickingGenres(false) : onClose;
  const hint = t({ message: "Pick", comment: "Controller hint in Discover's Filter list: ticks or unticks the focused filter" });
  return (
    <>
      <div className="fixed inset-0 z-19" onClick={onClose} aria-hidden="true" />
      <div className={`${TV_DROPDOWN} top-[calc(var(--u)*50)] max-h-[70vh] overflow-y-auto`} role="dialog" aria-label={pickingGenres ? t`Genre` : filterName()} style={{ left }}>
        <FilterRows key={pickingGenres ? "genres" : "main"} rows={rows} onBack={backAction} hint={hint} />
      </div>
    </>
  );
}

export function Discover({ state, memory, active = true, onTopEdge, onPointerFocus, focused, onFocus, onGlobal, back, onDetails, onDownloads, consoleName, onGot, search: typed }: Props) {
  const { bridge, consoles, tap, touch, router } = useTv();
  const { client, settings: launcherSettings } = useLauncher();
  // Apps the player hid from Browse (browse-hidden.ts) stay out of Discover too.
  const hiddenIds = useMemo(() => new Set((launcherSettings.browseHidden ?? []).map((h) => h.id)), [launcherSettings.browseHidden]);
  const [filter, setFilter] = useState(state.filter);
  // The account's saved catalog filters (as Browse has them): what they narrow to always, their order until one's picked.
  const saved = useAccount().user?.catalogDefaults;
  const narrowing = useMemo(() => savedNarrowing(saved), [JSON.stringify(saved)]); // eslint-disable-line react-hooks/exhaustive-deps
  const usual: DiscoverSort = savedSort(saved) ?? "added";
  const [picked, setPicked] = useState<DiscoverSort | null>(state.sortPicked ? state.sort : null);
  const sort = picked ?? usual;
  const [makers, setMakers] = useState(state.makers);
  const [forms, setForms] = useState(state.forms);
  const [genres, setGenres] = useState(state.genres);
  const [consoleId, setConsoleId] = useState(state.consoleId);
  const [zone, setZone] = useState<"consoles" | "grid">("grid");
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
  // The catalog is asked once typing pauses, not at every letter.
  const [search, setSearch] = useState(typed);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 350);
    return () => clearTimeout(timer);
  }, [typed]);
  const known = useMemo(() => [...consoles.ids()].map((id) => consoles.get(id)).filter((c) => !c.special).sort(consoles.compare), [consoles]);
  const brands = useMemo(() => [...new Set(known.map((c) => c.brand))], [known]);
  const shown = useMemo(() => consolesMatching(known, makers, forms), [known, makers, forms]);
  const narrowed = makers.length > 0 || forms.length > 0;
  /** The consoles the games are for: the one chosen, or those the filter leaves; null is any. */
  const onConsoles = useMemo(() => (consoleId ? new Set([consoleId]) : narrowed ? new Set(shown.map((c) => c.id)) : null), [consoleId, narrowed, shown]);
  const effectiveGenres = genres.length ? genres : narrowing.genres;
  const onGenres = useMemo(() => (effectiveGenres?.length ? new Set(effectiveGenres) : null), [effectiveGenres]);
  /** What the catalog is asked: as narrow as it takes (a few consoles, or the makers'); onConsoles narrows the rest here. */
  const query = useMemo(() => {
    const base = genres.length ? { ...narrowing, genres } : narrowing;
    if (consoleId) return { ...base, console: consoleId };
    if (!narrowed) return base;
    if (shown.length <= MAX_CONSOLES) return { ...base, consoles: shown.map((c) => c.id) };
    return makers.length ? { ...base, consoles: makers.map((m) => `maker:${m}`) } : base;
  }, [consoleId, narrowed, shown, makers, narrowing, genres]);
  /** No console is of those makers and kinds (an Xbox handheld): nothing to ask for. */
  const none = onConsoles !== null && onConsoles.size === 0;
  /**
   * By release date: every game of the consoles picked is loaded and ordered here, as the catalog can't; not for the
   * whole catalog, which would mean looking up the year of every game in it.
   */
  const byYear = sort === "released" || sort === "released-new";
  const pickConsole = byYear && onConsoles === null;
  const asked: Sort = byYear ? "name" : sort;
  const key = `${JSON.stringify(query)}|${search || asked}`;
  if (!state.pages.has(key)) {
    if (state.pages.size >= 24) {
      const oldest = state.pages.keys().next().value;
      if (oldest !== undefined) state.pages.delete(oldest);
    }
    state.pages.set(key, { entries: [], cursor: null, done: false, loading: false, error: null });
  }
  const page = state.pages.get(key)!;

  const loadMore = useCallback(() => {
    const p = state.pages.get(key)!;
    if (p.loading || p.done || none || pickConsole) return;
    p.loading = true;
    // Limit 24 matches packages/api's static R2 CDN shelf snapshot (v1/shelves/os-{os}-24.json) on initial loads.
    bridge
      .discover({ ...query, ...(search ? { search } : { sort: asked }), cursor: p.cursor, limit: 24 })
      .then((next) => {
        p.entries = [...p.entries, ...next.items];
        p.cursor = next.nextCursor;
        p.done = next.isDone;
        p.error = null;
      })
      .catch((e) => void (p.error = e instanceof Error ? e.message : String(e)))
      .finally(() => {
        p.loading = false;
        setLoaded((n) => n + 1);
      });
  }, [bridge, query, none, pickConsole, search, asked, key, state.pages]);

  useEffect(() => {
    if (filter !== "inLibrary" && !page.entries.length) loadMore();
  }, [filter, key, page.entries.length, loadMore]);

  const catalog = useMemo(() => page.entries.filter((e) => !hiddenIds.has(e.id)).map((e) => bridge.view(e)), [page.entries, bridge, hiddenIds]);
  // Memoized: the grid reports the focused app up on every change of identity, so a new copy each render would loop.
  const listed = useMemo(
    () =>
      discoverApps(bridge.apps.filter((a) => matchesSearch(a, search)), catalog, filter, onConsoles, kept, keptMine, onGenres).map((a) =>
        kept.has(a.id) && isInstalled(a) ? { ...a, fresh: true } : a,
      ),
    [bridge.apps, catalog, filter, onConsoles, kept, keptMine, onGenres, search],
  );

  // Pages of games already in the library leave little to show: keep loading until there's a screenful. By release
  // date, until there's all of them.
  useEffect(() => {
    if (filter !== "inLibrary" && (listed.length < 24 || byYear) && page.entries.length && !page.done && !page.loading && !page.error) loadMore();
  }, [filter, listed.length, byYear, page.entries.length, page.done, page.loading, page.error, loadMore]);

  // Their years, once they're all there (game-years.ts), and then the order; until then, a moment's wait.
  const allThere = !byYear || pickConsole || filter === "inLibrary" || page.done;
  const years = useGameYears(client, listed.flatMap((a) => (a.entry.games[0]?.slug ? [a.entry.games[0].slug] : [])), byYear && !pickConsole && allThere);
  const sorting = byYear && !pickConsole && (!allThere || listed.some((a) => a.entry.games[0] && !(a.entry.games[0].slug in years)));
  const apps = useMemo(() => (!byYear ? listed : pickConsole || sorting ? [] : sortApps(listed, sort, years)), [byYear, pickConsole, sorting, listed, sort, years]);

  /** What Filter/Sort has picked, at the top right: the order, the library's choice, then makers and kinds. */
  const picks = [
    i18n._(CATALOG_SORTS.find((s) => s.id === sort)!.label),
    i18n._(LIBRARY_FILTERS.find((f) => f.id === filter)!.label),
    ...GENRES.filter((g) => genres.includes(g)).map((g) => i18n._(GENRE_LABELS[g])),
    ...brands.filter((b) => makers.includes(b)).map(makerName),
    ...CONSOLE_FORMS.filter((f) => forms.includes(f)).map((f) => i18n._(FORM_NAMES[f])),
  ];
  const consoleChips = useMemo(() => [{ id: null, label: t`All consoles` }, ...shown.map((c) => ({ id: c.id as string | null, label: c.short }))], [shown]);
  /** Held LB / RB glides this preview highlight across console chips without intermediate grid reloads until released. */
  const [scrubConsoleId, showScrubConsoleId] = useState<string | null | undefined>(undefined);
  const scrubConsoleRef = useRef<string | null | undefined>(undefined);
  const setScrubConsole = useCallback((next: string | null | undefined) => {
    scrubConsoleRef.current = next;
    showScrubConsoleId(next);
  }, []);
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
  useEffect(
    () =>
      router.onRelease((action) => {
        if ((action === "tabPrev" || action === "tabNext") && scrubConsoleRef.current !== undefined) {
          showConsole(scrubConsoleRef.current);
        }
      }),
    [router, showConsole],
  );
  /** X: Filter's list, but on a game that uses X itself. */
  const filterKey = (action: InputAction, game?: TvApp | null) => {
    if (action !== "secondary" || usesX(game)) return false;
    setChoosing(true);
    return true;
  };
  const filterHint = { action: "secondary" as const, label: filterName() };
  const gridGlobal = (action: InputAction, repeat = false) => shoulders(action, repeat) || filterKey(action, focused) || onGlobal(action, repeat);
  /** New makers or kinds: the console shown stays only if it's still among those left. */
  const narrow = (nextMakers: string[], nextForms: ConsoleForm[]) => {
    setMakers((state.makers = nextMakers));
    setForms((state.forms = nextForms));
    if (consoleId && !consolesMatching(known, nextMakers, nextForms).some((c) => c.id === consoleId)) showConsole(null);
  };
  const toggled = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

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
          else setZone("grid");
        } else if (action === "down" || action === "back") {
          setFocusFilter(false);
          setZone("grid");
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

  const loading = filter !== "inLibrary" && page.loading && !page.entries.length;
  /** What the grid shows: each its own place to come back to. */
  const view = `${filter}:${sort}:${makers.join(",") || "*"}:${forms.join(",") || "*"}:${genres.join(",") || "*"}:${consoleId ?? "*"}|${search}`;
  const emptyText = none
    ? { title: t`No consoles match this filter`, text: t`Change the filter, or choose Every console.` }
    : pickConsole
      ? { title: t`Pick a console to sort by release date`, text: t`LB / RB go through the consoles; Filter/Sort narrows them to makers or kinds.` }
      : sorting && !page.error
        ? { title: t`Sorting by release date…`, text: "" }
        : page.error && filter !== "inLibrary"
          ? { title: t`Couldn't reach the catalog`, text: page.error }
          : filter === "inLibrary"
            ? { title: t`Everything in your library is installed`, text: t`Games you add but haven't installed show here.` }
            : search && !loading
              ? { title: t`Nothing in the catalog matches “${search}”`, text: t`Search again, or B to clear the search.` }
              : { title: loading ? t`Loading the catalog…` : t`Nothing to find here`, text: loading ? "" : t`Try another console, or All.` };

  const filterChipBase =
    "tv-filter flex-none border font-[inherit] text-[calc(var(--u)*13)] font-semibold transition-[background-color,box-shadow] duration-140 [.tv-root.tv-pointer_&]:cursor-pointer";
  const filterBtnChosen = narrowed || genres.length > 0 || filter !== "all" || sort !== usual;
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
        <div className="tv-filter-summary pointer-events-none ml-auto flex max-w-[44%] min-w-0 flex-none flex-nowrap justify-end gap-1.5 overflow-hidden" aria-label={filterName()}>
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
          sort={sort}
          setSort={(s) => ((state.sort = s), (state.sortPicked = true), setPicked(s))}
          makers={brands}
          picked={makers}
          forms={forms}
          genres={genres}
          toggleMaker={(brand) => narrow(toggled(makers, brand), forms)}
          toggleForm={(f) => narrow(makers, toggled(forms, f))}
          toggleGenre={(g) => setGenres((state.genres = toggled(genres, g)))}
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
        onEdge={(a) => a === "up" && setZone("consoles")}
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
