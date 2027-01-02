/**
 * An installed app's page with a controller: its sections and dialogs, and where the focus goes on it. (controller.js has what these share.)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { openApp } from "./app.js";
import { app, appPage, back, changed, everything, installed, open, page, s, section, useSharedApp, where } from "./controller.js";
import * as reach from "../reach.js";

useSharedApp();

test("Play finding no program in an app's folder lets the player choose it, and starts it", async () => {
  const own = await openApp({ state: installed });
  try {
    await own.page.evaluate(() => {
      const { invoke } = window.__TAURI_INTERNALS__;
      let failed = false;
      window.__TAURI_INTERNALS__.invoke = (cmd, args) => {
        if (cmd === "launch" && !failed) {
          failed = true;
          return Promise.reject("Couldn't find a program to start in this app's folder.");
        }
        if (cmd === "file_kinds") return Promise.resolve(["bat", "pak"]);
        if (cmd === "pick_executable") return Promise.resolve("bin/start.bat");
        return invoke(cmd, args);
      };
    });
    await own.page.locator('article[data-slug="test-port"]').first().hover();
    await own.page.locator('article[data-slug="test-port"] .card-open').first().click();
    await own.page.getByRole("button", { name: "Play", exact: true }).first().click();
    const choose = own.page.locator(".job-error").getByRole("button", { name: "Choose its executable…" });
    await choose.click();
    const started = () => own.app.execute(() => window.__calls.some((c) => c.cmd === "launch" && c.args.launch?.executable === "bin/start.bat"));
    await own.until(started);
    assert.equal(await own.page.locator(".job-error").count(), 0, "the error is gone");
  } finally {
    await own.close();
  }
});

test("an app's page and its dialogs", async () => {
  assert.equal(await appPage(), "page: Test Port");
  await everything("the app's page");
  // Media now sits cleanly in Overview's right rail.
  await page.locator(".media-rail-card").waitFor();
  // Its setup, Mods among it, inside Manage → Setup.
  await section("Manage");
  await everything("its Manage tab");
  await page.locator(".manage-accordion").getByRole("button", { name: "Setup" }).click();
  assert.equal(await open("button", { text: "Mods" }), "dialog: Mods for Test Port");
  await everything("Mods");
  assert.equal(await back(), "page: Test Port");
  await section("Overview");
  // Its name shows only under the pointer: its label has it.
  assert.equal(await open('.app-actions button[aria-label="Uninstall"]'), "dialog: Uninstall Test Port");
  assert.match(await reach.focused(app), /Cancel/, "Uninstall opens on Cancel");
  await everything("Uninstall");
  assert.equal(await back(), "page: Test Port");
  // The game's name, on the path at the top, lists the ways to play it; the first opens the game's page.
  await reach.pressOn(app, ".app-path-games .ways-chip", "South");
  assert.equal(await open(".ways-all-button"), "page: Test Port (original)");
  await everything("the game's page");
  assert.equal(await back(), "page: Test Port");
  assert.equal(await back(), "main");
});

test("Up goes through a long page to its top before the top bar", async () => {
  await appPage();
  await section("Reviews");
  await everything("its Reviews");
  // From the bottom, Up alone.
  for (let i = 0; i < 30; i++) await reach.press(app, "DPadDown");
  const ups = [];
  for (let i = 0; i < 40; i++) {
    await reach.press(app, "DPadUp");
    ups.push(await reach.focused(app));
    if (await app.execute(() => Boolean(document.activeElement?.closest(".topbar")))) break;
  }
  // The page's top line: the way back to the Library, and beside it the game's name.
  assert.ok(ups.some((u) => /^button "(LIBRARY|[0-9]+ ways to play)" in Test Port$/.test(u)), `up gets to the page's top line: ${ups.join(", ")}`);
  assert.ok(await app.execute(() => Boolean(document.activeElement?.closest(".topbar"))), "and then the top bar");
  await s.until(async () => (await app.execute(() => document.querySelector(".shell > main").scrollTop)) === 0);
  await section("Manage");
  await everything("its Manage");
});

test("a page opened with A has the focus in it, and a button that changes as it's pressed keeps it near", async () => {
  assert.equal(await appPage(), "page: Test Port");
  assert.equal(await reach.focused(app), 'button "LIBRARY" in Test Port');
  // The app's setup and updates live on its Manage tab.
  await page.locator('[aria-label="App sections"] button', { hasText: "Manage" }).click();
  await page.locator(".manage-accordion").getByRole("button", { name: "Updates" }).click();
  await open("button", { text: "Change version" });
  assert.doesNotMatch(await reach.focused(app), /^body/);
});

/** A on the page's More (⋯), then on its Report a problem…: the screen that leads to. */
const report = async () => {
  await reach.pressOn(app, "button.more-actions", "South");
  // The menu opens with the focus on its first item, which for an app installed here is Share your setup…, with this one below.
  await s.until(async () => /^button "Share your setup…"/.test(await reach.focused(app)));
  await reach.press(app, "DPadDown");
  await s.until(async () => /^button "Report a problem…"/.test(await reach.focused(app)));
  const from = await where();
  await reach.press(app, "South");
  return changed(from);
};
const onMore = async () => /^button "More"/.test(await reach.focused(app));

test("Report a problem, in the app's More menu: signing in opens its dialog, B closes it to the menu's button, and A sends one", async () => {
  assert.equal(await appPage(), "page: Test Port");
  // Nothing about corrections on the page until the player has sent one.
  assert.equal(await page.locator(".correction-prompt").count(), 0);
  // Signed out, it signs in first, and the dialog opens after.
  assert.equal(await report(), "dialog: Sign in");
  const dialog = page.locator('[role="dialog"]');
  await dialog.locator('form > button[type="button"]').last().click();
  await dialog.locator('input[autocomplete="username"]').fill("corrections");
  await dialog.locator('input[autocomplete="new-password"]').fill("a password for the test");
  await dialog.locator("button.primary").click();
  const form = page.locator(".correction-dialog .correction-form");
  await form.waitFor();
  // Over the whole window, not squeezed into the page's buttons it's opened from (issue 668: Chromium, WebView2).
  const box = await page.locator(".correction-dialog").boundingBox();
  assert.ok(box.height > 200, `the dialog is ${box.height}px tall`);
  // The focus in it, on its first control: the topic.
  await s.until(async () => /^select .* in Report a problem$/.test(await reach.focused(app)));
  await everything("the Report a problem dialog");
  // B closes the dialog, not the page, and the focus goes back to the menu's button.
  await form.locator("textarea").focus();
  assert.equal(await back(), "page: Test Port");
  assert.equal(await page.locator(".correction-dialog").count(), 0);
  await s.until(onMore);
  assert.equal(await report(), "dialog: Report a problem");
  await form.locator("select").selectOption("quiver");
  await page.getByText("To say how it ran, use Reviews.").waitFor();
  await form.locator("textarea").fill("It starts the level editor, not the game.");
  await form.getByRole("button", { name: "Send" }).click();
  await page.getByText("Thanks! A maintainer will take a look.").waitFor();
  const [sent] = s.api.corrections;
  assert.deepEqual(
    { user: sent.user, entryId: sent.entryId, topic: sent.topic, body: sent.body, source: sent.source, installed: sent.client.installed },
    { user: "corrections", entryId: "entry_test-port", topic: "quiver", body: "It starts the level editor, not the game.", source: "launcher", installed: "1.0.0" },
  );
  assert.ok(sent.client.version && sent.client.os, "with the launcher's version and system");
  // Done, which has the focus, closes it back to the menu's button; the Overview now says where the report stands.
  await s.until(async () => /Done/.test(await reach.focused(app)));
  await reach.press(app, "South");
  assert.equal(await page.locator(".correction-dialog").count(), 0);
  await s.until(onMore);
  await page.locator(".correction-prompt").getByText(/You reported a problem on/).waitFor();
});

test("a decided correction comes to the top bar's announcements, for a controller to read and dismiss", async () => {
  await page.locator(".account button").click();
  const dialog = page.locator('[role="dialog"]');
  await dialog.locator('form > button[type="button"]').last().click();
  await dialog.locator('input[autocomplete="username"]').fill("notices");
  await dialog.locator('input[autocomplete="new-password"]').fill("a password for the test");
  await dialog.locator("button.primary").click();
  await page.locator(".account-button").waitFor();
  // A maintainer decides one the player sent, with a reply.
  s.api.corrections.push({ id: "correction_notice", user: "notices", entryId: "entry_test-port", topic: "launch", body: "It launches the wrong file.", status: "open", createdAt: Date.now() - 86400_000 });
  s.api.resolveCorrection("correction_notice", "dismissed", "That file is the game; the other one is a level editor.");
  // In the banners over the library (one shows at a time: another may be ahead of it).
  const banner = page.locator(".banner.correction-notice");
  await banner.waitFor({ state: "attached" });
  assert.match(await banner.textContent(), /left its page as it is.*level editor/);
  assert.equal(await open(".announcements-button"), "dialog: Announcements");
  await everything("Announcements with a correction's news");
  await reach.pressOn(app, ".correction-notice .announcement-dismiss", "South");
  await s.until(() => !s.api.corrections.find((c) => c.id === "correction_notice").unseen);
  assert.equal(await page.locator(".correction-notice").count(), 0, "gone from the dialog and the banner");
});

test("an app linked to more than 3 games shows 3 inline and opens the rest from +N more", async () => {
  const games = [
    { id: "game_alpha", slug: "alpha", title: "Alpha Arcade" },
    { id: "game_beta", slug: "beta", title: "Beta Blast" },
    { id: "game_gamma", slug: "gamma", title: "Gamma Glide" },
    { id: "game_delta", slug: "delta", title: "Delta Drift" },
    { id: "game_tampered-port", slug: "tampered-port", title: "Tampered Port (original)" },
    { id: "game_zeta", slug: "zeta", title: "Zeta Zero" },
  ];
  const own = await openApp({
    width: 390,
    height: 800,
    state: installed,
    prepare: (api) => api.setEntry("test-port", { games }),
  });
  try {
    await own.page.locator('article[data-slug="test-port"] .card-open').first().click();
    await own.page.locator(".app-path-games .game-chip").first().waitFor();
    const inlineGames = own.page.locator(".app-path-games .game-chip[data-game]");
    assert.equal(await inlineGames.count(), 3, "shows at most 3 linked game chips inline");
    const more = own.page.locator(".app-path-games .game-chip-more");
    assert.equal(await more.count(), 1, "shows the +N more chip");
    assert.match(await more.textContent(), /\+3 more/);
    await more.click();
    const panel = own.page.locator(".linked-games-panel");
    await panel.waitFor();
    assert.match(await panel.textContent(), /6 linked games/i);
    assert.equal(await panel.locator("button[data-game]").count(), 6, "popover lists every linked game");
    await panel.locator('button[data-game="tampered-port"]').click();
    assert.equal(await panel.count(), 0, "picking a game closes the popover");
    await own.page.getByRole("heading", { name: "Tampered Port (original)" }).waitFor();
  } finally {
    await own.close();
  }
});

test("the app's header stays above its tabs, at every width, even where WebKit makes its grid taller than what's in it", async () => {
  const own = await openApp({
    state: installed,
    prepare: (api) => api.setEntry("test-port", { recommended: 1, reportIssues: 2, reportMinor: 1, reportBroken: 1, tags: ["widescreen", "controller support"] }),
  });
  try {
    await own.page.locator('article[data-slug="test-port"] .card-open').first().click();
    await own.page.locator(".feedback-box").waitFor();
    for (const width of [1720, 1280, 800, 420]) {
      await own.page.setViewportSize({ width, height: 860 });
      // macOS 14's WebKit lays the rows out in a taller grid than the one it then draws. The WebKit here doesn't, so
      // the second time the grid is made taller by hand, with the page under it left where it was.
      for (const taller of [0, 484]) {
        const at = await own.page.evaluate((taller) => {
          const header = document.querySelector(".app-hero");
          header.style.height = header.style.marginBottom = "";
          if (taller) {
            header.style.height = `${header.offsetHeight + taller}px`;
            header.style.marginBottom = `${-taller}px`;
          }
          return {
            header: Math.max(...[...header.children].map((part) => part.getBoundingClientRect().bottom)),
            tabs: document.querySelector('.app-page [role="tablist"]').getBoundingClientRect().top,
          };
        }, taller);
        assert.ok(at.header <= at.tabs, `at ${width}${taller ? ", taller" : ""}: the header ends at ${at.header}, the tabs start at ${at.tabs}`);
      }
    }
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("the media window's thumbnails keep their height, even where WebKit makes their grid taller than what's in it", async () => {
  const own = await openApp({ state: installed });
  try {
    await own.page.locator('article[data-slug="test-port"] .card-open').first().click();
    for (const width of [1720, 1280, 760]) {
      await own.page.setViewportSize({ width, height: 860 });
      await own.page.getByRole("button", { name: "Open full media gallery" }).click();
      const list = own.page.getByRole("listbox", { name: "Choose video" });
      await list.waitFor();
      // As with the header above: macOS 14's WebKit stretches the row by itself, the WebKit here only once the grid
      // is made taller by hand.
      for (const taller of [0, 500]) {
        const at = await list.evaluate((grid, taller) => {
          if (taller) grid.style.height = `${grid.offsetHeight + taller}px`;
          const tile = grid.querySelector("button");
          const height = (part) => part.getBoundingClientRect().height;
          // The picture and the lines under it, and the tile's two borders.
          return { tile: height(tile), content: [...tile.children].reduce((sum, part) => sum + height(part), 2) };
        }, taller);
        assert.ok(Math.abs(at.tile - at.content) <= 1, `at ${width}${taller ? ", taller" : ""}: a thumbnail is ${at.tile} tall, what's in it ${at.content}`);
      }
      await own.page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
      await list.waitFor({ state: "detached" });
    }
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("a broken hero banner image unmounts cleanly instead of showing a broken image icon", async () => {
  const own = await openApp({
    state: {
      library: installed.library,
      installs: { "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] } },
    },
  });
  try {
    await own.page.route("**/art/hero.png", (route) => route.fulfill({ status: 404 }));
    await own.page.route("**/art/test-port-header.png", (route) => route.fulfill({ status: 404 }));
    await own.page.locator('article[data-slug="test-port"] .card-open').first().click();
    await own.page.locator(".app-page").waitFor();
    await own.until(() => own.page.locator(".app-hero-art").count().then((n) => n === 0));
    assert.equal(await own.page.locator(".app-hero-art img").count(), 0);
  } finally {
    await own.close();
  }
});

test("Ways to play stands out beside the linked game chip and opens both the ports list and the game page", async () => {
  const own = await openApp({ state: installed });
  try {
    await own.page.locator('article[data-slug="test-port"] .card-open').first().click();
    const gameChip = own.page.locator('.app-path-games .game-chip[data-game="test-port"]');
    const waysPill = own.page.locator(".app-path-games .ways-chip");
    await gameChip.waitFor();
    await waysPill.waitFor();

    assert.equal((await gameChip.textContent()).trim(), "Test Port (original)");
    assert.match((await waysPill.textContent()).trim(), /^2 ways to play$/);
    assert.equal(await waysPill.locator('svg[aria-hidden="true"]').count(), 2, "pill renders layers and chevron icons");

    // Clicking the standout Ways to play pill opens the ranked ports popover and lets you switch to another port.
    await waysPill.click();
    const panel = own.page.locator(".ways-panel");
    await panel.waitFor();
    assert.match(await panel.textContent(), /Ways to play Test Port \(original\)/);
    assert.equal(await panel.locator(".way-row").count(), 2, "popover lists both ports for the game");
    await panel.locator('.way-row[data-slug="test-remake"] .port-open').click();
    // Level 1 targets the app page's <h1> title, avoiding a strict-mode collision if the README's "# Test Remake" (<h3 class="md-h1">) finishes loading first.
    await own.page.getByRole("heading", { level: 1, name: "Test Remake" }).waitFor();

    // Clicking the game chip opens the game page directly without going through the popover.
    await own.page.locator('section.app-page[aria-label="Test Remake"] .app-path-games .game-chip[data-game="test-port"]').click();
    await own.page.locator(".game-page").waitFor();
    await own.page.getByRole("heading", { level: 1, name: "Test Port (original)" }).waitFor();
  } finally {
    await own.close();
  }
});
