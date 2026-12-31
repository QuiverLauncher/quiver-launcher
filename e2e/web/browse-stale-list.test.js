/**
 * Picking a Project type while the filtered list is still on its way (or fails): Browse shows nothing of the last
 * list meanwhile, rather than its apps of other kinds under the new filter.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

let s, page;

before(async () => {
  s = await openApp({ prepare: (api) => api.addApps(6, (i) => ({ projectType: i % 2 ? "tool" : "port" })) });
  ({ page } = s);
});

after(async () => {
  await s?.close();
  await stop();
});

const kinds = () => page.locator("article[data-slug]").count();

for (const [mode, kind, label] of [["slow", "port", "Port"], ["failing", "tool", "Tool"]]) {
  test(`${mode} filtered request: no apps of other kinds show under ${label}`, async () => {
    await page.getByRole("button", { name: "Discover" }).first().click();
    await s.until(async () => (await kinds()) > 0);
    const before = await kinds();
    assert.ok(before > 0);
    let release;
    const gate = new Promise((r) => (release = r));
    await page.route(new RegExp(`/api/v1/apps\\?.*projectType=${kind}`), async (route) => {
      if (mode === "failing") return route.fulfill({ status: 500, body: "no" });
      await gate;
      return route.continue();
    });
    if (!(await page.getByRole("button", { name: /Project type/ }).isVisible())) await page.locator(".browse-bar .search-filters").click();
    await page.getByRole("button", { name: /Project type/ }).click();
    await page.getByRole("menuitemcheckbox", { name: label }).click();
    await page.waitForTimeout(600);
    assert.equal(await kinds(), 0, "the last list's cards must be gone while the filtered list is on its way");
    release();
    // Back to every kind, for the next one.
    await page.getByRole("menuitemcheckbox", { name: label }).click();
    await s.until(async () => (await kinds()) >= before);
    await page.unroute(new RegExp(`/api/v1/apps\\?.*projectType=${kind}`));
  });
}

test("an app of another kind in a Port list (a stale cache or a page of the last list) isn't drawn", async () => {
  await page.getByRole("button", { name: "Discover" }).first().click();
  await s.until(async () => (await kinds()) > 0);
  await page.route(/\/api\/v1\/apps\?.*projectType=port/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    // A tool in the answer, as a leaked page of the unfiltered list would have.
    const tool = { ...body.items[0], id: "leaked-tool", slug: "leaked-tool", projectName: "Leaked Tool", projectType: "tool" };
    await route.fulfill({ response, json: { ...body, items: [tool, ...body.items] } });
  });
  if (!(await page.getByRole("button", { name: /Project type/ }).isVisible())) await page.locator(".browse-bar .search-filters").click();
  await page.getByRole("button", { name: /Project type/ }).click();
  await page.getByRole("menuitemcheckbox", { name: "Port" }).click();
  await s.until(async () => (await page.locator("article[data-slug]").count()) > 0);
  await page.waitForTimeout(400);
  assert.equal(await page.locator('article[data-slug="leaked-tool"]').count(), 0);
});

/** Browse from the start, with its list's cards in. */
const browse = async () => {
  await page.reload();
  await page.getByRole("button", { name: "Discover" }).first().click();
  await page.locator('article[data-slug="tampered-port"]').first().waitFor();
};
const SEARCHES = /\/api\/v1\/(apps|games)\?.*search=/;
const askedFor = (search) => page.waitForRequest((r) => r.url().includes("/api/v1/apps?") && new URL(r.url()).searchParams.get("search") === search);
const box = () => page.getByLabel("Search the catalog");
/** Runs `during` with every search's answer held back until it calls `release`, or is done or fails. */
const holdingSearches = async (during) => {
  let release;
  const gate = new Promise((r) => (release = r));
  await page.route(SEARCHES, async (route) => {
    await gate;
    return route.continue();
  });
  try {
    await during(release);
  } finally {
    release();
    await page.unroute(SEARCHES);
  }
};

test("a card pressed as a new search is asked for, and let go before its answer, opens the app's page", async () => {
  await browse();
  const card = page.locator('article[data-slug="tampered-port"]');
  await holdingSearches(async (release) => {
    const asked = askedFor("Tampered");
    await box().fill("Tampered");
    // The front page's shelves gone, and with them their own card of the app.
    await page.getByText(/Searching apps for “Tampered”/).waitFor();
    await card.locator(".card-open").hover();
    await page.mouse.down();
    await asked;
    await page.mouse.up();
    await page.locator(".page-layer:not([hidden]) .app-actions").waitFor();
    release();
    await page.locator(".page-layer:not([hidden]) .back-link").click();
    await page.locator('article[data-slug="test-remake"]').waitFor({ state: "detached" });
    assert.equal(await card.count(), 1, "then the search's own results");
  });
});

test("a search that fails doesn't leave the last list under it, nor bring it back while it's tried again", async () => {
  await browse();
  await page.route(SEARCHES, (route) => route.fulfill({ status: 500, body: "no" }));
  try {
    await box().fill("Tampered");
    await page.getByText("Couldn't reach quiverlauncher.com. Check your connection and try again.").waitFor();
    assert.equal(await kinds(), 0);
  } finally {
    await page.unroute(SEARCHES);
  }
  await holdingSearches(async (release) => {
    const asked = askedFor("Tampered");
    await page.getByRole("button", { name: "Try again" }).click();
    await asked;
    await page.locator(".more .spinner").waitFor();
    assert.equal(await kinds(), 0, "nothing of the last list while it's tried again");
    release();
    await page.locator('article[data-slug="tampered-port"]').waitFor();
    assert.equal(await kinds(), 1, "then the search's own results");
  });
});

const bar = () => page.getByRole("toolbar", { name: "Selected apps" });
const selected = (count) => bar().locator(".tick-count", { hasText: count }).waitFor();
const selectAll = () => bar().getByRole("button", { name: "Select all" });
/** Ctrl+A with the focus on a card, as it's the search box's own while that has it. */
const ctrlA = async () => {
  await page.locator('article[data-slug="tampered-port"] .card-open').first().focus();
  await page.keyboard.press("Control+a");
};
/** One app of the whole list selected, with Select all there for the rest. */
const selectOne = async () => {
  await browse();
  await page.locator('article[data-slug="tampered-port"]').last().click({ modifiers: ["Control"] });
  await selected(/^1 selected$/);
  await selectAll().waitFor();
};

for (const how of ["the button", "Ctrl+A"])
  test(`Select all by ${how} takes none of the last list's apps while a new search is on its way, and keeps those selected`, async () => {
    await selectOne();
    await holdingSearches(async (release) => {
      const asked = askedFor("App");
      await box().fill("App");
      await asked;
      await page.locator(".more .spinner").waitFor();
      if (how === "the button") assert.equal(await selectAll().count(), 0, "not offered for the last list");
      else {
        await ctrlA();
        // One card at a time still selects, so the count is of the presses before it too.
        await page.locator('article[data-slug="test-remake"]').click();
        await selected(/^2 selected$/);
        await page.locator('article[data-slug="test-remake"]').click();
      }
      await selected(/^1 selected$/);

      // The search's own six, with the one selected before.
      release();
      await page.locator('article[data-slug="tampered-port"]').waitFor({ state: "detached" });
      await selected(/^1 selected \(1 not showing\)$/);
      if (how === "the button") await selectAll().click();
      else {
        await page.locator("article[data-slug] .card-open").first().focus();
        await page.keyboard.press("Control+a");
      }
      await selected(/^7 selected \(1 not showing\)$/);
      await bar().getByRole("button", { name: "Done" }).click();
    });
  });

test("Select all takes none of the last list's apps from the first key of a new search, before it's asked for", async () => {
  await selectOne();
  // The wait for more typing (App.tsx's useDebounced), never up, so the presses are always inside it.
  await page.evaluate(() => {
    const { setTimeout } = window;
    window.setTimeout = (act, ms, ...args) => (ms === 150 ? 0 : setTimeout(act, ms, ...args));
  });
  let asked = false;
  const listen = (r) => (asked ||= SEARCHES.test(r.url()));
  page.on("request", listen);
  try {
    await box().fill("App");
    await page.getByText(/Searching apps for “App”/).waitFor();
    assert.equal(await selectAll().count(), 0);
    await ctrlA();
    // The card after it, so the count is of the press before it too.
    await page.locator('article[data-slug="test-remake"]').click();
    await selected(/^2 selected$/);
    assert.equal(asked, false, "not asked for yet");
  } finally {
    page.off("request", listen);
    await page.reload();
  }
});
