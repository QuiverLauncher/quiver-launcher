/**
 * Quiver Launcher's own update: put off for 7 days by Remind me later, on a desktop and in Big TV mode, and never looked
 * for by itself with QUIVER_NO_UPDATE_CHECK set (the Rust side's, which `config.noUpdateCheck` stands in for here).
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";
import { installed } from "./controller.js";

after(stop);

const NOW = Date.UTC(2026, 0, 5, 12);
const HOUR = 3600_000;
const WEEK = 7 * 24 * HOUR;
const out = { version: "9.0.0", notes: "Update notes", url: "https://example.org/release", preview: false };
const newer = { ...out, version: "9.1.0" };
const tv = { tvMode: "on", tv: { style: "big" } };
const TV = { ready: ".tv-tab.selected", config: { os: "windows", arch: "x64" } };

/** The launcher with an update out. `settings` from an earlier one is a restart. */
const start = ({ settings = {}, launcherUpdate = out, ...rest } = {}) => openApp({ state: { ...installed, settings, launcherUpdate }, now: NOW, ...rest });
const saved = (page) => page.evaluate(() => window.__files.settings);
const checks = (page) => page.evaluate(() => window.__calls.filter((c) => c.cmd === "check_update").length);
const checked = (s, times = 1) => s.until(async () => (await checks(s.page)) === times);
/** Once the page has drawn what it was told. */
const drawn = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
const banner = (page) => page.locator(".launcher-update");
const row = (page) => page.locator('.download-row[data-slug="quiver-launcher"]');
const button = (within, name) => within.getByRole("button", { name, exact: true });
const ready = (page) => page.getByText(/is ready to install/);

async function openUpdates(page) {
  await page.locator(".topbar button[aria-label='Settings']").click();
  await page.locator('.settings-nav [data-section="updates"]').click();
  await expand(page);
}
async function expand(page) {
  const check = button(page, "Check for updates");
  await page.getByText("Quiver updates", { exact: true }).first().waitFor();
  if (!(await check.isVisible())) await page.getByText("Quiver updates", { exact: true }).first().click();
  await check.waitFor();
}
/** Nowhere on a desktop offers it: not above the library, on Downloads or its button, nor in Settings. */
async function nowhere(page) {
  await drawn(page);
  assert.equal(await banner(page).count(), 0, "no banner");
  assert.doesNotMatch(await page.locator(".downloads-button").getAttribute("aria-label"), /waiting/);
  await page.locator(".downloads-button").click();
  await page.locator(".downloads-page").waitFor();
  assert.equal(await row(page).count(), 0, "not on Downloads");
  await openUpdates(page);
  assert.equal(await ready(page).count(), 0, "not in Settings");
}

test("Remind me later puts the update off everywhere for 7 days, over a restart and whatever comes out meanwhile", async () => {
  let settings;
  const first = await start();
  try {
    const { page } = first;
    await banner(page).waitFor();
    assert.equal(await button(banner(page), "Not now").count(), 0, "one way to put it off");
    await button(banner(page), "Remind me later").click();
    await banner(page).waitFor({ state: "detached" });
    settings = await saved(page);
    const ahead = settings.launcherUpdateSnoozedUntil - NOW;
    assert.ok(ahead >= WEEK && ahead < WEEK + HOUR, `7 days from now, not ${ahead} ms`);
    await nowhere(page);
    assert.deepEqual(first.errors, []);
  } finally {
    await first.close();
  }

  const during = await start({ settings, launcherUpdate: newer, now: NOW + WEEK - HOUR });
  try {
    // It still looks: only the offer waits.
    await checked(during);
    await nowhere(during.page);
    assert.equal((await saved(during.page)).launcherUpdateSnoozedUntil, settings.launcherUpdateSnoozedUntil);
  } finally {
    await during.close();
  }

  const later = await start({ settings, launcherUpdate: newer, now: settings.launcherUpdateSnoozedUntil });
  try {
    await banner(later.page).getByText("Quiver Launcher 9.1.0 is out.").waitFor();
    assert.equal((await saved(later.page)).launcherUpdateSnoozedUntil, undefined);
  } finally {
    await later.close();
  }
});

test("Downloads has Remind me later too, and a launcher left open offers the update again after 7 days", async () => {
  const s = await start();
  const { page } = s;
  try {
    await banner(page).waitFor();
    await page.locator(".downloads-button").click();
    await button(row(page), "Remind me later").click();
    await row(page).waitFor({ state: "detached" });
    await nowhere(page);
    await page.clock.fastForward(WEEK - HOUR);
    await drawn(page);
    assert.equal(await ready(page).count(), 0);
    await page.clock.fastForward(HOUR);
    await ready(page).waitFor();
  } finally {
    await s.close();
  }
});

test("Check for updates shows the update during a snooze and ends it", async () => {
  const s = await start({ settings: { launcherUpdateSnoozedUntil: NOW + WEEK - HOUR } });
  const { page } = s;
  try {
    await checked(s);
    await openUpdates(page);
    assert.equal(await ready(page).count(), 0);
    await button(page, "Check for updates").click();
    await ready(page).waitFor();
    assert.equal(await checks(page), 2);
    assert.equal((await saved(page)).launcherUpdateSnoozedUntil, undefined);
    await page.locator(".downloads-button").click();
    await row(page).waitFor();
  } finally {
    await s.close();
  }
});

test("putting every setting back to its default ends a snooze", async () => {
  const s = await start({ settings: { launcherUpdateSnoozedUntil: NOW + WEEK - HOUR } });
  const { page } = s;
  try {
    await checked(s);
    await openUpdates(page);
    assert.equal(await ready(page).count(), 0);
    const reset = page.locator('section[aria-label="Reset everything to default"]');
    if (!(await reset.isVisible())) await page.getByText("Restore and Reset", { exact: true }).first().click();
    await reset.getByRole("button").first().click();
    await button(reset, "Reset").click();
    await page.waitForFunction(() => !("launcherUpdateSnoozedUntil" in window.__files.settings));
    await ready(page).waitFor();
  } finally {
    await s.close();
  }
});

for (const [name, until] of [["further ahead than 7 days", NOW + 8 * WEEK], ["that isn't one", "soon"], ["already over", NOW - HOUR]])
  test(`a saved time ${name} hides nothing`, async () => {
    const s = await start({ settings: { launcherUpdateSnoozedUntil: until } });
    try {
      await banner(s.page).waitFor();
      assert.equal("launcherUpdateSnoozedUntil" in (await saved(s.page)), false);
    } finally {
      await s.close();
    }
  });

test("an update being installed goes on showing, whatever a check finds", async () => {
  const s = await start();
  const { page } = s;
  try {
    // Never done.
    await page.evaluate(() => {
      const real = window.__TAURI_INTERNALS__.invoke;
      window.__TAURI_INTERNALS__.invoke = (cmd, ...rest) => (cmd === "install_update" ? new Promise(() => {}) : real(cmd, ...rest));
    });
    await button(banner(page), "Update now").click();
    await banner(page).getByText(/Updating to 9\.0\.0/).waitFor();
    assert.equal(await button(banner(page), "Remind me later").count(), 0);
    await page.evaluate(() => void (window.__files.launcherUpdate = null));
    await openUpdates(page);
    await button(page, "Check for updates").click();
    await checked(s, 2);
    await page.locator(".downloads-button").click();
    await row(page).getByText("Updating…").waitFor();
    assert.equal(await button(row(page), "Remind me later").count(), 0);
  } finally {
    await s.close();
  }
});

test("with QUIVER_NO_UPDATE_CHECK set Quiver never checks by itself, and does when asked", async () => {
  const s = await start({ config: { noUpdateCheck: true } });
  const { page } = s;
  try {
    await openUpdates(page);
    await page.clock.fastForward(HOUR);
    // Nor on turning previews on, which otherwise looks again.
    await page.getByRole("checkbox", { name: "Include preview updates" }).click();
    await page.waitForFunction(() => window.__files.settings.previewUpdates === true);
    await page.clock.fastForward(HOUR);
    await drawn(page);
    assert.equal(await checks(page), 0);
    assert.equal(await page.getByText(/QUIVER_NO_UPDATE_CHECK/).count(), 0);
    await button(page, "Check for updates").click();
    await ready(page).waitFor();
    assert.equal(await checks(page), 1);
  } finally {
    await s.close();
  }
});

test("a preview is no longer offered once previews are turned off, and what's out is looked for again", async () => {
  const s = await start({ settings: { previewUpdates: true }, launcherUpdate: { ...newer, preview: true } });
  const { page } = s;
  try {
    await banner(page).waitFor();
    await openUpdates(page);
    await ready(page).waitFor();
    // The next check's answer is held back: the preview goes without waiting for it.
    await page.evaluate(() => void (window.__files.launcherUpdate = new Promise((done) => (window.__answer = done))));
    await page.getByRole("checkbox", { name: "Include preview updates" }).click();
    await ready(page).waitFor({ state: "detached" });
    await checked(s, 2);
    assert.deepEqual(await page.evaluate(() => window.__calls.filter((c) => c.cmd === "check_update").map((c) => c.args.preview)), [true, false]);
    await page.evaluate((found) => window.__answer(found), out);
    await page.getByText(/9\.0\.0 is ready to install/).waitFor();
  } finally {
    await s.close();
  }
});

test("a copy that's a preview itself is offered previews without the setting", async () => {
  const s = await start({ config: { version: "8.0.0-beta.1" }, launcherUpdate: { ...newer, preview: true } });
  try {
    await banner(s.page).getByText("A preview of Quiver Launcher 9.1.0 is out.").waitFor();
  } finally {
    await s.close();
  }
});

test("a check's late answer never replaces a newer one's", async () => {
  // The first check, by itself, waits; the player's own is answered before it.
  const s = await start({ launcherUpdate: null });
  const { page } = s;
  try {
    await page.addInitScript(() => void (window.__files.launcherUpdate = new Promise((done) => (window.__late = done))));
    await page.reload();
    await page.locator(".topbar").waitFor();
    await checked(s);
    await openUpdates(page);
    await page.evaluate(() => void (window.__files.launcherUpdate = null));
    await button(page, "Check for updates").click();
    const newest = page.getByText("You have the newest version.");
    await newest.waitFor();
    await page.evaluate((found) => window.__late(found), out);
    await drawn(page);
    assert.ok(await newest.isVisible());
    assert.equal(await ready(page).count(), 0);

    // The player's own check, still unanswered as previews are turned on: asked again for those, and the first ignored.
    await page.evaluate(() => void (window.__files.launcherUpdate = new Promise((done) => (window.__late = done))));
    await button(page, "Check for updates").click();
    await button(page, "Checking…").waitFor();
    await page.evaluate((found) => void (window.__files.launcherUpdate = found), { ...newer, preview: true });
    await page.getByRole("checkbox", { name: "Include preview updates" }).click();
    await page.getByText(/9\.1\.0 is ready to install/).waitFor();
    await page.evaluate((found) => window.__late(found), out);
    await drawn(page);
    assert.equal(await page.getByText(/9\.1\.0 is ready to install/).count(), 1);
    await button(page, "Check for updates").waitFor();
  } finally {
    await s.close();
  }
});

const focusedTab = (page) => page.locator('.tv-topbar [data-tab="downloads"][data-focused="true"]');
async function tvDownloads(s) {
  await s.page.locator(".tv-status-update").click();
  await s.page.locator(".tv-dl-row.launcher-update.focused").waitFor();
}
async function tvNowhere(page) {
  await drawn(page);
  assert.equal(await page.locator(".tv-status-update, .tv-tab-update-dot, .tv-dl-row.launcher-update").count(), 0);
}

for (const [kind, press] of [["a controller", (s) => s.tap("West")], ["the keyboard", (s) => s.page.keyboard.press("x")]])
  test(`in Big TV mode ${kind} puts the update off with Remind me later, and the focus goes to the Downloads tab`, async () => {
    let settings;
    const first = await start({ settings: tv, ...TV });
    try {
      const { page } = first;
      await tvDownloads(first);
      await page.locator(".tv-hint", { hasText: "Remind me later" }).waitFor();
      await press(first);
      await focusedTab(page).waitFor();
      await page.getByText("Nothing downloading").waitFor();
      await tvNowhere(page);
      settings = await saved(page);
      assert.ok(settings.launcherUpdateSnoozedUntil >= NOW + WEEK);
      // The controls still work from there.
      await first.tap("DPadLeft");
      await page.locator('.tv-topbar [data-tab="discover"][data-focused="true"]').waitFor();
      assert.deepEqual(first.errors, []);
    } finally {
      await first.close();
    }

    const during = await start({ settings, launcherUpdate: newer, now: NOW + WEEK - HOUR, ...TV });
    try {
      await checked(during);
      await tvNowhere(during.page);
    } finally {
      await during.close();
    }
    const later = await start({ settings, launcherUpdate: newer, now: settings.launcherUpdateSnoozedUntil, ...TV });
    try {
      await later.page.locator(".tv-status-update").waitFor();
    } finally {
      await later.close();
    }
  });

test("in Big TV mode, the focus goes to the row after the update put off", async () => {
  const s = await start({ settings: { ...tv, setupDone: true }, ...TV });
  const { page } = s;
  try {
    await tvDownloads(s);
    // A game downloading, under Quiver's row.
    await s.emit("install-progress", { id: "entry_test-port", phase: "downloading", received: 1, total: 4 });
    await page.locator(".tv-dl-row").nth(1).waitFor();
    await s.tap("West");
    await page.locator(".tv-dl-row.focused").filter({ hasText: "Test Port" }).waitFor();
    assert.equal(await focusedTab(page).count(), 0);
    await tvNowhere(page);
  } finally {
    await s.close();
  }
});

for (const [name, more, before] of [
  ["during a snooze", { settings: { ...tv, launcherUpdateSnoozedUntil: NOW + WEEK - HOUR } }, 1],
  ["with QUIVER_NO_UPDATE_CHECK set", { settings: tv, config: { ...TV.config, noUpdateCheck: true } }, 0],
])
  test(`in Big TV mode's Settings, Check for updates shows the update ${name}`, async () => {
    const s = await start({ ...TV, ...more });
    const { page } = s;
    try {
      if (before) await checked(s, before);
      await page.clock.fastForward(HOUR);
      await tvNowhere(page);
      assert.equal(await checks(page), before);
      await s.tap("Start");
      await page.locator(".tv-settings").waitFor();
      await page.locator(".tv-settings").getByRole("tab", { name: "Quiver App" }).click();
      await expand(page);
      await button(page, "Check for updates").click();
      await ready(page).waitFor();
      assert.equal(await checks(page), before + 1);
      await page.locator(".tv-status-update").waitFor();
    } finally {
      await s.close();
    }
  });
