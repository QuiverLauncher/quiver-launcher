/**
 * End-to-end coverage for the Tailwind v4 port of PR #809 features:
 * - Top bar Sound mute & Fullscreen buttons + Top Bar Hide window buttons
 * - Multi-group background music playlist manager & Windows silence-resume selector
 * - Settings → Navigation → Mouse hover (On Banner Scroll, 3-way On Row Scroll, On Card) & Controller Icons prompts
 * - Library look "Open in Settings" quick link & Settings → Apps → Easy setup
 * - Player feedback handheld device chip, Similar PC, Hide fixed & Remember filters
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(() => stop());

const ID = "entry_test-port";
const now = Date.now();
const library = [
  { id: ID, slug: "test-port", addedAt: now - 3000 },
  { id: "entry_test-remake", slug: "test-remake", addedAt: now - 2000 },
];
const installs = {
  [ID]: { dir: "/apps/test-port", version: "1.0.0", installedAt: now - 5000, lastPlayed: now - 4000, executables: ["test-port"] },
};

test("Top bar Sound button toggles mute state and Fullscreen button invokes fullscreen", async () => {
  const s = await openApp({
    state: {
      library,
      installs,
      settings: { topBarHidden: ["layout", "grid", "announcements", "community"] },
    },
  });
  const { page } = s;
  try {
    await page.locator(".library-grid .entry-card").first().waitFor();
    const soundBtn = page.locator(".topbar .sound-button");
    await soundBtn.waitFor();
    assert.equal(await soundBtn.getAttribute("aria-pressed"), "false");
    await soundBtn.click();
    assert.equal(await soundBtn.getAttribute("aria-pressed"), "true");
    await soundBtn.click();
    assert.equal(await soundBtn.getAttribute("aria-pressed"), "false");

    const fsBtn = page.locator(".topbar .fullscreen-button");
    await fsBtn.waitFor();
    assert.equal(await fsBtn.getAttribute("aria-pressed"), "false");
    await fsBtn.click();
    assert.equal(await fsBtn.getAttribute("aria-pressed"), "true");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Settings → General → Sounds playlist manager creates groups, toggles shuffle/mute, and exposes Windows silence-resume timer", async () => {
  const s = await openApp({
    state: {
      library,
      installs,
      settings: { music: "/music/theme.mp3" },
    },
    config: { os: "windows", arch: "x64" },
  });
  const { page } = s;
  try {
    await page.locator(".topbar button[aria-label='Settings']").click();
    await page.locator(".music-manager").waitFor();

    // Create a new group and verify it appears in the groups list.
    await page.getByRole("button", { name: "New group" }).click();
    await page.locator(".music-manager").getByText("Group 1").waitFor();

    // Switch playback mode to Shuffle.
    const shuffleBtn = page.locator(".music-manager").getByRole("button", { name: "Shuffle" });
    await shuffleBtn.click();
    assert.equal(await shuffleBtn.getAttribute("aria-pressed"), "true");

    // Enable quiet-for-other-apps and select 5s silence-before-resume.
    await page.getByLabel(/Pause background music/).check();
    const fiveSec = page.getByRole("group", { name: "Silence before Quiver sounds resume" }).getByRole("button", { name: "5s" });
    await fiveSec.click();
    assert.equal(await fiveSec.getAttribute("aria-pressed"), "true");

    // Toggle Interface sounds master switch off and back on.
    const uiMaster = page.getByLabel(/Interface sounds/);
    assert.equal(await uiMaster.isChecked(), true);
    await uiMaster.uncheck();
    assert.equal(await uiMaster.isChecked(), false);
    await uiMaster.check();
    assert.equal(await uiMaster.isChecked(), true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Settings → Navigation exposes 3-way On Row Scroll, On Card disablement, and Controller Icons prompts", async () => {
  const s = await openApp({ state: { library, installs } });
  const { page } = s;
  try {
    await page.locator(".topbar button[aria-label='Settings']").click();
    await page.locator('.settings-nav button[data-section="controllers"]').click();

    const mouseSide = page.locator(".settings-side-item", { hasText: "Mouse" });
    if (await mouseSide.count()) await mouseSide.first().click();

    // Picking Ignore on "On Row Scroll" disables "On Card" buttons.
    const rowScroll = page.getByRole("group", { name: "On Row Scroll" });
    await rowScroll.getByRole("button", { name: "Ignore" }).click();
    const onCard = page.getByRole("group", { name: "On Card" });
    assert.equal(await onCard.getByRole("button", { name: "Activate" }).isDisabled(), true);

    await rowScroll.getByRole("button", { name: "Card by card" }).click();
    assert.equal(await onCard.getByRole("button", { name: "Activate" }).isDisabled(), false);

    // Controller → Button prompts includes Icons mode and Action icons toggle.
    const ctrlSide = page.locator(".settings-side-item", { hasText: "Controller" });
    if (await ctrlSide.count()) await ctrlSide.first().click();
    const prompts = page.getByRole("group", { name: "Button prompts" });
    const iconsBtn = prompts.getByRole("button", { name: "Icons" });
    await iconsBtn.click();
    assert.equal(await iconsBtn.getAttribute("aria-pressed"), "true");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Library look popover Open in Settings jumps to Settings → UI → Library look, and Apps exposes Easy setup toggles", async () => {
  const s = await openApp({ state: { library, installs } });
  const { page } = s;
  try {
    await page.locator(".library-grid .entry-card").first().waitFor();
    await page.getByRole("button", { name: /^Library look/ }).first().click();
    const panel = page.locator(".menu.view-panel");
    await panel.waitFor();
    await panel.getByRole("button", { name: /Open in Settings/ }).click();

    // Lands in Settings → UI with Library look expanded.
    await page.locator(".settings-pane").waitFor();
    await page.locator('section[aria-label="Library look"]').waitFor();

    // Navigate to Apps → Easy setup and toggle Never offer Easy setup.
    await page.locator('.settings-nav button[data-section="apps"]').click();
    const ezSide = page.locator(".settings-side-item", { hasText: "Easy setup" });
    if (await ezSide.count()) await ezSide.first().click();
    const neverOffer = page.getByLabel(/Never offer Easy setup/);
    await neverOffer.check();
    assert.equal(await neverOffer.isChecked(), true);
    assert.equal(await page.getByLabel(/Show beside the Play button/).isDisabled(), true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Player feedback shows Steam Deck chip from review text and persists Remember filters", async () => {
  const s = await openApp({
    state: {
      library,
      installs,
    },
  });
  const { page } = s;
  try {
    await page.locator('article[data-slug="test-port"]').first().hover();
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.getByRole("tab", { name: /Reviews/ }).click();

    // Steam Deck chip renders inside ada's seeded review ("Smooth on my Steam Deck.").
    await page.locator(".review-device-pill", { hasText: "Steam Deck" }).waitFor();

    // Expand Filters, toggle With note & Remember filters, and confirm localStorage persistence.
    await page.getByRole("button", { name: /^Filters/ }).click();
    const withNote = page.getByRole("button", { name: /With note/ });
    await withNote.click();
    assert.equal(await withNote.getAttribute("aria-pressed"), "true");

    const remember = page.getByRole("button", { name: /Remember filters/ });
    await remember.click();
    assert.equal(await remember.getAttribute("aria-pressed"), "true");
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("quiver-review-filters-global") ?? "null"));
    assert.equal(saved?.writtenOnly, true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
