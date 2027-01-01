import { describe, expect, test } from "vitest";
import type { Entry } from "@quiverlauncher/api";
import { appSteps, listAt, stepBy, type AppList } from "./app-list";

const app = (id: string) => ({ id, projectName: id }) as Entry;
const list = (ids: string[], at: number, more?: boolean) => listAt(appSteps(ids.map(app)), at, app(ids[at]), more)!;
const to = (l: AppList | undefined) => l?.steps[l.at].name;

describe("the list an app's page was opened from", () => {
  test("goes through its cards in their order, and round at its ends", () => {
    expect(to(stepBy(list(["c", "a", "b"], 0), 1))).toBe("a");
    expect(to(stepBy(list(["c", "a", "b"], 2), 1))).toBe("c");
    expect(to(stepBy(list(["c", "a", "b"], 0), -1))).toBe("b");
  });

  test("stops at the ends of what has come of a longer list", () => {
    expect(stepBy(list(["a", "b"], 1, true), 1)).toBeUndefined();
    expect(stepBy(list(["a", "b"], 0, true), -1)).toBeUndefined();
    expect(to(stepBy(list(["a", "b"], 0, true), 1))).toBe("b");
  });

  test("keeps the card's own place when an app is on several", () => {
    // The games of one pack, each a card that opens the pack's page.
    const ids = ["pack", "a", "pack", "pack", "b"];
    expect(to(stepBy(list(ids, 2), 1))).toBe("b");
    expect(stepBy(list(ids, 2), -1)?.at).toBe(1);
    expect(stepBy(list(ids, 4), -1)?.at).toBe(3);
  });

  test("has nowhere to go from the only app, and passes over those gone", () => {
    expect(stepBy(list(["a"], 0), 1)).toBeUndefined();
    expect(stepBy(list(["a", "a"], 0), 1)).toBeUndefined();
    expect(to(stepBy(list(["a", "b", "c"], 0), 1, (e) => e.id === "b"))).toBe("c");
    expect(stepBy(list(["a", "b"], 0), 1, (e) => e.id === "b")).toBeUndefined();
  });

  test("keeps the port opened from a game's card, and its name on the card", () => {
    const opened = listAt([{ entry: app("port"), name: "Killzone" }, { entry: app("b"), name: "Killzone 2" }], 0, app("other port"))!;
    expect(opened.steps[0]).toEqual({ entry: app("other port"), name: "Killzone" });
    expect(listAt(opened.steps, -1, app("x"))).toBeUndefined();
  });
});
