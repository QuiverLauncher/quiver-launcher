/**
 * A port's own setup step, put aside while it runs (port-prepare.tsx): the launcher stays usable, a strip in the corner
 * shows how far it has got and opens it again, Play on the same app brings it back rather than runs it twice, and the
 * game starts once it's done. A failure while it's aside is shown.
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";
import { installed } from "./controller.js";

after(stop);

/** Play on Test Port, whose setup step runs until the test ends it (`window.__prepare.resolve`/`reject`). */
async function playWithSetup(own) {
  await own.page.evaluate(() => {
    const { invoke } = window.__TAURI_INTERNALS__;
    window.__prepares = 0;
    window.__launches = 0;
    window.__TAURI_INTERNALS__.invoke = (cmd, args) => {
      if (cmd === "port_prepare_needed") return Promise.resolve({ label: "Import and compile your game" });
      if (cmd === "port_prepare") return (window.__prepares++, new Promise((resolve, reject) => (window.__prepare = { resolve, reject })));
      if (cmd === "port_prepare_stop") return Promise.resolve();
      if (cmd === "launch") return (window.__launches++, Promise.resolve());
      return invoke(cmd, args);
    };
  });
  await own.page.locator('article[data-slug="test-port"]').first().hover();
  await own.page.locator('article[data-slug="test-port"] .card-open').first().click();
  await own.page.getByRole("button", { name: "Play", exact: true }).first().click();
  await own.page.getByRole("dialog", { name: "Setting up Test Port" }).waitFor();
}

test("the setup step can be put aside, and the launcher used meanwhile", async () => {
  const own = await openApp({ state: installed });
  try {
    await playWithSetup(own);
    await own.emit("port-prepare-progress", { id: "entry_test-port", fraction: 0.57, text: "Reading the game code from a very long path or description that should wrap instead of stretching the dialog wide..." });
    await own.page.getByRole("dialog").getByText("57%").waitFor();
    const runningWidth = await own.page.getByRole("dialog").evaluate((el) => Math.round(el.getBoundingClientRect().width));
    assert.ok(runningWidth <= 490, `expected running setup dialog width <= 490px, got ${runningWidth}px`);
    await own.page.getByRole("button", { name: "Keep using Quiver" }).click();
    assert.equal(await own.page.getByRole("dialog").count(), 0, "no dialog in the way");
    const aside = own.page.locator(".port-prepare-aside");
    await aside.waitFor();
    assert.match(await aside.innerText(), /Setting up Test Port[\s\S]*57%/);
    // Progress goes on in the corner.
    await own.emit("port-prepare-progress", { id: "entry_test-port", fraction: 0.8, text: "Compiling..." });
    await aside.getByText("80%").waitFor();
    // The rest of the launcher works: Settings opens.
    await own.page.locator('.topbar button[aria-label="Settings"], .topbar a[aria-label="Settings"]').first().click();
    await own.page.locator(".settings-side").first().waitFor();
    // The strip opens it again, and Escape puts it aside again.
    await aside.click();
    await own.page.getByRole("dialog", { name: "Setting up Test Port" }).getByText("80%").waitFor();
    await own.page.keyboard.press("Escape");
    await aside.waitFor();
    // Play on the same app brings it back rather than running it twice.
    await own.page.locator(".topbar").getByText("Library").first().click();
    await own.page.locator('article[data-slug="test-port"]').first().hover();
    await own.page.locator('article[data-slug="test-port"] .card-open').first().click();
    await own.page.getByRole("button", { name: "Play", exact: true }).first().click();
    await own.page.getByRole("dialog", { name: "Setting up Test Port" }).waitFor();
    assert.equal(await own.page.evaluate(() => window.__prepares), 1);
    await own.page.getByRole("button", { name: "Keep using Quiver" }).click();
    // Once it's done the game starts, and the strip goes.
    await own.page.evaluate(() => window.__prepare.resolve());
    await own.until(() => own.page.evaluate(() => window.__launches === 1));
    await aside.waitFor({ state: "detached" });
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("a setup step that fails while put aside is shown", async () => {
  const own = await openApp({ state: installed });
  try {
    await playWithSetup(own);
    await own.page.getByRole("button", { name: "Keep using Quiver" }).click();
    await own.page.locator(".port-prepare-aside").waitFor();
    await own.page.evaluate(() => window.__prepare.reject({ code: 2, lines: ["boom: " + "x".repeat(200)], stuck: false, stopped: false, hint: null, problem: null }));
    const failedDialog = own.page.getByRole("dialog", { name: "Test Port couldn't be set up" });
    await failedDialog.waitFor();
    const failedWidth = await failedDialog.evaluate((el) => Math.round(el.getBoundingClientRect().width));
    assert.ok(failedWidth <= 610, `expected failed setup dialog width <= 610px, got ${failedWidth}px`);
    assert.equal(await own.page.locator(".port-prepare-aside").count(), 0);
    assert.equal(await own.page.evaluate(() => window.__launches), 0);
    // Turning off Easy setup from the failed setup dialog launches the app and stops blocking future Play clicks.
    await failedDialog.getByRole("button", { name: "Never offer Easy setup for this app" }).click();
    await own.until(() => own.page.evaluate(() => window.__launches === 1));
    assert.equal(await own.page.getByRole("dialog").count(), 0);
    // Playing again skips port_prepare_needed and launches straight away.
    await own.page.getByRole("button", { name: "Play", exact: true }).first().click();
    await own.until(() => own.page.evaluate(() => window.__launches === 2));
    assert.equal(await own.page.evaluate(() => window.__prepares), 1);
  } finally {
    await own.close();
  }
});
