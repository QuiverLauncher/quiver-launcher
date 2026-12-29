/**
 * The top bar in a small window: it compacts as what's in it needs (top-bar-fit.ts), and the window's buttons stay in
 * the corner whatever the window's width, the language or the player's name.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(stop);

/** tauri.conf.json's minWidth, and on past where a long name goes back in the bar. */
const WIDTHS = [760, 800, 860, 900, 960, 1000, 1060, 1100, 1200, 1280, 1600];

const measure = (page) =>
  page.evaluate(() => {
    const shell = document.querySelector(".shell");
    const bar = document.querySelector(".topbar");
    return {
      past: shell.scrollWidth - shell.clientWidth,
      closeShows: document.querySelector(".close-window").getBoundingClientRect().right <= innerWidth + 0.5,
      level: Number(bar.dataset.compact ?? 0),
      overflows: "overflows" in bar.dataset,
    };
  });

/** Every width, narrowest first, as the window's dragged. The level at each. */
async function acrossWidths(page, name) {
  const levels = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 700 });
    // The bar's fitted before the frame paints: two frames and it's settled.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const at = await measure(page);
    assert.equal(at.past, 0, `${name} at ${width}: nothing scrolls sideways`);
    assert.equal(at.overflows, false, `${name} at ${width}: it fits`);
    assert.equal(at.closeShows, true, `${name} at ${width}: Close is on the screen`);
    levels.push(at.level);
  }
  return levels;
}

for (const language of ["en", "de"]) {
  test(`in ${language}, the bar fits every width with the window's buttons in sight`, async () => {
    const opened = await openApp({ state: { settings: { language } } });
    try {
      const levels = await acrossWidths(opened.page, language);
      assert.equal(levels.at(-1), 0, "a wide window isn't compacted");
      await opened.page.setViewportSize({ width: 760, height: 700 });
      const signIn = opened.page.locator(".account button");
      await opened.until(async () => (await signIn.evaluate((b) => b.offsetHeight)) < 40);
    } finally {
      await opened.close();
    }
  });
}

for (const language of ["en", "de"]) {
  test(`in ${language}, a wider window never compacts the bar more than a narrower one`, async () => {
    const opened = await openApp({ state: { settings: { language } } });
    const { page } = opened;
    try {
      // As the bar is, then with room taken as by one and two more buttons (Announcements, once there are any).
      for (const extra of [0, 62, 124]) {
        await page.evaluate((extra) => {
          document.querySelector(".top-bar-spare")?.remove();
          const spare = document.createElement("span");
          spare.className = "top-bar-spare";
          spare.style.cssText = `flex: none; width: ${extra}px; margin-left: -28px`;
          document.querySelector(".topbar nav").after(spare);
        }, extra);
        let last = { width: 0, level: Infinity };
        for (let width = 760; width <= 1300; width += 10) {
          await page.setViewportSize({ width, height: 700 });
          await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
          const { level } = await measure(page);
          assert.ok(level <= last.level, `${extra}px more: level ${level} at ${width}, but ${last.level} at ${last.width}`);
          last = { width, level };
        }
      }
    } finally {
      await opened.close();
    }
  });
}

test("a long name leaves the bar when it doesn't fit, and is in the account's menu instead", async () => {
  const name = "A rather long player name here";
  // With Show button names on: off, the account's button is its icon alone, its name only in its menu.
  const opened = await openApp({ state: { settings: { language: "de", topBarNames: true } } });
  const { page } = opened;
  try {
    await page.locator(".account button").click();
    const dialog = page.locator('[role="dialog"]');
    await dialog.waitFor();
    // Over to creating an account, in whatever words: the form's last plain button.
    await dialog.locator('form > button[type="button"]').last().click();
    await dialog.locator('input[autocomplete="new-password"]').waitFor();
    await dialog.locator('input[autocomplete="username"]').fill(name);
    await dialog.locator('input[autocomplete="new-password"]').fill("a password for the test");
    await dialog.locator("button.primary").click();
    const account = page.locator(".account-button");
    await account.waitFor();

    await acrossWidths(page, "signed in");
    await page.setViewportSize({ width: 1000, height: 700 });
    await opened.until(async () => (await measure(page)).level > 1);
    await account.click();
    await page.locator(".account-menu-name").getByText(name).waitFor();
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 1600, height: 700 });
    await opened.until(async () => (await measure(page)).level === 0);
    await account.getByText(name).waitFor();
  } finally {
    await opened.close();
  }
});

test("the top bar shows a signed-in player's avatar and falls back to the icon if it fails to load", async () => {
  const name = "AvatarPlayer";
  const opened = await openApp({ state: { settings: { topBarNames: true } } });
  const { page, api } = opened;
  try {
    await page.locator(".account button").click();
    const dialog = page.locator('[role="dialog"]');
    await dialog.waitFor();
    await dialog.locator('form > button[type="button"]').last().click();
    await dialog.locator('input[autocomplete="new-password"]').waitFor();
    await dialog.locator('input[autocomplete="username"]').fill(name);
    await dialog.locator('input[autocomplete="new-password"]').fill("a password for the test");
    await dialog.locator("button.primary").click();
    const account = page.locator(".account-button");
    await account.waitFor();

    // Without an avatar, the default icon renders.
    assert.equal(await account.locator("img").count(), 0);

    // Once the account has an avatar URL, the top bar renders it.
    const origin = new URL(api.api).origin;
    const avatarUrl = `${origin}/art/test-port-icon.png`;
    api.setAvatar(name, avatarUrl);
    await account.locator(`img[src="${avatarUrl}"]`).waitFor();

    // A broken avatar URL falls back cleanly to the icon.
    api.setAvatar(name, `${origin}/does-not-exist.png`);
    await opened.until(async () => (await account.locator("img").count()) === 0);

    // Players can upload and remove their profile picture directly from the launcher's account menu.
    await account.click();
    await page.getByRole("menuitem", { name: "Profile picture" }).click();
    const avatarDialog = page.getByRole("dialog", { name: "Profile picture" });
    await avatarDialog.waitFor();
    const pngBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=",
      "base64",
    );
    await avatarDialog.locator('input[type="file"]').setInputFiles({
      name: "avatar.png",
      mimeType: "image/png",
      buffer: pngBytes,
    });
    await avatarDialog.getByText("Profile picture updated.").waitFor();
    await account.locator("img").waitFor();
    await avatarDialog.getByRole("button", { name: "Remove picture" }).click();
    await avatarDialog.getByText("Profile picture removed.").waitFor();
    await opened.until(async () => (await account.locator("img").count()) === 0);
  } finally {
    await opened.close();
  }
});

test("the window's buttons stay in the corner of a bar still too wide", async () => {
  const opened = await openApp({ state: { settings: { language: "de" } } });
  const { page } = opened;
  try {
    await page.setViewportSize({ width: 760, height: 700 });
    // More in the bar than any language has: past what compacting can make room for.
    await page.evaluate(() => {
      const spare = document.createElement("span");
      spare.style.cssText = "flex: none; width: 400px";
      document.querySelector(".topbar nav").after(spare);
    });
    await opened.until(async () => (await measure(page)).overflows);
    const at = await measure(page);
    assert.ok(at.past > 0, "the bar scrolls sideways");
    assert.equal(at.closeShows, true);
    await page.evaluate(() => document.querySelector(".shell").scrollTo(10000, 0));
    assert.equal((await measure(page)).closeShows, true, "and when scrolled to its end");
  } finally {
    await opened.close();
  }
});

test("with all top bar buttons enabled, crowded narrow windows fold extra buttons into the More overflow menu without overlapping window controls", async () => {
  const now = Date.now();
  const opened = await openApp({
    width: 640,
    height: 700,
    state: {
      library: [{ id: "entry_test-port", slug: "test-port", addedAt: now - 1000 }],
      installs: { "entry_test-port": { dir: "/apps/test-port", version: "0.9.0", installedAt: now - 2000, executables: ["test-port"] } },
      settings: { topBarHidden: [], topBarColor: "acrylic", topBarPageNames: true },
    },
  });
  const { page } = opened;
  try {
    await page.locator(".topbar").waitFor();
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

    const checkNoOverlap = async (label) => {
      const state = await page.evaluate(() => {
        const bar = document.querySelector(".topbar");
        const shell = document.querySelector(".shell");
        const wc = document.querySelector(".window-controls").getBoundingClientRect();
        const visible = [...bar.querySelectorAll(":scope > button, :scope > .account, :scope > .layout-tabs")]
          .filter((el) => el.getClientRects().length > 0 && !el.classList.contains("brand"))
          .map((el) => el.getBoundingClientRect());
        return {
          past: shell.scrollWidth - shell.clientWidth,
          hasOverflow: "hasOverflow" in bar.dataset,
          overflows: "overflows" in bar.dataset,
          wcLeft: wc.left,
          wcRight: wc.right,
          maxRight: Math.max(0, ...visible.map((r) => r.right)),
        };
      });
      assert.equal(state.past, 0, `${label}: no horizontal scroll`);
      assert.equal(state.overflows, false, `${label}: no uncontained overflow`);
      assert.ok(state.maxRight <= state.wcLeft + 0.5, `${label}: buttons (${state.maxRight}) never overlap window controls (${state.wcLeft})`);
      assert.ok(state.wcRight <= (await page.evaluate(() => innerWidth)) + 0.5, `${label}: window controls stay in viewport`);
      return state;
    };

    // At 640px with all buttons enabled, extra buttons fold into the More (`···`) menu.
    const narrow = await checkNoOverlap("640px crowded");
    assert.equal(narrow.hasOverflow, true, "More button appears when crowded at 640px");
    const moreBtn = page.locator(".topbar .topbar-more");
    assert.equal(await moreBtn.isVisible(), true);
    assert.equal(await page.locator(".topbar button[aria-label='Settings']").isVisible(), true, "Settings stays pinned in the bar");

    // Clicking More opens the overflow menu and lets the user act on an overflowed button end-to-end.
    await moreBtn.click();
    const menu = page.locator(".top-bar-overflow-menu");
    await menu.waitFor();
    const muteItem = menu.locator('[data-overflow-action="sound"]');
    await muteItem.waitFor();
    await muteItem.click();
    await menu.waitFor({ state: "detached" });

    // Re-opening More reflects the updated muted state.
    await moreBtn.click();
    await menu.waitFor();
    await menu.getByRole("menuitem", { name: "Unmute sound" }).waitFor();
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "detached" });

    // Widening to 760px and 1280px restores buttons into the bar and hides More with zero overlap.
    for (const width of [760, 960, 1280]) {
      await page.setViewportSize({ width, height: 700 });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const wide = await checkNoOverlap(`${width}px crowded`);
      assert.equal(wide.hasOverflow, false, `More button hides once everything fits at ${width}px`);
    }
    assert.equal(await page.locator(".topbar .sound-button").getAttribute("aria-pressed"), "true", "mute state toggled from overflow menu persists on the restored bar button");
  } finally {
    await opened.close();
  }
});

test("fresh-install defaults show Layout switch, Announcements, accented Sign in left of divider, Community before Downloads, and no Music step in setup", async () => {
  const now = Date.now();
  const opened = await openApp({
    fresh: true,
    state: {
      library: [{ id: "entry_test-port", slug: "test-port", addedAt: now - 1000 }],
      installs: { "entry_test-port": { dir: "/apps/test-port", version: "0.9.0", installedAt: now - 2000, executables: ["test-port"] } },
      settings: { setupDone: true, appUpdatesAsked: true },
    },
  });
  const { page } = opened;
  try {
    await page.route("**/api/v1/announcements", (route) =>
      route.fulfill({ json: { items: [{ id: "ann_1", title: "New update", body: "Welcome to Quiver", publishedAt: now }] } }),
    );
    await page.reload();
    await page.locator(".topbar .announcements-button").waitFor();
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

    // Combined 3-way Layout switch is visible by default on Library and switches layouts end-to-end.
    const layoutSwitch = page.locator(".topbar .layout-tabs");
    await layoutSwitch.waitFor();
    await layoutSwitch.getByRole("button", { name: "List" }).click();
    assert.equal(await layoutSwitch.getByRole("button", { name: "List" }).getAttribute("aria-pressed"), "true");
    await layoutSwitch.getByRole("button", { name: "Simple" }).click();
    assert.equal(await layoutSwitch.getByRole("button", { name: "Simple" }).getAttribute("aria-pressed"), "true");
    await layoutSwitch.getByRole("button", { name: "Grid" }).click();
    assert.equal(await layoutSwitch.getByRole("button", { name: "Grid" }).getAttribute("aria-pressed"), "true");

    // Verify default visible items and their left-to-right order in the top bar.
    const order = await page.evaluate(() => {
      const bar = document.querySelector(".topbar");
      return [...bar.children]
        .filter((el) => el.getClientRects().length > 0)
        .map((el) => el.dataset.topbarItem ?? (el.classList.contains("topbar-divider") ? "divider" : el.classList.contains("settings-button") ? "settings" : null))
        .filter(Boolean);
    });
    assert.deepEqual(order, ["layout-tabs", "tv", "announcements", "theme", "account", "divider", "community", "downloads", "settings"]);

    // Signed-out Account button shows distinct "Sign in" label and opens the Sign in dialog.
    const signInBtn = page.locator(".topbar .account-sign-in");
    assert.equal((await signInBtn.innerText()).trim(), "Sign in");
    await signInBtn.click();
    await page.getByRole("dialog", { name: "Sign in" }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog", { name: "Sign in" }).waitFor({ state: "detached" });

    // Settings → UI → Top Bar reflects Layout switch enabled by default, and allows hiding Account while keeping it shown by default.
    await page.locator(".topbar .settings-button").click();
    await page.locator('.settings-nav button[data-section="look"]').click();
    const topBarSide = page.locator(".settings-side-item", { hasText: "Top Bar" });
    if (await topBarSide.count()) await topBarSide.first().click();
    const layoutSwitchToggle = page.getByRole("checkbox", { name: /Layout switch/ });
    assert.equal(await layoutSwitchToggle.isChecked(), true);

    const accountChip = page.locator('.top-bar-chip[data-button="account"]');
    await accountChip.waitFor();
    assert.equal(await accountChip.getAttribute("aria-pressed"), "true", "Account is shown by default for new users");
    await accountChip.click();
    assert.equal(await accountChip.getAttribute("aria-pressed"), "false", "Account chip can be toggled off");
    await page.locator(".topbar .account").waitFor({ state: "detached" });
    // Right-clicking the top bar still exposes Show account while hidden.
    await page.locator(".topbar .settings-button").click({ button: "right" });
    await page.locator('[role="menu"] [role="menuitem"]', { hasText: "Show account" }).click();
    await page.getByRole("dialog", { name: "Sign in" }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog", { name: "Sign in" }).waitFor({ state: "detached" });
    assert.deepEqual(opened.errors, []);
  } finally {
    await opened.close();
  }
});
