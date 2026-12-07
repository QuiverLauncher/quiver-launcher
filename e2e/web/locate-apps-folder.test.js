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
