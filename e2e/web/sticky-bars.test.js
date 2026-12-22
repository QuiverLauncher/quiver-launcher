/**
 * The controls that lead the way stay on the screen while a page scrolls: Discover's search, and a page's way back
 * (a Back button that shows once the page's own Back link has scrolled out of sight).
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";
import * as reach from "../reach.js";

let s, page;

before(async () => {
  s = await openApp({ prepare: (api) => api.addApps(60) });
  ({ page } = s);
});

after(async () => {
  await s?.close();
  await stop();
});

const scrollTo = (top) =>
  page.evaluate(async (top) => {
    document.querySelector(".shell > main").scrollTop = top;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, top);
const topBarBottom = () => page.evaluate(() => document.querySelector(".topbar").getBoundingClientRect().bottom);

test("Discover's search stays under the top bar as the page scrolls", async () => {
  await page.getByRole("button", { name: "Discover" }).first().click();
  await page.locator(".discover .shelf-row article").first().waitFor();
  const bar = await topBarBottom();
  await scrollTo(900);
  const row = await page.locator(".browse-head .search-row").boundingBox();
  assert.ok(row.y >= bar && row.y < bar + 40, `the search is at the top of the page, at ${row.y} under the top bar's ${bar}`);
  // And it still works from there.
  await page.getByRole("textbox", { name: "Search the catalog" }).fill("App 4");
  await page.locator(".discover").waitFor({ state: "detached" }).catch(() => {});
  assert.equal(await page.getByRole("textbox", { name: "Search the catalog" }).inputValue(), "App 4");
  await page.getByRole("button", { name: "Clear search" }).click();
  await scrollTo(0);
});

test("an app's page has its way back on the screen once its Back link has scrolled away", async () => {
  await page.locator(".discover .shelf-row article .card-open").first().click();
  await page.locator(".page-layer:not([hidden]) .back-link").waitFor();
  const shows = () => page.evaluate(() => getComputedStyle(document.querySelector(".page-layer:not([hidden]) .sticky-back")).visibility);
  assert.equal(await shows(), "hidden", "not while the page's own link shows");
  await scrollTo(800);
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".page-layer:not([hidden]) .sticky-back")).visibility === "visible");
  const bar = await topBarBottom();
  const at = await page.locator(".page-layer:not([hidden]) .sticky-back").boundingBox();
  assert.ok(at.y >= bar && at.y < bar + 30, `at the page's top, ${at.y} under the top bar's ${bar}`);
  const label = (await page.locator(".page-layer:not([hidden]) .back-link").first().textContent())?.trim();
  assert.equal((await page.locator(".page-layer:not([hidden]) .sticky-back").textContent())?.trim(), label, "in the page's own words");
  // Not over a page the d-pad is moving through, where it would cover the control the focus is on; back with the mouse.
  await reach.install(s.app);
  await reach.press(s.app, "DPadDown");
  const drawn = () => page.evaluate(() => document.querySelector(".page-layer:not([hidden]) .sticky-back").getClientRects().length > 0);
  assert.equal(await drawn(), false, "not while a controller is in use");
  await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointermove", { movementX: 5, movementY: 5 })));
  await page.waitForFunction(() => document.querySelector(".page-layer:not([hidden]) .sticky-back").getClientRects().length > 0);
  // As a player's mouse does, where it shows (Playwright's own click scrolls a sticky box to where it would be without sticking).
  await page.waitForTimeout(300);
  const spot = await page.locator(".page-layer:not([hidden]) .sticky-back").boundingBox();
  await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await page.locator(".discover").first().waitFor();
  assert.equal(await page.locator(".page-layer:not([hidden])").count(), 0, "back to Discover");
});

test("a card the d-pad moves to stays below Discover's search, not under it", async () => {
  await page.reload();
  await page.locator(".discover .shelf-row article").first().waitFor();
  await reach.install(s.app);
  await scrollTo(900);
  for (let i = 0; i < 4; i++) await reach.press(s.app, "DPadDown");
  await page.waitForTimeout(600);
  const { card, edge } = await page.evaluate(() => ({
    card: document.activeElement.getBoundingClientRect().top,
    edge: document.querySelector(".browse-sticky .sticky-shade").getBoundingClientRect().bottom,
  }));
  assert.ok(card >= edge - 1, `the focus's card at ${card} is below the search's backing, which ends at ${edge}`);
});

test("Discover's sticky search bar keeps its solid backdrop across tab switches and stacked page returns", async () => {
  const own = await openApp({
    width: 1440,
    height: 850,
    state: {
      library: Array.from({ length: 24 }, (_, i) => ({ id: `entry_app-${i + 1}`, slug: `app-${i + 1}`, addedAt: i + 1 })),
      settings: { library: { layout: "grid", stickySearch: true } },
    },
    prepare: (api) => api.addApps(30),
  });
  try {
    const p = own.page;
    const shadeState = () =>
      p.evaluate(() => {
        const shade = document.querySelector(".browse-sticky .sticky-shade");
        const box = document.querySelector(".browse-sticky");
        if (!shade || !box) return null;
        const cs = getComputedStyle(shade);
        return { opacity: Number(cs.opacity), bg: cs.backgroundColor, stuck: box.hasAttribute("data-stuck") };
      });
    const scrollMain = (top) =>
      p.evaluate(async (y) => {
        document.querySelector(".shell > main").scrollTop = y;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }, top);

    await p.getByRole("button", { name: /^Discover/ }).click();
    await p.locator(".browse-sticky .sticky-shade").waitFor({ state: "attached" });

    // Unstuck at top
    const atTop = await shadeState();
    assert.equal(atTop.opacity, 0, "shade starts hidden at scrollTop 0");

    // Scrolled down -> solid opaque backdrop
    await scrollMain(400);
    const stuck = await shadeState();
    assert.equal(stuck.opacity, 1, "Discover sticky shade is opaque when scrolled");
    assert.notEqual(stuck.bg, "rgba(0, 0, 0, 0)", "Discover sticky shade has a solid background color");
    assert.equal(stuck.stuck, true);

    // Switch to Library, scroll Library to the EXACT same scrollTop (400), and switch back to Discover:
    // returning when scrollTop already matches fires no scroll event, so the shade must still be opaque.
    await p.getByRole("button", { name: /^Library/ }).click();
    await p.locator(".entry-card").first().waitFor();
    await scrollMain(400);
    await p.getByRole("button", { name: /^Discover/ }).click();
    await p.locator(".browse-sticky").waitFor();
    await own.until(async () => (await shadeState())?.opacity === 1);
    const afterTabReturn = await shadeState();
    assert.equal(afterTabReturn.opacity, 1, "Discover sticky shade stays opaque after Library -> Discover at same scrollTop");
    assert.equal(afterTabReturn.stuck, true);

    // Open an app page from scrolled Discover, scroll the app page, and return via Escape:
    // scrolling while tabLayer is hidden must never clear Discover's sticky shade.
    await p.locator(".discover .shelf-row article .card-open").first().click();
    await p.locator(".app-page").waitFor();
    await scrollMain(400);
    await p.keyboard.press("Escape");
    await p.locator(".browse-sticky").waitFor();
    await own.until(async () => (await shadeState())?.opacity === 1);
    const afterBack = await shadeState();
    assert.equal(afterBack.opacity, 1, "Discover sticky shade stays opaque after returning from an app page");

    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});
