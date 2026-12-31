/**
 * Controller-first Player Feedback tab inside TV mode's Details screen.
 * Shows the compatibility summary ("Runs well %", breakdown pills), lets Left/Right filter by tier,
 * and renders scrollable player reports with OS, tested version, verdict badge, and developer replies.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Loader2, MessageSquareText, TriangleAlert, XCircle } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { i18n } from "@quiverlauncher/i18n";
import { ApiError, tierOf, type Entry, type Feedback, type FeedbackTier, type Page } from "@quiverlauncher/api";
import { OS_NAMES } from "@quiverlauncher/ui";
import { useLauncher } from "../../store";
import { answer, appKey, forgetKey, keptAnswer } from "../../app-memory";
import { reportCount } from "../../catalog";
import { runsWellShare } from "../../ways-to-play";
import { versionLabel } from "../../versions";
import { atOnce, useInputHandler } from "../context";
import { LAYER, type ButtonHint } from "../input/router";

type Filter = "all" | "runs" | "issues" | "broken";
const FILTERS: Filter[] = ["all", "runs", "issues", "broken"];

function tierBadge(tier: FeedbackTier) {
  if (tier === "runs") {
    return {
      label: t`Runs great`,
      cls: "border-[#8ac3a255] bg-[#8ac3a222] text-[#bbf7d0]",
      icon: <CheckCircle2 className="size-3.5" aria-hidden="true" />,
    };
  }
  if (tier === "minor") {
    return {
      label: t`Minor issues`,
      cls: "border-[#fbbf2455] bg-[#fbbf2420] text-[#fde68a]",
      icon: <TriangleAlert className="size-3.5" aria-hidden="true" />,
    };
  }
  if (tier === "major") {
    return {
      label: t`Major issues`,
      cls: "border-[#fb923c55] bg-[#fb923c20] text-[#fed7aa]",
      icon: <TriangleAlert className="size-3.5" aria-hidden="true" />,
    };
  }
  return {
    label: t`Doesn't run`,
    cls: "border-[#e38c8755] bg-[#e38c8724] text-[#fecaca]",
    icon: <XCircle className="size-3.5" aria-hidden="true" />,
  };
}

export function TvDetailsFeedback({
  entry,
  active,
  onTabStep,
  onTopUp,
  onOptions,
  onMenu,
  onBack,
}: {
  entry: Entry;
  active: boolean;
  onTabStep: (by: -1 | 1) => void;
  onTopUp?: () => void;
  onOptions: () => void;
  onMenu?: () => void;
  onBack: () => void;
}) {
  const { client } = useLauncher();
  const total = reportCount(entry);
  const rawKept = entry.slug ? keptAnswer<Page<Feedback>>(appKey.reviews(entry.slug)) : undefined;
  const kept = rawKept && (rawKept.items.length > 0 || total === 0) ? rawKept : undefined;
  const [reviews, setReviews] = useState<Feedback[] | undefined>(() => kept?.items);
  const [notFound, setNotFound] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(() => (kept && !kept.isDone ? kept.nextCursor : null));
  const [loadingMore, setLoadingMore] = useState(false);
  const [filterIdx, setFilterIdx] = useState(0);
  const filterRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setFilterIdx(0);
    filterRef.current = 0;
    if (!entry.slug) {
      setReviews([]);
      setNextCursor(null);
      return;
    }
    const cached = keptAnswer<Page<Feedback>>(appKey.reviews(entry.slug));
    const staleEmpty = cached && cached.items.length === 0 && total > 0;
    if (staleEmpty) forgetKey(appKey.reviews(entry.slug));
    if (cached && !staleEmpty) {
      setReviews(cached.items);
      setNextCursor(cached.isDone ? null : cached.nextCursor);
    } else {
      setReviews(undefined);
      setNextCursor(null);
    }
    let live = true;
    setNotFound(false);
    const req = staleEmpty
      ? client.reviews(entry.slug, null, 10)
      : answer(appKey.reviews(entry.slug), () => client.reviews(entry.slug, null, 10));
    void req.then(
      (page) => {
        if (!live) return;
        setNotFound(false);
        setReviews(page.items);
        setNextCursor(page.isDone ? null : page.nextCursor);
      },
      (err: unknown) => {
        if (!live) return;
        if (err instanceof ApiError && err.status === 404) setNotFound(true);
        setReviews([]);
      },
    );
    return () => void (live = false);
  }, [client, entry.slug, total]);

  const loadMore = () => {
    if (!nextCursor || loadingMore || !entry.slug) return;
    setLoadingMore(true);
    void client.reviews(entry.slug, nextCursor, 10).then(
      (page) => {
        setReviews((prev) => [...(prev ?? []), ...page.items]);
        setNextCursor(page.isDone ? null : page.nextCursor);
        setLoadingMore(false);
      },
      () => setLoadingMore(false),
    );
  };

  const filter = FILTERS[filterIdx];
  const shown = useMemo(() => {
    const list = reviews ?? [];
    if (filter === "all") return list;
    return list.filter((r) => {
      const tier = tierOf(r);
      if (filter === "runs") return tier === "runs";
      if (filter === "issues") return tier === "minor" || tier === "major";
      return tier === "broken";
    });
  }, [reviews, filter]);

  const stepFilter = (by: -1 | 1) => {
    const next = Math.max(0, Math.min(FILTERS.length - 1, filterRef.current + by));
    if (next === filterRef.current) return;
    filterRef.current = next;
    setFilterIdx(next);
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  useEffect(() => {
    if (!active) return;
    const onFast = (e: Event) => {
      const dir = (e as CustomEvent<number>).detail > 0 ? 1 : -1;
      scrollRef.current?.scrollBy({ top: dir * 280, behavior: "smooth" });
    };
    const onTop = () => scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    window.addEventListener("quiver-tv-fast-scroll", onFast);
    window.addEventListener("quiver-tv-top", onTop);
    return () => {
      window.removeEventListener("quiver-tv-fast-scroll", onFast);
      window.removeEventListener("quiver-tv-top", onTop);
    };
  }, [active]);

  useInputHandler(
    {
      onAction: atOnce((action) => {
        if (action === "tabPrev") return onTabStep(-1);
        if (action === "tabNext") return onTabStep(1);
        if (action === "left") stepFilter(-1);
        else if (action === "right") stepFilter(1);
        else if (action === "down") scrollRef.current?.scrollBy({ top: 180, behavior: "smooth" });
        else if (action === "up") {
          if ((scrollRef.current?.scrollTop ?? 0) <= 4 && onTopUp) onTopUp();
          else scrollRef.current?.scrollBy({ top: -180, behavior: "smooth" });
        }
        else if (action === "accept" && nextCursor) loadMore();
        else if (action === "secondary") onOptions();
        else if (action === "menu") onMenu?.();
        else if (action === "back" || action === "details") onBack();
      }),
      hints: (): ButtonHint[] => [
        { action: "right", label: t`Filter` },
        ...(nextCursor ? [{ action: "accept" as const, label: t`Load more` }] : []),
        { action: "secondary", label: t`Options` },
        { action: "back", label: t({ message: "Back", comment: "Controller hint: what Back does, closing or going back" }) },
      ],
    },
    LAYER.overlay,
    active,
  );

  const share = runsWellShare(entry);
  const runsCount = entry.recommended ?? 0;
  const issuesCount = entry.reportIssues ?? 0;
  const brokenCount = entry.reportBroken ?? 0;

  const filterLabels: Record<Filter, string> = {
    all: t`All (${total})`,
    runs: t`Runs great (${runsCount})`,
    issues: t`Issues (${issuesCount})`,
    broken: t`Doesn't run (${brokenCount})`,
  };

  return (
    <div className="tv-details-feedback flex min-h-0 flex-1 flex-col gap-3">
      {/* Summary & filter pills */}
      <div className="flex flex-none flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0d1420cc] px-5 py-3.5">
        <div className="flex items-center gap-3">
          {share !== undefined ? (
            <span
              className={`rounded-xl border px-3 py-1.5 text-base font-extrabold ${
                share >= 80
                  ? "border-[#8ac3a255] bg-[#8ac3a222] text-[#bbf7d0]"
                  : share >= 50
                    ? "border-[#fbbf2455] bg-[#fbbf2420] text-[#fde68a]"
                    : "border-[#e38c8755] bg-[#e38c8724] text-[#fecaca]"
              }`}
            >
              {t`${share}% runs well`}
            </span>
          ) : (
            <span className="rounded-xl border border-white/12 bg-white/6 px-3 py-1.5 text-sm font-bold text-text-2">
              {total ? plural(total, { one: "# report", other: "# reports" }) : t`No reports yet`}
            </span>
          )}
          <span className="text-[calc(var(--u)*13)] text-muted">
            {total ? plural(total, { one: "Based on # player report", other: "Based on # player reports" }) : t`Player compatibility reports`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label={t`Filter feedback`}>
          {FILTERS.map((f, i) => {
            const isCur = i === filterIdx;
            return (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={isCur}
                className={`rounded-full border px-3 py-1 font-[inherit] text-[calc(var(--u)*12.5)] font-semibold transition-colors [.tv-root.tv-pointer_&]:cursor-pointer ${
                  isCur
                    ? "border-transparent bg-accent text-[#04121b] shadow-[0_0_calc(var(--u)*12)_var(--tv-glow)]"
                    : "border-white/12 bg-white/6 text-text-2 hover:bg-white/12 hover:text-white"
                }`}
                onClick={() => ((filterRef.current = i), setFilterIdx(i))}
              >
                {filterLabels[f]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Reviews list */}
      <div
        ref={scrollRef}
        className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-1 [scrollbar-width:thin]"
      >
        {reviews === undefined ? (
          <div className="flex items-center justify-center gap-2.5 py-10 text-muted" role="status">
            <Loader2 className="size-5 animate-spin text-accent" aria-hidden="true" />
            <Trans>Loading player feedback…</Trans>
          </div>
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#0d1420aa] py-12 text-center text-muted">
            <MessageSquareText className="size-6 text-accent/70" aria-hidden="true" />
            <p className="m-0 text-sm">
              {notFound
                ? t`This app is no longer listed on Quiver, so its reviews aren't available.`
                : filter === "all"
                  ? t`No player reports for this app yet.`
                  : t`No reports match this filter.`}
            </p>
          </div>
        ) : (
          <>
            {shown.map((r) => {
              const badge = tierBadge(tierOf(r));
              const osName = r.platform ? ((OS_NAMES as Record<string, string>)[r.platform] ?? r.platform) : undefined;
              const date = new Date(r.createdAt).toLocaleDateString(i18n.locale, { dateStyle: "medium" });
              return (
                <article
                  key={r.id}
                  className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#0d1420cc] px-5 py-4"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${badge.cls}`}>
                      {badge.icon}
                      {badge.label}
                    </span>
                    <strong className="text-sm font-bold text-strong">{r.author}</strong>
                    {osName && <span className="text-xs text-muted">{osName}</span>}
                    {r.version && <span className="rounded bg-white/8 px-2 py-0.5 font-mono text-xs text-text-2">{versionLabel(r.version)}</span>}
                    <span className="ml-auto text-xs text-muted">{date}</span>
                  </div>
                  {r.body.trim() && (
                    <p className="m-0 whitespace-pre-line text-[calc(var(--u)*14)] leading-relaxed text-fg">{r.body}</p>
                  )}
                  {r.replies && r.replies.length > 0 && (
                    <div className="mt-1 flex flex-col gap-1.5 border-l-2 border-accent/50 pl-3.5">
                      {r.replies.map((rep) => (
                        <div key={rep.id} className="text-[calc(var(--u)*13)] text-text-2">
                          <span className="font-bold text-accent">{rep.author}</span>{" "}
                          <span className="whitespace-pre-line">{rep.body}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
            {nextCursor && (
              <button
                type="button"
                className="self-center rounded-full border border-white/15 bg-white/8 px-5 py-2 font-[inherit] text-sm font-semibold text-white hover:bg-white/14 [.tv-root.tv-pointer_&]:cursor-pointer"
                disabled={loadingMore}
                onClick={loadMore}
              >
                {loadingMore ? t`Loading…` : t`Load more reports`}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
