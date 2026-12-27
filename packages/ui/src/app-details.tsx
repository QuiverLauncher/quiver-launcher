/**
 * Shared App Details sidebar card (`APP DETAILS`) for Quiver Launcher and quiverlauncher.com.
 * Renders a compact, scannable left-label / right-value specification list backed by
 * release metadata, upstream repository stats (`RepoStats`), and launcher activity/size stats
 * (`LauncherStats`).
 */
import type { ReactNode } from "react";
import { Archive, ArrowUpRight, ChevronDown, ShieldCheck } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { isBlockedWebsiteUrl, type InstalledSizeStat, type LauncherStats, type RepoStats } from "@quiverlauncher/api";
import { i18n } from "@quiverlauncher/i18n";
import { OS_ICONS, OS_NAMES, fullDate, isStale, relativeTime } from "./index";

/** Minimum 90-day active launcher players required before displaying the "Played on Quiver" row. */
export const MIN_ACTIVE_PLAYERS = 5;

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const OS_ORDER = ["windows", "linux", "macos", "android"] as const;

/** Formats large counts compactly ("9.3K", "556K", "1.2M") using the active locale. */
export function formatCompactCount(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "0";
  if (value < 1000) return Math.round(value).toLocaleString(i18n.locale);
  return new Intl.NumberFormat(i18n.locale, {
    notation: "compact",
    maximumFractionDigits: value >= 100_000 ? 0 : 1,
  }).format(value);
}

/** Formats byte counts cleanly ("820 KB", "12.3 MB", "163 MB", "1.4 GB"). */
export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return t`0 KB`;
  if (bytes < 1024 * 1024) {
    const size = Math.max(1, Math.round(bytes / 1024));
    return t({ message: `${size} KB`, comment: "A file or install size in kilobytes" });
  }
  if (bytes < 1024 ** 3) {
    const mb = bytes / 1024 ** 2;
    const size =
      mb >= 100
        ? Math.round(mb).toLocaleString(i18n.locale)
        : mb.toLocaleString(i18n.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return t({ message: `${size} MB`, comment: "A file or install size in megabytes" });
  }
  const size = (bytes / 1024 ** 3).toLocaleString(i18n.locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return t({ message: `${size} GB`, comment: "A file or install size in gigabytes" });
}

/** Formats a release date cleanly ("Dec 14, 2026") using the active locale. */
export function formatShortDate(ms: number): string {
  return new Intl.DateTimeFormat(i18n.locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(ms));
}

/** Identifies the well-known code host for a repository URL so Stars can say "Stars on GitHub", etc. */
export function repoHostLabel(url?: string): "GitHub" | "GitLab" | "Codeberg" | undefined {
  if (!url) return undefined;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === "github.com" || host.endsWith(".github.com")) return "GitHub";
    if (host === "gitlab.com" || host.startsWith("gitlab.") || host.endsWith(".gitlab.com")) return "GitLab";
    if (host === "codeberg.org") return "Codeberg";
    return undefined;
  } catch {
    return undefined;
  }
}

/** Picks the best unpacked installed-size stat for the current OS (or highest-sample desktop OS). */
export function pickInstalledSize(
  stats?: LauncherStats,
  preferredOs?: string,
): (InstalledSizeStat & { os: (typeof OS_ORDER)[number] }) | undefined {
  const byOs = stats?.installedSize;
  if (!byOs) return undefined;
  if (preferredOs && (OS_ORDER as readonly string[]).includes(preferredOs)) {
    const key = preferredOs as (typeof OS_ORDER)[number];
    const direct = byOs[key];
    if (direct && direct.bytes > 0 && direct.sampleCount > 0) return { ...direct, os: key };
  }
  let best: (InstalledSizeStat & { os: (typeof OS_ORDER)[number] }) | undefined;
  for (const os of OS_ORDER) {
    const candidate = byOs[os];
    if (!candidate || candidate.bytes <= 0 || candidate.sampleCount <= 0) continue;
    if (!best || candidate.sampleCount > best.sampleCount) {
      best = { ...candidate, os };
    }
  }
  return best;
}

/** Returns true when two timestamps fall on the same local calendar day. */
function sameCalendarDay(a: number, b: number): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
}

/** Normalizes a URL for duplicate comparison (so a homepage identical to the repo URL isn't shown twice). */
function normalizeUrlForCompare(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return undefined;
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const path = u.pathname.replace(/\/+$/, "");
    return `${host}${path}${u.search}`.toLowerCase();
  } catch {
    return undefined;
  }
}

/** Clean display label for an external website URL ("example.org" or "example.org/docs"). */
function websiteDisplayLabel(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    const path = u.pathname.replace(/\/+$/, "");
    if (!path) return host;
    return `${host}${path.length > 20 ? `${path.slice(0, 19)}…` : path}`;
  } catch {
    return url;
  }
}

/** Resolves a clean SPDX or short license label, filtering out GitHub's "NOASSERTION" placeholder. */
function cleanLicense(repoStats?: RepoStats): { label: string; title?: string } | undefined {
  const spdx = repoStats?.license?.trim();
  const full = repoStats?.licenseName?.trim();
  if (spdx && spdx !== "NOASSERTION" && spdx !== "OTHER") {
    return { label: spdx, title: full && full !== spdx ? full : undefined };
  }
  if (full && full !== "Other" && full !== "NOASSERTION" && full.length <= 28) {
    return { label: full };
  }
  return undefined;
}

/** Inline OS icons paired with platform names ("Windows  Linux"), in Quiver's canonical order. */
export function PlatformBadges({ os, className = "" }: { os: readonly string[]; className?: string }) {
  const shown = Object.keys(OS_NAMES).filter((id) => os.includes(id));
  if (!shown.length) {
    return <span className="font-normal text-muted">{t`Not confirmed yet`}</span>;
  }
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-3 gap-y-1 ${className}`}>
      {shown.map((id) => {
        const Icon = OS_ICONS[id];
        return (
          <span key={id} className="inline-flex items-center gap-1.5 font-semibold text-strong whitespace-nowrap">
            {Icon && <Icon size={13} className="shrink-0 text-fg" aria-hidden="true" />}
            <span>{OS_NAMES[id]}</span>
          </span>
        );
      })}
    </span>
  );
}

/**
 * Single specification row inside `AppDetailsCard`.
 * Default renders a crisp horizontal label-left / value-right row; `stacked` puts the value below the label
 * for multi-part content (Source links, AI use, developer follow controls).
 */
export function AppDetailsRow({
  label,
  value,
  title,
  stacked = false,
  className = "",
}: {
  label: ReactNode;
  value: ReactNode;
  title?: string;
  stacked?: boolean;
  className?: string;
}) {
  if (stacked) {
    return (
      <div className={`flex min-w-0 flex-col gap-1 py-2 first:pt-1 last:pb-0 ${className}`}>
        <dt className="text-[12px] font-normal text-muted">{label}</dt>
        <dd className="m-0 min-w-0 font-medium text-fg [overflow-wrap:anywhere]" title={title}>
          {value}
        </dd>
      </div>
    );
  }
  return (
    <div className={`flex min-w-0 items-baseline justify-between gap-3 py-2 first:pt-1 last:pb-0 ${className}`}>
      <dt className="shrink-0 text-[13px] font-normal text-muted">{label}</dt>
      <dd
        className="m-0 min-w-0 text-right text-[13px] font-semibold text-strong tabular-nums [overflow-wrap:anywhere]"
        title={title}
      >
        {value}
      </dd>
    </div>
  );
}

export type AppDetailsCardProps = {
  /** Override default "APP DETAILS" eyebrow text. */
  heading?: ReactNode;
  /** Collapsible state (launcher remembers this in settings). Defaults to always open. */
  open?: boolean;
  /** When provided, renders the eyebrow heading as a collapsible toggle button. */
  onToggle?: () => void;
  /** Optional rows rendered at the top of the list (e.g. website "Made by" with follow/edit controls). */
  topSlot?: ReactNode;
  /** Latest release version string (already formatted, e.g. "v0.1.31"). */
  latestVersion?: string;
  /** Optional compact note beside `latestVersion` when the newest release is still in Quiver's 48-hour wait (e.g. "48h wait"). */
  latestVersionNote?: string;
  /** Optional tooltip explaining `latestVersion` / `latestVersionNote`. */
  latestVersionTitle?: string;
  /**
   * Latest release already offered by Quiver after its 48-hour wait, rendered on a separate
   * "Available version" row only when `latestVersion` is a newer release still in its 48-hour wait.
   */
  availableVersion?: string;
  /** Optional tooltip explaining `availableVersion`. */
  availableVersionTitle?: string;
  /** Latest release timestamp in ms. */
  latestReleaseAt?: number;
  /** Optional download archive size in bytes (used as fallback when unpacked installed size isn't available yet). */
  downloadBytes?: number;
  /** Preferred OS key ("windows" | "linux" | "macos" | "android") for choosing unpacked installed size. */
  preferredOs?: string;
  /** Supported operating systems for the "Runs on" row. */
  supportedOS: readonly string[];
  /** Upstream repository stats from `detail.repoStats`. */
  repoStats?: RepoStats;
  /** Launcher active-player and unpacked size stats from `detail.launcherStats`. */
  launcherStats?: LauncherStats;
  /** Repository URL (used to detect GitHub/GitLab/Codeberg host for Stars label and deduplicate Website). */
  repoUrl?: string;
  /** Project homepage/website URL (falls back to `repoStats.homepage`). */
  websiteUrl?: string;
  /** Callback to open external links (desktop launcher native shell); omitted on web to render standard `<a>`. */
  onOpenUrl?: (url: string) => void;
  /** Optional click handler to jump to the Releases tab from Latest version / Releases rows. */
  onOpenReleases?: () => void;
  /** Optional Source row value (e.g. launcher's RepositoryLink + CopyUrlButton). */
  sourceSlot?: ReactNode;
  /** Optional AI use row value (compact summary + evidence toggle). */
  aiUseSlot?: ReactNode;
  /** Optional content rendered below the specification list inside the same card (e.g. AI evidence, setup files, features). */
  bottomSlot?: ReactNode;
  /** Extra classes on the outer `<section>`. */
  className?: string;
};

/**
 * Shared `APP DETAILS` specification sidebar card for Quiver Launcher and quiverlauncher.com.
 */
export function AppDetailsCard({
  heading,
  open = true,
  onToggle,
  topSlot,
  latestVersion,
  latestVersionNote,
  latestVersionTitle,
  availableVersion,
  availableVersionTitle,
  latestReleaseAt,
  downloadBytes,
  preferredOs,
  supportedOS,
  repoStats,
  launcherStats,
  repoUrl,
  websiteUrl,
  onOpenUrl,
  onOpenReleases,
  sourceSlot,
  aiUseSlot,
  bottomSlot,
  className = "",
}: AppDetailsCardProps) {
  const installedSize = pickInstalledSize(launcherStats, preferredOs);
  const stale = latestReleaseAt !== undefined && isStale(latestReleaseAt);

  const showFirstRelease =
    repoStats?.firstReleaseAt !== undefined &&
    (latestReleaseAt === undefined ||
      (repoStats.releaseCount ?? 0) > 1 ||
      !sameCalendarDay(repoStats.firstReleaseAt, latestReleaseAt));

  const showLastCommit =
    repoStats?.pushedAt !== undefined &&
    (latestReleaseAt === undefined || repoStats.pushedAt - latestReleaseAt > THIRTY_DAYS_MS);

  const activePlayers90d =
    launcherStats?.activePlayers90d !== undefined && launcherStats.activePlayers90d >= MIN_ACTIVE_PLAYERS
      ? launcherStats.activePlayers90d
      : undefined;

  const stars = repoStats?.stars !== undefined && repoStats.stars > 0 ? repoStats.stars : undefined;
  const host = repoHostLabel(repoUrl);
  const starsLabel =
    host === "GitHub"
      ? t`Stars on GitHub`
      : host === "GitLab"
        ? t`Stars on GitLab`
        : host === "Codeberg"
          ? t`Stars on Codeberg`
          : t`Stars`;

  const license = cleanLicense(repoStats);

  const normalizedRepo = normalizeUrlForCompare(repoUrl);
  const shownWebsite = [websiteUrl, repoStats?.homepage]
    .map((candidate) => candidate?.trim())
    .find((candidate) => {
      if (!candidate || isBlockedWebsiteUrl(candidate)) return false;
      const normalized = normalizeUrlForCompare(candidate);
      return Boolean(normalized && normalized !== normalizedRepo);
    });

  const forkParent = repoStats?.isFork && repoStats.parentRepository ? repoStats.parentRepository : undefined;

  const sizeRow = (() => {
    if (installedSize) {
      const formatted = formatByteSize(installedSize.bytes);
      const value = installedSize.sampleCount < 3 ? `~${formatted}` : formatted;
      const osName = OS_NAMES[installedSize.os] ?? installedSize.os;
      const samples = plural(installedSize.sampleCount, {
        one: "# install",
        other: "# installs",
      });
      const baseTitle = t`Unpacked size on ${osName} (median of ${samples})`;
      const title =
        downloadBytes && downloadBytes > 0
          ? `${baseTitle} · ${t`${formatByteSize(downloadBytes)} download`}`
          : baseTitle;
      return { label: t`Size on disk`, value, title };
    }
    if (downloadBytes && downloadBytes > 0) {
      return {
        label: t`Download size`,
        value: formatByteSize(downloadBytes),
        title: t`Compressed download size for the latest release`,
      };
    }
    return undefined;
  })();

  const interactiveValueClass =
    "cursor-pointer border-0 bg-transparent p-0 font-semibold text-strong tabular-nums hover:text-accent hover:underline focus-visible:text-accent focus-visible:underline";

  return (
    <section
      className={`panel content-panel project-details min-w-0 rounded-xl border border-line bg-panel ${open ? "p-4" : "px-4 py-3.5"} ${className}`}
      data-open={open || undefined}
      aria-label={t`App details`}
    >
      {onToggle ? (
        <button
          type="button"
          className="eyebrow project-details-toggle flex w-full cursor-pointer items-center justify-between bg-transparent p-0 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase hover:text-fg"
          aria-expanded={open}
          onClick={onToggle}
        >
          <span>{heading ?? t`APP DETAILS`}</span>
          <ChevronDown
            size={15}
            aria-hidden="true"
            className={`transition-transform duration-[160ms] motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          />
        </button>
      ) : (
        <h2 className="eyebrow m-0 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
          {heading ?? t`APP DETAILS`}
        </h2>
      )}

      {open && (
        <>
          <dl className="m-0 mt-2.5 flex flex-col divide-y divide-line text-[13px] [[data-tv]_&]:text-sm">
            {topSlot}

            {repoStats?.archived && (
              <AppDetailsRow
                label={t`Status`}
                value={
                  <span className="inline-flex items-center justify-end gap-1.5 text-caution">
                    <Archive size={13} aria-hidden="true" />
                    <span>{t`Archived`}</span>
                  </span>
                }
                title={t`The upstream repository has been archived and is read-only.`}
              />
            )}

            {latestVersion && (
              <AppDetailsRow
                label={t`Latest version`}
                title={latestVersionTitle}
                value={
                  <span className="inline-flex items-center justify-end gap-1.5">
                    {latestVersionNote && (
                      <span className="inline-flex items-center rounded border border-caution/40 px-1.5 py-0.5 text-[11px] font-medium leading-none text-caution">
                        {latestVersionNote}
                      </span>
                    )}
                    {onOpenReleases ? (
                      <button type="button" className={interactiveValueClass} onClick={onOpenReleases}>
                        {latestVersion}
                      </button>
                    ) : (
                      latestVersion
                    )}
                  </span>
                }
              />
            )}

            {availableVersion && availableVersion !== latestVersion && (
              <AppDetailsRow
                label={t`Available version`}
                title={availableVersionTitle ?? t`Latest release offered automatically after Quiver's 48-hour wait.`}
                value={
                  <span className="inline-flex items-center justify-end gap-1">
                    <ShieldCheck size={13} aria-hidden="true" className="shrink-0 text-green" />
                    {onOpenReleases ? (
                      <button type="button" className={interactiveValueClass} onClick={onOpenReleases}>
                        {availableVersion}
                      </button>
                    ) : (
                      availableVersion
                    )}
                  </span>
                }
              />
            )}

            {sizeRow && <AppDetailsRow label={sizeRow.label} value={sizeRow.value} title={sizeRow.title} />}

            <AppDetailsRow
              label={t`Latest release`}
              value={
                latestReleaseAt !== undefined ? (
                  <span className={stale ? "release-age stale text-caution" : undefined}>
                    {formatShortDate(latestReleaseAt)}
                  </span>
                ) : (
                  <span className="font-normal text-muted">{t`No releases yet`}</span>
                )
              }
              title={
                latestReleaseAt !== undefined
                  ? `${fullDate(latestReleaseAt)} · ${relativeTime(latestReleaseAt)}`
                  : undefined
              }
            />

            {showFirstRelease && repoStats?.firstReleaseAt !== undefined && (
              <AppDetailsRow
                label={t`First release`}
                value={formatShortDate(repoStats.firstReleaseAt)}
                title={fullDate(repoStats.firstReleaseAt)}
              />
            )}

            {repoStats?.releaseCount !== undefined && repoStats.releaseCount > 0 && (
              <AppDetailsRow
                label={t`Releases`}
                value={
                  onOpenReleases ? (
                    <button type="button" className={interactiveValueClass} onClick={onOpenReleases}>
                      {repoStats.releaseCount.toLocaleString(i18n.locale)}
                    </button>
                  ) : (
                    repoStats.releaseCount.toLocaleString(i18n.locale)
                  )
                }
              />
            )}

            {showLastCommit && repoStats?.pushedAt !== undefined && (
              <AppDetailsRow
                label={t`Last commit`}
                value={relativeTime(repoStats.pushedAt)}
                title={fullDate(repoStats.pushedAt)}
              />
            )}

            {repoStats?.totalDownloads !== undefined && repoStats.totalDownloads > 0 && (
              <AppDetailsRow
                label={t`Downloads`}
                value={formatCompactCount(repoStats.totalDownloads)}
                title={t`${repoStats.totalDownloads.toLocaleString(i18n.locale)} total downloads across releases`}
              />
            )}

            {activePlayers90d !== undefined && (
              <AppDetailsRow
                label={t`Played on Quiver`}
                value={
                  <span className="inline-flex flex-col items-end leading-tight">
                    <span>{activePlayers90d.toLocaleString(i18n.locale)}</span>
                    <span className="mt-0.5 text-[11px] font-normal text-muted">{t`last 90 days`}</span>
                  </span>
                }
                title={plural(activePlayers90d, {
                  one: "# active player on Quiver Launcher in the last 90 days",
                  other: "# active players on Quiver Launcher in the last 90 days",
                })}
              />
            )}

            {stars !== undefined && (
              <AppDetailsRow
                label={starsLabel}
                value={formatCompactCount(stars)}
                title={stars.toLocaleString(i18n.locale)}
              />
            )}

            {license && <AppDetailsRow label={t`License`} value={license.label} title={license.title} />}

            <AppDetailsRow
              label={t`Runs on`}
              value={<PlatformBadges os={supportedOS} className="justify-end" />}
            />

            {shownWebsite && (
              <AppDetailsRow
                label={t`Website`}
                value={
                  onOpenUrl ? (
                    <button
                      type="button"
                      className="inline-flex max-w-full min-w-0 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 font-semibold text-link hover:underline focus-visible:underline"
                      onClick={() => onOpenUrl(shownWebsite)}
                    >
                      <span className="min-w-0 truncate">{websiteDisplayLabel(shownWebsite)}</span>
                      <ArrowUpRight size={12} className="shrink-0" aria-hidden="true" />
                    </button>
                  ) : (
                    <a
                      href={shownWebsite}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex max-w-full min-w-0 items-center gap-1 font-semibold text-link hover:underline"
                    >
                      <span className="min-w-0 truncate">{websiteDisplayLabel(shownWebsite)}</span>
                      <ArrowUpRight size={12} className="shrink-0" aria-hidden="true" />
                    </a>
                  )
                }
                title={shownWebsite}
              />
            )}

            {sourceSlot !== undefined && (
              <AppDetailsRow
                stacked
                label={t({ message: "Source", comment: "Where an app's code is: a link to its repository" })}
                value={
                  <div className="flex flex-col gap-1">
                    {sourceSlot}
                    {forkParent && (
                      <span className="text-[12px] font-normal text-muted">
                        {t`Fork of ${forkParent}`}
                      </span>
                    )}
                  </div>
                }
              />
            )}

            {sourceSlot === undefined && forkParent && (
              <AppDetailsRow label={t`Fork of`} value={<span className="font-medium text-fg">{forkParent}</span>} />
            )}

            {aiUseSlot !== undefined && <AppDetailsRow stacked label={t`AI use`} value={aiUseSlot} />}
          </dl>

          {bottomSlot}
        </>
      )}
    </section>
  );
}
