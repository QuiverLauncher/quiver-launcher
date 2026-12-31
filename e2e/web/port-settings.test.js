/**
 * An installed port whose own setup file lists settings: a Settings tab with its rows, grouped as the file groups
 * them, advanced ones behind a button, and a change sent to the launcher to write. Reading and writing the port's
 * settings files is port_config.rs's, with its own tests; here the launcher's answers stand in.
 */
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

const ID = "entry_test-port";
const state = {
  settings: {},
  library: [{ id: ID, slug: "test-port", addedAt: 1 }],
  installs: { [ID]: { version: "1.0.0", folder: "test-port", executables: [], lastPlayed: 1000, playTime: 60 } },
};
const row = (id, label, more) => ({ id, label, help: null, group: null, advanced: false, enabled: true, needs: null, commandLine: false, choices: null, chosen: null, other: null, slider: null, ...more });
const VIEW = {
  settings: [
    row("fullscreen", "Fullscreen", { group: "Video", help: "Fill the screen.", choices: ["Off", "On"], chosen: 1 }),
    row("size", "Window size", { group: "Video", enabled: false, needs: ["Fullscreen", "Off"], choices: ["720p", "1080p"], chosen: null, other: "1600x900" }),
    row("sens", "Mouse sensitivity", { group: "Controls", slider: { min: 0.1, max: 5, step: 0.05, value: 1, text: "1.00" } }),
    row("log", "Logging", { group: "Debug", advanced: true, commandLine: true, choices: ["Game's option", "Verbose"], chosen: 0 }),
  ],
  unreadable: [],
};
let s, page, url;

/** The launcher's answers: `view` for the tab, and a change sets the chosen value. */
const settingsAre = (view) =>
  page.evaluate((view) => {
    const { invoke } = window.__TAURI_INTERNALS__;
    window.__TAURI_INTERNALS__.invoke = (cmd, args) => {
      if (cmd !== "port_settings" && cmd !== "set_port_setting") return invoke(cmd, args);
      window.__calls.push({ cmd, args });
      if (cmd === "set_port_setting") {
        const s = view.settings.find((s) => s.id === args.id);
        if ("choice" in args.pick) s.chosen = args.pick.choice;
        else s.slider.value = args.pick.value;
      }
      // A new answer each time, as from the Rust side.
      return Promise.resolve(structuredClone(view));
    };
  }, view);
const calls = (cmd) => page.evaluate((cmd) => window.__calls.filter((c) => c.cmd === cmd).map((c) => c.args), cmd);
const openPage = async () => {
  await page.locator("article[data-slug]").first().hover();
  await page.locator("article[data-slug] .card-open").first().click();
};

before(async () => {
  s = await openApp({ state });
  ({ page } = s);
  url = page.url();
});

beforeEach(async () => {
  // Unload the previous test's page first so any aborted in-flight background fetches (such as the 400 ms-delayed
  // /api/v1/announcements check, which WebKit reports as "... due to access control checks") are cleared before the
  // fresh page loads, while still catching any real errors during the new load.
  await page.goto("about:blank");
  s.errors.length = 0;
  await page.goto(url);
  await page.locator("article[data-slug]").first().waitFor();
});

after(async () => {
  await s?.close();
  await stop();
});

test("a port without settings has no Settings tab", async () => {
  await settingsAre(null);
  await openPage();
  await page.getByRole("tab", { name: "Manage" }).waitFor();
  assert.equal(await page.getByRole("tab", { name: "Settings" }).count(), 0);
  assert.deepEqual(s.errors, []);
});

test("a port's settings show in groups, greyed out where they don't apply, with advanced ones hidden", async () => {
  await settingsAre(structuredClone(VIEW));
  await openPage();
  await page.getByRole("tab", { name: "Settings" }).click();
  const panel = page.locator(".port-settings");
  await panel.waitFor();
  assert.deepEqual(await panel.locator(".port-settings-group").allInnerTexts(), ["Video", "Controls"]);
  assert.equal(await panel.getByLabel("Fullscreen").inputValue(), "1");
  await panel.getByText("Fill the screen.").waitFor();
  const size = panel.getByLabel("Window size");
  assert.equal(await size.isDisabled(), true);
  assert.equal(await size.locator("option:checked").innerText(), "Something else (1600x900)");
  await panel.getByText("Only used when Fullscreen is Off.").waitFor();
  assert.equal(await panel.locator(".port-slider output").innerText(), "1.00");
  assert.equal(await panel.getByLabel("Logging").count(), 0);
  await panel.getByRole("button", { name: "Show advanced options" }).click();
  await panel.getByLabel("Logging").waitFor();
  await panel.getByText("Used when you press Play.").waitFor();
  assert.deepEqual(await panel.locator(".port-settings-group").allInnerTexts(), ["Video", "Controls", "Debug"]);
  const asked = await calls("port_settings");
  assert.deepEqual({ folder: asked[0].folder, wine: asked[0].wine }, { folder: "test-port", wine: false });
  assert.deepEqual(s.errors, []);
});

/**
 * Goes from Overview, once loaded, to the shorter Settings, and to its foot with `down`. In one trip to the page, so
 * the scroll comes before the page lets go of Overview's height, however busy the computer is.
 */
const toSettings = async ({ down }) => {
  await page.getByRole("tab", { name: "Settings" }).waitFor();
  await page.waitForFunction(() => document.querySelector(".app-content")?.offsetHeight > 600);
  const held = await page.evaluate(async (down) => {
    const frame = () => new Promise(requestAnimationFrame);
    // Overview's height seen by the page's own ResizeObserver first.
    await frame();
    await frame();
    [...document.querySelectorAll("[role=tab]")].find((tab) => tab.textContent.trim() === "Settings").click();
    while (!document.querySelector(".port-settings-advanced")) await frame();
    const main = document.querySelector(".shell > main");
    if (down) main.scrollTop = main.scrollHeight;
    const panel = document.querySelector(".port-settings");
    return panel.closest(".app-content").offsetHeight - panel.offsetHeight;
  }, down);
  assert.ok(held > 100, `Settings is held at Overview's height, ${held}px more than its own`);
};
/** Scrolls up by `by` and waits for the page to let go of that much of the height it's held at. Where the button was in each frame, less the scroll. */
const scrollUp = (by) =>
  page.evaluate(async (by) => {
    const main = document.querySelector(".shell > main");
    const button = document.querySelector(".port-settings-advanced");
    const panel = document.querySelector(".port-settings");
    const content = panel.closest(".app-content");
    const tops = [];
    const watch = async (frames, until = () => false) => {
      const end = performance.now() + 8000;
      for (let i = 0; i < frames && !until() && performance.now() < end; i++) {
        tops.push(Math.round(button.getBoundingClientRect().top));
        await new Promise(requestAnimationFrame);
      }
    };
    await watch(40);
    const [height, foot] = [content.offsetHeight, main.scrollTop];
    main.scrollTop = foot - by;
    const before = tops.splice(0);
    await watch(Infinity, () => content.offsetHeight < height);
    await watch(10);
    return { tops: [...before, ...tops.map((top) => top - by)], gone: height - content.offsetHeight, left: content.offsetHeight - panel.offsetHeight, at: main.scrollTop };
  }, by);
const spread = (tops) => Math.max(...tops) - Math.min(...tops);
/** Nothing is left of the last tab's height. */
const letGo = () =>
  page.waitForFunction(() => {
    const panel = document.querySelector(".port-settings");
    return panel.closest(".app-content").offsetHeight - panel.offsetHeight <= 1;
  });

test("scrolled down in a tab shorter than the last one, the page stays where it is once the tab has come", async () => {
  await settingsAre(structuredClone(VIEW));
  await openPage();
  await toSettings({ down: true });
  const { tops, gone, left } = await scrollUp(60);
  assert.ok(spread(tops) <= 1, `the button moves only as the page is scrolled: ${[...new Set(tops)]}`);
  assert.ok(Math.abs(gone - 60) <= 1, `the page lets go of what was scrolled up, 60px: ${gone}px`);
  assert.ok(left > 1, "and keeps what its place still needs");
  await page.evaluate(() => (document.querySelector(".shell > main").scrollTop = 0));
  await letGo();
  assert.deepEqual(s.errors, []);
});

test("in a window tall enough for the whole page, a tab shorter than the last one keeps none of its height", async () => {
  try {
    await page.setViewportSize({ width: 1280, height: 1500 });
    await settingsAre(structuredClone(VIEW));
    await openPage();
    await toSettings({ down: false });
    await letGo();
    assert.deepEqual(s.errors, []);
  } finally {
    await page.setViewportSize({ width: 1280, height: 800 });
  }
});

test("scrolled down in a tab shorter than the last one, a window made taller and small again leaves none of its height", async () => {
  try {
    await settingsAre(structuredClone(VIEW));
    await openPage();
    await toSettings({ down: true });
    await scrollUp(60);
    await page.setViewportSize({ width: 1280, height: 1500 });
    await page.waitForFunction(() => document.querySelector(".shell > main").scrollTop === 0);
    await page.setViewportSize({ width: 1280, height: 800 });
    await letGo();
    assert.deepEqual(s.errors, []);
  } finally {
    await page.setViewportSize({ width: 1280, height: 800 });
  }
});

test("Back from a page opened over a tab shorter than the last one finds it where it was scrolled to", async () => {
  await settingsAre(structuredClone(VIEW));
  await openPage();
  await toSettings({ down: true });
  const { at } = await scrollUp(65);
  await page.locator(".topbar").getByRole("button", { name: "Settings" }).click();
  await page.locator(".port-settings").waitFor({ state: "hidden" });
  // The page under it told of its scroll to the top, as it is by the time a player goes back.
  await page.evaluate(async () => {
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
  });
  await page.keyboard.press("Escape");
  await page.locator(".port-settings").waitFor();
  const back = await page.evaluate(async () => {
    for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame);
    return document.querySelector(".shell > main").scrollTop;
  });
  assert.ok(Math.abs(back - at) <= 1, `scrolled to ${at}px, and ${back}px once back`);
  await page.evaluate(() => (document.querySelector(".shell > main").scrollTop = 0));
  await letGo();
  assert.deepEqual(s.errors, []);
});

test("a change is sent to the launcher, and a slider once it stops", async () => {
  await settingsAre(structuredClone(VIEW));
  await openPage();
  await page.getByRole("tab", { name: "Settings" }).click();
  const panel = page.locator(".port-settings");
  await panel.getByLabel("Fullscreen").selectOption("0");
  await panel.locator(".port-slider input").fill("2.5");
  await page.waitForFunction(() => window.__calls.filter((c) => c.cmd === "set_port_setting").length === 2);
  const set = await calls("set_port_setting");
  assert.deepEqual(set.map((c) => [c.id, c.pick]), [["fullscreen", { choice: 0 }], ["sens", { value: 2.5 }]]);
  assert.equal(await panel.getByLabel("Fullscreen").inputValue(), "0");
  assert.deepEqual(s.errors, []);
});
