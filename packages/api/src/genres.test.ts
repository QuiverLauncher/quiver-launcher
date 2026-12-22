import { describe, expect, it } from "vitest";
import { GENRES, canonicalGenre, canonicalGenres, genreBits, primaryGenre } from "./genres";

describe("genres", () => {
  it("normalizes canonical IDs, IGDB genres, and whitelisted gameplay themes", () => {
    expect(canonicalGenre("Platform")).toBe("platformer");
    expect(canonicalGenre("Role-playing (RPG)")).toBe("rpg");
    expect(canonicalGenre("Hack and slash/Beat 'em up")).toBe("hack-and-slash");
    expect(canonicalGenre("Real Time Strategy (RTS)")).toBe("strategy");
    expect(canonicalGenre("Turn-based strategy (TBS)")).toBe("strategy");
    expect(canonicalGenre("Tactical")).toBe("strategy");
    expect(canonicalGenre("Sport")).toBe("sports");
    expect(canonicalGenre("Point-and-click")).toBe("adventure");
    expect(canonicalGenre("Pinball")).toBe("arcade");
    expect(canonicalGenre("Quiz/Trivia")).toBe("puzzle");
    expect(canonicalGenre("Card & Board Game")).toBe("card-board");
    expect(canonicalGenre("Horror")).toBe("horror");
    expect(canonicalGenre("Stealth")).toBe("stealth");
    expect(canonicalGenre("Survival")).toBe("survival");
    expect(canonicalGenre("Party")).toBe("party");
    expect(canonicalGenre("Open world")).toBe("sandbox");
    expect(canonicalGenre("Action")).toBe("action");
    expect(canonicalGenre("Indie")).toBeUndefined();
    expect(canonicalGenre("Fantasy")).toBeUndefined();
    expect(canonicalGenre("Science fiction")).toBeUndefined();
  });

  it("preserves genres before themes and deduplicates", () => {
    expect(canonicalGenres(["Platform", "Adventure", "Indie"], ["Action", "Horror", "Fantasy"])).toEqual([
      "platformer",
      "adventure",
      "action",
      "horror",
    ]);
  });

  it("deprioritizes broad Action in primaryGenre unless it is the only genre", () => {
    expect(primaryGenre(["Action", "Horror"])).toBe("horror");
    expect(primaryGenre(["Platform"], ["Action"])).toBe("platformer");
    expect(primaryGenre([], ["Action"])).toBe("action");
    expect(primaryGenre(["Indie"])).toBeUndefined();
  });

  it("encodes every genre into a distinct positive 31-bit bitmask", () => {
    const all = genreBits(GENRES);
    expect(all).toBe((1 << GENRES.length) - 1);
    expect(genreBits(["Platform", "Horror"]) & genreBits(["platformer"])).not.toBe(0);
    expect(genreBits(["Platform"]) & genreBits(["rpg"])).toBe(0);
  });
});
