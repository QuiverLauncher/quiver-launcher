/**
 * Loose installs ("Installed, not in your library") and shared-folder twin guards:
 * 1. A not-in-library install whose folder is already owned by an installed library app is pruned on load.
 * 2. Legitimate loose installs appear only on the All tab (not inside playlists or searches).
 * 3. Loose installs can be forgotten safely without deleting files — via right-click → Manage → Forget install
 *    and via Uninstall → Keep files on the app's page.
 * 4. Uninstalling or removing one of two library entries sharing a folder keeps the shared folder on disk
 *    and explains that in the confirmation dialog.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(() => stop());

const catalogStub = (id, slug, projectName) => ({
  id,
  slug,
  projectName,
  games: [],
  tags: [],
  consoles: [],
  supportedOS: ["linux"],
  launcher: { folderName: projectName, filesToAdd: [] },
});

const baseInstall = { version: "1.0.0", executables: ["game.sh"] };

test("stale loose install sharing a folder with a library app is automatically pruned on load", async () => {
  const staleId = "github:old-owner/TestPort";
  const s = await openApp({
    state: {
      library: [{ id: "entry_test-port", slug: "test-port", addedAt: 2 }],
      installs: {
        "entry_test-port": { ...baseInstall, folder: "TestPort" },
        [staleId]: { ...baseInstall, folder: "TestPort" },
      },
      catalog: {
        [staleId]: catalogStub(staleId, "old-test-port", "OldTestPort"),
      },
    },
  });
  const { page } = s;
  try {
    await page.locator("article[data-slug='test-port']").waitFor();
    assert.equal(await page.locator("section.loose").count(), 0);
    assert.equal(await page.locator("article[data-slug='old-test-port']").count(), 0);
    // The real library app remains installed.
    assert.equal(await page.locator("article[data-slug='test-port']").getAttribute("data-installed"), "true");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Installed, not in your library shows on All, hides in playlists and search, and can be forgotten from its menu without deleting files", async () => {
  const looseId = "github:someone/LooseGame";
  const s = await openApp({
    state: {
      library: [{ id: "entry_test-port", slug: "test-port", addedAt: 2 }],
      collections: [{ key: "ps2", name: "PS2", tags: [], consoles: [], apps: ["entry_test-port"], order: 0 }],
      installs: {
        "entry_test-port": { ...baseInstall, folder: "TestPort" },
        [looseId]: { ...baseInstall, folder: "LooseGame" },
      },
      catalog: {
        [looseId]: catalogStub(looseId, "loose-game", "LooseGame"),
      },
    },
  });
  const { page } = s;
  try {
    await page.locator("article[data-slug='test-port']").waitFor();
    await page.locator("section.loose article[data-slug='loose-game']").waitFor();

    // Switching to a playlist hides the "Installed, not in your library" section.
    await page.getByRole("button", { name: "PS2" }).click();
    await page.locator("section.loose").waitFor({ state: "detached" });

    // Back to All brings it back; searching hides it.
    await page.getByRole("button", { name: "All" }).first().click();
    await page.locator("section.loose article[data-slug='loose-game']").waitFor();
    const search = page.getByPlaceholder("Search your library");
    await search.fill("Test");
    await page.locator("section.loose").waitFor({ state: "detached" });
    await search.fill("");
    await page.locator("section.loose article[data-slug='loose-game']").waitFor();

    // Right-click the loose card → Manage → Forget install removes it without calling native uninstall.
    await page.locator("section.loose article[data-slug='loose-game']").click({ button: "right" });
    await page.locator('.game-menu [role="menuitem"]', { hasText: "Manage" }).click();
    await page.locator('.game-submenu [role="menuitem"]', { hasText: "Forget install" }).click();
    await page.locator("section.loose").waitFor({ state: "detached" });

    const uninstalled = await page.evaluate(() => window.__calls.filter((c) => c.cmd === "uninstall"));
    assert.deepEqual(uninstalled, []);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("loose install Uninstall dialog offers Keep files and leaves disk files untouched", async () => {
  const looseId = "github:someone/LooseGame";
  const s = await openApp({
    state: {
      library: [{ id: "entry_test-port", slug: "test-port", addedAt: 2 }],
      installs: {
        "entry_test-port": { ...baseInstall, folder: "TestPort" },
        [looseId]: { ...baseInstall, folder: "LooseGame" },
      },
      catalog: {
        [looseId]: catalogStub(looseId, "loose-game", "LooseGame"),
      },
    },
  });
  const { page } = s;
  try {
    await page.locator("section.loose article[data-slug='loose-game']").waitFor();
    await page.locator("section.loose article[data-slug='loose-game']").click({ button: "right" });
    await page.locator('.game-menu [role="menuitem"]', { hasText: "Manage" }).click();
    await page.locator('.game-submenu [role="menuitem"]', { hasText: "Uninstall" }).click();

    const dialog = page.locator(".uninstall-prompt");
    await dialog.waitFor();
    await dialog.getByRole("button", { name: /Keep files/ }).click();
    await page.locator("section.loose").waitFor({ state: "detached" });

    const uninstalled = await page.evaluate(() => window.__calls.filter((c) => c.cmd === "uninstall"));
    assert.deepEqual(uninstalled, []);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("uninstalling or removing one of two library entries sharing a folder does not delete the shared folder", async () => {
  const sharedDir = "/home/player/Games/Quiver/SharedPort";
  const s = await openApp({
    state: {
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: 2 },
        { id: "entry_test-remake", slug: "test-remake", addedAt: 1 },
      ],
      installs: {
        "entry_test-port": { ...baseInstall, folder: "SharedPort", dir: sharedDir, inApps: true },
        "entry_test-remake": { ...baseInstall, folder: "SharedPortOld", dir: sharedDir, inApps: true },
      },
    },
  });
  const { page } = s;
  try {
    await page.locator("article[data-slug='test-port']").waitFor();
    await page.locator("article[data-slug='test-remake']").waitFor();

    // Right-click Test Remake → Manage → Remove from library…
    await page.locator("article[data-slug='test-remake']").click({ button: "right" });
    await page.locator('.game-menu [role="menuitem"]', { hasText: "Manage" }).click();
    await page.locator('.game-submenu [role="menuitem"]', { hasText: "Remove from library…" }).click();

    const dialog = page.locator(".uninstall-prompt");
    await dialog.waitFor();
    assert.match(await dialog.innerText(), /uses this same folder, so its files will stay on disk/i);
    await dialog.getByRole("button", { name: "Remove" }).click();

    await page.locator("article[data-slug='test-remake']").waitFor({ state: "detached" });
    // Test Port stays installed and native uninstall was never called.
    assert.equal(await page.locator("article[data-slug='test-port']").getAttribute("data-installed"), "true");
    const uninstalled = await page.evaluate(() => window.__calls.filter((c) => c.cmd === "uninstall"));
    assert.deepEqual(uninstalled, []);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
