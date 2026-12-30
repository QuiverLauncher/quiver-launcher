import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(stop);

async function updates(page) {
  await page.locator(".topbar button[aria-label='Settings']").click();
  await page.locator('.settings-nav [data-section="updates"]').click();
  const toggle = page.getByRole("checkbox", { name: "Automatically check for Quiver updates" });
  await page.locator('section[aria-label="Quiver updates"]').waitFor();
  if (!(await toggle.isVisible())) await page.getByText("Quiver updates", { exact: true }).first().click();
  await toggle.waitFor();
  return toggle;
}

test("Quiver checks by default, forgets automatic offers when disabled and still checks on request after restart", async () => {
  const launcherUpdate = { version: "9.0.0", notes: "Update notes", url: "https://example.org/release" };
  const first = await openApp({ state: { launcherUpdate } });
  let settings;
  try {
    const { page } = first;
    await page.getByRole("status", { name: "Launcher update" }).waitFor();
    const toggle = await updates(page);
    assert.ok(await toggle.isChecked());
    await toggle.click();
    await page.waitForFunction(() => window.__files.settings.autoLauncherUpdates === false);
    await page.getByText(/9\.0\.0 is ready to install/).waitFor({ state: "hidden" });
    settings = await page.evaluate(() => window.__files.settings);
  } finally {
    await first.close();
  }

  const second = await openApp({ state: { settings, launcherUpdate } });
  try {
    const { page } = second;
    const toggle = await updates(page);
    assert.equal(await toggle.isChecked(), false);
    await page.waitForTimeout(1000);
    const checks = () => page.evaluate(() => window.__calls.filter(({ cmd }) => cmd === "check_update").length);
    assert.equal(await checks(), 0);
    await page.getByRole("button", { name: "Check for updates", exact: true }).click();
    await page.getByText(/9\.0\.0 is ready to install/).waitFor();
    assert.equal(await checks(), 1);
    assert.equal(await toggle.isChecked(), false);
  } finally {
    await second.close();
  }
});

test("a late automatic response cannot replace a manual result", async () => {
  const session = await openApp({ state: { settings: { autoLauncherUpdates: false } } });
  const { page } = session;
  try {
    const toggle = await updates(page);
    await page.evaluate(() => {
      window.__files.launcherUpdate = new Promise((resolve) => {
        window.finishAutomatic = resolve;
      });
    });
    await toggle.click();
    await page.waitForFunction(() => window.__calls.some(({ cmd }) => cmd === "check_update"));
    await toggle.click();
    await page.evaluate(() => {
      window.__files.launcherUpdate = null;
    });
    await page.getByRole("button", { name: "Check for updates", exact: true }).click();
    const result = page.getByText("You have the newest version.");
    await result.waitFor();
    await page.evaluate(() => window.finishAutomatic({ version: "9.0.0", notes: "Late response" }));
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.ok(await result.isVisible());
  } finally {
    await session.close();
  }
});
