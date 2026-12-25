/**
 * Turns presses and releases into actions. Directions repeat while
 * held: after 240 ms, then every 75 ms, every 40 ms once held 800 ms.
 * Tab shoulder buttons (`tabPrev` / `tabNext`) also repeat smoothly while held
 * (after 260 ms, every 95 ms) so scrubbing across many console tabs feels effortless.
 * A source is one physical control ("pad0:DPadUp", "key:ArrowUp"); two sources holding
 * the same action press it once.
 */
import { isDirection, type InputAction } from "./actions";

export type InputPhase = "press" | "repeat" | "release";
export type InputEvent = { action: InputAction; phase: InputPhase };

export const REPEAT_DELAY = 240;
export const REPEAT_EVERY = 75;
export const REPEAT_FAST = 40;
export const FAST_AFTER = 800;
export const TAB_REPEAT_DELAY = 260;
export const TAB_REPEAT_EVERY = 95;

const isTabStep = (a: InputAction) => a === "tabPrev" || a === "tabNext";

export class RepeatFilter {
  /** Which sources hold each action. */
  private readonly holders = new Map<InputAction, Set<string>>();
  private readonly timers = new Map<InputAction, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly emit: (event: InputEvent) => void,
    private readonly now: () => number = () => Date.now(),
  ) {}

  input(source: string, action: InputAction, down: boolean) {
    const holders = this.holders.get(action) ?? new Set<string>();
    if (down) {
      if (holders.has(source)) return;
      holders.add(source);
      this.holders.set(action, holders);
      if (holders.size > 1) return;
      this.emit({ action, phase: "press" });
      if (isDirection(action)) this.schedule(action, this.now(), REPEAT_DELAY, false);
      else if (isTabStep(action)) this.schedule(action, this.now(), TAB_REPEAT_DELAY, true);
    } else {
      if (!holders.delete(source) || holders.size) return;
      this.holders.delete(action);
      this.stop(action);
      this.emit({ action, phase: "release" });
    }
  }

  /** Forgets everything held, without releases: after a game, a still-held button must not carry on. */
  reset() {
    for (const action of this.timers.keys()) this.stop(action);
    this.holders.clear();
  }

  isHeld(action: InputAction) {
    return this.holders.has(action);
  }

  private schedule(action: InputAction, since: number, delay: number, tab: boolean) {
    this.timers.set(
      action,
      setTimeout(() => {
        this.emit({ action, phase: "repeat" });
        const nextDelay = tab ? TAB_REPEAT_EVERY : this.now() - since >= FAST_AFTER ? REPEAT_FAST : REPEAT_EVERY;
        this.schedule(action, since, nextDelay, tab);
      }, delay),
    );
  }

  private stop(action: InputAction) {
    clearTimeout(this.timers.get(action));
    this.timers.delete(action);
  }
}
