/**
 * Sort while searching, on the desktop and in TV mode. Every order's first app is past the first page of the search's
 * own, so it's first only if the site was asked for the whole search in that order, and shows with no Show more.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";
import { installed } from "./controller.js";

after(stop);

const DAY = 24 * 60 * 60_000;
const START = Date.UTC(2026, 0, 1);
/** The app each order has first, of 50 a search for "banjo" finds: 41 to 46, on the second page by relevance. */
const FIRST = { rating: 41, stars: 42, updated: 43, added: 44, name: 45, ways: 46 };
const plain = (i) => ({ consoles: ["n64"], relevance: 1000 - i, recommended: 1, reviewCount: 1, stars: 1, addedAt: START - i * DAY, lastReleaseAt: START - i * DAY });
const called = (name) => ({ name, projectName: name });
const game = (i, title) => ({ games: [{ id: `game_b${i}`, slug: `b${i}`, title }] });
/** "Banjo 01" to "Banjo 50", best match first, each a game of its own, and a second way to play the 46th at the end. */
const banjos = (api) => {
  api.addApps(50, (at) => {
    const i = at + 1;
    const name = i === FIRST.name ? "Banjo 00" : `Banjo ${String(i).padStart(2, "0")}`;
    return {
      ...plain(i),
      ...called(name),
      ...game(i, name),
      ...(i === FIRST.rating ? { recommended: 500, reviewCount: 500 } : {}),
      ...(i === FIRST.stars ? { stars: 9000 } : {}),
      ...(i === FIRST.updated ? { lastReleaseAt: START + DAY } : {}),
      ...(i === FIRST.added ? { addedAt: START + DAY } : {}),
    };
  });
  api.addApps(1, () => ({ ...plain(51), ...called("Banjo 51"), ...game(FIRST.ways, `Banjo ${FIRST.ways}`) }));
};
/** Three apps a search for "kazooie" finds, all on one page: 1, 2, 3 by relevance, and in another order by each of the rest. */
const kazooies = (api) =>
  api.addApps(3, (at) => {
    const i = at + 1;
    const name = `${["M", "Z", "A"][at]} Kazooie`;
    return {
      ...plain(i), ...called(name), ...game(`k${i}`, name),
      recommended: [5, 50, 500][at], reviewCount: [5, 50, 500][at], stars: [7, 9, 8][at],
      addedAt: START + [2, 3, 1][at] * DAY, lastReleaseAt: START + [3, 1, 2][at] * DAY,
    };
  });
const KAZOOIES = { relevance: "MZA", rating: "AZM", stars: "ZAM", updated: "MAZ", added: "ZMA", name: "AMZ" };

const LABELS = { relevance: "Most relevant", rating: "Top rated", stars: "Most starred", updated: "Recently updated", added: "Recently added", name: "Name A–Z", ways: "Most ways to play" };
const lists = (s, resource = "apps") => s.api.apiRequests().map((r) => new URL(r, "http://x")).filter((u) => u.pathname === `/api/v1/${resource}`);
const searched = (s, resource, text = "banjo") => lists(s, resource).filter((u) => u.searchParams.get("search") === text);
const params = (u) => [u.searchParams.get("sort"), u.searchParams.get("cursor")];
/** What no request may ever carry, and what the site refuses. */
const neverRelevance = (s) => assert.deepEqual([...lists(s), ...lists(s, "games-catalog")].filter((u) => u.searchParams.get("sort") === "relevance").map(String), []);

const sortMenu = (s) => s.page.getByLabel("Sort", { exact: true });
const choices = (s) => sortMenu(s).locator("option").allInnerTexts();
const box = (s) => s.page.getByLabel("Search the catalog");
const byGame = (s) => s.page.getByRole("button", { name: "Group by game" });
const removeFilter = (s, label) => s.page.getByRole("button", { name: `Remove filter ${label}`, exact: true });
const VIEWS = {
  apps: { cards: (s) => s.page.locator("main article[data-slug]").evaluateAll((all) => all.map((a) => a.dataset.slug)), id: (i) => `app-${i}` },
  "games-catalog": { cards: (s) => s.page.locator("[data-game-card]").evaluateAll((all) => all.map((c) => c.dataset.gameCard)), id: (i) => `b${i}` },
};
const firstIs = (s, resource, i) => {
  const { cards, id } = VIEWS[resource];
  return s.until(async () => (await cards(s))[0] === id(i)).catch(async () => assert.equal((await cards(s))[0], id(i)));
};
const discover = async (prepare, settings = {}) => {
  const s = await openApp({ state: { library: [], settings }, prepare });
  await s.page.getByRole("button", { name: /^Discover ?\d*$/ }).click();
  await s.page.locator("main article[data-slug]").first().waitFor();
  return s;
};

for (const [view, resource] of [["Apps", "apps"], ["Grouped by game", "games-catalog"]])
  test(`${view}: a search starts by relevance, each order has its first from past the first page at once, and clearing it puts Browse's own order back`, async () => {
    const s = await discover(banjos);
    try {
      if (resource !== "apps") await byGame(s).click();
      // Browse's own, picked before.
      await sortMenu(s).selectOption("name");
      await s.until(() => lists(s, resource).at(-1)?.searchParams.get("sort") === "name");
      assert.ok(!(await choices(s)).includes(LABELS.relevance));
      await box(s).fill("banjo");
      await firstIs(s, resource, 1);
      assert.deepEqual([await sortMenu(s).inputValue(), await sortMenu(s).isEnabled()], ["relevance", true]);
      assert.deepEqual(await choices(s), ["relevance", "rating", "stars", "updated", "added", "name", ...(resource === "apps" ? [] : ["ways"])].map((id) => LABELS[id]));
      assert.deepEqual(params(searched(s, resource)[0]), [null, null]);
      assert.equal(await removeFilter(s, LABELS.name).count(), 0);
      for (const order of Object.keys(FIRST).filter((o) => o !== "ways" || resource !== "apps")) {
        await sortMenu(s).selectOption(order);
        await firstIs(s, resource, FIRST[order]);
        // Asked for from the start, once, with no cursor of the last order's.
        assert.deepEqual(searched(s, resource).filter((u) => u.searchParams.get("sort") === order).map(params), [[order, null]]);
        await removeFilter(s, LABELS[order]).waitFor();
      }
      // More of the same search keeps its order, and so does its chip's way back to relevance.
      await sortMenu(s).selectOption("rating");
      await firstIs(s, resource, FIRST.rating);
      await box(s).fill("banjo 4");
      await s.until(() => searched(s, resource, "banjo 4").length > 0);
      await firstIs(s, resource, FIRST.rating);
      assert.deepEqual([await sortMenu(s).inputValue(), ...params(searched(s, resource, "banjo 4")[0])], ["rating", "rating", null]);
      await removeFilter(s, LABELS.rating).click();
      await s.until(async () => (await sortMenu(s).inputValue()) === "relevance");
      // Spaces alone are no search. Cleared, Browse is as it was before.
      await sortMenu(s).selectOption("rating");
      await box(s).fill("   ");
      await s.until(async () => (await sortMenu(s).inputValue()) === "name");
      await removeFilter(s, LABELS.name).waitFor();
      await s.until(() => lists(s, resource).at(-1).searchParams.get("sort") === "name" && !lists(s, resource).at(-1).searchParams.has("search"));
      // The next search starts by relevance again.
      await box(s).fill("banjo");
      await firstIs(s, resource, 1);
      assert.equal(await sortMenu(s).inputValue(), "relevance");
      await s.page.getByRole("button", { name: "Clear search" }).click();
      await s.until(async () => (await sortMenu(s).inputValue()) === "name");
      neverRelevance(s);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  });

test("Most ways to play goes back to Most relevant with Group by game off, and is never asked of the apps", async () => {
  const s = await discover(banjos);
  try {
    await box(s).fill("banjo");
    await byGame(s).click();
    await sortMenu(s).selectOption("ways");
    await firstIs(s, "games-catalog", FIRST.ways);
    await byGame(s).click();
    await firstIs(s, "apps", 1);
    assert.equal(await sortMenu(s).inputValue(), "relevance");
    assert.ok(!(await choices(s)).includes(LABELS.ways));
    assert.deepEqual(lists(s).filter((u) => u.searchParams.get("sort") === "ways"), []);
    // And stays there, grouped again.
    await byGame(s).click();
    await firstIs(s, "games-catalog", 1);
    assert.equal(await sortMenu(s).inputValue(), "relevance");
    // Emulators, which has no games to group, is another way out of it.
    await sortMenu(s).selectOption("ways");
    await firstIs(s, "games-catalog", FIRST.ways);
    const tab = (name) => s.page.getByRole("group", { name: "Category" }).getByRole("button", { name, exact: true });
    await tab("Emulators").click();
    await s.until(async () => (await sortMenu(s).inputValue()) === "relevance");
    await tab("All").click();
    await byGame(s).click();
    await firstIs(s, "games-catalog", 1);
    assert.equal(await sortMenu(s).inputValue(), "relevance");
    neverRelevance(s);
  } finally {
    await s.close();
  }
});

test("Grouped games with as many ways to play go by rating, then the newest, then by ID, as on the site", async () => {
  // By name they'd be the other way round.
  const facts = [{ recommended: 1 }, { recommended: 1 }, { recommended: 1, addedAt: START + DAY }, { recommended: 90 }];
  const s = await discover((api) => api.addApps(4, (at) => {
    const name = `${"ABCD"[at]} Tooie`;
    return { ...plain(at + 1), addedAt: START, ...called(name), ...game(`t${at + 1}`, name), ...facts[at] };
  }));
  try {
    await box(s).fill("tooie");
    await byGame(s).click();
    await sortMenu(s).selectOption("ways");
    const is = "bt4,bt3,bt2,bt1";
    await s.until(async () => (await VIEWS["games-catalog"].cards(s)).join() === is).catch(async () => assert.equal((await VIEWS["games-catalog"].cards(s)).join(), is));
  } finally {
    await s.close();
  }
});

test("a late answer for an earlier order or an earlier search never replaces the newer list", async () => {
  const s = await discover(banjos);
  const asked = (search, sort) => ({ path, args }) => path === "catalog:list" && args.search === search && args.sort === sort;
  try {
    const first = s.api.holdBack(asked("banjo", undefined));
    await box(s).fill("banjo");
    await s.until(() => searched(s, "apps").length === 1);
    const second = s.api.holdBack(asked("banjo", "stars"));
    await sortMenu(s).selectOption("stars");
    await s.until(() => searched(s, "apps").length === 2);
    await sortMenu(s).selectOption("rating");
    await firstIs(s, "apps", FIRST.rating);
    second();
    first();
    await s.page.waitForTimeout(500);
    await firstIs(s, "apps", FIRST.rating);
    const third = s.api.holdBack(asked("banjo 4", "rating"));
    await box(s).fill("banjo 4");
    await s.until(() => searched(s, "apps", "banjo 4").length === 1);
    await box(s).fill("banjo 2");
    await firstIs(s, "apps", 20);
    third();
    await s.page.waitForTimeout(500);
    await firstIs(s, "apps", 20);
  } finally {
    await s.close();
  }
});

for (const [view, resource] of [["Apps", "apps"], ["Grouped by game", "games-catalog"]])
  test(`${view}: a search all loaded changes order with nothing asked for, but for relevance when it came in another`, async () => {
    const s = await discover((api) => (banjos(api), kazooies(api)));
    const cards = () => (resource === "apps" ? s.page.locator("main article[data-slug] h3, main article[data-slug] .card-title") : s.page.locator("[data-game-card]")).allInnerTexts();
    const order = async () => (await cards()).map((text) => text.match(/([MZA]) Kazooie/)?.[1]).filter(Boolean).join("");
    const is = (sort) => s.until(async () => (await order()) === KAZOOIES[sort]).catch(async () => assert.equal(await order(), KAZOOIES[sort], sort));
    const pick = async (sort) => (await sortMenu(s).selectOption(sort), await is(sort));
    try {
      if (resource !== "apps") await byGame(s).click();
      await box(s).fill("kazooie");
      await is("relevance");
      const before = s.api.apiRequests().filter((r) => r.includes("search="));
      for (const sort of ["rating", "updated", "added", "name", "relevance", "name", "relevance"]) await pick(sort);
      assert.deepEqual(s.api.apiRequests().filter((r) => r.includes("search=")), before);
      // By stars only the site can.
      await pick("stars");
      assert.deepEqual(searched(s, resource, "kazooie").map(params), [[null, null], ["stars", null]]);
      // That list is whole, but not by relevance: asked for, not guessed, and then known.
      await pick("name");
      await pick("relevance");
      await pick("added");
      await pick("relevance");
      assert.deepEqual(searched(s, resource, "kazooie").map(params), [[null, null], ["stars", null], [null, null]]);
      neverRelevance(s);
    } finally {
      await s.close();
    }
  });

test("Only hidden apps, which no page of the site lists, are put in the search's order here", async () => {
  // An app's stars are on its own page.
  const stars = (api) => [7, 9, 8].forEach((count, i) => api.setDetail(`app-${52 + i}`, { repoStats: { stars: count } }));
  const s = await discover((api) => (banjos(api), kazooies(api), stars(api)), { browseHidden: [52, 53, 54].map((i) => ({ id: `entry_app-${i}`, slug: `app-${i}` })) });
  try {
    await s.page.getByRole("button", { name: /^More filters/ }).click();
    await s.page.getByLabel("Hidden apps", { exact: true }).selectOption("only");
    await box(s).fill("kazooie");
    for (const [sort, slugs] of [["rating", "app-54,app-53,app-52"], ["stars", "app-53,app-54,app-52"], ["name", "app-54,app-52,app-53"]]) {
      await sortMenu(s).selectOption(sort);
      await s.until(async () => (await VIEWS.apps.cards(s)).join() === slugs).catch(async () => assert.equal((await VIEWS.apps.cards(s)).join(), slugs, sort));
    }
    assert.deepEqual(searched(s, "apps", "kazooie"), []);
  } finally {
    await s.close();
  }
});

// ── TV mode ──────────────────────────────────────────────────────────────────

const tv = async (prepare, state = {}) => {
  const s = await openApp({ state: { ...installed, ...state, settings: { tvMode: "on", tv: { style: "big" } } }, ready: ".tv-tab.selected", prepare });
  await s.tap("RightTrigger2");
  await s.page.locator(".tv-chip-row.consoles").waitFor();
  await s.page.locator(".tv-discover .tv-tile").first().waitFor();
  return s;
};
const tiles = (s) => s.page.evaluate(() => [...document.querySelectorAll(".tv-discover .tv-tile")].sort((a, b) => a.dataset.index - b.dataset.index).map((t) => t.getAttribute("aria-label")));
const firstTile = (s, name) => s.until(async () => (await tiles(s))[0] === name).catch(async () => assert.equal((await tiles(s))[0], name));
const pills = (s) => s.page.locator(".tv-filter-summary span:not(.searched)").allInnerTexts();
const pillIs = (s, label) => s.until(async () => (await pills(s))[0] === label).catch(async () => assert.equal((await pills(s))[0], label));
const search = async (s, text) => {
  await s.page.keyboard.press("/");
  await s.page.locator(".tv-osk-field").waitFor();
  await s.page.keyboard.type(text, { delay: 40 });
  await s.until(async () => (await s.page.locator(".tv-osk-field").innerText()).includes(text));
  await s.page.keyboard.press("Enter");
  await s.page.locator(".tv-osk").waitFor({ state: "detached" });
  await s.page.locator(".tv-filter-summary .searched").waitFor();
  // All of it asked for: a slow typist's first letters are a search too, which can find the same first app.
  await s.until(() => searched(s, "apps", text).length > 0);
};
const openFilter = async (s) => (await s.tap("West"), await s.page.locator(".tv-dropdown").waitFor());
const closeFilter = async (s) => (await s.tap("East"), await s.page.locator(".tv-dropdown").waitFor({ state: "detached" }));
/** Filter/Sort's first row, the order, moved on till it's `label`. */
const sortBy = async (s, label) => {
  for (let i = 0, was; i < 8 && (was = (await pills(s))[0]) !== label; i++) {
    await s.tap("DPadRight");
    await s.until(async () => (await pills(s))[0] !== was);
  }
  await pillIs(s, label);
};

test("TV: a search starts by relevance, an order picked for it has its first from past the first page, and clearing it puts Discover's own back", async () => {
  const s = await tv(banjos);
  try {
    await openFilter(s);
    await sortBy(s, LABELS.updated);
    await closeFilter(s);
    await s.until(() => lists(s).at(-1).searchParams.get("sort") === "updated");
    await search(s, "banjo");
    await firstTile(s, "Banjo 01");
    await pillIs(s, LABELS.relevance);
    assert.deepEqual(params(searched(s, "apps")[0]), [null, null]);
    await openFilter(s);
    for (const [order, name] of [["rating", "Banjo 41"], ["stars", "Banjo 42"], ["updated", "Banjo 43"], ["added", "Banjo 44"], ["name", "Banjo 00"]]) {
      await sortBy(s, LABELS[order]);
      await firstTile(s, name);
      assert.deepEqual(searched(s, "apps").filter((u) => u.searchParams.get("sort") === order).map(params)[0], [order, null]);
    }
    await closeFilter(s);
    await s.tap("East");
    await s.page.locator(".tv-filter-summary .searched").waitFor({ state: "detached" });
    await pillIs(s, LABELS.updated);
    // The next search starts by relevance again.
    await search(s, "banjo");
    await pillIs(s, LABELS.relevance);
    await firstTile(s, "Banjo 01");
    neverRelevance(s);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("TV: a search all loaded changes order with nothing asked for, and back to relevance", async () => {
  const s = await tv((api) => (banjos(api), kazooies(api)));
  const order = async () => (await tiles(s)).map((name) => name[0]).join("");
  const is = (sort) => s.until(async () => (await order()) === KAZOOIES[sort]).catch(async () => assert.equal(await order(), KAZOOIES[sort], sort));
  try {
    await search(s, "kazooie");
    await is("relevance");
    await openFilter(s);
    for (const sort of ["rating", "updated", "added", "name", "relevance"]) {
      await sortBy(s, LABELS[sort]);
      await is(sort);
    }
    // Most starred, stepped past on the way, may ask the site, which alone knows stars: nothing else does.
    assert.deepEqual(searched(s, "apps", "kazooie").map(params).filter(([sort]) => sort !== "stars"), [[null, null]]);
    neverRelevance(s);
  } finally {
    await s.close();
  }
});

test("TV: a search isn't offered by release date, stops the years still loading for Discover's list, and gives its order back", async () => {
  const s = await tv(banjos);
  const released = ["Release date, oldest first", "Release date, newest first"];
  const held = [];
  let asked = 0;
  try {
    await s.page.route((url) => url.pathname.startsWith("/api/v1/games/"), async (route) => {
      asked++;
      await new Promise((go) => held.push(go));
      const slug = new URL(route.request().url()).pathname.split("/").pop();
      await route.fulfill({ json: { game: { id: `game_${slug}`, slug, title: slug, year: 1999 }, entries: [] } }).catch(() => {});
    });
    const n64 = s.page.locator(".tv-chip-row.consoles .tv-filter", { hasText: "N64" });
    await n64.click();
    await openFilter(s);
    await sortBy(s, released[0]);
    await closeFilter(s);
    // The first few of its fifty games' years, and the rest waiting for them.
    await s.until(() => asked === 4);
    await search(s, "banjo");
    await firstTile(s, "Banjo 01");
    await pillIs(s, LABELS.relevance);
    held.splice(0).forEach((go) => go());
    await s.page.waitForTimeout(600);
    assert.equal(asked, 4, "no more years asked for");
    await openFilter(s);
    const seen = [];
    for (let i = 0; i < 6; i++) {
      const was = (await pills(s))[0];
      seen.push(was);
      await s.tap("DPadRight");
      await s.until(async () => (await pills(s))[0] !== was);
    }
    assert.deepEqual(seen, ["relevance", "rating", "stars", "updated", "added", "name"].map((id) => LABELS[id]));
    await pillIs(s, LABELS.relevance);
    await closeFilter(s);
    assert.equal(asked, 4, "a search asks for none");
    // Cleared, Discover is by release date again, and asks for the rest.
    await s.tap("East");
    await s.page.locator(".tv-filter-summary .searched").waitFor({ state: "detached" });
    await pillIs(s, released[0]);
    await s.until(() => asked > 4);
    neverRelevance(s);
    assert.deepEqual(s.errors, []);
  } finally {
    held.forEach((go) => go());
    await s.close();
  }
});

test("TV: the library's own games take their place in the order picked for a search, and In library follows it too", async () => {
  const own = (name) => ({ id: `local:${name}`, slug: "", addedAt: 1, local: { kind: "program", path: `/games/${name}.exe`, name } });
  const s = await tv((api) => (banjos(api), kazooies(api)), {
    // Added by the player, in no catalog, and one the catalog lists, of the three it finds.
    library: [...installed.library, own("Zulu Kazooie"), own("Bravo Kazooie"), { id: "entry_app-52", slug: "app-52", addedAt: 1 }],
  });
  const is = (order) => s.until(async () => (await tiles(s)).map((n) => n.split(" ")[0]).join() === order).catch(async () => assert.equal((await tiles(s)).map((n) => n.split(" ")[0]).join(), order));
  try {
    await search(s, "kazooie");
    await openFilter(s);
    await sortBy(s, LABELS.rating);
    await is("A,Z,M,Zulu,Bravo");
    await sortBy(s, LABELS.name);
    await is("A,Bravo,M,Z,Zulu");
    await s.tap("DPadDown");
    await s.tap("DPadLeft");
    await s.until(async () => (await pills(s)).includes("In library"));
    await is("Bravo,M,Zulu");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("TV: a library game past the last page loaded waits for its place, with no list put in order here", async () => {
  const own = (name) => ({ id: `local:${name}`, slug: "", addedAt: 1, local: { kind: "program", path: `/games/${name}.exe`, name } });
  const s = await tv(banjos, { library: [...installed.library, own("Zulu Banjo"), own("Alpha Banjo")] });
  try {
    await search(s, "banjo");
    await openFilter(s);
    await sortBy(s, LABELS.name);
    await firstTile(s, "Alpha Banjo");
    await closeFilter(s);
    assert.ok(!(await tiles(s)).includes("Zulu Banjo"));
    assert.equal((await tiles(s))[1], "Banjo 00");
  } finally {
    await s.close();
  }
});
