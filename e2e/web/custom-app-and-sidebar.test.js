/**
 * Manually added repository apps & List/Sidebar top area:
 * - Custom repo apps place their repository link & upstream metadata in APP DETAILS (no stray `.app-links` in `.detail-bar`),
 *   cache README fetches without re-fetching on re-renders, fall back to the repo description when there is no README,
 *   and provide an on-demand Releases tab.
 * - The List/Sidebar library view places Filters (funnel + badge) inside the search bar, gives Search its own full-width
 *   row when narrow (<460px) and merges it with quick toggles when wide (>=460px), and shows the app count + fold-all button.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(stop);

test("custom repo app shows APP DETAILS, cached README, author byline, and Releases tab without repo link in detail-bar", async () => {
  let readmeCalls = 0;
  let infoCalls = 0;
  const s = await openApp({
    width: 1440,
    height: 900,
    state: {
      settings: { library: { layout: "sidebar" } },
      library: [
        {
          id: "github:someone/homebrew",
          slug: "",
          addedAt: Date.now() - 3600_000,
          custom: { provider: "github", repository: "someone/homebrew", name: "Homebrew Port" },
        },
      ],
      installs: {},
    },
  });
  try {
    const { page } = s;
    await page.route("https://api.github.com/repos/someone/homebrew", (route) => {
      infoCalls++;
      return route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*" },
        json: {
          description: "Native PC port built from scratch.",
          owner: { login: "someone" },
          stargazers_count: 1540,
          license: { spdx_id: "MIT", name: "MIT License" },
          homepage: "https://homebrew.example.org",
          pushed_at: "2026-11-15T00:00:00Z",
        },
      });
    });
    await page.route("https://api.github.com/repos/someone/homebrew/readme", (route) => {
      readmeCalls++;
      return route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "text/plain" },
        body: "# Homebrew Port\n\nWelcome to the native PC port!",
      });
    });
    await page.route("https://api.github.com/repos/someone/homebrew/releases?**", (route) =>
      route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*" },
        json: [
          {
            tag_name: "v1.4.0",
            draft: false,
            prerelease: false,
            published_at: "2026-11-10T00:00:00Z",
            body: "Added controller rumble support.",
            assets: [
              {
                id: 101,
                name: "homebrew-windows-x64.zip",
                browser_download_url: "https://github.com/someone/homebrew/releases/download/v1.4.0/homebrew-windows-x64.zip",
                size: 12 * 1024 * 1024,
              },
            ],
          },
        ],
      }),
    );

    const url = page.url();
    await page.goto("about:blank");
    s.errors.length = 0;
    readmeCalls = 0;
    infoCalls = 0;
    await page.goto(url);
    await page.locator(".app-page").waitFor();

    // No stray .app-links row inside .detail-bar.
    assert.equal(await page.locator(".detail-bar .app-links").count(), 0);

    // README renders from GitHub and author + APP DETAILS populate.
    await s.until(async () => (await page.locator(".readme").innerText()).includes("Welcome to the native PC port!"));
    await s.until(async () => (await page.locator(".project-details").innerText()).includes("1.5K"));

    const heroText = await page.locator(".app-hero").innerText();
    assert.match(heroText, /by\s+someone/i);

    const detailsText = await page.locator(".project-details").innerText();
    assert.match(detailsText, /Stars on GitHub/i);
    assert.match(detailsText, /MIT/);
    assert.match(detailsText, /homebrew\.example\.org/);
    assert.match(detailsText, /someone\/homebrew/);

    // Manage tab loads releases from GitHub on demand in its Releases column.
    await page.getByRole("tab", { name: /Manage/ }).click();
    await s.until(async () => (await page.locator(".release-section").innerText()).includes("v1.4.0"));
    await page.locator(".release-summary", { hasText: "v1.4.0" }).click();
    const releaseText = await page.locator(".release-section").innerText();
    assert.match(releaseText, /directly from GitHub/i);
    assert.match(releaseText, /Added controller rumble support/);

    // Switching back to Overview uses cached README & repo metadata (no extra GitHub calls).
    await page.getByRole("tab", { name: /Overview/ }).click();
    await s.until(async () => (await page.locator(".readme").innerText()).includes("Welcome to the native PC port!"));
    assert.equal(readmeCalls, 1, "README should only be fetched once and cached");
    assert.equal(infoCalls, 1, "Repository info should only be fetched once and cached");

    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("custom repo app without README falls back to upstream repository description", async () => {
  const s = await openApp({
    width: 1440,
    height: 900,
    state: {
      settings: { library: { layout: "sidebar" } },
      library: [
        {
          id: "github:someone/noreadme",
          slug: "",
          addedAt: Date.now() - 3600_000,
          custom: { provider: "github", repository: "someone/noreadme", name: "No Readme App" },
        },
      ],
      installs: {},
    },
  });
  try {
    const { page } = s;
    await page.route("https://api.github.com/repos/someone/noreadme", (route) =>
      route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*" },
        json: {
          description: "A compact tool with no README file.",
          owner: { login: "someone" },
        },
      }),
    );
    await page.route("https://api.github.com/repos/someone/noreadme/readme", (route) =>
      route.fulfill({ status: 404, headers: { "Access-Control-Allow-Origin": "*" }, body: "Not Found" }),
    );
    await page.route("https://api.github.com/repos/someone/noreadme/releases?**", (route) =>
      route.fulfill({ headers: { "Access-Control-Allow-Origin": "*" }, json: [] }),
    );

    const url = page.url();
    await page.goto("about:blank");
    s.errors.length = 0;
    await page.goto(url);
    await page.locator(".app-page").waitFor();
    await s.until(async () => (await page.locator(".readme").innerText()).includes("A compact tool with no README file."));

    const aboutText = await page.locator(".readme").innerText();
    assert.match(aboutText, /About this app/i);
    assert.match(aboutText, /View repository on GitHub/i);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("sidebar top area puts funnel Filters inside Search, stacks Search full-width when narrow, merges when wide, and shows count + fold all", async () => {
  const s = await openApp({
    width: 1440,
    height: 900,
    state: {
      settings: { library: { layout: "sidebar" }, librarySort: "played" },
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86_400_000 },
        { id: "entry_test-remake", slug: "test-remake", addedAt: Date.now() - 172_800_000 },
      ],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [], lastPlayed: Date.now() - 3_600_000, playTime: 600 },
      },
    },
  });
  try {
    const { page } = s;
    await page.locator(".sidebar-top").waitFor();

    // Group-by folder and Filters funnel both sit inside .sidebar-search.
    const searchBox = page.locator(".sidebar-search");
    const groupBtn = searchBox.locator("button.search-groups");
    const filterBtn = searchBox.locator("button.search-filters:not(.search-groups)");
    assert.equal(await groupBtn.count(), 1);
    assert.equal(await filterBtn.count(), 1);

    // At default narrow sidebar width, Search sits on its own row above quick toggles.
    const quickBar = page.locator(".sidebar-search-bar .sidebar-row-tools");
    const searchRect = await searchBox.boundingBox();
    const quickRect = await quickBar.boundingBox();
    assert.ok(searchRect && quickRect);
    assert.ok(searchRect.width >= 200, `Expected un-squished search bar, got width ${searchRect.width}`);
    assert.ok(searchRect.y + searchRect.height <= quickRect.y + 1, "Expected Search on its own row above quick toggles when narrow");

    // App count shows total, and filtering via Installed only updates count + funnel badge.
    const totalEl = page.locator(".sidebar-total");
    await s.until(async () => /2 apps/i.test(await totalEl.innerText()));
    await page.locator('.sidebar-top button[aria-label="Installed only"]').click();
    await s.until(async () => (await totalEl.innerText()).trim() === "1 / 2");
    assert.equal((await filterBtn.locator(".tool-count").innerText()).trim(), "1");

    // Funnel opens #library-filters panel cleanly, and Sections/Group-by is no longer duplicated inside Filters.
    await filterBtn.click();
    await page.locator("#library-filters").waitFor();
    assert.equal(await page.locator("#library-filters .sidebar-sections").count(), 0);
    await filterBtn.click();
    assert.equal(await page.locator("#library-filters").count(), 0);

    // Clicking the folder icon inside Search toggles grouping on (showing the group word) and off.
    await groupBtn.click();
    await s.until(async () => (await groupBtn.locator(".group-word").count()) === 1);

    // Right-clicking the folder icon opens List-appropriate group options (no Grid-only Group backgrounds/shadows).
    await page.locator('.sidebar-top button[aria-label="Installed only"]').click();
    await groupBtn.click({ button: "right" });
    const groupPanel = page.locator(".group-by-panel");
    await groupPanel.waitFor();
    const groupPanelText = await groupPanel.innerText();
    assert.match(groupPanelText, /Show group icons/i);
    assert.match(groupPanelText, /Shorten names/i);
    assert.match(groupPanelText, /Show number of titles/i);
    assert.ok(!/Group backgrounds/i.test(groupPanelText), "List mode should not show Grid-only Group backgrounds");
    assert.ok(!/Group shadows/i.test(groupPanelText), "List mode should not show Grid-only Group shadows");

    // Pick "Status" so there are multiple named groups ("Installed", "Not installed").
    await groupPanel.getByRole("button", { name: "Status" }).click();
    await page.locator(".sidebar-heading").first().waitFor();

    // Toggling "Show number of titles" and "Show group icons" updates sidebar headings live.
    await groupBtn.click({ button: "right" });
    await groupPanel.waitFor();
    assert.equal(await page.locator(".sidebar-heading .sidebar-count").count(), 0);
    await groupPanel.getByText("Show number of titles").click();
    await page.locator(".sidebar-heading .sidebar-count").first().waitFor();
    await groupPanel.getByText("Show number of titles").click();
    assert.equal(await page.locator(".sidebar-heading .sidebar-count").count(), 0);

    await groupPanel.getByText("Show group icons").click();
    await page.locator(".sidebar-heading .sidebar-group-icon").first().waitFor();
    await groupPanel.getByText("Show group icons").click();
    assert.equal(await page.locator(".sidebar-heading .sidebar-group-icon").count(), 0);
    await page.keyboard.press("Escape");

    // Right-clicking a sidebar group heading opens Group options with Pin, Collapse/Expand, and Show group options.
    await page.locator(".sidebar-heading").last().click({ button: "right" });
    const headingMenu = page.locator(".group-color-menu");
    await headingMenu.waitFor();
    assert.match(await headingMenu.innerText(), /Pin group to top/i);
    await headingMenu.getByRole("menuitem", { name: /Pin group to top/i }).click();
    await page.locator(".sidebar-heading .sidebar-group-pin").first().waitFor();

    // Turn grouping back off cleanly, then test Collapse / Expand all groups on date sections.
    await groupBtn.click();
    await s.until(async () => (await groupBtn.locator(".group-word").count()) === 0);

    // Collapse / Expand all groups button lives on the quick bar and folds/unfolds sections.
    const foldBtn = quickBar.locator("button.fold-all");
    await foldBtn.waitFor();
    await foldBtn.click();
    assert.equal(await page.locator(".sidebar-row").count(), 0, "All groups should collapse");
    await foldBtn.click();
    assert.equal(await page.locator(".sidebar-row").count(), 2, "All groups should expand");

    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("sidebar merges Search and quick toggles onto one row when sidebar is dragged wide", async () => {
  const s = await openApp({
    width: 1440,
    height: 900,
    state: {
      settings: { library: { layout: "sidebar" }, sidebarWidth: 500 },
      library: [{ id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86_400_000 }],
      installs: {},
    },
  });
  try {
    const { page } = s;
    await page.locator(".sidebar-top").waitFor();
    const searchRect = await page.locator(".sidebar-search").boundingBox();
    const quickRect = await page.locator(".sidebar-search-bar .sidebar-row-tools").boundingBox();
    assert.ok(searchRect && quickRect);
    assert.ok(Math.abs(searchRect.y - quickRect.y) < 8, "Expected Search and quick toggles on the same row when sidebar is wide");
    assert.ok(searchRect.x + searchRect.width <= quickRect.x + 2, "Expected quick toggles to the right of Search");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("app page Library back link is vertically centered with prev/next arrows, and keyboard/controller nav keeps focus on the same arrow", async () => {
  const s = await openApp({
    width: 1440,
    height: 900,
    state: {
      settings: { library: { layout: "grid" } },
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86_400_000 },
        { id: "entry_test-remake", slug: "test-remake", addedAt: Date.now() - 172_800_000 },
      ],
      installs: {},
    },
  });
  try {
    const { page } = s;
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.locator(".app-page").waitFor();

    // Vertical centering: back-link center matches prev/next arrow center.
    const backRect = await page.locator(".app-path .back-link").boundingBox();
    const nextBtn = page.locator('.app-path button[data-library-nav="next"]');
    const nextRect = await nextBtn.boundingBox();
    assert.ok(backRect && nextRect);
    const backMid = backRect.y + backRect.height / 2;
    const nextMid = nextRect.y + nextRect.height / 2;
    assert.ok(Math.abs(backMid - nextMid) <= 1.5, `Expected back-link mid (${backMid}) and next arrow mid (${nextMid}) to align vertically`);

    // Keyboard activation on Next keeps focus on Next on the sibling page.
    await nextBtn.focus();
    await page.keyboard.press("Enter");
    await s.until(async () => (await page.locator(".app-title h1").innerText()).trim() === "Test Remake");
    const activeAfterNext = await page.evaluate(() => document.activeElement?.getAttribute("data-library-nav"));
    assert.equal(activeAfterNext, "next", "Focus should stay on Next arrow after navigating forward");

    // Keyboard activation on Previous keeps focus on Previous on the sibling page.
    const prevBtn = page.locator('.app-path button[data-library-nav="prev"]');
    await prevBtn.focus();
    await page.keyboard.press("Enter");
    await s.until(async () => (await page.locator(".app-title h1").innerText()).trim() === "Test Port");
    const activeAfterPrev = await page.evaluate(() => document.activeElement?.getAttribute("data-library-nav"));
    assert.equal(activeAfterPrev, "prev", "Focus should stay on Previous arrow after navigating backward");

    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});


test("grid view with playlists panel on the left moves the search bar left when searchAlign is left", async () => {
  const s = await openApp({
    width: 1440,
    height: 900,
    state: {
      settings: { library: { layout: "grid", playlists: "side", searchAlign: "left" } },
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86_400_000 },
        { id: "entry_test-remake", slug: "test-remake", addedAt: Date.now() - 172_800_000 },
      ],
      installs: {},
    },
  });
  try {
    const { page } = s;
    await page.locator(".library-bar.with-panel.search-left").waitFor();
    const barRect = await page.locator(".library-bar.with-panel").boundingBox();
    const searchRect = await page.locator(".library-bar.with-panel .library-search").boundingBox();
    assert.ok(barRect && searchRect);
    assert.ok(
      Math.abs(searchRect.x - barRect.x) <= 2,
      `Expected left-aligned search (${searchRect.x}) to start at bar left edge (${barRect.x})`,
    );

    // Turning on grouping shows fold-all chevron cleanly spaced from the folder icon (no overlap).
    const groupBtn = page.locator(".library-bar .search-groups");
    await groupBtn.click();
    const foldSvg = page.locator(".library-bar .group-cluster .fold-all svg");
    const folderSvg = page.locator(".library-bar .group-cluster .search-groups svg");
    await foldSvg.waitFor();
    const foldRect = await foldSvg.boundingBox();
    const folderRect = await folderSvg.boundingBox();
    assert.ok(foldRect && folderRect);
    assert.ok(
      folderRect.x - (foldRect.x + foldRect.width) >= 6,
      `Expected clear spacing between fold chevron (${foldRect.x + foldRect.width}) and folder icon (${folderRect.x})`,
    );
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});


test("sticky search header backdrop toggles immediately on scroll down and scroll back to top without delay", async () => {
  const s = await openApp({
    width: 1280,
    height: 720,
    state: {
      library: Array.from({ length: 24 }, (_, i) => ({ id: `entry_app-${i + 1}`, slug: `app-${i + 1}`, addedAt: i + 1 })),
      settings: { library: { layout: "grid", stickySearch: true, playlists: "side" } },
    },
    prepare: (api) => api.addApps(24),
  });
  try {
    const { page } = s;
    await page.locator(".entry-card").nth(10).waitFor();
    await page.locator(".library-sticky-shade").waitFor({ state: "attached" });

    const opacityOf = () =>
      page.evaluate(() => Number(getComputedStyle(document.querySelector(".library-sticky-shade")).opacity));

    assert.equal(await opacityOf(), 0, "Shade should start hidden at top");

    // Scroll down past the sticky pin point and check opacity on the very next animation frame (no 150ms fade delay).
    const afterDown = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const main = document.querySelector(".shell > main");
          main.scrollTop = 360;
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(Number(getComputedStyle(document.querySelector(".library-sticky-shade")).opacity))),
          );
        }),
    );
    assert.equal(afterDown, 1, "Shade should snap to opaque immediately on scroll down");

    // Scroll back to top and check opacity disappears on the very next frame (no fade-out lag).
    const afterUp = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const main = document.querySelector(".shell > main");
          main.scrollTop = 0;
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(Number(getComputedStyle(document.querySelector(".library-sticky-shade")).opacity))),
          );
        }),
    );
    assert.equal(afterUp, 0, "Shade should clear immediately when scrolled back to top");

    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});


test("group by console maker keeps PlayStation as PlayStation (never PS1) even when Shorten names is enabled", async () => {
  const s = await openApp({
    width: 1440,
    height: 900,
    state: {
      settings: { groupBy: "maker", library: { layout: "sidebar", shortNames: true } },
      library: [{ id: "entry_app-1", slug: "app-1", addedAt: Date.now() - 86_400_000 }],
      installs: {},
    },
    prepare: (api) => {
      api.setConsoles([
        { id: "ps2", name: "PlayStation 2", brand: "PlayStation" },
        { id: "n64", name: "Nintendo 64", brand: "Nintendo" },
      ]);
      api.addApps(1, () => ({ consoles: ["ps2"] }));
    },
  });
  try {
    const { page } = s;
    await page.locator(".sidebar-heading-name").first().waitFor();
    const listHeading = (await page.locator(".sidebar-heading-name").first().innerText()).trim();
    assert.match(listHeading, /^PlayStation$/i, `Expected PlayStation maker heading in List view, got "${listHeading}"`);

    // Verify in Grid view too.
    await page.locator(".topbar .grid-button").click();
    await page.locator(".section-fold").first().waitFor();
    const gridHeading = (await page.locator(".section-fold").first().innerText()).trim();
    assert.match(gridHeading, /PlayStation/i, `Expected PlayStation maker heading in Grid view, got "${gridHeading}"`);
    assert.ok(!/\bPS1\b/i.test(gridHeading), `Maker heading should never shorten PlayStation to PS1, got "${gridHeading}"`);

    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("card menu and long Add to playlist submenu stay above controller hint bar with scrollable list and reachable New playlist input", async () => {
  const playlists = Array.from({ length: 18 }, (_, i) => ({
    key: `pl-${i + 1}`,
    name: `Playlist ${i + 1}`,
    tags: [],
    consoles: [],
    apps: [],
    order: i,
  }));
  const s = await openApp({
    width: 1280,
    height: 720,
    state: {
      library: Array.from({ length: 16 }, (_, i) => ({ id: `entry_app-${i + 1}`, slug: `app-${i + 1}`, addedAt: i + 1 })),
      collections: playlists,
      settings: { library: { layout: "grid" } },
    },
    prepare: (api) => api.addApps(16),
  });
  try {
    const { page, emit } = s;
    await page.locator(".entry-card").nth(10).waitFor();

    // Connect a controller so the bottom controller hint bar renders (--pad-hints > 0).
    await emit("pads", ["Xbox Controller"]);
    const hints = page.locator(".pad-hints");
    await hints.waitFor();
    await s.until(async () => {
      const box = await hints.boundingBox();
      return Boolean(box && box.height > 20);
    });
    const hintsBox = await hints.boundingBox();
    assert.ok(hintsBox && hintsBox.height > 20, "Controller hint bar should be visible");

    // Right-click a card in the lower portion of the viewport.
    const card = page.locator(".entry-card").nth(7);
    await card.scrollIntoViewIfNeeded();
    await card.click({ button: "right" });

    const panel = page.locator(".card-menu-panel");
    await panel.waitFor();

    // Expand More so the main card menu grows tall, and verify it re-clamps strictly above the controller hint bar.
    await panel.locator(".game-menu-more").click();
    const addBtn = panel.locator('[data-sub="add"]');
    await addBtn.waitFor();

    await s.until(async () => {
      const mBox = await panel.boundingBox();
      return Boolean(mBox && mBox.y + mBox.height <= hintsBox.y + 1);
    });
    const menuBox = await panel.boundingBox();
    assert.ok(menuBox && menuBox.y >= 7, `Main menu top (${menuBox?.y}) should stay on screen`);
    assert.ok(menuBox && menuBox.y + menuBox.height <= hintsBox.y + 1, `Main menu bottom (${menuBox?.y + menuBox?.height}) must stay above hint bar (${hintsBox.y})`);

    // Open the Add to playlist submenu (18 playlists + pinned New playlist footer).
    await addBtn.click();
    const sub = page.locator('.game-submenu[aria-label="Add to playlist"]');
    await sub.waitFor();

    await s.until(async () => {
      const sBox = await sub.boundingBox();
      return Boolean(sBox && sBox.height > 80 && sBox.y + sBox.height <= hintsBox.y + 1);
    });
    const subBox = await sub.boundingBox();
    assert.ok(subBox && subBox.y >= 7, `Submenu top (${subBox?.y}) should stay on screen`);
    assert.ok(subBox && subBox.y + subBox.height <= hintsBox.y + 1, `Submenu bottom (${subBox?.y + subBox?.height}) must stay above hint bar (${hintsBox.y})`);

    // Scrollable playlist list overflows internally while New playlist input stays pinned & clickable.
    const listScrollable = await sub.locator(".game-submenu-list").evaluate((el) => el.scrollHeight > el.clientHeight);
    assert.equal(listScrollable, true, "Long playlist list should scroll internally inside submenu");

    const input = sub.locator(".game-submenu-foot input.game-menu-new");
    const inputBox = await input.boundingBox();
    assert.ok(inputBox && inputBox.y + inputBox.height <= hintsBox.y + 1, `New playlist input (${inputBox?.y + inputBox?.height}) must stay above hint bar (${hintsBox.y})`);

    // Verify keyboard navigation inside the scrollable submenu moves through items cleanly.
    const firstPl = sub.locator('.game-submenu-list [role="menuitemcheckbox"]').first();
    await firstPl.focus();
    await page.keyboard.press("ArrowDown");
    const focusedText = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? "");
    assert.equal(focusedText, "Playlist 2", "ArrowDown should move focus inside scrollable submenu list");

    // Click and submit a new playlist from the pinned footer.
    await input.click();
    await input.fill("My Favorites");
    await page.keyboard.press("Enter");
    await sub.locator('[role="menuitemcheckbox"]', { hasText: "My Favorites" }).waitFor();

    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("main content overlay scrollbar stays visible on scrollable pages and immediately recovers after closing a modal overlay", async () => {
  const s = await openApp({
    width: 1280,
    height: 720,
    state: {
      library: Array.from({ length: 48 }, (_, i) => ({ id: `entry_app-${i + 1}`, slug: `app-${i + 1}`, addedAt: i + 1 })),
      settings: { library: { layout: "grid" } },
    },
    prepare: (api) => api.addApps(48),
  });
  try {
    const { page } = s;
    await page.locator(".entry-card").nth(10).waitFor();

    const bar = page.locator(".page-scrollbar");
    await s.until(async () => await bar.isVisible());
    const initial = await bar.boundingBox();
    assert.ok(initial && initial.height >= 40, `Expected visible scrollbar thumb >= 40px, got ${JSON.stringify(initial)}`);
    const zIndex = await bar.evaluate((el) => Number(getComputedStyle(el).zIndex));
    assert.ok(zIndex >= 9, `Scrollbar z-index (${zIndex}) should sit above sticky search header (6)`);

    // Scroll to middle and bottom and verify the compositor-driven thumb tracks proportionally.
    await page.evaluate(() => {
      const m = document.querySelector(".shell > main");
      m.scrollTop = Math.round((m.scrollHeight - m.clientHeight) / 2);
    });
    await s.until(async () => {
      const mid = await bar.boundingBox();
      return Boolean(mid && mid.y > initial.y + 100);
    });
    const midBox = await bar.boundingBox();

    await page.evaluate(() => {
      const m = document.querySelector(".shell > main");
      m.scrollTop = m.scrollHeight;
    });
    await s.until(async () => {
      const end = await bar.boundingBox();
      return Boolean(end && midBox && end.y > midBox.y + 100);
    });
    const endBox = await bar.boundingBox();
    assert.ok(endBox && endBox.y + endBox.height <= 720, `Scrollbar bottom (${endBox?.y + endBox?.height}) must stay inside viewport`);

    // Scroll back to top and verify it returns to initial y.
    await page.evaluate(() => {
      const m = document.querySelector(".shell > main");
      m.scrollTop = 0;
    });
    await s.until(async () => {
      const back = await bar.boundingBox();
      return Boolean(back && Math.abs(back.y - initial.y) <= 2);
    });

    // Switch to List layout, open a modal overlay (which locks main overflow: hidden), then close it.
    await page.locator(".topbar .layout-button").click();
    await page.locator(".library-sidebar").waitFor();
    // Ensure main content in List view is taller than the viewport so it scrolls.
    await page.evaluate(() => {
      const pane = document.querySelector(".library-pane");
      if (pane) pane.style.minHeight = "1400px";
    });
    await s.until(async () => await bar.isVisible());

    // Open Add an app modal overlay -> scrollbar hides; close with Escape -> scrollbar recovers immediately without scrolling.
    await page.locator(".sidebar-foot button").first().click();
    await page.locator(".overlay").waitFor();
    await s.until(async () => !(await bar.isVisible()));

    await page.keyboard.press("Escape");
    await page.locator(".overlay").waitFor({ state: "detached" });
    await s.until(async () => await bar.isVisible());

    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("library search accepts rapid typing smoothly, debounces filtering, keeps open sidebar app stable, and clears immediately", async () => {
  const count = 100;
  const s = await openApp({
    width: 1280,
    height: 720,
    state: {
      library: Array.from({ length: count }, (_, i) => ({ id: `entry_app-${i + 1}`, slug: `app-${i + 1}`, addedAt: i + 1 })),
      settings: { library: { layout: "sidebar" } },
    },
    prepare: (api) => api.addApps(count),
  });
  try {
    const { page } = s;
    await page.locator(".sidebar-row").nth(20).waitFor();
    const initialHeading = (await page.locator(".library-pane h1").first().textContent())?.trim();
    assert.ok(initialHeading, "sidebar has an open app page");

    const input = page.locator(".sidebar-search input");
    await input.click();
    await input.pressSequentially("App 42", { delay: 10 });
    assert.equal(await input.inputValue(), "App 42", "every character appears immediately in the search field");

    // After the 150ms debounce, the sidebar narrows cleanly to App 42 while keeping the open app page stable.
    await s.until(async () => (await page.locator(".sidebar-row").count()) === 1);
    assert.equal(await page.locator(".sidebar-row").first().getAttribute("data-slug"), "app-42");
    assert.equal((await page.locator(".library-pane h1").first().textContent())?.trim(), initialHeading, "open app page does not thrash while typing in search");

    // Clicking Clear immediately restores all 100 apps (virtualized in the sidebar DOM).
    await page.locator(".sidebar-search .search-clear").click();
    assert.equal(await input.inputValue(), "");
    await s.until(async () => (await page.locator(".sidebar-total").textContent())?.trim() === `${count} apps`);
    const renderedRows = await page.locator(".sidebar-row").count();
    assert.ok(renderedRows > 15 && renderedRows < count, `expected virtualized sidebar rows (got ${renderedRows} of ${count})`);

    // Switch to Grid layout and verify rapid typing + Enter flush + Clear works identically there too.
    await page.locator(".topbar .layout-button").click();
    const gridInput = page.locator(".library-bar .library-search input");
    await gridInput.waitFor();
    await gridInput.click();
    await gridInput.pressSequentially("App 77", { delay: 10 });
    await page.keyboard.press("Enter");
    await s.until(async () => (await page.locator("article[data-slug]").count()) === 1);
    assert.equal(await page.locator("article[data-slug]").first().getAttribute("data-slug"), "app-77");
    await page.locator(".library-bar .library-search .search-clear").click();
    await s.until(async () => (await page.locator("article[data-slug]").count()) === count);

    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
