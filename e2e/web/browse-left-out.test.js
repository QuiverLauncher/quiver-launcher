/**
 * Discover's Apps view with much of its first page left out, hidden or in the library (issue 933): with half of it or
 * more gone there can be nothing to scroll, so the next page comes by itself. An ordinary first page still waits.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(() => stop());

const mine = (slug) => ({ id: `entry_${slug}`, slug, addedAt: Date.now() - 86400_000 });
const hid = (slug) => ({ id: `entry_${slug}`, slug });
const names = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `app-${from + i}`);

/** Discover's Apps view, with these apps in the library and these hidden, of `count` added for the Super Nintendo. */
async function openApps(library, hidden, count) {
  const s = await openApp({
    state: { settings: { browseHidden: hidden.map(hid) }, library: library.map(mine) },
    // The Nintendo 64's come first, so the system filter's first page isn't the whole catalog's.
    prepare: (api) => (api.addApps(30, () => ({ consoles: ["n64"] })), api.addApps(count, () => ({ consoles: ["snes"] }))),
  });
  await s.page.getByRole("button", { name: /^Discover ?\d*$/ }).click();
  await s.page.getByRole("button", { name: "Apps", exact: true }).click();
  const card = (slug) => s.page.locator(`main article[data-slug="${slug}"]`);
  // On the front page's shelves too, till there's a filter.
  await card("app-1").first().waitFor();
  /** The filtered list's requests so far, by cursor (none for its first page). */
  const asked = () =>
    s.api
      .catalogQueries()
      .filter(({ path, args }) => path === "catalog:list" && args.console === "snes" && args.paginationOpts.numItems === 24)
      .map(({ args }) => args.paginationOpts.cursor);
  await s.page.getByRole("button", { name: /^Filters/ }).click();
  await s.page.locator(".filter-bar .pill-button", { hasText: "Any system" }).click();
  await s.page.locator(".pill-menu [role=menuitemcheckbox]", { hasText: /Super Nintendo|SNES/ }).click();
  await s.page.keyboard.press("Escape");
  await s.until(async () => !(await card("app-1").count()));
  return { ...s, card, asked };
}
/** Time for a page asked for by itself to have been. */
const settle = (page) => page.waitForTimeout(700);
const shot = async (s, name) => process.env.SHOTS && (await s.page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }));

test("a system's first page mostly hidden or in the library is followed by the next, asked for once", async () => {
  // Of its first 24, 12 in the library and 9 hidden.
  const s = await openApps(names(31, 42), names(43, 51), 40);
  try {
    await s.card("app-52").waitFor();
    await settle(s.page);
    await shot(s, "first-page-left-out");
    // Only on its second page, with no scroll or press.
    await s.card("app-70").waitFor();
    await settle(s.page);
    const cursors = s.asked();
    assert.equal(cursors.length, 2, `its two pages: ${cursors}`);
    assert.equal(new Set(cursors).size, 2, "each asked for once");
    assert.equal(await s.page.locator(".more").count(), 0);
  } finally {
    await s.close();
  }
});

test("a first page with more than half showing waits for the player, till hiding one leaves half", async () => {
  const s = await openApps([], names(31, 41), 40);
  try {
    await s.page.locator(".more button").waitFor();
    await settle(s.page);
    await shot(s, "first-page-waits");
    assert.equal(s.asked().length, 1, "only the first page");
    const shown = await s.page.locator("main article[data-slug]").count();
    assert.equal(shown, 13);
    await s.card("app-42").click({ button: "right" });
    await s.page.getByRole("menuitem", { name: "Hide from Discover" }).click();
    await s.card("app-70").waitFor();
    await settle(s.page);
    await shot(s, "first-page-half-hidden");
    assert.equal(s.asked().length, 2, "the next page once");
  } finally {
    await s.close();
  }
});
