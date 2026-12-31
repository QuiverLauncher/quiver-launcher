/**
 * What pressing Play does when an update is waiting. Pure.
 * - No update (one the player skipped isn't one: the launcher's declined): play.
 * - The app's own setting in desktop mode is "Install automatically": update, then play.
 * - Otherwise TV mode's setting: Off plays, Auto updates then plays, Ask asks.
 * Pinned apps never have an update to offer (upstream's hasUpdate). X on a tile
 * updates whatever this says: a manual update ignores both settings.
 */
import type { TvApp } from "../bridge";
import type { UpdateBehavior } from "../settings";

export type PlayDecision = "launch" | "ask" | "update";

export function decide(app: Pick<TvApp, "state" | "updates">, behavior: UpdateBehavior): PlayDecision {
  if (app.state !== "updateAvailable") return "launch";
  if (app.updates === "auto") return "update";
  if (behavior === "off") return "launch";
  if (behavior === "auto") return "update";
  return "ask";
}

/** Whether an update found now would change what Play does: not when Play would start the installed version anyway. */
export const updateMatters = (app: Pick<TvApp, "state" | "updates">, behavior: UpdateBehavior) =>
  app.state === "installed" && decide({ ...app, state: "updateAvailable" }, behavior) !== "launch";

/** The longest Play waits for a check that's under way. Most take about half this; a slow one never holds a game up. */
export const CHECK_WAIT_MS = 1000;
const LOOK_EVERY_MS = 25;

/** Runs `then` once `checking` says no, or at `end` (of performance.now, which a changed clock doesn't move) whatever it says. Returns what calls it off. */
export function afterCheck(checking: () => boolean, end: number, then: () => void): () => void {
  let answered = false;
  const look = () => {
    if (performance.now() >= end) return then();
    // Answered, it's looked at once more: an update that starts by itself does so only after the answer shows.
    const was = answered;
    answered = !checking();
    if (was && answered) return then();
    timer = setTimeout(look, answered ? 0 : LOOK_EVERY_MS);
  };
  let timer = setTimeout(look, LOOK_EVERY_MS);
  return () => clearTimeout(timer);
}

/**
 * The first lines of release notes worth showing in the prompt, as plain text: no headings' #, bullets or blank lines,
 * no pictures, HTML tags or bare links (GitHub's notes are full of them), and a link as its words.
 */
export function noteLines(notes: string | undefined, max = 6): string[] {
  return (notes ?? "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>\n]*(?:\n[^>\n]*){0,3}>/g, "")
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
        .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/^\s*(#{1,6}\s+|[-*+]\s+|\d+\.\s+|>\s*)/, "")
        .replace(/\*\*|__|`/g, "")
        .replace(/https?:\/\/\S+/g, "")
        .trim(),
    )
    .filter((l) => /[\p{L}\p{N}]/u.test(l))
    .slice(0, max);
}
