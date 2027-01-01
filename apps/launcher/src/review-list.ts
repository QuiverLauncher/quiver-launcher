/**
 * The player feedback an app's page lists, on the desktop (feedback.tsx) and in TV mode (TvDetailsFeedback.tsx). The
 * verdict and the order are asked of the site, as the one review a player looks for may be many pages in. With every
 * review already here, both are done here instead, and nothing is asked.
 */
import { useEffect, useRef, useState } from "react";
import { ApiError, tierOf, type Client, type Entry, type Feedback, type FeedbackSort, type FeedbackTier, type Page, type ReviewsQuery } from "@quiverlauncher/api";
import { FIRST_REVIEWS, answer, appKey, forgetKey, forgetReviews, keptAnswer } from "./app-memory";

export type ReviewQuery = { verdict: FeedbackTier | "all"; sort: FeedbackSort };
/** What has come of one query: its pages so far, and where the next one starts. */
type Listed = { items: Feedback[]; next: string | null };
type Lists = Record<string, Listed | undefined>;

const EVERY: ReviewQuery = { verdict: "all", sort: "newest" };
const keyOf = ({ verdict, sort }: ReviewQuery) => `${verdict}|${sort}`;
const listedOf = (page: Page<Feedback>): Listed => ({ items: page.items, next: page.isDone ? null : page.nextCursor });

/** How many reports an app has of each verdict, without those marked fixed. */
export function reportCounts(entry: Entry): Record<FeedbackTier, number> {
  const minor = entry.reportMinor ?? 0;
  return { runs: entry.recommended ?? 0, minor, major: Math.max(0, (entry.reportIssues ?? 0) - minor), broken: entry.reportBroken ?? 0 };
}

/** `items` of one verdict, in the order asked for: what the site answers with, done here. */
export function arrange(items: Feedback[], { verdict, sort }: ReviewQuery): Feedback[] {
  const of = verdict === "all" ? items : items.filter((r) => tierOf(r) === verdict);
  return [...of].sort((a, b) => (sort === "oldest" ? a.createdAt - b.createdAt : b.createdAt - a.createdAt));
}

/** A list that came whole and holds everything `query` asks for, if there is one. */
export function wholeList(lists: Lists, { verdict }: ReviewQuery): Listed | undefined {
  return (["all", verdict] as const)
    .flatMap((v) => [lists[keyOf({ verdict: v, sort: "newest" })], lists[keyOf({ verdict: v, sort: "oldest" })]])
    .find((l) => l && l.next === null);
}

/**
 * The list to ask the site for, or none when what's asked for is here. An app with no more reviews than a page holds
 * is asked for all of them: that page is a static file, and then every verdict and order is done here.
 */
export function listToAsk(lists: Lists, query: ReviewQuery, total: number): ReviewQuery | null {
  if (lists[keyOf(query)] || wholeList(lists, query)) return null;
  return !lists[keyOf(EVERY)] && total <= FIRST_REVIEWS ? EVERY : query;
}

/** Whether the site answered with every verdict, as one that doesn't know verdicts yet does. */
const ignoredVerdict = (query: ReviewQuery, page: Page<Feedback>) => query.verdict !== "all" && page.items.some((r) => tierOf(r) !== query.verdict);

/** `lists` with one more page of `query`: its first, or the one on from what it has. */
export function withPage(lists: Lists, query: ReviewQuery, page: Page<Feedback>, more = false): Lists {
  const key = keyOf(query);
  const before = more ? (lists[key]?.items ?? []) : [];
  const seen = new Set(before.map((r) => r.id));
  const list = { items: [...before, ...page.items.filter((r) => !seen.has(r.id))], next: listedOf(page).next };
  if (!ignoredVerdict(query, page)) return { ...lists, [key]: list };
  // These are pages of the list of every verdict, then, which may have got further by itself.
  const all = keyOf({ verdict: "all", sort: query.sort });
  const further = lists[all] && lists[all].items.length >= list.items.length;
  return { ...lists, [key]: undefined, [all]: further ? lists[all] : list };
}

/** What to ask the client for: nothing of what the site does by itself. */
const optionsOf = ({ verdict, sort }: ReviewQuery): ReviewsQuery => ({ ...(verdict !== "all" ? { verdict } : {}), ...(sort === "oldest" ? { sort } : {}) });

type Held = {
  client: Client;
  slug: string;
  reported: boolean;
  /** Counts the times everything was asked for anew (`refresh`). */
  round: number;
  lists: Lists;
  /** What was listed before a refresh, shown until the new answer comes. */
  before?: { key: string; list: Listed };
  /** What this site turned out not to know yet: a verdict, or the oldest first. */
  noVerdict: boolean;
  noOldest: boolean;
};

/** An app's feedback of one verdict, in one order. `wait` (ms) holds back a request while the player steps through verdicts. */
export function useReviewList(client: Client, entry: Entry, asked: ReviewQuery, wait = 0) {
  const { slug } = entry;
  const counts = reportCounts(entry);
  const total = counts.runs + counts.minor + counts.major + counts.broken;
  const reported = total > 0;
  const expected = (q: ReviewQuery) => (q.verdict === "all" ? total : counts[q.verdict]);
  /** A first page kept from before, unless it's empty where the app has reports: that one is out of date. */
  const kept = (q: ReviewQuery) => {
    const page = keptAnswer<Page<Feedback>>(appKey.reviews(slug, q.verdict, q.sort));
    return page && (page.items.length > 0 || expected(q) === 0) ? page : undefined;
  };
  const fresh = (): Held => {
    const lists: Lists = {};
    for (const q of [EVERY, asked]) {
      const page = kept(q);
      if (page) lists[keyOf(q)] = listedOf(page);
    }
    return { client, slug, reported, round: 0, lists, noVerdict: false, noOldest: false };
  };
  const [state, setState] = useState(fresh);
  let held = state;
  // Another app, or its first report: nothing listed so far is its.
  if (held.client !== client || held.slug !== slug || held.reported !== reported) {
    held = { ...fresh(), round: held.slug === slug ? held.round : 0 };
    setState(held);
  }
  const { lists, round, before, noVerdict, noOldest } = held;

  const query: ReviewQuery = { verdict: noVerdict ? "all" : asked.verdict, sort: noOldest ? "newest" : asked.sort };
  const key = keyOf(query);
  const target = slug ? listToAsk(lists, query, total) : null;
  const targetKey = target && keyOf(target);

  const [failed, setFailed] = useState<{ key: string; gone: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setFailed(null);
    if (!target || !targetKey) return;
    let live = true;
    const memory = appKey.reviews(slug, target.verdict, target.sort);
    const ask = () => client.reviews(slug, null, FIRST_REVIEWS, optionsOf(target));
    const go = () => {
      if (!kept(target) && keptAnswer(memory)) forgetKey(memory);
      // After the player's own change the site's copies can be a minute behind, so those aren't kept for the next visit.
      (round ? ask() : answer(memory, ask)).then(
        (page) => {
          const ignored = ignoredVerdict(target, page);
          // Even once the player has left: kept, it would pass for this verdict's list on the next visit.
          if (ignored) forgetKey(memory);
          if (!live) return;
          setState((s) => ({ ...s, before: undefined, lists: withPage(s.lists, target, page), noVerdict: s.noVerdict || ignored }));
        },
        (error: unknown) => {
          if (!live) return;
          const status = error instanceof ApiError ? error.status : 0;
          // A site from before the oldest first refuses it: the newest, put in order here.
          if (status === 400 && target.sort === "oldest") setState((s) => ({ ...s, noOldest: true }));
          else {
            setState((s) => ({ ...s, before: undefined }));
            setFailed({ key: targetKey, gone: status === 404 });
          }
        },
      );
    };
    const timer = wait && targetKey !== keyOf(EVERY) && !kept(target) ? setTimeout(go, wait) : undefined;
    if (timer === undefined) go();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [client, slug, reported, round, targetKey, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load more, for the list on the screen only: an answer that comes after the player moved on is left out.
  const [more, setMore] = useState<"loading" | "failed" | null>(null);
  const turn = useRef<{ busy: boolean }>({ busy: false });
  useEffect(() => {
    turn.current = { busy: false };
    setMore(null);
    return () => void (turn.current = { busy: true });
  }, [client, slug, reported, round, key]);

  const whole = wholeList(lists, query);
  const list = lists[key];
  const shown = whole ?? list ?? (before?.key === key ? before.list : undefined);
  const next = whole ? null : (shown?.next ?? null);

  /** Everything anew, leaving the list on the screen until it comes. */
  const refresh = () => {
    forgetReviews(slug);
    setState((s) => ({ ...s, round: s.round + 1, lists: {}, before: shown && { key, list: shown } }));
  };
  /** The next page; whether the list it was asked for is still the one on the screen. */
  const loadMore = async (): Promise<boolean> => {
    const mine = turn.current;
    if (!next || !list || mine.busy) return false;
    mine.busy = true;
    setMore("loading");
    try {
      const page = await client.reviews(slug, next, FIRST_REVIEWS, optionsOf(query));
      const ignored = ignoredVerdict(query, page);
      // The first page was of every verdict too, then, though all of it happened to match.
      if (ignored) forgetKey(appKey.reviews(slug, query.verdict, query.sort));
      if (turn.current !== mine) return false;
      mine.busy = false;
      setMore(null);
      setState((s) => ({ ...s, lists: withPage(s.lists, query, page, true), noVerdict: s.noVerdict || ignored }));
      return true;
    } catch (error) {
      if (turn.current !== mine) return false;
      mine.busy = false;
      // A cursor the site no longer takes never will be: the list starts over.
      if (error instanceof ApiError && error.status === 400) {
        refresh();
        return false;
      }
      setMore("failed");
      return true;
    }
  };

  return {
    /** What to list, of the verdict and in the order asked for; undefined until the site has answered. */
    items: shown ? arrange(shown.items, asked) : slug ? undefined : [],
    /** More pages, that may hold more of what's asked for. */
    hasMore: next !== null,
    /** Every review here so far, whatever its verdict: what the filters to offer go by. */
    known: [...(lists[keyOf(EVERY)]?.items ?? []), ...(shown?.items ?? [])],
    failed: shown || failed?.key !== targetKey ? null : failed,
    loadingMore: more === "loading",
    moreFailed: more === "failed",
    loadMore,
    refresh,
    /** Asks again for what didn't come. */
    retry: () => setAttempt((n) => n + 1),
  };
}
