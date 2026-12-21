/**
 * Shared Game presentation primitives (IGDB rating badge, developer/publisher credits,
 * genre & play-mode chips, UTC release-date formatting, catalog view toggle, and
 * Game catalog cards) shared between Quiver Launcher and quiverlauncher.com.
 */
import { useState, type ReactNode } from "react";
import { Layers } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import type { GameCatalogItem } from "@quiverlauncher/api";
import {
  Artwork,
  EasySetupChip,
  OS_ICONS,
  PlatformIcons,
  Score,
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

/** Genre and play-mode pill chips shown in the solid lower band of the game hero. */
export function GameFacts({ genres, gameModes }: { genres?: string[]; gameModes?: string[] }) {
  if (!genres?.length && !gameModes?.length) return null;
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5" aria-label={t`Genres and play modes`}>
      {genres?.map((genre) => (
        <span key={genre} className="rounded-full border border-chip-line bg-chip-bg px-2.5 py-0.5 text-[11px] text-chip-fg">
          {genre}
        </span>
      ))}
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
    "inline-flex h-full cursor-pointer items-center justify-center rounded-[6px] border-0 bg-transparent px-3 text-[13px] font-medium whitespace-nowrap text-muted transition-colors hover:text-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-pressed:bg-panel aria-pressed:font-semibold aria-pressed:text-strong aria-pressed:shadow-[inset_0_0_0_1px_var(--line-strong)]";
  return (
    <div
      className={`inline-flex shrink-0 items-center gap-0.5 rounded-[8px] border border-line bg-field p-[3px] ${height}${className ? ` ${className}` : ""}`}
      role="group"
      aria-label={t({ message: "Show", comment: "Toggle between Apps and Games in the catalog" })}
    >
      <button type="button" className={btn} aria-pressed={value === "apps"} onClick={() => onChange("apps")}>
        {t({ message: "Apps", comment: "Catalog view showing individual ports and apps" })}
      </button>
      <button type="button" className={btn} aria-pressed={value === "games"} onClick={() => onChange("games")}>
        {t({ message: "Games", comment: "Catalog view grouping results by original game" })}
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
 * What a catalog Game card shows: box/wide cover, supported platforms, Easy setup and
 * multi-port count pill, console/year eyebrow, title, ways-to-play or direct port subtitle,
 * and best player-feedback score. Router-free so website wraps it in `<Link>` and launcher
 * wraps it in `<GameCard>`'s `<button>`.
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
  const eyebrow = [...systems, ...(game.year ? [String(game.year)] : [])].join(" · ") || game.genres?.slice(0, 2).join(" · ") || "";
  const waysLabel = plural(game.appCount, { one: "# way to play", other: "# ways to play" });
  const multiPort = game.appCount > 1;
  const subtitle = game.matched
    ? t`Also known as ${game.matched}`
    : game.appCount === 1 && game.singleApp
      ? game.singleApp.projectName
      : waysLabel;
  const badgeClass = `cover-badge absolute rounded-[var(--radius-4)] bg-[var(--ql-badge-bg)] px-[7px] py-[3px] text-[length:var(--size-11)] font-semibold tracking-[0.06em] text-[var(--ql-badge-fg)] uppercase ${
    look === "box" ? "top-2 left-2" : "top-3 right-3"
  }`;
  const score = <Score runs={game.recommended} issues={game.reportIssues} minor={game.reportMinor} broken={game.reportBroken} scroll />;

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
          {(game.easySetup || multiPort) && (
            <span className="cover-strip absolute inset-x-0 bottom-0 flex items-center justify-between gap-1.5 px-[7px] pt-5 pb-[7px] text-[var(--ql-on-art-fg,#fff)] [background:linear-gradient(transparent,rgb(5_9_16/0.86)_62%)] [&_.ai-chip]:border-0 [&_.ai-chip]:p-0 [&_.ai-chip]:text-[length:var(--size-11)] [&_.ai-chip]:font-semibold [&_.ai-chip]:tracking-[0.06em] [&_.ai-chip]:text-inherit [&_.ai-chip]:uppercase [&_.ai-chip.easy-chip]:text-[var(--ql-easy-chip-on-art,inherit)]">
              <span>{game.easySetup && <EasySetupChip />}</span>
              {multiPort && (
                <span
                  className="inline-flex items-center gap-1 rounded-[var(--radius-4)] bg-[rgb(5_9_16/0.72)] px-1.5 py-0.5 text-[length:var(--size-11)] leading-none font-semibold text-white tabular-nums"
                  title={waysLabel}
                >
                  <Layers size={11} aria-hidden="true" />
                  {game.appCount}
                </span>
              )}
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
          <span
            className={`card-subtitle mt-0.5 block overflow-hidden text-[length:var(--size-12)] text-ellipsis whitespace-nowrap in-[.wrap-names]:whitespace-normal in-[.wrap-names]:[overflow-wrap:anywhere] ${
              multiPort && !game.matched ? "font-medium text-link" : "text-[var(--ql-card-meta)]"
            }`}
          >
            <ScrollingText text={subtitle} />
          </span>
          <span className="card-bottom order-2 mt-2 flex-col items-start gap-[1px] pt-[7px] [&_.score]:text-[length:var(--size-12)] [&_.score_small]:text-[length:var(--size-11)] [&>.score]:max-w-full [&>.score]:min-w-0 [&>.score]:truncate">
            {score}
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
        {multiPort && (
          <span
            className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-[var(--radius-4)] bg-[rgb(5_9_16/0.76)] px-2 py-1 text-[length:var(--size-11)] leading-none font-semibold text-white tabular-nums"
            title={waysLabel}
          >
            <Layers size={11} aria-hidden="true" />
            {waysLabel}
          </span>
        )}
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
        <span
          className={`card-subtitle mt-1 block overflow-hidden text-[length:var(--size-12)] text-ellipsis whitespace-nowrap ${
            multiPort && !game.matched ? "font-medium text-link" : "text-[var(--ql-card-meta)]"
          }`}
        >
          <ScrollingText text={subtitle} />
        </span>
        <span className="card-bottom order-2 [&_.score]:text-[length:var(--size-12)] [&_.score_small]:text-[length:var(--size-11)] [&>.score]:min-w-0 [&>.score]:truncate">
          {score}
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
