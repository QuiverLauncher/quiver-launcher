import { describe, expect, it, vi } from "vitest";
import { fileAfter, indexCatalog, matchGames, passes, searchCatalog, words } from "./catalogSearch";
import { createClient, DEFAULT_API, DEFAULT_CDN, RELEASE_FORMATS, type Entry } from "./index";

let n = 0;
function card(over: Partial<Entry> & { makers?: string[] } = {}): Entry {
  n++;
  return {
    id: `id${n}`,
    slug: `app-${n}`,
    name: `App ${n}`,
    projectName: `Project ${n}`,
    description: "",
    games: [],
    tags: [],
    consoles: [],
    launcher: { folderName: `f${n}`, filesToAdd: [] },
    projectType: "tool",
    supportedOS: ["windows"],
    recommended: 0,
    reviewCount: 0,
    reportIssues: 0,
    reportBroken: 0,
    addedAt: 0,
    ...over,
  } as Entry;
}

const slugs = (entries: Entry[]) => entries.map((e) => e.slug);

describe("words", () => {
  it("folds case and accents and splits on anything but letters and digits", () => {
    expect(words("Pokémon: Sword/SHIELD 2")).toEqual(["pokemon", "sword", "shield", "2"]);
  });
});

describe("fileAfter", () => {
  it("names the run's next file, and nothing for any other cursor", () => {
    expect(fileAfter("cdn-mxw4zqjp-2")).toBe("v1/catalog/added/mxw4zqjp/2.json");
    expect(fileAfter("merged-search.48")).toBeNull();
    expect(fileAfter(null)).toBeNull();
  });
});

describe("searchCatalog", () => {
  const byName = card({ slug: "by-name", name: "Ocarina Remix" });
  const byGame = card({ slug: "by-game", games: [{ id: "g1", slug: "oot", title: "The Legend of Zelda: Ocarina of Time" }] });
  const byTag = card({ slug: "by-tag", tags: ["ocarina"] });
  const byText = card({ slug: "by-text", description: "Plays an ocarina tune." });
  const n64 = card({ slug: "n64", consoles: ["n64"], name: "Mario" });
  const recomp = card({ slug: "recomp", projectType: "port", projectName: "Zelda64Recomp" });
  const index = indexCatalog([byText, byTag, byGame, byName, n64, recomp, { ...byName, name: "An older copy" }], { n64: "Nintendo 64" });

  it("finds names before game titles, tags and consoles, then descriptions", () => {
    expect(slugs(searchCatalog(index, { search: "ocarina" }))).toEqual(["by-name", "by-game", "by-tag", "by-text"]);
  });

  it("needs every word, in any order, the last one as the start of a word", () => {
    expect(slugs(searchCatalog(index, { search: "time ocarina" }))).toEqual(["by-game"]);
    expect(slugs(searchCatalog(index, { search: "ocar" }))).toHaveLength(4);
    expect(slugs(searchCatalog(index, { search: "ocar tune" }))).toEqual([]);
    expect(slugs(searchCatalog(index, { search: "  " }))).toEqual([]);
  });

  it("finds a console by its name and a recompilation by the word", () => {
    expect(slugs(searchCatalog(index, { search: "nintendo 64" }))).toEqual(["n64"]);
    expect(slugs(searchCatalog(index, { search: "recompilation" }))).toEqual(["recomp"]);
  });

  it("keeps the first copy of an app the files list twice", () => {
    expect(index.size).toBe(6);
    expect(searchCatalog(index, { search: "older" })).toEqual([]);
  });
});

describe("passes", () => {
  it("applies the site's filters", () => {
    const e = card({ supportedOS: ["linux"], projectType: "port", consoles: ["n64"], makers: ["Nintendo"], aiLevel: "assisted", releaseFormats: ["appimage"], developer: { key: "dev", name: "Dev" } });
    expect(passes(e, { platforms: ["windows", "linux"] })).toBe(true);
    expect(passes(e, { os: "windows" })).toBe(false);
    expect(passes(e, { projectTypes: ["tool"] })).toBe(false);
    expect(passes(e, { consoles: ["maker:Nintendo"] })).toBe(true);
    expect(passes(e, { consoles: ["ps1", "maker:Sega"] })).toBe(false);
    expect(passes(e, { ai: "no-generated" })).toBe(true);
    expect(passes(e, { ai: "no-ai" })).toBe(false);
    expect(passes(e, { setup: "easy" })).toBe(false);
    expect(passes(e, { formats: ["exe"] })).toBe(false);
    expect(passes(e, { developer: "dev", hideDevelopers: ["dev"] })).toBe(true);
    expect(passes(e, { hideDevelopers: ["dev"] })).toBe(false);
  });

  it("takes every format as no filter, apps listing none too", () => {
    expect(passes(card(), { formats: [...RELEASE_FORMATS] })).toBe(true);
  });

  it("breaks a verdict tie as the site does: the more careful one", () => {
    const tie = card({ recommended: 2, reportBroken: 2 });
    expect(passes(tie, { verdicts: ["broken"] })).toBe(true);
    expect(passes(tie, { verdicts: ["runs", "minor"] })).toBe(false);
    expect(passes(card(), { verdict: "unrated" })).toBe(true);
  });
});

describe("matchGames", () => {
  it("lists games whose titles have every word, with how many apps play them", () => {
    const sm64 = { id: "g1", slug: "sm64", title: "Super Mario 64" };
    const index = indexCatalog([
      card({ games: [sm64] }),
      card({ games: [sm64], developer: { key: "hidden", name: "H" } }),
      card({ games: [{ id: "g2", slug: "mk64", title: "Mario Kart 64" }] }),
      card({ games: [{ id: "g3", slug: "dk", title: "Donkey Kong" }] }),
    ]);
    expect(matchGames(index, "mario")).toEqual([
      { slug: "sm64", title: "Super Mario 64", apps: 2 },
      { slug: "mk64", title: "Mario Kart 64", apps: 1 },
    ]);
    expect(matchGames(index, "64 sup", ["hidden"])).toEqual([{ slug: "sm64", title: "Super Mario 64", apps: 1 }]);
  });
});

describe("the client's search on the device", () => {
  const catalog = [card({ slug: "zelda-a", name: "Zelda A" }), card({ slug: "zelda-b", name: "Zelda B" }), card({ slug: "zelda-c", name: "Zelda C" })];
  const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });

  function site(files: "up" | "down") {
    const asked: string[] = [];
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      asked.push(url.replace(DEFAULT_CDN, "cdn:").replace(DEFAULT_API, "api:"));
      if (url === `${DEFAULT_CDN}/v1/catalog/added/1.json`)
        return files === "up" ? json({ items: catalog.slice(0, 2), nextCursor: "cdn-run1-2", isDone: false }) : new Response("", { status: 404 });
      if (url === `${DEFAULT_CDN}/v1/catalog/added/run1/2.json`) return json({ items: catalog.slice(2), nextCursor: null, isDone: true });
      if (url === `${DEFAULT_CDN}/v1/facets.json`) return json({ total: 3, consoles: [] });
      if (url.startsWith(`${DEFAULT_API}/apps?`)) return json({ items: [catalog[0]], nextCursor: "24", isDone: false });
      if (url.startsWith(`${DEFAULT_API}/games?`)) return json([]);
      return new Response("", { status: 404 });
    });
    return { client: createClient(DEFAULT_API, { fetch }), asked };
  }
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it("asks the site till the catalog's files are in, then searches them, page by page", async () => {
    const { client, asked } = site("up");
    // The first search starts reading the files and is the site's.
    expect((await client.apps({ search: "zelda", limit: 2 })).nextCursor).toBe("24");
    await vi.waitFor(() => expect(asked).toContain("cdn:/v1/facets.json"));
    await settle();
    asked.length = 0;
    const first = await client.apps({ search: "zelda", limit: 2 });
    expect(slugs(first.items)).toEqual(["zelda-a", "zelda-b"]);
    expect(first.nextCursor).toBe("local:2");
    const second = await client.apps({ search: "zelda", limit: 2, cursor: first.nextCursor });
    expect(second).toEqual({ items: [catalog[2]], nextCursor: null, isDone: true });
    // The site's own next page stays the site's; Refresh asks the site.
    await client.apps({ search: "zelda", limit: 2, cursor: "24" });
    await client.apps({ search: "zelda", limit: 2, fresh: true });
    expect(await client.matchingGames("zelda")).toEqual([]);
    expect(asked).toEqual(["api:/apps?limit=2&search=zelda&cursor=24", "api:/apps?limit=2&search=zelda"]);
  });

  it("goes on asking the site when the files can't be read", async () => {
    const { client, asked } = site("down");
    await client.apps({ search: "zelda" });
    await vi.waitFor(() => expect(asked).toContain("cdn:/v1/catalog/added/1.json"));
    await settle();
    expect((await client.apps({ search: "zelda" })).nextCursor).toBe("24");
    // Not read again at once: after the CDN's cooldown.
    expect(asked.filter((a) => a.includes("catalog/added"))).toHaveLength(1);
  });
});
