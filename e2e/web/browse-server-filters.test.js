/**
 * Browse's server-side Player reports (verdict/verdicts) and Download format
 * (format/formats) filters: sends the server-side query params directly to
 * /api/v1/apps and renders matching cards without extra per-app /releases calls.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

let s, page;

before(async () => {
  // More than a page of apps, none rated or with a file, so the filters are the site's to answer.
  s = await openApp({ prepare: (api) => api.addApps(30, () => ({ consoles: ["n64"], recommended: 0, reviewCount: 0 })) });
  ({ page } = s);
});

after(async () => {
  await s?.close();
  await stop();
});

const appRequests = () =>
  s.api
    .apiRequests()
    .map((r) => new URL(r, "http://x"))
    .filter((u) => u.pathname === "/api/v1/apps");

const releaseRequests = () =>
  s.api
    .apiRequests()
    .map((r) => new URL(r, "http://x"))
    .filter((u) => /^\/api\/v1\/apps\/[^/]+\/releases$/.test(u.pathname));

const shownSlugs = () =>
  page.locator("article[data-slug]").evaluateAll((all) => all.map((a) => a.dataset.slug));

test("Player reports and Download format filters query /api/v1/apps directly and compose cleanly", async () => {
  await page.getByRole("button", { name: "Discover" }).first().click();
  await s.until(async () => (await page.locator("article[data-slug]").count()) > 0);
  const releasesBefore = releaseRequests().length;

  // Open More filters and select a single verdict ("Doesn't run").
  await page.getByRole("button", { name: /^More filters/ }).click();
  await page.getByRole("region", { name: "More filters" }).getByRole("button", { name: "Doesn't run" }).click();

  await s.until(async () => {
    const slugs = await shownSlugs();
    return slugs.length === 1 && slugs[0] === "test-remake";
  });
  assert.equal(appRequests().at(-1)?.searchParams.get("verdict"), "broken");
  assert.equal(appRequests().at(-1)?.searchParams.get("verdicts"), null);

  // Add a second verdict ("Runs great") -> plural `verdicts=runs,broken` (or `broken,runs`).
  await page.getByRole("region", { name: "More filters" }).getByRole("button", { name: "Runs great" }).click();

  await s.until(async () => (await shownSlugs()).length === 3);
  assert.deepEqual(
    appRequests()
      .at(-1)
      ?.searchParams.get("verdicts")
      ?.split(",")
      .sort(),
    ["broken", "runs"],
  );

  // Combine with a single Download format ("Flatpak") -> only Tampered Port matches. The site's list of the two verdicts
  // is whole and says its apps' formats, so it's narrowed here, with nothing asked.
  const listsBefore = appRequests().length;
  await page.getByRole("region", { name: "More filters" }).getByRole("button", { name: "Flatpak" }).click();

  await s.until(async () => {
    const slugs = await shownSlugs();
    return slugs.length === 1 && slugs[0] === "tampered-port";
  });

  // Add AppImage -> Test Port + Tampered Port.
  await page.getByRole("region", { name: "More filters" }).getByRole("button", { name: "AppImage" }).click();

  await s.until(async () => {
    const slugs = await shownSlugs();
    return slugs.length === 2 && slugs.includes("test-port") && slugs.includes("tampered-port");
  });
  assert.equal(appRequests().length, listsBefore, "nothing asked for a part of a whole list");

  // Zero N+1 per-app /releases fetches happened during format filtering!
  assert.equal(releaseRequests().length, releasesBefore);

  // Clear all resets both server-side filters cleanly.
  await page.getByRole("button", { name: "Clear all" }).click();
  await s.until(async () => {
    const last = appRequests().at(-1)?.searchParams;
    return Boolean(last) && !last.has("verdict") && !last.has("verdicts") && !last.has("format") && !last.has("formats");
  });
});
