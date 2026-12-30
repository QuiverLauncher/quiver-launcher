/**
 * What players say about how an app runs, as on the website's Player feedback
 * tab: the list, and sharing your own (signed in; anyone can start, and
 * signing in comes first).
 */
import { useEffect, useRef, useState } from "react";
import { BadgeCheck, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, GitBranch, Github, Gitlab, History, Lightbulb, MessageSquare, MessageSquarePlus, Pencil, Smile, TriangleAlert } from "lucide-react";
import { msg, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { MessageDescriptor } from "@lingui/core";
import { i18n } from "@quiverlauncher/i18n";
import { ApiError, tierOf, type Entry, type Feedback, type FeedbackSpecs, type FeedbackTier, type Page, type Release } from "@quiverlauncher/api";
import { OS_NAMES, PlatformIcons, Score, fullDate } from "@quiverlauncher/ui";
import {
  FeedbackFilterBar,
  HowItRunsCard,
  ReviewTierButtons,
  SHORT_REVIEW_RESULTS,
  REVIEW_RESULTS as RESULTS,
  REVIEW_TIERS as TIERS,
  REVIEW_TONE_CLASS,
  ResultBadge,
  ReviewAvatar,
  SpecsLine,
  devicesOf,
} from "@quiverlauncher/ui/feedback";
import { useLauncher } from "./store";
import { useAccount } from "./account";
import { providerName, type Source } from "./detail";
import { NOTE_LIMIT, NOT_SURE, clearDraft, missing, readDraft, saveDraft } from "./reviewDraft";
import { moveFocus } from "./spatial";
import { pcSpecs } from "./specs";
import { FIRST_REVIEWS, answer, appKey, forgetKey, keptAnswer } from "./app-memory";
import { bare, versionLabel } from "./versions";

export { ResultBadge, SpecsLine };
export type Result = FeedbackTier;
/** What the player asked to do: give feedback with this answer, or edit what they gave. */
export type Intent = Result | "edit";

/**
 * Applies a saved review's tier change to an entry's rating counts immediately so Overall Health,
 * the hero score, and library cards reflect the change right away instead of waiting on CDN/catalog caches.
 */
export function withReviewRatingDelta(
  entry: Entry,
  previous: Feedback | undefined,
  nextTier: Result,
  nextBody: string,
): Entry {
  const wasCounted = Boolean(previous && !previous.moderatorHidden && !previous.underReview && !previous.fixed);
  // Mirrors convex/reviews.ts: rewording a review that was auto-hidden stays hidden until moderation finishes.
  const staysHidden = Boolean(previous?.underReview && nextBody.trim());
  let recommended = entry.recommended ?? 0;
  let reportIssues = entry.reportIssues ?? 0;
  let reportMinor = entry.reportMinor ?? 0;
  let reportBroken = entry.reportBroken ?? 0;
  const apply = (tier: Result, delta: 1 | -1) => {
    if (tier === "runs") recommended = Math.max(0, recommended + delta);
    else if (tier === "broken") reportBroken = Math.max(0, reportBroken + delta);
    else {
      reportIssues = Math.max(0, reportIssues + delta);
      if (tier === "minor") reportMinor = Math.max(0, reportMinor + delta);
    }
  };
  if (wasCounted && previous) apply(tierOf(previous), -1);
  if (!staysHidden) apply(nextTier, 1);
  return {
    ...entry,
    recommended,
    reportIssues,
    reportMinor,
    reportBroken,
    changedAt: Math.max(entry.changedAt ?? 0, Date.now()),
  };
}

/**
 * Merges live authenticated `mine` reviews over the CDN-cached review list so a player immediately sees
 * their newly submitted or edited review without waiting for the 60s CDN flush.
 */
export function mergeLiveOwnReviews(list: Feedback[] | undefined, mine: Feedback[] | undefined): Feedback[] | undefined {
  if (list === undefined) return undefined;
  const visibleMine = (mine ?? []).filter((r) => !r.moderatorHidden && !r.underReview);
  if (!visibleMine.length) return list;
  const byId = new Map(visibleMine.map((r) => [r.id, r]));
  const seen = new Set<string>();
  const merged = list.map((r) => {
    const live = byId.get(r.id);
    if (!live) return r;
    seen.add(r.id);
    return live;
  });
  const added = visibleMine.filter((r) => !seen.has(r.id));
  return added.length ? [...added, ...merged] : merged;
}

/** Why others can't see the player's own feedback, if they can't. */
const ownStatus = (own: Feedback) =>
  own.moderatorHidden
    ? t`A moderator hid your feedback, so others can't see it.`
    : own.underReview
      ? t`Your feedback is waiting for a moderator to review it before others can see it.`
      : null;

/** The release a player tried, among the facts under their name. */
const testedOn = (version: string) => t({ message: `tested on ${version}`, comment: "Under a player's name on their feedback, after the date and platform" });

/** Normalizes a GPU name to its vendor + model family so "Similar PC" matches comparable hardware. */
function gpuFamily(gpu: string | undefined): string | null {
  if (!gpu) return null;
  const g = gpu.toLowerCase();
  const num = g.match(/\b(\d{3,5})\b/)?.[1];
  if (/nvidia|geforce|rtx|gtx/.test(g)) return num ? `nvidia:${num.slice(0, 2)}` : "nvidia";
  if (/radeon|amd/.test(g)) return num ? `amd:${num.slice(0, 2)}` : "amd";
  if (/intel|arc|iris|uhd/.test(g)) return num ? `intel:${num.slice(0, 2)}` : "intel";
  if (/apple\s+m\d/.test(g)) return g.match(/apple\s+m\d/)?.[0] ?? "apple";
  return null;
}

const GLOBAL_FILTERS_KEY = "quiver-review-filters-global";
const REVIEWS_PAGE_SIZE = 8;
const LONG_REVIEW_CHARS = 240;

const REVIEW_ACCENT_BORDER: Record<Result, string> = {
  runs: "border-l-green/60",
  minor: "border-l-minor/60",
  major: "border-l-caution/65",
  broken: "border-l-danger/65",
};

/** Tracks whether the viewport has room for the 2-column masonry reviews grid (no duplicate DOM nodes). */
function useTwoColumnReviews() {
  const [wide, setWide] = useState(() => (typeof window !== "undefined" ? window.matchMedia("(min-width: 1280px)").matches : true));
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(min-width: 1280px)");
    const onChange = () => setWide(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return wide;
}

/** Distributes reviews into two height-balanced vertical columns so short and long reviews pack cleanly with zero empty voids. */
function splitMasonryColumns(items: readonly Feedback[]): [Feedback[], Feedback[]] {
  const left: Feedback[] = [];
  const right: Feedback[] = [];
  let leftWeight = 0;
  let rightWeight = 0;
  for (const r of items) {
    const bodyLen = Math.min(r.body.trim().length, LONG_REVIEW_CHARS + 40);
    const weight =
      88 +
      (bodyLen > 0 ? 22 + bodyLen * 0.42 : 0) +
      (r.specs ? 30 : 0) +
      (r.replies?.length ? r.replies.length * 74 : 0) +
      (r.fixed || r.disputed ? 24 : 0);
    if (leftWeight <= rightWeight) {
      left.push(r);
      leftWeight += weight;
    } else {
      right.push(r);
      rightWeight += weight;
    }
  }
  return [left, right];
}

/** Single review card with semantic left accent, compact header, readable clamped body, and zero empty stretching. */
function ReviewCard({ review, isOwn, ownAvatar }: { review: Feedback; isOwn: boolean; ownAvatar?: string }) {
  const [expanded, setExpanded] = useState(false);
  const tier = tierOf(review);
  const body = review.body.trim();
  const isLong = body.length > LONG_REVIEW_CHARS || body.split("\n").length > 4;
  const hasSpecs = Boolean(review.specs || devicesOf(review.specs, review.body).length > 0);
  return (
    <article
      className={`review flex flex-col gap-2.5 rounded-xl border border-line border-l-[3px] bg-bg/50 p-3.5 transition-colors hover:border-line-strong/90 ${REVIEW_ACCENT_BORDER[tier]}`}
      tabIndex={0}
    >
      <div className="review-header flex items-start justify-between gap-2.5">
        <div className="review-author flex min-w-0 items-center gap-2.5">
          <ReviewAvatar name={review.author} avatar={isOwn ? ownAvatar : review.avatar} />
          <div className="flex min-w-0 flex-col">
            <strong className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-strong">
              <span className="truncate">{review.author}</span>
              {isOwn && (
                <span className="you-tag rounded-full bg-[var(--you-bg)] px-[7px] py-px text-[10px] font-semibold text-[var(--you-fg)]">
                  <Trans comment="Tag by the player's own name on their feedback">You</Trans>
                </span>
              )}
            </strong>
            <small className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span>{fullDate(review.createdAt)}</span>
                {review.platform && (
                  <span className="inline-flex items-center gap-1" title={OS_NAMES[review.platform]}>
                    <span aria-hidden="true">·</span>
                    <PlatformIcons os={[review.platform]} />
                    <span className="sr-only">{OS_NAMES[review.platform]}</span>
                  </span>
                )}
              </span>
              {review.version && (
                <span
                  className="inline-flex items-center gap-1 rounded bg-field px-1.5 py-px text-[10.5px] font-medium whitespace-nowrap text-text-2"
                  title={testedOn(review.version)}
                >
                  <History size={10} className="shrink-0 text-muted" aria-hidden="true" />
                  <span>{versionLabel(review.version)}</span>
                </span>
              )}
            </small>
          </div>
        </div>
        <div className="shrink-0">
          <ResultBadge result={tier} />
        </div>
      </div>

      {body && (
        <div className="flex flex-col items-start gap-1">
          <p
            className={`review-body m-0 whitespace-pre-wrap text-[13px] leading-[1.6] text-fg/90 [overflow-wrap:anywhere] ${
              isLong && !expanded ? "line-clamp-4" : ""
            }`}
          >
            {body}
          </p>
          {isLong && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="text-[11.5px] font-medium text-accent hover:underline"
            >
              {expanded ? <Trans>Show less</Trans> : <Trans>Read more</Trans>}
            </button>
          )}
        </div>
      )}

      {hasSpecs && (
        <div className="border-t border-line/60 pt-2 [&_.review-specs]:mt-0">
          <SpecsLine specs={review.specs} body={review.body} specsPublic={review.specsPublic} />
        </div>
      )}

      {review.fixed && (
        <p className="fixed-note m-0 flex items-center gap-1.5 text-xs text-green">
          <CircleCheck size={13} className="shrink-0" aria-hidden /> {t`The developer says ${review.fixed.version} fixed this.`}
        </p>
      )}
      {!review.fixed && review.disputed && (
        <p className="fixed-note disputed m-0 flex items-center gap-1.5 text-xs text-caution">
          <TriangleAlert size={13} className="shrink-0" aria-hidden /> <Trans>Its author says it's still broken after the last fix.</Trans>
        </p>
      )}

      {!!review.replies?.length && (
        <div className="review-replies flex flex-col gap-2 rounded-lg border border-green/20 bg-green/5 px-3 py-2.5">
          {review.replies.map((reply) => (
            <div key={reply.id} className="review-reply">
              <div className="review-reply-head flex flex-wrap items-center gap-1.5 text-xs">
                <ReviewAvatar name={reply.author} avatar={reply.avatar} className="size-5 text-[10px]" />
                <strong className="text-strong">{reply.author}</strong>
                <span className="developer-tag inline-flex items-center gap-[3px] rounded-full bg-[color-mix(in_srgb,var(--green)_16%,transparent)] px-[7px] py-px text-[10.5px] font-semibold text-green">
                  <BadgeCheck size={11} aria-hidden /> <Trans comment="Tag on a reply from the app's verified developer">Developer</Trans>
                </span>
                <small className="text-[11px] text-muted">{fullDate(reply.createdAt)}</small>
              </div>
              <p className="mt-1 mb-0 whitespace-pre-wrap text-[12.5px] leading-relaxed text-fg/85 [overflow-wrap:anywhere]">{reply.body}</p>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}
type SavedFilters = { myOsOnly?: boolean; myVersionOnly?: boolean; writtenOnly?: boolean; repliedOnly?: boolean; similarPcOnly?: boolean; hideFixed?: boolean; sortOrder?: "newest" | "oldest" };
function readGlobalFilters(): SavedFilters | null {
  try {
    const raw = localStorage.getItem(GLOBAL_FILTERS_KEY);
    return raw ? (JSON.parse(raw) as SavedFilters) : null;
  } catch {
    return null;
  }
}

/**
 * The player's own feedback on an app, one for each platform they said how it ran on, newest first (`mine`), and the
 * newest (`own`): undefined while loading, none signed out.
 */
export function useOwnFeedback(entry: Entry, on: boolean) {
  const { user, ownReviews } = useAccount();
  const [mine, setMine] = useState<Feedback[] | undefined>();
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!on || !user) {
      setMine([]);
      return;
    }
    let live = true;
    ownReviews(entry.id).then(
      (r) => live && setMine(r),
      () => live && setMine([]),
    );
    return () => void (live = false);
  }, [entry.id, user?.id, on, round]); // eslint-disable-line react-hooks/exhaustive-deps
  return { own: mine && (mine[0] ?? null), mine, refresh: () => setRound((r) => r + 1) };
}

/** Issues tracker URL for an upstream repository host (GitLab uses `/-/issues`, others use `/issues`). */
function issuesUrlFor(source: Source): string {
  const base = source.url.replace(/\/+$/, "");
  return source.provider === "gitlab" ? `${base}/-/issues` : `${base}/issues`;
}

/** Beside the other tabs, as on the website: one tap to say how it ran. */
export function ReportPrompt({ entry, count, own, onShare }: { entry: Entry; count: number; own: Feedback | null | undefined; onShare: (intent: Intent) => void }) {
  const { user } = useAccount();
  if (user && readDraft(user.id, entry.id))
    return (
      <section className="panel report-prompt done draft flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-panel px-5 py-[18px] [.feedback-box_&]:absolute [.feedback-box_&]:top-[calc(100%+8px)] [.feedback-box_&]:right-0 [.feedback-box_&]:w-[max(100%,340px)] [.feedback-box_&]:rounded-xl [.feedback-box_&]:bg-panel [.feedback-box_&]:shadow-[0_18px_40px_var(--shadow)]">
        <p className="m-0 inline-flex items-center gap-2 text-[13px]">
          <Pencil size={16} className="shrink-0 text-caution" aria-hidden /> <Trans>Your feedback isn't shared yet. What you wrote is still here.</Trans>
        </p>
        <button type="button" className="text-button py-2 text-xs text-link hover:underline" onClick={() => onShare("edit")}>
          <Trans>Finish your feedback</Trans>
        </button>
      </section>
    );
  if (own)
    return (
      <section className="panel report-prompt done flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-panel px-5 py-[18px] [.feedback-box_&]:absolute [.feedback-box_&]:top-[calc(100%+8px)] [.feedback-box_&]:right-0 [.feedback-box_&]:w-[max(100%,340px)] [.feedback-box_&]:rounded-xl [.feedback-box_&]:bg-panel [.feedback-box_&]:shadow-[0_18px_40px_var(--shadow)]">
        <p className="m-0 inline-flex items-center gap-2 text-[13px]">
          <CircleCheck size={16} className="shrink-0 text-green" aria-hidden /> {ownStatus(own) ?? t`Thanks for sharing how it ran.`}
        </p>
        <button type="button" className="text-button py-2 text-xs text-link hover:underline" onClick={() => onShare("edit")}>
          <Trans>Update your feedback</Trans>
        </button>
      </section>
    );
  return (
    <section
      className="panel report-prompt rounded-lg border border-[var(--prompt-line)] bg-[linear-gradient(160deg,var(--prompt-bg),var(--panel)_70%)] px-5 py-[18px] [.feedback-box_&]:absolute [.feedback-box_&]:top-[calc(100%+8px)] [.feedback-box_&]:right-0 [.feedback-box_&]:w-[max(100%,340px)] [.feedback-box_&]:rounded-xl [.feedback-box_&]:border-line-strong [.feedback-box_&]:bg-panel [.feedback-box_&]:bg-none [.feedback-box_&]:shadow-[0_18px_40px_var(--shadow)]"
      aria-label={t`How did it run`}
    >
      <h2 className="m-0 mb-1 text-base font-semibold">
        <Trans>Played it? How did it run?</Trans>
      </h2>
      <p className="muted m-0 mb-3.5 text-xs text-muted">{count ? t`Your feedback helps the next player know what to expect.` : t`Nobody has said yet. Be the first.`}</p>
      <div className="report-prompt-answers grid gap-2">
        {TIERS.map((result) => (
          <button
            key={result}
            type="button"
            className={`report-answer ${RESULTS[result].tone} ${REVIEW_TONE_CLASS[result]} block rounded-lg border border-[color-mix(in_srgb,currentColor_40%,transparent)] bg-[color-mix(in_srgb,currentColor_10%,transparent)] px-3 py-[9px] text-left text-[13px] font-semibold transition-colors duration-150 hover:bg-[color-mix(in_srgb,currentColor_20%,transparent)] focus-visible:bg-[color-mix(in_srgb,currentColor_20%,transparent)]`}
            onClick={() => onShare(result)}
          >
            {
              {
                runs: t`Runs great`,
                minor: t({ message: "Minor issues", comment: "Answer to “How did it run?”: it runs well, with minor issues" }),
                major: t({ message: "Major issues", comment: "Answer to “How did it run?”: it runs poorly, with major issues" }),
                broken: t`Doesn't run`,
              }[result]
            }
          </button>
        ))}
      </div>
    </section>
  );
}

/**
 * Beside an app's page, on every tab: what players said of how it runs (all of it is on the Reviews tab under
 * it); opened, the player's own say (ReportPrompt), which closes again once they've answered, the tab's form taking it from there.
 * Closed to start with, so the page's top stays simple, unless the player left feedback unfinished, which it shows to
 * come back to.
 */
export function FeedbackBox({
  entry,
  count,
  own,
  onShare,
  activeTier,
  onOpen,
}: {
  activeTier: Result | "all";
  onOpen: (tier?: Result) => void;
  entry: Entry;
  count: number;
  own: Feedback | null | undefined;
  onShare: (intent: Intent) => void;
}) {
  const { user } = useAccount();
  const [open, setOpen] = useState(() => Boolean(user && readDraft(user.id, entry.id)));
  const box = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  // Escape or Back closes it, ahead of the page going back. Not from under a dialog or menu, or on a page covered by another.
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !box.current?.getClientRects().length || document.querySelector('[role="dialog"], [role="menu"], .menu.floating')) return;
      e.stopImmediatePropagation();
      if (box.current.contains(document.activeElement)) toggle.current?.focus({ preventScroll: true });
      setOpen(false);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [open]);
  const name = entry.projectName;
  return (
    <section
      ref={box}
      className="panel feedback-box relative z-[3] rounded-[10px] border border-line-strong bg-[color-mix(in_srgb,var(--panel)_88%,transparent)] py-1.5 pr-2 pl-3 backdrop-blur-[6px] [.app-backdrop.has-art_&]:border-white/22 [.app-backdrop.has-art_&]:bg-[rgb(12_17_25/0.66)] [.app-backdrop.has-art_&]:text-[#f3f7fb] [.app-backdrop.has-art_&]:backdrop-blur-[8px] [.app-backdrop.has-art_&_.score.positive]:text-[#4ade80] [.app-backdrop.has-art_&_.score.minor]:text-[#86efac] [.app-backdrop.has-art_&_.score.caution]:text-[#fbbf24] [.app-backdrop.has-art_&_.score.negative]:text-[#f87171] [.app-backdrop.has-art_&_.score_small]:text-[#cbd5e1]"
      data-open={open || undefined}
      aria-label={t`What players said`}
    >
      <div className="feedback-box-head flex items-center gap-3 [&_.score]:min-w-0 [&_.score]:flex-1 [&_.score]:text-[13px]">
        {count ? (
          <ReviewTierButtons
            said={{ runs: entry.recommended, minor: entry.reportMinor ?? 0, major: entry.reportIssues - (entry.reportMinor ?? 0), broken: entry.reportBroken }}
            activeTier={activeTier}
            onOpen={(tier) => {
              setOpen(false);
              onOpen(tier);
            }}
          />
        ) : (
          <Score runs={entry.recommended} issues={entry.reportIssues} minor={entry.reportMinor} broken={entry.reportBroken} />
        )}
        <button
          ref={toggle}
          type="button"
          className="feedback-box-toggle grid h-[30px] w-[30px] shrink-0 self-start place-items-center rounded-lg bg-field p-0 text-text-3 hover:bg-field-hover hover:text-strong focus-visible:bg-field-hover focus-visible:text-strong"
          aria-expanded={open}
          aria-label={open ? t`Hide your feedback for ${name}` : t`Say how ${name} ran for you`}
          title={open ? t`Hide` : t`Say how it ran for you`}
          onClick={() => setOpen(!open)}
        >
          <ChevronDown size={18} className={`transition-transform duration-[160ms] ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
      </div>
      {open && <ReportPrompt entry={entry} count={count} own={own} onShare={(intent) => (setOpen(false), onShare(intent))} />}
    </section>
  );
}

export function FeedbackTab({
  entry,
  source,
  releases,
  own,
  mine,
  onSaved,
  intent,
  onIntentDone,
  onShare,
  tierFilter,
  setTierFilter,
  reviewList,
  onOpen,
  removedFromCatalog = false,
}: {
  entry: Entry;
  /** Upstream repository source for the Ideas & Issues card. */
  source?: Source | null;
  /** The releases loaded so far, to say which one was tested. */
  releases: Release[] | undefined;
  own: Feedback | null | undefined;
  /** All the player's feedback on it, one for each platform, newest first (useOwnFeedback). */
  mine: Feedback[] | undefined;
  onSaved: () => void;
  intent: Intent | null;
  onIntentDone: () => void;
  onShare: (intent: Intent) => void;
  tierFilter: Result | "all";
  setTierFilter: (tier: Result | "all") => void;
  reviewList: React.RefObject<HTMLDivElement | null>;
  onOpen: (tier?: Result) => void;
  /** True when the app is no longer listed in the Quiver catalog (404). */
  removedFromCatalog?: boolean;
}) {
  const { client, config, installs, cache } = useLauncher();
  const { user } = useAccount();
  const install = installs[entry.id];
  const installedVersion = install && !install.local && install.version ? install.version : undefined;
  const [mySpecs, setMySpecs] = useState<FeedbackSpecs | undefined>();
  useEffect(() => {
    let live = true;
    void pcSpecs(config).then((s) => live && setMySpecs(s ?? undefined), () => {});
    return () => void (live = false);
  }, [config]);
  const initialSaved = readGlobalFilters();
  const [globalFilters, setGlobalFilters] = useState(Boolean(initialSaved));
  const [myOsOnly, setMyOsOnly] = useState(Boolean(initialSaved?.myOsOnly));
  const [myVersionOnly, setMyVersionOnly] = useState(Boolean(initialSaved?.myVersionOnly));
  const [writtenOnly, setWrittenOnly] = useState(Boolean(initialSaved?.writtenOnly));
  const [repliedOnly, setRepliedOnly] = useState(Boolean(initialSaved?.repliedOnly));
  const [similarPcOnly, setSimilarPcOnly] = useState(Boolean(initialSaved?.similarPcOnly));
  const [hideFixed, setHideFixed] = useState(Boolean(initialSaved?.hideFixed));
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">(initialSaved?.sortOrder ?? "newest");
  const [filtersOpen, setFiltersOpen] = useState(false);
  useEffect(() => {
    if (!globalFilters) return;
    try {
      localStorage.setItem(GLOBAL_FILTERS_KEY, JSON.stringify({ myOsOnly, myVersionOnly, writtenOnly, repliedOnly, similarPcOnly, hideFixed, sortOrder }));
    } catch {
      /* ignore storage errors */
    }
  }, [globalFilters, myOsOnly, myVersionOnly, writtenOnly, repliedOnly, similarPcOnly, hideFixed, sortOrder]);
  useEffect(() => {
    if (!globalFilters) {
      setMyOsOnly(false);
      setMyVersionOnly(false);
      setWrittenOnly(false);
      setRepliedOnly(false);
      setSimilarPcOnly(false);
      setHideFixed(false);
      setSortOrder("newest");
    }
  }, [entry.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  const issues = entry.reportIssues ?? 0;
  const minor = entry.reportMinor ?? 0;
  const counts: Record<Result, number> = { runs: entry.recommended ?? 0, minor, major: issues - minor, broken: entry.reportBroken ?? 0 };
  const totalReports = counts.runs + issues + counts.broken;
  // The first page, when it was asked ahead (app-memory.ts's prefetchReviews), drawn as the tab opens.
  // If a cached empty page disagrees with a non-zero report count, treat it as stale and re-fetch.
  const rawKept = keptAnswer<Page<Feedback>>(appKey.reviews(entry.slug));
  const kept = rawKept && (rawKept.items.length > 0 || totalReports === 0) ? rawKept : undefined;
  const [list, setList] = useState<Feedback[] | undefined>(() => kept?.items);
  const [next, setNext] = useState<string | null>(() => (kept && !kept.isDone ? kept.nextCursor : null));
  const [loadError, setLoadError] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [round, setRound] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const twoCol = useTwoColumnReviews();
  // The form, with the answer picked to open it, if any; `asked` counts the presses that asked for it (an answer in the
  // box at the page's top, a button here), each taking the focus to its answer.
  // `platform` is "" for feedback on another platform than those they've said how it ran on.
  const [form, setForm] = useState<{ picked?: Result; platform?: ""; asked: number } | null>(null);
  const ask = (picked?: Result, platform?: "") => setForm((f) => ({ picked, platform, asked: (f?.asked ?? 0) + 1 }));
  function load(cursor: string | null): Promise<Page<Feedback> | null> {
    // Ten at a time: the first page is the one address the site keeps for
    // every launcher, so it rarely reaches the site's database.
    // The first page shared with one asked ahead; after a change (`round`), or if a cached empty
    // page disagrees with a non-zero report count, asked anew.
    if (cursor) setLoadingMore(true);
    else {
      setLoadError(false);
      setNotFound(false);
    }
    const staleEmpty = !cursor && !round && rawKept && rawKept.items.length === 0 && totalReports > 0;
    if (staleEmpty) forgetKey(appKey.reviews(entry.slug));
    const asked =
      cursor || round || staleEmpty
        ? client.reviews(entry.slug, cursor, FIRST_REVIEWS)
        : answer(appKey.reviews(entry.slug), () => client.reviews(entry.slug, null, FIRST_REVIEWS));
    return asked.then(
      (page) => {
        setLoadError(false);
        setNotFound(false);
        setList((l) => (cursor ? [...(l ?? []), ...page.items] : page.items));
        setNext(page.isDone ? null : page.nextCursor);
        if (cursor) setLoadingMore(false);
        return page;
      },
      (err: unknown) => {
        if (!cursor) {
          if (err instanceof ApiError && err.status === 404) setNotFound(true);
          else setLoadError(true);
        }
        setList((l) => l ?? []);
        if (cursor) setLoadingMore(false);
        return null;
      },
    );
  }
  const isRemoved = removedFromCatalog || notFound;
  useEffect(() => {
    setPageIndex(0);
    void load(null);
  }, [client, entry.slug, round]); // eslint-disable-line react-hooks/exhaustive-deps
  // Reset back to page 1 whenever filters or sort order change.
  useEffect(() => {
    setPageIndex(0);
  }, [tierFilter, myOsOnly, myVersionOnly, writtenOnly, repliedOnly, similarPcOnly, hideFixed, sortOrder]);
  // Asked for before signing in, or from elsewhere on the page: the form opens once signed in.
  useEffect(() => {
    if (!user || !intent) return;
    ask(intent === "edit" ? undefined : intent);
    onIntentDone();
  }, [user, intent]); // eslint-disable-line react-hooks/exhaustive-deps
  // Unsent feedback from before (another tab, or a restart) opens the form again, leaving the focus be.
  useEffect(() => {
    if (user && readDraft(user.id, entry.id)) setForm((f) => f ?? { asked: 0 });
  }, [user?.id, entry.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const mergedList = mergeLiveOwnReviews(list, user ? mine : undefined);
  const empty = mergedList !== undefined && mergedList.length === 0 && !next;
  const myDevices = devicesOf(mySpecs);
  const myGpu = gpuFamily(mySpecs?.gpu);
  const matchesSimilarPc = (review: Feedback) => {
    if (myDevices.length) return devicesOf(review.specs, review.body).some((d) => myDevices.includes(d));
    if (myGpu) return gpuFamily(review.specs?.gpu) === myGpu;
    return review.platform === config.os;
  };
  const matchesFilter = (review: Feedback) => {
    if (tierFilter !== "all" && tierOf(review) !== tierFilter) return false;
    if (myOsOnly && review.platform !== config.os) return false;
    if (myVersionOnly && (!installedVersion || bare(review.version ?? "") !== bare(installedVersion))) return false;
    if (writtenOnly && !review.body.trim()) return false;
    if (repliedOnly && !review.replies?.length) return false;
    if (similarPcOnly && !matchesSimilarPc(review)) return false;
    return true;
  };
  const ordered = (items: Feedback[]) => (sortOrder === "oldest" ? [...items].sort((a, b) => a.createdAt - b.createdAt) : items);
  const ownIds = new Set(user && own && mine && !(user && form) ? mine.map((r) => r.id) : []);
  const activeReviews = ordered(mergedList?.filter((r) => !ownIds.has(r.id) && !r.fixed && matchesFilter(r)) ?? []);
  const fixedReviews = hideFixed ? [] : ordered(mergedList?.filter((r) => !ownIds.has(r.id) && r.fixed && matchesFilter(r)) ?? []);
  const hasAnyFixed = Boolean(mergedList?.some((r) => r.fixed));
  const hasAnyExtraFilter = myOsOnly || myVersionOnly || writtenOnly || repliedOnly || similarPcOnly || hideFixed;
  const hasAnyFilter = tierFilter !== "all" || hasAnyExtraFilter;
  const activeFilterCount =
    (tierFilter !== "all" ? 1 : 0) +
    (myOsOnly ? 1 : 0) +
    (myVersionOnly ? 1 : 0) +
    (writtenOnly ? 1 : 0) +
    (repliedOnly ? 1 : 0) +
    (similarPcOnly ? 1 : 0) +
    (hideFixed ? 1 : 0);
  const showSmartFilters = Boolean((mergedList && mergedList.length >= 2) || hasAnyExtraFilter);
  const hasReplies = Boolean(mergedList?.some((r) => r.replies?.length));
  const resetFilters = () => {
    setTierFilter("all");
    setMyOsOnly(false);
    setMyVersionOnly(false);
    setWrittenOnly(false);
    setRepliedOnly(false);
    setSimilarPcOnly(false);
    setHideFixed(false);
  };
  const toggleGlobalFilters = () => {
    setGlobalFilters((on) => {
      const next = !on;
      if (!next) {
        try {
          localStorage.removeItem(GLOBAL_FILTERS_KEY);
        } catch {
          /* ignore */
        }
      }
      return next;
    });
  };
  const sourceHost = source ? providerName(source.provider, source.host) : undefined;
  const SourceIcon = source?.provider === "github" ? Github : source?.provider === "gitlab" ? Gitlab : GitBranch;

  // Bounded pagination (8 reviews per page) so browsing never extends page height infinitely.
  const loadedPages = Math.max(1, Math.ceil(activeReviews.length / REVIEWS_PAGE_SIZE));
  const safePage = Math.min(pageIndex, loadedPages - 1);
  const pageStart = safePage * REVIEWS_PAGE_SIZE;
  const pageReviews = activeReviews.slice(pageStart, pageStart + REVIEWS_PAGE_SIZE);
  const knownTotal = !hasAnyFilter && !hasAnyFixed ? Math.max(activeReviews.length, totalReports) : activeReviews.length;
  const totalPages = Math.max(1, Math.ceil(knownTotal / REVIEWS_PAGE_SIZE));
  const canPrev = safePage > 0;
  const canNext = pageStart + REVIEWS_PAGE_SIZE < activeReviews.length || Boolean(next);
  const showPagination = activeReviews.length > REVIEWS_PAGE_SIZE || Boolean(next);

  const goPrev = () => {
    if (!canPrev) return;
    setPageIndex((p) => Math.max(0, p - 1));
  };

  const goNext = async () => {
    if (loadingMore || !canNext) return;
    const nextStart = (safePage + 1) * REVIEWS_PAGE_SIZE;
    // If we don't have a full next page buffered yet and the server has more, fetch before flipping.
    if (activeReviews.length < nextStart + REVIEWS_PAGE_SIZE && next) {
      await load(next);
    }
    setPageIndex(safePage + 1);
  };

  const renderReviewsLayout = (items: readonly Feedback[]) => {
    if (!twoCol || items.length <= 1) {
      return (
        <div className="flex flex-col gap-3">
          {items.map((r) => (
            <ReviewCard key={r.id} review={r} isOwn={user?.id === r.userId} />
          ))}
        </div>
      );
    }
    const [leftCol, rightCol] = splitMasonryColumns(items);
    return (
      <div className="grid grid-cols-2 items-start gap-3.5">
        <div className="flex min-w-0 flex-col gap-3.5">
          {leftCol.map((r) => (
            <ReviewCard key={r.id} review={r} isOwn={user?.id === r.userId} ownAvatar={user?.avatar} />
          ))}
        </div>
        <div className="flex min-w-0 flex-col gap-3.5">
          {rightCol.map((r) => (
            <ReviewCard key={r.id} review={r} isOwn={user?.id === r.userId} ownAvatar={user?.avatar} />
          ))}
        </div>
      </div>
    );
  };

  const handleSaved = (saved: { previous: Feedback | undefined; nextTier: Result; nextBody: string }) => {
    setForm(null);
    cache([withReviewRatingDelta(entry, saved.previous, saved.nextTier, saved.nextBody)]);
    forgetKey(appKey.detail(entry.slug), appKey.reviews(entry.slug));
    onSaved();
    setRound((r) => r + 1);
  };

  return (
    <section
      className="feedback grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,0.95fr)]"
      aria-label={t`Reviews`}
    >
      {/* Primary column: wide Review composer (when writing/editing) + balanced 2-column masonry reviews */}
      <div className="flex min-w-0 flex-col gap-5">
        {user && form && (
          <ReviewEditor
            userId={user.id}
            userName={user.name}
            userAvatar={user.avatar}
            entry={entry}
            mine={mine}
            picked={form.picked}
            startPlatform={form.platform}
            asked={form.asked}
            releases={releases ?? []}
            onCancel={() => setForm(null)}
            onSaved={handleSaved}
          />
        )}
        <div ref={reviewList} role="region" aria-label={t`Reviews`} tabIndex={-1} className="min-w-0 scroll-mt-4 rounded-xl border border-line bg-panel p-5 focus-visible:outline-accent">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">
            <Smile size={14} aria-hidden="true" />
            <span>
              <Trans comment="Heading over the player reviews list">Reviews</Trans>
            </span>
            {totalReports > 0 && !isRemoved && (
              <span className="rounded-full bg-accent-soft px-2 py-px text-[11px] font-semibold tabular-nums text-accent">
                {totalReports}
              </span>
            )}
          </h2>
          {tierFilter !== "all" && (
            <button
              type="button"
              data-clear-tier=""
              aria-label={t`Clear filter: ${i18n._(SHORT_REVIEW_RESULTS[tierFilter])}`}
              className="rounded-full border border-accent bg-accent-soft px-3 py-1 text-xs text-strong"
              onClick={() => onOpen()}
            >
              {i18n._(SHORT_REVIEW_RESULTS[tierFilter])} ×
            </button>
          )}
          <div className="flex flex-wrap items-center gap-2.5">
            {pageReviews.length > 0 && (
              <span className="text-[11px] tabular-nums text-muted">
                {next && hasAnyFilter
                  ? t`Showing ${pageStart + 1}–${pageStart + pageReviews.length} of ${activeReviews.length}+`
                  : t`Showing ${pageStart + 1}–${pageStart + pageReviews.length} of ${knownTotal}`}
              </span>
            )}
            {showPagination && (
              <nav className="inline-flex items-center gap-1" aria-label={t`Review pages`}>
                <button
                  type="button"
                  aria-label={t`Previous page`}
                  title={t`Previous page`}
                  disabled={!canPrev || loadingMore}
                  onClick={goPrev}
                  className="grid size-7 place-items-center rounded-md border border-line bg-field text-fg transition-colors hover:enabled:border-line-strong hover:enabled:bg-field-hover hover:enabled:text-strong disabled:opacity-35"
                >
                  <ChevronLeft size={14} aria-hidden="true" />
                </button>
                <span className="min-w-[42px] text-center text-[11px] font-medium tabular-nums text-muted">
                  {next && hasAnyFilter ? `${safePage + 1}` : `${safePage + 1} / ${totalPages}`}
                </span>
                <button
                  type="button"
                  aria-label={t`Next page`}
                  title={t`Next page`}
                  disabled={!canNext || loadingMore}
                  onClick={() => void goNext()}
                  className="grid size-7 place-items-center rounded-md border border-line bg-field text-fg transition-colors hover:enabled:border-line-strong hover:enabled:bg-field-hover hover:enabled:text-strong disabled:opacity-35"
                >
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              </nav>
            )}
          </div>
        </div>

        {totalReports > 0 && !isRemoved && (
          <div className="mb-4">
            <FeedbackFilterBar
              collapsible
              open={filtersOpen}
              onOpenChange={setFiltersOpen}
              activeCount={activeFilterCount}
              counts={counts}
              total={totalReports}
              tierFilter={tierFilter}
              onTierChange={setTierFilter}
              showSmartFilters={showSmartFilters}
              sortOrder={sortOrder}
              onSortChange={setSortOrder}
              myOs={config.os}
              myOsOnly={myOsOnly}
              onMyOsToggle={() => setMyOsOnly((v) => !v)}
              myVersionLabel={installedVersion ? versionLabel(installedVersion) : undefined}
              myVersionOnly={myVersionOnly}
              onMyVersionToggle={installedVersion ? () => setMyVersionOnly((v) => !v) : undefined}
              writtenOnly={writtenOnly}
              onWrittenToggle={() => setWrittenOnly((v) => !v)}
              hasReplies={hasReplies}
              repliedOnly={repliedOnly}
              onRepliedToggle={() => setRepliedOnly((v) => !v)}
              similarPcOnly={similarPcOnly}
              onSimilarPcToggle={mySpecs ? () => setSimilarPcOnly((v) => !v) : undefined}
              hasFixed={hasAnyFixed}
              hideFixed={hideFixed}
              onHideFixedToggle={() => setHideFixed((v) => !v)}
              globalFilters={globalFilters}
              onGlobalFiltersToggle={toggleGlobalFilters}
              hasAnyFilter={hasAnyFilter}
              onReset={resetFilters}
            />
          </div>
        )}

        {mergedList === undefined ? (
          <div className="more flex justify-center p-6" role="status" aria-label={t`Loading player notes`}>
            <span className="spinner" />
          </div>
        ) : (
          <>
            {pageReviews.length > 0 ? (
              renderReviewsLayout(pageReviews)
            ) : hasAnyFilter && fixedReviews.length === 0 ? (
              <div className="rounded-xl border border-line bg-bg/50 p-5 text-center text-sm text-muted">
                <p className="m-0">
                  <Trans>No loaded reviews match these filters yet.</Trans>
                </p>
                <div className="mt-2.5 flex items-center justify-center gap-3">
                  <button type="button" className="text-button py-2 text-xs text-link hover:underline" onClick={resetFilters}>
                    <Trans>Reset filters</Trans>
                  </button>
                  {next && (
                    <button type="button" className="text-button py-2 text-xs text-link hover:underline" onClick={() => void load(next)}>
                      <Trans>Load more reviews</Trans>
                    </button>
                  )}
                </div>
              </div>
            ) : fixedReviews.length > 0 ? (
              <p className="m-0 text-xs text-muted">
                <Trans>Every review so far has been marked fixed in a newer update.</Trans>
              </p>
            ) : isRemoved && empty ? (
              <div className="rounded-xl border border-line bg-bg/40 px-5 py-7 text-center text-sm text-muted">
                <p className="m-0 font-medium text-strong">
                  <Trans>Reviews aren&apos;t available</Trans>
                </p>
                <p className="m-0 mt-1 text-xs text-muted">
                  <Trans>This app is no longer listed on Quiver.</Trans>
                </p>
              </div>
            ) : loadError && empty ? (
              <div className="rounded-xl border border-line bg-bg/40 px-5 py-7 text-center text-sm text-muted">
                <p className="m-0 font-medium text-strong">
                  <Trans>Couldn't load reviews right now</Trans>
                </p>
                <button
                  type="button"
                  className="text-button mt-2 py-1.5 text-xs text-link hover:underline"
                  onClick={() => {
                    forgetKey(appKey.reviews(entry.slug));
                    setList(undefined);
                    setRound((r) => r + 1);
                  }}
                >
                  <Trans>Try again</Trans>
                </button>
              </div>
            ) : empty ? (
              <div className="rounded-xl border border-line bg-bg/40 px-5 py-8 text-center text-sm text-muted">
                <p className="m-0 font-medium text-strong">
                  <Trans>Nobody has shared how it runs yet</Trans>
                </p>
                <p className="m-0 mt-1 text-xs text-muted">
                  <Trans>Share your experience to help the next player know what to expect.</Trans>
                </p>
              </div>
            ) : ownIds.size > 0 ? (
              <div className="rounded-xl border border-line bg-bg/40 px-5 py-7 text-center text-sm text-muted">
                <p className="m-0 font-medium text-strong">
                  <Trans>No reviews from other players yet</Trans>
                </p>
                <p className="m-0 mt-1 text-xs text-muted">
                  <Trans>Your review is pinned under My review.</Trans>
                </p>
              </div>
            ) : null}

            {fixedReviews.length > 0 && (
              <details className="fixed-reviews mt-4" open={pageReviews.length === 0}>
                <summary className="mb-3 cursor-pointer text-[13px] text-muted">{t`Fixed in an update (${fixedReviews.length})`}</summary>
                {renderReviewsLayout(fixedReviews)}
              </details>
            )}
          </>
        )}
        </div>
      </div>

      {/* Right column: Overall Health, My Review, and Ideas & Issues */}
      <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4" aria-label={t`Review summary and actions`}>
        <HowItRunsCard
          runs={counts.runs}
          issues={issues}
          minor={minor}
          broken={counts.broken}
          heading={t({ message: "Overall health", comment: "Heading over the app health summary card on the Reviews tab" })}
          verdictBadge
          hideCta
          activeTier={tierFilter}
          onOpen={onOpen}
        />

        {!isRemoved && !(user && form) && (user && own && mine ? (
          <section className="share-prompt own-review panel overflow-hidden rounded-xl border border-accent/35 bg-panel" aria-label={t`My review`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-strong/3 px-4 py-3">
              <h2 className="m-0 inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">
                <Pencil size={13} aria-hidden="true" />
                <span>
                  <Trans comment="Heading over the player's own review card">My review</Trans>
                </span>
              </h2>
              <div className="share-prompt-actions flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  className="button small secondary inline-flex items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-field px-2.5 py-1.5 text-xs font-semibold text-fg hover:border-muted hover:bg-field-hover"
                  onClick={() => ask()}
                >
                  <Pencil size={12} aria-hidden="true" /> <Trans>Change</Trans>
                </button>
                {mine.length < Object.keys(OS_NAMES).length && (
                  <button
                    type="button"
                    className="button small secondary inline-flex items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-field px-2.5 py-1.5 text-xs font-semibold text-fg hover:border-muted hover:bg-field-hover"
                    onClick={() => ask(undefined, "")}
                  >
                    <MessageSquarePlus size={12} aria-hidden="true" />{" "}
                    <Trans comment="Button: share feedback on how an app ran on another platform than the ones already done">Add another platform</Trans>
                  </button>
                )}
              </div>
            </div>
            {mine.map(ownStatus).find(Boolean) && (
              <p className="m-0 flex items-center gap-2 border-b border-line bg-field/40 px-4 py-2 text-xs text-text-2">
                <CircleCheck size={14} className="shrink-0 text-caution" aria-hidden="true" />
                <span>{mine.map(ownStatus).find(Boolean)}</span>
              </p>
            )}
            <div className="divide-y divide-line">
              {mine.map((review) => (
                <article key={review.id} className="review flex flex-col gap-3 p-4" tabIndex={0}>
                  <div className="review-header flex flex-wrap items-start justify-between gap-2">
                    <div className="review-author flex min-w-0 items-center gap-2.5">
                      <ReviewAvatar name={review.author} avatar={user ? user.avatar : review.avatar} />
                      <div className="flex min-w-0 flex-col text-xs">
                        <strong className="flex flex-wrap items-center gap-1.5 text-strong">
                          <span className="truncate">{review.author}</span>
                          <span className="you-tag rounded-full bg-[var(--you-bg)] px-[7px] py-px text-[11px] font-semibold text-[var(--you-fg)]">
                            <Trans comment="Tag by the player's own name on their feedback">You</Trans>
                          </span>
                        </strong>
                        <small className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                          <span>{fullDate(review.createdAt)}</span>
                          {review.platform && (
                            <span className="inline-flex items-center gap-1" title={OS_NAMES[review.platform]}>
                              <span>·</span>
                              <PlatformIcons os={[review.platform]} />
                              <span className="sr-only">{OS_NAMES[review.platform]}</span>
                            </span>
                          )}
                        </small>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      {review.version && (
                        <span
                          className="inline-flex items-center gap-1 rounded-full border border-line bg-field px-2 py-0.5 text-[11px] font-medium text-text-2"
                          title={testedOn(review.version)}
                        >
                          <History size={11} className="shrink-0 text-muted" aria-hidden="true" />
                          <span>{versionLabel(review.version)}</span>
                        </span>
                      )}
                      <ResultBadge result={tierOf(review)} />
                    </div>
                  </div>
                  {review.body && <p className="review-body m-0 whitespace-pre-wrap text-[13px] leading-relaxed text-text-3 [overflow-wrap:anywhere]">{review.body}</p>}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <SpecsLine specs={review.specs} body={review.body} specsPublic={review.specsPublic} />
                    {!review.moderatorHidden && !review.underReview && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-green">
                        <CircleCheck size={13} aria-hidden="true" />
                        <Trans comment="Tag on the player's own published review">Published</Trans>
                      </span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : (
          <section className="share-prompt panel flex flex-col gap-3 rounded-xl border border-line bg-panel p-4" aria-label={t`My review`}>
            <h2 className="m-0 inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">
              <Pencil size={13} aria-hidden="true" />
              <span>
                <Trans comment="Heading over the player's own review card">My review</Trans>
              </span>
            </h2>
            <div className="flex items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent" aria-hidden="true">
                <MessageSquare size={18} />
              </span>
              <div className="min-w-0">
                <h3 className="m-0 text-sm font-semibold text-strong">
                  {empty ? t`Be the first to review it` : t`Played it? How did it run?`}
                </h3>
                <p className="m-0 mt-0.5 text-xs leading-relaxed text-muted">
                  {!user
                    ? t`Sign in to share how it runs for you.`
                    : t`Your review helps the next player know what to expect.`}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="button inline-flex w-full items-center justify-center gap-2 rounded-lg border border-transparent bg-accent px-4 py-2 text-xs font-semibold text-on-accent hover:bg-accent-hover"
              onClick={() => onShare("edit")}
            >
              <MessageSquare size={14} aria-hidden="true" /> <Trans>Share how it ran</Trans>
            </button>
          </section>
        ))}

        {source?.url && sourceHost && (
          <section className="panel ideas-issues-card flex flex-col gap-3 rounded-xl border border-line bg-panel p-4" aria-label={t`Ideas and issues`}>
            <h2 className="m-0 inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">
              <Lightbulb size={13} aria-hidden="true" />
              <span>
                <Trans comment="Heading over the card directing bug reports and feature ideas to the app's repository">Ideas &amp; issues</Trans>
              </span>
            </h2>
            <div className="flex flex-col gap-1">
              <strong className="text-sm font-semibold text-strong">
                <Trans>Got an idea, or spotted a bug?</Trans>
              </strong>
              <p className="m-0 text-xs leading-relaxed text-muted">
                <Trans>Share it with the people who make it on {sourceHost}! It&apos;s the best place to suggest new features and get things fixed.</Trans>
              </p>
            </div>
            <a
              href={issuesUrlFor(source)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-line-strong bg-field px-3.5 text-xs font-semibold text-strong no-underline transition-colors hover:border-muted hover:bg-field-hover"
            >
              <SourceIcon size={14} aria-hidden="true" />
              <span>
                <Trans comment="Button linking to the project's upstream issue tracker">Open an issue</Trans>
              </span>
            </a>
          </section>
        )}
      </aside>
    </section>
  );
}

// Put in the language when shown, as RESULTS are.
const CHOICES: [Result, MessageDescriptor][] = [
  ["runs", msg`A nearly flawless experience with no unexpected issues.`],
  ["minor", msg`Mostly enjoyable, with infrequent or minor issues, or I had to do some setup this page didn't mention.`],
  ["major", msg`It runs, but has frequent or severe problems, such as crashes, broken controls or features, or very poor performance, which make it unpleasant to play.`],
  ["broken", msg`It wouldn't install, open, or start.`],
];

/**
 * The website's form: how it went, where, which release, and a note. Saving
 * again replaces what the player said before for that platform; what they
 * said for other platforms stays. It starts on their feedback for this
 * computer's platform, or else their newest. The app needn't be installed.
 * The release starts on the installed one; otherwise the player picks one, or
 * Not sure, so a report never lacks it only because nobody looked. Anything
 * but "Runs great" needs a note saying what went wrong. Tried on this
 * computer's platform, its PC specs go with it: shown to other players unless
 * unticked, and to the app's developer either way.
 */
function ReviewEditor({
  userId,
  userName,
  userAvatar,
  entry,
  mine,
  picked,
  startPlatform,
  asked,
  releases,
  onCancel,
  onSaved,
}: {
  userId: string;
  userName: string;
  userAvatar?: string;
  entry: Entry;
  /** Their feedback on it, one for each platform, newest first; undefined while loading. */
  mine: Feedback[] | undefined;
  picked?: Result;
  /** "" to start on a platform of their choosing, for feedback on another one. */
  startPlatform?: "";
  /** More with each press that asks for the form (FeedbackTab), which takes the focus to its answer. */
  asked: number;
  releases: Release[];
  onCancel: () => void;
  onSaved: (saved: { previous: Feedback | undefined; nextTier: Result; nextBody: string }) => void;
}) {
  const { config, installs, catalog } = useLauncher();
  const { review } = useAccount();
  const install = installs[entry.id];
  // A release the site withdrew can't be named.
  const installed = install?.releaseId && !catalog[entry.id]?.withdrawn?.some((w) => w.version === install.version) ? install.releaseId : undefined;
  // Unsent changes from earlier (another tab, or before a restart) come back.
  const [draft] = useState(() => readDraft(userId, entry.id));
  // What they said before from the start, when it's here, so the focus goes to that answer.
  const here = config.os === "unknown" ? "" : config.os;
  // Feedback from before it named a platform is taken over by the first platform saved without feedback of its own
  // (reviews.save on the site).
  const unnamed = mine?.find((r) => !r.platform || r.platform === "unknown");
  const forPlatform = (p: string) => (p && mine?.find((r) => r.platform === p)) || unnamed;
  /** Where the form starts: on another platform when asked, else this computer's if they said, else their newest. */
  const startOn = () => {
    if (startPlatform === "") return "";
    const newest = mine?.[0]?.platform;
    return here && (forPlatform(here) || !newest || newest === "unknown") ? here : (newest ?? "");
  };
  const [platform, setPlatform] = useState<string>(draft?.platform ?? startOn());
  const existing = forPlatform(platform);
  const named = (mine ?? []).filter((r) => r.platform && r.platform !== "unknown");
  const [result, setResult] = useState<Result>(picked ?? draft?.result ?? (existing ? tierOf(existing) : "runs"));
  const [releaseId, setReleaseId] = useState(draft?.releaseId ?? (installed && releases.some((r) => r.id === installed) ? installed : ""));
  const [body, setBody] = useState(draft?.body ?? "");
  // Whether other players see the specs, once the player changed it; until then, what they chose before (shown by default).
  const [specsPublic, setSpecsPublic] = useState(draft?.specsPublic);
  const showSpecs = specsPublic ?? existing?.specsPublic ?? true;
  // This computer's specs, read as the form opens: null when none could be.
  const [specs, setSpecs] = useState<FeedbackSpecs | null>(null);
  useEffect(() => {
    let live = true;
    pcSpecs(config).then((s) => live && setSpecs(s), () => undefined);
    return () => void (live = false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Only the computer it was tried on: feedback on another platform says nothing of this one.
  const sendsSpecs = !!specs && platform === config.os;
  const shownSpecs = sendsSpecs ? specs : platform === existing?.platform ? existing?.specs : undefined;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // Changed here since opening (or kept from before): what's kept if they leave.
  const [changed, setChanged] = useState(!!draft);
  /** What they said before for a platform, in the form. */
  const load = (r: Feedback) => {
    setResult(picked ?? tierOf(r));
    setBody(r.body);
    setReleaseId(r.entryReleaseId ?? NOT_SURE);
  };
  // What they said before, when it arrives, unless they've changed it since.
  const loaded = useRef(false);
  useEffect(() => {
    if (!mine || loaded.current) return;
    loaded.current = true;
    if (changed) return;
    const p = startOn();
    setPlatform(p);
    const r = forPlatform(p);
    if (r) load(r);
  }, [mine]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Another platform: what they said for it, when they did, in the form; else what's there stays. */
  const choosePlatform = (p: string) => {
    const theirs = p ? mine?.find((r) => r.platform === p) : undefined;
    if (theirs && theirs !== existing) load(theirs);
    setChanged(true);
    setPlatform(p);
  };
  // The installed release, once the releases it's among have loaded.
  useEffect(() => {
    if (!changed && !existing && !releaseId && installed && releases.some((r) => r.id === installed)) setReleaseId(installed);
  }, [releases]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (changed) saveDraft(userId, entry.id, { result, platform, releaseId, body, ...(specsPublic === undefined ? {} : { specsPublic }) });
  }, [changed, userId, entry.id, result, platform, releaseId, body, specsPublic]);
  // Asked for by a press: its answer, if it named one (picked again in the box while the form's open, too), and the
  // focus on the answer, eased into view.
  const answers = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!asked) return;
    if (picked) setResult(picked);
    const answer = answers.current?.children[CHOICES.findIndex(([value]) => value === (picked ?? result))];
    if (answer instanceof HTMLElement) moveFocus(answer);
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  const edit =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      setChanged(true);
      set(value);
    };
  return (
    <form
      className="review-editor panel rounded-xl border border-accent/40 bg-panel p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const needs = missing({ result, platform, releaseId, body }, releases.length > 0);
        if (needs)
          return setMessage(
            {
              platform: t`Choose the platform you tried.`,
              release: t`Choose the release you tried, or Not sure.`,
              note: t`Say what went wrong, so the developer and other players can make sense of it.`,
            }[needs],
          );
        setBusy(true);
        setMessage("");
        review({
          entryId: entry.id,
          result,
          body: body.trim(),
          platform: platform as Exclude<typeof config.os, "unknown">,
          ...(releaseId && releaseId !== NOT_SURE ? { entryReleaseId: releaseId } : {}),
          ...(sendsSpecs ? { specs, specsPublic: showSpecs } : specsPublic !== undefined ? { specsPublic } : {}),
        }).then(() => {
          clearDraft(userId, entry.id);
          onSaved({ previous: existing, nextTier: result, nextBody: body.trim() });
        }, (error) => {
          setMessage(error instanceof Error ? error.message : String(error));
          setBusy(false);
        });
      }}
    >
      <div className="review-header mb-4 flex flex-wrap items-center justify-between gap-2.5 border-b border-line pb-3.5">
        <div className="review-author flex items-center gap-2.5">
          <ReviewAvatar name={existing?.author ?? userName} avatar={userAvatar ?? existing?.avatar} />
          <div className="flex flex-col text-xs">
            <strong className="flex items-center gap-1.5 text-strong">
              <span>{existing?.author ?? userName}</span>
              <span className="you-tag rounded-full bg-[var(--you-bg)] px-[7px] py-px text-[11px] font-semibold text-[var(--you-fg)]">
                <Trans comment="Tag by the player's own name on their feedback">You</Trans>
              </span>
            </strong>
            <small className="text-[11px] text-muted">
              {[fullDate(Date.now()), platform && OS_NAMES[platform]].filter(Boolean).join(" · ")}
            </small>
          </div>
        </div>
        <h3 className="m-0 text-sm font-semibold text-text-2">{existing ? t`Update your notes` : t`How did it go?`}</h3>
      </div>
      <p className="muted mt-0 mb-3 text-xs text-muted">
        <Trans>Tell others how it ran for you.</Trans>
      </p>
      <div className="result-options mt-3 mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2" ref={answers}>
        {CHOICES.map(([value, text]) => {
          const selected = result === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              className={
                selected
                  ? `selected ${RESULTS[value].tone} ${REVIEW_TONE_CLASS[value]} flex flex-col items-start gap-1 rounded-lg border border-current bg-[color-mix(in_srgb,currentColor_6%,transparent)] px-3.5 py-2.5 text-left`
                  : "flex flex-col items-start gap-1 rounded-lg border border-line-strong px-3.5 py-2.5 text-left hover:border-muted"
              }
              onClick={() => edit(setResult)(value)}
            >
              <strong className="text-xs">{i18n._(RESULTS[value].label)}</strong>
              <small className={selected ? "text-[11px] text-inherit opacity-80" : "text-[11px] text-muted"}>{i18n._(text)}</small>
            </button>
          );
        })}
      </div>
      <div className="form-row my-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="field flex flex-1 flex-col gap-1.5 text-xs text-text-3">
          <Trans comment="The platform the player tried the app on">Tested on</Trans>
          <select
            className="rounded-lg border border-line bg-field px-2.5 py-[7px] text-fg outline-none focus:border-accent"
            required
            value={platform}
            onChange={(e) => choosePlatform(e.target.value)}
          >
            <option value="">{t`Choose a platform`}</option>
            {Object.entries(OS_NAMES).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="field flex flex-1 flex-col gap-1.5 text-xs text-text-3">
          <Trans>Tested release</Trans>
          <select
            className="rounded-lg border border-line bg-field px-2.5 py-[7px] text-fg outline-none focus:border-accent"
            required={releases.length > 0}
            value={releaseId}
            onChange={(e) => edit(setReleaseId)(e.target.value)}
          >
            <option value="">{t`Choose a release`}</option>
            <option value={NOT_SURE}>{t({ message: "Not sure", comment: "Which release the player tested" })}</option>
            {releases.map((r) => {
              const playedLately =
                installed === r.id &&
                Boolean(install?.playTime && install.playTime >= 1800 && install.lastPlayed && Date.now() - install.lastPlayed < 30 * 86_400_000);
              return (
                <option key={r.id} value={r.id}>
                  {playedLately ? t`${r.version} · You've recently played` : r.version}
                </option>
              );
            })}
          </select>
        </label>
      </div>
      {platform && named.some((r) => r.platform !== platform) && (
        <p className="muted review-platform-note my-2 text-xs text-muted">
          {existing
            ? t`This updates your feedback for ${OS_NAMES[platform]}. What you said for other platforms stays as it is.`
            : t`This adds feedback for ${OS_NAMES[platform]}. What you said for other platforms stays as it is.`}
        </p>
      )}
      <label className="field my-3.5 flex flex-col gap-[7px] text-xs text-text-3">
        <Trans comment="The player's note about how the app ran">Note</Trans>
        <textarea
          className="min-h-[110px] w-full resize-y rounded-lg border border-line-strong bg-[var(--input-bg)] px-3 py-2.5 font-[inherit] outline-none focus:border-accent"
          maxLength={NOTE_LIMIT}
          required={result !== "runs"}
          rows={5}
          value={body}
          aria-describedby="review-note-count"
          placeholder={
            result === "runs"
              ? t`What worked well, and what didn't? Did you do anything to get it running or fix a problem?`
              : t`What went wrong, and when? What did you try to fix it?`
          }
          onChange={(e) => edit(setBody)(e.target.value)}
        />
      </label>
      <CharacterCount id="review-note-count" length={body.length} limit={NOTE_LIMIT} />
      {shownSpecs && (
        <div className="review-specs-choice mt-1 mb-4 grid gap-1">
          <label className="toggle flex items-center gap-2 text-[13px] text-muted">
            <input type="checkbox" checked={showSpecs} onChange={(e) => edit(setSpecsPublic)(e.target.checked)} />
            <span>
              <Trans>Show my PC specs to other players</Trans>
            </span>
          </label>
          <SpecsLine specs={shownSpecs} />
          <small className="text-xs text-muted">
            <Trans>The app's developer sees them either way.</Trans>
          </small>
        </div>
      )}
      <div className="review-editor-actions flex gap-2.5">
        <button
          className="button inline-flex items-center justify-center gap-[9px] rounded-lg border border-transparent bg-accent px-[18px] py-[11px] text-xs font-semibold text-on-accent hover:bg-accent-hover"
          disabled={busy}
        >
          {busy ? t`Saving…` : existing ? t`Update notes` : t({ message: "Share", comment: "Button: share the player's feedback" })}
        </button>
        <button
          type="button"
          className="button secondary inline-flex items-center justify-center gap-[9px] rounded-lg border border-line-strong bg-field px-[18px] py-[11px] text-xs font-semibold text-fg hover:border-muted hover:bg-field-hover"
          disabled={busy}
          onClick={() => {
            clearDraft(userId, entry.id);
            onCancel();
          }}
        >
          <Trans>Cancel</Trans>
        </button>
      </div>
      {message && (
        <p className="mt-3 text-xs text-danger" role="status">
          {message}
        </p>
      )}
    </form>
  );
}

/** "120/500" under the note, and a clear message once it's full, so typing never just stops. */
export function CharacterCount({ id, length, limit }: { id: string; length: number; limit: number }) {
  const full = length >= limit;
  return (
    <div
      id={id}
      className={`character-count${full ? " full text-caution" : " text-muted"} -mt-2 mb-3.5 flex justify-end gap-2 text-[11px] tabular-nums [.correction-form_&]:-mt-1.5 [.correction-form_&]:mb-0`}
    >
      <span aria-live="polite">{full ? t`You've reached the ${limit}-character limit.` : ""}</span>
      <span>
        {length}/{limit}
      </span>
    </div>
  );
}
