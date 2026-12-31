import { describe, expect, it } from "vitest";
import { SNOOZE_MS, SNOOZE_SLACK_MS, snoozeLeft, withoutSnooze } from "./update-snooze";

const now = Date.UTC(2026, 0, 1);

describe("snoozeLeft", () => {
  it("runs for 7 days and not a moment longer", () => {
    const until = now + SNOOZE_MS;
    expect(SNOOZE_MS).toBe(604_800_000);
    expect(snoozeLeft(until, now)).toBe(SNOOZE_MS);
    expect(snoozeLeft(until, until - 1)).toBe(1);
    expect(snoozeLeft(until, until)).toBe(0);
    expect(snoozeLeft(until, until + 1)).toBe(0);
  });

  it("goes on after the clock is put back a little", () => {
    const until = now + SNOOZE_MS;
    expect(snoozeLeft(until, now - 1000)).toBe(SNOOZE_MS + 1000);
    expect(snoozeLeft(until, now - SNOOZE_SLACK_MS)).toBe(SNOOZE_MS + SNOOZE_SLACK_MS);
  });

  it("ignores a time further ahead than that, as after the clock was set well back", () => {
    expect(snoozeLeft(now + SNOOZE_MS + SNOOZE_SLACK_MS + 1, now)).toBe(0);
    expect(snoozeLeft(Number.MAX_SAFE_INTEGER, now)).toBe(0);
  });

  it.each([undefined, null, "", "2026-01-03", String(now + 1000), NaN, Infinity, -1, 0, {}, [now + 1000], true])("ignores %j, which isn't a time to wait for", (until) => {
    expect(snoozeLeft(until, now)).toBe(0);
  });
});

describe("withoutSnooze", () => {
  it("gives the same settings back when there's no snooze, so they aren't saved again", () => {
    const settings: { theme: string; launcherUpdateSnoozedUntil?: number } = { theme: "dark" };
    expect(withoutSnooze(settings)).toBe(settings);
  });

  it("takes only the snooze out, and leaves the settings it was given alone", () => {
    const settings = { theme: "dark", launcherUpdateSnoozedUntil: now };
    expect(withoutSnooze(settings)).toEqual({ theme: "dark" });
    expect("launcherUpdateSnoozedUntil" in withoutSnooze({ launcherUpdateSnoozedUntil: undefined })).toBe(false);
    expect(settings.launcherUpdateSnoozedUntil).toBe(now);
  });
});
