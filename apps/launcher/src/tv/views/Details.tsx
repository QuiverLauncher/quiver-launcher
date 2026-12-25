/**
 * A game's page (Y): its hero, logo, chips, port feature badges, primary
 * actions (Play/Install/Get, Update, Game settings, Saves, Mods, Options),
 * facts, and description. X (or the Options button) opens the slide-over
 * right-hand Options drawer with full per-app management, shortcuts, launch
 * options, updates policy, playlists, Pin to Home, and hold-to-uninstall.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Archive, ArrowUpCircle, Disc3, Download, History, Layers, MoreHorizontal, Play, Puzzle, SlidersHorizontal } from "lucide-react";
import type { Release } from "@quiverlauncher/api";
import { SourcedImage, heroSources } from "@quiverlauncher/ui";
import { IncludedGamesGrid } from "@quiverlauncher/ui/included-games";
import { resolvePackGames } from "../../packs";
import { useGameArts } from "../../game-art";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { i18n } from "@quiverlauncher/i18n";
import { useTv, useInputHandler } from "../context";
import { LAYER, type ButtonHint } from "../input/router";
import type { TvApp } from "../bridge";
import { isInstalled } from "../bridge";
import { resolveConsole } from "../consoles/resolve";
import { useLauncher } from "../../store";
import { copiesNeeded, ezSetupOff, setupFiles } from "../../own-copy";
import { playTimeLabel } from "../../sidebar";
import { versionLabel } from "../../versions";
import { portFeatures, useAppDetail } from "../../detail";
import { usePortSettings } from "../../port-settings";
import { savesOn } from "../../saves";
import { modSettings } from "../../mods";
import { useGameApps } from "../../ways-to-play";
import { GameChips, GameLogo, playedWhen } from "./GameHeader";
import { ConsolePicker } from "./Settings";
import { AppOptionsDrawer } from "./AppOptionsDrawer";
import { TvPortSettings } from "./TvPortSettings";
import { TvLaunchOptions } from "./TvLaunchOptions";
import { TvSaves } from "./TvSaves";
import { TvMods } from "./TvMods";
import { TvWaysToPlay } from "./TvWaysToPlay";
import { TvDetailsReadme } from "./TvDetailsReadme";
import { TvDetailsFeedback } from "./TvDetailsFeedback";
import { Glyph } from "./Glyph";
import { runsWellShare } from "../../ways-to-play";
import { reportCount } from "../../catalog";
import { isLocal } from "../../custom";
import { HINT, isBusy } from "./tileActions";
import {
  TV_DIALOG,
  TV_DIALOG_BACKDROP,
  TV_DIALOG_BODY,
  TV_DIALOG_LEAD,
  TV_DIALOG_LEAD_SMALL,
  TV_DIALOG_TITLE,
  TV_ERROR,
  TV_SETTINGS_LIST,
  tvDetailsButtonClass,
  tvSettingsRowClass,
} from "./TvPrimitives";

const back = () => t({ message: "Back", comment: "Controller hint: what Back does, closing or going back" });

type Button = { id: string; label: string; icon: ReactNode; run: () => void };
type SubView = "options" | "version" | "console" | "port-settings" | "launch-options" | "saves" | "mods" | "ways" | null;
type DetailsTab = "overview" | "readme" | "feedback";

/** The catalog's releases of the game: the player picks one to install (and stays on it until they update). */
function VersionPicker({ app, onClose }: { app: TvApp; onClose: () => void }) {
  const { bridge } = useTv();
  const [releases, setReleases] = useState<Release[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [index, showIndex] = useState(0);
  const atRef = useRef(0);
  const setIndex = (i: number) => {
    const clamped = Math.max(0, Math.min((releases?.length ?? 1) - 1, i));
    atRef.current = clamped;
    showIndex(clamped);
  };
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    let live = true;
    // Request 100 so packages/api serves the static R2 CDN snapshot (v1/apps/{slug}/releases.json).
    void bridge
      .releases(app.slug, 100)
      .then((page) => live && setReleases(page.items))
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => void (live = false);
  }, [bridge, app.slug]);
  const pick = (release: Release) => {
    void bridge.install(app.entry, release);
    onClose();
  };
  useInputHandler(
    {
      onAction(action) {
        if (action === "up") setIndex(atRef.current - 1);
        else if (action === "down") setIndex(atRef.current + 1);
        else if (action === "accept" && releases?.[atRef.current]) pick(releases[atRef.current]);
        else if (action === "back") onClose();
      },
      hints: () => [
        { action: "accept", label: t`Install this version` },
        { action: "back", label: back() },
      ],
    },
    LAYER.dialog,
  );
  useEffect(() => {
    listRef.current?.querySelector(".focused")?.scrollIntoView({ block: "nearest" });
  }, [index]);
  const installed = app.installedVersion && versionLabel(app.installedVersion);
  return (
    <div
      className={TV_DIALOG_BACKDROP}
      role="dialog"
      aria-label={t`Change version`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className={`${TV_DIALOG} tv-picker`}>
        <div className={TV_DIALOG_BODY}>
          <h2 className={TV_DIALOG_TITLE}>
            <History aria-hidden="true" /> <Trans>Change version</Trans>
          </h2>
          <p className={TV_DIALOG_LEAD}>{installed ? t`Installed: ${installed}` : t`Installed: nothing yet`}</p>
          {error ? (
            <p className={TV_ERROR}>{error}</p>
          ) : !releases ? (
            <p className={TV_DIALOG_LEAD_SMALL}>
              <Trans>Loading releases…</Trans>
            </p>
          ) : (
            <ul ref={listRef} className={`${TV_SETTINGS_LIST} tv-version-list max-h-[calc(var(--u)*380)]`}>
              {releases.map((r, i) => (
                <li key={r.id} className={tvSettingsRowClass(i === index)} onMouseMove={() => setIndex(i)} onClick={() => pick(r)}>
                  <span className="tv-settings-label flex flex-col gap-[calc(var(--u)*3)] [&>small]:text-[calc(var(--u)*12.5)] [&>small]:font-medium [&>small]:text-muted">
                    {versionLabel(r.version)}
                    <small>
                      {new Date(r.releasedAt).toLocaleDateString(i18n.locale)}
                      {r.prerelease ? ` · ${t({ message: "pre-release", comment: "After a release's date: its developer marked it as not yet stable" })}` : ""}
                    </small>
                  </span>
                  <span className="tv-settings-value inline-flex flex-none items-center gap-1.5 text-[#e0f2fe]">
                    {r.version === app.installedVersion
                      ? t({ message: "Installed", context: "release", comment: "This release is the one on this computer" })
                      : r.version === app.latestVersion
                        ? t({ message: "Latest", comment: "This release is the newest" })
                        : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

/** `app` as it was opened; shown live from the library when it's in it (a game from Discover may not be). */
export function Details({ app: opened, onClose, onMenu }: { app: TvApp; onClose: () => void; onMenu?: () => void }) {
  const { bridge, play, consoles } = useTv();
  const { client, installs, config, settings: launcherSettings, play: playPack, manifestGames, loadManifestGames, consoleNames, setUpCopy, checkPortFiles } = useLauncher();
  const [stack, setStack] = useState<TvApp[]>([opened]);
  useEffect(() => {
    setStack([opened]);
  }, [opened.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const activeApp = stack[stack.length - 1] ?? opened;
  const app = bridge.apps.find((a) => a.id === activeApp.id) ?? bridge.view(activeApp.entry);
  const install = installs[app.id];
  const [sub, setSub] = useState<SubView>(null);
  const [detailsTab, setDetailsTab] = useState<DetailsTab>("overview");
  const [tabsFocused, showTabsFocused] = useState(false);
  const tabsFocusedRef = useRef(false);
  const setTabsFocused = (on: boolean) => showTabsFocused((tabsFocusedRef.current = on));
  useEffect(() => {
    setDetailsTab("overview");
    setTabsFocused(false);
  }, [app.id]);
  const [index, showIndex] = useState(0);
  const atRef = useRef(0);
  const setIndex = (i: number) => showIndex((atRef.current = i));
  const [zone, setZone] = useState<"actions" | "pack">("actions");
  const [packIndex, showPackIndex] = useState(0);
  const packRef = useRef(0);
  const setPackIndex = (i: number) => showPackIndex((packRef.current = i));
  const bodyRef = useRef<HTMLElement>(null);
  const packGridRef = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [logoFallback, setLogoFallback] = useState(!app.art.logo);
  const installed = Boolean(isInstalled(app) && app.installedVersion && install);
  const consoleName = consoles.get(resolveConsole(app)).name;
  const portSettings = usePortSettings(app.entry, install);
  const easyFiles = useMemo(() => (installed ? setupFiles(app.entry, config.os, install) : []), [installed, app.entry, config.os, install]);
  const missingEasy = useMemo(
    () => (installed && !ezSetupOff(launcherSettings, app.id) ? copiesNeeded(app.entry, install, config.os) : []),
    [installed, launcherSettings, app.id, app.entry, install, config.os],
  );
  const manifest = manifestGames[app.entry.id];
  const editionLead = manifest?.kind === "editions" && manifest.games[0]?.editions.length >= 2 ? manifest.games[0] : undefined;
  const openEasySetup = () => {
    if (!install) return;
    if (missingEasy.length) {
      setUpCopy({ id: app.id, fileId: missingEasy[0].id });
    } else if (easyFiles.length) {
      setUpCopy({ id: app.id, fileId: easyFiles[0].id });
    } else if (editionLead) {
      setUpCopy({ id: app.id, leadPortGameId: editionLead.id, editions: editionLead.editions });
    }
  };
  const hasEasySetup = Boolean(installed && (easyFiles.length > 0 || editionLead));
  const mods = useMemo(
    () => (installed && install && !install.local && !install.installer && config.os !== "android" ? modSettings(app.entry) : undefined),
    [installed, install, config.os, app.entry],
  );
  const features = useMemo(() => portFeatures(app.entry), [app.entry]);
  useEffect(() => {
    void loadManifestGames(app.entry);
    if (installed) void checkPortFiles(app.id);
  }, [app.entry.id, installed, install?.version, loadManifestGames, checkPortFiles]); // eslint-disable-line react-hooks/exhaustive-deps
  const missingArtSlugs = useMemo(
    () => (app.entry.games.length > 1 ? app.entry.games.flatMap((g) => (!g.art && g.slug ? [g.slug] : [])) : []),
    [app.entry.games],
  );
  const gameArts = useGameArts(client, missingArtSlugs, missingArtSlugs.length > 0);
  const resolvedPack = useMemo(
    () => resolvePackGames(app.entry, manifestGames[app.entry.id], install, gameArts),
    [app.entry, manifestGames, install, gameArts],
  );
  const game = app.entry.games.length === 1 ? app.entry.games[0] : undefined;
  const gameData = useGameApps(game?.slug);
  const waysCount = gameData?.entries.length ?? 0;
  const { removed } = useAppDetail(app.entry);
  const hasCatalogTabs = Boolean(app.slug && !isLocal(app.id) && !removed);
  useEffect(() => {
    if (removed && detailsTab !== "overview") {
      setDetailsTab("overview");
      setTabsFocused(false);
    }
  }, [removed, detailsTab]);
  const detailTabs: { id: DetailsTab; label: string }[] = useMemo(
    () =>
      hasCatalogTabs
        ? [
            { id: "overview", label: t`Overview` },
            { id: "readme", label: "README" },
            { id: "feedback", label: reportCount(app.entry) ? t`Feedback (${reportCount(app.entry)})` : t`Feedback` },
          ]
        : [{ id: "overview", label: t`Overview` }],
    [hasCatalogTabs, app.entry],
  );
  const stepDetailsTab = (by: -1 | 1) => {
    if (detailTabs.length < 2) return;
    setDetailsTab((cur) => {
      const idx = detailTabs.findIndex((tb) => tb.id === cur);
      return detailTabs[Math.max(0, Math.min(detailTabs.length - 1, Math.max(0, idx) + by))].id;
    });
  };
  const feedbackShare = runsWellShare(app.entry);

  const next = versionLabel(app.latestVersion);
  const buttons: Button[] = [
    ...(installed
      ? [{ id: "play", label: missingEasy.length ? t`Set up & play` : HINT.play(), icon: <Play />, run: () => play(app.id) }]
      : []),
    ...(!installed && !isBusy(app)
      ? [{ id: "get", label: app.inLibrary ? HINT.install() : HINT.get(), icon: <Download />, run: () => void bridge.install(app.entry) }]
      : []),
    ...(app.state === "updateAvailable"
      ? [{ id: "update", label: t`Update to ${next}`, icon: <ArrowUpCircle />, run: () => void bridge.update(app.id) }]
      : []),
    ...(hasEasySetup
      ? [{ id: "easy-setup", label: missingEasy.length ? t`Set up copy` : t`Easy setup`, icon: <Disc3 />, run: openEasySetup }]
      : []),
    ...(game && waysCount > 1
      ? [{ id: "ways", label: plural(waysCount, { one: "# way to play", other: "# ways to play" }), icon: <Layers />, run: () => setSub("ways") }]
      : []),
    ...(portSettings.view
      ? [{ id: "game-settings", label: t`Game settings`, icon: <SlidersHorizontal />, run: () => setSub("port-settings") }]
      : []),
    ...(installed && savesOn(config.os)
      ? [{ id: "saves", label: t({ message: "Saves", comment: "Tab of an installed app's page: its save backups" }), icon: <Archive />, run: () => setSub("saves") }]
      : []),
    ...(mods
      ? [{ id: "mods", label: t`Mods`, icon: <Puzzle />, run: () => setSub("mods") }]
      : []),
    { id: "options", label: t`Options`, icon: <MoreHorizontal />, run: () => setSub("options") },
  ];
  const percent = app.progress !== null ? Math.round(app.progress * 100) : null;
  const at = Math.min(index, buttons.length - 1);
  atRef.current = at;
  const button = buttons[at];
  const currentButton = () => buttons[Math.min(atRef.current, buttons.length - 1)];
  const packGames = resolvedPack.games.length > 1 ? resolvedPack.games : [];
  const hasPackZone = installed && packGames.length > 1;
  const packAt = packGames.length ? Math.min(packIndex, packGames.length - 1) : 0;
  packRef.current = packAt;
  useEffect(() => {
    if (!hasPackZone && zone === "pack") setZone("actions");
  }, [hasPackZone, zone]);
  useEffect(() => {
    if (zone === "pack") packGridRef.current?.querySelector<HTMLElement>("[data-pack-focused='true']")?.scrollIntoView({ block: "nearest" });
  }, [zone, packAt]);

  const goBack = () => {
    if (stack.length > 1) {
      setStack((s) => s.slice(0, -1));
      setIndex(0);
      setZone("actions");
      setNotice(null);
      return;
    }
    onClose();
  };

  useEffect(() => {
    if (sub || detailsTab !== "overview") return;
    const onFast = (e: Event) => {
      const dir = (e as CustomEvent<number>).detail > 0 ? 1 : -1;
      bodyRef.current?.scrollBy({ top: dir * 260, behavior: "smooth" });
    };
    const onTop = () => {
      setZone("actions");
      bodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    };
    window.addEventListener("quiver-tv-fast-scroll", onFast);
    window.addEventListener("quiver-tv-top", onTop);
    return () => {
      window.removeEventListener("quiver-tv-fast-scroll", onFast);
      window.removeEventListener("quiver-tv-top", onTop);
    };
  }, [sub, detailsTab]);

  useInputHandler(
    {
      onAction(action) {
        if (action === "tabPrev") return stepDetailsTab(-1);
        if (action === "tabNext") return stepDetailsTab(1);
        if (tabsFocusedRef.current && detailTabs.length > 1) {
          if (action === "left") stepDetailsTab(-1);
          else if (action === "right") stepDetailsTab(1);
          else if (action === "down" || action === "accept") setTabsFocused(false);
          else if (action === "secondary") setSub("options");
          else if (action === "menu") onMenu?.();
          else if (action === "back" || action === "details") goBack();
          return;
        }
        if (zone === "pack" && hasPackZone) {
          const gridEl = packGridRef.current?.querySelector<HTMLElement>("[class*='grid-cols']");
          const cols = gridEl ? Math.max(1, getComputedStyle(gridEl).gridTemplateColumns.trim().split(/\s+/).filter(Boolean).length) : 1;
          if (action === "left") setPackIndex(Math.max(0, packRef.current - 1));
          else if (action === "right") setPackIndex(Math.min(packGames.length - 1, packRef.current + 1));
          else if (action === "up") {
            if (packRef.current - cols >= 0) {
              setPackIndex(packRef.current - cols);
            } else {
              setZone("actions");
              bodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
            }
          } else if (action === "down") {
            if (packRef.current + cols < packGames.length) {
              setPackIndex(packRef.current + cols);
            } else if (Math.floor(packRef.current / cols) < Math.floor((packGames.length - 1) / cols)) {
              setPackIndex(packGames.length - 1);
            } else {
              bodyRef.current?.scrollBy({ top: 140, behavior: "smooth" });
            }
          } else if (action === "accept") {
            const g = packGames[Math.min(packRef.current, packGames.length - 1)];
            if (g) void playPack(app.id, undefined, undefined, undefined, undefined, { portGameId: g.portGameId, gameId: g.gameId });
          } else if (action === "secondary") setSub("options");
          else if (action === "menu") onMenu?.();
          else if (action === "back") setZone("actions");
          else if (action === "details") goBack();
          return;
        }
        if (action === "left") setIndex(Math.max(0, atRef.current - 1));
        else if (action === "right") setIndex(Math.min(buttons.length - 1, atRef.current + 1));
        else if (action === "down") {
          if (hasPackZone) {
            setZone("pack");
            packGridRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
          } else {
            bodyRef.current?.scrollBy({ top: 160, behavior: "smooth" });
          }
        } else if (action === "up") {
          if ((bodyRef.current?.scrollTop ?? 0) <= 8 && detailTabs.length > 1) setTabsFocused(true);
          else bodyRef.current?.scrollBy({ top: -160, behavior: "smooth" });
        } else if (action === "accept") currentButton()?.run();
        else if (action === "secondary") setSub("options");
        else if (action === "menu") onMenu?.();
        else if (action === "back" || action === "details") goBack();
      },
      hints: (): ButtonHint[] => {
        if (tabsFocused && detailTabs.length > 1) {
          return [
            { action: "right", label: t`Section` },
            { action: "accept", label: t({ message: "Open", comment: "Controller hint in TV mode's settings: opens or does the focused item" }) },
            { action: "secondary", label: t`Options` },
            { action: "back", label: back() },
          ];
        }
        if (zone === "pack" && hasPackZone) {
          const g = packGames[packAt];
          return [
            ...(g ? [{ action: "accept" as const, label: t`Play ${g.title}` }] : []),
            { action: "secondary", label: t`Options` },
            { action: "back", label: back() },
          ];
        }
        return [
          ...(button ? [{ action: "accept" as const, label: button.label }] : []),
          ...(button?.id !== "options" ? [{ action: "secondary" as const, label: t`Options` }] : []),
          { action: "back", label: back() },
        ];
      },
    },
    LAYER.overlay,
    !sub && (detailsTab === "overview" || tabsFocused),
  );

  const hero = app.art.hero ?? app.art.capsule;
  const developer = app.entry.developer?.name;
  const rawGame = app.entry.games.length === 1 ? app.entry.games[0].title : app.gameTitle;
  const basedOn = rawGame && rawGame !== app.title ? rawGame : undefined;
  const showIdentityTitle = Boolean(app.art.logo && !logoFallback);
  const hasIdentity = showIdentityTitle || Boolean(developer) || Boolean(basedOn);
  return (
    <section
      ref={bodyRef}
      className={`tv-overlay tv-details fixed inset-0 z-10 flex flex-col overflow-x-hidden overflow-y-auto ${detailsTab === "overview" ? "bg-[#070a10ee]" : "bg-[#070a10fa]"} scroll-pb-[calc(var(--u)*96)] backdrop-blur-[min(calc(var(--u)*10),20px)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden animate-[tv-fade_180ms_ease]`}
      role="dialog"
      aria-label={app.title}
    >
      {hero && detailsTab === "overview" && (
        <SourcedImage
          key={hero}
          className="tv-details-hero h-[52vh] w-full shrink-0 object-cover [mask-image:linear-gradient(180deg,#000_35%,rgba(0,0,0,0.45)_72%,transparent_100%)] [-webkit-mask-image:linear-gradient(180deg,#000_35%,rgba(0,0,0,0.45)_72%,transparent_100%)]"
          sources={heroSources(hero)}
          alt=""
          priority
          onFail={() => {}}
        />
      )}
      <div
        className={`tv-details-body relative z-1 ${
          detailsTab === "overview"
            ? `${hero ? "-mt-[calc(var(--u)*110)]" : "pt-12"} flex shrink-0 flex-col gap-3.5 px-[clamp(24px,5vw,64px)] pb-[max(80px,calc(var(--u)*104))] [&>*]:shrink-0`
            : "flex min-h-0 flex-1 flex-col gap-3.5 px-[clamp(24px,5vw,64px)] pt-8 pb-[max(72px,calc(var(--u)*84))]"
        } animate-[tv-rise_260ms_var(--tv-ease)]`}
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 flex-1">
            {detailsTab === "overview" ? (
              <GameLogo app={app} className="large" onFallback={setLogoFallback} />
            ) : (
              <h2 className="m-0 truncate text-[calc(var(--u)*26)] font-extrabold text-strong">{app.title}</h2>
            )}
          </div>
          {detailTabs.length > 1 && (
            <div className="tv-details-tabs flex flex-none items-center gap-1.5" role="tablist" aria-label={t`Game details sections`}>
              <Glyph action="tabPrev" size={20} />
              {detailTabs.map((tb) => {
                const isCur = tb.id === detailsTab;
                return (
                  <button
                    key={tb.id}
                    type="button"
                    role="tab"
                    aria-selected={isCur}
                    className={`rounded-full border px-3.5 py-1.5 font-[inherit] text-[calc(var(--u)*13)] font-bold transition-all [.tv-root.tv-pointer_&]:cursor-pointer ${
                      isCur
                        ? "border-transparent bg-white text-[#0b1018] shadow-[0_0_calc(var(--u)*14)_var(--tv-glow)]"
                        : "border-white/14 bg-[#0b1018b3] text-text-2 hover:bg-white/14 hover:text-white"
                    }${isCur && tabsFocused ? " scale-105 ring-2 ring-accent ring-offset-2 ring-offset-[#070a10]" : ""}`}
                    onClick={() => (setTabsFocused(false), setDetailsTab(tb.id))}
                  >
                    {tb.label}
                  </button>
                );
              })}
              <Glyph action="tabNext" size={20} />
            </div>
          )}
        </div>
        {detailsTab === "readme" ? (
          <TvDetailsReadme
            entry={app.entry}
            active={!sub && !tabsFocused && detailsTab === "readme"}
            onTabStep={stepDetailsTab}
            onTopUp={() => setTabsFocused(true)}
            onOptions={() => setSub("options")}
            onMenu={onMenu}
            onBack={goBack}
          />
        ) : detailsTab === "feedback" ? (
          <TvDetailsFeedback
            entry={app.entry}
            active={!sub && !tabsFocused && detailsTab === "feedback"}
            onTabStep={stepDetailsTab}
            onTopUp={() => setTabsFocused(true)}
            onOptions={() => setSub("options")}
            onMenu={onMenu}
            onBack={goBack}
          />
        ) : (
          <>
            {hasIdentity && (
              <p className="tv-details-identity -mt-1 m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-[calc(var(--u)*15)] leading-snug text-text-2 [text-shadow:0_1px_6px_#000e]">
                {showIdentityTitle && <strong className="font-bold text-strong">{app.title}</strong>}
                {showIdentityTitle && (developer || basedOn) && (
                  <span className="text-muted" aria-hidden="true">
                    ·
                  </span>
                )}
                {developer && <span>{t`By ${developer}`}</span>}
                {developer && basedOn && (
                  <span className="text-muted" aria-hidden="true">
                    ·
                  </span>
                )}
                {basedOn && <span>{t`Based on ${basedOn}`}</span>}
              </p>
            )}
            <GameChips app={app} consoleName={consoleName} hideGameTitle />
            <div className="tv-details-actions mt-1.5 flex flex-wrap items-center gap-2.5" role="toolbar">
              {buttons.map((b, i) => (
                <button
                  key={b.id}
                  type="button"
                  className={tvDetailsButtonClass(!tabsFocused && zone === "actions" && i === at, b.id === "play" || b.id === "get", false)}
                  onMouseMove={() => {
                    setTabsFocused(false);
                    setZone("actions");
                    setIndex(i);
                  }}
                  onClick={b.run}
                >
                  {b.icon}
                  {b.label}
                </button>
              ))}
              {isBusy(app) && (
                <span className="tv-details-busy text-sm font-bold text-accent">
                  {app.state === "queued" ? t`Waiting to download…` : percent !== null ? t`Downloading ${percent}%` : t`Downloading…`}
                </span>
              )}
            </div>
            {features.length > 0 && (
              <div className="tv-details-features flex flex-wrap gap-2">
                {features.map((f) => (
                  <span
                    key={f.tag}
                    className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-[calc(var(--u)*12)] font-semibold text-text-2"
                  >
                    {f.label}
                  </span>
                ))}
              </div>
            )}
            {notice && <p className="tv-details-hint m-0 text-[calc(var(--u)*13)] text-accent">{notice}</p>}
            <dl className="tv-details-facts mt-1 mb-0 flex flex-wrap gap-7 [&_dd]:m-0 [&_dd]:text-base [&_dd]:font-bold [&_dt]:text-xs [&_dt]:font-bold [&_dt]:tracking-[0.05em] [&_dt]:text-muted [&_dt]:uppercase [&>div]:flex [&>div]:flex-col [&>div]:gap-[calc(var(--u)*2)]">
              {feedbackShare !== undefined && !removed && (
                <div>
                  <dt>
                    <Trans>Player feedback</Trans>
                  </dt>
                  <dd className={feedbackShare >= 80 ? "text-green" : feedbackShare >= 50 ? "text-[#fde68a]" : "text-danger"}>
                    {t`${feedbackShare}% runs well`}
                  </dd>
                </div>
              )}
              {app.installedVersion && (
                <div>
                  <dt>{t({ message: "Installed", context: "release", comment: "The version installed, then a version" })}</dt>
                  <dd>{versionLabel(app.installedVersion)}</dd>
                </div>
              )}
              {app.latestVersion && (
                <div>
                  <dt>{t({ message: "Latest", comment: "The newest version, then a version" })}</dt>
                  <dd>{versionLabel(app.latestVersion)}</dd>
                </div>
              )}
              {install?.updates === "pinned" && (
                <div>
                  <dt>{t({ message: "Updates", comment: "How an installed app gets new releases" })}</dt>
                  <dd className="text-accent">{t`Paused (pinned)`}</dd>
                </div>
              )}
              {app.lastPlayed && (
                <div>
                  <dt>
                    <Trans>Last played</Trans>
                  </dt>
                  <dd>{playedWhen(app.lastPlayed)}</dd>
                </div>
              )}
              {app.playTime !== undefined && (
                <div>
                  <dt>
                    <Trans>Play time</Trans>
                  </dt>
                  <dd>{playTimeLabel(app.playTime)}</dd>
                </div>
              )}
            </dl>
            <p className="tv-description m-0 max-w-[calc(var(--u)*760)] text-[calc(var(--u)*15)] leading-[1.55] text-text-2">{app.entry.description}</p>
            {resolvedPack.games.length > 1 && (
              <div ref={packGridRef}>
                <IncludedGamesGrid
                  className="max-w-[calc(var(--u)*960)]"
                  games={resolvedPack.games.map((g, i) => {
                    const isPackFocused = zone === "pack" && i === packAt;
                    return {
                      key: g.gameId,
                      title: g.title,
                      art: g.art,
                      consoleLabel: g.console ? (consoleNames[g.console] ?? g.console.toUpperCase()) : undefined,
                      actions: installed ? (
                        <button
                          type="button"
                          data-pack-focused={isPackFocused ? "true" : undefined}
                          className={`inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-all ${
                            isPackFocused
                              ? "scale-105 bg-white text-[#0b1018] shadow-[0_0_calc(var(--u)*18)_var(--tv-glow)]"
                              : "bg-accent text-on-accent hover:bg-accent-hover"
                          }`}
                          onMouseMove={() => {
                            setZone("pack");
                            setPackIndex(i);
                          }}
                          onClick={() => void playPack(app.id, undefined, undefined, undefined, undefined, { portGameId: g.portGameId, gameId: g.gameId })}
                        >
                          <Play size={12} fill="currentColor" aria-hidden="true" />
                          <span>{t`Play`}</span>
                        </button>
                      ) : undefined,
                    };
                  })}
                />
              </div>
            )}
            {app.error && <p className={TV_ERROR}>{app.error}</p>}
          </>
        )}
      </div>
      {sub === "options" && (
        <AppOptionsDrawer
          app={app}
          consoleName={consoleName}
          hasPortSettings={Boolean(portSettings.view)}
          hasWaysToPlay={Boolean(game)}
          waysCount={waysCount}
          hasEasySetup={hasEasySetup}
          easySetupNeeded={missingEasy.length > 0}
          hasEditions={Boolean(editionLead)}
          onClose={() => setSub(null)}
          onCloseDetails={goBack}
          onNotice={setNotice}
          onOpenEasySetup={openEasySetup}
          onOpenEdition={
            editionLead
              ? () => setUpCopy({ id: app.id, leadPortGameId: editionLead.id, editions: editionLead.editions })
              : undefined
          }
          onOpenWays={() => setSub("ways")}
          onOpenVersion={() => setSub("version")}
          onOpenConsole={() => setSub("console")}
          onOpenPortSettings={() => setSub("port-settings")}
          onOpenLaunchOptions={() => setSub("launch-options")}
          onOpenSaves={() => setSub("saves")}
          onOpenMods={() => setSub("mods")}
        />
      )}
      {sub === "ways" && game && (
        <TvWaysToPlay
          game={game}
          currentId={app.id}
          onSelect={(entry) => {
            setStack((s) => [...s, bridge.view(entry)]);
            setSub(null);
            setIndex(0);
            setNotice(null);
          }}
          onClose={() => setSub(null)}
        />
      )}
      {sub === "version" && <VersionPicker app={app} onClose={() => setSub(null)} />}
      {sub === "console" && <ConsolePicker app={app} onClose={() => setSub(null)} />}
      {sub === "port-settings" && <TvPortSettings app={app} state={portSettings} onClose={() => setSub(null)} />}
      {sub === "launch-options" && <TvLaunchOptions app={app} onClose={() => setSub(null)} onNotice={setNotice} />}
      {sub === "saves" && <TvSaves app={app} onClose={() => setSub(null)} />}
      {sub === "mods" && mods && install && (
        <TvMods app={app} folder={install.folder} dir={install.dir} mods={mods} onClose={() => setSub(null)} />
      )}
    </section>
  );
}
