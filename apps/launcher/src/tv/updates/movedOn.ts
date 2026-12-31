import type { InputGate } from "../input/gate";
import type { InputRouter } from "../input/router";

/** What the mouse can move the focus to. */
const FOCUSABLE = ".tv-tile, .tv-dl-row, .tv-details-button";
/** The right stick's and the keyboard's ways around that aren't actions (TvMode.tsx). */
const JUMPS = ["quiver-tv-top", "quiver-tv-jump-console", "quiver-tv-fast-scroll"];

/**
 * Runs `then` as soon as the player does anything else, or something opens over what they were on, or TV mode
 * stops listening (another window is in front). The next press of
 * any button counts, the same one too: what it does next is for whoever gets it. Returns what stops listening.
 */
export function onMovedOn(router: InputRouter, gate: InputGate, then: () => void): () => void {
  // What Play was pressed in may close after it, a question before it say: only something coming on top counts.
  let layer = router.topLayer ?? 0;
  const opened = () => {
    const now = router.topLayer ?? 0;
    if (now > layer) then();
    else layer = now;
  };
  const hovered = (e: MouseEvent) => {
    const over = (e.movementX || e.movementY) && e.target instanceof Element ? e.target.closest(FOCUSABLE) : null;
    if (over && !over.classList.contains("focused")) then();
  };
  const off = [router.onPress(then), router.subscribe(opened), gate.onClose(then)];
  window.addEventListener("pointerdown", then, true);
  window.addEventListener("mousemove", hovered, true);
  for (const jump of JUMPS) window.addEventListener(jump, then);
  return () => {
    off.forEach((stop) => stop());
    window.removeEventListener("pointerdown", then, true);
    window.removeEventListener("mousemove", hovered, true);
    for (const jump of JUMPS) window.removeEventListener(jump, then);
  };
}
