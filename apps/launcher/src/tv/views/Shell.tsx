/**
 * TV mode's frame: the tab strip, the focused game's backdrop
 * and header, the tab's view, the hint bar, and overlays above them.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { t } from "@lingui/core/macro";
import { useTv, useInputHandler } from "../context";
import { LAYER } from "../input/router";
import { inLibraryView, type TvApp } from "../bridge";
import { resolveConsole } from "../consoles/resolve";
import { buildTabs, consoleTabId, cycleTab, keepTab } from "../consoles/tabs";
import type { InputAction } from "../input/actions";
import { useLauncher } from "../../store";
import { useLauncherUpdate } from "../../update";
import { byRelease } from "../../sort";
import { useGameYears } from "../../game-years";
import { SortList, sortHint, sortName } from "./SortList";
import { useScrub } from "./scrub";
import { usesX } from "./tileActions";
import { TabStrip } from "./TabStrip";
import { GridTab } from "./GridTab";
import { HintBar } from "./HintBar";
import { Backdrop, GameHeader } from "./GameHeader";
import { Details } from "./Details";
import { Settings } from "./Settings";
import { ConsoleJump } from "./ConsoleJump";
import { Discover, clearedDiscover, newDiscoverState } from "./Discover";
import { Flash, useFlash } from "./Flash";
import { Downloads } from "./Downloads";
import { Osk } from "./Osk";
import { Search } from "lucide-react";
import { matchesSearch, sortApps } from "./lists";
import { Home } from "./Home";
import { Playlists } from "./Playlists";
import { ShelfNavigator } from "../nav/shelf";

type Overlay = { kind: "details"; app: TvApp } | { kind: "menu" } | { kind: "sort" } | { kind: "jump" } | null;

export function Shell() {
  const { bridge, settings, setSettings, consoles, router, exit } = useTv();
  const { client, collections, settings: launcherSettings } = useLauncher();
  const { available: launcherUpdate, installing: launcherInstalling } = useLauncherUpdate();

  const consoleOf = useMemo(
    () => new Map(bridge.apps.map((app) => [app.id, resolveConsole(app)])),
    [bridge.apps],
  );
  const hidden = useMemo(() => new Set(launcherSettings.hidden ?? []), [launcherSettings.hidden]);
  /** The library's tabs: all non-hidden library games by default, or installed/downloading only when "Installed only" is enabled. */
  const libraryVisible = useMemo(
    () => bridge.apps.filter((a) => !hidden.has(a.id) && (!settings.installedOnly || inLibraryView(a))),
    [bridge.apps, hidden, settings.installedOnly],
  );
  const busy = bridge.apps.filter((a) => a.state === "downloading" || a.state === "updating" || a.state === "queued").length + (launcherInstalling ? 1 : 0);
  const tabs = useMemo(
    () => buildTabs(libraryVisible.map((a) => consoleOf.get(a.id)!), consoles, settings, busy, collections.length > 0),
    [libraryVisible, consoleOf, consoles, settings, busy, collections.length],
  );

  const [selectedId, setSelectedId] = useState(() => tabs[0].id);
  const tab = keepTab(tabs, selectedId);
  const selectedRef = useRef(tab.id);
  selectedRef.current = tab.id;
  // Its last game uninstalled: the console's tab is gone, so All is shown (and remembered).
  useEffect(() => {
    if (tab.id !== selectedId) setSelectedId(tab.id);
  }, [tab.id, selectedId]);
  const libraryTabs = useMemo(() => tabs.filter((t) => t.kind !== "discover" && t.kind !== "downloads"), [tabs]);
  const inLibrary = tab.kind !== "discover" && tab.kind !== "downloads";
  /** Held LB / RB glides this preview highlight across library tabs without remounting pages until released. */
  const { scrubbed: scrubId, scrubbing: scrubRef, scrubTo: setScrubId } = useScrub<string>(router, (id) => go(id));

  /** Each tab's focused app, so coming back to a tab finds the same tile. */
  const memory = useRef(new Map<string, string>());
  const homeNav = useRef(new ShelfNavigator());
  const discover = useRef(newDiscoverState());
  /** Goes up as Discover is opened with filters of its own: it starts from them. */
  const [discoverSeq, setDiscoverSeq] = useState(0);
  const [focused, setFocused] = useState<TvApp | null>(null);
  /** Which way the last tab change went, for the page's slide. */
  const [direction, setDirection] = useState<1 | -1>(1);
  const [overlay, setOverlay] = useState<Overlay>(null);
  /** Search: results filter live in the tab; Discover searches the catalog. */
  const [search, setSearchText] = useState("");
  const setSearch = (text: string) => {
    setSearchText(text);
    // The order picked for a search goes with it: the next one starts by relevance.
    if (!text.trim()) discover.current.searchSort = "relevance";
  };
  const [typing, setTyping] = useState(false);
  const searchBefore = useRef({ text: "", sort: discover.current.searchSort });
  const [playlistKey, setPlaylistKey] = useState<string | null>(null);
  /** Top menu bar focus when the player navigates Up into the tab strip with D-pad / stick / keyboard. */
  const [topBarFocus, showTopBarFocus] = useState<string | null>(null);
  const topBarFocusRef = useRef<string | null>(null);
  const setTopBarFocus = (next: string | null) => {
    topBarFocusRef.current = next;
    showTopBarFocus(next);
  };
  const topBarItems = useMemo(() => {
    const end = tabs.filter((t) => t.kind === "discover" || t.kind === "downloads");
    const sectionTabs = inLibrary ? [...libraryTabs.map((t) => t.id), ...end.map((t) => t.id)] : ["__library", ...end.map((t) => t.id)];
    return [
      ...sectionTabs,
      ...(launcherUpdate ? ["__update"] : []),
      ...(bridge.config.os !== "android" ? ["__search", "__settings", "__exit"] : []),
    ];
  }, [tabs, libraryTabs, inLibrary, launcherUpdate, bridge.config.os]);
  // A press that moves between the page and the top bar draws at once: the next press can come before React's own render,
  // and went to what had them before (Up then Right moved along the games, not the tabs).
  const enterTopBar = () => flushSync(() => setTopBarFocus(tab.id));
  const leaveTopBar = () => setTopBarFocus(null);

  // If the focused top-bar tab disappears (e.g. a console's last game uninstalled), snap to the active tab.
  useEffect(() => {
    if (topBarFocus && !topBarItems.includes(topBarFocus)) setTopBarFocus(tab.id);
  }, [topBarFocus, topBarItems, tab.id]);

  /** Shows a tab, sliding the page in from the side it's on. */
  const go = (id: string) => {
    setScrubId(undefined);
    if (id === selectedRef.current) return;
    setDirection(tabs.findIndex((t) => t.id === id) < tabs.findIndex((t) => t.id === selectedRef.current) ? -1 : 1);
    selectedRef.current = id;
    setSelectedId(id);
  };
  /** Section jumps (LT / RT), sort picks, and letter jumps briefly confirm their destination. */
  const { flash, show: showFlash } = useFlash();
  const goFlashing = (id: string) => {
    if (id === selectedRef.current) return;
    go(id);
    const to = tabs.find((t) => t.id === id);
    if (to) showFlash(to.label);
  };
  /**
   * LB / RB: steps strictly within Library tabs (Home through Other), stopping at both ends so bumpers never
   * spill across the divider into Discover. Quick taps switch immediately without flashing; holding scrubs the
   * strip smoothly and commits once on release.
   */
  const step = (by: 1 | -1, repeat = false) => {
    if (!inLibrary || !libraryTabs.length) return;
    const cur = scrubRef.current ?? selectedRef.current;
    const i = Math.max(0, libraryTabs.findIndex((t) => t.id === cur));
    const next = libraryTabs[Math.min(libraryTabs.length - 1, Math.max(0, i + by))];
    if (!next) return;
    if (repeat) {
      setScrubId(next.id);
    } else {
      go(next.id);
    }
  };
  /** The library tab (Home, All or a console) last shown, to come back to from Discover and Downloads. */
  const library = useRef(tabs[0].id);
  if (tab.kind !== "discover" && tab.kind !== "downloads") library.current = tab.id;
  const cycle = (by: 1 | -1) => goFlashing(cycleTab(tabs, tab.id, library.current, by));

  /**
   * After Get in Discover, with "Go to it": the game's console tab with it focused. The tab may only
   * appear once the store has it, a moment later; until then All has it focused.
   */
  const pending = useRef<{ tabId: string; until: number } | null>(null);
  const goToGame = (app: TvApp) => {
    const tabId = consoleTabId(resolveConsole(app));
    memory.current.set(tabId, app.id);
    memory.current.set("all", app.id);
    pending.current = { tabId, until: Date.now() + 8000 };
    go(tabs.some((t) => t.id === tabId) ? tabId : "all");
  };
  useEffect(() => {
    const p = pending.current;
    if (!p) return;
    if (Date.now() > p.until || tab.id === p.tabId) pending.current = null;
    else if (tabs.some((t) => t.id === p.tabId)) {
      pending.current = null;
      go(p.tabId);
    }
  });
  /** Actions every tab's view leaves to the frame. `app` is the game the press is on. */
  const global = (action: InputAction, repeat = false, app = focused) => {
    if (action === "tabPrev") step(-1, repeat);
    else if (action === "tabNext") step(1, repeat);
    else if (action === "pagePrev") cycle(-1);
    else if (action === "pageNext") cycle(1);
    else if (action === "menu") {
      setScrubId(undefined);
      setOverlay({ kind: "menu" });
    }
    // X in the library's tabs: their order, but on a game that uses X itself.
    else if (action === "secondary" && (grid || tab.kind === "playlists") && !usesX(app)) setOverlay({ kind: "sort" });
    else if (action === "search") {
      setScrubId(undefined);
      // Home and Downloads have nothing to search in: All does.
      if (tab.kind === "home" || tab.kind === "downloads") go("all");
      searchBefore.current = { text: search, sort: discover.current.searchSort };
      setTyping(true);
    }
    else return false;
    return true;
  };
  const first = tabs[0];
  /** B on Discover and Downloads: back to the library tab they were reached from. */
  const backToLibrary = { label: t`Library`, go: () => go(keepTab(tabs, library.current).id) };
  const toFirst = search
    ? { label: t`Clear search`, go: () => setSearch("") }
    : tab.id === first.id
      ? undefined
      : { label: first.label, go: () => setSelectedId(first.id) };

  const grid = tab.kind === "all" || tab.kind === "console";
  // The year each game first came out, looked up while a release date sort is on (game-years.ts).
  const years = useGameYears(client, bridge.apps.flatMap((a) => (a.entry.games[0]?.slug ? [a.entry.games[0].slug] : [])), byRelease(settings.sort));
  const apps = useMemo(() => {
    const found = libraryVisible.filter((a) => matchesSearch(a, search));
    if (tab.kind === "all") return sortApps(found, settings.sort, years);
    if (tab.kind === "console") return sortApps(found.filter((a) => consoleOf.get(a.id) === tab.console!.id), settings.sort, years);
    return [];
  }, [tab, libraryVisible, consoleOf, settings.sort, years, search]);
  const shown = tab.kind === "downloads" ? null : focused;
  /** Discover with a developer's games alone, every other filter off. */
  const openDeveloper = (developer: { key: string; name: string }) => {
    discover.current = { ...clearedDiscover(discover.current), developer };
    setDiscoverSeq((n) => n + 1);
    setSearch("");
    setOverlay(null);
    go("discover");
  };
  const openDetails = (app: TvApp) => setOverlay({ kind: "details", app });
  const toDownloads = () => go("downloads");
  const consoleName = (app: TvApp) => consoles.get(consoleOf.get(app.id) ?? resolveConsole(app)).name;
  const letterKey =
    settings.sort === "name"
      ? (a: TvApp) => a.title
      : settings.sort === "game"
        ? (a: TvApp) => a.gameTitle
        : undefined;

  useEffect(() => {
    const onJumpEvent = () => setOverlay((cur) => (cur?.kind === "jump" ? null : cur === null ? { kind: "jump" } : cur));
    window.addEventListener("quiver-tv-jump-console", onJumpEvent);
    return () => window.removeEventListener("quiver-tv-jump-console", onJumpEvent);
  }, []);

  /** Any press on the top bar but Left and Right leaves it: for the tab or button it was on (`cur`), or the page below. */
  const leaveTopBarBy = (action: InputAction, cur: string, repeat: boolean) => {
    if (action === "tabPrev" || action === "tabNext" || action === "pagePrev" || action === "pageNext" || action === "menu" || action === "search") {
      setTopBarFocus(null);
      global(action, repeat);
    } else if (action === "accept") {
      setTopBarFocus(null);
      if (cur === "__library") go(keepTab(tabs, library.current).id);
      else if (cur === "__update") go("downloads");
      else if (cur === "__search") global("search");
      else if (cur === "__settings") setOverlay({ kind: "menu" });
      else if (cur === "__exit") exit();
      else go(cur);
    } else if (action === "down") {
      setTopBarFocus(null);
      if (cur === "__library") go(keepTab(tabs, library.current).id);
      else if (cur !== "__update" && cur !== "__search" && cur !== "__settings" && cur !== "__exit") go(cur);
    } else if (action === "back") {
      setTopBarFocus(null);
    }
  };

  // Top menu bar D-pad / analog stick / keyboard navigation (Up from any tab enters here; Left/Right glides across
  // tabs, Discover, Downloads, Jump, and Settings without wrap-around; A/Enter or Down selects and returns to content).
  useInputHandler(
    {
      onAction(action, repeat) {
        const cur = topBarFocusRef.current ?? tab.id;
        const idx = Math.max(0, topBarItems.indexOf(cur));
        if (action === "left") {
          setTopBarFocus(topBarItems[Math.max(0, idx - 1)]);
        } else if (action === "right") {
          setTopBarFocus(topBarItems[Math.min(topBarItems.length - 1, idx + 1)]);
        } else {
          // Leaving the bar and what it leads to, drawn as one (see enterTopBar).
          flushSync(() => leaveTopBarBy(action, cur, repeat));
        }
      },
      hints: () => [
        { action: "accept", label: t({ message: "Select", comment: "Controller hint on the TV mode top bar: opens the focused tab or icon" }) },
        { action: "back", label: t({ message: "Back", comment: "Controller hint: what Back does, closing or going back" }) },
      ],
    },
    LAYER.view,
    topBarFocus !== null && overlay === null && !typing,
  );

  const viewActive = topBarFocus === null;

  return (
    <>
      <Backdrop app={shown} />
      <TabStrip
        tabs={tabs}
        selected={tab.id}
        scrubId={scrubId}
        focusedId={topBarFocus}
        onSelect={(id) => {
          setTopBarFocus(null);
          go(id);
        }}
        onLibrary={() => {
          setTopBarFocus(null);
          go(keepTab(tabs, library.current).id);
        }}
        onLauncherUpdate={
          launcherUpdate
            ? () => {
                setTopBarFocus(null);
                go("downloads");
              }
            : undefined
        }
        onSearch={() => {
          setTopBarFocus(null);
          global("search");
        }}
        onSettings={() => {
          setTopBarFocus(null);
          setOverlay({ kind: "menu" });
        }}
        onExit={() => {
          setTopBarFocus(null);
          exit();
        }}
      />
      <main className="tv-content relative z-1 min-h-0 overflow-hidden">
        <div
          className={`tv-page h-full ${direction < 0 ? "from-left animate-[tv-page-in-left_280ms_var(--tv-ease)]" : "animate-[tv-page-in_280ms_var(--tv-ease)]"}`}
          key={tab.id}
        >
          {tab.kind === "home" ? (
            <Home
              nav={homeNav.current}
              active={viewActive}
              onTopEdge={enterTopBar}
              onPointerFocus={leaveTopBar}
              onFocus={setFocused}
              onGlobal={global}
              onDetails={openDetails}
              onDownloads={toDownloads}
              consoleName={consoleName}
            />
          ) : tab.kind === "playlists" ? (
            <Playlists
              selectedKey={playlistKey}
              onSelectKey={setPlaylistKey}
              memory={memory.current}
              active={viewActive}
              onTopEdge={enterTopBar}
              onPointerFocus={leaveTopBar}
              focused={focused}
              onFocus={setFocused}
              onGlobal={global}
              back={toFirst}
              onDetails={openDetails}
              onDownloads={toDownloads}
              consoleName={consoleName}
              search={search}
              years={years}
            />
          ) : grid ? (
            <div className="tv-library grid h-full grid-rows-[calc(var(--u)*52)_minmax(0,1fr)]">
              <GameHeader app={shown} consoleName={shown ? consoleName(shown) : ""} />
              <GridTab
                tabId={tab.id}
                apps={apps}
                memory={memory.current}
                active={viewActive}
                onEdge={(a) => a === "up" && enterTopBar()}
                onPointerFocus={leaveTopBar}
                onFocus={setFocused}
                onGlobal={global}
                back={toFirst}
                onDetails={openDetails}
                onDownloads={toDownloads}
                empty={search ? { title: t`Nothing matches “${search}”`, text: t`Search again, or B to clear the search.` } : undefined}
                moreHints={usesX(focused) ? [] : [{ action: "secondary", label: sortHint() }]}
                letterKey={letterKey}
                onFlash={showFlash}
              />
            </div>
          ) : tab.kind === "discover" ? (
            <Discover
              key={discoverSeq}
              state={discover.current}
              memory={memory.current}
              active={viewActive}
              onTopEdge={enterTopBar}
              onPointerFocus={leaveTopBar}
              focused={focused}
              onFocus={setFocused}
              onGlobal={global}
              back={search ? { label: t`Clear search`, go: () => setSearch("") } : backToLibrary}
              onDetails={openDetails}
              onDownloads={toDownloads}
              consoleName={consoleName}
              search={search}
              onGot={(app) => settings.afterGet === "library" && goToGame(app)}
            />
          ) : (
            <Downloads
              active={viewActive}
              onTopEdge={enterTopBar}
              onPointerFocus={leaveTopBar}
              onFocus={setFocused}
              onGlobal={global}
              back={backToLibrary}
              onDetails={openDetails}
            />
          )}
        </div>
        <Flash flash={flash} />
        {overlay?.kind === "sort" && (
          <SortList
            value={settings.sort}
            installedOnly={settings.installedOnly}
            onToggleInstalledOnly={(installedOnly) => {
              setSettings({ installedOnly });
              showFlash(installedOnly ? t`Installed only` : t`All library games`);
            }}
            onPick={(sort) => {
              setSettings({ sort });
              setOverlay(null);
              showFlash(sortName(sort));
            }}
            onClose={() => setOverlay(null)}
          />
        )}
      </main>
      {/* Discover says what was searched for with what its filters picked (its own top right). */}
      {search && (grid || tab.kind === "playlists") && (
        <button
          type="button"
          className="tv-search-chip absolute top-[calc(var(--u)*76)] right-12 z-3 inline-flex items-center gap-2 rounded-full border border-[#38bdf866] bg-[#0b1018cc] px-3.5 py-1.5 font-[inherit] text-sm font-bold text-[#e0f2fe] backdrop-blur-[min(calc(var(--u)*8),16px)] [.tv-root.tv-pointer_&]:cursor-pointer [&>svg]:size-4 [&>svg]:text-accent [&>span]:text-muted"
          onClick={() => setSearch("")}
          aria-label={t`Clear the search`}
        >
          <Search aria-hidden="true" />“{search}”<span>✕</span>
        </button>
      )}
      <HintBar />
      {typing && (
        <Osk
          title={t({ message: "Search", comment: "Title of TV mode's on-screen keyboard, typing a search" })}
          value={search}
          onChange={setSearch}
          onDone={(value) => {
            setSearch(value.trim());
            setTyping(false);
          }}
          onCancel={() => {
            setSearch(searchBefore.current.text);
            discover.current.searchSort = searchBefore.current.sort;
            setTyping(false);
          }}
        />
      )}
      {overlay?.kind === "details" && (
        <Details app={overlay.app} onClose={() => setOverlay(null)} onMenu={() => setOverlay({ kind: "menu" })} onDeveloper={openDeveloper} />
      )}
      {overlay?.kind === "menu" && (
        <Settings
          onClose={() => setOverlay(null)}
          onOpenEntry={(entry) => {
            const app = bridge.apps.find((a) => a.id === entry.id || a.slug === entry.slug);
            setOverlay(app ? { kind: "details", app } : null);
          }}
        />
      )}
      {overlay?.kind === "jump" && (
        <ConsoleJump
          tabs={tabs}
          selectedId={tab.id}
          onPickTab={goFlashing}
          onOpenSettings={() => setOverlay({ kind: "menu" })}
          onClose={() => setOverlay(null)}
        />
      )}
    </>
  );
}
