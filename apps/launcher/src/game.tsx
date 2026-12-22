/**
 * Original games, as on quiverlauncher.com: the games a search matches, shown
 * above the apps, and a game's page comparing every app that plays it.
 */
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, Compass, Library } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { BasedOn, Entry, Game, GameDetail, GameMatch, Genre } from "@quiverlauncher/api";
import { Artwork, EntryCard, ScrollingText, SourcedImage, cardSources } from "@quiverlauncher/ui";
import { GameCredits, GameFacts, GameRatingBadge, formatGameReleaseDate } from "@quiverlauncher/ui/game";
import { launcherHero } from "./discover";
import { useBrowseCards } from "./library-view";
import { native } from "./native";
import { useLauncher } from "./store";
import { byPlayerFeedback } from "./catalog";
import { answer, appKey, keptAnswer } from "./app-memory";

/** How a version reads, as on the website: "PlayStation version", "PlayStation · Director's Cut". */
export function gameVersionLabel(version: BasedOn, consoleNames: Record<string, string>) {
  const console = version.console && (consoleNames[version.console] ?? version.console.toUpperCase());
  if (console && version.edition) return `${console} · ${version.edition}`;
  return version.edition ?? t({ message: `${console} version`, comment: "A version of a game, by the console it came out on: PlayStation version" });
}

const versionKey = (version?: BasedOn) => (version ? `${version.console ?? ""}|${version.edition?.toLowerCase() ?? ""}` : "");

/**
 * Apps by the version of the game they're based on, in the order given, with
 * apps of no known version last; one group when fewer than two are known.
 */
export function byVersion(entries: Entry[]) {
  const groups = new Map<string, { version?: BasedOn; entries: Entry[] }>();
  for (const entry of entries) {
    const key = versionKey(entry.basedOn);
    const group = groups.get(key) ?? { version: entry.basedOn, entries: [] };
    group.entries.push(entry);
    groups.set(key, group);
  }
  const known = [...groups.values()].filter((g) => g.version);
  if (known.length < 2) return [{ version: undefined, entries }];
  return [...known, ...(groups.get("") ? [groups.get("")!] : [])];
}

/** What's known of a game before its page loads, to show its title meanwhile. */
export type GameLink = { slug: string; title?: string };

export function GamesSection({ games, onOpen }: { games: GameMatch[]; onOpen: (game: GameLink) => void }) {
  return (
    <section className="search-games mb-[22px] border-b border-line pb-[22px]" aria-label={t`Matching games`}>
      <h2 className="catalog-section-label m-0 mb-2.5 text-[13px] font-semibold uppercase tracking-[1px] text-muted">
        <Trans>Games</Trans>
      </h2>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-2.5 p-0">
        {games.map((g) => {
          const { matched, apps } = g;
          return (
            <li key={g.slug}>
              <button
                type="button"
                data-game={g.slug}
                className="flex w-full items-center gap-3 rounded-xl border border-line bg-panel px-3 py-2.5 text-left transition-colors hover:border-accent focus-visible:border-accent"
                onClick={() => onOpen(g)}
              >
                <Artwork
                  src={g.art}
                  sources={g.art ? cardSources(g.art, "96px") : undefined}
                  name={g.title}
                  className="search-game-art cover-photo h-14 w-10 shrink-0 rounded bg-field [&_svg]:h-[22px] [&_svg]:w-[22px]"
                />
                <span className="grid min-w-0 flex-1 gap-[3px]">
                  {/* Versions of one game differ only at the end of a long title: it scrolls while hovered, as a card's does. */}
                  <strong className="truncate text-sm font-semibold text-strong">
                    <ScrollingText text={g.title} />
                  </strong>
                  {matched && (
                    <small className="search-game-aka truncate text-xs text-muted">
                      <ScrollingText text={t`Also known as ${matched}`} />
                    </small>
                  )}
                  <small className="text-xs text-link">{plural(apps, { one: "# way to play", other: "# ways to play" })} →</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** "Called Mother in Japan", "Called Mega Man in the US": where a name is used. */
const inRegion = (title: string, region: string) => (/^(US|UK)\b/.test(region) ? t`Called ${title} in the ${region}` : t`Called ${title} in ${region}`);

/** Under a game's title, as on the website: when it came out, where it's called that, and its other names. */
function GameNames({ game }: { game: Game }) {
  const released =
    game.releaseDate !== undefined
      ? formatGameReleaseDate(game.releaseDate)
      : game.year !== undefined
        ? String(game.year)
        : undefined;
  const others = game.alternateTitles?.join(" · ");
  const parts = [
    released && <span key="released">{released}</span>,
    game.titleRegion && <span key="region">{inRegion(game.title, game.titleRegion)}</span>,
    !!game.alternateTitles?.length && (
      <span key="others">
        <Trans>
          Also known as <strong className="font-semibold text-strong">{others}</strong>
        </Trans>
      </span>
    ),
  ].filter(Boolean);
  if (!parts.length) return null;
  return <p className="game-akas mt-1 mb-2.5 max-w-[720px] text-[13px] text-muted">{parts.flatMap((part, i) => (i ? [" · ", part] : [part]))}</p>;
}

// The last answer for each game, so going back to one shows it at once.
const seen = new Map<string, GameDetail | null>();

/** A game's page: the original game, and the apps that play it, best first. */
export function GamePage({
  game: link,
  back,
  toLibrary,
  toDiscover,
  onBack,
  onOpenApp,
  onGenreClick,
  action,
}: {
  game: GameLink;
  back: string;
  toLibrary?: boolean;
  toDiscover?: boolean;
  onBack: () => void;
  onOpenApp: (entry: Entry) => void;
  onGenreClick?: (genre: Genre) => void;
  action: (entry: Entry) => ReactNode;
}) {
  const { client, library, consoleNames, remember, withShownTags } = useLauncher();
  const looks = useBrowseCards();
  // One asked ahead (app-memory.ts's prefetchGame) draws the page whole at once.
  const [data, setData] = useState<GameDetail | null | undefined>(() => seen.get(link.slug) ?? keptAnswer<GameDetail | null>(appKey.game(link.slug)));
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    let live = true;
    setFailed(false);
    // Asked again on a retry, not the answer that failed.
    (round ? client.game(link.slug) : answer(appKey.game(link.slug), () => client.game(link.slug))).then(
      (d) => {
        if (!live) return;
        seen.set(link.slug, d);
        setData(d);
        if (d) remember(d.entries);
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [client, link.slug, round]); // eslint-disable-line react-hooks/exhaustive-deps

  const renderBackLink = (overArt: boolean) => (
    <div
      className={`app-path flex flex-wrap items-center gap-x-2.5 gap-y-1.5 self-start ${
        overArt
          ? "rounded-xl border border-white/15 bg-[rgb(12_17_25/0.62)] px-2.5 py-1 text-white shadow-[0_4px_16px_rgb(0_0_0/0.28)] backdrop-blur-md"
          : ""
      }`}
    >
      <button
        type="button"
        className={`back-link inline-flex items-center gap-1.5 self-start bg-transparent py-0.5 text-[11px] font-semibold tracking-[1.5px] uppercase transition-[color,opacity] duration-150 motion-reduce:transition-none hover:opacity-100 focus-visible:opacity-100 [&>.lucide-arrow-left]:transition-[translate] [&>.lucide-arrow-left]:duration-300 [&>.lucide-arrow-left]:ease-[cubic-bezier(0.22,1,0.36,1)] hover:[&>.lucide-arrow-left]:-translate-x-1 focus-visible:[&>.lucide-arrow-left]:-translate-x-1 motion-reduce:[&>.lucide-arrow-left]:transition-none ${
          overArt ? "text-white/92 opacity-90 hover:text-white focus-visible:text-white" : "text-text-2 opacity-75 hover:text-strong focus-visible:text-strong"
        }`}
        onClick={onBack}
      >
        <ArrowLeft size={14} />
        {toLibrary && <Library size={14} aria-hidden="true" />}
        {toDiscover && <Compass size={14} aria-hidden="true" />}
        {back}
      </button>
    </div>
  );
  if (data === null)
    return (
      <section className="app-page game-page min-w-0" aria-label={t`Game not found`}>
        <div className="backdrop-inner relative mx-auto w-[min(100%,max(1200px,82%),1600px)] px-[var(--gutter)] pb-[22px] pt-[18px]">{renderBackLink(false)}</div>
        <div className="empty flex flex-col items-center gap-3 px-5 py-20 text-center text-muted">
          <h2 className="m-0 text-xl font-semibold text-strong">
            <Trans>Game not found</Trans>
          </h2>
          <button
            className="primary inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
            onClick={onBack}
          >
            <Trans>Return to catalog</Trans>
          </button>
        </div>
      </section>
    );
  const game = data?.game;
  const title = game?.title ?? link.title ?? "";
  const backdrop = game?.libraryArt?.hero || game?.libraryArt?.header;
  const boxArt = game?.libraryArt?.capsule;
  const cover = boxArt ?? game?.artwork;
  const systems = [...new Set(game?.originalSystems ?? [])];
  const entries = data ? [...data.entries].sort(byPlayerFeedback) : [];
  const groups = byVersion(entries);
  const inLibrary = new Set(library.map((i) => i.id));
  const backLink = renderBackLink(Boolean(backdrop));
  return (
    <section className="app-page game-page min-w-0" aria-label={title || t`Game`} aria-busy={data === undefined} data-game={link.slug}>
      {/* Two-zone split hero matching quiverlauncher.com & AppPage: unobstructed art band fading into solid bg-bg identity stage */}
      <div className="app-hero-split @container/hero relative z-[2] isolate border-b border-line bg-bg">
        {backdrop && (
          <div className="app-hero-art pointer-events-none absolute inset-x-0 top-0 z-[-1] h-[clamp(150px,22cqw,280px)] overflow-hidden" aria-hidden="true">
            <SourcedImage
              key={backdrop}
              className="backdrop-art size-full animate-[app-cover-in_0.16s_ease_backwards] object-cover object-[center_26%] opacity-100 saturate-[1.06] contrast-[1.02] motion-reduce:animate-none"
              sources={launcherHero(backdrop)}
              alt=""
              priority
              onFail={() => {}}
            />
            <div
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgb(0_0_0/0.16)_0%,transparent_22%,transparent_46%,color-mix(in_srgb,var(--bg)_82%,transparent)_78%,var(--bg)_100%)]"
              aria-hidden="true"
            />
          </div>
        )}
        <div className="px-[var(--gutter)]">
          <div className={`backdrop-inner relative mx-auto flex w-[min(100%,max(1200px,82%),1600px)] flex-col ${backdrop ? "pt-4 pb-6" : "gap-4 pt-4 pb-6"}`}>
            {backLink}
            {backdrop && <div className="h-[clamp(80px,12cqw,156px)] max-[600px]:h-[84px]" aria-hidden="true" />}
            <div className="app-hero flex flex-col items-start gap-4 @min-[640px]/hero:flex-row @min-[640px]/hero:items-start @min-[640px]/hero:gap-6">
              {game && (
                <Artwork
                  key={cover}
                  src={cover}
                  sources={cover ? cardSources(cover, boxArt ? "240px" : "96px") : undefined}
                  name={title}
                  className={
                    boxArt
                      ? "cover-photo box-art aspect-[2/3] w-[96px] shrink-0 overflow-hidden rounded-xl border border-line-strong/90 bg-panel p-0 shadow-[0_14px_36px_rgb(0_0_0/0.42)] @min-[640px]/hero:w-[128px] @min-[1040px]/hero:w-[144px] [&>img]:size-full [&>img]:object-cover"
                      : "size-[72px] shrink-0 rounded-2xl border border-line-strong bg-panel p-2.5 shadow-[0_10px_28px_rgb(0_0_0/0.24)] @min-[640px]/hero:size-[88px]"
                  }
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="eyebrow inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[1.3px] text-accent uppercase">
                    <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
                    <Trans>THE ORIGINAL GAME</Trans>
                  </div>
                  {game && (
                    <GameRatingBadge
                      rating={game.igdbRating}
                      ratingCount={game.igdbRatingCount}
                      igdbUrl={game.igdbUrl}
                      onOpenUrl={(url) => void native.openUrl(url)}
                    />
                  )}
                </div>
                <h1 className="m-0 mt-1.5 text-[26px] leading-[1.12] font-bold tracking-tight text-strong @min-[640px]/hero:text-[32px] @min-[1040px]/hero:text-[36px]">{title}</h1>
                {game && <GameNames game={game} />}
                {game?.description.trim() && (
                  <p
                    className={`app-tagline game-description mt-0.5 mb-2.5 max-w-[720px] text-sm leading-relaxed whitespace-pre-line text-text-2 transition-colors hover:text-strong ${expanded ? "expanded block cursor-default line-clamp-none" : "line-clamp-3 cursor-pointer"}`}
                    title={expanded ? undefined : t`Show the full description`}
                    onClick={() => setExpanded((open) => !open)}
                  >
                    {game.description}
                  </p>
                )}
                {(systems.length > 0 || Boolean(game?.developers?.length || game?.publishers?.length)) && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                    {systems.length > 0 && (
                      <div className="detail-tags flex flex-wrap gap-1.5">
                        {systems.map((id) => (
                          <span key={id} className="inline-block rounded bg-field px-2 py-[3px] text-[11px] font-medium text-text-2">
                            {consoleNames[id] ?? id.toUpperCase()}
                          </span>
                        ))}
                      </div>
                    )}
                    {game && <GameCredits developers={game.developers} publishers={game.publishers} />}
                  </div>
                )}
                {game && <GameFacts genres={game.genres} themes={game.themes} gameModes={game.gameModes} onGenreClick={onGenreClick} />}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="game-body mx-auto w-[min(100%,max(1200px,82%),1600px)] px-[var(--gutter)] pt-7 pb-8">
        {data === undefined ? (
          failed ? (
            <div className="empty flex flex-col items-center gap-3 px-5 py-20 text-center text-muted">
              <p className="m-0 text-sm text-muted">
                <Trans>Couldn't reach quiverlauncher.com. Check your connection and try again.</Trans>
              </p>
              <button
                className="primary inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
                onClick={() => setRound((r) => r + 1)}
              >
                <Trans>Try again</Trans>
              </button>
            </div>
          ) : (
            <div className="more flex justify-center p-6" role="status" aria-label={t`Loading the game`}>
              <span className="spinner" />
            </div>
          )
        ) : (
          <>
            <div className="section-top mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
              <h2 className="m-0 flex items-center gap-3 text-[22px] font-semibold text-strong">
                <Trans>Ways to play</Trans>{" "}
                <span className="tab-count rounded-full bg-field px-[7px] py-[1px] text-[11px] font-normal text-text-3">{entries.length}</span>
              </h2>
              <span className="muted text-xs text-muted">{entries.length > 1 ? t`Best first, by player feedback` : t`Community ports and recreations`}</span>
            </div>
            {entries.length === 0 ? (
              <p className="empty flex flex-col items-center gap-3 px-5 py-20 text-center text-muted">
                <Trans>No apps play this game yet.</Trans>
              </p>
            ) : (
              groups.map((group, idx) => (
                // Apps based on different versions (PlayStation, N64) are grouped by version.
                <section
                  key={versionKey(group.version)}
                  className={`game-version${idx > 0 ? " mt-7" : ""}`}
                  aria-label={group.version && gameVersionLabel(group.version, consoleNames)}
                >
                  {groups.length > 1 && (
                    <h3 className="game-version-heading m-0 mb-3 flex items-center gap-2 text-base font-semibold text-strong">
                      {group.version ? gameVersionLabel(group.version, consoleNames) : t`Other ways to play`}
                      <span className="tab-count rounded-full bg-field px-[7px] py-[1px] text-[11px] font-normal text-text-3">{group.entries.length}</span>
                    </h3>
                  )}
                  <div className={looks.grid}>
                    {group.entries.map((entry) => (
                      <EntryCard
                        key={entry.id}
                        entry={withShownTags(entry)}
                        {...looks.card(entry)}
                        consoleNames={consoleNames}
                        onOpen={() => onOpenApp(entry)}
                        badge={inLibrary.has(entry.id) ? t`In library` : undefined}
                        action={action(entry)}
                      />
                    ))}
                  </div>
                </section>
              ))
            )}
          </>
        )}
      </div>
    </section>
  );
}
