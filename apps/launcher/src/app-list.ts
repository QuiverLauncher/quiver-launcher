/**
 * The list an app's page was opened from, for its Previous and Next arrows: the cards as they were on the screen, in
 * their order, and the one pressed. The list makes it as the card is pressed (library.tsx, discover.tsx, App.tsx's
 * Browse), so the arrows have no order of their own to differ from it.
 */
import type { Entry } from "@quiverlauncher/api";

/** An app a card opens: itself, or how to ask for it where the card knows only which it is (Discover's games). */
export type StepApp = Entry | { id: string; load: () => Promise<Entry | undefined> };
/** A card: its large name, and its apps, the one whose page it opens first. */
export type AppStep = { name: string; apps: readonly StepApp[] };
/**
 * `at`: the card the page was opened from, by its place, as an app can be on several. `more`: the list goes on past the
 * cards that have come (Discover's pages). `hides`: which hidden apps the list leaves out, the library's or Discover's;
 * unset where it shows them (the Hidden tab, Show hidden).
 */
export type AppList = { steps: readonly AppStep[]; at: number; more?: boolean; hides?: "library" | "discover" };

/** Discover's cards as steps, each named by its app. */
export const appSteps = (entries: readonly Entry[]): AppStep[] => entries.map((entry) => ({ name: entry.projectName, apps: [entry] }));

/** The list with the page of `entry` open from its card at `at`, which goes first among the card's apps. */
export function listAt(list: Omit<AppList, "at">, at: number, entry: Entry): AppList | undefined {
  const steps = list.steps.map((step, i) => (i === at ? { ...step, apps: [entry, ...step.apps.filter((app) => app.id !== entry.id)] } : step));
  return steps[at] && { ...list, steps, at };
}

/** A card the arrows go to: its place, its name and the app it opens. */
export type Step = { at: number; name: string; app: StepApp };

/**
 * The card before or after: past the last card the first again, unless the list goes on. Cards opening the same page
 * (the games of one pack) are passed over, as are apps with no page any more or since hidden from the list (`gone`).
 */
export function stepBy({ steps, at, more }: AppList, by: 1 | -1, gone: (app: StepApp) => boolean = () => false): Step | undefined {
  for (let i = 1; i < steps.length; i++) {
    const to = more ? at + by * i : (at + by * i + steps.length * i) % steps.length;
    const step = steps[to];
    if (!step) return undefined;
    const app = step.apps.find((a) => !gone(a));
    if (app && app.id !== steps[at].apps[0].id) return { at: to, name: step.name, app };
  }
  return undefined;
}
