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

/** The most of a repeat's delay kept back for a release to be heard in. */
const RELEASE_ROOM = 50;

/**
 * Runs a held control's next repeat after `delay`, giving `keep` the timer to clear when it's let go. When a press keeps
 * the page busy past the delay, WebKit runs the overdue timer before the release waiting behind it, and one tap moved
 * twice. So the last of the delay is a timer of its own, started only once the first has run: the release is heard
 * between them. A quarter of a short delay at most, so that a slow redraw doesn't slow a held direction.
 */
export function repeatAfter(delay: number, keep: (timer: ReturnType<typeof setTimeout>) => void, run: () => void) {
  const room = Math.min(RELEASE_ROOM, Math.floor(delay / 4));
  keep(setTimeout(() => keep(setTimeout(run, room)), delay - room));
}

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
    // What the press did can have forgotten it already (reset: RB in Settings, on to a section spatial.ts drives). Its
    // release goes elsewhere, so nothing would stop it repeating, into the tabs underneath.
    if (!this.isHeld(action)) return;
    repeatAfter(
      delay,
      (timer) => this.timers.set(action, timer),
      () => {
        this.emit({ action, phase: "repeat" });
        const nextDelay = tab ? TAB_REPEAT_EVERY : this.now() - since >= FAST_AFTER ? REPEAT_FAST : REPEAT_EVERY;
        this.schedule(action, since, nextDelay, tab);
      },
    );
  }

  private stop(action: InputAction) {
    clearTimeout(this.timers.get(action));
    this.timers.delete(action);
  }
}
