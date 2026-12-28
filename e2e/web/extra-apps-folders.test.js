/**
 * Settings › Apps › App install folders: adding secondary apps folders across drives, installing/moving apps into
 * them, swapping default without losing empty saved folders, adopting existing ad-hoc installs, and removing empty
 * saved folders.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

const DEFAULT = "/home/player/Games/Quiver";
const SECOND = "/mnt/drive-d/QuiverGames";

after(stop);

async function openAppsSettings(page) {
  await page.locator(".topbar button[aria-label='Settings']").click();
  await page.locator('.settings-nav [data-section="apps"]').click();
  const sideItem = page.locator('.settings-side-item[data-key="Apps/App install folders"]');
  if (await sideItem.isVisible().catch(() => false)) await sideItem.hover();
  await page.locator(".apps-folders").waitFor();
}

test("Add folder… saves a secondary folder, offers it in Install to…, marks new installs inApps, and allows swapping/removing empty folders", async () => {
  const s = await openApp({
    config: { appsDir: DEFAULT },
    state: {
      appsFolderStates: {
        [DEFAULT]: { exists: true, free: 120e9 },
        [SECOND]: { exists: true, free: 450e9 },
      },
      // First pick: default itself (refused); second: inside an app's own folder (refused); third: valid secondary; fourth: duplicate (refused).
      pickFolder: [DEFAULT, `${DEFAULT}/test-port`, SECOND, SECOND],
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 },
        { id: "entry_tampered-port", slug: "tampered-port", addedAt: Date.now() - 86400_000 },
      ],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] },
      },
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);
    const addBtn = page.getByRole("button", { name: "Add folder…" });

    // Refuses the default folder and an installed app's own folder.
    await addBtn.click();
    await page.getByText("That folder is already your default apps folder.").waitFor();
    await addBtn.click();
    await page.getByText(/Choose a folder outside test-port/).waitFor();
    assert.equal(await page.locator(".apps-folder-row").count(), 1);

    // Adds the secondary folder cleanly and shows 0 apps + free space + Make default + Remove (no Move into default).
    await addBtn.click();
    await page.getByText(`Added ${SECOND}.`).waitFor();
    assert.equal(await page.locator(".apps-folder-row").count(), 2);
    const addedRow = page.locator(".apps-folder-row", { hasText: SECOND });
    await addedRow.getByText(/Additional apps folder\. 0 apps/).waitFor();
    assert.equal(await addedRow.getByRole("button", { name: "Move into default" }).count(), 0);
    assert.equal(await addedRow.getByRole("button", { name: "Make default" }).count(), 1);
    assert.equal(await addedRow.getByRole("button", { name: `Remove ${SECOND} from list` }).count(), 1);
    assert.deepEqual(await page.evaluate(() => window.__files.settings.extraAppsFolders), [SECOND]);

    // Refuses adding the same secondary folder twice.
    await addBtn.click();
    await page.getByText("That folder is already in your list.").waitFor();

    // Open Manage › Install to… from library: the newly added folder is listed as a radio option and installs as inApps.
    await page.keyboard.press("Escape");
    await page.locator('article[data-slug="tampered-port"]').click({ button: "right" });
    await page.locator('[role="menu"] [role="menuitem"]', { hasText: /^Manage$/ }).hover();
    await page.locator('[role="menu"] [role="menuitem"]', { hasText: /Install to…/ }).first().click();
    const dialog = page.locator(".place-app");
    await dialog.waitFor();
    const choice = dialog.getByRole("radio", { name: SECOND });
    await choice.waitFor();
    await choice.check();
    await dialog.getByRole("button", { name: "Install" }).click();
    await s.until(() => page.evaluate(() => window.__calls.some((c) => c.cmd === "install")));
    const req = await page.evaluate(() => window.__calls.find((c) => c.cmd === "install").args.request);
    assert.equal(req.into, SECOND);
    await page.evaluate(
      (dir) => window.__installs.get("entry_tampered-port").resolve({ dir, version: "1.0.0" }),
      `${SECOND}/tampered-port`,
    );
    await s.until(() => page.evaluate(() => window.__files.installs["entry_tampered-port"]?.inApps === true));

    // Back in Settings: the secondary folder now lists 1 app, shows Move into default, and hides Remove.
    await openAppsSettings(page);
    await addedRow.getByText(/Additional apps folder\. 1 app/).waitFor();
    assert.equal(await addedRow.getByRole("button", { name: "Move into default" }).count(), 1);
    assert.equal(await addedRow.getByRole("button", { name: `Remove ${SECOND} from list` }).count(), 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Make default on a saved folder keeps an empty old default in the list, and Remove drops an empty saved folder", async () => {
  const s = await openApp({
    config: { appsDir: DEFAULT },
    state: {
      settings: { extraAppsFolders: [SECOND] },
      appsFolderStates: {
        [DEFAULT]: { exists: true, free: 120e9 },
        [SECOND]: { exists: true, free: 450e9 },
      },
      library: [],
      installs: {},
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);
    assert.equal(await page.locator(".apps-folder-row").count(), 2);

    // Promote SECOND to default while DEFAULT has 0 apps: DEFAULT stays saved as a secondary folder.
    const secondRow = page.locator(".apps-folder-row", { hasText: SECOND });
    await secondRow.getByRole("button", { name: "Make default" }).click();
    await page.getByText(`New apps install in ${SECOND}.`).waitFor();
    assert.equal(await page.locator(".apps-folder-row").count(), 2);
    const oldDefaultRow = page.locator(".apps-folder-row", { hasText: DEFAULT });
    await oldDefaultRow.getByText(/Additional apps folder\. 0 apps/).waitFor();
    assert.deepEqual(await page.evaluate(() => window.__files.settings.extraAppsFolders), [DEFAULT]);

    // Remove the empty secondary folder without deleting anything on disk.
    await oldDefaultRow.getByRole("button", { name: `Remove ${DEFAULT} from list` }).click();
    await page.getByText(`Removed ${DEFAULT} from your list. Nothing on disk was deleted.`).waitFor();
    assert.equal(await page.locator(".apps-folder-row").count(), 1);
    assert.equal(await page.evaluate(() => window.__files.settings.extraAppsFolders), undefined);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Add folder… adopts existing ad-hoc installs inside it, and disconnected empty saved folders can still be removed", async () => {
  const OFFLINE = "/mnt/usb-drive/Quiver";
  const s = await openApp({
    config: { appsDir: DEFAULT },
    state: {
      settings: { extraAppsFolders: [OFFLINE] },
      appsFolderStates: {
        [DEFAULT]: { exists: true, free: 120e9 },
        [SECOND]: { exists: true, free: 450e9 },
        [OFFLINE]: { exists: false, free: null },
      },
      pickFolder: [SECOND],
      library: [{ id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 }],
      installs: {
        // Ad-hoc install without inApps, sitting directly inside SECOND.
        "entry_test-port": { version: "1.0.0", folder: "test-port", dir: `${SECOND}/test-port`, executables: [] },
      },
    },
  });
  const { page } = s;
  try {
    await openAppsSettings(page);

    // Offline empty saved folder shows Folder not found AND still lets the player Remove it.
    const offlineRow = page.locator(".apps-folder-row", { hasText: OFFLINE });
    await offlineRow.getByText(/0 apps · Folder not found/).waitFor();
    await offlineRow.getByRole("button", { name: `Remove ${OFFLINE} from list` }).click();
    await page.getByText(`Removed ${OFFLINE} from your list. Nothing on disk was deleted.`).waitFor();
    assert.equal(await page.locator(".apps-folder-row", { hasText: OFFLINE }).count(), 0);

    // Adding SECOND adopts the existing ad-hoc install inside it.
    await page.getByRole("button", { name: "Add folder…" }).click();
    await page.getByText(`Added ${SECOND} with 1 installed app already there.`).waitFor();
    const secondRow = page.locator(".apps-folder-row", { hasText: SECOND });
    await secondRow.getByText(/Additional apps folder\. 1 app/).waitFor();
    assert.equal(await page.evaluate(() => window.__files.installs["entry_test-port"]?.inApps), true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Big TV mode exposes Add folder… in Settings › Apps and Move to… in the game Options drawer", async () => {
  const s = await openApp({
    config: { appsDir: DEFAULT },
    state: {
      settings: { tvMode: "on", tv: { style: "big" } },
      appsFolderStates: {
        [DEFAULT]: { exists: true, free: 120e9 },
        [SECOND]: { exists: true, free: 450e9 },
      },
      pickFolder: [SECOND],
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 },
      ],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] },
      },
    },
    ready: ".tv-tab.selected",
  });
  const { page } = s;
  try {
    // Open Big TV Settings → Apps → Add folder…
    await page.locator('.tv-root button[aria-label="Settings"]').click();
    await page.locator('[data-settings-tab="apps"]').click();
    await page.locator(".apps-folders").waitFor();
    await page.getByRole("button", { name: "Add folder…" }).click();
    await page.getByText(`Added ${SECOND}.`).waitFor();
    assert.deepEqual(await page.evaluate(() => window.__files.settings.extraAppsFolders), [SECOND]);

    // Close Big TV Settings, open the installed game's Details → Options → Move to… and verify SECOND is offered.
    await page.keyboard.press("Escape");
    await page.locator(".tv-settings").waitFor({ state: "detached" });
    await page.locator(".tv-tile.focused").waitFor();
    await s.tap("North");
    await page.locator(".tv-details").waitFor();
    await page.locator(".tv-details-actions button", { hasText: "Options" }).click();
    await page.getByText("Move to…", { exact: true }).click();
    const dialog = page.locator(".place-app");
    await dialog.waitFor();
    const choice = dialog.getByRole("radio", { name: SECOND });
    await choice.waitFor();
    await choice.check();
    await dialog.getByRole("button", { name: "Move" }).click();
    await s.until(() => page.evaluate(() => window.__calls.some((c) => c.cmd === "move_app" && c.args.to === "/mnt/drive-d/QuiverGames")));
    assert.equal(await page.evaluate(() => window.__files.installs["entry_test-port"]?.inApps), true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
