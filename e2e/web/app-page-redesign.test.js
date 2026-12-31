/**
 * End-to-end verification of the redesigned App page (Overview, Manage, Reviews, Discussions)
 * and the donation-free Setup Community step:
 * - Overview: right-rail MediaCard + Expand modal, README collapsed chapters + inline Search in README, App Details stats intact
 * - Manage: 2-column layout (My Installation folder tree + Updates/Setup/Saves accordions + Library Entry | Releases + Expand notes modal + Shortcuts); Discover apps show full-width Releases tab
 * - Reviews: 2-column layout (Reviews 2-col grid + collapsible Filters | Overall health + My review + Ideas & issues); Discussions remains its own top-level tab; no EZ Setup card in Reviews
 * - Setup: Community links step replaces Patreon/donation prompts
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(stop);

const ID = "entry_test-port";
const SHA = `sha256:${"a".repeat(64)}`;

test("Overview shows right-rail MediaCard with Expand modal and README collapsed chapters + Search in README", async () => {
  const readmeMarkdown = [
    "# Test Port",
    "",
    "A modern native PC port.",
    "",
    "## Install and play",
    "Place your original game copy into the folder and launch.",
    "",
    "## Graphics and audio",
    "Supports widescreen, ultrawide, and spatial audio with custom soundfonts.",
    "",
    "## License",
    "Released under the MIT license.",
  ].join("\n");

  const s = await openApp({
    state: {
      library: [{ id: ID, slug: "test-port", addedAt: 1 }],
      installs: { [ID]: { version: "1.0.0", releaseId: "release_test-port_1.0.0", folder: "test-port", executables: [] } },
    },
    prepare: (api) => {
      api.setDetail("test-port", {
        media: [{ kind: "trailer", youtubeId: "dQw4w9WgXcQ", title: "Launch Trailer" }],
      });
    },
  });
  try {
    const { page } = s;
    await page.route("**/api/v1/apps/test-port/readme", (route) =>
      route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*" },
        json: {
          markdown: readmeMarkdown,
          rawBase: "https://raw.example/",
          htmlBase: "https://github.com/quiver/test-port/blob/HEAD/",
          fetchedAt: 1,
        },
      }),
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.locator(".app-page").waitFor();

    // Tabs: Overview, Manage, Reviews, Discussions (no separate Media or Saves tabs).
    const tabs = page.locator('[aria-label="App sections"] [role="tab"]');
    const tabTexts = await tabs.allInnerTexts();
    assert.ok(tabTexts.some((t) => t.startsWith("Overview")));
    assert.ok(tabTexts.some((t) => t.startsWith("Manage")));
    assert.ok(tabTexts.some((t) => t.startsWith("Reviews")));
    assert.ok(tabTexts.some((t) => t.startsWith("Discussions")));
    assert.ok(!tabTexts.some((t) => t.startsWith("Media")), "Media is in Overview rail, not a separate tab");
    assert.ok(!tabTexts.some((t) => t.startsWith("Saves")), "Saves is inside Manage, not a separate tab");

    // MediaCard sits inside the right rail; clicking Play opens the wide theater lightbox playing immediately.
    const mediaCard = page.locator(".app-rail .media-rail-card");
    await mediaCard.waitFor();
    await mediaCard.locator(".media-play").click();
    const mediaDialog = page.locator('[role="dialog"][aria-label*="media"]');
    await mediaDialog.waitFor();
    await mediaDialog.locator('iframe[src*="vol=65"]').waitFor();
    await page.keyboard.press("Escape");
    await mediaDialog.waitFor({ state: "detached" });

    // README chapters start collapsed; clicking expands a section.
    const readme = page.locator(".readme");
    await readme.getByText("A modern native PC port.").waitFor();
    const installBtn = readme.getByRole("button", { name: /Install and play/ });
    assert.equal(await installBtn.getAttribute("aria-expanded"), "false");
    assert.equal(await readme.getByText(/spatial audio with custom soundfonts/).count(), 0);
    await installBtn.click();
    assert.equal(await installBtn.getAttribute("aria-expanded"), "true");
    await readme.getByText(/Place your original game copy/).waitFor();

    // Search in README auto-expands matching chapters and shows match count.
    const search = readme.getByRole("searchbox", { name: "Search in README" });
    await search.fill("soundfonts");
    await readme.getByText(/spatial audio with custom soundfonts/).waitFor();
    await readme.getByText(/1 match found in README/).waitFor();
    await readme.getByRole("button", { name: "Clear README search" }).click();
    assert.equal(await search.inputValue(), "");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Manage combines My Installation, Saves, Library Entry, and Releases with Expand notes modal; Discover apps show Releases tab", async () => {
  const longRelease = {
    id: "release_2.0.0",
    version: "2.0.0",
    releasedAt: Date.UTC(2026, 11, 18),
    prerelease: false,
    notes: "## Major Highlights\n\n- Added full 4K texture pack support\n- Rewrote audio mixer for low latency",
    assets: [{ id: "asset_win", filename: "port-2.0.0-win.zip", os: "windows", architecture: "x64", url: "https://example.test/win.zip", checksum: SHA }],
  };
  const s = await openApp({
    state: {
      library: [{ id: ID, slug: "test-port", addedAt: 1 }],
      installs: { [ID]: { version: "2.0.0", releaseId: "release_2.0.0", folder: "test-port", executables: [], releasedAt: Date.UTC(2026, 11, 18) } },
    },
    config: { os: "windows", arch: "x64", appsDir: "C:\\Games\\Quiver" },
    prepare: (api) => {
      api.setReleases("test-port", [longRelease]);
    },
  });
  try {
    const { page } = s;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.getByRole("tab", { name: "Manage" }).click();

    // No disabled placeholder checkboxes ("Allow multiple installations" etc.).
    assert.equal(await page.locator('.my-installation input[type="checkbox"][disabled]').count(), 0);

    // Collapsible Updates, Setup, and Saves accordions all open cleanly.
    const accordions = page.locator(".my-installation .manage-accordion");
    await accordions.getByRole("button", { name: "Updates" }).click();
    await page.getByLabel(/Update method/).waitFor();
    await accordions.getByRole("button", { name: "Setup" }).click();
    await page.getByRole("button", { name: "Mods" }).waitFor();
    await accordions.getByRole("button", { name: "Saves" }).click();
    await page.locator(".saves-panel").waitFor();

    // Library Entry card shows Consoles & Playlists.
    await page.locator(".library-entry-card .field-label", { hasText: "Playlists" }).waitFor();

    // Releases column lets player expand a release and open full-width release notes dialog.
    await page.locator(".release-section .release-summary", { hasText: "2.0.0" }).click();
    await page.locator(".release-notes-expand").click();
    const notesDialog = page.locator('[role="dialog"].changelog');
    await notesDialog.waitFor();
    await notesDialog.getByText(/Rewrote audio mixer for low latency/).waitFor();
    await notesDialog.getByRole("button", { name: "Close" }).click();
    await notesDialog.waitFor({ state: "detached" });

    // An app in Discover (not in library or installed) shows a standalone Releases tab instead of Manage.
    await page.getByRole("button", { name: "Discover" }).first().click();
    await page.locator('article[data-slug="test-remake"] .card-open').first().click();
    await page.getByRole("tab", { name: /^Releases/ }).waitFor();
    assert.equal(await page.getByRole("tab", { name: "Manage" }).count(), 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Reviews shows Overall health + My review + Ideas & issues on the right rail, collapsible Filters, and keeps Discussions separate", async () => {
  const s = await openApp({
    state: {
      library: [{ id: ID, slug: "test-port", addedAt: 1 }],
      installs: { [ID]: { version: "1.0.0", releaseId: "release_test-port_1.0.0", folder: "test-port", executables: [] } },
    },
  });
  try {
    const { page } = s;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.getByRole("tab", { name: /Reviews/ }).click();

    // Right rail has Overall health, My review, and Ideas & issues — and NO Easy setup card.
    const feedback = page.locator("section.feedback");
    await feedback.locator(".how-it-runs").getByText(/Overall health/i).waitFor();
    await feedback.getByText(/My review/i).waitFor();
    const ideas = feedback.locator(".ideas-issues-card");
    await ideas.waitFor();
    const issueLink = ideas.getByRole("link", { name: "Open an issue" });
    assert.match(await issueLink.getAttribute("href"), /\/issues$/);
    assert.equal(await feedback.getByText(/EZ setup|Share your setup/i).count(), 0, "Easy setup prompt does not live in Reviews");

    // Overall health only informs; the results are chosen over the list, always in sight. Filters holds the others: its
    // number leaves the result out, and right-clicking it clears them.
    assert.equal(await feedback.locator(".how-it-runs button").count(), 0);
    const filtersBtn = feedback.getByRole("button", { name: /^Filters/ });
    assert.equal(await filtersBtn.getAttribute("aria-expanded"), "false");
    const results = feedback.getByRole("group", { name: "Filter feedback by result" });
    await results.getByRole("button", { name: /Runs great/ }).click();
    assert.doesNotMatch(await filtersBtn.innerText(), /\d/);
    await filtersBtn.click();
    assert.equal(await results.count(), 1, "not in the panel too");
    await feedback.getByRole("button", { name: "With note" }).click();
    assert.match(await filtersBtn.innerText(), /1/);
    await filtersBtn.click({ button: "right" });
    assert.doesNotMatch(await filtersBtn.innerText(), /\d/);
    assert.equal(await results.getByRole("button", { name: /^All/ }).getAttribute("aria-pressed"), "true");

    // Discussions remains its own top-level tab.
    await page.getByRole("tab", { name: /Discussions/ }).click();
    assert.equal(await page.getByRole("tab", { name: /Discussions/ }).getAttribute("aria-selected"), "true");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Setup ends on Community links with zero Patreon/donation copy and opens external links via native openUrl", async () => {
  const s = await openApp({
    state: { settings: { setupDone: false } },
    config: { os: "windows", arch: "x64" },
  });
  try {
    const { page } = s;
    const setup = page.getByRole("dialog", { name: "Set up Quiver Launcher" });
    await setup.waitFor();
    await page.getByLabel("Setup steps").getByRole("button", { name: "Community" }).click();
    await setup.getByRole("heading", { name: "You're all set" }).waitFor();
    assert.equal(await setup.getByText(/Patreon|Donate/i).count(), 0);
    await setup.getByRole("button", { name: /Discord/ }).click();
    await s.until(() => s.app.execute(() => window.__calls.some((c) => c.cmd === "open_url" && c.args?.url?.includes("discord"))));
    await setup.getByRole("button", { name: /For developers/ }).click();
    await s.until(() => s.app.execute(() => window.__calls.some((c) => c.cmd === "open_url" && c.args?.url === "https://quiverlauncher.com/developer")));
    await setup.getByRole("button", { name: "Start using Quiver" }).click();
    await setup.waitFor({ state: "detached" });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("App updates banner Choose… opens Settings directly to the visible App updates section in 3-column layout", async () => {
  const s = await openApp({
    state: {
      library: [{ id: ID, slug: "test-port", addedAt: 1 }],
      settings: { setupDone: true, telemetryNoticeSeen: true, oldLibraryNoticeSeen: true, copyFoldersAsked: true, appUpdatesAsked: false },
    },
    config: { os: "windows", arch: "x64" },
  });
  try {
    const { page } = s;
    await page.setViewportSize({ width: 1500, height: 900 });
    const banner = page.locator(".app-updates-notice");
    await banner.waitFor();
    await banner.getByRole("button", { name: /Choose/ }).click();
    await page.locator(".settings-page").waitFor();
    await page.getByRole("radio", { name: /Wait 48 hours/ }).waitFor({ state: "visible" });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Library Entry scales cleanly with many playlists/tags, never overflows actions, deduplicates catalog tags, and manages playlists via searchable popover", async () => {
  const s = await openApp({
    state: {
      library: [{ id: ID, slug: "test-port", addedAt: 1, overrides: { tags: ["Favorites", "Co-op"] } }],
      installs: { [ID]: { version: "2.0.0", releaseId: "r1", folder: "test-port", executables: ["TestPort.exe"] } },
      collections: [
        { key: "p1", name: "Harbour Masters", tags: [], consoles: [], apps: [ID], order: 0 },
        { key: "p2", name: "Zelda", tags: [], consoles: [], apps: [], order: 1 },
        { key: "p3", name: "N64 Recomps", tags: [], consoles: [], apps: [], order: 2 },
        { key: "p4", name: "GameCube", tags: [], consoles: [], apps: [], order: 3 },
        { key: "p5", name: "PS1 Classics", tags: [], consoles: [], apps: [], order: 4 },
        { key: "p6", name: "Wii Favorites", tags: [], consoles: [], apps: [], order: 5 },
        { key: "p7", name: "Weekend Backlog", tags: [], consoles: [], apps: [], order: 6 },
      ],
    },
    prepare: (api) => {
      api.setEntry("test-port", {
        tags: [
          "source-port",
          "Source port",
          "Zelda",
          "Nintendo",
          "Widescreen",
          "Ultrawide",
          "Increased Internal Resolution",
          "Unlocked Framerate",
          "Controller Support",
          "Mod Support",
        ],
      });
    },
  });
  try {
    const { page } = s;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.getByRole("tab", { name: /Manage/ }).click();
    const card = page.locator(".library-entry-card");
    await card.waitFor();

    // Remove from library button never clips or overflows horizontally.
    const removeBtn = card.getByRole("button", { name: "Remove from library…" });
    await removeBtn.waitFor();
    const overflow = await removeBtn.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    assert.equal(overflow, false, "Remove from library button must not overflow");

    // Playlists: only active membership shows inline; other 6 live in the searchable popover.
    await card.getByRole("button", { name: "Remove from playlist Harbour Masters" }).waitFor();
    assert.equal(await card.getByRole("button", { name: "Remove from playlist Weekend Backlog" }).count(), 0);

    await card.getByRole("button", { name: "Add to playlist" }).click();
    const popover = page.getByRole("group", { name: "Add to playlist" });
    await popover.waitFor();
    await popover.getByRole("searchbox", { name: "Filter playlists" }).fill("Backlog");
    await popover.getByRole("checkbox", { name: "Weekend Backlog" }).click();
    await popover.getByRole("textbox", { name: "New playlist" }).fill("Speedruns");
    await popover.getByRole("button", { name: "Add" }).click();
    await page.keyboard.press("Escape");
    await card.getByRole("button", { name: "Remove from playlist Weekend Backlog" }).waitFor();
    await card.getByRole("button", { name: "Remove from playlist Speedruns" }).waitFor();

    // Catalog tags: "source-port" + "Source port" deduplicated into one "Source port" chip; collapsed past 6.
    assert.equal(await card.getByRole("button", { name: "Hide the catalog's tag Source port on this app" }).count(), 1);
    assert.equal(await card.getByRole("button", { name: "Hide the catalog's tag Source-Port on this app" }).count(), 0);
    await card.getByRole("button", { name: /\+3 more/ }).click();
    await card.getByRole("button", { name: "Hide the catalog's tag Mod Support on this app" }).waitFor();

    // Hiding a deduplicated catalog tag hides all raw variants and exposes Restore hidden.
    await card.getByRole("button", { name: "Hide the catalog's tag Source port on this app" }).click();
    await card.getByRole("button", { name: "Show the catalog's tag Source port on this app" }).waitFor();
    await card.getByRole("button", { name: "Restore hidden" }).click();
    await card.getByRole("button", { name: "Hide the catalog's tag Source port on this app" }).waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Reviews uses balanced 2-column masonry without stretching short cards, clamps long notes, and paginates without infinite vertical growth", async () => {
  const baseAt = Date.UTC(2026, 11, 15, 12, 0);
  const longBody =
    "Runs perfectly on my hardware with 4x internal resolution and 4K texture pack. Playing with 60 FPS interpolation is awesome and should have been the default from day one. Any minor audio hitches were completely solved in the newest release and every dungeon runs locked at 60 FPS without any drops at all.";
  const seeded = [
    { id: "rev-1", userId: "u1", author: "LongReviewer", result: "runs", body: longBody, platform: "windows", version: "v2.0.3", createdAt: baseAt, specs: { osVersion: "Windows 11", cpu: "i7-12700K", gpu: "RTX 3070", ramGb: 16 }, specsPublic: true },
    { id: "rev-2", userId: "u2", author: "RatingOnlyUser", result: "runs", body: "", platform: "windows", version: "v2.0.3", createdAt: baseAt - 1000, specs: { osVersion: "Windows 11", cpu: "Ultra 7", gpu: "RX 9070 XT", ramGb: 16 }, specsPublic: true },
    ...Array.from({ length: 10 }, (_, idx) => ({
      id: `rev-${idx + 3}`,
      userId: `u${idx + 3}`,
      author: `Player${idx + 3}`,
      result: "runs",
      body: idx % 2 === 0 ? `Great port review number ${idx + 3}.` : "",
      platform: "windows",
      version: "v2.0.3",
      createdAt: baseAt - (idx + 2) * 1000,
    })),
  ];
  const s = await openApp({
    state: {
      library: [{ id: ID, slug: "test-port", addedAt: 1 }],
      installs: { [ID]: { version: "2.0.3", releaseId: "r1", folder: "test-port", executables: [] } },
    },
    prepare: (api) => {
      api.setEntry("test-port", { recommended: 12, reportIssues: 0, reportMinor: 0, reportBroken: 0 });
    },
  });
  try {
    const { page } = s;
    await page.route("**/api/v1/apps/test-port/reviews**", (route) => {
      const u = new URL(route.request().url());
      const offset = Number(u.searchParams.get("cursor") || 0);
      const items = seeded.slice(offset, offset + 10);
      const isDone = offset + 10 >= seeded.length;
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ items, isDone, nextCursor: isDone ? null : String(offset + 10) }),
      });
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.getByRole("tab", { name: /Reviews/ }).click();
    const feedback = page.locator("section.feedback");
    await feedback.getByText("LongReviewer").waitFor();

    // Only 8 reviews render on page 1 (bounded height, top stationary pager).
    assert.equal(await feedback.locator("article.review").count(), 8);
    await feedback.getByText("1 / 2").waitFor();

    // Long review clamps behind Read more, and adjacent rating-only card stays compact (not stretched to match).
    const longCard = feedback.locator("article.review", { hasText: "LongReviewer" });
    const ratingOnlyCard = feedback.locator("article.review", { hasText: "RatingOnlyUser" });
    await longCard.getByRole("button", { name: "Read more" }).click();
    await longCard.getByRole("button", { name: "Show less" }).waitFor();
    const [longBox, shortBox] = await Promise.all([longCard.boundingBox(), ratingOnlyCard.boundingBox()]);
    assert.ok(longBox.height - shortBox.height > 60, `short card (${shortBox.height}px) must not stretch to match long card (${longBox.height}px)`);

    // Stationary top pager advances to page 2 (remaining 4 reviews) with zero vertical shift and zero bottom whitespace.
    const topNext = feedback.getByRole("button", { name: "Next page", exact: true });
    const topBefore = await topNext.boundingBox();
    await topNext.click();
    await feedback.getByText("2 / 2").waitFor();
    await feedback.getByText("Player12").waitFor();
    assert.equal(await feedback.locator("article.review").count(), 4);
    const topAfter = await topNext.boundingBox();
    assert.ok(Math.abs(topAfter.y - topBefore.y) <= 2, `top pagination shifted vertically (${topBefore.y} -> ${topAfter.y})`);
    await feedback.getByRole("button", { name: "Previous page", exact: true }).click();
    await feedback.getByText("1 / 2").waitFor();
    assert.equal(await feedback.locator("article.review").count(), 8);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
