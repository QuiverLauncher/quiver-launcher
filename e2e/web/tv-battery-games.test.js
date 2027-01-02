/**
 * TV mode: a game's lifecycle, end to end. Details in each state and its held buttons; the install queue, cancelling,
 * Downloads; the questions an install or Play asks over TV mode; Play with an update; picking a program; a game that
 * fails right after it starts; and updating from a tile and from Home.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(stop);

const PORT = "entry_test-port";
const TAMPERED = "entry_tampered-port";
const REMAKE = "entry_test-remake";
const HOUR = 3600_000;

const press = (s, key) => s.tap(key);
const selectedTab = (s) => s.page.locator(".tv-tab.selected").innerText();
const hints = (s) => s.page.locator(".tv-hints-right").innerText();
/**
 * The hints follow focus a render behind it, so a read right after a press can still show the last ones: these wait for
 * them, then fail with what they say.
 */
const hintsSay = (s, re) => s.until(async () => re.test(await hints(s))).catch(async () => assert.match(await hints(s), re));
const hintsLack = (s, re) => s.until(async () => !re.test(await hints(s))).catch(async () => assert.doesNotMatch(await hints(s), re));
const focusedTile = (s) => s.page.locator(".tv-tile.focused").getAttribute("aria-label");
const calls = (s, cmd) => s.app.execute((cmd) => window.__calls.filter((c) => c.cmd === cmd).map((c) => c.args), cmd);
const requests = (s) => s.app.execute(() => (window.__installRequests ?? []).map((r) => r.id));
const underWay = (s) => s.app.execute(() => [...window.__installs.keys()]);
const finish = (s, id) => s.app.execute((id) => (window.__installs.get(id).resolve({}), window.__installs.delete(id)), id);
const failInstall = (s, id, why) => s.app.execute(([id, why]) => (window.__installs.get(id).reject(why), window.__installs.delete(id)), [id, why]);
const files = (s) => s.app.execute(() => ({ library: window.__files.library.filter((i) => !i.removed).map((i) => i.id), installs: Object.keys(window.__files.installs) }));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** TV mode, opened with `state` as the saved files. */
const tv = ({ library = [], installs = {}, settings = {}, ...more } = {}, options = {}) =>
  openApp({ state: { library, installs, settings: { tvMode: "on", ...settings, tv: { style: "big", ...settings.tv } }, ...more }, ready: ".tv-tab.selected", ...options });

const item = (id, slug, addedAt = Date.now() - 86400_000) => ({ id, slug, addedAt });
const inst = (folder, more = {}) => ({ version: "1.0.0", folder, executables: [], installedAt: Date.now() - 86400_000, ...more });

/** Steps with the triggers (library, Discover, Downloads) to the tab named `name`. */
async function toPage(s, name) {
  for (let i = 0; i < 4; i++) {
    const now = await selectedTab(s);
    if (now.startsWith(name)) return;
    const was = now;
    await press(s, "RightTrigger2");
    await s.until(async () => (await selectedTab(s)) !== was);
  }
  assert.match(await selectedTab(s), new RegExp(`^${name}`));
}
/** The shoulder buttons along the library's tabs to `name`. */
async function toTab(s, name) {
  for (let i = 0; i < 6; i++) {
    const tabs = await s.page.locator(".tv-tab").allInnerTexts();
    const now = await selectedTab(s);
    if (now.startsWith(name)) return;
    const to = tabs.findIndex((t) => t.startsWith(name));
    const at = tabs.indexOf(now);
    await press(s, to > at ? "RightTrigger" : "LeftTrigger");
    await s.until(async () => (await selectedTab(s)) !== now);
  }
  assert.match(await selectedTab(s), new RegExp(`^${name}`));
}
/** The tile named `title` is on the screen: a game shows once its own details have loaded, each in its own time. */
const tileShows = (s, title) => s.page.locator(`.tv-tile[aria-label="${title}"]`).waitFor();
/** Along the grid to the tile named `title`. */
async function toTile(s, title) {
  await s.page.locator(".tv-tile.focused").waitFor();
  for (const key of ["DPadLeft", "DPadRight"]) {
    for (let i = 0; i < 10; i++) {
      const was = await focusedTile(s);
      if (was.startsWith(title)) return;
      await press(s, key);
      const moved = await s.until(async () => (await focusedTile(s)) !== was, 1500).then(() => true, () => false);
      if (!moved) break;
    }
  }
  assert.match(await focusedTile(s), new RegExp(`^${title}`));
}
/** Up or down Downloads' rows to the one for `title`. */
async function toRow(s, title) {
  const focused = () => s.page.locator(".tv-dl-row.focused").innerText();
  for (const key of ["DPadDown", "DPadUp"]) {
    for (let i = 0; i < 8; i++) {
      const was = await focused();
      if (was.includes(title)) return;
      await press(s, key);
      const moved = await s.until(async () => (await focused()) !== was, 1500).then(() => true, () => false);
      if (!moved) break;
    }
  }
  assert.match(await focused(), new RegExp(title));
}
/** Y on the focused tile: its Details. */
async function details(s) {
  await press(s, "North");
  await s.page.locator(".tv-details").waitFor();
}
/** Y on Home's first tile as the app opens: once the tile is there, as before it is Y does nothing. */
async function detailsFromHome(s) {
  await s.page.locator(".tv-tile.focused").waitFor();
  await details(s);
}
/**
 * Home's Updates shelf with `games` in it. Updates are looked up after the games show, so a press before that finds
 * none: Play starts the installed version, and X opens Sort.
 */
const updatesKnown = (s, games = 1) =>
  s.page.locator(".tv-shelf", { hasText: "Updates available" }).locator(".tv-shelf-count", { hasText: new RegExp(`^${games}$`) }).waitFor();
const buttons = (s) => s.page.locator(".tv-details-button").allInnerTexts();
const focusedButton = (s) => s.page.locator(".tv-details-button.focused").innerText();
/** Along Details' buttons to `label`. */
async function toButton(s, label) {
  const all = await buttons(s);
  const to = all.indexOf(label);
  assert.ok(to >= 0, `Details has ${label}: ${all.join(", ")}`);
  for (let i = 0; i < 10 && (await focusedButton(s)) !== label; i++) {
    const at = all.indexOf(await focusedButton(s));
    const was = await focusedButton(s);
    await press(s, to > at ? "DPadRight" : "DPadLeft");
    await s.until(async () => (await focusedButton(s)) !== was);
  }
  assert.equal(await focusedButton(s), label);
}
/** X on Details: opens the slide-over Options drawer. */
async function openOptions(s) {
  await press(s, "West");
  await s.page.locator(".tv-options-drawer").waitFor();
}
/** Up/down inside the topmost open TvDrawer until the row with `data-row-id={rowId}` is focused. */
async function toDrawerRow(s, rowId) {
  const drawer = s.page.locator(".tv-drawer").last();
  const focused = () => drawer.locator(".tv-drawer-row.focused").getAttribute("data-row-id");
  const all = await drawer.locator(".tv-drawer-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-row-id")));
  const target = all.indexOf(rowId);
  assert.ok(target >= 0, `Drawer has row "${rowId}": ${all.join(", ")}`);
  for (let i = 0; i < all.length + 2 && (await focused()) !== rowId; i++) {
    const cur = all.indexOf(await focused());
    const was = await focused();
    await press(s, target > cur ? "DPadDown" : "DPadUp");
    await s.until(async () => (await focused()) !== was);
  }
  assert.equal(await focused(), rowId);
}
/** Holds `key` until `done`, then lets go; how long it took. */
async function hold(s, key, done, timeout = 6000) {
  const start = Date.now();
  await s.pad(key, true);
  try {
    await s.until(done, timeout);
  } finally {
    await s.pad(key, false);
  }
  return Date.now() - start;
}

// ---------------------------------------------------------------------------------------------------------------------
// Details

test("Details of a game not in the library: Get and Options; Get adds it and downloads it, then it's installed", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } }, { prepare: (api) => api.setEntry("tampered-port", { developer: { key: "hm", name: "HM" } }) });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Tampered Port");
    await hintsSay(s, /Get/);
    await details(s);
    assert.deepEqual(await buttons(s), ["Get", "More by HM", "Options"]);
    assert.equal(await focusedButton(s), "Get");
    await hintsSay(s, /Get/);
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(TAMPERED));
    // Downloading: Get disappears while downloading, leaving the other buttons and the progress indicator.
    await s.until(async () => (await buttons(s)).join() === "More by HM,Options");
    await s.page.locator(".tv-details-busy").waitFor();
    assert.match(await s.page.locator(".tv-details-busy").innerText(), /Downloading/);
    assert.ok((await files(s)).library.includes(TAMPERED));
    await finish(s, TAMPERED);
    await s.until(async () => (await buttons(s)).join() === "Play,Saves,More by HM,Options");
    assert.equal(await s.page.locator(".tv-details-busy").count(), 0);
    assert.ok((await files(s)).installs.includes(TAMPERED));
    // B closes it.
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Details of a game in the library, not installed: Install and Options → Remove from library (held)", async () => {
  const s = await tv({ library: [item(PORT, "test-port")] });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Test Port");
    await hintsSay(s, /Install/);
    await details(s);
    await s.until(async () => (await buttons(s)).includes("Install") && (await buttons(s)).includes("Options"));
    await openOptions(s);
    await toDrawerRow(s, "remove");
    await hintsSay(s, /Remove from library\s*hold/i);
    // A tap does nothing.
    await press(s, "South");
    await pause(1800);
    assert.equal(await s.page.locator(".tv-details").count(), 1);
    assert.ok((await files(s)).library.includes(PORT));
    // Held, it goes from the library, and Details closes. Not before the hold's time.
    const took = await hold(s, "South", async () => (await s.page.locator(".tv-details").count()) === 0);
    assert.ok(took >= 1300, `held for ${took} ms`);
    await s.until(async () => !(await files(s)).library.includes(PORT));
    // Discover still has it, now as a game not in the library: Get.
    await toTile(s, "Test Port");
    await s.until(async () => /Get/.test(await hints(s)));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Details of an installed game: Options → Uninstall (held) keeps it in the library, where Discover's Not installed finds it", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await toTab(s, "All");
    await toTile(s, "Test Port");
    await details(s);
    await s.until(async () => (await buttons(s)).includes("Play") && (await buttons(s)).includes("Options"));
    await openOptions(s);
    await toDrawerRow(s, "uninstall");
    await hintsSay(s, /Uninstall\s*hold/i);
    await press(s, "South");
    await pause(1800);
    assert.equal((await calls(s, "uninstall")).length, 0, "a tap doesn't uninstall");
    await hold(s, "South", async () => (await s.page.locator(".tv-details").count()) === 0);
    await s.until(async () => (await calls(s, "uninstall")).length === 1);
    await s.until(async () => !(await files(s)).installs.includes(PORT));
    assert.ok((await files(s)).library.includes(PORT), "still in the library");
    // Stays in All and its console tab as an uninstalled library game (Install hint) unless "Installed only" is on.
    await toTile(s, "Test Port");
    await s.until(async () => /Install/.test(await hints(s)));
    // Turning on "Installed only" via X hides uninstalled library games from All and console tabs.
    await press(s, "West");
    const sortList = s.page.locator(".tv-sort-list");
    await sortList.waitFor();
    await sortList.locator("li", { hasText: "Installed only" }).click();
    await press(s, "East");
    await sortList.waitFor({ state: "detached" });
    await s.until(async () => (await s.page.locator(".tv-tab", { hasText: "Nintendo 64" }).count()) === 0);
    await s.page.locator(".tv-empty").waitFor();
    // Discover's Not installed still has it, to install again.
    await toPage(s, "Discover");
    await toTile(s, "Test Port");
    await s.until(async () => /Install/.test(await hints(s)));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Details: Options → Uninstall and remove from library (held) takes it out of both", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await toTab(s, "All");
    await toTile(s, "Test Port");
    await details(s);
    await openOptions(s);
    await toDrawerRow(s, "remove");
    await hold(s, "South", async () => (await s.page.locator(".tv-details").count()) === 0);
    await s.until(async () => {
      const f = await files(s);
      return !f.installs.includes(PORT) && !f.library.includes(PORT);
    });
    assert.equal((await calls(s, "uninstall")).length, 1);
    // Discover offers it as a game to get.
    await toPage(s, "Discover");
    await toTile(s, "Test Port");
    await s.until(async () => /Get/.test(await hints(s)));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Details: a hold started on Uninstall does Uninstall, not the row the d-pad moved to meanwhile", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await toTab(s, "All");
    await toTile(s, "Test Port");
    await details(s);
    await openOptions(s);
    await toDrawerRow(s, "uninstall");
    await s.pad("South", true);
    await pause(300);
    // Down while A is still held: on to "Uninstall and remove from library".
    await press(s, "DPadDown");
    await pause(2200);
    await s.pad("South", false);
    await pause(300);
    const f = await files(s);
    assert.ok(!f.installs.includes(PORT) || (await s.page.locator(".tv-details").count()) === 1, "something happened or nothing did");
    assert.ok(f.library.includes(PORT), "the hold that started on Uninstall must not take the game out of the library too");
  } finally {
    await s.close();
  }
});

test("Details: a tap on Uninstall that keeps the page busy past the hold's time doesn't uninstall; a hold through it does", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await toTab(s, "All");
    await toTile(s, "Test Port");
    await details(s);
    await openOptions(s);
    await toDrawerRow(s, "uninstall");
    await hintsSay(s, /Uninstall\s*hold/i);
    // Heard after TV mode's own listener: a press that keeps the page busy, a tap's release coming only once it's free.
    await s.page.evaluate(() => {
      const { invoke, transformCallback } = window.__TAURI_INTERNALS__;
      const handler = transformCallback(({ payload: { key, down } }) => {
        window.__letGo = !down;
        if (!down) return;
        for (const end = performance.now() + 1700; performance.now() < end; );
        if (window.__tap) invoke("plugin:event|emit", { event: "pad", payload: { key, down: false } });
      });
      window.__tap = true;
      return invoke("plugin:event|listen", { event: "pad", handler });
    });
    await s.pad("South", true);
    await s.until(() => s.page.evaluate(() => window.__letGo === true));
    await pause(300);
    assert.equal((await calls(s, "uninstall")).length, 0, "a tap doesn't uninstall");
    assert.equal(await s.page.locator(".tv-details").count(), 1);
    await s.page.evaluate(() => (window.__tap = false));
    await hold(s, "South", async () => (await s.page.locator(".tv-details").count()) === 0);
    assert.equal((await calls(s, "uninstall")).length, 1, "a hold does, once");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Details of a game with an update: Update to the newest, which installs it", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { version: "0.7.0", lastPlayed: Date.now() - HOUR }) } });
  try {
    await toTab(s, "All");
    await toTile(s, "Test Port");
    await hintsSay(s, /Play[\s\S]*Update/);
    await details(s);
    await s.until(async () => (await buttons(s)).includes("Update to v1.0.0"));
    await toButton(s, "Update to v1.0.0");
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(PORT));
    // Updating: Play stays, Update disappears while downloading.
    await s.until(async () => !(await buttons(s)).some((b) => b.startsWith("Update")));
    await finish(s, PORT);
    await s.until(async () => (await s.app.execute(() => window.__files.installs["entry_test-port"].version)) === "1.0.0");
    await s.until(async () => !(await buttons(s)).some((b) => b.startsWith("Update")));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a failed download: Details says why and offers Install again; Downloads lists it with Retry", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Tampered Port");
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(TAMPERED));
    await failInstall(s, TAMPERED, "The server said no.");
    // TV mode says it didn't install.
    await s.page.locator(".tv-notice", { hasText: "Tampered Port didn't install" }).waitFor();
    await s.until(async () => /Retry/.test(await hints(s)));
    await details(s);
    await s.page.locator(".tv-details .tv-error", { hasText: "The server said no." }).waitFor();
    assert.equal((await buttons(s))[0], "Install");
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    await toPage(s, "Downloads");
    const row = s.page.locator(".tv-dl-row.failed");
    await row.waitFor();
    assert.match(await row.innerText(), /Tampered Port[\s\S]*The server said no\./);
    await hintsSay(s, /Retry/);
    // A retries.
    const before = (await requests(s)).length;
    await press(s, "South");
    await s.until(async () => (await requests(s)).length === before + 1);
    await s.page.locator(".tv-dl-row.active", { hasText: "Tampered Port" }).waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// The install queue, cancelling, Downloads

test("several Gets in a row install one at a time, in order; the ones waiting say so", async () => {
  const s = await tv();
  try {
    await toPage(s, "Discover");
    for (const title of ["Test Port", "Tampered Port", "Test Remake"]) {
      await toTile(s, title);
      await s.until(async () => /Get/.test(await hints(s)));
      await press(s, "South");
      await s.until(async () => !/Get/.test(await hints(s)));
    }
    await s.until(async () => (await requests(s)).length === 1);
    assert.deepEqual(await requests(s), [PORT]);
    // The tiles waiting: Cancel (hold) offered on them too.
    await hintsSay(s, /Downloads[\s\S]*Cancel\s*hold/i);
    await details(s);
    await s.page.locator(".tv-details-busy", { hasText: "Waiting to download…" }).waitFor();
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    await toPage(s, "Downloads");
    await s.page.locator(".tv-dl-row.active", { hasText: "Test Port" }).waitFor();
    const queued = s.page.locator(".tv-dl-row.queued");
    await s.until(async () => (await queued.count()) === 2);
    assert.deepEqual((await queued.locator("strong").allInnerTexts()), ["Tampered Port", "Test Remake"]);
    for (const text of await queued.allInnerTexts()) assert.match(text, /Waiting for the download ahead/);
    // Each starts only when the one before it is done.
    await finish(s, PORT);
    await s.until(async () => (await requests(s)).length === 2);
    assert.deepEqual(await requests(s), [PORT, TAMPERED]);
    assert.deepEqual(await underWay(s), [TAMPERED]);
    await finish(s, TAMPERED);
    await s.until(async () => (await requests(s)).length === 3);
    assert.deepEqual(await requests(s), [PORT, TAMPERED, REMAKE]);
    await finish(s, REMAKE);
    // Finished this session: each row says what's installed, newest first.
    await s.until(async () => (await s.page.locator(".tv-dl-row.done").count()) === 3);
    assert.deepEqual(await s.page.locator(".tv-dl-row.done strong").allInnerTexts(), ["Test Remake", "Tampered Port", "Test Port"]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Downloads lists the waiting downloads in the order they'll start, whatever the library's order", async () => {
  // In the library already, not installed, in the opposite order to the one they're got in.
  const s = await tv({ library: [item(REMAKE, "test-remake"), item(TAMPERED, "tampered-port"), item(PORT, "test-port")] });
  try {
    await toPage(s, "Discover");
    for (const title of ["Test Port", "Tampered Port", "Test Remake"]) {
      await toTile(s, title);
      await s.until(async () => /Install/.test(await hints(s)));
      await press(s, "South");
      await s.until(async () => !/Install/.test(await hints(s)));
    }
    await toPage(s, "Downloads");
    const queued = s.page.locator(".tv-dl-row.queued strong");
    await s.until(async () => (await queued.count()) === 2);
    const shown = await queued.allInnerTexts();
    await finish(s, PORT);
    await s.until(async () => (await requests(s)).length === 2);
    const started = (await requests(s))[1] === TAMPERED ? "Tampered Port" : "Test Remake";
    assert.equal(shown[0], started, `the first waiting row (${shown.join(", ")}) is the next to start`);
  } finally {
    await s.close();
  }
});

test("held X takes a waiting game out of the queue, and stops one downloading, whose next then starts", async () => {
  const s = await tv();
  try {
    await toPage(s, "Discover");
    for (const title of ["Test Port", "Tampered Port", "Test Remake"]) {
      await toTile(s, title);
      await press(s, "South");
      await s.until(async () => !/Get/.test(await hints(s)));
    }
    await s.until(async () => (await requests(s)).length === 1);
    // Test Remake, waiting: a tap of X does nothing to it.
    await toTile(s, "Test Remake");
    await hintsSay(s, /Cancel\s*hold/i);
    await press(s, "West");
    await pause(1500);
    await toPage(s, "Downloads");
    assert.equal(await s.page.locator(".tv-dl-row.queued").count(), 2);
    // Held on its row in Downloads: out of the queue.
    const row = (title) => s.page.locator(".tv-dl-row", { hasText: title });
    await toRow(s, "Test Remake");
    await hintsSay(s, /Cancel\s*hold/i);
    const took = await hold(s, "West", async () => (await row("Test Remake").count()) === 0);
    assert.ok(took >= 800, `held ${took} ms`);
    // Test Port, downloading: held X on its row stops it, and Tampered Port starts.
    await toRow(s, "Test Port");
    await hintsSay(s, /Cancel\s*hold/i);
    await hold(s, "West", async () => (await calls(s, "cancel_install")).length === 1);
    await s.until(async () => (await requests(s)).length === 2);
    assert.deepEqual(await requests(s), [PORT, TAMPERED]);
    await s.until(async () => (await row("Test Port").count()) === 0);
    await finish(s, TAMPERED);
    await pause(500);
    assert.deepEqual(await requests(s), [PORT, TAMPERED], "the one taken out of the queue never starts");
    // Both cancelled stay in the library, not installed: Discover has them to install.
    const f = await files(s);
    assert.deepEqual(f.installs, [TAMPERED]);
    assert.ok(f.library.includes(PORT) && f.library.includes(REMAKE));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("held X on a downloading tile stops it; Cancel isn't offered once it's installing", async () => {
  const s = await tv({ library: [item(PORT, "test-port")] });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Test Port");
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(PORT));
    await s.until(async () => /Cancel\s*hold/i.test(await hints(s)));
    // Unpacking: no Cancel.
    await s.emit("install-progress", { id: PORT, phase: "installing", received: 10, total: 10 });
    await s.until(async () => !/Cancel/.test(await hints(s)));
    await s.pad("West", true);
    await pause(1500);
    await s.pad("West", false);
    assert.equal((await calls(s, "cancel_install")).length, 0);
    // X there is Discover's own again: its Filter list, which B closes.
    await s.page.locator(".tv-dropdown").waitFor();
    await press(s, "East");
    await s.page.locator(".tv-dropdown").waitFor({ state: "detached" });
    // Its Downloads row: Installing…, and no Cancel either.
    await toPage(s, "Downloads");
    await s.page.locator(".tv-dl-row.active", { hasText: "Installing…" }).waitFor();
    await hintsLack(s, /Cancel/);
    await s.pad("West", true);
    await pause(1500);
    await s.pad("West", false);
    assert.equal((await calls(s, "cancel_install")).length, 0);
    // Downloading again (a progress event), Cancel is back; held on the tile, it stops.
    await s.emit("install-progress", { id: PORT, phase: "downloading", received: 5, total: 10 });
    await s.page.locator(".tv-dl-row.active", { hasText: "Downloading 50%" }).waitFor();
    await s.until(async () => /Cancel\s*hold/i.test(await hints(s)));
    // Its tile in All (Discover leaves out what the library's tabs have, once it's left).
    await press(s, "East");
    await s.until(async () => !(await selectedTab(s)).startsWith("Downloads"));
    await toTab(s, "All");
    await toTile(s, "Test Port");
    await hintsSay(s, /Downloads[\s\S]*Cancel\s*hold/i);
    await hold(s, "West", async () => (await calls(s, "cancel_install")).length === 1);
    // Stopped, not installed: remains in All as an uninstalled library tile offering Install.
    await toTile(s, "Test Port");
    await s.until(async () => /Install/.test(await hints(s)));
    assert.deepEqual((await files(s)).installs, []);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Cancel isn't offered on an installed or not-installed game, and X there opens the list it usually does", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await toTab(s, "All");
    await toTile(s, "Test Port");
    await hintsLack(s, /Cancel/);
    await press(s, "West");
    await s.page.locator(".tv-sort-list").waitFor();
    await press(s, "East");
    await s.page.locator(".tv-sort-list").waitFor({ state: "detached" });
    await toPage(s, "Discover");
    await toTile(s, "Tampered Port");
    await hintsLack(s, /Cancel/);
    await press(s, "West");
    await s.page.locator(".tv-dropdown").waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Downloads: Update all (X) updates every game, one at a time; focus stays on its row as rows move", async () => {
  const s = await tv({
    library: [item(PORT, "test-port"), item(TAMPERED, "tampered-port")],
    installs: { [PORT]: inst("test-port", { version: "0.7.0", lastPlayed: Date.now() - HOUR }), [TAMPERED]: inst("tampered-port", { version: "0.7.0" }) },
  });
  try {
    await updatesKnown(s, 2);
    await toPage(s, "Downloads");
    const updateAll = s.page.locator(".tv-dl-row.update-all");
    await updateAll.waitFor();
    assert.match(await updateAll.innerText(), /Update all[\s\S]*2 games have updates/);
    assert.match(await updateAll.getAttribute("class"), /focused/);
    await hintsSay(s, /Update all/);
    await press(s, "West");
    await s.until(async () => (await requests(s)).length === 1);
    await s.until(async () => (await updateAll.count()) === 0);
    // One updating, the other waiting its turn.
    await s.page.locator(".tv-dl-row.active").waitFor();
    await s.page.locator(".tv-dl-row.queued").waitFor();
    const second = await s.page.locator(".tv-dl-row.queued strong").innerText();
    // Focus on the waiting one, which stays on it as it moves up to downloading.
    await toRow(s, second);
    const [firstId] = await requests(s);
    await finish(s, firstId);
    await s.until(async () => (await requests(s)).length === 2);
    await s.page.locator(".tv-dl-row.active", { hasText: second }).waitFor();
    assert.match(await s.page.locator(".tv-dl-row.focused").innerText(), new RegExp(second));
    await finish(s, (await requests(s))[1]);
    await s.until(async () => (await s.app.execute(() => Object.values(window.__files.installs).every((i) => i.version === "1.0.0"))));
    assert.deepEqual(s.errors, []);
    // Updated this session: the finished rows say so, as a first install's do.
    await s.until(async () => (await s.page.locator(".tv-dl-row.done").count()) === 2, 3000).catch(() => {});
    assert.equal(await s.page.locator(".tv-dl-row.done").count(), 2, `an update that finished this session is listed as finished: rows now ${JSON.stringify(await s.page.locator(".tv-dl-row").allInnerTexts())}`);
  } finally {
    await s.close();
  }
});

test("Downloads: A plays a finished game, Y opens its Details, B goes back to the library", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Tampered Port");
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(TAMPERED));
    await toPage(s, "Downloads");
    // Downloading: A does nothing, Y is Details.
    await s.page.locator(".tv-dl-row.active.focused", { hasText: "Tampered Port" }).waitFor();
    await hintsLack(s, /Play/);
    await finish(s, TAMPERED);
    await s.page.locator(".tv-dl-row.done.focused", { hasText: "Installed v1.0.0" }).waitFor();
    await hintsSay(s, /Play[\s\S]*Details[\s\S]*Library/);
    await press(s, "South");
    await s.until(async () => (await calls(s, "launch")).length === 1);
    assert.equal((await calls(s, "launch"))[0].id, TAMPERED);
    await press(s, "North");
    await s.page.locator(".tv-details").waitFor();
    assert.equal(await s.page.locator(".tv-details").getAttribute("aria-label"), "Tampered Port");
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    assert.match(await selectedTab(s), /^Downloads/);
    await press(s, "East");
    await s.until(async () => !(await selectedTab(s)).startsWith("Downloads"));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// The questions an install asks, over TV mode

const asset = (filename, os = "windows", more = {}) => ({ id: filename, url: `https://example.com/${filename}`, filename, os, architecture: "x64", format: filename.split(".").pop(), checksum: `sha256:${"b".repeat(64)}`, ...more });
const releaseOf = (...assets) => [{ id: "release_1.0.0", version: "1.0.0", releasedAt: Date.UTC(2026, 0, 1), prerelease: false, assets }];
const reachable = (locator) => locator.evaluate((el) => el.closest("[inert]") === null);
const activeText = (s) => s.page.evaluate(() => document.activeElement?.textContent?.trim());
/** TV mode has the controller again: RB/LB change tab. */
async function tvHasController(s) {
  const was = await selectedTab(s);
  await press(s, was === "Discover" ? "RightTrigger2" : "LeftTrigger2");
  await s.until(async () => (await selectedTab(s)) !== was);
  await press(s, was === "Discover" ? "LeftTrigger2" : "RightTrigger2");
  await s.until(async () => (await selectedTab(s)) === was);
}

test("declining a release Quiver hasn't verified leaves the game as it was, and the next in the queue starts", async () => {
  const changed = (api) => api.setReleases("test-port", releaseOf(asset("Port-windows-x64.zip", "windows", { checksum: undefined, unverifiedChecksum: `sha256:${"a".repeat(64)}` })));
  const s = await tv({}, { config: { os: "windows", arch: "x64" }, prepare: changed });
  try {
    await toPage(s, "Discover");
    // Tampered Port downloading, then Test Port and Test Remake waiting behind it.
    for (const title of ["Tampered Port", "Test Port", "Test Remake"]) {
      await toTile(s, title);
      await press(s, "South");
      await s.until(async () => !/Get/.test(await hints(s)));
    }
    await s.until(async () => (await requests(s)).length === 1);
    await finish(s, TAMPERED);
    // Test Port's turn: its question, over TV mode, with the controller.
    const prompt = s.page.locator(".unverified-prompt");
    await prompt.waitFor();
    assert.equal(await reachable(prompt), true);
    await s.until(async () => (await activeText(s)) === "Cancel");
    // B is Cancel too.
    await press(s, "East");
    await prompt.waitFor({ state: "detached" });
    // Not stuck: Test Remake starts, and Test Port is in the library to install.
    await s.until(async () => (await requests(s)).length === 2);
    assert.deepEqual(await requests(s), [TAMPERED, REMAKE]);
    await toTile(s, "Test Port");
    await s.until(async () => /Install/.test(await hints(s)));
    await tvHasController(s);
    // Asked again: Install anyway with the d-pad and A, and it downloads once Test Remake is done.
    await toTile(s, "Test Port");
    await press(s, "South");
    await finish(s, REMAKE);
    await prompt.waitFor();
    await s.until(async () => (await activeText(s)) === "Cancel");
    await press(s, "DPadRight");
    await s.until(async () => (await activeText(s)) === "Install anyway");
    await press(s, "South");
    await prompt.waitFor({ state: "detached" });
    await s.until(async () => (await underWay(s)).includes(PORT));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a Windows installer's setup question opens over TV mode: Cancel or B leave it not installed, Run its setup installs it", async () => {
  const msi = (api) => api.setReleases("test-port", releaseOf(asset("Port-setup.msi")));
  const s = await tv({ library: [item(PORT, "test-port")] }, { config: { os: "windows", arch: "x64" }, prepare: msi });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Test Port");
    await press(s, "South");
    const prompt = s.page.locator(".setup-prompt");
    await prompt.waitFor();
    assert.equal(await reachable(prompt), true);
    assert.match(await prompt.innerText(), /Open Test Port's setup program\?/);
    await s.until(async () => (await activeText(s)) === "Run its setup");
    // Waiting on the player, the tile says so rather than downloading for ever.
    assert.equal(await s.page.locator(".tv-root.tv-asking").count(), 1);
    // B: not installed, nothing downloading.
    await press(s, "East");
    await prompt.waitFor({ state: "detached" });
    await s.until(async () => /Install/.test(await hints(s)));
    assert.equal((await requests(s)).length, 0);
    await tvHasController(s);
    // Cancel, by the d-pad and A.
    await toTile(s, "Test Port");
    await press(s, "South");
    await prompt.waitFor();
    await s.until(async () => (await activeText(s)) === "Run its setup");
    await press(s, "DPadRight");
    await s.until(async () => (await activeText(s)) === "Cancel");
    await press(s, "South");
    await prompt.waitFor({ state: "detached" });
    await s.until(async () => /Install/.test(await hints(s)));
    assert.equal((await requests(s)).length, 0);
    // Run its setup: it installs.
    await press(s, "South");
    await prompt.waitFor();
    await s.until(async () => (await activeText(s)) === "Run its setup");
    await press(s, "South");
    await prompt.waitFor({ state: "detached" });
    await s.until(async () => (await underWay(s)).includes(PORT));
    assert.equal(await s.app.execute(() => window.__installRequests[0].filename), "Port-setup.msi");
    await finish(s, PORT);
    await s.until(async () => (await files(s)).installs.includes(PORT));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a download that's a setup program asks over TV mode without holding up the queue: B keeps the file, and Details runs its setup later", async () => {
  const exe = (api) => api.setReleases("test-port", releaseOf(asset("Port.exe")));
  const s = await tv({ library: [item(PORT, "test-port")] }, { config: { os: "windows", arch: "x64" }, prepare: exe });
  const comesIn = () => s.app.execute((id) => (window.__installs.get(id).resolve({ keptSetup: { alone: true } }), window.__installs.delete(id)), PORT);
  const setups = async () => (await calls(s, "install")).filter((c) => c.request.kept);
  const setupEnds = (error) => s.app.execute(([id, error]) => (error ? window.__installs.get(id).reject(error) : window.__installs.get(id).resolve({ setup: true, installer: null }), window.__installs.delete(id)), [PORT, error]);
  try {
    await toPage(s, "Discover");
    for (const title of ["Test Port", "Test Remake"]) {
      await toTile(s, title);
      await press(s, "South");
      await s.until(async () => !/Get|Install/.test(await hints(s)));
    }
    await s.until(async () => (await underWay(s)).includes(PORT));
    await comesIn();
    const prompt = s.page.locator(".setup-prompt");
    await prompt.waitFor();
    assert.equal(await reachable(prompt), true);
    await s.until(async () => (await activeText(s)) === "Run its setup");
    // The next in the queue downloads meanwhile.
    await s.until(async () => (await underWay(s)).includes(REMAKE));
    // B keeps the file: nothing runs, and TV mode has the controller again.
    await press(s, "East");
    await prompt.waitFor({ state: "detached" });
    await tvHasController(s);
    assert.deepEqual(await setups(), []);
    // Downloads has nothing to play: A runs its setup.
    await toPage(s, "Downloads");
    await toRow(s, "Test Port");
    await hintsSay(s, /Run its setup/);
    assert.doesNotMatch(await hints(s), /Play/);
    await press(s, "RightTrigger2");
    await s.until(async () => !/^(Discover|Downloads)/.test(await selectedTab(s)));
    // Its tile's Play in the library asks again; Keep the file with the d-pad and A.
    await toTab(s, "All");
    await toTile(s, "Test Port");
    await s.until(async () => /Play/.test(await hints(s)));
    await press(s, "South");
    await prompt.waitFor();
    await s.until(async () => (await activeText(s)) === "Run its setup");
    await press(s, "DPadRight");
    await s.until(async () => (await activeText(s)) === "Keep the file");
    await press(s, "South");
    await prompt.waitFor({ state: "detached" });
    assert.deepEqual(await calls(s, "launch"), []);
    // Details says so, and its button runs it: closed the first time, installed the second.
    await toTile(s, "Test Port");
    await details(s);
    assert.match(await s.page.locator(".tv-details-setup").innerText(), /setup program, and it hasn't run yet/);
    assert.match(await s.page.locator(".tv-details-facts").innerText(), /^downloaded\s/im);
    assert.doesNotMatch(await s.page.locator(".tv-details-facts").innerText(), /installed/i);
    assert.ok(!(await buttons(s)).includes("Play"));
    await toButton(s, "Run its setup");
    await press(s, "South");
    await s.until(async () => (await setups()).length === 1);
    await setupEnds("cancelled");
    await s.until(async () => (await buttons(s)).includes("Run its setup"));
    await toButton(s, "Run its setup");
    await press(s, "South");
    await s.until(async () => (await setups()).length === 2);
    await setupEnds();
    await s.until(async () => (await buttons(s))[0] === "Play");
    assert.equal(await s.page.locator(".tv-details-setup").count(), 0);
    assert.match(await s.page.locator(".tv-details-facts").innerText(), /^installed\s/im);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a setup program kept for an update: Details plays the version there, runs it, or hears it's installed", async () => {
  const keptSetup = { as: { version: "2.0.0", releasedAt: Date.now(), executables: [], filename: "Port.exe", checksum: "sha256:b" }, asset: { id: "Port.exe", url: "https://example.com/Port.exe", os: "windows", architecture: "x64" }, filesToAdd: [] };
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { releasedAt: 1, keptSetup }) } }, { config: { os: "windows", arch: "x64" } });
  try {
    await toTile(s, "Test Port");
    await details(s);
    assert.match(await s.page.locator(".tv-details-setup").innerText(), /v2\.0\.0 is a setup program[\s\S]*Play starts the version you have/);
    assert.match(await s.page.locator(".tv-details-facts").innerText(), /^installed\s+v1\.0\.0/im);
    assert.deepEqual((await buttons(s)).slice(0, 3), ["Play", "Run its setup", "I've installed it"]);
    await toButton(s, "I've installed it");
    await press(s, "South");
    await s.page.locator(".tv-details-setup").waitFor({ state: "detached" });
    await s.until(async () => (await calls(s, "mark_version")).at(-1)?.version === "2.0.0");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a release with several files for this computer: TV mode's own Which download?, with the d-pad, A and B", async () => {
  const two = (api) => api.setReleases("test-port", releaseOf(asset("Port-linux-a.zip", "linux"), asset("Port-linux-b.zip", "linux")));
  const s = await tv({ library: [item(PORT, "test-port")] }, { prepare: two });
  try {
    await toPage(s, "Discover");
    // Queued behind it, to see a cancelled pick doesn't hold the queue up.
    await toTile(s, "Tampered Port");
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(TAMPERED));
    await toTile(s, "Test Port");
    await press(s, "South");
    await finish(s, TAMPERED);
    const picker = s.page.locator('.tv-dialog-backdrop[aria-label="Choose a download"]');
    await picker.waitFor();
    assert.equal(await reachable(picker), true);
    assert.deepEqual(await picker.locator(".tv-asset-list li span").allInnerTexts(), ["Port-linux-a.zip", "Port-linux-b.zip"]);
    await hintsSay(s, /Download this[\s\S]*Cancel/);
    assert.match(await picker.locator("li.focused").innerText(), /Port-linux-a\.zip/);
    // B: no download, and nothing stuck.
    await press(s, "East");
    await picker.waitFor({ state: "detached" });
    await s.until(async () => /Install/.test(await hints(s)));
    assert.deepEqual(await underWay(s), []);
    // Again: down to the second, A downloads it.
    await press(s, "South");
    await picker.waitFor();
    await press(s, "DPadDown");
    await s.until(async () => /Port-linux-b\.zip/.test(await picker.locator("li.focused").innerText()));
    await press(s, "DPadDown");
    await press(s, "South");
    await picker.waitFor({ state: "detached" });
    await s.until(async () => (await underWay(s)).includes(PORT));
    assert.equal(await s.app.execute(() => window.__installRequests.at(-1).filename), "Port-linux-b.zip");
    await finish(s, PORT);
    await s.until(async () => (await files(s)).installs.includes(PORT));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a release with only other systems' files says there's no download in TV mode, and doesn't ask which", async () => {
  const others = (api) => api.setReleases("test-port", releaseOf(asset("Port-linux.tar.gz", "linux"), asset("Port-macos.zip", "macos")));
  const s = await tv({ library: [item(PORT, "test-port")] }, { config: { os: "windows", arch: "x64" }, prepare: others });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Test Port");
    await press(s, "South");
    await s.page.getByText("This release has no download for your computer.").first().waitFor();
    assert.equal(await s.page.locator('[aria-label="Choose a download"]').count(), 0);
    assert.equal((await calls(s, "install")).length, 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Which download? in TV mode says device, not computer, on Android", async () => {
  for (const [files, says] of [
    [[asset("Port-a.apk", "android"), asset("Port-b.apk", "android")], "Test Port v1.0.0 has more than one file for your device."],
    [[asset("Port-a.zip", "unknown"), asset("Port-b.zip", "unknown")], "None of Test Port v1.0.0's files are marked for your device. If you know which one runs on it, pick it."],
  ]) {
    const s = await tv(
      { library: [item(PORT, "test-port")] },
      { config: { os: "android", arch: "x64" }, prepare: (api) => (api.setReleases("test-port", releaseOf(...files)), api.setEntry("test-port", { supportedOS: ["android"] })) },
    );
    try {
      await toPage(s, "Discover");
      await toTile(s, "Test Port");
      await press(s, "South");
      const picker = s.page.locator('.tv-dialog-backdrop[aria-label="Choose a download"]');
      await picker.getByText(says).waitFor();
      assert.doesNotMatch(await picker.innerText(), /computer/);
    } finally {
      await s.close();
    }
  }
});

test("Which download? in TV mode shows VirusTotal status, expands Show all files, and never mounts desktop ChooseFile", async () => {
  const mixed = (api) =>
    api.setReleases(
      "test-port",
      releaseOf(
        { ...asset("Port-linux-a.zip", "linux"), scan: { verdict: "warning", engines: "2/70" } },
        asset("Port-linux-b.zip", "linux"),
        asset("Port-windows.zip", "windows"),
      ),
    );
  const s = await tv({ library: [item(PORT, "test-port")] }, { prepare: mixed });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Test Port");
    await press(s, "South");
    const picker = s.page.locator('.tv-dialog-backdrop[aria-label="Choose a download"]');
    await picker.waitFor();
    // Desktop ChooseFile must not mount while TV mode is open.
    assert.equal(await s.page.locator(".tv-desktop [role='dialog']").count(), 0);
    // Shows the 2 Linux assets (with VirusTotal warning metadata) plus "Show all files".
    assert.deepEqual(await picker.locator(".tv-asset-list li span").allInnerTexts(), ["Port-linux-a.zip", "Port-linux-b.zip", "Show all files"]);
    assert.match(await picker.locator(".tv-asset-list li").first().innerText(), /VirusTotal warning \(2\/70\)/);
    // Navigate down to "Show all files" and press A to reveal the Windows asset.
    await press(s, "DPadDown");
    await press(s, "DPadDown");
    await s.until(async () => /Show all files/.test(await picker.locator("li.focused").innerText()));
    await press(s, "South");
    await s.until(async () => (await picker.locator(".tv-asset-list li span").allInnerTexts()).includes("Port-windows.zip"));
    assert.deepEqual(await picker.locator(".tv-asset-list li span").allInnerTexts(), ["Port-linux-a.zip", "Port-linux-b.zip", "Port-windows.zip"]);
    await press(s, "East");
    await picker.waitFor({ state: "detached" });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Play on a game that needs the player's own copy: Play without it starts it, from the controller", async () => {
  const needsCopy = (api) =>
    api.setEntry("test-port", {
      launcher: { folderName: "test-port", filesToAdd: ["portable.txt"], setupFiles: [{ id: "rom", label: "Test Port ROM", accepted: [], destination: "baserom.z64" }] },
    });
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } }, { prepare: needsCopy });
  try {
    await toTab(s, "All");
    await toTile(s, "Test Port");
    await press(s, "South");
    const prompt = s.page.locator(".own-copy-prompt");
    await prompt.waitFor();
    assert.equal(await reachable(prompt), true);
    await s.until(async () => (await activeText(s)) === "Choose a file…");
    await press(s, "DPadRight");
    await s.until(async () => (await activeText(s)) === "Play without it");
    await press(s, "South");
    await prompt.waitFor({ state: "detached" });
    await s.until(async () => (await calls(s, "launch")).length === 1);
    await tvHasController(s);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Get with Ask where to install on: the folder question opens over TV mode, where the controller reaches it", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) }, settings: { askWhereToInstall: true } });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Tampered Port");
    await press(s, "South");
    const place = s.page.locator(".place-app");
    await place.waitFor({ state: "attached" });
    assert.equal(await reachable(place), true, "the folder question is reachable, not under the inert desktop");
  } finally {
    await s.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// Play with an update waiting (updates/PlayFlow.tsx)

const outdated = (more = {}) => ({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { version: "0.7.0", lastPlayed: Date.now() - HOUR }) }, ...more });
const prompt = (s) => s.page.locator(".tv-dialog-backdrop", { hasText: "Update available" });
/** A on Home's first tile (Recently played): Test Port. */
async function playFromHome(s) {
  await s.page.locator(".tv-tile.focused").waitFor();
  assert.equal(await focusedTile(s), "Test Port");
  await press(s, "South");
}

test("Play with an update: the question says from what to what; Play without updating starts the installed one", async () => {
  const s = await tv(outdated());
  try {
    await updatesKnown(s);
    await playFromHome(s);
    await prompt(s).waitFor();
    assert.match(await prompt(s).locator(".tv-dialog-delta").innerText(), /v0\.7\.0\s*→\s*v1\.0\.0/);
    assert.deepEqual(await prompt(s).locator(".tv-dialog-buttons button").allInnerTexts(), ["Update & play", "Update", "Play without updating", "Skip this version", "Cancel"]);
    await hintsSay(s, /Update & play[\s\S]*Update[\s\S]*Play without updating[\s\S]*Skip this version[\s\S]*Cancel/);
    await press(s, "North");
    await prompt(s).waitFor({ state: "detached" });
    await s.until(async () => (await calls(s, "launch")).length === 1);
    assert.equal((await requests(s)).length, 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Play with an update: the question has the notes of the version it offers, with the 48-hour wait on or off", async () => {
  const day = (month) => Date.UTC(2026, month, 1);
  const release = (version, month) => ({
    id: `rel_${version}`, version, releasedAt: day(month), prerelease: false, notes: `What's in ${version}.`,
    assets: [{ id: version, url: `https://example.com/Port-${version}.zip`, filename: `Port-${version}.zip`, os: "windows", architecture: "x64", format: "zip", checksum: `sha256:${"a".repeat(64)}` }],
  });
  const { id: releaseId, ...newest } = release("2.0.0", 2);
  const waiting = { ...newest, releaseId, state: "unverified", reasons: [], checkEndsAt: Date.now() + 36 * HOUR };
  const cases = [
    { name: "wait off", appUpdates: "newest", offered: "2.0.0" },
    { name: "wait off, the site's history without the version yet", appUpdates: "newest", offered: "2.0.0", unlisted: true },
    // The mock's verified release is 1.0.0.
    { name: "wait on", appUpdates: "wait", offered: "1.0.0" },
  ];
  for (const { name, appUpdates, offered, unlisted } of cases) {
    const s = await tv(outdated({ settings: { appUpdates } }), {
      config: { os: "windows", arch: "x64" },
      prepare(api) {
        api.setEntry("test-port", { lastReleaseVersion: "2.0.0", lastReleaseAt: day(2) });
        api.setReleases("test-port", [release("1.0.0", 0), release("0.7.0", -12)]);
        api.setUnverified("test-port", [waiting]);
      },
    });
    try {
      // The verified release can show as the update first, until the check for a newer one is back.
      await s.page.getByText(`v0.7.0 → v${offered}`).first().waitFor();
      if (unlisted) s.api.setUnverified("test-port", []);
      const answered = s.page.waitForResponse(/\/apps\/test-port\/release/);
      await playFromHome(s);
      await prompt(s).waitFor();
      assert.match(await prompt(s).locator(".tv-dialog-delta").innerText(), new RegExp(`v0\\.7\\.0\\s*→\\s*v${offered}`), name);
      await answered;
      const notes = prompt(s).locator(".tv-dialog-notes li");
      if (unlisted) await pause(300);
      else await notes.first().waitFor();
      assert.deepEqual(await notes.allInnerTexts(), unlisted ? [] : [`What's in ${offered}.`], name);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  }
});

test("Play with an update: Skip this version plays, and the update isn't offered again", async () => {
  const s = await tv(outdated());
  try {
    await s.page.locator(".tv-shelf h3", { hasText: "Updates available" }).waitFor();
    await playFromHome(s);
    await prompt(s).waitFor();
    await press(s, "Start");
    await prompt(s).waitFor({ state: "detached" });
    await s.until(async () => (await calls(s, "launch")).length === 1);
    assert.equal(await s.app.execute(() => window.__files.installs["entry_test-port"].declined), "1.0.0");
    await s.page.locator(".tv-shelf h3", { hasText: "Updates available" }).waitFor({ state: "detached" });
    await hintsLack(s, /Update/);
    // The next Play doesn't ask.
    await press(s, "South");
    await s.until(async () => (await calls(s, "launch")).length === 2);
    assert.equal(await prompt(s).count(), 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Play with an update: Cancel does nothing; Update downloads it without starting the game", async () => {
  const s = await tv(outdated());
  try {
    await updatesKnown(s);
    await playFromHome(s);
    await prompt(s).waitFor();
    await press(s, "East");
    await prompt(s).waitFor({ state: "detached" });
    await pause(500);
    assert.equal((await calls(s, "launch")).length, 0);
    assert.equal((await requests(s)).length, 0);
    await press(s, "South");
    await prompt(s).waitFor();
    await press(s, "West");
    await prompt(s).waitFor({ state: "detached" });
    await s.until(async () => (await underWay(s)).includes(PORT));
    await finish(s, PORT);
    await s.until(async () => (await s.app.execute(() => window.__files.installs["entry_test-port"].version)) === "1.0.0");
    await pause(500);
    assert.equal((await calls(s, "launch")).length, 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Play with an update: Update & play updates, then starts it; B meanwhile lets it update without starting", async () => {
  const s = await tv(outdated());
  try {
    await updatesKnown(s);
    await playFromHome(s);
    await prompt(s).waitFor();
    await press(s, "South");
    const updating = s.page.locator(".tv-dialog-backdrop", { hasText: "Updating to v1.0.0…" });
    await updating.waitFor();
    await hintsSay(s, /Don't start it/);
    await s.until(async () => (await underWay(s)).includes(PORT));
    assert.equal((await calls(s, "launch")).length, 0);
    await finish(s, PORT);
    await updating.waitFor({ state: "detached" });
    await s.until(async () => (await calls(s, "launch")).length === 1);
    assert.equal(await s.app.execute(() => window.__files.installs["entry_test-port"].version), "1.0.0");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
  // B while it updates: no game started after.
  const s2 = await tv(outdated());
  try {
    await updatesKnown(s2);
    await playFromHome(s2);
    await prompt(s2).waitFor();
    await press(s2, "South");
    const updating = s2.page.locator(".tv-dialog-backdrop", { hasText: "Updating to v1.0.0…" });
    await updating.waitFor();
    await s2.until(async () => (await underWay(s2)).includes(PORT));
    await press(s2, "East");
    await updating.waitFor({ state: "detached" });
    await finish(s2, PORT);
    await s2.until(async () => (await s2.app.execute(() => window.__files.installs["entry_test-port"].version)) === "1.0.0");
    await pause(500);
    assert.equal((await calls(s2, "launch")).length, 0);
    assert.deepEqual(s2.errors, []);
  } finally {
    await s2.close();
  }
});

test("Play with an update: Update & play when the update fails offers to play the installed version", async () => {
  const s = await tv(outdated());
  try {
    await updatesKnown(s);
    await playFromHome(s);
    await prompt(s).waitFor();
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(PORT));
    await failInstall(s, PORT, "The server said no.");
    const failed = s.page.locator(".tv-dialog-backdrop", { hasText: "Update failed" });
    await failed.waitFor();
    assert.match(await failed.innerText(), /The server said no\./);
    await hintsSay(s, /Play v0\.7\.0[\s\S]*Back/);
    await press(s, "South");
    await failed.waitFor({ state: "detached" });
    await s.until(async () => (await calls(s, "launch")).length === 1);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

/** Home with Test Port's update check answered by `answer`, once the launcher has asked. */
async function checkedBy(answer, { state = outdated(), list = "releases", ...options } = {}) {
  let asked = false;
  // The list that says whether the newer release is an update here.
  const beforeLoad = (page) => page.route(`**/api/v1/apps/test-port/${list}?*`, (route) => ((asked = true), answer(route)));
  const s = await tv(state, { ...options, beforeLoad });
  return closedUnless(s, async () => {
    await s.until(() => asked);
    await s.page.locator(".tv-tile.focused").waitFor();
  });
}
/** `s` once `setUp` is done with it; closed if that fails, as no test has it yet to close. */
async function closedUnless(s, setUp) {
  try {
    await setUp();
    return s;
  } catch (e) {
    await s.close();
    throw e;
  }
}
/** A check that answers once told to. */
function heldCheck() {
  let answer;
  const ready = new Promise((r) => (answer = r));
  return { answer, check: async (route) => (await ready, route.continue().catch(() => {})) };
}
/** Play's limit on waiting for a check goes by these: stopped, so a game that starts didn't reach it. `passes` moves it on. */
async function stopLimit(s) {
  await s.page.clock.setFixedTime(Date.now());
  await s.app.execute(() => {
    const at = performance.now();
    window.__passed = 0;
    performance.now = () => at + window.__passed;
  });
}
const passes = (s, ms) => s.app.execute((ms) => void (window.__passed = ms), ms);
const launched = async (s) => (await calls(s, "launch")).length;
const updateFound = (s, version = "1.0.0") => s.until(async () => (await s.app.execute(() => window.__files.catalog?.["entry_test-port"]?.forHere?.release?.version)) === version);

test("Play while its update check is under way waits for the answer: the question when there is one, else the game", async () => {
  for (const update of [true, false]) {
    const { answer, check } = heldCheck();
    const s = await checkedBy(check, update ? {} : { prepare: (api) => api.setReleases("test-port", [{ id: "r", version: "1.0.0", releasedAt: Date.now(), prerelease: false, assets: [] }]) });
    try {
      await stopLimit(s);
      await playFromHome(s);
      // Pressed again meanwhile, it's still one Play.
      await press(s, "South");
      await pause(200);
      assert.equal(await launched(s), 0);
      answer();
      if (update) {
        await prompt(s).waitFor();
        assert.equal(await launched(s), 0);
      } else {
        await s.until(async () => (await launched(s)) > 0);
        await pause(300);
        assert.equal(await launched(s), 1);
        assert.equal(await prompt(s).count(), 0);
      }
      assert.deepEqual(s.errors, []);
    } finally {
      answer();
      await s.close();
    }
  }
});

test("Play right after a move on Home waits for the update check of the game moved to", async () => {
  const { answer, check } = heldCheck();
  // Tampered Port first, with no update to wait for, and Test Port, whose check is under way, after it.
  const state = {
    library: [item(PORT, "test-port"), item(TAMPERED, "tampered-port")],
    installs: { [PORT]: inst("test-port", { version: "0.7.0", lastPlayed: Date.now() - 2 * HOUR }), [TAMPERED]: inst("tampered-port", { lastPlayed: Date.now() - HOUR }) },
  };
  const s = await checkedBy(check, { state });
  try {
    await stopLimit(s);
    await s.page.locator('.tv-shelf.active .tv-tile[aria-label="Test Port"]').waitFor();
    // The edge: nothing moves, but the controller is in use.
    await press(s, "DPadLeft");
    await hintsSay(s, /Play/);
    await s.until(async () => (await focusedTile(s)) === "Tampered Port");
    // Both in one trip to the page, with no time to draw between them.
    await s.page.evaluate(() => {
      for (const key of ["DPadRight", "South"])
        for (const down of [true, false]) window.__TAURI_INTERNALS__.invoke("plugin:event|emit", { event: "pad", payload: { key, down } });
    });
    await s.until(async () => (await focusedTile(s)) === "Test Port");
    assert.equal(await launched(s), 0);
    answer();
    await prompt(s).waitFor();
    assert.match(await prompt(s).innerText(), /Test Port/);
    assert.equal(await launched(s), 0);
    assert.deepEqual(s.errors, []);
  } finally {
    answer();
    await s.close();
  }
});

test("Play pressed again just as the question it waited for comes up doesn't answer it", async () => {
  const { answer, check } = heldCheck();
  const s = await checkedBy(check);
  try {
    await stopLimit(s);
    await playFromHome(s);
    // On the page but not drawn yet: Enter, as A, reaches it at once.
    await s.app.execute(() => {
      const seen = new MutationObserver(() => {
        if (!document.querySelector(".tv-dialog-backdrop")) return;
        seen.disconnect();
        for (const type of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
        window.__pressedAgain = true;
      });
      seen.observe(document.body, { childList: true, subtree: true });
    });
    answer();
    await prompt(s).waitFor();
    await s.until(() => s.app.execute(() => window.__pressedAgain));
    await pause(300);
    assert.equal(await prompt(s).count(), 1);
    assert.deepEqual(await requests(s), []);
    assert.equal(await launched(s), 0);
    // Once it's on the screen, A answers it.
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(PORT));
  } finally {
    answer();
    await s.close();
  }
});

test("Play waiting for its update check is called off by whatever the player does next, or a game that starts", async () => {
  const other = { [TAMPERED]: inst("tampered-port", { lastPlayed: Date.now() - 2 * HOUR }) };
  const state = { library: [item(PORT, "test-port"), item(TAMPERED, "tampered-port")], installs: { ...outdated().installs, ...other } };
  const next = {
    "another game": (s) => press(s, "DPadRight"),
    // Playwright's own mouse never says how far it moved, which TV mode goes by.
    "the mouse on another game": (s) =>
      s.page.locator('.tv-tile[aria-label="Tampered Port"]').first().evaluate((el) => el.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, movementX: 5, movementY: 0 }))),
    Discover: (s) => press(s, "RightTrigger2"),
    Details: (s) => press(s, "North"),
    "another tab, by mouse": (s) => s.page.locator(".tv-tab", { hasText: "All" }).click(),
    "another window in front": async (s) => {
      for (const front of [false, true]) await s.app.execute((front) => window.dispatchEvent(new Event(front ? "focus" : "blur")), front);
    },
    "a game that started": (s) => s.emit("app-started", TAMPERED),
  };
  for (const [what, act] of Object.entries(next)) {
    const { answer, check } = heldCheck();
    const s = await checkedBy(check, { state });
    try {
      await s.page.locator('.tv-tile[aria-label="Tampered Port"]').first().waitFor();
      await stopLimit(s);
      await playFromHome(s);
      await act(s);
      answer();
      await updateFound(s);
      await passes(s, 5000);
      await pause(300);
      assert.equal(await prompt(s).count(), 0, `no question after ${what}`);
      assert.equal(await launched(s), 0, `nothing starts after ${what}`);
    } finally {
      answer();
      await s.close();
    }
  }
});

test("Play from Details waiting for its update check: Back calls it off", async () => {
  const s = await checkedBy(() => {});
  try {
    await stopLimit(s);
    await details(s);
    await s.until(async () => (await focusedButton(s)) === "Play");
    await press(s, "South");
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    await passes(s, 5000);
    await pause(300);
    assert.equal(await launched(s), 0);
    // Play again is a new Play, with its own wait.
    await press(s, "South");
    await pause(200);
    assert.equal(await launched(s), 0);
    await passes(s, 6000);
    await s.until(async () => (await launched(s)) === 1);
  } finally {
    await s.close();
  }
});

const updating = (s) => s.page.locator(".tv-dialog-backdrop", { hasText: "Updating to v1.0.0…" });
/** Play pressed during the check, which finds an update that starts by itself: Play waits for it. */
async function joined(state = outdated({ settings: { autoUpdates: true } })) {
  const { answer, check } = heldCheck();
  const s = await checkedBy(check, { state });
  return closedUnless(s, async () => {
    await stopLimit(s);
    await playFromHome(s);
    answer();
    await updating(s).waitFor();
    await s.until(async () => (await underWay(s)).includes(PORT));
    await pause(300);
    assert.equal(await launched(s), 0);
    assert.deepEqual(await requests(s), [PORT]);
  });
}
const updated = (s) => s.until(async () => (await s.app.execute(() => window.__files.installs["entry_test-port"].version)) === "1.0.0");

test("Play waiting for its update check joins the update that starts by itself: one install, then the game", async () => {
  // Set for the one game, and for all of them.
  const own = outdated({ installs: { [PORT]: inst("test-port", { version: "0.7.0", updates: "auto", lastPlayed: Date.now() - HOUR }) } });
  const all = outdated({ settings: { autoUpdates: true } });
  for (const state of [own, all]) {
    const s = await joined(state);
    try {
      await finish(s, PORT);
      await s.until(async () => (await launched(s)) === 1);
      assert.equal(await s.app.execute(() => window.__files.installs["entry_test-port"].version), "1.0.0");
      assert.deepEqual(await requests(s), [PORT]);
      assert.equal(await prompt(s).count(), 0);
    } finally {
      await s.close();
    }
  }
  const failing = await joined(own);
  try {
    await failInstall(failing, PORT, "The server said no.");
    const failed = failing.page.locator(".tv-dialog-backdrop", { hasText: "Update failed" });
    await failed.waitFor();
    assert.equal(await launched(failing), 0);
    await press(failing, "South");
    await failing.until(async () => (await launched(failing)) === 1);
  } finally {
    await failing.close();
  }
  const left = await joined(own);
  try {
    await press(left, "East");
    await updating(left).waitFor({ state: "detached" });
    await finish(left, PORT);
    await updated(left);
    await pause(300);
    assert.equal(await launched(left), 0);
  } finally {
    await left.close();
  }
});

test("Play that joined an update is dropped when TV mode is left, with nothing left running", async () => {
  const s = await joined();
  try {
    await s.page.locator(".tv-status-exit").evaluate((el) => el.click());
    await s.page.locator(".tv-root").waitFor({ state: "detached" });
    // The timers set with no delay from here on: a loop that waits for something sets one after another.
    const loops = async () => {
      await s.app.execute(() => {
        const set = window.setTimeout;
        window.__loops ??= ((window.setTimeout = (run, ms, ...args) => (ms || window.__loops.n++, set(run, ms, ...args))), { n: 0 });
      });
      await pause(300);
      await s.app.execute(() => void (window.__loops.n = 0));
      await pause(700);
      return s.app.execute(() => window.__loops.n);
    };
    assert.equal(await loops(), 0, "while it updates");
    await finish(s, PORT);
    await updated(s);
    assert.equal(await loops(), 0, "once it's updated");
    assert.equal(await launched(s), 0);
  } finally {
    await s.close();
  }
});

test("Play that joined an update is dropped when another game starts meanwhile", async () => {
  const other = await joined();
  try {
    await other.emit("app-started", TAMPERED);
    await updating(other).waitFor({ state: "detached" });
    await finish(other, PORT);
    await updated(other);
    await pause(300);
    assert.equal(await launched(other), 0);
  } finally {
    await other.close();
  }
});

const twoFiles = (api) => api.setReleases("test-port", [{ id: "release_1.0.0", version: "1.0.0", releasedAt: Date.UTC(2026, 0, 2), prerelease: false, assets: [asset("Port-A-linux.zip", "linux"), asset("Port-B-linux.zip", "linux")] }]);
for (const question of [true, false])
  test(`Update & play starts nothing when the player then ${question ? "backs out of the file question" : "stops the download"}`, async () => {
    const s = await tv(outdated(), question ? { prepare: twoFiles } : {});
    try {
      await updatesKnown(s);
      await playFromHome(s);
      await prompt(s).waitFor();
      await press(s, "South");
      if (question) {
        const files = s.page.locator(".tv-dialog-backdrop", { hasText: "Which download?" });
        await files.waitFor();
        await press(s, "East");
        await files.waitFor({ state: "detached" });
      } else {
        await s.until(async () => (await underWay(s)).includes(PORT));
        await failInstall(s, PORT, "cancelled");
      }
      await updating(s).waitFor({ state: "detached" });
      await pause(500);
      assert.equal(await launched(s), 0);
      assert.equal(await s.page.locator(".tv-dialog-backdrop").count(), 0);
      assert.equal(await s.app.execute(() => window.__files.installs["entry_test-port"].version), "0.7.0");
    } finally {
      await s.close();
    }
  });

test("Play waiting for its update check asks when the update that started by itself needs the player's choice", async () => {
  const { answer, check } = heldCheck();
  const s = await checkedBy(check, {
    state: outdated({ settings: { autoUpdates: true } }),
    prepare: (api) => api.setReleases("test-port", [{ id: "release_1.0.0", version: "1.0.0", releasedAt: Date.UTC(2026, 0, 2), prerelease: false, assets: [asset("Port-A-linux.zip", "linux"), asset("Port-B-linux.zip", "linux")] }]),
  });
  try {
    await stopLimit(s);
    await playFromHome(s);
    answer();
    await prompt(s).waitFor();
    assert.equal(await launched(s), 0);
    assert.deepEqual(await requests(s), []);
  } finally {
    answer();
    await s.close();
  }
});

test("Play lets go of a game that still says it's updating with no update under way: nothing starts, and TV mode carries on", async () => {
  const { answer, check } = heldCheck();
  const s = await checkedBy(check);
  try {
    await stopLimit(s);
    await playFromHome(s);
    // Progress of an install that isn't there: nothing ever ends it.
    await s.emit("install-progress", { id: PORT, phase: "downloading", received: 5, total: 10 });
    await s.page.locator(".tv-tab", { hasText: "Downloads" }).locator("span", { hasText: /^1$/ }).waitFor();
    answer();
    await updateFound(s);
    await passes(s, 5000);
    await pause(300);
    // Looking again without end, React gives up and the whole launcher is its "hit a problem" page.
    assert.equal(await s.page.getByText("Quiver Launcher hit a problem").count(), 0);
    assert.equal(await launched(s), 0);
    assert.equal(await s.page.locator(".tv-dialog-backdrop").count(), 0);
    await toPage(s, "Discover");
  } finally {
    answer();
    await s.close();
  }
});

const newest = (install = {}) => ({ ...portInstalled(), installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR, ...install }) }, settings: { appUpdates: "newest" } });
const newestIs = (version, at = Date.now() - HOUR) => (api) => (checking()(api), api.setEntry("test-port", { lastReleaseVersion: version, lastReleaseAt: at }));

test("Play waits the same way for a release still being checked, with Newest right away", async () => {
  const { answer, check } = heldCheck();
  const s = await checkedBy(check, { state: newest(), list: "release-history", prepare: newestIs("v1.1.0") });
  try {
    await stopLimit(s);
    await playFromHome(s);
    await pause(200);
    assert.equal(await launched(s), 0);
    answer();
    await prompt(s).waitFor();
    assert.match(await prompt(s).locator(".tv-dialog-delta").innerText(), /v1\.0\.0\s*→\s*v1\.1\.0/);
    assert.equal(await launched(s), 0);
    assert.deepEqual(s.errors, []);
  } finally {
    answer();
    await s.close();
  }
});

test("Play with Newest right away doesn't wait to hear about a release the player skipped, or one older than theirs", async () => {
  for (const [state, prepare] of [
    [newest({ declined: "1.1.0" }), newestIs("v1.1.0")],
    [newest({ releasedAt: Date.UTC(2026, 0, 2) }), newestIs("v0.9.0", Date.UTC(2026, 0, 1))],
  ]) {
    const s = await checkedBy(() => {}, { state, list: "release-history", prepare });
    try {
      await stopLimit(s);
      await playFromHome(s);
      await s.until(async () => (await launched(s)) === 1, 4000);
      assert.equal(await prompt(s).count(), 0);
    } finally {
      await s.close();
    }
  }
});

test("Play waits a second at most for its update check to answer", async () => {
  const s = await checkedBy(() => {});
  try {
    await stopLimit(s);
    await playFromHome(s);
    await passes(s, 999);
    await pause(300);
    assert.equal(await launched(s), 0);
    await passes(s, 1000);
    await s.until(async () => (await launched(s)) === 1, 4000);
    assert.equal(await prompt(s).count(), 0);
  } finally {
    await s.close();
  }
});

test("Play's wait for its update check isn't longer when the computer's clock is set back", async () => {
  const s = await checkedBy(() => {});
  try {
    await playFromHome(s);
    await s.page.clock.setFixedTime(Date.now() - 60_000);
    await s.until(async () => (await launched(s)) === 1, 5000);
  } finally {
    await s.close();
  }
});

test("Play starts the game as soon as its update check fails or is refused, without waiting out the limit", async () => {
  for (const answer of [(route) => route.abort("internetdisconnected"), (route) => route.fulfill({ status: 429, json: { error: { code: "RATE_LIMITED", message: "Too many requests" } } })]) {
    const s = await checkedBy(answer);
    try {
      await stopLimit(s);
      await playFromHome(s);
      await s.until(async () => (await launched(s)) === 1, 4000);
      assert.equal(await prompt(s).count(), 0);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  }
});

test("Play offline asks about an update found the last time, and starts a game with none", async () => {
  const last = await tv(outdated());
  let catalog;
  try {
    await last.page.locator(".tv-shelf h3", { hasText: "Updates available" }).waitFor();
    await last.until(async () => (catalog = await last.app.execute(() => window.__files.catalog))?.[PORT]?.forHere?.release);
  } finally {
    await last.close();
  }
  for (const version of ["0.7.0", "1.0.0"]) {
    const s = await tv({ ...outdated(), installs: { [PORT]: inst("test-port", { version, lastPlayed: Date.now() - HOUR }) }, catalog }, { beforeLoad: (page, api) => page.route(`${api.api}/**`, (route) => route.abort("internetdisconnected")) });
    try {
      await playFromHome(s);
      if (version === "0.7.0") {
        await prompt(s).waitFor();
        assert.equal((await calls(s, "launch")).length, 0);
      } else {
        await s.until(async () => (await calls(s, "launch")).length === 1);
        assert.equal(await prompt(s).count(), 0);
      }
    } finally {
      await s.close();
    }
  }
});

test("TV mode's Updates setting: Off plays at once, Automatic updates first", async () => {
  const off = await tv(outdated({ settings: { tv: { updateBehavior: "off" } } }));
  try {
    await updatesKnown(off);
    await playFromHome(off);
    await off.until(async () => (await calls(off, "launch")).length === 1);
    assert.equal(await prompt(off).count(), 0);
    assert.equal((await requests(off)).length, 0);
  } finally {
    await off.close();
  }
  const auto = await tv(outdated({ settings: { tv: { updateBehavior: "auto" } } }));
  try {
    await updatesKnown(auto);
    await playFromHome(auto);
    await auto.until(async () => (await underWay(auto)).includes(PORT));
    assert.equal(await prompt(auto).count(), 0);
    assert.equal((await calls(auto, "launch")).length, 0);
    await finish(auto, PORT);
    await auto.until(async () => (await calls(auto, "launch")).length === 1);
  } finally {
    await auto.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// Which program starts it (programs/ProgramPrompt.tsx)

test("a game with several programs picked asks which starts it: d-pad, A starts that one, B starts none", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR, launch: { programs: ["bin/game.sh", "bin/editor.sh"] } }) } });
  try {
    await playFromHome(s);
    const dialog = s.page.locator('.tv-dialog-backdrop[aria-label="Choose a program"]');
    await dialog.waitFor();
    assert.equal(await reachable(dialog), true);
    assert.deepEqual(await dialog.locator("li span").allInnerTexts(), ["bin/game.sh", "bin/editor.sh"]);
    await hintsSay(s, /Start this[\s\S]*Cancel/);
    await press(s, "East");
    await dialog.waitFor({ state: "detached" });
    await pause(300);
    assert.equal((await calls(s, "launch")).length, 0);
    await press(s, "South");
    await dialog.waitFor();
    await press(s, "DPadDown");
    await s.until(async () => (await dialog.locator("li.focused span").textContent()) === "bin/editor.sh");
    await press(s, "South");
    await dialog.waitFor({ state: "detached" });
    await s.until(async () => (await calls(s, "launch")).length === 1);
    assert.equal((await calls(s, "launch"))[0].launch.executable, "bin/editor.sh");
    // Not remembered: it asks again.
    await press(s, "South");
    await dialog.waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a folder with several programs and none named: the pick is remembered, and Details' Change program forgets it", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await s.page.evaluate(() => {
      const { invoke } = window.__TAURI_INTERNALS__;
      window.__TAURI_INTERNALS__.invoke = (cmd, args) =>
        cmd === "tv_programs" ? (window.__calls.push({ cmd, args }), Promise.resolve({ matched: null, choices: ["gpu-check", "game"], unsure: false })) : invoke(cmd, args);
    });
    await playFromHome(s);
    const dialog = s.page.locator('.tv-dialog-backdrop[aria-label="Choose a program"]');
    await dialog.waitFor();
    assert.match(await dialog.innerText(), /Play remembers the one you pick/);
    await press(s, "DPadDown");
    await s.until(async () => (await dialog.locator("li.focused span").textContent()) === "game");
    await press(s, "South");
    await s.until(async () => (await calls(s, "launch")).length === 1);
    // Kept as the launcher saves its installs, which needn't be before the launch.
    await s.until(async () => (await s.app.execute(() => window.__files.installs["entry_test-port"].launch?.executable)) === "game");
    // The next Play starts it without asking.
    await press(s, "South");
    await s.until(async () => (await calls(s, "launch")).length === 2);
    assert.equal(await dialog.count(), 0);
    // Options → Launch options → Start program → Let Quiver choose forgets the remembered program.
    await details(s);
    await openOptions(s);
    await toDrawerRow(s, "launch-options");
    await press(s, "South");
    await s.page.locator(".tv-launch-options").waitFor();
    await toDrawerRow(s, "start-program");
    await press(s, "South");
    await s.page.locator('.tv-drawer-row[data-row-id="exe-auto"]').waitFor();
    await toDrawerRow(s, "exe-auto");
    await press(s, "South");
    await s.until(async () => (await s.app.execute(() => window.__files.installs["entry_test-port"].launch?.executable)) === undefined);
    // Close Launch options & Details, then Play asks again.
    await press(s, "East");
    await s.page.locator(".tv-launch-options").waitFor({ state: "detached" });
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    await press(s, "South");
    await dialog.waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// A game that fails right after starting (programs/usePrograms.ts), and the ROM it needs (RomDialog.tsx)

test("a game that crashes right after starting is said in TV mode, and A plays it again", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await playFromHome(s);
    await s.until(async () => (await calls(s, "launch")).length === 1);
    // The game's log, as the Rust side reads it (the desktop's report dialog asks for it).
    await s.page.evaluate(() => {
      const { invoke } = window.__TAURI_INTERNALS__;
      window.__TAURI_INTERNALS__.invoke = (cmd, args) => (cmd === "game_log" ? Promise.resolve("Loading, then Segmentation fault") : invoke(cmd, args));
    });
    await s.emit("app-failed", { id: PORT, folder: "test-port", kind: "crashed", code: null, what: "segmentation fault", line: null });
    await s.page.locator(".tv-notice", { hasText: "Test Port" }).waitFor();
    await s.page.locator(".tv-tile.focused .tv-badge.error").waitFor();
    await details(s);
    await s.page.locator(".tv-details .tv-error").waitFor();
    assert.equal((await buttons(s))[0], "Play");
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    await hintsSay(s, /Play/);
    await press(s, "South");
    await s.until(async () => (await calls(s, "launch")).length === 2);
    assert.deepEqual(s.errors, []);
    // The desktop's report dialog isn't left waiting under TV mode, to greet the player when they leave it.
    const hidden = await s.page.locator('.tv-desktop [role="dialog"]').evaluateAll((d) => d.map((x) => x.getAttribute("aria-label")));
    assert.deepEqual(hidden, [], "no desktop dialog left waiting under TV mode");
  } finally {
    await s.close();
  }
});

test("a game that closes for want of its ROM: TV mode's dialog, Close, Open folder, then Choose the file plays it", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await s.page.evaluate(() => {
      const { invoke } = window.__TAURI_INTERNALS__;
      window.__TAURI_INTERNALS__.invoke = (cmd, args) => (cmd === "tv_place_rom" ? (window.__calls.push({ cmd, args }), Promise.resolve(true)) : invoke(cmd, args));
    });
    await playFromHome(s);
    await s.until(async () => (await calls(s, "launch")).length === 1);
    const rom = { file: "baserom.us.z64", into: "roms", dir: "/home/player/Games/Quiver/test-port", readme: null };
    await s.emit("app-failed", { id: PORT, folder: "test-port", kind: "early", code: 1, what: null, line: "ROM not found", rom });
    const dialog = s.page.locator(".tv-dialog-backdrop", { hasText: "Test Port needs your own copy of the game" });
    await dialog.waitFor();
    assert.equal(await reachable(dialog), true);
    assert.match(await dialog.innerText(), /baserom\.us\.z64[\s\S]*roms folder/);
    await hintsSay(s, /Choose the file…[\s\S]*Open folder[\s\S]*Close/);
    // No notice besides the dialog.
    assert.equal(await s.page.locator(".tv-notice").count(), 0);
    await press(s, "West");
    await s.until(async () => (await calls(s, "open_folder")).length === 1);
    await press(s, "East");
    await dialog.waitFor({ state: "detached" });
    await s.page.locator(".tv-tile.focused .tv-badge.error").waitFor();
    await s.emit("app-failed", { id: PORT, folder: "test-port", kind: "early", code: 1, what: null, line: "ROM not found", rom });
    await dialog.waitFor();
    await press(s, "South");
    await dialog.waitFor({ state: "detached" });
    await s.until(async () => (await calls(s, "tv_place_rom")).length === 1);
    assert.deepEqual((await calls(s, "tv_place_rom"))[0], { dir: rom.dir, into: "roms", file: rom.file });
    await s.until(async () => (await calls(s, "launch")).length === 2);
    await s.page.locator(".tv-tile.focused .tv-badge.error").waitFor({ state: "detached" });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// Updating from a tile, and from Home's Updates shelf

test("X on a game with an update updates it, from All", async () => {
  const s = await tv(outdated());
  try {
    await toTab(s, "All");
    await toTile(s, "Test Port");
    await hintsSay(s, /Play[\s\S]*Update/);
    await hintsLack(s, /Sort/);
    await press(s, "West");
    await s.until(async () => (await underWay(s)).includes(PORT));
    await s.page.locator(".tv-tile.focused .tv-badge.busy").waitFor();
    await s.until(async () => /Downloads[\s\S]*Cancel\s*hold/i.test(await hints(s)));
    await finish(s, PORT);
    await s.until(async () => (await s.app.execute(() => window.__files.installs["entry_test-port"].version)) === "1.0.0");
    await s.until(async () => !/Update/.test(await hints(s)));
    assert.equal((await calls(s, "launch")).length, 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Home's Updates shelf: Update all (A or X) updates every game; X on one of its tiles updates that one", async () => {
  const two = {
    library: [item(PORT, "test-port"), item(TAMPERED, "tampered-port")],
    installs: { [PORT]: inst("test-port", { version: "0.7.0", lastPlayed: Date.now() - HOUR }), [TAMPERED]: inst("tampered-port", { version: "0.7.0" }) },
  };
  const s = await tv(two);
  try {
    await updatesKnown(s, 2);
    // Down from Recently played: the Updates shelf, its Update all card first.
    await press(s, "DPadDown");
    await s.page.locator(".tv-shelf.active", { hasText: "Updates available" }).waitFor();
    await s.until(async () => /Update all/.test(await hints(s)));
    await s.page.locator(".tv-home-info", { hasText: "Updates waiting" }).waitFor();
    // X on a tile of the shelf: that game alone.
    await press(s, "DPadRight");
    await s.until(async () => !/Update all/.test(await hints(s)));
    const one = await focusedTile(s);
    await press(s, "West");
    await s.until(async () => (await requests(s)).length === 1);
    await finish(s, (await requests(s))[0]);
    await s.until(async () => (await s.app.execute(() => Object.values(window.__files.installs).filter((i) => i.version === "1.0.0").length)) === 1);
    assert.equal(await s.page.locator(".tv-shelf", { hasText: "Updates available" }).locator(".tv-tile:not(.tv-update-all)").count(), 1);
    assert.notEqual(await s.page.locator(".tv-shelf", { hasText: "Updates available" }).locator(".tv-tile:not(.tv-update-all)").getAttribute("aria-label"), one);
  } finally {
    await s.close();
  }
  const s2 = await tv(two);
  try {
    await updatesKnown(s2, 2);
    await press(s2, "DPadDown");
    await s2.until(async () => /Update all/.test(await hints(s2)));
    await press(s2, "South");
    await s2.until(async () => (await requests(s2)).length === 1);
    await finish(s2, (await requests(s2))[0]);
    await s2.until(async () => (await requests(s2)).length === 2);
    await finish(s2, (await requests(s2))[1]);
    await s2.page.locator(".tv-shelf h3", { hasText: "Updates available" }).waitFor({ state: "detached" });
    assert.equal((await calls(s2, "launch")).length, 0);
    assert.deepEqual(s2.errors, []);
  } finally {
    await s2.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// Edges: a queued update, a failed update, a crash with an update waiting, Change version

test("an installed game waiting its turn to update stays on Home's shelves", async () => {
  const s = await tv({
    library: [item(PORT, "test-port"), item(TAMPERED, "tampered-port")],
    installs: { [PORT]: inst("test-port", { version: "0.7.0", lastPlayed: Date.now() - HOUR }), [TAMPERED]: inst("tampered-port", { version: "0.7.0", lastPlayed: Date.now() - 2 * HOUR }) },
  });
  try {
    await updatesKnown(s, 2);
    await toPage(s, "Downloads");
    await s.page.locator(".tv-dl-row.update-all").waitFor();
    await press(s, "West");
    await s.until(async () => (await requests(s)).length === 1);
    const waiting = (await requests(s))[0] === PORT ? "Tampered Port" : "Test Port";
    await s.page.locator(".tv-dl-row.queued", { hasText: waiting }).waitFor();
    // Home: the one waiting is still among Recently played.
    await press(s, "East");
    await s.until(async () => (await selectedTab(s)) === "Home");
    await s.page.locator(".tv-shelf", { hasText: "Recently played" }).waitFor();
    const recent = await s.page.locator(".tv-shelf", { hasText: "Recently played" }).locator(".tv-tile").evaluateAll((t) => t.map((x) => x.getAttribute("aria-label")));
    assert.ok(recent.includes(waiting), `Recently played has ${waiting} while its update waits: ${recent.join(", ")}`);
  } finally {
    await s.close();
  }
});

test("an installed game waiting its turn to update: its Details still offer Play", async () => {
  const s = await tv({
    library: [item(PORT, "test-port"), item(TAMPERED, "tampered-port")],
    installs: { [PORT]: inst("test-port", { version: "0.7.0", lastPlayed: Date.now() - HOUR }), [TAMPERED]: inst("tampered-port", { version: "0.7.0", lastPlayed: Date.now() - 2 * HOUR }) },
  });
  try {
    await updatesKnown(s, 2);
    await toPage(s, "Downloads");
    await s.page.locator(".tv-dl-row.update-all").waitFor();
    await press(s, "West");
    await s.until(async () => (await requests(s)).length === 1);
    const waiting = (await requests(s))[0] === PORT ? "Tampered Port" : "Test Port";
    await toRow(s, waiting);
    await press(s, "North");
    await s.page.locator(".tv-details").waitFor();
    await s.page.locator(".tv-details-busy", { hasText: "Waiting to download…" }).waitFor();
    assert.ok((await buttons(s)).includes("Play"), `Details of ${waiting}, installed and waiting to update, offer Play: ${(await buttons(s)).join(", ")}`);
  } finally {
    await s.close();
  }
});

test("a failed update can be tried again from TV mode", async () => {
  const s = await tv(outdated());
  try {
    await toTab(s, "All");
    await toTile(s, "Test Port");
    await hintsSay(s, /Play[\s\S]*Update/);
    await press(s, "West");
    await s.until(async () => (await underWay(s)).includes(PORT));
    await failInstall(s, PORT, "The server said no.");
    await s.page.locator(".tv-notice", { hasText: "Test Port didn't update" }).waitFor();
    await s.page.locator(".tv-tile.focused .tv-badge.error").waitFor();
    // Somewhere it can be updated again: X on the tile, Details' Update, or Downloads' row.
    const tile = await hints(s);
    await details(s);
    const offered = await buttons(s);
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    await toPage(s, "Downloads");
    await s.page.locator(".tv-dl-row.failed").waitFor();
    const row = await hints(s);
    assert.ok(/Update|Retry/.test(tile) || offered.some((b) => b.startsWith("Update")) || /Retry|Update/.test(row), `tile: ${tile.replace(/\n+/g, " ")} | Details: ${offered.join(", ")} | Downloads: ${row.replace(/\n+/g, " ")}`);
  } finally {
    await s.close();
  }
});

test("a game with an update that crashed once still has its update offered", async () => {
  const s = await tv(outdated());
  try {
    await s.page.evaluate(() => {
      const { invoke } = window.__TAURI_INTERNALS__;
      window.__TAURI_INTERNALS__.invoke = (cmd, args) => (cmd === "game_log" ? Promise.resolve("") : invoke(cmd, args));
    });
    await s.page.locator(".tv-shelf h3", { hasText: "Updates available" }).waitFor();
    await playFromHome(s);
    await prompt(s).waitFor();
    await press(s, "North");
    await s.until(async () => (await calls(s, "launch")).length === 1);
    await s.emit("app-failed", { id: PORT, folder: "test-port", kind: "crashed", code: null, what: "segmentation fault", line: null });
    await s.page.locator(".tv-notice", { hasText: "Test Port" }).waitFor();
    await pause(300);
    const shelf = await s.page.locator(".tv-shelf h3", { hasText: "Updates available" }).count();
    const tile = await hints(s);
    // The next Play: the update question again, as the update may be the fix.
    await press(s, "South");
    await pause(800);
    const asked = await prompt(s).count();
    assert.ok(shelf === 1 && /Update/.test(tile) && asked === 1, `Updates shelf: ${shelf}, tile hints: ${tile.replace(/\n+/g, " ")}, Play asked: ${asked}`);
  } finally {
    await s.close();
  }
});

/** What Change version and its questions say of the control the controller is on: its row's version, and its text. */
const activeVersion = (s) =>
  s.page.evaluate(() => ({ version: document.activeElement?.closest(".version")?.querySelector("strong")?.textContent ?? null, text: document.activeElement?.textContent?.trim() ?? "" }));
/** Along Change version's list with the d-pad to `text` (Install, Choose file…) on `version`'s row. */
async function toVersion(s, version, text) {
  const list = s.page.locator(".versions-window");
  await list.locator("li.version").first().waitFor();
  const rows = await list.locator("li.version > strong").allInnerTexts();
  const to = rows.indexOf(version);
  assert.ok(to >= 0, `Change version lists ${version}: ${rows.join(", ")}`);
  for (let i = 0; i < 24; i++) {
    const at = await activeVersion(s);
    if (at.version === version && at.text === text) return;
    const order = await list.locator("li.version", { has: s.page.locator(`strong:text-is("${version}")`) }).locator("button").allInnerTexts();
    const row = rows.indexOf(at.version);
    const key = row !== to ? (row < to ? "DPadDown" : "DPadUp") : order.findIndex((t) => t.trim() === text) > order.findIndex((t) => t.trim() === at.text) ? "DPadRight" : "DPadLeft";
    await press(s, key);
    await s.until(async () => JSON.stringify(await activeVersion(s)) !== JSON.stringify(at), 1500).catch(() => {});
  }
  assert.deepEqual(await activeVersion(s), { version, text });
}
/** Details, Options, then Change version, all with the controller. */
async function changeVersion(s) {
  await openOptions(s);
  await toDrawerRow(s, "version");
  await press(s, "South");
  await s.page.locator('[aria-label="Change version"], .versions-window').first().waitFor();
}
/** Test Port 1.0.0 offered, and 1.1.0, out an hour, with its virus scan still running. */
const checkingRelease = (over = {}) => ({
  releaseId: "rel_test-port_1.1.0",
  version: "v1.1.0",
  releasedAt: Date.now() - HOUR,
  prerelease: false,
  state: "unverified",
  reasons: ["Its virus scan hasn't finished."],
  checkEndsAt: Date.now() + 47 * HOUR - 60_000,
  scan: { verdict: "pending" },
  assets: [asset("Port-1.1-linux.zip", "linux")],
  ...over,
});
const blockedRelease = () => checkingRelease({ releaseId: "rel_test-port_1.2.0", version: "v1.2.0", state: "blocked", reasons: ["A maintainer is taking a closer look."], checkEndsAt: undefined, scan: { verdict: "flagged", engines: "9 of 70 engines" } });
const checking = (...more) => (api) => {
  api.setReleases("test-port", [
    { id: "release_1.0.0", version: "1.0.0", releasedAt: Date.UTC(2026, 0, 2), prerelease: false, assets: [asset("Port-linux.zip", "linux")] },
    { id: "release_0.9.0", version: "0.9.0", releasedAt: Date.UTC(2026, 0, 1), prerelease: false, assets: [asset("Port-linux-old.zip", "linux")] },
  ]);
  api.setUnverified("test-port", [checkingRelease(), ...more]);
};
const portInstalled = () => ({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
const versionPrompt = (s) => s.page.locator(".unverified-prompt");
const installRequest = (s, at = 0) => s.app.execute((at) => window.__installRequests?.[at], at);

test("Change version shows a version whose virus scan hasn't finished, and installs it once the player says so", async () => {
  const s = await tv(portInstalled(), { prepare: checking() });
  try {
    await detailsFromHome(s);
    await changeVersion(s);
    await s.until(async () => /1\.0\.0/.test(await s.page.locator('[aria-label="Change version"], .versions-window').first().innerText()));
    // The same list as the desktop's: the version being checked first, marked as not offered, and the rest under it.
    const list = s.page.locator('[aria-label="Change version"], .versions-window').first();
    assert.match(await list.innerText(), /v1\.1\.0/, "the version still being checked is in the list");
    assert.deepEqual(await list.locator("li.version > strong").allInnerTexts(), ["v1.1.0", "1.0.0", "0.9.0"]);
    assert.equal(await list.locator("li.version.unverified").count(), 1);
    assert.match(await s.page.locator(".tv-dialog-hints").innerText(), /Move[\s\S]*Select[\s\S]*Back/);
    await toVersion(s, "v1.1.0", "Install");
    await pause(600);
    assert.equal(await s.page.locator('.fluent-tooltip:visible').count(), 0, "no tooltip over the buttons");
    await press(s, "South");
    // The desktop's question, with Wait where the controller starts.
    await versionPrompt(s).waitFor();
    const said = await versionPrompt(s).innerText();
    assert.match(said, /Install v1\.1\.0 before its 48 hours are up\?/);
    assert.match(said, /Its virus scan hasn't finished\./);
    assert.match(said, /VirusTotal: still scanning its files\./);
    assert.match(said, /its 48 hours are up in about 47 hours/);
    await s.until(async () => (await activeText(s)) === "Wait");
    // Wait installs nothing and goes back to the list; so does B.
    await press(s, "South");
    await versionPrompt(s).waitFor({ state: "detached" });
    await toVersion(s, "v1.1.0", "Install");
    await press(s, "South");
    await versionPrompt(s).waitFor();
    await press(s, "East");
    await versionPrompt(s).waitFor({ state: "detached" });
    assert.deepEqual(await requests(s), []);
    await toVersion(s, "v1.1.0", "Install");
    await press(s, "South");
    await s.until(async () => (await activeText(s)) === "Wait");
    await press(s, "DPadRight");
    await s.until(async () => (await activeText(s)) === "Install anyway");
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(PORT));
    assert.equal((await installRequest(s)).version, "v1.1.0");
    // While it downloads the page has the controller, and Options opened from it stays when the install is over.
    await s.page.locator(".tv-details-busy", { hasText: "Downloading" }).waitFor();
    await pause(150);
    assert.equal(await s.page.evaluate(() => Boolean(document.activeElement?.closest(".tv-details"))), false, "no second focus on the page under the list");
    await openOptions(s);
    await finish(s, PORT);
    await s.until(async () => (await s.app.execute(() => window.__files.installs["entry_test-port"].version)) === "v1.1.0");
    await s.page.locator(".tv-details-busy").waitFor({ state: "detached" });
    assert.equal(await s.page.locator(".tv-options-drawer").count(), 1);
    await press(s, "East");
    await s.page.locator(".tv-options-drawer").waitFor({ state: "detached" });
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Change version keeps a blocked version behind the player's own consent", async () => {
  const s = await tv(portInstalled(), { prepare: checking(blockedRelease()) });
  try {
    await detailsFromHome(s);
    await changeVersion(s);
    await toVersion(s, "v1.2.0", "Install");
    await press(s, "South");
    await versionPrompt(s).waitFor();
    assert.match(await versionPrompt(s).innerText(), /Install a blocked release\?[\s\S]*A maintainer is taking a closer look\./);
    await s.until(async () => (await activeText(s)) === "Keep v1.0.0");
    const anyway = versionPrompt(s).getByRole("button", { name: "Install v1.2.0 anyway" });
    assert.equal(await anyway.isDisabled(), true);
    // The box first, up from the buttons; then the button can be pressed.
    await press(s, "DPadUp");
    await s.until(() => s.page.evaluate(() => document.activeElement?.matches(".blocked-consent input")));
    await press(s, "South");
    await s.until(async () => !(await anyway.isDisabled()));
    assert.deepEqual(await requests(s), []);
    await press(s, "East");
    await versionPrompt(s).waitFor({ state: "detached" });
    await press(s, "East");
    await s.page.locator(".versions-window").waitFor({ state: "detached" });
    assert.equal(await s.page.locator(".tv-details").count(), 1, "B closes only the list");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Details offers the newest version still being checked: Update early… installed, Install latest… not, never first", async () => {
  for (const [state, label, first] of [
    [portInstalled(), "Update early…", "Play"],
    [{ library: [item(PORT, "test-port")] }, "Install latest…", "Install"],
  ]) {
    const s = await tv(state, {
      prepare: (api) => {
        checking()(api);
        api.setEntry("test-port", { lastReleaseVersion: "v1.1.0", lastReleaseAt: Date.now() - HOUR });
      },
    });
    try {
      if (state.installs) await toTab(s, "All");
      else await toPage(s, "Discover");
      await toTile(s, "Test Port");
      await details(s);
      await s.until(async () => (await buttons(s)).includes(label));
      assert.equal(await focusedButton(s), first);
      assert.match(await s.page.locator(".tv-details-early").innerText(), /v1\.1\.0 is less than 48 hours old, so Quiver Launcher isn't offering it yet\./);
      await toButton(s, label);
      await press(s, "South");
      await versionPrompt(s).waitFor();
      assert.match(await versionPrompt(s).innerText(), /v1\.1\.0 before its 48 hours are up\?/);
      await s.until(async () => (await activeText(s)) === "Wait");
      await press(s, "DPadRight");
      await s.until(async () => (await activeText(s)) === "Install anyway");
      await press(s, "South");
      await s.until(async () => (await underWay(s)).includes(PORT));
      assert.equal((await installRequest(s)).version, "v1.1.0");
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  }
});

test("Change version's Choose file… lists a release's files, backs out to the list, and waits its turn behind another download", async () => {
  const s = await tv(portInstalled(), {
    prepare: (api) => {
      checking()(api);
      api.setUnverified("test-port", [checkingRelease({ assets: [asset("Port-1.1-linux.zip", "linux"), asset("Port-1.1.AppImage", "linux")] })]);
    },
  });
  try {
    // Tampered Port downloading, so the pick has to wait.
    await toPage(s, "Discover");
    await toTile(s, "Tampered Port");
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(TAMPERED));
    await toPage(s, "Home");
    await toTab(s, "All");
    await tileShows(s, "Test Port");
    await toTile(s, "Test Port");
    await details(s);
    await changeVersion(s);
    await toVersion(s, "v1.1.0", "Choose file…");
    await press(s, "South");
    await s.until(async () => (await activeText(s)) === "Wait");
    await press(s, "DPadRight");
    await s.until(async () => (await activeText(s)) === "Install anyway");
    await press(s, "South");
    await s.page.locator(".tv-details-busy", { hasText: "Waiting to download…" }).waitFor();
    assert.equal(await s.page.locator(".versions-window").count(), 0);
    assert.deepEqual(await requests(s), [TAMPERED]);
    await finish(s, TAMPERED);
    const files = s.page.locator(".tv-asset-list li");
    await files.first().waitFor();
    assert.match((await files.allInnerTexts()).join(), /Port-1\.1-linux\.zip[\s\S]*Port-1\.1\.AppImage|Port-1\.1\.AppImage[\s\S]*Port-1\.1-linux\.zip/);
    // B: back to the list, with the controller on it.
    await press(s, "East");
    await s.page.locator(".tv-asset-list").waitFor({ state: "detached" });
    await toVersion(s, "v1.1.0", "Choose file…");
    await press(s, "South");
    await s.until(async () => (await activeText(s)) === "Wait");
    await press(s, "DPadRight");
    await s.until(async () => (await activeText(s)) === "Install anyway");
    await press(s, "South");
    await files.first().waitFor();
    while (!/AppImage/.test(await s.page.locator(".tv-asset-list li.focused").innerText())) {
      const was = await s.page.locator(".tv-asset-list li.focused").innerText();
      await press(s, "DPadDown");
      await s.until(async () => (await s.page.locator(".tv-asset-list li.focused").innerText()) !== was);
    }
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(PORT));
    assert.match(JSON.stringify(await installRequest(s, 1)), /Port-1\.1\.AppImage/);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Change version says it's loading while the game's details are slow, and B gives up on it for good", async () => {
  const s = await tv(portInstalled(), { prepare: checking() });
  try {
    await s.page.locator(".tv-tile.focused").waitFor();
    // Asked for as its page opens: held until `answer`.
    let answer;
    const held = new Promise((resolve) => (answer = resolve));
    await s.page.route(/\/api\/v1\/apps\/test-port$/, async (route) => (await held, route.continue()));
    await details(s);
    await openOptions(s);
    await toDrawerRow(s, "version");
    const list = s.page.locator(".versions-window");
    await press(s, "South");
    await list.locator(".spinner").waitFor({ timeout: 3000 });
    assert.match(await s.page.locator(".tv-dialog-hints").innerText(), /Back/);
    await press(s, "East");
    await list.waitFor({ state: "detached" });
    // Details has the controller, and the answer coming later opens nothing.
    await openOptions(s);
    await press(s, "East");
    await s.page.locator(".tv-options-drawer").waitFor({ state: "detached" });
    // Asked again, and waited for this time: the list comes in its place.
    await openOptions(s);
    await toDrawerRow(s, "version");
    await press(s, "South");
    await list.locator(".spinner").waitFor();
    await press(s, "East");
    await list.waitFor({ state: "detached" });
    answer();
    await pause(800);
    assert.equal(await list.count(), 0);
    await changeVersion(s);
    await toVersion(s, "v1.1.0", "Install");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Change version stays out of the way from its pick to the end of the install: waiting its turn, starting, and failing", async () => {
  const s = await tv(portInstalled(), { prepare: checking() });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Tampered Port");
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(TAMPERED));
    await toPage(s, "Home");
    await toTab(s, "All");
    await tileShows(s, "Test Port");
    await toTile(s, "Test Port");
    await details(s);
    await changeVersion(s);
    await toVersion(s, "0.9.0", "Install");
    await press(s, "South");
    await s.page.locator(".tv-details-busy", { hasText: "Waiting to download…" }).waitFor();
    await s.page.locator(".versions-window").waitFor({ state: "detached" });
    // Every time the list or its hints are put on the page from here on, however briefly.
    await s.page.evaluate(() => {
      window.__flashes = [];
      new MutationObserver((changes) => {
        for (const { addedNodes } of changes)
          for (const n of addedNodes)
            for (const what of [".versions-window", ".tv-dialog-hints"]) if (n instanceof Element && (n.matches(what) || n.querySelector(what))) window.__flashes.push(what);
      }).observe(document.body, { childList: true, subtree: true });
    });
    await finish(s, TAMPERED);
    await s.until(async () => (await underWay(s)).includes(PORT));
    await failInstall(s, PORT, "The server said no.");
    await s.page.locator(".tv-details .tv-error", { hasText: "The server said no." }).waitFor();
    await pause(300);
    assert.deepEqual(await s.page.evaluate(() => window.__flashes), []);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a version picked for a game from Discover is in Downloads while it waits its turn", async () => {
  const s = await tv({}, { prepare: checking() });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Tampered Port");
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(TAMPERED));
    await toTile(s, "Test Port");
    await details(s);
    await changeVersion(s);
    await toVersion(s, "0.9.0", "Install");
    await press(s, "South");
    await s.page.locator(".tv-details-busy", { hasText: "Waiting to download…" }).waitFor();
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    await toPage(s, "Downloads");
    await s.page.locator(".tv-dl-row.queued", { hasText: "Test Port" }).waitFor({ timeout: 4000 });
    assert.deepEqual(await requests(s), [TAMPERED]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Details' Options → Change version lists the releases; Install installs the one picked, B closes it, a failed update doesn't hide it", async () => {
  const s = await tv(portInstalled(), { prepare: checking() });
  try {
    await detailsFromHome(s);
    await changeVersion(s);
    const list = s.page.locator(".versions-window");
    await toVersion(s, "0.9.0", "Install");
    assert.match(await list.locator("li.version", { hasText: "1.0.0" }).nth(0).innerText(), /Installed/);
    await press(s, "East");
    await list.waitFor({ state: "detached" });
    assert.equal(await s.page.locator(".tv-details").count(), 1, "B closes only the list");
    for (const fails of [true, false]) {
      await changeVersion(s);
      await toVersion(s, "0.9.0", "Install");
      await press(s, "South");
      await s.until(async () => (await underWay(s)).includes(PORT));
      await list.waitFor({ state: "detached" });
      if (!fails) break;
      await failInstall(s, PORT, "The server said no.");
      await s.page.locator(".tv-details .tv-error", { hasText: "The server said no." }).waitFor();
    }
    assert.equal((await installRequest(s, 1)).version, "0.9.0");
    await finish(s, PORT);
    await s.until(async () => (await s.app.execute(() => window.__files.installs["entry_test-port"].version)) === "0.9.0");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Options drawer: Pin to Home adds Pinned shelf on Home, Updates policy pins version, and Playlists works end-to-end", async () => {
  const s = await tv({
    library: [item(PORT, "test-port")],
    installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) },
    collections: [{ key: "favs", name: "Favorites", tags: [], consoles: [], apps: [], order: 0 }],
  });
  try {
    await detailsFromHome(s);
    await openOptions(s);
    // Pin to Home
    await toDrawerRow(s, "pin-home");
    await press(s, "South");
    await s.until(async () => (await s.page.locator('.tv-drawer-row[data-row-id="pin-home"]').innerText()).includes("Unpin from Home"));
    // Updates policy: cycle to "Stay on v1.0.0" (pinned)
    await toDrawerRow(s, "updates-policy");
    for (let i = 0; i < 4; i++) {
      const txt = await s.page.locator('.tv-drawer-row[data-row-id="updates-policy"]').innerText();
      if (txt.includes("Stay on")) break;
      await press(s, "DPadRight");
      await pause(120);
    }
    assert.match(await s.page.locator('.tv-drawer-row[data-row-id="updates-policy"]').innerText(), /Stay on v1\.0\.0/);
    // Playlists sub-drawer: add to Favorites
    await toDrawerRow(s, "playlists");
    await press(s, "South");
    await s.page.locator('.tv-drawer-row[data-row-id="pl:favs"]').waitFor();
    await press(s, "South");
    await s.until(async () => (await s.page.locator('.tv-drawer-row[data-row-id="pl:favs"]').innerText()).includes("✓"));
    await press(s, "East"); // close Playlists
    await s.until(async () => (await s.page.locator(".tv-drawer").count()) === 1);
    await press(s, "East"); // close Options
    await s.page.locator(".tv-options-drawer").waitFor({ state: "detached" });
    // Details shows Paused (pinned) fact
    await s.page.locator(".tv-details-facts", { hasText: "Paused (pinned)" }).waitFor();
    await press(s, "East"); // close Details -> back on Home
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    // Home now has the Pinned shelf at the top
    await s.page.locator(".tv-shelf h3", { hasText: "Pinned" }).waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Ways to play on Details: opens the original game's page and switches Details to another port", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await detailsFromHome(s);
    await s.page.locator(".tv-details-identity", { hasText: "Based on Test Port (original)" }).waitFor();
    await s.until(async () => (await buttons(s)).includes("2 ways to play"));
    await toButton(s, "2 ways to play");
    await press(s, "South");
    const ways = s.page.locator(".tv-ways-page");
    await ways.waitFor();
    assert.equal(await ways.locator(".tv-way-row").count(), 2);
    // Focused row starts on Test Port (current); move down to Test Remake and press A
    await press(s, "DPadDown");
    await s.until(async () => (await ways.locator(".tv-way-row.focused").getAttribute("data-slug")) === "test-remake");
    await press(s, "South");
    await ways.waitFor({ state: "detached" });
    // Details switched to Test Remake
    await s.until(async () => (await s.page.locator(".tv-details").getAttribute("aria-label")) === "Test Remake");
    // B pops back to Test Port's Details, then B closes Details
    await press(s, "East");
    await s.until(async () => (await s.page.locator(".tv-details").getAttribute("aria-label")) === "Test Port");
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Saves and Mods buttons on Details open their TV views and close back cleanly", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await detailsFromHome(s);
    await s.until(async () => (await buttons(s)).includes("Saves") && (await buttons(s)).includes("Mods"));
    // Open Saves drawer
    await toButton(s, "Saves");
    await press(s, "South");
    await s.page.locator(".tv-saves").waitFor();
    await press(s, "East");
    await s.page.locator(".tv-saves").waitFor({ state: "detached" });
    // Open Mods overlay
    await toButton(s, "Mods");
    await press(s, "South");
    await s.page.locator(".tv-mods").waitFor();
    // Switch between Browse and Installed tabs with RB/LB
    await press(s, "RightTrigger");
    await s.until(async () => (await s.page.locator(".tv-mods [role=tab][aria-selected=true]").innerText()).includes("Installed"));
    await press(s, "East");
    await s.page.locator(".tv-mods").waitFor({ state: "detached" });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Playlists tab: appears after All when playlists exist, switches playlists with the d-pad, and opens Details", async () => {
  const s = await tv({
    library: [item(PORT, "test-port"), item(TAMPERED, "tampered-port")],
    installs: {
      [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }),
      [TAMPERED]: inst("tampered-port", { lastPlayed: Date.now() - 2 * HOUR }),
    },
    collections: [
      { key: "favs", name: "Favorites", tags: [], consoles: [], apps: [PORT], order: 0 },
      { key: "snes-smart", name: "SNES Smart", tags: [], consoles: ["snes"], apps: [], order: 1 },
      { key: "empty-list", name: "Empty List", tags: [], consoles: [], apps: [], order: 2 },
    ],
  });
  try {
    // Playlists tab sits right after All
    await toTab(s, "Playlists");
    await s.page.locator('.tv-playlist-chip.chosen[data-playlist="favs"]').waitFor();
    assert.equal(await focusedTile(s), "Test Port");
    // Up from the grid enters the playlist chips; Right switches to SNES Smart
    await press(s, "DPadUp");
    await s.page.locator('.tv-playlist-chip.focused[data-playlist="favs"]').waitFor();
    await press(s, "DPadRight");
    await s.page.locator('.tv-playlist-chip.focused[data-playlist="snes-smart"]').waitFor();
    // Down enters the grid showing Tampered Port (matched via consoles: ["snes"])
    await tileShows(s, "Tampered Port");
    await press(s, "DPadDown");
    await s.until(async () => (await focusedTile(s)) === "Tampered Port");
    // Y opens Details directly from a playlist
    await details(s);
    assert.equal(await s.page.locator(".tv-details").getAttribute("aria-label"), "Tampered Port");
    await press(s, "East");
    await s.page.locator(".tv-details").waitFor({ state: "detached" });
    // Right to Empty List shows empty state, and Left switches back to SNES Smart cleanly
    await press(s, "DPadUp");
    await s.page.locator('.tv-playlist-chip.focused[data-playlist="snes-smart"]').waitFor();
    await press(s, "DPadRight");
    await s.page.locator('.tv-playlist-chip.focused[data-playlist="empty-list"]').waitFor();
    await s.page.locator(".tv-empty", { hasText: "This playlist is empty" }).waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Playlists tab: presses quicker than the screen draws each go to where the one before left the controls", async () => {
  const s = await tv({
    library: [item(PORT, "test-port"), item(TAMPERED, "tampered-port")],
    installs: { [PORT]: inst("test-port"), [TAMPERED]: inst("tampered-port") },
    collections: ["first", "second", "third"].map((key, order) => ({ key, name: key, tags: [], consoles: [], apps: [PORT, TAMPERED], order })),
  });
  try {
    const { page } = s;
    /** Several presses in one trip to the page, with no time to draw between them. */
    const burst = (...keys) =>
      page.evaluate((keys) => {
        for (const key of keys)
          for (const down of [true, false]) window.__TAURI_INTERNALS__.invoke("plugin:event|emit", { event: "pad", payload: { key, down } });
        return new Promise((done) => setTimeout(done));
      }, keys);
    const name = (key) => page.locator(`.tv-playlist-chip.focused[data-playlist="${key}"]`);
    await toTab(s, "Playlists");
    await page.locator('.tv-tile.focused[data-index="0"]').waitFor();
    // The second game too, for the presses below to move to: each comes once its details have loaded.
    await page.locator('.tv-tile[data-index="1"]').waitFor();

    // Up to the names, then Right twice: two playlists along, not to the next game.
    await burst("DPadUp", "DPadRight", "DPadRight");
    await name("third").waitFor();

    // Down (or A, or B) to the games, then Right to the second: not Right along the names.
    for (const [key, list, to] of [["DPadDown", "third", "second"], ["South", "second", "first"], ["East", "first", null]]) {
      await burst(key, "DPadRight");
      await page.locator('.tv-tile.focused[data-index="1"]').waitFor();
      assert.equal(await page.locator(".tv-playlist-chip.chosen").getAttribute("data-playlist"), list);
      if (!to) break;
      await burst("DPadUp", "DPadLeft");
      await name(to).waitFor();
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("A on a downloading tile goes to Downloads; getting it again doesn't queue it twice", async () => {
  const s = await tv({ library: [item(PORT, "test-port")], installs: { [PORT]: inst("test-port", { lastPlayed: Date.now() - HOUR }) } });
  try {
    await toPage(s, "Discover");
    await toTile(s, "Tampered Port");
    await press(s, "South");
    await s.until(async () => (await underWay(s)).includes(TAMPERED));
    await s.until(async () => /Downloads/.test(await hints(s)));
    await press(s, "South");
    await s.until(async () => (await selectedTab(s)).startsWith("Downloads"));
    await s.page.locator(".tv-dl-row.active.focused", { hasText: "Tampered Port" }).waitFor();
    // Details' Get is gone meanwhile; Update all on Home isn't there to queue it again.
    await press(s, "North");
    await s.page.locator(".tv-details").waitFor();
    assert.ok(!(await buttons(s)).includes("Get") && !(await buttons(s)).includes("Install"));
    await press(s, "East");
    await finish(s, TAMPERED);
    await pause(500);
    assert.deepEqual(await requests(s), [TAMPERED]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
