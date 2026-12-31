/**
 * Local library artwork caching for offline use (library-art.ts / library_art.rs):
 * - Offline, cached catalog artwork and custom https:// overrides render from local `quiverart` copies without network requests.
 * - Discord Rich Presence still receives the public https:// URL when launching a game.
 * - Online, library artwork syncs in the background and prunes removed entries' artwork.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

const BOX = "https://art.example/test-port-box.webp";
const COVER = "https://art.example/test-port-cover.webp";
const HERO = "https://art.example/test-port-hero.webp";
const ICON = "https://art.example/test-port-icon.webp";
const CUSTOM_COVER = "https://art.example/custom-cover.webp";

const savedEntry = {
  id: "entry_test-port",
  slug: "test-port",
  name: "Test Game",
  projectName: "Test Port",
  projectType: "port",
  description: "A test port",
  games: [{ id: "game_test", slug: "test-game", title: "Test Game" }],
  tags: ["n64"],
  consoles: ["n64"],
  supportedOS: ["linux", "windows"],
  artwork: ICON,
  libraryArt: { capsule: BOX, header: COVER, hero: HERO },
  recommended: 2,
  reportIssues: 0,
  reportBroken: 0,
};

after(stop);

test("offline, cached library artwork and custom https overrides render locally while Discord keeps the https URL", async () => {
  const remoteHits = [];
  const s = await openApp({
    state: {
      library: [{ id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000, overrides: { cover: CUSTOM_COVER } }],
      installs: { "entry_test-port": { version: "1.0.0", folder: "test-port", executables: ["test-port"] } },
      catalog: { "entry_test-port": savedEntry },
      cachedArt: {
        [BOX]: "lib-00000000000000000000000000000001.webp",
        [COVER]: "lib-00000000000000000000000000000002.webp",
        [HERO]: "lib-00000000000000000000000000000003.webp",
        [ICON]: "lib-00000000000000000000000000000004.webp",
        [CUSTOM_COVER]: "lib-00000000000000000000000000000005.webp",
      },
    },
  });
  try {
    const { page } = s;
    // Go completely offline and reload the launcher so initial boot runs with zero network access.
    await page.route(`${s.api.api}/**`, (route) => route.abort("internetdisconnected"));
    await page.route("https://art.example/**", (route) => {
      remoteHits.push(route.request().url());
      return route.abort("internetdisconnected");
    });
    await page.route("**/cdn-cgi/image/**", (route) => {
      remoteHits.push(route.request().url());
      return route.abort("internetdisconnected");
    });
    await page.reload();
    await page.locator(".topbar").waitFor();

    const cardImg = page.locator('article[data-slug="test-port"] img').first();
    await cardImg.waitFor();
    const cardState = await cardImg.evaluate((el) => ({ src: el.getAttribute("src"), ok: el.complete && el.naturalWidth > 0 }));
    assert.ok(cardState.src?.startsWith("data:image/png"), `expected local quiverart src on card, got ${cardState.src}`);
    assert.equal(cardState.ok, true, "cached library card image loaded offline");

    // Open the app's page offline: custom cover hero backdrop loads from its local cached copy.
    await page.locator('article[data-slug="test-port"]').first().hover();
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.locator(".app-page h1").waitFor();
    const backdrop = page.locator(".app-page .backdrop-art").first();
    await backdrop.waitFor();
    const backdropState = await backdrop.evaluate((el) => ({ src: el.getAttribute("src"), ok: el.complete && el.naturalWidth > 0 }));
    assert.ok(backdropState.src?.startsWith("data:image/png"), `expected local quiverart backdrop, got ${backdropState.src}`);
    assert.equal(backdropState.ok, true, "cached backdrop loaded offline");

    // Launching still passes the public https:// artwork URL to Discord Rich Presence, never quiverart.
    await page.locator(".app-page").getByRole("button", { name: "Play", exact: true }).first().click();
    await s.until(() => page.evaluate(() => window.__calls.some((c) => c.cmd === "launch")));
    const launchCall = await page.evaluate(() => window.__calls.find((c) => c.cmd === "launch"));
    assert.equal(launchCall.args.presence.image, ICON);

    // Zero remote image requests were needed offline.
    assert.deepEqual(remoteHits, []);
  } finally {
    await s.close();
  }
});

test("online, library artwork syncs with all https URLs and prunes when the app is removed", async () => {
  const s = await openApp({
    state: {
      cacheLibraryArt: true,
      library: [{ id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000, overrides: { cover: CUSTOM_COVER, pictures: { box: BOX } } }],
      catalog: { "entry_test-port": savedEntry },
    },
  });
  try {
    const { page } = s;
    await page.locator('article[data-slug="test-port"]').first().waitFor();
    await s.until(() =>
      page.evaluate(
        (box) => window.__calls.some((c) => c.cmd === "library_art_sync" && c.args.urls.includes(box) && c.args.prune === true),
        BOX,
      ),
    );
    const syncCall = await page.evaluate(() => window.__calls.filter((c) => c.cmd === "library_art_sync").at(-1));
    assert.ok(syncCall.args.urls.includes(BOX));
    assert.ok(syncCall.args.urls.includes(CUSTOM_COVER));
    assert.equal(syncCall.args.prune, true);

    // Remove the app from the library -> library_art_sync runs with an empty list and prune=true.
    await page.locator('article[data-slug="test-port"]').first().hover();
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    await page.getByRole("tab", { name: /Manage/ }).click();
    await page.getByRole("button", { name: "Remove from library" }).click();
    await s.until(() =>
      page.evaluate(() => window.__calls.some((c) => c.cmd === "library_art_sync" && c.args.urls.length === 0 && c.args.prune === true)),
    );
  } finally {
    await s.close();
  }
});

test("a click on a card opens its page even when its picture is replaced while the button is down", async () => {
  const s = await openApp({
    state: {
      library: [{ id: "entry_test-port", slug: "test-port", addedAt: Date.now() - 86400_000 }],
      catalog: { "entry_test-port": savedEntry },
      // Local copies, so the only picture that fails is the one failed below.
      cachedArt: {
        [BOX]: "lib-00000000000000000000000000000001.webp",
        [COVER]: "lib-00000000000000000000000000000002.webp",
        [ICON]: "lib-00000000000000000000000000000004.webp",
      },
    },
  });
  try {
    const { page } = s;
    const card = page.locator('article[data-slug="test-port"]').first();
    const picture = await card.locator(".card-art img").last().elementHandle();
    await card.locator(".card-open").hover();
    await page.mouse.down();
    await picture.evaluate((img) => img.dispatchEvent(new Event("error")));
    await s.until(() => picture.evaluate((img) => !img.isConnected));
    await page.mouse.up();
    await page.locator(".app-page h1").waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
