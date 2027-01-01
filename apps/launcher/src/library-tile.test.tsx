// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import { afterEach, expect, it, vi } from "vitest";
import type { CatalogEntry, Install } from "./store";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const here = vi.hoisted(() => ({ launcher: {} as Record<string, unknown> }));
vi.mock("./store", async (original) => ({
  ...(await original<typeof import("./store")>()),
  useLauncher: () => here.launcher,
  useLauncherNow: () => () => here.launcher,
}));

import { GameTile, LibraryTile } from "./library-tile";

const entry = { id: "a", slug: "a", name: "A", projectName: "A", description: "", games: [], consoles: [], tags: [], launcher: { folderName: "a", filesToAdd: [] }, projectType: "port", supportedOS: ["linux"], recommended: 0, reviewCount: 0, reportIssues: 0, reportBroken: 0 } as unknown as CatalogEntry;

let root: Root | undefined;
const close = () => act(() => root?.unmount());
afterEach(close);

/** The version under the name on an app's card, and on the card of a game with that one port. */
async function versions(install: Partial<Install>) {
  close();
  here.launcher = { config: { os: "linux" }, installs: { a: { folder: "a", executables: [], ...install } }, jobs: {}, catalog: { a: entry }, consoleNames: {}, inCatalog: new Set(["a"]), settings: {}, library: [], collections: [] };
  i18n.loadAndActivate({ locale: "en", messages: {} });
  const box = document.createElement("div");
  root = createRoot(box);
  const look = { image: "box", size: "m", names: true, details: ["version"], marks: true, onOpen: () => {} } as unknown as Omit<Parameters<typeof LibraryTile>[0], "entry">;
  const stack = { game: { id: "g", slug: "g", title: "G" }, ports: [entry] } as unknown as Parameters<typeof GameTile>[0]["stack"];
  await act(async () =>
    root!.render(
      <I18nProvider i18n={i18n}>
        <LibraryTile {...look} entry={entry} inLibrary />
        <GameTile {...look} stack={stack} inLibrary={() => true} />
      </I18nProvider>,
    ),
  );
  return [...box.querySelectorAll(".tile-version")].map((line) => line.textContent);
}

it("names a dated 0.0.0 under the name on a card, and not one Quiver doesn't know", async () => {
  expect(await versions({ version: "0.0.0" })).toEqual(["Installed, version unknown", "Installed, version unknown"]);
  expect(await versions({ version: "0.0.0", releasedAt: 20 })).toEqual(["Installed v0.0.0", "Installed v0.0.0"]);
});
