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

test("a card pressed as a new search is asked for, and let go before its answer, opens the app's page", async () => {
  await page.reload();
  await page.getByRole("button", { name: "Discover" }).first().click();
  const card = page.locator('article[data-slug="tampered-port"]');
  await card.first().waitFor();
  let release;
  const gate = new Promise((r) => (release = r));
  const searches = /\/api\/v1\/(apps|games)\?.*search=/;
  await page.route(searches, async (route) => {
    await gate;
    return route.continue();
  });
  const asked = page.waitForRequest(/\/api\/v1\/apps\?.*search=Tampered/);
  await page.getByLabel("Search the catalog").fill("Tampered");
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
  await page.unroute(searches);
});

test("a search that fails doesn't leave the last list under it", async () => {
  await page.reload();
  await page.getByRole("button", { name: "Discover" }).first().click();
  await page.locator('article[data-slug="tampered-port"]').first().waitFor();
  const searches = /\/api\/v1\/apps\?.*search=/;
  await page.route(searches, (route) => route.fulfill({ status: 500, body: "no" }));
  await page.getByLabel("Search the catalog").fill("Tampered");
  await page.getByText("Couldn't reach quiverlauncher.com. Check your connection and try again.").waitFor();
  assert.equal(await kinds(), 0);
  await page.unroute(searches);
});
