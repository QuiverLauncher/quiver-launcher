/**
 * A library card's menus with a controller, its playlists and what A does on it, a game's card, and apps not in the library. (controller.js has what these share.)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { openApp } from "./app.js";
import { app, back, changed, everything, focusIs, installed, open, page, pause, s, state, toMenuItem, where, useSharedApp } from "./controller.js";
import * as reach from "../reach.js";

useSharedApp();

test("the new playlist's field lets the d-pad back out, with no playlists to go to instead", async () => {
  await toMenuItem(app, "Add to playlist");
  await reach.press(app, "DPadRight");
  assert.equal(await focusIs(app), "New playlist", "the field has the focus, with nothing else in the list");
  await reach.press(app, "DPadLeft");
  await pause(100);
  assert.equal(await focusIs(app), "Add to playlist");
  assert.equal(await app.execute(() => Boolean(document.querySelector("[aria-label='New playlist']"))), false, "the submenu closed");
  assert.equal(await app.execute(() => Boolean(document.querySelector('.game-menu'))), true, "the menu stayed");
});

// TV mode leaves Add to Steam to desktop mode (TV mode's Settings → Switch to desktop mode).
for (const mode of ["the usual library"]) {
  test(`in ${mode}, what the Steam submenu says shows wherever the page is scrolled: a failure takes the focus, a success doesn't`, async () => {
    const s2 = await openApp({ state: installed });
    try {
      const a = s2.app;
      await s2.page.locator("article[data-slug]").first().waitFor();
      await reach.install(a);
      const steamAnswers = (answer) =>
        s2.page.evaluate((answer) => {
          const { invoke } = window.__TAURI_INTERNALS__;
          window.__TAURI_INTERNALS__.invoke = (cmd, args) => (cmd !== "add_to_steam" ? invoke(cmd, args) : answer.fails ? Promise.reject(answer.text) : Promise.resolve(answer.text));
        }, answer);
      await steamAnswers({ fails: true, text: "Steam said no." });
      await toMenuItem(a, "Launch through Quiver", { steam: true });
      await reach.press(a, "South");
      await s2.page.locator('[role="dialog"][aria-label="Notice"] >> text=Steam said no.').waitFor();
      await s2.until(async () => (await focusIs(a)) === "OK");
      await reach.press(a, "East");
      await s2.page.locator('[role="dialog"][aria-label="Notice"]').waitFor({ state: "detached" });

      await steamAnswers({ text: "Test Port is in Steam." });
      await toMenuItem(a, "Launch through Quiver", { steam: true });
      await reach.press(a, "South");
      const toast = s2.page.locator('.toast[role="status"]');
      await toast.waitFor();
      assert.ok(await toast.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }), "it's on the screen");
      assert.notEqual(await focusIs(a), "Test Port is in Steam.", "it leaves the focus alone");
    } finally {
      await s2.close();
    }
  });
}

test("the Steam submenu's two choices say whether to bypass Quiver", async () => {
  const s2 = await openApp({ state: installed });
  try {
    const a = s2.app;
    await s2.page.locator("article[data-slug]").first().waitFor();
    await reach.install(a);
    await s2.page.evaluate(() => {
      const { invoke } = window.__TAURI_INTERNALS__;
      window.__TAURI_INTERNALS__.invoke = (cmd, args) => {
        if (cmd === "add_to_steam") {
          window.__calls.push({ cmd, args });
          return Promise.resolve("Added.");
        }
        return invoke(cmd, args);
      };
    });
    await toMenuItem(a, "Launch through Quiver", { steam: true });
    assert.match(await focusIs(a), /Launch through Quiver/);
    await reach.press(a, "South");
    await s2.until(() => a.execute(() => window.__calls.some((c) => c.cmd === "add_to_steam" && c.args.bypass === false)));
    await toMenuItem(a, "Bypass Quiver (no cloud saves)", { steam: true });
    assert.match(await focusIs(a), /Bypass Quiver/);
    await reach.press(a, "South");
    await s2.until(() => a.execute(() => window.__calls.some((c) => c.cmd === "add_to_steam" && c.args.bypass === true)));
  } finally {
    await s2.close();
  }
});

test("Add to Steam opens beside Manage, with the menu still there", async () => {
  const s2 = await openApp({ state: installed });
  try {
    const a = s2.app;
    await s2.page.locator("article[data-slug]").first().waitFor();
    await reach.install(a);
    await toMenuItem(a, "Add to Steam", { manage: true });
    const manage = s2.page.locator('.game-submenu[aria-label="Manage"]');
    await manage.waitFor();
    await reach.press(a, "DPadRight");
    const steam = s2.page.locator('.game-submenu[aria-label="Add to Steam"]');
    await steam.waitFor();
    assert.equal(await s2.page.locator(".card-menu-panel").isVisible(), true, "the context menu stays");
    assert.equal(await manage.isVisible(), true, "Manage stays open behind its choices");
    const [manageBox, steamBox, itemBox] = await Promise.all([
      manage.boundingBox(),
      steam.boundingBox(),
      manage.locator('[role="menuitem"]', { hasText: "Add to Steam" }).boundingBox(),
    ]);
    assert.ok(manageBox && steamBox && itemBox);
    assert.ok(steamBox.x >= manageBox.x + manageBox.width - 6, "its choices sit to the side of Manage");
    assert.ok(Math.abs(steamBox.y - itemBox.y) < 20, "level with the Add to Steam item");
    // Hovering off Add to Steam onto a sibling option inside Manage closes Add to Steam while keeping Manage open.
    const sibling = manage.locator('[role="menuitem"]', { hasText: "Desktop shortcut" });
    const sibBox = await sibling.boundingBox();
    assert.ok(sibBox);
    await s2.page.mouse.move(sibBox.x + sibBox.width / 2, sibBox.y + sibBox.height / 2);
    await s2.page.mouse.move(sibBox.x + sibBox.width / 2 + 2, sibBox.y + sibBox.height / 2);
    await steam.waitFor({ state: "detached" });
    assert.equal(await manage.isVisible(), true, "Manage stays open after Add to Steam closes");
  } finally {
    await s2.close();
  }
});

test("on Windows, where Steam is running Quiver, Add to Steam is greyed out, saying why", async () => {
  const s2 = await openApp({ state: installed, config: { steamRunsUs: true, os: "windows" } });
  try {
    const a = s2.app;
    await s2.page.locator("article[data-slug]").first().waitFor();
    await reach.install(a);
    await reach.pressOn(a, ".library-tile .card-open", "North");
    await a.execute(() => [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((b) => b.innerText.includes("Manage")).focus());
    await reach.press(a, "DPadRight");
    const item = s2.page.locator('.game-submenu [role="menuitem"]', { hasText: "Add to Steam" });
    assert.equal(await item.isDisabled(), true);
    await s2.page.locator(".game-submenu .game-menu-note", { hasText: "Steam is running Quiver" }).waitFor();
  } finally {
    await s2.close();
  }
});

test("on Linux, Steam running Quiver doesn't grey out Add to Steam: it can add games at once", async () => {
  const s2 = await openApp({ state: installed, config: { steamRunsUs: true, os: "linux" } });
  try {
    const a = s2.app;
    await s2.page.locator("article[data-slug]").first().waitFor();
    await reach.install(a);
    await reach.pressOn(a, ".library-tile .card-open", "North");
    await a.execute(() => [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((b) => b.innerText.includes("Manage")).focus());
    await reach.press(a, "DPadRight");
    const item = s2.page.locator('.game-submenu [role="menuitem"]', { hasText: "Add to Steam" });
    assert.equal(await item.isDisabled(), false);
    assert.equal(await s2.page.locator(".game-submenu .game-menu-note").count(), 0, "no note: it can add games now");
  } finally {
    await s2.close();
  }
});

test("a library card's menu: Y opens it, the d-pad goes through it and into Manage, B steps out and closes it", async () => {
  await reach.explore(app);
  await reach.pressOn(app, ".library-tile .card-open", "North");
  const items = await app.execute(() => [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((b) => b.innerText.trim()));
  const seen = new Set([await reach.focused(app)]);
  for (let i = 0; i < items.length; i++) await reach.press(app, "DPadDown"), seen.add(await reach.focused(app));
  assert.equal(seen.size, items.length, "down goes to every item, then round again");
  await app.execute(() => [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((b) => b.innerText.includes("Manage")).focus());
  await reach.press(app, "DPadRight");
  assert.match(await reach.focused(app), /in Manage/);
  await reach.press(app, "East");
  assert.match(await reach.focused(app), /"Manage"/);
  await reach.press(app, "East");
  assert.equal(await app.execute(() => Boolean(document.querySelector('[role="menu"]'))), false);
});

test("the playlist dialogs, from Add a playlist", async () => {
  // The menu opens with the focus on its first item.
  for (const [item, downs] of [["New playlist", 0], ["Add a shared playlist", 1]]) {
    await open('button[aria-label="Add a playlist"]');
    for (let i = 0; i < downs; i++) await reach.press(app, "DPadDown");
    await reach.press(app, "South");
    assert.equal(await changed("main"), `dialog: ${item}`);
    await everything(item);
    assert.equal(await back(), "main");
  }
});

test("a game's card: Y lists its ports, B and Get there put the focus back on the card, Cancel keeps it on the port's line, and A plays the port played or got last", async () => {
  // Test Port's game, with Test Remake too: one card for both, as View options' Combine same game has them.
  const game = await openApp({
    state: { ...state, settings: { library: { byGame: true } }, library: [...state.library, { id: "entry_test-remake", slug: "test-remake", addedAt: Date.now() - 86400_000 }] },
    // A computer none of the mock's files are for, so Get asks which.
    config: { arch: "arm64" },
  });
  const { app: g } = game;
  try {
    const CARD = 'article[data-game="test-port"] .card-open';
    await game.page.locator(CARD).waitFor();
    await reach.install(g);
    assert.equal(await game.page.locator("article.library-tile").count(), 1, "one card for the game's two ports");
    assert.doesNotMatch(await reach.pressOn(g, CARD, "North"), /^not reached/);
    const ports = () => g.execute(() => [...document.querySelectorAll(".port-panel .port-open strong")].map((n) => n.textContent));
    await game.until(async () => (await ports()).length === 2);
    assert.deepEqual(await ports(), ["Test Port", "Test Remake"], "the one played last first");
    const inList = () => g.execute(() => Boolean(document.querySelector(".port-panel")?.contains(document.activeElement)));
    assert.ok(await inList(), "the focus is in the list");
    await reach.press(g, "DPadDown");
    assert.ok(await inList(), "Down stays in the list");
    await reach.press(g, "East");
    await game.until(async () => !(await game.page.locator(".port-panel").count()));
    const onCard = () => g.execute((q) => document.activeElement === document.querySelector(q), CARD);
    assert.ok(await onCard(), "B closes it, the focus on the card");
    await reach.press(g, "South");
    await game.until(() => g.execute(() => window.__calls.some((c) => c.cmd === "launch" && c.args.id === "entry_test-port")));

    // Get from the list: it closes, the focus back on the card, which shows the download.
    const GET = '.port-row[data-slug="test-remake"] .port-action button';
    const get = async () => {
      assert.doesNotMatch(await reach.pressOn(g, GET, "South"), /^not reached/);
      // None of the files are for this computer: which one.
      await game.until(() => g.execute(() => Boolean(document.querySelector('[role="dialog"]'))));
      assert.doesNotMatch(await reach.pressOn(g, '[role="dialog"] button', "South", { text: "linux" }), /^not reached/);
      await game.until(() => g.execute(() => window.__installs.has("entry_test-remake")));
      await game.until(async () => !(await game.page.locator(".port-panel").count()));
      await game.until(onCard);
    };
    await reach.pressOn(g, CARD, "North");
    await get();
    assert.ok(await game.page.locator('article[data-game="test-port"] .tile-main .progress').count(), "the card shows the download");
    // Open again while it downloads: Cancel there keeps the list open, the focus on the port's line, on Get again.
    await reach.pressOn(g, CARD, "North");
    await game.until(async () => (await ports()).length === 2);
    assert.doesNotMatch(await reach.pressOn(g, '.port-row[data-slug="test-remake"] .cancel-download', "South"), /^not reached/);
    await game.until(() => g.execute(() => !window.__installs.has("entry_test-remake") && !document.querySelector('.port-row[data-slug="test-remake"] .progress')));
    await game.until(() => g.execute(() => document.activeElement?.closest(".port-row")?.getAttribute("data-slug") === "test-remake"));
    assert.ok(await inList(), "the list stays open");
    assert.match(await reach.focused(g), /Install/, "the focus on its Install");
    // Got, and done: A on the card starts the port just got, not the one played before, and says so.
    await get();
    await g.execute(() => window.__installs.get("entry_test-remake").resolve({}));
    await game.until(() => g.execute(() => { const play = document.querySelector('article[data-game="test-port"] .tile-play'); return (play?.title || play?.dataset.tip || "").includes("Test Remake"); }));
    await reach.press(g, "South");
    await game.until(() => g.execute(() => window.__calls.some((c) => c.cmd === "launch" && c.args.id === "entry_test-remake")));
  } finally {
    await game.close();
  }
});

test("in Steam's desktop layout, A (which comes as Enter) on a library card plays it, as the hints say", async () => {
  await s.emit("pad-labels", { kind: "steam", south: "A", east: "B", west: "X", north: "Y", desktop: true, deckKeys: true });
  // An event comes after the call that sent it returns (stand-in.js): here before the press.
  await page.evaluate(() => new Promise((r) => setTimeout(r)));
  await page.focus(".library-tile .card-open");
  // The first press of all only shows the focus (spatial.ts): the second plays.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await s.until(() => app.execute(() => window.__calls.some((c) => c.cmd === "launch" && c.args.id === "entry_test-port")));
  assert.equal(await where(), "main", "not its page");
});

test("apps installed here but not in the library: each card is one stop, A opens its page, X adds it, and none has Uninstall", async () => {
  const done = { version: "1.0.0", executables: [], lastPlayed: Date.now() - 86400_000 };
  // Removed from the library, their catalog details kept, as the saved catalog keeps them.
  const known = (slug, name) => ({
    id: `entry_${slug}`, slug, name, projectName: name, description: "", games: [], tags: ["port"], projectType: "port", supportedOS: ["linux", "windows"],
    recommended: 0, reviewCount: 0, reportIssues: 0, reportBroken: 0, addedAt: Date.now(), verified: { version: "1.0.0", releasedAt: Date.now(), prerelease: false, pinned: true },
  });
  const loose = await openApp({
    state: {
      ...state,
      installs: { ...state.installs, "entry_tampered-port": { ...done, folder: "tampered-port" }, "entry_test-remake": { ...done, folder: "test-remake" } },
      catalog: { "entry_tampered-port": known("tampered-port", "Tampered Port"), "entry_test-remake": known("test-remake", "Test Remake") },
    },
  });
  const { app: l, page: p } = loose;
  try {
    const CARD = ".loose .library-tile .card-open";
    await p.locator(CARD).nth(1).waitFor();
    await reach.install(l);
    assert.equal(await p.locator(".loose button", { hasText: "Uninstall" }).count(), 0, "no Uninstall: it's on the app's page");
    const at = () =>
      l.execute(() => {
        const el = document.activeElement;
        return el.matches(".loose .card-open") ? [...document.querySelectorAll(".loose .card-open")].indexOf(el) : (el.getAttribute("aria-label") ?? el.className);
      });
    assert.doesNotMatch(await reach.pressOn(l, CARD, "DPadRight"), /^not reached/);
    assert.equal(await at(), 1, "Right goes to the next card, not into the first one's buttons");
    await reach.press(l, "DPadLeft");
    assert.equal(await at(), 0, "and Left back to the first card");
    // A: its page, as a catalog card's.
    await reach.press(l, "South");
    await loose.until(() => l.execute(() => Boolean([...document.querySelectorAll(".page-layer")].find((x) => !x.hidden))));
    await reach.press(l, "East");
    await loose.until(() => l.execute(() => document.activeElement?.matches(".loose .card-open") ?? false));
    // X: Add, into the library, the card going from the section to it.
    const slug = await l.execute(() => document.activeElement.closest("article").getAttribute("data-slug"));
    await reach.press(l, "West");
    await loose.until(() => l.execute((s) => !document.querySelector(`.loose article[data-slug="${s}"]`) && Boolean(document.querySelector(`article[data-slug="${s}"]:not(.loose article)`)), slug));
  } finally {
    await loose.close();
  }
});

// WebKit, here, would show it from :focus-visible alone; Chromium needs app.css's data-navigating, which this doesn't reach.
test("after the mouse, a menu shows where the d-pad is", async () => {
  await page.locator(".library-tile").first().click({ button: "right" });
  await page.locator('[role="menu"] [role="menuitem"]').first().waitFor();
  // Not over the items, whose hover would look the same.
  await page.mouse.move(2, 2);
  const looks = () =>
    app.execute(() => {
      const items = [...document.querySelectorAll('[role="menu"] > .game-menu > button:not(:disabled, .game-menu-main)')];
      const lit = (el) => getComputedStyle(el).backgroundColor;
      const other = items.find((el) => el !== document.activeElement);
      return { focused: lit(document.activeElement), other: lit(other), on: document.activeElement.innerText.trim() };
    });
  await reach.press(app, "DPadDown");
  await page.waitForTimeout(100);
  const moved = await looks();
  assert.notEqual(moved.focused, moved.other, `${moved.on} is lit`);
});

test("View options' card size slider: the d-pad's left and right size the cards a step at a time, and down leaves it", async () => {
  const scale = () => app.execute(() => getComputedStyle(document.querySelector(".library-grid")).getPropertyValue("--card-scale").trim());
  await app.execute(() => document.querySelector("button[aria-label='Library look']").click());
  // Its sections open folded, one open at a time: Card shape has the card picture and the card size.
  await app.execute(() => [...document.querySelectorAll('.view-section-head[aria-expanded="false"]')].find((b) => b.textContent.trim() === "Card shape")?.click());
  await pause(300);
  await app.execute(() => (document.querySelector(".card-size input").focus(), document.documentElement.setAttribute("data-navigating", "")));
  assert.equal(await scale(), "1");
  await reach.press(app, "DPadRight");
  await reach.press(app, "DPadRight");
  assert.equal(await scale(), "1.1", "two steps larger");
  assert.match(await focusIs(app), /Card size/, "the focus stays on the slider");
  // Saved once it stops: the menu, opened again, has it.
  await pause(400);
  await back();
  await app.execute(() => document.querySelector("button[aria-label='Library look']").click());
  await app.execute(() => [...document.querySelectorAll('.view-section-head[aria-expanded="false"]')].find((b) => b.textContent.trim() === "Card shape")?.click());
  await pause(300);
  assert.equal(await app.execute(() => document.querySelector(".card-size input").value), "1.1", "saved");
  await app.execute(() => (document.querySelector(".card-size input").focus(), document.documentElement.setAttribute("data-navigating", "")));
  await reach.press(app, "DPadLeft");
  assert.equal(await scale(), "1.05", "a step back");
  await reach.press(app, "DPadLeft");
  await reach.press(app, "DPadDown");
  assert.doesNotMatch(await focusIs(app), /Card size/, "down leaves it");
  assert.equal(await scale(), "1");
  await back();
});

test("with the mouse, a submenu switches at once, unless the pointer is heading into the open one", async () => {
  await page.locator(".library-tile").first().click({ button: "right" });
  const add = page.locator('.game-menu > [role="menuitem"]', { hasText: "Add to playlist" });
  const tags = page.locator('.game-menu > [role="menuitem"]', { hasText: "Tags" });
  await add.waitFor();
  // Measure each submenu switch inside the page relative to the last mouse pointermove: an immediate switch commits in
  // the same frame (~a few ms, well under AIM_RESTS = 80 ms in card-menu.tsx), while a switch deferred while aiming
  // into the open submenu only happens once AIM_RESTS has elapsed. Measuring in-page avoids Playwright IPC and rAF
  // jitter on busy CI runners racing the 80 ms timer.
  await app.execute(() => {
    const menu = document.querySelector(".game-menu");
    let lastMove = performance.now();
    let current = menu.querySelector(".game-submenu")?.getAttribute("aria-label") ?? null;
    window.__submenuChanges = [];
    const onMove = (e) => {
      if (e.pointerType === "mouse") lastMove = performance.now();
    };
    menu.addEventListener("pointermove", onMove, true);
    const observer = new MutationObserver(() => {
      const next = menu.querySelector(".game-submenu")?.getAttribute("aria-label") ?? null;
      if (next !== current) {
        current = next;
        window.__submenuChanges.push({ label: next, afterMs: performance.now() - lastMove });
      }
    });
    observer.observe(menu, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-label"] });
    window.__stopSubmenuObserver = () => {
      observer.disconnect();
      menu.removeEventListener("pointermove", onMove, true);
    };
  });
  try {
    const resetChanges = () => app.execute(() => { window.__submenuChanges.length = 0; });
    const lastChange = () => app.execute(() => window.__submenuChanges.at(-1) ?? null);
    const middle = async (item) => {
      const b = await item.boundingBox();
      return [b.x + b.width / 2, b.y + b.height / 2];
    };
    // On the way from where the menu opened, the pointer may cross another submenu's item: resting on Add to playlist opens its own.
    await page.mouse.move(...(await middle(add)), { steps: 4 });
    await page.locator('.game-submenu[aria-label="Add to playlist"]').waitFor();
    // Straight down onto Tags, away from the open submenu: it opens with no wait.
    await resetChanges();
    await page.mouse.move(...(await middle(tags)), { steps: 4 });
    await page.locator('.game-submenu[aria-label="Tags"]').waitFor();
    const toTags = await lastChange();
    assert.equal(toTags?.label, "Tags", "switched to Tags");
    assert.ok(toTags.afterMs < 70, `switched at once (took ${toTags.afterMs.toFixed(1)} ms)`);
    // Back up, then across Tags towards the open submenu's near edge: it stays open while heading into it, and resting on Tags opens its own.
    await resetChanges();
    await page.mouse.move(...(await middle(add)), { steps: 4 });
    await page.locator('.game-submenu[aria-label="Add to playlist"]').waitFor();
    const toAdd = await lastChange();
    assert.equal(toAdd?.label, "Add to playlist", "switched back to Add to playlist");
    assert.ok(toAdd.afterMs < 70, `switched back at once (took ${toAdd.afterMs.toFixed(1)} ms)`);
    await resetChanges();
    const b = await tags.boundingBox();
    await page.mouse.move(b.x + b.width - 4, b.y + b.height / 2, { steps: 4 });
    await page.locator('.game-submenu[aria-label="Tags"]').waitFor();
    const diagToTags = await lastChange();
    assert.equal(diagToTags?.label, "Tags", "resting on Tags opens it");
    assert.ok(diagToTags.afterMs >= 75, `kept Add to playlist open while heading into it before resting on Tags (switched after ${diagToTags.afterMs.toFixed(1)} ms)`);
  } finally {
    await app.execute(() => window.__stopSubmenuObserver?.());
  }
});

// Test Port installed, with an update: the longest an app's menu usually gets.
const withUpdate = (library = {}) => ({
  state: {
    settings: { library },
    library: installed.library,
    installs: { "entry_test-port": { version: "0.9.0", releasedAt: 1, folder: "test-port", executables: [], lastPlayed: Date.now() - 3600_000 } },
  },
  config: { os: "windows", arch: "x64" },
});
const testPort = (p) => p.locator('article[data-slug="test-port"]').first();
/** A menu's own rows, top to bottom, its dividers as "---". */
const rows = (menu) => menu.evaluate((el) => [...el.children].filter((c) => c.matches("hr, button")).map((c) => (c.tagName === "HR" ? "---" : c.innerText.trim())));
/** Whether the focus is on the screen, above the controller hints. */
const inSight = (a) =>
  a.execute(() => {
    const r = document.activeElement.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= (document.querySelector(".pad-hints")?.getBoundingClientRect().top ?? window.innerHeight);
  });

test("a library card's menu shows all it has at once: its update under Play, and its repository in Manage", async () => {
  const s2 = await openApp(withUpdate());
  try {
    const p = s2.page;
    await p.locator(".tile-update, .tile-icon-update").first().waitFor({ state: "attached" });
    await testPort(p).click({ button: "right" });
    const menu = p.locator(".card-menu-panel > .game-menu");
    await menu.waitFor();
    assert.deepEqual(await rows(menu), ["Play", "Update to v1.0.0", "Skip this update", "---", "App page", "Open folder", "Manage", "---", "Add to playlist", "Tags", "Select"]);
    await menu.locator('[data-sub="manage"]').click();
    const manage = p.locator('.game-submenu[aria-label="Manage"]');
    await manage.getByRole("menuitem", { name: "View on GitHub", exact: true }).waitFor();
    assert.deepEqual((await rows(manage)).slice(-7), ["View on GitHub", "Hide from library", "---", "Uninstall", "Remove from library…", "---", "All options…"]);
    await p.keyboard.press("Escape");
    await p.keyboard.press("Escape");

    // Skipped, there's nothing between Play and App page: no divider either.
    await testPort(p).click({ button: "right" });
    await menu.getByRole("menuitem", { name: "Skip this update" }).click();
    await menu.waitFor({ state: "detached" });
    await testPort(p).click({ button: "right" });
    await menu.waitFor();
    assert.deepEqual(await rows(menu), ["Play", "App page", "Open folder", "Manage", "---", "Add to playlist", "Tags", "Select"]);
    assert.deepEqual(s2.errors, []);
  } finally {
    await s2.close();
  }
});

// As small as the window goes, then shorter than the menu itself (a phone on its side).
for (const [height, scrolls] of [[500, ".game-submenu"], [380, ".card-menu-panel"]]) {
  test(`in a window ${height} tall, with the controller's hints, the d-pad reaches every row of the menu and of Manage`, async () => {
    const s2 = await openApp({ ...withUpdate(), width: 760, height });
    try {
      const { page: p, app: a } = s2;
      await p.locator(".tile-update, .tile-icon-update").first().waitFor({ state: "attached" });
      await reach.install(a);
      await s2.emit("pads", ["Xbox Controller"]);
      await p.locator(".pad-hints").waitFor();
      await testPort(p).locator(".card-open").focus();
      await testPort(p).click({ button: "right" });
      const walk = async (menu, steps) => {
        const seen = new Set([await focusIs(a)]);
        for (let i = 0; i < steps; i++) {
          await reach.press(a, "DPadDown");
          assert.ok(await inSight(a), `${await focusIs(a)} is on the screen`);
          seen.add(await focusIs(a));
        }
        assert.deepEqual([...seen], (await rows(menu)).filter((r) => r !== "---"));
      };
      const menu = p.locator(".card-menu-panel > .game-menu");
      await menu.waitFor();
      await walk(menu, 9);
      await menu.locator('[data-sub="manage"]').focus();
      await reach.press(a, "DPadRight");
      const manage = p.locator('.game-submenu[aria-label="Manage"]');
      await s2.until(async () => (await focusIs(a)) === "Choose executable");
      assert.equal(await p.locator(scrolls).first().evaluate((el) => getComputedStyle(el).overflowY), "auto");
      await walk(manage, 13);
      // What opens from a list that scrolls is under its item, not cut off beside it.
      await manage.locator('[data-sub="steam"]').focus();
      await reach.press(a, "DPadRight");
      await s2.until(async () => (await focusIs(a)) === "Launch through Quiver");
      assert.ok(await inSight(a));
      assert.equal(await p.locator('.game-submenu.below[aria-label="Add to Steam"]').count(), 1);
      for (const on of ["Add to Steam", "Manage"]) {
        await reach.press(a, "East");
        await s2.until(async () => (await focusIs(a)) === on);
      }
      await reach.press(a, "East");
      await menu.waitFor({ state: "detached" });
      assert.deepEqual(s2.errors, []);
    } finally {
      await s2.close();
    }
  });
}

/** How much of the menu really shows: its opacity with all it's in, and whether it's whole, on the screen, over all else. */
const showsMenu = (p) =>
  p.evaluate(() => {
    const menu = document.activeElement.closest('[role="menu"]') ?? document.querySelector(".card-menu-panel");
    let opacity = 1;
    for (let el = menu; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      opacity *= style.visibility === "hidden" ? 0 : Number(style.opacity);
    }
    const r = menu.getBoundingClientRect();
    const foot = document.querySelector(".pad-hints")?.getBoundingClientRect().top ?? innerHeight;
    const top = [[r.left + 12, r.top + 12], [r.right - 12, r.top + 12], [r.left + 12, r.bottom - 12], [r.right - 12, r.bottom - 12]].every(([x, y]) => menu.contains(document.elementFromPoint(x, y)));
    return { opacity, whole: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= foot, top, scale: Math.round((r.width / menu.offsetWidth) * 100) / 100 };
  });
/** The Simple layout's row: how far it's slid, and its grown card's place. */
const rowNow = (p) =>
  p.evaluate(() => {
    const r = document.querySelector(".bottom-row [data-grown]").getBoundingClientRect();
    return [document.querySelector(".bottom-row [data-grown]").dataset.slug, document.querySelector(".bottom-row .library-grid").scrollLeft, r.left, r.top, r.width, r.height].map((n) => (typeof n === "number" ? Math.round(n) : n));
  });

// Roomy, so the card's at its biggest; then shorter, down to the smallest window.
for (const [width, height] of [[1440, 1000], [1280, 800], [960, 600], [760, 500]]) {
  test(`in the Simple layout at ${width}x${height}, a card's menu is the other layouts' popup, in full view however it's opened, the row still behind it`, async () => {
    const options = withUpdate({ layout: "row" });
    options.state.library = [...installed.library, ...Array.from({ length: 12 }, (_, i) => ({ id: `entry_app-${i + 1}`, slug: `app-${i + 1}`, addedAt: i + 1 }))];
    const s2 = await openApp({ ...options, width, height, prepare: (api) => api.addApps(12) });
    try {
      const { page: p, app: a } = s2;
      await p.locator(".bottom-row .library-tile").nth(3).waitFor();
      await p.locator(".tile-update, .tile-icon-update").first().waitFor({ state: "attached" });
      await reach.install(a);
      const card = testPort(p);
      const open = card.locator(".card-open");
      const menu = p.locator(".card-menu-panel > .game-menu");
      const onCard = () => p.evaluate(() => document.activeElement?.closest("article")?.dataset.slug === "test-port");
      const ways = {
        "right-click": () => card.click({ button: "right", position: { x: 40, y: 20 } }),
        "Shift+F10": () => p.keyboard.press("Shift+F10"),
        "the Menu key": () => p.keyboard.press("ContextMenu"),
        "a long press": async () => {
          const r = await card.boundingBox();
          const at = { pointerType: "touch", clientX: r.x + 40, clientY: r.y + 20, bubbles: true };
          // The first tap only lights the card (card-touch.ts); held after that, its menu.
          for (const type of ["pointerdown", "pointerup", "click"]) await open.dispatchEvent(type, at);
          await open.dispatchEvent("pointerdown", at);
          await menu.waitFor();
          for (const type of ["pointerup", "click"]) await open.dispatchEvent(type, at);
        },
        "its menu button, clicked": async () => {
          await card.hover({ position: { x: 40, y: 40 } });
          await card.locator(".card-menu .menu-button").click();
        },
        "its menu button, by a key": () => card.locator(".card-menu .menu-button").press("Enter"),
        // Last: its hints stay at the foot of the window.
        "a controller's Options": async () => {
          await s2.emit("pads", ["Xbox Controller"]);
          await p.locator(".pad-hints").waitFor();
          await reach.press(a, "North");
        },
      };
      for (const [way, act] of Object.entries(ways)) {
        await open.focus();
        await s2.until(async () => (await rowNow(p))[0] === "test-port");
        await act();
        await menu.waitFor();
        // The mouse's press leaves the focus where it was: the first arrow takes it into the menu (the test below).
        if (way === "its menu button, clicked") await p.keyboard.press("ArrowDown");
        await s2.until(async () => (await focusIs(a)) === "Play");
        assert.deepEqual(await rows(menu), ["Play", "Update to v1.0.0", "Skip this update", "---", "App page", "Open folder", "Manage", "---", "Add to playlist", "Tags", "Select"], way);
        assert.deepEqual(await showsMenu(p), { opacity: 1, whole: true, top: true, scale: 1 }, way);
        // Once the card's done growing or making room for the controller's hints, which came just before.
        let before;
        await s2.until(async () => {
          const was = String(before);
          before = await rowNow(p);
          await pause(60);
          return String(before) === was;
        });
        if (height === 1000) assert.ok(before[4] > 1.3 * (await p.locator(".bottom-row .library-tile:not([data-grown])").first().boundingBox()).width, "the card is grown");

        // Left and right are the menu's: nothing on Play, into Manage and back out.
        const key = way === "a controller's Options" ? (k) => reach.press(a, `DPad${k}`) : (k) => p.keyboard.press(`Arrow${k}`);
        await key("Right");
        await key("Left");
        assert.equal(await focusIs(a), "Play", way);
        await menu.locator('[data-sub="manage"]').focus();
        await key("Right");
        await s2.until(async () => (await focusIs(a)) === "Choose executable");
        assert.equal((await showsMenu(p)).opacity, 1, `${way}, Manage`);
        await key("Left");
        await s2.until(async () => (await focusIs(a)) === "Manage");

        // Nor does the mouse, moved or its wheel turned over the row, change what's behind it.
        const other = await p.locator(".bottom-row .library-tile:not([data-grown])").first().boundingBox();
        await p.mouse.move(other.x + other.width - 12, Math.min(other.y + 30, height - 60), { steps: 3 });
        await p.mouse.wheel(0, 300);
        await pause(150);
        assert.deepEqual(await rowNow(p), before, `${way}, the row is as it was`);

        if (way === "a controller's Options") await reach.press(a, "East");
        else if (way === "right-click") await p.mouse.click(3, height - 3);
        else await p.keyboard.press("Escape");
        await menu.waitFor({ state: "detached" });
        await s2.until(onCard);
        await p.mouse.move(0, 0);
      }
      assert.deepEqual(s2.errors, []);
    } finally {
      await s2.close();
    }
  });
}

test("in the Simple layout, a card's menu opened from its button and closed puts the focus back on that card, not the next, however late the next frame is", async () => {
  const options = withUpdate({ layout: "row" });
  options.state.library = [...installed.library, ...Array.from({ length: 12 }, (_, i) => ({ id: `entry_app-${i + 1}`, slug: `app-${i + 1}`, addedAt: i + 1 }))];
  // Roomy, so the card's at its biggest, and the next card's buttons are nearer its menu button than its own middle is.
  const s2 = await openApp({ ...options, width: 1440, height: 1000, prepare: (api) => api.addApps(12) });
  try {
    const { page: p, app: a } = s2;
    await p.locator(".bottom-row .library-tile").nth(3).waitFor();
    await p.locator(".tile-update, .tile-icon-update").first().waitFor({ state: "attached" });
    await reach.install(a);
    const card = testPort(p);
    const button = card.locator(".card-menu .menu-button");
    const menu = p.locator(".card-menu-panel > .game-menu");
    const focused = () => p.evaluate(() => document.activeElement?.closest("article")?.dataset.slug);
    // The page's frames held back while `late`, as on a busy computer; then all drawn.
    await p.evaluate(() => {
      const draw = window.requestAnimationFrame.bind(window);
      let held = [];
      window.requestAnimationFrame = (run) => (window.__late ? -held.push(run) : draw(run));
      window.__frames = (late) => {
        window.__late = late;
        for (const run of held.splice(0)) draw(run);
      };
    });
    for (const [how, open] of [
      ["by a key", () => button.press("Enter")],
      ["by a click", async () => {
        // As the mouse moving does (spatial.ts), its buttons back after the keys: Playwright's moves say they went nowhere.
        await p.evaluate(() => document.documentElement.removeAttribute("data-navigating"));
        await card.hover({ position: { x: 40, y: 40 } });
        await button.click();
        await menu.waitFor();
        await p.keyboard.press("ArrowDown");
      }],
    ]) {
      await card.locator(".card-open").focus();
      await s2.until(async () => (await rowNow(p))[0] === "test-port");
      await open();
      await s2.until(async () => (await focusIs(a)) === "Play");
      // The mouse left on the next card, whose buttons show.
      const next = await p.locator('article[data-slug="app-1"]').boundingBox();
      await p.mouse.move(next.x + next.width - 12, next.y + 30, { steps: 3 });
      await p.evaluate(() => window.__frames(true));
      await p.keyboard.press("Escape");
      await menu.waitFor({ state: "detached" });
      // Past spatial.ts's wait (50 ms) before it puts a focus that's gone on what's nearest.
      await pause(200);
      assert.equal(await focused(), "test-port", `opened ${how}, before the next frame`);
      await p.evaluate(() => window.__frames(false));
      await pause(100);
      assert.equal(await focused(), "test-port", `opened ${how}`);
      assert.equal((await rowNow(p))[0], "test-port", `opened ${how}, the row's still at it`);
    }
    assert.deepEqual(s2.errors, []);
  } finally {
    await s2.close();
  }
});

for (const way of ["Down", "Right", "Left", "Up"]) {
  test(`in the Simple layout, with a card's menu opened by a click on its button, ${way} first goes into the menu, and the row stays`, async () => {
    const options = withUpdate({ layout: "row" });
    options.state.library = [...installed.library, ...Array.from({ length: 12 }, (_, i) => ({ id: `entry_app-${i + 1}`, slug: `app-${i + 1}`, addedAt: i + 1 }))];
    const s2 = await openApp({ ...options, prepare: (api) => api.addApps(12) });
    try {
      const { page: p, app: a } = s2;
      await p.locator(".bottom-row .library-tile").nth(3).waitFor();
      await p.locator(".tile-update, .tile-icon-update").first().waitFor({ state: "attached" });
      await reach.install(a);
      const card = testPort(p);
      const button = card.locator(".card-menu .menu-button");
      const menu = p.locator(".card-menu-panel > .game-menu");
      const keys = (k) => p.keyboard.press(`Arrow${k}`);
      const clicked = async () => {
        // As the mouse moving does (spatial.ts), its buttons back after the keys: Playwright's moves say they went nowhere.
        await p.evaluate(() => document.documentElement.removeAttribute("data-navigating"));
        await card.hover({ position: { x: 40, y: 40 } });
        await button.click();
        await menu.waitFor();
      };
      // The focus on the button, where Windows' webview leaves it after a click, and where WebKit does, on no button.
      for (const onButton of [true, false]) {
        for (const [by, press] of [["the keys", keys], ["a controller", (k) => reach.press(a, `DPad${k}`)]]) {
          const what = `${way} by ${by}, the focus ${onButton ? "" : "not "}on the button`;
          await clicked();
          if (onButton) await button.evaluate((el) => el.focus());
          const before = await rowNow(p);
          await press(way);
          assert.equal(await menu.count(), 1, `${what}: the menu is still open`);
          assert.equal(await focusIs(a), "Play", what);
          assert.deepEqual(await rowNow(p), before, `${what}: the row is as it was`);
          // From there, the menu's as ever.
          await press("Down");
          assert.equal(await focusIs(a), "Update to v1.0.0", what);
          await p.keyboard.press("Escape");
          await menu.waitFor({ state: "detached" });
          await s2.until(() => p.evaluate(() => document.activeElement?.closest("article")?.dataset.slug === "test-port"));
        }
      }
      // No tooltip of the card's over its menu, the mouse still on the card as the keys go through it.
      await clicked();
      await keys(way);
      await pause(700);
      assert.equal(await p.locator(".fluent-tooltip").evaluate((el) => el.style.visibility), "hidden", "no tooltip over the menu");
      assert.deepEqual(s2.errors, []);
    } finally {
      await s2.close();
    }
  });
}
