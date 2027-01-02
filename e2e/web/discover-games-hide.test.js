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
  const game = (slug) => s.page.locator(`[data-game-card="${slug}"]`);
  return { ...s, game, note: (text) => s.page.locator("p", { hasText: text }) };
}

/** Its Games view. */
async function openGames(library, hidden, prepare) {
  const s = await openDiscover(library, hidden, prepare);
  await s.page.getByRole("button", { name: "Group by game" }).click();
  return s;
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
    await s.page.getByRole("button", { name: /^More filters/ }).click();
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
    await s.page.getByRole("button", { name: /^More filters/ }).click();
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
      if (view === "Games") await s.page.getByRole("button", { name: "Group by game" }).click();
      const listed = (slug) => s.page.locator(view === "Games" ? `[data-game-card="${slug}"]` : `article[data-slug="${slug}"]`);
      const card = listed("tampered-port");
      const note = s.page.locator("p", { hasText: "1 app here is in your library and hidden." });
      const nothing = s.page.getByText("Nothing matches that search and those filters.");
      // The whole list first, so its other card going means the search's own results are in. The note moves up then, and
      // down in the Apps view as the matching games come in above it: a press held meanwhile would be let go off it.
      await note.waitFor();
      await listed("test-port").first().waitFor();
      await s.page.getByLabel("Search the catalog").fill("tampered");
      await listed("test-port").first().waitFor({ state: "detached" });
      if (view === "Apps") await s.page.getByRole("region", { name: "Matching games" }).locator('[data-game="tampered-port"]').waitFor();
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

/** Holds every answer to `url` until the function it returns is called, with whether they then come or fail. */
async function hold(page, url) {
  let release;
  const gate = new Promise((done) => (release = done));
  let asked = 0;
  await page.route(url, async (route) => {
    asked++;
    if (await gate) await route.continue().catch(() => {});
    else await route.fulfill({ status: 500, body: "no" }).catch(() => {});
  });
  return { release, asked: () => asked };
}
/** Time for an answer that has come to have opened a page. */
const settle = (page) => page.waitForTimeout(700);

for (const view of ["Games", "Apps"]) {
  const both = ["tampered-port"];
  const openBoth = async () => {
    const s = await openDiscover(both, both);
    if (view === "Games") await s.page.getByRole("button", { name: "Group by game" }).click();
    const card = (slug) => s.page.locator(view === "Games" ? `[data-game-card="${slug}"]` : `article[data-slug="${slug}"]`);
    const note = s.note("1 app here is in your library and hidden.");
    await note.waitFor();
    return { ...s, card, note };
  };

  test(`${view}: a note's button pressed as a new search is asked for, and let go before its answer, does what it says`, async () => {
    const s = await openBoth();
    // The matching games too, which come in above the apps and move the note.
    const searches = /\/api\/v1\/(apps|games|games-catalog)\?.*search=/;
    const answers = await hold(s.page, searches);
    try {
      await s.page.getByLabel("Search the catalog").fill("tampered");
      await s.note.getByRole("button", { name: "Show it" }).hover();
      await s.page.mouse.down();
      await s.page.locator(".more .spinner").waitFor();
      await s.page.mouse.up();
      // In the last list already, then in the search's own.
      const badge = s.card("tampered-port").locator(".cover-badge", { hasText: /hidden/i });
      await badge.waitFor();
      assert.equal(await s.note.count(), 0);
      answers.release(true);
      await s.card("test-port").waitFor({ state: "detached" });
      await badge.waitFor();
      assert.equal(await s.note.count(), 0);
    } finally {
      answers.release(true);
      await s.page.unroute(searches);
      await s.close();
    }
  });

  test(`${view}: a new filter takes the last list's notes away at once`, async () => {
    const s = await openBoth();
    // A processor: always asked for, as the apps here don't say theirs.
    const filtered = /\/api\/v1\/(apps|games-catalog)\?.*arch=/;
    const answers = await hold(s.page, filtered);
    try {
      await s.page.getByRole("button", { name: /^More filters/ }).click();
      await s.page.getByRole("group", { name: "Runs on" }).getByRole("button", { name: "x64" }).click();
      await s.until(() => answers.asked() > 0);
      await s.page.locator(".more .spinner").waitFor();
      assert.equal(await s.note.count(), 0);
    } finally {
      answers.release(true);
      await s.page.unroute(filtered);
      await s.close();
    }
  });
}

// A game with one of its two apps left, and a game of one app the launcher hasn't seen: each has to be asked for.
const LOOKUPS = {
  "the one app left of several": { library: ["test-port"], hidden: [], card: "test-port", url: /\/api\/v1\/games\/test-port$/, title: "Test Remake" },
  "a game's only app": { library: ["tampered-port"], hidden: [], card: "app-55", search: "App 55", url: /\/api\/v1\/apps\/app-55$/, title: "App 55" },
};
for (const [what, { library, hidden, card, search, url, title }] of Object.entries(LOOKUPS)) {
  const openSlow = async () => {
    const s = await openGames(library, hidden, (api) => api.addApps(60, () => ({ consoles: ["n64"] })));
    const lookup = await hold(s.page, url);
    if (search) await s.page.getByLabel("Search the catalog").fill(search);
    await s.game(card).locator("button.card-open").click();
    await s.until(() => lookup.asked() > 0);
    return { ...s, lookup, pages: s.page.locator(".app-page") };
  };

  test(`${what}, slow to come, opens for a player who waits`, async () => {
    const s = await openSlow();
    try {
      assert.equal(await s.pages.count(), 0);
      s.lookup.release(true);
      await s.page.locator("section.app-page:not(.game-page) h1", { hasText: title }).waitFor();
    } finally {
      await s.close();
    }
  });

  for (const comes of [true, false])
    test(`${what}, slow to ${comes ? "come" : "fail"}, doesn't open over the library the player went to`, async () => {
      const s = await openSlow();
      try {
        await s.page.locator(".topbar button", { hasText: "Library" }).first().click();
        await s.page.locator('.library-tile').first().waitFor();
        s.lookup.release(comes);
        await settle(s.page);
        assert.equal(await s.pages.count(), 0);
        // Nor once they're back in Discover.
        await s.page.getByRole("button", { name: /^Discover ?\d*$/ }).click();
        await s.game(card).waitFor();
        await settle(s.page);
        assert.equal(await s.pages.count(), 0);
      } finally {
        await s.close();
      }
    });

  // The filter that isn't the catalog's, and Refresh, which keeps them all: the list is another one after either.
  const CHANGES = {
    "the library's apps shown": async (page) => {
      await page.getByRole("button", { name: /^More filters/ }).click();
      const mine = page.getByLabel("Apps in your library", { exact: true });
      await mine.selectOption("show");
      assert.equal(await mine.inputValue(), "show");
    },
    "a list refreshed": (page) => page.getByRole("button", { name: "Refresh", exact: true }).click(),
  };
  for (const [change, make] of Object.entries(CHANGES))
    for (const comes of [true, false])
      test(`${what}, slow to ${comes ? "come" : "fail"}, doesn't open over ${change} meanwhile`, async () => {
        const s = await openSlow();
        try {
          await make(s.page);
          s.lookup.release(comes);
          await settle(s.page);
          assert.equal(await s.pages.count(), 0);
        } finally {
          await s.close();
        }
      });

  test(`${what}, slow to come, doesn't open over another search or view`, async () => {
    const s = await openSlow();
    try {
      await s.page.getByRole("button", { name: "Group by game" }).click();
      s.lookup.release(true);
      await settle(s.page);
      assert.equal(await s.pages.count(), 0);
    } finally {
      await s.close();
    }
  });
}

test("a slow card doesn't open over another card opened since", async () => {
  const s = await openGames([], ["test-port"]);
  try {
    const lookup = await hold(s.page, LOOKUPS["the one app left of several"].url);
    await s.game("test-port").locator("button.card-open").click();
    await s.until(() => lookup.asked() > 0);
    await s.game("tampered-port").locator("button.card-open").click();
    const h1 = s.page.locator(".page-layer:not([hidden]) section.app-page h1");
    await h1.filter({ hasText: "Tampered Port" }).waitFor();
    lookup.release(true);
    await settle(s.page);
    assert.match(await h1.first().innerText(), /Tampered Port/);
  } finally {
    await s.close();
  }
});

const only = async (s) => {
  if (!(await s.page.getByLabel("Hidden apps", { exact: true }).count())) await s.page.getByRole("button", { name: /^More filters/ }).click();
  await s.page.getByLabel("Hidden apps", { exact: true }).selectOption("only");
};
const cards = (s) => s.page.locator("[data-game-card]").evaluateAll((all) => all.map((c) => c.dataset.gameCard));

/** Only hidden apps, in the Games view: hidden in another order than any the player can pick. */
const openOnly = async () => {
  const s = await openGames([], ["tampered-port", "test-port", "test-remake", "app-1"], (api) => api.addApps(3, () => ({ consoles: ["n64"] })));
  await s.game("app-2").waitFor();
  await only(s);
  await s.game("app-2").waitFor({ state: "detached" });
  await s.game("tampered-port").waitFor();
  return { ...s, sort: s.page.getByLabel("Sort", { exact: true }) };
};

test("Only hidden apps' games follow the picked order", async () => {
  const s = await openOnly();
  try {
    await s.sort.selectOption("name");
    await settle(s.page);
    assert.deepEqual(await cards(s), ["app-1", "tampered-port", "test-port"]);
    // Two ways to play it; the others have one each.
    await s.sort.selectOption("ways");
    await settle(s.page);
    assert.equal((await cards(s))[0], "test-port");
  } finally {
    await s.close();
  }
});

test("Only hidden apps neither ask for the catalog's pages nor mind them failing, and the catalog comes once they're left", async () => {
  const s = await openOnly();
  try {
    let asked = 0;
    const catalog = /\/api\/v1\/(games-catalog|apps\?)/;
    await s.page.route(catalog, (route) => (asked++, route.fulfill({ status: 500, body: "no" })));
    await s.sort.selectOption("ways");
    await settle(s.page);
    assert.equal((await cards(s)).length, 3);
    await s.page.getByRole("button", { name: "Group by game" }).click();
    await s.page.locator('article[data-slug="test-remake"]').waitFor();
    await s.sort.selectOption("name");
    await settle(s.page);
    assert.equal(await s.page.locator('article[data-slug="test-remake"]').count(), 1);
    await s.page.getByRole("button", { name: "Group by game" }).click();
    await s.game("test-port").waitFor();
    assert.equal(asked, 0);
    // In the order picked meanwhile, which the whole list, here already, is put in without asking.
    await s.page.unroute(catalog);
    await s.page.getByLabel("Hidden apps", { exact: true }).selectOption("show");
    await s.game("app-2").waitFor();
    assert.equal(await s.sort.inputValue(), "ways");
    assert.equal((await cards(s))[0], "test-port", "the one game with two ways to play");
  } finally {
    await s.close();
  }
});

for (const view of ["Games", "Apps"])
  test(`Try again asks for the hidden apps again in the ${view} view, not for the catalog`, async () => {
    const s = await openDiscover([], ["test-port", "tampered-port"]);
    try {
      if (view === "Games") await s.page.getByRole("button", { name: "Group by game" }).click();
      const card = (slug) => s.page.locator(view === "Games" ? `[data-game-card="${slug}"]` : `article[data-slug="${slug}"]`);
      await card(view === "Games" ? "test-port" : "test-remake").first().waitFor();
      const apps = /\/api\/v1\/apps\/[^/?]+$/;
      await s.page.route(apps, (route) => route.fulfill({ status: 500, body: "no" }));
      await only(s);
      const again = s.page.getByRole("button", { name: "Try again" });
      await again.waitFor();
      await s.page.unroute(apps);
      await again.click();
      await settle(s.page);
      assert.equal(await card("test-port").count(), 1);
      assert.equal(await card("tampered-port").count(), 1);
      assert.equal(await again.count(), 0);
    } finally {
      await s.close();
    }
  });

test("a game goes by its only app when that's all the site says of its apps", async () => {
  const s = await openDiscover(["tampered-port"], []);
  try {
    await s.page.route(/\/api\/v1\/games-catalog/, async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({ response, json: { ...body, items: body.items.map((g) => ({ ...g, appIds: undefined })) } });
    });
    await s.page.getByRole("button", { name: "Group by game" }).click();
    // Two apps, and nothing to say which: shown.
    await s.page.locator('[data-game-card="test-port"][data-app-count="2"]').waitFor();
    assert.equal(await s.game("tampered-port").count(), 0);
    await s.note("1 app here is already in your library.").getByRole("button", { name: "Show it" }).click();
    await s.game("tampered-port").locator(".cover-badge", { hasText: /in library/i }).waitFor();
  } finally {
    await s.close();
  }
});
