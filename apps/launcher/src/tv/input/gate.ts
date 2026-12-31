/**
 * Whether TV mode listens: only while its window is in front
 * and no game is. Every change forgets what's held, so a button held as a
 * game exits doesn't keep repeating, and a release whose press was dropped is
 * ignored.
 */
import type { InputAction } from "./actions";
import type { RepeatFilter } from "./repeat";

export class InputGate {
  private active = true;
  private inGame = false;

  private readonly closeListeners = new Set<() => void>();

  constructor(private readonly filter: RepeatFilter) {}

  get windowActive() {
    return this.active;
  }
  set windowActive(value: boolean) {
    if (value === this.active) return;
    this.active = value;
    this.changed();
  }

  get gameInForeground() {
    return this.inGame;
  }
  set gameInForeground(value: boolean) {
    if (value === this.inGame) return;
    this.inGame = value;
    this.changed();
  }

  get isOpen() {
    return this.active && !this.inGame;
  }

  /** Notified when it stops listening. Returns what takes the listener off. */
  onClose(listener: () => void) {
    this.closeListeners.add(listener);
    return () => void this.closeListeners.delete(listener);
  }

  private changed() {
    this.filter.reset();
    if (!this.isOpen) for (const listener of this.closeListeners) listener();
  }

  /** Forgets what's held: input went elsewhere (a dialog over TV mode) and its releases with it. */
  reset() {
    this.filter.reset();
  }

  input(source: string, action: InputAction, down: boolean) {
    if (this.isOpen) this.filter.input(source, action, down);
  }
}
