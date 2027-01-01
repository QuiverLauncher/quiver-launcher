import { describe, expect, test } from "vitest";
import type { Entry } from "@quiverlauncher/api";
import { appSteps, listAt, stepBy, type AppList, type StepApp } from "./app-list";

const app = (id: string) => ({ id, projectName: id }) as Entry;
const list = (ids: string[], at: number, more?: boolean) => listAt({ steps: appSteps(ids.map(app)), more }, at, app(ids[at]))!;
const to = (l: AppList, by: 1 | -1, hidden: string[] = []) => stepBy(l, by, (a: StepApp) => hidden.includes(a.id))?.app.id;

describe("the list an app's page was opened from", () => {
  test("goes through its cards in their order, and round at its ends", () => {
    expect(to(list(["c", "a", "b"], 0), 1)).toBe("a");
    expect(to(list(["c", "a", "b"], 2), 1)).toBe("c");
    expect(to(list(["c", "a", "b"], 0), -1)).toBe("b");
  });

  test("stops at the ends of what has come of a longer list", () => {
    expect(to(list(["a", "b"], 1, true), 1)).toBeUndefined();
    expect(to(list(["a", "b"], 0, true), -1)).toBeUndefined();
    expect(to(list(["a", "b"], 0, true), 1)).toBe("b");
  });

  test("keeps the card's own place when an app is on several", () => {
    // The games of one pack, each a card that opens the pack's page.
    const ids = ["pack", "a", "pack", "pack", "b"];
    expect(to(list(ids, 2), 1)).toBe("b");
    expect(stepBy(list(ids, 2), -1)?.at).toBe(1);
    expect(stepBy(list(ids, 4), -1)?.at).toBe(3);
  });

  test("has nowhere to go from the only app, and passes over those gone or hidden", () => {
    expect(to(list(["a"], 0), 1)).toBeUndefined();
    expect(to(list(["a", "a"], 0), 1)).toBeUndefined();
    expect(to(list(["a", "b", "c"], 0), 1, ["b"])).toBe("c");
    expect(to(list(["a", "b"], 0), 1, ["b"])).toBeUndefined();
    // The page's own app hidden: it keeps its place.
    expect(to(list(["a", "b", "c"], 1), 1, ["b"])).toBe("c");
    expect(to(list(["a", "b", "c"], 1), -1, ["b"])).toBe("a");
  });

  test("goes to the app opened from a game's card, or to its other one once that is hidden", () => {
    const steps = [{ name: "Killzone", apps: [app("usual"), app("other")] }, { name: "Killzone 2", apps: [app("b")] }];
    const opened = listAt({ steps }, 0, app("other"))!;
    const next = listAt(opened, 1, app("b"))!;
    expect(stepBy(next, -1)).toMatchObject({ at: 0, name: "Killzone", app: { id: "other" } });
    expect(to(next, -1, ["other"])).toBe("usual");
    expect(to(next, -1, ["other", "usual"])).toBeUndefined();
    expect(listAt({ steps }, -1, app("x"))).toBeUndefined();
  });
});
