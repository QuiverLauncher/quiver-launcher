/**
 * What a port's own setup step asks before it runs (setup-options.tsx, prepare_options.rs): Play opens the ticks, a
 * license is never accepted for the player, one it can't do without holds the setup, and the answers are kept, passed on
 * and changed later on the app's page. Which options a computer is offered, and when the step runs again, is Rust's.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";
import { installed } from "./controller.js";

after(stop);

const TERMS = "https://example.com/build-tools-license";
const TOOLS = { id: "tools", label: "Download the build tools", note: "Needed to build the game on this computer.", license: { name: "Build tools license", url: TERMS }, required: true, on: false };
const HD = { id: "hd", label: "Build the HD art too", on: true };
const app = "entry_test-port";
const answers = { "": { tools: { on: true, license: TERMS }, hd: { on: false } } };

/** Test Port's page, its setup step standing by: `window.prepared` has the answers each run of it was given. */
async function open(state = {}, more = {}) {
  const own = await openApp({ state: { ...installed, prepareOptions: { "test-port": [TOOLS, HD] }, ...state }, ...more });
  await own.page.evaluate(() => {
    const { invoke } = window.__TAURI_INTERNALS__;
    window.prepared = [];
    window.launches = 0;
    window.__TAURI_INTERNALS__.invoke = (cmd, args) => {
      if (cmd === "port_prepare_needed") return Promise.resolve({ label: null });
      if (cmd === "port_prepare") return window.prepared.push(args.launch.prepareAnswers), Promise.resolve();
      if (cmd === "launch") return window.launches++, Promise.resolve();
      return invoke(cmd, args);
    };
  });
  return own;
}
async function openPage({ page }) {
  await page.locator('article[data-slug="test-port"]').first().hover();
  await page.locator('article[data-slug="test-port"] .card-open').first().click();
}
const play = (page) => page.getByRole("button", { name: "Play", exact: true }).first().click();
const window_ = (page) => page.getByRole("dialog", { name: "Setup choices for Test Port" });
const prepared = (own) => own.page.evaluate(() => window.prepared);
const launches = (own) => own.page.evaluate(() => window.launches);

test("a prompt over the desktop keeps its tooltips, though it's in the layer TV mode shows its own in", async () => {
  const own = await open();
  const { page } = own;
  try {
    await openPage(own);
    await play(page);
    await window_(page).getByRole("link", { name: "Build tools license" }).hover();
    await page.locator(".fluent-tooltip", { hasText: TERMS }).waitFor();
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("Play asks first, for a port that needs no file: a license starts off and holds the setup until the player ticks it", async () => {
  const own = await open();
  const { page } = own;
  try {
    await openPage(own);
    await play(page);
    const dialog = window_(page);
    await dialog.waitFor();
    const tools = dialog.getByRole("checkbox", { name: /Download the build tools/ });
    const hd = dialog.getByRole("checkbox", { name: /Build the HD art too/ });
    assert.deepEqual([await tools.isChecked(), await hd.isChecked()], [false, true]);
    await dialog.getByText("Needed to build the game on this computer.").waitFor();
    const go = dialog.getByRole("button", { name: "Set up and play" });
    assert.equal(await go.isDisabled(), true);
    await dialog.getByText("Test Port can't be set up without this: Download the build tools").waitFor();
    // Reading the license opens it in the browser, and isn't a yes to it.
    await dialog.getByRole("link", { name: "Build tools license" }).click();
    assert.deepEqual(await page.evaluate(() => window.__opened), [TERMS]);
    assert.equal(await tools.isChecked(), false);
    assert.deepEqual([await prepared(own), await launches(own)], [[], 0]);
    await tools.check();
    await hd.uncheck();
    assert.equal(await dialog.getByText("can't be set up without").count(), 0);
    await go.click();
    await own.until(async () => (await launches(own)) === 1);
    assert.deepEqual(await prepared(own), [answers]);
    // Kept: Play doesn't ask again.
    await play(page);
    await own.until(async () => (await launches(own)) === 2);
    assert.equal(await dialog.count(), 0);
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("the answers can be changed in Manage, and one an update adds is asked about at the next Play", async () => {
  const [install] = Object.values(installed.installs);
  const own = await open({ installs: { [app]: { ...install, prepareAnswers: answers } } });
  const { page } = own;
  try {
    await openPage(own);
    await page.getByRole("tab", { name: "Manage" }).click();
    const panel = page.locator(".easy-setup-panel");
    if (!(await panel.isVisible())) await page.getByRole("button", { name: "Setup", exact: true }).click();
    await panel.getByText("Download the build tools").waitFor();
    await panel.getByRole("button", { name: "Change" }).click();
    const dialog = window_(page);
    // Without the one it needs there's nothing to save.
    await dialog.getByRole("checkbox", { name: /Download the build tools/ }).uncheck();
    assert.equal(await dialog.getByRole("button", { name: "Save" }).isDisabled(), true);
    await dialog.getByRole("checkbox", { name: /Download the build tools/ }).check();
    await dialog.getByRole("checkbox", { name: /Build the HD art too/ }).check();
    await dialog.getByRole("button", { name: "Save" }).click();
    await dialog.waitFor({ state: "detached" });
    await panel.getByText("Download the build tools, Build the HD art too").waitFor();
    assert.deepEqual([await prepared(own), await launches(own)], [[], 0]);
    await play(page);
    await own.until(async () => (await launches(own)) === 1);
    const now = { ...answers[""], hd: { on: true } };
    assert.deepEqual(await prepared(own), [{ "": now }]);
    // The update's new option: the others stay as the player has them.
    await page.evaluate((o) => window.__files.prepareOptions["test-port"].push(o), { id: "music", label: "Add the CD music", on: false });
    await play(page);
    await dialog.waitFor();
    const ticked = () => dialog.getByRole("checkbox").evaluateAll((all) => all.map((c) => c.checked));
    assert.deepEqual(await ticked(), [true, true, false]);
    await dialog.getByRole("button", { name: "Set up and play" }).click();
    await own.until(async () => (await launches(own)) === 2);
    assert.deepEqual((await prepared(own))[1], { "": { ...now, music: { on: false } } });
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("Cancel, Play anyway and Never offer Easy setup leave the setup step alone", async () => {
  const own = await open();
  const { page } = own;
  try {
    await openPage(own);
    const dialog = window_(page);
    await play(page);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await dialog.waitFor({ state: "detached" });
    assert.equal(await launches(own), 0);
    await play(page);
    await dialog.getByRole("button", { name: "Play anyway" }).click();
    await own.until(async () => (await launches(own)) === 1);
    await play(page);
    await dialog.getByRole("button", { name: "Never offer Easy setup for this app" }).click();
    await dialog.waitFor({ state: "detached" });
    await play(page);
    await own.until(async () => (await launches(own)) === 2);
    assert.equal(await dialog.count(), 0);
    assert.deepEqual(await prepared(own), []);
    assert.equal(await page.evaluate((app) => window.__files.installs[app].prepareAnswers, app), undefined);
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("the port's file is asked for first, then its choices", async () => {
  const file = { id: "game", label: "Your copy of the game", help: null, folder: false, orFolder: false, asGiven: false, extensions: ["iso"] };
  const own = await open({ portMissing: { "test-port": [file] }, pickCopy: "/home/player/game.iso" });
  const { page } = own;
  try {
    await page.evaluate(() => {
      const { invoke } = window.__TAURI_INTERNALS__;
      const copy = { unpack_copy: null, check_copy: { ok: true, verified: false, size: 1 }, place_copy: null };
      window.__TAURI_INTERNALS__.invoke = (cmd, args) => (cmd in copy ? Promise.resolve(copy[cmd]) : invoke(cmd, args));
    });
    await openPage(own);
    await page.getByRole("button", { name: "Set up and play" }).first().click();
    await page.getByRole("dialog", { name: "Set up your copy for Test Port" }).getByRole("button", { name: "Choose a file…" }).click();
    await window_(page).waitFor();
    assert.equal(await page.getByRole("dialog").count(), 1);
    await window_(page).getByRole("checkbox", { name: /Download the build tools/ }).check();
    await window_(page).getByRole("button", { name: "Set up and play" }).click();
    await own.until(async () => (await launches(own)) === 1);
    assert.equal((await prepared(own)).length, 1);
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("in TV mode a controller ticks them, and the game's Options has them to change", async () => {
  const own = await open({ settings: { tvMode: "on", tv: { style: "big" } } }, { ready: ".tv-tab.selected" });
  const { page } = own;
  const focused = () => page.evaluate(() => document.activeElement?.closest("label, button")?.textContent ?? "");
  try {
    await own.tap("South");
    const dialog = window_(page);
    await dialog.waitFor();
    await own.until(async () => /Download the build tools/.test(await focused()));
    await own.tap("South");
    await own.until(() => dialog.getByRole("checkbox").first().isChecked());
    for (let i = 0; i < 6 && !/Set up and play/.test(await focused()); i++) {
      const was = await focused();
      await own.tap("DPadDown");
      await own.until(async () => (await focused()) !== was);
    }
    assert.match(await focused(), /Set up and play/);
    await own.tap("South");
    await own.until(async () => (await launches(own)) === 1);
    assert.deepEqual(await prepared(own), [{ "": { tools: { on: true, license: TERMS }, hd: { on: true } } }]);
    // Its Details, then Options: the row says which are on, and opens them to change.
    await own.tap("North");
    await page.locator(".tv-details").waitFor();
    await own.tap("West");
    const row = page.locator(".tv-options-drawer .tv-drawer-row", { hasText: "Setup choices" });
    await row.getByText("Download the build tools, Build the HD art too").waitFor();
    const onRow = () => page.locator(".tv-drawer-row.focused").getAttribute("data-row-id");
    for (let i = 0; i < 40 && (await onRow()) !== "setup-options-"; i++) {
      const was = await onRow();
      await own.tap("DPadDown");
      await own.until(async () => (await onRow()) !== was);
    }
    await own.tap("South");
    await dialog.getByRole("button", { name: "Save" }).waitFor();
    await own.tap("East");
    await dialog.waitFor({ state: "detached" });
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});
