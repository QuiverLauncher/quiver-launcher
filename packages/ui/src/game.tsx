/**
 * Shared Game Page presentation primitives (IGDB rating badge, developer/publisher credits,
 * genre & play-mode chips, and UTC release-date formatting) shared between Quiver Launcher
 * and quiverlauncher.com.
 */
import { plural, t } from "@lingui/core/macro";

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
