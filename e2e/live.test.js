/**
 * Against the real catalog (read-only: no account, nothing written to the
 * site). Runs once a day in CI on Linux and Windows (live.yml), where
 * quiverlauncher.com's catalog API is reachable, and reports how fast the
 * catalog shows.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { launch } from "./session.js";

let s;
before(async () => {
  s = await launch({ env: { QUIVER_API: "https://api.quiverlauncher.com/api/v1", QUIVER_CONVEX: "https://convex.quiverlauncher.com" } });
});
after(() => s?.close());

const cards = () => s.app.execute(() => [...document.querySelectorAll("article")].map((e) => e.dataset.slug));

/** What the end of Browse's list shows, for the log when no next page comes: Show more or its spinner, how far below the screen, any error, and the last pages asked for. */
const listEnd = () => {
  const more = document.querySelector(".more");
  const area = document.querySelector(".shell > main");
  const pages = performance.getEntriesByType("resource").filter((e) => /\/apps\?.*cursor=/.test(e.name));
  return {
    end: !more ? "nothing" : more.querySelector(".spinner") ? "spinner" : "Show more",
    below: more && Math.round(more.getBoundingClientRect().top - area.getBoundingClientRect().bottom),
    screen: area.clientHeight,
    unreached: area.textContent.includes("Couldn't reach quiverlauncher.com"),
    now: Math.round(performance.now()),
    asked: pages.length,
    last: pages.slice(-3).map((e) => ({ at: Math.round(e.startTime), took: Math.round(e.duration), status: e.responseStatus })),
  };
};

test("the real catalog shows quickly, and all of it pages in", async () => {
  const { app, until } = s;
  await until(async () => (await app.$$("article")).length > 0, 30000);
  // Milliseconds since the page started loading, on the app's own clock.
  console.log(`first ports shown ${Math.round(await app.execute(() => performance.now()))} ms after the page started`);
  // Every page asked for is kept for listEnd: the webview stops at 250 requests by itself, which the covers soon fill.
  await app.execute(() => performance.setResourceTimingBufferSize(50000));
  // Each page comes as the end of the last nears the screen (the spinner, then Show more, there till the last).
  for (let more = await app.$(".more"); await more.isExisting(); more = await app.$(".more")) {
    const before = (await cards()).length;
    const started = Date.now();
    await app.execute(() => document.querySelector(".more")?.scrollIntoView());
    await until(async () => (await cards()).length > before || !(await app.$(".more").isExisting()), 40000).catch(async (error) => {
      console.log(`no next page after ${before} ports: ${JSON.stringify(await app.execute(listEnd))}`);
      throw error;
    });
    console.log(`next page: ${(await cards()).length} ports after ${Date.now() - started} ms`);
  }
  // A page that failed shows its message in the list's place, with no Show more either.
  assert.ok(!(await app.execute(listEnd)).unreached, "a page of the catalog couldn't be reached");
  console.log(`whole catalog for this computer: ${(await cards()).length} ports`);
  await app.execute(() => document.querySelector(".shell > main").scrollTo(0, 0));
});

test("real apps and games open as pages, and going back never blanks the window", async () => {
  const { app, until } = s;
  const page = () => app.$(".page-layer:not([hidden]) .app-page");
  const heading = () => page().then((p) => p.$("h1")).then((h) => h.getText()).catch(() => "");
  const filled = () => app.execute(() => document.getElementById("root").childElementCount > 0);
  // A page that fails shows a message in its place and logs it; neither may happen with real data.
  const problems = async () => {
    const log = join(s.data, "quiver.log");
    const logged = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter((line) => / ui: /.test(line)) : [];
    const shown = await app.execute(() => [...document.querySelectorAll('[role="alert"] h2')].map((h) => h.textContent));
    return [...logged, ...shown];
  };
  await until(async () => (await app.$$("article")).length > 0, 30000);
  // The first few apps of the catalog open, and Back returns to the catalog.
  for (const slug of (await cards()).slice(0, 3)) {
    await (await (await app.$(`article[data-slug="${slug}"]`)).$(".card-open")).click();
    await until(async () => (await heading()) !== "", 20000);
    console.log(`${slug}: page "${await heading()}"`);
    // Its README and repository arrive after the first paint.
    await new Promise((r) => setTimeout(r, 2000));
    assert.deepEqual(await problems(), [], `${slug}'s page hit a problem`);
    await (await (await page()).$("button.back-link")).click();
    await (await app.$(`article[data-slug="${slug}"]`)).waitForDisplayed({ timeout: 10000 });
    assert.ok(await filled(), `the window went blank after ${slug}`);
  }
  // As on quiverlauncher.com: searching "mario" shows Mario's Tennis among the games, with its page.
  // Found again each time: the search's results are drawn anew as they arrive and when the page over them closes,
  // and the one from before isn't in the window any more.
  const box = () => app.$("input[placeholder^=Search]");
  const game = () => app.$('.search-games button[data-game="marios-tennis"]');
  const shown = (el) => el().then((e) => e.isDisplayed()).catch(() => false);
  await (await box()).setValue("mario");
  await until(() => shown(game), 20000);
  await until(async () => /Mario's Tennis[\s\S]*ways? to play →/.test(await (await game()).getText().catch(() => "")), 10000);
  await (await game()).click();
  await until(async () => (await heading()) === "Mario's Tennis", 20000);
  await (await (await page()).$(".catalog-grid article")).waitForDisplayed({ timeout: 20000 });
  assert.match(await (await (await page()).$(".detail-tags")).getText(), /Virtual Boy/);
  const ways = await app.execute(() => [...document.querySelectorAll(".game-page article")].map((a) => a.dataset.slug));
  console.log(`Mario's Tennis: ${ways.join(", ")}`);
  assert.ok(ways.includes("marios-tennis-mariotennisvirtualboyrecomp"));
  // One of its apps, with its README from the site, then back through the game to the search.
  await (await (await app.$('.game-page article[data-slug="marios-tennis-mariotennisvirtualboyrecomp"]')).$(".card-open")).click();
  await until(async () => (await heading()) === "MarioTennisVirtualBoyRecomp", 20000);
  await (await (await page()).$(".readme")).waitForDisplayed({ timeout: 20000 });
  await (await (await page()).$("button.back-link")).click();
  await until(async () => (await heading()) === "Mario's Tennis", 20000);
  await (await (await page()).$("button.back-link")).click();
  await until(() => shown(game), 10000);
  assert.ok(await filled());
  await (await box()).click();
  await app.keys(["Control", "a"]);
  await app.keys("Backspace");
  await until(async () => !(await app.$(".search-games").isExisting()), 20000);
  assert.deepEqual(await problems(), []);
});

test("a real app's player feedback shows as on the website", async () => {
  const { app, until } = s;
  const box = await app.$("input[placeholder^=Search]");
  await box.setValue("ConkerBFDReloaded");
  const card = await app.$('article[data-slug="conker-s-bad-fur-day-conkerbfdreloaded"]');
  await card.waitForDisplayed({ timeout: 20000 });
  await (await card.$(".card-open")).click();
  const page = () => app.$(".page-layer:not([hidden]) .app-page");
  // Its Player feedback tab, with the count the website shows.
  let count = "";
  await until(async () => {
    for (const t of await (await page()).$$("button[role=tab]")) {
      const label = await t.getText();
      if (label.startsWith("Reviews")) return (count = label.replace("Reviews", "").trim()), await t.click(), true;
    }
    return false;
  }, 20000);
  const reviews = () =>
    app.execute(() => [...document.querySelectorAll(".page-layer:not([hidden]) .feedback article.review")].map((r) => r.querySelector(".review-author strong").textContent));
  await until(async () => (await reviews()).length >= 2, 20000);
  console.log(`ConkerBFDReloaded: ${count} on the tab, ${(await reviews()).length} shown (${(await reviews()).join(", ")})`);
  assert.ok(Number(count) >= 2);
  await app.keys("Escape");
  await box.click();
  await app.keys(["Control", "a"]);
  await app.keys("Backspace");
  // The whole catalog back, or the next test picks from what's left of the search.
  await until(async () => (await cards()).length > 1, 20000);
});

test("Add then Install installs verified ports, and Play starts one", async () => {
  const { app, until } = s;
  const results = [];
  const skipped = [];
  // The first eight, and one more for each skipped (not verified yet, or no file for this computer): any number of new apps can be at the top. Up to 40 in all.
  for (const [i, slug] of (await cards()).slice(0, 40).entries()) {
    if (i - skipped.length >= 8) break;
    // Found again each time: the card is drawn anew as the download goes, and an old one never shows Play.
    const card = () => app.$(`article[data-slug="${slug}"]`);
    // In the middle of the window first: a card under the top bar, or beside the last one's error, can't be clicked.
    const press = async (button) => {
      await app.execute((el) => el.scrollIntoView({ block: "center" }), button);
      await button.click();
    };
    const add = await (await card()).$("button=Add");
    if (!(await add.isExisting())) continue;
    await press(add);
    // In the library now: Install takes Add's place.
    await until(async () => (await (await card()).$("button=Install")).isExisting(), 10000);
    const get = await (await card()).$("button=Install");
    const started = Date.now();
    await press(get);
    // Asked of a release or file Quiver hasn't verified yet. Its first button is the one that doesn't install: Wait, or Cancel.
    const unverified = () => app.$('[role="dialog"][aria-label="Install a release before Quiver offers it"]');
    // None of the files is marked for this computer: Quiver asks the player which one runs here, which this can't know, or says there's none.
    const choice = () => app.$('[role="dialog"][aria-label="Choose a download"]');
    let unmarked = false;
    // Wait for Play, an error, that question, or a choice between files. The button that says just Play: a card's own
    // button has its console in it, and "PlayStation 3" isn't an installed app.
    await until(async () => {
      if (await choice().isExisting()) {
        unmarked = / marked for your computer/.test(await choice().getText());
        if (unmarked) return true;
        await choice().$("button").click();
      }
      return (await unverified().isExisting()) || (await (await card()).$("button=Play").isExisting()) || (await (await card()).$('[role="alert"]').isExisting());
    }, 300000);
    if (unmarked) {
      await choice().$("button=Cancel").click();
      await until(async () => !(await choice().isExisting()), 10000);
    }
    if (await unverified().isExisting()) {
      await unverified().$("button").click();
      await until(async () => !(await unverified().isExisting()), 10000);
      console.log(`${slug}: skipped, not verified yet`);
      skipped.push(slug);
      continue;
    }
    const error = await (await card()).$('[role="alert"] p');
    const outcome = (await error.isExisting()) ? await error.getText() : "installed";
    if (unmarked || /This release has no download for your computer/.test(outcome)) {
      console.log(`${slug}: skipped, no file for this computer`);
      skipped.push(slug);
      continue;
    }
    console.log(`${slug}: ${outcome} (${Math.round((Date.now() - started) / 1000)} s)`);
    results.push({ slug, outcome });
    assert.doesNotMatch(outcome, /doesn't match the file Quiver checked/, `${slug} failed its checksum`);
    if (results.filter((r) => r.outcome === "installed").length >= 2) break;
  }
  assert.ok(results.some((r) => r.outcome === "installed"), JSON.stringify({ results, skipped }));
  // The version goes in last (install.rs): an empty file is an install that's still going, or was cut short.
  const version = (d) => join(s.apps, d, ".quiver-version");
  const installed = readdirSync(s.apps).filter((d) => existsSync(version(d)) && readFileSync(version(d), "utf8").trim());
  console.log(`installed folders: ${installed.join(", ")}`);
  assert.equal(installed.length, results.filter((r) => r.outcome === "installed").length, `not a folder for each app that showed Play: ${JSON.stringify(results)}`);

  // Play the first one: it starts without the launcher reporting a problem.
  const played = await app.$(`article[data-slug="${results.find((r) => r.outcome === "installed").slug}"]`);
  await (await played.$("button=Play")).click();
  await new Promise((r) => setTimeout(r, 3000));
  const problem = await played.$('[role="alert"] p');
  assert.ok(!(await problem.isExisting()), (await problem.isExisting()) ? await problem.getText() : "");
  console.log("Play started it");
});
