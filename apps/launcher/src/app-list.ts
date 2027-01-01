/**
 * The list an app's page was opened from, for its Previous and Next arrows: the cards as they were on the screen, in
 * their order, and the one pressed. The list makes it as the card is pressed (library.tsx, discover.tsx, App.tsx's
 * Browse), so the arrows have no order of their own to differ from it.
 */
import type { Entry } from "@quiverlauncher/api";

/** A card: the app whose page it opens, and the large name on it. */
export type AppStep = { entry: Entry; name: string };
/** `at`: the card the page was opened from, by its place, as an app can be on several. `more`: the list goes on past the cards that have come (Discover's pages). */
export type AppList = { steps: readonly AppStep[]; at: number; more?: boolean };

/** Discover's cards as steps, each named by its app. */
export const appSteps = (entries: readonly Entry[]): AppStep[] => entries.map((entry) => ({ entry, name: entry.projectName }));

/** The list with the app at `at` opened: `entry`, where the card had several (a game's ports) and another was picked. */
export function listAt(steps: readonly AppStep[], at: number, entry: Entry, more?: boolean): AppList | undefined {
  return steps[at] && { steps: steps.map((step, i) => (i === at ? { ...step, entry } : step)), at, more };
}

/**
 * The list one card back or on: past the last card the first again, unless the list goes on. Cards opening the same
 * page (the games of one pack) are passed over, as are apps that have no page any more (`gone`).
 */
export function stepBy(list: AppList, by: 1 | -1, gone: (entry: Entry) => boolean = () => false): AppList | undefined {
  const { steps, at, more } = list;
  for (let i = 1; i < steps.length; i++) {
    const to = more ? at + by * i : (at + by * i + steps.length * i) % steps.length;
    const step = steps[to];
    if (!step) return undefined;
    if (step.entry.id !== steps[at].entry.id && !gone(step.entry)) return { ...list, at: to };
  }
  return undefined;
}
