import { describe, expect, it } from "vitest";
import { savedNarrowing, savedSort } from "./catalog-defaults";

describe("the account's saved catalog filters", () => {
  it("narrow by kinds of project (at most four), AI, Easy setup, verdicts, and formats, leaving out what the launcher doesn't know", () => {
    expect(
      savedNarrowing({
        projectTypes: ["tool", "mod", "port"],
        ai: "no-ai",
        setup: "easy",
        verdicts: ["minor", "runs", "bogus"],
        formats: ["flatpak", "appimage", "unknown"],
        genres: ["rpg", "horror", "unknown"],
        console: "n64",
        sort: "name",
      }),
    ).toEqual({
      projectTypes: ["port", "tool"],
      ai: "no-ai",
      setup: "easy",
      verdicts: ["runs", "minor"],
      formats: ["appimage", "flatpak"],
      genres: ["horror", "rpg"],
    });
    expect(savedNarrowing({ projectTypes: ["mod"], ai: "maybe", setup: "hard", verdicts: ["bogus"], formats: ["bogus"], genres: ["bogus"] })).toEqual({});
    expect(savedNarrowing({ verdicts: ["runs", "minor", "major", "broken", "unrated"], formats: ["archive", "exe", "msi", "appimage", "flatpak", "dmg", "apk"] })).toEqual({});
    expect(savedNarrowing({ projectTypes: ["tool", "game", "emulator", "port"] })).toEqual({});
    expect(savedNarrowing(undefined)).toEqual({});
  });

  it("give their order when it's one of the catalog's", () => {
    expect(savedSort({ sort: "rating" })).toBe("rating");
    expect(savedSort({ sort: "released" })).toBeUndefined();
    expect(savedSort(undefined)).toBeUndefined();
  });
});
