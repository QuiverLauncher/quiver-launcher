import { describe, expect, it } from "vitest";
import type { Entry, GameCatalogItem } from "@quiverlauncher/api";
import { browseShown, gamesOfHidden, gamesShown, hiddenMatches, leftOutOf, sortGames, toggleHidden, type HiddenView } from "./browse-hidden";

describe("hiding an app from Browse", () => {
  it("hides it, and shows it again the second time", () => {
    const [a, b] = [{ id: "a", slug: "app-a" }, { id: "b", slug: "app-b" }];
    expect(toggleHidden(undefined, a)).toEqual([a]);
    expect(toggleHidden([a, b], a)).toEqual([b]);
  });
});

describe("Only hidden apps' search and filters", () => {
  const entry = { projectName: "Test Remake", projectType: "port", consoles: ["n64"], aiLevel: "generated" } as Entry;
  it("find an app by the start of each word of its name", () => {
    expect(hiddenMatches(entry, "re te", {})).toBe(true);
    expect(hiddenMatches(entry, "make", {})).toBe(false);
  });
  it("go by its type, console and AI use", () => {
    expect(hiddenMatches(entry, "", { projectTypes: ["port"], consoles: ["n64"] })).toBe(true);
    expect(hiddenMatches(entry, "", { projectTypes: ["tool", "port"] })).toBe(true);
    expect(hiddenMatches(entry, "", { projectTypes: ["tool"] })).toBe(false);
    expect(hiddenMatches(entry, "", { consoles: ["snes"] })).toBe(false);
    expect(hiddenMatches(entry, "", { consoles: ["snes", "n64"] })).toBe(true);
    expect(hiddenMatches(entry, "", { consoles: ["maker:Nintendo"] }, { makers: { n64: "Nintendo" } })).toBe(true);
    expect(hiddenMatches(entry, "", { consoles: ["maker:Sony"] }, { makers: { n64: "Nintendo" } })).toBe(false);
    expect(hiddenMatches(entry, "", { ai: "no-generated" })).toBe(false);
    expect(hiddenMatches({ ...entry, aiLevel: "assisted" }, "", { ai: "no-generated" })).toBe(true);
    expect(hiddenMatches({ ...entry, aiLevel: "assisted" }, "", { ai: "no-ai" })).toBe(false);
  });
  it("go by its kind of port, developer, and the processors its files are for on the platform picked", () => {
    const decomp = { ...entry, tags: ["decompilation"], developer: { key: "hm64", name: "Harbour Masters" } } as Entry;
    expect(hiddenMatches(decomp, "", { kinds: ["sourcePort"] })).toBe(true);
    expect(hiddenMatches(decomp, "", { kinds: ["recomp"] })).toBe(false);
    expect(hiddenMatches(decomp, "", { developer: "hm64" })).toBe(true);
    expect(hiddenMatches(decomp, "", { developer: "someone" })).toBe(false);
    const targets = new Set(["windows:arm64", "linux:x64"]);
    expect(hiddenMatches(decomp, "", { archs: ["arm64"] }, { targets })).toBe(true);
    expect(hiddenMatches(decomp, "", { archs: ["arm64"], platforms: ["linux"] }, { targets })).toBe(false);
  });
  it("keep only apps with Easy setup when it's picked", () => {
    const easy = { ...entry, launcher: { setupFiles: [{ id: "rom" }] } } as Entry;
    expect(hiddenMatches(entry, "", { setup: "easy" })).toBe(false);
    expect(hiddenMatches({ ...entry, launcher: { setupFiles: [] } } as unknown as Entry, "", { setup: "easy" })).toBe(false);
    expect(hiddenMatches(easy, "", { setup: "easy" })).toBe(true);
    expect(hiddenMatches(easy, "", {})).toBe(true);
  });
});

const apps = ["a", "owned", "hid", "both"].map((id) => ({ id }));
const shown = (view: HiddenView, showOwned = false) =>
  browseShown(apps, { owned: new Set(["owned", "both"]), showOwned, hidden: new Set(["hid", "both"]), view }).map((e) => e.id);

describe("the apps Browse shows", () => {
  it("leave out hidden apps, and those in the library, by default", () => {
    expect(shown("hide")).toEqual(["a"]);
  });

  it("show hidden apps with the rest when asked", () => {
    expect(shown("show")).toEqual(["a", "hid"]);
    expect(shown("show", true)).toEqual(["a", "owned", "hid", "both"]);
  });

  it("show hidden apps alone, those in the library too", () => {
    expect(shown("only", true)).toEqual(["hid", "both"]);
    expect(shown("only")).toEqual(["hid", "both"]);
  });

  it("keep the library's apps out unless they're asked for, as they are without hidden apps", () => {
    expect(shown("hide", true)).toEqual(["a", "owned"]);
  });
});

describe("the apps the notes under the list offer to show", () => {
  const of = (ids: string[], view: HiddenView = "hide", showOwned = false) =>
    leftOutOf(ids.map((id) => ({ id })), { owned: new Set(["owned", "both"]), showOwned, hidden: new Set(["hid", "both"]), view });

  it("are the library's and the hidden ones, each by its own filter", () => {
    expect(of(["a", "owned", "hid", "both"])).toEqual({ left: 1, hiddenLeft: 1, bothLeft: 0 });
  });

  it("are those that are both when neither filter off alone shows any", () => {
    expect(of(["both"])).toEqual({ left: 0, hiddenLeft: 0, bothLeft: 1 });
    expect(of(["a", "both"])).toEqual({ left: 0, hiddenLeft: 0, bothLeft: 1 });
  });

  it("are left to the other filter once one is off", () => {
    expect(of(["both"], "hide", true)).toEqual({ left: 0, hiddenLeft: 1, bothLeft: 0 });
    expect(of(["both"], "show")).toEqual({ left: 1, hiddenLeft: 0, bothLeft: 0 });
  });

  it("are none with both off, or in Only hidden apps", () => {
    expect(of(["both"], "show", true)).toEqual({ left: 0, hiddenLeft: 0, bothLeft: 0 });
    expect(of(["both"], "only")).toEqual({ left: 0, hiddenLeft: 0, bothLeft: 0 });
  });
});

describe("the games Browse shows", () => {
  const game = (id: string, ...appIds: string[]) =>
    ({ id, slug: id, title: id, appCount: appIds.length, appIds, singleApp: appIds.length === 1 ? { id: appIds[0], slug: appIds[0], projectName: appIds[0] } : undefined }) as GameCatalogItem;
  const games = [game("free", "a"), game("mine", "owned"), game("away", "hid"), game("mix", "owned", "hid", "both"), game("part", "a", "owned", "hid")];
  const shownGames = (view: HiddenView, showOwned = false) =>
    gamesShown(games, { owned: new Set(["owned", "both"]), showOwned, hidden: new Set(["hid", "both"]), view }).map((g) => `${g.id} ${g.appCount}`);

  it("leave out one whose every app is in the library or hidden, and count the ways left of the rest", () => {
    expect(shownGames("hide")).toEqual(["free 1", "part 1"]);
    expect(shownGames("show")).toEqual(["free 1", "away 1", "mix 1", "part 2"]);
    expect(shownGames("hide", true)).toEqual(["free 1", "mine 1", "mix 1", "part 2"]);
    expect(shownGames("only")).toEqual(["away 1", "mix 2", "part 1"]);
  });

  it("are the site's own, as they came, with the filters off", () => {
    expect(gamesShown(games, { owned: new Set(["owned"]), showOwned: true, hidden: new Set(["hid"]), view: "show" })).toEqual(games);
  });

  it("go by their one app when that's all the site says of them, and keep one of several apps it doesn't say", () => {
    const one = (id: string) => ({ ...game(id, id), appIds: undefined });
    const several = { ...game("several", "a", "owned"), appIds: undefined };
    const by = { owned: new Set(["owned"]), showOwned: false, hidden: new Set(["hid"]), view: "hide" as const };
    expect(gamesShown([one("owned"), one("hid"), one("a"), several], by).map((g) => g.id)).toEqual(["a", "several"]);
  });

  it("are, for Only hidden apps, each hidden app's games, found by their title or the app's name", () => {
    const app = (id: string, ...titles: string[]) =>
      ({ id, slug: id, projectName: `App ${id}`, projectType: "port", supportedOS: ["windows"], games: titles.map((title) => ({ id: title, slug: title, title })) }) as unknown as Entry;
    const hiddenApps = [app("one", "Zelda", "Mario"), app("two", "Zelda"), app("pack", "Sonic", "Sonic")];
    const found = (search: string) => gamesOfHidden(hiddenApps, (e) => hiddenMatches(e, search, {})).map((g) => [g.title, g.appCount, g.singleApp?.id]);
    expect(found("")).toEqual([["Zelda", 2, undefined], ["Mario", 1, "one"], ["Sonic", 1, "pack"]]);
    expect(found("zel")).toEqual([["Zelda", 2, undefined]]);
    expect(found("app two")).toEqual([["Zelda", 1, "two"]]);
  });
});

describe("Only hidden apps' games in the picked order", () => {
  const app = (id: string, title: string, facts: Partial<Entry>) =>
    ({ id, slug: id, projectName: id, supportedOS: ["windows"], recommended: 0, reportIssues: 0, reportBroken: 0, addedAt: 1, games: [{ id: title, slug: title, title }], ...facts }) as unknown as Entry;
  const games = gamesOfHidden(
    [
      app("one", "Zelda", { recommended: 50, addedAt: 5, lastReleaseAt: 10 }),
      app("two", "Zelda", { reportBroken: 3, addedAt: 2, lastReleaseAt: 40 }),
      app("three", "metroid", { recommended: 1, addedAt: 9 }),
      app("four", "Banjo", { addedAt: 7, lastReleaseAt: 20 }),
      app("five", "Conker", { reportBroken: 2, addedAt: 3, lastReleaseAt: 30 }),
    ],
    () => true,
  );
  const order = (sort: Parameters<typeof sortGames>[1]) => sortGames(games, sort).map((g) => g.title);

  it("is the site's for each of its sorts", () => {
    expect(order("added")).toEqual(["metroid", "Banjo", "Zelda", "Conker"]);
    expect(order("updated")).toEqual(["Zelda", "Conker", "Banjo", "metroid"]);
    // Nobody has rated Banjo: under Conker, which doesn't run.
    expect(order("rating")).toEqual(["Zelda", "metroid", "Conker", "Banjo"]);
    expect(order("name")).toEqual(["Banjo", "Conker", "metroid", "Zelda"]);
    expect(order("ways")).toEqual(["Zelda", "metroid", "Conker", "Banjo"]);
  });

  it("has a game's best rated app's reports, and the newest of its apps' dates", () => {
    expect(games[0]).toMatchObject({ title: "Zelda", recommended: 50, reportBroken: 0, addedAt: 5, lastReleaseAt: 40 });
  });
});
