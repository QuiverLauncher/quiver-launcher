/**
 * Multi-game packs and multi-console editions end-to-end:
 * - Library Look "Multi-game apps" (One card | Smart | Every game)
 * - Auto-splitting small packs (<=3 games) and compact handling of large packs (4+ games) under Smart mode
 * - App Page "Includes N games" grid: direct per-game Play passing `portGameId`, pinning to Library, and shared-pack Uninstall warning
 * - Single-game `edition_of` console edition chooser dialog
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(stop);

const countryGames = [
  { id: "dkcr", slug: "dkcr", title: "Donkey Kong Country Returns HD", portGameId: "dkcr" },
  { id: "dkctf", slug: "dkctf", title: "Donkey Kong Country: Tropical Freeze", portGameId: "dkctf" },
];
const countryManifest = {
  kind: "pack",
  games: [
    { id: "dkcr", name: "Donkey Kong Country Returns HD", console: "switch", hasArgs: true, inputs: [], saves: [], editions: [] },
    { id: "dkctf", name: "Donkey Kong Country: Tropical Freeze", console: "switch", hasArgs: true, inputs: [], saves: [], editions: [] },
  ],
};

const g1rGames = [
  { id: "pk-red", slug: "pk-red", title: "Pokemon Red", portGameId: "red" },
  { id: "pk-blue", slug: "pk-blue", title: "Pokemon Blue", portGameId: "blue" },
  { id: "pk-yellow", slug: "pk-yellow", title: "Pokemon Yellow", portGameId: "yellow" },
  { id: "pk-gold", slug: "pk-gold", title: "Pokemon Gold", portGameId: "gold" },
];
const g1rManifest = {
  kind: "pack",
  games: [
    { id: "red", name: "Pokemon Red", console: "gb", hasArgs: true, inputs: [], saves: [], editions: [] },
    { id: "blue", name: "Pokemon Blue", console: "gb", hasArgs: true, inputs: [], saves: [], editions: [] },
    { id: "yellow", name: "Pokemon Yellow", console: "gb", hasArgs: true, inputs: [], saves: [], editions: [] },
    { id: "gold", name: "Pokemon Gold", console: "gbc", hasArgs: true, inputs: [], saves: [], editions: [] },
  ],
};

const editionsManifest = {
  kind: "editions",
  games: [
    {
      id: "sw",
      name: "Dual Console Port",
      console: "switch",
      hasArgs: true,
      inputs: [],
      saves: [],
      editions: [
        { id: "sw", name: "Switch Edition", console: "switch", hasArgs: true, inputs: [], saves: [] },
        { id: "ps4", name: "PS4 Complete Edition", console: "ps4", hasArgs: true, inputs: [], saves: [] },
      ],
    },
  ],
};

test("Smart splits small packs, keeps large packs compact, and Library Look switches One card / Smart / Every game", async () => {
  const own = await openApp({
    state: {
      settings: { library: { byGame: true, nameOrder: "game" } },
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: 2 },
        { id: "entry_test-remake", slug: "test-remake", addedAt: 1 },
      ],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] },
        "entry_test-remake": { version: "1.0.0", folder: "test-remake", executables: [] },
      },
      portManifestGames: {
        "test-port": countryManifest,
        "test-remake": g1rManifest,
      },
    },
    prepare: (api) => {
      const origin = new URL(api.api).origin;
      const g1rWithArt = g1rGames.map((g, i) => ({
        ...g,
        art: i === 0 ? `${origin}/art/test-remake-header.png` : `${origin}/art/${g.slug}.png`,
      }));
      api.setEntry("test-port", { projectName: "Country-Box", games: countryGames });
      api.setEntry("test-remake", {
        projectName: "G1R Deluxe",
        games: g1rWithArt,
      });
    },
  });
  try {
    const { page } = own;
    await page.locator(".library-grid article").first().waitFor();
    // Under Smart default: 2 cards from Country-Box + 1 pack card for G1R Deluxe = 3 cards.
    await own.until(() => page.locator(".library-grid article").count().then((n) => n === 3));
    const smartText = await page.locator(".library-grid").textContent();
    assert.ok(smartText.includes("Donkey Kong Country Returns HD"));
    assert.ok(smartText.includes("Donkey Kong Country: Tropical Freeze"));
    assert.ok(smartText.includes("G1R Deluxe"));
    assert.ok(smartText.includes("4 games"));
    // Unsplit G1R Deluxe card shows a 4-game collage instead of just Pokemon Red's cover.
    const collageSrcs = await page
      .locator('article[data-slug="test-remake"] .pack-collage img')
      .evaluateAll((imgs) => imgs.map((i) => i.getAttribute("src")));
    assert.equal(collageSrcs.length, 4);
    assert.ok(collageSrcs.some((s) => s?.endsWith("/art/pk-blue.png")));

    // Open Library Look -> Card shape and switch Multi-game apps to One card, then Every game.
    await page.getByRole("button", { name: /^Library look/ }).first().click();
    const panel = page.locator(".view-panel:has(.view-section)");
    await panel.waitFor();
    const shapeHead = panel.locator(".view-section[data-section='card-shape'] > .view-section-head");
    if ((await shapeHead.getAttribute("aria-expanded")) !== "true") {
      await shapeHead.click();
      await page.waitForTimeout(250);
    }
    const shapeBody = panel.locator(".view-section[data-section='card-shape'] > .view-section-body");
    await shapeBody.getByRole("button", { name: "One card", exact: true }).click();
    await own.until(() => page.locator(".library-grid article").count().then((n) => n === 2));

    await shapeBody.getByRole("button", { name: "Every game", exact: true }).click();
    await own.until(() => page.locator(".library-grid article").count().then((n) => n === 6));
    // Every split game renders its own box art rather than repeating Pokemon Red's art.
    const redArt = await page.locator('.library-grid article', { hasText: "Pokemon Red" }).locator("img").first().getAttribute("src");
    const blueArt = await page.locator('.library-grid article', { hasText: "Pokemon Blue" }).locator("img").first().getAttribute("src");
    const goldArt = await page.locator('.library-grid article', { hasText: "Pokemon Gold" }).locator("img").first().getAttribute("src");
    assert.ok(redArt?.endsWith("/art/test-remake-header.png"), `expected red art, got ${redArt}`);
    assert.ok(blueArt?.endsWith("/art/pk-blue.png"), `expected blue art, got ${blueArt}`);
    assert.ok(goldArt?.endsWith("/art/pk-gold.png"), `expected gold art, got ${goldArt}`);
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("App Page IncludedGamesGrid plays a sub-game with portGameId, pins it to Library, and warns on shared Uninstall", async () => {
  const own = await openApp({
    state: {
      settings: { library: { byGame: true, nameOrder: "game" } },
      library: [{ id: "entry_test-remake", slug: "test-remake", addedAt: 1 }],
      installs: {
        "entry_test-remake": { version: "1.0.0", folder: "test-remake", executables: [] },
      },
      portManifestGames: { "test-remake": g1rManifest },
    },
    prepare: (api) => {
      api.setEntry("test-remake", { projectName: "G1R Deluxe", games: g1rGames });
    },
  });
  try {
    const { page } = own;
    await page.locator('article[data-slug="test-remake"] .card-open').first().click();
    const grid = page.locator(".included-games");
    await grid.waitFor();
    assert.ok((await grid.textContent()).includes("Includes 4 games"));

    // Launch Pokemon Gold directly from IncludedGamesGrid and verify portGameId reaches Tauri launch.
    const goldCard = grid.locator(".included-game-card", { hasText: "Pokemon Gold" });
    await goldCard.getByRole("button", { name: "Play" }).click();
    await own.until(() =>
      page.evaluate(() => window.__calls.some((c) => c.cmd === "launch" && c.args?.launch?.portGameId === "gold")),
    );

    // Pin Pokemon Gold to the library shelf, then return to Library and verify both G1R Deluxe and Pokemon Gold appear.
    await goldCard.getByRole("button", { name: "Show Pokemon Gold in library" }).click();
    // Also verify Uninstall warns about all 4 included games.
    await page.getByRole("button", { name: "Uninstall" }).click();
    const dialog = page.locator(".uninstall-prompt");
    await dialog.waitFor();
    assert.ok((await dialog.textContent()).includes("This removes all 4 games included in this pack."));
    await dialog.getByRole("button", { name: "Cancel" }).click();

    await page.getByRole("button", { name: /^Library/ }).first().click();
    await own.until(() => page.locator(".library-grid article").count().then((n) => n === 2));
    const libText = await page.locator(".library-grid").textContent();
    assert.ok(libText.includes("Pokemon Gold"));
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("the included games stay in their box, above what's under it, even where WebKit makes the box's grid taller than what's in it", async () => {
  const own = await openApp({
    state: { library: [{ id: "entry_test-remake", slug: "test-remake", addedAt: 1 }] },
    prepare: (api) => api.setEntry("test-remake", { projectName: "G1R Deluxe", games: g1rGames }),
  });
  try {
    await own.page.locator('article[data-slug="test-remake"] .card-open').first().click();
    await own.page.locator(".included-game-card").first().waitFor();
    for (const width of [1720, 1280, 760]) {
      await own.page.setViewportSize({ width, height: 860 });
      // macOS 14's WebKit lays the rows out in a taller grid than the one it then draws. The WebKit here doesn't, so
      // the second time the grid is made taller by hand, and the games are still to end where the box did.
      for (const taller of [0, 600]) {
        const at = await own.page.evaluate((taller) => {
          const box = document.querySelector(".included-games");
          box.style.height = "";
          const end = box.getBoundingClientRect().bottom;
          if (taller) box.style.height = `${box.offsetHeight + taller}px`;
          return { end, games: box.lastElementChild.getBoundingClientRect().bottom };
        }, taller);
        assert.ok(at.games <= at.end, `at ${width}${taller ? ", taller" : ""}: the games end at ${at.games}, their box at ${at.end}`);
      }
    }
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("edition_of port prompts Which edition do you have and launches the chosen edition", async () => {
  const own = await openApp({
    state: {
      settings: { library: { byGame: true } },
      library: [{ id: "entry_test-port", slug: "test-port", addedAt: 1 }],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] },
      },
      portManifestGames: { "test-port": editionsManifest },
    },
    prepare: (api) => {
      api.setEntry("test-port", { projectName: "Dual Console Port" });
    },
  });
  try {
    const { page } = own;
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.locator(".app-actions").first().waitFor();
    await page.locator(".app-actions").getByRole("button", { name: /^Play/ }).first().click();
    await page.getByText("Which edition do you have?").waitFor();
    await page.getByRole("button", { name: /PS4 Complete Edition/ }).click();
    await own.until(() =>
      page.evaluate(() => window.__calls.some((c) => c.cmd === "launch" && c.args?.launch?.portGameId === "ps4")),
    );
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("catalog multi-game ports without recomplauncher.json split and stack into one card per game", async () => {
  const oracleGames = [
    { id: "ooa", slug: "oracle-of-ages", title: "The Legend of Zelda: Oracle of Ages" },
    { id: "oos", slug: "oracle-of-seasons", title: "The Legend of Zelda: Oracle of Seasons" },
  ];
  const own = await openApp({
    state: {
      settings: { library: { byGame: true, nameOrder: "game" } },
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: 2 },
        { id: "entry_test-remake", slug: "test-remake", addedAt: 1 },
      ],
      installs: {},
    },
    prepare: (api) => {
      const origin = new URL(api.api).origin;
      const withArt = oracleGames.map((g) => ({ ...g, art: `${origin}/art/${g.slug}.png` }));
      api.setEntry("test-port", { projectName: "Oracle Portable", games: withArt });
      api.setEntry("test-remake", { projectName: "Oracles Decomp", games: withArt });
    },
  });
  try {
    const { page } = own;
    await page.locator(".library-grid article").first().waitFor();
    // Both 2-game ports split and stack into 2 combined game cards (Oracle of Ages + Oracle of Seasons), each with 2 ways to play.
    await own.until(() => page.locator(".library-grid article").count().then((n) => n === 2));
    const agesCard = page.locator('.library-grid article[data-game="oracle-of-ages"]');
    const seasonsCard = page.locator('.library-grid article[data-game="oracle-of-seasons"]');
    await agesCard.waitFor();
    await seasonsCard.waitFor();
    assert.ok((await agesCard.textContent()).includes("2 ways to play"));
    assert.ok((await seasonsCard.textContent()).includes("2 ways to play"));
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("Show as Games switches port cards to original game artwork and names in one click, and Show as Apps restores port art", async () => {
  const own = await openApp({
    state: {
      settings: { library: { byGame: false, nameOrder: "app", artSource: "app" } },
      library: [{ id: "entry_test-port", slug: "test-port", addedAt: 1 }],
      installs: {},
    },
  });
  try {
    const { page } = own;
    const card = page.locator('article[data-slug="test-port"]');
    await card.waitFor();
    // In Apps mode: shows the port's own box art (test-port-capsule.png) and port name.
    assert.ok((await card.locator("img").first().getAttribute("src"))?.endsWith("/art/test-port-capsule.png"));
    assert.ok((await card.textContent()).includes("Test Port"));

    // Open Library Look -> Card shape and click Show as: Games.
    await page.getByRole("button", { name: /^Library look/ }).first().click();
    const panel = page.locator(".view-panel:has(.view-section)");
    await panel.waitFor();
    const shapeHead = panel.locator(".view-section[data-section='card-shape'] > .view-section-head");
    if ((await shapeHead.getAttribute("aria-expanded")) !== "true") {
      await shapeHead.click();
      await page.waitForTimeout(250);
    }
    const shapeBody = panel.locator(".view-section[data-section='card-shape'] > .view-section-body");
    await shapeBody.getByRole("button", { name: "Games", exact: true }).click();
    // Card now displays the original game's artwork (capsule.png) and game title.
    await own.until(() =>
      page
        .locator(".library-grid article img")
        .first()
        .getAttribute("src")
        .then((src) => Boolean(src?.endsWith("/art/capsule.png"))),
    );
    assert.ok((await page.locator(".library-grid article").first().textContent()).includes("Test Port (original)"));

    // Clicking Show as: Apps restores the port's own artwork.
    await shapeBody.getByRole("button", { name: "Apps", exact: true }).click();
    await own.until(() =>
      page
        .locator(".library-grid article img")
        .first()
        .getAttribute("src")
        .then((src) => Boolean(src?.endsWith("/art/test-port-capsule.png"))),
    );
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});
