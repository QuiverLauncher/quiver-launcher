/** What every TV mode view shares while it's open. */
import { createContext, useContext, useEffect, useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";
import type { Bridge } from "./useBridge";
import type { TvSettings } from "./settings";
import type { ConsoleCatalog } from "./consoles/consoles";
import type { ControllerFamily, InputAction } from "./input/actions";
import { LAYER, type InputHandler, type InputRouter, type Layer } from "./input/router";
import type { Bindings } from "../spatial";
import type { PadLabels } from "../native";

/** Whose button names the hints show: the last thing pressed. */
export type InputFamily = ControllerFamily | "keyboard";

export type Tv = {
  /** The player's keys and controller buttons (Settings → Controls), with the defaults. */
  bindings: { keys: Bindings; pad: Bindings };
  /** What the controller used last calls its buttons. */
  labels: PadLabels | null;
  /** TV mode's settings (settings.ts), and changing some of them. */
  settings: TvSettings;
  setSettings(patch: Partial<TvSettings>): void;
  router: InputRouter;
  family: InputFamily;
  bridge: Bridge;
  consoles: ConsoleCatalog;
  /** 1 at 720p, times the launcher's interface size. */
  scale: number;
  /** Play: through the update policy (it may ask, or update first), then starts the game. */
  play(id: string): void;
  /** Controllers connected now, by name. */
  pads: string[];
  /** The mouse is in use: tiles focus on hover and the cursor shows. */
  pointer: boolean;
  /** Touch-first Android TV mode with no controller active: shows touch controls instead of keyboard keycaps. */
  touch: boolean;
  /** Presses and lets go of an action, as clicking a hint or a tab arrow does. */
  tap(action: InputAction): void;
  /** Back to desktop mode. */
  exit(): void;
};

export const TvContext = createContext<Tv | null>(null);
export const useTv = () => useContext(TvContext)!;

/**
 * For a handler whose presses move the controls elsewhere (to a tab, a drawer, another page): draws what a press did
 * before the next one, which can come sooner than React's own render and went to what had them before.
 */
export const atOnce =
  <A extends unknown[]>(run: (...args: A) => void) =>
  (...args: A) =>
    flushSync(() => run(...args));

/**
 * Puts a handler on the input stack while the component is mounted (and
 * `active`). The handler can change every render; the router always calls the
 * latest one, and the hint bar follows its hints.
 */
export function useInputHandler(handler: InputHandler, layer: Layer = LAYER.view, active = true) {
  const { router } = useTv();
  const latest = useRef(handler);
  latest.current = handler;
  // On and off the stack as the layer comes and goes from the page, not after: a passive effect's cleanup can run a
  // while after the layer left, and a press in between went to it (a closed keyboard's, say) and was lost.
  useLayoutEffect(() => {
    if (!active) return;
    return router.push(
      {
        onAction: (a, repeat) => latest.current.onAction(a, repeat),
        onHold: (a) => latest.current.onHold?.(a),
        holdFor: (a) => latest.current.holdFor?.(a),
        holdTarget: (a) => latest.current.holdTarget?.(a),
        hints: () => latest.current.hints(),
        ...(latest.current.onText ? { onText: (text: string) => latest.current.onText?.(text) } : {}),
      },
      layer,
    );
  }, [router, layer, active]);
  // Hints often depend on what's focused: let the hint bar look again after every render.
  useEffect(() => {
    if (active) router.refresh();
  });
}
