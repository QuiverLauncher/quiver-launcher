/**
 * A click on a picture that is replaced while the button is down: one that doesn't load makes way for its next copy or a
 * placeholder, and no click comes when the element that was pressed has been taken away. Each place shows its
 * picture with SourcedImage, and each test checks the app that opened or started is the one clicked.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(stop);

const day = 86400_000;
const REMAKE = "entry_test-remake";
const library = ["test-port", "test-remake"].map((slug, i) => ({ id: `entry_${slug}`, slug, addedAt: Date.now() - (i + 1) * day }));
const installs = Object.fromEntries(library.map(({ id, slug }, i) => [id, { version: "1.0.0", folder: slug, executables: [], lastPlayed: Date.now() - (i + 1) * day }]));
const desktop = { state: { library: [] } };
const tv = { state: { library, installs, settings: { tvMode: "on", tv: { style: "big" } } }, ready: ".tv-tab.selected" };

const opened = async ({ page, until }, name) => {
  const title = page.locator(".page-layer:not([hidden]) .app-page h1");
  await until(async () => (await title.allInnerTexts()).join().trim() === name, 3000);
};
const launched = (page) => page.evaluate(() => window.__calls.filter((c) => c.cmd === "launch").map((c) => c.args.id));
const started = async ({ page, until }, id) => {
  await until(async () => (await launched(page)).length > 0, 3000);
  assert.deepEqual(await launched(page), [id]);
};

const toDiscover = async ({ page }) => {
  await page.getByRole("button", { name: "Discover" }).first().click();
  await page.locator(".discover").waitFor();
};
/** Discover, with the wide art and logo a featured slide needs on one app alone. */
const toFeatured = async (s) => {
  const { page } = s;
  await page.route(/\/api\/v1\/apps\?/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const art = (e) => (e.id === REMAKE ? { ...e.libraryArt, hero: `${s.api.api}/hero.png`, logo: `${s.api.api}/logo.png` } : { ...e.libraryArt, hero: undefined });
    await route.fulfill({ response, json: { ...body, items: body.items.map((e) => ({ ...e, aiLevel: undefined, recommended: 3, reportIssues: 0, reportBroken: 0, libraryArt: art(e) })) } });
  });
  await page.route(/\/(hero|logo)\.png/, (route) => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="120"><rect width="300" height="120" fill="teal"/></svg>' }));
  // Asked for again, not as Discover remembers it: cleared as the page starts, as the one before can still save it.
  await page.addInitScript(() => localStorage.clear());
  await page.reload();
  await toDiscover(s);
  await page.locator(".featured").scrollIntoViewIfNeeded();
};
/** Community, open at a discussion about Test Remake, with the site's live side answered here. */
const toDiscussion = async (s) => {
  const { page } = s;
  const thread = {
    id: "thread_1", title: "Runs well", body: "It does.", author: "Tester", comments: 0, createdAt: Date.now() - day, lastActivityAt: Date.now() - day,
    pinned: false, locked: false, mine: false, following: false, moderate: null, reported: false,
    entry: { id: REMAKE, slug: "test-remake", name: "Test Remake", consoles: ["n64"], hero: `${s.api.api.replace("/api/v1", "")}/art/hero.png` },
  };
  const answers = { "discussions:get": thread, "discussions:recent": { page: [thread], isDone: true, continueCursor: "" }, "discussions:comments": { page: [], isDone: true, continueCursor: "" } };
  await page.routeWebSocket(/\/sync$/, (ws) => {
    let at = { querySet: 0, identity: 0, ts: "AAAAAAAAAAA=" };
    ws.onMessage((text) => {
      const message = JSON.parse(text);
      if (message.type !== "ModifyQuerySet" && message.type !== "Authenticate") return;
      const to = { querySet: message.type === "ModifyQuerySet" ? message.newVersion : at.querySet, identity: message.type === "Authenticate" ? message.baseVersion + 1 : at.identity, ts: "AQAAAAAAAAA=" };
      const modifications = (message.modifications ?? []).map((m) =>
        m.type === "Add" ? { type: "QueryUpdated", queryId: m.queryId, value: answers[m.udfPath.replace(".js", "")] ?? null, logLines: [], journal: null } : { type: "QueryRemoved", queryId: m.queryId },
      );
      ws.send(JSON.stringify({ type: "Transition", startVersion: at, endVersion: to, modifications }));
      at = to;
    });
  });
  await page.reload();
  await page.locator("button.community-button").click();
  await page.locator('[data-thread="thread_1"]').first().click();
};
const toLibrary = async ({ page, tap, until }) => {
  await page.locator(".tv-tile").first().waitFor();
  await tap("RightTrigger");
  await until(async () => (await page.locator(".tv-tab.selected").innerText()) === "All");
};
/** Downloads, with Test Remake just installed: a click on its row plays it. */
const toDownloads = async (s) => {
  const { page, tap, until } = s;
  await toLibrary(s);
  await page.locator('.tv-tile[aria-label="Test Remake"]').first().click();
  await until(() => page.evaluate((id) => window.__installs.has(id), REMAKE));
  await page.evaluate((id) => (window.__installs.get(id).resolve({}), window.__installs.delete(id)), REMAKE);
  for (let i = 0; i < 2; i++) {
    const was = await page.locator(".tv-tab.selected").innerText();
    await tap("RightTrigger2");
    await until(async () => (await page.locator(".tv-tab.selected").innerText()) !== was);
  }
  await page.locator(".tv-dl-row.done").waitFor();
};

const CASES = [
  ["the featured banner's logo", desktop, toFeatured, ".featured-slide[data-current] img.featured-logo", (s) => opened(s, "Test Remake")],
  ["the icon beside a card's name", desktop, toDiscover, ".discover article[data-slug='test-port'] .card-icon img", (s) => opened(s, "Test Port")],
  ["a discussion's app", { ...desktop, config: { accountApi: undefined } }, toDiscussion, ".discussion-app img.discussion-app-art", (s) => opened(s, "Test Remake"), 0.06],
  ["a TV tile on Home", tv, ({ page }) => page.locator(".tv-shelf").first().waitFor(), '.tv-shelf .tv-tile[aria-label="Test Remake"] img', (s) => started(s, REMAKE)],
  ["a TV tile in the library", tv, toLibrary, '.tv-grid .tv-tile[aria-label="Test Remake"] img', (s) => started(s, REMAKE)],
  ["a TV Downloads row", { ...tv, state: { ...tv.state, installs: { "entry_test-port": installs["entry_test-port"] } } }, toDownloads, ".tv-dl-row.done img", (s) => started(s, REMAKE)],
];
// Pressed a third of the way down its picture, or where a case says: clear of any words over it.
for (const [where, options, show, picture, done, down = 1 / 3] of CASES)
  test(`a click on ${where} counts even when the picture is replaced while the button is down`, async () => {
    const s = await openApp(options);
    const { page } = s;
    try {
      await show(s);
      const pressed = page.locator(picture).first();
      await pressed.scrollIntoViewIfNeeded();
      const { x, y, width, height } = await pressed.boundingBox();
      await page.mouse.move(x + width / 2, y + height * down);
      const image = await pressed.elementHandle();
      await page.mouse.down();
      await image.evaluate((img) => img.dispatchEvent(new Event("error")));
      await s.until(() => image.evaluate((img) => !img.isConnected));
      await page.mouse.up();
      await done(s);
    } finally {
      await s.close();
    }
  });
