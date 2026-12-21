/**
 * Discover's Games view (Apps | Games toggle):
 * - Switching to Games hides the app shelves and displays grouped game cards.
 * - Clicking a multi-port game opens its Game page comparing all ways to play.
 * - Clicking a single-port game goes directly to that app's page.
 * - Searching in Games mode filters games and responds promptly.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(() => stop());

test("Discover Games view opens Game page for multi-port games and App page directly for single-port games", async () => {
  const s = await openApp();
  const { page } = s;
  try {
    await page.getByRole("button", { name: "Discover" }).first().click();
    const gamesToggle = page.getByRole("button", { name: "Games", exact: true });
    await gamesToggle.waitFor();
    await gamesToggle.click();
    assert.equal(await gamesToggle.getAttribute("aria-pressed"), "true");

    // Multi-port game (Test Port (original): test-port + test-remake) shows 2 ways to play.
    const multiCard = page.locator('[data-game-card="test-port"]');
    await multiCard.waitFor();
    assert.equal(await multiCard.getAttribute("data-app-count"), "2");

    // Single-port game (Tampered Port (original): tampered-port) shows 1 port.
    const singleCard = page.locator('[data-game-card="tampered-port"]');
    await singleCard.waitFor();
    assert.equal(await singleCard.getAttribute("data-app-count"), "1");

    // Clicking the multi-port game opens the Game page.
    await multiCard.locator("button.card-open").click();
    const gamePage = page.locator('section.game-page[data-game="test-port"]');
    await gamePage.waitFor();
    assert.match((await gamePage.getByRole("heading", { level: 1 }).textContent()) ?? "", /Test Port/i);

    // Going back restores Games view, and clicking the single-port game goes straight to the App page.
    await gamePage.locator("button.back-link").click();
    await singleCard.waitFor();
    await singleCard.locator("button.card-open").click();
    await page.locator("section.app-page:not(.game-page)").waitFor();
    assert.match(
      (await page.locator("section.app-page:not(.game-page) h1").textContent()) ?? "",
      /Tampered Port/i,
    );

    // Back again, search in Games mode filters to matching games.
    await page.locator("section.app-page:not(.game-page) button.back-link").click();
    await multiCard.waitFor();
    const searchInput = page.getByRole("textbox", { name: "Search the catalog" });
    await searchInput.fill("tampered");
    await s.until(() =>
      page
        .locator('[data-game-card="test-port"]')
        .count()
        .then((n) => n === 0),
    );
    assert.equal(await singleCard.count(), 1);

    // Switching back to Apps restores the normal Apps view.
    await searchInput.fill("");
    const appsToggle = page.getByRole("button", { name: "Apps", exact: true });
    await appsToggle.click();
    assert.equal(await appsToggle.getAttribute("aria-pressed"), "true");
    await page.locator('[data-slug="test-port"]').first().waitFor();
  } finally {
    await s.close();
  }
});
