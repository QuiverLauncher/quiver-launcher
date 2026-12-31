import { describe, expect, it } from "vitest";
import { SNOOZE_MS, snoozeLeft } from "./update-snooze";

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

  it("ignores a time further ahead than a snooze goes, as after the clock was set back", () => {
    expect(snoozeLeft(now + SNOOZE_MS + 1, now)).toBe(0);
    expect(snoozeLeft(Number.MAX_SAFE_INTEGER, now)).toBe(0);
  });

  it.each([undefined, null, "", "2026-01-03", String(now + 1000), NaN, Infinity, -1, 0, {}, [now + 1000], true])("ignores %j, which isn't a time to wait for", (until) => {
    expect(snoozeLeft(until, now)).toBe(0);
  });
});
