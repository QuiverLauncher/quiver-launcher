/**
 * Selecting in Discover and in the Library, which are both kept while the other shows (kept-screen.tsx): each one's
 * clicks, keys and selection are its own. One that was away took them too: clicking a card in Discover did nothing and
 * a right-click opened the Library's menu, with nothing on the screen to say why.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

const state = () => ({
  settings: {},
  library: [
    { id: "entry_test-port", slug: "test-port", addedAt: 3 },
    { id: "entry_tampered-port", slug: "tampered-port", addedAt: 2 },
  ],
  installs: { "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] } },
  collections: [{ key: "pl1", name: "Weekend", tags: [], consoles: [], apps: ["entry_test-port"], order: 0 }],
});

after(() => stop());

/** The launcher with more than one page of apps in Discover, run through `during` and checked for errors. */
async function withApp(during) {
  const s = await openApp({ state: state(), width: 1600, height: 900, prepare: (api) => api.addApps(60) });
  const { page } = s;
  const card = (slug) => page.locator(`article[data-slug="${slug}"]`).last();
  const bar = page.getByRole("toolbar", { name: "Selected apps" });
  const apps = () => page.$$eval('article[data-slug^="app-"]', (els) => [...new Set(els.map((el) => el.dataset.slug))]);
  const h = {
    ...s,
    card,
    bar,
    selected: (count) => bar.locator(".tick-count", { hasText: count }).waitFor(),
    library: async () => {
      await page.locator(".topbar button", { hasText: "Library" }).first().click();
      await card("test-port").waitFor();
    },
    /** Discover, scrolled until its second page is in: the slugs of its last cards, which stay where they are. */
    discover: async () => {
      await page.getByRole("button", { name: /^Discover ?\d*$/ }).click();
      await s.until(async () => {
        await page.evaluate(() => document.querySelector(".shell > main").scrollTo(0, 1e6));
        return (await apps()).length > 48;
      });
      return (await apps()).slice(-8);
    },
    /** A card there is as with nothing selected: a right-click has its own menu, and a click opens its page. */
    opens: async (slug) => {
      assert.equal(await bar.count(), 0);
      await card(slug).click({ button: "right" });
      await page.getByRole("menuitem", { name: "Read the README", exact: true }).waitFor();
      assert.equal(await page.locator('[role="menu"]', { hasText: /selected/ }).count(), 0, "not the selected apps' menu");
      await page.keyboard.press("Escape");
      await page.locator('[role="menu"]').waitFor({ state: "detached" });
      await card(slug).locator(".card-open").click();
      await page.locator(".page-layer:not([hidden]) .app-actions").waitFor();
    },
  };
  try {
    await during(h);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
}

test("apps put on a playlist from Discover aren't left selected in the Library, and the cards left after hiding others open", () =>
  withApp(async ({ page, card, bar, selected, discover, library, opens }) => {
    const slugs = await discover();
    await card(slugs[0]).click({ modifiers: ["ControlOrMeta"] });
    await card(slugs[1]).click({ modifiers: ["ControlOrMeta"] });
    await selected(/^2 selected/);
    await bar.getByRole("button", { name: "Add to playlist" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Weekend" }).click();
    await page.keyboard.press("Escape");
    await bar.getByRole("button", { name: "Done" }).click();

    await card(slugs[2]).click({ modifiers: ["ControlOrMeta"] });
    await card(slugs[3]).click();
    await selected(/^2 selected/);
    await bar.getByRole("button", { name: "Hide from Discover" }).click();
    await card(slugs[3]).waitFor({ state: "detached" });
    await opens(slugs[5]);
    await page.keyboard.press("Escape");
    await library();
    assert.equal(await bar.count(), 0, "nothing was selected in the Library");
  }));

test("apps selected in the Library wait there: Discover's cards open, and Escape in Discover keeps them", () =>
  withApp(async ({ page, card, selected, discover, library, opens }) => {
    await card("test-port").click({ modifiers: ["ControlOrMeta"] });
    await card("tampered-port").click();
    await selected(/^2 selected$/);
    const slugs = await discover();
    await opens(slugs[5]);
    await page.keyboard.press("Escape");
    await page.locator(".page-layer").waitFor({ state: "detached" });
    // With nothing open over Discover.
    await page.keyboard.press("Escape");
    await library();
    await selected(/^2 selected$/);
    // Still selecting, as it was left.
    await card("tampered-port").click();
    await selected(/^1 selected$/);
  }));

test("apps selected in Discover wait there: the Library's cards open, and its own selecting is apart", () =>
  withApp(async ({ page, card, bar, selected, discover, library }) => {
    const slugs = await discover();
    await card(slugs[0]).click({ modifiers: ["ControlOrMeta"] });
    await selected(/^1 selected/);
    await library();
    await card("test-port").click({ modifiers: ["ControlOrMeta"] });
    await selected(/^1 selected$/);
    await page.keyboard.press("Escape");
    await bar.waitFor({ state: "detached" });
    await card("test-port").locator(".card-open").click();
    await page.locator(".page-layer:not([hidden]) .app-actions").waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".page-layer").waitFor({ state: "detached" });
    await discover();
    await selected(/^1 selected/);
  }));

test("Undo in Discover of hiding apps in the Library selects them there, not in Discover's way", () =>
  withApp(async ({ page, card, bar, selected, discover, library, opens }) => {
    await card("tampered-port").click({ modifiers: ["ControlOrMeta"] });
    await bar.getByRole("button", { name: "Hide from library" }).click();
    await card("tampered-port").waitFor({ state: "detached" });
    // The toast goes on its own after a while: pressed before Discover's second page is asked for.
    await page.getByRole("button", { name: /^Discover ?\d*$/ }).click();
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    const slugs = await discover();
    await opens(slugs[5]);
    await page.keyboard.press("Escape");
    await library();
    await selected(/^1 selected$/);
  }));
