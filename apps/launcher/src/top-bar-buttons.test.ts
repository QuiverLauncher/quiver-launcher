import { describe, expect, test } from "vitest";
import { topBarHidden, topBarLayoutTabsOn, topBarOrder, topBarShows } from "./top-bar-buttons";

describe("top bar button defaults", () => {
  test("until the player chooses, Layout switch, TV mode, Announcements, Theme, Account, Community, Downloads and Settings show", () => {
    for (const os of ["windows", "linux", "android"]) {
      for (const b of ["grid", "fullscreen", "sound"] as const) expect(topBarShows(topBarHidden(undefined, os), b)).toBe(false);
      for (const b of ["layout", "tv", "announcements", "theme", "account", "community", "downloads", "settings"] as const)
        expect(topBarShows(topBarHidden(undefined, os), b)).toBe(true);
      // Account is shown by default, can be hidden by the player; Settings always stays shown.
      expect(topBarShows(["account"], "account")).toBe(false);
      expect(topBarShows(["account", "settings"], "settings")).toBe(true);
    }
    // All shown again in Settings → Top Bar: saved as an empty list, which keeps them shown.
    expect(topBarShows(topBarHidden([], "windows"), "tv")).toBe(true);
  });

  test("default order places Account immediately left of the divider and Community before Downloads", () => {
    const order = topBarOrder(undefined);
    expect(order.indexOf("account")).toBe(order.indexOf("divider:pages") - 1);
    expect(order.indexOf("community")).toBeGreaterThan(order.indexOf("divider:pages"));
    expect(order.indexOf("community")).toBeLessThan(order.indexOf("downloads"));
    expect(order.indexOf("downloads")).toBeLessThan(order.indexOf("settings"));
  });

  test("Layout switch defaults to enabled and respects an explicit false override", () => {
    expect(topBarLayoutTabsOn(undefined)).toBe(true);
    expect(topBarLayoutTabsOn(true)).toBe(true);
    expect(topBarLayoutTabsOn(false)).toBe(false);
  });

  test("what the player hid is kept on every system", () => {
    expect(topBarHidden(["theme"], "android")).toEqual(["theme"]);
    expect(topBarHidden(["tv"], "macos")).toEqual(["tv"]);
  });
});
