/**
 * End-to-end checks for PR #687 features: Simple (Single row) layout, Group options (single row groups, backgrounds,
 * shadows, right-click menu), and per-layout settings overrides in Settings.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(() => stop());

const now = Date.now();
const library = [
  { id: "entry_test-port", slug: "test-port", addedAt: now - 3000 },
  { id: "entry_test-remake", slug: "test-remake", addedAt: now - 2000 },
  { id: "entry_second-game", slug: "second-game", addedAt: now - 1000 },
];
const installs = {
  "entry_test-port": { dir: "/apps/test-port", version: "1.0.0", installedAt: now - 5000, lastPlayed: now - 4000, executables: ["test-port"] },
};

test("Simple layout grows one card at a time, shifts following cards, hides Group by, and toggles back via the top bar", async () => {
  const s = await openApp({ state: { library, installs } });
  const { page } = s;
  try {
    await page.locator(".library-grid .entry-card").first().waitFor();
    const rowButton = page.locator(".topbar .row-button");
    await rowButton.click();

    const row = page.locator(".group-row.bottom-row");
    await row.waitFor();
    assert.equal(await rowButton.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator('.library-bar button[aria-label^="Group by"]').count(), 0, "Group by is hidden in Simple layout");

    const cards = row.locator(".library-grid > .entry-card");
    assert.ok((await cards.count()) >= 2, "at least two cards in the row");
    await s.until(async () => (await cards.nth(0).getAttribute("data-grown")) !== null);
    assert.equal(await cards.nth(0).getAttribute("data-after-grown"), null);
    assert.notEqual(await cards.nth(1).getAttribute("data-after-grown"), null);

    // Focusing the second card grows it and clears data-after-grown on it.
    await cards.nth(1).locator(".card-open").focus();
    await s.until(async () => (await cards.nth(1).getAttribute("data-grown")) !== null);
    assert.equal(await cards.nth(0).getAttribute("data-grown"), null);
    assert.equal(await cards.nth(1).getAttribute("data-after-grown"), null);
    if ((await cards.count()) >= 3) assert.notEqual(await cards.nth(2).getAttribute("data-after-grown"), null);

    // Clicking the Simple top bar button again returns to Grid.
    await rowButton.click();
    await row.waitFor({ state: "detached" });
    assert.equal(await rowButton.getAttribute("aria-pressed"), "false");
  } finally {
    await s.close();
  }
});

test("Group options: left-click toggles Console grouping with its word in the search bar, right-click opens options for single row groups, backgrounds and shadows", async () => {
  const s = await openApp({ state: { library, installs } });
  const { page } = s;
  try {
    await page.locator(".library-grid .entry-card").first().waitFor();
    const groupBtn = page.locator('.library-bar .search button[aria-label="Group by"]');
    // Left-click turns groups on (Console by default) and shows the grouping word in the search bar.
    await groupBtn.click();

    await page.locator(".console-section").first().waitFor();
    assert.match((await page.locator(".library-bar .group-cluster .group-word").textContent()) ?? "", /Console/);
    // New groupings start folded; expand the first group so its cards and row render.
    await page.locator(".console-section > h2 > .section-fold").first().click();

    // Right-clicking the group button opens the Group options menu.
    await page.locator(".library-bar .group-cluster .group-by-toggle > button").click({ button: "right" });
    const panel = page.locator(".menu.group-by-panel");
    await panel.waitFor();

    await panel.getByRole("checkbox", { name: "Single row groups" }).click();
    await s.until(async () => (await page.locator(".console-section > .group-row").count()) > 0);

    await panel.getByRole("checkbox", { name: "Group backgrounds" }).click();
    await s.until(async () => (await page.locator(".console-section.boxed").count()) > 0);

    await panel.getByRole("checkbox", { name: "Group shadows" }).click();
    await s.until(async () => (await page.locator(".console-section.boxed.shadowed").count()) > 0);
  } finally {
    await s.close();
  }
});

test("Per-layout settings in Settings → Navigation let Simple override Mouse horizontal scrolling without changing Global", async () => {
  const s = await openApp({ state: { library, installs } });
  const { page } = s;
  try {
    await page.locator(".topbar button[aria-label='Settings']").click();
    await page.locator(".settings-nav").waitFor();
    await page.locator('.settings-nav button', { hasText: "Navigation" }).click();

    // Open Mouse if folded (3-column or 2-column folded mode).
    const mouseSide = page.locator(".settings-side-item", { hasText: "Mouse" });
    if (await mouseSide.count()) await mouseSide.first().click();
    else {
      const mouseHead = page.locator('section[aria-label="Mouse"] > h3');
      if ((await mouseHead.getAttribute("aria-expanded")) === "false") await mouseHead.click();
    }

    const picker = page.locator('.layout-pick[aria-label="Settings for"]');
    await picker.waitFor();

    // Pick Simple in the per-layout picker and set Card by card.
    const simpleBtn = picker.locator('button[aria-label*="Simple"]');
    await simpleBtn.click();
    assert.equal(await simpleBtn.getAttribute("aria-pressed"), "true");

    const cardByCard = page.locator(".settings-pane .segmented button", { hasText: "Card by card" });
    const entireRow = page.locator(".settings-pane .segmented button", { hasText: "Entire row" });
    await cardByCard.click();
    assert.equal(await cardByCard.getAttribute("aria-pressed"), "true");
    await page.locator(".settings-pane .custom-dot").first().waitFor();

    // Switching back to Global leaves Global on Entire row.
    const globalBtn = picker.locator('button[aria-label*="Global"]');
    await globalBtn.click();
    assert.equal(await entireRow.getAttribute("aria-pressed"), "true");
    assert.equal(await cardByCard.getAttribute("aria-pressed"), "false");
  } finally {
    await s.close();
  }
});
