/**
 * Golden upgrade contract tests: lock what saved settings from previous releases resolve to so future UI
 * refreshes never silently flip an upgrading user's library layout, card density, badges, or TV mode style.
 */
import { describe, expect, test } from "vitest";
import type { Entry, Feedback } from "@quiverlauncher/api";
import { TV_VIEW, VIEW_DEFAULTS_VERSION, savedView, viewOf } from "./view";
import { bigTvOn, desktopTvOn } from "./store";
import { savedTvSettings, tvSettings } from "./tv/settings";
import { mergeLiveOwnReviews, withReviewRatingDelta } from "./feedback";

describe("settings upgrade contract", () => {
  test("a clean v4.3.0 user upgrading keeps familiar 4.3 library defaults alongside 4.4 polish", () => {
    // A v4.3.0 settings.json saved with no library overrides (because everything matched 4.3 defaults).
    const v430SavedLibrary = undefined;
    const resolved = viewOf(v430SavedLibrary);

    expect(VIEW_DEFAULTS_VERSION).toBeGreaterThanOrEqual(1);
    expect(resolved).toMatchObject({
      layout: "grid",
      image: "box",
      size: "medium",
      cardScale: 1,
      byGame: false,
      marks: true,
      installedMarks: true,
      groupRow: false,
      shortNames: false,
      details: ["icon", "subtitle"],
      cardFont: "inter",
      // 4.4 polish kept by default
      stickySearch: true,
      searchShadow: true,
      groupIcons: true,
      groupCounts: true,
      groupRowHover: true,
      fadeUninstalled: true,
      bannerShows: "all",
      bannerSlides: "5",
    });
    expect(savedView(resolved)).toBeUndefined();
  });

  test("an explicit v4.4.0 user customization (byGame, small cards, groupRow) is preserved intact", () => {
    const v440Custom = {
      byGame: true,
      cardScale: 0.8,
      size: "small" as const,
      marks: false,
      installedMarks: false,
      groupRow: true,
      shortNames: true,
      details: ["icon" as const],
    };
    const resolved = viewOf(v440Custom);
    expect(resolved).toMatchObject(v440Custom);
    expect(savedView(resolved)).toMatchObject(v440Custom);
  });

  test("TV mode style defaults to Desktop TV and cleanly opts into Big TV (Beta)", () => {
    expect(tvSettings(undefined).style).toBe("desktop");
    expect(savedTvSettings(undefined, { style: "desktop" })).toBeUndefined();
    expect(savedTvSettings(undefined, { style: "big" })).toEqual({ style: "big" });

    expect(bigTvOn({ tvMode: "on" }, { gameMode: false })).toBe(false);
    expect(desktopTvOn({ tvMode: "on" }, { gameMode: false })).toBe(true);

    expect(bigTvOn({ tvMode: "on", tv: { style: "big" } }, { gameMode: false })).toBe(true);
    expect(desktopTvOn({ tvMode: "on", tv: { style: "big" } }, { gameMode: false })).toBe(false);

    expect(desktopTvOn({ tvMode: "off" }, { gameMode: true })).toBe(false);
    expect(desktopTvOn({}, { gameMode: true })).toBe(true);
    expect(bigTvOn({ tv: { style: "big" } }, { gameMode: true })).toBe(true);
    // Android keeps fullscreen Big TV as its default.
    expect(bigTvOn({ tvMode: "on" }, { gameMode: false, os: "android" })).toBe(true);
    expect(desktopTvOn({ tvMode: "on" }, { gameMode: false, os: "android" })).toBe(false);

    // Desktop TV view overlay gives large couch cards without mutating saved desktop preferences.
    expect(TV_VIEW).toMatchObject({ layout: "grid", size: "large", cardScale: 1.3 });
  });
});

describe("review status and live merge helpers", () => {
  const baseEntry = {
    id: "e1",
    slug: "sample-port",
    projectName: "Sample Port",
    recommended: 1,
    reportIssues: 1,
    reportMinor: 1,
    reportBroken: 0,
  } as Entry;

  const myReview: Feedback = {
    id: "r-me",
    userId: "u-me",
    author: "Tester",
    entryId: "e1",
    result: "issues",
    tier: "minor",
    body: "Minor audio glitch",
    platform: "windows",
    createdAt: 1000,
    updatedAt: 1000,
  };

  test("withReviewRatingDelta updates entry counts immediately when changing a review verdict", () => {
    const updated = withReviewRatingDelta(baseEntry, myReview, "runs", "Fixed now!");
    expect(updated.recommended).toBe(2);
    expect(updated.reportIssues).toBe(0);
    expect(updated.reportMinor).toBe(0);
    expect(updated.reportBroken).toBe(0);
    expect(updated.changedAt).toBeGreaterThan(0);
  });

  test("withReviewRatingDelta increments counts for a brand-new review and respects fixed/hidden states", () => {
    const added = withReviewRatingDelta(baseEntry, undefined, "broken", "Won't start");
    expect(added.reportBroken).toBe(1);
    expect(added.recommended).toBe(1);

    const fromFixed = withReviewRatingDelta(baseEntry, { ...myReview, fixed: { version: "v2", at: 2000 } }, "runs", "Great now");
    expect(fromFixed.recommended).toBe(2);
    expect(fromFixed.reportIssues).toBe(1);
    expect(fromFixed.reportMinor).toBe(1);
  });

  test("mergeLiveOwnReviews replaces stale CDN entries and prepends newly created visible reviews", () => {
    const staleList: Feedback[] = [myReview];
    const liveEdited: Feedback = { ...myReview, result: "runs", tier: "runs", body: "Runs flawlessly now" };
    expect(mergeLiveOwnReviews(staleList, [liveEdited])).toEqual([liveEdited]);

    const brandNew: Feedback = { ...liveEdited, id: "r-new" };
    expect(mergeLiveOwnReviews([], [brandNew])).toEqual([brandNew]);
    // Hidden/moderated own reviews are kept out of the public list.
    expect(mergeLiveOwnReviews([], [{ ...brandNew, underReview: true }])).toEqual([]);
  });
});
