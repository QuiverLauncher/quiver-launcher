/**
 * Clicking a library card with the mouse (Library look → Hover → On click, library-tile.tsx): its app
 * page, as before the redesign, unless the player picks Play / Install, when the click presses the card's main button,
 * or Nothing, when only the card's buttons do anything.
 * The buttons that show on hover (App page, Play) work either way.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

const state = (library = {}) => ({
  settings: { library },
  library: [
    { id: "entry_test-port", slug: "test-port", addedAt: 2 },
    { id: "entry_test-remake", slug: "test-remake", addedAt: 1 },
  ],
  installs: { "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] } },
});

after(() => stop());

const card = (page, slug) => page.locator(`.library-grid article[data-slug='${slug}']`).first();
const pageOpen = (page) => page.locator(".page-layer:not([hidden]) .app-page").count();
const calls = (page, cmd) => page.evaluate((cmd) => window.__calls.filter((c) => c.cmd === cmd).length, cmd);

async function open(library) {
  const s = await openApp({ state: state(library) });
  await card(s.page, "test-remake").waitFor();
  return s;
}

test("a click on a card opens its app page, by default", async () => {
  const s = await open();
  try {
    await card(s.page, "test-port").click();
    await s.until(async () => (await pageOpen(s.page)) === 1);
    assert.equal(await calls(s.page, "launch"), 0, "not played");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("with Play / Install, a click plays an installed app and installs one that isn't", async () => {
  const s = await open({ cardClick: "play" });
  const { page } = s;
  try {
    await card(page, "test-port").click();
    await s.until(async () => (await calls(page, "launch")) === 1);
    assert.equal(await pageOpen(page), 0, "no app page opened");
    await card(page, "test-remake").click();
    // Its download starts on the card (or Quiver asks which file), with no app page.
    await s.until(async () => (await page.locator("article[data-slug='test-remake'][data-busy], [role='dialog']").count()) > 0);
    assert.equal(await pageOpen(page), 0, "no app page opened");
    // The hover's App page button still opens it.
    await card(page, "test-port").hover();
    await card(page, "test-port").locator(".tile-info").click();
    await s.until(async () => (await pageOpen(page)) === 1);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("with Nothing, a click on a card does nothing, and its buttons still work", async () => {
  const s = await open({ cardClick: "none" });
  const { page } = s;
  try {
    await card(page, "test-port").click();
    await page.evaluate(() => new Promise((r) => setTimeout(r, 400)));
    assert.equal(await pageOpen(page), 0, "no app page opened");
    assert.equal(await calls(page, "launch"), 0, "not played");
    await card(page, "test-port").hover();
    await card(page, "test-port").locator(".tile-play").click();
    await s.until(async () => (await calls(page, "launch")) === 1);
    await card(page, "test-port").locator(".tile-info").click();
    await s.until(async () => (await pageOpen(page)) === 1);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Clicking a card is in View options, and the choice is saved", async () => {
  const s = await open();
  const { page } = s;
  try {
    await page.getByRole("button", { name: /^Library look/ }).first().click();
    await page.locator(".view-section[data-section='card-hover'] > .view-section-head").click();
    await page.getByRole("button", { name: "Play / Install" }).click();
    await s.until(() => page.evaluate(() => window.__files?.settings?.library?.cardClick === "play" || document.querySelector(".library-grid.click-play") !== null));
    await page.keyboard.press("Escape");
    await card(page, "test-port").click();
    await s.until(async () => (await calls(page, "launch")) === 1);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

// WebKit sends no click when the element that was pressed is taken away before the button is let go, as a picture that
// doesn't load is, for the next one to try or the placeholder.
const discover = async (page) => {
  await page.getByRole("button", { name: "Discover" }).first().click();
  await page.locator(".discover").waitFor();
};
// An app of two games with no cover of its own: a collage of theirs. Pictures that load by themselves, so none is replaced before the press.
const boxArt = (colour) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="${colour}"/></svg>`)}`;
const pack = {
  id: "entry_two-pack",
  slug: "two-pack",
  projectName: "Two Pack",
  projectType: "port",
  description: "Two games in one",
  games: ["teal", "orange"].map((colour) => ({ id: `game_${colour}`, slug: colour, title: `Game ${colour}`, art: boxArt(colour) })),
  tags: [],
  consoles: [],
  supportedOS: ["linux", "windows"],
  recommended: 0,
  reportIssues: 0,
  reportBroken: 0,
};
for (const [where, options, picture, show] of [
  ["a Discover card", {}, ".discover article[data-slug='test-remake'] > .card-open .artwork img", discover],
  ["a library card in the Cover view", { state: state({ image: "cover" }) }, ".library-grid article[data-slug='test-port'] .artwork img"],
  ["a library card with a pack's collage", { state: { settings: { library: { image: "box" } }, library: [{ id: pack.id, slug: pack.slug, addedAt: 1 }], catalog: { [pack.id]: pack } } }, ".library-grid article[data-slug='two-pack'] .pack-collage img"],
])
  test(`a click on ${where} opens its page even when its picture is replaced while the button is down`, async () => {
    const s = await openApp(options);
    const { page } = s;
    try {
      await show?.(page);
      const pressed = page.locator(picture).first();
      await pressed.scrollIntoViewIfNeeded();
      const { x, y, width, height } = await pressed.boundingBox();
      await page.mouse.move(x + width / 2, y + height / 3);
      const image = await pressed.elementHandle();
      await page.mouse.down();
      await image.evaluate((img) => img.dispatchEvent(new Event("error")));
      await s.until(() => image.evaluate((img) => !img.isConnected));
      await page.mouse.up();
      await s.until(async () => (await pageOpen(page)) === 1, 3000);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  });
