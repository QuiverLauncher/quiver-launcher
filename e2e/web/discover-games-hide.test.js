/**
 * Discover's Games view and the filters that hide apps (issue 897): a game goes once every way to play it is in the
 * library or hidden, counts only the ways left when some are, and comes back with the filters off. A page whose games
 * are all left out doesn't stop the list there.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(() => stop());

const mine = (slug) => ({ id: `entry_${slug}`, slug, addedAt: Date.now() - 86400_000 });
const hid = (slug) => ({ id: `entry_${slug}`, slug });

/** Discover, with these apps in the library and these hidden. */
async function openDiscover(library, hidden, prepare) {
  const s = await openApp({ state: { settings: { browseHidden: hidden.map(hid) }, library: library.map(mine) }, prepare });
  await s.page.getByRole("button", { name: /^Discover ?\d*$/ }).click();
  return s;
}

/** Its Games view. */
async function openGames(library, hidden, prepare) {
  const s = await openDiscover(library, hidden, prepare);
  await s.page.getByRole("button", { name: "Games", exact: true }).click();
  const game = (slug) => s.page.locator(`[data-game-card="${slug}"]`);
  return { ...s, game, note: (text) => s.page.locator("p", { hasText: text }) };
}

test("a game whose only app is in the library is hidden, and shows with its badge when the library's apps do", async () => {
  const s = await openGames(["tampered-port"], []);
  try {
    await s.game("test-port").waitFor();
    assert.equal(await s.game("tampered-port").count(), 0);
    await s.note("1 app here is already in your library.").getByRole("button", { name: "Show it" }).click();
    await s.game("tampered-port").locator(".cover-badge", { hasText: /in library/i }).waitFor();
    await s.page.getByRole("button", { name: "Hide them" }).click();
    await s.game("tampered-port").waitFor({ state: "detached" });
  } finally {
    await s.close();
  }
});

test("a game goes when one of its apps is in the library and the other is hidden, and one filter off brings back that way alone", async () => {
  const s = await openGames(["test-port"], ["test-remake"]);
  try {
    await s.game("tampered-port").waitFor();
    assert.equal(await s.game("test-port").count(), 0);
    await s.note("1 app here is hidden.").getByRole("button", { name: "Show it" }).click();
    await s.game("test-port").locator(".cover-badge", { hasText: /hidden/i }).waitFor();
    assert.equal(await s.game("test-port").getAttribute("data-app-count"), "1");
    await s.note("1 app here is already in your library.").getByRole("button", { name: "Show it" }).click();
    await s.page.locator('[data-game-card="test-port"][data-app-count="2"]').waitFor();
  } finally {
    await s.close();
  }
});

test("a game with some of its apps hidden stays, counts the ways left, and opens the one left", async () => {
  const s = await openGames([], ["test-port"]);
  try {
    await s.page.locator('[data-game-card="test-port"][data-app-count="1"]').waitFor();
    await s.game("test-port").getByText("1 way to play").waitFor();
    assert.equal(await s.game("test-port").locator(".cover-badge").count(), 0);
    await s.game("test-port").locator("button.card-open").click();
    await s.page.locator("section.app-page:not(.game-page) h1", { hasText: "Test Remake" }).waitFor();
  } finally {
    await s.close();
  }
});

test("Only hidden apps shows the games of the hidden apps alone, without page after page of the catalog", async () => {
  const s = await openGames(["tampered-port"], ["test-remake", "tampered-port"], (api) => api.addApps(60, () => ({ consoles: ["n64"] })));
  try {
    await s.game("test-port").or(s.game("app-1")).first().waitFor();
    await s.page.getByRole("button", { name: /^Filters/ }).click();
    const pages = () => s.api.catalogQueries().filter((q) => q.path === "catalog:listGames").length;
    const before = pages();
    await s.page.getByLabel("Hidden apps", { exact: true }).selectOption("only");
    await s.game("app-1").waitFor({ state: "detached" });
    await s.game("tampered-port").waitFor();
    assert.deepEqual(
      (await s.page.locator("[data-game-card]").evaluateAll((cards) => cards.map((c) => `${c.dataset.gameCard} ${c.dataset.appCount}`))).sort(),
      ["tampered-port 1", "test-port 1"],
    );
    assert.equal(pages(), before);
    await s.page.getByLabel("Search the catalog").fill("tampered");
    await s.game("test-port").waitFor({ state: "detached" });
    assert.equal(await s.game("tampered-port").count(), 1);
  } finally {
    await s.close();
  }
});

test("Only hidden apps finds a hidden game that the catalog has beyond its first page", async () => {
  const s = await openGames([], ["app-55"], (api) => api.addApps(60, () => ({ consoles: ["n64"] })));
  try {
    await s.game("app-1").waitFor();
    assert.equal(await s.game("app-54").count(), 0, "its neighbours aren't on the first page");
    await s.page.getByRole("button", { name: /^Filters/ }).click();
    await s.page.getByLabel("Hidden apps", { exact: true }).selectOption("only");
    await s.game("app-55").waitFor();
    await s.game("app-1").waitFor({ state: "detached" });
    assert.equal(await s.page.locator("[data-game-card]").count(), 1);
  } finally {
    await s.close();
  }
});

test("a first page with most of its games left out is followed by the next without scrolling", async () => {
  const s = await openGames([], Array.from({ length: 18 }, (_, i) => `app-${i + 1}`), (api) => api.addApps(40, () => ({ consoles: ["n64"] })));
  try {
    await s.game("app-19").waitFor();
    await s.game("app-40").waitFor();
    assert.equal(await s.game("app-18").count(), 0);
  } finally {
    await s.close();
  }
});

test("pages whose games are all left out don't stop the list: the next ones come by themselves", async () => {
  // The first three pages (24 each) are all in the library or hidden.
  const added = Array.from({ length: 70 }, (_, i) => `app-${i + 1}`);
  const s = await openGames(["test-port", "test-remake", ...added.slice(0, 40)], ["tampered-port", ...added.slice(40)], (api) =>
    api.addApps(80, () => ({ consoles: ["n64"] })),
  );
  try {
    await s.game("app-71").waitFor();
    await s.game("app-80").waitFor();
    assert.equal(await s.page.locator("[data-game-card]").count(), 10);
  } finally {
    await s.close();
  }
});

test("with every game left out, the notes say why", async () => {
  const s = await openGames(["test-port", "tampered-port"], ["test-remake"]);
  try {
    await s.note("2 apps here are already in your library.").waitFor();
    await s.note("1 app here is hidden.").waitFor();
    assert.equal(await s.page.locator("[data-game-card]").count(), 0);
    assert.equal(await s.page.getByText("Nothing matches that search and those filters.").count(), 0);
  } finally {
    await s.close();
  }
});

// Each filter off alone still leaves these out, so a note for each would count none, and nothing would say they're there.
test("apps that are in the library and hidden at once have a note of their own, in both views, which shows them", async () => {
  const both = ["tampered-port"];
  const shot = async (s, name) => process.env.SHOTS && (await s.page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }));
  for (const view of ["Games", "Apps"]) {
    const s = await openDiscover(both, both);
    try {
      await s.page.getByRole("button", { name: view, exact: true }).click();
      await s.page.getByLabel("Search the catalog").fill("tampered");
      const card = s.page.locator(view === "Games" ? '[data-game-card="tampered-port"]' : 'article[data-slug="tampered-port"]');
      const note = s.page.locator("p", { hasText: "1 app here is in your library and hidden." });
      const nothing = s.page.getByText("Nothing matches that search and those filters.");
      await note.or(nothing).first().waitFor();
      await shot(s, `${view.toLowerCase()}-both-1`);
      assert.equal(await nothing.count(), 0);
      assert.equal(await card.count(), 0);
      await note.getByRole("button", { name: "Show it" }).click();
      await card.locator(".cover-badge", { hasText: /hidden/i }).waitFor();
      await shot(s, `${view.toLowerCase()}-both-2`);
      assert.equal(await note.count(), 0);
    } finally {
      await s.close();
    }
  }
});
