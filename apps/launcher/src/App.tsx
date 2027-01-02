import { Fragment, Suspense, lazy, memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { enterLibrary } from "./library-entrance";
import { PageScrollbar } from "./overlay-scrollbar";
import type { Layout } from "./view";

/** The top bar's layout buttons' layouts (top-bar-buttons.tsx). */
const LAYOUT_OF = { layout: "sidebar", grid: "grid", row: "row" } as const satisfies Record<string, Layout>;
import { setOthersPlaying, setUiSounds, sound } from "./ui-sound";
import { musicForOthers, musicQueue, setMusic } from "./music";
import { forLayout } from "./layout-settings";
import { abbreviatedConsole } from "./group";
import { fullscreenToggles, isDivider, isPageButton, TOPBAR_ACTION_NAME_CLASS, TOPBAR_PAGE_NAME_CLASS, TopBarMenu, TopBarOverflowMenu, topBarHidden, topBarLabel, topBarLayoutTabsOn, topBarOrder, topBarShows, topbarIconClass, topbarPageBtnClass, type TopBarButton } from "./top-bar-buttons";
import { ArrowRightLeft, Gamepad, Gamepad2, Maximize, Minimize, Volume2, VolumeX, ArrowUpDown, ArrowLeft, ArrowUp, Save, Camera, ChevronDown, ChevronLeft, ChevronRight, Clock, Cloud, CircleCheck, CircleUser, Compass, Disc3, Download, Eye, EyeOff, FlaskConical, Folder, FolderCheck, FolderInput, FolderOpen, FolderPen, FolderSearch, FolderSync, History, Info, Link2, MessagesSquare, LayoutGrid, Palette, Library, LogOut, PanelLeft, Mail, MoreHorizontal, Flag, Share2, Package, PackagePlus, Pencil, Pin, Play, Plus, Search, Settings2, SettingsIcon, RefreshCw, RotateCcw, ShieldAlert, ShieldCheck, ShieldX, Smile, Tag, Trash2, TriangleAlert, Tv, Upload, UserRound, Wrench, X, MonitorCog, Moon, Sun, SquareMenu } from "lucide-react";
import { ApiError, MAX_SYSTEMS, asksSite, categoryOf, compareEntries, groupsByGame, matchesFilters, narrowsWhole, needsOffer, offeredOnly, onEntries, withCategory, type AppQuery, type Asset, type CatalogFilters, type Entry, type GameCatalogItem, type GameCatalogSort, type GameMatch, type Genre, type Os, type Page, type SearchSort, type Sort } from "@quiverlauncher/api";
import { plural, t } from "@lingui/core/macro";
import { Plural, Trans } from "@lingui/react/macro";
import { i18n } from "@quiverlauncher/i18n";
import { Artwork, EasySetupChip, OS_NAMES, ReleaseBadge, SourcedImage, cardSources, fullDate, hasEasySetup, relativeTime, staticAvatarUrl, warmImage } from "@quiverlauncher/ui";
import { ActiveFilterChips, CatalogFilterRow, CatalogTopRow, CategoryTabs, FilterSheet, FiltersButton, GroupByGameToggle, MoreFiltersButton, MoreFiltersPanel, PROJECT_TYPE_LABELS, SubtypePills, activeFilters, moreFilterGroups, panelFiltersOn, type FilterGroup } from "@quiverlauncher/ui/catalog-filters";
import { GameCard, type CatalogView } from "@quiverlauncher/ui/game";
import { IncludedGamesGrid, type IncludedGameItem } from "@quiverlauncher/ui/included-games";
import { isSubGameReady, resolvePackGames, SMALL_PACK_LIMIT } from "./packs";
import { useGameArts } from "./game-art";
import { releaseKindOf } from "@quiverlauncher/ui/releases";
import { PORTABLE_FILE, availableOn, bigTvOn, canAdd, canGet, catalogOs, declinedUpdate, desktopTvOn, earlyGetOffer, earlyOffer, filesAddable, folderNameOf, hasUpdate, locatable, movable, noProgram, placeOf, pulledVerified, renamable, rootOf, samePath, setupBatch, setupWaits, skipped, twinsOf, updateFor, updatesByItself, updatesOf, useJob, useLauncher, KeptLauncher, versionKnown, type AppMove, type Install, type Choice, type SetupAsking } from "./store";
import { TabPrompt } from "./pad-hints";
import { TabScroller } from "./tab-scroller";
import { DIALOG_TITLE_CLASS, Dialog, FilterPill, LibraryPage, MultiPill, Popover, consoleOptions, filterLabel, genreOptions, pickedLabel, withOverrides, type MultiOption } from "./library";
import { BrowseCardOptions, LOOK_SETTINGS, browseCardSource, useBrowseCards, useLibraryView, useSidebarFits } from "./library-view";
import { DownloadsButton, DownloadsPage, DownloadsStrip, SidebarDownloads } from "./downloads-page";
import { ChangelogDialog, DeveloperLink, EarlyStatus, VersionsDialog, ProjectDetails, Readme, ReleasesTab, RepositoryLink, Shortcuts, SuggestPlatform, Consoles, Tags, Versions, checkingOf, foldersOn, hoursFrom, portFeatures, scanText, shortcutsOn, useAppDetail, useListed, useReleaseHistory, useReleases } from "./detail";
import { UpdateBanner, useUpdateCheck } from "./update";
import { useAnnouncementsCheck } from "./announcements";
import { AnnouncementBanner, AnnouncementsButton, AnnouncementsDialog, useTidyDismissals } from "./announcements-ui";
import { LaunchOptionsButton, opensOwnLauncher, outsideFolder, ownLauncherAction, useOwnLauncher } from "./launch-options";
import { AddFilesButton, AddFilesDialogBody } from "./app-files";
import { elsewhereNote, versionLabel, wayOffLabel } from "./versions";
import { FeedbackBox, FeedbackTab, useOwnFeedback, type Intent, type Result } from "./feedback";
import { playTimeLabel } from "./sidebar";
import { CommunityButton, CommunityPage, DiscussionNavProvider, DiscussionsTab, ThreadDetails, useDiscussionCount, useDiscussionsAhead, useThread } from "./discussions";
import { useWiderThan } from "./wide";
import { useAppTargets } from "./app-targets";
import { boxZoom } from "./zoom";
import { CorrectionStatusPanel, useReportProblem } from "./correction";
import { GamePage, GamesSection, type GameLink } from "./game";
import { LinkedGameChips, WaysToPlay, prefetchWaysToPlay } from "./ways-to-play";
import { DiscoverRowOptions } from "./discover-rows-ui";
import { Discover, MoreLikeThis, launcherHero, prefetchBrowse, prefetchMoreLikeThis, type SeeAll } from "./discover";
import { answer, appKey, prefetchApp, prefetchGame, prefetchReviews } from "./app-memory";
import { FOCUS_REST, POINTER_REST, aheadOn } from "./ahead";
import { KeptScreen } from "./kept-screen";
import { FRESH_FOR, keepGameGrid, keepGames, keepGrid, keptEntry, keptGameGrid, keptGames, keptGrid } from "./browse-memory";
import { ErrorBoundary } from "./boundary";
import { FORWARD, focusShownPage, moveFocus, pageArea, pageTo, toTop } from "./spatial";
import { StickyBack } from "./sticky-back";
import { notifyScreenShown, useStickyShade } from "./sticky-shade";
import { useFittingPlaceholder } from "./fitting-placeholder";
import type { Replacement, Unchecked } from "./move-listing";
import { captureFailure, track, trackScreen } from "./telemetry";
import { reducedMotion, useEnterOnChange } from "./motion";
import { TelemetryNotice, useTelemetrySetup } from "./telemetry-ui";
import { managesCatalog, useAccount, type CatalogDefaults } from "./account";
import { native } from "./native";
import { sizeLabel } from "./downloads";
import { GameFailedPrompt } from "./game-report-prompt";
import { isCustom, isLocal, isOwn } from "./custom";
import { AddApp, ChangeGame, LinkToCatalog } from "./own";
import { ModsButton } from "./mods";
import { MediaCard } from "./media";
import { useTopBarFit, type TopBarOverflow } from "./top-bar-fit";
import { setPadLook } from "./top-bar-look";
import { ResizeEdges, WindowControls, moveWindow, movesByPage, resizeEdges, useWindowButtons } from "./window-bar";
import { useDiscordPresence, useTray } from "./desktop-presence";
import { useDownloadCache } from "./cache-fetch";
import { CacheChoice } from "./cache-page";
import { MANAGE_TAGS } from "./tag-settings";
import { OPEN_APP, OPEN_MEMBERSHIP } from "./app-events";
import { MembershipTierBadge, QuiverMarkGlyph, membershipAvatarRingClass } from "@quiverlauncher/ui/membership";
import { OPEN_GAME } from "./ways-to-play";
import { savesChanged, savesOf, savesOn } from "./saves";
import type { CloudUsage } from "./cloud-saves";
import { PortSettingsTab, usePortSettings } from "./port-settings";

// Heavy non-initial pages and dialogs split out of the startup bundle.
const SettingsPage = lazy(() => import("./settings-page").then((m) => ({ default: m.SettingsPage })));
const MembershipPage = lazy(() => import("./membership-page").then((m) => ({ default: m.MembershipPage })));
const CustomizeDialog = lazy(() => import("./customize-dialog").then((m) => ({ default: m.CustomizeDialog })));
const OldLibrary = lazy(() => import("./old-library").then((m) => ({ default: m.OldLibrary })));
const Setup = lazy(() => import("./setup").then((m) => ({ default: m.Setup })));
const SavesTab = lazy(() => import("./saves-tab").then((m) => ({ default: m.SavesTab })));
const showsSetup = (settings: { launched?: boolean; setupDone?: boolean }) => !settings.launched && !settings.setupDone;
import { BrowseMenu, fileName, menuArrows } from "./card-menu";
import { browseShown, gamesOfHidden, gamesShown, hiddenMatches, leftOutOf, sortGames, toggleHidden, waysOf, type HiddenView } from "./browse-hidden";
import { BrowseTickArea, TickableCard } from "./browse-ticking";
import { appSteps, listAt, stepBy, type AppList, type Step, type StepApp } from "./app-list";
import { EasySetupPanel, OwnCopyChips } from "./own-copy-setup";
import { SaveFolderPrompt } from "./save-folder-prompt";
import { savedNarrowing, savedSort } from "./catalog-defaults";
import { LinuxBuildNotice, LinuxBuildStrip } from "./linux-build-ui";
import { ShareSetupPrompt, useShareSetup } from "./share-setup-ui";
import { copiesNeeded } from "./own-copy";
import { GameCopiesNotice } from "./own-copy-settings";
import { AppUpdatesNotice } from "./app-updates";
import { ReleaseFiles } from "./release-files";
import { installedFormat, linuxFormat, type LinuxFormat } from "./assets";

type Tab = "library" | "browse";
/** A page over the library or catalog: an app's, an original game's, Downloads or Settings. */
/** Where an app's page opens: its Releases, with a version's notes open (Downloads' See changelog), its Player feedback, or its Discussions (a discussion's app name). */
export type PageAt = { releases: string } | { feedback: true } | { readme: true } | { discussions: true };
type View =
  // `list`: the list it was opened from, for its Previous and Next arrows (app-list.ts).
  | { kind: "app"; entry: Entry; at?: PageAt; list?: AppList; navFocus?: "prev" | "next" }
  | { kind: "game"; game: GameLink }
  | { kind: "downloads" }
  | { kind: "settings"; section?: "general" | "look" | "copies" | "cloud" | "app-updates" | "updates" | "controllers"; anchor?: "v3" | "top-bar" | "library-look" | "library-cards" }
  // ("copies" and "cloud": Apps, at its Game copies or App cloud saves.)
  // A discussion opens in Community, at it, from wherever there's a link to one (a followed one's, the site's).
  | { kind: "community"; thread?: string }
  | { kind: "membership" };
const viewKey = (v: View) => (v.kind === "app" ? `app:${v.entry.id}` : v.kind === "game" ? `game:${v.game.slug}` : v.kind);
const shorten = (text: string) => (text.length > 40 ? `${text.slice(0, 39).trimEnd()}…` : text);
/** "v1.2" for "1.2" or "v1.2": releases are tagged either way. */
/** "v1.2" and "1.2" are the same release. */
/** The website, where accounts are created and passwords reset. */
const SITE = "https://quiverlauncher.com";

const OVERLAY_CLASS =
  "overlay fixed inset-0 z-10 flex items-center justify-center bg-overlay pt-[calc(24px+var(--safe-top))] pr-[calc(24px+var(--safe-right))] pl-[calc(24px+var(--safe-left))] pb-[calc(24px+max(var(--safe-bottom),var(--pad-hints,0px),var(--steam-keyboard,0px)))] [@media(max-height:500px)]:pt-[calc(10px+var(--safe-top))] [@media(max-height:500px)]:pb-[calc(10px+max(var(--safe-bottom),var(--pad-hints,0px),var(--steam-keyboard,0px)))]";
const DETAIL_CHOOSE_CLASS =
  "detail choose relative max-h-full min-w-0 max-w-full w-[min(480px,100%)] overflow-auto overscroll-contain rounded-xl border border-line bg-raised text-sm leading-normal text-fg shadow-[var(--shadow-dialog)] [overflow-wrap:anywhere]";
const DETAIL_BODY_CLASS = "detail-body flex flex-col gap-3 px-6 pt-5 pb-6";
const BTN_SECONDARY =
  "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold hover:bg-field-hover hover:text-strong";
const BTN_PRIMARY =
  "primary inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold text-on-accent hover:bg-accent-hover";
const ROW_CLASS = "row flex flex-wrap items-center gap-2";
const LINK_BTN_CLASS =
  "link-button cursor-pointer border-0 bg-transparent p-0 [font:inherit] text-accent underline hover:text-strong focus-visible:text-strong";
const DIALOG_INPUT_CLASS = "rounded-lg border border-line bg-panel px-3 py-[9px] outline-0 focus:border-accent";
const PANEL_ACTION =
  "panel-action flex min-h-[38px] w-full items-center gap-2.5 rounded-lg bg-field px-3 py-2 text-left text-sm font-medium whitespace-nowrap hover:bg-field-hover [&>svg]:flex-none [&>svg]:text-text-3";
const PANEL_ACTION_OPENS =
  `${PANEL_ACTION} opens after:mr-[3px] after:ml-auto after:size-1.5 after:flex-none after:-rotate-45 after:border-r-[1.5px] after:border-b-[1.5px] after:border-muted after:content-['']`;
const PANEL_FIELD_CLASS = "panel-field grid gap-[5px]";
const FIELD_LABEL_CLASS = "field-label text-[13px] font-medium text-text-3";
const PANEL_INPUT_CLASS = "min-h-[38px] w-full min-w-0 rounded-lg border border-line-strong bg-[var(--input-bg)] px-[11px] py-[7px] text-sm focus:border-accent";
const RELEASE_PINNED_LINE_CLASS =
  "release-pinned-line mt-2.5 mb-0 flex flex-wrap items-center gap-1.5 text-[13px] text-text-2 [&_svg]:flex-none [&_svg]:text-accent";
const EMPTY_CLASS = "empty flex flex-col items-center gap-3 px-5 py-20 text-center text-muted [&_h2]:text-strong";

export function App() {
  useTelemetrySetup();
  useUpdateCheck();
  useTray();
  useDiscordPresence();
  useDownloadCache();
  const { library, client, settings, setSettings, config, catalog, cachedArt, catalogTotal, consoles, remember, setNotice, oldLibrary, oldInstalls } = useLauncher();
  // TV mode (tv/TvHost.tsx) shows over all this once turned on, or by itself in Steam's Game Mode.
  const setTv = (on: boolean) => setSettings({ ...settings, tvMode: on ? "on" : "off" });
  useAnnouncementsCheck(client);
  useTidyDismissals();
  // A new player starts in the catalog; everyone else in their library.
  const [tab, setTab] = useState<Tab>(library.length ? "library" : "browse");
  // Pages opened from the list, each over the one before: Back goes down one.
  const [stack, setStack] = useState<View[]>([]);
  const [search, setSearchText] = useState("");
  // The order picked for that search, beside Browse's own: each search starts by relevance, and one cleared takes its order with it.
  const [searchSort, setSearchSort] = useState<SearchOrder>("relevance");
  const setSearch = useCallback((text: string) => {
    setSearchText(text);
    if (!text.trim()) setSearchSort("relevance");
  }, []);
  // Browse's filters as the player picked them, kept while they're in the library: Browse starts again from them.
  const [browseKept, setBrowseKept] = useState<KeptBrowse | null>(null);
  const [browseJump, setBrowseJump] = useState<BrowseJump | null>(null);
  // Browse, once shown, is kept while the player is in the library, as the library is while they're in Browse (kept-screen.tsx).
  const [browseShown, setBrowseShown] = useState(tab === "browse");
  const [signingIn, setSigningIn] = useState(false);
  const [editingAvatar, setEditingAvatar] = useState(false);
  // Read before this start counts as one (useTelemetrySetup).
  const [settingUp, setSettingUp] = useState(() => showsSetup(settings));
  const [adding, setAdding] = useState(false);
  const [announcementsOpen, setAnnouncementsOpen] = useState(false);
  // Where each covered page was scrolled to and what had focus, to put back on the way back.
  const covered = useRef<{ y: number; focus: Element | null }[]>([]);
  // The pages Back left, the last one left last: Forward opens them again, until another page is opened.
  const ahead = useRef<View[]>([]);
  const push = useCallback((view: View) => {
    const here = { y: pageArea().scrollTop, focus: document.activeElement };
    setStack((s) => {
      covered.current[s.length] = here;
      // A page already open further down is gone back to, so the stack stays short.
      // Community, gone back to for a discussion, opens at it.
      const i = s.findIndex((v) => viewKey(v) === viewKey(view));
      return i < 0 ? [...s, view] : view.kind === "community" && view.thread ? [...s.slice(0, i), view] : s.slice(0, i + 1);
    });
  }, []);
  const open = useCallback(
    (view: View) => {
      ahead.current = [];
      push(view);
    },
    [push],
  );
  const openApp = useCallback((entry: Entry, at?: PageAt, list?: AppList) => open({ kind: "app", entry, at, list }), [open]);
  // Counts each move to another tab or page, for what a click asked for to see the player is still where they clicked.
  const moves = useRef(0);
  const stepping = useRef(0);
  const stepTopApp = useCallback(
    async (list: AppList, { at, app }: Step, navFocus: "prev" | "next") => {
      const [asked, from] = [++stepping.current, moves.current];
      const entry = "load" in app ? await app.load().catch(() => undefined) : app;
      // One that had to be asked for shows only while the player waits for it, on the same page.
      if (asked !== stepping.current || from !== moves.current) return;
      if (!entry) return setNotice(t`Couldn't reach quiverlauncher.com. Check your connection and try again.`);
      if (entry !== app) remember([entry]);
      ahead.current = [];
      setStack((s) => [...s.slice(0, -1), { kind: "app", entry, list: listAt(list, at, entry), navFocus }]);
      pageArea().scrollTo({ top: 0 });
    },
    [remember, setNotice],
  );
  const openGame = useCallback((game: GameLink) => open({ kind: "game", game }), [open]);
  /** Discover with one filter: a genre's games, or a developer's apps. */
  const jumpTo = useCallback((to: Pick<BrowseJump, "genre" | "developer">) => {
    ahead.current = [];
    setStack([]);
    setSearch("");
    setBrowseJump({ ...to, seq: Date.now() });
    setTab("browse");
    setBrowseShown(true);
    requestAnimationFrame(() => pageArea().scrollTo({ top: 0 }));
  }, []);
  const openGenre = useCallback((genre: Genre) => jumpTo({ genre }), [jumpTo]);
  const openDeveloper = useCallback((developer: { key: string; name: string }) => jumpTo({ developer }), [jumpTo]);
  const isBarPage = (v: View) => v.kind === "downloads" || v.kind === "settings" || v.kind === "membership" || (v.kind === "community" && !v.thread);
  /** Switches between top-level header pages (Community, Downloads, Settings) without stacking them over each other, while still pushing over an app page or discussion thread so Back returns there. */
  const openBarPage = useCallback((view: View) => {
    ahead.current = [];
    setStack((s) => {
      const top = s[s.length - 1];
      if (top && viewKey(top) === viewKey(view)) return s;
      if (top && isBarPage(top)) return [...s.slice(0, -1), view];
      covered.current[s.length] = { y: pageArea().scrollTop, focus: document.activeElement };
      const i = s.findIndex((v) => viewKey(v) === viewKey(view));
      return i < 0 ? [...s, view] : s.slice(0, i + 1);
    });
  }, []);
  const openDownloads = useCallback(() => openBarPage({ kind: "downloads" }), [openBarPage]);
  const openSettings = useCallback(() => openBarPage({ kind: "settings" }), [openBarPage]);
  const openMembership = useCallback(() => openBarPage({ kind: "membership" }), [openBarPage]);
  const openSavesSettings = useCallback(() => open({ kind: "settings", section: "cloud" }), [open]);
  const openCommunity = useCallback(() => openBarPage({ kind: "community" }), [openBarPage]);
  const openDiscussion = useCallback((id: string) => open({ kind: "community", thread: id }), [open]);
  // A discussion's app name opens that app's Discussions; an app not in the catalog loaded here is asked for by its slug.
  const openAppDiscussions = useCallback(
    async (entryId: string, slug?: string) => {
      const entry = catalog[entryId] ?? (slug ? (await client.app(slug).catch(() => null))?.entry : undefined);
      if (entry) openApp(entry, { discussions: true });
    },
    [catalog, client, openApp],
  );
  // A quiverlauncher:// link, as Open in Quiver Launcher on an app's page on quiverlauncher.com makes (links.rs): that
  // app's page, over whatever is showing. Those that came while the page loaded are taken now.
  const catalogNow = useRef(catalog);
  catalogNow.current = catalog;
  useEffect(() => {
    const follow = async () => {
      for (const link of await native.takeLinks().catch(() => [])) {
        if (link.kind !== "app") continue;
        const { slug } = link;
        let failed: unknown;
        const entry =
          Object.values(catalogNow.current).find((e) => e.slug === slug) ??
          (await client.app(slug).then(
            (d) => d.entry,
            (e: unknown) => void (failed = e),
          ));
        if (entry) openApp(entry);
        else if (failed instanceof ApiError && failed.status === 404) setNotice(t`Quiver's catalog has no app at that address.`, { stays: true });
        else setNotice(t`Couldn't reach quiverlauncher.com. Check your connection and try again.`, { stays: true });
      }
    };
    void follow();
    const listening = native.onLinks(() => void follow());
    return () => void listening.then((stop) => stop());
  }, [client, openApp, setNotice]);
  const discussionNav = useMemo(
    () => ({ openDiscussion, openCommunity, openApp: openAppDiscussions, signIn: () => setSigningIn(true) }),
    [openDiscussion, openCommunity, openAppDiscussions],
  );
  // An app's Tags menu asks for the player's tags, in Settings' Library section (tag-settings.tsx).
  useEffect(() => {
    const manage = () => open({ kind: "settings", section: "general" });
    window.addEventListener(MANAGE_TAGS, manage);
    return () => window.removeEventListener(MANAGE_TAGS, manage);
  }, [open]);
  // Library look popover's "Open in Settings" link (library-view.tsx).
  useEffect(() => {
    const onLook = (e: Event) => {
      const part = (e as CustomEvent<"library" | "cards">).detail;
      open({ kind: "settings", section: "look", anchor: part === "cards" ? "library-cards" : "library-look" });
    };
    window.addEventListener(LOOK_SETTINGS, onLook);
    return () => window.removeEventListener(LOOK_SETTINGS, onLook);
  }, [open]);
  // Settings' Cloud saves lists apps, and each can ask for its page (cloud-saves-page.tsx).
  useEffect(() => {
    const page = (e: Event) => openApp((e as CustomEvent<Entry>).detail);
    window.addEventListener(OPEN_APP, page);
    return () => window.removeEventListener(OPEN_APP, page);
  }, [openApp]);
  useEffect(() => {
    window.addEventListener(OPEN_MEMBERSHIP, openMembership);
    return () => window.removeEventListener(OPEN_MEMBERSHIP, openMembership);
  }, [openMembership]);
  // A library card's list of a game's ports asks for the game's page, with all its ways to play (ways-to-play.tsx).
  useEffect(() => {
    const page = (e: Event) => openGame((e as CustomEvent<GameLink>).detail);
    window.addEventListener(OPEN_GAME, page);
    return () => window.removeEventListener(OPEN_GAME, page);
  }, [openGame]);
  // Read from the stack as shown, not in setStack's updater, which React can run twice.
  const shown = useRef<View[]>([]);
  const goBack = useCallback(() => {
    const left = shown.current.at(-1);
    if (left) ahead.current.push(left);
    setStack((s) => s.slice(0, -1));
  }, []);
  const goForward = useCallback(() => {
    // An app the player added has no page once it's removed: there's no catalog to show it from.
    ahead.current = ahead.current.filter((view) => view.kind !== "app" || !isOwn(view.entry.id) || library.some((i) => i.id === view.entry.id));
    const next = ahead.current.pop();
    if (next) push(next);
  }, [push, library]);
  // Where each of Library and Browse was scrolled to when the player left it: switching back finds it there.
  const tabScroll = useRef<Partial<Record<Tab, number>>>({});
  const scrollTo = useRef<number | null>(null);
  const switchTab = (next: Tab) => {
    if (next !== tab) {
      // Under a page, the tab was where the first page opened from it.
      tabScroll.current[tab] = stack.length ? (covered.current[0]?.y ?? 0) : pageArea().scrollTop;
      scrollTo.current = tabScroll.current[next] ?? 0;
    }
    setTab(next);
    if (next === "browse") setBrowseShown(true);
    setStack([]);
    covered.current = [];
    ahead.current = [];
  };
  const depth = useRef(0);
  useLayoutEffect(() => {
    moves.current++;
    const back = stack.length < depth.current;
    depth.current = stack.length;
    const at = back ? covered.current[stack.length] : undefined;
    // Braces matter: scrollTo returns a Promise in newer WebView2, and an effect's return value is its cleanup.
    pageArea().scrollTo(0, at?.y ?? scrollTo.current ?? 0);
    scrollTo.current = null;
    notifyScreenShown();
    if (at?.focus instanceof HTMLElement && at.focus.isConnected) at.focus.focus({ preventScroll: true });
  }, [stack, tab]);
  // Escape, or a controller's Back, goes back a page; an open dialog takes it instead.
  // Listening from the start puts this ahead of any dialog's own listener, so a dialog closing on the same Escape still counts.
  const pages = useRef(0);
  useLayoutEffect(() => {
    pages.current = stack.length;
    shown.current = stack;
  }, [stack]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && pages.current && !document.querySelector('[role="dialog"]')) goBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goBack]);
  // Forward (spatial.ts): not from under a dialog, a menu or a dropdown's list, which would stay open over the new page.
  useEffect(() => {
    const onForward = () => void (!document.querySelector('[role="dialog"], [role="menu"], [role="listbox"], .menu.floating') && goForward());
    window.addEventListener(FORWARD, onForward);
    return () => window.removeEventListener(FORWARD, onForward);
  }, [goForward]);
  const top = stack.at(-1);
  // A whoosh as the page changes, however it was changed: a top bar page, an app's page opened, back (ui-sound.ts).
  const pageAt = useRef("");
  useEffect(() => {
    const now = `${tab} ${stack.length}`;
    if (pageAt.current && pageAt.current !== now) sound("pageChange");
    pageAt.current = now;
  }, [tab, stack.length]);
  // Browse's front page brought ahead while the player is in the library, once the consoles (its shelves) are known
  // and the library has settled: Browse then shows whole at once (discover.tsx, browse-memory.ts).
  const prefetched = useRef(false);
  useEffect(() => {
    if (prefetched.current || tab !== "library" || !consoles.length || bigTvOn(settings, config)) return;
    const later = window.setTimeout(() => {
      prefetched.current = true;
      void prefetchBrowse({ client, os: config.os, consoles, remember, cardSource: (entry) => browseCardSource(settings.browseCards, entry), rows: settings.discoverRows });
    }, 1500);
    return () => window.clearTimeout(later);
  }, [tab, consoles.length, client]); // eslint-disable-line react-hooks/exhaustive-deps
  // An app's page asked for ahead while the pointer or the focus rests on its card, row or Discover slide a moment, so
  // it opens whole (app-memory.ts): its art (the banner and the icon on it), its ways to play and the apps like it
  // too. Not one the player added, which has no page on the site. Its discussion count and its developer's badges
  // come with its details, so nothing is watched live for a card. The pointer rests 150 ms; the focus longer
  // (FOCUS_REST), so a controller or the keys going along a row ask for the card they stop on, not each one passed.
  const known = useRef({ catalog, cachedArt, library, remember, os: config.os });
  known.current = { catalog, cachedArt, library, remember, os: config.os };
  useEffect(() => {
    let slug: string | undefined;
    let later = 0;
    let scrolling = false;
    let scrollSettle = 0;
    let laterFromFocus = false;
    let lastX = -1;
    let lastY = -1;
    const pauseForScroll = (e: Event) => {
      scrolling = true;
      window.clearTimeout(scrollSettle);
      scrollSettle = window.setTimeout(() => {
        scrolling = false;
      }, 300);
      // Cancel pointer hover prefetches during wheel/scroll, and cancel any prefetch on explicit wheel input,
      // but keep a keyboard/controller focus prefetch alive when `.focus()` itself scrolls the card into view.
      if (e.type === "wheel" || !laterFromFocus) {
        slug = undefined;
        laterFromFocus = false;
        window.clearTimeout(later);
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      const moved = Boolean(e.movementX || e.movementY) || (lastX >= 0 && Math.hypot(e.clientX - lastX, e.clientY - lastY) >= 2);
      lastX = e.clientX;
      lastY = e.clientY;
      if (scrolling && moved) {
        scrolling = false;
        window.clearTimeout(scrollSettle);
        rest(e);
      }
    };
    const rest = (e: Event) => {
      // Ignore synthetic pointerover fired as cards slide under a resting cursor during wheel/scroll.
      if (e.type === "pointerover" && scrolling) return;
      const fromFocus = e.type === "focusin";
      const wait = fromFocus ? FOCUS_REST : POINTER_REST;
      // A game's page too, from a link to it (an app's "Based on", its ways to play).
      const game = e.target instanceof Element ? e.target.closest("button[data-game]")?.getAttribute("data-game") : null;
      const at = e.target instanceof Element ? e.target.closest(".entry-card[data-slug], .sidebar-row[data-slug], .featured-slide[data-slug], .port-row[data-slug]")?.getAttribute("data-slug") : null;
      const key = game ? `game:${game}` : at ?? undefined;
      if (key === slug) return;
      slug = key;
      laterFromFocus = false;
      window.clearTimeout(later);
      if (game) {
        laterFromFocus = fromFocus;
        later = window.setTimeout(() => {
          laterFromFocus = false;
          prefetchGame(client, game);
        }, wait);
      }
      if (!at || game) return;
      laterFromFocus = fromFocus;
      later = window.setTimeout(() => {
        laterFromFocus = false;
        const { catalog, cachedArt, library, remember, os } = known.current;
        // Browse's cards are all the catalog's; the library's may be the player's own.
        const item = library.find((i) => i.slug === at);
        if (item && isOwn(item.id)) return;
        prefetchApp(client, at);
        const listed = (item && catalog[item.id]) || keptEntry(at);
        if (!listed) return;
        // As the page shows it: with the player's own name and artwork.
        const entry = withOverrides(listed, item?.overrides, cachedArt);
        const hero = entry.libraryArt?.hero || entry.libraryArt?.header;
        if (hero) warmImage(launcherHero(hero)[0]);
        const icon = entry.artwork ?? entry.libraryArt?.logo;
        if (icon) warmImage({ src: icon });
        prefetchWaysToPlay({ client, remember }, entry);
        prefetchMoreLikeThis(client, entry, os);
      }, wait);
    };
    document.addEventListener("pointerover", rest);
    document.addEventListener("focusin", rest);
    window.addEventListener("wheel", pauseForScroll, { capture: true, passive: true });
    window.addEventListener("scroll", pauseForScroll, { capture: true, passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      window.clearTimeout(later);
      window.clearTimeout(scrollSettle);
      document.removeEventListener("pointerover", rest);
      document.removeEventListener("focusin", rest);
      window.removeEventListener("wheel", pauseForScroll, { capture: true });
      window.removeEventListener("scroll", pauseForScroll, { capture: true });
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, [client]);
  // The cards of the screen that shows come in (motion.ts): Discover or a stacked page, NOT when returning to Library
  // (where instant restoration lets you immediately see the card you left off on).
  const main = useRef<HTMLElement>(null);
  const tabLayer = useRef<HTMLDivElement>(null);
  const screenKey = top ? viewKey(top) : `tab:${tab}`;
  useEnterOnChange(() => (top ? main.current?.querySelector(":scope > .page-layer:not([hidden])") : tab === "browse" ? tabLayer.current : null), screenKey);
  // Its focus there as it's first drawn, the controller's hints with it, when what had the focus went with the screen
  // before (spatial.ts).
  useLayoutEffect(focusShownPage, [top ? viewKey(top) : `tab:${tab}`]); // eslint-disable-line react-hooks/exhaustive-deps
  // Usage data: the screen shown, a catalog app's or game's by its slug (never one the player added).
  const screen = !top ? tab : top.kind === "app" ? `app:${isOwn(top.entry.id) ? "" : top.entry.slug}` : top.kind === "game" ? `game:${top.game.slug}` : top.kind;
  useEffect(() => {
    const [name, slug] = screen.split(":");
    trackScreen({ screen: name, ...(slug !== undefined ? { slug: slug || null } : {}) });
  }, [screen]);
  useEffect(() => void (adding && trackScreen({ screen: "add_app" })), [adding]);
  useEffect(() => void (signingIn && trackScreen({ screen: "sign_in" })), [signingIn]);
  const query = search.trim();
  const searched = shorten(query);
  const listName = tab === "library" ? t`Library` : query ? t`Back to results for “${searched}”` : t({ message: "Discover", comment: "The tab with the catalog of apps" });
  /** What Back on the page at `i` returns to. */
  const backFrom = (i: number) => {
    const below = stack[i - 1];
    return !below
      ? listName
      : below.kind === "app"
        ? below.entry.projectName
        : below.kind === "game"
          ? (below.game.title ?? t`Back`)
          : below.kind === "downloads"
            ? t`Downloads`
            : below.kind === "community"
              ? t`Community`
              : below.kind === "membership"
                ? t`Quiver Plus`
                : t`Settings`;
  };
  // The Sidebar layout's foot says how downloads are going, in place of the strip.
  const { view: libraryView, set: setLibraryView, picked: pickedLayout } = useLibraryView();
  const sidebarFits = useSidebarFits();
  // The settings the layout showing has: its own Background music, Interface sounds and Mouse and rows, or the global
  // ones (layout-settings.ts). Top bar's Sound button mutes both music and interface sounds together.
  const here = forLayout(settings, pickedLayout);
  const muted = Boolean(settings.soundMuted);
  useEffect(() => {
    setMusic(muted ? { ...here, musicOff: true } : here);
    setUiSounds(muted ? { ...here, uiSoundsOff: true } : here);
  }, [here, muted]);
  // Windows (Settings → Sounds): quiet background music and/or interface sounds while another app outputs audio.
  const hasMusic = !muted && !here.musicOff && musicQueue(here.music, here.musicPlaylist).length > 0;
  const othersMusic = Boolean(settings.quietOthersMusic) && hasMusic;
  const othersSounds = !muted && !here.uiSoundsOff && Boolean(settings.quietOthersSounds);
  const quietForOthers = config.os === "windows" && (othersMusic || othersSounds);
  const resumeMs = Math.max(0, (settings.quietOthersResume ?? 2) * 1000);
  useEffect(() => {
    if (!quietForOthers) {
      musicForOthers(false);
      setOthersPlaying(false);
      return;
    }
    let live = true;
    let asking = false;
    let lastHeard = 0;
    const apply = (heard: boolean) => {
      if (!live) return;
      if (heard) lastHeard = Date.now();
      const on = heard || (lastHeard > 0 && Date.now() - lastHeard < resumeMs);
      musicForOthers(on && othersMusic);
      setOthersPlaying(on && othersSounds);
    };
    const poll = () => {
      if (asking || (!here.musicUnfocused && (document.visibilityState === "hidden" || !document.hasFocus()))) return;
      asking = true;
      native
        .otherAudioPlaying()
        .then(apply, () => apply(false))
        .finally(() => {
          asking = false;
        });
    };
    poll();
    const timer = window.setInterval(poll, 1000);
    return () => {
      live = false;
      window.clearInterval(timer);
      musicForOthers(false);
      setOthersPlaying(false);
    };
  }, [quietForOthers, othersMusic, othersSounds, here.musicUnfocused, resumeMs]);
  // Settings → Navigation → Mouse hover: On Row Scroll and On Card attributes.
  const hoverOff = Boolean(here.rowWheelCards && !here.rowWheelVertical);
  const pickOff = Boolean(!here.rowWheelVertical && here.rowHoverOff);
  useEffect(() => void document.documentElement.toggleAttribute("data-hover-off", hoverOff), [hoverOff]);
  useEffect(() => void document.documentElement.toggleAttribute("data-hover-pick-off", pickOff), [pickOff]);
  // The top bar's List, Grid and Simple buttons: one on at a time, its layout taking over; turned off, the layout before
  // it comes back (or, none known, Grid, or for Grid itself List, or Simple where List doesn't fit).
  const lastLayout = useRef<Layout | null>(null);
  const [sidebarPick, setSidebarPick] = useState<{ id: string; seq: number }>();
  const applyLayout = (l: Layout) => {
    if (l === "sidebar" && top?.kind === "app") {
      setSidebarPick((prev) => ({ id: top.entry.id, seq: (prev?.seq ?? 0) + 1 }));
    }
    if (tab !== "library" || stack.length > 0) switchTab("library");
    setLibraryView({ layout: l });
  };
  const toggleLayout = (l: Layout) => {
    if (pickedLayout !== l) {
      lastLayout.current = pickedLayout;
      return applyLayout(l);
    }
    if (tab !== "library" || stack.length > 0) return applyLayout(l);
    let back = lastLayout.current && lastLayout.current !== l ? lastLayout.current : l === "grid" ? "sidebar" : "grid";
    if (back === "sidebar" && !sidebarFits) back = l === "grid" ? "row" : "grid";
    lastLayout.current = l;
    applyLayout(back);
  };
  const strip = !(tab === "library" && libraryView.layout === "sidebar" && sidebarFits);
  const action = useCallback((entry: Entry) => <Action entry={entry} />, []);
  // Library and Browse, made again only when what's passed to them changes: not each time the window draws (a page
  // opened over them, the tab switched), which made every card of theirs again (kept-screen.tsx).
  const switchTabNow = useRef(switchTab);
  useLayoutEffect(() => void (switchTabNow.current = switchTab));
  const toBrowse = useCallback(() => switchTabNow.current("browse"), []);
  const addApp = useCallback(() => setAdding(true), []);
  const signIn = useCallback(() => setSigningIn(true), []);
  const sidebarDownloads = useMemo(() => <SidebarDownloads onOpen={openDownloads} />, [openDownloads]);
  const libraryPage = useCallback(
    (entry: Entry) => (
      <ErrorBoundary fallback={(error) => <PageProblem error={error} />}>
        <AppPage entry={entry} onOpenGame={openGame} onOpenApp={openApp} onOpenDeveloper={openDeveloper} onSignIn={signIn} onOpenSyncSettings={openSavesSettings} />
      </ErrorBoundary>
    ),
    [openGame, openApp, openDeveloper, signIn, openSavesSettings],
  );
  const libraryScreen = useMemo(
    () => <LibraryPage onOpen={openApp} onBrowse={toBrowse} onAdd={addApp} onSignIn={signIn} downloads={sidebarDownloads} action={action} page={libraryPage} selectedApp={sidebarPick} />,
    [openApp, toBrowse, addApp, signIn, sidebarDownloads, action, libraryPage, sidebarPick],
  );
  const browseScreen = useMemo(
    () => <BrowsePage onOpen={openApp} onOpenGame={openGame} search={search} onSearch={setSearch} searchSort={searchSort} onSearchSort={setSearchSort} kept={browseKept} onKeep={setBrowseKept} jump={browseJump} moves={moves} />,
    [openApp, openGame, search, setSearch, searchSort, browseKept, browseJump],
  );
  const downloadAction = (entry: Entry) => <Action entry={entry} reasonElsewhere />;
  // Without the system's title bar, the top bar's empty space moves the window.
  const { buttons, maximized } = useWindowButtons();
  const topBar = useRef<HTMLElement>(null);
  const [topBarOverflow, setTopBarOverflow] = useState<TopBarOverflow>({ ids: [], badges: {}, busy: false });
  useTopBarFit(topBar, setTopBarOverflow);
  const [overflowMenu, setOverflowMenu] = useState<{ x: number; y: number } | null>(null);
  const closeOverflowMenu = useCallback(() => setOverflowMenu(null), []);
  // Close the overflow menu automatically if widening the window restores all buttons into the bar.
  useEffect(() => {
    if (!topBarOverflow.ids.length && overflowMenu) setOverflowMenu(null);
  }, [topBarOverflow.ids.length, overflowMenu]);
  // Community, Downloads or Settings open: their button is the one lit, not the tab under them as well.
  const pageOpen = top?.kind === "community" || top?.kind === "downloads" || top?.kind === "settings";
  // A right-click on the top bar past its tabs: its buttons' pages and actions, shown or not (top-bar-buttons.tsx).
  const [topBarMenu, setTopBarMenu] = useState<{ x: number; y: number } | null>(null);
  const closeTopBarMenu = useCallback(() => setTopBarMenu(null), []);
  const accountUser = useAccount().user;
  const signedIn = Boolean(accountUser);
  // The top bar's Theme button: the system's, then light, then dark, and round again.
  const nextTheme = () => setSettings({ ...settings, theme: settings.theme === undefined ? "light" : settings.theme === "light" ? "dark" : undefined });
  const themeName =
    settings.theme === "light"
      ? t({ message: "Theme: light", comment: "Top bar's Theme button, now light; pressed, it goes dark" })
      : settings.theme === "dark"
        ? t({ message: "Theme: dark", comment: "Top bar's Theme button, now dark; pressed, it follows the system" })
        : t({ message: "Theme: same as the system", comment: "Top bar's Theme button, now following the system; pressed, it goes light" });
  const isFullscreen = Boolean(settings.fullscreen || config.gameMode);
  const toggleFullscreen = () => {
    if (config.gameMode) return;
    const next = !settings.fullscreen;
    setSettings({ ...settings, fullscreen: next || undefined });
    void native.setFullscreen(next, Boolean(settings.systemTitleBar));
  };
  const toggleSoundMute = () => setSettings({ ...settings, soundMuted: settings.soundMuted ? undefined : true });
  const bigTv = bigTvOn(settings, config);
  const desktopTv = desktopTvOn(settings, config);
  // Desktop TV has its own topbar styling without the sliding pad underline; clear it immediately on entry so
  // no stale translated `.topbar-slider` remains.
  useLayoutEffect(() => {
    if (desktopTv) setPadLook(false);
  }, [desktopTv]);
  const topBarAct = (b: TopBarButton) => {
    if (b === "account") return signedIn ? void native.openUrl(`${SITE}/account`) : setSigningIn(true);
    if (b === "layout" || b === "grid" || b === "row") return toggleLayout(LAYOUT_OF[b]);
    if (b === "tv") return setTv(!desktopTv);
    if (b === "fullscreen") return toggleFullscreen();
    if (b === "sound") return toggleSoundMute();
    if (b === "theme") return nextTheme();
    if (b === "community") return openCommunity();
    if (b === "announcements") return setAnnouncementsOpen(true);
    if (b === "downloads") return openDownloads();
  };
  // Play the library entrance only once on initial cold boot — returning from Discover or an App Page restores
  // the library immediately at your exact scroll position without re-animating cards or cloning the library DOM.
  const libraryShown = tab === "library" && !top;
  const libraryEntered = useRef(false);
  useLayoutEffect(() => {
    const layer = tabLayer.current;
    if (!libraryShown || !layer || libraryEntered.current) return;
    libraryEntered.current = true;
    return enterLibrary(layer);
  }, [libraryShown]);
  const brandHome = settings.topBarHome ?? "icon";
  const brandIconOnly = brandHome === "icon";
  return (
    <DiscussionNavProvider value={discussionNav}>
    <div className={`${desktopTv ? "tv-mode " : ""}shell fixed inset-0 flex flex-col overflow-x-auto overflow-y-hidden bg-bg [--gutter:clamp(24px,3.5vw,56px)] max-[600px]:[--gutter:14px]`}>
      {resizeEdges(config.os, buttons, maximized) && <ResizeEdges />}
      <header
        ref={topBar}
        className={`${buttons === "none" ? "topbar" : "topbar with-window-controls"} relative z-5 flex flex-none items-center ${desktopTv ? "gap-2.5 py-3 pl-4" : "gap-2 py-2.5 pl-3.5"} ${
          buttons === "none" ? "pr-2.5" : "pr-0"
        } min-[521px]:min-w-max max-[520px]:flex-wrap max-[520px]:justify-end max-[520px]:gap-x-1 max-[520px]:gap-y-2 max-[520px]:pr-2.5 data-[compact=1]:gap-1 data-[compact=2]:gap-1 data-[compact=3]:gap-0.5`}
        data-color={settings.topBarColor ?? "match"}
        onMouseDown={buttons === "window" ? (e) => moveWindow(e, movesByPage(config.x11, maximized), maximized) : undefined}
        onContextMenu={(e) => {
          // Past the tabs, not on the window's buttons.
          const tabs = e.currentTarget.querySelector("nav");
          if (!tabs || e.clientX <= tabs.getBoundingClientRect().right || (e.target as Element).closest(".window-controls")) return;
          e.preventDefault();
          setTopBarMenu({ x: e.clientX, y: e.clientY });
        }}
      >
        {/* As on the website; it goes to the library. For a mouse: the Library tab beside it does the same for the d-pad and Tab. */}
        {/* Unless the player hid it, or kept just its icon (Settings → Top Bar's Home button). */}
        {brandHome !== "none" && (
          <button
            className={`brand${brandIconOnly ? " icon-only" : ""} mr-2 min-[521px]:[[data-compact="3"]_&]:mr-2.5 flex shrink-0 items-center gap-2.5 p-0 max-[520px]:mr-auto`}
            tabIndex={-1}
            aria-label={t`Quiver Launcher: go to your library`}
            onClick={() => switchTab("library")}
          >
            <img src="/quiver-icon-96.png" alt="" width="40" height="40" className="size-9 max-[760px]:size-[34px]" />
            <span
              className={
                brandIconOnly
                  ? "hidden"
                  : 'flex items-center gap-3 text-[24px] font-bold tracking-[-1px] max-[760px]:text-[20px] max-[600px]:hidden max-[520px]:flex max-[520px]:text-[20px] max-[380px]:hidden [[data-compact="2"]_&]:hidden [[data-compact="3"]_&]:hidden'
              }
            >
              Quiver<span className="brand-label border-l border-line-strong pl-3 text-[length:var(--size-11)] font-semibold tracking-[0.06em] text-muted max-[760px]:hidden [[data-compact]_&]:hidden">LAUNCHER</span>
            </span>
          </button>
        )}
        {/* data-tabs: a controller's shoulder buttons go between them (spatial.ts). */}
        <nav
          data-tabs
          className={`mr-auto flex gap-1 pr-2 ${brandHome === "full" ? "ml-[clamp(0px,1.5vw,20px)]" : "ml-0"} max-[520px]:order-1 max-[520px]:m-0 max-[520px]:basis-full max-[520px]:pr-0 [[data-compact="1"]_&]:ml-0 [[data-compact="2"]_&]:ml-0 [[data-compact="3"]_&]:ml-0 [[data-compact="3"]_&]:pr-1`}
        >
          <button
            className={`${tab === "library" && !pageOpen && top?.kind !== "game" ? "active " : ""}relative inline-flex h-9 items-center gap-[7px] rounded-lg px-3.5 font-medium text-text-3 transition-[background-color,color] duration-180 hover:bg-field hover:text-strong [&.active]:bg-field [&.active]:text-strong [&>svg]:transition-colors [&>svg]:duration-180 [&.active>svg]:text-accent after:absolute after:inset-x-3 after:bottom-px after:h-0.5 after:scale-x-0 after:rounded after:bg-[color-mix(in_srgb,var(--text-3)_40%,transparent)] after:opacity-0 after:transition-[transform,opacity] after:duration-180 after:content-[''] hover:after:scale-x-100 hover:after:opacity-100 [&.active]:after:scale-x-100 [&.active]:after:bg-accent [&.active]:after:opacity-100 max-[520px]:flex-1 max-[520px]:justify-center [[data-compact="1"]_&]:px-2.5 [[data-compact="2"]_&]:px-2.5 [[data-compact="3"]_&]:h-8 [[data-compact="3"]_&]:px-2 [[data-color="match"]_&]:bg-transparent [[data-pad-look]_&]:isolate [[data-pad-look]_&]:bg-transparent [[data-pad-look]_&]:transition-none [[data-pad-look]_&]:after:hidden [[data-pad-look]_&>svg]:transition-none [[data-pad-look][data-heading]_&]:[&.active:not([data-heading])]:text-text-3 [[data-pad-look][data-heading]_&]:[&.active:not([data-heading])>svg]:text-inherit [[data-pad-look][data-heading]_&]:data-[heading]:text-strong [[data-pad-look][data-heading]_&]:data-[heading]:[&>svg]:text-accent`}
            aria-current={tab === "library" && !top ? "page" : undefined}
            onClick={() => switchTab("library")}
          >
            <Library size={16} aria-hidden="true" /> <Trans>Library</Trans> <span className='count ml-0.5 text-xs text-muted [[data-compact="3"]_&]:hidden'>{library.length}</span>
          </button>
          <button
            className={`${(tab === "browse" && !pageOpen) || top?.kind === "game" ? "active " : ""}relative inline-flex h-9 items-center gap-[7px] rounded-lg px-3.5 font-medium text-text-3 transition-[background-color,color] duration-180 hover:bg-field hover:text-strong [&.active]:bg-field [&.active]:text-strong [&>svg]:transition-colors [&>svg]:duration-180 [&.active>svg]:text-accent after:absolute after:inset-x-3 after:bottom-px after:h-0.5 after:scale-x-0 after:rounded after:bg-[color-mix(in_srgb,var(--text-3)_40%,transparent)] after:opacity-0 after:transition-[transform,opacity] after:duration-180 after:content-[''] hover:after:scale-x-100 hover:after:opacity-100 [&.active]:after:scale-x-100 [&.active]:after:bg-accent [&.active]:after:opacity-100 max-[520px]:flex-1 max-[520px]:justify-center [[data-compact="1"]_&]:px-2.5 [[data-compact="2"]_&]:px-2.5 [[data-compact="3"]_&]:h-8 [[data-compact="3"]_&]:px-2 [[data-color="match"]_&]:bg-transparent [[data-pad-look]_&]:isolate [[data-pad-look]_&]:bg-transparent [[data-pad-look]_&]:transition-none [[data-pad-look]_&]:after:hidden [[data-pad-look]_&>svg]:transition-none [[data-pad-look][data-heading]_&]:[&.active:not([data-heading])]:text-text-3 [[data-pad-look][data-heading]_&]:[&.active:not([data-heading])>svg]:text-inherit [[data-pad-look][data-heading]_&]:data-[heading]:text-strong [[data-pad-look][data-heading]_&]:data-[heading]:[&>svg]:text-accent`}
            aria-current={tab === "browse" && !top ? "page" : undefined}
            onClick={() => switchTab("browse")}
          >
            <Compass size={16} aria-hidden="true" /> <Trans comment="The tab with the catalog of apps">Discover</Trans>
            {catalogTotal !== undefined && <span className='count ml-0.5 text-xs text-muted [[data-compact="3"]_&]:hidden'>{catalogTotal}</span>}
          </button>
        </nav>
        {/* The line under the open page while a controller's in use (top-bar-look.ts): here from the start, as putting it on the page restyled every card. */}
        <span className="topbar-slider pointer-events-none absolute top-0 left-0 z-[2] h-0.5 rounded bg-accent opacity-0 will-change-transform [[data-pad-look]_&]:m-0" aria-hidden="true" />
        {/* In the player's order, those they hid left out (Settings → General → Top Bar). */}
        {topBarOrder(settings.topBarOrder).map((b) => {
          if (!topBarShows(topBarHidden(settings.topBarHidden, config.os), b)) return null;
          // Settings → Top Bar's Layout switch: List, Grid and Simple as one switch, in Change layout's place (its chip there
          // stands for it); Simple's own button none.
          if (topBarLayoutTabsOn(settings.topBarLayoutTabs) && (b === "layout" || b === "grid" || b === "row")) {
            if (desktopTv || b !== "layout" || tab !== "library") return null;
            const tabs: [Layout, string, ReactNode][] = [
              ...(sidebarFits ? [["sidebar", t({ message: "List", comment: "Top bar's layout switch: the library as a list" }), <PanelLeft size={16} />] as [Layout, string, ReactNode]] : []),
              ["grid", t({ message: "Grid", comment: "Top bar's layout switch: the library as a grid" }), <LayoutGrid size={16} />],
              ["row", t({ message: "Simple", comment: "Top bar's layout switch: the library's Simple layout, one row" }), <Gamepad size={16} />],
            ];
            return (
              <div
                key="layout-tabs"
                data-topbar-item="layout-tabs"
                data-topbar-tier="1"
                className='layout-tabs flex h-9 flex-none items-center gap-0.5 rounded-lg bg-field p-[3px] [[data-compact="3"]_&]:h-8 data-[topbar-overflow]:hidden'
                role="group"
                aria-label={t({ message: "Library layout", comment: "Top bar's layout switch: List, Grid and Simple" })}
              >
                {tabs.map(([layout, says, icon]) => (
                  <button
                    key={layout}
                    type="button"
                    className='grid h-[30px] w-[30px] cursor-pointer place-items-center rounded-md border-0 bg-transparent p-0 text-text-2 transition-[background-color,color,box-shadow] duration-180 hover:text-strong aria-pressed:bg-[var(--segment-on)] aria-pressed:text-accent aria-pressed:shadow-[0_1px_3px_var(--card-shadow),inset_0_0_0_1px_var(--line-strong)] [[data-compact="3"]_&]:h-[26px] [[data-compact="3"]_&]:w-[26px]'
                    aria-pressed={pickedLayout === layout}
                    aria-label={says}
                    title={says}
                    onClick={() => applyLayout(layout)}
                  >
                    {icon}
                  </button>
                ))}
              </div>
            );
          }
          // A line the player put between buttons.
          if (isDivider(b)) return <span key={b} className='topbar-divider mx-1 h-4 w-px flex-none self-center bg-line-strong [[data-compact="1"]_&]:mx-0.5 [[data-compact="2"]_&]:mx-0.5 [[data-compact="3"]_&]:hidden' aria-hidden="true" />;
          // Its name beside its icon, where the player asked for names.
          const pageBtn = isPageButton(b);
          const name = (pageBtn ? (settings.topBarPageNames ?? true) : settings.topBarNames) ? topBarLabel(b) : undefined;
          const nameText = name && <span className={pageBtn ? TOPBAR_PAGE_NAME_CLASS : TOPBAR_ACTION_NAME_CLASS}>{name}</span>;
          switch (b) {
            case "account":
              return <AccountButton key={b} onSignIn={() => setSigningIn(true)} onEditAvatar={() => setEditingAvatar(true)} onMembership={openMembership} named={Boolean(name)} />;
            case "layout":
            case "grid":
            case "row": {
              // List, Grid and Simple, each its own button (Settings → Top Bar), one on at a time: pressed, its layout
              // takes over the library; pressed again, the one before comes back (toggleLayout). Not in TV mode, whose
              // look is its own; List none where the sidebar doesn't fit (a phone).
              const layout = LAYOUT_OF[b];
              const on = pickedLayout === layout;
              const says = b === "layout" ? t({ message: "List", comment: "Top bar's layout switch: the library as a list" }) : b === "grid" ? t({ message: "Grid", comment: "Top bar's layout switch: the library as a grid" }) : t({ message: "Simple", comment: "Top bar's layout switch: the library's Simple layout, one row" });
              const pressedSvg = b === "layout" ? "aria-pressed:text-accent aria-pressed:[&_svg_rect]:fill-current aria-pressed:[&_svg_rect]:[fill-opacity:0.35]" : b === "grid" ? "aria-pressed:text-accent aria-pressed:[&_svg_rect]:fill-current" : "aria-pressed:text-accent";
              return (
                !desktopTv &&
                tab === "library" &&
                (b !== "layout" || sidebarFits) && (
                  <button
                    key={b}
                    type="button"
                    data-topbar-item={b}
                    data-topbar-tier="1"
                    className={`${topbarIconClass(b === "layout" ? "layout-button" : b === "grid" ? "grid-button" : "row-button", Boolean(name))} ${pressedSvg}`}
                    aria-label={says}
                    aria-pressed={on}
                    title={says}
                    onClick={() => toggleLayout(layout)}
                  >
                    {b === "layout" ? <PanelLeft size={18} /> : b === "grid" ? <LayoutGrid size={18} /> : <Gamepad size={18} />}
                    {nameText}
                  </button>
                )
              );
            }
            case "fullscreen":
              if (!fullscreenToggles(config)) return null;
              return (
                <button
                  key={b}
                  type="button"
                  data-topbar-item={b}
                  data-topbar-tier="1"
                  className={topbarIconClass("fullscreen-button", Boolean(name))}
                  aria-label={isFullscreen ? t`Exit full screen` : t`Full screen`}
                  aria-pressed={isFullscreen}
                  title={isFullscreen ? t`Exit full screen` : t`Full screen`}
                  onClick={toggleFullscreen}
                >
                  {isFullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
                  {nameText}
                </button>
              );
            case "sound":
              return (
                <button
                  key={b}
                  type="button"
                  data-topbar-item={b}
                  data-topbar-tier="1"
                  className={`${topbarIconClass("sound-button", Boolean(name))}${muted ? " text-muted" : ""}`}
                  aria-label={muted ? t`Unmute Quiver` : t`Mute Quiver`}
                  aria-pressed={muted}
                  title={muted ? t`Unmute Quiver` : t`Mute Quiver`}
                  onClick={toggleSoundMute}
                >
                  {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                  {nameText}
                </button>
              );
            case "theme":
              // Day, night or the system's, in turn: its icon the one in use (Settings → Interface's Theme is the same).
              return (
                <button key={b} type="button" data-topbar-item={b} data-topbar-tier="1" className={topbarIconClass("theme-button", Boolean(name))} aria-label={themeName} title={themeName} onClick={nextTheme}>
                  {settings.theme === "light" ? <Sun size={18} /> : settings.theme === "dark" ? <Moon size={18} /> : <MonitorCog size={18} />}
                  {nameText}
                </button>
              );
            case "tv":
              return (
                <button
                  key={b}
                  data-topbar-item={b}
                  data-topbar-tier="1"
                  className={`${topbarIconClass("tv-button", Boolean(name))}${desktopTv ? " text-accent" : ""}`}
                  aria-label={desktopTv ? t`Exit TV mode` : t`TV mode`}
                  aria-pressed={desktopTv}
                  title={desktopTv ? t`Exit Desktop TV mode` : t`TV mode: for a controller, the couch and a Steam Deck`}
                  onClick={() => setTv(!desktopTv)}
                >
                  <Tv size={18} />
                  {nameText}
                </button>
              );
            case "community":
              return <CommunityButton key={b} open={top?.kind === "community"} onOpen={openCommunity} name={name} />;
            case "announcements":
              return <AnnouncementsButton key={b} onOpen={() => setAnnouncementsOpen(true)} name={name} />;
            case "downloads":
              return <DownloadsButton key={b} open={top?.kind === "downloads"} onOpen={openDownloads} name={name} />;
            case "settings": {
              const overflowBadgeTotal = Object.values(topBarOverflow.badges).reduce((sum, n) => sum + n, 0);
              const moreLabel = t({ message: "More buttons", comment: "Top bar overflow button shown when more buttons are enabled than fit in the current window width" });
              return (
                <Fragment key={b}>
                  <button
                    type="button"
                    className={`icon topbar-more relative hidden size-8 flex-none place-items-center rounded-lg border-0 bg-transparent p-0 text-text-2 transition-[background-color,color] duration-150 hover:bg-field hover:text-strong aria-expanded:bg-field aria-expanded:text-strong [[data-has-overflow]_&]:grid [[data-color="match"]_&]:bg-transparent`}
                    aria-label={moreLabel}
                    title={moreLabel}
                    aria-haspopup="menu"
                    aria-expanded={Boolean(overflowMenu)}
                    onPointerDown={(e) => {
                      if (overflowMenu) e.stopPropagation();
                    }}
                    onClick={(e) => {
                      if (overflowMenu) return setOverflowMenu(null);
                      const rect = e.currentTarget.getBoundingClientRect();
                      setOverflowMenu({ x: rect.right, y: rect.bottom + 6 });
                    }}
                  >
                    <MoreHorizontal size={18} aria-hidden="true" />
                    {(overflowBadgeTotal > 0 || topBarOverflow.busy) && (
                      <span
                        className={`pointer-events-none absolute -top-0.5 -right-0.5 rounded-full bg-accent text-center text-[11px] font-bold text-on-accent ${
                          overflowBadgeTotal > 0 ? "h-4 min-w-4 px-1 leading-4" : "size-2"
                        }`}
                        aria-hidden="true"
                      >
                        {overflowBadgeTotal > 0 ? (overflowBadgeTotal > 99 ? "99+" : overflowBadgeTotal) : null}
                      </span>
                    )}
                  </button>
                  <button className={topbarPageBtnClass("settings-button", top?.kind === "settings", Boolean(name))} aria-label={t`Settings`} title={t`Settings`} aria-current={top?.kind === "settings" ? "page" : undefined} onClick={openSettings}>
                    <SettingsIcon size={18} />
                    {nameText}
                  </button>
                </Fragment>
              );
            }
          }
        })}
        {desktopTv && (
          <div className="desktop-tv-bar ml-1 flex flex-none items-center gap-2">
            <DesktopTvClock />
            <button
              type="button"
              className="exit-desktop-tv inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line-strong bg-field px-2.5 text-xs font-semibold whitespace-nowrap text-strong transition-colors hover:border-accent/60 hover:bg-field-hover"
              onClick={() => setTv(false)}
            >
              <Tv size={14} aria-hidden="true" className="text-accent" />
              <Trans comment="Top bar pill button shown while Desktop TV mode is active to return to normal desktop mode">Exit TV</Trans>
            </button>
          </div>
        )}
        <WindowControls buttons={buttons} maximized={maximized} />
      </header>
      {topBarMenu && (
        <TopBarMenu x={topBarMenu.x} y={topBarMenu.y} active={top?.kind === "community" || top?.kind === "downloads" ? top.kind : undefined} onAct={topBarAct} onSettings={() => open({ kind: "settings", section: "look", anchor: "top-bar" })} onClose={closeTopBarMenu} />
      )}
      {overflowMenu && topBarOverflow.ids.length > 0 && (
        <TopBarOverflowMenu
          x={overflowMenu.x}
          y={overflowMenu.y}
          items={topBarOverflow.ids}
          activePage={top?.kind === "community" || top?.kind === "downloads" ? top.kind : undefined}
          activeLayout={tab === "library" ? pickedLayout : undefined}
          sidebarFits={sidebarFits}
          themeName={themeName}
          accountName={accountUser?.name}
          accountAvatar={accountUser?.avatar}
          badges={topBarOverflow.badges}
          onAct={topBarAct}
          onSettings={() => open({ kind: "settings", section: "look", anchor: "top-bar" })}
          onClose={closeOverflowMenu}
        />
      )}
      <main ref={main} className={`${top ? "app-main " : ""}min-h-0 flex-1`}>
        {/*
          Every page in the stack stays mounted, hidden under the top one, so
          Back finds it as it was left, with the launcher as it was until then
          (KeptLauncher). One that fails shows why and a way back;
          the boundary around them all catches a page failing as it closes, and
          OK brings back the pages still open.
        */}
        <ErrorBoundary
          resetKey={stack.map(viewKey).join(" ")}
          fallback={(error, reset) => {
            const why = error.message;
            return (
              <div className="banner mb-5 flex flex-wrap items-center gap-4 rounded-lg border border-[color-mix(in_srgb,var(--accent)_33%,transparent)] bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] px-4 py-3.5 text-sm" role="alert">
                <p className="flex-[1_1_220px]">
                  <Trans>That page hit a problem as it closed: {why}</Trans>
                </p>
                <button className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--button)] px-3.5 py-[7px] text-[13px] font-medium whitespace-nowrap text-strong shadow-[inset_0_0_0_1px_var(--line-strong)] hover:bg-[var(--button-hover)]" onClick={reset}>
                  <Trans>OK</Trans>
                </button>
              </div>
            );
          }}
        >
          {stack.map((view, i) => (
            <div key={viewKey(view)} className="page-layer" hidden={i !== stack.length - 1}>
              <StickyBack shown={i === stack.length - 1} />
              <KeptLauncher shown={i === stack.length - 1}>
                <ErrorBoundary fallback={(error) => <PageProblem error={error} back={backFrom(i)} onBack={goBack} />}>
                  {view.kind === "app" ? (
                    <AppPage
                      entry={view.entry}
                      at={view.at}
                      navFocus={view.navFocus}
                      back={backFrom(i)}
                      toLibrary={!stack[i - 1] && tab === "library"}
                      toDiscover={!stack[i - 1] && tab === "browse" && !query}
                      onClose={goBack}
                      onHidden={!stack[i - 1] && tab === "browse" ? goBack : undefined}
                      list={stack[i - 1] ? undefined : view.list}
                      onStep={stepTopApp}
                      onOpenGame={openGame}
                      onOpenApp={openApp}
                      onOpenDeveloper={openDeveloper}
                      onSignIn={() => setSigningIn(true)}
                      onOpenSyncSettings={openSavesSettings}
                    />
                  ) : view.kind === "downloads" ? (
                    <DownloadsPage back={backFrom(i)} onBack={goBack} onOpen={openApp} action={downloadAction} />
                  ) : view.kind === "settings" ? (
                    <Suspense fallback={null}>
                      <SettingsPage back={backFrom(i)} onBack={goBack} onRunSetup={() => setSettingUp(true)} onOpen={openApp} start={view.section} anchor={view.anchor} />
                    </Suspense>
                  ) : view.kind === "community" ? (
                    <CommunityPage asked={view} back={backFrom(i)} onBack={goBack} />
                  ) : view.kind === "membership" ? (
                    <Suspense fallback={null}>
                      <MembershipPage back={backFrom(i)} onBack={goBack} onSignIn={signIn} />
                    </Suspense>
                  ) : (
                    <GamePage
                      game={view.game}
                      back={backFrom(i)}
                      toLibrary={!stack[i - 1] && tab === "library"}
                      toDiscover={!stack[i - 1] && tab === "browse" && !query}
                      onBack={goBack}
                      onOpenApp={openApp}
                      onGenreClick={openGenre}
                      action={action}
                    />
                  )}
                </ErrorBoundary>
              </KeptLauncher>
            </div>
          ))}
        </ErrorBoundary>
        {/* Kept mounted under the pages too, so going back keeps the search, filters and scroll. */}
        <div ref={tabLayer} hidden={Boolean(top)}>
          {/* The screen's name for screen readers and heading lists; the top bar's tab shows it to everyone else. */}
          <h1 className="sr-only">{tab === "library" ? <Trans>Library</Trans> : <Trans comment="The tab with the catalog of apps">Discover</Trans>}</h1>
          {/* A download under way always shows how it's going, over whichever banner has its turn. */}
          {strip && <DownloadsStrip onOpen={openDownloads} active offerUpdates={tab === "library"} />}
          {/*
            One banner at a time, the most pressing first (app.css shows only the first that has something to say):
            the usage-data notice, the launcher's update, updates for apps, bringing over Quiver Launcher 3, then the
            newest announcement. Dealing with one shows the next.
          */}
          <div className="banner-stack [&>*+*]:hidden">
            <TelemetryNotice />
            <UpdateBanner />
            {/* The updates waiting: the library's to offer, not Browse's; in TV mode, the Downloads button's count says so. */}
            {strip && tab === "library" && <DownloadsStrip onOpen={openDownloads} active={false} />}
            {/* On Linux: apps on Windows' build that have a Linux one now, whichever way they were updated. */}
            {tab === "library" && <LinuxBuildStrip />}
            {/* Bringing over Quiver Launcher 3: Settings has what comes and the choices it takes. */}
            {((!oldLibrary && Boolean(oldInstalls)) || (oldLibrary !== undefined && !settings.oldLibraryNoticeSeen && config.os !== "android" && config.os !== "ios")) && (
              <Suspense fallback={null}>
                <OldLibrary onOpen={() => open({ kind: "settings", section: "updates", anchor: "v3" })} />
              </Suspense>
            )}
            {/* Once, for a player set up before Game copies: where their ROMs and disc images are. */}
            <GameCopiesNotice onOpen={() => open({ kind: "settings", section: "copies" })} />
            {/* Once, for a player set up before there was a choice: how apps update. */}
            <AppUpdatesNotice onOpen={() => open({ kind: "settings", section: "app-updates" })} />
            {/* Across the window under the top bar in the Sidebar layout, edge to edge. */}
            <AnnouncementBanner edge={!strip} onOpen={() => setAnnouncementsOpen(true)} onOpenApp={openApp} />
          </div>
          {/* Under a page, as the pages under the top one are (above). */}
          <KeptLauncher shown={!top}>
            <KeptScreen shown={tab === "library"}>{libraryScreen}</KeptScreen>
            {(browseShown || tab === "browse") && <KeptScreen shown={tab === "browse"}>{browseScreen}</KeptScreen>}
          </KeptLauncher>
        </div>
      </main>
      <PageScrollbar target={main} screen={`${screenKey}:${libraryView.layout}`} />
      <BackToTop />
      {/* Under signing in, which its last step opens. */}
      {settingUp && (
        <Suspense fallback={null}>
          <Setup
            onClose={(brought) => {
              setSettingUp(false);
              if (brought) switchTab("library");
            }}
            onSignIn={() => setSigningIn(true)}
          />
        </Suspense>
      )}
      {signingIn && <SignIn onClose={() => setSigningIn(false)} />}
      {editingAvatar && accountUser && <ProfilePictureDialog onClose={() => setEditingAvatar(false)} />}
      {announcementsOpen && <AnnouncementsDialog onClose={() => setAnnouncementsOpen(false)} />}
      {adding && <AddApp onClose={() => setAdding(false)} onOpen={openApp} />}
      {!bigTv && <ChooseFile />}
      <UninstallPrompt />
      <RenameFolderPrompt />
      <GameFailedPrompt />
      <RenamePrompt />
      <AddFilesPrompt />
      <ChangeVersion />
      {!bigTv && <ProgramPrompt />}
      {!bigTv && <SaveFolderPrompt />}
      {!bigTv && <SavesFullPrompt onFreeUp={() => open({ kind: "settings", section: "cloud" })} />}
    </div>
    </DiscussionNavProvider>
  );
}

/** Live couch-friendly clock shown in the top bar while Desktop TV mode is active. */
function DesktopTvClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const time = new Intl.DateTimeFormat(i18n.locale, { hour: "numeric", minute: "2-digit" }).format(now);
  return (
    <span className="desktop-tv-clock inline-flex items-center gap-1 px-1.5 text-xs font-semibold tabular-nums text-muted" aria-label={time}>
      <Clock size={13} aria-hidden="true" />
      <span>{time}</span>
    </span>
  );
}

/**
 * Once a page has scrolled a screen or more, a button to go back to its top.
 * Home, and a controller's R3, do the same (rebindable in Settings).
 */
function BackToTop() {
  const [shown, setShown] = useState(false);
  const { settings, config } = useLauncher();
  // Not under fullscreen Big TV mode: its every scroll measured the desktop's page, out of sight under it (app.css).
  const tv = bigTvOn(settings, config);
  useEffect(() => {
    if (tv) return;
    let page = pageArea();
    let threshold = page.clientHeight;
    let was = false;
    const sync = () => {
      if (!page.isConnected) {
        page = pageArea();
        threshold = page.clientHeight;
      }
      const next = page.scrollTop > threshold;
      if (next !== was) {
        was = next;
        setShown(next);
      }
    };
    const onScroll = (e: Event) => {
      if (e.target === page || (page === document.documentElement && e.target === document) || !page.isConnected) sync();
    };
    const onResize = () => {
      if (!page.isConnected) page = pageArea();
      threshold = page.clientHeight;
      sync();
    };
    sync();
    // The page scrolls in its own area (app.css), whose scroll events don't bubble: caught on the way down.
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onResize);
    };
  }, [tv]);
  if (!shown) return null;
  return (
    // A click doesn't take the focus, so it goes up from wherever it was.
    <button
      className="back-to-top fixed right-[calc(var(--gutter)+var(--safe-right))] bottom-[calc(24px+max(var(--safe-bottom),var(--pad-hints,0px)))] z-4 grid size-11 place-items-center rounded-full border border-line-strong bg-panel p-0 text-strong shadow-[0_6px_18px_rgb(0_0_0/0.3)] hover:border-accent hover:text-accent"
      aria-label={t`Back to top`}
      title={t`Back to top`}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => toTop(document.activeElement)}
    >
      <ArrowUp size={20} />
    </button>
  );
}

/** In place of a page that failed: what went wrong, and the way back (none beside the library's sidebar). */
function PageProblem({ error, back, onBack }: { error: Error; back?: string; onBack?: () => void }) {
  return (
    <section className="app-page" role="alert">
      {onBack && (
        <div className="backdrop-inner relative px-[var(--gutter)] pt-[18px] pb-[22px]">
          <button className="back-link inline-flex items-center gap-[7px] self-start bg-transparent py-1 text-[13px] font-medium text-text-2 hover:text-strong focus-visible:text-strong" onClick={onBack}>
            <ArrowLeft size={15} /> {back}
          </button>
        </div>
      )}
      <div className={EMPTY_CLASS}>
        <h2>
          <Trans>This page hit a problem</Trans>
        </h2>
        <p>{error.message}</p>
        {onBack && (
          <button className={BTN_PRIMARY} onClick={onBack}>
            <Trans>Go back</Trans>
          </button>
        )}
      </div>
    </section>
  );
}

function BrowsePage({
  onOpen,
  onOpenGame,
  search,
  onSearch,
  searchSort,
  onSearchSort,
  kept,
  onKeep,
  jump,
  moves,
}: {
  onOpen: (e: Entry, at?: PageAt, list?: AppList) => void;
  onOpenGame: (game: GameLink) => void;
  search: string;
  onSearch: (search: string) => void;
  /** The order picked for the search, which the filters' own (Browse's without one) is kept apart from. */
  searchSort: SearchOrder;
  onSearchSort: (sort: SearchOrder) => void;
  /** The filters the player picked when Browse was last open. */
  kept: KeptBrowse | null;
  onKeep: (kept: KeptBrowse) => void;
  /** A genre pressed on a game's page, or a developer's name on an app's: Discover with that filter alone. */
  jump?: BrowseJump | null;
  /** Goes up as the player goes to another tab or page. */
  moves: { readonly current: number };
}) {
  const { client, config, library, catalog, catalogOffers, offersConfirmed, confirmOffers, remember, consoles, consoleNames, settings, setSettings, jobs } = useLauncher();
  const saved = useAccount().user?.catalogDefaults;
  // As in Quiver Launcher 3, apps already in the library stay out of Browse unless the player asks for them.
  const showOwned = Boolean(settings.browseShowsLibrary);
  const setShowOwned = (on: boolean) => setSettings({ ...settings, browseShowsLibrary: on || undefined });
  const looks = useBrowseCards();
  // The search takes the focus as Browse comes, but not from a dialog over it: the first start's setup, open before
  // Browse has drawn, keeps it on its Next. Not on a phone, where the focus brings up the keyboard over the page each time.
  const takeFocus = useCallback((el: HTMLInputElement | null) => {
    if (el && config.os !== "android" && config.os !== "ios" && !document.querySelector('[role="dialog"]')) el.focus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Apps the player hid from Browse (browse-hidden.ts): out of it as soon as they're hidden, unlike the library's.
  const hidden = useMemo(() => new Set(settings.browseHidden?.map((h) => h.id)), [settings.browseHidden]);
  const [hiddenView, setHiddenView] = useState<HiddenView>("hide");
  const only = hiddenView === "only";
  // Only hidden apps: asked for by themselves, as the catalog's pages could have them anywhere in it, and empty for pages of them.
  const [hiddenApps, setHiddenApps] = useState<Entry[] | null>(null);
  // Their stars by id: an app's own page says them, and its entry doesn't.
  const hiddenStars = useRef<Record<string, number>>({});
  // Refresh's presses, which ask for them again.
  const [reloads, setReloads] = useState(0);
  // Their own, apart from the catalog's: neither list's failure is the other's.
  const [hiddenError, setHiddenError] = useState<string | null>(null);
  useEffect(() => {
    setHiddenError(null);
    if (!only) return setHiddenApps(null);
    let live = true;
    Promise.allSettled((settings.browseHidden ?? []).map((h) => client.app(h.slug))).then((answers) => {
      if (!live) return;
      // One the catalog no longer lists just doesn't show.
      const found = answers.flatMap((a) => (a.status === "fulfilled" ? [a.value.entry] : []));
      if (!found.length && answers.some((a) => a.status === "rejected")) setHiddenError(t`Couldn't reach quiverlauncher.com. Check your connection and try again.`);
      remember(found);
      hiddenStars.current = Object.fromEntries(answers.flatMap((a) => (a.status === "fulfilled" ? [[a.value.entry.id, a.value.repoStats?.stars ?? 0]] : [])));
      setHiddenApps(found);
    });
    return () => void (live = false);
  }, [only, client, reloads]); // eslint-disable-line react-hooks/exhaustive-deps
  // The last one shown again: back to the rest, rather than a view of nothing.
  useEffect(() => {
    if (!hidden.size) setHiddenView("hide");
  }, [hidden.size]);
  const libraryNow = useRef(library);
  libraryNow.current = library;
  // The apps left out: those in the library when their page came. One added since stays, with its badge.
  // The site's catalog filters: the ones saved on the account ("Save as my
  // default" on the website), but the platform starts at what this computer
  // runs ("here"), since only those apps can be installed here.
  const fromSaved = (d?: CatalogDefaults): BrowseFilters => ({
    platforms: ["here"],
    sort: savedSort(d) ?? "added",
    consoles: d?.console ? [d.console] : undefined,
    ...savedNarrowing(d),
  });
  const jumped = ({ genre, developer }: BrowseJump): BrowseFilters => ({
    platforms: ["here"],
    sort: savedSort(saved) ?? "added",
    ...(genre ? { genres: [genre] } : {}),
    ...(developer ? { developer: developer.key } : {}),
  });
  const jumpView = (to: BrowseJump): CatalogView => (to.genre ? "games" : "apps");
  const [chosen, setFilters] = useState(() => (jump ? jumped(jump) : (kept?.filters ?? fromSaved(saved))));
  // What's picked, less what the site has said it no longer offers: that goes from the list, its chips and the sort at
  // once, so a list never says it's narrowed by something the site would ignore.
  const usualSort = savedSort(saved) ?? "added";
  const filters = useMemo(() => {
    const left = offersConfirmed ? offeredOnly(chosen, catalogOffers) : chosen;
    return left.sort === chosen.sort ? left : { ...left, sort: usualSort };
  }, [chosen, offersConfirmed, catalogOffers, usualSort]);
  // The developer filtered by, as their name was on the app's page: the filter has only their key.
  const [developerName, setDeveloperName] = useState(jump ? jump.developer?.name : kept?.developerName);
  const [catalogView, setCatalogViewState] = useState<CatalogView>(() => (jump ? jumpView(jump) : (kept?.view ?? "apps")));
  const gamesMode = catalogView === "games";
  // The tab and Games' subtypes; none for a mix of types no tab has, as an account can have saved.
  const type = categoryOf(filters);
  const groupable = groupsByGame(filters);
  // The games are in the apps' order, or in the one only they have.
  const [byWays, setByWays] = useState(kept?.gameSort === "ways");
  const gameSort: GameCatalogSort = byWays ? "ways" : (filters.sort ?? "added");
  // What's searched for, and its order, once neither has changed for a moment. Spaces alone are no search.
  const typed = search.trim();
  const { text: query, sort: querySort } = useDebounced(useMemo(() => ({ text: typed, sort: searchSort }), [typed, searchSort]), 150);
  const searching = Boolean(query);
  /** An order of a search's as the list shown can have it: by relevance in place of one the site or the apps haven't got. */
  const searchOrder = (sort: SearchOrder): SearchOrder =>
    (sort === "ways" && !gamesMode) || (sort === "stars" && offersConfirmed && !catalogOffers.sorts?.includes("stars")) ? "relevance" : sort;
  // The order each list is asked for and drawn in: the search's while there's one, else Browse's own.
  const askedOrder = searchOrder(querySort);
  const gamesOrder: SearchOrder = searching ? askedOrder : gameSort;
  const appsOrder: Sort | SearchSort = !searching ? (filters.sort ?? "added") : askedOrder === "ways" ? "relevance" : askedOrder;
  const lastJump = useRef<number | null>(jump?.seq ?? null);
  useEffect(() => {
    if (!jump || jump.seq === lastJump.current) return;
    lastJump.current = jump.seq;
    picked.current = true;
    setFilters(jumped(jump));
    setDeveloperName(jump.developer?.name);
    setCatalogViewState(jumpView(jump));
    setHiddenView("hide");
    setSortPicked(undefined);
    setByWays(false);
    requestAnimationFrame(() => pageArea().scrollTo({ top: 0 }));
  }, [jump]); // eslint-disable-line react-hooks/exhaustive-deps
  const setCatalogView = (nextView: CatalogView) => {
    if (nextView === catalogView) return;
    picked.current = true;
    setCatalogViewState(nextView);
    // Only the games have it: not picked again by grouping them again.
    if (nextView === "apps" && searchSort === "ways") onSearchSort("relevance");
    // The other list's own problem isn't this one's.
    setError(null);
  };
  // The grid as Browse last showed it for this search and these filters, a moment ago (browse-memory.ts): shown at
  // once, where it was, rather than asked for again.
  const gridKey = (f: BrowseFilters, sort: SearchOrder, search: string) => JSON.stringify([config.os, search, { ...f, sort }]);
  const gameGridKey = (f: BrowseFilters, sort: SearchOrder, search: string) => JSON.stringify(["games", config.os, search, { ...f, sort }]);
  const [remembered] = useState(() => keptGrid(gridKey(filters, appsOrder, query)));
  const [rememberedGames] = useState(() => keptGameGrid(gameGridKey(filters, gamesOrder, query)));
  const [owned, setOwned] = useState<Set<string>>(() => new Set(remembered?.owned));
  // The same for the Games view's pages: the ways to play in the library when they came.
  const [ownedWays, setOwnedWays] = useState<Set<string>>(() => new Set(rememberedGames?.owned));
  // The account can load after Browse opens: its saved filters apply until the player picks their own.
  const picked = useRef(Boolean(kept || jump));
  useEffect(() => {
    if (!picked.current) setFilters(fromSaved(saved));
  }, [JSON.stringify(saved)]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (next: BrowseFilters) => {
    picked.current = true;
    setFilters(next);
    // Emulators and tools aren't listed by game: back to the apps, and to an order they have.
    if (gamesMode && !groupsByGame(next)) {
      setCatalogView("apps");
      setByWays(false);
    }
    // Another list: from its top.
    if (pageArea().scrollTop > 0) pageArea().scrollTo({ top: 0 });
  };
  // The filters the catalog is asked with: several ticked one after another are one question, not one each.
  const settled = useDebounced(filters, FILTER_PAUSE);
  const [pages, setPages] = useState<Page<Entry>[]>(() => remembered?.pages ?? []);
  const [gamePages, setGamePages] = useState<Page<GameCatalogItem>[]>(() => rememberedGames?.pages ?? []);
  // The search and filters `pages` came with (gridKey). Their cursors go with those alone: the site refuses one with
  // others (400), so the moment between a new filter and its first page, the last list's Show more asks for nothing.
  const [pagesFor, setPagesFor] = useState(() => (remembered ? gridKey(filters, appsOrder, query) : null));
  // The search among those, and the order.
  const [pagesSearch, setPagesSearch] = useState({ text: query, sort: appsOrder });
  const [gamePagesFor, setGamePagesFor] = useState(() => (rememberedGames ? gameGridKey(filters, gamesOrder, query) : null));
  const [gamePagesSearch, setGamePagesSearch] = useState({ text: query, sort: gamesOrder });
  // The one page that may be asked for next: the list's own next cursor, with its search and filters. None while a
  // first page is on its way (a new filter, Refresh, signing in), so a Show more still answering its observer then, or
  // one already gone, asks for nothing.
  const rememberedEnd = remembered?.pages.at(-1);
  const nextUp = useRef<{ key: string; cursor: string } | null>(
    rememberedEnd && !rememberedEnd.isDone && rememberedEnd.nextCursor ? { key: gridKey(filters, appsOrder, query), cursor: rememberedEnd.nextCursor } : null,
  );
  const rememberedGamesEnd = rememberedGames?.pages.at(-1);
  const nextGamesUp = useRef<{ key: string; cursor: string } | null>(
    rememberedGamesEnd && !rememberedGamesEnd.isDone && rememberedGamesEnd.nextCursor
      ? { key: gameGridKey(filters, gamesOrder, query), cursor: rememberedGamesEnd.nextCursor }
      : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!remembered);
  const [gamesLoading, setGamesLoading] = useState(gamesMode && !rememberedGames);
  // Refresh's own first page on its way: its icon turns meanwhile.
  const [refreshing, setRefreshing] = useState(false);
  const [games, setGames] = useState<GameMatch[]>([]);
  // The search whose games are in.
  const [gamesFor, setGamesFor] = useState<string | null>(null);
  // Only the newest request's answer is shown: an older one can arrive after it, and superseded requests are aborted.
  const latest = useRef(0);
  // The search and filters of the list being drawn: set as its first page is asked for.
  const listKey = useRef(gridKey(filters, appsOrder, query));
  const latestGames = useRef(0);
  // The same of the games' list.
  const gamesListKey = useRef(gameGridKey(filters, gamesOrder, query));
  const appsAbort = useRef<AbortController | null>(null);
  const gamesAbort = useRef<AbortController | null>(null);
  // The later pages asked for since this list's first, each once: a page that came is drawn between frames, and the
  // Show more still on the screen meanwhile, seen again as cards push it down, asked for it a second time.
  const askedPages = useRef(new Set<string>());
  // The list on the screen, for one whose answer fails after the player went to the other: it's asked for again on the way back.
  const viewNow = useRef(catalogView);
  viewNow.current = catalogView;
  const askedGamePages = useRef(new Set<string>());

  // The platforms to ask the catalog for: "here" as catalogOs has it, which on Linux is every one (its apps and
  // Windows' run there), narrowed to what runs here once they come (`runs`).
  // With a processor they're named, as the two go together: ARM64 on Linux's or Windows', not on a Mac's.
  const askedOs = filters.platforms?.flatMap((p): (Os | undefined)[] => (p !== "here" ? [p] : config.os === "linux" && filters.archs?.length ? ["linux", "windows"] : [catalogOs(config.os)]));
  const platforms = askedOs?.some((p) => !p) ? undefined : [...new Set(askedOs as Os[])];
  // A whole list as the site last gave it, every page of it, and the question it answers: filters added to it, and
  // another order, are worked out here without asking again (shownFromWhole).
  const whole = useRef<{ client: typeof client; at: number; query: string; filters: CatalogFilters; sort: Sort | SearchSort; entries: Entry[] } | null>(
    rememberedEnd?.isDone ? { client, at: Date.now(), query, filters: { ...filters, platforms }, sort: appsOrder, entries: remembered!.pages.flatMap((p) => p.items) } : null,
  );
  const gamesAsk = JSON.stringify([query, { ...filters, platforms, sort: undefined }]);
  const wholeGames = useRef<{ client: typeof client; at: number; key: string; sort: SearchOrder; items: GameCatalogItem[] } | null>(
    rememberedGamesEnd?.isDone ? { client, at: Date.now(), key: gamesAsk, sort: gamesOrder, items: rememberedGames!.pages.flatMap((p) => p.items) } : null,
  );
  /** Draws the list from the whole one it's part of, when that's at hand and says all it takes. */
  function shownFromWhole(): boolean {
    const have = whole.current;
    if (!have || have.client !== client || have.query !== query || Date.now() - have.at > FRESH_FOR || !narrowsWhole(have.filters, { ...filters, platforms }, have.entries)) return false;
    const sort = appsOrder;
    const inOrder = sort === have.sort;
    // By stars, or how well they match a search, only the site can, as an app's entry says neither.
    if (!inOrder && (sort === "stars" || sort === "relevance")) return false;
    const items = have.entries.filter((e) => matchesFilters(e, onEntries({ ...filters, platforms }), { makers }));
    if (!inOrder && sort !== "stars" && sort !== "relevance") items.sort((a, b) => compareEntries(sort, a, b));
    const key = gridKey(filters, appsOrder, query);
    appsAbort.current?.abort();
    latest.current++;
    listKey.current = key;
    nextUp.current = null;
    const mine = new Set(libraryNow.current.map((i) => i.id));
    setOwned(new Set(items.filter((e) => mine.has(e.id)).map((e) => e.id)));
    setPages([{ items, nextCursor: null, isDone: true }]);
    setPagesFor(key);
    setPagesSearch({ text: query, sort: appsOrder });
    setError(null);
    setLoading(false);
    setRefreshing(false);
    return true;
  }
  /** The same for the games: only another order, as a game doesn't say all its apps are filtered by. */
  function gamesFromWhole(): boolean {
    const have = wholeGames.current;
    if (!have || have.client !== client || have.key !== gamesAsk || Date.now() - have.at > FRESH_FOR) return false;
    const sort = gamesOrder;
    // By stars, or how well they match, only the site can, as for the apps.
    if (sort !== have.sort && (sort === "stars" || sort === "relevance")) return false;
    const key = gameGridKey(filters, gamesOrder, query);
    gamesAbort.current?.abort();
    latestGames.current++;
    gamesListKey.current = key;
    nextGamesUp.current = null;
    setGamePages([{ items: sort === have.sort || sort === "relevance" ? have.items : sortGames(have.items, sort), nextCursor: null, isDone: true }]);
    setGamePagesFor(key);
    setGamePagesSearch({ text: query, sort: gamesOrder });
    setError(null);
    setGamesLoading(false);
    setRefreshing(false);
    return true;
  }
  const makers = Object.fromEntries(consoles.map((c) => [c.id, c.brand]));
  /** Resolves once the site has said it takes these filters and this order; stops `list` if it doesn't. */
  async function taken(asking: Parameters<typeof needsOffer>[0], list: AbortController) {
    if (!needsOffer(asking)) return;
    if (offeredOnly(asking, await confirmOffers()) !== asking) list.abort();
    list.signal.throwIfAborted();
  }
  /** The catalog's first page, or the one after `cursor`; `fresh` (Refresh) asks the site again rather than the webview's cache. */
  function load(cursor?: string | null, fresh = false) {
    const key = gridKey(filters, appsOrder, query);
    // Only the list's own next page, with the search and filters it came with: the site refuses a cursor with others.
    if (cursor && (nextUp.current?.key !== key || nextUp.current.cursor !== cursor)) return;
    if (cursor && askedPages.current.has(cursor)) return;
    if (cursor) askedPages.current.add(cursor);
    else {
      askedPages.current = new Set();
      nextUp.current = null;
      appsAbort.current?.abort();
    }
    const controller = new AbortController();
    if (!cursor) appsAbort.current = controller;
    const request = ++latest.current;
    if (!cursor) {
      listKey.current = key;
      asked.current = { key, client };
      whole.current = null;
      came.current = [];
    }
    const start = () => {
      setLoading(true);
      setRefreshing(fresh);
      setError(null);
    };
    // The next page's spinner between frames: at once, it was a render of the whole page, the front page's shelves and
    // every card so far, that held a scrolling stick still each time. A new search or filter's at once, so what's left
    // of the last one's list (its Show more) goes with it.
    if (cursor) startTransition(start);
    else start();
    // By a filter or an order only some sites take: once the site has said it does. One that can't say now is a list
    // that didn't come, with its Try again, and not every app under the filter's chip. One it doesn't take goes from
    // `filters` with that answer, and the list without it is asked for in this one's place.
    taken({ ...filters, sort: appsOrder }, controller)
      .then(() => client.apps({ ...filters, platforms, search: query, sort: appsOrder, cursor, fresh, limit: BROWSE_PAGE, signal: controller.signal }))
      .then((page) => {
        if (appsAbort.current === controller) appsAbort.current = null;
        if (request !== latest.current) return;
        nextUp.current = page.isDone || !page.nextCursor ? null : { key, cursor: page.nextCursor };
        const before = new Set(came.current.map((e) => e.id));
        came.current = [...came.current, ...page.items.filter((e) => !before.has(e.id))];
        if (page.isDone) whole.current = { client, at: Date.now(), query, filters: { ...filters, platforms }, sort: appsOrder, entries: came.current };
        remember(page.items);
        const mine = new Set(libraryNow.current.map((i) => i.id));
        const left = page.items.filter((e) => mine.has(e.id)).map((e) => e.id);
        // Drawn a little at a time, between frames: a page of cards at once held a scrolling d-pad up a moment on a
        // Steam Deck. Still loading till they're in, so the last page's Show more doesn't ask for them again.
        startTransition(() => {
          setOwned((o) => new Set([...(cursor ? o : []), ...left]));
          // Less any app an earlier page has: a first page from the CDN's file can be some minutes older than the
          // site's next one, and an app whose rating or update moved since comes on both.
          setPages((p) => {
            if (!cursor) return [page];
            // This runs when the transition renders, maybe after another filter's first page was asked for: a page of the old list isn't this one's.
            if (listKey.current !== key) return p;
            const shown = new Set(p.flatMap((q) => q.items.map((e) => e.id)));
            return [...p, { ...page, items: page.items.filter((e) => !shown.has(e.id)) }];
          });
          if (!cursor) {
            setPagesFor(key);
            setPagesSearch({ text: query, sort: appsOrder });
          }
          setLoading(false);
          setRefreshing(false);
        });
      })
      .catch(() => {
        if (appsAbort.current === controller) appsAbort.current = null;
        if (controller.signal.aborted || request !== latest.current) return;
        // Show more asks for it again.
        if (cursor) askedPages.current.delete(cursor);
        else asked.current = null;
        // Another search's list, gone from the screen now, doesn't come back while this one is tried again.
        setPagesFor((listed) => (listed === key ? listed : null));
        if (viewNow.current === "apps") setError(t`Couldn't reach quiverlauncher.com. Check your connection and try again.`);
        setLoading(false);
        setRefreshing(false);
      });
  }
  /** Grouped games catalog first page or next page (Games view). */
  function loadGames(cursor?: string | null, fresh = false) {
    const key = gameGridKey(filters, gamesOrder, query);
    if (cursor && (nextGamesUp.current?.key !== key || nextGamesUp.current.cursor !== cursor)) return;
    if (cursor && askedGamePages.current.has(cursor)) return;
    if (cursor) askedGamePages.current.add(cursor);
    else {
      askedGamePages.current = new Set();
      nextGamesUp.current = null;
      gamesAbort.current?.abort();
    }
    const controller = new AbortController();
    if (!cursor) gamesAbort.current = controller;
    const request = ++latestGames.current;
    if (!cursor) {
      gamesListKey.current = key;
      askedGames.current = { key, client };
      wholeGames.current = null;
      gamesCame.current = [];
    }
    const start = () => {
      setGamesLoading(true);
      setRefreshing(fresh);
      setError(null);
    };
    if (cursor) startTransition(start);
    else start();
    taken({ ...filters, sort: gamesOrder }, controller)
      .then(() => client.gamesCatalog({ ...filters, platforms, search: query, sort: gamesOrder, cursor, fresh, limit: BROWSE_PAGE, signal: controller.signal }))
      .then((page) => {
        if (gamesAbort.current === controller) gamesAbort.current = null;
        if (request !== latestGames.current) return;
        nextGamesUp.current = page.isDone || !page.nextCursor ? null : { key, cursor: page.nextCursor };
        const before = new Set(gamesCame.current.map((g) => g.id));
        gamesCame.current = [...gamesCame.current, ...page.items.filter((g) => !before.has(g.id))];
        if (page.isDone) wholeGames.current = { client, at: Date.now(), key: gamesAsk, sort: gamesOrder, items: gamesCame.current };
        const mine = new Set(libraryNow.current.map((i) => i.id));
        const left = page.items.flatMap((g) => waysOf(g) ?? []).filter((id) => mine.has(id));
        startTransition(() => {
          setOwnedWays((o) => new Set([...(cursor ? o : []), ...left]));
          setGamePages((p) => {
            if (!cursor) return [page];
            // As the apps': a page of the last filters' list isn't this one's.
            if (gamesListKey.current !== key) return p;
            const shown = new Set(p.flatMap((q) => q.items.map((g) => g.id)));
            return [...p, { ...page, items: page.items.filter((g) => !shown.has(g.id)) }];
          });
          if (!cursor) {
            setGamePagesFor(key);
            setGamePagesSearch({ text: query, sort: gamesOrder });
          }
          setGamesLoading(false);
          setRefreshing(false);
        });
      })
      .catch(() => {
        if (gamesAbort.current === controller) gamesAbort.current = null;
        if (controller.signal.aborted || request !== latestGames.current) return;
        if (cursor) askedGamePages.current.delete(cursor);
        else askedGames.current = null;
        // As the apps' list: another search's notes don't come back while this one is tried again.
        setGamePagesFor((listed) => (listed === key ? listed : null));
        if (viewNow.current === "games") setError(t`Couldn't reach quiverlauncher.com. Check your connection and try again.`);
        setGamesLoading(false);
        setRefreshing(false);
      });
  }
  // Asked for once for each search and set of filters (and again for another client: signed in or out), not as
  // Browse opens with the grid it remembered for them; Refresh asks again by itself.
  // The apps and games that came for the list being drawn, all its pages together.
  const came = useRef<Entry[]>(remembered?.pages.flatMap((p) => p.items) ?? []);
  const gamesCame = useRef<GameCatalogItem[]>(rememberedGames?.pages.flatMap((p) => p.items) ?? []);
  const asked = useRef<{ key: string; client: typeof client } | null>(remembered ? { key: gridKey(filters, appsOrder, query), client } : null);
  useEffect(() => {
    // Nor for Only hidden apps, which isn't of the catalog's pages: they're asked for once it's left.
    if (gamesMode || only) return;
    const key = gridKey(filters, appsOrder, query);
    if (asked.current?.key === key && asked.current.client === client) return;
    if (shownFromWhole()) return void (asked.current = { key, client });
    // Not while filters are still being ticked.
    if (settled === filters) load();
  }, [gamesMode, only, query, appsOrder, JSON.stringify(filters), settled, client]); // eslint-disable-line react-hooks/exhaustive-deps
  const askedGames = useRef<{ key: string; client: typeof client } | null>(
    rememberedGames ? { key: gameGridKey(filters, gamesOrder, query), client } : null,
  );
  useEffect(() => {
    if (!gamesMode || only) return;
    const key = gameGridKey(filters, gamesOrder, query);
    if (askedGames.current?.key === key && askedGames.current.client === client) return;
    if (gamesFromWhole()) return void (askedGames.current = { key, client });
    if (settled === filters) loadGames();
  }, [gamesMode, only, query, gamesOrder, JSON.stringify(filters), settled, client]); // eslint-disable-line react-hooks/exhaustive-deps
  // Abort any in-flight first-page fetch on unmount and clear its `asked` guard so a React StrictMode remount retries instead of stranding the spinner.
  useEffect(() => {
    return () => {
      if (appsAbort.current) {
        appsAbort.current.abort();
        appsAbort.current = null;
        asked.current = null;
      }
      if (gamesAbort.current) {
        gamesAbort.current.abort();
        gamesAbort.current = null;
        askedGames.current = null;
      }
    };
  }, []);
  // Kept for the next time Browse opens, once a page is in.
  useEffect(() => {
    if (!loading && !error && pages.length && pagesFor) keepGrid(pagesFor, pages, owned);
  }, [pages, owned, loading, error]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!gamesLoading && !error && gamePages.length && gamePagesFor) keepGameGrid(gamePagesFor, gamePages, ownedWays);
  }, [gamePages, ownedWays, gamesLoading, error]); // eslint-disable-line react-hooks/exhaustive-deps
  // As on the website: games whose titles match the search, above the apps (omitted in Games mode).
  useEffect(() => {
    // As on the website, the last search's games go as soon as the search changes.
    setGames([]);
    setGamesFor(null);
    if (gamesMode || !groupable || query.length < 2) return setGamesFor(query);
    const kept = keptGames(query);
    if (kept) return void (setGames(kept), setGamesFor(query));
    let live = true;
    client.matchingGames(query).then(
      (found) => live && (keepGames(query, found), setGames(found), setGamesFor(query)),
      () => live && (setGames([]), setGamesFor(query)),
    );
    return () => {
      live = false;
    };
  }, [gamesMode, groupable, query, client]);
  /**
   * The app whose page a game card opens: when the game has only one matching app under the active filters, those that
   * hide apps included. None for a game with more, whose card opens the Game page comparing every way to play.
   */
  const appOf = useCallback(
    (game: GameCatalogItem): StepApp | undefined => {
      const id = game.appCount === 1 ? waysOf(game)?.[0] : undefined;
      if (!id) return undefined;
      const single = game.singleApp;
      // The one left of several, the rest in the library or hidden: the site names only a game's sole app, so it's found among the game's.
      if (!single) return { id, load: () => answer(appKey.game(game.slug), () => client.game(game.slug)).then((detail) => detail?.entries.find((e) => e.id === id)) };
      const cached = catalog[id] ?? libraryNow.current.find((i) => i.id === id) ?? keptEntry(single.slug);
      return cached ?? { id, load: () => client.app(single.slug).then((detail) => detail.entry) };
    },
    [catalog, client],
  );
  // The Games view's cards as they are when one is pressed, for its app's Previous and Next (set where they're listed).
  const gamesNow = useRef<(game: GameCatalogItem) => (entry: Entry) => AppList | undefined>(() => () => undefined);
  const opening = useRef(0);
  const openGameCard = useCallback(
    (game: GameCatalogItem) => {
      // What a card has to ask for first opens only while the player waits for it: not over another tab or page they
      // went to meanwhile, another card they opened, or a list they changed or asked for again.
      const [asked, from] = [++opening.current, moves.current];
      const openGame = () => onOpenGame({ slug: game.slug, title: game.title });
      const app = appOf(game);
      if (!app) return openGame();
      const listed = gamesNow.current(game);
      if (!("load" in app)) return onOpen(app, undefined, listed(app));
      void app
        .load()
        .catch(() => undefined)
        .then((entry) => {
          if (entry) remember([entry]);
          if (asked !== opening.current || from !== moves.current) return;
          if (entry) onOpen(entry, undefined, listed(entry));
          else openGame();
        });
    },
    [appOf, moves, onOpen, onOpenGame, remember],
  );
  useEffect(() => void opening.current++, [catalogView, search, searchSort, gameSort, hiddenView, hidden, showOwned, filters]);
  // Usage data: a search that found no apps, by its length only, once its games are in too.
  const reported = useRef<string | null>(null);
  useEffect(() => {
    if (!query || loading || error || gamesFor !== query || pagesFor !== gridKey(filters, appsOrder, query) || pages.length !== 1 || pages[0].items.length || reported.current === query) return;
    reported.current = query;
    const filtered = filtering > 0;
    track("search_no_results", { query_length: query.length, results: 0, games: games.length, filtered });
  }, [query, loading, error, gamesFor, pages, games]); // eslint-disable-line react-hooks/exhaustive-deps
  const [filtersOpen, setFiltersOpen] = useState(false);
  const stickySentinel = useRef<HTMLDivElement>(null);
  // Room for the filters' bar on one line.
  const wide = useWiderThan(stickySentinel, 820);
  // A phone: the filters are in a sheet.
  const phone = !useWiderThan(stickySentinel, 640);
  const filtersButton = useRef<HTMLButtonElement>(null);
  // Only what this computer runs: the platforms' default.
  const here = filters.platforms?.length === 1 && filters.platforms[0] === "here";
  // How many filters differ from the defaults: any platforms but what this computer runs count.
  const inPanel = panelFiltersOn(filters);
  const filtering = inPanel + [filters.consoles?.length, filters.genres?.length, type?.category !== "all", filters.developer, !here].filter(Boolean).length;
  // An order the player picked (the sort, or a shelf's See all): the whole list in it, in place of the front page, as a
  // search or a filter has it; its pill goes back to the front page.
  const [sortPicked, setSortPicked] = useState(kept?.sorted ? kept.filters.sort : undefined);
  const sorted = sortPicked !== undefined && sortPicked === filters.sort;
  // The front page's own, the same from one drawing to the next, so it isn't drawn again with the grid (Discover).
  const shelfAction = useCallback((entry: Entry, open: (e: Entry, at?: PageAt) => void) => <BrowseAction entry={entry} onOpen={open} />, []);
  const seeAllNow = useRef<(to: SeeAll) => void>(() => {});
  seeAllNow.current = (to) => {
    choose({ ...filters, ...to });
    if ("sort" in to) setSortPicked(to.sort);
    // To the whole list, at the top, the front page gone: in the shelf's order, or of its console.
    requestAnimationFrame(() => pageArea().scrollTo({ top: 0 }));
  };
  const seeAll = useCallback((to: SeeAll) => seeAllNow.current(to), []);
  // What the player picked, for Browse to start from when they come back to it.
  useEffect(() => {
    if (picked.current) onKeep({ filters, sorted, view: catalogView, gameSort, developerName });
  }, [filters, sorted, catalogView, gameSort]); // eslint-disable-line react-hooks/exhaustive-deps
  const sortName = (sort: SearchOrder | undefined) =>
    ({ relevance: t`Most relevant`, added: t`Recently added`, updated: t`Recently updated`, rating: t`Top rated`, stars: t`Most starred`, name: t`Name A–Z`, ways: t`Most ways to play` })[sort ?? "added"];
  // The panel's own, with what it has of the library's and hidden apps.
  const moreCount = inPanel + (showOwned ? 1 : 0) + (hiddenView !== "hide" ? 1 : 0);
  // What each filter of several choices has picked, as its pill reads: unset while it's none.
  const consolesOn = pickedLabel("console", filters.consoles, consoleNames);
  const genresOn = pickedLabel("genre", filters.genres, consoleNames);
  /** A filter of several choices on the main bar, tinted while it's on; what's picked has its chip under the bar. */
  const list = <K extends "platforms" | "consoles" | "genres">(key: K, label: string, text: string, on: string | undefined, options: MultiOption[], { none, max, collapseAll }: { none?: BrowseFilters[K]; max?: number; collapseAll?: boolean } = {}) => (
    <MultiPill
      key={key}
      label={label}
      text={text}
      on={on}
      options={options}
      picked={filters[key] ?? []}
      onChange={(picked) => choose({ ...filters, [key]: collapseAll && picked.length >= options.length ? undefined : picked.length || none ? picked : undefined })}
      max={max}
    />
  );

  // Linux's own alone, beside what it runs: "Linux only".
  const osChoice = (os: Os) =>
    os === "linux" && config.os === "linux" ? t({ message: "Linux only", comment: "Browse's platform filter on Linux: its own apps, not Windows' too" }) : (OS_NAMES[os] ?? os);
  const name = OS_NAMES[config.os] ?? config.os;
  const hereLabel =
    config.os === "linux"
      ? t({ message: "Linux and Windows (this computer)", comment: "Browse's platform filter on Linux: the apps it runs, its own and Windows' through Proton" })
      : config.os === "android"
        ? t`${name} (this device)`
        : t`${name} (this computer)`;
  const platformsOn = filters.platforms?.length ? filters.platforms.map((p) => (p === "here" ? hereLabel : osChoice(p))).join(", ") : undefined;
  const inLibrary = new Set(library.map((i) => i.id));
  // What this computer runs, where the catalog was asked for more (Linux's and Windows' apps: catalogOs).
  const runs = (e: Entry) => !filters.platforms?.length || filters.platforms.some((p) => (p === "here" ? availableOn(e, config.os) : e.supportedOS.includes(p)));
  // Only hidden apps, which no catalog page lists, by the same filters: for a processor, by each one's own files.
  const hiddenFiles = useAppTargets(client, hiddenApps ?? NO_APPS, only && Boolean(filters.archs?.length));
  const hiddenMatch = (e: Entry) => hiddenMatches(e, query, { ...filters, platforms: filters.archs?.length ? platforms : undefined }, { makers, targets: hiddenFiles.targets[e.id] });
  /** The order the list on the screen may be in: this search's, or whichever an earlier search's came in. */
  const sortOfListed = (listed: { text: string; sort: SearchOrder }, now: SearchOrder) => (listed.text === query ? now : listed.sort);
  // A new search with the same filters keeps the last one's cards until its first page is in: taken away meanwhile, a
  // card in both lists lost a click already pressed on it.
  const starsOf = (id: string) => hiddenStars.current[id] ?? 0;
  const hiddenOrder = (sort: Sort) => (a: Entry, b: Entry) =>
    sort === "stars" ? starsOf(b.id) - starsOf(a.id) || compareEntries("added", a, b) : compareEntries(sort, a, b);
  const hiddenListed = only ? (hiddenApps ?? []).filter((e) => hidden.has(e.id) && hiddenMatch(e)) : [];
  const matching = only ? (appsOrder === "relevance" ? hiddenListed : hiddenListed.sort(hiddenOrder(appsOrder))) : // Only the list asked for with these filters: until its first page is in (or if it fails), the last list's apps, of other kinds, would show under the new filters.
      pagesFor === gridKey(filters, sortOfListed(pagesSearch, appsOrder), pagesSearch.text)
      ? // Whatever the site or the cache sent, the types picked are the only ones shown.
        pages.flatMap((p) => p.items).filter((e) => matchesFilters(e, { projectTypes: filters.projectTypes, kinds: filters.kinds }))
      : [];
  const all = matching.filter(runs);
  const entries = browseShown(all, { owned, showOwned, hidden, view: hiddenView });
  const hides = hiddenView === "hide" ? "discover" : undefined;
  // A card of the grid's page goes through the grid as it is when it's pressed: the same function each time, so the cards aren't drawn again.
  const gridNow = useRef<(entry: Entry, at?: PageAt) => void>(() => {});
  gridNow.current = (entry, at) =>
    onOpen(entry, at, listAt({ steps: appSteps(entries), more: !only && !pages.at(-1)?.isDone, hides }, entries.findIndex((e) => e.id === entry.id), entry));
  const openInGrid = useCallback((entry: Entry, at?: PageAt) => gridNow.current(entry, at), []);
  const hiddenGames = !gamesMode || !only ? [] : gamesOfHidden((hiddenApps ?? []).filter((e) => hidden.has(e.id) && runs(e)), hiddenMatch);
  // As the apps': the last filters' games don't show under new ones, but a new search keeps them till its own are in.
  const gamesListed = gamePagesFor === gameGridKey(filters, sortOfListed(gamePagesSearch, gamesOrder), gamePagesSearch.text) ? gamePages.flatMap((p) => p.items) : [];
  const listedGames = !gamesMode ? [] : !only ? gamesListed : gamesOrder === "relevance" ? hiddenGames : sortGames(hiddenGames, gamesOrder, starsOf);
  const gameItems = gamesShown(listedGames, { owned: ownedWays, showOwned, hidden, view: hiddenView });
  // The same for the Games view: its cards that open an app's page, not those that open a game's.
  gamesNow.current = (game) => {
    const cards = gameItems.flatMap((g) => ((app) => (app ? [{ id: g.id, step: { name: g.title, apps: [app] } }] : []))(appOf(g)));
    const list = { steps: cards.map((c) => c.step), more: !only && !gamePages.at(-1)?.isDone, hides } as const;
    return (entry) => listAt(list, cards.findIndex((c) => c.id === game.id), entry);
  };
  // The apps the list is of, which the notes under it count: in the Games view the games' ways to play, one that plays several games once.
  const counted: { id: string }[] = gamesMode ? [...new Set(listedGames.flatMap((g) => waysOf(g) ?? []))].map((id) => ({ id })) : all;
  const by = { owned: gamesMode ? ownedWays : owned, showOwned, hidden, view: hiddenView };
  // What the notes under the list offer to show: apps in the library, hidden ones, and those that are both.
  const { left, hiddenLeft, bothLeft } = leftOutOf(counted, by);
  // Only hidden apps has those in the library whichever way this is, so it offers nothing there.
  const mine = showOwned && hiddenView !== "only" ? browseShown(counted, by).filter((e) => inLibrary.has(e.id)).length : 0;
  // Another search or filters' list has no next page here: its first is on its way.
  const last = only || pagesFor !== gridKey(filters, appsOrder, query) ? undefined : pages.at(-1);
  const lastGames = only || gamePagesFor !== gameGridKey(filters, gamesOrder, query) ? undefined : gamePages.at(-1);
  // Filters picked a moment ago, not asked for yet: the last ones' answer, or problem, isn't theirs.
  const settling = !only && (gamesMode ? gamesListKey.current !== gameGridKey(filters, gamesOrder, query) : listKey.current !== gridKey(filters, appsOrder, query));
  // Nothing here says what a hidden app can do, and the site can't be asked about those alone: no list, and why.
  const untold = only && asksSite(filters);
  const nothing = untold ? (
    <Trans>Hidden apps can't be filtered by graphics, RetroAchievements, saves, Portable, VR, dual screen or players yet. Take those filters off to see them.</Trans>
  ) : (
    <Trans>Nothing matches that search and those filters.</Trans>
  );
  const problem = only ? hiddenError : settling ? null : error;
  const waiting = only ? (!hiddenApps || hiddenFiles.waiting) && !problem : settling || (gamesMode ? gamesLoading : loading);
  // The same search, filters and order asked for again: apps added or updated since show without retyping the search.
  const refresh = () => {
    opening.current++;
    if (only) (setHiddenApps(null), setHiddenError(null), setReloads((n) => n + 1));
    else if (gamesMode) loadGames(null, true);
    else load(null, true);
  };
  // The cards showing are an earlier search's, from the first key typed: not for Select all to take.
  const outdated = typed !== query || searchSort !== querySort || (!only && pagesFor !== gridKey(filters, appsOrder, query));
  // Stuck at the top of the page once the sentinel above the search has scrolled away: its backing toggles directly on the DOM without re-rendering Discover, as the library's does.
  const browseSearch = useFittingPlaceholder(t`Search apps, ports and tools`, { ref: takeFocus });
  const stickyBox = useRef<HTMLDivElement>(null);
  const stickyShade = useRef<HTMLDivElement>(null);
  useStickyShade({ sentinelRef: stickySentinel, boxRef: stickyBox, shadeRef: stickyShade });
  const anyShown = gamesMode ? gameItems.length : entries.length;
  // A new search with the same filters keeps the last list's notes till its own come, as it keeps the cards: a press on
  // one's button was lost when it went meanwhile. The buttons change the filters, whichever search they're pressed under.
  const newSearch = gamesMode
    ? gamePagesSearch.text !== query && gamePagesFor === gameGridKey(filters, gamePagesSearch.sort, gamePagesSearch.text)
    : pagesSearch.text !== query && pagesFor === gridKey(filters, pagesSearch.sort, pagesSearch.text);
  const noted = !waiting || newSearch;
  // Under either list: how many apps the filters left out of it, and a way to see them.
  const leftOut = (
    <>
      {noted && left > 0 && (
        <p className={anyShown ? "owned-note mt-3.5 mb-0 text-center text-[13px] text-muted" : EMPTY_CLASS}>
          <Plural value={left} one="# app here is already in your library." other="# apps here are already in your library." />{" "}
          <button type="button" className={LINK_BTN_CLASS} onClick={() => setShowOwned(true)}>
            <Plural value={left} one="Show it" other="Show them" />
          </button>
        </p>
      )}
      {noted && hiddenLeft > 0 && (
        <p className={anyShown || left ? "owned-note mt-3.5 mb-0 text-center text-[13px] text-muted" : EMPTY_CLASS}>
          <Plural value={hiddenLeft} one="# app here is hidden." other="# apps here are hidden." />{" "}
          <button type="button" className={LINK_BTN_CLASS} onClick={() => setHiddenView("show")}>
            <Plural value={hiddenLeft} one="Show it" other="Show them" />
          </button>
        </p>
      )}
      {noted && bothLeft > 0 && (
        <p className={anyShown ? "owned-note mt-3.5 mb-0 text-center text-[13px] text-muted" : EMPTY_CLASS}>
          <Plural value={bothLeft} one="# app here is in your library and hidden." other="# apps here are in your library and hidden." />{" "}
          <button
            type="button"
            className={LINK_BTN_CLASS}
            onClick={() => {
              setShowOwned(true);
              setHiddenView("show");
            }}
          >
            <Plural value={bothLeft} one="Show it" other="Show them" />
          </button>
        </p>
      )}
      {noted && mine > 0 && (
        <p className="owned-note mt-3.5 mb-0 text-center text-[13px] text-muted">
          <Trans>Apps in your library are shown here too.</Trans>{" "}
          <button type="button" className={LINK_BTN_CLASS} onClick={() => setShowOwned(false)}>
            <Trans>Hide them</Trans>
          </button>
        </p>
      )}
    </>
  );
  const hiddenOn = hiddenView === "show" ? t`Hidden apps shown` : t`Hidden apps only`;
  // The one platform the list is for, which a processor is named with: none for a Linux computer's two.
  const onlyPlatform = filters.platforms?.length === 1 ? (filters.platforms[0] === "here" ? (config.os === "linux" ? undefined : config.os) : filters.platforms[0]) : undefined;
  const platformChips = here
    ? []
    : !filters.platforms?.length
      ? [{ id: "platforms", label: t`All platforms`, onRemove: () => choose({ ...filters, platforms: ["here"] }) }]
      : filters.platforms.map((p) => {
          const left = filters.platforms!.filter((other) => other !== p);
          return { id: `platforms:${p}`, label: p === "here" ? hereLabel : osChoice(p), onRemove: () => choose({ ...filters, platforms: left.length ? left : ["here"] }) };
        });
  // As picked, a moment before the list is asked for in it. Browse's own stays as it was, to go back to with the search cleared.
  const shownOrder = searchOrder(searchSort);
  const pickSearchSort = (sort: SearchOrder) => {
    onSearchSort(sort);
    // Another list: from its top.
    if (pageArea().scrollTop > 0) pageArea().scrollTo({ top: 0 });
  };
  // Everything that makes this list other than the usual one, each with its way back.
  const chips = [
    // The order of the list shown: the games' own has nothing to say of the apps.
    ...(typed && shownOrder !== "relevance" ? [{ id: "sort", label: sortName(shownOrder), onRemove: () => pickSearchSort("relevance") }] : []),
    ...(!typed && (sorted || (gamesMode && byWays))
      ? [{ id: "sort", label: sortName(gamesMode ? gameSort : filters.sort), onRemove: () => (setSortPicked(undefined), gamesMode && setByWays(false), choose({ ...filters, sort: usualSort })) }]
      : []),
    ...platformChips,
    ...activeFilters(filters, { system: (id) => filterLabel("console", id, consoleNames), developer: developerName, platform: onlyPlatform && OS_NAMES[onlyPlatform] }).map(({ id, label, without }) => ({
      id,
      label,
      onRemove: () => choose(without),
    })),
    ...(showOwned ? [{ id: "owned", label: t`Apps in your library shown`, onRemove: () => setShowOwned(false) }] : []),
    ...(hiddenView !== "hide" ? [{ id: "hidden", label: hiddenOn, onRemove: () => setHiddenView("hide") }] : []),
  ];
  // The filters, and which of the library's and hidden apps show: in one drawing, so the last list isn't seen without
  // them first. The order stays, so its chip alone has nothing to clear. With no filter on, nothing is asked for.
  const clearAll =
    filtering > 0 || showOwned || hiddenView !== "hide"
      ? () => {
          if (filtering > 0) choose({ platforms: ["here"], sort: filters.sort });
          if (showOwned) setShowOwned(false);
          setHiddenView("hide");
        }
      : undefined;
  const tabs = <CategoryTabs value={type?.category} onChange={(category) => choose(withCategory(filters, category))} touch={phone} />;
  const subtypes = type?.category === "games" && <SubtypePills value={type.subtypes} onChange={(subtypes) => choose(withCategory(filters, "games", subtypes))} touch={phone} className={phone ? "mb-3" : ""} />;
  const grouping = groupable && <GroupByGameToggle on={gamesMode} onChange={(on) => setCatalogView(on ? "games" : "apps")} touch={phone} />;
  // What it runs ("here"): on Linux, Linux's apps and Windows' (through Proton), as the library shows them. None ticked is every platform.
  const platformOptions: MultiOption[] = [
    { value: "here", label: hereLabel },
    ...Object.keys(OS_NAMES)
      .filter((id) => id !== config.os || config.os === "linux")
      .map((id) => ({ value: id, label: osChoice(id as Os) })),
  ];
  const systemName = t({ message: "System", comment: "Filter by the console or system an app is for" });
  const genreName = t({ message: "Genre", comment: "Catalog filter for game genre" });
  const moreGroups = moreFilterGroups(filters, choose, catalogOffers);
  // A phone's sheet: what the main bar and More filters have on a computer, in one list.
  const sheetGroups = (): FilterGroup[] => [
    { id: "platforms", label: t`Platform`, options: platformOptions, picked: filters.platforms ?? [], onChange: (platforms) => choose({ ...filters, platforms: platforms as BrowseFilters["platforms"] }) },
    { id: "consoles", label: systemName, options: consoleOptions(consoles, consoleNames), picked: filters.consoles ?? [], max: MAX_SYSTEMS, short: 8, onChange: (picked) => choose({ ...filters, consoles: picked.length ? picked : undefined }) },
    ...(groupable ? [{ id: "genres", label: genreName, options: genreOptions(), picked: filters.genres ?? [], short: 8, onChange: (picked: string[]) => choose({ ...filters, genres: picked.length ? (picked as Genre[]) : undefined }) }] : []),
    ...moreGroups,
    { id: "library", label: t`Apps in your library`, options: [{ value: "show", label: t`Show apps in your library` }], picked: showOwned ? ["show"] : [], one: true, onChange: ([show]) => setShowOwned(Boolean(show)) },
    ...(hidden.size
      ? [
          {
            id: "hidden",
            label: t`Hidden apps`,
            options: [{ value: "show", label: t`Show hidden apps` }, { value: "only", label: t`Only hidden apps` }],
            picked: [hiddenView],
            one: true,
            onChange: ([view]: string[]) => setHiddenView((view as HiddenView | undefined) ?? "hide"),
          },
        ]
      : []),
  ];
  // The filters looked for most, always there but Genre, which emulators and tools don't have; the rest are in More filters. Held at the top with the search, but on a narrow window, where they take several lines.
  const filterRow = (
    <CatalogFilterRow id="browse-filters" end={grouping}>
      {list("platforms", t`Platform`, here ? hereLabel : (platformsOn ?? t`All platforms`), here ? undefined : (platformsOn ?? t`All platforms`), platformOptions, { none: ["here"] })}
      {list("consoles", systemName, consolesOn ?? t`Any system`, consolesOn, consoleOptions(consoles, consoleNames), { max: MAX_SYSTEMS })}
      {groupable && list("genres", genreName, genresOn ?? t`Any genre`, genresOn, genreOptions(), { collapseAll: true })}
      <MoreFiltersButton
        open={filtersOpen}
        count={moreCount}
        controls="browse-more-filters"
        onClick={() => {
          setFiltersOpen(!filtersOpen);
          // The panel opens in the page under the search, which is held at the top of the window while the page is scrolled down: back to it.
          if (!filtersOpen) pageArea().scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
        }}
      />
    </CatalogFilterRow>
  );
  const sheetCount = moreCount + [filters.consoles?.length, filters.genres?.length, !here].filter(Boolean).length;
  const tools = (
    <div className={`browse-tools page-tools flex items-center ${phone ? "gap-2" : "gap-1"}`}>
      {/* How Browse's cards look, as the library's View menu sets its own; Settings has the same. */}
      <button
        className="tool icon-only refresh inline-flex size-9 items-center justify-center rounded-lg border border-transparent p-0 text-[13px] font-semibold whitespace-nowrap text-text-2 transition-[border-color,background-color] duration-150 hover:bg-field hover:text-strong aria-expanded:bg-[color-mix(in_srgb,var(--accent)_22%,transparent)] aria-expanded:text-strong in-[.tv-mode]:size-[46px] in-[.tv-mode]:rounded-xl in-[.tv-mode]:border-line-strong in-[.tv-mode]:bg-field in-[.tv-mode]:text-strong in-[.tv-mode]:hover:bg-field-hover"
        aria-label={t`Refresh`}
        title={t`Refresh`}
        aria-busy={only ? waiting : refreshing}
        onClick={refresh}
      >
        <RefreshCw size={16} className={(only ? waiting : refreshing) ? "spinning animate-spin motion-reduce:animate-none" : undefined} aria-hidden="true" />
      </button>
      <Popover
        label={t`View options`}
        icon={<Palette size={17} />}
        role="group"
        className="tool icon-only inline-flex size-9 items-center justify-center rounded-lg border border-transparent p-0 text-[13px] font-semibold whitespace-nowrap text-text-2 transition-[border-color,background-color] duration-150 hover:bg-field hover:text-strong aria-expanded:bg-[color-mix(in_srgb,var(--accent)_22%,transparent)] aria-expanded:text-strong in-[.tv-mode]:size-[46px] in-[.tv-mode]:rounded-xl in-[.tv-mode]:border-line-strong in-[.tv-mode]:bg-field in-[.tv-mode]:text-strong in-[.tv-mode]:hover:bg-field-hover in-[.tv-mode]:aria-expanded:bg-field-hover"
        panel="view-panel"
        align="end"
      >
        {() => (
          <>
            <BrowseCardOptions />
            {/* Which of the front page's rows show, and in what order (discover-rows.ts). */}
            <div className="view-choice discover-rows-choice grid gap-2 border-t border-line pt-3">
              <span className="view-label text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
                <Trans comment="Heading in Discover's View menu, over the list where the player hides and reorders Discover's rows">Customise rows</Trans>
              </span>
              <DiscoverRowOptions />
            </div>
          </>
        )}
      </Popover>
      {/* New apps come to the catalog through the website's form; adding one to the library is the library's. */}
      <button
        className={`tool submit-app inline-flex h-9 items-center gap-[7px] rounded-lg border ${phone ? "border-transparent" : "border-line"} px-3 text-[13px] font-semibold whitespace-nowrap text-text-2 transition-[border-color,background-color] duration-150 hover:bg-field hover:text-strong @max-[440px]/browse-bar:w-9 @max-[440px]/browse-bar:justify-center @max-[440px]/browse-bar:p-0 in-[.tv-mode]:h-[46px] in-[.tv-mode]:rounded-xl in-[.tv-mode]:border-line-strong in-[.tv-mode]:bg-field in-[.tv-mode]:px-[18px] in-[.tv-mode]:text-sm in-[.tv-mode]:text-strong in-[.tv-mode]:hover:bg-field-hover`}
        aria-label={t`Submit an app`}
        title={t`Suggest an app for the catalog, on quiverlauncher.com`}
        onClick={() => void native.openUrl(`${SITE}/submit`)}
      >
        <PackagePlus size={15} aria-hidden="true" /> <span className="@max-[440px]/browse-bar:hidden"><Trans>Submit an app</Trans></span>
      </button>
    </div>
  );
  const sortChoices = (typed ? SEARCH_ORDERS : BROWSE_ORDERS).filter(
    (sort) => (sort !== "ways" || gamesMode) && (sort !== "stars" || catalogOffers.sorts?.includes("stars") || (typed ? shownOrder : filters.sort) === "stars"),
  );
  // First of the tools, after the search; under it on a phone.
  const sortMenu = (
    <span className={`page-tools search-sort inline-flex ${phone ? "h-[42px]" : "h-9"} items-center`}>
      <span className="quiet-select relative inline-flex h-full items-center">
        <ArrowUpDown size={15} className="quiet-select-icon pointer-events-none absolute left-2.5 text-muted max-[600px]:hidden" aria-hidden="true" />
        <select
          className={`h-full cursor-pointer appearance-none rounded-lg ${phone ? "border-0" : "border border-line"} bg-transparent py-0 pr-7 pl-8 text-[13px] font-medium text-text-2 transition-colors [field-sizing:content] hover:bg-panel hover:text-strong focus-visible:bg-panel focus-visible:text-strong max-[600px]:pl-2.5`}
          aria-label={t({ message: "Sort", comment: "The order the catalog's apps are listed in" })}
          value={typed ? shownOrder : gamesMode ? gameSort : (filters.sort ?? "added")}
          onChange={(e) => {
            const order = e.target.value as SearchOrder;
            if (typed || order === "relevance") return pickSearchSort(order);
            // An order picked in Apps leaves the games in the one only they have.
            if (gamesMode) setByWays(order === "ways");
            if (order === "ways") return choose(filters);
            setSortPicked(order);
            choose({ ...filters, sort: order });
          }}
        >
          {sortChoices.map((sort) => (
            <option key={sort} value={sort}>
              {sortName(sort)}
            </option>
          ))}
        </select>
        <ChevronDown size={14} className="pointer-events-none absolute right-2 text-muted" aria-hidden="true" />
      </span>
    </span>
  );
  const searchBox = (
    <label className={`search browse-search flex ${phone ? "h-11" : "h-[42px]"} w-full min-w-0 flex-1 items-center gap-2 rounded-[10px] border border-line bg-field pr-1.5 pl-3 text-fg transition-[border-color,box-shadow] focus-within:border-accent focus-within:shadow-[0_0_0_3px_var(--accent-soft)] [&>svg]:shrink-0 [&>svg]:text-muted`}>
      <Search size={17} />
      <input
        ref={browseSearch.ref}
        className="min-w-0 flex-1 bg-transparent text-[14px] text-fg outline-none placeholder:text-muted"
        aria-label={t`Search the catalog`}
        placeholder={gamesMode ? t`Search original games…` : browseSearch.placeholder}
        value={search}
        onChange={(e) => onSearch(e.target.value)}
      />
      {search && (
        <button
          type="button"
          className="search-clear grid size-6 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-field-hover hover:text-strong"
          aria-label={t`Clear search`}
          onClick={() => onSearch("")}
        >
          <X size={14} />
        </button>
      )}
    </label>
  );
  const chipRow = (chips.length > 0 || only) && (
    <div className={`flex items-center gap-2 ${phone ? "mt-1" : "mb-5 flex-wrap"}`}>
      <ActiveFilterChips chips={chips} onClearAll={clearAll} touch={phone} className={phone ? "min-w-0 flex-1" : ""} />
      {only && hidden.size > 0 && (
        <button type="button" className="text-button shrink-0 rounded-md px-2 py-1 text-[13px] font-medium text-accent transition-colors hover:bg-accent-soft" onClick={() => setSettings({ ...settings, browseHidden: undefined })}>
          <Plural value={hidden.size} one="Unhide # app" other="Unhide all # apps" />
        </button>
      )}
    </div>
  );
  return (
    // Its cards selected several at once, to add, install, put on a playlist or hide together (browse-ticking.tsx).
    <BrowseTickArea shown={entries.map((e) => e.id)} selectable={outdated ? [] : undefined}>
      {/* The tabs, the search and the tools, then the filters, from one edge of the grid to the other (catalog-filters.tsx). */}
      <div ref={stickySentinel} className="pointer-events-none -mt-4 h-0 w-full" aria-hidden="true" />
      <div ref={stickyBox} className="browse-sticky sticky -top-7 z-[6] pt-4 [@media(max-height:520px)]:relative [@media(max-height:520px)]:top-auto in-[.tv-mode]:relative in-[.tv-mode]:top-auto" data-sticky-bar="0">
      {/* Its backing once it's stuck at the top, fading out under it, as the library's. */}
      <div ref={stickyShade} className="sticky-shade pointer-events-none absolute -inset-x-[var(--gutter)] -top-[60px] bottom-3 -z-10 bg-bg opacity-0 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-6 after:bg-gradient-to-b after:from-bg after:to-transparent after:content-['']" aria-hidden="true" />
      <div className="browse-head @container/browse-bar">
        {phone ? (
          <div className="browse-bar search-row mb-2 flex items-center gap-2.5">
            {searchBox}
            <FiltersButton ref={filtersButton} open={filtersOpen} count={sheetCount} onClick={() => setFiltersOpen(true)} />
          </div>
        ) : (
          <div className={`grid grid-cols-[minmax(0,1fr)] gap-3 ${wide ? "pb-5" : "pb-3"}`}>
            <CatalogTopRow
              className="browse-bar"
              tabs={tabs}
              search={<div className="search-row flex">{searchBox}</div>}
              tools={
                <>
                  {sortMenu}
                  {tools}
                </>
              }
            />
            {wide && filterRow}
            {wide && subtypes}
          </div>
        )}
      </div>
      {phone && tabs}
      {phone && chipRow}
      {phone && <div className="h-3" />}
      </div>
      {phone && (
        <>
          {subtypes}
          <div className="@container/browse-bar mb-4">
            <div className="flex flex-wrap items-center gap-2">
              {sortMenu}
              {grouping}
              {tools}
            </div>
          </div>
        </>
      )}
      {phone && <FilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} onClearAll={clearAll} opener={filtersButton} groups={filtersOpen ? sheetGroups() : []} />}
      {/* Where the filters take more than a line, they scroll away with the page. */}
      {!wide && !phone && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 pb-5">
          {filterRow}
          {subtypes}
        </div>
      )}
      {!phone && chipRow}
      {filtersOpen && !phone && (
        <MoreFiltersPanel
          id="browse-more-filters"
          className="mb-5"
          groups={moreGroups}
          library={
            <>
              <FilterPill on={showOwned ? t`Apps in your library shown` : undefined}>
                <select aria-label={t`Apps in your library`} value={showOwned ? "show" : "hide"} onChange={(e) => setShowOwned(e.target.value === "show")}>
                  <option value="hide">{t`Hide apps in your library`}</option>
                  <option value="show">{t`Show apps in your library`}</option>
                </select>
              </FilterPill>
              {hidden.size > 0 && (
                <FilterPill on={hiddenView === "hide" ? undefined : hiddenOn}>
                  <select aria-label={t`Hidden apps`} value={hiddenView} onChange={(e) => setHiddenView(e.target.value as HiddenView)}>
                    <option value="hide">{t`Hide hidden apps`}</option>
                    <option value="show">{t`Show hidden apps`}</option>
                    <option value="only">{t`Only hidden apps`}</option>
                  </select>
                </FilterPill>
              )}
            </>
          }
        />
      )}
      {/* The front page, while the player isn't looking for something in particular or browsing by Game. */}
      {!gamesMode && !typed && !filtering && !sorted && !error && hiddenView === "hide" && (
        <Discover onOpen={onOpen} showOwned={showOwned} hidden={hidden} action={shelfAction} onSeeAll={seeAll} />
      )}
      {problem ? (
        <div className={EMPTY_CLASS}>
          <p>{problem}</p>
          <button className={BTN_PRIMARY} onClick={() => (opening.current++, only ? refresh() : gamesMode ? loadGames() : load())}>
            <Trans>Try again</Trans>
          </button>
        </div>
      ) : gamesMode ? (
        <>
          <div className="games-mode-banner -mt-1.5 mb-[18px] flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-panel/70 px-3.5 py-2 text-xs text-text-2">
            <span className="inline-flex min-w-0 items-center gap-2">
              <Gamepad2 size={14} className="shrink-0 text-accent" aria-hidden="true" />
              <span className="min-w-0">
                {typed ? (
                  <>
                    <strong className="font-semibold text-strong">
                      <Trans>Searching original games for “{typed}”</Trans>
                    </strong>{" "}
                    <span className="text-muted">
                      <Trans>— Pick a game to see all the ways to play it.</Trans>
                    </span>
                  </>
                ) : (
                  <>
                    <strong className="font-semibold text-strong">
                      <Trans>Browsing original games</Trans>
                    </strong>{" "}
                    <span className="text-muted">
                      <Trans>— Pick a game to see all the ways to play it.</Trans>
                    </span>
                  </>
                )}
              </span>
            </span>
            <button
              type="button"
              className="shrink-0 cursor-pointer rounded-md border-0 bg-transparent px-2 py-0.5 text-xs font-medium text-accent transition-colors hover:bg-accent-soft"
              onClick={() => setCatalogView("apps")}
            >
              {typed ? <Trans>Search individual apps instead</Trans> : <Trans>List every app instead</Trans>}
            </button>
          </div>
          <div className={looks.grid}>
            {gameItems.map((game) => {
              const single = game.appCount === 1 ? game.singleApp : undefined;
              const ways = waysOf(game);
              const badge = ways?.every((id) => hidden.has(id)) ? t`Hidden` : ways?.some((id) => inLibrary.has(id)) ? t`In library` : undefined;
              return (
                <div
                  key={game.id}
                  onPointerEnter={() => (single ? prefetchApp(client, single.slug) : prefetchGame(client, game.slug))}
                  onFocus={() => (single ? prefetchApp(client, single.slug) : prefetchGame(client, game.slug))}
                >
                  <GameCard
                    game={game}
                    look={looks.look}
                    wrap={looks.wrap}
                    consoleNames={consoleNames}
                    coverSources={
                      (looks.look === "box" ? game.libraryArt?.capsule || game.libraryArt?.header || game.artwork : game.libraryArt?.header || game.libraryArt?.capsule || game.artwork)
                        ? cardSources(
                            (looks.look === "box" ? game.libraryArt?.capsule || game.libraryArt?.header || game.artwork : game.libraryArt?.header || game.libraryArt?.capsule || game.artwork)!,
                            looks.look === "box" ? "240px" : "360px",
                          )
                        : undefined
                    }
                    badge={badge}
                    onOpen={() => openGameCard(game)}
                  />
                </div>
              );
            })}
          </div>
          {!waiting && !gameItems.length && !left && !hiddenLeft && !bothLeft && (!lastGames || lastGames.isDone) && (
            <p className={EMPTY_CLASS}>
              {nothing}
            </p>
          )}
          {leftOut}
          {waiting ? (
            <div className="more flex justify-center p-6">
              <span className="spinner" />
            </div>
          ) : (
            lastGames && !lastGames.isDone && <ShowMore key={lastGames.nextCursor} onMore={() => loadGames(lastGames.nextCursor)} untilScrolled={waitsForScroll(gamePages, gameItems.length)} />
          )}
        </>
      ) : (
        <>
          {typed && (
            <p className="results-bar -mt-1.5 mb-[18px] flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <span>
                <Trans>Searching apps for “{typed}”</Trans>
              </span>
              {groupable && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    className="cursor-pointer border-0 bg-transparent p-0 text-xs font-medium text-accent hover:underline"
                    onClick={() => setCatalogView("games")}
                  >
                    <Trans>Search original games instead</Trans>
                  </button>
                </>
              )}
            </p>
          )}
          {games.length > 0 && (
            <>
              <GamesSection games={games} onOpen={onOpenGame} />
              <h2 className="catalog-section-label m-0 mb-2.5 text-[13px] font-semibold tracking-[1px] text-muted uppercase">
                <Trans>Apps</Trans>
              </h2>
            </>
          )}
          <div className={looks.grid}>
            {entries.map((entry) => (
              <GridCard
                key={entry.id}
                entry={entry}
                busy={Boolean(jobs[entry.id])}
                onOpen={openInGrid}
                badge={hidden.has(entry.id) ? t`Hidden` : inLibrary.has(entry.id) ? t`In library` : undefined}
              />
            ))}
          </div>
          {/* Or apps came, and none of them is for here, with no note below to say why: Only hidden apps, with none in these filters. */}
          {!waiting && (!all.length || (!entries.length && !left && !hiddenLeft && !bothLeft && last?.isDone)) && (
            <p className={EMPTY_CLASS}>
              {nothing}
            </p>
          )}
          {leftOut}
          {waiting ? (
            <div className="more flex justify-center p-6">
              <span className="spinner" />
            </div>
          ) : (
            last && !last.isDone && <ShowMore key={last.nextCursor} onMore={() => load(last.nextCursor)} untilScrolled={waitsForScroll(pages, entries.length)} />
          )}
        </>
      )}
    </BrowseTickArea>
  );
}

/**
 * Whether the page after these waits for the player to scroll: under a first page alone, with more than half of it
 * showing. With less (the rest hidden or in the library), there can be nothing to scroll.
 */
const waitsForScroll = (pages: Page<unknown>[], shown: number) => pages.length === 1 && shown > pages[0].items.length / 2;

/**
 * The catalog's Show more, which presses itself as it nears the screen, so
 * scrolling to the end goes on through the catalog. Each page's comes anew,
 * so one still near asks again: keyed by the page it asks for, as a page that
 * comes before the spinner was drawn in its place would leave the last one
 * there, its observer with no change to tell of and the list stopped.
 *
 * Under a list's first page alone (`untilScrolled`), only once the player
 * scrolls the list down (the keys or a stick going down the cards scroll it
 * too), or presses it: a first page is short enough that Show more was near
 * as soon as it was drawn, so the next page was asked for before anybody
 * looked at the first.
 */
function ShowMore({ onMore, untilScrolled }: { onMore: () => void; untilScrolled: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const more = useRef(onMore);
  more.current = onMore;
  // As it is drawn, not an effect after it: on a busy computer the player could scroll in between, which was then taken
  // for where the list already was, so the next page waited for another scroll.
  useLayoutEffect(() => {
    const area = pageArea();
    let near = false;
    let scrolled = !untilScrolled;
    const ask = () => near && scrolled && more.current();
    // Hidden under a page, it isn't near the screen. Near the part of the page that scrolls, which is what the margin
    // is round: round the window, the page's own edge cut it off, so the next page was asked for only once Show more
    // was on the screen, and a stick scrolling down stopped at it each time till it came. Two screens ahead: at a held
    // stick's fastest, most of a second for the next page to come and be drawn.
    const seen = new IntersectionObserver(
      // The newest: a jump to the list's end can bring "not near" and "near" in one call, oldest first.
      (entries) => {
        near = entries.at(-1)!.isIntersecting;
        ask();
      },
      { root: area, rootMargin: "0px 0px 200% 0px" },
    );
    seen.observe(ref.current!);
    // Down, from where the list last was, with the list on the screen: the same scroller has a page over Browse, or
    // the library, while this one is out of the page (it has no boxes then), so where it was is only known again from
    // the first scroll once it's back (the way back puts back where the list was, or cuts the other's down to it).
    const shown = () => Boolean(ref.current?.getClientRects().length);
    let was = shown() ? area.scrollTop : null;
    // Already scrolled to the end, as a long list's new, shorter first page leaves the player who was far down it:
    // there's no scrolling down further to wait for.
    if (was && was + area.clientHeight >= area.scrollHeight - 1) scrolled = true;
    const onScroll = () => {
      const from = was;
      was = shown() ? area.scrollTop : null;
      if (from === null || was === null || was <= from) return;
      scrolled = true;
      area.removeEventListener("scroll", onScroll);
      ask();
    };
    if (!scrolled) area.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      seen.disconnect();
      area.removeEventListener("scroll", onScroll);
    };
  }, [untilScrolled]);
  return (
    <div className="more flex justify-center p-6" ref={ref}>
      <button className={BTN_SECONDARY} onClick={onMore}>
        <Trans>Show more</Trans>
      </button>
    </div>
  );
}

/**
 * A card in Browse's list, drawn again only when its own app or what shows on it changes: not every card so far each
 * time a page of them comes, or its spinner, which held a scrolling stick still.
 */
const GridCard = memo(function GridCard({ entry, busy, onOpen, badge }: { entry: Entry; busy: boolean; onOpen: (e: Entry, at?: PageAt) => void; badge?: string }) {
  const { consoleNames, withShownTags } = useLauncher();
  const looks = useBrowseCards();
  return (
    <TickableCard
      entry={withShownTags(entry)}
      {...looks.card(entry)}
      // A download's progress, or what went wrong, shows over the art without hover.
      className={busy ? "busy" : undefined}
      consoleNames={consoleNames}
      onOpen={() => onOpen(entry)}
      badge={badge}
      action={<BrowseAction entry={entry} onOpen={onOpen} />}
    />
  );
});

/** A Browse card's button, and the menu its card opens (a right-click, a long press): its repository, README and feedback, and hiding it. */
function BrowseAction({ entry, onOpen }: { entry: Entry; onOpen: (e: Entry, at?: PageAt) => void }) {
  return (
    <>
      <Action entry={entry} />
      <BrowseMenu entry={entry} onOpen={() => onOpen(entry)} onReadme={() => onOpen(entry, { readme: true })} onFeedback={() => onOpen(entry, { feedback: true })} />
    </>
  );
}

/** The one button a card needs: Add, Install, progress, Play or Update. `apart`: the page says why a release was withdrawn itself. */
/** `reasonElsewhere`: a failure's reason is shown beside it (the Downloads page's row), so only its buttons here. */
function Action({ entry, apart, reasonElsewhere }: { entry: Entry; apart?: boolean; reasonElsewhere?: boolean }) {
  const { config, library, installs, catalog, get, play, dismiss, setUpdates, cancel, locateInstall, setLaunch, setNotice, addToLibrary, appMoves, runKeptSetup } = useLauncher();
  const job = useJob(entry.id);
  const install = installs[entry.id];
  // Its verified release was withdrawn too: Choose a version, in place of installing it.
  const [versions, setVersions] = useState(false);
  // Get's arrow: the version, and on Linux the build, to get, in place of Get's own choice.
  const [getting, setGetting] = useState(false);
  const noWayOff = Boolean(pulledVerified(catalog[entry.id] ?? entry));
  // On its page, Play says so when it opens the setup of the player's copy first (own-copy-setup.tsx's chip says which).
  const setsUp = apart && install && foldersOn(config.os) && copiesNeeded(catalog[entry.id] ?? entry, install, config.os).length > 0;
  // Its download is a setup program that hasn't run, so there's nothing to play yet: that's what the button does.
  const waits = setupWaits(install);
  const start = () => void (waits ? runKeptSetup(entry.id) : play(entry.id));
  const playLabel = waits ? (
    <>
      <Package size={15} aria-hidden="true" /> <Trans>Run its setup</Trans>
    </>
  ) : setsUp ? (
    <>
      <Disc3 size={15} /> <Trans comment="Button that sets up the player's copy of the game, then starts the app">Set up and play</Trans>
    </>
  ) : (
    <>
      <Play size={15} /> <Trans comment="Button that starts an app">Play</Trans>
    </>
  );
  const heroPrimary =
    "primary inline-flex min-h-[44px] w-auto min-w-[200px] items-center justify-center gap-2 rounded-[10px] bg-accent px-5 text-[15px] font-semibold whitespace-nowrap text-on-accent transition-[background-color,color,border-color,box-shadow,opacity,transform] duration-150 hover:bg-accent-hover motion-reduce:transition-none max-[600px]:min-w-[120px] max-[600px]:flex-1 [.app-page[data-tv]_&]:min-h-[54px] [.app-page[data-tv]_&]:rounded-xl [.app-page[data-tv]_&]:px-7 [.app-page[data-tv]_&]:text-lg";
  const heroPrimaryWide = `${heroPrimary} wide`;
  const heroSecondary =
    "inline-flex min-h-[44px] flex-none items-center justify-center gap-2 rounded-[10px] bg-[color-mix(in_srgb,var(--button)_85%,transparent)] px-5 text-[15px] font-semibold whitespace-nowrap shadow-[inset_0_0_0_1px_var(--line-strong)] backdrop-blur-[6px] transition-[background-color,color,border-color,box-shadow,opacity,transform] duration-150 hover:bg-[var(--button-hover)] motion-reduce:transition-none max-[600px]:flex-initial max-[600px]:px-3.5 [.app-backdrop.has-art_&]:border [.app-backdrop.has-art_&]:border-white/22 [.app-backdrop.has-art_&]:bg-[rgb(12_17_25/0.66)] [.app-backdrop.has-art_&]:text-[#f3f7fb] [.app-backdrop.has-art_&]:shadow-none [.app-backdrop.has-art_&]:backdrop-blur-[8px] [.app-backdrop.has-art_&]:hover:border-white/34 [.app-backdrop.has-art_&]:hover:bg-[rgb(20_28_40/0.84)] [.app-backdrop.has-art_&]:hover:text-white [.app-page[data-tv]_&]:min-h-[54px] [.app-page[data-tv]_&]:rounded-xl [.app-page[data-tv]_&]:px-7 [.app-page[data-tv]_&]:text-lg";
  const heroRow = "row flex flex-nowrap items-center gap-3 max-[600px]:flex-wrap max-[600px]:gap-2";
  const cardPrimary =
    "primary inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap text-on-accent hover:bg-accent-hover";
  const cardPrimaryWide = `${cardPrimary} wide w-full`;
  const cardSecondary =
    "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap text-fg hover:bg-field-hover hover:text-strong";
  const cardRow = "row flex flex-wrap items-center gap-1.5";
  const primaryBtn = apart ? heroPrimary : cardPrimary;
  const primaryWideBtn = apart ? heroPrimaryWide : cardPrimaryWide;
  const secondaryBtn = apart ? heroSecondary : cardSecondary;
  const actionRow = apart ? heroRow : cardRow;
  const choose = (
    <button className={primaryBtn} onClick={() => setVersions(true)}>
      <History size={15} aria-hidden="true" /> <Trans>Choose a version</Trans>
    </button>
  );
  // Rendered beside the active state so VersionsDialog stays mounted while Which download? is open and reappears on Cancel.
  const dialogs = (
    <>
      {versions && <VersionsDialog entry={catalog[entry.id] ?? entry} onClose={() => setVersions(false)} />}
      {getting && <VersionsDialog entry={catalog[entry.id] ?? entry} getting onClose={() => setGetting(false)} />}
    </>
  );
  const withDialogs = (body: ReactNode) => (
    <>
      {body}
      {dialogs}
    </>
  );
  if (job && "error" in job) {
    const instead = job.instead;
    const other = versionLabel(instead?.version);
    return withDialogs(
      <div className={apart ? "job-error grid max-w-[720px] gap-3" : "job-error grid gap-1.5 text-xs text-danger"} role="alert">
        {!reasonElsewhere && (
          <p
            className={
              apart
                ? "m-0 flex items-start gap-2 rounded-lg border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,var(--panel))] px-3.5 py-2.5 text-sm leading-[1.45] text-danger [overflow-wrap:anywhere] [&_svg]:mt-0.5 [&_svg]:flex-none"
                : "m-0 flex items-start gap-1.5 text-xs leading-[1.35] text-danger [overflow-wrap:anywhere] [&_svg]:mt-0.5 [&_svg]:flex-none"
            }
          >
            <TriangleAlert size={15} aria-hidden="true" /> <span>{job.error}</span>
          </p>
        )}
        <div className={actionRow}>
          {/* Its file was gone or not the one Quiver checked: the newest other verified release, in its place. */}
          {instead && (
            <button className={primaryBtn} onClick={() => get(catalog[entry.id] ?? entry, instead)}>
              <Trans>Install {other} instead</Trans>
            </button>
          )}
          {/* Its folder is gone: moved, most likely, so where it went comes before downloading it again. */}
          {install && locatable(entry.id, install, job) && foldersOn(config.os) && (
            <button className={primaryBtn} onClick={() => void locateInstall(entry)}>
              <Trans>Locate existing install…</Trans>
            </button>
          )}
          {/* Nothing in its folder looks like its program: the player can say which it is. */}
          {install && noProgram(job) && (
            <button
              className={primaryBtn}
              onClick={() =>
                void native.pickExecutable(install.folder, install.dir).then(
                  (executable) => {
                    if (!executable) return;
                    setLaunch(entry.id, { ...install.launch, executable });
                    dismiss(entry.id);
                    void play(entry.id, executable);
                  },
                  (e) => setNotice(String(e), { stays: true }),
                )
              }
            >
              <Trans>Choose its executable…</Trans>
            </button>
          )}
          {/* A local app has nothing to download: Try again plays it again. A setup that failed runs again. */}
          <button className={secondaryBtn} onClick={() => (job.setup ? void runKeptSetup(entry.id) : install?.local ? (dismiss(entry.id), void play(entry.id)) : get(entry))}>
            <Trans>Try again</Trans>
          </button>
          <button className={secondaryBtn} onClick={() => dismiss(entry.id)}>
            <Trans>Dismiss</Trans>
          </button>
          {/* On its page, one not installed can be found on this computer instead: after the buttons that retry. */}
          {!install && apart && locatable(entry.id, install, job) && foldersOn(config.os) && (
            <button className={heroSecondary} onClick={() => void locateInstall(entry)}>
              <FolderSearch size={17} /> <Trans>Locate existing install…</Trans>
            </button>
          )}
        </div>
      </div>
    );
  }
  const moving = appMoves[entry.id];
  if (moving) return withDialogs(<MovingBar moving={moving} />);
  if (job) {
    const percent = job.total ? Math.round((job.received / job.total) * 100) : null;
    const name = entry.projectName;
    const bar = (
      <div
        className={
          apart
            ? "progress relative h-[46px] w-[320px] flex-1 overflow-hidden rounded-lg bg-field max-[600px]:h-11 max-[600px]:w-auto max-[600px]:min-w-0 [.app-page[data-tv]_&]:h-[54px] [.app-page[data-tv]_&]:w-[340px] [.app-page[data-tv]_&]:rounded-xl"
            : "progress relative h-8 min-w-0 flex-1 overflow-hidden rounded-lg bg-field"
        }
        aria-label={job.phase === "installing" ? t`Installing` : job.phase === "waiting" ? t`Waiting to download` : t`Downloading`}
      >
        <div
          className="bar absolute inset-y-0 left-0 bg-[color-mix(in_srgb,var(--accent)_33%,transparent)] transition-[width] duration-200"
          style={{ width: `${job.phase === "installing" ? 100 : job.phase === "waiting" ? 0 : (percent ?? 5)}%` }}
        />
        <span
          className={
            apart
              ? "relative block size-full truncate px-2 text-center text-xs leading-[46px] max-[600px]:leading-[44px] [.app-page[data-tv]_&]:leading-[54px]"
              : "relative block size-full truncate px-2 text-center text-xs leading-8 in-[.library-tile]:px-1.5"
          }
        >
          {job.setup ? (config.os === "android" ? t`Installing: confirm it when Android asks` : t`Installing: finish its setup window`) : job.phase === "installing" ? t`Installing…` : job.phase === "waiting" ? t`Waiting…` : percent === null ? t`Downloading…` : t`Downloading ${percent}%`}
        </span>
      </div>
    );
    // Once its files are going in, an install finishes: stopping then could leave the app half there.
    if (job.phase === "installing") return withDialogs(bar);
    return withDialogs(
      <div className="row progress-row flex flex-nowrap items-center gap-1.5">
        {bar}
        <button
          className={
            apart
              ? `icon cancel-download ${heroSecondary} size-[46px] min-h-[46px] p-0`
              : "icon cancel-download inline-flex size-8 flex-none items-center justify-center rounded-lg bg-field p-0 text-fg hover:bg-field-hover hover:text-strong"
          }
          aria-label={t`Cancel downloading ${name}`}
          title={t`Cancel download`}
          onClick={() => cancel(entry.id)}
        >
          <X size={15} />
        </button>
      </div>
    );
  }
  const pulled = install && catalog[entry.id]?.withdrawn?.find((w) => w.version === install.version);
  if (pulled) {
    const row = (
      <div className={actionRow}>
        {/* A withdrawn release outranks a pin: the way off it is right here. */}
        {noWayOff ? (
          choose
        ) : (
          <button className={primaryBtn} onClick={async () => (await get(catalog[entry.id])) === "installed" && install.updates === "pinned" && setUpdates(entry.id, undefined)}>
            {wayOffLabel(install, catalog[entry.id].verified ?? { version: "" })}
          </button>
        )}
        <button className={secondaryBtn} onClick={() => play(entry.id)}>
          <Trans>Play anyway</Trans>
        </button>
      </div>
    );
    if (apart) return withDialogs(row);
    const version = versionLabel(pulled.version);
    const reason = pulled.reason;
    return withDialogs(
      <div className="job-error grid gap-1.5 text-xs text-danger" role="alert">
        <p className="m-0 leading-[1.35] [overflow-wrap:anywhere]">
          <Trans>{version} was withdrawn: {reason}</Trans>
        </p>
        {row}
      </div>
    );
  }
  if (install && hasUpdate(catalog[entry.id] ?? entry, install)) {
    const next = versionLabel(updateFor(catalog[entry.id] ?? entry, install)?.version);
    return withDialogs(
      <div className={actionRow}>
        <button className={primaryBtn} onClick={start}>
          {playLabel}
        </button>
        <button className={secondaryBtn} onClick={() => get(catalog[entry.id] ?? entry)}>
          <Trans>Update to {next}</Trans>
        </button>
      </div>
    );
  }
  if (install && (install.updates === "pinned" || (install.unverified && !install.blocked))) {
    const version = versionLabel(install.version);
    return withDialogs(
      <div className={apart ? `${heroRow} pinned-action` : "row pinned-action flex flex-nowrap items-center gap-1.5"}>
        <button className={primaryWideBtn} onClick={start}>
          {playLabel}
        </button>
        {install.unverified && !install.blocked && (
          <span className={`unverified-mark inline-flex flex-none text-[var(--unverified)]${apart ? " -order-1" : ""}`} role="img" aria-label={t`${version} was installed before Quiver offered it`} title={t`${version} was installed before Quiver offered it`}>
            <ShieldAlert size={14} />
          </span>
        )}
        {install.updates === "pinned" && (
          <span className={`pin-mark inline-flex flex-none text-accent${apart ? " -order-1" : ""}`} role="img" aria-label={t`Pinned to ${version}`} title={t`Pinned to ${version}`}>
            <Pin size={14} />
          </span>
        )}
      </div>
    );
  }
  if (install)
    return withDialogs(
      <button className={primaryWideBtn} onClick={start}>
        {playLabel}
      </button>
    );
  const inLibrary = library.some((i) => i.id === entry.id);
  const add = (className: string) => (
    <button className={className} key="add" onClick={() => addToLibrary(entry)}>
      <Plus size={15} aria-hidden="true" /> <Trans comment="Button that adds an app to the library without installing it">Add</Trans>
    </button>
  );
  if (!availableOn(entry, config.os)) {
    const os = OS_NAMES[config.os] ?? config.os;
    const hasReleases = !isLocal(entry.id) && canAdd(entry);
    // Add puts it in the library for the player's devices it's for, downloading nothing here; its card says so once it's there.
    const adds = hasReleases && !inLibrary;
    if (adds && !apart) return add(cardPrimaryWide);
    return apart && hasReleases ? (
      <div className="unavailable-row flex flex-wrap items-center gap-3">
        <p className="unavailable m-0 py-1.5 text-center text-xs text-muted">
          <Trans>Not available for {os}</Trans>
        </p>
        {adds && add(heroPrimary)}
        <button type="button" className={heroSecondary} onClick={() => void get(entry, undefined, { pickFile: true })}>
          <Trans>Choose a file anyway…</Trans>
        </button>
      </div>
    ) : (
      <p className="unavailable py-1.5 text-center text-xs text-muted">
        <Trans>Not available for {os}</Trans>
      </p>
    );
  }
  // With no verified release, Get offers its newest after a warning; with none upstream either, there's nothing to get.
  if (!canGet(entry, config.os))
    return (
      <p className="unavailable py-1.5 text-center text-xs text-muted">
        <Trans>No approved release yet</Trans>
      </p>
    );
  // Not in the library yet: Add puts it there without downloading it, and Install takes its place.
  if (!inLibrary) return add(primaryWideBtn);
  if (noWayOff) return withDialogs(<div className={actionRow}>{choose}</div>);
  const name = entry.projectName;
  const builds = config.os === "linux" && entry.supportedOS.includes("linux") && entry.supportedOS.includes("windows");
  const getIt = (
    <button className={apart ? `${heroPrimaryWide} rounded-r-none [.app-page[data-tv]_&]:rounded-r-none` : `${cardPrimaryWide} min-w-0 flex-1 rounded-r-none`} onClick={() => get(entry)}>
      <Download size={15} /> <Trans comment="Button that installs an app">Install</Trans>
    </button>
  );
  // A phone has one build to get, and an app's versions are on its page: Install alone.
  if (config.os === "android") return withDialogs(getIt);
  // Its own key: as a download's row it was, React would keep Cancel's button as the arrow, the focus still on it.
  return withDialogs(
    <div className={apart ? "get-split flex w-auto min-w-0" : "get-split flex w-full min-w-0"} key="get">
      {getIt}
      <button
        className={
          apart
            ? "primary get-more inline-flex min-h-[44px] w-[46px] min-w-0 flex-none items-center justify-center rounded-l-none rounded-r-[10px] border-l border-black/25 bg-accent p-0 text-on-accent transition-[background-color,color] duration-150 hover:bg-accent-hover [.app-page[data-tv]_&]:min-h-[54px] [.app-page[data-tv]_&]:w-[56px] [.app-page[data-tv]_&]:rounded-l-none [.app-page[data-tv]_&]:rounded-r-xl"
            : "primary get-more inline-flex min-h-9 w-[34px] min-w-0 flex-none items-center justify-center rounded-l-none rounded-r-lg border-l border-black/25 bg-accent p-0 text-on-accent hover:bg-accent-hover"
        }
        title={builds ? t`Choose a version or platform` : t`Choose a version`}
        aria-label={builds ? t`Choose a version or platform of ${name}` : t`Choose a version of ${name}`}
        onClick={() => setGetting(true)}
      >
        <ChevronDown size={16} strokeWidth={2.5} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * An app's own page, laid out like its page on quiverlauncher.com. Beside the
 * library's sidebar it has no way back, and shows the player's own play.
 */
/** Each tab of an app's page's icon: outlined and grey, filled in the accent while it's open (app.css). */
const TAB_ICONS = { overview: Info, manage: FolderOpen, releases: Package, feedback: Smile, discussions: MessagesSquare, settings: Settings2 };
/** A tab of an app's page: which, its name, and a count beside it. */
type PageTab = readonly [keyof typeof TAB_ICONS, string, string | undefined];

/** Collapsible section inside Manage → My Installation (Updates, Setup, Saves). */
function ManageAccordion({
  icon,
  title,
  open,
  onToggle,
  children,
}: {
  icon: ReactNode;
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="manage-accordion flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-lg border border-line bg-bg/55 px-3.5 py-2.5 text-left text-[11px] font-semibold tracking-[0.08em] text-strong uppercase transition-colors hover:border-line-strong hover:bg-field-hover"
      >
        <span className="inline-flex items-center gap-2">
          <span className="text-muted" aria-hidden="true">
            {icon}
          </span>
          <span>{title}</span>
        </span>
        <ChevronDown
          size={15}
          aria-hidden="true"
          className={`shrink-0 text-muted transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-180 text-accent" : ""}`}
        />
      </button>
      {open && <div className="flex flex-col gap-2.5 pt-3 pb-1">{children}</div>}
    </div>
  );
}

function AppPage({
  entry: opened,
  back,
  toLibrary,
  toDiscover,
  at,
  navFocus,
  onClose,
  onHidden,
  list,
  onStep,
  onOpenGame,
  onOpenApp,
  onOpenDeveloper,
  onSignIn,
  onOpenSyncSettings,
}: {
  entry: Entry;
  /** What Back goes to; none beside the library's sidebar. */
  back?: string;
  /** The way back goes to the library: a Library icon before its name. */
  toLibrary?: boolean;
  /** Back goes to Discover (not its search's results): its compass before the word, as the library's icon before Library. */
  toDiscover?: boolean;
  /** Opened at its Releases, with that version's notes open, at its feedback, or at its README, rather than at the top of its Overview. */
  at?: PageAt;
  /** Preserves keyboard/controller focus on the Previous or Next arrow from one app to the next. */
  navFocus?: "prev" | "next";
  onClose?: () => void;
  /** Opened from Discover, which leaves hidden apps out: hiding it from Discover goes back there. */
  onHidden?: () => void;
  /** The list it was opened from, which Previous and Next go through; none opened from anywhere else (a link, another page). */
  list?: AppList;
  /** Shows the list's app before or after in this one's place (Previous / Next, without growing Back history). */
  onStep?: (list: AppList, to: Step, navFocus: "prev" | "next") => void;
  onOpenGame: (game: GameLink) => void;
  /** Opens another app's page, from More like this. */
  onOpenApp: (entry: Entry, at?: PageAt) => void;
  /** Everything by the app's developer, in Discover. */
  onOpenDeveloper: (developer: { key: string; name: string }) => void;
  onSignIn: () => void;
  /** Opens Settings directly to Saves / Sync folder. */
  onOpenSyncSettings?: () => void;
}) {
  const { client, config, library, installs, jobs, catalog, cachedArt, checkPortFiles, remove, confirmUninstall, askRename, askName, managing, askManage, consoleNames, setUpdates, declineUpdate, haveUpdate, get, switched, switchToCatalog, locateInstall, askPlace, appMoves, settings, play, manifestGames, loadManifestGames, pinPackGame, hidePackGame, setUpCopy, prepareOptions, runKeptSetup } = useLauncher();
  // An app the player added and switched to the catalog's shows the catalog's; a replaced one, the one it moved to.
  const id = switched[opened.id] ?? opened.id;
  const item = library.find((i) => i.id === id);
  // The player's own name and artwork, live as they change them.
  const entry = withOverrides(catalog[id] ?? opened, item?.overrides, cachedArt);
  const switchable = useListed(entry).filter((app) => !installs[app.id]);
  const install = installs[entry.id];
  const job = jobs[entry.id];
  // The other way to start a port that has its own launcher window, beside Play.
  const ownLauncher = useOwnLauncher(entry.slug, install);
  const ownAction = ownLauncherAction(opensOwnLauncher(settings, install));
  // The files its own setup step needs, found as soon as it's installed and its page is open: Play says "Set up and
  // play" and the chip asks for them then, not only once Play has been pressed.
  const installedAs = install && !(job && !("error" in job)) ? `${install.folder}|${install.version}` : undefined;
  useEffect(() => {
    if (installedAs) void checkPortFiles(entry.id);
  }, [entry.id, installedAs]); // eslint-disable-line react-hooks/exhaustive-deps
  // Apps the player added have no page on the site: no reviews or discussions there.
  const site = !isOwn(entry.id);
  const { source, detail, repoInfo, removed, removedSource, removedReason, replacement } = useAppDetail(entry);
  // Hidden before it had a new listing to move to, it's shown once more.
  const noticeId = replacement ? `${entry.id}>${replacement.id}` : entry.id;
  const [removedNoticeHidden, setRemovedNoticeHidden] = useState(() => {
    try {
      const raw = localStorage.getItem("quiver-removed-notice-hidden");
      const ids = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(ids) && ids.includes(noticeId);
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      const raw = localStorage.getItem("quiver-removed-notice-hidden");
      const ids = raw ? (JSON.parse(raw) as unknown) : [];
      setRemovedNoticeHidden(Array.isArray(ids) && ids.includes(noticeId));
    } catch {
      setRemovedNoticeHidden(false);
    }
  }, [noticeId]);
  const setRemovedNotice = (hidden: boolean) => {
    setRemovedNoticeHidden(hidden);
    try {
      const raw = localStorage.getItem("quiver-removed-notice-hidden");
      const prev = raw ? (JSON.parse(raw) as unknown) : [];
      const set = new Set<string>(Array.isArray(prev) ? prev.filter((x): x is string => typeof x === "string") : []);
      if (hidden) set.add(noticeId);
      else set.delete(noticeId);
      localStorage.setItem("quiver-removed-notice-hidden", JSON.stringify([...set]));
    } catch {
      /* ignore storage errors */
    }
  };
  const showRemovedBanner = removed && !removedNoticeHidden;
  const hasRepo = isCustom(entry.id) && Boolean(source);
  // The newest releases, which only the feedback form lists: asked for once the player opens the Feedback tab or
  // points at it (below), not with every page.
  const [releasesFor, setReleasesFor] = useState<string | null>(null);
  const releases = useReleases(entry, site && releasesFor === entry.slug);
  const { own, mine, refresh } = useOwnFeedback(entry, site);
  const { user } = useAccount();
  const hasManage = Boolean(item || install);
  const [tab, setTab] = useState<"overview" | "manage" | "releases" | "feedback" | "discussions" | "settings">(
    at && "releases" in at
      ? hasManage
        ? "manage"
        : "releases"
      : at && "feedback" in at
        ? "feedback"
        : at && "discussions" in at
          ? "discussions"
          : isLocal(entry.id)
            ? "manage"
            : "overview",
  );
  const [manageOpen, setManageOpen] = useState<{ updates: boolean; setup: boolean; saves: boolean }>({
    updates: false,
    setup: false,
    saves: false,
  });
  useEffect(() => {
    setManageOpen({ updates: false, setup: false, saves: false });
  }, [entry.id]);
  const toggleManageSection = (section: "updates" | "setup" | "saves") =>
    setManageOpen((prev) => ({ ...prev, [section]: !prev[section] }));
  // Keep active tab valid when library status or catalog removal changes.
  useEffect(() => {
    if (tab === "releases" && hasManage) setTab("manage");
    else if (tab === "manage" && !hasManage && !isLocal(entry.id)) setTab(site ? "releases" : "overview");
    else if (removed && (tab === "feedback" || tab === "discussions")) setTab("overview");
  }, [tab, hasManage, site, removed, entry.id]);
  // Another tab: its content keeps the last one's height until it has come (nothing loading in it, and no longer
  // changing size), so More like this, under it, doesn't come up into sight for a moment and go down again.
  // Then it lets go of that height, but for what a page scrolled down still needs: all of it at once made the page too
  // short for its place, and what the player was pressing jumped from under the pointer. The rest goes as they scroll up.
  const content = useRef<HTMLDivElement>(null);
  const lastHeight = useRef(0);
  useEffect(() => {
    const el = content.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const sized = new ResizeObserver(() => void (lastHeight.current = el.offsetHeight));
    sized.observe(el);
    return () => sized.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = content.current;
    if (!el || !lastHeight.current) return;
    const view = el.closest("main");
    el.style.minHeight = `${lastHeight.current}px`;
    // Its own height, under the one it's held at: from its top to its last part's foot.
    const natural = () => (el.lastElementChild ? el.lastElementChild.getBoundingClientRect().bottom - el.getBoundingClientRect().top : 0);
    const letGo = () => {
      // Hidden under another page, which scrolls the same view: its place, and the height that needs, wait for its return.
      if (!el.offsetHeight) return;
      // What the page can lose without the browser scrolling it up: all of it at the top, where there may be nothing to
      // scroll. Never less than nothing, as a rounded scroll place can have it.
      const spare = view && view.scrollTop > 0 ? Math.max(0, view.scrollHeight - view.clientHeight - view.scrollTop) : Infinity;
      const needed = Math.ceil(el.offsetHeight - spare);
      if (needed > natural() / boxZoom()) return void (el.style.minHeight = `${needed}px`);
      el.style.minHeight = "";
      stop();
    };
    // Looked at again as the page scrolls, and as the window or the content changes size or the page is shown again.
    const resized = new ResizeObserver(letGo);
    const stop = () => {
      resized.disconnect();
      view?.removeEventListener("scroll", letGo);
    };
    const start = performance.now();
    let [was, still, frame] = [-1, 0, 0];
    const watch = () => {
      const now = natural();
      still = !el.querySelector(".spinner") && Math.abs(now - was) < 1 ? still + 1 : 0;
      was = now;
      if (still >= 8 || performance.now() - start > 4000) {
        view?.addEventListener("scroll", letGo, { passive: true });
        if (view) resized.observe(view);
        resized.observe(el);
        return letGo();
      }
      frame = requestAnimationFrame(watch);
    };
    frame = requestAnimationFrame(watch);
    return () => {
      cancelAnimationFrame(frame);
      stop();
      el.style.minHeight = "";
    };
  }, [tab]);
  // Asked for from its menu (All options…): its Manage tab, once.
  useEffect(() => {
    if (managing !== id) return;
    if (item || install) setTab("manage");
    askManage(null);
  }, [managing]); // eslint-disable-line react-hooks/exhaustive-deps
  const readmeAsked = !!at && "readme" in at;
  // The app whose README came (or turned out to have none), so More like this, under it, can show.
  const [readmeIn, setReadmeIn] = useState<string>();
  // Wide enough, Overview (and open Discussion threads) show a 300px right rail; Manage, Releases, and Reviews use full width.
  const page = useRef<HTMLElement>(null);
  const wide = useWiderThan(page, RAIL_FROM);
  const thread = useThread();
  const rail = wide && ((tab === "overview" && (site || hasRepo)) || (tab === "discussions" && Boolean(thread.id)));
  // Every release, asked for once the player opens Manage/Releases or points
  // at it: most visits never do, and an app's history is one of the site's
  // biggest reads (and avoids extra upstream forge calls for custom apps).
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  if ((tab === "releases" || tab === "manage") && (site || hasRepo) && historyFor !== entry.id) setHistoryFor(entry.id);
  const wantHistory = () => setHistoryFor(entry.id);
  // A tab's first answers asked for once the pointer or the focus rests on it, so it opens whole.
  const discussionsAhead = useDiscussionsAhead();
  if (tab === "feedback" && releasesFor !== entry.slug) setReleasesFor(entry.slug);
  const tabAhead: Partial<Record<string, () => void>> = site
    ? {
        manage: wantHistory,
        releases: wantHistory,
        feedback: () => {
          prefetchReviews(client, entry.slug);
          setReleasesFor(entry.slug);
        },
        discussions: () => discussionsAhead.board(entry.id),
      }
    : hasRepo
      ? { manage: wantHistory, releases: wantHistory }
      : {};
  const history = useReleaseHistory(entry, (site || hasRepo) && historyFor === entry.id, source);
  const [reviewTier, setReviewTier] = useState<Result | "all">("all");
  const reviewList = useRef<HTMLDivElement>(null);
  /** The reviews with one result, from the counts at the page's top. */
  function showReviews(tier: Result) {
    setReviewTier(tier);
    setTab("feedback");
    requestAnimationFrame(() => {
      const list = reviewList.current;
      if (!list) return;
      pageTo(list);
      // On to the chosen result's button over the list, for the d-pad and keyboard to go on from.
      const chosen = list.querySelector<HTMLElement>('[role="group"] button[aria-pressed="true"]');
      if (chosen) moveFocus(chosen);
    });
  }
  // Sharing feedback asked for here; signing in comes first when needed.
  const [intent, setIntent] = useState<Intent | null>(null);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const openReleasesTab = () => setTab(hasManage ? "manage" : "releases");
  const share = (next: Intent) => {
    setTab("feedback");
    setIntent(next);
    if (!user) onSignIn();
  };
  // Previous / Next through the list it was opened from (#550, #935), less the player's own apps removed since, and
  // those hidden since from a list that leaves hidden apps out.
  const hiddenNow = list?.hides === "library" ? settings.hidden : list?.hides === "discover" ? settings.browseHidden?.map((h) => h.id) : undefined;
  const gone = ({ id }: StepApp) => Boolean(hiddenNow?.includes(id)) || (isOwn(id) && !library.some((i) => i.id === id));
  const steps = list && onStep && { prev: stepBy(list, -1, gone), next: stepBy(list, 1, gone) };
  const features = useMemo(() => portFeatures(entry), [entry]);
  const developer = detail?.entry.developer ?? entry.developer;
  const said = entry.recommended + entry.reportIssues + entry.reportBroken;
  // The count the app's details carry; live only while its Discussions tab is open, where a new one shows at once.
  // Each page opened used to watch it live, and the site answered again for every page left open.
  const threads = useDiscussionCount(entry.id, site && tab === "discussions") ?? detail?.discussionCount;
  const checking = checkingOf(detail, entry);
  // Only when the app has videos, as on the website.
  const media = detail?.media ?? [];
  const overviewTab: PageTab = ["overview", t({ message: "Overview", comment: "Tab of an app's page" }), undefined];
  const manageTab: PageTab = ["manage", t({ message: "Manage", comment: "Tab of an app's page: its releases, installation, saves, shortcuts and library settings" }), undefined];
  const releasesTab: PageTab = [
    "releases",
    t({ message: "Releases", comment: "Tab of an app's page" }),
    history.items ? `${history.items.length}${history.more ? "+" : ""}` : undefined,
  ];
  const hasSaves = Boolean(install && savesOn(config.os));
  // The game's own settings, where its setup file lists some (port-settings.tsx).
  const portSettings = usePortSettings(entry, install);
  const settingsTab: PageTab[] = portSettings.view ? [["settings", t({ message: "Settings", comment: "Tab of an app's page: the game's own settings, from its setup file" }), undefined]] : [];
  // One the player added from a repository gets Overview, Manage (with Releases + Saves), and Settings;
  // a local app has no repository, so Manage (and Settings) only.
  const ownTabs: PageTab[] = [
    ...(isLocal(entry.id) ? [] : [overviewTab]),
    ...(hasManage ? [manageTab] : hasRepo ? [releasesTab] : []),
    ...settingsTab,
  ];
  const siteTabs: PageTab[] = [
    overviewTab,
    hasManage ? manageTab : releasesTab,
    ...(removed
      ? []
      : ([
          ["feedback", t({ message: "Reviews", comment: "Tab of an app's page: player compatibility reviews" }), String(said)],
          ["discussions", t({ message: "Discussions", comment: "Tab on an app's page: players' threads about it" }), threads === undefined ? undefined : threads >= 100 ? "100+" : String(threads)],
        ] satisfies PageTab[])),
    ...settingsTab,
  ];
  const tabs = site ? siteTabs : ownTabs.length > 1 ? ownTabs : [];
  // A new tab's content fades in from the side it's on: from the right for a tab further right, from the left for one further left.
  const shownTab = useRef(tab);
  useLayoutEffect(() => {
    const from = tabs.findIndex(([key]) => key === shownTab.current);
    const to = tabs.findIndex(([key]) => key === tab);
    shownTab.current = tab;
    const el = content.current;
    if (from < 0 || to < 0 || from === to || !el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const side = to > from ? 40 : -40;
    el.animate([{ opacity: 0, translate: `${side}px 0` }, { opacity: 1, translate: "0 0" }], { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const heroCandidates = [entry.libraryArt?.hero, entry.libraryArt?.header].filter((s, i, a): s is string => Boolean(s) && a.indexOf(s) === i);
  const [failedHeroes, setFailedHeroes] = useState<string[]>([]);
  const hero = heroCandidates.find((s) => !failedHeroes.includes(s));
  const [problem, setProblem] = useState<string | null>(null);
  // The installed release was withdrawn: why, over the way off it.
  const pulled = install && catalog[entry.id]?.withdrawn?.find((w) => w.version === install.version);
  // The header's console names, a long one's maker cut short (Nintendo Switch 2 is N Switch 2).
  const headerNames = Object.fromEntries(Object.entries(consoleNames).map(([id, name]) => [id, abbreviatedConsole(name)]));
  // Its consoles, with what the version of the game it's based on adds to them: that version's console when the app
  // doesn't name it, and its edition after that console's name ("PlayStation · Director's Cut"). "Nintendo 64
  // version" alone would only say the console again.
  const basedOn = entry.basedOn;
  const consoleIds = [...new Set([...(basedOn?.console && !(entry.consoles ?? []).includes(basedOn.console) ? [basedOn.console] : []), ...(entry.consoles ?? [])])];
  const consoleLabels = consoleIds.map((c) => {
    const name = headerNames[c] ?? c.toUpperCase();
    return basedOn?.edition && c === basedOn.console ? `${name} · ${basedOn.edition}` : name;
  });
  const eyebrow = [...new Set(basedOn?.edition && !basedOn.console ? [basedOn.edition, ...consoleLabels] : consoleLabels)].join(", ");
  // Put in the sentences below by name.
  const verifiedVersion = versionLabel(entry.verified?.version);
  // The release this computer could update to, which may not be the verified one: that may be for another system.
  const known = catalog[entry.id] ?? entry;
  const update = updateFor(known, install);
  const updateVersion = versionLabel(update?.version);
  // Waiting 48 hours for updates: the newest release, which the player can take early for this app.
  // Not installed: the same release, to install in the offered one's place.
  const early = jobs[entry.id] ? undefined : (earlyOffer(known, install) ?? (canGet(known, config.os) ? earlyGetOffer(known, install) : undefined));
  // In the version box at the top right, a long name (a nightly's) cut short, so the box stays small.
  const boxVersion = (v: string) => (v.length > 14 ? `${v.slice(0, 11)}…` : v);
  const earlyVersion = boxVersion(versionLabel(early?.version));
  const installedVersion = versionLabel(install?.version);
  // Its download is a setup program that hasn't run, or isn't running now.
  const keptSetup = job && !("error" in job) ? undefined : install?.keptSetup;
  const keptVersion = versionLabel(keptSetup?.as.version);
  const installDir = install && foldersOn(config.os) ? placeOf(install, config.appsDir) : undefined;
  const pulledVersion = versionLabel(pulled ? pulled.version : undefined);
  const blockedWhy = install?.blocked ?? "";
  const app = entry.projectName;
  const installKind = install && !install.local && versionKnown(install) ? releaseKindOf({ version: install.version, prerelease: false }) : undefined;
  const InstallKindIcon = installKind === "nightly" ? Moon : installKind === "beta" ? FlaskConical : Tag;
  const installKindTone = installKind === "nightly" ? "text-violet-400" : installKind === "beta" ? "text-caution" : "text-green";
  const installKindLabel = installKind === "nightly" ? t`Nightly` : installKind === "beta" ? t`Beta` : t`Stable`;
  const hasRightManageColumn = Boolean(site || hasRepo || (install && shortcutsOn(config.os)));
  const capsule = entry.libraryArt?.capsule;
  const appIcon = entry.artwork ?? entry.libraryArt?.logo;

  // Manage tab: 2-column hub with My Installation + Library Entry on the left, and Releases + Shortcuts on the right.
  const computer = (item || install) && (
    <section
      className={`app-panel computer-panel grid grid-cols-1 items-start gap-6 ${hasRightManageColumn ? "lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]" : ""}`.trim()}
      aria-label={t({ message: "Manage", comment: "Tab of an app's page: its releases, installation, saves, shortcuts and library settings" })}
    >
      {/* A tab shows it already, so then it's for screen readers and heading lists only. */}
      <h2 className={tabs.length ? "sr-only" : "mb-1 text-lg font-semibold text-strong lg:col-span-2"}>
        <Trans comment="Tab of an app's page: its shortcuts, setup and place in the library">Manage</Trans>
      </h2>

      {/* Left column: My Installation + Library Entry */}
      <div className="flex min-w-0 flex-col gap-5">
        <section className="my-installation flex flex-col gap-3.5 rounded-xl border border-line bg-panel p-5" aria-label={t`My installation`}>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <h3 className="m-0 inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">
              <FolderOpen size={14} aria-hidden="true" />
              <span>
                <Trans comment="Heading over the installed copy details and settings on the Manage tab">My installation</Trans>
              </span>
            </h3>
            {install ? (
              <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
                {installKind && (
                  <span className={`inline-flex items-center gap-1 font-medium ${installKindTone}`}>
                    <InstallKindIcon size={12} aria-hidden="true" />
                    <span>{installKindLabel}</span>
                  </span>
                )}
                <span className="font-semibold text-strong">
                  {install.local ? <Trans>Local installation</Trans> : versionKnown(install) ? installedVersion : <Trans>Installed</Trans>}
                </span>
                {!install.local && install.releasedAt && (
                  <span className="text-muted">
                    <Trans>Released {fullDate(install.releasedAt)}</Trans>
                  </span>
                )}
                {!install.local && install.updates === "pinned" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-px text-[11px] font-semibold text-accent">
                    <Pin size={11} aria-hidden="true" /> <Trans>Pinned</Trans>
                  </span>
                )}
              </div>
            ) : (
              <span className="text-xs text-muted">
                <Trans>Not installed</Trans>
              </span>
            )}
          </div>

          {install && installDir && (
            <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-field/70 px-4 py-3.5">
              <nav
                className="flex min-w-0 flex-1 flex-col gap-1 font-mono text-xs"
                aria-label={t`Installation folder path`}
              >
                {(() => {
                  const sep = installDir.includes("\\") ? "\\" : "/";
                  const leading = installDir.startsWith("/") ? "/" : "";
                  const parts = installDir.split(/[\\/]+/).filter(Boolean);
                  return parts.map((part, idx) => {
                    const full = leading + parts.slice(0, idx + 1).join(sep) + (idx === 0 && /^[A-Za-z]:$/.test(part) ? sep : "");
                    const isLast = idx === parts.length - 1;
                    return (
                      <button
                        key={full}
                        type="button"
                        style={{ paddingLeft: `${Math.min(idx, 4) * 10}px` }}
                        className={`group flex w-fit max-w-full cursor-pointer items-center gap-1.5 rounded border-0 bg-transparent py-0.5 pr-1.5 text-left transition-[color,transform] hover:translate-x-0.5 hover:text-strong ${
                          isLast ? "font-semibold text-accent hover:text-accent" : "text-muted"
                        }`}
                        aria-label={isLast ? full : undefined}
                        title={t`Open folder: ${full}`}
                        onClick={() => {
                          setProblem(null);
                          if (isLast) native.openFolder(entry.id).catch((e) => setProblem(String(e)));
                          else native.openAppsFolder(full).catch((e) => setProblem(String(e)));
                        }}
                      >
                        {isLast ? (
                          <FolderOpen size={13} className="shrink-0 text-accent" aria-hidden="true" />
                        ) : (
                          <Folder size={13} className="shrink-0 opacity-65 group-hover:opacity-100" aria-hidden="true" />
                        )}
                        <span className="truncate">
                          {part}
                          {!isLast ? ` ${sep}` : ""}
                        </span>
                      </button>
                    );
                  });
                })()}
              </nav>
              <button
                type="button"
                className="hidden shrink-0 cursor-pointer flex-col items-center gap-1 rounded-lg border border-transparent bg-transparent px-3 py-2 text-accent transition-colors hover:border-accent/35 hover:bg-accent-soft/50 sm:flex"
                title={t`Open folder: ${installDir}`}
                aria-label={t`Open installation folder`}
                onClick={() => {
                  setProblem(null);
                  native.openFolder(entry.id).catch((e) => setProblem(String(e)));
                }}
              >
                <FolderCheck size={32} strokeWidth={1.6} aria-hidden="true" />
                <span className="text-[11px] font-medium text-muted">
                  <Trans>Open folder</Trans>
                </span>
              </button>
            </div>
          )}

          {/* Collapsible Updates, Setup, and Saves accordions */}
          <div className="flex flex-col gap-2">
            {!install?.local && ((item && !isLocal(item.id)) || Boolean(install)) && (
              <ManageAccordion
                icon={<RefreshCw size={14} />}
                title={t({ message: "Updates", comment: "Collapsible section inside Manage → My installation" })}
                open={manageOpen.updates}
                onToggle={() => toggleManageSection("updates")}
              >
                {item && !isLocal(item.id) && <Versions entry={entry} source={source} />}
                {item && <UpdatesChoice id={item.id} />}
                {item && <PrereleasesChoice id={item.id} />}
                {item && <FormatChoice id={item.id} />}
                <CacheChoice entry={entry} />
                {item && !isLocal(item.id) && <ReleaseFiles entry={entry} source={source} />}
              </ManageAccordion>
            )}

            <ManageAccordion
              icon={<Wrench size={14} />}
              title={t({ message: "Setup", comment: "Collapsible section inside Manage → My installation" })}
              open={manageOpen.setup}
              onToggle={() => toggleManageSection("setup")}
            >
              {install && foldersOn(config.os) && (hasEasySetup(entry) || Boolean(prepareOptions[entry.id]?.length)) && (
                <EasySetupPanel entry={entry} install={install} />
              )}
              <ModsButton entry={entry} />
              {install && foldersOn(config.os) && <LaunchOptionsButton id={entry.id} />}
              {filesAddable(install) && foldersOn(config.os) && !(job && !("error" in job)) && <AddFilesButton entry={entry} />}
              {install?.installer && !job && <ReinstallButton id={entry.id} />}
              {renamable(install) && foldersOn(config.os) && !(job && !("error" in job)) && (
                <button className={PANEL_ACTION_OPENS} onClick={() => askRename(entry)}>
                  <FolderPen size={16} aria-hidden="true" /> <Trans>Rename folder</Trans>
                </button>
              )}
              {foldersOn(config.os) && !isLocal(entry.id) && !(job && !("error" in job)) &&
                (appMoves[entry.id] ? (
                  <button className={PANEL_ACTION} disabled>
                    <FolderInput size={16} aria-hidden="true" /> <Trans>Moving…</Trans>
                  </button>
                ) : movable(install) ? (
                  <button className={PANEL_ACTION_OPENS} onClick={() => askPlace(entry)}>
                    <FolderInput size={16} aria-hidden="true" /> <Trans>Move to…</Trans>
                  </button>
                ) : (
                  !install &&
                  canGet(known, config.os) &&
                  !pulledVerified(known) && (
                    <button className={PANEL_ACTION_OPENS} onClick={() => askPlace(entry)}>
                      <FolderInput size={16} aria-hidden="true" /> <Trans>Install to…</Trans>
                    </button>
                  )
                ))}
              {locatable(entry.id, install, job) && foldersOn(config.os) && (
                <button className={PANEL_ACTION_OPENS} onClick={() => void locateInstall(entry)}>
                  <FolderSearch size={16} aria-hidden="true" /> <Trans>Locate existing install…</Trans>
                </button>
              )}
            </ManageAccordion>

            {hasSaves && (
              <ManageAccordion
                icon={<Save size={14} />}
                title={t({ message: "Saves", comment: "Collapsible section inside Manage → My installation" })}
                open={manageOpen.saves}
                onToggle={() => toggleManageSection("saves")}
              >
                <Suspense fallback={null}>
                  <SavesTab entry={entry} embedded onOpenSyncSettings={onOpenSyncSettings} />
                </Suspense>
              </ManageAccordion>
            )}
          </div>
        </section>

        {/* Library Entry card */}
        {item && (
          <section className="library-entry-card flex flex-col gap-4 rounded-xl border border-line bg-panel p-5" aria-label={t`Library entry`}>
            <h3 className="m-0 inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">
              <Library size={14} aria-hidden="true" />
              <span>
                <Trans comment="Heading over the library metadata card on the Manage tab">Library entry</Trans>
              </span>
            </h3>

            {/* Identity & quick actions strip — full-width row so action labels never clip or overflow */}
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-bg/50 p-3.5">
              {capsule ? (
                <Artwork
                  src={capsule}
                  sources={cardSources(capsule, "140px")}
                  name={entry.projectName}
                  className="aspect-[2/3] w-14 shrink-0 overflow-hidden rounded-lg border border-line bg-panel p-0 shadow-xs [&>img]:size-full [&>img]:object-cover"
                />
              ) : (
                <Artwork
                  src={appIcon}
                  name={entry.projectName}
                  className="size-14 shrink-0 rounded-xl border border-line bg-panel p-2"
                />
              )}
              <div className="flex min-w-[200px] flex-1 flex-col gap-2.5">
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-semibold text-strong" title={entry.projectName}>
                    {entry.projectName}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    {settings.hidden?.includes(item.id) ? (
                      <Trans>Hidden from library</Trans>
                    ) : install?.local ? (
                      <Trans>Removing it from your library leaves its files where they are.</Trans>
                    ) : (
                      <Trans>Saved in your library</Trans>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Customize id={item.id} compact />
                  <HideButton id={item.id} compact />
                  <button
                    type="button"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-danger/25 bg-danger/10 px-2.5 text-xs font-medium whitespace-nowrap text-danger transition-colors hover:border-danger/45 hover:bg-danger/18"
                    onClick={() => {
                      if (install && !install.local) return confirmUninstall({ entry, remove: true, then: onClose });
                      remove(entry.id);
                      onClose?.();
                    }}
                  >
                    <Trash2 size={13} className="shrink-0" aria-hidden="true" />
                    <span>{install && !install.local ? t`Remove from library…` : t`Remove from library`}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Structured hairline-divided metadata rows */}
            <div className="flex min-w-0 flex-col divide-y divide-line">
              <div className="pb-3.5">
                <Consoles id={item.id} />
              </div>
              <Tags id={item.id} />
            </div>

            {isOwn(item.id) && (
              <div className="flex flex-col gap-2 border-t border-line pt-3">
                <ChangeGame id={item.id} />
                {switchable.length === 0 && <LinkToCatalog id={item.id} />}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Right column: Releases + Shortcuts */}
      {hasRightManageColumn && (
        <div className="flex min-w-0 flex-col gap-5">
          {(site || hasRepo) && (
            <ReleasesTab
              entry={entry}
              detail={detail}
              history={history}
              checking={checking}
              openVersion={at && "releases" in at ? at.releases : undefined}
              compact
            />
          )}
          {install && shortcutsOn(config.os) && (
            <section className="panel-group flex flex-col gap-3 rounded-xl border border-line bg-panel p-5" aria-label={t`Shortcuts`}>
              <h3 className="m-0 inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">
                <Link2 size={14} aria-hidden="true" />
                <span>
                  <Trans>Shortcuts</Trans>
                </span>
              </h3>
              <Shortcuts entry={entry} />
            </section>
          )}
        </div>
      )}
    </section>
  );
  useEffect(() => {
    void loadManifestGames(entry);
  }, [entry.id, install?.version, loadManifestGames]); // eslint-disable-line react-hooks/exhaustive-deps
  const missingArtSlugs = useMemo(
    () => (entry.games.length > 1 ? entry.games.flatMap((g) => (!g.art && g.slug ? [g.slug] : [])) : []),
    [entry.games],
  );
  const gameArts = useGameArts(client, missingArtSlugs, missingArtSlugs.length > 0);
  const resolvedPack = useMemo(
    () => resolvePackGames(entry, manifestGames[entry.id], install, gameArts),
    [entry, manifestGames, install, gameArts],
  );
  const includedGameItems: IncludedGameItem[] = useMemo(() => {
    if (resolvedPack.games.length < 2) return [];
    const pinnedSet = new Set(settings.packGames?.[entry.id] ?? []);
    const hiddenSet = new Set(settings.hiddenPackGames?.[entry.id] ?? []);
    const isSmallPack = resolvedPack.eligibleToSplit && resolvedPack.games.length <= SMALL_PACK_LIMIT;
    return resolvedPack.games.map((g) => {
      const ready = isSubGameReady(entry, install, g);
      const pinned = pinnedSet.has(g.gameId);
      const hidden = hiddenSet.has(g.gameId);
      const shownInLibrary = resolvedPack.eligibleToSplit && !hidden && (isSmallPack || pinned || ready);
      const consoleLabel = g.console ? (consoleNames[g.console] ?? g.console.toUpperCase()) : undefined;
      return {
        key: g.gameId,
        title: g.title,
        art: g.art,
        consoleLabel,
        subtitle: install && !g.hasDirectArgs && resolvedPack.eligibleToSplit ? t`Pick in ${entry.projectName}` : undefined,
        badge: ready ? t`Ready` : shownInLibrary && item ? t`In Library` : undefined,
        badgeTone: ready ? "green" : "default",
        onOpen: g.slug ? () => onOpenGame({ slug: g.slug!, title: g.title }) : undefined,
        actions:
          install || (item && resolvedPack.eligibleToSplit) ? (
            <>
              {install && (
                <button
                  type="button"
                  className="inline-flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg bg-accent px-2 py-1 text-[11px] font-semibold text-on-accent transition-colors hover:bg-accent-hover"
                  onClick={() => void play(entry.id, undefined, undefined, undefined, undefined, { portGameId: g.portGameId, gameId: g.gameId })}
                >
                  <Play size={11} fill="currentColor" aria-hidden="true" />
                  <span className="truncate">{ready || g.inputs.length === 0 ? t`Play` : t`Set up`}</span>
                </button>
              )}
              {item && resolvedPack.eligibleToSplit && (
                <button
                  type="button"
                  title={shownInLibrary ? t`Remove from library shelf` : t`Show as its own card in library`}
                  aria-label={shownInLibrary ? t`Remove ${g.title} from library shelf` : t`Show ${g.title} in library`}
                  className={`inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border text-xs transition-colors ${
                    shownInLibrary
                      ? "border-accent/50 bg-accent-soft text-accent hover:bg-accent/20"
                      : "border-line bg-field text-muted hover:border-line-strong hover:text-strong"
                  }`}
                  onClick={() => {
                    if (shownInLibrary) {
                      if (pinned) pinPackGame(entry.id, g.gameId, false);
                      else hidePackGame(entry.id, g.gameId, true);
                    } else {
                      pinPackGame(entry.id, g.gameId, true);
                    }
                  }}
                >
                  <Pin size={12} aria-hidden="true" />
                </button>
              )}
            </>
          ) : undefined,
      };
    });
  }, [resolvedPack, entry, install, item, settings.packGames, settings.hiddenPackGames, consoleNames, onOpenGame, play, pinPackGame, hidePackGame]);

  const panel = (
    <>
      {tab === "overview" && (
        <>
          {/* A Linux build came out since the player installed Windows' through Wine: first, as it changes how it plays. */}
          {site && <LinuxBuildNotice entry={entry} />}
          {includedGameItems.length > 1 && (
            <IncludedGamesGrid
              games={includedGameItems}
              description={
                install && resolvedPack.eligibleToSplit
                  ? t`Pick a game to set up or launch directly. They share one download.`
                  : t`One download covers every game listed here.`
              }
            />
          )}
          {install && resolvedPack.kind === "editions" && resolvedPack.games[0]?.editions.length >= 2 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel px-4 py-3 text-sm">
              <div className="min-w-0">
                <strong className="font-semibold text-strong">{t`Console edition`}</strong>
                <span className="ml-2 text-muted">
                  {(() => {
                    const lead = resolvedPack.games[0];
                    const leadId = lead.leadPortGameId ?? lead.portGameId ?? lead.gameId;
                    const active = lead.editions.find((e) => e.id === install.editions?.[leadId]);
                    return active ? `${active.name} (${consoleNames[active.console] ?? active.console.toUpperCase()})` : t`Not chosen yet`;
                  })()}
                </span>
              </div>
              <button
                type="button"
                className="cursor-pointer rounded-lg border border-line bg-field px-3 py-1.5 text-xs font-semibold text-fg transition-colors hover:border-line-strong hover:bg-field-hover hover:text-strong"
                onClick={() => {
                  const lead = resolvedPack.games[0];
                  const leadId = lead.leadPortGameId ?? lead.portGameId ?? lead.gameId;
                  setUpCopy({ id: entry.id, leadPortGameId: leadId, editions: lead.editions });
                }}
              >
                {t`Change edition…`}
              </button>
            </div>
          )}
          {/* Narrow screens: Media + App Details stack cleanly over the README; wide screens show them in the right rail. */}
          {site && !rail && media.length > 0 && <MediaCard videos={media} slug={entry.slug} name={entry.projectName} />}
          {(site || hasRepo) && !rail && (
            <ProjectDetails
              entry={entry}
              detail={detail}
              repoInfo={repoInfo}
              source={removedSource ?? source}
              historyItems={history.items}
              latestHistory={history.items?.[0]}
              customReleases={hasRepo ? history.all : undefined}
              onOpenReleases={site || hasRepo ? openReleasesTab : undefined}
              hideFeatures={features.length > 0}
              unchecked={!site}
            />
          )}
          {/* Under its facts, as on the website: something there wrong or missing, for maintainers to fix. */}
          {site && !rail && <CorrectionStatusPanel entry={entry} />}
          {site && !rail && <ShareSetupPrompt entry={entry} install={install} onSignIn={onSignIn} />}
          <Readme entry={entry} source={source} repoDescription={repoInfo?.description} asked={readmeAsked} tall={rail} onArrived={() => setReadmeIn(entry.slug)} />
        </>
      )}
      {tab === "releases" && <ReleasesTab entry={entry} detail={detail} history={history} checking={checking} openVersion={at && "releases" in at ? at.releases : undefined} />}
      {(tabs.length ? tab === "manage" : true) && computer}
      {tab === "settings" && settingsTab.length > 0 && <PortSettingsTab entry={entry} state={portSettings} />}
      {tab === "discussions" && <DiscussionsTab entryId={entry.id} thread={thread} detailsBeside={rail} />}
      {tab === "feedback" && (
        <FeedbackTab
          entry={entry}
          source={source}
          releases={releases.items}
          own={own}
          mine={mine}
          onSaved={refresh}
          tierFilter={reviewTier}
          setTierFilter={setReviewTier}
          reviewList={reviewList}
          intent={intent}
          onIntentDone={() => setIntent(null)}
          onShare={share}
          removedFromCatalog={removed}
        />
      )}
    </>
  );
  const heroBtnSurface =
    "border border-line-strong bg-panel text-text-2 hover:border-line-strong hover:bg-field-hover hover:text-strong focus-visible:border-line-strong focus-visible:bg-field-hover focus-visible:text-strong";
  const heroDangerSurface =
    "border border-line-strong bg-panel text-danger hover:border-[color-mix(in_srgb,var(--danger)_45%,var(--line-strong))] hover:bg-[color-mix(in_srgb,var(--danger)_14%,var(--panel))] hover:text-[var(--red-strong)] focus-visible:border-[color-mix(in_srgb,var(--danger)_45%,var(--line-strong))] focus-visible:bg-[color-mix(in_srgb,var(--danger)_14%,var(--panel))] focus-visible:text-[var(--red-strong)]";
  const heroGrowClass =
    "grow-label group inline-flex h-[44px] min-h-[44px] min-w-[44px] items-center justify-center gap-0 overflow-hidden rounded-[10px] px-[12px] text-[14px] font-semibold whitespace-nowrap transition-[background-color,color,border-color,box-shadow,opacity,transform] duration-150 motion-reduce:transition-none [&_svg]:size-[18px] [&_svg]:shrink-0";
  const growTextClass =
    "grow-text hidden @min-[1040px]/hero:inline-block max-w-0 overflow-hidden opacity-0 transition-[max-width,margin-left,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none group-hover:ml-2 group-hover:max-w-[180px] group-hover:opacity-100 group-focus-visible:ml-2 group-focus-visible:max-w-[180px] group-focus-visible:opacity-100";
  const eyebrowText = [eyebrow, entry.games.length === 0 && PROJECT_TYPE_LABELS[entry.projectType] && i18n._(PROJECT_TYPE_LABELS[entry.projectType])]
    .filter(Boolean)
    .join(" · ")
    .toLocaleUpperCase(i18n.locale);
  const versionBadge = (entry.verified || install || early) && (
    <div className="app-version inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-full border border-line bg-panel px-2.5 py-0.5 text-xs [.app-backdrop.has-art_&]:border-white/22 [.app-backdrop.has-art_&]:bg-[rgb(12_17_25/0.66)] [.app-backdrop.has-art_&]:text-[#f3f7fb] [.app-backdrop.has-art_&]:backdrop-blur-[8px]">
      {entry.verified && pulledVerified(catalog[entry.id]) ? (
        <span className="verified withdrawn inline-flex items-center gap-1 text-danger" title={pulledVerified(catalog[entry.id])?.reason}>
          <ShieldX size={13} />
          <Trans>{verifiedVersion} · withdrawn</Trans>
        </span>
      ) : entry.verified && (
        <span className="verified inline-flex items-center gap-1 font-medium text-green">
          <ShieldCheck size={13} />
          {isOwn(entry.id)
            ? t`${verifiedVersion} · not checked by Quiver`
            : entry.verified.pinned
              ? verifiedVersion
              : t`${verifiedVersion} · downloads can't be checked`}
        </span>
      )}
      {install && !install.local && !(entry.verified && !pulledVerified(catalog[entry.id]) && versionKnown(install) && versionLabel(install.version) === verifiedVersion) && (
        <span className="muted text-xs text-muted">
          {versionKnown(install) ? (() => {
            const installedVersion = boxVersion(versionLabel(install.version));
            // With nothing but a setup program that hasn't run, there's nothing installed yet.
            return setupWaits(install) ? <Trans>Downloaded {installedVersion}</Trans> : <Trans>Installed {installedVersion}</Trans>;
          })() : <Trans>Installed, version unknown</Trans>}
        </span>
      )}
      {install?.unverified &&
        (install.blocked ? (
          <ReleaseBadge state="blocked" title={t`Quiver blocked it: ${blockedWhy}`} />
        ) : (
          <ReleaseBadge state="unverified" title={t`Installed before Quiver offered it`} />
        ))}
    </div>
  );
  const gameChips = entry.games.length > 0 && (
    <div className="app-path-games flex min-w-0 flex-wrap items-center gap-1.5">
      {site && entry.games.length === 1 ? (
        <WaysToPlay entry={entry} onOpenApp={onOpenApp} onOpenGame={onOpenGame} />
      ) : (
        <LinkedGameChips games={entry.games} onOpenGame={onOpenGame} />
      )}
    </div>
  );
  const stepButton = (way: "prev" | "next") => {
    const step = steps?.[way];
    const Icon = way === "prev" ? ChevronLeft : ChevronRight;
    const label = !step ? (way === "prev" ? t`Previous` : t`Next`) : way === "prev" ? t`Previous app: ${step.name}` : t`Next app: ${step.name}`;
    // At the end of what has come of a longer list, the focus goes on the way back instead.
    const focused = navFocus && (steps?.[navFocus] ? navFocus === way : navFocus !== way);
    return (
      <button
        type="button"
        data-library-nav={way}
        data-autofocus={focused ? "" : undefined}
        className={`inline-flex h-6 w-6 items-center justify-center transition-colors disabled:pointer-events-none disabled:opacity-40 ${
          hero ? "text-white/85 hover:bg-white/15 hover:text-white" : "text-text-2 hover:bg-field-hover hover:text-strong"
        }`}
        aria-label={label}
        title={step?.name}
        disabled={!step}
        onClick={() => list && step && onStep?.(list, step, way)}
      >
        <Icon size={14} aria-hidden="true" />
      </button>
    );
  };
  return (
    <section ref={page} className="app-page" aria-label={entry.projectName}>
      <div className="app-hero-split @container/hero relative z-[2] isolate bg-bg">
        {hero && (
          <div className="app-hero-art pointer-events-none absolute inset-x-0 top-0 z-[-1] h-[clamp(150px,22cqw,280px)] overflow-hidden">
            <SourcedImage
              key={hero}
              className="backdrop-art size-full animate-[app-cover-in_0.16s_ease_backwards] object-cover object-[center_24%] opacity-100 saturate-[1.06] contrast-[1.02] motion-reduce:animate-none"
              sources={launcherHero(hero)}
              alt=""
              priority
              onFail={() => setFailedHeroes((prev) => (hero && !prev.includes(hero) ? [...prev, hero] : prev))}
            />
            <div
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgb(0_0_0/0.16)_0%,transparent_20%,transparent_44%,color-mix(in_srgb,var(--bg)_78%,transparent)_76%,var(--bg)_100%)]"
              aria-hidden="true"
            />
          </div>
        )}
        <div className="px-[var(--gutter)]">
        <div
          className={`backdrop-inner relative mx-auto flex w-[min(100%,max(1200px,82%),1600px)] flex-col ${
            hero ? "pt-4 pb-5" : "gap-3.5 pt-4 pb-5"
          }`}
        >
          {/* Top navigation bar: compact floating glass pill over art */}
          <div
            className={`app-path flex flex-wrap items-center gap-x-2.5 gap-y-1.5 self-start empty:hidden ${
              hero
                ? "rounded-xl border border-white/15 bg-[rgb(12_17_25/0.62)] px-2.5 py-1 text-white shadow-[0_4px_16px_rgb(0_0_0/0.28)] backdrop-blur-md"
                : ""
            }`}
          >
            {onClose && (
              <button
                className={`back-link inline-flex h-6 items-center gap-1.5 bg-transparent py-0 text-[11px] leading-none font-semibold tracking-[1.5px] uppercase transition-[color,opacity] duration-150 motion-reduce:transition-none hover:opacity-100 focus-visible:opacity-100 [&>.lucide-arrow-left]:transition-[translate] [&>.lucide-arrow-left]:duration-300 [&>.lucide-arrow-left]:ease-[cubic-bezier(0.22,1,0.36,1)] hover:[&>.lucide-arrow-left]:-translate-x-1 focus-visible:[&>.lucide-arrow-left]:-translate-x-1 motion-reduce:[&>.lucide-arrow-left]:transition-none ${
                  hero
                    ? "text-white/92 opacity-90 hover:text-white focus-visible:text-white"
                    : "text-text-2 opacity-75 hover:text-strong focus-visible:text-strong"
                }`}
                onClick={onClose}
              >
                <ArrowLeft size={14} className="shrink-0" />
                {toLibrary && <Library size={13} className="shrink-0" aria-hidden="true" />}
                {toDiscover && <Compass size={13} className="shrink-0" aria-hidden="true" />}
                <span>{back}</span>
              </button>
            )}
            {steps && (steps.prev || steps.next) && (
              <div
                className={`inline-flex items-center overflow-hidden rounded-lg border ${
                  hero ? "border-white/20 bg-white/10" : "border-line-strong/80 bg-panel/75"
                }`}
                role="group"
                aria-label={t`Previous and next app`}
              >
                {stepButton("prev")}
                <span className={`h-3.5 w-px ${hero ? "bg-white/20" : "bg-line-strong/70"}`} aria-hidden="true" />
                {stepButton("next")}
              </div>
            )}
          </div>

          {/* Unobstructed art breathing space (cover naturally rises into the bottom fade while bottom-aligning flush with the hero) */}
          {hero && (
            <div
              className={
                onClose
                  ? "h-[clamp(78px,11cqw,138px)]"
                  : "h-[clamp(98px,13.5cqw,164px)]"
              }
              aria-hidden="true"
            />
          )}

          {/* Zone 2: Clean identity & action stage sitting on solid page background — buttons anchored left under title for fast controller reach; Review + Features aligned right with App Details */}
          {(() => {
            const hasRightCol = Boolean(site || features.length > 0 || (install && foldersOn(config.os) && !(job && !("error" in job))));
            // content-start: macOS 14's WebKit otherwise stretches the rows to a height it takes from the window, as the
            // box art's height is a percentage, and draws the header over the tabs and what's under them.
            return (
              <div
                className={`app-hero grid grid-cols-[auto_minmax(0,1fr)] content-start items-end gap-x-4 gap-y-3 @min-[640px]/hero:gap-x-6 @min-[640px]/hero:gap-y-3.5 ${
                  hasRightCol ? "@min-[1040px]/hero:grid-cols-[auto_minmax(0,1fr)_300px]" : "@min-[1040px]/hero:grid-cols-[auto_minmax(0,1fr)]"
                }`}
              >
                {/* Capsule or App Icon */}
                <div className="col-start-1 row-start-1 self-end @min-[640px]/hero:row-span-2">
                  {capsule ? (
                    <div className="relative shrink-0">
                      <Artwork
                        src={capsule}
                        sources={cardSources(capsule, "240px")}
                        name={entry.projectName}
                        className="aspect-[2/3] w-[96px] overflow-hidden rounded-xl border border-line-strong/90 bg-panel p-0 shadow-[0_14px_36px_rgb(0_0_0/0.42)] @min-[640px]/hero:w-[128px] @min-[1040px]/hero:w-[144px] [&>img]:size-full [&>img]:object-cover"
                      />
                      {appIcon && appIcon !== capsule && (
                        <Artwork
                          src={appIcon}
                          name=""
                          className="absolute -right-2 -bottom-2 size-9 rounded-[10px] border-2 border-bg bg-panel p-1 shadow-[0_6px_16px_rgb(0_0_0/0.45)] @min-[640px]/hero:size-10 [&>img]:size-full [&>img]:object-contain"
                        />
                      )}
                    </div>
                  ) : (
                    <Artwork
                      src={appIcon}
                      name={entry.projectName}
                      className="size-[72px] shrink-0 rounded-2xl border border-line-strong bg-panel p-2.5 shadow-[0_10px_28px_rgb(0_0_0/0.24)] @min-[640px]/hero:size-[88px]"
                    />
                  )}
                </div>

                {/* Identity: Eyebrow, Game chips, Title, Byline */}
                <div className="app-heading col-start-2 row-start-1 flex min-w-0 flex-col gap-2 self-end">
                  {(eyebrowText || gameChips) && (
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      {eyebrowText && (
                        <div className="eyebrow inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[1.3px] text-accent">
                          <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
                          {eyebrowText}
                        </div>
                      )}
                      {eyebrowText && gameChips && <span className="hidden text-muted/50 @min-[480px]/hero:inline" aria-hidden="true">·</span>}
                      {gameChips}
                    </div>
                  )}

                  <div className="app-title group flex min-w-0 items-center gap-2">
                    <h1
                      className="m-0 min-w-0 text-[24px] font-bold leading-[1.12] tracking-tight text-strong @min-[640px]/hero:text-[30px] @min-[1040px]/hero:text-[34px]"
                      onDoubleClick={item ? () => askName(item.id) : undefined}
                    >
                      {entry.projectName}
                    </h1>
                    {item && (
                      <button
                        type="button"
                        className="title-rename inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent p-0 text-muted opacity-55 group-hover:opacity-100 hover:bg-field-hover hover:text-strong focus-visible:opacity-100"
                        aria-label={t`Rename ${app}`}
                        title={t({ message: "Rename", comment: "Button beside an app's name on its page: gives it a name of the player's own" })}
                        onClick={() => askName(item.id)}
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </button>
                    )}
                    {site && managesCatalog(user) && (
                      <button
                        type="button"
                        className="title-rename title-admin inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent p-0 text-muted opacity-55 group-hover:opacity-100 hover:bg-field-hover hover:text-strong focus-visible:opacity-100"
                        aria-label={t({ message: "Edit in admin", comment: "Button beside an app's name on its page, only for catalog maintainers and admins: opens the app's entry on the website's admin pages" })}
                        title={t`Open ${app} in the catalog's admin pages on quiverlauncher.com`}
                        onClick={() => void native.openUrl(`${SITE}/admin/entries/${encodeURIComponent(entry.id)}/overview`)}
                      >
                        <Wrench size={15} aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  {/* Calm byline row: Developer · Version · Easy setup · Play time (platforms live once in App Details) */}
                  {(() => {
                    const playedSeconds = install?.playTime ?? 0;
                    const hasPlayed = playedSeconds > 0 || Boolean(install?.lastPlayed);
                    const author = !developer ? repoInfo?.author : undefined;
                    if (!developer && !author && !hasEasySetup(entry) && !versionBadge && !hasPlayed && !(removed && removedNoticeHidden)) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px] text-text-2">
                        {developer ? (
                          <span className="inline-flex flex-wrap items-center gap-1.5">
                            <span className="text-muted">
                              <Trans comment="Before a developer's name in the app hero">by</Trans>
                            </span>
                            <DeveloperLink developer={developer} name={detail?.project.author || developer.name} own={!detail} badges={detail?.developerBadges} onFilter={onOpenDeveloper} />
                          </span>
                        ) : author ? (
                          <span className="inline-flex flex-wrap items-center gap-1.5">
                            <span className="text-muted">
                              <Trans comment="Before a developer's name in the app hero">by</Trans>
                            </span>
                            <span className="font-medium text-strong">{author}</span>
                          </span>
                        ) : null}
                        {versionBadge}
                        {removed && removedNoticeHidden && (
                          <button
                            type="button"
                            className="removed-catalog-pill inline-flex cursor-pointer items-center gap-1 rounded-full border border-line bg-panel/75 px-2.5 py-0.5 text-xs text-muted transition-colors hover:border-line-strong hover:text-text-2 [.app-backdrop.has-art_&]:border-white/20 [.app-backdrop.has-art_&]:bg-[rgb(12_17_25/0.55)] [.app-backdrop.has-art_&]:text-[#cbd5e1]"
                            title={t`No longer listed in the Quiver catalog. Click to show details.`}
                            onClick={() => setRemovedNotice(false)}
                          >
                            <Info size={12} aria-hidden="true" />
                            <span>
                              <Trans>No longer on Quiver</Trans>
                            </span>
                          </button>
                        )}
                        {hasEasySetup(entry) && <EasySetupChip />}
                        {hasPlayed && (
                          <span
                            className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted tabular-nums"
                            title={install?.lastPlayed ? fullDate(install.lastPlayed) : undefined}
                          >
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                              <Clock size={13} aria-hidden="true" />
                              <span>{playedSeconds > 0 ? playTimeLabel(playedSeconds) : t`Played`}</span>
                            </span>
                            {install?.lastPlayed && (
                              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                <span aria-hidden="true">·</span>
                                <span>{t`Last played ${relativeTime(install.lastPlayed)}`}</span>
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Primary action buttons: directly below byline on the left for immediate controller d-pad reach */}
                <div className="app-main-actions col-span-full row-start-2 min-w-0 @min-[640px]/hero:col-span-1 @min-[640px]/hero:col-start-2">
                  <div className="app-actions flex flex-wrap items-center gap-2 max-[600px]:[&>.get-split]:min-w-0 max-[600px]:[&>.get-split]:flex-[1_1_150px] max-[600px]:[&>.primary]:min-w-0 max-[600px]:[&>.primary]:flex-[1_1_150px] max-[600px]:[&>.progress-row]:min-w-0 max-[600px]:[&>.progress-row]:flex-[1_1_150px] max-[600px]:[&>.row]:min-w-0 max-[600px]:[&>.row]:flex-[1_1_150px] max-[600px]:[&>.wide]:min-w-0 max-[600px]:[&>.wide]:flex-[1_1_150px]">
                    <Action entry={entry} apart />
                    {!install && locatable(entry.id, install, job) && foldersOn(config.os) && !(job && "error" in job) && (
                      <button
                        className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-3.5 text-[15px] font-semibold whitespace-nowrap transition-[background-color,color,border-color,box-shadow,opacity,transform] duration-150 motion-reduce:transition-none ${heroBtnSurface}`}
                        onClick={() => void locateInstall(entry)}
                      >
                        <FolderSearch size={17} /> <Trans>Locate existing install…</Trans>
                      </button>
                    )}
                    {install && foldersOn(config.os) && (
                      <button
                        className={`${heroGrowClass} ${heroBtnSurface}`}
                        aria-label={t`Open folder`}
                        title={t`Open folder`}
                        onClick={() => (setProblem(null), native.openFolder(entry.id).catch((e) => setProblem(String(e))))}
                      >
                        <FolderOpen size={17} />
                        <span className={growTextClass} aria-hidden="true">
                          <Trans>Open folder</Trans>
                        </span>
                      </button>
                    )}
                    {install && ownLauncher && !(job && !("error" in job)) && (
                      <button
                        className={`${heroGrowClass} ${heroBtnSurface}`}
                        aria-label={ownAction.text}
                        title={ownAction.text}
                        onClick={() => void play(entry.id, undefined, undefined, undefined, ownAction.own)}
                      >
                        {ownAction.own ? <SquareMenu size={17} /> : <Play size={17} />}
                        <span className={growTextClass} aria-hidden="true">
                          {ownAction.text}
                        </span>
                      </button>
                    )}
                    {install && !install.local && !(job && !("error" in job)) && (
                      <button
                        className={`danger ${heroGrowClass} ${heroDangerSurface}`}
                        aria-label={t`Uninstall`}
                        title={t`Uninstall`}
                        onClick={() => confirmUninstall({ entry })}
                      >
                        <Trash2 size={17} />
                        <span className={growTextClass} aria-hidden="true">
                          <Trans>Uninstall</Trans>
                        </span>
                      </button>
                    )}
                    {site && <MoreActions entry={entry} discover={!item} installed={install && !install.local ? install.version : undefined} install={install} onSignIn={onSignIn} onHidden={onHidden} />}
                  </div>
                </div>

                {/* Right column on widescreen (aligned with 300px App Details); side-by-side strip on medium widths; stacked full-width on phones */}
                {hasRightCol && (() => {
                  const hasFeedbackStrip = Boolean((site && !removed) || (install && foldersOn(config.os) && !(job && !("error" in job))));
                  return (
                    <div
                      className={`app-hero-meta col-span-full row-start-3 flex min-w-0 flex-col gap-2.5 @min-[1040px]/hero:col-span-1 @min-[1040px]/hero:col-start-3 @min-[1040px]/hero:row-start-1 @min-[1040px]/hero:row-span-2 @min-[1040px]/hero:flex-col @min-[1040px]/hero:items-stretch @min-[1040px]/hero:gap-2.5 @min-[1040px]/hero:border-t-0 @min-[1040px]/hero:pt-0 @min-[1040px]/hero:self-end ${
                        hasFeedbackStrip && features.length > 0
                          ? "@min-[640px]/hero:flex-row @min-[640px]/hero:items-start @min-[640px]/hero:gap-4 @min-[640px]/hero:border-t @min-[640px]/hero:border-line/70 @min-[640px]/hero:pt-3"
                          : ""
                      }`}
                    >
                      {hasFeedbackStrip && (
                        <div
                          className={`flex flex-col items-stretch gap-2 ${
                            features.length > 0
                              ? "@min-[640px]/hero:w-auto @min-[640px]/hero:min-w-[220px] @min-[640px]/hero:max-w-[280px] @min-[640px]/hero:shrink-0 @min-[1040px]/hero:w-full @min-[1040px]/hero:min-w-0 @min-[1040px]/hero:max-w-none"
                              : "w-full"
                          }`}
                        >
                          {install && foldersOn(config.os) && !(job && !("error" in job)) && <OwnCopyChips entry={entry} install={install} />}
                          {site && !removed && (
                            <div className="app-feedback-spot w-full min-w-0">
                              <FeedbackBox entry={entry} count={said} own={own} onShare={share} onOpen={showReviews} />
                            </div>
                          )}
                        </div>
                      )}
                      {features.length > 0 && (
                        <div
                          className={`grid min-w-0 grid-cols-2 gap-x-3 gap-y-1.5 border-t border-line/70 pt-2 text-[12px] font-medium text-text-3 @min-[1040px]/hero:flex-none @min-[1040px]/hero:grid-cols-2 @min-[1040px]/hero:border-t @min-[1040px]/hero:border-l-0 @min-[1040px]/hero:pt-2 @min-[1040px]/hero:pl-0 ${
                            hasFeedbackStrip
                              ? "@min-[640px]/hero:flex-1 @min-[640px]/hero:grid-cols-2 @min-[840px]/hero:grid-cols-3 @min-[640px]/hero:border-t-0 @min-[640px]/hero:border-l @min-[640px]/hero:border-line/70 @min-[640px]/hero:pt-0.5 @min-[640px]/hero:pl-4"
                              : "@min-[640px]/hero:grid-cols-3"
                          }`}
                          aria-label={t`Features`}
                        >
                          {features.slice(0, 6).map((f) => (
                            <span key={f.tag} className="inline-flex min-w-0 items-center gap-1.5" title={f.label}>
                              <span className="size-1.5 shrink-0 rounded-full bg-accent/80" aria-hidden="true" />
                              <span className="truncate">{f.label}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })()}

          {/* Full-width status notices strip (only rendered when there's an alert, update, or early release) */}
          {(showRemovedBanner || pulled || keptSetup || early || problem || switchable.length > 0 || install?.differs || (install && !install.local && install.updates === "pinned") || (update && hasUpdate(known, install)) || (update && install?.updates !== "pinned" && declinedUpdate(known, install)) || (install && !install.local && updatesOf(settings, install) === "auto" && skipped(known, install))) && (
            <div className="mt-3 flex flex-col gap-2 border-t border-line/60 pt-3">
              {showRemovedBanner && (
                <div
                  className="removed-catalog-notice flex items-center justify-between gap-3 rounded-lg border border-line bg-panel/80 px-3.5 py-2 text-xs text-text-2"
                  role="status"
                >
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <Info size={14} className="shrink-0 text-muted" aria-hidden="true" />
                    <span className="min-w-0 leading-[1.45]">
                      <strong className="font-semibold text-strong">
                        <Trans>No longer on Quiver</Trans>
                      </strong>{" "}
                      <span className="text-muted">
                        <Trans>This app is no longer listed in the catalog. Installed copies still work, but updates, reviews, and discussions aren&apos;t available.</Trans>
                      </span>
                      {removedReason && (
                        // Quiver staff's own words: plain text, never read as Markdown or for links.
                        <span className="removed-catalog-reason mt-0.5 flex flex-wrap items-start gap-x-1.5">
                          {t({ message: "Reason", comment: "Before why an app was removed from the catalog, as Quiver staff wrote it" })}
                          <span className="min-w-0 whitespace-pre-line text-strong [overflow-wrap:anywhere]" dir="auto">
                            {removedReason}
                          </span>
                        </span>
                      )}
                      {removedSource && (
                        <span className="removed-catalog-project mt-0.5 flex flex-wrap items-start gap-x-1.5">
                          {t({ message: "Source", comment: "Where an app's code is: a link to its repository" })}
                          <RepositoryLink source={removedSource} />
                        </span>
                      )}
                      {replacement && <ReplacementOffer key={replacement.id} entry={entry} to={replacement} onOpenApp={onOpenApp} />}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-transparent px-2 py-1 text-xs font-medium text-muted transition-colors hover:border-line hover:bg-field hover:text-strong"
                    aria-label={t`Hide notice`}
                    onClick={() => setRemovedNotice(true)}
                  >
                    <X size={13} aria-hidden="true" />
                    <span>
                      <Trans>Hide</Trans>
                    </span>
                  </button>
                </div>
              )}
              {pulled && (
                <div
                  className="withdrawn-notice flex max-w-[680px] items-start gap-3 rounded-lg border border-[color-mix(in_srgb,var(--danger)_45%,transparent)] bg-[color-mix(in_srgb,var(--danger)_12%,var(--panel))] px-4 py-3 [&>svg]:mt-px [&>svg]:flex-none [&>svg]:text-danger"
                  role="alert"
                >
                  <ShieldX size={18} aria-hidden="true" />
                  <p className="m-0 grid gap-0.5 text-sm leading-[1.45] text-[var(--red-text)]">
                    <strong className="font-semibold text-[var(--red-strong)]">
                      <Trans>{pulledVersion} was withdrawn</Trans>
                    </strong>
                    <span>{pulled.reason}</span>
                  </p>
                </div>
              )}
              {keptSetup && (
                <p className={`${RELEASE_PINNED_LINE_CLASS} kept-setup`} role="status">
                  <Package size={14} aria-hidden="true" />
                  <span>
                    {setupWaits(install) ? (
                      <Trans>This download is a setup program, and it hasn&apos;t run yet. Run its setup to install the app.</Trans>
                    ) : (
                      <Trans>{keptVersion} is a setup program, and it hasn&apos;t run yet. Play starts the version you have.</Trans>
                    )}
                  </span>
                  {!setupWaits(install) && (
                    <button type="button" className={LINK_BTN_CLASS} onClick={() => void runKeptSetup(entry.id)}>
                      <Trans>Run its setup</Trans>
                    </button>
                  )}
                  <button type="button" className={LINK_BTN_CLASS} onClick={() => haveUpdate(entry.id, keptSetup.as)}>
                    <Trans comment="Hides the note that a version's setup program hasn't run: the player installed that version themselves">I&apos;ve installed it</Trans>
                  </button>
                </p>
              )}
              {early && (
                <p className={RELEASE_PINNED_LINE_CLASS}>
                  <span>
                    <EarlyStatus version={earlyVersion} releasedAt={early.releasedAt} />
                  </span>
                  <button type="button" className={LINK_BTN_CLASS} onClick={() => void get(known, undefined, { early: true })}>
                    {install ? <Trans>Update early…</Trans> : <Trans>Install latest…</Trans>}
                  </button>
                </p>
              )}
              {problem && (
                <p className="job-error text-[13px] text-danger" role="status">
                  {problem}
                </p>
              )}
              {switchable.length > 0 && (
                <p className={RELEASE_PINNED_LINE_CLASS}>
                  <ShieldCheck size={14} aria-hidden="true" />
                  <span>
                    {install ? (
                      <Trans>Quiver&apos;s catalog lists this app now, and checks its releases. Switching keeps its files, play time and your settings.</Trans>
                    ) : (
                      <Trans>Quiver&apos;s catalog lists this app now, and checks its releases.</Trans>
                    )}
                  </span>
                  {switchable.length === 1 ? (
                    <button type="button" className={LINK_BTN_CLASS} onClick={() => switchToCatalog(entry.id, switchable[0])}>
                      <Trans>Switch to the catalog&apos;s</Trans>
                    </button>
                  ) : (
                    switchable.map((app) => {
                      const name = app.projectName;
                      return (
                        <button type="button" key={app.id} className={LINK_BTN_CLASS} onClick={() => switchToCatalog(entry.id, app)}>
                          <Trans>Switch to {name}</Trans>
                        </button>
                      );
                    })
                  )}
                </p>
              )}
              {install?.differs && (
                <p className={`${RELEASE_PINNED_LINE_CLASS} differs [&_svg]:text-[var(--unverified)]`} role="alert">
                  <ShieldAlert size={14} aria-hidden="true" />
                  <span>
                    <Trans>The {installedVersion} Quiver offers isn&apos;t the file you installed.</Trans>
                  </span>
                  <button type="button" className={LINK_BTN_CLASS} onClick={() => get(entry)}>
                    <Trans>Reinstall {installedVersion}</Trans>
                  </button>
                </p>
              )}
              {install && !install.local && install.updates === "pinned" && (
                <p className={RELEASE_PINNED_LINE_CLASS}>
                  <Pin size={14} aria-hidden="true" />
                  <span>
                    {update ? (
                      <Trans>Pinned to {installedVersion}. {updateVersion} is available.</Trans>
                    ) : (
                      <Trans>Pinned to {installedVersion}.</Trans>
                    )}
                  </span>
                  <button type="button" className={LINK_BTN_CLASS} onClick={() => setUpdates(entry.id, undefined)}>
                    <Trans>Unpin</Trans>
                  </button>
                </p>
              )}
              {update && hasUpdate(known, install) && (
                <p className={RELEASE_PINNED_LINE_CLASS}>
                  <span>
                    {versionKnown(install) ? (
                      <Trans>{updateVersion} is available.</Trans>
                    ) : (
                      <Trans>Quiver Launcher doesn&apos;t know which version this is. {updateVersion} is available.</Trans>
                    )}
                  </span>
                  {site && (
                    <button type="button" className={LINK_BTN_CLASS} onClick={() => setChangelogOpen(true)}>
                      <Trans>See changelog</Trans>
                    </button>
                  )}
                  <button type="button" className={LINK_BTN_CLASS} onClick={() => declineUpdate(entry.id, update.version)}>
                    <Trans>Skip this update</Trans>
                  </button>
                  {/* Its files are the listing's it was moved from: no version of this one. */}
                  {!install?.movedFrom?.asIs && (
                    <button type="button" className={LINK_BTN_CLASS} onClick={() => haveUpdate(entry.id, update)}>
                      <Trans>I have {updateVersion}</Trans>
                    </button>
                  )}
                </p>
              )}
              {update && install?.updates !== "pinned" && declinedUpdate(known, install) && (
                <p className={RELEASE_PINNED_LINE_CLASS}>
                  <span>
                    <Trans>You skipped {updateVersion}. Quiver Launcher offers the next new release.</Trans>
                  </span>
                  <button type="button" className={LINK_BTN_CLASS} onClick={() => get(known)}>
                    <Trans>Update to {updateVersion}</Trans>
                  </button>
                </p>
              )}
              {install && !install.local && updatesOf(settings, install) === "auto" && skipped(known, install) && (
                <p className={RELEASE_PINNED_LINE_CLASS}>
                  <span>
                    <Trans>Auto Update won&apos;t put {updateVersion} back. It installs the next new release.</Trans>
                  </span>
                  <button type="button" className={LINK_BTN_CLASS} onClick={() => setUpdates(entry.id, "pinned")}>
                    <Trans>Always stay on {installedVersion}</Trans>
                  </button>
                </p>
              )}
            </div>
          )}
        </div>
        </div>
      </div>
      {changelogOpen && update && (
        <ChangelogDialog
          entry={entry}
          to={update.version}
          have={install && versionKnown(install) ? install.version : undefined}
          onUpdate={() => {
            setChangelogOpen(false);
            void get(known);
          }}
          onAll={() => {
            setChangelogOpen(false);
            openReleasesTab();
          }}
          onClose={() => setChangelogOpen(false)}
        />
      )}
      {tabs.length > 0 && (
        <div className="detail-bar flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-y border-line bg-panel px-[var(--gutter)]">
          <div className="mx-auto flex w-[min(100%,max(1200px,82%),1600px)] min-w-0 items-center justify-center">
            <TabScroller open={tab}>
              <div className="detail-tabs mx-0 flex min-w-0 items-center [justify-content:safe_center] gap-1.5 overflow-x-auto overflow-y-hidden [scrollbar-width:none]" role="tablist" aria-label={t`App sections`}>
                <TabPrompt step="prevTab" />
                {tabs.map(([key, label, count]) => {
                  const Icon = TAB_ICONS[key];
                  const selected = tab === key;
                  const circleIcon = key === "overview" || key === "feedback";
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      className={`group relative inline-flex items-center gap-2 rounded-t-[10px] px-3.5 py-3.5 text-sm font-semibold whitespace-nowrap transition-[opacity,color] duration-180 motion-reduce:transition-none max-[760px]:px-3 max-[760px]:py-2.5 after:absolute after:right-2.5 after:bottom-0 after:left-2.5 after:h-[3px] after:rounded-t-[3px] after:bg-accent after:transition-[transform,opacity] after:duration-300 after:ease-[cubic-bezier(0.22,1,0.36,1)] after:content-[''] motion-reduce:after:transition-none focus-visible:rounded-xl focus-visible:outline-[2.5px] focus-visible:-outline-offset-[3px] focus-visible:outline-accent ${
                        selected ? "text-accent opacity-100 after:scale-x-100 after:opacity-100" : "text-muted opacity-55 hover:text-fg hover:opacity-100 after:scale-x-0 after:opacity-0"
                      }`}
                      aria-selected={selected}
                      onClick={() => (key === "discussions" && selected ? thread.close() : setTab(key))}
                      {...(tabAhead[key] ? aheadOn(`tab:${entry.id}:${key}`, tabAhead[key]) : {})}
                    >
                      <Icon
                        className={`tab-icon shrink-0 ${selected ? "text-accent [&>:first-child]:fill-accent" : "text-muted group-hover:text-fg"}${
                          selected && circleIcon ? " [&>:not(:first-child)]:fill-on-accent [&>:not(:first-child)]:stroke-on-accent" : ""
                        }`}
                        size={18}
                        aria-hidden="true"
                      />
                      {label}
                      {count !== undefined && (
                        <span
                          className={`tab-count rounded-full px-[7px] py-px text-[11px] font-normal ${
                            selected ? "bg-[color-mix(in_srgb,var(--accent)_18%,transparent)] text-accent" : "bg-field text-text-3"
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
                <TabPrompt step="nextTab" />
              </div>
            </TabScroller>
          </div>
        </div>
      )}
      <div className="app-columns grid grid-cols-[minmax(0,1fr)] justify-items-center gap-8 px-[var(--gutter)] pt-7 pb-8 select-text">
        <div
          ref={content}
          className={`${
            rail ? "app-content app-split grid grid-cols-[minmax(0,1fr)_300px] items-start gap-[30px]" : "app-content flex flex-col gap-5"
          } w-[min(100%,max(1200px,82%),1600px)] min-w-0`}
          role={tabs.length && !rail ? "tabpanel" : undefined}
        >
          {rail ? (
            <>
              <div className="app-split-main flex min-w-0 flex-col gap-5" role={tabs.length ? "tabpanel" : undefined}>
                {panel}
              </div>
              <Rail label={tab === "discussions" && thread.id ? t`About this discussion` : t`About ${app}`}>
                {tab === "discussions" && thread.id ? (
                  <ThreadDetails id={thread.id} />
                ) : (
                  <>
                    {site && media.length > 0 && <MediaCard videos={media} slug={entry.slug} name={entry.projectName} />}
                    {!capsule && media.length === 0 && entry.libraryArt?.header && (
                      <div className="panel rail-cover overflow-hidden rounded-xl border border-line bg-panel p-0 [&_.artwork]:block [&_.artwork]:aspect-[460/215] [&_.artwork]:w-full [&_.artwork]:rounded-none [&_.artwork]:p-0 [&_.artwork_img]:size-full [&_.artwork_img]:object-cover">
                        <Artwork src={entry.libraryArt.header} sources={cardSources(entry.libraryArt.header, "300px")} name={entry.projectName} />
                      </div>
                    )}
                    <ProjectDetails
                      entry={entry}
                      detail={detail}
                      repoInfo={repoInfo}
                      source={removedSource ?? source}
                      historyItems={history.items}
              latestHistory={history.items?.[0]}
                      customReleases={hasRepo ? history.all : undefined}
                      onOpenReleases={site || hasRepo ? openReleasesTab : undefined}
                      hideFeatures={features.length > 0}
                      unchecked={!site}
                    />
                    {site && <CorrectionStatusPanel entry={entry} />}
                    {site && <ShareSetupPrompt entry={entry} install={install} onSignIn={onSignIn} />}
                  </>
                )}
              </Rail>
            </>
          ) : (
            panel
          )}
        </div>
      </div>
      {site && (
        <MoreLikeThis
          entry={entry}
          onOpen={onOpenApp}
          action={(e) => <BrowseAction entry={e} onOpen={onOpenApp} />}
          held={tab === "overview" && readmeIn !== entry.slug}
        />
      )}
    </section>
  );
}

/** How wide an app's page is (not the window: in the library it shares it) before its tabs have a column beside them. */
const RAIL_FROM = 1180;

/**
 * The column beside a wide page's tabs. It stays in view as the README scrolls by, when it fits the window
 * whole: one taller would hide its foot until the page's end.
 */
function Rail({ label, children }: { label: string; children: ReactNode }) {
  const rail = useRef<HTMLElement>(null);
  const [fits, setFits] = useState(false);
  useLayoutEffect(() => {
    const el = rail.current;
    const view = el?.closest("main");
    if (!el || !view) return;
    const measure = () => setFits(el.offsetHeight + 32 <= view.clientHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const sized = new ResizeObserver(measure);
    sized.observe(el);
    sized.observe(view);
    return () => sized.disconnect();
  }, []);
  return (
    <aside
      ref={rail}
      className="app-rail flex min-w-0 flex-col gap-4 data-[fits]:sticky data-[fits]:top-4 [&_.content-panel:not(.project-details)]:px-5 [&_.content-panel:not(.project-details)]:py-[18px] [&_.content-panel>h2.eyebrow]:mt-0 [&_.content-panel>h2.eyebrow]:mb-3 [&_.thread-details_dl]:block [&_.thread-details_dl>div+div]:mt-0.5"
      data-fits={fits || undefined}
      aria-label={label}
    >
      {children}
    </aside>
  );
}

/** Browse's catalog filters; several kinds of project come from saved filters. */
/** The catalog's filters, with "here" for the platforms this computer runs (catalogOs). */
type BrowseFilters = Omit<AppQuery, "search" | "cursor" | "limit" | "projectType" | "os" | "console" | "platforms" | "verdict" | "format" | "genre" | "sort"> & { platforms?: (Os | "here")[]; sort?: Sort };
/** The orders a search's results can be in: its own, and the ones Browse has. */
type SearchOrder = GameCatalogSort | SearchSort;
/** As the Sort menu lists them, with a search as the website does. */
const BROWSE_ORDERS: readonly GameCatalogSort[] = ["added", "updated", "rating", "stars", "name", "ways"];
const SEARCH_ORDERS: readonly SearchOrder[] = ["relevance", "rating", "stars", "updated", "added", "name", "ways"];
/** Browse's filters as the player left them, whether they picked its sort, and whether they were in Games view. */
type KeptBrowse = { filters: BrowseFilters; sorted: boolean; view?: CatalogView; gameSort?: GameCatalogSort; developerName?: string };
/** Discover opened from elsewhere with one filter: a genre's games, or a developer's apps, by key and as they were named. */
type BrowseJump = { genre?: Genre; developer?: { key: string; name: string }; seq: number };
/** How long Browse waits for another filter before it asks the catalog. */
const FILTER_PAUSE = 200;
const NO_APPS: Entry[] = [];

/** Runs a Windows installer's setup again for the installed version, as to repair it. */
function ReinstallButton({ id }: { id: string }) {
  const { reinstall } = useLauncher();
  return (
    <button className={PANEL_ACTION} onClick={() => void reinstall(id)}>
      <RotateCcw size={16} aria-hidden="true" /> <Trans>Run installer again</Trans>
    </button>
  );
}

/**
 * How an installed app updates on this computer, whatever the player's default (Settings, Updates). A local app has
 * no releases to update from; a Windows installer's setup waits for the player, so it never updates by itself.
 */
function UpdatesChoice({ id }: { id: string }) {
  const { installs, settings, setUpdates } = useLauncher();
  const install = installs[id];
  if (!install || install.local) return null;
  const auto = updatesByItself(install);
  const installedVersion = versionLabel(install.version);
  const byDefault =
    settings.autoUpdates && auto
      ? t({ message: "Use my default (install automatically)", comment: "How an app updates: whatever Settings, Updates says, which is to install them automatically" })
      : t({ message: "Use my default (offer them)", comment: "How an app updates: whatever Settings, Updates says, which is to offer new releases to install" });
  return (
    <label className={PANEL_FIELD_CLASS}>
      <span className={FIELD_LABEL_CLASS}>
        <Trans comment="How an installed app gets new releases">Update method</Trans>
      </span>
      <select
        className={PANEL_INPUT_CLASS}
        value={install.updates === "auto" && !auto ? "ask" : (install.updates ?? "default")}
        onChange={(e) => setUpdates(id, e.target.value === "default" ? undefined : (e.target.value as "auto" | "ask" | "pinned"))}
      >
        <option value="default">{byDefault}</option>
        <option value="ask">{t({ message: "Offer them", comment: "Updates: offer new releases to install" })}</option>
        {auto && <option value="auto">{t`Install automatically`}</option>}
        {/* Staying on a version Quiver doesn't know would be staying on 0.0.0. */}
        {(versionKnown(install) || install.updates === "pinned") && <option value="pinned">{t`Always stay on ${installedVersion}`}</option>}
      </select>
      <small className="muted text-xs text-muted">
        <Trans>Offer shows available updates on the updates banner until you choose to install them.</Trans>
      </small>
    </label>
  );
}

/**
 * Whether an installed app gets pre-releases, whatever the player's default (Settings, Updates). A version it's set to
 * stay on wins over either.
 */
function PrereleasesChoice({ id }: { id: string }) {
  const { installs, settings, setPrereleases } = useLauncher();
  const install = installs[id];
  if (!install || install.local || isCustom(id)) return null;
  const byDefault = settings.prereleases
    ? t({ message: "Use my default (include pre-releases)", comment: "Which releases an app gets: whatever Settings, Updates says, which is to include pre-releases" })
    : t({ message: "Use my default (main releases only)", comment: "Which releases an app gets: whatever Settings, Updates says, which is main releases only" });
  return (
    <label className={PANEL_FIELD_CLASS}>
      <span className={FIELD_LABEL_CLASS}>
        <Trans comment="Which of an app's releases it gets: main releases only, or pre-releases too">Releases</Trans>
      </span>
      <select className={PANEL_INPUT_CLASS} value={install.prereleases ?? "default"} onChange={(e) => setPrereleases(id, e.target.value === "default" ? undefined : (e.target.value as "include" | "main"))}>
        <option value="default">{byDefault}</option>
        <option value="main">{t({ message: "Main releases only", comment: "Which releases an app gets: only the ones its developer didn't mark as pre-releases" })}</option>
        <option value="include">{t({ message: "Include pre-releases", comment: "Which releases an app gets: pre-releases too" })}</option>
      </select>
    </label>
  );
}

/**
 * The kind of file a Linux app's updates install, when a release has more than one: unpacked from an archive, an
 * AppImage, or a Flatpak bundle. It was asked, or taken as Settings prefers, when the app was installed.
 */
function FormatChoice({ id }: { id: string }) {
  const { installs, config, setFormat } = useLauncher();
  const install = installs[id];
  if (config.os !== "linux" || !install || install.local || install.wine || install.installer || install.setup) return null;
  return (
    <label className={PANEL_FIELD_CLASS}>
      <span className={FIELD_LABEL_CLASS}>
        <Trans comment="The kind of file a Linux app installs from: an archive, an AppImage or a Flatpak bundle">Download format</Trans>
      </span>
      <select className={PANEL_INPUT_CLASS} value={installedFormat(install)} onChange={(e) => setFormat(id, e.target.value as LinuxFormat)}>
        <option value="archive">{t({ message: "Archive (tar.gz, zip…), unpacked", comment: "Download format: an archive Quiver unpacks into the app's folder" })}</option>
        <option value="appimage">AppImage</option>
        <option value="flatpak">Flatpak</option>
      </select>
      <small className="muted text-[13px] text-muted">
        <Trans>Its updates install this kind of file when a release has one.</Trans>
      </small>
    </label>
  );
}

/** Whether the library on this computer shows the app. */
function HideButton({ id, compact }: { id: string; compact?: boolean }) {
  const { settings, setSettings } = useLauncher();
  const hidden = settings.hidden?.includes(id);
  return (
    <button
      type="button"
      className={
        compact
          ? "inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-field px-2.5 text-xs font-medium whitespace-nowrap text-fg transition-colors hover:border-line-strong hover:bg-field-hover hover:text-strong"
          : PANEL_ACTION
      }
      onClick={() =>
        setSettings({ ...settings, hidden: hidden ? settings.hidden!.filter((h) => h !== id) : [...(settings.hidden ?? []), id] })
      }
    >
      {hidden ? <Eye size={compact ? 13 : 16} className="shrink-0" aria-hidden="true" /> : <EyeOff size={compact ? 13 : 16} className="shrink-0" aria-hidden="true" />}
      <span>{hidden ? t`Show in library` : t`Hide from library`}</span>
    </button>
  );
}

/**
 * The app page's More (⋯) at the end of its buttons: whether Discover shows the app (browse-hidden.ts), for one not in
 * the library (hiding it also calls onHidden, showing it again doesn't), and Report a problem, whose dialog stays when
 * the menu closes.
 */
function MoreActions({ entry, discover, installed, install, onSignIn, onHidden }: { entry: Entry; discover: boolean; installed?: string; install?: Install; onSignIn: () => void; onHidden?: () => void }) {
  const { settings, setSettings } = useLauncher();
  const spot = useRef<HTMLSpanElement>(null);
  // The menu's button: just before the spot, which holds nothing.
  const report = useReportProblem({ entry, installed, onSignIn, focusBack: () => spot.current?.previousElementSibling as HTMLElement | null });
  const share = useShareSetup({ entry, install, onSignIn, focusBack: () => spot.current?.previousElementSibling as HTMLElement | null });
  const hidden = settings.browseHidden?.some((h) => h.id === entry.id);
  const moreSurface =
    "border border-line-strong bg-[color-mix(in_srgb,var(--panel)_82%,transparent)] text-text-2 backdrop-blur-[6px] hover:border-line-strong hover:bg-[var(--button-hover)] hover:text-strong focus-visible:border-line-strong focus-visible:bg-[var(--button-hover)] focus-visible:text-strong";
  return (
    <>
      <Popover
        label={t({ message: "More", comment: "App page button: a menu of what's seldom wanted (hide from Discover, report a problem)" })}
        icon={<MoreHorizontal size={20} />}
        role="menu"
        className={`more-actions inline-flex min-h-[44px] w-11 min-w-[44px] items-center justify-center rounded-[10px] p-0 transition-[background-color,color,border-color,box-shadow,opacity,transform] duration-150 motion-reduce:transition-none [&_svg]:size-[18px] ${moreSurface}`}
        panel="card-menu-panel"
      >
        {(close) => {
          const itemClass =
            "flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] whitespace-nowrap focus:outline-0 hover:bg-field-hover focus-visible:bg-field-hover [:root[data-navigating]_&]:focus:bg-field-hover";
          return (
            <div className="game-menu flex flex-col" data-arrows="" onKeyDown={menuArrows}>
              {discover && (
                <button type="button" role="menuitem" data-item className={itemClass} onClick={() => (close(), setSettings({ ...settings, browseHidden: toggleHidden(settings.browseHidden, entry) }), !hidden && onHidden?.())}>
                  {hidden ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />} {hidden ? t`Show in Discover` : t`Hide from Discover`}
                </button>
              )}
              {share.can && (
                <button type="button" role="menuitem" data-item className={itemClass} onClick={() => (close(), share.start())}>
                  <Share2 size={16} aria-hidden="true" /> <Trans comment="App page menu item: send Quiver the game files this app needed and where they went, so it can set other players up">Share your setup…</Trans>
                </button>
              )}
              <button type="button" role="menuitem" data-item className={itemClass} onClick={() => (close(), report.start())}>
                <Flag size={16} aria-hidden="true" /> <Trans comment="App page menu item: tell the maintainers something on the page is wrong or missing">Report a problem…</Trans>
              </button>
            </div>
          );
        }}
      </Popover>
      <span ref={spot} hidden />
      {report.dialog}
      {share.dialog}
    </>
  );
}

/** Opens the Customize modal for this app's display name and 5 artwork slots. */
function Customize({ id, compact }: { id: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={
          compact
            ? "inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-field px-2.5 text-xs font-medium whitespace-nowrap text-fg transition-colors hover:border-line-strong hover:bg-field-hover hover:text-strong"
            : PANEL_ACTION_OPENS
        }
        onClick={() => setOpen(true)}
      >
        <Pencil size={compact ? 13 : 16} className="shrink-0" aria-hidden="true" />
        <span>
          <Trans>Change name or artwork</Trans>
        </span>
      </button>
      {open && (
        <Suspense fallback={null}>
          <CustomizeDialog id={id} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

/** `named`: the player's name (or Sign in) beside the icon, as Show button names has the other buttons'; else the icon alone. */
function AccountButton({ onSignIn, onEditAvatar, onMembership, named }: { onSignIn: () => void; onEditAvatar: () => void; onMembership: () => void; named?: boolean }) {
  const { ready, user, membership } = useAccount();
  const { unsynced, signOut } = useLauncher();
  const [asked, setAsked] = useState(false);
  const [brokenAvatar, setBrokenAvatar] = useState<string | null>(null);
  if (!ready) return null;
  const name = user?.name ?? "";
  const avatarSrc = staticAvatarUrl(user?.avatar);
  const avatar = avatarSrc && brokenAvatar !== avatarSrc ? avatarSrc : null;
  return (
    <div
      data-topbar-item="account"
      data-topbar-tier="2"
      className={`${named ? "account" : "account icon-only"} flex flex-none items-center gap-2 max-[520px]:min-w-0 data-[topbar-overflow]:hidden`}
    >
      {user ? (
        // One button with the player's name; Sign out is in its menu.
        <Popover
          label={t`Account: ${name}`}
          className={`account-button inline-flex items-center rounded-lg bg-transparent text-[13px] font-medium hover:bg-field hover:text-strong aria-expanded:bg-field aria-expanded:text-strong [&>svg:first-child]:flex-none [&>svg:first-child]:fill-[color-mix(in_srgb,var(--accent)_35%,transparent)] [&>svg:first-child]:text-accent ${
            named
              ? 'h-9 max-w-[220px] gap-1.5 px-2.5 [[data-compact="2"]_&]:size-9 [[data-compact="2"]_&]:justify-center [[data-compact="2"]_&]:p-0 [[data-compact="3"]_&]:size-8 [[data-compact="3"]_&]:justify-center [[data-compact="3"]_&]:p-0 max-[520px]:size-8 max-[520px]:justify-center max-[520px]:p-0 [&>svg:last-child]:flex-none [&>svg:last-child]:text-muted [&>svg:last-child]:transition-transform [&>svg:last-child]:duration-150 [[data-compact="2"]_&>svg:last-child]:hidden [[data-compact="3"]_&>svg:last-child]:hidden max-[520px]:[&>svg:last-child]:hidden aria-expanded:[&>svg:last-child]:rotate-180'
              : 'size-9 justify-center p-0 max-[520px]:size-8 [[data-compact="3"]_&]:size-8 [&>svg:last-child]:hidden'
          }`}
          align="end"
          role="menu"
          panel="account-menu min-w-[200px]"
          icon={
            <>
              {avatar ? (
                <img
                  src={avatar}
                  alt=""
                  width={20}
                  height={20}
                  className={`size-5 flex-none rounded-full object-cover ${membershipAvatarRingClass(membership?.tier, "sm")}`.trim()}
                  onError={() => setBrokenAvatar(avatarSrc ?? null)}
                />
              ) : (
                <span
                  className={`inline-flex size-5 flex-none items-center justify-center rounded-full bg-field text-muted ${membershipAvatarRingClass(membership?.tier, "sm") || "border border-line"}`.trim()}
                >
                  <UserRound size={12} aria-hidden="true" />
                </span>
              )}
              <span className={named ? 'min-w-0 truncate max-[520px]:hidden [[data-compact="2"]_&]:hidden [[data-compact="3"]_&]:hidden [.tv-mode_&]:hidden' : "hidden"}>{user.name}</span>
              <ChevronDown size={14} aria-hidden="true" />
            </>
          }
        >
          {(close) =>
            asked ? (
              <>
                <p className="account-menu-note px-2.5 pt-1.5 pb-2 text-[13px] text-muted">
                  <Plural value={unsynced} one="# change hasn't synced yet." other="# changes haven't synced yet." />
                </p>
                <button className="flex items-center gap-2 [&>svg]:text-text-3" role="menuitem" onClick={() => void signOut().then(() => (setAsked(false), close()))}>
                  <LogOut size={15} aria-hidden="true" /> <Trans>Sign out anyway</Trans>
                </button>
                <button className="flex items-center gap-2 [&>svg]:text-text-3" role="menuitem" onClick={() => (setAsked(false), close())}>
                  <Trans>Stay signed in</Trans>
                </button>
              </>
            ) : (
              <>
                {/* Where the button is only its icon (names off, or a phone), the name is here, ticked as signed in. */}
                <p
                  className={`account-menu-name mb-1 max-w-[260px] items-center gap-2 border-b border-line px-2.5 pt-1.5 pb-2 text-[13px] text-muted [overflow-wrap:anywhere] [&_strong]:font-semibold [&_strong]:text-strong ${
                    named ? 'hidden max-[520px]:flex in-[body:has(.topbar[data-compact="2"])]:flex in-[body:has(.topbar[data-compact="3"])]:flex' : "flex"
                  }`}
                >
                  <CircleCheck size={15} className="account-menu-check flex-none text-[#22c55e]" aria-hidden="true" />
                  <Trans>
                    Signed in as <strong>{name}</strong>
                  </Trans>
                </p>
                {user.addEmail && (
                  <button className="flex items-center gap-2 [&>svg]:text-text-3" role="menuitem" title={t`So you can reset your password if you forget it`} onClick={() => (void native.openUrl(`${SITE}/account#email`), close())}>
                    <Mail size={15} aria-hidden="true" /> <Trans>Add an email</Trans>
                  </button>
                )}
                <button className="flex items-center gap-2 [&>svg]:text-text-3" role="menuitem" onClick={() => (onEditAvatar(), close())}>
                  <Camera size={15} aria-hidden="true" /> <Trans>Profile picture</Trans>
                </button>
                <button className="flex items-center gap-2 [&>svg]:text-accent" role="menuitem" onClick={() => (onMembership(), close())}>
                  {membership && membership.tier !== "free" ? (
                    <MembershipTierBadge tier={membership.tier} />
                  ) : (
                    <>
                      <QuiverMarkGlyph size={15} />
                      <Trans>Quiver Plus</Trans>
                    </>
                  )}
                </button>
                <button className="flex items-center gap-2 [&>svg]:text-text-3" role="menuitem" onClick={() => (unsynced ? setAsked(true) : void signOut().then(close))}>
                  <LogOut size={15} aria-hidden="true" /> <Trans>Sign out</Trans>
                </button>
              </>
            )
          }
        </Popover>
      ) : (
        <button
          onClick={onSignIn}
          className='account-sign-in inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-accent/35 bg-[color-mix(in_srgb,var(--accent)_16%,var(--panel))] px-2.5 text-[13px] font-semibold text-accent transition-[background-color,color,border-color] duration-150 hover:border-accent hover:bg-accent hover:text-on-accent [[data-theme="light"]_&]:bg-[color-mix(in_srgb,var(--accent)_12%,var(--panel))] [&>svg]:flex-none [&>svg]:fill-none [[data-compact="2"]_&]:size-9 [[data-compact="2"]_&]:p-0 [[data-compact="3"]_&]:size-8 [[data-compact="3"]_&]:p-0 max-[520px]:size-8 max-[520px]:p-0'
          aria-label={t`Sign in`}
          title={t`Sign in`}
        >
          <CircleUser size={18} aria-hidden="true" />
          <span className={`${TOPBAR_ACTION_NAME_CLASS} max-[520px]:hidden [.tv-mode_&]:hidden`}>
            <Trans>Sign in</Trans>
          </span>
        </button>
      )}
    </div>
  );
}

const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
const AVATAR_ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"]);

/** Lets a signed-in player upload or remove their profile picture without leaving Quiver Launcher. */
function ProfilePictureDialog({ onClose }: { onClose: () => void }) {
  const { user, membership, checkAvatarAvailable, uploadAvatar, removeAvatar } = useAccount();
  const [available, setAvailable] = useState<boolean | undefined>(undefined);
  const [busy, setBusy] = useState<"uploading" | "removing" | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [brokenAvatar, setBrokenAvatar] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    void (checkAvatarAvailable ? checkAvatarAvailable() : Promise.resolve(false)).then((ok) => {
      if (live) setAvailable(ok);
    });
    return () => {
      live = false;
    };
  }, [checkAvatarAvailable]);

  const avatarSrc = staticAvatarUrl(user?.avatar);
  const avatar = avatarSrc && brokenAvatar !== avatarSrc ? avatarSrc : null;

  async function onPick(file: File | undefined) {
    if (!file || !uploadAvatar) return;
    setStatus("");
    setError("");
    if (file.type && !AVATAR_ALLOWED_TYPES.has(file.type)) {
      setError(t`Choose a PNG, JPEG, WebP, GIF, or AVIF image.`);
      return;
    }
    if (file.size === 0 || file.size > AVATAR_MAX_BYTES) {
      setError(t`Profile pictures must be 5 MB or smaller.`);
      return;
    }
    setBusy("uploading");
    try {
      await uploadAvatar(file);
      setBrokenAvatar(null);
      setStatus(t`Profile picture updated.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : t`Couldn't upload your profile picture. Try again.`);
    } finally {
      setBusy(null);
    }
  }

  async function onRemove() {
    if (!removeAvatar) return;
    setStatus("");
    setError("");
    setBusy("removing");
    try {
      await removeAvatar();
      setBrokenAvatar(null);
      setStatus(t`Profile picture removed.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : t`Couldn't remove your profile picture. Try again.`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog label={t`Profile picture`} onClose={onClose}>
      <div className={DETAIL_BODY_CLASS}>
        <h2 className={DIALOG_TITLE_CLASS}>
          <Trans>Profile picture</Trans>
        </h2>
        <div className="flex flex-wrap items-center gap-4 py-2">
          <div
            className={`flex size-20 flex-none items-center justify-center overflow-hidden rounded-full border border-line bg-field ${membershipAvatarRingClass(membership?.tier)}`.trim()}
          >
            {avatar ? (
              <img
                src={avatar}
                alt=""
                width={80}
                height={80}
                className="size-full object-cover"
                onError={() => setBrokenAvatar(avatarSrc ?? null)}
              />
            ) : (
              <UserRound size={32} className="text-muted" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              {available !== false && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                    aria-label={t`Choose a profile picture`}
                    className="sr-only"
                    disabled={busy !== null || available === undefined}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      void onPick(file);
                    }}
                  />
                  <button
                    type="button"
                    className={`${BTN_PRIMARY} inline-flex items-center gap-1.5`}
                    disabled={busy !== null || available === undefined}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={14} aria-hidden="true" />
                    {busy === "uploading" ? (
                      <Trans>Uploading…</Trans>
                    ) : user?.avatar ? (
                      <Trans>Change picture</Trans>
                    ) : (
                      <Trans>Upload picture</Trans>
                    )}
                  </button>
                </>
              )}
              {user?.avatar && (
                <button
                  type="button"
                  className={BTN_SECONDARY}
                  disabled={busy !== null}
                  onClick={() => void onRemove()}
                >
                  {busy === "removing" ? <Trans>Removing…</Trans> : <Trans>Remove picture</Trans>}
                </button>
              )}
            </div>
            {available === false ? (
              <p className="muted m-0 text-xs text-muted">
                <Trans>Profile picture uploads aren't available right now.</Trans>
              </p>
            ) : (
              <p className="muted m-0 text-xs text-muted">
                <Trans>PNG, JPEG, WebP, GIF, or AVIF up to 5 MB. Cropped to a square.</Trans>
              </p>
            )}
          </div>
        </div>
        {status && (
          <p role="status" className="m-0 text-[13px] text-green">
            {status}
          </p>
        )}
        {error && (
          <p role="alert" className="m-0 text-[13px] text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end pt-1">
          <button type="button" className={BTN_SECONDARY} onClick={onClose}>
            <Trans>Done</Trans>
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/** Signing in is optional: it syncs the library and lets players review apps. */
function SignIn({ onClose }: { onClose: () => void }) {
  const { signIn, signInWith, emailLogin, loadAuthProviders } = useAccount();
  useEffect(() => {
    loadAuthProviders?.();
  }, [loadAuthProviders]);
  const [create, setCreate] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  // Shown as it's typed, when the player asks: Steam's keyboard on a Steam Deck shows no key it pressed.
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openedSite, setOpenedSite] = useState(false);
  // The GitHub or Discord sign-in started last. Another started, or the dialog closing, lets go of it, and its result is ignored.
  const attempt = useRef(0);
  useEffect(() => () => void native.browserSignInCancel(), []);
  return (
    <Dialog label={t`Sign in`} onClose={onClose}>
      <form
        className={DETAIL_BODY_CLASS}
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          signIn(username.trim(), password, create)
            .then((message) => (message ? setError(message) : (track("signed_in", { method: "password", created: create }), onClose())))
            .finally(() => setBusy(false));
        }}
      >
        <h2 className={DIALOG_TITLE_CLASS}>{create ? t`Create your Quiver account` : t`Sign in to Quiver`}</h2>
          <p className="muted text-[13px] text-muted">
            <Trans>Your library syncs across your devices, and you can review apps. Everything works without an account too.</Trans>
          </p>
          {(["github", "discord"] as const).map((provider) => {
            const service = provider === "github" ? "GitHub" : "Discord";
            return (
              <button
                key={provider}
                type="button"
                className={BTN_SECONDARY}
                disabled={busy}
                // Pressed again, or the other pressed, while one waits: that one starts over (its page opening again), as a
                // browser page left behind, or never shown, would otherwise keep the player from signing in.
                onClick={() => {
                  const mine = ++attempt.current;
                  setWaiting(true);
                  setError(null);
                  void signInWith(provider).then((message) => {
                    if (mine !== attempt.current) return;
                    setWaiting(false);
                    if (message) setError(message);
                    else (track("signed_in", { method: provider }), onClose());
                  });
                }}
              >
                <Trans>Continue with {service}</Trans>
              </button>
            );
          })}
          {waiting && (
            <p className="muted text-[13px] text-muted">
              <Trans>Finish signing in in your browser.</Trans>
            </p>
          )}
          <p className="muted or my-1 text-center text-[13px] text-muted">
            <Trans comment="Between the ways to sign in: with GitHub or Discord, or with a username">or</Trans>
          </p>
          <input
            autoFocus
            required
            className={DIALOG_INPUT_CLASS}
            placeholder={emailLogin ? t`Email or username` : t`Username`}
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <span className="password-field flex gap-2">
            <input
              required
              className={`${DIALOG_INPUT_CLASS} min-w-0 flex-1`}
              type={showPassword ? "text" : "password"}
              placeholder={t`Password`}
              autoComplete={create ? "new-password" : "current-password"}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="grid w-10 flex-none place-items-center rounded-lg border border-line bg-panel p-0 text-muted hover:border-line-strong hover:text-strong focus-visible:border-line-strong focus-visible:text-strong aria-pressed:border-line-strong aria-pressed:text-strong"
              aria-label={showPassword ? t`Hide password` : t`Show password`}
              title={showPassword ? t`Hide password` : t`Show password`}
              aria-pressed={showPassword}
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            </button>
          </span>
          {error && <p className="job-error text-[13px] text-danger">{error}</p>}
          <button className={BTN_PRIMARY} disabled={busy}>
            {create ? t`Create account` : t`Sign in`}
          </button>
          {emailLogin ? (
            // The site emails a link to confirm the address, which only works in the browser that asked for it.
            <>
              <button type="button" className={BTN_SECONDARY} onClick={() => (setOpenedSite(true), void native.openUrl(`${SITE}/signup`))}>
                <Trans>Create an account</Trans>
              </button>
              <button type="button" className={LINK_BTN_CLASS} onClick={() => (setOpenedSite(true), void native.openUrl(`${SITE}/forgot-password`))}>
                <Trans>Forgot your password?</Trans>
              </button>
              {openedSite && (
                <p className="muted text-[13px] text-muted">
                  <Trans>Finish in your browser, then sign in here.</Trans>
                </p>
              )}
            </>
          ) : (
            <button type="button" className={BTN_SECONDARY} onClick={() => (setCreate(!create), setError(null))}>
              {create ? t`I already have an account` : t`Create an account`}
            </button>
          )}
        </form>
    </Dialog>
  );
}

/** How long a notice that needs no answer shows, in ms. */
const NOTICE_SHOWS = 8000;

/**
 * What just happened, over whatever is showing, in every mode and at any scroll: not a banner, which a player scrolled
 * down the page or in TV mode never saw. One that must be read (something failed) takes the focus until OK; another
 * shows for a moment without taking it from the player, gone sooner with a click.
 */
export function Notice() {
  const { notice, setNotice } = useLauncher();
  useEffect(() => {
    if (!notice || notice.stays || notice.busy !== undefined) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_SHOWS);
    return () => clearTimeout(timer);
  }, [notice]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!notice) return null;
  const close = () => setNotice(null);
  if (!notice.stays) {
    return (
      <div
        className={`toast${notice.action ? " has-action flex items-center gap-4 py-2" : " py-3"} fixed bottom-[calc(24px+var(--pad-hints,var(--safe-bottom)))] left-1/2 z-25 w-max max-w-[min(640px,calc(100vw-48px))] -translate-x-1/2 cursor-pointer rounded-lg border border-line-strong bg-raised px-[18px] text-sm text-strong shadow-[0_10px_28px_rgb(0_0_0/0.45)] [body:has(.tick-bar)_&]:bottom-[calc(92px+var(--pad-hints,var(--safe-bottom)))]`}
        role="status"
        onClick={close}
      >
        <p>{notice.text}</p>
        {notice.busy !== undefined && (
          <div className="toast-progress mt-2 h-1 w-[min(320px,calc(100vw-84px))] overflow-hidden rounded-[2px] bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(notice.busy * 100)}>
            <span className="block h-full bg-accent transition-[width] duration-200" style={{ width: `${Math.round(notice.busy * 100)}%` }} />
          </div>
        )}
        {/* Its click closes the toast too. */}
        {notice.action && (
          <button type="button" className="toast-action flex-none rounded-lg px-3 py-1.5 font-semibold text-accent hover:bg-[var(--button-hover)] focus-visible:bg-[var(--button-hover)]" onClick={notice.action.act}>
            {notice.action.label}
          </button>
        )}
      </div>
    );
  }
  return (
    <Dialog label={t({ message: "Notice", comment: "Name, for a screen reader, of the dialog saying something failed or must be read" })} onClose={close}>
      <div className="detail-body notice-prompt grid gap-4 px-6 pt-5 pb-6">
        <p>{notice.text}</p>
        <div className={ROW_CLASS}>
          <button className={`${BTN_PRIMARY} flex-1`} autoFocus onClick={close}>
            <Trans>OK</Trans>
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/** Play, for an app whose saves changed both here and in the account since they last matched: which the player keeps. */
/**
 * The account had no room for a backup: said once, with the two ways to make some. The backup is on this computer
 * either way, and is sent by itself once there's room.
 */
export function SavesFullPrompt({ onFreeUp }: { onFreeUp: () => void }) {
  const { savesFull: id, closeSavesFull: close, catalog, installs, cloudCatchUp, setNotice, config } = useLauncher();
  const android = config.os === "android";
  const account = useAccount();
  const api = account.cloudSaves;
  const [usage, setUsage] = useState<CloudUsage | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setUsage(null);
    if (id && api) api.usage().then(setUsage, () => {});
  }, [id, Boolean(api)]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!id || !api) return null;
  const name = catalog[id]?.projectName ?? "";
  const used = usage ? sizeLabel(usage.used) : "";
  const limit = usage ? sizeLabel(usage.limit) : "";
  // The app keeping the most, when it's installed here: its switch is this computer's to set.
  const [largest] = usage?.apps ?? [];
  const largestInstall = largest && installs[largest.entryId];
  const largestName = largest?.name ?? "";
  const largestSize = largest ? sizeLabel(largest.size) : "";
  const count = largest?.copies.length ?? 0;
  const turnOff = () => {
    if (!largest || !largestInstall) return;
    setBusy(true);
    native
      .savesCloudOff(savesOf(largest.entryId, largestInstall, catalog[largest.entryId]), true)
      .then(() => api.remove({ entryId: largest.entryId }))
      .then(
        () => {
          savesChanged(largest.entryId);
          cloudCatchUp();
          setNotice(t`Cloud saves are off for ${largestName}, and its copies were removed from your account.`);
        },
        () => setNotice(t`Couldn't reach your cloud saves. Check your connection and try again.`, { stays: true }),
      )
      .finally(() => (setBusy(false), close()));
  };
  return (
    <Dialog label={t`Your cloud saves are full`} onClose={close}>
      <div className={`${DETAIL_BODY_CLASS} program-prompt saves-full`}>
        <h2 className={DIALOG_TITLE_CLASS}>
          <Cloud size={18} aria-hidden="true" />
          <span>
            <Trans>Your cloud saves are full</Trans>
          </span>
        </h2>
        <p className="muted text-[13px] text-muted">
          {usage ? t`${used} of ${limit} used.` : null} {(android ? t`The newest backup of ${name} is on this device only, and so is each one after it until there's room. Quiver sends it by itself then.` : t`The newest backup of ${name} is on this computer only, and so is each one after it until there's room. Quiver sends it by itself then.`)}
        </p>
        <div className="choices flex flex-col gap-2">
          <button
            className="inline-flex min-h-9 flex-col items-start justify-start gap-px rounded-lg bg-field px-3.5 py-2.5 text-left text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
            autoFocus
            disabled={busy}
            onClick={() => (close(), onFreeUp())}
          >
            <span className="grid gap-0.5 text-left">
              <strong>
                <Trans>Free up space</Trans>
              </strong>
              <small className="text-xs font-normal text-muted [overflow-wrap:anywhere]">
                <Trans>See what each app keeps in your account, and remove copies you don&apos;t need.</Trans>
              </small>
            </span>
          </button>
          {largest && largestInstall && (
            <button
              className="inline-flex min-h-9 flex-col items-start justify-start gap-px rounded-lg bg-field px-3.5 py-2.5 text-left text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
              disabled={busy}
              onClick={turnOff}
            >
              <span className="grid gap-0.5 text-left">
                <strong>{t`Turn off cloud saves for ${largestName}`}</strong>
                <small className="text-xs font-normal text-muted [overflow-wrap:anywhere]">
                  {android
                    ? plural(count, {
                        one: `It keeps the most. Its # copy (${largestSize}) is removed from your account. Its saves and backups on this device stay.`,
                        other: `It keeps the most. Its # copies (${largestSize}) are removed from your account. Its saves and backups on this device stay.`,
                      })
                    : plural(count, {
                        one: `It keeps the most. Its # copy (${largestSize}) is removed from your account. Its saves and backups on this computer stay.`,
                        other: `It keeps the most. Its # copies (${largestSize}) are removed from your account. Its saves and backups on this computer stay.`,
                      })}
                </small>
              </span>
            </button>
          )}
        </div>
        <div className={ROW_CLASS}>
          <button className={`${BTN_SECONDARY} flex-1`} disabled={busy} onClick={close}>
            <Trans>Not now</Trans>
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/** Shown over both modes (tv/TvHost.tsx), as Play waits for it. */
export function SavesConflictPrompt() {
  const { savesConflict: conflict, catalog, installs, jobs, get, config } = useLauncher();
  const android = config.os === "android";
  if (!conflict) return null;
  // Saves from a newer version than the one installed: updating first is the way that can't go wrong, when there's an update.
  const latest = catalog[conflict.entry.id];
  const update = conflict.newer && !conflict.moving && latest && !jobs[conflict.entry.id] ? updateFor(latest, installs[conflict.entry.id]) : undefined;
  const updateTo = versionLabel(update?.version);
  const madeWith = versionLabel(conflict.newer?.cloud);
  const have = versionLabel(conflict.newer?.here);
  const name = conflict.entry.projectName;
  const when = (at: number) => new Date(at).toLocaleString(i18n.locale, { dateStyle: "medium", timeStyle: "short" });
  const { cloud, here } = conflict;
  // The other saves are the account's, or the ones in the player's sync folder (sync-folder.ts).
  const folder = conflict.from === "folder";
  const device = cloud.device;
  const cloudWhen = when(cloud.madeAt);
  const hereWhen = here ? when(here.at) : "";
  const choiceBtn =
    "inline-flex min-h-9 flex-col items-start justify-start gap-px rounded-lg bg-field px-3.5 py-2.5 text-left text-[13px] font-semibold hover:bg-field-hover hover:text-strong";
  return (
    <Dialog label={t`Which saves of ${name}?`} onClose={() => conflict.answer(null)}>
      <div className={`${DETAIL_BODY_CLASS} program-prompt saves-conflict`}>
        <h2 className={DIALOG_TITLE_CLASS}>
          {folder ? <FolderSync size={18} aria-hidden="true" /> : <Cloud size={18} aria-hidden="true" />}
          <span>{t`Which saves of ${name} do you want to keep?`}</span>
        </h2>
        {conflict.places?.length ? (
          <>
            <p className="muted text-[13px] text-muted">
              {folder ? (
                <Trans>The saves in your sync folder would go in a folder Quiver hasn&apos;t kept this app&apos;s saves in on this computer. Only use them if this is where the app saves:</Trans>
              ) : (
                android ? (
                  <Trans>Your cloud saves would go in a folder Quiver hasn&apos;t kept this app&apos;s saves in on this device. Only use them if this is where the app saves:</Trans>
                ) : (
                  <Trans>Your cloud saves would go in a folder Quiver hasn&apos;t kept this app&apos;s saves in on this computer. Only use them if this is where the app saves:</Trans>
                )
              )}
            </p>
            <SavePlaces places={conflict.places} />
          </>
        ) : conflict.newer ? (
          <p className="muted text-[13px] text-muted">
            {folder
              ? update
                ? t`The saves in your sync folder were made with ${madeWith} of this app, and this computer has ${have}. An older version may not be able to load them. Update first, then play.`
                : t`The saves in your sync folder were made with ${madeWith} of this app, and this computer has ${have}. An older version may not be able to load them. The ones you don't pick are kept as a backup on the app's Saves tab.`
              : update
                ? (android ? t`Your cloud saves were made with ${madeWith} of this app, and this device has ${have}. An older version may not be able to load them. Update first, then play.` : t`Your cloud saves were made with ${madeWith} of this app, and this computer has ${have}. An older version may not be able to load them. Update first, then play.`)
                : (android ? t`Your cloud saves were made with ${madeWith} of this app, and this device has ${have}. An older version may not be able to load them. The ones you don't pick are kept as a backup on the app's Saves tab.` : t`Your cloud saves were made with ${madeWith} of this app, and this computer has ${have}. An older version may not be able to load them. The ones you don't pick are kept as a backup on the app's Saves tab.`)}
          </p>
        ) : (
          <p className="muted text-[13px] text-muted">
            {(android ? t`${name} was played on this device and on another one since your saves last synced, so there are two different sets of saves now. Choose which to continue from. The other set is kept as a backup on the app's Saves tab.` : t`${name} was played on this computer and on another one since your saves last synced, so there are two different sets of saves now. Choose which to continue from. The other set is kept as a backup on the app's Saves tab.`)}
          </p>
        )}
        <div className="choices flex flex-col gap-2">
          {update && latest && (
            <button
              autoFocus
              className={`saves-update ${choiceBtn}`}
              onClick={() => {
                // Nothing starts and the saves stay as they are: after the update, Play brings the other saves in.
                conflict.answer(null);
                void get(latest);
              }}
            >
              <span className="grid gap-0.5 text-left">
                <strong>{t`Update to ${updateTo}`}</strong>
                <small className="text-xs font-normal text-muted [overflow-wrap:anywhere]">
                  {folder ? <Trans>Then press Play, and the saves in your sync folder are put in place.</Trans> : <Trans>Then press Play, and your cloud saves are put in place.</Trans>}
                </small>
              </span>
            </button>
          )}
          <button className={choiceBtn} autoFocus={!update} onClick={() => conflict.answer("cloud")}>
            <span className="grid gap-0.5 text-left">
              <strong>
                {folder ? (
                  conflict.newer ? (
                    <Trans>Use the saves in my sync folder anyway</Trans>
                  ) : (
                    <Trans>Use the saves in my sync folder</Trans>
                  )
                ) : conflict.newer ? (
                  <Trans>Use my cloud saves anyway</Trans>
                ) : (
                  <Trans>Use my cloud saves</Trans>
                )}
              </strong>
              <small className="text-xs font-normal text-muted [overflow-wrap:anywhere]">{conflict.newer ? t`From ${device}, ${cloudWhen}. The saves here are backed up first.` : t`From ${device}, ${cloudWhen}`}</small>
            </span>
          </button>
          <button className={choiceBtn} onClick={() => conflict.answer("here")}>
            <span className="grid gap-0.5 text-left">
              <strong>
                {conflict.moving ? (
                  android ? <Trans>Keep the saves on this device</Trans> : <Trans>Keep the saves on this computer</Trans>
                ) : android ? (
                  <Trans>Play with the saves on this device</Trans>
                ) : (
                  <Trans>Play with the saves on this computer</Trans>
                )}
              </strong>
              <small className="text-xs font-normal text-muted [overflow-wrap:anywhere]">
                {folder
                  ? conflict.places?.length
                    ? t`The saves in your sync folder stay there as a backup.`
                    : here
                      ? t`Last backed up ${hereWhen}. The saves in your sync folder stay there as a backup. These become your newest.`
                      : t`The saves in your sync folder stay there as a backup. These become your newest.`
                  : conflict.places?.length
                    ? t`Your cloud saves stay in your account as a backup.`
                    : here
                      ? t`Last backed up ${hereWhen}. Your cloud saves stay in your account as a backup. These become your newest.`
                      : t`Your cloud saves stay in your account as a backup. These become your newest.`}
              </small>
            </span>
          </button>
        </div>
        <div className={ROW_CLASS}>
          <button className={`${BTN_SECONDARY} flex-1`} onClick={() => conflict.answer(null)}>
            {conflict.moving ? <Trans>Not now</Trans> : <Trans>Don&apos;t play yet</Trans>}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/** The folders a backup would be put in, as they are on this computer. */
function SavePlaces({ places }: { places: { template: string; path: string }[] }) {
  return (
    <ul className="save-places mt-0 mb-3 list-none rounded-lg border border-line-strong px-3 py-2 font-mono text-[13px] select-text [overflow-wrap:anywhere] [&>li+li]:mt-1">
      {places.map((place) => (
        <li key={place.template}>{place.path || place.template}</li>
      ))}
    </ul>
  );
}

/** Restore, for a backup whose saves were in a folder this computer hasn't kept that app's saves in: the player sees the folder and says whether to go ahead. */
export function SavesPlacesPrompt() {
  const { savesPlaces: asked, config } = useLauncher();
  const android = config.os === "android";
  if (!asked) return null;
  const name = asked.name;
  return (
    <Dialog label={t`Restore to this folder?`} onClose={() => asked.answer(false)}>
      <div className={`${DETAIL_BODY_CLASS} program-prompt saves-conflict`}>
        <h2 className={DIALOG_TITLE_CLASS}>
          <Cloud size={18} aria-hidden="true" />
          <span>{t`Restore ${name}'s saves to this folder?`}</span>
        </h2>
        <p className="muted text-[13px] text-muted">
          {android ? <Trans>This backup&apos;s saves were in a folder Quiver hasn&apos;t kept this app&apos;s saves in on this device. Only restore it if this is where the app saves:</Trans> : <Trans>This backup&apos;s saves were in a folder Quiver hasn&apos;t kept this app&apos;s saves in on this computer. Only restore it if this is where the app saves:</Trans>}
        </p>
        <SavePlaces places={asked.places} />
        <div className={ROW_CLASS}>
          <button className={`${BTN_SECONDARY} flex-1`} onClick={() => asked.answer(false)}>
            <Trans>Cancel</Trans>
          </button>
          <button className={`${BTN_PRIMARY} flex-1`} onClick={() => asked.answer(true)}>
            <Trans>Restore</Trans>
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/** Play, for an app with more than one of its programs picked (Manage → Choose executable): which one starts. */
function ProgramPrompt() {
  const { choosingProgram: choice, chooseProgram, installs, catalog, play, setLaunch } = useLauncher();
  if (!choice?.programs.length) return null;
  const { id, programs, remember } = choice;
  const close = () => chooseProgram(null);
  const start = (program: string) => {
    close();
    // Its program from now on: the app's folder didn't say which, so Play asked once.
    if (remember && installs[id]) setLaunch(id, { ...installs[id].launch, executable: program });
    void play(id, program);
  };
  const name = catalog[id]?.projectName;
  return (
    <Dialog label={name ? t`Play ${name}` : t({ message: "Play", comment: "Button that starts an app" })} onClose={close}>
      <div className={`${DETAIL_BODY_CLASS} program-prompt`}>
        <h2 className={DIALOG_TITLE_CLASS}>
          <Play size={18} aria-hidden="true" />
          <span>{name ? t`Start which of ${name}'s programs?` : t`Start which program?`}</span>
        </h2>
        <div className="choices flex flex-col gap-2">
          {programs.map((p, i) => (
            <button
              key={p}
              className="inline-flex min-h-9 flex-col items-start justify-start gap-px rounded-lg bg-field px-3.5 py-2.5 text-left text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
              autoFocus={i === 0}
              onClick={() => start(p)}
            >
              <strong>{fileName(p)}</strong>
              {p !== fileName(p) && <span className="muted text-xs text-muted [overflow-wrap:anywhere]">{p}</span>}
            </button>
          ))}
        </div>
        <p className="muted small text-xs text-muted">
          {remember ? (
            <Trans>Its folder has more than one program, and the catalog doesn&apos;t say which starts it here. Play remembers the one you pick: change it in Launch options.</Trans>
          ) : (
            <Trans>The programs Play offers are under Choose executable in the app&apos;s Manage menu.</Trans>
          )}
        </p>
      </div>
    </Dialog>
  );
}

/**
 * Deleting an app's files takes a yes. Cancel comes first, where a controller starts, and B or Escape is Cancel too.
 * Taking an installed app out of the library asks the same way, with Keep files beside it, for files the player still
 * wants: it leaves the library and its folder stays where it is.
 */
function UninstallPrompt() {
  const { confirming, confirmUninstall, uninstall, remove, library, installs, catalog, config } = useLauncher();
  const [portable, setPortable] = useState(false);
  const going = confirming ? installs[confirming.entry.id] : undefined;
  // Saves kept in its folder leave with it, which a player wouldn't otherwise expect of an uninstall.
  useEffect(() => {
    setPortable(false);
    if (!going) return;
    let current = true;
    native.appFiles(going.folder, going.dir, [PORTABLE_FILE]).then(
      (found) => current && setPortable(Boolean(found?.length)),
      () => {},
    );
    return () => void (current = false);
  }, [confirming]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!confirming) return null;
  const { entry, then } = confirming;
  const name = entry.projectName;
  // Out of the library too: said only when it's in there.
  const inLib = library.some((i) => i.id === entry.id);
  const sharedIds = going ? twinsOf(installs, entry.id, config.appsDir) : [];
  const shared = sharedIds.length > 0;
  const sharedNames = sharedIds.map((id) => catalog[id]?.projectName).filter((n): n is string => Boolean(n));
  const sharedName = sharedNames[0];
  const leaves = Boolean(confirming.remove && inLib);
  // Installed on this computer, not in the library: can also be forgotten without deleting its files.
  const looseInstall = Boolean(going && !going.local && !inLib);
  // Files to keep: an install of Quiver's (a local app's are the player's and always stay).
  const keepable = Boolean((leaves || looseInstall) && going && !going.local && !shared);
  const close = () => confirmUninstall(null);
  const go = (keepFiles: boolean) => {
    close();
    void (confirming.remove || keepFiles ? remove(entry.id, keepFiles) : uninstall(entry.id));
    then?.();
  };
  const executable = !shared && going?.launch?.executable && outsideFolder(going.launch.executable, going.program) ? going.launch.executable : undefined;
  return (
    <Dialog label={leaves ? t`Remove ${name}` : t`Uninstall ${name}`} onClose={close}>
      <div className={`${DETAIL_BODY_CLASS} uninstall-prompt`}>
        <h2 className={DIALOG_TITLE_CLASS}>
          <Trash2 size={18} className="text-danger" aria-hidden="true" />
          <span>
            {shared
              ? leaves
                ? t`Remove ${name} from your library?`
                : t`Uninstall ${name}?`
              : leaves
                ? keepable
                  ? t`Remove ${name} from your library?`
                  : t`Uninstall ${name} and remove it from your library?`
                : confirming.remove
                  ? t`Remove ${name}?`
                  : t`Uninstall ${name}?`}
          </span>
        </h2>
        <p>
          {shared
            ? leaves
              ? sharedNames.length === 1 && sharedName
                ? t`Another installed app (${sharedName}) uses this same folder, so its files will stay on disk. Only ${name} will be removed.`
                : t`Another installed app uses this same folder, so its files will stay on disk. Only ${name} will be removed.`
              : sharedNames.length === 1 && sharedName
                ? t`Another installed app (${sharedName}) uses this same folder, so its files will stay on disk. Only ${name}'s install record will be cleared.`
                : t`Another installed app uses this same folder, so its files will stay on disk. Only ${name}'s install record will be cleared.`
            : keepable
              ? leaves
                ? t`Uninstall and remove sends its files to the trash. Keep files leaves them where they are, and Locate existing install can add them back later.`
                : t`Uninstall sends its files to the trash. Keep files removes it from this list and leaves its files on disk.`
              : leaves
                ? t`Its files go to the trash, and it leaves your library.`
                : confirming.remove
                  ? t`Its files go to the trash.`
                  : t`Its files go to the trash. ${name} stays in your library, so you can get it again.`}
        </p>
        {entry.games.length > 1 && (
          <p className="rounded-lg border border-line bg-field px-3 py-2 text-xs text-muted">
            {plural(entry.games.length, {
              one: "This removes # included game with it.",
              other: "This removes all # games included in this pack.",
            })}
          </p>
        )}
        {!shared && portable && (
          <p>
            {keepable ? (
              <Trans>This app may keep your saves in its folder. Uninstalling sends them to the trash too.</Trans>
            ) : (
              <Trans>This app may keep your saves in its folder. They&apos;ll go to the trash too.</Trans>
            )}
          </p>
        )}
        {/* What it starts is somewhere else (Launch options): only its folder goes, so the player knows that stays. */}
        {executable && (
          <p>
            <Trans>
              It starts <code>{executable}</code>. That file is outside the app&apos;s folder, so it won&apos;t be deleted. You can delete it yourself if you
              don&apos;t need it.
            </Trans>
          </p>
        )}
        {keepable ? (
          <div className="grid gap-2">
            <button
              type="button"
              className="danger flex cursor-pointer items-start gap-3 rounded-lg border border-danger/45 bg-danger/10 px-3.5 py-2.5 text-left transition-colors hover:border-danger hover:bg-danger/16"
              onClick={() => go(false)}
            >
              <Trash2 size={16} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
              <span className="grid gap-0.5">
                <span className="text-[13px] font-semibold text-danger">{leaves ? t`Uninstall and remove` : t`Uninstall`}</span>
                <span className="text-[12px] text-muted">
                  {leaves
                    ? t`Moves installed files to the trash and removes this app from your library.`
                    : t`Moves installed files to the trash.`}
                </span>
              </span>
            </button>
            <button
              type="button"
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-field px-3.5 py-2.5 text-left transition-colors hover:border-line-strong hover:bg-field-hover"
              onClick={() => go(true)}
            >
              <FolderOpen size={16} className="mt-0.5 shrink-0 text-text-2" aria-hidden="true" />
              <span className="grid gap-0.5">
                <span className="text-[13px] font-semibold text-strong">
                  <Trans comment="Button: takes an app out of the library and leaves its files on the computer">Keep files</Trans>
                </span>
                <span className="text-[12px] text-muted">
                  {leaves
                    ? t`Removes only the library entry. Installed files stay on disk.`
                    : t`Removes this entry from Quiver. Installed files stay on disk.`}
                </span>
              </span>
            </button>
            <div className={`${ROW_CLASS} mt-1 justify-end`}>
              <button className={BTN_PRIMARY} autoFocus onClick={close}>
                <Trans>Cancel</Trans>
              </button>
            </div>
          </div>
        ) : (
          <div className={ROW_CLASS}>
            <button className={`${BTN_PRIMARY} flex-1`} autoFocus onClick={close}>
              <Trans>Cancel</Trans>
            </button>
            <button
              className={`danger ${BTN_SECONDARY} flex-1 text-danger shadow-[inset_0_0_0_1px_var(--danger)]`}
              onClick={() => go(shared && Boolean(confirming.remove))}
            >
              {shared && leaves ? t`Remove` : leaves ? t`Uninstall and remove` : t`Uninstall`}
            </button>
          </div>
        )}
      </div>
    </Dialog>
  );
}

/** An app's versions, from its menu's Change version. */
function ChangeVersion() {
  const { changingVersion, changeVersion, catalog } = useLauncher();
  if (!changingVersion) return null;
  return <VersionsDialog entry={catalog[changingVersion.id] ?? changingVersion} onClose={() => changeVersion(null)} />;
}

/** In the notice of an app that left the catalog: the app that took its place, to look at or to move this one to. */
function ReplacementOffer({ entry, to, onOpenApp }: { entry: Entry; to: Replacement; onOpenApp: (entry: Entry) => void }) {
  const { client, installs, catalog, setNotice } = useLauncher();
  const [asking, setAsking] = useState(false);
  const [opening, setOpening] = useState(false);
  const install = installs[entry.id];
  const both = Boolean(install && installs[to.id]);
  // A local app's files never get the catalog's updates, and one whose setup hasn't run isn't there to move.
  const movable = install && !both && !install.local && !setupWaits(install);
  const name = to.name;
  const look = async () => {
    if (catalog[to.id]) return onOpenApp(catalog[to.id]);
    setOpening(true);
    const found = await client.app(to.slug).catch((e: unknown) => (e instanceof ApiError && e.status === 404 ? null : undefined));
    setOpening(false);
    if (found && found.entry.id === to.id) onOpenApp(found.entry);
    else setNotice(found === undefined ? t`Couldn't reach quiverlauncher.com. Check your connection and try again.` : t`${name} isn't available right now. Try again later.`);
  };
  return (
    <span className="replacement-offer mt-1.5 flex flex-col items-start gap-1.5">
      <span className="text-strong">
        {both ? (
          <Trans>{name} has taken its place. You have both installed, so nothing is moved: each keeps its own files and saves.</Trans>
        ) : (
          <Trans>{name} has taken its place.</Trans>
        )}
      </span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {movable && (
          <button type="button" className={BTN_SECONDARY} onClick={() => setAsking(true)}>
            <Trans>Move to {name}</Trans>
          </button>
        )}
        <button type="button" className={LINK_BTN_CLASS} disabled={opening} onClick={() => void look()}>
          <Trans>View {name}</Trans>
        </button>
      </span>
      {asking && <MoveListingDialog entry={entry} to={to} onClose={() => setAsking(false)} />}
    </span>
  );
}

/** Asks before an installed app is moved to the listing that replaced its own (move-listing.ts). Nothing changes until then. */
function MoveListingDialog({ entry, to, onClose }: { entry: Entry; to: Replacement; onClose: () => void }) {
  const { config, settings, moveToReplacement } = useLauncher();
  const account = useAccount();
  const [busy, setBusy] = useState(false);
  // The copies kept elsewhere couldn't be checked: the player says whether to go on without.
  const [unchecked, setUnchecked] = useState<Unchecked[]>([]);
  const [error, setError] = useState<string | null>(null);
  const old = entry.projectName;
  const name = to.name;
  const close = () => {
    if (!busy) onClose();
  };
  const move = async () => {
    setBusy(true);
    setError(null);
    try {
      const how = await moveToReplacement(entry.id, to, unchecked);
      if (how === "moved") return onClose();
      if (how !== "stopped") setUnchecked([...new Set([...unchecked, ...how])]);
      setBusy(false);
    } catch (e) {
      captureFailure("move_listing", e);
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  return (
    <Dialog label={t`Move to ${name}`} onClose={close}>
      <div className={`${DETAIL_BODY_CLASS} move-listing`}>
        <h2 className={DIALOG_TITLE_CLASS}>
          <ArrowRightLeft size={18} aria-hidden="true" />
          <span>
            <Trans>Move to {name}?</Trans>
          </span>
        </h2>
        <p>
          <Trans>
            {old} is no longer listed on Quiver, and {name} has taken its place.
          </Trans>
        </p>
        <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-text-2">
          <li>
            <Trans>The game stays in the folder it&apos;s in.</Trans>
          </li>
          <li>
            <Trans>Your saves, save backups, settings and play time are kept.</Trans>
          </li>
          <li>
            <Trans>Updates come from {name} from now on. The first one is yours to install when you want it.</Trans>
          </li>
        </ul>
        <p className="muted text-[13px] text-muted">
          {config.os === "android" ? <Trans>Quiver backs up your saves on this device first.</Trans> : <Trans>Quiver backs up your saves on this computer first.</Trans>}
        </p>
        {!account.cloudSaves && !settings.cloudSavesOff && (
          <p className="muted text-[13px] text-muted">
            <Trans>You&apos;re signed out, so Quiver can&apos;t check your account for newer cloud saves. If you use them, sign in before you move.</Trans>
          </p>
        )}
        {(error ? [] : unchecked).map((where) => (
          <p key={where} className="text-[13px] text-strong" role="alert">
            {where === "folder" ? (
              <Trans>Quiver couldn&apos;t check the saves in your sync folder, so a newer copy may be there. Nothing was moved yet. If you move now, that copy stays in the folder.</Trans>
            ) : (
              <Trans>Quiver couldn&apos;t check your cloud saves, so a newer copy may be there. Nothing was moved yet. If you move now, that copy stays in your account.</Trans>
            )}
          </p>
        ))}
        {error && (
          <p className="job-error text-[13px] text-danger" role="alert">
            {error}
          </p>
        )}
        <div className={ROW_CLASS}>
          <button type="button" className={`${BTN_PRIMARY} flex-1`} autoFocus disabled={busy} onClick={() => void move()}>
            {busy ? <Trans comment="An app is being moved to its new listing">Moving…</Trans> : error ? <Trans>Try again</Trans> : unchecked.length ? <Trans comment="Moves an app to its new listing though newer saves kept elsewhere couldn't be checked">Move anyway</Trans> : <Trans comment="Moves an app to the listing that replaced its own">Move</Trans>}
          </button>
          <button type="button" className={`${BTN_SECONDARY} flex-1`} disabled={busy} onClick={close}>
            <Trans>Cancel</Trans>
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/**
 * A new name for an app's folder in the apps folder. Its updates go on
 * installing there; shortcuts made before point at the old name.
 */
function RenameFolderPrompt() {
  const { renaming, askRename, renameFolder, installs, setNotice } = useLauncher();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const install = renaming ? installs[renaming.id] : undefined;
  const folder = install && folderNameOf(install);
  useEffect(() => {
    setName(folder ?? "");
    setError(null);
    // The folder's name fills the field as it opens.
  }, [renaming]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!renaming || folder === undefined) return null;
  const app = renaming.projectName;
  const close = () => askRename(null);
  return (
    <Dialog label={t`Rename ${app}'s folder`} onClose={close}>
      <form
        className={`${DETAIL_BODY_CLASS} rename-folder`}
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          renameFolder(renaming.id, name).then(
            (renamed) => {
              setBusy(false);
              close();
              if (renamed !== folder) setNotice(t`${app}'s folder is now ${renamed}.`);
            },
            (e) => (setBusy(false), setError(e instanceof Error ? e.message : String(e))),
          );
        }}
      >
        <h2 className={DIALOG_TITLE_CLASS}>
          <FolderPen size={18} aria-hidden="true" />
          <span>
            <Trans>Rename {app}&apos;s folder</Trans>
          </span>
        </h2>
        <input className={DIALOG_INPUT_CLASS} autoFocus required aria-label={t`Folder name`} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        <p className="muted text-[13px] text-muted">
          <Trans>Updates keep installing into it. Desktop and Steam shortcuts you made before point at the old name, so make them again.</Trans>
        </p>
        {error && (
          <p className="job-error text-[13px] text-danger" role="status">
            {error}
          </p>
        )}
        <div className={ROW_CLASS}>
          <button className={`${BTN_PRIMARY} flex-1`} disabled={busy}>
            <Trans comment="Renames an app's folder">Rename</Trans>
          </button>
          <button type="button" className={`${BTN_SECONDARY} flex-1`} onClick={close}>
            <Trans>Cancel</Trans>
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * The player's own name for an app in their library, in place of the catalog's: from its menu's Rename…, or its
 * name on its page. Empty, or the catalog's own, shows the catalog's again. Its artwork stays as it is.
 */
function RenamePrompt() {
  const { naming, askName, library, catalog, customize } = useLauncher();
  const item = naming ? library.find((i) => i.id === naming) : undefined;
  const [name, setName] = useState("");
  const original = naming ? catalog[naming]?.projectName : undefined;
  const now = item?.overrides?.name ?? original ?? "";
  // Its name now fills the field as it opens, selected to type over: before the field first shows, not a render
  // after, when typing straight away would land after it.
  const [opened, setOpened] = useState<string | null>(null);
  if (opened !== naming) {
    setOpened(naming);
    setName(now);
  }
  if (!naming || !item) return null;
  const app = now;
  const close = () => askName(null);
  const save = (to: string) => {
    const next = to.trim();
    customize(naming, { ...item.overrides, name: next && next !== original ? next : undefined });
    close();
  };
  return (
    <Dialog label={t`Rename ${app}`} onClose={close}>
      <form className={`${DETAIL_BODY_CLASS} rename-folder`} onSubmit={(e) => (e.preventDefault(), save(name))}>
        <h2 className={DIALOG_TITLE_CLASS}>
          <Pencil size={18} aria-hidden="true" />
          <span>
            <Trans>Rename {app}</Trans>
          </span>
        </h2>
        <input className={DIALOG_INPUT_CLASS} autoFocus aria-label={t`Name`} maxLength={200} placeholder={original} value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.currentTarget.select()} />
        <p className="muted text-[13px] text-muted">
          <Trans>Only your library shows this name. Its folder keeps the name it has.</Trans>
        </p>
        <div className={ROW_CLASS}>
          <button className={`${BTN_PRIMARY} flex-1`}>
            <Trans>Save</Trans>
          </button>
          <button type="button" className={`${BTN_SECONDARY} flex-1`} onClick={close}>
            <Trans>Cancel</Trans>
          </button>
          {original && item.overrides?.name && (
            <button type="button" className={`${LINK_BTN_CLASS} flex-1`} onClick={() => save("")}>
              <Trans>Use the catalog&apos;s name</Trans>
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}

/** How far an app's move to another folder has got: a sweep until it's known to be copying, then its share copied. */
function MovingBar({ moving }: { moving: AppMove }) {
  const percent = moving.size ? Math.round((moving.copied / moving.size) * 100) : null;
  return (
    <div className={`${percent === null ? "progress waiting" : "progress"} relative h-8 overflow-hidden rounded-lg bg-field`} aria-label={t`Moving`}>
      <div
        className={`bar absolute inset-y-0 left-0 bg-[color-mix(in_srgb,var(--accent)_33%,transparent)] transition-[width] duration-200${percent === null ? " w-[30%] animate-[progress-sweep_1.4s_ease-in-out_infinite] motion-reduce:left-0 motion-reduce:w-full motion-reduce:animate-none motion-reduce:opacity-50" : ""}`}
        style={{ width: percent === null ? undefined : `${percent}%` }}
      />
      <span className="relative block size-full truncate px-2 text-center text-xs leading-8">{percent === null ? t`Moving…` : t`Moving ${percent}%`}</span>
    </div>
  );
}

/**
 * Where an app goes, from its menu's Install to… or Move to…: one of the apps folders, or a folder the player
 * chooses. Moving is the apps folder's safe move, for this one app, and its bar shows here and on the app's page.
 */
export function PlaceAppPrompt() {
  const { placing: asked, askPlace, installs, catalog, config, appsFolders, appMoves, get, moveApp, setNotice } = useLauncher();
  const placing = asked?.entry;
  const [to, setTo] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const install = placing ? installs[placing.id] : undefined;
  const here = install && (install.dir ? rootOf(install) : config.appsDir);
  const folders = appsFolders().map((f) => f.path);
  useEffect(() => {
    setChosen(null);
    setError(null);
    // The first folder it isn't in already.
    setTo(folders.find((f) => !here || !samePath(f, here)) ?? null);
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!placing) return null;
  const entry = catalog[placing.id] ?? placing;
  const app = entry.projectName;
  // Several selected to install (library-ticking.tsx): all of them in the folder chosen.
  const also = asked?.also ?? [];
  const count = also.length + 1;
  // The version it was going to install, when one was chosen (Choose a version…): said, so it's clear which goes.
  const version = asked?.release ? versionLabel(asked.release.version) : null;
  const moving = appMoves[placing.id];
  const close = () => askPlace(null);
  // The apps folders, and where it is now and the folder chosen, when neither is one.
  const options = [...folders, ...[here, chosen].filter((p): p is string => Boolean(p))].filter((p, i, all) => all.findIndex((q) => samePath(p, q)) === i);
  const choose = async () => {
    const picked = await native.pickFolder(install ? t`Choose where to move ${app}` : t`Choose where to install ${app}`).catch(() => null);
    if (picked) {
      setChosen(picked);
      setTo(picked);
      setError(null);
    }
  };
  const go = () => {
    if (!to) return;
    setError(null);
    if (!install) {
      close();
      // Asked once for them all where their setup windows would open (`SetupBatch`).
      const setups = also.length ? setupBatch() : undefined;
      void get(entry, asked?.release, { ...asked?.options, to, ...(setups && { setups }) });
      for (const other of also) void get(catalog[other.id] ?? other, undefined, { to, setups });
      return;
    }
    moveApp(placing.id, to).then(
      ({ left }) => {
        close();
        setNotice(left ? t`${app} is moved. Its old folder couldn't all be deleted: ${left}` : t`${app} is moved.`, left ? { stays: true } : undefined);
      },
      (e) => setError(e instanceof Error ? e.message : String(e)),
    );
  };
  return (
    <Dialog label={install ? t`Move ${app}` : also.length ? plural(count, { one: "Install # app to", other: "Install # apps to" }) : version ? t`Install ${app} ${version} to` : t`Install ${app} to`} onClose={close}>
      <div className={`${DETAIL_BODY_CLASS} place-app`}>
        <h2 className={DIALOG_TITLE_CLASS}>
          <FolderOpen size={18} aria-hidden="true" />
          <span>
            {install ? <Trans>Move {app}</Trans> : also.length ? <Plural value={count} one="Install # app to" other="Install # apps to" /> : version ? <Trans>Install {app} {version} to</Trans> : <Trans>Install {app} to</Trans>}
          </span>
        </h2>
        <div className="move-choice grid gap-1.5" role="radiogroup" aria-label={t`Folder`}>
          {options.map((path) => {
            const current = Boolean(here && samePath(path, here));
            return (
              <label key={path} className="flex items-baseline gap-2.5 [overflow-wrap:anywhere]">
                <input type="radio" name="place-app" checked={Boolean(to && samePath(to, path))} disabled={current || Boolean(moving)} onChange={() => setTo(path)} />
                <span className="place-app-folder flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="apps-folder-name font-semibold text-strong">{path}</span>
                  {samePath(path, config.appsDir) && (
                    <span className="apps-folder-badge flex-none rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-semibold text-accent">
                      <Trans comment="The apps folder new apps install in">Default</Trans>
                    </span>
                  )}
                  {current && (
                    <span className="muted text-[13px] text-muted">
                      {" "}
                      <Trans>It's here now.</Trans>
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </div>
        <div className={`${ROW_CLASS} place-app-choose`}>
          <button type="button" className={`${BTN_SECONDARY} flex-none`} disabled={Boolean(moving)} onClick={() => void choose()}>
            <Trans>Choose a folder…</Trans>
          </button>
        </div>
        <p className="muted text-[13px] text-muted">
          {install ? (
            <Trans>It gets a folder of its own in there, with its saves and settings. Desktop and Steam shortcuts you made before point at the old place, so make them again.</Trans>
          ) : (
            also.length ? <Trans>Each gets a folder of its own in there, and updates keep installing into it.</Trans> : <Trans>It gets a folder of its own in there, and updates keep installing into it.</Trans>
          )}
        </p>
        {moving && <MovingBar moving={moving} />}
        {error && (
          <p className="job-error text-[13px] text-danger" role="status">
            {error}
          </p>
        )}
        <div className={ROW_CLASS}>
          <button className={`${BTN_PRIMARY} flex-1`} disabled={!to || Boolean(moving)} onClick={go}>
            {install ? <Trans comment="Moves an app's folder">Move</Trans> : <Trans comment="Installs an app">Install</Trans>}
          </button>
          <button type="button" className={`${BTN_SECONDARY} flex-1`} onClick={close}>
            {moving ? <Trans>Close</Trans> : <Trans>Cancel</Trans>}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/** Add files to folder (app-files.tsx), from an app's menu. */
function AddFilesPrompt() {
  const { addingFiles, askAddFiles } = useLauncher();
  if (!addingFiles) return null;
  const close = () => askAddFiles(null);
  return (
    <Dialog label={t`Add files to folder`} onClose={close}>
      <AddFilesDialogBody key={addingFiles.id} entry={addingFiles} onClose={close} />
    </Dialog>
  );
}

function ChooseFile() {
  const { choice } = useLauncher();
  if (!choice) return null;
  // Its own state for each choice, so Show all files starts closed every time.
  return <ChooseFileDialog key={`${choice.entry.id}@${choice.version}`} choice={choice} />;
}

function ChooseFileDialog({ choice }: { choice: Choice }) {
  // Open from the start when nothing else is offered, or when explicitly picking files / resolving a format mismatch.
  const [showAll, setShowAll] = useState(Boolean(choice.expandAll || choice.assets.length === 0));
  const unapproved = new Set(choice.unapproved);
  const { config } = useLauncher();
  // A phone or tablet is a device, not a computer.
  const device = config.os === "android";
  const name = choice.entry.projectName;
  const version = versionLabel(choice.version);
  // The release's other files this computer can install, whatever system the site says they're for.
  const offered = new Set(choice.assets.map((a) => a.id));
  const rest = choice.all.filter((a) => !offered.has(a.id));
  const formatName = (f: LinuxFormat | undefined) =>
    f === "appimage"
      ? t({ message: "an AppImage", comment: "Linux build format name in a sentence, as 'doesn't offer an AppImage'" })
      : f === "flatpak"
        ? t({ message: "a Flatpak", comment: "Linux build format name in a sentence, as 'doesn't offer a Flatpak'" })
        : t({ message: "an archive", comment: "Linux build format name in a sentence, as 'doesn't offer an archive'" });
  const matchesInstalled = (a: Asset) => Boolean(choice.installedFormat && linuxFormat(a.filename) === choice.installedFormat);
  const isInstalledFile = (a: Asset) => Boolean(choice.installedFile && a.filename === choice.installedFile);
  // What the site says each is for, with its name under it.
  const labelled = (a: Asset) => {
    const isUnapproved = unapproved.has(a.id);
    const elsewhere = elsewhereNote(a, config.os);
    const verdict = a.scan?.verdict;
    const engines = a.scan?.engines;
    const statusText =
      verdict === "flagged"
        ? engines
          ? t`Flagged by VirusTotal (${engines})`
          : t`Flagged by VirusTotal`
        : verdict === "warning"
          ? engines
            ? t`VirusTotal warning (${engines})`
            : t`VirusTotal warning`
          : verdict === "pending"
            ? t({ message: "Virus scan not finished", comment: "A release file Quiver doesn't offer while its virus scan runs, in Which download?'s Show all files" })
            : isUnapproved
              ? t({ message: "Not approved", comment: "A release file a maintainer didn't tick for the app, in Which download?'s Show all files" })
              : "";
    return (
      <span className="grid gap-0.5 text-left">
        <strong>
          {a.os === "unknown" ? t`Platform unspecified` : (OS_NAMES[a.os] ?? a.os)}
          {a.architecture !== "unknown" ? ` · ${a.architecture}` : ""}
          {isInstalledFile(a) && (
            <span className="file-installed text-green">
              {" "}
              · <Trans comment="Badge on the release file the player currently has installed, in Which download?">Currently installed</Trans>
            </span>
          )}
          {matchesInstalled(a) && (
            <span className="file-match text-accent">
              {" "}
              · <Trans comment="Badge on an unoffered file that matches the format the player currently has installed">Matches installed</Trans>
            </span>
          )}
          {statusText && (
            <span className={verdict === "flagged" ? "file-flagged text-danger" : undefined}>
              {` · ${statusText}`}
            </span>
          )}
        </strong>
        <small className="text-xs font-normal text-muted [overflow-wrap:anywhere]">{a.filename}</small>
        {elsewhere && <small className="file-why text-xs font-normal text-caution">{elsewhere}</small>}
      </span>
    );
  };
  const showLabelsOnOffered = Boolean(choice.unmatched || choice.reason === "pick" || choice.reason === "format_mismatch" || choice.installedFile);
  const missingFormat = formatName(choice.installedFormat);
  const intro =
    choice.reason === "format_mismatch"
      ? t`${name} ${version} doesn't offer ${missingFormat} (what you currently have installed). You can switch to the offered download, or pick another file below.`
      : choice.reason === "pick"
        ? choice.unmatched
          ? device
            ? t`None of ${name} ${version}'s offered files are marked for your device. Pick a file below to install.`
            : t`None of ${name} ${version}'s offered files are marked for your computer. Pick a file below to install.`
          : t`Choose which file of ${name} ${version} to install.`
        : choice.unmatched
          ? device
            ? t`None of ${name} ${version}'s files are marked for your device. If you know which one runs on it, pick it.`
            : t`None of ${name} ${version}'s files are marked for your computer. If you know which one runs on it, pick it.`
          : device
            ? t`${name} ${version} has more than one file for your device.`
            : t`${name} ${version} has more than one file for your computer.`;
  const fileChoiceClass = (a: Asset, allowMatch: boolean) => {
    const cur = isInstalledFile(a);
    const match = allowMatch && matchesInstalled(a);
    const flagged = a.scan?.verdict === "flagged";
    return [
      cur ? "current border-[color-mix(in_srgb,var(--green)_55%,var(--line))]" : "",
      match ? "highlighted border-[color-mix(in_srgb,var(--accent)_60%,var(--line))] bg-[color-mix(in_srgb,var(--accent)_10%,var(--field))]" : "",
      flagged ? "flagged border-[color-mix(in_srgb,var(--danger)_50%,var(--line))]" : "",
      "inline-flex min-h-9 items-center justify-start gap-1.5 rounded-lg border border-transparent px-4 py-[7px] text-[13px] font-semibold hover:bg-field-hover hover:text-strong",
      !match ? "bg-field" : "",
    ]
      .filter(Boolean)
      .join(" ");
  };
  return (
    <div className={OVERLAY_CLASS}>
      <section className={DETAIL_CHOOSE_CLASS} role="dialog" aria-label={t`Choose a download`}>
        <div className={DETAIL_BODY_CLASS}>
          <h2 className={DIALOG_TITLE_CLASS}>
            <Trans>Which download?</Trans>
          </h2>
          <p className="muted text-[13px] text-muted">{intro}</p>
          {choice.assets.length > 0 && (
            <div className="choices flex flex-col gap-2">
              {choice.assets.map((a) => (
                <button key={a.id} className={fileChoiceClass(a, false)} onClick={() => choice.resolve(a)}>
                  {showLabelsOnOffered ? labelled(a) : a.filename}
                </button>
              ))}
            </div>
          )}
          {rest.length > 0 &&
            (showAll ? (
              <>
                <p className="muted text-[13px] text-muted">
                  {choice.assets.length > 0 ? (
                    device ? (
                      <Trans>The release&apos;s other files. They may not run on your device.</Trans>
                    ) : (
                      <Trans>The release&apos;s other files. They may not run on your computer.</Trans>
                    )
                  ) : device ? (
                    <Trans>The release&apos;s files Quiver doesn&apos;t offer. They may not run on your device.</Trans>
                  ) : (
                    <Trans>The release&apos;s files Quiver doesn&apos;t offer. They may not run on your computer.</Trans>
                  )}
                </p>
                <div className="choices flex flex-col gap-2">
                  {rest.map((a) => (
                    <button key={a.id} className={fileChoiceClass(a, true)} onClick={() => choice.resolve(a)}>
                      {labelled(a)}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <button type="button" className="show-all self-start border-0 bg-transparent px-0 py-1 text-[13px] text-link hover:underline" aria-expanded={false} onClick={() => setShowAll(true)}>
                <Trans>Show all files</Trans>
              </button>
            ))}
          {showAll && choice.unapproved.length > 0 && (
            <SuggestPlatform entryId={choice.entry.id} version={choice.version} unapproved={choice.unapproved} files={[...choice.assets, ...rest]} from="file_choice" />
          )}
          <button className={BTN_SECONDARY} onClick={() => choice.resolve(null)}>
            <Trans>Cancel</Trans>
          </button>
        </div>
      </section>
    </div>
  );
}

/**
 * Asks before an install takes what Quiver hasn't verified, as Change version asks before an unverified release:
 * the newest release of an app with no verified one, or a file of a verified release that changed since or that
 * Quiver has no checksum for. Waiting is the easy choice (Cancel, when nothing says it's verified by itself): it's
 * first, and where a controller starts.
 */
export function UnverifiedPrompt() {
  const { asking, choice } = useLauncher();
  // After a file choice already open for another app (Update all), not on top of it.
  if (!asking || choice) return null;
  const release = versionLabel(asking.version);
  const name = asking.file?.name ?? "";
  return <UnverifiedPromptDialog key={`${asking.entry.id}@${release}:${name}`} asking={asking} />;
}

function UnverifiedPromptDialog({ asking }: { asking: NonNullable<ReturnType<typeof useLauncher>["asking"]> }) {
  const { installs } = useLauncher();
  const [understood, setUnderstood] = useState(false);
  const { entry, file, reasons, scan, checkEndsAt, early, resolve } = asking;
  // Put in the sentences below by name.
  const release = versionLabel(asking.version);
  const app = entry.projectName;
  const name = file?.name ?? "";
  const unchecked = file?.why === "unchecked";
  // A file a maintainer didn't tick, picked from Show all files or Releases tab.
  const unapproved = file?.why === "unapproved";
  // An unapproved file flagged by VirusTotal requires explicit checkbox consent, as a blocked release does.
  const flaggedUnapproved = unapproved && scan?.verdict === "flagged";
  const waits = checkEndsAt !== undefined;
  const hours = waits ? hoursFrom(checkEndsAt) : 0;
  // Newest right away, where only its scan makes it ask: that's the question, not that it isn't offered.
  const scanned = !file && early === "scan";
  const title = flaggedUnapproved
    ? t`Install a flagged file Quiver doesn't offer?`
    : unapproved
      ? t`Install a file Quiver doesn't offer?`
      : unchecked
        ? t`Install a file Quiver didn't check?`
        : early === "asked" && waits
          ? installs[asking.entry.id]
            ? t`Update to ${release} before its 48 hours are up?`
            : t`Install ${release} before its 48 hours are up?`
          : scanned
            ? t`Install ${release} with a virus scan warning?`
            : t`Install ${release} before Quiver offers it?`;
  const scanLine = scan && (
    <p className="scan-line text-text-2 [&_a]:text-link">
      VirusTotal: {scanText(scan)}{" "}
      {scan.url && (
        <a href={scan.url} target="_blank" rel="noreferrer">
          <Trans>See the report</Trans>
        </a>
      )}
    </p>
  );
  return (
    <Dialog label={unchecked || unapproved || scanned ? title : t`Install a release before Quiver offers it`} onClose={() => resolve(false)}>
      <div className={`${DETAIL_BODY_CLASS} unverified-prompt${flaggedUnapproved ? " blocked-prompt" : ""} [&_p]:[overflow-wrap:anywhere]`}>
        <h2 className={DIALOG_TITLE_CLASS}>
          {flaggedUnapproved ? <ShieldX size={18} className="text-danger" aria-hidden="true" /> : <ShieldAlert size={18} aria-hidden="true" />}
          <span>{title}</span>
        </h2>
        <p>
          {!file
            ? early === "asked" && waits
              ? // They chose to wait for updates: what that wait is for, and that this skips it.
                t`${release} is less than 48 hours old. You've chosen to wait 48 hours for updates, so that if a release turns out to be malicious, Quiver has time to withdraw it before it reaches you. Installing it now skips that wait.`
              : scanned
                ? t`Apps are set to update to the newest release right away, and ${release} is the newest. Quiver Launcher is asking in this case because of its virus scan.`
                : `${early ? "" : `${t`Quiver doesn't offer a release of ${app} yet.`} `}${t`Quiver Launcher isn't offering this release as an update yet.`}`
            : flaggedUnapproved
              ? t`Quiver doesn't offer ${name} for ${app}, and VirusTotal flagged it. Install it only if you know why you need this exact file and accept the risk.`
              : unapproved
                ? scan?.verdict === "pending"
                  ? t`Quiver doesn't offer ${name} for ${app}, and its virus scan hasn't finished.`
                  : t`Quiver doesn't offer ${name} for ${app}: it may be for another system, or missed when the downloads were picked.`
                : unchecked
                  ? t`Quiver checked ${release}'s other files, not ${name}. It downloads as the developer published it.`
                  : t`${name} changed after ${release} finished its 48-hour wait, and the new file hasn't been out for 48 hours yet. It installs the file Quiver saw, and refuses one that changed since.`}
        </p>
        {/* Asked because of its scan: the scan first, as what the sentence above leads to. */}
        {scanned && scanLine}
        {reasons.length > 0 && (
          <ul className="unverified-reasons m-0 pl-[18px] text-text-2">
            {reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        {!scanned && scanLine}
        {waits && (
          <p className="wait-line flex items-center gap-1.5 text-strong [&_svg]:flex-none [&_svg]:text-green">
            <ShieldCheck size={14} aria-hidden="true" />{" "}
            {plural(hours, { one: "If you wait, its 48 hours are up in about # hour.", other: "If you wait, its 48 hours are up in about # hours." })}
          </p>
        )}
        {flaggedUnapproved && (
          <label className="blocked-consent flex items-center gap-2 font-semibold text-strong">
            <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />{" "}
            <Trans>I understand VirusTotal flagged this file, and I accept the risk</Trans>
          </label>
        )}
        <div className={ROW_CLASS}>
          <button className={`${BTN_PRIMARY} flex-1`} autoFocus onClick={() => resolve(false)}>
            {waits ? t({ message: "Wait", comment: "Button: waits for the release to be verified instead of installing it now" }) : t`Cancel`}
          </button>
          <button
            className={
              flaggedUnapproved
                ? `danger ${BTN_SECONDARY} flex-1 text-danger enabled:shadow-[inset_0_0_0_1px_var(--danger)]`
                : `${BTN_SECONDARY} flex-1`
            }
            disabled={flaggedUnapproved && !understood}
            onClick={() => resolve(true)}
          >
            <Trans>Install anyway</Trans>
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/**
 * A setup window that opens though "Run setup programs for me" is off (`setupAsked`): an app its setup installed, which
 * updates through it, or a Windows Installer package. Asked once for apps installed or updated together, naming them
 * all (`SetupBatch`). Running it is the default, as the player just asked for the install. The same for a download that
 * turned out to be a setup program (`kept`), which Quiver keeps for later on a no.
 */
export function SetupPrompt() {
  const { askingSetup, asking, choice } = useLauncher();
  // After a file choice or another question open for an app, not on top of it.
  if (!askingSetup || asking || choice) return null;
  return <SetupPromptDialog key={askingSetup.id} question={askingSetup} />;
}

function SetupPromptDialog({ question }: { question: SetupAsking }) {
  const { entries, update, kept, resolve } = question;
  // Not a double click's second one: it was for the question before, whose buttons were in the same place.
  const answer = (e: React.MouseEvent, run: boolean) => e.detail < 2 && resolve(run);
  const count = entries.length;
  const name = entries[0].projectName;
  const names = new Intl.ListFormat(i18n.locale, { type: "conjunction" }).format(entries.map((e) => e.projectName));
  const title = count > 1 ? plural(count, { one: "Open the setup program of # app?", other: "Open the setup programs of # apps?" }) : t`Open ${name}'s setup program?`;
  return (
    <Dialog label={title} onClose={() => resolve(false)}>
      <div className={`${DETAIL_BODY_CLASS} setup-prompt`}>
        <h2 className={DIALOG_TITLE_CLASS}>
          <Package size={18} aria-hidden="true" />
          <span>{title}</span>
        </h2>
        <p>
          {count > 1
            ? update
              ? t`These apps update with their own setup programs: ${names}. Quiver opens them one at a time, and you finish each one there.`
              : t`These apps install with their own setup programs: ${names}. Quiver opens them one at a time, and you finish each one there.`
            : update
              ? t`${name} updates with its own setup program. Quiver opens it, and you finish it there.`
              : t`${name} installs with its own setup program. Quiver opens it, and you finish it there.`}
        </p>
        <p className="muted text-[13px] text-muted">
          {kept && `${count > 1 ? t`If you keep the files, you can run their setups later from each app's page.` : t`If you keep the file, you can run its setup later from the app's page.`} `}
          <Trans>To have Quiver run setup programs without asking, turn on Run setup programs in Settings › Apps.</Trans>
        </p>
        <div className={ROW_CLASS}>
          <button className={`${BTN_PRIMARY} flex-1`} autoFocus onClick={(e) => answer(e, true)}>
            {count > 1 ? t`Run their setups` : t`Run its setup`}
          </button>
          <button className={`${BTN_SECONDARY} flex-1`} onClick={(e) => answer(e, false)}>{kept ? (count > 1 ? t`Keep the files` : t`Keep the file`) : count > 1 ? t`Skip them` : t`Cancel`}</button>
        </div>
      </div>
    </Dialog>
  );
}

/**
 * How many apps a page of Browse's catalog holds, as on the site; Show more asks for as many again. A first page of 24
 * with no search can come from the CDN's file of it (`cdnShelfKey`), and nearly every search is a page no cache holds.
 */
const BROWSE_PAGE = 24;

function useDebounced<T>(value: T, ms: number) {
  const [current, setCurrent] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setCurrent(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return current;
}
