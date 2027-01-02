import { useState, type ReactNode } from "react";
import { Layers, Search } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { Artwork, cardSources } from "./index";

export type IncludedGameItem = {
  key: string;
  title: string;
  art?: string;
  subtitle?: string;
  consoleLabel?: string;
  badge?: string;
  badgeTone?: "default" | "accent" | "green";
  /** Optional link href (used on quiverlauncher.com). */
  href?: string;
  /** Click handler for opening the game's page or selecting it (used in Quiver Launcher). */
  onOpen?: () => void;
  /** Optional action buttons rendered under the game's metadata (e.g. Play / Set up / Pin). */
  actions?: ReactNode;
};

const BADGE_TONE: Record<NonNullable<IncludedGameItem["badgeTone"]>, string> = {
  default: "bg-[rgb(5_9_16/0.78)] text-white border-white/15",
  accent: "bg-[color-mix(in_srgb,var(--accent)_90%,#000)] text-white border-transparent",
  green: "bg-[color-mix(in_srgb,var(--green)_86%,#000)] text-white border-transparent",
};

/**
 * Shared "Includes N games" poster grid for multi-game apps/packs on both
 * Quiver Launcher and quiverlauncher.com. Pure Tailwind v4, self-contained.
 */
export function IncludedGamesGrid({
  games,
  heading,
  description,
  initialLimit = 12,
  className = "",
}: {
  games: readonly IncludedGameItem[];
  heading?: string;
  description?: string;
  initialLimit?: number;
  className?: string;
}) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);

  if (games.length === 0) return null;

  const trimmed = query.trim().toLowerCase();
  const filtered = trimmed
    ? games.filter((g) => g.title.toLowerCase().includes(trimmed) || g.consoleLabel?.toLowerCase().includes(trimmed) || g.subtitle?.toLowerCase().includes(trimmed))
    : games;
  const visible = expanded || trimmed ? filtered : filtered.slice(0, initialLimit);
  const hiddenCount = Math.max(0, filtered.length - visible.length);
  const titleText = heading ?? plural(games.length, { one: "Includes # game", other: "Includes # games" });
  const descText = description ?? t`One download covers every game listed here.`;

  // content-start: macOS 14's WebKit otherwise stretches the rows past the section, over what's under it.
  return (
    <section
      className={`included-games grid content-start gap-3.5 rounded-xl border border-line bg-panel p-4 sm:p-5 ${className}`.trim()}
      aria-label={titleText}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="m-0 flex items-center gap-2 text-base font-semibold tracking-[-0.01em] text-strong">
            <Layers size={16} className="shrink-0 text-accent" aria-hidden="true" />
            <span>{titleText}</span>
          </h2>
          {descText && <p className="m-0 mt-1 text-xs leading-relaxed text-muted">{descText}</p>}
        </div>
        {games.length > initialLimit && (
          <label className="relative flex w-full items-center sm:w-56">
            <Search size={14} className="pointer-events-none absolute left-2.5 text-muted" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t`Filter games…`}
              aria-label={t`Filter included games`}
              className="w-full rounded-lg border border-line bg-field py-1.5 pr-2.5 pl-8 text-xs text-fg placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </label>
        )}
      </div>

      {visible.length === 0 ? (
        <p className="m-0 py-4 text-center text-xs text-muted">{t`No matching games.`}</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(148px,1fr))]">
          {visible.map((game) => {
            const poster = (
              <span className="relative block aspect-[2/3] w-full overflow-hidden rounded-lg border border-line bg-field">
                <Artwork
                  src={game.art}
                  sources={game.art ? cardSources(game.art, "160px") : undefined}
                  name={game.title}
                  className={game.art ? "cover-photo size-full" : "size-full"}
                />
                {game.badge && (
                  <span
                    className={`absolute top-1.5 left-1.5 max-w-[calc(100%-12px)] truncate rounded border px-1.5 py-0.5 text-[10px] leading-tight font-semibold shadow-sm backdrop-blur-xs ${BADGE_TONE[game.badgeTone ?? "default"]}`}
                  >
                    {game.badge}
                  </span>
                )}
              </span>
            );
            const meta = (
              <span className="mt-2 grid min-w-0 gap-0.5">
                <span className="line-clamp-2 text-[13px] leading-snug font-semibold text-strong">{game.title}</span>
                {game.consoleLabel && <span className="truncate text-[11px] text-muted">{game.consoleLabel}</span>}
                {game.subtitle && <span className="truncate text-[11px] text-muted">{game.subtitle}</span>}
              </span>
            );

            return (
              <article key={game.key} className="included-game-card flex min-w-0 flex-col rounded-xl border border-line bg-card p-2 transition-colors hover:border-line-strong">
                {game.href ? (
                  <a
                    href={game.href}
                    className="group block min-w-0 flex-1 text-left no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    {poster}
                    {meta}
                  </a>
                ) : game.onOpen ? (
                  <button
                    type="button"
                    onClick={game.onOpen}
                    className="group block w-full min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    {poster}
                    {meta}
                  </button>
                ) : (
                  <div className="min-w-0 flex-1">
                    {poster}
                    {meta}
                  </div>
                )}
                {game.actions && <div className="mt-2 flex items-center gap-1.5 pt-1">{game.actions}</div>}
              </article>
            );
          })}
        </div>
      )}

      {hiddenCount > 0 && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="cursor-pointer rounded-lg border border-line bg-field px-3 py-1.5 text-xs font-semibold text-fg transition-colors hover:border-line-strong hover:bg-field-hover hover:text-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {plural(filtered.length, { one: "Show # game", other: "Show all # games" })}
          </button>
        </div>
      )}
    </section>
  );
}
