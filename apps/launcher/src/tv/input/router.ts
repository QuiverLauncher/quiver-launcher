/**
 * Sends input to whatever is on top: the on-screen keyboard, then
 * dialogs, then the overlay, then the tab's view. The hint bar shows the top
 * handler's hints.
 *
 * Destructive actions are held to confirm: when the top handler
 * says an action needs holding, a press starts a hold, and the action fires
 * once it's been held that long. Letting go sooner does nothing, and so does
 * pressing anything else meanwhile, or the thing held changing under it
 * (`holdTarget`): a hold confirms what it started on, never what's there when it ends.
 */
import type { InputAction } from "./actions";
import type { InputEvent } from "./repeat";

/**
 * `key`: on a physical keyboard, the key that does it instead of the action's own (the on-screen keyboard's Delete is
 * Backspace, as G only types a G there); null when a keyboard does it by itself, with no key to show (typing).
 */
export type ButtonHint = { action: InputAction; label: string; hold?: boolean; key?: string | null };

export type InputHandler = {
  /** A press, or a held direction repeating. */
  onAction(action: InputAction, repeat: boolean): void;
  /** An action that was held long enough (see holdFor). */
  onHold?(action: InputAction): void;
  /** How long this action must be held, as things are now; undefined for a plain press. */
  holdFor?(action: InputAction): number | undefined;
  /** What a hold of this action would act on now (a game's id, a button's): the hold does nothing if it's changed by its end. */
  holdTarget?(action: InputAction): unknown;
  hints(): readonly ButtonHint[];
  /**
   * Typing on a physical keyboard, while this handler is on top (the on-screen keyboard):
   * a character, "\b" for Backspace, "\n" for Enter. Those keys then aren't actions.
   */
  onText?(text: string): void;
};

export type Hold = { action: InputAction; since: number; duration: number };

/** Higher layers are always above lower ones, whatever order they were pushed in. */
export const LAYER = { view: 0, overlay: 1, dialog: 2, keyboard: 3 } as const;
export type Layer = (typeof LAYER)[keyof typeof LAYER];

/** How late the end of a hold can run, in ms, before the page counts as having been busy. */
const LATE = 5;
/** After a busy page, how long a release that was waiting has to be heard before the hold confirms, in ms. */
const RELEASE_ROOM = 50;

export class InputRouter {
  private stack: InputHandler[] = [];
  private readonly layers = new Map<InputHandler, Layer>();
  private hold: (Hold & { timer: ReturnType<typeof setTimeout>; target: unknown }) | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly pressListeners = new Set<() => void>();
  private readonly releaseListeners = new Set<(action: InputAction | null) => void>();
  private version = 0;

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** Puts a handler on top of its layer (a view remounting under an open dialog stays under it); returns what takes it off again. */
  push(handler: InputHandler, layer: Layer = LAYER.view): () => void {
    const before = this.top;
    this.layers.set(handler, layer);
    const at = this.stack.findIndex((h) => this.layers.get(h)! > layer);
    this.stack = at < 0 ? [...this.stack, handler] : [...this.stack.slice(0, at), handler, ...this.stack.slice(at)];
    if (this.top !== before) this.cancelHold();
    this.changed();
    return () => {
      if (!this.stack.includes(handler)) return;
      if (this.top === handler) this.cancelHold();
      this.stack = this.stack.filter((h) => h !== handler);
      this.layers.delete(handler);
      this.changed();
    };
  }

  get top(): InputHandler | undefined {
    return this.stack.at(-1);
  }

  /** The layer of whatever is on top; undefined when nothing is. */
  get topLayer(): Layer | undefined {
    const top = this.top;
    return top && this.layers.get(top);
  }

  hints(): readonly ButtonHint[] {
    return this.top?.hints() ?? [];
  }

  /** The hold in progress, for the glyph's fill. */
  get holding(): Hold | null {
    return this.hold && { action: this.hold.action, since: this.hold.since, duration: this.hold.duration };
  }

  dispatch(event: InputEvent) {
    const handler = this.top;
    if (!handler) return;
    if (event.phase === "release") {
      if (this.hold?.action === event.action) this.cancelHold();
      for (const listener of this.releaseListeners) listener(event.action);
      return;
    }
    for (const listener of this.pressListeners) listener();
    // Anything else pressed while holding lets go of the hold: the focus may be moving off what it was for.
    if (this.hold && this.hold.action !== event.action) this.cancelHold();
    const duration = event.phase === "press" ? handler.holdFor?.(event.action) : undefined;
    if (duration !== undefined) return this.startHold(handler, event.action, duration);
    // A repeat of a held action never presses it.
    if (event.phase === "repeat" && this.hold?.action === event.action) return;
    handler.onAction(event.action, event.phase === "repeat");
  }

  /** The top handler's hints changed (its focus moved, say). */
  refresh() {
    this.changed();
  }

  cancelHold() {
    if (!this.hold) return;
    clearTimeout(this.hold.timer);
    this.hold = null;
    this.changed();
  }

  /** What's held is forgotten, its releases going elsewhere or ignored (another window in front, a dialog over TV mode): nothing it started may wait for them. */
  letGo() {
    this.cancelHold();
    for (const listener of this.releaseListeners) listener(null);
  }

  /** For useSyncExternalStore: a number that changes whenever hints or the hold do. */
  snapshot = () => this.version;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** Notified of every press, and every repeat of a held one, before it goes to whatever is on top. */
  onPress = (listener: () => void) => {
    this.pressListeners.add(listener);
    return () => void this.pressListeners.delete(listener);
  };

  /** Notified whenever any button or key action is released (used to commit held LB/RB tab scrubbing); null when what's held is forgotten instead (letGo). */
  onRelease = (listener: (action: InputAction | null) => void) => {
    this.releaseListeners.add(listener);
    return () => void this.releaseListeners.delete(listener);
  };

  private startHold(handler: InputHandler, action: InputAction, duration: number) {
    this.cancelHold();
    const target = handler.holdTarget?.(action);
    const since = this.now();
    const confirm = () => {
      this.hold = null;
      this.changed();
      if (this.top === handler && Object.is(handler.holdTarget?.(action), target)) handler.onHold?.(action);
    };
    // The hold's last moment is a timer of its own, which a release still cancels. When the page was busy past the end of
    // the hold, WebKit ran the overdue timer ahead of the release waiting behind it, and a tap confirmed. Then the
    // release gets a little longer, as it can reach the page just after the timer.
    const timer = setTimeout(() => {
      const late = this.now() - since - duration > LATE;
      if (this.hold) this.hold.timer = setTimeout(confirm, late ? RELEASE_ROOM : 1);
    }, duration - 1);
    this.hold = { action, since, duration, timer, target };
    this.changed();
  }

  private changed() {
    this.version++;
    for (const listener of this.listeners) listener();
  }
}
