// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Entry } from "@quiverlauncher/api";
import type { SavesInfo } from "./native";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const here = vi.hoisted(() => ({ os: "linux", info: {} as unknown }));
vi.mock("./store", () => ({
  useLauncher: () => ({
    installs: { a: { version: "1.0.0", folder: "a", executables: [] } },
    catalog: {},
    settings: {},
    cloudSavesFor: () => undefined,
    confirmSavePlaces: () => undefined,
    client: {},
    config: { os: here.os },
  }),
}));
vi.mock("./account", () => ({ useAccount: () => ({ user: null }) }));
vi.mock("./native", () => ({ native: { savesInfo: async () => here.info, savesWarning: async () => null } }));

import { SavesTab } from "./saves-tab";

let root: Root | undefined;
afterEach(() => act(() => root?.unmount()));

/** The Saves section's text, for what the launcher knows of the app's saves. */
async function shown(info: Partial<SavesInfo>, os = "linux") {
  Object.assign(here, { os, info: { places: [{ template: "app/saves", path: "/a/saves", exists: true }], from: "catalog", backups: [], keep: 10, ...info } });
  i18n.loadAndActivate({ locale: "en", messages: {} });
  const box = document.createElement("div");
  root = createRoot(box);
  await act(async () => root!.render(<I18nProvider i18n={i18n}><SavesTab entry={{ id: "a", name: "A", projectName: "A" } as Entry} /></I18nProvider>));
  return box.textContent;
}

describe("the Saves section", () => {
  it("says how many backups the app really keeps, as one that took over another listing's keeps more", async () => {
    expect(await shown({})).toContain("Keeps newest 10 on this computer.");
    expect(await shown({ keep: 23 })).toContain("Keeps newest 23 on this computer.");
    expect(await shown({ keep: 23 }, "android")).toContain("Keeps newest 23 on this device.");
  });

  it("doesn't say the player chose a folder that a move to another listing set", async () => {
    const text = await shown({ from: "you" });
    expect(text).toContain("Chosen for this app.");
    expect(text).not.toContain("You chose");
  });
});
