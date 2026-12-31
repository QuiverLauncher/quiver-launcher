/**
 * Browse goes on through the catalog when a page adds too few cards to push Show more away from the screen: on Linux
 * the catalog is asked for every platform's apps and only those that run there show, so a page can add a handful or
 * none. On a busy computer such a page can also come before the spinner was drawn in Show more's place. Show more was
 * then the same one as before, still near the screen, so its observer had nothing new to tell and the list stopped.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

const PAGE = 24;
const APPS = PAGE * 8;
let s, page;

before(async () => {
  // After the first two pages, one app in 24 runs on this computer.
  s = await openApp({ prepare: (api) => api.addApps(APPS, (i) => ({ supportedOS: i < PAGE * 2 || i % PAGE === 0 ? ["linux"] : ["macos"] })) });
  ({ page } = s);
});

after(async () => {
  await s?.close();
  await stop();
});

/** Goes down Browse's catalog as a player does, to Show more each time it's there, till it has all come. */
async function toTheEnd({ early }) {
  await page.reload();
  await page.getByRole("button", { name: "Discover" }).first().click();
  await page.locator(".more button").waitFor();
  await page.evaluate(
    async ({ early, size, pages }) => {
      const real = window.fetch;
      const first = performance.getEntriesByType("resource").findLast((e) => /\/apps\?limit=24\b/.test(e.name)).name;
      // Fetched beforehand, a page takes no longer than the promises it goes through: it's in before React draws the spinner.
      const kept = new Map();
      if (early)
        for (let i = 1; i <= pages; i++) {
          const answer = await real(`${first}&cursor=${i * size}`);
          if (answer.ok) kept.set(String(i * size), await answer.json());
        }
      window.__asked = [];
      window.fetch = function (input, init) {
        const url = String(input?.url ?? input);
        const cursor = /\/apps\?/.test(url) && new URL(url).searchParams.get("cursor");
        if (!cursor) return real.call(this, input, init);
        window.__asked.push(cursor);
        const body = kept.get(cursor);
        return body ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) }) : real.call(this, input, init);
      };
    },
    { early, size: PAGE, pages: APPS / PAGE + 1 },
  );
  const asked = () => page.evaluate(() => window.__asked.length);
  const more = () => page.locator(".more").count();
  while (await more()) {
    const had = await asked();
    // Down to it as often as cards that came push it further down: a page is asked for before its cards are drawn.
    const next = async () => {
      await page.evaluate(() => document.querySelector(".more")?.scrollIntoView());
      return (await asked()) > had || !(await more());
    };
    await s.until(next, 4000).catch(() => assert.fail(`the list stopped after ${had} more pages, with Show more on the screen`));
  }
  const cursors = await page.evaluate(() => window.__asked);
  assert.equal(new Set(cursors).size, cursors.length, "each page asked for once");
  const shown = await page.locator("main article[data-slug]").evaluateAll((cards) => cards.map((c) => c.dataset.slug));
  assert.ok(shown.includes(`app-${APPS - PAGE + 1}`), "the last page's app shows");
}

test("short pages that come as the network has them don't stop the list", () => toTheEnd({ early: false }));

test("short pages that come before the spinner is drawn don't stop the list", () => toTheEnd({ early: true }));
