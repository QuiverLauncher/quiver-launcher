import { describe, expect, it } from "vitest";
import {
  ARCHS, compareEntries, createClient, matchesFilters, narrowsWhole, portKind, runsOnTarget, targetsOf, withKind, withProjectTypes,
  type AppQuery, type CatalogFilters, type Entry, type GameCatalogQuery,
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

  it("never lets the CDN's unfiltered page answer a filtered question", async () => {
    for (const ask of [apps, games]) {
      expect(await ask({ limit: 24, sort: "added" })).toMatch(/cdn\..*shelves/);
      for (const filter of [{ archs: ["arm64"] }, { kinds: ["recomp"] }, { developer: "me" }] as AppQuery[]) expect(await ask({ limit: 24, sort: "added", ...filter } as AppQuery & GameCatalogQuery)).toMatch(/\/api\/v1\//);
    }
  });
});

describe("the facets", () => {
  const facets = (more: object) =>
    createClient("https://x.test/api/v1", { fetch: (async () => new Response(JSON.stringify({ total: 1, consoles: [], ...more }))) as typeof globalThis.fetch }).facets();
  it("say what the site filters by, less what isn't known here, and nothing from an older site", async () => {
    expect(await facets({ architectures: ["riscv", "arm64", "x64"], portKinds: ["recomp", "other"] })).toMatchObject({ architectures: ["x64", "arm64"], portKinds: ["recomp"] });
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
  it("and project types take each other's place", () => {
    expect(withKind({ projectTypes: ["port", "tool"] }, "recomp")).toEqual({ kinds: ["recomp"], projectTypes: undefined });
    expect(withKind({ projectTypes: ["tool"] }, undefined)).toEqual({ projectTypes: ["tool"], kinds: undefined });
    expect(withProjectTypes({ kinds: ["recomp"] }, ["port"])).toEqual({ projectTypes: ["port"], kinds: undefined });
    expect(withProjectTypes({ kinds: ["recomp"] }, [])).toEqual({ kinds: ["recomp"], projectTypes: undefined });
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
  it("isn't for a processor, or a fact some app lacks", () => {
    expect(can({}, { archs: ["arm64"] })).toBe(false);
    expect(can({ archs: ["arm64"] }, { archs: ["arm64"], platforms: ["linux"] })).toBe(false);
    expect(can({ archs: ["arm64"] }, { archs: ["arm64"], kinds: ["recomp"] })).toBe(true);
    expect(can({}, { formats: ["flatpak"] })).toBe(false);
    expect(can({}, { developer: "me" })).toBe(false);
  });
  it("matches as the site does", () => {
    const shown = (f: CatalogFilters, facts = {}) => list.filter((e) => matchesFilters(e, f, facts)).map((e) => e.id);
    expect(shown({ kinds: ["sourcePort"] })).toEqual(["a"]);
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
