/**
 * Settings › Apps › App install folders: relocating a folder the player moved by hand (or whose drive letter changed),
 * both from a missing default folder (via Locate folder… or Change…) and from a dead "Kept here from before" row left
 * after an earlier Change… → Keep.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

const OLD = "/mnt/old/Quiver Launcher/Apps";
const NEW = "/mnt/new/Quiver Launcher/Apps";

after(stop);

async function openAppsSettings(page) {
  await page.locator(".topbar button[aria-label='Settings']").click();
  await page.locator('.settings-nav [data-section="apps"]').click();
  const sideItem = page.locator('.settings-side-item[data-key="Apps/App install folders"]');
  if (await sideItem.isVisible().catch(() => false)) await sideItem.hover();
  await page.locator(".apps-folders").waitFor();
}

test("Locate folder… on a missing default folder checks the picked folder, rejects an empty one, and remaps all apps on confirm", async () => {
  const s = await openApp({
    config: { appsDir: OLD },
    state: {
      appsFolderStates: {
        [OLD]: { exists: false, free: null },
        [NEW]: { exists: true, free: 500e9 },
      },
      pickFolder: ["/mnt/wrong", "/mnt/new/Quiver Launcher"],
      foundAppsInFolder: {
        "/mnt/wrong": { folder: "/mnt/wrong", apps: [] },
        // Simulates picking the parent folder and Rust descending into its Apps subfolder.
        "/mnt/new/Quiver Launcher": {
          folder: NEW,
          apps: [
            { id: "entry_test-port", dir: `${NEW}/test-port` },
            { id: "entry_tampered-port", dir: `${NEW}/TamperedV3` },
          ],
        },
      },
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() - 86400_000 },
      ],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] },
        "entry_tampered-port": { version: "1.0.0", folder: "tampered-port", dir: `${OLD}/TamperedV3`, inApps: true, executables: [] },
      },
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);
    const row = page.locator(".apps-folder-row").first();
    await row.getByText(/2 apps · Not found/).waitFor();

    // First pick: wrong folder with none of the apps → clear error, nothing changed.
    await row.getByRole("button", { name: "Locate folder…" }).click();
    await page.getByText(/None of those 2 apps were found in \/mnt\/wrong/).waitFor();

    // Second pick: parent folder containing Apps/ → confirms all 2 apps found in NEW.
    await row.getByRole("button", { name: "Locate folder…" }).click();
    const confirm = page.locator(".move-confirm");
    await confirm.getByText(`Found all 2 apps in ${NEW}.`).waitFor();
    await confirm.getByRole("button", { name: "Use this folder" }).click();

    await page.getByText(`Updated 2 apps to ${NEW}.`).waitFor();
    assert.equal(await page.locator(".apps-folder-row").count(), 1);
    assert.match(await page.locator(".apps-folder-row").first().innerText(), /2 apps/);
    const installs = await page.evaluate(() => window.__files.installs);
    assert.equal(installs["entry_test-port"].dir, undefined);
    assert.equal(installs["entry_tampered-port"].dir, `${NEW}/TamperedV3`);
    assert.equal(installs["entry_tampered-port"].inApps, true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Change… on a missing default folder detects existing apps in the picked folder instead of keeping dead paths", async () => {
  const s = await openApp({
    config: { appsDir: OLD },
    state: {
      appsFolderStates: {
        [OLD]: { exists: false, free: null },
        [NEW]: { exists: true, free: 500e9 },
      },
      pickFolder: NEW,
      foundAppsInFolder: {
        [NEW]: {
          folder: NEW,
          apps: [{ id: "entry_test-port", dir: `${NEW}/test-port` }],
        },
      },
      library: [{ id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 }],
      installs: { "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] } },
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);
    await page.locator(".apps-folder-row").first().getByRole("button", { name: "Change…" }).click();
    const confirm = page.locator(".move-confirm");
    await confirm.getByText(`Found your app in ${NEW}.`).waitFor();
    await confirm.getByRole("button", { name: "Use this folder" }).click();

    await page.getByText(`Updated 1 app to ${NEW}.`).waitFor();
    assert.equal(await page.locator(".apps-folder-row").count(), 1);
    const installs = await page.evaluate(() => window.__files.installs);
    assert.equal(installs["entry_test-port"].dir, undefined);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Locate folder… on a missing kept row (after an earlier Change… → Keep) merges its apps into the default folder", async () => {
  const s = await openApp({
    config: { appsDir: NEW },
    state: {
      appsFolderStates: {
        [NEW]: { exists: true, free: 500e9 },
        [OLD]: { exists: false, free: null },
      },
      pickFolder: NEW,
      foundAppsInFolder: {
        [NEW]: {
          folder: NEW,
          apps: [
            { id: "entry_test-port", dir: `${NEW}/test-port` },
            { id: "entry_tampered-port", dir: `${NEW}/TamperedV3` },
          ],
        },
      },
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() - 86400_000 },
      ],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "test-port", dir: `${OLD}/test-port`, inApps: true, executables: [] },
        "entry_tampered-port": { version: "1.0.0", folder: "tampered-port", dir: `${OLD}/TamperedV3`, inApps: true, executables: [] },
      },
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);
    assert.equal(await page.locator(".apps-folder-row").count(), 2);
    const deadRow = page.locator(".apps-folder-row").nth(1);
    await deadRow.getByText(/Kept here from before\. 2 apps · Not found/).waitFor();

    await deadRow.getByRole("button", { name: "Locate folder…" }).click();
    const confirm = page.locator(".move-confirm");
    await confirm.getByText(`Found all 2 apps in ${NEW}.`).waitFor();
    await confirm.getByRole("button", { name: "Use this folder" }).click();

    await page.getByText(`Updated 2 apps to ${NEW}.`).waitFor();
    assert.equal(await page.locator(".apps-folder-row").count(), 1);
    assert.match(await page.locator(".apps-folder-row").first().innerText(), /2 apps/);
    const installs = await page.evaluate(() => window.__files.installs);
    assert.equal(installs["entry_test-port"].dir, undefined);
    assert.equal(installs["entry_tampered-port"].dir, `${NEW}/TamperedV3`);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Locate folder… surfaces missing placed (!inApps) apps consolidated into the default folder even when the old folder still exists", async () => {
  const s = await openApp({
    config: { appsDir: NEW },
    state: {
      appsFolderStates: {
        [NEW]: { exists: true, free: 500e9 },
        // Old folder still exists on disk (empty after moving its subfolders by hand).
        [OLD]: { exists: true, free: 500e9 },
      },
      missingDirs: [OLD],
      pickFolder: "/mnt/new/Quiver Launcher",
      foundAppsInFolder: {
        "/mnt/new/Quiver Launcher": {
          folder: NEW,
          apps: [
            { id: "entry_tampered-port", dir: `${NEW}/TamperedV3` },
            { id: "entry_third-port", dir: `${NEW}/third-port` },
          ],
        },
      },
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_third-port", slug: "third-port", addedAt: Date.now() - 86400_000 },
      ],
      installs: {
        // Already in the 4.0 default folder.
        "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] },
        // Prior apps without `inApps: true` (e.g. portable v3 / custom folder consolidated by hand).
        "entry_tampered-port": { version: "1.0.0", folder: "tampered-port", dir: `${OLD}/TamperedV3`, executables: [] },
        "entry_third-port": { version: "1.0.0", folder: "third-port", dir: `${OLD}/third-port`, executables: [] },
      },
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);
    assert.equal(await page.locator(".apps-folder-row").count(), 2);
    const defaultRow = page.locator(".apps-folder-row").first();
    assert.match(await defaultRow.innerText(), /1 app/);

    const missingRow = page.locator(".apps-folder-row").nth(1);
    await missingRow.getByText(/Kept here from before\. 2 apps · Not found in this folder/).waitFor();
    assert.equal(await missingRow.getByRole("button", { name: "Move into default" }).count(), 0);

    await missingRow.getByRole("button", { name: "Locate folder…" }).click();
    const confirm = page.locator(".move-confirm");
    await confirm.getByText(`Found all 2 apps in ${NEW}.`).waitFor();
    await confirm.getByText("Update their locations to this folder? No files will be moved.").waitFor();
    await confirm.getByRole("button", { name: "Use this folder" }).click();

    await page.getByText(`Updated 2 apps to ${NEW}.`).waitFor();
    assert.equal(await page.locator(".apps-folder-row").count(), 1);
    assert.match(await page.locator(".apps-folder-row").first().innerText(), /3 apps/);
    const installs = await page.evaluate(() => window.__files.installs);
    assert.equal(installs["entry_third-port"].dir, undefined);
    assert.equal(installs["entry_tampered-port"].dir, `${NEW}/TamperedV3`);
    assert.equal(installs["entry_tampered-port"].inApps, true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Locate folder… on a default folder with only some apps missing keeps the default folder and updates only the missing ones", async () => {
  const OTHER = "/mnt/other/Apps";
  const s = await openApp({
    config: { appsDir: NEW },
    state: {
      appsFolderStates: {
        [NEW]: { exists: true, free: 500e9 },
        [OTHER]: { exists: true, free: 500e9 },
      },
      missingDirs: [`${NEW}/TamperedV3`],
      pickFolder: OTHER,
      foundAppsInFolder: {
        [OTHER]: {
          folder: OTHER,
          apps: [{ id: "entry_tampered-port", dir: `${OTHER}/TamperedV3` }],
        },
      },
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() - 86400_000 },
      ],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] },
        "entry_tampered-port": { version: "1.0.0", folder: "tampered-port", dir: `${NEW}/TamperedV3`, inApps: true, executables: [] },
      },
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);
    const defaultRow = page.locator(".apps-folder-row").first();
    await defaultRow.getByText(/2 apps · 1 not found in this folder/).waitFor();

    await defaultRow.getByRole("button", { name: "Locate folder…" }).click();
    const confirm = page.locator(".move-confirm");
    await confirm.getByText(`Found your app in ${OTHER}.`).waitFor();
    await confirm.getByText("Update their locations to this folder? No files will be moved.").waitFor();
    await confirm.getByRole("button", { name: "Use this folder" }).click();

    await page.getByText(`Updated 1 app to ${OTHER}.`).waitFor();
    assert.equal(await page.locator(".apps-folder-row").count(), 2);
    assert.match(await page.locator(".apps-folder-row").first().innerText(), /1 app/);
    const installs = await page.evaluate(() => window.__files.installs);
    assert.equal(installs["entry_test-port"].dir, undefined);
    assert.equal(installs["entry_tampered-port"].dir, `${OTHER}/TamperedV3`);
    assert.equal(installs["entry_tampered-port"].inApps, true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Locate existing install… into the default apps folder counts the app in Settings › Apps", async () => {
  const s = await openApp({
    config: { appsDir: NEW },
    state: {
      appsFolderStates: { [NEW]: { exists: true, free: 500e9 } },
      pickFolder: `${NEW}/TamperedV3`,
      existingInstalls: {
        [`${NEW}/TamperedV3`]: { version: "1.0.0", program: null },
      },
      library: [{ id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() - 86400_000 }],
      installs: {},
    },
  });
  const { page } = s;
  try {
    await page.locator('article[data-slug="tampered-port"]').first().click({ button: "right" });
    await page.locator('[role="menu"] [role="menuitem"]', { hasText: "Manage" }).first().click();
    await page.locator('.game-submenu [role="menuitem"]', { hasText: "Locate existing install…" }).click();

    await openAppsSettings(page);
    assert.equal(await page.locator(".apps-folder-row").count(), 1);
    assert.match(await page.locator(".apps-folder-row").first().innerText(), /1 app/);
    const installs = await page.evaluate(() => window.__files.installs);
    assert.equal(installs["entry_tampered-port"].dir, `${NEW}/TamperedV3`);
    assert.equal(installs["entry_tampered-port"].inApps, true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Auto-detected missing apps already sitting in the default folder can be reconnected in one click across multiple old folders", async () => {
  const OLD_A = "/mnt/old-a/Apps";
  const OLD_B = "/mnt/old-b/Apps";
  const s = await openApp({
    config: { appsDir: NEW },
    state: {
      appsFolderStates: {
        [NEW]: { exists: true, free: 500e9 },
        [OLD_A]: { exists: true, free: 500e9 },
        [OLD_B]: { exists: false, free: null },
      },
      missingDirs: [OLD_A, OLD_B],
      foundAppsInFolder: {
        [NEW]: {
          folder: NEW,
          apps: [
            { id: "entry_tampered-port", dir: `${NEW}/TamperedV3` },
            { id: "entry_third-port", dir: `${NEW}/third-port` },
          ],
        },
      },
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_third-port", slug: "third-port", addedAt: Date.now() - 86400_000 },
      ],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] },
        "entry_tampered-port": { version: "1.0.0", folder: "tampered-port", dir: `${OLD_A}/TamperedV3`, executables: [] },
        "entry_third-port": { version: "1.0.0", folder: "third-port", dir: `${OLD_B}/third-port`, executables: [] },
      },
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);
    assert.equal(await page.locator(".apps-folder-row").count(), 3);
    const panel = page.locator(".move-confirm");
    await panel.getByText("Discovered 2 apps in your default apps folder").waitFor();
    await panel.getByRole("button", { name: "Update 2 apps" }).click();

    await page.getByText(`Updated 2 apps to ${NEW}.`).waitFor();
    assert.equal(await page.locator(".apps-folder-row").count(), 1);
    assert.match(await page.locator(".apps-folder-row").first().innerText(), /3 apps/);
    const installs = await page.evaluate(() => window.__files.installs);
    assert.equal(installs["entry_third-port"].dir, undefined);
    assert.equal(installs["entry_tampered-port"].dir, `${NEW}/TamperedV3`);
    assert.equal(installs["entry_tampered-port"].inApps, true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
