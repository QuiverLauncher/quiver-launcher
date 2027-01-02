/**
 * Discover's filters on the desktop and in TV mode, where what they find is past the catalog's first page: it shows at
 * once, with no Show more, as the site filters and not the launcher. No list here has a match on its first page.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";
import { installed } from "./controller.js";

after(stop);

/** `before` N64 recreations nobody is looking for, then the apps of `last`, each past the first page of 24. */
const catalog = (before, last) => (api) => {
  api.addApps(before, () => ({ consoles: ["n64"], tags: ["recreation"], games: [] }));
  api.addApps(last.length, (i) => ({ consoles: ["n64"], games: [], ...last[i] }));
};
const files = (...targets) => [{ id: "rel", version: "1.0.0", releasedAt: 1, prerelease: false, assets: targets.map((target) => ({ id: target, url: "http://x/f.zip", filename: "f.zip", os: target.split(":")[0], architecture: target.split(":")[1], format: "zip", size: 1 })) }];

const grid = (s) => s.page.locator("main article[data-slug]").evaluateAll((all) => all.map((a) => a.dataset.slug));
const shows = (s, slugs) =>
  s.until(async () => JSON.stringify(await grid(s)) === JSON.stringify(slugs)).catch(async () => assert.deepEqual(await grid(s), slugs));
const lists = (s, resource = "apps") => s.api.apiRequests().map((r) => new URL(r, "http://x")).filter((u) => u.pathname === `/api/v1/${resource}`);
/** The list asked for with what `has` looks for was asked for once, from its start: nothing of it waited for Show more. */
const onePage = (s, has) => assert.deepEqual(lists(s).filter((u) => has(u.searchParams)).map((u) => u.searchParams.get("cursor")), [null]);
const removeFilter = (s, label) => s.page.getByRole("button", { name: `Remove filter ${label}`, exact: true });
const tab = (s, name) => s.page.getByRole("group", { name: "Category" }).getByRole("button", { name, exact: true });
const subtype = (s, name) => s.page.getByRole("group", { name: "Kind of game" }).getByRole("button", { name, exact: true });
const byGame = (s) => s.page.getByRole("button", { name: "Group by game" });
const types = (url) => ({ types: url.searchParams.get("projectTypes") ?? url.searchParams.get("projectType"), kinds: url.searchParams.get("kinds") });
const pickMore = async (s, group, name) => {
  const choices = s.page.getByRole("group", { name: group, exact: true });
  if (!(await choices.isVisible())) await s.page.getByRole("button", { name: /^More filters/ }).click();
  await choices.getByRole("button", { name, exact: true }).click();
};
const discover = async (options) => {
  const s = await openApp({ state: { library: [] }, ...options });
  await s.page.getByRole("button", { name: /^Discover ?\d*$/ }).click();
  await s.page.locator("main article[data-slug]").first().waitFor();
  return s;
};

/** Signed in to an account with these filters saved as its default. */
const signIn = async (s, defaults) => {
  const made = await fetch(`${s.api.account}/signin`, { method: "POST", body: JSON.stringify({ username: "saver", password: "a password for the test", create: true }) });
  assert.ok(made.ok);
  s.api.setCatalogDefaults("saver", defaults);
  await s.page.locator(".account button").click();
  const dialog = s.page.getByRole("dialog");
  await dialog.locator('input[autocomplete="username"]').fill("saver");
  await dialog.locator('input[autocomplete="current-password"]').fill("a password for the test");
  await dialog.locator("button.primary").click();
};

test("Source ports, and Recomps with them, find what's past the first page, with one Source port pill, and never ask by tag or with a project type", async () => {
  const s = await discover({
    prepare: catalog(50, [{ tags: ["decomp"] }, { tags: ["decompilation"] }, { tags: ["recomp"] }]),
  });
  try {
    assert.equal(await s.page.getByRole("group", { name: "Kind of game" }).count(), 0, "only under Games");
    await tab(s, "Games").click();
    await s.until(() => types(lists(s).at(-1)).types === "port,game");
    await subtype(s, "Source ports").click();
    await shows(s, ["app-51", "app-52"]);
    assert.deepEqual([types(lists(s).at(-1)), lists(s).at(-1).searchParams.get("tag")], [{ types: null, kinds: "sourcePort" }, null]);
    for (const slug of ["app-51", "app-52"]) {
      const text = await s.page.locator(`main article[data-slug="${slug}"]`).innerText();
      assert.equal(text.match(/source port/gi)?.length, 1, text);
      assert.doesNotMatch(text, /decomp/i);
    }
    await subtype(s, "Recomps").click();
    await shows(s, ["app-51", "app-52", "app-53"]);
    onePage(s, (p) => p.get("kinds") === "recomp,sourcePort" && !p.has("projectTypes") && !p.has("projectType"));
    assert.deepEqual(await s.page.locator(".subtype-pills [aria-pressed=true]").allInnerTexts(), ["Recomps", "Source ports"]);
    // Each has a chip of its own, which takes only it off; the list is whole by now, so nothing is asked.
    const before = lists(s).length;
    await removeFilter(s, "Source ports").click();
    await shows(s, ["app-53"]);
    assert.equal(lists(s).length, before);
    // The same grouped by game.
    await byGame(s).click();
    await s.until(() => lists(s, "games-catalog").some((u) => JSON.stringify(types(u)) === '{"types":null,"kinds":"recomp"}'));
    await byGame(s).click();
    // Another tab leaves the subtype behind, and All is the front page again.
    await tab(s, "All").click();
    await s.page.locator(".discover").waitFor();
    await tab(s, "Games").click();
    assert.equal(await subtype(s, "All games").getAttribute("aria-pressed"), "true");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("one Recomp and one Source port past the first page show together, as do a Recomp and an Original, and all four are All games", async () => {
  const s = await discover({ prepare: catalog(50, [{ tags: ["recomp"] }, { tags: ["decomp"] }, { projectType: "game", tags: [] }]) });
  const pressed = () => s.page.locator(".subtype-pills [aria-pressed=true]").allInnerTexts();
  try {
    await tab(s, "Games").click();
    await subtype(s, "Source ports").click();
    await subtype(s, "Recomps").click();
    await shows(s, ["app-51", "app-52"]);
    onePage(s, (p) => p.get("kinds") === "recomp,sourcePort" && !p.has("projectTypes") && !p.has("projectType"));
    await subtype(s, "Source ports").click();
    await subtype(s, "Original").click();
    await shows(s, ["app-51", "app-53"]);
    onePage(s, (p) => p.get("kinds") === "recomp" && p.get("projectType") === "game");
    assert.deepEqual(await pressed(), ["Recomps", "Original"]);
    // The same grouped by game.
    await byGame(s).click();
    await s.until(() => lists(s, "games-catalog").some((u) => JSON.stringify(types(u)) === '{"types":"game","kinds":"recomp"}'));
    await byGame(s).click();
    await removeFilter(s, "Recomps").click();
    await shows(s, ["app-53"]);
    await removeFilter(s, "Original games").click();
    await s.until(async () => (await pressed()).join() === "All games");
    for (const name of ["Original", "Recreations", "Source ports", "Recomps"]) await subtype(s, name).click();
    await s.until(async () => (await pressed()).join() === "All games");
    assert.equal(await s.page.getByRole("group", { name: "Active filters" }).count(), 0);
    await s.until(() => types(lists(s).at(-1)).types === "port,game" && !types(lists(s).at(-1)).kinds);
  } finally {
    await s.close();
  }
});

test("Genre is for All and Games: Emulators takes it off in the same question, and it is back with Games", async () => {
  const s = await discover({ prepare: catalog(50, [{ projectType: "emulator", tags: [] }, { projectType: "emulator", tags: [], genres: ["rpg"] }]) });
  const genre = s.page.locator(".filter-bar").getByRole("button", { name: /^Genre/ });
  try {
    await tab(s, "Games").click();
    await genre.click();
    await s.page.getByRole("menuitemcheckbox", { name: "RPG" }).click();
    await s.page.keyboard.press("Escape");
    await removeFilter(s, "RPG").waitFor();
    await s.until(() => lists(s).at(-1).searchParams.get("genre") === "rpg");
    await s.page.waitForTimeout(500);
    const before = lists(s).length;
    await tab(s, "Emulators").click();
    await shows(s, ["app-51", "app-52"]);
    assert.equal(await genre.count(), 0);
    assert.equal(await s.page.getByRole("group", { name: "Active filters" }).count(), 0);
    await s.page.waitForTimeout(500);
    assert.deepEqual(lists(s).slice(before).map((u) => [u.searchParams.get("projectType"), u.searchParams.get("genre")]), [["emulator", null]]);
    await tab(s, "Games").click();
    await genre.waitFor();
  } finally {
    await s.close();
  }
});

test("a genre saved on the account with Emulators shows as a chip that takes it off, though there's no Genre to pick", async () => {
  const s = await discover({ prepare: catalog(50, [{ projectType: "emulator", tags: [] }, { projectType: "emulator", tags: [], genres: ["rpg"] }]) });
  try {
    await signIn(s, { projectTypes: ["emulator"], genres: ["rpg"] });
    await removeFilter(s, "RPG").waitFor();
    await shows(s, ["app-52"]);
    assert.equal(await tab(s, "Emulators").getAttribute("aria-pressed"), "true");
    assert.equal(await s.page.locator(".filter-bar").getByRole("button", { name: /^Genre/ }).count(), 0);
    await removeFilter(s, "RPG").click();
    await shows(s, ["app-51", "app-52"]);
  } finally {
    await s.close();
  }
});

test("Emulators leaves the games for its apps, past the first page too, in an order they have; Clear all goes back to All", async () => {
  const s = await discover({ prepare: catalog(50, [{ projectType: "emulator", tags: [] }, { projectType: "tool", tags: [] }]) });
  try {
    await tab(s, "Games").click();
    await byGame(s).click();
    await s.page.locator("[data-game-card]").first().waitFor();
    await s.page.getByLabel("Sort", { exact: true }).selectOption("ways");
    await tab(s, "Emulators").click();
    await shows(s, ["app-51"]);
    assert.deepEqual(types(lists(s).at(-1)), { types: "emulator", kinds: null });
    assert.equal(await byGame(s).count(), 0);
    assert.equal(await s.page.locator("[data-game-card]").count(), 0);
    assert.equal(await s.page.getByLabel("Sort", { exact: true }).inputValue(), "added");
    await tab(s, "Tools").click();
    await shows(s, ["app-52"]);
    await pickMore(s, "Features", "Easy setup");
    await s.page.getByRole("button", { name: "Clear all" }).click();
    await s.page.locator(".discover").waitFor();
    assert.equal(await tab(s, "All").getAttribute("aria-pressed"), "true");
    assert.equal(await byGame(s).getAttribute("aria-pressed"), "false");
    assert.equal(await s.page.getByRole("group", { name: "Active filters" }).count(), 0);
  } finally {
    await s.close();
  }
});

test("on a computer every row starts at one left edge and ends at one right edge, the grid's, and Tab goes through them as they show", async () => {
  const s = await discover({ prepare: catalog(50, [{ tags: ["recomp"] }]) });
  try {
    await tab(s, "Games").click();
    await subtype(s, "All games").click();
    await pickMore(s, "AI use", "Hide any AI use");
    await removeFilter(s, "Hide any AI use").waitFor();
    await s.page.locator("main article[data-slug]").first().waitFor();
    for (const [width, columns] of [[1280, 3], [760, 2]]) {
      await s.page.setViewportSize({ width, height: 900 });
      // From the top: scrolled, a narrow window's filters go under the search, which is held there.
      await s.page.evaluate(() => document.querySelector(".shell > main").scrollTo(0, 0));
      const layout = () =>
        s.page.evaluate(() => {
          const box = (selector) => document.querySelector(selector).getBoundingClientRect();
          const main = document.querySelector(".shell > main");
          const grid = document.querySelector("main article[data-slug]")?.parentElement.getBoundingClientRect();
          if (!grid) return "no apps";
          const off = (edge, selectors) => Object.fromEntries(selectors.map((q) => [q, Math.round(box(q)[edge] - grid[edge])]).filter(([, by]) => by));
          return {
            left: off("left", [".category-tabs", ".filter-bar", ".filter-bar > *", ".subtype-pills", ".subtype-pills > *", ".active-filters", ".more-filters-panel"]),
            right: off("right", [".catalog-tools", ".submit-app", ".group-by-game", ".more-filters-panel"]),
            columns: getComputedStyle(document.querySelector(".more-filters-panel > div")).gridTemplateColumns.split(" ").length,
            sideways: main.scrollWidth - main.clientWidth,
            scrolled: main.scrollTop,
          };
        });
      const want = { left: {}, right: {}, columns, sideways: 0, scrolled: 0 };
      await s.until(async () => JSON.stringify(await layout()) === JSON.stringify(want)).catch(async () => assert.deepEqual(await layout(), want, `${width} px`));
      // In the page's order, each control is further along its line than the one before, or on a line under it.
      const controls = await s.page.locator(["button", "input", "select"].map((el) => `:is(.catalog-top-row, .filter-bar, .subtype-pills, .active-filters) ${el}`).join()).evaluateAll((all) =>
        all.map((el) => [el.getBoundingClientRect(), el.getAttribute("aria-label") ?? el.textContent]).map(([r, name]) => ({ name, left: r.left, top: r.top, bottom: r.bottom })));
      assert.equal(controls.length, 21);
      assert.deepEqual(controls.slice(1).filter((at, i) => !(at.left > controls[i].left && at.top < controls[i].bottom) && at.top < controls[i].bottom).map((at) => at.name), [], `${width} px, scrolled ${(await layout()).scrolled}: ${JSON.stringify(controls)}`);
    }
    assert.deepEqual(await s.page.locator(".more-filters-panel [data-filter]").evaluateAll((all) => all.map((g) => g.getAttribute("aria-label"))), ["Runs on", "Download format", "Graphics", "Features", "VR and dual screen", "Players", "Reviews", "AI use", "Library"]);
  } finally {
    await s.close();
  }
});

test("RetroAchievements and Portable together find the one app that has both, past the first page, with a kind and a processor too", async () => {
  const s = await discover({
    config: { os: "linux", arch: "arm64" },
    prepare: (api) => {
      catalog(50, [
        { features: ["portable"], tags: ["recomp"] },
        { features: ["retroachievements"], tags: ["recomp"] },
        { features: ["portable", "retroachievements"], tags: ["decomp"] },
        { features: ["portable", "save-states", "retroachievements"], tags: ["recomp"] },
      ])(api);
      for (const n of [51, 52, 53, 54]) api.setReleases(`app-${n}`, files(n === 53 ? "linux:x64" : "linux:arm64"));
    },
  });
  const features = (p) => p.get("features");
  try {
    await pickMore(s, "Features", "RetroAchievements");
    await shows(s, ["app-52", "app-53", "app-54"]);
    onePage(s, (p) => features(p) === "retroachievements");
    await pickMore(s, "Features", "Portable");
    await shows(s, ["app-53", "app-54"]);
    onePage(s, (p) => features(p) === "retroachievements,portable");
    await s.page.getByRole("button", { name: "More filters, 2 on" }).waitFor();
    await pickMore(s, "Runs on", "ARM64");
    await shows(s, ["app-54"]);
    await tab(s, "Games").click();
    await subtype(s, "Recomps").click();
    await shows(s, ["app-54"]);
    await byGame(s).click();
    await s.until(() => lists(s, "games-catalog").some(({ searchParams: p }) => features(p) === "retroachievements,portable" && p.get("kinds") === "recomp" && p.get("arch") === "arm64"));
    await byGame(s).click();
    await removeFilter(s, "Portable").click();
    await s.until(() => features(lists(s).at(-1).searchParams) === "retroachievements");
    await s.page.getByRole("button", { name: "Clear all" }).click();
    await s.page.locator(".discover").waitFor();
    await s.page.getByRole("button", { name: "More filters", exact: true }).waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Supports VR finds an app that needs it as well as one that only can, Hide VR only leaves out the first alone, and nothing here answers for hidden apps", async () => {
  const s = await discover({
    state: { library: [], settings: { browseHidden: [{ id: "entry_app-1", slug: "app-1", name: "App 1" }] } },
    prepare: (api) => {
      api.addApps(30, () => ({ consoles: ["n64"], features: ["vr-only"], games: [] }));
      api.addApps(30, () => ({ consoles: ["n64"], games: [] }));
      api.addApps(1, () => ({ consoles: ["n64"], features: ["dual-screen-only"], games: [] }));
      api.addApps(1, () => ({ consoles: ["n64"], features: ["vr-support", "dual-screen-support"], games: [] }));
    },
  });
  const line = (name) => s.page.getByRole("group", { name, exact: true });
  try {
    // A page full of the rest: those that need VR are 30 of the first 35 apps.
    await pickMore(s, "VR / XR", "Hide VR only");
    await s.until(async () => (await grid(s)).filter((slug) => /^app-(3[1-9]|4)/.test(slug)).length > 12);
    assert.deepEqual((await grid(s)).filter((slug) => /^app-([1-9]|[12]\d|30)$/.test(slug)), []);
    assert.equal(lists(s).at(-1).searchParams.get("excludeFeatures"), "vr-only");
    await line("VR / XR").getByRole("button", { name: "Supports it" }).click();
    await shows(s, ["app-62"]);
    onePage(s, (p) => p.get("vr") === "supported" && p.get("excludeFeatures") === "vr-only");
    await removeFilter(s, "Hide VR only").click();
    await s.until(async () => (await grid(s)).includes("app-2"));
    await line("Dual screen").getByRole("button", { name: "Supports it" }).click();
    await shows(s, ["app-62"]);
    await removeFilter(s, "Supports VR / XR").click();
    await shows(s, ["app-61", "app-62"]);
    onePage(s, (p) => p.get("dualScreen") === "supported" && !p.has("vr"));
    await s.page.getByLabel("Hidden apps", { exact: true }).selectOption("only");
    await s.page.getByText(/Hidden apps can't be filtered by graphics, RetroAchievements/).waitFor();
    assert.deepEqual(await grid(s), []);
    await removeFilter(s, "Supports dual screen").click();
    await shows(s, ["app-1"]);
  } finally {
    await s.close();
  }
});

test("a site that can't be asked for either kind of VR support isn't offered it, and Hide VR only stands alone", async () => {
  const s = await discover({ prepare: (api) => (api.setAnyOf(false), catalog(50, [{}])(api)) });
  try {
    await s.page.getByRole("button", { name: /^More filters/ }).click();
    const screens = s.page.getByRole("group", { name: "VR and dual screen" });
    await screens.waitFor();
    assert.deepEqual(await screens.getByRole("button").allInnerTexts(), ["Hide VR only", "Hide dual screen only"]);
  } finally {
    await s.close();
  }
});

/** `count` games of one app each, `stars` of them by turn: as many pages of games as of apps. */
const gamesOf = (stars) => (i) => ({ consoles: ["n64"], stars: stars[i], games: [{ id: `game_own-${i + 1}`, slug: `own-${i + 1}`, title: `Own Game ${i + 1}` }] });
const gameGrid = (s) => s.page.locator("[data-game-card]").evaluateAll((all) => all.map((c) => c.dataset.gameCard));

test("Most starred has the top app and the top game first, each from past the default first page", async () => {
  // 50 games: the most starred is the last, with the next two before it and none of the rest starred.
  const stars = Array.from({ length: 50 }, (_, i) => ({ 47: 70, 48: 5, 49: 9000 })[i] ?? 0);
  const s = await discover({ prepare: (api) => api.addApps(50, gamesOf(stars)) });
  const sort = s.page.getByLabel("Sort", { exact: true });
  const top = ["own-50", "own-48", "own-49"];
  try {
    await tab(s, "Games").click();
    await byGame(s).click();
    await s.until(async () => (await gameGrid(s)).length >= 20);
    const first = lists(s, "games-catalog");
    assert.deepEqual(first.map((u) => u.searchParams.get("cursor")), [null], "one page of games");
    assert.deepEqual((await gameGrid(s)).filter((slug) => top.includes(slug)), [], "none of the top games is on it");
    await sort.selectOption({ label: "Most starred" });
    await s.until(async () => (await gameGrid(s)).slice(0, 3).join() === top.join());
    onePage({ api: { apiRequests: () => s.api.apiRequests().filter((r) => r.startsWith("/api/v1/games-catalog")).map((r) => r.replace("games-catalog", "apps")) } }, (p) => p.get("sort") === "stars");
    await byGame(s).click();
    await s.until(async () => (await grid(s)).slice(0, 3).join() === "app-50,app-48,app-49");
    onePage(s, (p) => p.get("sort") === "stars");
  } finally {
    await s.close();
  }
});

test("the order, its chip and what's asked for agree in Apps and grouped by game, whichever is picked first", async () => {
  const s = await discover({ prepare: (api) => api.addApps(50, gamesOf([])) });
  const sort = s.page.getByLabel("Sort", { exact: true });
  const chips = () => s.page.getByRole("button", { name: /^Remove filter / }).evaluateAll((all) => all.map((b) => b.getAttribute("aria-label").slice("Remove filter ".length)));
  /** The order picked, its chip (none for the usual order), and the last list asked for. */
  const agrees = async (label, value, resource) => {
    await s.until(async () => (await sort.inputValue()) === value && (lists(s, resource).at(-1)?.searchParams.get("sort") ?? "added") === value).catch(async () => assert.deepEqual([await sort.inputValue(), lists(s, resource).at(-1)?.search], [value, `${resource} by it`]));
    assert.deepEqual((await chips()).filter((c) => c !== "Games"), label ? [label] : []);
  };
  try {
    // Picked in Apps, then grouped, then taken off.
    await sort.selectOption({ label: "Most starred" });
    await agrees("Most starred", "stars", "apps");
    await byGame(s).click();
    await agrees("Most starred", "stars", "games-catalog");
    await removeFilter(s, "Most starred").click();
    await agrees(null, "added", "games-catalog");
    // Grouped first, then picked, and taken off in Apps.
    await sort.selectOption({ label: "Top rated" });
    await agrees("Top rated", "rating", "games-catalog");
    await sort.selectOption({ label: "Most starred" });
    await agrees("Most starred", "stars", "games-catalog");
    await byGame(s).click();
    await agrees("Most starred", "stars", "apps");
    await removeFilter(s, "Most starred").click();
    await s.until(async () => (await sort.inputValue()) === "added");
    assert.deepEqual(await chips(), []);
    // The games' own order has a chip there, and leaves the apps in theirs.
    await byGame(s).click();
    await sort.selectOption({ label: "Most ways to play" });
    await agrees("Most ways to play", "ways", "games-catalog");
    await byGame(s).click();
    await s.until(async () => (await sort.inputValue()) === "added");
    assert.deepEqual(await chips(), []);
    await byGame(s).click();
    await agrees("Most ways to play", "ways", "games-catalog");
    await removeFilter(s, "Most ways to play").click();
    await agrees(null, "added", "games-catalog");
    // An order picked in Apps is theirs: the games keep the one only they have.
    await sort.selectOption({ label: "Most ways to play" });
    await byGame(s).click();
    await sort.selectOption({ label: "Top rated" });
    await agrees("Top rated", "rating", "apps");
    await byGame(s).click();
    await agrees("Most ways to play", "ways", "games-catalog");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

/** Past the first page: what these can draw with and how many can play, and before them 50 apps that say neither. */
const together = (last = {}) =>
  catalog(50, [
    { gpuApis: ["vulkan"] },
    // Played together, with no known number.
    { gpuApis: ["directx", "software"], mpModes: ["single", "local", "split-screen"] },
    { gpuApis: ["vulkan", "opengl"], localPlayersMax: 4, onlinePlayersMax: 8, mpModes: ["local", "online", "coop"], tags: ["recomp"], ...last },
    { gpuApis: ["metal"], localPlayersMax: 2, onlinePlayersMax: 2, mpModes: ["local", "online"] },
    { gpuApis: ["vulkan"], localPlayersMax: 8, mpModes: ["local", "coop"], tags: ["recomp"] },
  ]);

test("Graphics finds apps that draw with any of those picked, past the first page, and never one that doesn't say", async () => {
  const s = await discover({ prepare: together() });
  try {
    await pickMore(s, "Graphics", "Vulkan");
    await shows(s, ["app-51", "app-53", "app-55"]);
    onePage(s, (p) => p.get("gpuApi") === "vulkan");
    await pickMore(s, "Graphics", "Software");
    await shows(s, ["app-51", "app-52", "app-53", "app-55"]);
    onePage(s, (p) => p.get("gpuApis") === "vulkan,software");
    await removeFilter(s, "Software graphics").waitFor();
    // Several are one filter; each chip takes off its own.
    await s.page.getByRole("button", { name: "More filters, 1 on" }).waitFor();
    await removeFilter(s, "Vulkan").click();
    await shows(s, ["app-52"]);
    await s.page.getByRole("button", { name: "Clear all" }).click();
    await s.page.locator(".discover").waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Players: one choice for the same device and one online, with Co-op, past the first page, and an app with no known number only under Supports it", async () => {
  const s = await discover({ prepare: together() });
  const on = (line) => s.page.getByRole("group", { name: line, exact: true }).locator('[aria-pressed="true"]').allInnerTexts();
  try {
    await pickMore(s, "Same device", "Supports it");
    await shows(s, ["app-52", "app-53", "app-54", "app-55"]);
    onePage(s, (p) => p.get("mpMode") === "local");
    await removeFilter(s, "Local multiplayer").waitFor();
    // A number takes its place, and its chip's.
    await pickMore(s, "Same device", "4+");
    await shows(s, ["app-53", "app-55"]);
    onePage(s, (p) => p.get("localPlayers") === "4" && !p.has("mpMode"));
    assert.deepEqual(await on("Same device"), ["4+"]);
    assert.equal(await removeFilter(s, "Local multiplayer").count(), 0);
    await removeFilter(s, "4+ players, same device").click();
    await pickMore(s, "Online", "Supports it");
    await shows(s, ["app-53", "app-54"]);
    await pickMore(s, "Modes", "Co-op");
    await shows(s, ["app-53"]);
    onePage(s, (p) => p.get("mpModes") === "online,coop");
    await s.page.getByRole("button", { name: "More filters, 2 on" }).waitFor();
    await pickMore(s, "Online", "8+");
    await removeFilter(s, "8+ players, online").waitFor();
    await shows(s, ["app-53"]);
    onePage(s, (p) => p.get("onlinePlayers") === "8" && p.get("mpMode") === "coop");
    await pickMore(s, "Online", "16+");
    await s.page.getByText("Nothing matches that search and those filters.").waitFor();
    await s.page.getByText("Often taken from the original game, so a port can differ.").waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Graphics, Players, a kind and a processor together find the one app, past the first page, in Apps and grouped by game", async () => {
  const s = await discover({
    config: { os: "linux", arch: "arm64" },
    prepare: (api) => {
      together({ games: [{ id: "game_together", slug: "together", title: "Together" }] })(api);
      for (const n of [51, 52, 53, 54, 55]) api.setReleases(`app-${n}`, files(n === 55 ? "linux:x64" : "linux:arm64"));
    },
  });
  const all = (p) => p.get("gpuApi") === "vulkan" && p.get("localPlayers") === "4" && p.get("mpMode") === "coop" && p.get("kinds") === "recomp" && p.get("arch") === "arm64";
  try {
    await tab(s, "Games").click();
    await subtype(s, "Recomps").click();
    await pickMore(s, "Graphics", "Vulkan");
    await pickMore(s, "Same device", "4+");
    await pickMore(s, "Modes", "Co-op");
    await shows(s, ["app-53", "app-55"]);
    await pickMore(s, "Runs on", "ARM64");
    await shows(s, ["app-53"]);
    onePage(s, all);
    await byGame(s).click();
    await s.until(async () => (await gameGrid(s)).join() === "together");
    assert.deepEqual(lists(s, "games-catalog").filter((u) => all(u.searchParams)).map((u) => u.searchParams.get("cursor")), [null]);
  } finally {
    await s.close();
  }
});

test("a site that can't be asked for graphics or players offers neither", async () => {
  const s = await discover({ prepare: (api) => (api.setGraphicsAndPlayers(false), catalog(50, [{}])(api)) });
  try {
    await s.page.getByRole("button", { name: /^More filters/ }).click();
    await s.page.getByRole("group", { name: "VR and dual screen" }).waitFor();
    assert.equal(await s.page.getByRole("group", { name: /^(Graphics|Players|Same device|Online)$/ }).count(), 0);
  } finally {
    await s.close();
  }
});

/** What the site offered when the launcher was last open, kept since (store.tsx's FACETS_CACHE_KEY). */
const offeredBefore = (page) =>
  page.addInitScript(() =>
    localStorage.setItem(
      "quiver.facetsCache",
      JSON.stringify({
        consoles: [{ id: "n64", name: "Nintendo 64", brand: "Nintendo" }],
        offers: { architectures: ["x64", "x86", "arm64", "arm"], features: ["retroachievements", "portable", "save-states", "vr-only", "vr-support"], sorts: ["added", "updated", "rating", "stars", "name"], vr: ["supported"], dualScreen: ["supported"], gpuApis: ["vulkan", "directx"], localPlayerBuckets: [2, 4], onlinePlayerBuckets: [2], mpModes: ["local", "online", "coop"] },
      }),
    ),
  );
const isFacets = ({ path }) => path === "catalog:facets";
/** Whether a list was asked for with a filter or order only newer sites have. */
const newer = (u) => ["features", "excludeFeatures", "vr", "dualScreen", "arch", "archs", "gpuApi", "gpuApis", "localPlayers", "onlinePlayers", "mpMode", "mpModes"].some((name) => u.searchParams.has(name)) || u.searchParams.get("sort") === "stars";

test("a filter the site no longer offers goes with its chip in one request, and what it still offers stays", async () => {
  let answer;
  const s = await discover({
    beforeLoad: offeredBefore,
    prepare: (api) => {
      catalog(50, [{ features: ["portable"] }, { features: ["portable", "vr-support"] }])(api);
      api.setAnyOf(false);
      answer = api.holdBack(isFacets);
    },
  });
  try {
    const before = lists(s).length;
    await pickMore(s, "VR / XR", "Supports it");
    await pickMore(s, "Features", "Portable");
    await removeFilter(s, "Supports VR / XR").waitFor();
    await s.page.waitForTimeout(600);
    assert.deepEqual(lists(s).slice(before), [], "nothing is asked for till the site says what it takes");
    answer();
    await removeFilter(s, "Supports VR / XR").waitFor({ state: "detached" });
    await shows(s, ["app-51", "app-52"]);
    await removeFilter(s, "Portable").waitFor();
    assert.deepEqual(lists(s).slice(before).map((u) => [u.searchParams.get("features"), u.searchParams.get("vr")]), [["portable", null]]);
    assert.equal(await s.page.getByRole("group", { name: "VR and dual screen" }).getByRole("button", { name: "Supports it" }).count(), 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a site that stopped taking features, processors, graphics, players and Most starred has them all taken off, grouped by game too", async () => {
  let answer;
  const s = await discover({
    beforeLoad: offeredBefore,
    prepare: (api) => {
      api.addApps(50, gamesOf([]));
      api.setOldCatalog();
      answer = api.holdBack(isFacets);
    },
  });
  const sort = s.page.getByLabel("Sort", { exact: true });
  try {
    await pickMore(s, "Features", "Portable");
    await pickMore(s, "VR / XR", "Hide VR only");
    await pickMore(s, "Runs on", "ARM64");
    await pickMore(s, "Graphics", "Vulkan");
    await pickMore(s, "Same device", "4+");
    await pickMore(s, "Online", "Supports it");
    await removeFilter(s, "4+ players, same device").waitFor();
    await s.page.keyboard.press("Escape");
    await byGame(s).click();
    await sort.selectOption({ label: "Most starred" });
    await removeFilter(s, "Most starred").waitFor();
    answer();
    await s.until(async () => (await s.page.getByRole("button", { name: /^Remove filter / }).count()) === 0);
    await s.until(async () => (await gameGrid(s)).length >= 20);
    assert.equal(await sort.inputValue(), "added");
    assert.ok(!(await sort.locator("option").allInnerTexts()).includes("Most starred"));
    const asked = [...lists(s), ...lists(s, "games-catalog")];
    assert.deepEqual(asked.filter(newer).map((u) => u.search), []);
    assert.equal(lists(s, "games-catalog").length, 1);
    assert.equal(await s.page.getByRole("group", { name: /^(Graphics|Players)$/ }).count(), 0);
  } finally {
    await s.close();
  }
});

test("while the site can't say what it offers, a filter that needs it shows the problem and no apps, and Try again finds its app or takes it off", async () => {
  for (const takes of [true, false]) {
    const s = await discover({
      beforeLoad: offeredBefore,
      prepare: (api) => (catalog(50, [{ features: ["vr-support"] }])(api), api.setAnyOf(takes), api.setFacetsDown()),
    });
    try {
      // The usual list is there, and the filters offered last time.
      await pickMore(s, "VR / XR", "Supports it");
      const again = s.page.getByRole("button", { name: "Try again" });
      await again.waitFor();
      await removeFilter(s, "Supports VR / XR").waitFor();
      assert.deepEqual(await grid(s), []);
      assert.deepEqual(lists(s).filter(newer), []);
      s.api.setFacetsDown(false);
      await again.click();
      if (takes) {
        await shows(s, ["app-51"]);
        onePage(s, (p) => p.get("vr") === "supported");
      } else {
        await removeFilter(s, "Supports VR / XR").waitFor({ state: "detached" });
        await s.until(async () => (await grid(s)).length > 10);
        assert.deepEqual(lists(s).filter(newer), []);
      }
    } finally {
      await s.close();
    }
  }
});

test("types saved on the account that no tab has show as one chip, with no tab picked, and a tab takes their place", async () => {
  const s = await discover({ prepare: catalog(50, [{ projectType: "emulator", tags: [] }, { projectType: "tool", tags: [] }]) });
  try {
    await signIn(s, { projectTypes: ["tool", "emulator"] });
    await removeFilter(s, "Type: Tool, Emulator").waitFor();
    await shows(s, ["app-51", "app-52"]);
    assert.equal(await s.page.getByRole("group", { name: "Category" }).locator('[aria-pressed="true"]').count(), 0);
    assert.equal(await byGame(s).count(), 0);
    await tab(s, "Tools").click();
    await shows(s, ["app-52"]);
    assert.equal(await s.page.getByRole("group", { name: "Active filters" }).count(), 0);
  } finally {
    await s.close();
  }
});

const HM = { key: "harbour-masters", name: "Harbour Masters" };

test("a developer's name on an app's page opens what's theirs, past the first page, with a chip to remove; their profile is a link of its own", async () => {
  const s = await discover({
    prepare: (api) => {
      catalog(50, [{ developer: HM }])(api);
      api.setDetail("app-51", { developerBadges: { trusted: false, verified: true } });
    },
  });
  try {
    // Their one app, found by a search that finds others too: one app alone is the list opened from its page.
    await s.page.getByLabel("Search the catalog").fill("App 5");
    await s.until(async () => (await grid(s)).join() === "app-5,app-50,app-51");
    await s.page.locator('main article[data-slug="app-51"] .card-open').click();
    const app = s.page.locator(".page-layer:not([hidden])");
    assert.match(await app.locator(".developer-profile").getAttribute("href"), /\/developers\/harbour-masters$/);
    await app.getByRole("button", { name: HM.name, exact: true }).click();
    await removeFilter(s, `By ${HM.name}`).waitFor();
    assert.equal(await s.page.getByLabel("Search the catalog").inputValue(), "");
    await shows(s, ["app-51"]);
    onePage(s, (p) => p.get("developer") === HM.key && !p.has("search"));
    // Kept while the player is elsewhere, its name too.
    await s.page.getByRole("button", { name: /^Library ?\d*$/ }).click();
    await s.page.getByRole("button", { name: /^Discover ?\d*$/ }).click();
    await removeFilter(s, `By ${HM.name}`).click();
    await s.page.locator(".discover").waitFor();
  } finally {
    await s.close();
  }
});

test("Linux and ARM64 finds the one app with a Linux ARM64 file, past the first page, not one for Windows ARM64 and Linux x64", async () => {
  const s = await discover({
    config: { os: "windows", arch: "x64" },
    prepare: (api) => {
      catalog(50, [{}, {}])(api);
      api.setReleases("app-51", files("windows:arm64", "linux:x64"));
      api.setReleases("app-52", files("linux:arm64"));
    },
  });
  try {
    await s.page.getByRole("button", { name: /^Platform: / }).click();
    const platforms = s.page.getByRole("menu", { name: "Platform" });
    await platforms.getByRole("menuitemcheckbox", { name: "Linux" }).click();
    await platforms.getByRole("menuitemcheckbox", { name: /this computer/ }).click();
    await s.page.keyboard.press("Escape");
    await pickMore(s, "Runs on", "ARM64");
    await shows(s, ["app-52"]);
    await removeFilter(s, "Linux ARM64").waitFor();
    assert.equal(lists(s).at(-1).search.match(/[?&](os=linux|arch=arm64)/g).length, 2);
    // Without the platform, every ARM64 app.
    await removeFilter(s, "Linux").click();
    await removeFilter(s, "Windows ARM64").waitFor();
    await shows(s, ["app-51"]);
  } finally {
    await s.close();
  }
});

test("a site that can't filter by processor isn't asked to, and a whole list is filtered with nothing asked", async () => {
  const s = await discover({ prepare: (api) => (api.setOldCatalog(), api.setEntry("tampered-port", { tags: ["decomp"] })) });
  try {
    await s.page.getByRole("button", { name: /^More filters/ }).click();
    await s.page.getByRole("group", { name: "Download format" }).waitFor();
    assert.equal(await s.page.getByRole("group", { name: "Runs on" }).count(), 0);
    const before = lists(s).length;
    await tab(s, "Games").click();
    await subtype(s, "Source ports").click();
    await shows(s, ["tampered-port"]);
    await subtype(s, "Recreations").click();
    await shows(s, ["test-port", "tampered-port", "test-remake"]);
    await subtype(s, "Source ports").click();
    await shows(s, ["test-port", "test-remake"]);
    await pickMore(s, "Reviews", "Doesn't run");
    await shows(s, ["test-remake"]);
    await s.page.waitForTimeout(500);
    assert.equal(lists(s).length, before);
  } finally {
    await s.close();
  }
});

for (const [view, resource] of [["Apps", "apps"], ["Grouped by game", "games-catalog"]])
  test(`${view}: Clear all hides the library's and hidden apps again too, a Library chip alone on or with filters, and leaves both as they are`, async () => {
    const library = [{ id: "entry_app-1", slug: "app-1", addedAt: 1 }];
    const browseHidden = [{ id: "entry_app-2", slug: "app-2", name: "App 2" }];
    const s = await discover({
      state: { library, settings: { browseHidden } },
      prepare: (api) => {
        api.addApps(50, () => ({ consoles: ["n64"], tags: ["recreation"] }));
        api.addApps(1, () => ({ consoles: ["n64"], tags: ["recomp"] }));
      },
    });
    try {
      await tab(s, "Games").click();
      if (view !== "Apps") await byGame(s).click();
      // The list's own, not the front page's shelves.
      const card = (slug) => s.page.locator(view === "Apps" ? `main article[data-slug="${slug}"]:not(.discover *)` : `[data-game-card="${slug}"]`);
      const clear = s.page.getByRole("button", { name: "Clear all" });
      const chips = () => s.page.getByRole("group", { name: "Active filters" }).getByRole("button", { name: /^Remove filter/ }).evaluateAll((all) => all.map((b) => b.getAttribute("aria-label").slice("Remove filter ".length)));
      const mine = s.page.getByLabel("Apps in your library", { exact: true });
      const hidden = s.page.getByLabel("Hidden apps", { exact: true });
      const asked = () => lists(s, resource).length;
      const settled = async (count) => {
        await s.page.waitForTimeout(500);
        assert.equal(asked(), count);
      };
      await card("app-3").waitFor();
      await tab(s, "All").click();
      await s.until(async () => (await clear.count()) === 0);
      await s.page.getByRole("button", { name: /^More filters/ }).click();
      await card("app-3").waitFor();

      // A Library chip alone: the same list, with nothing asked for again.
      await s.page.waitForTimeout(500);
      const before = asked();
      await mine.selectOption("show");
      await card("app-1").waitFor();
      assert.deepEqual(await chips(), ["Apps in your library shown"]);
      await clear.click();
      await card("app-1").waitFor({ state: "detached" });
      assert.equal(await clear.count(), 0);
      await hidden.selectOption("show");
      await card("app-2").waitFor();
      assert.deepEqual(await chips(), ["Hidden apps shown"]);
      await clear.click();
      await card("app-2").waitFor({ state: "detached" });
      await settled(before);

      // With a filter: one question for the whole list, and never the last one's cards without their chips.
      await tab(s, "Games").click();
      await subtype(s, "Recomps").click();
      await card("app-51").waitFor();
      await mine.selectOption("show");
      await hidden.selectOption("only");
      await card("app-51").waitFor({ state: "detached" });
      await s.page.waitForTimeout(500);
      const filtered = asked();
      await s.page.evaluate(() => {
        window.__flashed = [];
        new MutationObserver(() => {
          const cards = [...document.querySelectorAll("main article[data-slug]:not(.discover *), [data-game-card]")].map((c) => c.dataset.slug ?? c.dataset.gameCard);
          if (cards.some((slug) => ["app-1", "app-2", "app-51"].includes(slug))) window.__flashed.push(cards.join());
        }).observe(document.querySelector("main"), { childList: true, subtree: true });
      });
      await clear.click();
      await card("app-3").waitFor();
      assert.deepEqual(await chips(), []);
      assert.equal(await clear.count(), 0);
      assert.deepEqual([await mine.inputValue(), await hidden.inputValue()], ["hide", "hide"]);
      assert.equal(await tab(s, "All").getAttribute("aria-pressed"), "true");
      await settled(filtered + 1);
      assert.deepEqual(await s.page.evaluate(() => window.__flashed), []);

      // Still hidden and in the library, which only how they're listed was reset for.
      await hidden.selectOption("only");
      await card("app-2").waitFor();
      await hidden.selectOption("hide");
      await mine.selectOption("show");
      await card("app-1").waitFor();
      assert.match(await s.page.getByRole("button", { name: /^Library ?\d*$/ }).textContent(), /1$/);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  });

for (const [view, resource] of [["Apps", "apps"], ["Grouped by game", "games-catalog"]])
  test(`${view}: a filter picked mid-scroll starts its list from the top, ticks close together are one question, and a slow earlier answer never replaces a newer one`, async () => {
    const s = await discover({
      prepare: (api) => {
        api.addApps(60, () => ({ consoles: ["n64"], tags: ["recreation"] }));
        api.addApps(1, () => ({ consoles: ["n64"], tags: ["recomp"] }));
        api.addApps(1, () => ({ consoles: ["n64"], tags: ["decomp"] }));
      },
    });
    try {
      await tab(s, "Games").click();
      if (view !== "Apps") await byGame(s).click();
      const shown = () => s.page.locator(view === "Apps" ? "main article[data-slug]" : "[data-game-card]").count();
      await s.until(async () => (await shown()) >= 20);
      const top = () => s.page.evaluate(() => document.querySelector(".shell > main").scrollTop);
      await s.page.evaluate(() => document.querySelector(".shell > main").scrollTo(0, 1400));
      await s.until(async () => (await top()) > 1000);
      const late = s.api.holdBack(({ path, args }) => /list/i.test(path) && args.kinds?.[0] === "recomp");
      await subtype(s, "Recomps").click();
      await s.until(async () => (await top()) < 300);
      await s.until(() => lists(s, resource).some((u) => u.searchParams.get("kinds") === "recomp"));
      await s.page.evaluate(() => {
        window.pressKinds = async (...names) => {
          for (const name of names) {
            [...document.querySelectorAll(".subtype-pills button")].find((p) => p.textContent === name).click();
            await new Promise((done) => setTimeout(done));
          }
        };
      });
      await s.page.evaluate(() => window.pressKinds("Recomps", "Source ports"));
      // The only card left, so it isn't the last list's.
      await s.until(async () => (await shown()) === 1);
      const only = (slug) => s.page.locator(view === "Apps" ? `main article[data-slug="${slug}"]` : `[data-game-card="${slug}"]`);
      await only("app-62").waitFor();
      late();
      await s.page.waitForTimeout(500);
      assert.equal(await only("app-61").count(), 0, "the slow answer isn't drawn");
      assert.equal(await only("app-62").count(), 1);
      // Several presses in a row: the list is asked for once, for where they end.
      const before = lists(s, resource).length;
      await s.page.evaluate(() => window.pressKinds("Recreations", "All games", "Recomps"));
      await only("app-61").waitFor();
      assert.equal(lists(s, resource).length, before + 1);
    } finally {
      await s.close();
    }
  });

// ── TV mode ──────────────────────────────────────────────────────────────────

const tv = async (options) => {
  const s = await openApp({ state: { ...installed, settings: { tvMode: "on", tv: { style: "big" } } }, ready: ".tv-tab.selected", ...options });
  await s.tap("RightTrigger2");
  await s.page.locator(".tv-chip-row.consoles").waitFor();
  await s.page.locator(".tv-discover .tv-tile").first().waitFor();
  return s;
};
const tiles = (s) => s.page.evaluate(() => [...document.querySelectorAll(".tv-discover .tv-tile")].sort((a, b) => a.dataset.index - b.dataset.index).map((t) => t.getAttribute("aria-label")));
const tilesAre = (s, names) => s.until(async () => JSON.stringify(await tiles(s)) === JSON.stringify(names)).catch(async () => assert.deepEqual(await tiles(s), names));
const row = (s) => s.page.locator(".tv-dropdown li.focused").first().innerText().then((text) => text.split("\n")[0]);
/** Filter's rows that open a list of their own, called what the row is. */
const LISTS = ["Category", "Genre", "Architecture", "Graphics", "Features", "VR and dual screen", "Players"];
/** Down the list to the row called `name`, and A on it. */
const pickRow = async (s, name) => {
  for (let i = 0, was; i < 30 && (was = await row(s)) !== name; i++) {
    await s.tap("DPadDown");
    // Read once it has moved: a press sent before then goes past the row.
    await s.until(async () => (await row(s)) !== was);
  }
  assert.equal(await row(s), name);
  await s.tap("South");
  // Its list is there before the next row is read: read from the list before it, the first press down goes past the first row.
  if (LISTS.includes(name)) await s.page.getByRole("dialog", { name, exact: true }).waitFor();
};
const summary = (s) => s.page.locator(".tv-filter-summary").getAttribute("aria-label");

test("TV: Handhelds asks the catalog for them, more than it takes at once too, and finds the one app, on a later page", async () => {
  const maker = (brand, ids) => ids.map((id) => ({ id, name: id.toUpperCase(), brand }));
  const s = await tv({
    prepare: (api) => {
      // Nine handhelds, among their makers' home consoles: two questions.
      api.setConsoles([...maker("Nintendo", ["n64", "snes", "gb", "gbc", "gba", "vb", "nds", "3ds", "switch"]), ...maker("Sega", ["gg", "genesis"]), ...maker("PlayStation", ["psp", "ps1"])]);
      catalog(50, [{ consoles: ["psp"] }])(api);
    },
  });
  try {
    // With an app installed, the first page isn't a screenful, and Discover asks for the next by itself: that first, so
    // everything asked from here on is for Handhelds.
    await s.until(() => lists(s).some((u) => u.searchParams.has("cursor")));
    const before = lists(s).length;
    await s.tap("West");
    await pickRow(s, "Handhelds");
    await tilesAre(s, ["App 51"]);
    const asked = lists(s).slice(before).map((u) => (u.searchParams.get("consoles") ?? u.searchParams.get("console")).split(","));
    assert.deepEqual(asked.flat().sort(), ["3ds", "gb", "gba", "gbc", "gg", "nds", "psp", "switch", "vb"]);
    assert.ok(asked.length === 2 && asked.every((systems) => systems.length <= 8), JSON.stringify(asked));
  } finally {
    await s.close();
  }
});

test("TV: Category and Architecture open lists of their own, B goes back one, and Clear all filters takes everything off", async () => {
  const s = await tv({
    prepare: (api) => {
      catalog(50, [{ tags: ["decomp"] }, { tags: ["decomp"] }])(api);
      api.setReleases("app-51", files("windows:arm64", "linux:x64"));
      api.setReleases("app-52", files("linux:arm64"));
    },
  });
  try {
    await s.tap("West");
    await pickRow(s, "Category");
    await pickRow(s, "Source ports");
    await s.tap("East");
    await s.until(async () => (await row(s)) === "Sort");
    await tilesAre(s, ["App 51", "App 52"]);
    await pickRow(s, "Architecture");
    await pickRow(s, "ARM64");
    await tilesAre(s, ["App 52"]);
    assert.match(await summary(s), /Source ports, Linux ARM64$/);
    // On a Steam Deck's screen every name is whole, with the filters first and the usual order and library choice left out.
    await s.tap("East");
    await s.until(async () => (await row(s)) === "Sort");
    await pickRow(s, "Handhelds");
    const pills = s.page.locator(".tv-filter-summary span");
    await s.until(async () => (await pills.allInnerTexts()).join() === "Handhelds,Source ports,Linux ARM64");
    assert.deepEqual(await pills.evaluateAll((all) => all.filter((p) => p.scrollWidth > p.clientWidth).map((p) => p.innerText)), []);
    await pickRow(s, "Handhelds");
    await pickRow(s, "Clear all filters");
    await s.until(async () => !/Source ports|ARM64/.test(await summary(s)));
    await s.until(async () => (await tiles(s)).length > 2);
    await s.tap("East");
    await s.page.locator(".tv-dropdown").waitFor({ state: "detached" });
    await s.page.locator(".tv-tile.focused").waitFor();
  } finally {
    await s.close();
  }
});

test("TV: Category takes several kinds of game, each named at the top, and Emulators has no Genre and takes off the one picked", async () => {
  const s = await tv({ prepare: catalog(50, [{ tags: ["recomp"] }, { tags: ["decomp"] }, { projectType: "emulator", tags: [] }]) });
  const names = () => s.page.locator(".tv-dropdown li").allInnerTexts().then((all) => all.map((text) => text.split("\n")[0]));
  const back = async () => {
    await s.tap("East");
    await s.until(async () => (await row(s)) === "Sort");
  };
  try {
    await s.tap("West");
    await pickRow(s, "Category");
    await pickRow(s, "Recomps");
    await pickRow(s, "Source ports");
    await tilesAre(s, ["App 51", "App 52"]);
    onePage(s, (p) => p.get("kinds") === "recomp,sourcePort" && !p.has("projectTypes") && !p.has("projectType"));
    assert.match(await summary(s), /Recomps, Source ports$/);
    await back();
    await pickRow(s, "Genre");
    await pickRow(s, "RPG");
    await s.until(async () => /RPG/.test(await summary(s)));
    await back();
    await pickRow(s, "Category");
    await pickRow(s, "Emulators");
    await tilesAre(s, ["App 53"]);
    assert.match(await summary(s), /Emulators$/);
    await back();
    assert.ok(!(await names()).includes("Genre"), (await names()).join());
  } finally {
    await s.close();
  }
});

test("TV: Features and VR have Browse's choices in lists of their own, and Most starred is the site's order", async () => {
  const s = await tv({
    prepare: catalog(50, [{ features: ["portable"] }, { features: ["portable", "save-states", "vr-only"], stars: 3 }, { features: ["portable", "save-states", "vr-support"], stars: 8 }]),
  });
  const back = async () => {
    await s.tap("East");
    await s.until(async () => (await row(s)) === "Sort");
  };
  try {
    await s.tap("West");
    await pickRow(s, "Features");
    await pickRow(s, "Quick save or save state");
    await pickRow(s, "Portable");
    // The first pick alone finds the same two: the list asked for with both, not that one still on the screen.
    await s.until(() => lists(s).some((u) => u.searchParams.get("features") === "save-states,portable"));
    await tilesAre(s, ["App 52", "App 53"]);
    onePage(s, (p) => p.get("features") === "save-states,portable");
    await back();
    for (const order of ["Recently updated", "Top rated", "Most starred"]) {
      await s.tap("DPadRight");
      await s.until(async () => (await summary(s)).includes(order));
    }
    await tilesAre(s, ["App 53", "App 52"]);
    await pickRow(s, "VR and dual screen");
    await pickRow(s, "Supports VR / XR");
    await tilesAre(s, ["App 53", "App 52"]);
    await pickRow(s, "Hide VR only");
    await tilesAre(s, ["App 53"]);
    onePage(s, (p) => p.get("vr") === "supported" && p.get("excludeFeatures") === "vr-only");
    await back();
    await pickRow(s, "Clear all filters");
    await s.until(async () => !/Portable|VR/.test(await summary(s)));
  } finally {
    await s.close();
  }
});

test("TV: Graphics and Players have lists of their own, with one number at a time, and the summary names them", async () => {
  const s = await tv({ prepare: together() });
  const back = async () => {
    await s.tap("East");
    await s.until(async () => (await row(s)) === "Sort");
  };
  const ticked = () => s.page.locator(".tv-dropdown li").allInnerTexts().then((all) => all.filter((text) => text.includes("✓")).map((text) => text.split("\n")[0]));
  try {
    await s.tap("West");
    await pickRow(s, "Graphics");
    await pickRow(s, "Vulkan");
    await tilesAre(s, ["App 51", "App 53", "App 55"]);
    onePage(s, (p) => p.get("gpuApi") === "vulkan");
    await back();
    await pickRow(s, "Players");
    await s.page.locator(".tv-dropdown").getByText("Often taken from the original game, so a port can differ.").waitFor();
    await s.tap("South");
    await s.until(async () => (await ticked()).join() === "Local multiplayer");
    await pickRow(s, "4+ players, same device");
    await s.until(async () => (await ticked()).join() === "4+ players, same device");
    await tilesAre(s, ["App 53", "App 55"]);
    await pickRow(s, "Online multiplayer");
    await tilesAre(s, ["App 53"]);
    onePage(s, (p) => p.get("gpuApi") === "vulkan" && p.get("localPlayers") === "4" && p.get("mpMode") === "online");
    await pickRow(s, "Co-op");
    await s.until(async () => /Vulkan, 4\+ players, same device, Online multiplayer, Co-op$/.test(await summary(s)));
    // On a Steam Deck's screen every name shown is whole; the rest are a number.
    const pills = s.page.locator(".tv-filter-summary span");
    const whole = async () => assert.deepEqual(await pills.evaluateAll((all) => all.filter((p) => p.scrollWidth > p.clientWidth).map((p) => p.innerText)), [], (await pills.allInnerTexts()).join(" | "));
    await whole();
    await back();
    await pickRow(s, "Graphics");
    await pickRow(s, "Metal");
    await s.until(async () => (await pills.allInnerTexts()).join() === "Vulkan,Metal,4+ players, same device,+2");
    await whole();
    await back();
    await pickRow(s, "Clear all filters");
    await s.until(async () => !/Vulkan|players|Co-op/.test(await summary(s)));
  } finally {
    await s.close();
  }
});

test("TV: a search for a word that names an order is asked for, with an order picked", async () => {
  const s = await tv({ prepare: catalog(50, [{ stars: 9 }, { name: "Fox stars", projectName: "Fox stars" }]) });
  try {
    await s.tap("West");
    for (const order of ["Recently updated", "Top rated", "Most starred"]) {
      await s.tap("DPadRight");
      await s.until(async () => (await summary(s)).includes(order));
    }
    await s.tap("East");
    await s.until(async () => (await tiles(s))[0] === "App 51");
    await s.page.keyboard.press("/");
    await s.page.locator(".tv-osk-field").waitFor();
    await s.page.keyboard.type("stars", { delay: 40 });
    await s.until(async () => (await s.page.locator(".tv-osk-field").innerText()).includes("stars"));
    await s.page.keyboard.press("Enter");
    await tilesAre(s, ["Fox stars"]);
    onePage(s, (p) => p.get("search") === "stars");
  } finally {
    await s.close();
  }
});

test("TV: Most starred places the library's own games by the site's order, and In library says it can't", async () => {
  const mine = (slug) => ({ id: `entry_${slug}`, slug, addedAt: 1 });
  const s = await tv({
    // Kept in the library, uninstalled: the second by stars, and one of no stars.
    state: {
      library: [...installed.library, mine("app-51"), mine("app-3")],
      installs: installed.installs,
      settings: { tvMode: "on", tv: { style: "big" } },
    },
    prepare: catalog(50, [{ stars: 500 }, { stars: 9000 }, { stars: 70 }]),
  });
  try {
    await s.until(async () => (await tiles(s)).slice(0, 2).sort().join() === "App 3,App 51");
    const before = s.api.apiRequests().length;
    await s.tap("West");
    for (const order of ["Recently updated", "Top rated", "Most starred"]) {
      await s.tap("DPadRight");
      await s.until(async () => (await summary(s)).includes(order));
    }
    await s.until(async () => (await tiles(s)).slice(0, 3).join() === "App 52,App 51,App 53").catch(async () => assert.deepEqual((await tiles(s)).slice(0, 3), ["App 52", "App 51", "App 53"]));
    onePage(s, (p) => p.get("sort") === "stars" && !p.has("cursor"));
    assert.deepEqual(s.api.apiRequests().slice(before).filter((r) => /\/apps\/app-(3|51)\b/.test(r)), [], "no request for each game");
    await s.tap("DPadDown");
    await s.tap("DPadLeft");
    await s.until(async () => (await summary(s)).includes("In library"));
    await s.page.getByText("Games in your library can't be sorted by stars yet").waitFor();
    assert.deepEqual(await tiles(s), []);
  } finally {
    await s.close();
  }
});

test("TV: a filter the site no longer offers goes from what's picked, and the list is never asked for with it", async () => {
  let answer;
  const s = await tv({
    beforeLoad: offeredBefore,
    prepare: (api) => {
      catalog(50, [{ features: ["portable"] }, { features: ["portable"] }])(api);
      api.setAnyOf(false);
      answer = api.holdBack(isFacets);
    },
  });
  try {
    await s.tap("West");
    await pickRow(s, "VR and dual screen");
    await pickRow(s, "Supports VR / XR");
    await s.until(async () => /VR/.test(await summary(s)));
    await s.tap("East");
    await s.until(async () => (await row(s)) === "Sort");
    await pickRow(s, "Features");
    await pickRow(s, "Portable");
    await s.page.waitForTimeout(600);
    assert.deepEqual(lists(s).filter(newer), []);
    answer();
    await tilesAre(s, ["App 51", "App 52"]);
    assert.match(await summary(s), /Portable$/);
    assert.doesNotMatch(await summary(s), /VR/);
    assert.deepEqual(lists(s).filter(newer).map((u) => [u.searchParams.get("features"), u.searchParams.get("vr")]), [["portable", null]]);
  } finally {
    await s.close();
  }
});

test("TV: a list whose every filter the site stops offering, while it's open, goes back to Filter with its pick taken off", async () => {
  for (const [name, pick] of [["VR and dual screen", "Supports VR / XR"], ["Architecture", "ARM64"], ["Graphics", "Vulkan"], ["Players", "Local multiplayer"]]) {
    let answer;
    const s = await tv({
      beforeLoad: offeredBefore,
      prepare: (api) => {
        catalog(50, [])(api);
        api.setOldCatalog();
        answer = api.holdBack(isFacets);
      },
    });
    try {
      await s.tap("West");
      await pickRow(s, name);
      await pickRow(s, pick);
      await s.until(async () => (await summary(s)).includes(pick));
      answer();
      await s.page.getByRole("dialog", { name: "Filter/Sort", exact: true }).waitFor({ timeout: 10000 });
      assert.equal(await row(s), "Sort");
      assert.ok(!(await summary(s)).includes(pick), await summary(s));
      assert.equal(await s.page.locator(".tv-dropdown").getByText(name, { exact: true }).count(), 0, "nothing opens it again");
      // The buttons work the list shown, and B closes it.
      await s.tap("DPadDown");
      await s.until(async () => (await row(s)) === "Games");
      await s.tap("East");
      await s.page.locator(".tv-dropdown").waitFor({ state: "detached" });
      assert.deepEqual(lists(s).filter(newer), []);
    } finally {
      await s.close();
    }
  }
});

test("TV: More by on a game's page opens its developer's games in Discover, past the first page", async () => {
  const s = await tv({ prepare: (api) => catalog(50, [{ developer: HM }])(api) });
  try {
    await s.page.locator(".tv-tile.focused").waitFor();
    // Their one app, found by a search that finds others too: one app alone is the list opened from its page.
    await s.page.keyboard.press("/");
    await s.page.locator(".tv-osk-field").waitFor();
    await s.page.keyboard.type("App 5", { delay: 40 });
    await s.until(async () => (await s.page.locator(".tv-osk-field").innerText()).includes("App 5"));
    await s.page.keyboard.press("Enter");
    await tilesAre(s, ["App 5", "App 50", "App 51"]);
    await s.page.locator(".tv-tile.focused").waitFor();
    for (let i = 0; i < 4 && (await s.page.locator(".tv-tile.focused").getAttribute("aria-label")) !== "App 51"; i++) {
      await s.tap("DPadRight");
      await s.page.waitForTimeout(100);
    }
    await s.tap("North");
    const details = s.page.locator(".tv-details");
    await details.getByRole("button", { name: `More by ${HM.name}` }).waitFor();
    const focused = () => s.page.evaluate(() => [...document.querySelectorAll(".tv-details-actions button")].map((b) => b.innerText.trim()));
    const at = (await focused()).indexOf(`More by ${HM.name}`);
    for (let i = 0; i < at; i++) await s.tap("DPadRight");
    await s.tap("South");
    await details.waitFor({ state: "detached" });
    await tilesAre(s, ["App 51"]);
    onePage(s, (p) => p.get("developer") === HM.key && !p.has("search"));
    assert.match(await summary(s), new RegExp(`By ${HM.name}$`));
    await s.tap("West");
    await pickRow(s, `Only by ${HM.name}`);
    await s.until(async () => (await tiles(s)).length > 2);
  } finally {
    await s.close();
  }
});
