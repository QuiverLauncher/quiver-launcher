/**
 * Shared Quiver Membership (Quiver Plus, Quiver Pro, Quiver Max + compact Free bar) UI.
 * Consumed by both quiverlauncher.com and Quiver Launcher via `@quiverlauncher/ui/membership`.
 * Pure Tailwind CSS v4 + semantic theme tokens (no Convex hooks or Tauri IPC).
 */
import { useState, type ReactNode } from "react";
import { ArrowRight, Check, Cloud, Diamond, Gem, Sparkles } from "lucide-react";
import { t } from "@lingui/core/macro";

export type MembershipTier = "free" | "plus" | "pro" | "max";
export type PaidTier = "plus" | "pro" | "max";
export type BillingInterval = "month" | "year";

export interface MembershipArt {
  plusSrc?: string;
  proSrc?: string;
  maxSrc?: string;
}

export interface MembershipUsageSummary {
  /** Bytes currently stored across the signed-in user's cloud saves. */
  usedBytes: number;
  /** Total cloud-save allowance in bytes for the user's current tier. */
  limitBytes: number;
  /** Per-app backup retention limit for the user's current tier. */
  keepPerApp: number;
  /** Apps at or within 1 backup of the per-app retention limit, highest copy count first. */
  cappedApps?: { name: string; copies: number }[];
}

export interface MembershipPlansProps {
  /** The signed-in user's active tier, or undefined when signed out. */
  currentTier?: MembershipTier;
  /** The signed-in user's active billing interval, if subscribed. */
  currentInterval?: BillingInterval | null;
  /** Where the current membership comes from, if any. */
  source?: "stripe" | "patreon" | "none";
  /** Whether the viewer is currently signed in (controls the signed-out usage CTA). */
  signedIn?: boolean;
  /** Live Cloud Saves usage for the signed-in account, shown above the plans as a limit indicator. */
  usage?: MembershipUsageSummary | null;
  /** Called when a signed-out visitor clicks the prompt to sign in and inspect their Cloud Saves usage. */
  onSignIn?: () => void;
  /** Billing cycle currently being processed (disables buttons and shows busy state). */
  busyKey?: string | null;
  /** Whether direct checkout is currently available (shows preview state when false). */
  checkoutAvailable?: boolean;
  /** Paths/URLs to the Plus, Pro, and Max emblem icons (defaults to `/membership/quiver-{plus,pro,max}.webp`). */
  art?: MembershipArt;
  /** Shown when an active legacy Patreon supporter is viewing plans and qualifies for the 30-day overlap trial. */
  patreonMigration?: {
    tierName: string | null;
    trialDays: number;
  } | null;
  /** Called when the user selects a paid tier + billing interval. */
  onSelectPlan?: (tier: PaidTier, interval: BillingInterval) => void;
  /** Called when an existing Stripe subscriber chooses a different tier or billing interval directly in-site. */
  onSwitchPlan?: (tier: PaidTier, interval: BillingInterval) => void;
  /** Called when an existing Stripe subscriber wants to manage their active plan. */
  onManageBilling?: () => void;
  /** Optional custom note below the cards (e.g. launcher opening the website). */
  ctaNote?: ReactNode;
  /** Compact density for narrower containers such as Launcher Settings. */
  compact?: boolean;
}

const DEFAULT_ART: Required<MembershipArt> = {
  plusSrc: "/membership/quiver-plus.webp",
  proSrc: "/membership/quiver-pro.webp",
  maxSrc: "/membership/quiver-max.webp",
};

function artForTier(tier: PaidTier, art?: MembershipArt): string {
  if (tier === "max") return art?.maxSrc ?? DEFAULT_ART.maxSrc;
  if (tier === "pro") return art?.proSrc ?? DEFAULT_ART.proSrc;
  return art?.plusSrc ?? DEFAULT_ART.plusSrc;
}

function tierLabel(tier: PaidTier, compact = false): string {
  if (tier === "max") return compact ? t`Max` : t`Quiver Max`;
  if (tier === "pro") return compact ? t`Pro` : t`Quiver Pro`;
  return compact ? t`Plus` : t`Quiver Plus`;
}

/** High-DPI Pure Material Craft emblem for Plus, Pro, or Max (with graceful icon fallback). */
export function MembershipEmblem({
  tier,
  size = 20,
  art,
  className = "",
  decorative = true,
}: {
  tier: PaidTier;
  size?: number;
  art?: MembershipArt;
  className?: string;
  decorative?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const src = artForTier(tier, art);
  const label = tierLabel(tier);

  if (failed) {
    if (tier === "max") {
      return (
        <Diamond
          size={size}
          className={`shrink-0 text-strong ${className}`.trim()}
          aria-hidden={decorative || undefined}
        />
      );
    }
    if (tier === "pro") {
      return (
        <Gem
          size={size}
          className={`shrink-0 text-accent ${className}`.trim()}
          aria-hidden={decorative || undefined}
        />
      );
    }
    return (
      <Sparkles
        size={size}
        className={`shrink-0 text-accent ${className}`.trim()}
        aria-hidden={decorative || undefined}
      />
    );
  }

  return (
    <img
      src={src}
      alt={decorative ? "" : label}
      width={size}
      height={size}
      decoding="async"
      aria-hidden={decorative || undefined}
      onError={() => setFailed(true)}
      className={`shrink-0 object-contain select-none ${className}`.trim()}
      style={{ width: size, height: size }}
    />
  );
}

/** Official Quiver crown-and-quiver vector mark (`quiver-mark.svg`), razor-sharp at 11-18px. */
export function QuiverMarkGlyph({
  size = 13,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="-384 8.7 768 768"
      fill="currentColor"
      aria-hidden="true"
      className={`shrink-0 ${className}`.trim()}
    >
      <path d="M-8.57 51.72 A9 9 0 0 1 8.57 51.72 L126.84 420.42 L356.03 277.03 A9 9 0 0 1 369.03 288.32 L295.32 453.9 A4 4 0 0 1 292.55 456.18 L0.88 521.8 A4 4 0 0 1 -0.88 521.8 L-292.55 456.18 A4 4 0 0 1 -295.32 453.9 L-369.03 288.32 A9 9 0 0 1 -356.03 277.03 L-126.84 420.42 Z" />
      <path d="M-268.56 509.28 A5 5 0 0 1 -262.7 502.89 L0 562 L262.7 502.89 A5 5 0 0 1 268.56 509.28 L231.66 625.81 A6 6 0 0 1 228.87 629.23 L2.93 755.76 A6 6 0 0 1 -2.93 755.76 L-228.87 629.23 A6 6 0 0 1 -231.66 625.81 Z" />
    </svg>
  );
}

/** Optional glowing avatar ring utility for Pro & Max members (Style 3 tiered profile presence). */
export function membershipAvatarRingClass(
  tier?: MembershipTier | null,
  size: "sm" | "md" = "md",
): string {
  if (size === "sm") {
    if (tier === "max") {
      return "ring-[1.5px] ring-strong/85 ring-offset-1 ring-offset-bg shadow-[0_0_8px_color-mix(in_srgb,var(--strong)_40%,transparent)]";
    }
    if (tier === "pro") {
      return "ring-[1.5px] ring-accent ring-offset-1 ring-offset-bg shadow-[0_0_8px_color-mix(in_srgb,var(--accent)_45%,transparent)]";
    }
    return "";
  }
  if (tier === "max") {
    return "ring-2 ring-strong/90 ring-offset-2 ring-offset-card shadow-[0_0_15px_color-mix(in_srgb,var(--strong)_48%,transparent)]";
  }
  if (tier === "pro") {
    return "ring-2 ring-accent ring-offset-2 ring-offset-card shadow-[0_0_12px_color-mix(in_srgb,var(--accent)_52%,transparent)]";
  }
  return "";
}

/**
 * Tiered sculpted profile badge pill (Style 3): official vector Quiver mark + crafted
 * sapphire-glass / luminous cobalt / obsidian-diamond crystal finishes so Plus, Pro,
 * and Max escalate unmistakably with crisp light/white text on every tier.
 */
export function MembershipTierBadge({
  tier,
  size = "sm",
  compact = false,
  className = "",
}: {
  tier: PaidTier;
  size?: "sm" | "md";
  compact?: boolean;
  /** Kept for backwards compatibility; badges use the crisp official vector Quiver mark. */
  art?: MembershipArt;
  className?: string;
}) {
  const pad =
    size === "md"
      ? "px-2.5 py-[5px] text-[12px]"
      : "px-2 py-[3px] text-[11px]";
  const iconSize = size === "md" ? 13 : 11;
  const tone =
    tier === "max"
      ? "border-strong/80 bg-[linear-gradient(135deg,color-mix(in_srgb,var(--strong)_20%,var(--bg))_0%,var(--bg)_52%,color-mix(in_srgb,var(--strong)_14%,var(--bg))_100%)] text-strong shadow-[inset_0_1px_0_color-mix(in_srgb,var(--strong)_50%,transparent),0_0_16px_-2px_color-mix(in_srgb,var(--strong)_45%,transparent)]"
      : tier === "pro"
        ? "border-accent/80 bg-[linear-gradient(135deg,var(--accent)_0%,color-mix(in_srgb,var(--accent)_68%,var(--bg))_100%)] text-strong shadow-[inset_0_1px_0_color-mix(in_srgb,var(--strong)_38%,transparent),0_2px_12px_-2px_color-mix(in_srgb,var(--accent)_58%,transparent)]"
        : "border-accent/35 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--accent)_18%,var(--bg))_0%,color-mix(in_srgb,var(--accent)_9%,var(--bg))_100%)] text-accent shadow-[inset_0_1px_0_color-mix(in_srgb,var(--accent)_22%,transparent)]";
  return (
    <span
      data-surface="dark"
      className={`inline-flex items-center gap-1 rounded-full border font-semibold tracking-[0.04em] leading-none uppercase ${pad} ${tone} ${className}`.trim()}
    >
      <QuiverMarkGlyph size={iconSize} />
      <span>{tierLabel(tier, compact)}</span>
    </span>
  );
}

/**
 * Compact membership status & upgrade card for Account, Cloud saves, and Launcher Settings.
 */
export function MembershipSummaryCard({
  tier,
  source = "none",
  storageText,
  renewalText,
  cancelAtPeriodEnd,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondary,
  busy,
}: {
  tier: MembershipTier;
  source?: "stripe" | "patreon" | "none";
  storageText: ReactNode;
  renewalText?: ReactNode;
  cancelAtPeriodEnd?: boolean;
  actionLabel: ReactNode;
  onAction: () => void;
  secondaryLabel?: ReactNode;
  onSecondary?: () => void;
  busy?: boolean;
}) {
  const paid = tier !== "free";
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-4 rounded-[12px] border p-4 ${
        tier === "max"
          ? "border-strong/30 bg-panel"
          : tier === "pro" || tier === "plus"
            ? "border-accent/40 bg-panel"
            : "border-line bg-panel"
      }`}
    >
      <div className="min-w-[min(100%,14rem)] flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          {paid ? (
            <MembershipTierBadge tier={tier} size="md" />
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-strong">
              <Cloud size={15} className="text-accent" aria-hidden="true" />
              {t`Free plan`}
            </span>
          )}
          {source === "patreon" && (
            <span className="rounded-full border border-caution/35 bg-caution/10 px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-caution uppercase">
              {t`Legacy Patreon`}
            </span>
          )}
          {cancelAtPeriodEnd && (
            <span className="rounded-full border border-line bg-field px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
              {t`Ends soon`}
            </span>
          )}
        </div>
        <p className="m-0 text-[13px] text-fg">{storageText}</p>
        {renewalText && (
          <p className="m-0 text-[12px] text-muted">{renewalText}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {secondaryLabel && onSecondary && (
          <button
            type="button"
            disabled={busy}
            onClick={onSecondary}
            className="inline-flex h-[36px] cursor-pointer items-center gap-1.5 rounded-[8px] border border-line bg-field px-4 text-[13px] font-semibold text-fg transition-colors hover:border-line-strong hover:text-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            {secondaryLabel}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={onAction}
          className={`inline-flex h-[36px] cursor-pointer items-center gap-1.5 rounded-[8px] px-4 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 ${
            paid
              ? "border border-line bg-field text-fg hover:border-line-strong hover:text-strong"
              : "bg-accent text-on-accent hover:bg-link"
          }`}
        >
          <span>{actionLabel}</span>
          {!paid && <ArrowRight size={14} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}

/** Whisper-subtle procedural noise tile to break up 8-bit dark-mode radial gradient banding. */
const DITHER_NOISE_BG =
  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 160 160' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E\")";

/**
 * Seamless sculpted always-dark spotlight top zone that integrates the emblem, title,
 * tagline, and hero price into one cohesive focal point without a hard horizontal cut.
 */
function TierHeroZone({
  tier,
  art,
  eyebrow,
  title,
  tagline,
  price,
  strikePrice,
  billingNote,
  active,
}: {
  tier: PaidTier;
  art?: MembershipArt;
  eyebrow?: ReactNode;
  title: string;
  tagline: string;
  price: string;
  strikePrice?: string;
  billingNote: string;
  active: boolean;
}) {
  const topBar =
    tier === "max"
      ? "bg-[linear-gradient(90deg,transparent_6%,color-mix(in_srgb,var(--strong)_92%,transparent)_50%,transparent_94%)] shadow-[0_0_14px_color-mix(in_srgb,var(--strong)_55%,transparent)]"
      : tier === "pro"
        ? "bg-[linear-gradient(90deg,transparent_6%,var(--accent)_50%,transparent_94%)]"
        : "bg-[linear-gradient(90deg,transparent_14%,color-mix(in_srgb,var(--accent)_45%,transparent)_50%,transparent_86%)]";

  const spotlight =
    tier === "max"
      ? "bg-[radial-gradient(ellipse_94%_76%_at_50%_30%,color-mix(in_srgb,var(--strong)_19%,transparent)_0%,color-mix(in_srgb,var(--strong)_9%,transparent)_36%,color-mix(in_srgb,var(--strong)_2.5%,transparent)_68%,transparent_100%)]"
      : tier === "pro"
        ? "bg-[radial-gradient(ellipse_92%_75%_at_50%_30%,color-mix(in_srgb,var(--accent)_24%,transparent)_0%,color-mix(in_srgb,var(--accent)_11%,transparent)_36%,color-mix(in_srgb,var(--accent)_3%,transparent)_68%,transparent_100%)]"
        : "bg-[radial-gradient(ellipse_88%_72%_at_50%_30%,color-mix(in_srgb,var(--accent)_12%,transparent)_0%,color-mix(in_srgb,var(--accent)_5%,transparent)_38%,color-mix(in_srgb,var(--accent)_1.5%,transparent)_68%,transparent_100%)]";

  const emblemSize = tier === "max" ? 114 : tier === "pro" ? 110 : 104;

  return (
    <div
      data-surface="dark"
      className="relative flex flex-col items-center overflow-hidden bg-[linear-gradient(180deg,var(--bg)_0%,var(--bg)_68%,var(--card)_100%)] px-6 pt-5 pb-6 text-center"
    >
      <div
        className={`pointer-events-none absolute inset-0 ${spotlight}`}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.038] mix-blend-overlay"
        style={{ backgroundImage: DITHER_NOISE_BG }}
        aria-hidden="true"
      />
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] ${topBar}`}
        aria-hidden="true"
      />
      <div className="relative mb-2 flex h-[22px] items-center justify-center gap-2">
        {eyebrow}
        {active && (
          <span className="rounded-full border border-accent/45 bg-accent-soft px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-accent uppercase">
            {t`Active`}
          </span>
        )}
      </div>
      <div className="relative flex h-[118px] items-center justify-center">
        <MembershipEmblem
          tier={tier}
          size={emblemSize}
          art={art}
          decorative={false}
        />
      </div>
      <h2 className="relative m-0 mt-2.5 text-[22px] leading-[1.2] font-bold tracking-[-0.01em] text-strong">
        {title}
      </h2>
      <p className="relative m-0 mt-1 max-w-[230px] text-[12px] leading-[1.4] text-muted">
        {tagline}
      </p>
      <div className="relative mt-5 flex items-baseline justify-center gap-1.5">
        <span className="text-[38px] leading-none font-bold tracking-[-0.02em] text-strong">
          {price}
        </span>
        {strikePrice && (
          <span className="text-[14px] text-muted line-through">
            {strikePrice}
          </span>
        )}
        <span className="text-[12px] text-muted">{t`/ mo USD`}</span>
      </div>
      <p className="relative m-0 mt-1.5 text-[12px] text-muted">
        {billingNote}
      </p>
    </div>
  );
}

function StorageCallout({
  amount,
  multiplier,
  tier,
}: {
  amount: string;
  multiplier: string;
  tier: PaidTier;
}) {
  const boxTone =
    tier === "max"
      ? "border-strong/35 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--strong)_9%,var(--field)),var(--field))] shadow-[inset_0_1px_0_color-mix(in_srgb,var(--strong)_16%,transparent)]"
      : tier === "pro"
        ? "border-accent/40 bg-accent-soft"
        : "border-line bg-field/65";
  const badgeTone =
    tier === "max"
      ? "border border-strong/70 bg-bg text-strong shadow-[0_0_10px_-2px_color-mix(in_srgb,var(--strong)_45%,transparent)]"
      : tier === "pro"
        ? "bg-accent text-on-accent"
        : "border border-accent/35 bg-accent-soft text-accent";

  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-[8px] border px-3.5 py-2.5 ${boxTone}`}
    >
      <div className="flex items-baseline gap-1.5">
        <span className="text-[16px] font-bold text-strong">{amount}</span>
        <span className="text-[12px] text-muted">{t`Cloud Saves`}</span>
      </div>
      <span
        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-[0.04em] ${badgeTone}`}
      >
        {multiplier}
      </span>
    </div>
  );
}

function FeatureRow({
  children,
  tier = "plus",
}: {
  children: ReactNode;
  tier?: PaidTier;
}) {
  const iconColor =
    tier === "max"
      ? "text-strong"
      : tier === "pro"
        ? "text-accent"
        : "text-accent/80";
  return (
    <li className="flex items-start gap-2.5 text-[13px] leading-[1.45] text-fg">
      <Check
        size={15}
        className={`mt-[2px] shrink-0 ${iconColor}`}
        aria-hidden="true"
      />
      <span>{children}</span>
    </li>
  );
}

const KB = 1024;
const MB = 1024 * KB;
const GB = 1024 * MB;

function formatStorageSize(bytes: number): string {
  const safe = Math.max(0, bytes);
  if (safe === 0) return "0 MB";
  if (safe >= GB) {
    const val = safe / GB;
    return `${Number.isInteger(val) ? val : val.toFixed(1).replace(/\.0$/, "")} GB`;
  }
  if (safe >= MB) {
    const val = safe / MB;
    return `${val >= 100 || Number.isInteger(val) ? Math.round(val) : val.toFixed(1).replace(/\.0$/, "")} MB`;
  }
  return `${Math.max(1, Math.round(safe / KB))} KB`;
}

/**
 * Signed-in Cloud Saves usage meter shown above the tier cards so players can see
 * how close they are to their current storage or per-app backup limit.
 */
function CloudUsageUpsellCard({
  tier,
  usage,
}: {
  tier: MembershipTier;
  usage: MembershipUsageSummary;
}) {
  const usedBytes = Math.max(0, usage.usedBytes);
  const limitBytes = Math.max(1, usage.limitBytes);
  const ratio = usedBytes / limitBytes;
  const pct = Math.min(100, Math.round(ratio * 100));
  const remaining = Math.max(0, limitBytes - usedBytes);
  const usedText = formatStorageSize(usedBytes);
  const limitText = formatStorageSize(limitBytes);
  const leftText = formatStorageSize(remaining);
  const keepPerApp = usage.keepPerApp;

  const atCapApps = (usage.cappedApps ?? []).filter(
    (app) => app.copies >= keepPerApp,
  );
  const nearCapApps = (usage.cappedApps ?? []).filter(
    (app) => app.copies >= Math.max(1, keepPerApp - 1),
  );
  const topCapApp = atCapApps[0] ?? nearCapApps[0];

  const isFull = usedBytes >= limitBytes;
  const isCritical = isFull || pct >= 90;
  const isWarm = !isCritical && (pct >= 70 || atCapApps.length > 0);

  const cardBorder = isCritical
    ? "border-danger/45 bg-panel"
    : isWarm
      ? "border-caution/45 bg-panel"
      : "border-line bg-panel";
  const barFill = isCritical
    ? "bg-danger"
    : isWarm
      ? "bg-caution"
      : "bg-accent";
  const pillTone = isCritical
    ? "border-danger/40 bg-danger/10 text-danger"
    : isWarm
      ? "border-caution/40 bg-caution/10 text-caution"
      : "border-line bg-field text-muted";

  const statusPill = isFull
    ? t`Storage full`
    : isCritical
      ? t`Almost full · ${leftText} left`
      : pct >= 70
        ? t`${pct}% full · ${leftText} left`
        : atCapApps.length === 1
          ? t`1 app at backup cap`
          : atCapApps.length > 1
            ? t`${atCapApps.length} apps at backup cap`
            : t`${leftText} left`;

  let headline: string;
  if (tier === "free") {
    headline = t`Your Free Cloud Saves`;
  } else if (tier === "plus") {
    headline = t`Your Quiver Plus Cloud Saves`;
  } else if (tier === "pro") {
    headline = t`Your Quiver Pro Cloud Saves`;
  } else {
    headline = t`Your Quiver Max Cloud Saves`;
  }

  let guidance: string;
  if (tier === "free") {
    if (isFull) {
      guidance = t`You've hit your ${limitText} Free limit. New backups pause until you free space or upgrade — Quiver Plus gives you 2 GB (8×), or go Pro for 10 GB (40×).`;
    } else if (pct >= 70) {
      guidance = t`You're at ${pct}% of your ${limitText} Free limit (${leftText} left). Upgrade to Quiver Plus for 2 GB (8×) and 15 backups per app.`;
    } else if (atCapApps.length === 1 && topCapApp) {
      const appName = topCapApp.name;
      guidance = t`${appName} hit your ${keepPerApp}-backup limit — older saves rotate out until you upgrade to 15, 30, or 50 backups per app.`;
    } else if (atCapApps.length > 1) {
      const count = atCapApps.length;
      guidance = t`${count} apps hit your ${keepPerApp}-backup limit — older saves rotate out until you upgrade to 15, 30, or 50 backups per app.`;
    } else if (nearCapApps.length > 0 && topCapApp) {
      const appName = topCapApp.name;
      const copies = topCapApp.copies;
      guidance = t`${appName} is at ${copies} of ${keepPerApp} backups. Upgrade for up to 50 backups per app and up to 25 GB (100×) of storage.`;
    } else {
      guidance = t`You're using ${pct}% of your ${limitText} Free limit (${keepPerApp} backups kept per app). Upgrade anytime for up to 100× more space.`;
    }
  } else if (tier === "plus") {
    if (isFull || pct >= 70) {
      guidance = t`You're at ${pct}% of your ${limitText} Quiver Plus limit (${leftText} left). Upgrade to Quiver Pro for 10 GB and 30 backups per app.`;
    } else if (atCapApps.length > 0 && topCapApp) {
      const appName = topCapApp.name;
      guidance = t`${appName} reached your ${keepPerApp}-backup limit. Quiver Pro doubles retention to 30 backups per app with 10 GB of storage.`;
    } else {
      guidance = t`You're using ${pct}% of your ${limitText} Quiver Plus storage (${leftText} left) with ${keepPerApp} backups per app.`;
    }
  } else if (tier === "pro") {
    if (isFull || pct >= 70) {
      guidance = t`You're at ${pct}% of your ${limitText} Quiver Pro limit (${leftText} left). Upgrade to Quiver Max for 25 GB and 50 backups per app.`;
    } else if (atCapApps.length > 0 && topCapApp) {
      const appName = topCapApp.name;
      guidance = t`${appName} reached your ${keepPerApp}-backup limit. Quiver Max expands retention to 50 backups per app with 25 GB of storage.`;
    } else {
      guidance = t`You're using ${pct}% of your ${limitText} Quiver Pro storage (${leftText} left) with ${keepPerApp} backups per app.`;
    }
  } else {
    guidance = t`You're using ${pct}% of your ${limitText} Quiver Max storage (${leftText} left) with ${keepPerApp} backups per app.`;
  }

  const barWidth = usedBytes > 0 ? Math.max(2, Math.min(100, ratio * 100)) : 0;

  return (
    <div
      className={`rounded-[12px] border px-4 py-3.5 ${cardBorder}`}
      aria-label={t`Your Cloud Saves usage`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <Cloud size={15} className="shrink-0 text-accent" aria-hidden="true" />
          <span className="font-semibold text-strong">{headline}</span>
          {tier !== "free" && (
            <MembershipTierBadge tier={tier} size="sm" compact />
          )}
          <span className="text-muted" aria-hidden="true">
            ·
          </span>
          <span className="font-medium text-fg">
            {t`${usedText} of ${limitText} used`}
          </span>
        </div>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.04em] ${pillTone}`}
        >
          {statusPill}
        </span>
      </div>

      <div
        className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-field"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={t`Cloud Saves storage used`}
      >
        <span
          className={`block h-full rounded-full transition-[width] duration-300 ${barFill}`}
          style={{ width: `${barWidth}%` }}
        />
      </div>

      <p className="m-0 mt-2 text-[12px] leading-[1.45] text-muted">
        {guidance}
      </p>
    </div>
  );
}

/**
 * Compact signed-out callout inviting existing players to sign in and see how close
 * they are to their Cloud Saves storage and per-app backup limits.
 */
function SignedOutUsageBanner({ onSignIn }: { onSignIn: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-line bg-panel px-4 py-3">
      <div className="flex min-w-0 items-center gap-2.5 text-[13px]">
        <Cloud size={15} className="shrink-0 text-accent" aria-hidden="true" />
        <p className="m-0 text-fg">
          <strong className="font-semibold text-strong">
            {t`Already using Cloud Saves?`}
          </strong>{" "}
          <span className="text-muted">
            {t`Sign in to see how close you are to your storage and backup limits.`}
          </span>
        </p>
      </div>
      <button
        type="button"
        onClick={onSignIn}
        className="inline-flex h-[32px] shrink-0 cursor-pointer items-center gap-1.5 rounded-[8px] border border-line-strong bg-field px-3.5 text-[12px] font-semibold text-strong transition-colors hover:border-accent hover:bg-button-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span>{t`Sign in to check usage`}</span>
        <ArrowRight size={13} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * Tailored three-column Quiver Membership showcase (Plus, Pro [Popular], Max)
 * with seamless always-dark spotlight headers, storage multiplier callouts,
 * live Style 3 badge & avatar ring community preview, Monthly/Yearly toggle,
 * and single-line Free reassurance bar.
 */
export function MembershipPlans({
  currentTier,
  currentInterval = null,
  source = "none",
  signedIn,
  usage = null,
  onSignIn,
  busyKey = null,
  checkoutAvailable = true,
  art,
  patreonMigration,
  onSelectPlan,
  onSwitchPlan,
  onManageBilling,
  ctaNote,
  compact = false,
}: MembershipPlansProps) {
  const [interval, setInterval] = useState<BillingInterval>("month");
  const yearly = interval === "year";

  const isStripePaid =
    source === "stripe" && currentTier && currentTier !== "free";
  const anyBusy = Boolean(busyKey);
  const sameSelection = (tier: PaidTier) =>
    currentTier === tier &&
    (currentInterval === null || currentInterval === interval);

  const plusPrice = yearly ? "$3" : "$4";
  const proPrice = yearly ? "$7" : "$9";
  const maxPrice = yearly ? "$12" : "$15";
  const trialDays = patreonMigration?.trialDays ?? 30;
  const legacyTier = patreonMigration?.tierName;
  const isSignedIn = signedIn ?? Boolean(currentTier || usage);

  return (
    <div className="mx-auto max-w-[900px] space-y-6">
      {usage ? (
        <CloudUsageUpsellCard tier={currentTier ?? "free"} usage={usage} />
      ) : (
        !isSignedIn &&
        onSignIn && <SignedOutUsageBanner onSignIn={onSignIn} />
      )}

      {patreonMigration && (
        <div
          className="rounded-[12px] border border-accent/40 bg-accent-soft p-4 text-[13px] leading-[1.5] text-fg"
          role="status"
        >
          <p className="m-0 font-semibold text-strong">
            {t`Moving from Patreon? Switch with ${trialDays} days free`}
          </p>
          <p className="m-0 mt-1 text-text-2">
            {legacyTier
              ? t`Your ${legacyTier} Patreon support is still honored. Start Quiver Plus, Pro, or Max below to get ${trialDays} days free while you cancel on Patreon, with no double billing.`
              : t`Your Patreon support is still honored. Start Quiver Plus, Pro, or Max below to get ${trialDays} days free while you cancel on Patreon, with no double billing.`}
          </p>
        </div>
      )}

      {/* Monthly / Yearly billing toggle */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <div
          role="group"
          aria-label={t`Billing cycle`}
          className="inline-flex items-center gap-1 rounded-[12px] border border-line bg-panel p-1"
        >
          <button
            type="button"
            aria-pressed={!yearly}
            onClick={() => setInterval("month")}
            className={`inline-flex h-[32px] cursor-pointer items-center rounded-[8px] px-4 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              !yearly
                ? "bg-field text-strong"
                : "bg-transparent text-muted hover:text-fg"
            }`}
          >
            {t`Monthly`}
          </button>
          <button
            type="button"
            aria-pressed={yearly}
            onClick={() => setInterval("year")}
            className={`inline-flex h-[32px] cursor-pointer items-center gap-2 rounded-[8px] px-4 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              yearly
                ? "bg-field text-strong"
                : "bg-transparent text-muted hover:text-fg"
            }`}
          >
            <span>{t`Yearly`}</span>
            <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-on-accent uppercase">
              {t`Save up to 25%`}
            </span>
          </button>
        </div>
      </div>

      {/* Three-column tailored paid tier grid: Plus, Pro (Hero Elevated), Max (Diamond Sovereign) */}
      <div
        className={`grid items-stretch gap-5 pt-2 ${
          compact
            ? "grid-cols-1 lg:grid-cols-3"
            : "grid-cols-1 md:grid-cols-3"
        }`}
      >
        {/* QUIVER PLUS */}
        <article className="relative flex flex-col overflow-hidden rounded-[16px] border border-line bg-card transition-[border-color,transform] duration-200 hover:border-line-strong">
          <TierHeroZone
            tier="plus"
            art={art}
            title={t`Quiver Plus`}
            tagline={t`Everyday cloud saves across your devices`}
            price={plusPrice}
            strikePrice={yearly ? "$4" : undefined}
            billingNote={
              yearly
                ? t`Billed $36 yearly · save 25%`
                : t`Billed monthly · cancel anytime`
            }
            active={currentTier === "plus"}
          />
          <div className="flex flex-1 flex-col px-5 pt-2 pb-5">
            <StorageCallout amount="2 GB" multiplier="8×" tier="plus" />

            <ul className="m-0 mt-5 flex flex-1 list-none flex-col gap-2.5 p-0">
              <FeatureRow tier="plus">{t`15 backups kept per app`}</FeatureRow>
              <FeatureRow tier="plus">{t`Plus profile badge`}</FeatureRow>
              <FeatureRow tier="plus">{t`Quiver Plus Discord role`}</FeatureRow>
            </ul>

            <div className="mt-6">
              {isStripePaid ? (
                <button
                  type="button"
                  disabled={anyBusy}
                  onClick={() => {
                    if (sameSelection("plus") || !onSwitchPlan) {
                      onManageBilling?.();
                    } else {
                      onSwitchPlan("plus", interval);
                    }
                  }}
                  className="inline-flex h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-[8px] border border-line-strong bg-field px-4 text-[13px] font-semibold text-strong transition-colors hover:border-accent hover:bg-button-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-65"
                >
                  {busyKey === `plus:${interval}`
                    ? t`Updating plan…`
                    : busyKey === "portal"
                      ? t`Opening billing…`
                      : sameSelection("plus")
                        ? t`Manage Quiver Plus`
                        : !onSwitchPlan
                          ? t`Switch plan in billing`
                          : currentTier === "plus"
                            ? yearly
                              ? t`Switch to Yearly`
                              : t`Switch to Monthly`
                            : t`Switch to Plus`}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={anyBusy || !checkoutAvailable || !onSelectPlan}
                  onClick={() => onSelectPlan?.("plus", interval)}
                  className="inline-flex h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-[8px] border border-line-strong bg-field px-4 text-[13px] font-semibold text-strong transition-colors hover:border-accent hover:bg-button-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-75"
                >
                  {busyKey === `plus:${interval}`
                    ? t`Opening checkout…`
                    : !checkoutAvailable
                      ? t`Coming soon`
                      : patreonMigration
                        ? t`Switch to Plus (30 days free)`
                        : t`Choose Plus`}
                </button>
              )}
            </div>
          </div>
        </article>

        {/* QUIVER PRO (Hero elevated anchor — One Light Rule) */}
        <article className="relative flex flex-col overflow-hidden rounded-[16px] border border-accent bg-card shadow-[0_24px_56px_-18px_color-mix(in_srgb,var(--accent)_42%,transparent)] md:-translate-y-2.5">
          <TierHeroZone
            tier="pro"
            art={art}
            eyebrow={
              <span className="rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-on-accent uppercase shadow-[0_2px_10px_color-mix(in_srgb,var(--accent)_45%,transparent)]">
                {t`Most popular`}
              </span>
            }
            title={t`Quiver Pro`}
            tagline={t`Plenty of room for big libraries & multi-device play`}
            price={proPrice}
            strikePrice={yearly ? "$9" : undefined}
            billingNote={
              yearly
                ? t`Billed $84 yearly · save 22%`
                : t`Billed monthly · cancel anytime`
            }
            active={currentTier === "pro"}
          />
          <div className="flex flex-1 flex-col px-5 pt-2 pb-5">
            <StorageCallout amount="10 GB" multiplier="40×" tier="pro" />

            <ul className="m-0 mt-5 flex flex-1 list-none flex-col gap-2.5 p-0">
              <FeatureRow tier="pro">{t`30 backups kept per app`}</FeatureRow>
              <FeatureRow tier="pro">
                {t`Pro profile badge & avatar ring`}
              </FeatureRow>
              <FeatureRow tier="pro">{t`Quiver Pro Discord role`}</FeatureRow>
            </ul>

            <div className="mt-6">
              {isStripePaid ? (
                <button
                  type="button"
                  disabled={anyBusy}
                  onClick={() => {
                    if (sameSelection("pro") || !onSwitchPlan) {
                      onManageBilling?.();
                    } else {
                      onSwitchPlan("pro", interval);
                    }
                  }}
                  className="inline-flex h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-[8px] bg-accent px-4 text-[13px] font-semibold text-on-accent shadow-[inset_0_1px_0_color-mix(in_srgb,var(--strong)_35%,transparent)] transition-colors hover:bg-link focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-65"
                >
                  {busyKey === `pro:${interval}`
                    ? t`Updating plan…`
                    : busyKey === "portal"
                      ? t`Opening billing…`
                      : sameSelection("pro")
                        ? t`Manage Quiver Pro`
                        : !onSwitchPlan
                          ? t`Switch plan in billing`
                          : currentTier === "pro"
                            ? yearly
                              ? t`Switch to Yearly`
                              : t`Switch to Monthly`
                            : currentTier === "plus"
                              ? t`Upgrade to Pro`
                              : t`Switch to Pro`}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={anyBusy || !checkoutAvailable || !onSelectPlan}
                  onClick={() => onSelectPlan?.("pro", interval)}
                  className="inline-flex h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-[8px] bg-accent px-4 text-[13px] font-semibold text-on-accent shadow-[inset_0_1px_0_color-mix(in_srgb,var(--strong)_35%,transparent)] transition-colors hover:bg-link focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-85"
                >
                  {busyKey === `pro:${interval}`
                    ? t`Opening checkout…`
                    : !checkoutAvailable
                      ? t`Coming soon`
                      : patreonMigration
                        ? t`Switch to Pro (30 days free)`
                        : t`Choose Pro`}
                </button>
              )}
            </div>
          </div>
        </article>

        {/* QUIVER MAX (Pure obsidian-and-diamond apex tier with neutral white crystal glow) */}
        <article className="relative flex flex-col overflow-hidden rounded-[16px] border border-strong/45 bg-card shadow-[inset_0_1px_0_color-mix(in_srgb,var(--strong)_45%,transparent),0_22px_56px_-18px_color-mix(in_srgb,var(--strong)_26%,transparent)] transition-[border-color] duration-200 hover:border-strong/75">
          <TierHeroZone
            tier="max"
            art={art}
            eyebrow={
              <span className="rounded-full border border-strong/75 bg-[linear-gradient(135deg,color-mix(in_srgb,var(--strong)_20%,var(--bg))_0%,var(--bg)_60%,color-mix(in_srgb,var(--strong)_14%,var(--bg))_100%)] px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-strong uppercase shadow-[inset_0_1px_0_color-mix(in_srgb,var(--strong)_45%,transparent),0_0_14px_-2px_color-mix(in_srgb,var(--strong)_42%,transparent)]">
                {t`100× storage`}
              </span>
            }
            title={t`Quiver Max`}
            tagline={t`Maximum capacity for collectors & top supporters`}
            price={maxPrice}
            strikePrice={yearly ? "$15" : undefined}
            billingNote={
              yearly
                ? t`Billed $144 yearly · save 20%`
                : t`Billed monthly · cancel anytime`
            }
            active={currentTier === "max"}
          />
          <div className="flex flex-1 flex-col px-5 pt-2 pb-5">
            <StorageCallout amount="25 GB" multiplier="100×" tier="max" />

            <ul className="m-0 mt-5 flex flex-1 list-none flex-col gap-2.5 p-0">
              <FeatureRow tier="max">{t`50 backups kept per app`}</FeatureRow>
              <FeatureRow tier="max">
                {t`Max diamond badge & avatar ring`}
              </FeatureRow>
              <FeatureRow tier="max">{t`Quiver Max Discord role`}</FeatureRow>
            </ul>

            <div className="mt-6">
              {isStripePaid ? (
                <button
                  type="button"
                  disabled={anyBusy}
                  onClick={() => {
                    if (sameSelection("max") || !onSwitchPlan) {
                      onManageBilling?.();
                    } else {
                      onSwitchPlan("max", interval);
                    }
                  }}
                  className="inline-flex h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-[8px] border border-strong/70 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--strong)_16%,var(--bg)),color-mix(in_srgb,var(--strong)_7%,var(--bg)))] px-4 text-[13px] font-semibold text-strong shadow-[inset_0_1px_0_color-mix(in_srgb,var(--strong)_38%,transparent),0_6px_22px_-6px_color-mix(in_srgb,var(--strong)_34%,transparent)] transition-[border-color,opacity] hover:border-strong hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-75"
                >
                  {busyKey === `max:${interval}`
                    ? t`Updating plan…`
                    : busyKey === "portal"
                      ? t`Opening billing…`
                      : sameSelection("max")
                        ? t`Manage Quiver Max`
                        : !onSwitchPlan
                          ? t`Upgrade in billing`
                          : currentTier === "max"
                            ? yearly
                              ? t`Switch to Yearly`
                              : t`Switch to Monthly`
                            : t`Upgrade to Max`}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={anyBusy || !checkoutAvailable || !onSelectPlan}
                  onClick={() => onSelectPlan?.("max", interval)}
                  className="inline-flex h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-[8px] border border-strong/70 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--strong)_16%,var(--bg)),color-mix(in_srgb,var(--strong)_7%,var(--bg)))] px-4 text-[13px] font-semibold text-strong shadow-[inset_0_1px_0_color-mix(in_srgb,var(--strong)_38%,transparent),0_6px_22px_-6px_color-mix(in_srgb,var(--strong)_34%,transparent)] transition-[border-color,opacity] hover:border-strong hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-85"
                >
                  {busyKey === `max:${interval}`
                    ? t`Opening checkout…`
                    : !checkoutAvailable
                      ? t`Coming soon`
                      : patreonMigration
                        ? t`Switch to Max (30 days free)`
                        : t`Choose Max`}
                </button>
              )}
            </div>
          </div>
        </article>
      </div>

      {/* Live in-context community preview of the sculpted Style 3 badges & avatar rings */}
      <div className="rounded-[12px] border border-line bg-panel px-5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="m-0 text-[13px] font-semibold text-strong">
            {t`How your badge & avatar ring appear`}
          </p>
          <p className="m-0 text-[12px] text-muted">
            {t`Across discussions, your profile, and Quiver Launcher`}
          </p>
        </div>
        <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {(
            [
              {
                tier: "plus" as const,
                initial: "P",
                name: "PixelFox",
                sample: t`Cloud saves synced straight to my Steam Deck.`,
              },
              {
                tier: "pro" as const,
                initial: "Z",
                name: "ZeroFrame",
                sample: t`120 FPS widescreen with zero stutters.`,
              },
              {
                tier: "max" as const,
                initial: "N",
                name: "NightShift64",
                sample: t`Backed up my whole retro library with room to spare.`,
              },
            ] as const
          ).map((row) => (
            <div
              key={row.tier}
              className="flex items-start gap-3 rounded-[8px] border border-line bg-card px-3.5 py-3"
            >
              <span
                className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-field text-[12px] font-semibold text-strong ${membershipAvatarRingClass(row.tier)}`.trim()}
                aria-hidden="true"
              >
                {row.initial}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[13px] font-semibold text-strong">
                    {row.name}
                  </span>
                  <MembershipTierBadge tier={row.tier} size="sm" compact />
                </div>
                <p className="m-0 mt-1 text-[12px] leading-[1.4] text-muted">
                  {row.sample}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Single-line Free tier reassurance strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-line bg-panel px-4 py-3 text-[13px]">
        <div className="flex flex-wrap items-center gap-2 text-fg">
          <span className="inline-flex items-center gap-1.5 font-semibold text-strong">
            <Cloud size={15} className="text-accent" aria-hidden="true" />
            {t`Free forever`}
          </span>
          <span className="text-muted" aria-hidden="true">
            ·
          </span>
          <span>{t`250 MB Cloud Saves (1×)`}</span>
          <span className="text-muted" aria-hidden="true">
            ·
          </span>
          <span>{t`5 backups per app`}</span>
          <span className="text-muted" aria-hidden="true">
            ·
          </span>
          <span className="text-muted">{t`Full launcher & catalog`}</span>
        </div>
        {currentTier === "free" ? (
          <span className="rounded-full border border-line bg-field px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
            {t`Current plan`}
          </span>
        ) : (
          <span className="text-[12px] text-muted">{t`Included with every account`}</span>
        )}
      </div>

      <p className="m-0 text-center text-[12px] text-muted">
        {ctaNote ??
          t`Cancel anytime. Cancelling never deletes your existing cloud saves.`}
      </p>
    </div>
  );
}
