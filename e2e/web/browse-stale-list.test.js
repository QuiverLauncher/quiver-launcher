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
