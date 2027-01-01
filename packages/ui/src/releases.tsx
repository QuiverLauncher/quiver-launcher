/**
 * Shared Releases filter bar, pre-release run grouping, and visual date timeline
 * for Quiver Launcher and quiverlauncher.com.
 */
import type { ReactNode } from "react";
import { Check, ChevronDown, FlaskConical, Globe, Layers, ListFilter, Monitor, Moon, PackageCheck, ShieldCheck, SlidersHorizontal, Tag } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { i18n } from "@quiverlauncher/i18n";

export type ReleaseKind = "stable" | "beta" | "nightly";

const NIGHTLY_RE = /(?:^|[^a-z])(nightly|nightlies|daily|dev|snapshot|canary|wip|experimental|unstable)(?:[^a-z]|$)/i;
const BETA_RE = /(?:^|[^a-z])(beta|rc|alpha|preview|prerelease)(?:[^a-z]|$)/i;

/** Classifies a release into stable, beta, or nightly by version naming and prerelease flag. */
export function releaseKindOf(r: { prerelease: boolean; version: string }): ReleaseKind {
  if (NIGHTLY_RE.test(r.version)) return "nightly";
  if (BETA_RE.test(r.version) || r.prerelease) return "beta";
  return "stable";
}

export type ReleaseTimelineMark = {
  day: number;
  month: string;
  year?: string;
  first: boolean;
  last: boolean;
  sameDay: boolean;
};

/** Annotates an ordered release list with timeline date marks (day/month/year + month boundary flags). */
export function buildReleaseTimeline<T>(items: T[], atOf: (item: T) => number | undefined): { item: T; mark?: ReleaseTimelineMark }[] {
  const thisYear = new Date().getFullYear();
  const monthKey = (ms: number) => {
    const d = new Date(ms);
    return d.getFullYear() * 12 + d.getMonth();
  };
  const dayKey = (ms: number) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  };
  return items.map((item, i) => {
    const ms = atOf(item);
    if (!ms) return { item };
    const prevItem = i > 0 ? items[i - 1] : undefined;
    const nextItem = i < items.length - 1 ? items[i + 1] : undefined;
    const prevMs = prevItem !== undefined ? atOf(prevItem) : undefined;
    const nextMs = nextItem !== undefined ? atOf(nextItem) : undefined;
    const d = new Date(ms);
    const shortMonth = new Intl.DateTimeFormat(i18n.locale, { month: "short" }).format(d).toUpperCase();
    return {
      item,
      mark: {
        day: d.getDate(),
        month: shortMonth,
        year: d.getFullYear() !== thisYear ? String(d.getFullYear()) : undefined,
        first: !prevMs || monthKey(prevMs) !== monthKey(ms),
        last: !nextMs || monthKey(nextMs) !== monthKey(ms),
        sameDay: Boolean(prevMs && dayKey(prevMs) === dayKey(ms)),
      },
    };
  });
}

export type GroupedReleaseRow<R> = { kind: "single"; release: R } | { kind: "run"; runKind: ReleaseKind; items: R[] };

/**
 * Collapses runs of 2+ consecutive beta or nightly releases:
 * - `latestPerRun`: keeps only the newest release from each consecutive pre-release run.
 * - `groupRuns`: bundles each consecutive pre-release run into an expandable `run` row.
 */
export function groupReleaseRuns<R extends { prerelease: boolean; version: string }>(
  releases: R[],
  groupRuns: boolean,
  latestPerRun = false,
): { rows: GroupedReleaseRow<R>[]; hasRuns: boolean } {
  let hasRuns = false;
  for (let i = 1; i < releases.length; i++) {
    const cur = releases[i];
    const prev = releases[i - 1];
    if (!cur || !prev) continue;
    const k = releaseKindOf(cur);
    if (k !== "stable" && releaseKindOf(prev) === k) {
      hasRuns = true;
      break;
    }
  }
  if ((!groupRuns && !latestPerRun) || !hasRuns) {
    return { rows: releases.map((release) => ({ kind: "single", release })), hasRuns };
  }
  const rows: GroupedReleaseRow<R>[] = [];
  for (let i = 0; i < releases.length; ) {
    const start = releases[i];
    if (!start) break;
    const k = releaseKindOf(start);
    let j = i + 1;
    while (j < releases.length) {
      const next = releases[j];
      if (!next || releaseKindOf(next) !== k) break;
      j++;
    }
    const slice = releases.slice(i, j);
    if (k !== "stable" && slice.length > 1) {
      if (latestPerRun) rows.push({ kind: "single", release: slice[0]! });
      else rows.push({ kind: "run", runKind: k, items: slice });
    } else {
      for (const release of slice) rows.push({ kind: "single", release });
    }
    i = j;
  }
  return { rows, hasRuns };
}

/** Left vertical timeline rail with quiet day/month mark beside each release card. */
export function ReleaseTimelineItem({
  mark,
  showRail,
  installed = false,
  children,
}: {
  mark?: ReleaseTimelineMark;
  showRail: boolean;
  /** Highlights the timeline mark with Quiver Sky when this row is the installed release. */
  installed?: boolean;
  children: ReactNode;
}) {
  if (!showRail) return <>{children}</>;
  return (
    <div className="release-timeline-row group/timeline grid grid-cols-1 sm:grid-cols-[52px_minmax(0,1fr)] sm:gap-3">
      <div
        className={`hidden flex-col items-center transition-opacity duration-150 sm:flex ${
          installed ? "opacity-100" : "opacity-55 group-hover/timeline:opacity-100 group-focus-within/timeline:opacity-100"
        }`}
        aria-hidden="true"
      >
        <span className={`w-px ${mark?.first ? "h-4 bg-transparent" : "h-4 bg-line"}`} />
        {mark && !mark.sameDay ? (
          <div
            className={`flex w-12 flex-col items-center rounded-lg border px-1 py-1 text-center leading-none transition-colors ${
              installed
                ? "border-accent bg-accent-soft text-accent"
                : "border-line bg-panel group-hover/timeline:border-line-strong"
            }`}
          >
            <span className={`text-[13px] font-bold tabular-nums ${installed ? "text-accent" : "text-strong"}`}>{mark.day}</span>
            <span className={`mt-0.5 text-[11px] font-semibold tracking-[0.06em] ${installed ? "text-accent" : "text-muted"}`}>{mark.month}</span>
            {mark.year && <span className="mt-0.5 text-[11px] tabular-nums text-muted">{mark.year}</span>}
          </div>
        ) : (
          <span
            className={`my-2 size-2.5 rounded-full border ${
              installed ? "border-accent bg-accent" : "border-line-strong bg-panel"
            }`}
          />
        )}
        <span className={`w-px flex-1 ${mark?.last ? "bg-transparent" : "bg-line"}`} />
      </div>
      <div className="min-w-0 pb-2.5">{children}</div>
    </div>
  );
}

/** Compact pill filter bar for Releases tabs (kind pills, verification, bundling, and optional collapsible panel). */
export function ReleaseFilterBar({
  total,
  kindCounts,
  kindFilter,
  onKindChange,
  showVerifiedToggle,
  verifiedOnly,
  onVerifiedToggle,
  showGroupToggle,
  groupRuns,
  onGroupToggle,
  showLatestPerRunToggle,
  latestPerRun,
  onLatestPerRunToggle,
  showAlwaysShowInstalledToggle,
  alwaysShowInstalled,
  onAlwaysShowInstalledToggle,
  showPlatformOnlyToggle,
  platformOnly,
  onPlatformOnlyToggle,
  myOs,
  collapsible,
  open = true,
  onOpenChange,
  activeCount = 0,
  activeSummary,
  onMakeGlobal,
  madeGlobal,
  hasAnyFilter,
  onReset,
}: {
  total: number;
  kindCounts: Record<ReleaseKind, number>;
  kindFilter: ReleaseKind | "all";
  onKindChange: (kind: ReleaseKind | "all") => void;
  showVerifiedToggle?: boolean;
  verifiedOnly?: boolean;
  onVerifiedToggle?: () => void;
  showGroupToggle?: boolean;
  groupRuns?: boolean;
  onGroupToggle?: () => void;
  showLatestPerRunToggle?: boolean;
  latestPerRun?: boolean;
  onLatestPerRunToggle?: () => void;
  showAlwaysShowInstalledToggle?: boolean;
  alwaysShowInstalled?: boolean;
  onAlwaysShowInstalledToggle?: () => void;
  showPlatformOnlyToggle?: boolean;
  platformOnly?: boolean;
  onPlatformOnlyToggle?: () => void;
  /** The system this runs on: on a phone's, its words say device. Left out, computer. */
  myOs?: string;
  /** When true, wraps the filter controls behind a calm collapsible Filters button with count & summary. */
  collapsible?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  activeCount?: number;
  activeSummary?: string;
  onMakeGlobal?: () => void;
  madeGlobal?: boolean;
  hasAnyFilter?: boolean;
  onReset?: () => void;
}) {
  const presentKinds = (["stable", "beta", "nightly"] as const).filter((k) => kindCounts[k] > 0);
  const hasAnyControl =
    presentKinds.length > 1 ||
    Boolean(showVerifiedToggle && onVerifiedToggle) ||
    Boolean(showGroupToggle && onGroupToggle) ||
    Boolean(showLatestPerRunToggle && onLatestPerRunToggle) ||
    Boolean(showAlwaysShowInstalledToggle && onAlwaysShowInstalledToggle) ||
    Boolean(showPlatformOnlyToggle && onPlatformOnlyToggle);
  if (!hasAnyControl) return null;

  const pillClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
      active
        ? "border-accent bg-accent-soft text-strong"
        : "border-line bg-panel text-text-2 hover:border-line-strong hover:text-strong"
    }`;

  const controls = (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t`Filter releases`}>
      {presentKinds.length > 1 && (
        <>
          <button type="button" aria-pressed={kindFilter === "all"} onClick={() => onKindChange("all")} className={pillClass(kindFilter === "all")}>
            {t`All`}
            <span className="tabular-nums text-muted">{total}</span>
          </button>
          {presentKinds.map((kind) => {
            const Icon = kind === "stable" ? Tag : kind === "beta" ? FlaskConical : Moon;
            const label = kind === "stable" ? t`Stable` : kind === "beta" ? t`Beta` : t`Nightly`;
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={kindFilter === kind}
                onClick={() => onKindChange(kindFilter === kind ? "all" : kind)}
                className={pillClass(kindFilter === kind)}
              >
                <Icon size={12} aria-hidden="true" />
                <span>{label}</span>
                <span className="tabular-nums text-muted">{kindCounts[kind]}</span>
              </button>
            );
          })}
        </>
      )}
      {showVerifiedToggle && onVerifiedToggle && (
        <button type="button" aria-pressed={Boolean(verifiedOnly)} onClick={onVerifiedToggle} className={pillClass(Boolean(verifiedOnly))}>
          <ShieldCheck size={12} aria-hidden="true" />
          {t`Verified only`}
        </button>
      )}
      {showGroupToggle && onGroupToggle && (
        <button type="button" aria-pressed={Boolean(groupRuns)} onClick={onGroupToggle} className={pillClass(Boolean(groupRuns))}>
          <Layers size={12} aria-hidden="true" />
          {t`Bundle pre-releases`}
        </button>
      )}
      {showLatestPerRunToggle && onLatestPerRunToggle && (
        <button
          type="button"
          aria-pressed={Boolean(latestPerRun)}
          onClick={onLatestPerRunToggle}
          title={t`Show only the newest release from each run of consecutive betas or nightlies`}
          className={pillClass(Boolean(latestPerRun))}
        >
          <ListFilter size={12} aria-hidden="true" />
          {t`Latest of each bundle`}
        </button>
      )}
      {showAlwaysShowInstalledToggle && onAlwaysShowInstalledToggle && (
        <button
          type="button"
          aria-pressed={Boolean(alwaysShowInstalled)}
          onClick={onAlwaysShowInstalledToggle}
          title={t`Keep your installed release visible in chronological order even when other filters hide it`}
          className={pillClass(Boolean(alwaysShowInstalled))}
        >
          <PackageCheck size={12} aria-hidden="true" />
          {t`Always show installed`}
        </button>
      )}
      {showPlatformOnlyToggle && onPlatformOnlyToggle && (
        <button
          type="button"
          aria-pressed={Boolean(platformOnly)}
          onClick={onPlatformOnlyToggle}
          title={myOs === "android" || myOs === "ios" ? t`Show only download files that run on this device` : t`Show only download files that run on this computer`}
          className={pillClass(Boolean(platformOnly))}
        >
          <Monitor size={12} aria-hidden="true" />
          {t`Platform only`}
        </button>
      )}
    </div>
  );

  if (!collapsible) {
    return <div className="mb-3">{controls}</div>;
  }

  return (
    <div className="mb-3 flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => onOpenChange?.(!open)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
              open || activeCount > 0
                ? "border-accent bg-accent-soft text-strong hover:bg-field-hover"
                : "border-line bg-field text-text-2 hover:border-line-strong hover:text-strong"
            }`}
          >
            <SlidersHorizontal size={13} aria-hidden="true" />
            <span>{t`Filters`}</span>
            {activeCount > 0 && (
              <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-accent px-1.5 py-px text-[11px] font-semibold tabular-nums text-on-accent">
                {activeCount}
              </span>
            )}
          </button>
          {!open && activeSummary && <span className="truncate text-xs text-muted">{activeSummary}</span>}
        </div>
        {hasAnyFilter && onReset && !open && (
          <button type="button" className="text-button py-1 text-xs text-link hover:underline" onClick={onReset}>
            {t`Reset filters`}
          </button>
        )}
      </div>
      {open && (
        <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-panel p-3.5">
          {controls}
          {(onMakeGlobal || (hasAnyFilter && onReset)) && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
              {onMakeGlobal ? (
                <button
                  type="button"
                  onClick={onMakeGlobal}
                  title={t`Use these filters as the default for every app's Releases tab`}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-field px-2.5 text-xs font-medium text-text-2 transition-colors hover:bg-field-hover hover:text-strong"
                >
                  {madeGlobal ? <Check size={13} className="text-green" aria-hidden="true" /> : <Globe size={13} aria-hidden="true" />}
                  <span>
                    {madeGlobal
                      ? t({ message: "Applied to all apps", comment: "Releases filters' Make global button after being pressed" })
                      : t({ message: "Make global", comment: "Button in Releases filters: apply these filter settings to every app" })}
                  </span>
                </button>
              ) : (
                <span />
              )}
              {hasAnyFilter && onReset && (
                <button type="button" className="text-button py-1 text-xs text-link hover:underline" onClick={onReset}>
                  {t`Reset filters`}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Expandable summary container for a run of consecutive nightly or beta releases. */
export function ReleaseRunGroup({
  runKind,
  count,
  firstVersion,
  lastVersion,
  open,
  onToggle,
  children,
}: {
  runKind: ReleaseKind;
  count: number;
  firstVersion: string;
  lastVersion: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const RunIcon = runKind === "nightly" ? Moon : FlaskConical;
  return (
    <div className="rounded-xl border border-line bg-panel/70">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left transition-colors hover:bg-field/60"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <RunIcon size={15} className="shrink-0 text-muted" aria-hidden="true" />
          <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-strong">
            {runKind === "nightly"
              ? plural(count, { one: "# nightly build", other: "# nightly builds" })
              : plural(count, { one: "# beta release", other: "# beta releases" })}
          </span>
          <span className="truncate text-xs text-muted">
            {firstVersion} → {lastVersion}
          </span>
        </span>
        <ChevronDown size={15} className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && <div className="flex flex-col gap-2 border-t border-line p-2.5">{children}</div>}
    </div>
  );
}
