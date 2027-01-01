// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, type Client, type Entry, type Feedback, type FeedbackTier, type Page, type ReviewsQuery } from "@quiverlauncher/api";
import { appKey, forgetApps, keptAnswer, prefetchReviews } from "./app-memory";
import { arrange, listToAsk, useReviewList, type ReviewQuery } from "./review-list";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** `n` is its place among the app's reviews, the newest first. */
const review = (n: number, tier: FeedbackTier) => ({ id: `r${n}`, tier, result: tier === "runs" || tier === "broken" ? tier : "issues", body: "", createdAt: 1000 - n }) as Feedback;
/** Dusklight's shape: 126 run great, 4 and 3 with issues, and the one that doesn't run many pages in. */
const DUSKLIGHT = Array.from({ length: 134 }, (_, i) => review(i, i === 90 ? "broken" : [20, 40, 60, 80].includes(i) ? "minor" : [30, 50, 70].includes(i) ? "major" : "runs"));
const entryOf = (all: Feedback[], slug = "dusklight") => {
  const of = (tier: FeedbackTier) => all.filter((r) => r.tier === tier).length;
  return { slug, recommended: of("runs"), reportIssues: of("minor") + of("major"), reportMinor: of("minor"), reportBroken: of("broken") } as Entry;
};

/** A site with `all`, whose answers can be held back; `old` is one from before verdicts and orders. */
function site(all: Feedback[], { old = false } = {}) {
  const asked: string[] = [];
  const held: (() => void)[] = [];
  const control = { old, hold: false, fail: 0 };
  const reviews = vi.fn(async (_slug: string, cursor?: string | null, limit = 12, { verdict, sort }: ReviewsQuery = {}): Promise<Page<Feedback>> => {
    asked.push([verdict ?? "all", sort ?? "newest", cursor ?? 0].join(" "));
    if (control.hold) await new Promise<void>((go) => held.push(go));
    if (control.fail) throw new ApiError(control.fail, "no");
    if (control.old && sort === "oldest") throw new ApiError(400, "Unknown sort");
    const list = arrange(all, { verdict: (!control.old && verdict) || "all", sort: sort ?? "newest" });
    const end = Number(cursor ?? 0) + limit;
    return { items: list.slice(end - limit, end), nextCursor: end < list.length ? String(end) : null, isDone: end >= list.length };
  });
  return { client: { reviews } as unknown as Client, asked, held, control };
}

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  forgetApps();
  vi.useRealTimers();
});

const ALL: ReviewQuery = { verdict: "all", sort: "newest" };
async function open(client: Client, entry: Entry, first: Partial<ReviewQuery> = {}, wait = 0) {
  const now = {} as { list: ReturnType<typeof useReviewList> };
  const Listing = ({ query, entry }: { query: ReviewQuery; entry: Entry }) => ((now.list = useReviewList(client, entry, query, wait)), null);
  root = createRoot(document.createElement("div"));
  const show = (query: Partial<ReviewQuery>, of = entry) => act(async () => root!.render(<Listing query={{ ...ALL, ...query }} entry={of} />));
  await show(first);
  return { now, show, ids: () => now.list.items?.map((r) => r.id) };
}

describe("what to ask the site for", () => {
  const some = { items: [], next: "10" };
  const whole = { items: [], next: null };
  const broken: ReviewQuery = { verdict: "broken", sort: "newest" };
  it("is the query itself, unless its answer, or a whole list that holds it, is here", () => {
    expect(listToAsk({}, ALL, 134)).toEqual(ALL);
    expect(listToAsk({ "all|newest": some }, broken, 134)).toEqual(broken);
    expect(listToAsk({ "all|newest": whole }, broken, 134)).toBeNull();
    expect(listToAsk({ "all|oldest": whole }, { verdict: "broken", sort: "oldest" }, 134)).toBeNull();
    expect(listToAsk({ "broken|newest": whole }, { verdict: "broken", sort: "oldest" }, 134)).toBeNull();
    expect(listToAsk({ "broken|newest": whole }, ALL, 134)).toEqual(ALL);
  });
  it("is every review first where they fit in one page, and the query if they didn't", () => {
    expect(listToAsk({}, broken, 10)).toEqual(ALL);
    expect(listToAsk({ "all|newest": some }, broken, 10)).toEqual(broken);
  });
});

describe("useReviewList", () => {
  it("finds the one review that doesn't run without the pages before it, and keeps the verdict and order as more load", async () => {
    const s = site(DUSKLIGHT);
    const { now, show, ids } = await open(s.client, entryOf(DUSKLIGHT), { verdict: "broken" });
    expect(ids()).toEqual(["r90"]);
    expect(now.list.hasMore).toBe(false);
    await show({ verdict: "runs", sort: "oldest" });
    expect(ids()?.[0]).toBe("r133");
    await act(async () => void (await now.list.loadMore()));
    expect(ids()).toHaveLength(20);
    expect(s.asked).toEqual(["broken newest 0", "runs oldest 0", "runs oldest 10"]);
    // Back to one it has: nothing more is asked.
    await show({ verdict: "broken" });
    expect(ids()).toEqual(["r90"]);
    expect(s.asked).toHaveLength(3);
  });

  it("asks for nothing more once every review is here", async () => {
    const few = DUSKLIGHT.slice(20, 32);
    const s = site(few);
    const { now, show, ids } = await open(s.client, entryOf(few));
    await act(async () => void (await now.list.loadMore()));
    expect(s.asked).toEqual(["all newest 0", "all newest 10"]);
    await show({ verdict: "major" });
    expect(ids()).toEqual(["r30"]);
    await show({ sort: "oldest" });
    expect(ids()?.[0]).toBe("r31");
    await show({ verdict: "broken" });
    expect(ids()).toEqual([]);
    expect(s.asked).toHaveLength(2);
  });

  it("leaves out answers that come after the player moved on, a next page's too", async () => {
    const s = site(DUSKLIGHT);
    const { now, show, ids } = await open(s.client, entryOf(DUSKLIGHT));
    s.control.hold = true;
    let more: Promise<boolean> | undefined;
    act(() => void (more = now.list.loadMore()));
    await show({ verdict: "runs" });
    await show({ verdict: "minor" });
    expect(ids()).toBeUndefined();
    const [page2, runs, minor] = s.held;
    await act(async () => minor());
    expect(ids()).toEqual(["r20", "r40", "r60", "r80"]);
    await act(async () => (runs(), page2()));
    expect(await more).toBe(false);
    expect(ids()).toEqual(["r20", "r40", "r60", "r80"]);
    await show({});
    expect(ids()).toHaveLength(10);
    expect(now.list.loadingMore).toBe(false);
  });

  it("works as before with a site that doesn't know verdicts or the oldest first yet", async () => {
    const s = site(DUSKLIGHT, { old: true });
    const { now, show, ids } = await open(s.client, entryOf(DUSKLIGHT));
    await act(async () => void (await now.list.loadMore()));
    await act(async () => void (await now.list.loadMore()));
    // All of what had loaded is looked through, not its first page alone.
    await show({ verdict: "minor" });
    expect(ids()).toEqual(["r20"]);
    expect(now.list.hasMore).toBe(true);
    await show({ sort: "oldest" });
    expect(now.list.failed).toBeNull();
    expect(ids()?.[0]).toBe("r29");
    await act(async () => void (await now.list.loadMore()));
    expect(ids()?.[0]).toBe("r39");
    expect(s.asked).toEqual(["all newest 0", "all newest 10", "all newest 20", "minor newest 0", "all oldest 0", "all newest 30"]);
    // Every verdict isn't kept as one's first page.
    expect(keptAnswer(appKey.reviews("dusklight", "minor"))).toBeUndefined();
  });

  it("keeps no page of every verdict as one verdict's, when the player left before it came or only a later page shows it", async () => {
    const s = site(DUSKLIGHT, { old: true });
    const leave = () => act(() => root?.unmount());
    s.control.hold = true;
    await open(s.client, entryOf(DUSKLIGHT), { verdict: "broken" });
    leave();
    await act(async () => s.held[0]());
    expect(keptAnswer(appKey.reviews("dusklight", "broken"))).toBeUndefined();

    // The first ten all run great, so only the third page tells; the player stays for it, then leaves before it.
    for (const stays of [true, false]) {
      s.control.hold = false;
      const { now } = await open(s.client, entryOf(DUSKLIGHT), { verdict: "runs" });
      await act(async () => void (await now.list.loadMore()));
      expect(keptAnswer(appKey.reviews("dusklight", "runs"))).toBeDefined();
      s.control.hold = true;
      act(() => void now.list.loadMore());
      if (!stays) leave();
      await act(async () => s.held.at(-1)!());
      expect(keptAnswer(appKey.reviews("dusklight", "runs"))).toBeUndefined();
      if (stays) leave();
    }
  });

  it("asks only for the verdict rested on, with `wait`", async () => {
    vi.useFakeTimers();
    const s = site(DUSKLIGHT);
    const { show, ids } = await open(s.client, entryOf(DUSKLIGHT), {}, 170);
    for (const verdict of ["runs", "minor", "major", "broken"] as const) {
      await show({ verdict });
      await act(async () => vi.advanceTimersByTime(100));
    }
    expect(s.asked).toEqual(["all newest 0"]);
    await act(async () => vi.advanceTimersByTime(70));
    expect(s.asked).toEqual(["all newest 0", "broken newest 0"]);
    expect(ids()).toEqual(["r90"]);
  });

  it("can be asked again after an error, and starts over from a cursor the site no longer takes", async () => {
    const s = site(DUSKLIGHT);
    s.control.fail = 500;
    const { now, ids } = await open(s.client, entryOf(DUSKLIGHT), { verdict: "runs" });
    expect(now.list.failed).toMatchObject({ gone: false });
    s.control.fail = 0;
    await act(async () => now.list.retry());
    expect(now.list.failed).toBeNull();
    expect(ids()).toHaveLength(10);
    s.control.fail = 503;
    await act(async () => void (await now.list.loadMore()));
    expect(now.list.moreFailed).toBe(true);
    expect(ids()).toHaveLength(10);
    s.control.fail = 0;
    await act(async () => void (await now.list.loadMore()));
    expect(ids()).toHaveLength(20);
    s.client.reviews = vi.fn(s.client.reviews).mockRejectedValueOnce(new ApiError(400, "Bad cursor"));
    await act(async () => void (await now.list.loadMore()));
    expect(ids()).toHaveLength(10);
  });

  it("shares the page asked ahead, and asks for every list anew after the player's own feedback", async () => {
    const s = site(DUSKLIGHT);
    prefetchReviews(s.client, "dusklight");
    const { now, show } = await open(s.client, entryOf(DUSKLIGHT));
    await show({ verdict: "broken" });
    expect(s.asked).toEqual(["all newest 0", "broken newest 0"]);
    expect(keptAnswer<Page<Feedback>>(appKey.reviews("dusklight"))?.items).toHaveLength(10);
    await act(async () => now.list.refresh());
    expect(s.asked.slice(2)).toEqual(["broken newest 0"]);
    await show({});
    expect(s.asked.slice(3)).toEqual(["all newest 0"]);
    for (const key of [appKey.reviews("dusklight"), appKey.reviews("dusklight", "broken")]) expect(keptAnswer(key)).toBeUndefined();
  });

  it("lists another app's own reviews once the page moves on to it", async () => {
    const s = site(DUSKLIGHT);
    const { show, now } = await open(s.client, entryOf(DUSKLIGHT));
    s.control.hold = true;
    await show({}, entryOf(DUSKLIGHT, "other"));
    expect(now.list.items).toBeUndefined();
  });
});
