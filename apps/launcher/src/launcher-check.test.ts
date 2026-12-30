import { afterEach, expect, it, vi } from "vitest";
import { scheduleLauncherCheck } from "./launcher-check";

afterEach(() => {
  vi.useRealTimers();
});

it("cancels a scheduled launcher check before it reaches IPC", () => {
  vi.useFakeTimers();
  const run = vi.fn(async () => {});
  const cancel = scheduleLauncherCheck(run);
  cancel();
  vi.runAllTimers();
  expect(run).not.toHaveBeenCalled();
});

it("invalidates an outstanding launcher check when disabled", async () => {
  vi.useFakeTimers();
  const run = vi.fn((_signal: AbortSignal) => new Promise<void>(() => {}));
  const cancel = scheduleLauncherCheck(run);
  await vi.advanceTimersByTimeAsync(600);
  const signal = run.mock.calls[0][0];
  expect(signal.aborted).toBe(false);
  cancel();
  expect(signal.aborted).toBe(true);
});
