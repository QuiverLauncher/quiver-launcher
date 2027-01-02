import { describe, expect, it } from "vitest";
import type { TvApp, TvState } from "../bridge";
import { discoverApps, downloadRows, matchesSearch } from "./lists";
import { newDiscoverState } from "./Discover";

const app = (id: string, state: TvState, over: Partial<TvApp> = {}) =>
  ({ id, title: id, state, consoles: ["n64"], basedOn: "n64", installedVersion: state === "notInstalled" ? undefined : "v1", ...over }) as TvApp;

describe("matchesSearch", () => {
  const game = { title: "2 Ship 2 Harkinian", gameTitle: "The Legend of Zelda: Majora's Mask", tags: ["recomp", "n64"] };

  it("finds every word in the names or tags, any case", () => {
    expect(matchesSearch(game, "zelda")).toBe(true);
    expect(matchesSearch(game, "SHIP majora")).toBe(true);
    expect(matchesSearch(game, "recomp n64")).toBe(true);
    expect(matchesSearch(game, "zelda ocarina")).toBe(false);
    expect(matchesSearch(game, "  ")).toBe(true);
  });
});

describe("discoverApps", () => {
  const library = [app("mine", "notInstalled"), app("installed", "installed"), app("ps", "notInstalled", { consoles: ["ps1"], basedOn: "ps1" })];
  const catalog = [app("mine", "notInstalled"), app("new", "notInstalled"), app("installed", "installed")];

  it("shows what's not in the library yet, without what is", () => {
    expect(discoverApps(library, catalog, "notInLibrary").map((a) => a.id)).toEqual(["new"]);
  });

  it("shows library games that aren't installed", () => {
    expect(discoverApps(library, catalog, "inLibrary").map((a) => a.id)).toEqual(["mine", "ps"]);
  });

  it("shows both, library first, never an installed game", () => {
    expect(discoverApps(library, catalog, "all").map((a) => a.id)).toEqual(["mine", "ps", "new"]);
  });

  it("finds, where Discover starts (Not installed), a game uninstalled and kept in the library", () => {
    const uninstalled = [app("kept", "notInstalled", { inLibrary: true })];
    expect(discoverApps(uninstalled, [app("kept", "notInstalled"), app("new", "notInstalled")], newDiscoverState().filter).map((a) => a.id)).toEqual(["kept", "new"]);
  });

  it("keeps a game got during this visit where it was, whatever its state now", () => {
    const got = [...library, app("new", "downloading")];
    const kept = new Set(["new"]);
    expect(discoverApps(got, catalog, "notInLibrary", undefined, kept).map((a) => a.id)).toEqual(["new"]);
    expect(discoverApps(got, catalog, "all", undefined, kept).map((a) => a.id)).toEqual(["mine", "ps", "new"]);
    expect(discoverApps(got, catalog, "notInLibrary").map((a) => a.id)).toEqual([]);
  });

  it("keeps a library game got during this visit among the library's, listed by the catalog or not", () => {
    const got = library.map((a) => (a.id === "mine" ? { ...a, state: "downloading" as const } : a));
    const unlisted = catalog.filter((a) => a.id !== "mine");
    const kept = new Set(["mine"]);
    for (const pages of [catalog, unlisted]) expect(discoverApps(got, pages, "all", undefined, kept, kept).map((a) => a.id)).toEqual(["mine", "ps", "new"]);
  });

  it("places the library's games where the catalog lists them in an order only it knows, and one it doesn't list last, once it's all there", () => {
    const byStars = [app("new", "notInstalled"), app("installed", "installed"), app("mine", "notInstalled", { title: "As the library has it" }), app("last", "notInstalled")];
    const all = (pages: TvApp[], whole: boolean) => discoverApps(library, pages, "all", undefined, undefined, undefined, { order: "catalog", whole });
    expect(all(byStars.slice(0, 2), false).map((a) => a.id)).toEqual(["new"]);
    expect(all(byStars, false).map((a) => a.id)).toEqual(["new", "mine", "last"]);
    expect(all(byStars, true).map((a) => a.id)).toEqual(["new", "mine", "last", "ps"]);
    expect(all(byStars, true)[1]).toBe(library[0]);
    // One got during this visit stays where it was, from the library or not.
    const got = [...library.map((a) => (a.id === "mine" ? { ...a, state: "downloading" as const } : a)), app("new", "downloading")];
    expect(discoverApps(got, byStars, "all", undefined, new Set(["mine", "new"]), new Set(["mine"]), { order: "catalog" }).map((a) => a.id)).toEqual(["new", "mine", "last"]);
  });

  describe("in the order picked for a search", () => {
    const has = (id: string, projectName: string, entry: Partial<TvApp["entry"]> = {}) =>
      app(id, "notInstalled", { title: projectName, entry: { id, projectName, addedAt: 0, recommended: 0, reportIssues: 0, reportBroken: 0, ...entry } as TvApp["entry"] });
    const ids = (mine: TvApp[], pages: TvApp[], order: "name" | "added" | "updated" | "rating", whole = true, filter: "all" | "inLibrary" = "all") =>
      discoverApps(mine, pages, filter, undefined, undefined, undefined, { order, whole }).map((a) => a.id);

    it("places the library's games among the catalog's by name, by the names the player gave them", () => {
      const renamed = { ...has("renamed", "Aaa"), title: "Mike" };
      expect(ids([has("zulu", "Zulu"), renamed, has("bravo", "bravo")], [has("alpha", "Alpha"), has("charlie", "Charlie"), has("november", "November")], "name")).toEqual(["alpha", "bravo", "charlie", "renamed", "november", "zulu"]);
    });

    it("places them by when they were added, last released and how they're rated, those that don't say last and as they were", () => {
      const silent = [has("silent-2", "Z"), has("silent-1", "A")];
      const mine = (facts: Partial<TvApp["entry"]>) => [silent[0], has("mine", "Mine", facts), silent[1]];
      const pages = (...all: Partial<TvApp["entry"]>[]) => all.map((facts, i) => has(`c${i}`, `C${i}`, facts));
      const placed = ["c0", "mine", "c1", "silent-2", "silent-1"];
      expect(ids(mine({ addedAt: 20 }), pages({ addedAt: 30 }, { addedAt: 10 }), "added")).toEqual(placed);
      expect(ids(mine({ lastReleaseAt: 20 }), pages({ lastReleaseAt: 30 }, {}), "updated")).toEqual(placed);
      expect(ids(mine({ recommended: 20 }), pages({ recommended: 30 }, { addedAt: 5 }), "rating")).toEqual(placed);
    });

    it("keeps one past the last page loaded back till its place is known, and never moves the catalog's own", () => {
      const pages = [has("delta", "Delta"), has("alpha", "Alpha")];
      const mine = [has("zulu", "Zulu"), has("bravo", "Bravo")];
      expect(ids(mine, pages, "name", false)).toEqual(["bravo", "delta", "alpha"]);
      expect(ids(mine, pages, "name")).toEqual(["bravo", "delta", "alpha", "zulu"]);
      expect(ids(mine, [], "name", false)).toEqual([]);
    });

    it("has one the catalog lists once, where it lists it, whatever the library's copy says", () => {
      const listed = [has("c0", "C0", { addedAt: 9 }), has("mine", "Mine"), has("c1", "C1", { addedAt: 7 })];
      expect(ids([has("mine", "Mine")], listed, "added", false)).toEqual(["c0", "mine", "c1"]);
    });

    it("orders the library on its own too", () => {
      const mine = [has("zulu", "Zulu", { addedAt: 5 }), has("none", "Mike"), has("alpha", "Alpha", { addedAt: 9 })];
      expect(ids(mine, [], "name", false, "inLibrary")).toEqual(["alpha", "none", "zulu"]);
      expect(ids(mine, [], "added", false, "inLibrary")).toEqual(["alpha", "zulu", "none"]);
      expect(ids(mine, [], "name")).toEqual(["alpha", "none", "zulu"]);
    });
  });

  it("narrows the library's games by the filters, and leaves the catalog's as it narrowed them", () => {
    const onPs = (a: TvApp) => a.consoles.includes("ps1");
    expect(discoverApps(library, catalog, "inLibrary", onPs).map((a) => a.id)).toEqual(["ps"]);
    expect(discoverApps(library, catalog, "all", onPs).map((a) => a.id)).toEqual(["ps", "new"]);
  });
});

describe("downloadRows", () => {
  it("lists what waits in the order it'll start, and an update finished this session among the finished", () => {
    const rows = downloadRows(
      [
        app("second", "queued", { installedVersion: undefined, queuePlace: 1 }),
        app("first", "queued", { installedVersion: undefined, queuePlace: 0 }),
        app("updated", "installed", { installedAt: 50, updatedAt: 400 }),
      ],
      100,
    );
    expect(rows.map((r) => (r.kind === "app" ? `${r.status}:${r.app.id}` : r.kind))).toEqual(["queued:first", "queued:second", "done:updated"]);
  });

  it("is Update all, then downloading, waiting, failed, and finished this session newest first", () => {
    const rows = downloadRows(
      [
        app("old", "installed", { installedAt: 50 }),
        app("fresh", "installed", { installedAt: 200 }),
        app("fresher", "installed", { installedAt: 300 }),
        app("upd", "updateAvailable"),
        app("dl", "downloading", { installedVersion: undefined }),
        app("q", "queued", { installedVersion: undefined }),
        app("bad", "error", { installedVersion: undefined }),
      ],
      100,
    );
    expect(rows.map((r) => (r.kind === "updateAll" ? `all:${r.apps.length}` : `${r.status}:${r.app.id}`))).toEqual([
      "all:1",
      "active:dl",
      "queued:q",
      "failed:bad",
      "done:fresher",
      "done:fresh",
    ]);
  });

  it("is empty when nothing is going on", () => {
    expect(downloadRows([app("old", "installed", { installedAt: 50 })], 100)).toEqual([]);
  });
});
