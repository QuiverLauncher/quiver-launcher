/**
 * The Previous and Next arrows on an app's page (issues 550 and 935): through the list the page was opened from, as
 * it was on the screen, in its order and never out of its group, rather than the whole library by the apps' names.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(stop);

// [app, game, consoles], in no order of their own. The apps' names order nothing as the games' names do: by app name,
// EmblemWeave is followed by Emperor Reborn, a PC game, and Killzone's ports go 10, 2, 3, 1.
const APPS = [
  ["Omen", "Killzone 3", ["ps3"]],
  ["EmblemWeave", "Fire Emblem: Fortune's Weave", ["switch2", "pc"]],
  ["Emperor Reborn", "Emperor: Battle for Dune", ["pc"]],
  ["Bullet", "Killzone 10", ["ps3"]],
  ["Zeta Houses", "Fire Emblem: Three Houses", ["switch2"]],
  ["Valkyrie", "Killzone", ["ps3"]],
  ["Anvil", "Fire Emblem Engage", ["switch2"]],
  ["Helghast", "Killzone 2", ["ps3"]],
];
const CONSOLES = [
  { id: "pc", name: "PC", brand: "OtherPlatforms" },
  { id: "ps3", name: "PlayStation 3", brand: "PlayStation" },
  { id: "switch2", name: "Nintendo Switch 2", brand: "Nintendo" },
];
const id = (app) => `entry_app-${APPS.findIndex(([name]) => name === app) + 1}`;
const KILLZONE = ["Valkyrie", "Helghast", "Omen", "Bullet"];

const prepare = (api) => {
  api.setConsoles(CONSOLES);
  api.addApps(APPS.length, (i) => {
    const [projectName, title, consoles] = APPS[i];
    // The newest is the first listed, for Discover, which shows the newest first.
    return { name: projectName, projectName, consoles, tags: consoles, games: [{ id: `game_${i}`, slug: `game-${i}`, title }], addedAt: Date.now() - i * 1000 };
  });
};
const library = APPS.map(([name], i) => ({ id: id(name), slug: `app-${i + 1}`, addedAt: Date.now() - (i + 1) * 60_000 }));
const open = (settings = {}, { prepare: made = prepare, ...more } = {}) =>
  openApp({ width: 1440, height: 900, prepare: made, state: { library, installs: {}, settings: { librarySort: "game", ...settings }, ...more } });

const arrow = (page, way) => page.locator(`.app-path button[data-library-nav="${way}"]`);
const card = (page, name) => page.locator("article.entry-card:visible", { hasText: name }).first().locator(".card-open");

/** The app pages gone through: the one showing, then each after a press of the arrow. */
async function walk(s, way, presses) {
  const title = s.page.locator(".app-page:visible .app-title h1");
  const names = [(await title.innerText()).trim()];
  for (let i = 0; i < presses; i++) {
    await arrow(s.page, way).click();
    await s.until(async () => (await title.innerText()).trim() !== names.at(-1));
    names.push((await title.innerText()).trim());
  }
  return names;
}

test("grouped by console: the next game of the same console, by game name, and round again at the group's end", async () => {
  const s = await open({ groupBy: "console" });
  try {
    const { page } = s;
    await card(page, "EmblemWeave").click();
    // Also a PC game: opened from Switch 2, it stays there.
    assert.deepEqual(await walk(s, "next", 3), ["EmblemWeave", "Zeta Houses", "Anvil", "EmblemWeave"]);
    assert.deepEqual(await walk(s, "prev", 2), ["EmblemWeave", "Anvil", "Zeta Houses"]);
    await page.locator(".app-path .back-link").click();
    // The only one of its group has nowhere to go.
    await card(page, "Emperor Reborn").click();
    await page.locator(".app-page").waitFor();
    assert.equal(await arrow(page, "next").count(), 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a searched library: only what the search found, a numbered series in its numbers' order", async () => {
  const s = await open({ library: { nameOrder: "game" } });
  try {
    const { page } = s;
    await page.locator(".library-search input").fill("killzone");
    await s.until(async () => (await page.locator("article.entry-card:visible").count()) === 4);
    await card(page, "Valkyrie").click();
    // Named as the cards are: by the game here.
    await s.until(async () => (await arrow(page, "next").getAttribute("aria-label")) === "Next app: Killzone 2");
    assert.equal(await arrow(page, "prev").getAttribute("aria-label"), "Previous app: Killzone 10");
    assert.deepEqual(await walk(s, "next", 4), [...KILLZONE, "Valkyrie"]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a playlist by console, in the order the library is sorted", async () => {
  const playlist = { key: "ps3", name: "PS3", tags: [], consoles: ["ps3"], apps: [], order: 0 };
  const s = await open({ librarySort: "added" }, { collections: [playlist] });
  try {
    const { page } = s;
    await page.locator('nav.playlists .playlist-tab[data-playlist] > button', { hasText: "PS3" }).click();
    await s.until(async () => (await page.locator("article.entry-card:visible").count()) === 4);
    await card(page, "Omen").click();
    assert.deepEqual(await walk(s, "next", 4), ["Omen", "Bullet", "Valkyrie", "Helghast", "Omen"]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a page not opened from a list has no arrows", async () => {
  const s = await open();
  try {
    const { page } = s;
    await page.evaluate(() => (window.__links ??= []).push({ kind: "app", slug: "app-2" }));
    await s.emit("open-links", null);
    await page.locator(".app-page .app-title", { hasText: "EmblemWeave" }).waitFor();
    assert.equal(await arrow(page, "next").count(), 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Discover: through a search's results, and through the shelf a card is on", async () => {
  const s = await open({}, { library: [], prepare: (api) => (prepare(api), api.addApps(4)) });
  try {
    const { page } = s;
    // A shelf of its front page, in its own order.
    const shelf = page.locator(".discover .shelf", { hasText: "New in the catalog" }).first();
    const named = () => shelf.locator("article.entry-card .card-title").allInnerTexts();
    await s.until(async () => (await named()).length > 3);
    const shown = (await named()).map((n) => n.trim());
    await shelf.locator(".card-open").first().click();
    assert.deepEqual(await walk(s, "next", 3), shown.slice(0, 4));
    await page.locator(".app-path .back-link").click();

    await page.locator(".browse-bar input").fill("app");
    await s.until(async () => (await page.locator("article.entry-card:visible").count()) === 4);
    const found = (await page.locator("article.entry-card:visible .card-title").allInnerTexts()).map((n) => n.trim());
    await page.locator("article.entry-card:visible .card-open").first().click();
    assert.deepEqual(await walk(s, "next", 4), [...found, found[0]]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a game's apps on one card: one step for the card, whichever of them was opened", async () => {
  const s = await open({ library: { byGame: true, nameOrder: "game" } }, {
    prepare: (api) => {
      prepare(api);
      // A second way to play Killzone 2.
      api.setEntry("app-1", { games: [{ id: "game_7", slug: "game-7", title: "Killzone 2" }] });
    },
  });
  try {
    const { page } = s;
    await page.locator(".library-search input").fill("killzone");
    await s.until(async () => (await page.locator("article.entry-card:visible").count()) === 3);
    // Opened with the keys, the card lists its apps.
    await card(page, "Killzone 2").press("Enter");
    await page.locator(".port-panel .port-open", { hasText: "Omen" }).click();
    await page.locator(".app-page .app-title", { hasText: "Omen" }).waitFor();
    assert.deepEqual(await walk(s, "next", 3), ["Omen", "Bullet", "Valkyrie", "Omen"]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Discover with more of the list to come: the arrows stop at its first and last card so far", async () => {
  const s = await open({}, { library: [], prepare: (api) => api.addApps(40, (i) => ({ addedAt: Date.now() - i * 1000 })) });
  try {
    const { page } = s;
    await page.locator(".browse-bar input").fill("app");
    const cards = page.locator("article.entry-card:visible");
    await s.until(async () => (await cards.count()) === 24 && (await cards.first().innerText()).includes("App 1"));
    await cards.first().locator(".card-open").click();
    await arrow(page, "next").waitFor();
    assert.ok(await arrow(page, "prev").isDisabled());
    assert.ok(await arrow(page, "next").isEnabled());
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

/** Hides the app showing from the library, on its Manage tab, or shows it there again. */
async function toggleInLibrary(page, name) {
  await page.locator(".app-page:visible .detail-tabs").getByText("Manage", { exact: true }).click();
  await page.locator(".app-page:visible").getByRole("button", { name, exact: true }).click();
}

test("an app hidden from its page is passed over, unless shown again, and its own page keeps its place", async () => {
  const s = await open({ library: { nameOrder: "game" } });
  try {
    const { page } = s;
    await page.locator(".library-search input").fill("killzone");
    await s.until(async () => (await page.locator("article.entry-card:visible").count()) === 4);
    await card(page, "Valkyrie").click();
    await toggleInLibrary(page, "Hide from library");
    await toggleInLibrary(page, "Show in library");
    assert.deepEqual(await walk(s, "next", 1), ["Valkyrie", "Helghast"]);
    assert.deepEqual(await walk(s, "prev", 1), ["Helghast", "Valkyrie"]);
    await toggleInLibrary(page, "Hide from library");
    assert.equal(await arrow(page, "next").getAttribute("aria-label"), "Next app: Killzone 2");
    assert.equal(await arrow(page, "prev").getAttribute("aria-label"), "Previous app: Killzone 10");
    assert.deepEqual(await walk(s, "next", 1), ["Valkyrie", "Helghast"]);
    assert.equal(await arrow(page, "prev").getAttribute("aria-label"), "Previous app: Killzone 10");
    assert.deepEqual(await walk(s, "next", 3), ["Helghast", "Omen", "Bullet", "Helghast"]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("the Hidden tab and Show hidden keep their hidden apps in the arrows", async () => {
  const hidden = ["Valkyrie", "Helghast", "Omen"].map(id);
  const s = await open({ hidden, library: { nameOrder: "game" } });
  try {
    const { page } = s;
    await page.locator("nav.playlists button", { hasText: "Hidden (3)" }).click();
    await s.until(async () => (await page.locator("article.entry-card:visible").count()) === 3);
    await card(page, "Valkyrie").click();
    assert.deepEqual(await walk(s, "next", 3), ["Valkyrie", "Helghast", "Omen", "Valkyrie"]);
    await page.locator(".app-path .back-link").click();
    await page.locator("nav.playlists button", { hasText: "All" }).click();
    await page.locator(".library-search input").fill("killzone 2");
    await page.getByRole("button", { name: "Show hidden apps" }).click();
    await page.locator(".library-search input").fill("killzone");
    await s.until(async () => (await page.locator("article.entry-card:visible").count()) === 4);
    await card(page, "Bullet").click();
    await toggleInLibrary(page, "Hide from library");
    assert.deepEqual(await walk(s, "next", 1), ["Bullet", "Valkyrie"]);
    assert.deepEqual(await walk(s, "prev", 1), ["Valkyrie", "Bullet"]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a game's card with its opened app hidden: its other app is the step", async () => {
  const s = await open({ library: { byGame: true, nameOrder: "game" } }, {
    prepare: (api) => {
      prepare(api);
      api.setEntry("app-1", { games: [{ id: "game_7", slug: "game-7", title: "Killzone 2" }] });
    },
  });
  try {
    const { page } = s;
    await page.locator(".library-search input").fill("killzone");
    await s.until(async () => (await page.locator("article.entry-card:visible").count()) === 3);
    await card(page, "Killzone 2").press("Enter");
    await page.locator(".port-panel .port-open", { hasText: "Omen" }).click();
    await page.locator(".app-page .app-title", { hasText: "Omen" }).waitFor();
    await toggleInLibrary(page, "Hide from library");
    assert.deepEqual(await walk(s, "next", 1), ["Omen", "Bullet"]);
    assert.deepEqual(await walk(s, "prev", 2), ["Bullet", "Helghast", "Valkyrie"]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

const gamesView = async (page) => page.getByRole("button", { name: "Games", exact: true }).click();

test("Discover's Games view: through the cards that open an app, past those that open a game's page", async () => {
  const s = await open({}, { library: [], prepare: (api) => api.addApps(4) });
  try {
    const { page } = s;
    await gamesView(page);
    const cards = page.locator("[data-game-card]");
    await s.until(async () => (await cards.count()) === 6);
    // Test Port's game, the first card, has two apps: going round passes over it.
    assert.equal(await cards.first().getAttribute("data-game-card"), "test-port");
    await page.locator('[data-game-card="app-1"] button.card-open').click();
    await page.locator(".app-page .app-title", { hasText: "App 1" }).waitFor();
    assert.equal(await arrow(page, "next").getAttribute("aria-label"), "Next app: App 2 (original)");
    assert.deepEqual(await walk(s, "next", 5), ["App 1", "App 2", "App 3", "App 4", "Tampered Port", "App 1"]);
    await page.locator(".app-path .back-link").click();
    await cards.first().locator("button.card-open").click();
    await page.locator("section.game-page").waitFor();
    assert.equal(await arrow(page, "next").count(), 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Discover's Games view: an app not loaded yet comes when its arrow is pressed, or says why it didn't", async () => {
  const s = await open({}, { library: [], prepare: (api) => api.addApps(40) });
  try {
    const { page } = s;
    await gamesView(page);
    // More to come: the arrows stop at the first card, as in the Apps view.
    await s.until(async () => (await page.locator("[data-game-card]").count()) >= 24);
    await page.locator('[data-game-card="tampered-port"] button.card-open').click();
    await arrow(page, "next").waitFor();
    assert.ok(await arrow(page, "prev").isDisabled());
    await page.locator(".app-path .back-link").click();
    // App 30 on are past the first page of apps, so nothing has asked for them.
    await page.locator(".browse-bar input").fill("app 3");
    await s.until(async () => (await page.locator("[data-game-card]").count()) === 11);
    await page.locator('[data-game-card="app-30"] button.card-open').click();
    await page.locator(".app-page .app-title", { hasText: "App 30" }).waitFor();
    assert.deepEqual(await walk(s, "next", 2), ["App 30", "App 31", "App 32"]);
    await page.route(/app-33/, (route) => route.abort());
    await arrow(page, "next").click();
    await page.getByText("Couldn't reach quiverlauncher.com. Check your connection and try again.").waitFor();
    assert.deepEqual(await walk(s, "prev", 1), ["App 32", "App 31"]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
