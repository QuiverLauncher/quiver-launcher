import { describe, expect, it } from "vitest";
import type { Entry } from "@quiverlauncher/api";
import { browseShown, gamesShown, hiddenMatches, toggleHidden, type HiddenView } from "./browse-hidden";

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
    expect(hiddenMatches(entry, "", { consoles: ["maker:Nintendo"] }, { n64: "Nintendo" })).toBe(true);
    expect(hiddenMatches(entry, "", { consoles: ["maker:Sony"] }, { n64: "Nintendo" })).toBe(false);
    expect(hiddenMatches(entry, "", { ai: "no-generated" })).toBe(false);
    expect(hiddenMatches({ ...entry, aiLevel: "assisted" }, "", { ai: "no-generated" })).toBe(true);
    expect(hiddenMatches({ ...entry, aiLevel: "assisted" }, "", { ai: "no-ai" })).toBe(false);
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

// Issue 897: Discover's Games view left in games whose apps were hidden or in the library.
const games = [
  { id: "fresh", appIds: ["a"] },
  { id: "owned", appIds: ["mine", "a2"] },
  { id: "hid", appIds: ["h1", "h2"] },
  { id: "half-hid", appIds: ["h1", "b"] },
  { id: "single-hid", singleApp: { id: "h1" } },
  { id: "no-apps" },
];
const shownGames = (view: HiddenView, showOwned = false) =>
  gamesShown(games, { owned: new Set(["mine"]), showOwned, hidden: new Set(["h1", "h2"]), view }).map((g) => g.id);

describe("the games Discover's Games view shows", () => {
  it("leave out games whose every app is hidden, and those with an app in the library", () => {
    expect(shownGames("hide")).toEqual(["fresh", "half-hid", "no-apps"]);
  });

  it("show them again when asked", () => {
    expect(shownGames("show")).toEqual(["fresh", "hid", "half-hid", "single-hid", "no-apps"]);
    expect(shownGames("hide", true)).toEqual(["fresh", "owned", "half-hid", "no-apps"]);
    expect(shownGames("show", true)).toEqual(games.map((g) => g.id));
  });

  it("show hidden games alone, those in the library too", () => {
    expect(shownGames("only")).toEqual(["hid", "single-hid"]);
  });
});
