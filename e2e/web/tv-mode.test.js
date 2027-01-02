/**
 * TV mode's screens (src/tv), over the desktop, each from an app of its own. (tv-size.test.js has its size on the screen.)
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";
import { installed, state } from "./controller.js";
import * as reach from "../reach.js";

after(stop);

const selectedTab = (s) => s.page.locator(".tv-tab.selected").innerText();
/**
 * What flashed up over the page (Flash.tsx), and whether a tab popped, from now on: watched for as it happens, as on a
 * slow machine the flash can be gone again before a check.
 */
const watchFlashes = (s) =>
  s.page.evaluate(() => {
    window.__flashes = [];
    window.__popped = false;
    new MutationObserver(() => {
      const flash = document.querySelector(".tv-flash")?.textContent;
      if (flash && !window.__flashes.includes(flash)) window.__flashes.push(flash);
      if (document.querySelector(".tv-tab.selected.pop")) window.__popped = true;
    }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  });
const flashed = (s, text) => s.until(() => s.page.evaluate((t) => window.__flashes.includes(t), text));

/** A controller's press: down, then up. */
const press = (s, key) => s.tap(key);
/** Several presses in one trip to the page, once what's on it is drawn, with no time to draw between them. */
const burst = (s, ...keys) =>
  s.page.evaluate(async (keys) => {
    await new Promise((drawn) => requestAnimationFrame(() => setTimeout(drawn)));
    for (const key of keys)
      for (const down of [true, false]) window.__TAURI_INTERNALS__.invoke("plugin:event|emit", { event: "pad", payload: { key, down } });
    return new Promise((done) => setTimeout(done));
  }, keys);

test("the top bar's TV button opens TV mode over the desktop, and its Settings go back", async () => {
  const s2 = await openApp({ state: { ...installed, settings: { tv: { style: "big" } } } });
  try {
    await s2.page.locator("article[data-slug]").first().waitFor();
    await s2.page.locator(".tv-button").click();
    await s2.page.locator(".tv-root").waitFor();
    assert.equal(await s2.page.locator(".tv-desktop").getAttribute("inert"), "", "the desktop can't be reached under it");
    assert.equal(await s2.app.execute(() => window.__files.settings.tvMode), "on");
    await press(s2, "Start");
    await s2.page.locator(".tv-settings li", { hasText: "Switch to desktop mode" }).click();
    await s2.page.locator(".tv-root").waitFor({ state: "detached" });
    await s2.page.locator(".tv-button").waitFor();
    assert.equal(await s2.app.execute(() => window.__files.settings.tvMode), "off");
  } finally {
    await s2.close();
  }
});

test("a controller's shoulder buttons go between library tabs calmly, and its triggers jump to Discover and Downloads", async () => {
  const s2 = await openApp({ state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } }, ready: ".tv-tab.selected" });
  try {
    assert.equal(await selectedTab(s2), "Home");
    await watchFlashes(s2);
    await press(s2, "RightTrigger");
    await s2.until(async () => (await selectedTab(s2)) === "All");
    // LB/RB stay calm without popping Flash overlays; LT/RT section jumps confirm with Flash.
    await press(s2, "RightTrigger2");
    await s2.until(async () => (await selectedTab(s2)) === "Discover");
    await flashed(s2, "Discover");
    await press(s2, "RightTrigger2");
    await s2.until(async () => (await selectedTab(s2)).startsWith("Downloads"));
    await press(s2, "LeftTrigger2");
    await s2.until(async () => (await selectedTab(s2)) === "Discover");
  } finally {
    await s2.close();
  }
});

test("Discover's consoles row follows the shoulder buttons past the screen's edge and back to All, with a sort picked", async () => {
  const s2 = await openApp({ state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } }, ready: ".tv-tab.selected", width: 900, height: 600 });
  const { page } = s2;
  // More consoles than fit across.
  const MANY = ["nes", "gb", "snes", "vb", "n64", "gbc", "gc", "gba", "nds", "wii", "3ds", "wiiu", "switch", "sms", "gg", "saturn", "ps1", "ps2", "psp", "x360"].map((id) => ({ id, name: id.toUpperCase(), brand: "Nintendo" }));
  await page.route("**/api/v1/facets*", async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, json: { ...(await answer.json()), consoles: MANY } });
  });
  try {
    await page.reload();
    await page.locator(".tv-tab.selected").waitFor();
    await press(s2, "RightTrigger2");
    await s2.until(async () => (await selectedTab(s2)) === "Discover");
    const row = page.locator(".tv-chip-row.consoles");
    await row.waitFor();
    // A sort of the player's own: Filter is marked chosen too, and the row still follows the console, not Filter.
    await press(s2, "West");
    await page.locator(".tv-dropdown").waitFor();
    await press(s2, "DPadRight");
    await row.locator(".tv-filter-button.chosen").waitFor();
    await press(s2, "East");
    await page.locator(".tv-dropdown").waitFor({ state: "detached" });
    const CHOSEN = ".tv-filter.chosen:not(.tv-filter-button)";
    const shown = () => row.evaluate((r, chosen) => {
      const chip = r.querySelector(chosen).getBoundingClientRect();
      const box = r.getBoundingClientRect();
      return chip.left >= box.left - 1 && chip.right <= box.right + 1;
    }, CHOSEN);
    // Step by step to the last console, which starts past the screen's edge: each one picked is on the screen.
    const chips = row.locator(".tv-filter:not(.tv-filter-button)");
    const last = await chips.last().innerText();
    assert.equal(await chips.last().evaluate((c) => c.getBoundingClientRect().left >= c.parentElement.getBoundingClientRect().right), true, "the last starts out of sight");
    const chosen = () => row.locator(CHOSEN).innerText();
    /** RB, and the next console picked before the next press. */
    const step = async (btn = "RightTrigger") => {
      const was = await chosen();
      await press(s2, btn);
      await s2.until(async () => (await chosen()) !== was);
    };
    for (let i = 0; i < 40 && (await chosen()) !== last; i++) {
      await step("RightTrigger");
      assert.equal(await shown(), true, `the console after ${i + 1} steps is on the screen`);
    }
    assert.equal(await chosen(), last);
    // At the last console, RB stops cleanly (no wrap-around); holding LB scrubs cleanly back to All consoles.
    await press(s2, "RightTrigger");
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(await chosen(), last);
    await s2.pad("LeftTrigger", true);
    await s2.until(async () => (await chosen()) === "All consoles");
    await s2.pad("LeftTrigger", false);
    await s2.until(shown);
  } finally {
    await s2.close();
  }
});

test("Discover asks the catalog with the account's saved filters, and their order until another is picked", async () => {
  // More tools than Discover loads by itself: a whole list is put in another order without asking.
  const s2 = await openApp({ prepare: (api) => api.addApps(80, () => ({ consoles: ["n64"], projectType: "tool" })), state: { ...installed, settings: { tv: { style: "big" } } } });
  const { page, api } = s2;
  const asked = () => api.apiRequests().filter((r) => r.startsWith("/api/v1/apps?"));
  try {
    // Saved on the website ("Save as my default"): tools only, by name.
    const made = await fetch(`${api.account}/signin`, { method: "POST", body: JSON.stringify({ username: "saver", password: "a password for the test", create: true }) });
    assert.ok(made.ok);
    api.setCatalogDefaults("saver", { projectTypes: ["tool"], sort: "name" });
    await page.locator(".account button").click();
    const dialog = page.locator('[role="dialog"]');
    await dialog.locator('input[autocomplete="username"]').fill("saver");
    await dialog.locator('input[autocomplete="current-password"]').fill("a password for the test");
    await dialog.locator("button.primary").click();
    await page.locator(".account-button").waitFor();

    await page.locator(".tv-button").click();
    await page.locator(".tv-root").waitFor();
    await press(s2, "RightTrigger");
    await s2.until(async () => (await selectedTab(s2)) === "All");
    await press(s2, "RightTrigger2");
    await s2.until(async () => (await selectedTab(s2)) === "Discover");
    // One kind goes as projectType, several as projectTypes (packages/api).
    await s2.until(() => asked().some((r) => /projectTypes?=tool/.test(r) && r.includes("sort=name")));

    // Another order picked here wins over the saved one, and the saved narrowing stays.
    const before = asked().length;
    await press(s2, "West");
    await page.locator(".tv-dropdown").waitFor();
    // Sort, first: from the saved Name A–Z back past Most starred to Top rated.
    await press(s2, "DPadLeft");
    await press(s2, "DPadLeft");
    await s2.until(() => asked().slice(before).some((r) => /projectTypes?=tool/.test(r) && r.includes("sort=rating")));
  } finally {
    await s2.close();
  }
});

test("on Discover the shoulder buttons step through the consoles cleanly without wrapping, and Filter (X) narrows them", async () => {
  const s2 = await openApp({ state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } }, ready: ".tv-tab.selected" });
  const consoles = () => s2.page.locator(".tv-chip-row.consoles .tv-filter:not(.tv-filter-button)");
  const chosen = () => s2.page.locator(".tv-chip-row.consoles .tv-filter.chosen:not(.tv-filter-button)").innerText();
  try {
    await press(s2, "RightTrigger2");
    await s2.until(async () => (await selectedTab(s2)) === "Discover");
    await s2.until(async () => (await chosen()) === "All consoles");
    // The test catalog's consoles, by year: SNES, then N64; RB stops at N64 and LB returns to SNES/All without leaving Discover.
    await press(s2, "RightTrigger");
    await s2.until(async () => (await chosen()) === "SNES");
    await press(s2, "RightTrigger");
    await s2.until(async () => (await chosen()) === "N64");
    await press(s2, "RightTrigger");
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(await chosen(), "N64");
    await press(s2, "LeftTrigger");
    await s2.until(async () => (await chosen()) === "SNES");
    await press(s2, "RightTrigger");
    await s2.until(async () => (await chosen()) === "N64");
    assert.equal(await selectedTab(s2), "Discover");
    // Filter: X opens its list from the games, under its button. Its first line is the library's choice, left and right.
    /** What Filter/Sort picked, as the top right shows it. */
    const picks = { innerText: async () => (await s2.page.locator(".tv-filter-summary span").allInnerTexts()).join(", ") };
    const row = (name) => s2.page.locator(".tv-dropdown li", { hasText: name });
    // Not installed first: a game uninstalled and kept in the library is found here, as one never got is.
    assert.equal(await picks.innerText(), "Recently added, Not installed");
    await press(s2, "West");
    await s2.page.locator(".tv-dropdown").waitFor();
    // Sort first: left and right change the catalog's order; then the library's choice.
    await press(s2, "DPadRight");
    await s2.until(async () => (await picks.innerText()) === "Recently updated, Not installed");
    await press(s2, "DPadLeft");
    await s2.until(async () => (await picks.innerText()) === "Recently added, Not installed");
    await press(s2, "DPadDown");
    await press(s2, "DPadRight");
    await s2.until(async () => (await picks.innerText()) === "Recently added, Not in library");
    await press(s2, "DPadRight");
    await s2.until(async () => (await picks.innerText()) === "Recently added, In library");
    await press(s2, "DPadLeft");
    await press(s2, "DPadLeft");
    await s2.until(async () => (await picks.innerText()) === "Recently added, Not installed");
    // Handhelds: neither console is one, so the one shown goes back to All, and there's nothing.
    await row("Handhelds").click();
    await s2.until(async () => (await chosen()) === "All consoles");
    await s2.page.getByText("No consoles match this filter").waitFor();
    assert.equal(await consoles().filter({ hasText: "N64" }).count(), 0);
    // More than one at once: Home consoles too, and Nintendo; then B closes the list.
    await row("Home consoles").click();
    await row("Nintendo").click();
    await consoles().filter({ hasText: "N64" }).waitFor();
    await press(s2, "East");
    await s2.page.locator(".tv-dropdown").waitFor({ state: "detached" });
    assert.equal(await picks.innerText(), "Nintendo, Home consoles, Handhelds");
    assert.deepEqual(await consoles().allInnerTexts(), ["All consoles", "SNES", "N64"]);
  } finally {
    await s2.close();
  }
});

test("TV mode's buttons are the player's: with A and B swapped, B changes a setting and A goes back", async () => {
  const swapped = { tvMode: "on", tv: { style: "big" }, pad: { confirm: ["East"], back: ["South"] } };
  const s2 = await openApp({ state: { ...installed, settings: swapped }, ready: ".tv-tab.selected" });
  try {
    await press(s2, "Start");
    const first = s2.page.locator(".tv-settings li").first();
    await first.waitFor();
    const before = await first.innerText();
    await press(s2, "East");
    await s2.until(async () => (await first.innerText()) !== before);
    await press(s2, "South");
    await s2.page.locator(".tv-settings").waitFor({ state: "detached" });
  } finally {
    await s2.close();
  }
});

test("Steam's Game Mode opens in TV mode, whose Settings have Close; with it off, a controller reaches the desktop's Close", async () => {
  const tv = await openApp({ state: { ...installed, settings: { tv: { style: "big" } } }, width: 1113, height: 696, config: { gameMode: true }, ready: ".tv-tab.selected" });
  try {
    await press(tv, "Start");
    await tv.page.locator(".tv-settings li", { hasText: "Close Quiver" }).waitFor();
  } finally {
    await tv.close();
  }
  const s2 = await openApp({ state: { ...installed, settings: { tvMode: "off" } }, width: 1113, height: 696, config: { gameMode: true } });
  try {
    assert.equal(await s2.page.locator(".tv-root").count(), 0);
    assert.equal(await s2.page.locator(".window-controls button").count(), 1);
    await reach.install(s2.app);
    // Up from the page, then along the top bar's buttons beside its pages (which the shoulder buttons go between).
    assert.doesNotMatch(await reach.pressOn(s2.app, ".close-window", "DPadUp"), /^not reached/);
  } finally {
    await s2.close();
  }
});

test("Play on a game that needs the player's own copy opens its setup over TV mode, and the controller works it", async () => {
  const needsCopy = (api) =>
    api.setEntry("test-port", {
      launcher: { folderName: "test-port", filesToAdd: ["portable.txt"], setupFiles: [{ id: "rom", label: "Test Port ROM", accepted: [], destination: "baserom.z64" }] },
    });
  const s2 = await openApp({ state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } }, prepare: needsCopy, ready: ".tv-tab.selected" });
  try {
    await press(s2, "RightTrigger");
    await s2.until(async () => (await selectedTab(s2)) === "All");
    await s2.page.locator(".tv-tile.focused").waitFor();
    await press(s2, "South");
    // Upstream's setup (own-copy-setup.tsx), reachable over TV mode rather than in the desktop underneath it.
    const prompt = s2.page.locator(".own-copy-prompt");
    await prompt.waitFor();
    assert.equal(await prompt.evaluate((el) => el.closest("[inert]") === null), true);
    assert.equal(await s2.app.execute(() => window.__calls.some((c) => c.cmd === "launch")), false, "not started without its copy");
    // The controller is the dialog's while it's open: the d-pad goes through its buttons, B closes it, and TV mode has
    // the controller again.
    const focused = () => s2.page.evaluate(() => document.activeElement?.textContent?.trim());
    await s2.until(async () => (await focused()) === "Choose a file…");
    await press(s2, "DPadRight");
    await s2.until(async () => (await focused()) === "Play without it");
    await press(s2, "East");
    await prompt.waitFor({ state: "detached" });
    await press(s2, "LeftTrigger");
    await s2.until(async () => (await selectedTab(s2)) === "Home");
  } finally {
    await s2.close();
  }
});

test("an install's question about a file Quiver hasn't verified opens over TV mode, and held X stops the download", async () => {
  // As Donkey Kong 64's release reached a player: its one file changed since Quiver checked it, which asks first. Under
  // the desktop, TV mode showed it downloading for ever, and every download after it waited behind it.
  const changed = (api) =>
    api.setReleases("test-port", [
      {
        id: "release_1.0.0",
        version: "1.0.0",
        releasedAt: Date.UTC(2026, 0, 1),
        prerelease: false,
        assets: [{ id: "a", url: "https://example.com/Port-windows-x64.zip", filename: "Port-windows-x64.zip", os: "windows", architecture: "x64", format: "zip", unverifiedChecksum: `sha256:${"a".repeat(64)}` }],
      },
    ]);
  const s2 = await openApp({
    state: { library: installed.library, installs: {}, settings: { tvMode: "on", tv: { style: "big" } } },
    config: { os: "windows", arch: "x64" },
    prepare: changed,
    ready: ".tv-tab.selected",
  });
  try {
    await press(s2, "RightTrigger2");
    await s2.until(async () => (await selectedTab(s2)) === "Discover");
    const focused = s2.page.locator(".tv-tile.focused");
    await focused.waitFor();
    for (let i = 0; i < 8 && !(await focused.getAttribute("aria-label")).startsWith("Test Port"); i++) {
      const was = await focused.getAttribute("aria-label");
      await press(s2, "DPadRight");
      await s2.until(async () => (await focused.getAttribute("aria-label")) !== was);
    }
    assert.match(await focused.getAttribute("aria-label"), /^Test Port/);
    await press(s2, "South");
    const prompt = s2.page.locator(".unverified-prompt");
    await prompt.waitFor();
    assert.equal(await prompt.evaluate((el) => el.closest("[inert]") === null), true);
    // Regression: <Dialog> must stay inside .tv-picker-layer (z-1001) so it paints above .tv-root (z-1000), not behind it.
    assert.equal(await prompt.evaluate((el) => el.closest(".tv-picker-layer") !== null), true, "dialog must stay inside .tv-picker-layer");
    assert.equal(
      await prompt.evaluate((el) => {
        const dialog = el.closest('[role="dialog"]');
        const r = dialog.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return Boolean(hit && dialog.contains(hit));
      }),
      true,
      "dialog must be visibly on top of TV mode at its center (not occluded by .tv-root)",
    );
    assert.match(await prompt.innerText(), /Install a file Quiver didn't check\?|Port-windows-x64\.zip changed/);
    // The controller is the question's: Cancel first, then Install anyway.
    const button = () => s2.page.evaluate(() => document.activeElement?.textContent?.trim());
    await s2.until(async () => (await button()) === "Cancel");
    await press(s2, "DPadRight");
    await s2.until(async () => (await button()) === "Install anyway");
    await press(s2, "South");
    await prompt.waitFor({ state: "detached" });
    await s2.until(() => s2.app.execute(() => window.__installs.has("entry_test-port")));
    // Downloading, its tile offers Cancel on a held X, which stops it.
    await s2.until(async () => (await s2.page.locator(".tv-hints").innerText()).includes("Cancel"));
    await s2.pad("West", true);
    await s2.until(() => s2.app.execute(() => !window.__installs.has("entry_test-port")));
    await s2.pad("West", false);
    assert.equal(await s2.app.execute(() => window.__calls.some((c) => c.cmd === "cancel_install")), true);
  } finally {
    await s2.close();
  }
});

test("a game with an update waiting is on Home's Updates shelf", async () => {
  const waiting = { ...installed, installs: { "entry_test-port": { ...state.installs["entry_test-port"], version: "0.7.0" } } };
  const tv = await openApp({ state: { ...waiting, settings: { tvMode: "on", tv: { style: "big" } } }, ready: ".tv-tab.selected" });
  try {
    await tv.page.getByText("Updates available").waitFor();
  } finally {
    await tv.close();
  }
});

test("Discover sorts by release date once a console is picked, not the whole catalog", async () => {
  const s2 = await openApp({ state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } }, ready: ".tv-tab.selected" });
  try {
    await press(s2, "RightTrigger2");
    await s2.until(async () => (await selectedTab(s2)) === "Discover");
    await s2.page.locator(".tv-chip-row.consoles").waitFor();
    await press(s2, "West");
    await s2.page.locator(".tv-dropdown").waitFor();
    // Sort, first: Recently added, Recently updated, Top rated, Most starred, Name A–Z, then Release date, oldest first.
    for (let i = 0; i < 5; i++) await press(s2, "DPadRight");
    await s2.until(async () => (await s2.page.locator(".tv-filter-summary span").first().innerText()) === "Release date, oldest first");
    await press(s2, "East");
    await s2.page.locator(".tv-dropdown").waitFor({ state: "detached" });
    await s2.page.getByText("Pick a console to sort by release date").waitFor();
    // A console: its games, in order.
    await press(s2, "RightTrigger");
    await s2.page.getByText("Pick a console to sort by release date").waitFor({ state: "detached" });
    await s2.page.locator(".tv-discover [data-index]", { hasText: "Tampered Port" }).first().waitFor();
  } finally {
    await s2.close();
  }
});

test("X in the library's tabs opens Sort: a pick sorts every tab, flashes its name and is kept", async () => {
  const s2 = await openApp({ state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } }, ready: ".tv-tab.selected" });
  try {
    await press(s2, "RightTrigger");
    await s2.until(async () => (await selectedTab(s2)) === "All");
    await s2.page.locator(".tv-hints-right", { hasText: "Sort" }).waitFor();
    await press(s2, "West");
    const list = s2.page.locator(".tv-sort-list");
    await list.waitFor();
    assert.deepEqual(
      (await list.locator("li .tv-settings-label").allInnerTexts()).slice(0, 4),
      ["App name", "Game name", "Release date, oldest first", "Release date, newest first"],
    );
    await watchFlashes(s2);
    await list.locator("li", { hasText: "Most played" }).click();
    await list.waitFor({ state: "detached" });
    await flashed(s2, "Most played");
    assert.deepEqual(await s2.app.execute(() => window.__files.settings.tv), { style: "big", sort: "playtime" });
    // B closes it without changing anything.
    await press(s2, "West");
    await list.waitFor();
    await press(s2, "East");
    await list.waitFor({ state: "detached" });
    assert.deepEqual(await s2.app.execute(() => window.__files.settings.tv), { style: "big", sort: "playtime" });
  } finally {
    await s2.close();
  }
});

test("TV mode's settings are kept in the launcher's, only those changed", async () => {
  const s2 = await openApp({ state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } }, ready: ".tv-tab.selected" });
  try {
    await press(s2, "Start");
    // Clicked, not focused first: the row clicked changes.
    await s2.page.locator(".tv-settings li", { hasText: "Reduce motion" }).click();
    await s2.page.locator(".tv-root.tv-reduce-motion").waitFor();
    assert.deepEqual(await s2.app.execute(() => window.__files.settings.tv), { style: "big", reduceMotion: true });
  } finally {
    await s2.close();
  }
});

test("Easy setup (OwnCopyPrompt) opens visibly over TV mode, shows controller hints, and picks files via the fullscreen TV file browser", async () => {
  const rom = { id: "rom", label: "Game ROM", destination: "baserom.z64", extensions: ["z64"], accepted: [{ algo: "sha1", value: "ab".repeat(20), label: "US 1.0" }] };
  const places = [
    { name: "Desktop", path: "C:\\Users\\Player\\Desktop", kind: "quick" },
    { name: "Downloads", path: "C:\\Users\\Player\\Downloads", kind: "quick" },
    { name: "Drive C:", path: "C:\\", kind: "drive", free: 9_700_000_000 },
    { name: "Drive D:", path: "D:\\", kind: "drive", free: 224_000_000_000 },
    { name: "Quiver Library", path: "C:\\Games\\Quiver", kind: "library", free: 224_000_000_000 },
  ];
  const browse = {
    "C:\\Users\\Player\\Downloads": {
      path: "C:\\Users\\Player\\Downloads",
      parent: "C:\\Users\\Player",
      entries: [
        { name: "Subfolder", folder: true },
        { name: "notes.txt", folder: false, size: 1024 },
      ],
      places,
    },
    "D:\\": {
      path: "D:\\",
      parent: null,
      entries: [
        { name: "ROMs", folder: true },
        { name: "readme.txt", folder: false, size: 512 },
      ],
      places,
    },
    "D:\\ROMs": {
      path: "D:\\ROMs",
      parent: "D:\\",
      entries: [
        { name: "baserom.z64", folder: false, size: 33_554_432 },
        { name: "other.bin", folder: false, size: 4096 },
      ],
      places,
    },
  };
  const s2 = await openApp({
    state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } }, browse, browseDefault: "C:\\Users\\Player\\Downloads" },
    config: { os: "windows", arch: "x64" },
    prepare: (api) => api.setEntry("test-port", { launcher: { folderName: "test-port", setupFiles: [rom] } }),
    ready: ".tv-tab.selected",
  });
  try {
    // TV mode informs Rust to route file/folder pickers through Quiver's in-app TV file browser.
    await s2.until(() => s2.app.execute(() => window.__calls.some((c) => c.cmd === "tv_picker_mode" && c.args?.on === true)));
    await press(s2, "South");
    const dialog = s2.page.locator(".own-copy-prompt");
    await dialog.waitFor();
    assert.equal(await dialog.evaluate((el) => el.closest(".tv-picker-layer") !== null), true, "Easy setup dialog must render inside .tv-picker-layer");
    assert.equal(
      await dialog.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return Boolean(hit && el.contains(hit));
      }),
      true,
      "Easy setup dialog must paint above .tv-root at its center",
    );
    assert.equal(await s2.page.locator(".tv-picker-layer[data-ring]").count(), 1, "controller focus ring must be active on .tv-picker-layer");
    assert.equal(
      await s2.page.evaluate(() => document.querySelector(".pad-halo")?.classList.contains("off")),
      true,
      "desktop .pad-halo must stay hidden while a zoomed .tv-picker-layer dialog is focused",
    );
    await s2.page.locator(".tv-dialog-hints").waitFor();

    // Activate "Choose a file…" via controller -> opens the fullscreen TV File Browser above Easy Setup.
    await s2.until(() => s2.page.evaluate(() => document.activeElement?.textContent?.includes("Choose a file")));
    await press(s2, "South");
    const browser = s2.page.locator(".tv-file-browser");
    await browser.waitFor();
    assert.equal(
      await browser.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return Boolean(hit && el.contains(hit));
      }),
      true,
      "TV File Browser must paint above both TV mode and Easy Setup",
    );
    // Sidebar displays Quick access, Drives (with free space), and Game library.
    await browser.getByText("Drive D:").waitFor();
    await browser.getByText("Quiver Library").waitFor();

    // Move Left into Places sidebar, navigate down to Drive D:, and open it.
    await press(s2, "DPadLeft");
    await browser.locator(".tv-file-places [data-focused='true']").waitFor();
    const focusedPlace = () => browser.locator(".tv-file-places [data-focused='true']").innerText();
    for (let i = 0; i < 6 && !(await focusedPlace()).includes("Drive D:"); i++) {
      const was = await focusedPlace();
      await press(s2, "DPadDown");
      await s2.until(async () => (await focusedPlace()) !== was);
    }
    assert.match(await focusedPlace(), /Drive D:/);
    await press(s2, "South");
    await browser.getByText("ROMs").waitFor();

    // Open ROMs folder (skipping Refresh row), verify .z64 filter hides other.bin until X toggles all files.
    const focusedRow = () => browser.locator(".tv-file-list [data-focused='true']").innerText();
    for (let i = 0; i < 4 && !(await focusedRow()).includes("ROMs"); i++) {
      const was = await focusedRow();
      await press(s2, "DPadDown");
      await s2.until(async () => (await focusedRow()) !== was);
    }
    await press(s2, "South");
    await browser.getByText("baserom.z64").waitFor();
    assert.equal(await browser.getByText("other.bin").count(), 0, "extension filter hides non-matching files by default");
    await press(s2, "West");
    await browser.getByText("other.bin").waitFor();
    await press(s2, "West");
    await browser.getByText("other.bin").waitFor({ state: "detached" });

    // Select baserom.z64 with South -> closes TV file browser and sends picked path back to Easy Setup.
    for (let i = 0; i < 4 && !(await focusedRow()).includes("baserom.z64"); i++) {
      const was = await focusedRow();
      await press(s2, "DPadDown");
      await s2.until(async () => (await focusedRow()) !== was);
    }
    await press(s2, "South");
    await browser.waitFor({ state: "detached" });
    await s2.until(() => s2.app.execute(() => window.__calls.some((c) => c.cmd === "picked" && c.args?.path === "D:\\ROMs\\baserom.z64")));
  } finally {
    await s2.close();
  }
});

test("TV File Browser folder mode picks the current folder with X and hands controller focus right back to Easy Setup on cancel", async () => {
  const rom = { id: "rom", label: "Switch Game", destination: "game.nsp", extensions: ["nsp"], orFolder: true, accepted: [] };
  const browse = {
    "C:\\Games": {
      path: "C:\\Games",
      parent: "C:\\",
      entries: [{ name: "Switch", folder: true }],
      places: [{ name: "Drive C:", path: "C:\\", kind: "drive", free: 4_000_000_000_000 }],
    },
    "C:\\Games\\Switch": {
      path: "C:\\Games\\Switch",
      parent: "C:\\Games",
      entries: [],
      places: [{ name: "Drive C:", path: "C:\\", kind: "drive", free: 4_000_000_000_000 }],
    },
  };
  const s2 = await openApp({
    state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } }, browse, browseDefault: "C:\\Games" },
    config: { os: "windows", arch: "x64" },
    prepare: (api) => api.setEntry("test-port", { launcher: { folderName: "test-port", setupFiles: [rom] } }),
    ready: ".tv-tab.selected",
  });
  try {
    // Open Details: primary CTA says "Set up & play" and toolbar includes "Set up copy".
    await press(s2, "North");
    await s2.page.locator(".tv-details").waitFor();
    await s2.page.locator(".tv-details-actions button", { hasText: "Set up & play" }).waitFor();
    await s2.page.locator(".tv-details-actions button", { hasText: "Set up copy" }).waitFor();

    // Trigger Easy Setup via "Set up & play", open file picker, cancel immediately, then move Right to "Choose a folder…".
    await press(s2, "South");
    await s2.page.locator(".own-copy-prompt").waitFor();
    await s2.until(() => s2.page.evaluate(() => document.activeElement?.textContent?.includes("Choose a file")));
    await press(s2, "South");
    const browser = s2.page.locator(".tv-file-browser");
    await browser.waitFor();
    await browser.getByText("3.6 TB free").waitFor();
    // Immediate controller D-pad right must work without dropping the press: sent from the page the moment the browser is
    // off the screen, as from here it only sometimes lands before the controls are handed back.
    await s2.page.evaluate(() => {
      new MutationObserver((_, watch) => {
        if (document.querySelector(".tv-file-browser")) return;
        watch.disconnect();
        for (const down of [true, false]) window.__TAURI_INTERNALS__.invoke("plugin:event|emit", { event: "pad", payload: { key: "DPadRight", down } });
      }).observe(document.body, { subtree: true, childList: true });
    });
    await press(s2, "North");
    await browser.waitFor({ state: "detached" });
    await s2.until(() => s2.page.evaluate(() => document.activeElement?.textContent?.includes("Choose a folder")));
    await press(s2, "South");
    await browser.waitFor();
    await browser.getByText("Use this folder").first().waitFor();
    // Navigate into Switch subfolder and pick it via West (X = Use this folder).
    const focusedRow = () => browser.locator(".tv-file-list [data-focused='true']").innerText();
    for (let i = 0; i < 4 && !(await focusedRow()).includes("Switch"); i++) {
      const was = await focusedRow();
      await press(s2, "DPadDown");
      await s2.until(async () => (await focusedRow()) !== was);
    }
    await press(s2, "South");
    await browser.getByText("C:\\Games\\Switch").first().waitFor();
    await press(s2, "West");
    await browser.waitFor({ state: "detached" });
    await s2.until(() => s2.app.execute(() => window.__calls.some((c) => c.cmd === "picked" && c.args?.path === "C:\\Games\\Switch")));
  } finally {
    await s2.close();
  }
});

test("multi-game packs in TV Details can be navigated and launched with the controller", async () => {
  const s2 = await openApp({
    state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } },
    config: { os: "windows", arch: "x64" },
    prepare: (api) =>
      api.setEntry("test-port", {
        games: [
          { id: "g1", title: "Alpha Quest", slug: "alpha-quest" },
          { id: "g2", title: "Beta Odyssey", slug: "beta-odyssey" },
        ],
      }),
    ready: ".tv-tab.selected",
  });
  try {
    await press(s2, "North");
    await s2.page.locator(".tv-details").waitFor();
    await s2.page.locator(".tv-details").getByText("Alpha Quest", { exact: true }).waitFor();
    await press(s2, "DPadDown");
    await s2.page.locator(".tv-hints-right", { hasText: "Play Alpha Quest" }).waitFor();
    await press(s2, "DPadRight");
    await s2.page.locator(".tv-hints-right", { hasText: "Play Beta Odyssey" }).waitFor();
    await press(s2, "South");
    await s2.until(() => s2.app.execute(() => window.__calls.some((c) => c.cmd === "launch")));
  } finally {
    await s2.close();
  }
});

test("UpdatePrompt in TV mode supports D-pad/arrow navigation between buttons as well as face-button shortcuts", async () => {
  const waiting = { ...installed, installs: { "entry_test-port": { ...state.installs["entry_test-port"], version: "0.7.0" } } };
  const s2 = await openApp({ state: { ...waiting, settings: { tvMode: "on", tv: { style: "big" } } }, ready: ".tv-tab.selected" });
  try {
    // Wait for the catalog check to mark Test Port as having an update waiting before pressing South.
    await s2.page.getByText("Updates available").waitFor();
    // Press South on Test Port -> UpdatePrompt opens with Update & play focused.
    await press(s2, "South");
    const buttons = s2.page.locator(".tv-dialog-buttons button");
    await buttons.first().waitFor();
    assert.equal(await s2.page.locator(".tv-dialog-buttons button[data-focused='true']").innerText(), "Update & play");
    // Step right twice to "Play without updating" and press South -> launches without updating.
    await press(s2, "DPadRight");
    await s2.until(async () => (await s2.page.locator(".tv-dialog-buttons button[data-focused='true']").innerText()) === "Update");
    await press(s2, "DPadRight");
    await s2.until(async () => (await s2.page.locator(".tv-dialog-buttons button[data-focused='true']").innerText()) === "Play without updating");
    await press(s2, "South");
    await s2.until(() => s2.app.execute(() => window.__calls.some((c) => c.cmd === "launch")));
  } finally {
    await s2.close();
  }
});

test("L3 opens Jump-to picker and TV Settings has full desktop parity with D-pad tab nav and live controller rebinding", async () => {
  const browse = {
    "C:\\ROMs": {
      path: "C:\\ROMs",
      parent: "C:\\",
      entries: [],
      places: [{ name: "Drive C:", path: "C:\\", kind: "drive", free: 500_000_000_000 }],
    },
  };
  const s2 = await openApp({
    state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } }, browse, browseDefault: "C:\\ROMs" },
    config: { os: "windows", arch: "x64" },
    ready: ".tv-tab.selected",
  });
  try {
    // L3 opens Jump-to picker; navigate to Settings tile and open it.
    await press(s2, "LeftThumb");
    const jump = s2.page.locator(".tv-console-jump");
    await jump.waitFor();
    await jump.getByText("Settings").click();
    await jump.waitFor({ state: "detached" });
    await s2.page.locator(".tv-settings").waitFor();

    // D-pad Up from row 0 moves onto the section tabs bar, then D-pad Right glides across ALL desktop sections.
    await press(s2, "DPadUp");
    await press(s2, "DPadRight");
    await s2.page.locator(".tv-settings-tabs [aria-selected='true']", { hasText: "General" }).waitFor();
    // Desktop-only Settings layout and Discover rows are hidden inside Big TV Mode.
    assert.equal(await s2.page.locator(".tv-settings-launcher-host").getByText("Settings layout", { exact: true }).count(), 0);
    await press(s2, "DPadRight");
    await s2.page.locator(".tv-settings-tabs [aria-selected='true']", { hasText: "UI" }).waitFor();
    // Desktop-only UI controls (Theme, Full screen, Top Bar, Library look) are hidden; Language and Interface size stay.
    await s2.page.locator('.tv-settings-launcher-host select[aria-label="Interface size"]').waitFor();
    assert.equal(await s2.page.locator('.tv-settings-launcher-host [aria-label="Theme"]').count(), 0);
    assert.equal(await s2.page.locator('.tv-settings-launcher-host [aria-label="Full screen"]').count(), 0);
    assert.equal(await s2.page.locator(".tv-settings-launcher-host").getByText("Top Bar", { exact: true }).count(), 0);
    await press(s2, "DPadRight");
    await s2.page.locator(".tv-settings-tabs [aria-selected='true']", { hasText: "Apps" }).waitFor();
    // Apps section reuses desktop SectionBody (Game copies, App install folders, Cloud saves, Download cache).
    await s2.page.locator(".tv-settings-launcher-host").getByText("Game copies", { exact: true }).waitFor();

    // D-pad Right to Navigation: desktop Mouse hover card is hidden; Controller + live Bindings table are front and center.
    await press(s2, "DPadRight");
    await s2.page.locator(".tv-settings-tabs [aria-selected='true']", { hasText: "Navigation" }).waitFor();
    assert.equal(await s2.page.locator('.tv-settings-launcher-host [aria-label="Mouse wheel speed"]').count(), 0);
    const bindBtn = s2.page.locator('.tv-settings-launcher-host button[aria-label="Forward: controller"]');
    await bindBtn.waitFor();
    await bindBtn.click();
    await s2.until(async () => (await bindBtn.textContent())?.includes("Press a button"));
    await press(s2, "LeftThumb");
    await s2.until(async () => !(await bindBtn.textContent())?.includes("Press a button"));
    const savedPad = await s2.app.execute(
      () => window.__calls.filter((c) => c.cmd === "write_state" && c.args?.name === "settings").at(-1)?.args?.value?.pad,
    );
    assert.ok(savedPad?.forward?.includes("LeftThumb"), `expected Forward bound to LeftThumb, got ${JSON.stringify(savedPad)}`);

    // D-pad Right reaches Quiver App and Integration, then D-pad Left returns all the way to TV Mode.
    await s2.page.locator('.tv-settings-tabs [data-settings-tab="controllers"]').focus();
    await press(s2, "DPadRight");
    await s2.page.locator(".tv-settings-tabs [aria-selected='true']", { hasText: "Quiver App" }).waitFor();
    await press(s2, "DPadRight");
    await s2.page.locator(".tv-settings-tabs [aria-selected='true']", { hasText: "Integration" }).waitFor();

    // Pure controller Down into body -> Up back to tabs must stay on Integration (never yank to TV Mode).
    await press(s2, "DPadDown");
    await s2.until(async () => s2.page.evaluate(() => Boolean(document.activeElement?.closest(".tv-settings-launcher-host"))));
    await press(s2, "DPadUp");
    await s2.page.locator(".tv-settings-tabs [aria-selected='true']", { hasText: "Integration" }).waitFor();
    assert.equal(
      await s2.page.evaluate(() => document.activeElement?.getAttribute("data-settings-tab")),
      "advanced",
      "DPadUp from top of a Settings section must land back on the same active tab",
    );

    for (let i = 0; i < 6; i++) await press(s2, "DPadLeft");
    await s2.page.locator(".tv-settings-tabs [aria-selected='true']", { hasText: "TV Mode" }).waitFor();
    await press(s2, "DPadDown");
    await s2.page.locator(".tv-settings .tv-settings-list li.focused", { hasText: "Updates when playing" }).waitFor();
  } finally {
    await s2.close();
  }
});

test("TV Settings: presses quicker than the screen draws each go to where the one before left the controls", async () => {
  const s2 = await openApp({
    state: { ...installed, settings: { tvMode: "on", tv: { style: "big", updateBehavior: "ask" } } },
    config: { os: "windows", arch: "x64" },
    ready: ".tv-tab.selected",
  });
  try {
    const { page } = s2;
    await press(s2, "Start");
    const focused = page.locator(".tv-settings .tv-settings-list li.focused");
    await focused.filter({ hasText: "Updates when playing" }).waitFor();

    // To the tabs and back down into the list, then on to its second row.
    await burst(s2, "DPadUp", "DPadDown", "DPadDown");
    await focused.filter({ hasText: "After getting a game" }).waitFor();

    // Up to the tabs, then Right twice: past General (where spatial.ts takes over) to UI, with no setting changed.
    await burst(s2, "DPadUp", "DPadUp", "DPadRight", "DPadRight");
    await page.locator(".tv-settings-tabs [aria-selected='true']", { hasText: /^UI$/ }).waitFor();
    assert.equal(await s2.app.execute(() => window.__files.settings.tv.updateBehavior ?? "ask"), "ask", "Right went to the tabs, not the setting under them");
  } finally {
    await s2.close();
  }
});

test("TV Settings: RB or Right into General is one press, and doesn't go on moving what's under Settings", async () => {
  const s2 = await openApp({ state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } }, ready: ".tv-tab.selected" });
  try {
    const { page } = s2;
    const tab = (id) => page.locator(`.tv-tab.selected[data-tab="${id}"]`).waitFor();
    await press(s2, "RightTrigger");
    await tab("all");
    await page.locator(".tv-tile.focused").waitFor();
    const under = () => page.evaluate(() => [document.querySelector(".tv-tile.focused")?.textContent, document.querySelectorAll(".tv-tab.scrubbing").length]);
    const before = await under();
    for (const keys of [["RightTrigger"], ["DPadUp", "DPadRight"]]) {
      await press(s2, "Start");
      await page.locator(".tv-settings .tv-settings-list li.focused").waitFor();
      for (const key of keys) await press(s2, key);
      await page.locator(".tv-settings-tabs [aria-selected='true']", { hasText: /^General$/ }).waitFor();
      // Longer than a held button waits before it repeats.
      await new Promise((r) => setTimeout(r, 600));
      assert.deepEqual(await under(), before, `after ${keys.at(-1)}`);
      await press(s2, "East");
      await page.locator(".tv-settings").waitFor({ state: "detached" });
    }
    // The next press of a tab button goes from the tab that was open: LB from All is Home.
    await press(s2, "LeftTrigger");
    await tab("home");
  } finally {
    await s2.close();
  }
});

const slowTap = async (key) => {
  const s = await openApp({ state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } }, ready: ".tv-tab.selected" });
  try {
    const { page } = s;
    await press(s, "Start");
    await page.locator(".tv-settings .tv-settings-list li.focused").waitFor();
    await page.evaluate(() => {
      // Every move: the Settings rows the focus goes down (two drawn at once are two), and the right stick's scrolls.
      window.__moved = 0;
      const rows = () => [...document.querySelectorAll(".tv-settings .tv-settings-list li")];
      const at = () => rows().findIndex((li) => li.classList.contains("focused"));
      let last = at();
      new MutationObserver(() => {
        const now = at();
        if (now < 0) return;
        window.__moved += (now - last + rows().length) % rows().length;
        last = now;
      }).observe(document.querySelector(".tv-settings"), { subtree: true, attributes: true, childList: true });
      window.addEventListener("quiver-tv-fast-scroll", () => window.__moved++);
      // Heard after TV mode's own listener: a slow press, its release coming only once the page is free again.
      const { invoke, transformCallback } = window.__TAURI_INTERNALS__;
      window.__busy = 0;
      const handler = transformCallback(({ payload: { key, down } }) => {
        window.__letGo = !down;
        if (!down || !window.__busy) return;
        for (const end = performance.now() + window.__busy; performance.now() < end; );
        invoke("plugin:event|emit", { event: "pad", payload: { key, down: false } });
      });
      return invoke("plugin:event|listen", { event: "pad", handler });
    });
    const moved = () => page.evaluate(() => window.__moved);
    await page.evaluate(() => Object.assign(window, { __busy: 400, __moved: 0, __letGo: false }));
    await s.pad(key, true);
    await s.until(() => page.evaluate(() => window.__letGo));
    await page.waitForTimeout(200); // For the screen to draw where that came to.
    assert.equal(await moved(), 1, "one tap, one move");

    await page.evaluate(() => Object.assign(window, { __busy: 0, __moved: 0 }));
    await s.pad(key, true);
    await page.waitForTimeout(1000);
    await s.pad(key, false);
    await page.waitForTimeout(100);
    const held = await moved();
    assert.ok(held >= 4, `held for a second, it repeats (${held} moves)`);
    await page.waitForTimeout(400);
    assert.equal(await moved(), held, "none once let go");
  } finally {
    await s.close();
  }
};
for (const key of ["DPadDown", "RightStickDown"])
  test(`${key}: a tap that keeps the page busy past the repeat delay moves once, and held it repeats until let go`, () => slowTap(key));

for (const [name, hold] of [
  ["an arrow key", (s, down) => s.page.keyboard[down ? "down" : "up"]("ArrowDown")],
  ["the d-pad", (s, down) => s.pad("DPadDown", down)],
])
  test(`leaving TV mode with ${name} held down ends its repeats and their sounds`, async () => {
    const s = await openApp({ state: { ...installed, settings: { tv: { style: "big" } } } });
    try {
      const { page } = s;
      // Every sound, counted without needing the machine to have any audio.
      await page.evaluate(() => {
        window.__sounds = 0;
        const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
        const node = { frequency: param, gain: param, connect: (to) => to, start: () => window.__sounds++, stop() {} };
        window.AudioContext = class {
          state = "running";
          currentTime = 0;
          createOscillator = () => node;
          createGain = () => node;
          close = async () => {};
        };
      });
      const sounds = () => page.evaluate(() => window.__sounds);
      await page.locator(".tv-button").click();
      await page.locator(".tv-root").waitFor();
      await press(s, "Start");
      await page.locator(".tv-settings .tv-settings-list li.focused").waitFor();
      const before = await sounds();
      await hold(s, true);
      await s.until(async () => (await sounds()) >= before + 4);
      await page.locator(".tv-settings li", { hasText: "Switch to desktop mode" }).click();
      await page.locator(".tv-root").waitFor({ state: "detached" });
      const left = await sounds();
      await hold(s, false);
      await page.waitForTimeout(600);
      assert.equal(await sounds(), left, "no sounds once TV mode is gone");
    } finally {
      await s.close();
    }
  });

/** Holds `key` till `focused` has moved a few times, then takes the window's focus away: the key's release never comes. */
const loseFocusHolding = async (s, key, focused) => {
  const { page } = s;
  await page.evaluate((focused) => {
    window.__moved = 0;
    let last = document.querySelector(focused);
    new MutationObserver(() => {
      const now = document.querySelector(focused);
      if (now !== last) window.__moved++;
      last = now;
    }).observe(document.body, { subtree: true, attributes: true, childList: true });
  }, focused);
  const moved = () => page.evaluate(() => window.__moved);
  await page.keyboard.down(key);
  await s.until(async () => (await moved()) >= 4);
  await page.evaluate(() => window.dispatchEvent(new FocusEvent("blur")));
  await page.waitForTimeout(100); // For the last move to be drawn.
  const lost = await moved();
  await page.waitForTimeout(600);
  assert.equal(await moved(), lost, "no moves with the window behind another");
  // Back in front, the key works as before.
  await page.keyboard.up(key);
  await page.keyboard.down(key);
  await s.until(async () => (await moved()) >= lost + 4);
  await page.keyboard.up(key);
};

test("the on-screen keyboard stops moving when the window loses focus with an arrow key held", async () => {
  const s = await openApp({ state: { ...installed, settings: { tvMode: "on", tv: { style: "desktop" } } }, config: { os: "windows", arch: "x64" } });
  try {
    const search = s.page.locator('input[placeholder*="Search your library"]');
    await search.waitFor();
    await search.focus();
    await s.page.evaluate(() => document.documentElement.setAttribute("data-navigating", ""));
    await press(s, "South");
    await s.page.locator(".desktop-osk button[data-focused='true']").waitFor();
    await loseFocusHolding(s, "ArrowRight", ".desktop-osk button[data-focused='true']");
  } finally {
    await s.close();
  }
});

test("the TV file browser stops moving when the window loses focus with an arrow key held", async () => {
  const rom = { id: "rom", label: "Game ROM", destination: "baserom.z64", extensions: ["z64"], accepted: [{ algo: "sha1", value: "ab".repeat(20), label: "US 1.0" }] };
  const entries = Array.from({ length: 200 }, (_, i) => ({ name: `Folder ${i}`, folder: true }));
  const s = await openApp({
    state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } }, browse: { "C:\\Games": { path: "C:\\Games", parent: "C:\\", entries, places: [] } }, browseDefault: "C:\\Games" },
    config: { os: "windows", arch: "x64" },
    prepare: (api) => api.setEntry("test-port", { launcher: { folderName: "test-port", setupFiles: [rom] } }),
    ready: ".tv-tab.selected",
  });
  try {
    await press(s, "South");
    await s.page.locator(".own-copy-prompt").waitFor();
    await s.until(() => s.page.evaluate(() => document.activeElement?.textContent?.includes("Choose a file")));
    await press(s, "South");
    await s.page.locator(".tv-file-browser").getByText("Folder 1", { exact: true }).waitFor();
    await loseFocusHolding(s, "ArrowDown", ".tv-file-list [data-focused='true']");
  } finally {
    await s.close();
  }
});

test("TV Discover: presses quicker than the screen draws each go to where the one before left the controls", async () => {
  const s2 = await openApp({
    state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } },
    config: { os: "windows", arch: "x64" },
    ready: ".tv-tab.selected",
  });
  try {
    const { page } = s2;
    const tile = (index) => page.locator(`.tv-discover [data-index="${index}"].focused`);
    await press(s2, "RightTrigger2");
    await tile(0).waitFor();

    // Up to the consoles, then Left to Filter/Sort: not Left in the grid, which goes round to the last game.
    await burst(s2, "DPadUp", "DPadLeft");
    await page.locator(".tv-filter-button.focused").waitFor();

    // Down to the games, still on the first, then Right to the second: not Right along the consoles.
    await burst(s2, "DPadDown", "DPadRight");
    await tile(1).waitFor();
    assert.equal(await page.locator(".tv-chip-row.consoles .tv-filter.chosen").innerText(), "All consoles");
  } finally {
    await s2.close();
  }
});

test("TV Details: presses quicker than the screen draws each go to where the one before left the controls", async () => {
  const s2 = await openApp({
    prepare: (api) => api.setEntry("test-port", { recommended: 1, reportIssues: 1, reportMinor: 0, reportBroken: 0 }),
    state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } },
    config: { os: "windows", arch: "x64" },
    ready: ".tv-tab.selected",
  });
  try {
    const { page } = s2;
    const tab = (name) => page.locator(".tv-details-tabs [aria-selected='true']", { hasText: name }).waitFor();
    const button = (name) => page.locator(".tv-details-button.focused", { hasText: name }).waitFor();
    await press(s2, "North");
    await button("Play");
    await page.locator(".tv-details-button", { hasText: "2 ways to play" }).waitFor();

    // Along the tabs to Feedback, then down into it and on to its third filter.
    await press(s2, "DPadUp");
    await press(s2, "DPadRight");
    await tab("README");
    await press(s2, "DPadRight");
    await tab("Feedback");
    await page.locator(".tv-details-feedback article").first().waitFor();
    await burst(s2, "DPadDown", "DPadRight", "DPadRight");
    await page.locator(".tv-details-feedback [role='tab']:nth-child(3)[aria-selected='true']").waitFor();

    // Back up to the tabs and left: README, not Feedback's filter before.
    await burst(s2, "DPadUp", "DPadLeft");
    await tab("README");

    // Down into README, LB to Overview, then right along its buttons.
    await burst(s2, "DPadDown", "LeftTrigger", "DPadRight");
    await tab("Overview");
    await button("2 ways to play");

    // Options opens on its first row: Down goes to the second, and once B closes it, Right goes along the buttons again.
    await burst(s2, "West", "DPadDown");
    await page.locator(".tv-options-drawer .tv-drawer-row.focused[data-row-id='ways-to-play']").waitFor();
    await burst(s2, "East", "DPadRight");
    await page.locator(".tv-options-drawer").waitFor({ state: "detached" });
    await button("Saves");

    // B closes the Saves just opened, not the page under it.
    await burst(s2, "South", "East", "DPadRight");
    await button("Mods");
    assert.equal(await page.locator(".tv-saves").count(), 0);
    assert.deepEqual(s2.errors, []);
  } finally {
    await s2.close();
  }
});

test("TV Details of a pack: Down then a quick A plays the game it moved to, not the whole pack", async () => {
  const s2 = await openApp({
    prepare: (api) =>
      api.setEntry("test-port", {
        games: [
          { id: "g1", title: "Alpha Quest", slug: "alpha-quest", portGameId: "alpha" },
          { id: "g2", title: "Beta Odyssey", slug: "beta-odyssey", portGameId: "beta" },
        ],
      }),
    state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } },
    config: { os: "windows", arch: "x64" },
    ready: ".tv-tab.selected",
  });
  try {
    await press(s2, "North");
    await s2.page.locator(".tv-details").getByText("Alpha Quest", { exact: true }).waitFor();
    await burst(s2, "DPadDown", "South");
    const launches = () => s2.app.execute(() => window.__calls.filter((c) => c.cmd === "launch").map((c) => c.args));
    await s2.until(async () => (await launches()).length > 0);
    assert.match(JSON.stringify(await launches()), /"portGameId":"alpha"/);
  } finally {
    await s2.close();
  }
});

/**
 * A twice from Test Port's Details, with no time to draw what the first opened: the second does nothing in it. Then B
 * closes it and nothing else. `did` is what the second A would have had the launcher do.
 */
const unseen = {
  "the update prompt": { version: "0.7.0", button: "Play", opened: ".tv-dialog-backdrop", did: ["install", "launch"] },
  Saves: { button: "Saves", opened: ".tv-saves", did: ["pick_folder"] },
  Options: { button: "Options", opened: ".tv-options-drawer", did: [] },
  "a mod's question about the mods it needs": { button: "Mods", list: ".tv-mods .focused", opened: "[role='dialog'][aria-label='Required mods']", did: ["mod_files"] },
};
for (const [name, { version = "1.0.0", button, list, opened, did }] of Object.entries(unseen))
  test(`TV Details: a second A before ${name} has been on the screen does nothing in it`, async () => {
    const s2 = await openApp({
      state: { ...installed, installs: { "entry_test-port": { ...state.installs["entry_test-port"], version } }, settings: { tvMode: "on", tv: { style: "big", updateBehavior: "ask" } } },
      config: { os: "windows", arch: "x64" },
      ready: ".tv-tab.selected",
    });
    try {
      const { page } = s2;
      const mod = (key, downloads, dependencies) => ({ key, name: key, provider: "thunderstore", author: "a", description: "", version: "1.0.0", updated: 1, downloads, rating: 1, icon: null, url: "", nsfw: false, dependencies, files: [] });
      await page.evaluate((mods) => {
        const { invoke } = window.__TAURI_INTERNALS__;
        window.__TAURI_INTERNALS__.invoke = (cmd, args) => (cmd === "mod_packages" ? Promise.resolve(mods) : invoke(cmd, args));
      }, [mod("Big mod", 2, ["Its library"]), mod("Its library", 1, [])]);
      const calls = () => s2.app.execute((did) => window.__calls.filter((c) => did.includes(c.cmd)).map((c) => c.cmd), did);
      if (version !== "1.0.0") await page.getByText("Updates available").waitFor();
      await press(s2, "North");
      await page.locator(".tv-details-button", { hasText: "2 ways to play" }).waitFor();
      const at = (await page.locator(".tv-details-button").allInnerTexts()).findIndex((text) => text.includes(button));
      for (let i = 0; i < at; i++) await press(s2, "DPadRight");
      await page.locator(".tv-details-button.focused", { hasText: button }).waitFor();
      if (list) {
        await press(s2, "South");
        await page.locator(list).first().waitFor();
      }

      await burst(s2, "South", "South");
      // Time for anything the second had started to show.
      await new Promise((r) => setTimeout(r, 300));
      assert.equal(await page.locator(opened).count(), 1, "what the first A opened is still there");
      assert.deepEqual(await calls(), []);
      assert.equal(await s2.app.execute(() => window.__files.settings.tv.pinned?.length ?? 0), 0, "Pin to Home, Options' first row, wasn't pressed");
      await press(s2, "East");
      await page.locator(opened).waitFor({ state: "detached" });

      // B straight after A closes what it opened, not what's under it.
      await burst(s2, "South", "East");
      await page.locator(opened).waitFor({ state: "detached" });
      await page.locator(list ?? ".tv-details-button.focused").first().waitFor();
      assert.deepEqual(await calls(), []);
      assert.deepEqual(s2.errors, []);
    } finally {
      await s2.close();
    }
  });

/** Keys sent as soon as the search's keyboard is on the page, before it has been drawn. */
const searchAtOnce = (s, ...then) =>
  s.page.evaluate(async (then) => {
    await new Promise((drawn) => requestAnimationFrame(() => setTimeout(drawn)));
    const key = (name) => {
      for (const type of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(type, { key: name, code: name, bubbles: true, cancelable: true }));
    };
    await new Promise((there) => {
      new MutationObserver((_, seen) => document.querySelector(".tv-osk") && (seen.disconnect(), there())).observe(document.body, { childList: true, subtree: true });
      key("/");
    });
    for (const name of then)
      if (name === "Start") for (const down of [true, false]) window.__TAURI_INTERNALS__.invoke("plugin:event|emit", { event: "pad", payload: { key: name, down } });
      else key(name);
  }, then);

test("TV search: text typed before the keyboard has been on the screen can be confirmed at once, by Enter or Start; Enter alone can't", async () => {
  const s2 = await openApp({ state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } }, ready: ".tv-tab.selected" });
  try {
    const { page } = s2;
    for (const done of ["Enter", "Start"]) {
      await searchAtOnce(s2, "z", "z", done);
      await page.locator(".tv-osk").waitFor({ state: "detached" });
      await page.getByText("Nothing matches “zz”").waitFor();
      await press(s2, "East");
      await page.locator(".tv-search-chip").waitFor({ state: "detached" });
    }
    await searchAtOnce(s2, "Enter");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await page.locator(".tv-osk").count(), 1, "Enter alone, before the keyboard was seen, leaves it open");
    assert.deepEqual(s2.errors, []);
  } finally {
    await s2.close();
  }
});

test("TV Mode controller reachability: Discover Filter/Sort via DPadLeft, top bar Search, and TvMods header via DPadUp", async () => {
  const s2 = await openApp({
    state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } },
    config: { os: "windows", arch: "x64" },
    ready: ".tv-tab.selected",
  });
  try {
    const { page } = s2;
    // 1. Top bar Search button is reachable via DPadUp + DPadRight and opens OSK on South.
    await press(s2, "DPadUp");
    await page.locator('.tv-topbar [data-focused="true"]').waitFor();
    for (let i = 0; i < 8; i++) {
      if ((await page.locator('.tv-status-search[data-focused="true"]').count()) > 0) break;
      const before = await page.evaluate(() => document.querySelector('.tv-topbar [data-focused="true"]')?.outerHTML ?? "");
      await press(s2, "DPadRight");
      await s2.until(async () => (await page.evaluate(() => document.querySelector('.tv-topbar [data-focused="true"]')?.outerHTML ?? "")) !== before);
    }
    await page.locator('.tv-status-search[data-focused="true"]').waitFor();
    await press(s2, "South");
    await page.locator(".tv-osk").waitFor();
    await press(s2, "East");
    await page.locator(".tv-osk").waitFor({ state: "detached" });

    // 2. Discover Filter/Sort is reachable via DPadUp -> DPadLeft -> South without needing X.
    await press(s2, "RightTrigger2");
    await page.locator(".tv-discover").waitFor();
    await press(s2, "DPadUp");
    await press(s2, "DPadLeft");
    await page.locator(".tv-filter-button.focused").waitFor();
    await press(s2, "South");
    await page.locator(".tv-dropdown").waitFor();
    await press(s2, "East");
    await page.locator(".tv-dropdown").waitFor({ state: "detached" });

    // 3. TvMods header (Browse / Installed / Sort / Search) is reachable via DPadUp + DPadRight.
    await press(s2, "LeftTrigger2");
    await s2.until(async () => (await selectedTab(s2)) !== "Discover");
    await press(s2, "North");
    await page.locator(".tv-details").waitFor();
    for (let i = 0; i < 6; i++) {
      const label = await page.evaluate(() => document.querySelector(".tv-details-button.focused")?.textContent?.trim() ?? "");
      if (label.includes("Mods")) break;
      await press(s2, "DPadRight");
      await s2.until(async () => (await page.evaluate(() => document.querySelector(".tv-details-button.focused")?.textContent?.trim() ?? "")) !== label);
    }
    await press(s2, "South");
    await page.locator(".tv-mods").waitFor();
    await press(s2, "DPadUp");
    await page.locator('.tv-mods [role="tab"][data-focused="true"]').waitFor();
    await press(s2, "DPadRight");
    await page.locator('.tv-mods [role="tab"][data-focused="true"]', { hasText: "Installed" }).waitFor();
    await press(s2, "East");
    await page.locator(".tv-mods").waitFor({ state: "detached" });
    assert.deepEqual(s2.errors, []);
  } finally {
    await s2.close();
  }
});

test("TV Details has Overview, README, and Feedback tabs switchable with LB/RB and D-pad Up+Left/Right", async () => {
  const s2 = await openApp({
    prepare: (api) => {
      api.setEntry("test-port", { recommended: 1, reportIssues: 1, reportMinor: 0, reportBroken: 0 });
    },
    state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } },
    config: { os: "windows", arch: "x64" },
    ready: ".tv-tab.selected",
  });
  try {
    await press(s2, "North");
    await s2.page.locator(".tv-details").waitFor();
    await s2.page.locator(".tv-details-tabs [aria-selected='true']", { hasText: "Overview" }).waitFor();
    // D-pad Up moves onto the Overview | README | Feedback tabs bar; D-pad Right switches to README.
    await press(s2, "DPadUp");
    await press(s2, "DPadRight");
    await s2.page.locator(".tv-details-tabs [aria-selected='true']", { hasText: "README" }).waitFor();
    await s2.page.locator(".tv-details-readme").waitFor();
    // D-pad Right again switches to Feedback, Down enters content.
    await press(s2, "DPadRight");
    await s2.page.locator(".tv-details-tabs [aria-selected='true']", { hasText: "Feedback" }).waitFor();
    await s2.page.locator(".tv-details-feedback").waitFor();
    await press(s2, "DPadDown");
    const tiers = s2.page.locator(".tv-details-feedback");
    await press(s2, "DPadRight");
    await press(s2, "DPadRight");
    await tiers.getByRole("tab", { name: /Minor issues/, selected: true }).waitFor();
    const major = tiers.getByRole("tab", { name: /Major issues/ });
    await major.click();
    assert.equal(await major.getAttribute("aria-selected"), "true");
    await tiers.getByText("lin", { exact: true }).waitFor();
    await major.click();
    await tiers.getByRole("tab", { name: /All/, selected: true }).waitFor();
    // LB still steps back to README, LB again to Overview.
    await press(s2, "LeftTrigger");
    await s2.page.locator(".tv-details-tabs [aria-selected='true']", { hasText: "README" }).waitFor();
    await press(s2, "LeftTrigger");
    await s2.page.locator(".tv-details-tabs [aria-selected='true']", { hasText: "Overview" }).waitFor();
  } finally {
    await s2.close();
  }
});

/** TV Details' Feedback, where the only report with major issues is on the second page. */
async function laterReport(prepare) {
  const s2 = await openApp({
    prepare: (api) => {
      api.setEntry("test-port", { recommended: 13, reportIssues: 1, reportMinor: 0, reportBroken: 0 });
      // Newer than lin's, the one with major issues, which that leaves for the second page.
      for (let i = 0; i < 12; i++) api.seedReview(`player${i}`, "runs", "Fine here.", Date.UTC(2026, 8, 21, i));
      prepare?.(api);
    },
    state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } },
    config: { os: "windows", arch: "x64" },
    ready: ".tv-tab.selected",
  });
  await press(s2, "North");
  await s2.page.locator(".tv-details").waitFor();
  await press(s2, "RightTrigger");
  await press(s2, "RightTrigger");
  const feedback = s2.page.locator(".tv-details-feedback");
  await feedback.getByText("player11", { exact: true }).waitFor();
  return { ...s2, feedback, asked: () => s2.api.apiRequests().filter((r) => r.includes("/test-port/reviews")).map((r) => r.split("?")[1]) };
}

test("TV Details' Feedback: a tier whose only report is on a later page shows it at once, and the tiers stepped past aren't asked for", async () => {
  const s2 = await laterReport();
  try {
    const { feedback, asked } = s2;
    // Down into the tiers, then past Runs great and Minor issues.
    await press(s2, "DPadDown");
    await burst(s2, "DPadRight", "DPadRight", "DPadRight");
    await feedback.getByText("lin", { exact: true }).waitFor();
    assert.equal(await feedback.getByRole("tab", { selected: true }).innerText(), "Major issues (1)");
    assert.equal(await feedback.locator("article").count(), 1);
    assert.equal(await feedback.getByRole("button", { name: "Load more reports" }).count(), 0);
    assert.deepEqual(asked(), ["limit=10", "limit=10&verdict=major"]);
    // The d-pad goes on along the tiers from there.
    await press(s2, "DPadRight");
    await feedback.getByText("No reports match this filter.").waitFor();
    assert.equal(await feedback.getByRole("tab", { selected: true }).innerText(), "Doesn't run (0)");
    assert.deepEqual(s2.errors, []);
  } finally {
    await s2.close();
  }
});

test("TV Details' Feedback: with a site that doesn't know tiers yet, one whose report is on a later page says so, with Load more for the mouse and A", async () => {
  for (const how of ["A", "a click"]) {
    const s2 = await laterReport((api) => api.setOldReviews());
    try {
      const { feedback } = s2;
      await feedback.getByRole("tab", { name: "Major issues (1)" }).click();
      await feedback.getByText("No loaded reports match yet.").waitFor();
      const more = feedback.getByRole("button", { name: "Load more reports" });
      await more.waitFor();
      if (how === "A") await press(s2, "South");
      else await more.click();
      await feedback.getByText("lin", { exact: true }).waitFor();
      assert.equal(await more.count(), 0, "nothing more to load");
      // With everything loaded, a tier with nothing in it says just that.
      await feedback.getByRole("tab", { name: "Doesn't run (0)" }).click();
      await feedback.getByText("No reports match this filter.").waitFor();
      assert.deepEqual(s2.errors, []);
    } finally {
      await s2.close();
    }
  }
});

test("Desktop TV mode is the default TV mode and Big TV (Beta) is opt-in via Settings -> TV mode style", async () => {
  const s2 = await openApp({
    state: { ...installed, settings: { setupDone: true, telemetryNoticeSeen: true, oldLibraryNoticeSeen: true, copyFoldersAsked: true, appUpdatesAsked: true } },
    config: { os: "windows", arch: "x64" },
  });
  try {
    const { page } = s2;
    await page.setViewportSize({ width: 1440, height: 900 });

    // Clicking the topbar TV mode button with default settings opens Desktop TV (.shell.tv-mode) WITHOUT mounting .tv-root or inerting .tv-desktop.
    await page.locator(".topbar .tv-button").click();
    await page.locator(".shell.tv-mode").waitFor();
    assert.equal(await page.locator(".tv-root").count(), 0, "Default Desktop TV must not mount Big TV overlay");
    assert.equal(await page.locator(".tv-desktop[inert]").count(), 0, "Desktop TV must keep desktop interactive");
    await page.locator(".desktop-tv-clock").waitFor();
    await page.locator(".exit-desktop-tv").waitFor();
    // Exiting via the Exit TV pill restores normal desktop mode cleanly.
    await page.locator(".exit-desktop-tv").click();
    await page.locator(".shell.tv-mode").waitFor({ state: "detached" });

    // Opting into Big TV (Beta) via Settings -> UI -> TV mode style opens the fullscreen Big TV overlay.
    await page.getByRole("button", { name: "Settings" }).click();
    await page.locator(".settings-page").waitFor();
    await page.locator('.settings-nav [data-section="look"]').click();
    const interfaceToggle = page.locator(".settings-side-item", { hasText: /Interface/i });
    await interfaceToggle.waitFor();
    await interfaceToggle.hover();
    const styleChoice = page.getByRole("group", { name: "TV mode style" });
    await styleChoice.waitFor();
    await styleChoice.getByRole("button", { name: "Big TV (Beta)" }).click();
    await page.locator(".topbar .tv-button").click();
    await page.locator(".tv-root").waitFor();
    assert.deepEqual(s2.errors, []);
  } finally {
    await s2.close();
  }
});

test("Big TV top menu bar is reachable via D-pad / analog stick / keyboard Up and navigates across tabs and Settings", async () => {
  const s2 = await openApp({
    state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } },
    config: { os: "windows", arch: "x64" },
    ready: ".tv-tab.selected",
  });
  try {
    const { page } = s2;
    // Press Up from Home -> focuses the Home tab in the top menu bar.
    await press(s2, "DPadUp");
    await page.locator('.tv-topbar [data-tab="home"][data-focused="true"]').waitFor();
    // Keyboard ArrowRight steps to All, ArrowDown activates All and drops into the grid.
    await page.keyboard.press("ArrowRight");
    await page.locator('.tv-topbar [data-tab="all"][data-focused="true"]').waitFor();
    await page.keyboard.press("ArrowDown");
    await s2.until(async () => (await selectedTab(s2)) === "All");
    assert.equal(await page.locator('.tv-topbar [data-focused="true"]').count(), 0);

    // Up from All grid -> LeftStickRight all the way to Settings gear icon, South opens Settings.
    await press(s2, "DPadUp");
    await page.locator('.tv-topbar [data-tab="all"][data-focused="true"]').waitFor();
    for (let i = 0; i < 10; i++) {
      if ((await page.locator('.tv-status-settings[data-focused="true"]').count()) > 0) break;
      const was = await page.locator('.tv-topbar [data-focused="true"]').evaluate((el) => el.getAttribute("data-tab") || el.className);
      await press(s2, "DPadRight");
      await s2.until(async () => (await page.locator('.tv-topbar [data-focused="true"]').evaluate((el) => el.getAttribute("data-tab") || el.className)) !== was);
    }
    await page.locator('.tv-status-settings[data-focused="true"]').waitFor();
    await press(s2, "South");
    await page.locator(".tv-settings").waitFor();
    await press(s2, "East");
    await page.locator(".tv-settings").waitFor({ state: "detached" });

    // On Discover, LB/RB glyphs move onto Discover's console filter row (off the top library strip), and stepping consoles doesn't re-pop the Discover tab.
    await press(s2, "RightTrigger2");
    await s2.until(async () => (await selectedTab(s2)) === "Discover");
    assert.equal(await page.locator('.tv-topbar button[aria-label="Previous tab"], .tv-topbar button[aria-label="Next tab"]').count(), 0);
    assert.equal(await page.locator(".tv-discover-bumper").count(), 2);
    const discoverBefore = await page.locator('.tv-tab[data-tab="discover"]').evaluate((el) => {
      window.__discoverTabNode = el;
      return true;
    });
    assert.equal(discoverBefore, true);
    await press(s2, "RightTrigger");
    await s2.until(async () => (await page.locator(".tv-chip-row.consoles .tv-filter.chosen:not(.tv-filter-button)").innerText()) !== "All consoles");
    assert.equal(
      await page.locator('.tv-tab[data-tab="discover"]').evaluate((el) => el === window.__discoverTabNode),
      true,
      "Discover top-bar tab must not remount/pop when stepping Discover console filters",
    );

    // Jump button is removed from the top bar; Exit TV mode button sits to the right of Settings and exits Big TV mode cleanly.
    assert.equal(await page.locator(".tv-status-jump").count(), 0);
    const settingsBox = await page.locator(".tv-status-settings").boundingBox();
    const exitBox = await page.locator(".tv-status-exit").boundingBox();
    assert.ok(settingsBox && exitBox && exitBox.x > settingsBox.x, "Exit TV button sits to the right of Settings");
    await press(s2, "LeftTrigger2");
    await s2.until(async () => (await selectedTab(s2)) === "All");
    await press(s2, "DPadUp");
    for (let i = 0; i < 10; i++) {
      if ((await page.locator('.tv-status-exit[data-focused="true"]').count()) > 0) break;
      const was = await page.locator('.tv-topbar [data-focused="true"]').evaluate((el) => el.getAttribute("data-tab") || el.className);
      await press(s2, "DPadRight");
      await s2.until(async () => (await page.locator('.tv-topbar [data-focused="true"]').evaluate((el) => el.getAttribute("data-tab") || el.className)) !== was);
    }
    await page.locator('.tv-status-exit[data-focused="true"]').waitFor();
    await press(s2, "South");
    await page.locator(".tv-root").waitFor({ state: "detached" });
    assert.deepEqual(s2.errors, []);
  } finally {
    await s2.close();
  }
});

test("Big TV top menu bar: presses quicker than the screen draws each go to where the one before left the controls", async () => {
  const DAY = 86400_000;
  const apps = ["test-port", "tampered-port"];
  const s2 = await openApp({
    state: {
      library: apps.map((slug) => ({ id: `entry_${slug}`, slug, addedAt: Date.now() - DAY })),
      installs: Object.fromEntries(apps.map((slug) => [`entry_${slug}`, { version: "1.0.0", folder: slug, executables: [], installedAt: Date.now() - DAY }])),
      settings: { tvMode: "on", tv: { style: "big" } },
    },
    config: { os: "windows", arch: "x64" },
    ready: ".tv-tab.selected",
  });
  try {
    const { page } = s2;
    const onBar = (tab) => page.locator(`.tv-topbar [data-tab="${tab}"][data-focused="true"]`);
    const tile = (index) => page.locator(`.tv-library .tv-tile.focused[data-index="${index}"]`);
    await press(s2, "RightTrigger");
    await tile(0).waitFor();

    // Up to the bar, then Left to Home: not Left in the grid, which goes round to the last game.
    await burst(s2, "DPadUp", "DPadLeft");
    await onBar("home").waitFor();

    // Right to All, Down to its games, then Right to the second: not Right along the bar.
    await burst(s2, "DPadRight", "DPadDown", "DPadRight");
    await tile(1).waitFor();
    assert.equal(await selectedTab(s2), "All");

    // B leaves the bar too; and Down on another tab's name goes to that tab's page, not the one it came from.
    await burst(s2, "DPadUp", "East", "DPadLeft");
    await tile(0).waitFor();
    await burst(s2, "DPadUp", "DPadLeft", "DPadDown", "DPadUp");
    await onBar("home").waitFor();
    assert.equal(await selectedTab(s2), "Home");

    // Up from Discover's consoles, then Left to Library: not Left along the consoles, to Filter/Sort.
    await press(s2, "RightTrigger2");
    await page.locator('.tv-discover [data-index="0"].focused').waitFor();
    await burst(s2, "DPadUp", "DPadUp", "DPadLeft");
    await onBar("__library").waitFor();
    assert.equal(await page.locator(".tv-filter-button.focused").count(), 0);

    // A on the bar's Settings, then Down: its second row, not a move behind it.
    await press(s2, "East");
    await burst(s2, "DPadUp", ...Array(10).fill("DPadRight"), "DPadLeft", "South", "DPadDown");
    await page.locator(".tv-settings .tv-settings-list li.focused", { hasText: "After getting a game" }).waitFor();
    assert.deepEqual(s2.errors, []);
  } finally {
    await s2.close();
  }
});

test("Desktop TV mode: topbar buttons stay visible after controller use on Settings and keypad types into inputs", async () => {
  const s2 = await openApp({
    state: { ...installed, settings: { setupDone: true, telemetryNoticeSeen: true, oldLibraryNoticeSeen: true, copyFoldersAsked: true, appUpdatesAsked: true, tv: { style: "big" } } },
    config: { os: "windows", arch: "x64" },
  });
  try {
    const { page } = s2;
    await page.setViewportSize({ width: 1280, height: 720 });
    // Navigate to Settings on the far right and activate controller pad-look so `.topbar-slider` translates far right.
    await page.getByRole("button", { name: "Settings" }).click();
    await page.locator(".settings-page").waitFor();
    await press(s2, "DPadDown");
    await s2.until(() => page.evaluate(() => document.querySelector("header.topbar")?.hasAttribute("data-pad-look") ?? false));

    // Switch to Big TV, then switch TV mode style to Desktop TV via Big TV Settings.
    await page.locator(".topbar .tv-button").click();
    await page.locator(".tv-root").waitFor();
    await page.locator('.tv-root button[aria-label="Settings"]').click();
    await page.locator(".tv-settings").waitFor();
    await page.locator(".tv-settings li", { hasText: /TV mode style/i }).click();
    await page.locator(".shell.tv-mode").waitFor();

    // Topbar buttons must NOT collapse into the overflow (`···`) menu, and `.topbar-slider` transform must be cleared.
    await s2.until(() =>
      page.evaluate(() => {
        const bar = document.querySelector("header.topbar");
        return Boolean(bar && !bar.hasAttribute("data-has-overflow") && !bar.hasAttribute("data-pad-look"));
      }),
    );
    const barState = await page.evaluate(() => {
      const bar = document.querySelector("header.topbar");
      const slider = bar?.querySelector(".topbar-slider");
      const overflowed = [...(bar?.querySelectorAll(":scope > [data-topbar-item][data-topbar-overflow]") ?? [])].map(
        (el) => el.getAttribute("data-topbar-item"),
      );
      return {
        hasOverflow: bar?.hasAttribute("data-has-overflow") ?? false,
        overflows: bar?.hasAttribute("data-overflows") ?? false,
        sliderTransform: slider?.style.transform ?? "",
        overflowed,
      };
    });
    assert.deepEqual(barState.overflowed, [], "Desktop TV topbar must not fold items into More when room is available");
    assert.equal(barState.hasOverflow, false);
    assert.equal(barState.overflows, false);
    assert.equal(barState.sliderTransform, "");

    // Go back to Library so the Library search field is visible, focus it, and open the Desktop TV keypad with controller Confirm (South).
    await page.locator("header.topbar nav button").first().click();
    const searchInput = page.locator('input[placeholder*="Search your library"]');
    await searchInput.waitFor();
    await searchInput.focus();
    // Ensure spatial navigation is awake (data-navigating) before pressing Confirm on the input.
    await page.evaluate(() => document.documentElement.setAttribute("data-navigating", ""));
    await press(s2, "South");
    await page.locator(".desktop-osk").waitFor();
    await new Promise((r) => setTimeout(r, 80));

    // Type 'q' (initial focused key at r=1,c=0), move right to 'w', type 'w', toggle Shift (LeftTrigger2), type 'W', backspace once (West), Space (North), Done (Start).
    await press(s2, "South");
    await s2.until(async () => (await searchInput.inputValue()) === "q");
    await press(s2, "DPadRight");
    await page.locator('.desktop-osk button[data-focused="true"][data-osk-key="w"]').waitFor();
    await press(s2, "South");
    await s2.until(async () => (await searchInput.inputValue()) === "qw");
    await press(s2, "LeftTrigger2");
    await page.locator('.desktop-osk button[data-focused="true"][data-osk-key="W"]').waitFor();
    await press(s2, "South");
    await s2.until(async () => (await searchInput.inputValue()) === "qwW");
    await press(s2, "West");
    await s2.until(async () => (await searchInput.inputValue()) === "qw");
    await press(s2, "North");
    await s2.until(async () => (await searchInput.inputValue()) === "qw ");
    await press(s2, "Start");
    await page.locator(".desktop-osk").waitFor({ state: "detached" });
    assert.equal(await searchInput.inputValue(), "qw ");
    await s2.until(() => page.evaluate(() => document.activeElement?.matches('input[placeholder*="Search your library"]') ?? false));

    // Reopen keypad, type a character, and Cancel (East) -> restores prior text ("qw ").
    await press(s2, "South");
    await page.locator(".desktop-osk").waitFor();
    await press(s2, "South");
    await s2.until(async () => (await searchInput.inputValue()) === "qw q");
    await press(s2, "East");
    await page.locator(".desktop-osk").waitFor({ state: "detached" });
    assert.equal(await searchInput.inputValue(), "qw ");

    assert.deepEqual(s2.errors, []);
  } finally {
    await s2.close();
  }
});

test("Big TV: holding RB scrubs smoothly without page remounts or Flash, stops at last library tab, and Discover collapses Library consoles into one Library tab", async () => {
  const consoles = ["nes", "snes", "n64", "gcn", "wii", "ps1", "ps2"];
  const library = consoles.map((c, i) => ({ id: `entry_app-${i + 1}`, slug: `app-${i + 1}`, addedAt: Date.now() - 86400_000 * (i + 1) }));
  const installs = Object.fromEntries(
    consoles.map((c, i) => [`entry_app-${i + 1}`, { version: "1.0.0", folder: `app-${i + 1}`, executables: [], installedAt: Date.now() - 3600_000 * (i + 1) }]),
  );
  const s2 = await openApp({
    state: { library, installs, settings: { tvMode: "on", tv: { style: "big" } } },
    prepare: (api) => {
      api.addApps(consoles.length, (i) => ({ consoles: [consoles[i]] }));
      api.setConsoles(consoles.map((id) => ({ id, name: `${id.toUpperCase()} Console`, brand: "Nintendo" })));
    },
    config: { os: "windows", arch: "x64" },
    ready: ".tv-tab.selected",
  });
  try {
    const { page } = s2;
    await s2.until(async () => (await page.locator(".tv-tabs .tv-tab").count()) >= consoles.length + 2);
    // Track how many times .tv-page remounts while holding RB across all library tabs.
    await page.evaluate(() => {
      window.__pageRemounts = 0;
      window.__flashesSeen = [];
      const main = document.querySelector("main.tv-content");
      new MutationObserver((records) => {
        for (const r of records) {
          for (const n of r.addedNodes) {
            if (n instanceof HTMLElement && n.classList.contains("tv-page")) window.__pageRemounts++;
          }
        }
        const f = document.querySelector(".tv-flash")?.textContent;
        if (f && !window.__flashesSeen.includes(f)) window.__flashesSeen.push(f);
      }).observe(main, { childList: true, subtree: true });
    });

    // Hold RB all the way across Home -> All -> NES -> ... -> PS2.
    await s2.pad("RightTrigger", true);
    await s2.until(async () => (await page.locator('.tv-tab[data-scrubbing="true"]').count()) === 1);
    const lastLibTabId = await page.locator(".tv-tabs .tv-tab").last().getAttribute("data-tab");
    await s2.until(async () => (await page.locator('.tv-tab[data-scrubbing="true"]').getAttribute("data-tab")) === lastLibTabId);
    // Keep holding past the end: must stay clamped on the last library tab and never spill into Discover!
    await new Promise((r) => setTimeout(r, 260));
    assert.equal(await page.locator('.tv-tab[data-scrubbing="true"]').getAttribute("data-tab"), lastLibTabId);
    const remountsDuringHold = await page.evaluate(() => window.__pageRemounts);
    // Only the initial tap (Home -> All) mounted a page; none of the held repeat steps remounted .tv-page!
    assert.equal(remountsDuringHold, 1, `holding RB must not remount pages during scrubbing (saw ${remountsDuringHold})`);
    assert.deepEqual(await page.evaluate(() => window.__flashesSeen), [], "holding RB must not pop Flash overlays");

    // Release RB -> commits the landed last library tab once!
    await s2.pad("RightTrigger", false);
    await s2.until(async () => (await page.locator(".tv-tab.selected").getAttribute("data-tab")) === lastLibTabId);
    assert.equal(await page.evaluate(() => window.__pageRemounts), 2, "releasing RB commits the target tab once");

    // Switch to Discover via RT -> top bar collapses Library console tabs into a single Library tab.
    await press(s2, "RightTrigger2");
    await s2.until(async () => (await selectedTab(s2)) === "Discover");
    assert.deepEqual(await page.locator(".tv-topbar .tv-tab").allInnerTexts(), ["Library", "Discover", "Downloads"]);
    assert.equal(await page.locator(".tv-topbar .tv-tabs").count(), 0, "Library console strip is collapsed on Discover");

    // Navigating Up from Discover's console row -> Left -> South on Library returns straight back to the last library tab!
    await page.locator(".tv-tile.focused").waitFor();
    await press(s2, "DPadUp");
    await page.locator(".tv-chip-row.consoles.active").waitFor();
    await press(s2, "DPadUp");
    await page.locator('.tv-topbar [data-tab="discover"][data-focused="true"]').waitFor();
    await press(s2, "DPadLeft");
    await page.locator('.tv-topbar [data-tab="__library"][data-focused="true"]').waitFor();
    await press(s2, "South");
    await s2.until(async () => (await page.locator(".tv-tab.selected").getAttribute("data-tab")) === lastLibTabId);

    assert.deepEqual(s2.errors, []);
  } finally {
    await s2.close();
  }
});

test("Big TV surfaces Quiver Launcher updates in the top bar and Downloads tab with What's new and live progress", async () => {
  const s2 = await openApp({
    state: {
      ...installed,
      launcherUpdate: {
        version: "4.4.2",
        notes: "## Fixes\n- Smoother Big TV self-updates",
        url: "https://github.com/QuiverLauncher/quiver-launcher/releases/tag/v4.4.2",
        manual: false,
      },
      settings: { tvMode: "on", tv: { style: "big" } },
    },
    config: { os: "windows", arch: "x64" },
    ready: ".tv-tab.selected",
  });
  try {
    const { page } = s2;
    // Top bar Update pill and Downloads tab dot appear once check_update resolves.
    const updatePill = page.locator(".tv-status-update");
    await updatePill.waitFor();
    await page.locator('.tv-tab[data-tab="downloads"] .tv-tab-update-dot').waitFor();

    // Navigate up into the top bar and activate the Update pill -> jumps to Downloads with the launcher update row focused.
    await press(s2, "DPadUp");
    for (let i = 0; i < 10; i++) {
      if ((await page.locator('.tv-status-update[data-focused="true"]').count()) > 0) break;
      const was = await page.locator('.tv-topbar [data-focused="true"]').evaluate((el) => el.getAttribute("data-tab") || el.className);
      await press(s2, "DPadRight");
      await s2.until(async () => (await page.locator('.tv-topbar [data-focused="true"]').evaluate((el) => el.getAttribute("data-tab") || el.className)) !== was);
    }
    await page.locator('.tv-status-update[data-focused="true"]').waitFor();
    await press(s2, "South");
    await s2.until(async () => (await page.locator(".tv-tab.selected").getAttribute("data-tab")) === "downloads");
    const updateRow = page.locator(".tv-dl-row.launcher-update.focused");
    await updateRow.waitFor();
    assert.match(await updateRow.innerText(), /Quiver Launcher v4\.4\.2/);

    // Y opens the TV-scaled What's new dialog; B closes it cleanly.
    await press(s2, "North");
    const notes = page.locator(".tv-launcher-notes");
    await notes.waitFor();
    await notes.getByText("Smoother Big TV self-updates").waitFor();
    await press(s2, "East");
    await notes.waitFor({ state: "detached" });

    // A starts installing the launcher update.
    await press(s2, "South");
    await s2.until(() => s2.app.execute(() => window.__calls.some((c) => c.cmd === "install_update" && c.args?.version === "4.4.2")));
    assert.deepEqual(s2.errors, []);
  } finally {
    await s2.close();
  }
});
