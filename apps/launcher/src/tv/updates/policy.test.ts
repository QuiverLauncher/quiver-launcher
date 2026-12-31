import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TvApp } from "../bridge";
import { CHECK_WAIT_MS, afterCheck, decide, noteLines, updateMatters } from "./policy";

const app = (over: Partial<TvApp> = {}) => ({ state: "updateAvailable", latestVersion: "v1.2.0", updates: undefined, ...over }) as TvApp;

describe("decide", () => {
  it("plays straight away when there's no update", () => {
    for (const behavior of ["ask", "off", "auto"] as const) expect(decide(app({ state: "installed" }), behavior)).toBe("launch");
  });

  it("asks, plays or updates first by TV mode's setting", () => {
    expect(decide(app(), "ask")).toBe("ask");
    expect(decide(app(), "off")).toBe("launch");
    expect(decide(app(), "auto")).toBe("update");
  });

  it("updates first an app set in desktop mode to install updates automatically", () => {
    expect(decide(app({ updates: "auto" }), "ask")).toBe("update");
    expect(decide(app({ updates: "auto" }), "off")).toBe("update");
  });
});

describe("updateMatters", () => {
  it("is so only when an update found now would ask or update first", () => {
    const none = app({ state: "installed" });
    expect(updateMatters(none, "ask")).toBe(true);
    expect(updateMatters(none, "auto")).toBe(true);
    expect(updateMatters(none, "off")).toBe(false);
    expect(updateMatters(app({ state: "installed", updates: "auto" }), "off")).toBe(true);
    // Known already, or on its way.
    expect(updateMatters(app(), "ask")).toBe(false);
    expect(updateMatters(app({ state: "updating" }), "ask")).toBe(false);
  });
});

describe("afterCheck", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("goes on as soon as the check has answered or failed, once", () => {
    let checking = true;
    const then = vi.fn();
    afterCheck(() => checking, performance.now() + CHECK_WAIT_MS, then);
    vi.advanceTimersByTime(300);
    expect(then).not.toHaveBeenCalled();
    checking = false;
    vi.advanceTimersByTime(50);
    expect(then).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(CHECK_WAIT_MS * 2);
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("never holds a game up longer than its limit, however slow the check", () => {
    const then = vi.fn();
    afterCheck(() => true, performance.now() + CHECK_WAIT_MS, then);
    vi.advanceTimersByTime(CHECK_WAIT_MS - 1);
    expect(then).not.toHaveBeenCalled();
    // The computer's clock set back meanwhile doesn't make it longer.
    vi.setSystemTime(Date.now() - 60_000);
    vi.advanceTimersByTime(50);
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("does nothing once called off", () => {
    const then = vi.fn();
    afterCheck(() => true, performance.now() + CHECK_WAIT_MS, then)();
    vi.advanceTimersByTime(CHECK_WAIT_MS * 2);
    expect(then).not.toHaveBeenCalled();
  });
});

describe("noteLines", () => {
  it("keeps the first lines of the notes, without Markdown marks or blank lines", () => {
    const notes = "## What's new\n\n- **Faster** loading\n* Fixed `audio`\n1. Widescreen\n\nmore\nand more\nand more";
    expect(noteLines(notes)).toEqual(["What's new", "Faster loading", "Fixed audio", "Widescreen", "more", "and more"]);
    expect(noteLines(undefined)).toEqual([]);
  });

  it("leaves out pictures, HTML and bare links, and shows a link as its words", () => {
    const notes = '![shot](https://github.com/user-attachments/assets/a1)\n<a\n href="https://example.com/x.zip">\n<picture>\nDownload\n</a>\n\nSee [the wiki](https://example.com/wiki) for more\nhttps://example.com/full\n---\n> Thanks to **everyone**';
    expect(noteLines(notes)).toEqual(["Download", "See the wiki for more", "Thanks to everyone"]);
  });
});
