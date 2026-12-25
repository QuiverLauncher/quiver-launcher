/**
 * Shared Game presentation primitives (IGDB rating badge, developer/publisher credits,
 * genre & play-mode chips, UTC release-date formatting, catalog view toggle, and
 * Game catalog cards) shared between Quiver Launcher and quiverlauncher.com.
 */
import { useState, type ReactNode } from "react";
import { Gamepad2, Package } from "lucide-react";
import { msg, plural, t } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { i18n } from "@quiverlauncher/i18n";
import { canonicalGenre, canonicalGenres, type GameCatalogItem, type Genre } from "@quiverlauncher/api";
import {
  Artwork,
  EasySetupChip,
  OS_ICONS,
  PlatformIcons,
  ScrollingText,
  blurSource,
  boxOf,
  coverOf,
  type CardLook,
  type ImageSource,
} from "./index";

/** Formats a UTC release timestamp (ms) without local timezone day-shift. */
export function formatGameReleaseDate(ms: number) {
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(ms));
}

/** Inline IGDB rating and attribution pill shown in the game hero eyebrow row. */
export function GameRatingBadge({
  rating,
  ratingCount,
  igdbUrl,
  onOpenUrl,
}: {
  rating?: number;
  ratingCount?: number;
  igdbUrl?: string;
  /** Launcher callback for opening external links via native shell; when omitted, renders a normal `<a>`. */
  onOpenUrl?: (url: string) => void;
}) {
  if (rating === undefined && !igdbUrl) return null;
  const clamped = rating !== undefined ? Math.min(100, Math.max(0, Math.round(rating))) : undefined;
  const title =
    clamped !== undefined && ratingCount !== undefined
      ? plural(ratingCount, {
          one: "Based on # IGDB rating",
          other: "Based on # IGDB ratings",
        })
      : undefined;
  const content = (
    <>
      {clamped !== undefined && (
        <span className="font-semibold text-strong tabular-nums">
          {clamped}
          <span className="font-normal text-muted">/100</span>
        </span>
      )}
      {clamped !== undefined && igdbUrl && (
        <span className="text-muted" aria-hidden="true">
          ·
        </span>
      )}
      {igdbUrl && <span className="text-accent">{t`IGDB`} ↗</span>}
      {clamped !== undefined && !igdbUrl && <span className="text-muted">{t`IGDB`}</span>}
    </>
  );
  const cls =
    "inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-2.5 py-0.5 text-[11px] no-underline transition-colors";
  if (igdbUrl && onOpenUrl) {
    return (
      <button type="button" className={`${cls} cursor-pointer hover:border-line-strong`} title={title} onClick={() => onOpenUrl(igdbUrl)}>
        {content}
      </button>
    );
  }
  return igdbUrl ? (
    <a className={`${cls} hover:border-line-strong`} href={igdbUrl} target="_blank" rel="noreferrer" title={title}>
      {content}
    </a>
  ) : (
    <span className={cls} title={title}>
      {content}
    </span>
  );
}

/** Inline Developer / Publisher credits shown beside console chips. */
export function GameCredits({ developers, publishers }: { developers?: string[]; publishers?: string[] }) {
  const credits = [
    developers?.length ? { key: "developer", label: t`Developer`, value: developers.join(", ") } : null,
    publishers?.length ? { key: "publisher", label: t`Publisher`, value: publishers.join(", ") } : null,
  ].filter((item): item is { key: string; label: string; value: string } => item !== null);
  if (!credits.length) return null;
  return (
    <dl className="m-0 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[13px]">
      {credits.map((item) => (
        <div key={item.key} className="inline-flex flex-wrap items-baseline gap-1.5">
          <dt className="text-[12px] text-muted">{item.label}</dt>
          <dd className="m-0 font-medium text-strong">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Localized player-facing labels for every canonical genre (shared by website and launcher). */
export const GENRE_LABELS: Record<Genre, MessageDescriptor> = {
  action: msg({ message: "Action", comment: "Game genre filter label" }),
  adventure: msg({ message: "Adventure", comment: "Game genre filter label" }),
  arcade: msg({ message: "Arcade", comment: "Game genre filter label" }),
  "card-board": msg({ message: "Card & Board", comment: "Game genre filter label" }),
  fighting: msg({ message: "Fighting", comment: "Game genre filter label" }),
  "hack-and-slash": msg({ message: "Hack & Slash", comment: "Game genre filter label" }),
  horror: msg({ message: "Horror", comment: "Game genre filter label" }),
  music: msg({ message: "Music & Rhythm", comment: "Game genre filter label" }),
  party: msg({ message: "Party", comment: "Game genre filter label" }),
  platformer: msg({ message: "Platformer", comment: "Game genre filter label" }),
  puzzle: msg({ message: "Puzzle", comment: "Game genre filter label" }),
  racing: msg({ message: "Racing", comment: "Game genre filter label" }),
  rpg: msg({ message: "RPG", comment: "Game genre filter label" }),
  sandbox: msg({ message: "Sandbox & Open World", comment: "Game genre filter label" }),
  shooter: msg({ message: "Shooter", comment: "Game genre filter label" }),
  simulator: msg({ message: "Simulator", comment: "Game genre filter label" }),
  sports: msg({ message: "Sports", comment: "Game genre filter label" }),
  stealth: msg({ message: "Stealth", comment: "Game genre filter label" }),
  strategy: msg({ message: "Strategy", comment: "Game genre filter label" }),
  survival: msg({ message: "Survival", comment: "Game genre filter label" }),
  "visual-novel": msg({ message: "Visual Novel", comment: "Game genre filter label" }),
};

/** Localized label for a canonical genre ID or raw IGDB genre/theme string. */
export function genreLabel(value: string): string {
  const canonical = canonicalGenre(value);
  return canonical ? i18n._(GENRE_LABELS[canonical]) : value;
}

const GENRE_CHIP_CLASS =
  "rounded-full border border-chip-line bg-chip-bg px-2.5 py-0.5 text-[11px] text-chip-fg";
const GENRE_CHIP_INTERACTIVE_CLASS =
  `${GENRE_CHIP_CLASS} cursor-pointer no-underline transition-colors duration-150 hover:border-accent hover:text-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`;

/** Genre and play-mode pill chips shown in the solid lower band of the game hero. */
export function GameFacts({
  genres,
  themes,
  gameModes,
  onGenreClick,
  genreHref,
}: {
  genres?: string[];
  themes?: string[];
  gameModes?: string[];
  /** Clicking a canonical genre chip navigates to Discover/Catalog filtered by that genre. */
  onGenreClick?: (genre: Genre) => void;
  /** Optional href for anchor-based navigation (supports middle-click / open-in-new-tab on the website). */
  genreHref?: (genre: Genre) => string;
}) {
  const chips = canonicalGenres(genres, themes);
  if (!chips.length && !gameModes?.length) return null;
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5" aria-label={t`Genres and play modes`}>
      {chips.map((genre) => {
        const label = i18n._(GENRE_LABELS[genre]);
        const href = genreHref?.(genre);
        if (href) {
          return (
            <a
              key={genre}
              href={href}
              className={GENRE_CHIP_INTERACTIVE_CLASS}
              onClick={
                onGenreClick
                  ? (e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                        e.preventDefault();
                        onGenreClick(genre);
                      }
                    }
                  : undefined
              }
            >
              {label}
            </a>
          );
        }
        if (onGenreClick) {
          return (
            <button key={genre} type="button" className={GENRE_CHIP_INTERACTIVE_CLASS} onClick={() => onGenreClick(genre)}>
              {label}
            </button>
          );
        }
        return (
          <span key={genre} className={GENRE_CHIP_CLASS}>
            {label}
          </span>
        );
      })}
      {gameModes?.map((mode) => (
        <span key={mode} className="rounded-full border border-line bg-field px-2.5 py-0.5 text-[11px] text-muted">
          {mode}
        </span>
      ))}
    </div>
  );
}

/** Whether Discover/Catalog lists individual apps or groups results by original game. */
export type CatalogView = "apps" | "games";

/**
 * Segmented toggle switching Discover/Catalog between individual Apps and grouped Games.
 * Shared across Quiver Launcher (`size="sm"`, 42px) and quiverlauncher.com (`size="md"`, 44px).
 */
export function CatalogViewToggle({
  value,
  onChange,
  size = "md",
  className = "",
}: {
  value: CatalogView;
  onChange: (value: CatalogView) => void;
  /** Matches the surrounding search bar height: `"sm"` (42px, launcher) or `"md"` (44px, website). */
  size?: "sm" | "md";
  className?: string;
}) {
  const height = size === "sm" ? "h-[42px]" : "h-[44px]";
  const btn =
    "group relative inline-flex h-full cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border-0 bg-transparent px-3 text-[13px] font-medium whitespace-nowrap text-muted transition-colors hover:text-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-pressed:bg-panel aria-pressed:font-semibold aria-pressed:text-strong aria-pressed:shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_45%,var(--line-strong))] aria-pressed:[&>svg]:text-accent";
  const tip =
    "pointer-events-none invisible absolute top-[calc(100%+8px)] left-0 z-30 w-max max-w-[260px] rounded-lg border border-line-strong bg-panel px-3 py-2 text-left text-xs leading-[1.4] font-normal whitespace-normal text-text-2 opacity-0 shadow-xl transition-opacity duration-150 group-hover:visible group-hover:opacity-100 group-focus-visible:visible group-focus-visible:opacity-100";
  const appsTip = t({
    message: "Browse and search individual ports, recompilations, remakes, and tools",
    comment: "Tooltip on the Apps toggle button in Discover/Catalog",
  });
  const gamesTip = t({
    message: "Browse the original games, then see all the ways to play each one",
    comment: "Tooltip on the Games toggle button in Discover/Catalog",
  });
  return (
    <div
      className={`inline-flex shrink-0 items-center gap-0.5 rounded-[8px] border border-line bg-field p-[3px] ${height}${className ? ` ${className}` : ""}`}
      role="group"
      aria-label={t({ message: "Browse and search as", comment: "Toggle between Apps and Games in the catalog" })}
    >
      <button
        type="button"
        className={btn}
        aria-pressed={value === "apps"}
        title={appsTip}
        onClick={() => onChange("apps")}
      >
        <Package size={14} className="shrink-0" aria-hidden="true" />
        <span>{t({ message: "Apps", comment: "Catalog view showing individual ports and apps" })}</span>
        <span className={tip} aria-hidden="true">
          {appsTip}
        </span>
      </button>
      <button
        type="button"
        className={btn}
        aria-pressed={value === "games"}
        title={gamesTip}
        onClick={() => onChange("games")}
      >
        <Gamepad2 size={15} className="shrink-0" aria-hidden="true" />
        <span>{t({ message: "Games", comment: "Catalog view grouping results by original game" })}</span>
        <span className={tip} aria-hidden="true">
          {gamesTip}
        </span>
      </button>
    </div>
  );
}

/** Box-art cover for a GameCatalogItem: portrait capsule, wide header over blur, or icon fallback. */
function GameBoxArt({
  game,
  sources,
  priority = false,
}: {
  game: Pick<GameCatalogItem, "title" | "libraryArt" | "artwork">;
  sources?: readonly ImageSource[];
  priority?: boolean;
}) {
  const src = boxOf(game);
  if (game.libraryArt?.capsule || !src)
    return <Artwork src={src} sources={sources} name={game.title} className={src ? "cover-photo" : ""} priority={priority} />;
  return (
    <span className="box-fallback absolute inset-0 flex">
      {game.libraryArt?.header && (
        <img
          className="box-fallback-blur absolute -inset-[12%] h-[124%] w-[124%] object-cover [filter:blur(18px)_saturate(1.2)_brightness(0.55)]"
          src={blurSource(src)}
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
        />
      )}
      <Artwork src={src} sources={sources} name={game.title} priority={priority} />
    </span>
  );
}

/**
 * What a catalog Game card shows (uniform across single-port and multi-port games):
 * box/wide cover, supported platforms, Easy setup badge, console/year eyebrow, game title,
 * genres (or matched alternate title when searching), and ways-to-play count in the footer.
 * Router-free so website wraps it in `<Link>` and launcher wraps it in `<GameCard>`'s `<button>`.
 */
export function GameCardContent({
  game,
  artwork,
  coverSources,
  badge,
  consoleName,
  heading: Title = "span",
  look = "box",
  priority = false,
}: {
  game: GameCatalogItem;
  artwork?: ReactNode;
  coverSources?: readonly ImageSource[];
  badge?: ReactNode;
  consoleName?: (id: string) => string | undefined;
  heading?: "h2" | "h3" | "h4" | "span";
  look?: CardLook;
  priority?: boolean;
}) {
  const [cut, setCut] = useState(false);
  const Body = Title === "span" ? "span" : "div";
  const os = game.supportedOS.filter((id) => Object.hasOwn(OS_ICONS, id));
  const systems = game.originalSystems.slice(0, 2).map((id) => consoleName?.(id) ?? id.toUpperCase());
  const eyebrow = [...systems, ...(game.year ? [String(game.year)] : [])].join(" · ");
  const genresLabel = canonicalGenres(game.genres)
    .slice(0, 2)
    .map((g) => i18n._(GENRE_LABELS[g]))
    .join(" · ");
  const waysLabel = plural(game.appCount, { one: "# way to play", other: "# ways to play" });
  const multiPort = game.appCount > 1;
  const subtitle = game.matched ? t`Also known as ${game.matched}` : genresLabel;
  const badgeClass = `cover-badge absolute rounded-[var(--radius-4)] bg-[var(--ql-badge-bg)] px-[7px] py-[3px] text-[length:var(--size-11)] font-semibold tracking-[0.06em] text-[var(--ql-badge-fg)] uppercase ${
    look === "box" ? "top-2 left-2" : "top-3 right-3"
  }`;

  if (look === "box") {
    return (
      <>
        <span className="card-cover flex-none" title={cut ? game.title : undefined}>
          {artwork ?? <GameBoxArt game={game} sources={coverSources} priority={priority} />}
          {badge && <span className={badgeClass}>{badge}</span>}
          {os.length > 0 && (
            <span className="cover-platforms absolute top-2 right-2 flex rounded-[var(--radius-4)] bg-[rgb(5_9_16/0.62)] px-1.5 py-1 text-[var(--ql-on-art-fg,#fff)] [&_.platform-icons]:gap-[5px] [&_.platform-icons]:text-[length:var(--size-11)] [&_.platform-icons]:text-inherit">
              <PlatformIcons os={os} />
            </span>
          )}
          {game.easySetup && (
            <span className="cover-strip absolute inset-x-0 bottom-0 flex items-center justify-between gap-1.5 px-[7px] pt-5 pb-[7px] text-[var(--ql-on-art-fg,#fff)] [background:linear-gradient(transparent,rgb(5_9_16/0.86)_62%)] [&_.ai-chip]:border-0 [&_.ai-chip]:p-0 [&_.ai-chip]:text-[length:var(--size-11)] [&_.ai-chip]:font-semibold [&_.ai-chip]:tracking-[0.06em] [&_.ai-chip]:text-inherit [&_.ai-chip]:uppercase [&_.ai-chip.easy-chip]:text-[var(--ql-easy-chip-on-art,inherit)]">
              <EasySetupChip />
            </span>
          )}
        </span>
        <Body className="card-body flex flex-1 flex-col before:order-1 before:flex-1 before:content-['']">
          {eyebrow && (
            <span className="card-kind mb-[3px] block text-[length:var(--size-11)] font-semibold tracking-[0.06em] text-[var(--ql-card-kind)] uppercase">
              <ScrollingText text={eyebrow} />
            </span>
          )}
          <Title className="card-title text-[length:var(--size-14)] tracking-[-0.01em]">
            <ScrollingText text={game.title} onCut={setCut} />
          </Title>
          {subtitle && (
            <span className="card-subtitle mt-0.5 block overflow-hidden text-[length:var(--size-12)] text-ellipsis whitespace-nowrap text-[var(--ql-card-meta)] in-[.wrap-names]:whitespace-normal in-[.wrap-names]:[overflow-wrap:anywhere]">
              <ScrollingText text={subtitle} />
            </span>
          )}
          <span
            className={`card-bottom order-2 mt-2 block overflow-hidden pt-[7px] text-[length:var(--size-12)] text-ellipsis whitespace-nowrap ${
              multiPort ? "font-medium text-link" : "text-[var(--ql-card-meta)]"
            }`}
          >
            <ScrollingText text={waysLabel} />
          </span>
        </Body>
      </>
    );
  }

  const wide = Boolean(game.libraryArt?.header || game.libraryArt?.capsule);
  return (
    <>
      <span className="card-cover flex-none" title={cut ? game.title : undefined}>
        {artwork ?? <Artwork src={coverOf(game)} sources={coverSources} name={game.title} className={wide ? "cover-photo" : ""} priority={priority} />}
        {badge && <span className={badgeClass}>{badge}</span>}
      </span>
      <Body className="card-body flex flex-1 flex-col before:order-1 before:flex-1 before:content-['']">
        <span className="card-tags [&>.ai-chip]:box-border [&>.ai-chip]:inline-flex [&>.ai-chip]:min-h-4 [&>.ai-chip]:items-center [&>.platform-icons]:box-border [&>.platform-icons]:min-h-4">
          {eyebrow && (
            <span className="card-kind">
              <ScrollingText text={eyebrow} />
            </span>
          )}
          {game.easySetup && <EasySetupChip />}
          {os.length > 0 && <PlatformIcons os={os} />}
        </span>
        <Title className="card-title">
          <ScrollingText text={game.title} onCut={setCut} />
        </Title>
        {subtitle && (
          <span className="card-subtitle mt-1 block overflow-hidden text-[length:var(--size-12)] text-ellipsis whitespace-nowrap text-[var(--ql-card-meta)]">
            <ScrollingText text={subtitle} />
          </span>
        )}
        <span
          className={`card-bottom order-2 block overflow-hidden text-[length:var(--size-12)] text-ellipsis whitespace-nowrap ${
            multiPort ? "font-medium text-link" : "text-[var(--ql-card-meta)]"
          }`}
        >
          <ScrollingText text={waysLabel} />
        </span>
      </Body>
    </>
  );
}

/** Catalog Game card wrapped in a button, for Quiver Launcher's Discover grid. */
export function GameCard({
  game,
  onOpen,
  badge,
  consoleNames = {},
  cover,
  coverSources,
  className,
  look = "box",
  wrap,
}: {
  game: GameCatalogItem;
  onOpen: () => void;
  badge?: ReactNode;
  consoleNames?: Record<string, string>;
  cover?: ReactNode;
  coverSources?: readonly ImageSource[];
  className?: string;
  look?: CardLook;
  wrap?: boolean;
}) {
  const consoleName = (id: string) => (Object.hasOwn(consoleNames, id) ? consoleNames[id] : undefined);
  return (
    <article
      className={["entry-card", look, wrap && "wrap-names", className].filter(Boolean).join(" ")}
      data-game-card={game.slug}
      data-app-count={game.appCount}
    >
      <button type="button" className="card-open" onClick={onOpen} aria-label={game.title}>
        <GameCardContent game={game} artwork={cover} coverSources={coverSources} badge={badge} consoleName={consoleName} look={look} />
      </button>
    </article>
  );
}
