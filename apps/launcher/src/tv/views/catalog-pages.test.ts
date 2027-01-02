import { describe, expect, it, vi } from "vitest";
import { compareEntries, type Entry } from "@quiverlauncher/api";
import { morePages, noPages, systemQuestions } from "./catalog-pages";

const consoles = [
  ...Array.from({ length: 10 }, (_, i) => ({ id: `n${i}`, brand: "Nintendo" })),
  ...Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, brand: "Sega" })),
  ...Array.from({ length: 6 }, (_, i) => ({ id: `a${i}`, brand: "Atari" })),
];

describe("systemQuestions", () => {
  it("is one question for as many consoles as the catalog takes", () => {
    expect(systemQuestions(["n0", "s0"], consoles)).toEqual([["n0", "s0"]]);
  });
  it("names a maker whose consoles are all picked, and splits the rest, leaving none out", () => {
    const picked = consoles.filter((c) => c.id !== "s0" && c.id !== "a0").map((c) => c.id);
    const questions = systemQuestions(picked, consoles);
    expect(questions.every((q) => q.length <= 8)).toBe(true);
    expect(questions.flat()).toEqual(["maker:Nintendo", "s1", "s2", "s3", "s4", "s5", "a1", "a2", "a3", "a4", "a5"]);
  });
});

describe("morePages", () => {
  const entry = (id: string, addedAt: number) => ({ id, addedAt, projectName: id }) as Entry;
  const site = (lists: Entry[][], size: number) =>
    vi.fn(async (question: number, cursor: string | null) => {
      const from = Number(cursor ?? 0);
      const isDone = from + size >= lists[question].length;
      return { items: lists[question].slice(from, from + size), nextCursor: isDone ? null : String(from + size), isDone };
    });
  const lists = [
    [entry("a", 90), entry("both", 70), entry("b", 20), entry("c", 10)],
    [entry("d", 80), entry("both", 70), entry("e", 60), entry("f", 50), entry("g", 40), entry("h", 5)],
  ];

  it("puts several questions' pages in one list, each app once, in the catalog's order, to the last of them", async () => {
    const ask = site(lists, 2);
    let pages = noPages(2);
    for (let i = 0; i < 20 && !pages.done; i++) {
      pages = await morePages(pages, ask, "added");
      // Never one a later page goes before.
      expect(pages.entries).toEqual([...pages.entries].sort((a, b) => compareEntries("added", a, b)));
    }
    expect(pages.entries.map((e) => e.id)).toEqual(["a", "d", "both", "e", "f", "g", "b", "c", "h"]);
    expect(ask).toHaveBeenCalledTimes(5);
  });

  it("takes turns in a search, and is a page as it came for one question", async () => {
    expect((await morePages(noPages(2), site(lists, 10), null)).entries.map((e) => e.id)).toEqual(["a", "d", "both", "b", "e", "c", "f", "g", "h"]);
    const one = await morePages(noPages(1), site(lists, 3), "added");
    expect([one.entries.map((e) => e.id), one.done]).toEqual([["a", "both", "b"], false]);
  });

  it("asks again for what failed, with nothing lost", async () => {
    const ask = site(lists, 10);
    ask.mockRejectedValueOnce(new Error("offline"));
    const pages = noPages(2);
    await expect(morePages(pages, ask, "added")).rejects.toThrow("offline");
    expect((await morePages(pages, ask, "added")).entries).toHaveLength(9);
  });
});
