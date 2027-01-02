/**
 * Telling Quiver a suggested save folder was wrong, after choosing another: the question, the Saves tab and TV mode.
 * What can be told is the Rust side's (saves.rs `correction`, with tests of its own), stood in for here by its answer.
 * Reports only ever go to the mock site.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

// Vite's own server, when the launcher isn't built already: usage data on, as in a release.
process.env.VITE_USAGE_DATA = process.env.VITE_USAGE_DEV = "1";
after(stop);

const ID = "entry_test-port";
const TELL = "Tell Quiver the suggested folder was wrong";
const SUGGESTED = "/home/player/.local/share/HarborLights";
const CHOSEN = "/home/player/Documents/Harbor Lights/Saves";
const body = { os: "linux", from: "catalog", places: ["data/HarborLights", "app/Saves", "app/saves"], chosen: "documents/Harbor Lights/Saves" };

async function open({ correction = body, settings = {}, shares = true, picked = CHOSEN, tv = false } = {}) {
  const s = await openApp({
    state: {
      settings: { setupDone: true, telemetryNoticeSeen: true, oldLibraryNoticeSeen: true, copyFoldersAsked: true, appUpdatesAsked: true, ...settings, ...(shares ? { telemetryConsent: true } : { telemetryOff: true }), ...(tv ? { tvMode: "on", tv: { style: "big" } } : {}) },
      library: [{ id: ID, slug: "test-port", addedAt: 1 }],
      installs: { [ID]: { version: "1.0.0", folder: "test-port", executables: [], lastPlayed: 1000, playTime: 60 } },
    },
    ready: tv ? ".tv-tab.selected" : "article[data-slug]",
    async beforeLoad(page) {
      // A built launcher without usage data (CI's web job): on here, as in a release.
      await page.route("**/assets/index-*.js", async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()).replace(/\.VITE_USAGE_DATA===?"1"/, '.VITE_USAGE_DATA!=="0"') });
      });
      await page.addInitScript(
        ([ID, body, suggested, picked]) => {
          const { invoke } = window.__TAURI_INTERNALS__;
          let at = { from: "catalog", places: [{ template: body?.places[0] ?? "data/HarborLights", path: suggested, exists: true }] };
          let ask = false;
          const info = () => ({ ...at, backups: [], keep: 10, ask, waiting: ask });
          const answers = {
            saves_info: info,
            saves_played: () => void (ask = Boolean(window.__files.settings?.askSaveFolder)),
            saves_to_ask: () => (ask ? [ID] : []),
            saves_not_now: () => void (ask = false),
            saves_choose: ({ path }) => {
              ask = false;
              at = path ? { from: "you", places: [{ template: "chosen", path, exists: true }] } : { from: "catalog", places: [] };
              return { ...info(), ...(path && body ? { correction: body } : {}) };
            },
            saves_backup: () => null,
            pick_folder: () => picked,
          };
          window.__TAURI_INTERNALS__.invoke = (cmd, args) => {
            if (!(cmd in answers)) return invoke(cmd, args);
            window.__calls.push({ cmd, args });
            return Promise.resolve().then(() => answers[cmd](args));
          };
        },
        [ID, correction, SUGGESTED, picked],
      );
    },
  });
  const posts = [];
  s.page.on("request", (r) => r.method() === "POST" && r.url().endsWith("/save-correction") && posts.push(r));
  const calls = (cmd) => s.page.evaluate((cmd) => window.__calls.filter((c) => c.cmd === cmd).map((c) => c.args), cmd);
  return {
    ...s,
    posts,
    calls,
    form: s.page.getByRole("group", { name: TELL }),
    dialog: s.page.getByRole("dialog"),
    /** The values on screen under the box. */
    shown: () => s.page.locator("dd span").allInnerTexts(),
    async question() {
      await s.emit("app-closed", { id: ID, seconds: 5 });
      await s.page.getByText("Is this where Test Port saves?").waitFor();
    },
    async tab() {
      await s.page.locator("article[data-slug] .card-open").first().click();
      await s.page.getByRole("tab", { name: "Manage" }).click();
      await s.page.locator(".manage-accordion").getByRole("button", { name: "Saves" }).click();
      await s.page.locator(".saves-panel").getByRole("button", { name: "Choose folder" }).click();
      await s.page.locator(".saves-panel").getByText(CHOSEN).waitFor();
    },
    /** Long enough for a request that shouldn't be made. */
    async sentNothing() {
      await s.page.waitForTimeout(400);
      assert.deepEqual([posts.length, s.api.saveCorrections()], [0, []]);
    },
  };
}
const values = (body) => ["test-port", body.os, body.from, ...body.places, ...(body.chosen === null ? [] : [body.chosen])];
const ASK = { askSaveFolder: true };

test("the question: the folder is in use, the box starts unticked, and what's shown is what's sent, once", async () => {
  const s = await open({ settings: ASK });
  try {
    await s.question();
    await s.dialog.getByRole("button", { name: "Choose another folder" }).click();
    await s.dialog.getByText(CHOSEN).waitFor();
    assert.deepEqual(await s.calls("saves_choose").then((c) => c.map((a) => a.path)), [CHOSEN]);
    const box = s.form.getByRole("checkbox", { name: TELL });
    assert.equal(await box.isChecked(), false);
    assert.deepEqual(await s.shown(), values(body));
    await box.check();
    await s.sentNothing();
    await s.form.getByRole("button", { name: "Done" }).click();
    await s.form.getByText("Thanks! This helps Quiver suggest the right folder.").waitFor();
    assert.deepEqual(s.api.saveCorrections(), [{ slug: "test-port", ...body }]);
    assert.deepEqual(s.posts[0].postDataJSON(), body);
    assert.equal((await s.posts[0].allHeaders()).authorization, undefined);
    await s.form.getByRole("button", { name: "Done" }).click();
    await s.dialog.waitFor({ state: "detached" });
    assert.equal(s.posts.length, 1);
    assert.deepEqual(await s.calls("saves_not_now"), []);
  } finally {
    await s.close();
  }
});

test("the question: Done without a tick sends nothing, nor does Escape with one", async () => {
  for (const way of ["done", "escape"]) {
    const s = await open({ settings: ASK });
    try {
      await s.question();
      await s.dialog.getByRole("button", { name: "Choose another folder" }).click();
      if (way === "done") await s.form.getByRole("button", { name: "Done" }).click();
      else {
        await s.form.getByRole("checkbox").check();
        await s.page.keyboard.press("Escape");
      }
      await s.dialog.waitFor({ state: "detached" });
      await s.sentNothing();
      assert.deepEqual(await s.calls("saves_not_now"), [], "the folder was chosen");
    } finally {
      await s.close();
    }
  }
});

test("the Saves tab: a folder that can't be named sends none, and a refused report leaves the folder as it is", async () => {
  const only = { ...body, chosen: null };
  const s = await open({ correction: only });
  try {
    await s.tab();
    assert.equal(await s.dialog.count(), 0, "no popup");
    await s.form.getByText(/^Your folder can't be sent, so this only says the suggestion was wrong\./).waitFor();
    assert.deepEqual(await s.shown(), values(only));
    assert.ok(!(await s.form.innerText()).includes("/home/"));
    await s.page.route("**/save-correction", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 500, headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" }) : route.fallback()));
    await s.form.getByRole("checkbox").check();
    await s.form.getByRole("button", { name: "Done" }).click();
    await s.form.getByRole("alert").getByText("Couldn't send that. Your folder is still set.").waitFor();
    assert.deepEqual(s.posts.map((r) => r.postDataJSON()), [only]);
    await s.form.getByRole("button", { name: "Done" }).click();
    await s.form.waitFor({ state: "detached" });
    await s.page.locator(".saves-panel").getByText(CHOSEN).waitFor();
    assert.equal(s.posts.length, 1, "not tried again");
    assert.equal((await s.calls("saves_choose")).length, 1);
    // Chosen again: a new offer, unticked.
    await s.page.locator(".saves-panel").getByRole("button", { name: "Choose folder" }).click();
    await s.form.waitFor();
    assert.equal(await s.form.getByRole("checkbox").isChecked(), false);
  } finally {
    await s.close();
  }
});

test("no offer with usage data off, nor when there's nothing to tell", async () => {
  for (const how of [{ shares: false }, { correction: null }]) {
    const s = await open(how);
    try {
      await s.tab();
      await s.sentNothing();
      assert.equal(await s.page.getByText(TELL).count(), 0);
    } finally {
      await s.close();
    }
  }
});

test("the values shown keep their spaces, on the desktop and in TV mode, and wrap in a narrow window", async () => {
  const spaced = { ...body, places: ["app/Slot  Two", " app/ends with two  "], chosen: `documents/Harbor   Lights/${"long-name".repeat(15)}` };
  for (const tv of [false, true]) {
    const s = await open({ settings: ASK, correction: spaced, tv });
    try {
      await s.page.setViewportSize({ width: 760, height: 600 });
      await s.question();
      await s.page.getByText(/^Choose another folder/).click();
      await s.page.getByText("Save folder set").waitFor();
      assert.deepEqual(await s.shown(), values(spaced));
      const over = await s.page.locator("dl").evaluate((dl) => dl.scrollWidth - dl.clientWidth);
      const [line, long] = await Promise.all(["App", "Your folder"].map((label) => s.page.locator("dl > div", { has: s.page.getByText(label, { exact: true }) }).locator("dd").evaluate((dd) => dd.clientHeight)));
      assert.ok(over <= 0 && long > line, `wraps inside: ${over} over, ${long} of ${line} high`);
      // Each space takes up room on screen.
      const width = (text) => s.page.locator("dd span").evaluateAll((all, text) => { const r = document.createRange(); r.selectNodeContents(all.find((el) => el.textContent === text)); return r.getBoundingClientRect().width / text.length; }, text);
      const [one, two] = [await width("test-port"), await width("app/Slot  Two")];
      assert.ok(Math.abs(one - two) < 0.2, `${one} and ${two} a character`);
    } finally {
      await s.close();
    }
  }
});

test("the keys stay in the question: Tab and Shift+Tab go round it, and closing gives the focus back", async () => {
  const s = await open({ settings: ASK });
  const at = () => s.page.evaluate(() => { const el = document.activeElement; return el.closest('[role="dialog"]') ? (el.type === "checkbox" ? "box" : el.innerText.trim()) : `outside: ${el.tagName}`; });
  const press = async (key) => (await s.page.keyboard.press(key), at());
  try {
    await s.page.setViewportSize({ width: 760, height: 600 });
    const before = s.page.locator("article[data-slug] .card-open").first();
    await before.focus();
    await s.question();
    const all = ["Open folder", "Choose another folder", "Use this folder", "Not now"];
    for (const name of [...all, all[0]]) assert.equal(await press("Tab"), name);
    assert.equal(await press("Shift+Tab"), "Not now");
    for (const name of ["Use this folder", "Choose another folder"]) assert.equal(await press("Shift+Tab"), name);
    await s.page.keyboard.press("Enter");
    await s.form.waitFor();
    for (const key of ["Tab", "Shift+Tab"]) {
      const went = [await press(key), await press(key), await press(key)];
      assert.ok(went[0] !== went[1] && went[0] === went[2] && went.every((name) => ["box", "Done"].includes(name)), `${key}: ${went}`);
    }
    await s.form.getByRole("button", { name: "Done" }).focus();
    await s.page.keyboard.press("Enter");
    await s.dialog.waitFor({ state: "detached" });
    await s.until(() => before.evaluate((el) => el === document.activeElement));
  } finally {
    await s.close();
  }
});

test("TV mode with a controller: from the question and from the Saves drawer", async () => {
  const s = await open({ settings: ASK, tv: true });
  const focused = () => s.page.locator(".tv-save-correction .focused").innerText();
  try {
    await s.question();
    await s.tap("DPadDown");
    await s.tap("South");
    await s.page.getByText("Save folder set").waitFor();
    assert.equal((await focused()).trim(), "Done", "a second press ticks nothing");
    const box = s.page.getByRole("checkbox", { name: TELL });
    assert.equal(await box.getAttribute("aria-checked"), "false");
    assert.deepEqual(await s.shown(), values(body));
    await s.tap("DPadUp");
    await s.tap("South");
    await s.until(async () => (await box.getAttribute("aria-checked")) === "true");
    await s.tap("East");
    await s.dialog.waitFor({ state: "detached" });
    await s.sentNothing();

    await s.page.locator(".tv-tile.focused").waitFor();
    await s.tap("North");
    await s.page.locator(".tv-details-button").filter({ hasText: /^Saves$/ }).click();
    await s.page.locator(".tv-saves").getByText("Change save folder…").click();
    await s.page.locator(".tv-save-correction").getByText(CHOSEN).waitFor();
    assert.equal(await box.getAttribute("aria-checked"), "false", "never remembered");
    await s.tap("DPadUp");
    await s.tap("South");
    await s.tap("DPadDown");
    await s.tap("South");
    await s.page.getByText("Thanks! This helps Quiver suggest the right folder.").waitFor();
    assert.deepEqual(s.api.saveCorrections(), [{ slug: "test-port", ...body }]);
    await s.tap("South");
    await s.page.locator(".tv-save-correction").waitFor({ state: "detached" });
    await s.page.locator(".tv-saves").waitFor();
    assert.equal(s.posts.length, 1);
  } finally {
    await s.close();
  }
});
