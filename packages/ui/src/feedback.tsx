/**
 * Shared Player Feedback / Reviews UI primitives for Quiver Launcher and quiverlauncher.com.
 * Pure Tailwind v4 presentation components (zero data fetching or platform IPC).
 */
import { useState, type ReactNode } from "react";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, BadgeCheck, CircleCheck, CircleX, Cpu, EyeOff, Gamepad2, Globe, MessageSquare, Monitor, PackageCheck, SlidersHorizontal, TriangleAlert } from "lucide-react";
import type { MessageDescriptor } from "@lingui/core";
import { msg, t } from "@lingui/core/macro";
import type { FeedbackSpecs, FeedbackTier } from "@quiverlauncher/api";
import { i18n } from "@quiverlauncher/i18n";
import { OS_ICONS, OS_NAMES, Score } from "./index";
import { staticAvatarUrl } from "./avatar";

export type ReviewResult = FeedbackTier;

export const REVIEW_TIERS: readonly ReviewResult[] = ["runs", "minor", "major", "broken"];

export const REVIEW_RESULTS: Record<ReviewResult, { label: MessageDescriptor; tone: string; Icon: typeof CircleCheck }> = {
  runs: { label: msg`Runs great`, tone: "positive", Icon: CircleCheck },
  minor: { label: msg`Runs well, minor issues`, tone: "minor", Icon: CircleCheck },
  major: { label: msg`Runs poorly, major issues`, tone: "caution", Icon: TriangleAlert },
  broken: { label: msg`Doesn't run`, tone: "negative", Icon: CircleX },
};

export const SHORT_REVIEW_RESULTS: Record<ReviewResult, MessageDescriptor> = {
  runs: msg`Runs great`,
  minor: msg`Minor issues`,
  major: msg`Major issues`,
  broken: msg`Doesn't run`,
};

export const REVIEW_DOT_CLASS: Record<ReviewResult, string> = {
  runs: "bg-green",
  minor: "bg-minor",
  major: "bg-caution",
  broken: "bg-danger",
};

export const REVIEW_TONE_CLASS: Record<ReviewResult, string> = {
  runs: "text-green",
  minor: "text-minor",
  major: "text-caution",
  broken: "text-danger",
};

const AVATAR_TONES = [
  "bg-sky-500/15 text-sky-400 border-sky-500/25",
  "bg-emerald-500/15 text-emerald-400 border-emerald-500/25",
  "bg-violet-500/15 text-violet-400 border-violet-500/25",
  "bg-amber-500/15 text-amber-400 border-amber-500/25",
  "bg-rose-500/15 text-rose-400 border-rose-500/25",
  "bg-cyan-500/15 text-cyan-400 border-cyan-500/25",
];

/** Reviewer avatar image with deterministic tinted monogram circle fallback. */
export function ReviewAvatar({ name, avatar, className = "" }: { name: string; avatar?: string; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const src = staticAvatarUrl(avatar);
  if (src && broken !== src) {
    return (
      <img
        className={`avatar h-8 w-8 shrink-0 rounded-full border border-line object-cover ${className}`.trim()}
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setBroken(src)}
      />
    );
  }
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  const tone = AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
  return (
    <span className={`avatar flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs ${tone} ${className}`.trim()}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Semantic status pill for a single review result (Runs great / Minor issues / Major issues / Doesn't run). */
export function ResultBadge({ result }: { result: ReviewResult }) {
  const { label, tone, Icon } = REVIEW_RESULTS[result];
  return (
    <span
      className={`result-badge ${tone} ${REVIEW_TONE_CLASS[result]} inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[color-mix(in_srgb,currentColor_40%,transparent)] bg-[color-mix(in_srgb,currentColor_10%,transparent)] py-[5px] pr-[11px] pl-2 text-xs font-semibold`}
    >
      <Icon size={15} aria-hidden="true" /> {i18n._(label)}
    </span>
  );
}

const tidyHardware = (name: string) => name.replace(/\((R|TM|C)\)|®|™/gi, "").replace(/\s{2,}/g, " ").trim();

/** Shortens verbose OS labels ("Microsoft Windows 11 Pro" -> "W11") while keeping others intact. */
export const shortOs = (os: string) =>
  tidyHardware(os).replace(/^(Microsoft\s+)?Windows\s*(\d+)(\s+(Home|Pro|Enterprise|Education|N))*\b/i, "W$2");

/** Shortens verbose CPU names ("13th Gen Intel(R) Core(TM) i9-13900K @ 3.00GHz" -> "i9-13900K"). */
export const shortCpu = (cpu: string) =>
  tidyHardware(cpu)
    .replace(/@\s*[\d.]+\s*GHz/i, "")
    .replace(/\b\d+-Core\b/i, "")
    .replace(/\bwith Radeon.*$/i, "")
    .replace(/\b(\d+(?:th|rd|nd|st)\s+Gen)\b/i, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .replace(/^Intel\s+Core\s+(?=(i\d|Ultra))/i, "")
    .replace(/^Intel\s+Core\s+/i, "Core ")
    .replace(/^AMD\s+(?=Ryzen)/i, "")
    .replace(/\bCPU\b/i, "")
    .replace(/\bProcessor\b/i, "CPU")
    .replace(/\s{2,}/g, " ")
    .trim();

/** Shortens verbose GPU names ("NVIDIA GeForce RTX 4070 Laptop GPU" -> "NVIDIA RTX 4070 Laptop"). */
export const shortGpu = (gpu: string) =>
  tidyHardware(gpu)
    .replace(/\bGeForce\s+/i, "")
    .replace(/\bLaptop GPU\b/i, "Laptop")
    .replace(/^(Intel)\s+(.*?)\s*Graphics\b/i, "$1 $2")
    .replace(/\s{2,}/g, " ")
    .trim();

/** Formats hardware specs into concise display parts and preserves full raw parts for hover tooltips. */
export function formatShortSpecs(specs: FeedbackSpecs): { short: string[]; full: string[] } {
  const ram =
    specs.ramGb === undefined
      ? undefined
      : t({ message: `${i18n.number(specs.ramGb)} GB RAM`, comment: "The memory of the computer a player tried an app on" });
  const short = [
    specs.osVersion ? shortOs(specs.osVersion) : undefined,
    specs.cpu ? shortCpu(specs.cpu) : undefined,
    specs.gpu ? shortGpu(specs.gpu) : undefined,
    ram,
  ].filter((p): p is string => Boolean(p));
  const full = [specs.osVersion, specs.cpu, specs.gpu, ram].filter((p): p is string => Boolean(p));
  return { short, full };
}

/** Known handheld / living-room PC devices recognized from hardware specs or review text. */
const DEVICES: [string, RegExp][] = [
  ["Steam Deck", /\bsteam\s*deck\b|custom\s+apu\s+(0405|0932)\b|\bvan\s*gogh\b|\bsephiroth\b/i],
  ["Steam Machine", /\bsteam\s*machine\b/i],
  ["ROG Xbox Ally", /\brog\s+xbox\s+ally\b/i],
  ["ROG Ally", /\brog\s+ally\b/i],
  ["Legion Go", /\blegion\s+go\b/i],
  ["MSI Claw", /\bmsi\s+claw\b/i],
];

/** Recognizes handheld PCs from a review's specs or text so cards can display a compact device chip. */
export function devicesOf(specs?: FeedbackSpecs, body?: string): string[] {
  const hay = [specs?.osVersion, specs?.cpu, specs?.gpu, body].filter(Boolean).join(" ");
  if (!hay) return [];
  const found: string[] = [];
  for (const [name, re] of DEVICES) {
    if (re.test(hay) && !(name === "ROG Ally" && found.includes("ROG Xbox Ally"))) found.push(name);
  }
  return found;
}

/** One-line hardware/OS specs summary attached to a player report (shows recognized handheld chips when present). */
export function SpecsLine({
  specs,
  body,
  specsPublic,
  privateBadgeClassName = "chip",
}: {
  specs?: FeedbackSpecs;
  body?: string;
  specsPublic?: boolean;
  /** Badge class for the "Not shown to other players" tag (defaults to "chip"; website passes "status-badge"). */
  privateBadgeClassName?: string;
}) {
  const devices = devicesOf(specs, body);
  const { short, full } = specs ? formatShortSpecs(specs) : { short: [], full: [] };
  if (!short.length && !devices.length) return null;
  const shortText = short.join(" · ");
  const fullText = full.join(" · ");
  return (
    <p
      className="review-specs mt-3 mb-0 flex flex-wrap items-center gap-2 text-xs text-muted [.review-specs-choice_&]:mt-0"
      title={fullText || undefined}
    >
      {devices.map((device) => (
        <span
          key={device}
          className="review-device-pill inline-flex items-center gap-1 rounded-full border border-line bg-field/80 px-2 py-0.5 text-[11px] font-medium text-fg"
        >
          <Gamepad2 size={12} className="shrink-0 text-accent" aria-hidden="true" />
          {device}
        </span>
      ))}
      {shortText && (
        <span className="inline-flex min-w-0 items-start gap-1.5 leading-snug">
          {devices.length === 0 && <Cpu size={13} className="mt-0.5 shrink-0" aria-hidden="true" />}
          <span className="min-w-0">
            <span className="sr-only">{t({ message: "PC specs:", comment: "Before the computer a player tried an app on" })}</span>
            {shortText}
          </span>
        </span>
      )}
      {specsPublic === false && (
        <span className={`${privateBadgeClassName}`}>
          {t({ message: "Not shown to other players", comment: "On PC specs only the app's developer and the player who shared them can see" })}
        </span>
      )}
    </p>
  );
}

/**
 * Compact "HOW IT RUNS" / "OVERALL HEALTH" panel: score summary, optional top-right verdict pill,
 * 4-color proportional health bar, clickable tier pills (when `onOpen` is provided), and optional CTA link.
 */
export function HowItRunsCard({
  runs,
  issues,
  minor = 0,
  broken,
  onOpen,
  ctaLabel,
  heading,
  verdictBadge = false,
  activeTier,
  hideCta = false,
}: {
  runs: number;
  issues: number;
  minor?: number;
  broken: number;
  /** Called when the user clicks a tier chip or the CTA link. */
  onOpen?: (tier?: ReviewResult) => void;
  /** Optional custom CTA label when reports exist (defaults to "See all player feedback"). */
  ctaLabel?: ReactNode;
  /** Override eyebrow heading (defaults to "HOW IT RUNS"). */
  heading?: ReactNode;
  /** Show an overall verdict badge in the top-right header when reports exist. */
  verdictBadge?: boolean;
  /** Highlights the currently active tier filter chip. */
  activeTier?: ReviewResult | "all";
  /** Omit the bottom CTA button when rendered directly inside the Reviews tab. */
  hideCta?: boolean;
}) {
  const said: Record<ReviewResult, number> = { runs, minor, major: Math.max(0, issues - minor), broken };
  const total = said.runs + issues + said.broken;
  const activeTiers = REVIEW_TIERS.filter((tier) => said[tier] > 0);
  const verdictTier: ReviewResult | null = (() => {
    if (!total) return null;
    const positiveShare = (said.runs + said.minor) / total;
    if (said.runs / total >= 0.65) return "runs";
    if (positiveShare >= 0.65) return "minor";
    if (said.broken / total >= 0.5) return "broken";
    return "major";
  })();
  return (
    <section
      className="panel content-panel how-it-runs rounded-xl border border-line bg-panel p-4 [&_.score]:block [&_.score]:text-sm"
      aria-labelledby="how-it-runs-title"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h2 id="how-it-runs-title" className="eyebrow m-0 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">
          {heading ?? t({ message: "HOW IT RUNS", comment: "Heading beside an app's README: what players said of how it runs" })}
        </h2>
        {verdictBadge && verdictTier && <ResultBadge result={verdictTier} />}
      </div>
      <Score runs={said.runs} issues={issues} minor={minor} broken={said.broken} />
      {total > 0 && (
        <div className="runs-bar mt-2.5 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
          {activeTiers.map((result) => (
            <span
              key={result}
              className={`runs-${REVIEW_RESULTS[result].tone} runs-${result} min-w-[6px] ${REVIEW_DOT_CLASS[result]}`}
              style={{ flexGrow: said[result] }}
            />
          ))}
        </div>
      )}
      {onOpen && activeTiers.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {activeTiers.map((tier) => {
            const selected = activeTier === tier;
            return (
              <button
                key={tier}
                type="button"
                aria-pressed={activeTier !== undefined ? selected : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  selected
                    ? "border-accent bg-accent-soft text-strong"
                    : "border-line bg-field/70 text-text-2 hover:border-line-strong hover:bg-field-hover hover:text-strong"
                }`}
                onClick={() => onOpen(selected ? undefined : tier)}
              >
                <span className={`h-2 w-2 rounded-full ${REVIEW_DOT_CLASS[tier]}`} aria-hidden="true" />
                <span>{i18n._(SHORT_REVIEW_RESULTS[tier])}</span>
                <span className="tabular-nums text-muted">{said[tier]}</span>
              </button>
            );
          })}
        </div>
      )}
      {onOpen && !hideCta && (
        <button type="button" className="text-button text-link mt-2.5 block pt-2 pb-0 text-[13px] text-link hover:underline" onClick={() => onOpen()}>
          {total ? (ctaLabel ?? t`See all player feedback`) : t`Be the first to say how it runs`}
        </button>
      )}
    </section>
  );
}

/**
 * Shared smart filter bar for Player Feedback lists:
 * Row 1: clickable tier filter pills + Newest/Oldest sort
 * Row 2: optional OS filter, installed-version filter, written-note filter, developer-replied filter, and Reset.
 */
export function FeedbackFilterBar({
  counts,
  total,
  tierFilter,
  onTierChange,
  showSmartFilters,
  sortOrder,
  onSortChange,
  myOs,
  myOsOnly,
  onMyOsToggle,
  myVersionLabel,
  myVersionOnly,
  onMyVersionToggle,
  writtenOnly,
  onWrittenToggle,
  hasReplies,
  repliedOnly,
  onRepliedToggle,
  similarPcOnly,
  onSimilarPcToggle,
  hasFixed,
  hideFixed,
  onHideFixedToggle,
  globalFilters,
  onGlobalFiltersToggle,
  hasAnyFilter,
  onReset,
  collapsible = false,
  tiersShown = false,
  open = true,
  onOpenChange,
  activeCount = 0,
}: {
  counts: Record<ReviewResult, number>;
  total: number;
  tierFilter: ReviewResult | "all";
  onTierChange: (tier: ReviewResult | "all") => void;
  showSmartFilters?: boolean;
  sortOrder?: "newest" | "oldest";
  onSortChange?: (order: "newest" | "oldest") => void;
  myOs?: string;
  myOsOnly?: boolean;
  onMyOsToggle?: () => void;
  myVersionLabel?: string;
  myVersionOnly?: boolean;
  onMyVersionToggle?: () => void;
  writtenOnly?: boolean;
  onWrittenToggle?: () => void;
  hasReplies?: boolean;
  repliedOnly?: boolean;
  onRepliedToggle?: () => void;
  similarPcOnly?: boolean;
  onSimilarPcToggle?: () => void;
  hasFixed?: boolean;
  hideFixed?: boolean;
  onHideFixedToggle?: () => void;
  globalFilters?: boolean;
  onGlobalFiltersToggle?: () => void;
  hasAnyFilter?: boolean;
  onReset?: () => void;
  /** Collapse filter pills behind a compact Filters button beside the sort control (right-click clears active filters). */
  collapsible?: boolean;
  /** With `collapsible`: keeps the result pills on a row of their own above the Filters button, not behind it. */
  tiersShown?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  activeCount?: number;
}) {
  if (total <= 0) return null;
  const MyOsIcon = (myOs && OS_ICONS[myOs]) || Monitor;
  const myOsLabel = myOs ? OS_NAMES[myOs] : undefined;

  const sortButton = showSmartFilters && sortOrder && onSortChange && (
    <button
      type="button"
      aria-label={t`Sort feedback`}
      onClick={() => onSortChange(sortOrder === "newest" ? "oldest" : "newest")}
      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-panel px-3 py-1 text-xs font-medium text-strong transition-colors hover:border-line-strong hover:bg-field focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      {sortOrder === "newest" ? (
        <ArrowDownWideNarrow size={14} className="shrink-0 text-muted" aria-hidden="true" />
      ) : (
        <ArrowUpNarrowWide size={14} className="shrink-0 text-muted" aria-hidden="true" />
      )}
      <span>{sortOrder === "newest" ? t`Newest first` : t`Oldest first`}</span>
    </button>
  );

  const tierPills = (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t`Filter feedback by result`}>
      <button
        type="button"
        aria-pressed={tierFilter === "all"}
        onClick={() => onTierChange("all")}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
          tierFilter === "all"
            ? "border-accent bg-accent-soft text-strong"
            : "border-line bg-panel text-text-2 hover:border-line-strong hover:text-strong"
        }`}
      >
        {t`All`}
        <span className="tabular-nums text-muted">{total}</span>
      </button>
      {REVIEW_TIERS.filter((tier) => counts[tier] > 0).map((tier) => (
        <button
          key={tier}
          type="button"
          aria-pressed={tierFilter === tier}
          onClick={() => onTierChange(tierFilter === tier ? "all" : tier)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
            tierFilter === tier
              ? "border-accent bg-accent-soft text-strong"
              : "border-line bg-panel text-text-2 hover:border-line-strong hover:text-strong"
          }`}
        >
          <span className={`h-2 w-2 rounded-full ${REVIEW_DOT_CLASS[tier]}`} aria-hidden="true" />
          <span>{i18n._(SHORT_REVIEW_RESULTS[tier])}</span>
          <span className="tabular-nums text-muted">{counts[tier]}</span>
        </button>
      ))}
    </div>
  );

  const smartPills = showSmartFilters && (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t`Additional feedback filters`}>
      {myOsLabel && onMyOsToggle && (
        <button
          type="button"
          aria-pressed={Boolean(myOsOnly)}
          onClick={onMyOsToggle}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
            myOsOnly ? "border-accent bg-accent-soft text-strong" : "border-line bg-panel/70 text-text-2 hover:border-line-strong hover:text-strong"
          }`}
        >
          <MyOsIcon size={12} aria-hidden="true" />
          <span>{t`${myOsLabel} only`}</span>
        </button>
      )}
      {myVersionLabel && onMyVersionToggle && (
        <button
          type="button"
          aria-pressed={Boolean(myVersionOnly)}
          onClick={onMyVersionToggle}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
            myVersionOnly ? "border-accent bg-accent-soft text-strong" : "border-line bg-panel/70 text-text-2 hover:border-line-strong hover:text-strong"
          }`}
        >
          <PackageCheck size={12} aria-hidden="true" />
          <span>{t`My version`}</span>
          <span className="tabular-nums text-muted">{myVersionLabel}</span>
        </button>
      )}
      {onWrittenToggle && (
        <button
          type="button"
          aria-pressed={Boolean(writtenOnly)}
          onClick={onWrittenToggle}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
            writtenOnly ? "border-accent bg-accent-soft text-strong" : "border-line bg-panel/70 text-text-2 hover:border-line-strong hover:text-strong"
          }`}
        >
          <MessageSquare size={12} aria-hidden="true" />
          {t`With note`}
        </button>
      )}
      {hasReplies && onRepliedToggle && (
        <button
          type="button"
          aria-pressed={Boolean(repliedOnly)}
          onClick={onRepliedToggle}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
            repliedOnly ? "border-accent bg-accent-soft text-strong" : "border-line bg-panel/70 text-text-2 hover:border-line-strong hover:text-strong"
          }`}
        >
          <BadgeCheck size={12} aria-hidden="true" />
          {t`Developer replied`}
        </button>
      )}
      {onSimilarPcToggle && (
        <button
          type="button"
          aria-pressed={Boolean(similarPcOnly)}
          onClick={onSimilarPcToggle}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
            similarPcOnly ? "border-accent bg-accent-soft text-strong" : "border-line bg-panel/70 text-text-2 hover:border-line-strong hover:text-strong"
          }`}
        >
          <Cpu size={12} aria-hidden="true" />
          {myOs === "android" || myOs === "ios" ? t`Similar device` : t`Similar PC`}
        </button>
      )}
      {hasFixed && onHideFixedToggle && (
        <button
          type="button"
          aria-pressed={Boolean(hideFixed)}
          onClick={onHideFixedToggle}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
            hideFixed ? "border-accent bg-accent-soft text-strong" : "border-line bg-panel/70 text-text-2 hover:border-line-strong hover:text-strong"
          }`}
        >
          <EyeOff size={12} aria-hidden="true" />
          {t`Hide fixed`}
        </button>
      )}
      {onGlobalFiltersToggle && (
        <button
          type="button"
          aria-pressed={Boolean(globalFilters)}
          onClick={onGlobalFiltersToggle}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
            globalFilters ? "border-accent bg-accent-soft text-strong" : "border-line bg-panel/70 text-text-2 hover:border-line-strong hover:text-strong"
          }`}
          title={t`Keep these filters across every app page`}
        >
          <Globe size={12} aria-hidden="true" />
          {t`Remember filters`}
        </button>
      )}
      {hasAnyFilter && onReset && (
        <button type="button" className="text-button text-link px-1.5 py-1 text-xs" onClick={onReset}>
          {t`Reset`}
        </button>
      )}
    </div>
  );

  if (collapsible) {
    return (
      <div className="flex flex-col gap-2.5">
        {tiersShown && tierPills}
        {/* With the results shown, too few reviews for the other filters leave nothing to open. */}
        {(!tiersShown || showSmartFilters) && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-expanded={open}
                title={activeCount > 0 && onReset ? t`Filter reviews (right-click to clear)` : t`Filter reviews`}
                onClick={() => onOpenChange?.(!open)}
                onContextMenu={(e) => {
                  if (activeCount > 0 && onReset) {
                    e.preventDefault();
                    onReset();
                  }
                }}
                className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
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
              {hasAnyFilter && onReset && !open && (
                <button type="button" className="text-button text-link py-1 text-xs hover:underline" onClick={onReset}>
                  {t`Reset`}
                </button>
              )}
            </div>
            {sortButton}
          </div>
        )}
        {open && (!tiersShown || showSmartFilters) && (
          <div className="flex flex-col gap-2 rounded-xl border border-line bg-bg/50 p-3">
            {!tiersShown && tierPills}
            {smartPills}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {tierPills}
        {sortButton}
      </div>
      {smartPills}
    </div>
  );
}

/** The counts of each result as buttons that show those reviews: a way in to the list, not a filter with a choice of its own. */
export function ReviewTierButtons({ said, onOpen }: { said: Record<ReviewResult, number>; onOpen: (tier: ReviewResult) => void }) {
  const tiers = REVIEW_TIERS.filter((tier) => said[tier] > 0);
  if (!tiers.length) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {tiers.map((tier) => {
        const label = i18n._(SHORT_REVIEW_RESULTS[tier]);
        const count = said[tier];
        return (
          <button
            key={tier}
            type="button"
            aria-label={t({ message: `Show ${label} reviews (${count})`, comment: "Button: opens an app's reviews with one result, as Show Minor issues reviews (3)" })}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line bg-field px-2 py-[3px] text-[11px] leading-4 font-medium whitespace-nowrap text-text-2 transition-colors hover:border-line-strong hover:bg-field-hover hover:text-strong focus-visible:outline-2 focus-visible:outline-accent"
            onClick={() => onOpen(tier)}
          >
            <span className={`h-2 w-2 rounded-full ${REVIEW_DOT_CLASS[tier]}`} aria-hidden="true" />
            <span>{label}</span>
            <span className="tabular-nums text-muted">{count}</span>
          </button>
        );
      })}
    </div>
  );
}
