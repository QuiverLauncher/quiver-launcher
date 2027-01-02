/**
 * Every screen on Android phones (phone.js): nothing scrolls sideways or is
 * cut off at the screen's edge, no text is squeezed to a few letters a line,
 * and pinching doesn't zoom. Each screen's picture is saved in
 * phone-screenshots/, to look over (CI keeps them with the run).
 *
 * A phone as wide as most (Pixel 7, 412 px) in dark, and one of the narrowest
 * still common (Galaxy S8, 360 px) in light.
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { cutOff, openPhone, sideways, squeezed, zoomable } from "./phone.js";

const shots = join(import.meta.dirname, "phone-screenshots");

// Test Port installed and played, the other two in the library only, Browse listing them too, and a card for each game.
const state = {
  settings: { browseShowsLibrary: true, library: { byGame: true } },
  library: ["test-port", "test-remake", "tampered-port"].map((slug, i) => ({ id: `entry_${slug}`, slug, addedAt: Date.now() - i * 60_000 })),
  installs: { "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [], lastPlayed: Date.now() - 3600_000, playTime: 5400 } },
};

test("an app removed in Android's settings offers Get again once Quiver comes back into view", async () => {
  const s = await openPhone({ state: { library: state.library, installs: state.installs } });
  try {
    const { page } = s;
    const card = page.locator('article[data-slug="test-port"]').first();
    await card.waitFor();
    // These stay hidden here on a phone's screen: there or not is what counts.
    await card.locator(".tile-play").waitFor({ state: "attached" });
    assert.equal(await card.locator(".tile-get").count(), 0, "installed, while Android still has it");
    await page.evaluate(() => {
      const { invoke } = window.__TAURI_INTERNALS__;
      window.__TAURI_INTERNALS__.invoke = (cmd, args) => (cmd === "android_app_gone" ? Promise.resolve(args.folder === "test-port") : invoke(cmd, args));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await card.locator(".tile-get").waitFor({ state: "attached" });
  } finally {
    await s.close();
  }
});

test("an app removed in Android's settings while Quiver stayed in view offers Get again once Play finds it gone", async () => {
  const s = await openPhone({ state: { library: state.library, installs: state.installs } });
  try {
    const { page } = s;
    // A finger's first tap only lights a card (card-touch.ts); the second opens its page (with a mouse, View options' Clicking a card says what a click does: library-tile.tsx).
    const card = page.locator('article[data-slug="test-port"] .card-open').first();
    await card.tap();
    await card.tap();
    await page.locator(".detail-tabs").waitFor();
    const play = page.locator("main").getByRole("button", { name: "Play", exact: true }).first();
    await play.waitFor();
    // Android still had it a moment ago, so the check as Quiver came into view found nothing; Play finds it gone.
    await page.evaluate(() => {
      const { invoke } = window.__TAURI_INTERNALS__;
      window.__TAURI_INTERNALS__.invoke = (cmd, args) =>
        cmd === "launch" ? Promise.reject("This app isn't installed on this device any more. Get it again to play it.") : cmd === "android_app_gone" ? Promise.resolve(args.folder === "test-port") : invoke(cmd, args);
    });
    await play.click();
    const error = page.locator(".job-error", { hasText: "isn't installed on this device any more" }).first();
    await error.waitFor();
    await error.getByRole("button", { name: "Dismiss" }).click();
    await page.locator("main").getByRole("button", { name: "Install", exact: true }).first().waitFor();
    assert.equal(await page.locator("main").getByRole("button", { name: "Play", exact: true }).count(), 0, "Play, for an app that's gone");
  } finally {
    await s.close();
  }
});

test("narrow portrait keeps banner Play, Update and Catalog on one row and shortens clipped search placeholders", async () => {
  const outdated = {
    library: state.library,
    installs: {
      "entry_test-port": { version: "0.9.0", folder: "test-port", executables: [], lastPlayed: Date.now() - 3600_000, playTime: 5400 },
    },
  };
  const s = await openPhone({
    device: "Galaxy S8",
    theme: "dark",
    state: outdated,
    prepare: (api) =>
      api.setReleases("test-port", [
        {
          id: "release_test-port_1.0.0",
          version: "1.0.0",
          releasedAt: Date.UTC(2026, 1, 1),
          prerelease: false,
          assets: [
            {
              id: "asset_test-port_android",
              url: `${api.api}/files/test-port-android.apk`,
              filename: "test-port-android.apk",
              os: "android",
              architecture: "arm64",
              format: "apk",
              size: 1024,
              checksum: "sha256:" + "a".repeat(64),
            },
          ],
        },
      ]),
  });
  try {
    const { page } = s;
    await page.locator(".continue-play").waitFor();
    await page.locator(".continue-update").waitFor();
    await page.locator(".continue-page").waitFor();
    const boxes = await page.evaluate(() => {
      const rect = (sel) => {
        const r = document.querySelector(sel)?.getBoundingClientRect();
        return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), right: Math.round(r.right) } : null;
      };
      return {
        play: rect(".continue-play"),
        update: rect(".continue-update"),
        catalog: rect(".continue-page"),
        bannerRight: Math.round(document.querySelector(".continue")?.getBoundingClientRect().right ?? 0),
        libPlaceholder: document.querySelector(".library-search input")?.getAttribute("placeholder"),
      };
    });
    assert.ok(boxes.play && boxes.update && boxes.catalog, "all three banner buttons are present");
    assert.ok(Math.abs(boxes.play.top - boxes.update.top) <= 2, `Update wrapped onto another row: ${JSON.stringify(boxes)}`);
    assert.ok(Math.abs(boxes.play.top - boxes.catalog.top) <= 2, `Catalog wrapped onto another row: ${JSON.stringify(boxes)}`);
    assert.ok(boxes.catalog.right <= boxes.bannerRight + 1, `Catalog overflowed banner: ${JSON.stringify(boxes)}`);
    assert.equal(boxes.libPlaceholder, "Search…", "clipped library search placeholder shortens to Search…");
    assert.deepEqual(await sideways(page), { by: 0, elements: [] }, "narrow library scrolls sideways");
    // Discover's longer placeholder isn't cut short either, whichever of the two the phone's font has room for.
    await page.locator(".topbar nav button", { hasText: "Discover" }).click();
    await page.locator(".browse-search input").waitFor();
    await page.waitForFunction(() => {
      const input = document.querySelector(".browse-search input");
      const text = document.createElement("canvas").getContext("2d");
      text.font = getComputedStyle(input).font;
      return input.clientWidth > 0 && text.measureText(input.placeholder).width <= input.clientWidth;
    });
  } finally {
    await s.close();
  }
});

test("card menu dots keep high contrast on touch and Change artwork grid stays visible on narrow phones", async () => {
  const s = await openPhone({ device: "Galaxy S8", theme: "dark", state: { library: state.library, installs: state.installs } });
  try {
    const { page } = s;
    const card = page.locator('article[data-slug="test-port"]').first();
    await card.waitFor();
    await card.locator(".card-open").tap();
    const menuBtn = card.locator(".tile-icons .menu-button");
    await menuBtn.waitFor({ state: "visible" });
    const style = await menuBtn.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { color: cs.color, bg: cs.backgroundColor, radius: cs.borderRadius };
    });
    // Light frosted buttons use crisp dark #15171c ink; dark frosted buttons use #fff — never low-contrast muted grey.
    assert.ok(
      style.color === "rgb(21, 23, 28)" || style.color === "rgb(255, 255, 255)",
      `Expected high-contrast card menu icon color, got ${JSON.stringify(style)}`,
    );

    // Mock LaunchBox search + artwork so the customize artwork grid renders thumbnails on narrow portrait phone.
    await page.evaluate(() => {
      const { invoke } = window.__TAURI_INTERNALS__;
      const svg = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#38bdf8"/></svg>');
      window.__TAURI_INTERNALS__.invoke = (cmd, args) => {
        if (cmd === "launchbox_search") return Promise.resolve([{ id: "1", name: "Test Port", subtitle: "N64" }]);
        if (cmd === "launchbox_artwork")
          return Promise.resolve([
            { id: "a1", url: svg, thumb: svg, category: "Box - Front", width: 600, height: 900 },
            { id: "a2", url: svg, thumb: svg, category: "Box - Front", width: 600, height: 900 },
            { id: "a3", url: svg, thumb: svg, category: "Box - Front", width: 600, height: 900 },
          ]);
        return invoke(cmd, args);
      };
    });
    // Tapping the 3-dots button opens the card's menu; then open the app's page via Continue Playing to test Change artwork.
    await menuBtn.tap();
    await page.locator(".card-menu-panel").waitFor({ state: "visible" });
    await page.keyboard.press("Escape");
    await page.locator(".continue-page").click();
    await page.locator(".detail-tabs").waitFor();
    await page.getByRole("tab", { name: "Manage" }).click();
    await page.getByRole("button", { name: "Change name or artwork" }).click();
    const dlg = page.getByRole("dialog");
    await dlg.waitFor();
    const firstThumb = dlg.locator('section[data-slot] img[alt="Box - Front"]').first();
    await firstThumb.waitFor({ state: "attached" });
    await firstThumb.scrollIntoViewIfNeeded();
    await firstThumb.waitFor({ state: "visible" });
    const box = await firstThumb.boundingBox();
    assert.ok(box && box.width > 40 && box.height > 60, `LaunchBox thumbnail collapsed on phone: ${JSON.stringify(box)}`);
  } finally {
    await s.close();
  }
});

test("Android hides desktop-only settings/add-app options and shows Grid Spacing in Library look", async () => {
  const s = await openPhone({ device: "Pixel 7", theme: "dark", state });
  try {
    const { page } = s;
    await page.locator("article").first().waitFor();
    // Library look on portrait phone shows Layout -> Spacing for Grid view.
    await page.getByRole("button", { name: /^Library look/ }).first().click();
    await page.locator(".view-options").waitFor();
    await page.locator(".view-options button", { hasText: /^Layout$/ }).click();
    await page.locator(".view-options", { hasText: "Spacing" }).waitFor();
    await page.keyboard.press("Escape");

    // Add an app on Android opens straight to Git repository (no desktop local executable/folder options).
    await page.getByRole("button", { name: "Add an app" }).first().click();
    const dlg = page.getByRole("dialog");
    await dlg.waitFor();
    assert.match(await dlg.textContent(), /From a git repository/);
    assert.doesNotMatch(await dlg.textContent(), /A folder you fill yourself|Other ways to add/);
    await page.keyboard.press("Escape");

    // Settings omits desktop-only sections & options on Android.
    await page.getByRole("button", { name: "Settings" }).first().click();
    const checkSection = async (name, forbidden) => {
      await page.locator(".settings-nav").getByRole("button", { name, exact: true }).click();
      const text = await page.locator("main").innerText();
      for (const re of forbidden) assert.doesNotMatch(text, re, `Settings > ${name} should omit ${re} on Android`);
      await page.locator(".page-layer:not([hidden]) .back-link").click();
      await page.locator(".settings-nav").waitFor();
    };
    await checkSection("General", [/Allow 3-column layout/]);
    await checkSection("UI", [/In Steam's Game Mode/, /\bWindow\b.*\bFull screen\b/s]);
    await checkSection("Apps", [/App install folders/]);
    await checkSection("Navigation", [/Close games with buttons/]);
    await checkSection("Quiver App", [/Coming from Quiver Launcher 3\?/]);
  } finally {
    await s.close();
  }
});

test("the top bar and page keep clear of Android's system bars when the webview reports no safe area (issue 861)", async () => {
  // A Pixel 7 (2.625 device pixels a CSS pixel): a 24 dp status bar and a 48 dp navigation bar, as MainActivity reads them
  // from Android. This Chromium, like System WebView 109, reports env(safe-area-inset-*) as 0.
  const s = await openPhone({ device: "Pixel 7", theme: "dark", state, safeArea: { top: 63, right: 0, bottom: 126, left: 0 } });
  try {
    const { page } = s;
    const measure = () =>
      page.evaluate(() => {
        const bar = document.querySelector(".topbar");
        const tops = [...bar.children].filter((el) => el.getBoundingClientRect().height > 0).map((el) => el.getBoundingClientRect().top);
        const shell = getComputedStyle(document.querySelector(".shell"));
        return { content: Math.min(...tops), bottom: parseFloat(shell.paddingBottom), left: parseFloat(shell.paddingLeft), right: parseFloat(shell.paddingRight) };
      });
    let at = await measure();
    assert.ok(at.content >= 24, `the top bar's logo and buttons start below the 24 px status bar (at ${at.content}px)`);
    assert.ok(at.bottom >= 48 - 0.5, `the page keeps clear of the 48 px navigation bar (padding ${at.bottom}px)`);

    // Turned to landscape, the navigation bar moves to the side: MainActivity sends the new insets.
    await page.evaluate(() => {
      window.quiverSafeArea = { get: () => JSON.stringify({ top: 63, right: 126, bottom: 0, left: 0 }) };
      window.dispatchEvent(new Event("quiver-safe-area"));
    });
    at = await measure();
    assert.ok(Math.abs(at.right - 48) < 0.5, `the page keeps clear of the navigation bar at the side (padding ${at.right}px)`);
    assert.ok(at.bottom < 1, `and no longer of one at the bottom (padding ${at.bottom}px)`);

    // A newer webview that reports the insets itself still counts, where Android's bridge says less.
    await page.evaluate(() => {
      window.quiverSafeArea = { get: () => JSON.stringify({ top: 0, right: 0, bottom: 0, left: 0 }) };
      window.dispatchEvent(new Event("quiver-safe-area"));
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 30, topMax: 30 } });
    await page.waitForFunction(() => {
      const bar = document.querySelector(".topbar");
      return Math.min(...[...bar.children].filter((el) => el.getBoundingClientRect().height > 0).map((el) => el.getBoundingClientRect().top)) >= 30;
    });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("TV mode on Android locks landscape, shows touch Menu/Exit controls, and backs out cleanly", async () => {
  const s = await openPhone({ device: "Pixel 7", theme: "dark", state });
  try {
    const { page } = s;
    await page.locator('button[aria-label="TV mode"]').click();
    await page.locator(".tv-root").waitFor();
    const entered = await page.evaluate(() => ({
      locked: window.__calls.some((c) => c.cmd === "set_orientation" && c.args.landscape === true),
      keyGlyphs: document.querySelectorAll(".tv-topbar .tv-glyph-button, .tv-hints .tv-glyph").length,
      hasMenu: Boolean(document.querySelector(".tv-touch-menu")),
      hasExit: Boolean(document.querySelector(".tv-touch-exit")),
    }));
    assert.equal(entered.locked, true, "requests landscape orientation on Android");
    assert.equal(entered.keyGlyphs, 0, "hides desktop keyboard keycaps on touch Android");
    assert.equal(entered.hasMenu, true, "shows touch Menu button in top bar");
    assert.equal(entered.hasExit, true, "shows touch Exit button in top bar");
    // Opening Menu puts Exit TV mode right at the top and hides desktop-only Screen / Close combo rows.
    await page.locator(".tv-touch-menu").click();
    await page.locator(".tv-settings").waitFor();
    const rows = await page.locator(".tv-settings-list li .tv-settings-label").allTextContents();
    assert.match(rows[0], /^Exit TV mode/);
    assert.ok(!rows.some((r) => /^Screen/.test(r)), "omits desktop monitor picker on Android");
    assert.ok(!rows.some((r) => /Close a game from the controller/.test(r)), "omits desktop close combo on Android");
    // Android Back closes Settings first, then exits TV mode from top-level Home.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("quiver-android-back", { cancelable: true })));
    await page.waitForFunction(() => !document.querySelector(".tv-settings"));
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("quiver-android-back", { cancelable: true })));
    await page.waitForFunction(() => !document.querySelector(".tv-root"));
    const unlocked = await page.evaluate(() => window.__calls.some((c) => c.cmd === "set_orientation" && c.args.landscape === false));
    assert.equal(unlocked, true, "restores auto-rotation on exit");
    // Re-entering and tapping the top-bar Exit button leaves TV mode in one tap.
    await page.locator('button[aria-label="TV mode"]').click();
    await page.locator(".tv-touch-exit").click();
    await page.waitForFunction(() => !document.querySelector(".tv-root"));
  } finally {
    await s.close();
  }
});

test("Browse's filters open in a sheet over the results, at 360, 390 and 412 px, and close with the phone's back button without leaving Browse", async () => {
  const s = await openPhone({
    state: { library: [] },
    safeArea: { top: 63, right: 0, bottom: 126, left: 0 },
    prepare: (api) => {
      api.addApps(50, () => ({ consoles: ["n64"], tags: ["recreation"], games: [] }));
      api.addApps(1, () => ({ consoles: ["n64"], tags: ["recomp"], games: [] }));
      api.addApps(1, () => ({ consoles: ["n64"], tags: ["recomp"], games: [], aiLevel: "generated", features: ["vr-only"], stars: 5, gpuApis: ["vulkan"], localPlayersMax: 4, mpModes: ["local", "coop"] }));
    },
  });
  try {
    const { page } = s;
    await page.locator(".topbar").getByRole("button", { name: /^Discover/ }).tap();
    await page.locator("main article[data-slug]").first().waitFor();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    const opener = page.getByRole("button", { name: /^Filters/ });
    const scrolled = () => page.evaluate(() => document.querySelector(".shell > main").scrollTop);
    const shown = () => page.locator("main article[data-slug]").evaluateAll((all) => all.map((a) => a.dataset.slug).join());
    const until = async (read, want) => {
      for (let i = 0; i < 50 && (await read()) !== want; i++) await page.waitForTimeout(100);
      assert.equal(await read(), want);
    };
    const fits = async (what) => {
      assert.deepEqual(await sideways(page), { by: 0, elements: [] }, `${what} scrolls sideways`);
      assert.deepEqual(await cutOff(page), [], `${what} has text cut off`);
    };
    await page.getByRole("group", { name: "Category" }).getByRole("button", { name: "Games" }).tap();
    await page.getByRole("group", { name: "Kind of game" }).getByRole("button", { name: "Recomps" }).tap();
    await until(shown, "app-51,app-52");
    for (const width of [360, 390, 412]) {
      await page.setViewportSize({ width, height: 780 });
      await page.waitForTimeout(200);
      await fits(`${width} px`);
      const labels = () => page.locator(".category-tabs button").evaluateAll((all) => all.map((b) => [b.textContent, b.scrollWidth <= b.clientWidth, b.getBoundingClientRect().right <= window.innerWidth]));
      assert.ok((await labels()).every(([, whole, inside]) => whole && inside), JSON.stringify(await labels()));
      // As long as they get in other languages.
      const was = await page.locator(".category-tabs button").evaluateAll((all) => all.map((b, i) => ((text) => ((b.firstChild.data = ["Wszystkie", "Videospiele", "\u0395\u03be\u03bf\u03bc\u03bf\u03b9\u03c9\u03c4\u03ad\u03c2", "Werkzeuge"][i]), text))(b.textContent)));
      assert.ok((await labels()).every(([, whole]) => whole), JSON.stringify(await labels()));
      assert.equal((await sideways(page)).by, 0, "long tab names scroll the page sideways");
      await page.locator(".category-tabs button").evaluateAll((all, was) => all.forEach((b, i) => (b.firstChild.data = was[i])), was);
      const bar = await page.locator(".browse-sticky").boundingBox();
      assert.ok(bar.height <= 190, `the bar held at the top is ${bar.height} px tall`);

      await opener.tap();
      await sheet.waitFor();
      await page.waitForTimeout(200);
      await fits(`the sheet at ${width} px`);
      const box = await sheet.boundingBox();
      assert.ok(box.x === 0 && box.width === width && Math.abs(box.y + box.height - 780) < 1 && box.y > 60, JSON.stringify(box));
      const small = await sheet.locator("button").evaluateAll((all) => all.filter((b) => ((r) => r.width < 44 || r.height < 44)(b.getBoundingClientRect())).map((b) => b.textContent));
      assert.deepEqual(small, [], "too small for a finger");
      await sheet.getByRole("button", { name: "Show results" }).tap();
      await sheet.waitFor({ state: "detached" });
    }
    // Over the page, which stays where it was; its footer clear of Android's own bar, whatever is scrolled inside it.
    await page.getByRole("button", { name: "Remove filter Recomps" }).tap();
    await until(async () => (await page.locator("main article[data-slug]").count()) > 20, true);
    await page.evaluate(() => document.querySelector(".shell > main").scrollTo(0, 600));
    const at = await scrolled();
    assert.ok(at > 300);
    await opener.tap();
    assert.equal(await scrolled(), at);
    await sheet.getByRole("button", { name: "Hide any AI use" }).scrollIntoViewIfNeeded();
    const results = await sheet.getByRole("button", { name: "Show results" }).boundingBox();
    // 126 of its pixels, at 2.625 to one here.
    assert.ok(results.y + results.height <= 780 - 48, JSON.stringify(results));
    assert.equal(await scrolled(), at);
    // Tab stays inside it.
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press("Tab");
      assert.ok(await page.evaluate(() => Boolean(document.activeElement?.closest(".filter-sheet"))), `Tab ${i} left the sheet`);
    }
    // The phone's back button closes it, and only it, with the focus back on its button.
    await page.goBack();
    await sheet.waitFor({ state: "detached" });
    assert.equal(await page.locator(".browse-sticky").count(), 1);
    assert.match(await page.evaluate(() => document.activeElement.textContent), /^Filters/);
    // A tap outside, and Escape.
    await opener.tap();
    await sheet.waitFor();
    await page.touchscreen.tap(200, 30);
    await sheet.waitFor({ state: "detached" });
    await opener.tap();
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    // A filter picked in it is counted on its button, and Clear all goes back to All with none.
    await page.getByRole("group", { name: "Kind of game" }).getByRole("button", { name: "Recomps" }).tap();
    await opener.tap();
    await sheet.getByRole("button", { name: "Show apps in your library" }).tap();
    await sheet.getByRole("button", { name: "Hide any AI use" }).tap();
    await until(shown, "app-51");
    await sheet.getByRole("button", { name: "Show results" }).tap();
    await page.getByLabel("Sort", { exact: true }).selectOption("stars");
    await opener.tap();
    await sheet.getByRole("button", { name: "Hide any AI use" }).tap();
    await until(shown, "app-52,app-51");
    await sheet.getByRole("group", { name: "VR / XR" }).getByRole("button", { name: "Hide VR only" }).tap();
    await until(shown, "app-51");
    assert.equal(await opener.textContent(), "Filters (2)");
    await sheet.getByRole("group", { name: "VR / XR" }).getByRole("button", { name: "Hide VR only" }).tap();
    await sheet.getByRole("group", { name: "Graphics" }).getByRole("button", { name: "Vulkan" }).tap();
    await until(shown, "app-52");
    await sheet.getByRole("group", { name: "Same device" }).getByRole("button", { name: "4+" }).tap();
    await sheet.getByRole("group", { name: "Modes" }).getByRole("button", { name: "Co-op" }).tap();
    await until(() => opener.textContent(), "Filters (4)");
    for (const width of [360, 390, 412]) {
      await page.setViewportSize({ width, height: 780 });
      await page.waitForTimeout(200);
      await fits(`Players picked at ${width} px`);
      const small = await sheet.locator("button").evaluateAll((all) => all.filter((b) => ((r) => r.width < 44 || r.height < 44)(b.getBoundingClientRect())).map((b) => b.textContent));
      assert.deepEqual(small, [], "too small for a finger");
    }
    await until(shown, "app-52");
    await sheet.getByRole("button", { name: "Clear all" }).tap();
    await sheet.getByRole("button", { name: "Show results" }).tap();
    assert.equal(await opener.textContent(), "Filters");
    await page.getByRole("button", { name: "Remove filter Most starred" }).tap();
    await page.locator(".discover").waitFor();
    assert.equal(await page.getByRole("button", { name: "All", exact: true, pressed: true }).count(), 1);
    assert.equal(await page.getByRole("group", { name: "Active filters" }).count(), 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Sort works while searching at 360, 390 and 412 px, finds the top app from past the first page, and a cleared search puts Browse's own order back", async () => {
  const s = await openPhone({
    state: { library: [] },
    prepare: (api) =>
      api.addApps(50, (i) => ({ consoles: ["n64"], name: `Banjo ${i + 1}`, projectName: `Banjo ${i + 1}`, games: [{ id: `game_b${i}`, slug: `b${i}`, title: `Banjo ${i + 1}` }], relevance: 100 - i, stars: i === 49 ? 900 : 1, recommended: i === 48 ? 900 : 1 })),
  });
  try {
    const { page } = s;
    await page.locator(".topbar").getByRole("button", { name: /^Discover/ }).tap();
    await page.locator("main article[data-slug]").first().waitFor();
    const sort = page.getByLabel("Sort", { exact: true });
    const firstIs = async (slug) => {
      const first = () => page.locator("main article[data-slug]").first().getAttribute("data-slug", { timeout: 1000 }).catch(() => null);
      for (let i = 0; i < 50 && (await first()) !== slug; i++) await page.waitForTimeout(100);
      assert.equal(await first(), slug);
    };
    await sort.selectOption("updated");
    await page.getByRole("button", { name: "Remove filter Recently updated" }).waitFor();
    await page.getByLabel("Search the catalog").fill("banjo");
    await firstIs("app-1");
    assert.deepEqual([await sort.inputValue(), await sort.isEnabled()], ["relevance", true]);
    await sort.selectOption("stars");
    await firstIs("app-50");
    const search = s.api.apiRequests().filter((r) => r.startsWith("/api/v1/apps?") && r.includes("search=banjo"));
    assert.deepEqual(search.map((r) => ["sort", "cursor"].map((name) => new URL(r, "http://x").searchParams.get(name))), [[null, null], ["stars", null]]);
    for (const order of ["relevance", "stars"])
      for (const width of [360, 390, 412]) {
        await sort.selectOption(order);
        await page.setViewportSize({ width, height: 780 });
        await page.waitForTimeout(300);
        const box = await sort.boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= width && box.height >= 42, `${order} at ${width} px: ${JSON.stringify(box)}`);
        assert.deepEqual(await sideways(page), { by: 0, elements: [] }, `${order} at ${width} px scrolls sideways`);
        assert.deepEqual(await cutOff(page), [], `${order} at ${width} px has text cut off`);
      }
    await page.getByRole("button", { name: "Clear search" }).tap();
    await page.getByRole("button", { name: "Remove filter Recently updated" }).waitFor();
    assert.equal(await sort.inputValue(), "updated");
    assert.ok(!s.api.apiRequests().some((r) => r.includes("sort=relevance")));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

for (const [device, theme] of [
  ["Pixel 7", "dark"],
  ["Galaxy S8", "light"],
]) {
  describe(`${device}, ${theme}`, () => {
    let s, page;
    const folder = join(shots, `${device.replaceAll(" ", "-").toLowerCase()}-${theme}`);
    before(async () => {
      mkdirSync(folder, { recursive: true });
      // Tampered Port has no Android release, so the library leaves it out.
      s = await openPhone({ device, theme, state, computerOnly: ["tampered-port"] });
      page = s.page;
    });
    after(() => s?.close());

    /** Saves the screen as `name`, and checks it fits the phone. */
    const check = async (name) => {
      // Artwork and lists come in after the screen does.
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(400);
      // The page scrolls in its own area under the top bar: for the picture, it runs its whole length instead.
      const whole = (on) =>
        page.evaluate((on) => {
          const shell = document.querySelector(".shell");
          shell?.style.setProperty("position", on ? "static" : "");
          shell?.querySelector(":scope > main")?.style.setProperty("overflow", on ? "visible" : "");
        }, on);
      await whole(true);
      await page.screenshot({ path: join(folder, `${name}.png`), fullPage: true });
      await whole(false);
      // The whole page's picture leaves the phone's screen emulated as a mouse's (a fine pointer that hovers), on which a
      // library card leaves its clicks to its buttons (app.css): the phone's touch, back on.
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
      await cdp.detach();
      assert.deepEqual(await sideways(page), { by: 0, elements: [] }, `${name} scrolls sideways`);
      assert.deepEqual(await cutOff(page), [], `${name} has text cut off at the edge`);
      assert.deepEqual(await squeezed(page), [], `${name} has text squeezed to a few letters a line`);
    };
    const tap = (name) => page.getByRole("button", { name }).first().click();
    const tab = async (name) => {
      await page.locator(".topbar nav button", { hasText: name }).click();
      await page.locator("main > div:not(.page-layer, .library-leaving):not([hidden])").waitFor();
    };

    test("pinching doesn't zoom", async () => assert.equal(await zoomable(page), false));

    test("Library", async () => {
      await page.locator("article").first().waitFor();
      await check("01-library");
      await tap(/^Library look/);
      await check("02-library-view");
      await page.keyboard.press("Escape");
      await page.locator(".library-bar .search").getByRole("button", { name: "Filters" }).click();
      await check("03-library-filters");
    });

    test("the library leaves out apps with no Android release, and says so", async () => {
      await page.keyboard.press("Escape");
      // A card for each game (Test Remake shares Test Port's), by the game's slug; an app of no game's by its own.
      const slugs = () => page.locator(".library-grid article").evaluateAll((cards) => cards.map((c) => c.dataset.game ?? c.dataset.slug).sort());
      assert.deepEqual(await slugs(), ["test-port"]);
      const menu = page.locator(".library-tools .platform-filter");
      assert.equal(await menu.getAttribute("aria-label"), "Platforms: 1 app hidden");
      assert.match((await menu.getAttribute("class")) ?? "", /\bon\b/);
      await menu.click();
      // Android is ticked, and stays: it's the only one.
      const panel = page.locator(".platform-panel");
      assert.equal(await panel.getByLabel("Android").isChecked(), true);
      assert.equal(await panel.getByLabel("Android").isDisabled(), true);
      assert.equal(await panel.getByLabel("Windows").isChecked(), false);
      await check("03b-library-platforms");
      await page.keyboard.press("Escape");
      // For now, then hidden again.
      await page.locator(".platform-note").getByRole("button", { name: "Show them" }).click();
      assert.deepEqual(await slugs(), ["tampered-port", "test-port"]);
      await page.locator(".platform-note").getByRole("button", { name: "Hide them" }).click();
      assert.deepEqual(await slugs(), ["test-port"]);
    });

    test("a game's card lists its ports", async () => {
      // The first tap only lights it (card-touch.ts).
      await page.locator('.library-grid article[data-game="test-port"] .card-open').tap();
      await page.locator('.library-grid article[data-game="test-port"] .card-open').tap();
      await page.locator(".port-panel").waitFor();
      await page.waitForTimeout(400);
      // The screen as it is: a whole page's picture changes the window's size, which closes the list.
      await page.screenshot({ path: join(folder, "03c-library-game-ports.png") });
      assert.ok(await page.locator(".port-panel").isVisible(), "the list stays open");
      assert.deepEqual(await sideways(page), { by: 0, elements: [] }, "the list scrolls sideways");
      assert.deepEqual(await cutOff(page), [], "the list has text cut off at the edge");
      assert.deepEqual(await squeezed(page), [], "the list has text squeezed to a few letters a line");
      await page.keyboard.press("Escape");
    });

    test("Browse", async () => {
      await tab("Discover");
      await page.locator("article").first().waitFor();
      await check("04-browse");
      await tap(/^Filters/);
      await page.getByRole("dialog", { name: "Filters" }).waitFor();
      await check("05-browse-filters");
      await page.keyboard.press("Escape");
    });

    test("An app's page", async () => {
      await tab("Library");
      // From its game's card, its line in the list.
      await page.locator('.library-grid article[data-game="test-port"] .card-open').tap();
      await page.locator('.library-grid article[data-game="test-port"] .card-open').tap();
      await page.locator(".port-panel .port-open", { hasText: "Test Port" }).click();
      await page.locator(".detail-tabs").waitFor();
      await check("06-app");
      for (const [i, name] of ["Manage", "Reviews"].entries()) {
        await page.getByRole("tab", { name }).click();
        await check(`0${7 + i}-app-${name.toLowerCase().replace(" ", "-")}`);
      }
    });

    test("Downloads", async () => {
      await tap(/^Downloads/);
      await check("09-downloads");
    });

    test("Settings, and each of its sections", async () => {
      await tap("Settings");
      await check("10-settings");
      const sections = await page.locator(".settings-nav button").allTextContents();
      for (const [i, section] of sections.entries()) {
        await page.locator(".settings-nav").getByRole("button", { name: section, exact: true }).click();
        await check(`${11 + i}-settings-${section.toLowerCase().replaceAll(" ", "-")}`);
        await page.locator(".page-layer:not([hidden]) .back-link").click();
        await page.locator(".settings-nav").waitFor();
      }
    });

    test("Announcements, Add an app and Sign in", async () => {
      await tab("Discover");
      await check("20-announcement");
      // Add an app is the library's; Browse's button is the catalog's submission form.
      for (const [i, [button, name, from]] of [
        ["All announcements", "announcements"],
        [/Add an app/, "add-an-app", "Library"],
        [/^Sign in/, "sign-in"],
      ].entries()) {
        if (from) await tab(from);
        await tap(button);
        await page.getByRole("dialog").waitFor();
        await check(`${21 + i}-${name}`);
        await page.keyboard.press("Escape");
        await page.getByRole("dialog").waitFor({ state: "detached" });
      }
    });

    test("a link opens in the phone's browser, wherever it is", async () => {
      // The site never loads in the launcher's window, should a link get through.
      await page.route("https://quiverlauncher.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<h1>The website</h1>" }));
      const at = page.url();
      await page.locator(".announcement-banner a").tap();
      // In a dialog too, which stops clicks reaching the page.
      await tap("All announcements");
      await page.locator(".announcement-list a").first().tap();
      assert.deepEqual(await s.opened(), ["https://quiverlauncher.com/", "https://quiverlauncher.com/"]);
      assert.equal(page.url(), at);
      await page.keyboard.press("Escape");
    });

    test("no errors in the page", () => assert.deepEqual(s.errors, []));
  });
}
