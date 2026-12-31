/** "Remind me in 7 days" on Quiver Launcher's own update: how long it's put off for, whichever version is out by then. */
export const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

/** A saved time may be this much further ahead: the computer's clock being put right moves it back a little. */
export const SNOOZE_SLACK_MS = 60 * 60 * 1000;

/**
 * How much of a saved snooze (`Settings.launcherUpdateSnoozedUntil`) is left, in ms. None for a time that isn't one, or
 * that's well further ahead than a snooze goes (the computer's clock was changed): neither may keep updates hidden.
 */
export function snoozeLeft(until: unknown, now: number): number {
  if (typeof until !== "number" || !Number.isFinite(until)) return 0;
  const left = until - now;
  return left > 0 && left <= SNOOZE_MS + SNOOZE_SLACK_MS ? left : 0;
}

/** The settings with no snooze: the same ones when there was none, so nothing is saved again. */
export function withoutSnooze<S extends { launcherUpdateSnoozedUntil?: number }>(settings: S): S {
  if (!("launcherUpdateSnoozedUntil" in settings)) return settings;
  const next = { ...settings };
  delete next.launcherUpdateSnoozedUntil;
  return next;
}
