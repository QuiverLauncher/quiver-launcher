import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, createClient, DEFAULT_API, DEFAULT_CDN, FALLBACK_API, ratingVerdict } from "./index";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

afterEach(() => {
  vi.useRealTimers();
});

describe("@quiverlauncher/api client", () => {
  it("fails over from DEFAULT_API to FALLBACK_API on transport error, honors cooldown, and probes primary again after cooldown", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 5, 1));

    const calls: string[] = [];
    let primaryDown = true;
    const onFallback = vi.fn();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith(DEFAULT_API) && primaryDown) {
        throw new TypeError("network failed");
      }
      return jsonResponse({ items: [], nextCursor: null });
    });

    const client = createClient(DEFAULT_API, {
      fetch: fetchMock,
      fallbackCooldownMs: 60_000,
      onFallback,
    });

    // First call hits primary, fails with transport error, and succeeds via fallback.
    await client.apps();
    expect(calls).toEqual([`${DEFAULT_API}/apps?limit=48`, `${FALLBACK_API}/apps?limit=48`]);
    expect(onFallback).toHaveBeenCalledTimes(1);

    // Within cooldown, requests go straight to FALLBACK_API without hitting DEFAULT_API.
    calls.length = 0;
    vi.advanceTimersByTime(30_000);
    await client.apps();
    expect(calls).toEqual([`${FALLBACK_API}/apps?limit=48`]);
    expect(onFallback).toHaveBeenCalledTimes(1);

    // Once cooldown elapses and primary recovers, requests return to DEFAULT_API.
    calls.length = 0;
    primaryDown = false;
    vi.advanceTimersByTime(31_000);
    await client.apps();
    expect(calls).toEqual([`${DEFAULT_API}/apps?limit=48`]);
  });

  it("falls back per-request on 5xx without locking cooldown, and calls onUnreachable once when both fail", async () => {
    const calls: string[] = [];
    const onUnreachable = vi.fn();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      return jsonResponse({ error: { message: "bad gateway" } }, 502);
    });

    const client = createClient(DEFAULT_API, { fetch: fetchMock, onUnreachable, cdn: null });
    await expect(client.facets()).rejects.toMatchObject({ status: 502, message: "bad gateway" });
    await expect(client.facets()).rejects.toBeInstanceOf(ApiError);
    expect(onUnreachable).toHaveBeenCalledTimes(1);
    // Both calls tried DEFAULT_API first because 5xx does not activate transport cooldown.
    expect(calls.filter((u) => u.startsWith(DEFAULT_API))).toHaveLength(2);
  });

  it("never falls back when given a custom non-default base URL", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      throw new TypeError("offline");
    });

    const client = createClient("http://127.0.0.1:9999/api/v1", { fetch: fetchMock });
    await expect(client.facets()).rejects.toThrow("offline");
    expect(calls).toEqual(["http://127.0.0.1:9999/api/v1/facets"]);
  });

  it("serializes apps() filters, single vs multi params, maker prefixes, hideDevelopers cap, and fresh cache mode", async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push({ url: String(input), init });
      return jsonResponse({ items: [], nextCursor: null });
    });

    const client = createClient("https://test.local/api/v1", { fetch: fetchMock });

    // Single values use the compact legacy param names.
    await client.apps({
      os: "linux",
      projectType: "port",
      console: "maker:nintendo",
      search: "  zelda  ",
      sort: "name",
      fresh: true,
    });
    const first = new URL(seen[0]!.url);
    expect(first.searchParams.get("os")).toBe("linux");
    expect(first.searchParams.get("projectType")).toBe("port");
    expect(first.searchParams.get("maker")).toBe("nintendo");
    expect(first.searchParams.get("search")).toBe("zelda");
    expect(seen[0]!.init?.cache).toBe("no-cache");

    // Multi values use plural params and hideDevelopers is capped at 50 entries.
    const manyDevs = Array.from({ length: 60 }, (_, i) => `dev-${i}`);
    await client.apps({
      platforms: ["windows", "linux"],
      projectTypes: ["port", "tool"],
      consoles: ["n64", "maker:sega", "ps1"],
      verdicts: ["runs", "minor"],
      formats: ["flatpak", "appimage"],
      hideDevelopers: manyDevs,
    });
    const second = new URL(seen[1]!.url);
    expect(second.searchParams.get("platforms")).toBe("windows,linux");
    expect(second.searchParams.get("projectTypes")).toBe("port,tool");
    expect(second.searchParams.get("consoles")).toBe("n64,ps1");
    expect(second.searchParams.get("makers")).toBe("sega");
    expect(second.searchParams.get("verdicts")).toBe("runs,minor");
    expect(second.searchParams.get("formats")).toBe("flatpak,appimage");
    expect(second.searchParams.get("hideDevelopers")!.split(",")).toHaveLength(50);

    // Single-element verdicts/formats serialize as singular verdict/format for cache parity.
    await client.apps({
      verdicts: ["runs"],
      formats: ["flatpak"],
    });
    const third = new URL(seen[2]!.url);
    expect(third.searchParams.get("verdict")).toBe("runs");
    expect(third.searchParams.get("verdicts")).toBeNull();
    expect(third.searchParams.get("format")).toBe("flatpak");
    expect(third.searchParams.get("formats")).toBeNull();
  });

  it("guards app(), maps 404 to null on optional lookups, and filters matchingGames()", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/apps/bad-shape")) return jsonResponse({ entry: {} });
      if (url.pathname.endsWith("/readme")) return jsonResponse({ error: { message: "nope" } }, 404);
      if (url.pathname.endsWith("/developers/boom")) return jsonResponse({ error: { message: "boom" } }, 500);
      if (url.pathname.endsWith("/games")) {
        return jsonResponse({
          items: [
            { id: "g1", slug: "zelda", title: "Zelda", apps: 2 },
            { id: "g2", slug: "bad", title: "Bad" },
          ],
        });
      }
      return jsonResponse({});
    });

    const client = createClient("https://test.local/api/v1", { fetch: fetchMock });

    await expect(client.app("")).rejects.toMatchObject({ status: 404 });
    await expect(client.app("bad-shape")).rejects.toMatchObject({ status: 404 });
    expect(await client.readme("missing")).toBeNull();
    await expect(client.developer("boom")).rejects.toMatchObject({ status: 500 });

    expect(await client.matchingGames("a")).toEqual([]);
    expect(await client.matchingGames("  zelda ")).toEqual([{ id: "g1", slug: "zelda", title: "Zelda", apps: 2 }]);
  });

  it("rejects malformed JSON and unexpected response envelopes with ApiError(502)", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/facets")) return new Response("<html>captive portal</html>", { status: 200 });
      if (url.pathname.endsWith("/apps")) return jsonResponse({ items: "not-an-array", nextCursor: null });
      if (url.pathname.endsWith("/releases")) return jsonResponse({ items: [], nextCursor: 12345 });
      if (url.pathname.endsWith("/readme")) return jsonResponse({ body: "wrong-key" });
      if (url.pathname.endsWith("/setup-file")) return jsonResponse({ text: "ok" });
      if (url.pathname.endsWith("/games/mm")) return jsonResponse({ game: {}, entries: [] });
      if (url.pathname.endsWith("/lists/top")) return jsonResponse({ slug: "top" });
      if (url.pathname.endsWith("/developers/dev")) return jsonResponse({ key: "dev" });
      if (url.pathname.endsWith("/announcements")) return jsonResponse({});
      return jsonResponse({});
    });

    const client = createClient("https://test.local/api/v1", { fetch: fetchMock });

    await expect(client.facets()).rejects.toMatchObject({ status: 502 });
    await expect(client.apps()).rejects.toMatchObject({ status: 502 });
    await expect(client.releases("zelda")).rejects.toMatchObject({ status: 502 });
    await expect(client.readme("zelda")).rejects.toMatchObject({ status: 502 });
    await expect(client.setupFile("zelda")).rejects.toMatchObject({ status: 502 });
    await expect(client.game("mm")).rejects.toMatchObject({ status: 502 });
    await expect(client.sharedList("top")).rejects.toMatchObject({ status: 502 });
    await expect(client.developer("dev")).rejects.toMatchObject({ status: 502 });
    await expect(client.announcements()).rejects.toMatchObject({ status: 502 });
  });

  it("reads static snapshots from DEFAULT_CDN first, handles null readme/setupFile, and falls back to DEFAULT_API on 404 or fresh", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url === `${DEFAULT_CDN}/v1/facets.json`) return jsonResponse({ total: 42, consoles: [] });
      if (url === `${DEFAULT_CDN}/v1/announcements.json`) return jsonResponse({ items: [{ id: "a1", message: "hi", parts: [{ text: "hi" }], publishedAt: 1 }] });
      if (url === `${DEFAULT_CDN}/v1/release-status.json`) return jsonResponse({ items: [{ slug: "zelda" }], nextCursor: null, isDone: true });
      if (url === `${DEFAULT_CDN}/v1/apps/zelda/readme.json`) return jsonResponse(null);
      if (url === `${DEFAULT_CDN}/v1/apps/zelda/setup-file.json`) return jsonResponse(null);
      if (url === `${DEFAULT_CDN}/v1/apps/zelda/releases.json`) return jsonResponse({ items: [{ id: "r1" }], nextCursor: null, isDone: true });
      if (url === `${DEFAULT_CDN}/v1/shelves/added-20.json`) return jsonResponse({ items: [{ id: "e1" }], nextCursor: "c1", isDone: false });
      if (url === `${DEFAULT_CDN}/v1/apps/brand-new.json`) return new Response("missing", { status: 404 });
      if (url === `${DEFAULT_API}/apps/brand-new`) return jsonResponse({ entry: { slug: "brand-new", games: [] }, project: { slug: "brand-new" } });
      if (url.startsWith(`${DEFAULT_API}/apps?`)) return jsonResponse({ items: [{ id: "fresh1" }], nextCursor: null, isDone: true });
      return new Response("unexpected", { status: 500 });
    });

    const client = createClient(DEFAULT_API, { fetch: fetchMock });

    expect((await client.facets()).total).toBe(42);
    expect(await client.announcements()).toHaveLength(1);
    expect((await client.releaseStatus()).isDone).toBe(true);
    expect(await client.readme("zelda")).toBeNull();
    expect(await client.setupFile("zelda")).toBeNull();
    expect((await client.releases("zelda", 5)).items).toHaveLength(1);
    expect((await client.apps({ sort: "added", limit: 20 })).items).toHaveLength(1);
    // Zero DEFAULT_API calls so far!
    expect(calls.filter((u) => u.startsWith(DEFAULT_API))).toHaveLength(0);

    // 404 on CDN falls back cleanly to DEFAULT_API.
    expect((await client.app("brand-new")).entry.slug).toBe("brand-new");
    expect(calls.slice(-2)).toEqual([`${DEFAULT_CDN}/v1/apps/brand-new.json`, `${DEFAULT_API}/apps/brand-new`]);

    // `fresh: true` bypasses CDN and goes straight to DEFAULT_API.
    await client.apps({ sort: "added", limit: 20, fresh: true });
    expect(calls.at(-1)).toMatch(/^https:\/\/api\.quiverlauncher\.com\/api\/v1\/apps\?/);
  });

  it("asks the site, not the static file, for reviews by verdict or oldest first, by their public names", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return jsonResponse({ items: [], nextCursor: null, isDone: true });
    });
    const client = createClient(DEFAULT_API, { fetch: fetchMock });
    const asked = async (...args: Parameters<typeof client.reviews>) => {
      calls.length = 0;
      await client.reviews(...args);
      return calls;
    };
    const site = `${DEFAULT_API}/apps/a/reviews`;
    const file = `${DEFAULT_CDN}/v1/apps/a/reviews.json`;
    // Unfiltered, as it always was: the file, and the same addresses.
    expect(await asked("a", null, 10)).toEqual([file]);
    expect(await asked("a", null, 10, {})).toEqual([file]);
    expect(await asked("a", null, 10, { sort: "newest" })).toEqual([file]);
    expect(await asked("a")).toEqual([`${site}?limit=12`]);
    expect(await asked("a", "c/2", 10, { sort: "newest" })).toEqual([`${site}?limit=10&cursor=c%2F2`]);
    // "major" goes by that name, not the "issues" the site stores.
    for (const verdict of ["runs", "minor", "major", "broken"] as const) expect(await asked("a", null, 10, { verdict })).toEqual([`${site}?limit=10&verdict=${verdict}`]);
    expect(await asked("a", null, 10, { sort: "oldest" })).toEqual([`${site}?limit=10&sort=oldest`]);
    expect(await asked("a", "c2", 10, { verdict: "broken", sort: "oldest" })).toEqual([`${site}?limit=10&cursor=c2&verdict=broken&sort=oldest`]);
  });

  it("never sends sort=relevance, with a search or without, and sends every other order with one", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => (calls.push(String(input)), jsonResponse({ items: [], nextCursor: null, isDone: true }))) as unknown as typeof fetch;
    const client = createClient(DEFAULT_API, { fetch: fetchMock });
    const asked = async (ask: () => Promise<unknown>) => {
      calls.length = 0;
      await ask();
      return calls;
    };
    for (const search of ["zelda", "  zelda ", "", "   ", undefined])
      for (const limit of [20, 24, 48])
        for (const list of [client.apps, client.gamesCatalog]) {
          const calls = await asked(() => list({ search, sort: "relevance", limit }));
          expect(calls).not.toEqual([]);
          expect(calls.join()).not.toContain("relevance");
          for (const call of calls.filter((c) => c.startsWith(DEFAULT_API))) expect(new URL(call).searchParams.get("search")).toBe(search?.trim() || null);
        }
    for (const sort of ["rating", "stars", "updated", "added", "name"] as const) {
      expect(await asked(() => client.apps({ search: "zelda", sort, limit: 24 }))).toEqual([`${DEFAULT_API}/apps?limit=24&search=zelda&sort=${sort}`]);
      expect(await asked(() => client.gamesCatalog({ search: "zelda", sort, limit: 24 }))).toEqual([`${DEFAULT_API}/games-catalog?limit=24&search=zelda&sort=${sort}`]);
    }
    expect(await asked(() => client.gamesCatalog({ search: "zelda", sort: "ways", cursor: "games.24", limit: 24 }))).toEqual([`${DEFAULT_API}/games-catalog?limit=24&search=zelda&sort=ways&cursor=games.24`]);
  });

  it("takes a shelf file only for the sort it was made with: no sort is the site's name order", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return String(input).startsWith(DEFAULT_CDN) ? jsonResponse({ items: [{ id: "cdn" }], nextCursor: null, isDone: true }) : jsonResponse({ items: [{ id: "site" }], nextCursor: null, isDone: true });
    });
    const client = createClient(DEFAULT_API, { fetch: fetchMock });
    const first = async (q: Parameters<typeof client.apps>[0]) => (await client.apps(q)).items[0]!.id;

    // The maker shelves are published with no sort, so a newest-first maker list is the site's.
    expect(await first({ consoles: ["maker:Nintendo"], limit: 20 })).toBe("cdn");
    expect(calls.at(-1)).toBe(`${DEFAULT_CDN}/v1/shelves/maker-Nintendo-20.json`);
    expect(await first({ consoles: ["maker:Nintendo"], sort: "added", limit: 20 })).toBe("site");
    // No 20-a-page file lists the whole catalog by name; the 24 one does.
    expect(await first({ limit: 20 })).toBe("site");
    expect(await first({ limit: 24 })).toBe("cdn");
    expect(calls.at(-1)).toBe(`${DEFAULT_CDN}/v1/shelves/name-24.json`);
    // Genre-filtered queries bypass static CDN shelves and serialize genre/genres cleanly.
    expect(await first({ limit: 24, genres: ["horror"] })).toBe("site");
    expect(calls.at(-1)).toBe(`${DEFAULT_API}/apps?limit=24&genre=horror`);
    expect(await first({ limit: 24, genres: ["horror", "rpg"] })).toBe("site");
    expect(calls.at(-1)).toBe(`${DEFAULT_API}/apps?limit=24&genres=horror%2Crpg`);
  });

  it("cuts short release lists from the CDN file and pages through it before asking the site", async () => {
    const releases = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}` }));
    let cdnUp = true;
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url === `${DEFAULT_CDN}/v1/apps/zelda/releases.json`)
        return cdnUp ? jsonResponse({ items: releases, nextCursor: "site-after-file", isDone: false }) : new Response("missing", { status: 404 });
      if (url.startsWith(`${DEFAULT_API}/apps/zelda/releases?`)) {
        const limit = Number(new URL(url).searchParams.get("limit"));
        return jsonResponse({ items: releases.slice(0, limit), nextCursor: "site-next", isDone: false });
      }
      return new Response("unexpected", { status: 500 });
    });
    const client = createClient(DEFAULT_API, { fetch: fetchMock });
    const ids = (page: { items: { id: string }[] }) => page.items.map((r) => r.id);

    expect(ids(await client.releases("zelda", 1))).toEqual(["r0"]);
    const first = await client.releases("zelda", 5);
    expect(ids(first)).toEqual(["r0", "r1", "r2", "r3", "r4"]);
    expect(first.isDone).toBe(false);
    const second = await client.releases("zelda", 4, first.nextCursor);
    expect(ids(second)).toEqual(["r5", "r6", "r7", "r8"]);
    // The page reaching the file's end hands on the file's own cursor, for the site's pages after it.
    const last = await client.releases("zelda", 10, second.nextCursor);
    expect(ids(last)).toEqual(["r9", "r10", "r11"]);
    expect(last.nextCursor).toBe("site-after-file");
    expect(calls.filter((u) => u.startsWith(DEFAULT_API))).toHaveLength(0);

    await client.releases("zelda", 10, last.nextCursor);
    expect(calls.at(-1)).toBe(`${DEFAULT_API}/apps/zelda/releases?limit=10&cursor=site-after-file`);

    // A release published between pages goes on after the last one shown, not from a place in the list.
    releases.unshift({ id: "new" });
    expect(ids(await client.releases("zelda", 2, second.nextCursor))).toEqual(["r9", "r10"]);
    // The one the last page ended on gone from the file: the list goes on from where it was, rather than end.
    releases.splice(releases.findIndex((r) => r.id === "r8"), 1);
    expect(ids(await client.releases("zelda", 2, second.nextCursor))).toEqual(["r9", "r10"]);

    // The file gone between pages: the site is asked for its first hundred, and the list goes on in that.
    cdnUp = false;
    const fallback = await client.releases("zelda", 4, first.nextCursor);
    expect(ids(fallback)).toEqual(["r5", "r6", "r7", "r9"]);
    expect(calls.at(-1)).toBe(`${DEFAULT_API}/apps/zelda/releases?limit=100`);
    expect(fallback.nextCursor).toBe("file:10:r9");
  });

  it("cools down CDN on transport failure so blocked networks don't stall repeated calls", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 5, 1));
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith(DEFAULT_CDN)) throw new TypeError("blocked");
      return jsonResponse({ total: 10, consoles: [] });
    });

    const client = createClient(DEFAULT_API, { fetch: fetchMock, fallbackCooldownMs: 60_000 });
    expect((await client.facets()).total).toBe(10);
    expect(calls).toEqual([`${DEFAULT_CDN}/v1/facets.json`, `${DEFAULT_API}/facets`]);

    // Second call skips CDN while in cooldown.
    calls.length = 0;
    vi.advanceTimersByTime(30_000);
    expect((await client.facets()).total).toBe(10);
    expect(calls).toEqual([`${DEFAULT_API}/facets`]);
  });

  it("queries /games-catalog with filters, uses static CDN for unfiltered 24-item first pages, and respects AbortSignal", async () => {
    const calls: string[] = [];
    const onFallback = vi.fn();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(url);
      if (init?.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      if (url === `${DEFAULT_CDN}/v1/shelves/games-ways-24.json`) {
        return jsonResponse({ items: [{ id: "g1", slug: "oot", title: "Ocarina of Time", appCount: 3 }], nextCursor: "games.24", isDone: false });
      }
      return jsonResponse({ items: [], nextCursor: null, isDone: true });
    });

    const client = createClient(DEFAULT_API, { fetch: fetchMock, onFallback });
    const cdnPage = await client.gamesCatalog({ sort: "ways", limit: 24 });
    expect(cdnPage.items).toHaveLength(1);
    expect(calls).toEqual([`${DEFAULT_CDN}/v1/shelves/games-ways-24.json`]);

    calls.length = 0;
    await client.gamesCatalog({ search: "zelda", os: "windows", consoles: ["n64"], setup: "easy", sort: "rating", limit: 48 });
    expect(calls).toEqual([`${DEFAULT_API}/games-catalog?limit=48&search=zelda&os=windows&console=n64&sort=rating&setup=easy`]);

    const controller = new AbortController();
    controller.abort();
    await expect(client.gamesCatalog({ search: "mario", signal: controller.signal })).rejects.toThrow();
    expect(onFallback).not.toHaveBeenCalled();
  });

  it("reads catalogSnapshot strictly from static CDN, follows cdn cursors, stops early once all ids are found, and never falls back to API", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url === `${DEFAULT_CDN}/v1/catalog/added/1.json`) {
        return jsonResponse({
          items: [
            { id: "a1", slug: "a1", genres: ["rpg"] },
            { id: "other", slug: "other", genres: ["puzzle"] },
          ],
          nextCursor: "cdn-run123-2",
          isDone: false,
        });
      }
      if (url === `${DEFAULT_CDN}/v1/catalog/added/run123/2.json`) {
        return jsonResponse({
          items: [{ id: "a2", slug: "a2", genres: ["horror"] }],
          nextCursor: "cdn-run123-3",
          isDone: false,
        });
      }
      return jsonResponse({ error: { message: "should not be requested" } }, 500);
    });

    const client = createClient(DEFAULT_API, { fetch: fetchMock });
    const entries = await client.catalogSnapshot(new Set(["a1", "a2"]));
    expect(entries?.map((e) => e.id)).toEqual(["a1", "a2"]);
    // Stopped early once both requested IDs were found; never touched file 3 or DEFAULT_API.
    expect(calls).toEqual([
      `${DEFAULT_CDN}/v1/catalog/added/1.json`,
      `${DEFAULT_CDN}/v1/catalog/added/run123/2.json`,
    ]);

    // Returns null without touching the API when CDN is disabled or misses.
    const noCdnCalls: string[] = [];
    const noCdn = createClient("https://custom.local/api/v1", {
      fetch: vi.fn(async (u: RequestInfo | URL) => {
        noCdnCalls.push(String(u));
        return jsonResponse({}, 500);
      }),
    });
    expect(await noCdn.catalogSnapshot(new Set(["a1"]))).toBeNull();
    expect(noCdnCalls).toEqual([]);

    const missCalls: string[] = [];
    const missClient = createClient(DEFAULT_API, {
      fetch: vi.fn(async (u: RequestInfo | URL) => {
        missCalls.push(String(u));
        return jsonResponse({}, 404);
      }),
    });
    expect(await missClient.catalogSnapshot(new Set(["a1"]))).toBeNull();
    expect(missCalls).toEqual([`${DEFAULT_CDN}/v1/catalog/added/1.json`]);
  });
});

describe("ratingVerdict", () => {
  const v = (runs: number, minor: number, major: number, broken: number) =>
    ratingVerdict({ recommended: runs, reportMinor: minor, reportIssues: minor + major, reportBroken: broken });

  it("is what most reports said", () => {
    expect(v(0, 0, 0, 0)).toBe("unrated");
    expect(v(3, 1, 1, 1)).toBe("runs");
    expect(v(1, 3, 1, 1)).toBe("minor");
    expect(v(1, 1, 3, 1)).toBe("major");
    expect(v(1, 1, 1, 3)).toBe("broken");
  });

  it("gives a tie to the more careful verdict, as the site's and Score's do: broken > major > minor > runs", () => {
    expect(v(2, 0, 0, 2)).toBe("broken");
    expect(v(0, 2, 0, 2)).toBe("broken");
    expect(v(0, 0, 2, 2)).toBe("broken");
    expect(v(2, 2, 2, 2)).toBe("broken");
    expect(v(2, 0, 2, 0)).toBe("major");
    expect(v(0, 2, 2, 0)).toBe("major");
    expect(v(2, 2, 0, 0)).toBe("minor");
  });

  it("reads all issues as major from a site that doesn't count minor ones", () => {
    expect(ratingVerdict({ recommended: 2, reportIssues: 2, reportBroken: 0 })).toBe("major");
  });
});

describe("what the site says of an app that left the catalog", () => {
  const removedFrom = async (project: unknown, reason?: unknown, replacement?: unknown) => {
    const body = { error: { code: "NOT_FOUND", message: "App not found" }, removed: { id: "a", project, reason, replacement } };
    const client = createClient("https://api.test", { fetch: (async () => jsonResponse(body, 404)) as typeof globalThis.fetch });
    const error = await client.app("a").catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 404, message: "App not found" });
    return (error as ApiError).removed;
  };

  it.each([
    { provider: "github", repository: "owner/re.po_1-x" },
    { provider: "gitlab", repository: "group/sub/project" },
    { provider: "gitea", host: "codeberg.org", repository: "owner/repo" },
    { provider: "gitea", host: "git.example.dev", repository: "owner/repo" },
  ])("gives the project for $provider at $host/$repository", async (project) => {
    expect(await removedFrom(project)).toEqual({ id: "a", project });
  });

  const wrong: [string, object][] = [
    ["a GitHub project on another host", { provider: "github", host: "evil.example", repository: "o/r" }],
    ["a GitLab project on another host", { provider: "gitlab", host: "evil.example", repository: "o/r" }],
    ["an unknown provider", { provider: "sourcehut", repository: "o/r" }],
    ["a provider the catalog doesn't link to", { provider: "feed", host: "git.example.dev", repository: "o/r" }],
    ["a provider named like an object's own property", { provider: "constructor", repository: "o/r" }],
    ["a Gitea project with no host", { provider: "gitea", repository: "o/r" }],
    ["GitHub's host under another provider", { provider: "gitea", host: "github.com", repository: "o/r" }],
    ...["evil.example/x", "user@evil.example", "git.example.dev:8443", "https://git.example.dev", "git.example.dev#", "git.example.dev?a", "git example.dev", "127.0.0.1", "localhost", "-a.example.dev", "git..dev", "git.example.dev\n", ""].map(
      (host): [string, object] => [`the host ${JSON.stringify(host)}`, { provider: "gitea", host, repository: "o/r" }],
    ),
    ...["", "o", "/o/r", "o/r/", "o//r", "../r", "o/..", "o/.", "o/r?x=1", "o/r#x", "o/r\\x", "o/%2e%2e", "o/r x", "@evil.example/o/r", "https://evil.example/r", "o/r\n"].map(
      (repository): [string, object] => [`the path ${JSON.stringify(repository)}`, { provider: "github", repository }],
    ),
    ["a page of a GitHub repository", { provider: "github", repository: "o/r/releases" }],
    ["a page of a GitLab project", { provider: "gitlab", repository: "g/p/releases" }],
  ];
  it.each(wrong)("leaves out the project for %s", async (_, project) => {
    expect(await removedFrom(project)).toBeUndefined();
  });

  const good = { provider: "github", repository: "o/r" };
  it("names the app that replaced it, and a bad one never drops the project or the reason", async () => {
    const replacement = { id: "k17b", slug: "new-listing", name: "New Listing" };
    expect(await removedFrom(undefined, undefined, replacement)).toEqual({ id: "a", replacement });
    expect(await removedFrom(good, "Moved", { ...replacement, name: " New\n\u202eListing ", more: 1 })).toEqual({ id: "a", project: good, reason: "Moved", replacement });
    const odd = [null, "new-listing", [], {}, { ...replacement, id: "a" }, { ...replacement, id: "" }, { ...replacement, id: 7 }, { ...replacement, name: " " }, { ...replacement, name: undefined }, { ...replacement, name: "x".repeat(201) }];
    const slugs = ["", "../admin", "a/b", "New Listing", "a?b", "a#b", "-a", "a-", undefined].map((slug) => ({ ...replacement, slug }));
    for (const bad of [...odd, ...slugs]) expect(await removedFrom(good, "Moved", bad)).toEqual({ id: "a", project: good, reason: "Moved" });
  });

  it("comes with the reason, and either without the other", async () => {
    expect(await removedFrom(good, "Moved away")).toEqual({ id: "a", project: good, reason: "Moved away" });
    expect(await removedFrom(undefined, "Moved away")).toEqual({ id: "a", reason: "Moved away" });
    expect(await removedFrom({ provider: "nope" }, "Moved away")).toEqual({ id: "a", reason: "Moved away" });
    for (const odd of [undefined, null, 1, {}, ["Moved"], "", " \n\u0000 "]) expect(await removedFrom(good, odd)).toEqual({ id: "a", project: good });
    expect(await removedFrom(undefined, " ")).toBeUndefined();
  });

  it.each([
    ["spaces around it", "  Moved away \n", "Moved away"],
    ["line breaks of every kind", "One\r\ntwo\rthree\u2028four \n\n\n\n five", "One\ntwo\nthree\nfour\n\nfive"],
    ["control characters and turned text", "A\u0007b\tc\u202ed\u2066e", "A b cde"],
    ["markup, kept as text", "<b>No</b> [link](https://a.example)", "<b>No</b> [link](https://a.example)"],
    ["500 characters", "a".repeat(500), "a".repeat(500)],
    ["more than 500", "a".repeat(501), "a".repeat(500)],
    ["an emoji across the limit", "a".repeat(499) + "\u{1f600}", "a".repeat(499)],
  ])("reads a reason with %s", async (_, reason, shown) => {
    expect((await removedFrom(undefined, reason))?.reason).toBe(shown);
  });
});
