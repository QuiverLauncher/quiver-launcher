/**
 * End-to-end tests for Genre filtering across Discover (Apps & Games views),
 * clickable Game page genre chips, Library local Genre filter, and Library Group by genre.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(() => stop());

const state = {
  library: [
    { id: "entry_test-port", slug: "test-port", addedAt: 3 },
    { id: "entry_tampered-port", slug: "tampered-port", addedAt: 2 },
  ],
  collections: [],
};

test("Library filters by Genre locally and supports Group by genre", async () => {
  const s = await openApp({ state });
  const { page } = s;
  try {
    await page.locator("article[data-slug='test-port']").waitFor();
    await page.locator("article[data-slug='tampered-port']").waitFor();

    const shownSlugs = () =>
      page.locator("article[data-slug]").evaluateAll((all) => all.map((a) => a.dataset.slug));

    // Selecting a genre with no matching items still keeps all other genres selectable.
    await page.getByRole("button", { name: "Filters", exact: true }).click();
    await page.getByRole("button", { name: /^Genre/ }).click();
    await page.getByRole("menuitemcheckbox", { name: "Fighting" }).click();
    await s.until(async () => (await shownSlugs()).length === 0);
    assert.ok((await page.getByRole("menuitemcheckbox").count()) > 5, "all genres remain listed when selection has 0 results");
    await page.getByRole("menuitemcheckbox", { name: "Fighting" }).click();

    // Filter Library by Genre: RPG -> only Tampered Port.
    await page.getByRole("menuitemcheckbox", { name: "RPG" }).click();
    await page.keyboard.press("Escape");

    await s.until(async () => {
      const slugs = await shownSlugs();
      return slugs.length === 1 && slugs[0] === "tampered-port";
    });

    // Clear filters -> both cards return -> Group by genre creates Adventure and RPG sections.
    const clearAll = page.getByRole("button", { name: "Clear all" });
    if (await clearAll.count()) await clearAll.click();
    await s.until(async () => (await shownSlugs()).length === 2);

    await page.getByRole("button", { name: /Group by|No groups/i }).first().click({ button: "right" });
    await page.getByRole("button", { name: "Group by genre" }).click();

    await s.until(async () => {
      const headings = await page.locator(".group-heading, h2").allTextContents();
      return headings.some((h) => h.includes("Adventure")) && headings.some((h) => h.includes("RPG"));
    });
  } finally {
    await s.close();
  }
});

test("Discover filters by Genre and clicking a Game page genre chip jumps to filtered Discover", async () => {
  // More than a page of apps, so the filter is the site's to answer.
  const s = await openApp({ state: { library: [], collections: [] }, prepare: (api) => api.addApps(30, () => ({ consoles: ["n64"], genres: ["rpg"] })) });
  const { page } = s;
  try {
    // Filter Discover by Horror -> only Test Port and Test Remake.
    await page.getByRole("button", { name: /^Genre/ }).click();
    await page.getByRole("menuitemcheckbox", { name: "Horror" }).click();
    await page.keyboard.press("Escape");

    await s.until(async () => {
      const reqs = s.api.apiRequests();
      return reqs.some((r) => /[?&]genre=horror\b/.test(r));
    });
    await s.until(async () => {
      const slugs = await page.locator("article[data-slug]").evaluateAll((all) => all.map((a) => a.dataset.slug));
      return slugs.includes("test-port") && !slugs.includes("tampered-port");
    });

    // Switch to Games view and open Test Port's Game page (has 2 apps), then click its Horror chip.
    await page.getByRole("button", { name: "Games", exact: true }).click();
    await page.getByRole("button", { name: "Test Port (original)" }).click();

    const horrorChip = page.locator(".game-page").getByRole("button", { name: "Horror" });
    await horrorChip.waitFor();
    await horrorChip.click();

    // Clicking the chip closes GamePage and lands on Discover filtered by Horror.
    await page.locator(".game-page").waitFor({ state: "detached" });
    await s.until(async () => {
      const hasChip = await page.getByRole("button", { name: /Genre: Horror|Horror/ }).count();
      const hasGame = await page.getByRole("button", { name: "Test Port (original)" }).count();
      return hasChip > 0 && hasGame > 0;
    });
    assert.ok(s.api.apiRequests().some((r) => /\/api\/v1\/games-catalog\?.*genre=horror\b/.test(r)));
  } finally {
    await s.close();
  }
});
