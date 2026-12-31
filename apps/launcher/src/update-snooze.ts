/** "Remind me later" on Quiver Launcher's own update: how long it's put off for, whichever version is out by then. */
export const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * How much of a saved snooze (`Settings.launcherUpdateSnoozedUntil`) is left, in ms. None for a time that isn't one, or
 * that's further ahead than a snooze goes (the computer's clock was changed): neither may keep updates hidden.
 */
export function snoozeLeft(until: unknown, now: number): number {
  if (typeof until !== "number" || !Number.isFinite(until)) return 0;
  const left = until - now;
  return left > 0 && left <= SNOOZE_MS ? left : 0;
}
