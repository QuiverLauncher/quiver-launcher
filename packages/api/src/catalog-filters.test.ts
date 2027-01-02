import { describe, expect, it } from "vitest";
import {
  ARCHS, CATEGORIES, SUBTYPES, categoryOf, compareEntries, createClient, groupsByGame, matchesFilters, narrowsWhole, needsOffer, offeredOnly, onEntries, portKind, runsOnTarget, targetsOf, withCategory,
  type AppQuery, type CatalogFilters, type CatalogOffers, type Category, type Entry, type GameCatalogQuery, type Subtype,
} from "./index";

const entry = (id: string, more: Partial<Entry> = {}) =>
  ({
    id, slug: id, name: id, projectName: id, description: "", games: [], tags: ["port"], launcher: { folderName: id, filesToAdd: [] }, projectType: "port",
    supportedOS: ["linux", "windows"], recommended: 0, reviewCount: 0, reportIssues: 0, reportBroken: 0, addedAt: 0, ...more,
  }) as Entry;

/** What the client asks for, on the site's own address, where the CDN's shelves answer what they can. */
async function asked(run: (client: ReturnType<typeof createClient>) => Promise<unknown>) {
  const urls: string[] = [];
  const fetch = async (url: RequestInfo | URL) => {
    urls.push(String(url));
    return new Response(JSON.stringify({ items: [], nextCursor: null, isDone: true, total: 1, consoles: [] }), { headers: { "Content-Type": "application/json" } });
  };
  await run(createClient(undefined, { fetch: fetch as typeof globalThis.fetch }));
  return urls[0]!;
}

describe("what the site offers", () => {
  const offers = { architectures: ["x64", "arm64"], features: ["portable", "vr-only"], sorts: ["added", "stars"], vr: ["supported"] } as CatalogOffers;
  const picked = { archs: ["arm64"], features: ["portable"], excludeFeatures: ["vr-only"], vr: "supported", sort: "stars", genres: ["rpg"] } as const satisfies AppQuery;

  it("keeps what's offered, as the same object", () => {
    expect(offeredOnly(picked, offers)).toBe(picked);
    const usual: AppQuery = { platforms: ["linux"], sort: "rating", features: [] };
    expect(offeredOnly(usual, {})).toBe(usual);
  });

  it("takes off only what isn't offered, each value by itself", () => {
    expect(offeredOnly({ ...picked, features: ["portable", "save-states"], dualScreen: "supported" } as AppQuery, offers)).toEqual(picked);
    expect(offeredOnly(picked as AppQuery, {})).toEqual({ genres: ["rpg"] });
    expect(offeredOnly({ sort: "stars", vr: "supported" } as AppQuery, { sorts: ["added"] as never })).toEqual({});
    const players = { gpuApis: ["vulkan", "metal"], localPlayers: 4, onlinePlayers: 8, mpModes: ["local", "coop"] } as AppQuery;
    expect(offeredOnly(players, { gpuApis: ["metal"], localPlayerBuckets: [2, 3], onlinePlayerBuckets: [8], mpModes: ["coop"] })).toEqual({ gpuApis: ["metal"], onlinePlayers: 8, mpModes: ["coop"] });
  });

  it("knows a list that has to wait for the site's word", () => {
    for (const filters of [{ archs: ["x64"] }, { features: ["portable"] }, { excludeFeatures: ["vr-only"] }, { vr: "supported" }, { dualScreen: "supported" }, { gpuApis: ["metal"] }, { localPlayers: 2 }, { onlinePlayers: 16 }, { mpModes: ["local"] }, { sort: "stars" }] as AppQuery[]) expect(needsOffer(filters)).toBe(true);
    expect(needsOffer({ platforms: ["linux"], kinds: ["recomp"], ai: "no-ai", sort: "name" } as AppQuery)).toBe(false);
  });
});

describe("the catalog's filters in an address", () => {
  const apps = async (q: AppQuery) => asked((c) => c.apps(q));
  const games = async (q: GameCatalogQuery) => asked((c) => c.gamesCatalog(q));

  it("sends processors and kinds of port to both lists", async () => {
    for (const ask of [apps, games]) {
      const several = new URL(await ask({ platforms: ["linux"], archs: ["arm64", "arm"], kinds: ["recomp", "sourcePort"], limit: 24, sort: "added" })).searchParams;
      expect([several.get("os"), several.get("archs"), several.get("kinds")]).toEqual(["linux", "arm64,arm", "recomp,sourcePort"]);
      const one = new URL(await ask({ archs: ["arm64"], kinds: ["sourcePort"], developer: "me", limit: 24, sort: "added" })).searchParams;
      expect([one.get("arch"), one.get("archs"), one.get("kinds"), one.get("developer")]).toEqual(["arm64", null, "sourcePort", "me"]);
    }
  });

  it("sends what an app can do in one order, whichever it was picked in, and VR as a question of its own", async () => {
    for (const ask of [apps, games]) {
      const { searchParams } = new URL(await ask({ features: ["portable", "retroachievements"], excludeFeatures: ["dual-screen-only", "vr-only"], vr: "supported", dualScreen: "supported", limit: 24, sort: "stars" }));
      expect(["features", "excludeFeatures", "vr", "dualScreen", "sort"].map((name) => searchParams.get(name))).toEqual(["retroachievements,portable", "vr-only,dual-screen-only", "supported", "supported", "stars"]);
    }
  });

  it("sends graphics and ways to play in one order, one of them as the site names one, and the players as a number", async () => {
    for (const ask of [apps, games]) {
      const sent = async (q: AppQuery) => Object.fromEntries([...new URL(await ask({ limit: 24, sort: "added", ...q } as AppQuery & GameCatalogQuery)).searchParams].filter(([name]) => !["limit", "sort"].includes(name)));
      expect(await sent({ gpuApis: ["metal", "vulkan"], mpModes: ["coop", "local"], localPlayers: 4, onlinePlayers: 16 })).toEqual({ gpuApis: "vulkan,metal", mpModes: "local,coop", localPlayers: "4", onlinePlayers: "16" });
      expect(await sent({ gpuApis: ["directx"], mpModes: ["online"] })).toEqual({ gpuApi: "directx", mpMode: "online" });
      expect(await sent({ gpuApis: [], mpModes: [] })).toEqual({});
    }
  });

  it("never lets the CDN's unfiltered page answer a filtered question", async () => {
    for (const ask of [apps, games]) {
      expect(await ask({ limit: 24, sort: "added" })).toMatch(/cdn\..*shelves/);
      expect(await ask({ limit: 24, sort: "stars" })).toMatch(/cdn\..*shelves\/(games-)?stars-24\.json/);
      for (const filter of [{ archs: ["arm64"] }, { kinds: ["recomp"] }, { developer: "me" }, { features: ["portable"] }, { excludeFeatures: ["vr-only"] }, { vr: "supported" }, { dualScreen: "supported" }, { gpuApis: ["vulkan"] }, { localPlayers: 2 }, { onlinePlayers: 2 }, { mpModes: ["coop"] }] as AppQuery[]) expect(await ask({ limit: 24, sort: "added", ...filter } as AppQuery & GameCatalogQuery)).toMatch(/\/api\/v1\//);
    }
  });
});

describe("the facets", () => {
  const facets = (more: object) =>
    createClient("https://x.test/api/v1", { fetch: (async () => new Response(JSON.stringify({ total: 1, consoles: [], ...more }))) as typeof globalThis.fetch }).facets();
  it("say what the site filters by, less what isn't known here, and nothing from an older site", async () => {
    expect(await facets({ architectures: ["riscv", "arm64", "x64"], portKinds: ["recomp", "other"] })).toMatchObject({ architectures: ["x64", "arm64"], portKinds: ["recomp"] });
    const more = { features: ["portable", "retroachievements"], sorts: ["name", "stars"], vr: ["supported"], dualScreen: ["supported"] };
    expect(await facets({ ...more, features: [...more.features, "gpu"] })).toMatchObject({ ...more, features: ["retroachievements", "portable"], sorts: ["stars", "name"] });
    expect(await facets({ gpuApis: ["glide", "metal", "vulkan"], localPlayerBuckets: [8, 2, 5], onlinePlayerBuckets: [32], mpModes: ["coop"] })).toMatchObject({ gpuApis: ["vulkan", "metal"], localPlayerBuckets: [2, 8], onlinePlayerBuckets: [], mpModes: ["coop"] });
    expect(await facets({})).toEqual({ total: 1, consoles: [] });
  });
});

describe("kinds of port", () => {
  it("are read from either form of a tag, as the site reads them", () => {
    expect(portKind(entry("a", { tags: ["decomp"] }))).toBe("sourcePort");
    expect(portKind(entry("a", { tags: ["decompilation"] }))).toBe("sourcePort");
    expect(portKind(entry("a", { tags: ["Source-Port"] }))).toBe("sourcePort");
    expect(portKind(entry("a", { tags: ["recompilation", "decomp"] }))).toBe("recomp");
    expect(portKind(entry("Zelda 64: Recompiled"))).toBe("recomp");
    expect(portKind(entry("a"))).toBe("recreation");
    expect(portKind(entry("a", { projectType: "tool", tags: ["recomp"] }))).toBeUndefined();
  });
});

describe("the catalog's tabs", () => {
  const sent = async (category: Category, ...subtypes: Subtype[]) => {
    const p = new URL(await asked((c) => c.apps({ ...withCategory({ projectTypes: ["tool"], kinds: ["recomp"] }, category, subtypes), platforms: ["linux"], limit: 24, sort: "added" })), "https://x.test").searchParams;
    return { types: p.get("projectTypes") ?? p.get("projectType"), kinds: p.get("kinds") };
  };
  it("ask for project types or kinds of port, and never for every port beside a kind", async () => {
    expect(await sent("all")).toEqual({ types: null, kinds: null });
    expect(await sent("games")).toEqual({ types: "port,game", kinds: null });
    expect(await sent("emulators")).toEqual({ types: "emulator", kinds: null });
    expect(await sent("tools")).toEqual({ types: "tool", kinds: null });
    for (const kind of ["recomp", "sourcePort", "recreation"] as const) expect(await sent("games", kind)).toEqual({ types: null, kinds: kind });
    expect(await sent("games", "original")).toEqual({ types: "game", kinds: null });
  });
  it("ask for several subtypes at once in one order, originals beside the kinds, and for all four as for every game", async () => {
    for (const both of [["recomp", "sourcePort"], ["sourcePort", "recomp"]] as Subtype[][]) expect(await sent("games", ...both)).toEqual({ types: null, kinds: "recomp,sourcePort" });
    expect(await sent("games", "original", "recomp")).toEqual({ types: "game", kinds: "recomp" });
    expect(await sent("games", "recomp", "sourcePort", "recreation")).toEqual({ types: null, kinds: "recomp,sourcePort,recreation" });
    expect(await sent("games", "original", "recreation", "sourcePort", "recomp")).toEqual(await sent("games"));
  });
  it("leave the genre behind where there's none to pick", () => {
    const genres = { genres: ["rpg" as const] };
    expect(CATEGORIES.map((c) => withCategory(genres, c).genres)).toEqual([["rpg"], ["rpg"], undefined, undefined]);
    expect(withCategory(genres, "games", ["recomp"]).genres).toEqual(["rpg"]);
  });
  it("are read back from the filters, and a mix is none of them", () => {
    for (const category of CATEGORIES) expect(categoryOf(withCategory({}, category))).toEqual({ category, subtypes: [] });
    for (const subtypes of [...SUBTYPES.map((s) => [s]), ["recomp", "sourcePort"], ["sourcePort", "original"], ["recomp", "sourcePort", "recreation"]] as Subtype[][])
      expect(categoryOf(withCategory({}, "games", subtypes))).toEqual({ category: "games", subtypes });
    expect(categoryOf({ projectTypes: ["game", "port"] })).toEqual({ category: "games", subtypes: [] });
    expect(categoryOf({ projectTypes: ["game"], kinds: ["recreation", "sourcePort", "recomp"] })).toEqual({ category: "games", subtypes: [] });
    for (const projectTypes of [["port"], ["port", "tool"], ["emulator", "tool"]] as AppQuery["projectTypes"][]) expect(categoryOf({ projectTypes })).toBeUndefined();
    expect(categoryOf({ projectTypes: ["tool"], kinds: ["recomp"] })).toBeUndefined();
  });
  it("group by game only where every app can be of one", () => {
    expect(CATEGORIES.filter((c) => groupsByGame(withCategory({}, c)))).toEqual(["all", "games"]);
    expect(groupsByGame(withCategory({}, "games", ["recomp", "original"]))).toBe(true);
    expect(groupsByGame({ projectTypes: ["port", "tool"] })).toBe(false);
  });
});

describe("processors", () => {
  const files = (...pairs: string[]) => targetsOf(pairs.map((p) => ({ os: p.split(":")[0], architecture: p.split(":")[1] }) as never));
  it("go with their system: Windows ARM64 and Linux x64 aren't Linux ARM64", () => {
    const mixed = files("windows:arm64", "linux:x64");
    expect(runsOnTarget(mixed, ["linux"], ["arm64"])).toBe(false);
    expect(runsOnTarget(mixed, ["linux", "windows"], ["arm64"])).toBe(true);
    expect(runsOnTarget(mixed, undefined, ["arm64"])).toBe(true);
  });
  it("of a universal file are x64 and ARM64, and an unknown one counts for none", () => {
    expect([...files("macos:universal")]).toEqual(["macos:x64", "macos:arm64"]);
    expect(runsOnTarget(files("linux:unknown", "unknown:arm64"), undefined, ARCHS)).toBe(false);
  });
});

describe("filtering a whole list here", () => {
  const list = [entry("a", { consoles: ["n64"], tags: ["decomp"], genres: ["rpg"] }), entry("b", { consoles: ["snes"], tags: ["recomp"], genres: ["rpg"], supportedOS: ["windows"] })];
  const can = (from: CatalogFilters, to: CatalogFilters, entries = list) => narrowsWhole(from, to, entries);
  it("is for a new filter on what every app says", () => {
    expect(can({}, { kinds: ["recomp"], consoles: ["snes"], platforms: ["windows"], genres: ["rpg"] })).toBe(true);
    expect(can({ consoles: ["n64"] }, { consoles: ["n64"], kinds: ["sourcePort"] })).toBe(true);
  });
  it("isn't for a filter changed or taken off, whose apps aren't in the list", () => {
    expect(can({ consoles: ["n64"] }, { consoles: ["snes"] })).toBe(false);
    expect(can({ consoles: ["n64"] }, {})).toBe(false);
    expect(can({ projectTypes: ["tool"] }, { kinds: ["recomp"] })).toBe(false);
  });
  it("is for a subtype of Games, but not for the rest of them from it", () => {
    const [games, recomps, original] = [withCategory({}, "games"), withCategory({}, "games", ["recomp"]), withCategory({}, "games", ["original"])];
    const both = withCategory({}, "games", ["recomp", "original"]);
    expect([can(games, both), can(both, recomps), can(both, original), can(recomps, both), can(both, games)]).toEqual([true, true, true, false, false]);
    expect([can(games, recomps), can(games, original), can({}, games)]).toEqual([true, true, true]);
    expect([can(recomps, games), can(recomps, original), can(games, {}), can(games, withCategory({}, "tools"))]).toEqual([false, false, false, false]);
  });
  it("isn't for a processor, or a fact some app lacks", () => {
    expect(can({}, { archs: ["arm64"] })).toBe(false);
    expect(can({ archs: ["arm64"] }, { archs: ["arm64"], platforms: ["linux"] })).toBe(false);
    expect(can({ archs: ["arm64"] }, { archs: ["arm64"], kinds: ["recomp"] })).toBe(true);
    for (const asked of [{ features: ["portable"] }, { excludeFeatures: ["vr-only"] }, { vr: "supported" }, { dualScreen: "supported" }, { gpuApis: ["vulkan"] }, { localPlayers: 2 }, { onlinePlayers: 4 }, { mpModes: ["local"] }] as CatalogFilters[]) {
      expect([can({}, asked), can(asked, {}), can(asked, { ...asked, kinds: ["recomp"] })]).toEqual([false, false, true]);
      expect(list.filter((e) => matchesFilters(e, asked))).toEqual([]);
      expect(list.filter((e) => matchesFilters(e, onEntries(asked)))).toEqual(list);
    }
    expect(can({}, { formats: ["flatpak"] })).toBe(false);
    expect(can({}, { developer: "me" })).toBe(false);
  });
  it("matches as the site does", () => {
    const shown = (f: CatalogFilters, facts = {}) => list.filter((e) => matchesFilters(e, f, facts)).map((e) => e.id);
    expect(shown({ kinds: ["sourcePort"] })).toEqual(["a"]);
    expect(shown({ kinds: ["sourcePort", "recomp"] })).toEqual(["a", "b"]);
    const game = entry("c", { projectType: "game" });
    expect([...list, game].filter((e) => matchesFilters(e, withCategory({}, "games", ["recomp", "original"]))).map((e) => e.id)).toEqual(["b", "c"]);
    expect(shown({ platforms: ["linux"] })).toEqual(["a"]);
    expect(shown({ consoles: ["maker:Nintendo"] }, { makers: { n64: "Nintendo" } })).toEqual(["a"]);
    expect(shown({ archs: ["arm64"] })).toEqual([]);
    expect(shown({ archs: ["arm64"], platforms: ["linux"] }, { targets: new Set(["linux:arm64"]) })).toEqual(["a", "b"]);
  });
  it("orders as the site does", () => {
    const apps = [entry("old", { addedAt: 1, recommended: 9, lastReleaseAt: 5 }), entry("New", { addedAt: 2, lastReleaseAt: 1 }), entry("new", { addedAt: 2, reportBroken: 1 })];
    const order = (sort: "added" | "rating" | "updated" | "name") => [...apps].sort((a, b) => compareEntries(sort, a, b)).map((e) => e.id);
    expect(order("added")).toEqual(["new", "New", "old"]);
    expect(order("rating")).toEqual(["old", "new", "New"]);
    expect(order("updated")).toEqual(["old", "New", "new"]);
    expect(order("name")).toEqual(["New", "new", "old"]);
  });
});
