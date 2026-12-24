/**
 * Releases tab collapsible filters (Latest of each bundle, Always show installed, Platform only, Make global),
 * the older-version Automatic updates safeguard, and Player feedback own-review pinning + compact PC specs.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(stop);

const ID = "entry_test-port";
const SHA = `sha256:${"a".repeat(64)}`;

const asset = (filename, os, arch = "x64") => ({
  id: `asset_${filename}`,
  filename,
  os,
  architecture: arch,
  url: `https://example.test/download/${filename}`,
  checksum: SHA,
});

const release = (version, daysAgo, prerelease = false, assets = [asset(`port-${version}-linux.tar.gz`, "linux"), asset(`port-${version}-windows.zip`, "windows")]) => ({
  id: `release_${version}`,
  version,
  releasedAt: Date.UTC(2026, 11, 18) - daysAgo * 86_400_000,
  prerelease,
  notes: `Notes for ${version}`,
  assets,
});

test("Releases filters: collapsible panel, Latest of each bundle, Always show installed, Platform only, and Make global", async () => {
  const releases = [
    release("2.0.0", 0, false),
    release("2.0.0-nightly.2", 1, true),
    release("2.0.0-nightly.1", 2, true),
    release("1.0.0", 10, false),
  ];
  const s = await openApp({
    state: {
      library: [
        { id: ID, slug: "test-port", addedAt: 1 },
        { id: "entry_app-1", slug: "app-1", addedAt: 2 },
      ],
      installs: {
        [ID]: { version: "2.0.0-nightly.1", releaseId: "release_2.0.0-nightly.1", folder: "test-port", executables: [] },
      },
    },
    config: { os: "linux", arch: "x64" },
    prepare: (api) => {
      api.addApps(1);
      api.setReleases("test-port", releases);
      api.setReleases("app-1", releases);
    },
  });
  try {
    const { page } = s;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('article[data-slug="test-port"]').first().hover();
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.getByRole("tab", { name: /Manage/ }).click();

    // Collapsed by default with consecutive nightlies bundled into one expandable row.
    const filtersBtn = page.getByRole("button", { name: /^Filters/ });
    await filtersBtn.waitFor();
    assert.equal(await filtersBtn.getAttribute("aria-expanded"), "false");
    await page.getByRole("button", { name: /2 nightly builds/ }).waitFor();

    // Open Filters and switch to Latest of each bundle: shows only nightly.2 (not nightly.1).
    await filtersBtn.click();
    assert.equal(await filtersBtn.getAttribute("aria-expanded"), "true");
    await page.getByRole("button", { name: "Latest of each bundle" }).click();
    await page.locator(".release-summary", { hasText: "2.0.0-nightly.2" }).waitFor();
    assert.equal(await page.locator(".release-summary", { hasText: "2.0.0-nightly.1" }).count(), 0);

    // Enable Always show installed: brings the installed 2.0.0-nightly.1 back in chronological order.
    await page.getByRole("button", { name: "Always show installed" }).click();
    await page.locator(".release-summary", { hasText: "2.0.0-nightly.1" }).waitFor();

    // Enable Platform only: Windows asset is hidden inside the expanded 2.0.0 release.
    await page.getByRole("button", { name: "Platform only" }).click();
    await page.locator(".release-summary", { hasText: "2.0.0" }).first().click();
    await page.getByText(/1 file for another platform hidden by Platform only/).waitFor();

    // Collapse Filters: shows active count and plain-words summary.
    await filtersBtn.click();
    assert.equal(await filtersBtn.getAttribute("aria-expanded"), "false");
    await page.getByText(/Latest of each bundle · Always show installed · Platform only/).waitFor();

    // Make global applies the filter preset to another app's Releases tab.
    await filtersBtn.click();
    await page.getByRole("button", { name: "Make global" }).click();
    await page.getByRole("button", { name: "Applied to all apps" }).waitFor();

    // Navigate back to Library and open app-1's Releases tab: Platform only & Latest of each bundle carried over.
    await page.getByRole("button", { name: /^Library$/i }).first().click();
    await page.locator('article[data-slug="app-1"]').first().hover();
    await page.locator('article[data-slug="app-1"] .card-open').first().click();
    await page.getByRole("tab", { name: /Manage/ }).click();
    await page.locator(".release-summary", { hasText: "2.0.0-nightly.2" }).waitFor();
    assert.equal(await page.locator(".release-summary", { hasText: "2.0.0-nightly.1" }).count(), 0);
    await page.locator(".release-summary", { hasText: "2.0.0" }).first().click();
    await page.getByText(/1 file for another platform hidden by Platform only/).waitFor();

    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});


test("Installing an older release while Automatic updates are enabled asks whether to pin or switch to Offer", async () => {
  const releases = [
    release("2.0.0", 0, false, [asset("port-2.0.0-linux.tar.gz", "linux")]),
    release("1.0.0", 10, false, [asset("port-1.0.0-linux.tar.gz", "linux")]),
  ];
  const s = await openApp({
    state: {
      library: [{ id: ID, slug: "test-port", addedAt: 1 }],
      installs: {
        [ID]: { version: "2.0.0", releaseId: "release_2.0.0", folder: "test-port", executables: [] },
      },
      settings: { autoUpdates: true },
    },
    config: { os: "linux", arch: "x64" },
    prepare: (api) => api.setReleases("test-port", releases),
  });
  try {
    const { page } = s;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('article[data-slug="test-port"]').first().hover();
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.getByRole("tab", { name: /Manage/ }).click();

    // Expand older 1.0.0 release and click Install.
    await page.locator(".release-summary", { hasText: "1.0.0" }).click();
    await page.getByRole("button", { name: /Install v1\.0\.0/ }).click();

    // Prompt asks what to do about Automatic updates; choosing Pin installs & pins.
    const dialog = page.locator('[role="dialog"]');
    await dialog.getByRole("heading", { name: "Updates are set to Automatic" }).waitFor();
    await dialog.getByRole("button", { name: /Pin to v1\.0\.0/ }).click();
    await dialog.waitFor({ state: "detached" });

    await s.until(() => s.app.execute(() => window.__calls.some((c) => c.cmd === "install")));
    await page.evaluate((id) => window.__installs.get(id)?.resolve({ executables: [], folder: "test-port" }), ID);
    // Verify the installed pill moved to 1.0.0 and updates were pinned.
    await page.locator(".release-summary", { hasText: "1.0.0" }).locator(".release-tag.installed").waitFor();
    await s.until(() =>
      s.app.execute((id) =>
        window.__calls.some((c) => c.cmd === "write_state" && c.args?.name === "installs" && c.args?.value?.[id]?.updates === "pinned"),
      ID),
    );
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});


test("Player feedback pins your own review cleanly without duplicating it and shortens verbose PC specs", async () => {
  const s = await openApp({
    state: {
      library: [{ id: ID, slug: "test-port", addedAt: 1 }],
      installs: { [ID]: { version: "1.0.0", releaseId: "release_test-port_1.0.0", folder: "test-port", executables: [] } },
    },
    config: {
      os: "windows",
      osVersion: "11.26200",
      pcSpecs: { cpu: "13th Gen Intel(R) Core(TM) i9-13900K @ 3.00GHz", gpu: "NVIDIA GeForce RTX 4070 Laptop GPU", ramGb: 32 },
    },
  });
  try {
    const { page } = s;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('article[data-slug="test-port"]').first().hover();
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.getByRole("tab", { name: /Reviews/ }).click();

    await page.getByRole("button", { name: "Share how it ran" }).click();
    const dialog = page.locator('[role="dialog"]');
    await dialog.locator('form > button[type="button"]').last().click();
    await dialog.locator('input[autocomplete="username"]').fill("reviewer");
    await dialog.locator('input[autocomplete="new-password"]').fill("a password for the test");
    await dialog.locator("button.primary").click();

    const editor = page.locator(".review-editor");
    await editor.waitFor();
    await editor.locator(".review-specs").filter({ hasText: "W11 · i9-13900K · NVIDIA RTX 4070 Laptop · 32 GB RAM" }).waitFor();
    await editor.locator("textarea").fill("Runs smoothly at 60fps.");
    await editor.getByRole("button", { name: "Share", exact: true }).click();
    await editor.waitFor({ state: "detached" });

    // Own review is pinned inside .own-review and appears only once on the page.
    const ownCard = page.locator(".own-review");
    await ownCard.getByText("Runs smoothly at 60fps.").waitFor();
    await ownCard.getByText("Published").waitFor();
    await ownCard.locator(".review-specs").filter({ hasText: "W11 · i9-13900K · NVIDIA RTX 4070 Laptop · 32 GB RAM" }).waitFor();
    assert.equal(await page.getByText("Runs smoothly at 60fps.").count(), 1, "own review is not duplicated in the list below");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});


test("Manage tab shows My installation summary with clickable folder path and Update method", async () => {
  const s = await openApp({
    state: {
      library: [{ id: ID, slug: "test-port", addedAt: 1 }],
      installs: { [ID]: { version: "1.0.0", releaseId: "release_test-port_1.0.0", folder: "test-port", executables: [], releasedAt: Date.UTC(2026, 0, 1) } },
    },
    config: { os: "linux", arch: "x64", appsDir: "/home/player/Games/Quiver" },
  });
  try {
    const { page } = s;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('article[data-slug="test-port"]').first().hover();
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.getByRole("tab", { name: /Manage/ }).click();

    const summary = page.locator(".my-installation");
    await summary.getByText("v1.0.0").waitFor();
    const folderBtn = summary.getByRole("button", { name: /\/home\/player\/Games\/Quiver\/test-port/ });
    await folderBtn.click();
    await s.until(() => s.app.execute(() => window.__calls.some((c) => c.cmd === "open_folder")));
    await summary.locator(".manage-accordion").getByRole("button", { name: "Updates" }).click();
    await page.getByLabel(/Update method/).waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});


test("Windows Settings → Sounds exposes quiet-for-other-apps toggles and polls other_audio_playing", async () => {
  const s = await openApp({
    state: {
      settings: { music: "/music/theme.mp3", otherAudioPlaying: true },
    },
    config: { os: "windows", arch: "x64" },
  });
  try {
    const { page } = s;
    await page.locator(".topbar").getByRole("button", { name: /Settings/ }).click();
    await page.getByText("When another app plays sound").waitFor();
    const pauseMusic = page.getByLabel(/Pause background music/);
    await pauseMusic.check();
    await s.until(() => s.app.execute(() => window.__calls.some((c) => c.cmd === "other_audio_playing")));
    const keepUnfocused = page.getByLabel(/Keep playing when not in focus/);
    await keepUnfocused.check();
    const playMusic = page.getByLabel(/Play background music/);
    assert.ok(await playMusic.isChecked());
    await playMusic.uncheck();
    assert.ok(!(await playMusic.isChecked()));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});


test("Setup includes Style your library preview and immediately completable Support step", async () => {
  const s = await openApp({
    state: { settings: { setupDone: false } },
    config: { os: "windows", arch: "x64" },
  });
  try {
    const { page } = s;
    const setup = page.getByRole("dialog", { name: "Set up Quiver Launcher" });
    await setup.waitFor();
    // Jump directly to Library look via the clickable timeline.
    await page.getByRole("button", { name: "Library look" }).click();
    await setup.getByRole("heading", { name: "Style your library" }).waitFor();
    await setup.getByRole("radio", { name: /Single row/ }).click();
    assert.equal(await setup.getByRole("radio", { name: /Single row/ }).getAttribute("aria-checked"), "true");

    // Jump to Community step: clean community links with zero Patreon/donation copy and immediately enabled finish button.
    await page.getByLabel("Setup steps").getByRole("button", { name: "Community" }).click();
    await setup.getByRole("heading", { name: "You're all set" }).waitFor();
    assert.equal(await setup.getByText(/Patreon|Donate/i).count(), 0, "no donation or Patreon prompts in Setup");
    const startBtn = setup.getByRole("button", { name: "Start using Quiver" });
    assert.ok(await startBtn.isEnabled(), "Start using Quiver is not locked behind a timer");
    await startBtn.click();
    await setup.waitFor({ state: "detached" });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});


test("Downloads button spinner ring does not overlap the Downloads label when page names are shown", async () => {
  const s = await openApp({
    state: {
      library: [{ id: ID, slug: "test-port", addedAt: 1 }],
      installs: {},
      settings: { topBarPageNames: true },
    },
    config: { os: "linux", arch: "x64" },
  });
  try {
    const { page } = s;
    await page.setViewportSize({ width: 1600, height: 800 });
    await page.locator('article[data-slug="test-port"]').first().hover();
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.getByRole("button", { name: /^Install/ }).first().click();

    const ring = page.locator(".downloads-button .downloads-ring");
    const label = page.locator(".downloads-button .topbar-name");
    await ring.waitFor();
    await label.waitFor();
    const ringBox = await ring.boundingBox();
    const labelBox = await label.boundingBox();
    assert.ok(ringBox && labelBox, "ring and label both have bounding boxes");
    assert.ok(ringBox.x + ringBox.width <= labelBox.x + 1, `spinner ring right (${ringBox.x + ringBox.width}) must not overlap Downloads label left (${labelBox.x})`);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});


test("Sticky library search bar shows a solid backdrop when scrolled down", async () => {
  const s = await openApp({
    state: {
      library: Array.from({ length: 24 }, (_, i) => ({ id: `entry_app-${i + 1}`, slug: `app-${i + 1}`, addedAt: i + 1 })),
      settings: { topBarColor: "match", library: { stickySearch: true, playlists: "side" } },
    },
    config: { os: "windows", arch: "x64" },
    prepare: (api) => api.addApps(24),
  });
  try {
    const { page } = s;
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.locator(".entry-card").nth(10).waitFor();
    await page.locator(".library-sticky-shade").waitFor({ state: "attached" });
    // Scroll down past the sticky sentinel.
    await page.evaluate(() => {
      const main = document.querySelector(".shell > main");
      if (main) main.scrollTop = 360;
    });
    await s.until(() =>
      page.evaluate(() => {
        const shade = document.querySelector(".library-sticky-shade");
        return shade ? Number(getComputedStyle(shade).opacity) > 0.9 : false;
      }),
    );
    const bg = await page.evaluate(() => getComputedStyle(document.querySelector(".library-sticky-shade")).backgroundColor);
    assert.notEqual(bg, "rgba(0, 0, 0, 0)", "sticky shade has a solid background color");
    // Library customisation and Add app buttons stay visible while sticky.
    await page.locator(".library-sticky .view-options-button").waitFor({ state: "visible" });
    await page.locator(".library-sticky .add-app").waitFor({ state: "visible" });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});


test("Ways to play popup keeps compact 44px icons and App page More menu items stay styled", async () => {
  const s = await openApp({
    state: {
      library: [
        { id: ID, slug: "test-port", addedAt: 1 },
        { id: "entry_test-remake", slug: "test-remake", addedAt: 2 },
      ],
      installs: {
        [ID]: { version: "1.0.0", releaseId: "release_test-port_1.0.0", folder: "test-port", executables: ["port.exe"] },
      },
    },
    config: { os: "windows", arch: "x64" },
  });
  try {
    const { page } = s;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.locator(".ways-chip").waitFor();
    await page.locator(".ways-chip").click();
    await page.locator(".ways-panel").waitFor();
    const artSizes = await page.locator(".ways-panel .card-art").evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height) };
      }),
    );
    assert.ok(artSizes.length >= 2, "shows all ways to play");
    for (const r of artSizes) {
      assert.ok(r.w >= 40 && r.w <= 48 && r.h >= 40 && r.h <= 48, `CardArt in Ways to play must be ~44x44px, got ${r.w}x${r.h}`);
    }
    await page.keyboard.press("Escape");

    // More (⋯) popover menu items stay vertically stacked with button padding.
    await page.locator(".more-actions").click();
    const menuItems = await page.locator(".card-menu-panel .game-menu [role='menuitem']").evaluateAll((els) =>
      els.map((el) => ({ h: Math.round(el.getBoundingClientRect().height), pl: parseFloat(getComputedStyle(el).paddingLeft) })),
    );
    assert.ok(menuItems.length >= 1, "More menu renders items");
    for (const item of menuItems) {
      assert.ok(item.h >= 28 && item.pl >= 8, `More menu item must be styled, got h=${item.h}, pl=${item.pl}`);
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Discover card hover renders styled Add and split Install buttons", async () => {
  const s = await openApp({
    state: { library: [] },
    config: { os: "windows", arch: "x64" },
    prepare: (api) => api.addApps(6),
  });
  try {
    const { page } = s;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("button", { name: /Discover/ }).click();
    const card = page.locator(".discover .entry-card").first();
    await card.waitFor();
    await card.hover();

    const addBtn = card.locator(".card-action button").first();
    await addBtn.waitFor();
    const addStyle = await addBtn.evaluate((el) => ({
      h: Math.round(el.getBoundingClientRect().height),
      bg: getComputedStyle(el).backgroundColor,
    }));
    assert.ok(addStyle.h >= 34, `Discover hover Add button height must be >=34px, got ${addStyle.h}`);
    assert.notEqual(addStyle.bg, "rgba(0, 0, 0, 0)", "Discover hover Add button must have solid background");

    // Clicking Add switches the card action to the split Install + version chevron buttons.
    await addBtn.click();
    await card.locator(".card-action .get-more").waitFor();
    await card.hover();
    const splitBtns = await card.locator(".card-action button").evaluateAll((els) =>
      els.map((el) => ({ h: Math.round(el.getBoundingClientRect().height), bg: getComputedStyle(el).backgroundColor })),
    );
    assert.equal(splitBtns.length, 2, "split Install button has Install and version chevron");
    for (const b of splitBtns) {
      assert.ok(b.h >= 34, `split Install button height must be >=34px, got ${b.h}`);
      assert.notEqual(b.bg, "rgba(0, 0, 0, 0)", "split Install button must have solid accent background");
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Settings side-by-side mode hides folded external sections and styles Controller segmented controls", async () => {
  const s = await openApp({
    state: { library: [{ id: ID, slug: "test-port", addedAt: 1 }] },
    config: { os: "windows", arch: "x64" },
  });
  try {
    const { page } = s;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator(".settings-button").click();
    await page.locator(".settings-page").waitFor();

    for (const tab of [/^UI$/i, /^Apps$/i, /Quiver App/i, /Integration/i]) {
      await page.locator(".settings-page").getByRole("button", { name: tab }).first().click();
      const visibleCount = await page.locator(".settings-pane > .settings-section").evaluateAll((els) =>
        els.filter((el) => getComputedStyle(el).display !== "none").length,
      );
      assert.equal(visibleCount, 0, `No duplicate folded .settings-section should be visible on ${tab}`);
    }

    // Navigation -> Controller segmented controls are styled properly.
    await page.locator(".settings-page").getByRole("button", { name: /Navigation/i }).first().click();
    await page.locator(".settings-pane").getByRole("button", { name: /Controller/i }).first().hover();
    const segButtons = await page.locator(".settings-section[data-side-open] .segmented button").evaluateAll((els) =>
      els.map((el) => ({ h: Math.round(el.getBoundingClientRect().height), pl: parseFloat(getComputedStyle(el).paddingLeft) })),
    );
    assert.ok(segButtons.length >= 5, "Controller segmented buttons render");
    for (const b of segButtons) {
      assert.ok(b.h >= 26 && b.pl >= 8, `Controller segmented button must be styled, got h=${b.h}, pl=${b.pl}`);
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("App page hero places actions left under the title, Review + Features right aligned with App details, and expands folder/uninstall labels on widescreen hover", async () => {
  const s = await openApp({
    state: {
      library: [{ id: "entry_app-1", slug: "app-1", addedAt: 1 }],
      installs: {
        "entry_app-1": { version: "1.0.0", releaseId: "release_app-1_1.0.0", folder: "app-1", executables: ["app1.exe"] },
      },
    },
    config: { os: "windows", arch: "x64" },
    prepare: (api) => {
      api.addApps(1, () => ({
        tags: ["widescreen", "unlocked framerate", "increased internal resolution", "controller support", "keyboard and mouse", "mod support"],
      }));
    },
  });
  try {
    const { page } = s;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('article[data-slug="app-1"] .card-open').first().click();
    await page.locator(".app-page .app-actions .primary").waitFor();

    const geom = await page.evaluate(() => {
      const play = document.querySelector(".app-actions .primary")?.getBoundingClientRect();
      const meta = document.querySelector(".app-hero-meta")?.getBoundingClientRect();
      const rail = document.querySelector(".app-split > aside, .app-split > *:nth-child(2)")?.getBoundingClientRect();
      return {
        playX: Math.round(play?.x ?? 0),
        metaX: Math.round(meta?.x ?? 0),
        metaW: Math.round(meta?.width ?? 0),
        railX: Math.round(rail?.x ?? 0),
        railW: Math.round(rail?.width ?? 0),
      };
    });
    assert.ok(geom.playX < geom.metaX, `Play button (${geom.playX}) must be left of Review + Features (${geom.metaX})`);
    assert.ok(Math.abs(geom.metaX - geom.railX) <= 2, `Hero right column (${geom.metaX}) must align with App details rail (${geom.railX})`);
    assert.ok(Math.abs(geom.metaW - geom.railW) <= 2, `Hero right column width (${geom.metaW}) must match App details rail (${geom.railW})`);

    // On widescreen, hovering Open folder & Uninstall reveals their labels.
    const folderBtn = page.locator('.app-actions button[aria-label="Open folder"]');
    const uninstallBtn = page.locator('.app-actions button[aria-label="Uninstall"]');
    const idleW = Math.round((await folderBtn.boundingBox()).width);
    assert.ok(idleW >= 42 && idleW <= 48, `Open folder starts as compact ~44px square, got ${idleW}`);
    await folderBtn.hover();
    await s.until(async () => ((await folderBtn.boundingBox())?.width ?? 0) >= 110);
    await uninstallBtn.hover();
    await s.until(async () => ((await uninstallBtn.boundingBox())?.width ?? 0) >= 95);

    // On narrow/medium viewports (760px), logo keeps spacing from Library, Feedback + Features sit side-by-side, and folder stays compact.
    await page.setViewportSize({ width: 760, height: 800 });
    await folderBtn.hover();
    await page.waitForTimeout(350);
    const narrow = await page.evaluate(() => {
      const brand = document.querySelector(".topbar .brand")?.getBoundingClientRect();
      const lib = document.querySelector(".topbar nav button")?.getBoundingClientRect();
      const fb = document.querySelector(".app-feedback-spot")?.getBoundingClientRect();
      const feat = document.querySelector('[aria-label="Features"]')?.getBoundingClientRect();
      const folder = document.querySelector('.app-actions button[aria-label="Open folder"]')?.getBoundingClientRect();
      return {
        logoGap: Math.round((lib?.left ?? 0) - (brand?.right ?? 0)),
        fbRight: Math.round(fb?.right ?? 0),
        featLeft: Math.round(feat?.left ?? 0),
        folderW: Math.round(folder?.width ?? 0),
      };
    });
    assert.ok(narrow.logoGap >= 10, `Topbar logo-to-Library gap must stay >=10px when compact, got ${narrow.logoGap}`);
    assert.ok(narrow.featLeft > narrow.fbRight, `Features (${narrow.featLeft}) sit beside Feedback (${narrow.fbRight}) on medium widths`);
    assert.ok(narrow.folderW <= 50, `Open folder stays compact on narrow screens, got ${narrow.folderW}`);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Game page renders split hero and IGDB metadata (rating, release date, credits, genres, play modes)", async () => {
  const s = await openApp({
    state: {
      library: [
        { id: ID, slug: "test-port", addedAt: 1 },
        { id: "entry_test-remake", slug: "test-remake", addedAt: 2 },
      ],
    },
    config: { os: "windows", arch: "x64" },
  });
  try {
    const { page } = s;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.locator(".ways-chip").waitFor();
    await page.locator(".ways-chip").click();
    await page.locator(".ways-all-button").click();

    const gp = page.locator(".game-page");
    await gp.waitFor();
    await gp.locator(".app-hero-split .app-hero-art").waitFor();
    await gp.getByRole("button", { name: /86\/100.*IGDB/ }).waitFor();
    await gp.getByText(/June 23, 1996|23 June 1996/).waitFor();
    await gp.getByText("Quiver Studio").waitFor();
    await gp.getByText("Quiver Games").waitFor();
    await gp.getByText("Action", { exact: true }).waitFor();
    await gp.getByText("Single player", { exact: true }).waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
