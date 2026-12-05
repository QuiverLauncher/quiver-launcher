/**
 * A port with its own setup file starts past its own launcher window. "Open app's launcher", on its page and its
 * card's menu, starts it with that window (as its folder would); Settings and its Launch options can make that what
 * Play does, and the button then goes straight in. What it's started with is lib.rs's, with its own tests; here the
 * launch call's `ownLauncher` is what the page decides.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { openApp } from "./app.js";
import { installed } from "./controller.js";

const launched = (page) => page.evaluate(() => window.__calls.filter((c) => c.cmd === "launch").map((c) => c.args.launch));

async function openPage(page) {
  await page.locator('article[data-slug="test-port"]').first().hover();
  await page.locator('article[data-slug="test-port"] .tile-info').first().click();
  await page.locator(".app-actions").first().waitFor();
}

test("Play goes straight in, and Open app's launcher opens the app's own window", async () => {
  const own = await openApp({ state: { ...installed, portSetup: ["test-port"] } });
  try {
    const { page } = own;
    await openPage(page);
    await page.getByRole("button", { name: "Play", exact: true }).first().click();
    await page.getByRole("button", { name: "Open app's launcher" }).click();
    await page.waitForFunction(() => window.__calls.filter((c) => c.cmd === "launch").length === 2);
    const [play, window] = await launched(page);
    assert.equal(play.ownLauncher, false);
    assert.equal(window.ownLauncher, true);
    assert.deepEqual(window.copies, [], "its own window asks for the game itself");
    assert.equal(
      await page.evaluate(() => window.__calls.filter((c) => c.cmd === "port_prepare_needed").length),
      1,
      "Quiver's own setup step is only looked at for Play",
    );
    // The card's menu has it too.
    await page.keyboard.press("Escape");
    await page.locator('article[data-slug="test-port"]').first().click({ button: "right" });
    await page.getByRole("menuitem", { name: "Open app's launcher" }).waitFor();
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("with Settings opening the app's own launcher, Play does and the button goes straight in", async () => {
  const own = await openApp({ state: { ...installed, portSetup: ["test-port"], settings: { openOwnLauncher: true } } });
  try {
    const { page } = own;
    await openPage(page);
    await page.getByRole("button", { name: "Play", exact: true }).first().click();
    await page.getByRole("button", { name: "Go straight into the app" }).click();
    await page.waitForFunction(() => window.__calls.filter((c) => c.cmd === "launch").length === 2);
    const [play, straight] = await launched(page);
    assert.equal(play.ownLauncher, true);
    assert.equal(straight.ownLauncher, false);
  } finally {
    await own.close();
  }
});

test("an app's Launch options choice wins over Settings, and is saved with it", async () => {
  const own = await openApp({ state: { ...installed, portSetup: ["test-port"], settings: { openOwnLauncher: true } } });
  try {
    const { page } = own;
    await openPage(page);
    await page.getByRole("tab", { name: "Manage" }).click();
    await page.getByRole("button", { name: "Launch options" }).click();
    const choice = page.locator("form.launch-options select").filter({ has: page.locator('option[value="own"]') });
    assert.match(await choice.locator('option[value=""]').innerText(), /Use my default \(open the app's own launcher first\)/);
    await choice.selectOption("straight");
    await page.locator("form.launch-options").getByRole("button", { name: "Save" }).click();
    assert.equal(await page.evaluate(() => window.__files.installs["entry_test-port"].launch?.ownLauncher), false);
    await page.getByRole("button", { name: "Play", exact: true }).first().click();
    await page.waitForFunction(() => window.__calls.some((c) => c.cmd === "launch"));
    assert.equal((await launched(page))[0].ownLauncher, false);
    await page.getByRole("button", { name: "Open app's launcher" }).waitFor();
  } finally {
    await own.close();
  }
});

test("an app without its own setup file has no launcher window to choose", async () => {
  const own = await openApp({ state: { ...installed, settings: { openOwnLauncher: true } } });
  try {
    const { page } = own;
    await openPage(page);
    await page.getByRole("button", { name: "Play", exact: true }).first().click();
    await page.waitForFunction(() => window.__calls.some((c) => c.cmd === "launch"));
    assert.equal((await launched(page))[0].ownLauncher, false, "Settings changes nothing for it");
    assert.equal(await page.getByRole("button", { name: "Open app's launcher" }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Go straight into the app" }).count(), 0);
  } finally {
    await own.close();
  }
});
