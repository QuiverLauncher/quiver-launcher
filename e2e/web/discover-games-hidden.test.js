/**
 * Discover's Games view leaves out what the Apps view does (issue 897): a game
 * whose every app the player hid, and one with an app in the library, until
 * the notes under the grid (or the filters) show them again.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(() => stop());

const state = {
  // Tampered Port's only app hidden; Test Port's game has test-port (in the library) and test-remake.
  settings: { browseHidden: [{ id: "entry_tampered-port", slug: "tampered-port" }] },
  library: [{ id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 }],
  installs: { "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [], lastPlayed: Date.now() - 3600_000, playTime: 5400 } },
};

test("the Games view hides hidden games and those in the library, and shows them again when asked", async () => {
  const s = await openApp({ state });
  const { page } = s;
  const game = (slug) => page.locator(`[data-game-card="${slug}"]`);
  try {
    await page.getByRole("button", { name: /^Discover ?\d*$/ }).click();
    await page.getByRole("button", { name: "Games", exact: true }).click();
    const inLibrary = page.locator(".owned-note, .empty", { hasText: "1 game here is already in your library." });
    const hidden = page.locator(".owned-note, .empty", { hasText: "1 game here is hidden." });
    await inLibrary.waitFor();
    await hidden.waitFor();
    assert.equal(await game("test-port").count(), 0, "a game with an app in the library is left out");
    assert.equal(await game("tampered-port").count(), 0, "a game whose every app is hidden is left out");

    await inLibrary.getByRole("button", { name: "Show it" }).click();
    await game("test-port").locator(".cover-badge", { hasText: /in library/i }).waitFor();
    await hidden.getByRole("button", { name: "Show it" }).click();
    await game("tampered-port").locator(".cover-badge", { hasText: /hidden/i }).waitFor();
  } finally {
    await s.close();
  }
});
