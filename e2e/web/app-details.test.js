/**
 * App Details sidebar (`@quiverlauncher/ui/app-details`): renders upstream repo stats,
 * unpacked size on disk, active Quiver players, and platform badges without repeating
 * the Hero's "Made by" or an Overview KPI strip, and jumps to Releases when clicked.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

const CARD = 'article[data-slug="test-port"]';
const library = {
  library: [{ id: "entry_test-port", slug: "test-port", addedAt: 1 }],
  installs: {
    "entry_test-port": {
      dir: "C:\\Games\\test-port",
      version: "1.0.0",
      installedAt: Date.now() - 86_400_000,
      playTime: 5400,
      lastPlayed: Date.now() - 3_600_000,
    },
  },
};

after(stop);

test("app page shows rich App Details spec rows, hero play time, no duplicate KPI strip, and jumps to Releases", async () => {
  const s = await openApp({
    state: library,
    prepare: (api) =>
      api.setDetail("test-port", {
        repoStats: {
          stars: 9_342,
          license: "MIT",
          licenseName: "MIT License",
          firstReleaseAt: Date.UTC(2025, 9, 29, 12),
          releaseCount: 27,
          totalDownloads: 556_120,
        },
        launcherStats: {
          activePlayers90d: 4_473,
          installedSize: {
            windows: {
              bytes: 163 * 1024 * 1024,
              sampleCount: 10,
              version: "1.0.0",
              updatedAt: Date.now(),
            },
          },
        },
      }),
  });
  try {
    await s.page.setViewportSize({ width: 1440, height: 900 });
    await s.page.locator(`${CARD} .card-open`).first().click();
    await s.page.locator(".app-page").waitFor();

    const details = s.page.locator(".project-details");
    await details.waitFor();
    await s.until(async () => (await details.innerText()).includes("9.3K"));

    const text = await details.innerText();
    assert.match(text, /Latest version/i);
    assert.match(text, /Size on disk/i);
    assert.match(text, /163 MB/);
    assert.match(text, /First release/i);
    assert.match(text, /Releases/i);
    assert.match(text, /27/);
    assert.match(text, /Downloads/i);
    assert.match(text, /556K/i);
    assert.match(text, /Played on Quiver/i);
    assert.match(text, /4,473/);
    assert.match(text, /Stars on GitHub/i);
    assert.match(text, /9\.3K/i);
    assert.match(text, /License/i);
    assert.match(text, /MIT/);
    assert.match(text, /Runs on/i);
    assert.ok(!/Made by/i.test(text), "Made by should not repeat in launcher sidebar");

    // No Overview KPI strip duplication.
    assert.equal(await s.page.getByLabel("App summary").count(), 0);

    // Play time lives quietly in the hero.
    const heroText = await s.page.locator(".app-hero").innerText();
    assert.match(heroText, /1\.5 hours/i);

    // Collapsing App Details hides its spec list cleanly.
    await details.getByRole("button", { name: /APP DETAILS/i }).click();
    assert.equal(await details.locator("dl").count(), 0);
    await details.getByRole("button", { name: /APP DETAILS/i }).click();
    assert.equal(await details.locator("dl").count(), 1);

    // Clicking the Releases count in App Details jumps to the Manage tab (where Releases live for library apps).
    await details.getByRole("button", { name: "27" }).click();
    await s.until(async () => (await s.page.getByRole("tab", { name: /Manage/ }).getAttribute("aria-selected")) === "true");

    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
