/**
 * Quiver Launcher's own update: put off by Remind me in 7 days, on a desktop and in Big TV mode, and never looked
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
/** What Settings → Quiver updates says of the update found, and its buttons. */
const found = (page) => page.locator(".update-found");
const resumes = (page) => found(page).getByText(/^Reminders resume on /);
/** Has the install wait for `window.__install`, which ends it: with nothing, or an error. */
const holdInstall = (page) =>
  page.evaluate(() => {
    const real = window.__TAURI_INTERNALS__.invoke;
    window.__installing = [];
    window.__TAURI_INTERNALS__.invoke = (cmd, ...rest) => {
      if (cmd !== "install_update") return real(cmd, ...rest);
      window.__installing.push(rest[0].version);
      return new Promise((done, fail) => (window.__install = (error) => (error ? fail(error) : done())));
    };
  });
const installs = (page) => page.evaluate(() => window.__installing);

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
/** Nothing on a desktop reminds of it: not above the library, nor on Downloads or its button. */
async function quiet(page) {
  await drawn(page);
  assert.equal(await banner(page).count(), 0, "no banner");
  assert.doesNotMatch(await page.locator(".downloads-button").getAttribute("aria-label"), /waiting/);
  await page.locator(".downloads-button").click();
  await page.locator(".downloads-page").waitFor();
  assert.equal(await row(page).count(), 0, "not on Downloads");
}

test("Remind me in 7 days puts the update off everywhere for 7 days, over a restart and whatever comes out meanwhile", async () => {
  let settings;
  const first = await start();
  try {
    const { page } = first;
    await banner(page).waitFor();
    assert.equal(await button(banner(page), "Not now").count(), 0, "one way to put it off");
    await button(banner(page), "Remind me in 7 days").click();
    await banner(page).waitFor({ state: "detached" });
    settings = await saved(page);
    const ahead = settings.launcherUpdateSnoozedUntil - NOW;
    assert.ok(ahead >= WEEK && ahead < WEEK + HOUR, `7 days from now, not ${ahead} ms`);
    await quiet(page);
    assert.deepEqual(first.errors, []);
  } finally {
    await first.close();
  }

  const during = await start({ settings, launcherUpdate: newer, now: NOW + WEEK - HOUR });
  try {
    // It still looks: only the offer waits.
    await checked(during);
    await quiet(during.page);
    // Settings has it all the same, and says when it's offered again.
    await openUpdates(during.page);
    await found(during.page).getByText("Quiver Launcher 9.1.0 is out.").waitFor();
    assert.equal(await resumes(during.page).innerText(), "Reminders resume on January 12.");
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

test("Downloads has Remind me in 7 days too, and a launcher left open offers the update again after 7 days", async () => {
  const s = await start();
  const { page } = s;
  try {
    await banner(page).waitFor();
    await page.locator(".downloads-button").click();
    await button(row(page), "Remind me in 7 days").click();
    await row(page).waitFor({ state: "detached" });
    await quiet(page);
    await page.clock.fastForward(WEEK - HOUR);
    await quiet(page);
    await page.clock.fastForward(HOUR);
    await row(page).waitFor();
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
    await resumes(page).waitFor();
    await button(page, "Check for updates").click();
    await resumes(page).waitFor({ state: "detached" });
    await button(found(page), "Update now").waitFor();
    await checked(s, 2);
    assert.equal((await saved(page)).launcherUpdateSnoozedUntil, undefined);
    await page.locator(".downloads-button").click();
    await row(page).waitFor();
  } finally {
    await s.close();
  }
});

test("Check for updates says so when there's nothing newer or it fails, and ends a snooze all the same", async () => {
  const s = await start({ settings: { launcherUpdateSnoozedUntil: NOW + WEEK - HOUR } });
  const { page } = s;
  try {
    await checked(s);
    await openUpdates(page);
    await resumes(page).waitFor();
    const answer = (result) =>
      page.evaluate((result) => {
        window.__files.launcherUpdate = result.error ? { then: (_, fail) => fail(result.error) } : result.found;
      }, result);
    await answer({ error: "Couldn't check for updates: offline" });
    await button(page, "Check for updates").click();
    await page.getByText("Couldn't check for updates: offline").waitFor();
    // What was found before is still there to take, and that isn't a failed install to try again.
    await button(found(page), "Update now").waitFor();
    assert.equal(await button(page, "Try again").count(), 0);
    assert.equal((await saved(page)).launcherUpdateSnoozedUntil, undefined);
    await answer({ found: null });
    await button(page, "Check for updates").click();
    await page.getByText("You have the newest version.").waitFor();
    assert.equal(await page.getByText("Couldn't check for updates: offline").count(), 0);
    assert.equal(await found(page).count(), 0);
  } finally {
    await s.close();
  }
});

test("Check for updates with no snooze doesn't save the settings again", async () => {
  const s = await start();
  const { page } = s;
  try {
    await openUpdates(page);
    await checked(s);
    await drawn(page);
    const writes = () => page.evaluate(() => window.__calls.filter((c) => c.cmd === "write_state" && c.args.name === "settings").length);
    const before = await writes();
    await button(page, "Check for updates").click();
    await checked(s, 2);
    await button(page, "Check for updates").waitFor();
    await drawn(page);
    assert.equal(await writes(), before);
  } finally {
    await s.close();
  }
});

for (const asked of [false, true])
  test(`Settings installs the update ${asked ? "after Check for updates" : "while it's put off, which ends the snooze"}: What's new, progress, and Try again once it fails`, async () => {
    const s = await start({ settings: { launcherUpdateSnoozedUntil: NOW + WEEK - HOUR } });
    const { page } = s;
    try {
      await checked(s);
      await quiet(page);
      await holdInstall(page);
      await openUpdates(page);
      await resumes(page).waitFor();
      if (asked) {
        await button(page, "Check for updates").click();
        await resumes(page).waitFor({ state: "detached" });
      }
      const notes = page.locator('[role="dialog"].changelog');
      await button(found(page), "What's new").click();
      await notes.getByText("Update notes").waitFor();
      await button(notes, "Update now").waitFor();
      await page.keyboard.press("Escape");
      await notes.waitFor({ state: "detached" });
      assert.deepEqual(await installs(page), []);
      if (!asked) await resumes(page).waitFor();

      await button(found(page), "Update now").click();
      await found(page).getByText("Updating to 9.0.0… Quiver Launcher restarts when it's done.").waitFor();
      assert.deepEqual(await installs(page), ["9.0.0"]);
      assert.equal((await saved(page)).launcherUpdateSnoozedUntil, undefined);
      assert.equal(await found(page).getByRole("button").count(), 0);
      await s.emit("update-progress", { done: 42, total: 100 });
      await found(page).getByText("Updating to 9.0.0… 42% Quiver Launcher restarts when it's done.").waitFor();

      await page.evaluate(() => window.__install("The download stopped."));
      await found(page).getByText("The download stopped.").waitFor();
      await button(found(page), "Try again").click();
      await found(page).getByText(/^Updating to 9\.0\.0/).waitFor();
      assert.equal(await page.getByText("The download stopped.").count(), 0);
      assert.deepEqual(await installs(page), ["9.0.0", "9.0.0"]);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  });

for (const [name, open, place] of [["the banner", async () => {}, banner], ["Settings", openUpdates, found]])
  test(`two quick clicks on Update now in ${name} start one install, and Try again another once it fails`, async () => {
    const s = await start();
    const { page } = s;
    // Both before the page is drawn again, which takes the button away.
    const twice = (label) => button(place(page), label).evaluate((b) => (b.click(), b.click()));
    try {
      await holdInstall(page);
      await open(page);
      await twice("Update now");
      await place(page).getByText(/Updating to 9\.0\.0/).waitFor();
      assert.deepEqual(await installs(page), ["9.0.0"]);
      await page.evaluate(() => window.__install("The download stopped."));
      await place(page).getByText("The download stopped.").waitFor();
      await twice("Try again");
      await place(page).getByText(/Updating to 9\.0\.0/).waitFor();
      assert.deepEqual(await installs(page), ["9.0.0", "9.0.0"]);
    } finally {
      await s.close();
    }
  });

for (const [name, config, act] of [
  ["installing the update", {}, (page) => button(found(page), "Update now").click()],
  ["turning previews on with QUIVER_NO_UPDATE_CHECK set", { noUpdateCheck: true }, (page) => page.getByRole("checkbox", { name: "Include preview updates" }).click()],
])
  test(`${name} takes away why the last check failed`, async () => {
    const s = await start({ config });
    const { page } = s;
    const failed = page.getByText("Couldn't check for updates: offline");
    try {
      await holdInstall(page);
      await openUpdates(page);
      if (!config.noUpdateCheck) await found(page).waitFor();
      await page.evaluate(() => void (window.__files.launcherUpdate = { then: (_, fail) => fail("Couldn't check for updates: offline") }));
      await button(page, "Check for updates").click();
      await failed.waitFor();
      await act(page);
      await failed.waitFor({ state: "detached" });
    } finally {
      await s.close();
    }
  });

test("What's new, opened in Settings during a snooze, installs the update and ends the snooze", async () => {
  const s = await start({ settings: { launcherUpdateSnoozedUntil: NOW + WEEK - HOUR } });
  const { page } = s;
  try {
    await holdInstall(page);
    await openUpdates(page);
    await button(found(page), "What's new").click();
    await button(page.locator('[role="dialog"].changelog'), "Update now").click();
    await found(page).getByText(/^Updating to 9\.0\.0/).waitFor();
    assert.deepEqual(await installs(page), ["9.0.0"]);
    assert.equal((await saved(page)).launcherUpdateSnoozedUntil, undefined);
  } finally {
    await s.close();
  }
});

test("a copy that can't replace itself has Open the release page in Settings, and What's new", async () => {
  const s = await start({ settings: { launcherUpdateSnoozedUntil: NOW + WEEK - HOUR }, launcherUpdate: { ...out, manual: "Get the new version from the release page." } });
  const { page } = s;
  try {
    await openUpdates(page);
    await found(page).getByText("Get the new version from the release page.").waitFor();
    assert.equal(await button(found(page), "Update now").count(), 0);
    await button(found(page), "What's new").click();
    const notes = page.locator('[role="dialog"].changelog');
    await notes.getByText("Update notes").waitFor();
    await page.keyboard.press("Escape");
    await notes.waitFor({ state: "detached" });
    await button(found(page), "Open the release page").click();
    await button(found(page), "Open the release page").click();
    assert.deepEqual(await page.evaluate(() => window.__opened), [out.url, out.url]);
    // Only looked at: it's still put off.
    await resumes(page).waitFor();
  } finally {
    await s.close();
  }
});

const LANGUAGES = ["en", "de", "es-419", "fr", "it", "ko", "pt-BR", "ru", "zh-CN", "zh-TW"];
for (const language of LANGUAGES)
  test(`the update's buttons and name fit on Downloads, the banner and TV's hints in ${language}`, async () => {
    const s = await start({ settings: { language }, width: 768 });
    const { page } = s;
    /** What in `selector` sticks out of it or the window, or has its text cut short. */
    const cut = (selector) =>
      page.locator(selector).evaluate((box) => {
        const { left, right } = box.getBoundingClientRect();
        return [...box.querySelectorAll("button, .download-name, .download-detail, p")]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.left < left - 0.5 || r.right > Math.min(right, innerWidth) + 0.5 || el.scrollWidth > el.clientWidth + 1;
          })
          .map((el) => el.innerText);
      });
    try {
      await banner(page).waitFor();
      await page.setViewportSize({ width: 640, height: 800 });
      assert.equal(await banner(page).getByRole("button").count(), 3);
      assert.deepEqual(await cut(".launcher-update"), []);
      await page.locator(".downloads-button").click();
      await row(page).waitFor();
      for (const width of [390, 640, 767, 768, 800, 840, 1024, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await drawn(page);
        assert.equal(await row(page).getByRole("button").count(), 3);
        assert.deepEqual(await cut('.download-row[data-slug="quiver-launcher"]'), [], `at ${width}px`);
        const name = await row(page).locator(".download-names").evaluate((el) => el.getBoundingClientRect().width);
        assert.ok(name >= 180, `room for the name at ${width}px, not ${name}px`);
      }
    } finally {
      await s.close();
    }

    const big = await start({ settings: { ...tv, language }, ...TV, height: 720 });
    try {
      await tvDownloads(big);
      const hints = big.page.locator(".tv-hints");
      assert.equal(await hints.locator(".tv-hints-right .tv-hint").count(), 4);
      const [needs, has] = await hints.evaluate((el) => [el.scrollWidth, el.clientWidth]);
      assert.ok(needs <= has, `the hints need ${needs}px of ${has}px`);
    } finally {
      await big.close();
    }
  });

test("putting every setting back to its default ends a snooze", async () => {
  const s = await start({ settings: { launcherUpdateSnoozedUntil: NOW + WEEK - HOUR } });
  const { page } = s;
  try {
    await checked(s);
    await openUpdates(page);
    await resumes(page).waitFor();
    const reset = page.locator('section[aria-label="Reset everything to default"]');
    if (!(await reset.isVisible())) await page.getByText("Restore and Reset", { exact: true }).first().click();
    await reset.getByRole("button").first().click();
    await button(reset, "Reset").click();
    await page.waitForFunction(() => !("launcherUpdateSnoozedUntil" in window.__files.settings));
    await resumes(page).waitFor({ state: "detached" });
    await page.locator(".downloads-button").click();
    await row(page).waitFor();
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
    await holdInstall(page);
    await button(banner(page), "Update now").click();
    await banner(page).getByText(/Updating to 9\.0\.0/).waitFor();
    assert.equal(await button(banner(page), "Remind me in 7 days").count(), 0);
    await page.evaluate(() => void (window.__files.launcherUpdate = null));
    await openUpdates(page);
    await button(page, "Check for updates").click();
    await checked(s, 2);
    await found(page).getByText(/Updating to 9\.0\.0/).waitFor();
    await page.locator(".downloads-button").click();
    await row(page).getByText("Updating…").waitFor();
    assert.equal(await button(row(page), "Remind me in 7 days").count(), 0);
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
    await found(page).waitFor();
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
    await found(page).waitFor();
    // The next check's answer is held back: the preview goes without waiting for it.
    await page.evaluate(() => void (window.__files.launcherUpdate = new Promise((done) => (window.__answer = done))));
    await page.getByRole("checkbox", { name: "Include preview updates" }).click();
    await found(page).waitFor({ state: "detached" });
    await checked(s, 2);
    assert.deepEqual(await page.evaluate(() => window.__calls.filter((c) => c.cmd === "check_update").map((c) => c.args.preview)), [true, false]);
    await page.evaluate((found) => window.__answer(found), out);
    await found(page).getByText("Quiver Launcher 9.0.0 is out.").waitFor();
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
    assert.equal(await found(page).count(), 0);

    // The player's own check, still unanswered as previews are turned on: asked again for those, and the first ignored.
    await page.evaluate(() => void (window.__files.launcherUpdate = new Promise((done) => (window.__late = done))));
    await button(page, "Check for updates").click();
    await button(page, "Checking…").waitFor();
    await page.evaluate((found) => void (window.__files.launcherUpdate = found), { ...newer, preview: true });
    await page.getByRole("checkbox", { name: "Include preview updates" }).click();
    await found(page).getByText("A preview of Quiver Launcher 9.1.0 is out.").waitFor();
    await page.evaluate((found) => window.__late(found), out);
    await drawn(page);
    assert.equal(await found(page).getByText("A preview of Quiver Launcher 9.1.0 is out.").count(), 1);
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
  test(`in Big TV mode ${kind} puts the update off with Remind me in 7 days, and the focus goes to the Downloads tab`, async () => {
    let settings;
    const first = await start({ settings: tv, ...TV });
    try {
      const { page } = first;
      await tvDownloads(first);
      await page.locator(".tv-hint", { hasText: "Remind me in 7 days" }).waitFor();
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
      await found(page).waitFor();
      assert.equal(await checks(page), before + 1);
      await page.locator(".tv-status-update").waitFor();
    } finally {
      await s.close();
    }
  });

for (const [kind, keys] of [
  ["a controller", { left: "DPadLeft", right: "DPadRight", down: "DPadDown", confirm: "South", back: "East", press: (s, key) => s.tap(key) }],
  ["the keyboard", { left: "ArrowLeft", right: "ArrowRight", down: "ArrowDown", confirm: "Enter", back: "Escape", press: (s, key) => s.page.keyboard.press(key) }],
])
  test(`in Big TV mode's Settings, ${kind} reads what's new in an update put off and installs it, without losing the focus`, async () => {
    const s = await start({ ...TV, settings: { ...tv, launcherUpdateSnoozedUntil: NOW + WEEK - HOUR } });
    const { page } = s;
    const focused = () => page.evaluate(() => document.activeElement?.innerText?.trim() ?? "");
    const press = (key) => keys.press(s, keys[key]);
    /** Presses `key` until the focus is on the button named `name`. */
    const to = async (key, name) => {
      for (let i = 0; i < 6 && (await focused()) !== name; i++) {
        await press(key);
        await drawn(page);
      }
      assert.equal(await focused(), name);
    };
    try {
      await checked(s);
      await holdInstall(page);
      await s.tap("Start");
      await page.locator(".tv-settings").getByRole("tab", { name: "Quiver App" }).click();
      await expand(page);
      await resumes(page).waitFor();
      await tvNowhere(page);
      await button(page, "Check for updates").focus();
      await press("down");
      await s.until(async () => ["Update now", "What's new"].includes(await focused()));
      await to("right", "What's new");
      await press("confirm");
      const notes = page.locator('[role="dialog"].changelog');
      await notes.getByText("Update notes").waitFor();
      await press("back");
      await notes.waitFor({ state: "detached" });
      await s.until(async () => (await focused()) === "What's new");
      await to("left", "Update now");
      await press("confirm");
      await found(page).getByText(/^Updating to 9\.0\.0/).waitFor();
      await s.until(async () => (await focused()) === "Check for updates");
      await page.evaluate(() => window.__install("The download stopped."));
      await button(found(page), "Try again").waitFor();
      await press("down");
      await s.until(async () => ["Try again", "What's new"].includes(await focused()));
      await to("left", "Try again");
      await press("confirm");
      await s.until(async () => (await installs(page)).length === 2);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  });
