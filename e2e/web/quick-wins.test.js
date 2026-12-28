/**
 * End-to-end coverage for quick-win issue fixes:
 * - #857: "Not installed first" sort in Library.
 * - #865: "Choose executable" (select exe) directly inside the card's Manage submenu (no "More" step).
 * - #717: Switching/linking a custom repo app into an official catalog entry that is already in the library
 *         (uninstalled), preserving the install and deduplicating playlists, plus "Link to a catalog app" on custom repos.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(stop);

test("#857: Not installed first sort puts uninstalled apps before installed apps", async () => {
  const s = await openApp({
    state: {
      settings: {},
      library: [
        { id: "entry_test-port", slug: "test-port", addedAt: 2 },
        { id: "entry_test-remake", slug: "test-remake", addedAt: 1 },
      ],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "TestPort", executables: ["game.exe"], dir: "/apps", inApps: true },
      },
    },
  });
  try {
    const { page } = s;
    await page.locator(".topbar").waitFor();
    await page.locator("article[data-slug='test-port']").waitFor();
    const sortSelect = page.locator(".library-bar select[aria-label=Sort]");
    await sortSelect.selectOption("not-installed");
    await s.until(async () => {
      const slugs = await page.locator("article[data-slug]").evaluateAll((els) => els.map((e) => e.getAttribute("data-slug")));
      return slugs.indexOf("test-remake") >= 0 && slugs.indexOf("test-port") >= 0 && slugs.indexOf("test-remake") < slugs.indexOf("test-port");
    });
    const slugs = await page.locator("article[data-slug]").evaluateAll((els) => els.map((e) => e.getAttribute("data-slug")));
    assert.ok(slugs.indexOf("test-remake") < slugs.indexOf("test-port"), `Expected uninstalled test-remake before installed test-port, got: ${JSON.stringify(slugs)}`);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("#865: Choose executable is directly inside the Manage submenu without opening More", async () => {
  const s = await openApp({
    state: {
      settings: {},
      programs: { TestPort: ["Launcher.exe", "Game.exe"] },
      library: [{ id: "entry_test-port", slug: "test-port", addedAt: 1 }],
      installs: {
        "entry_test-port": { version: "1.0.0", folder: "TestPort", executables: ["Launcher.exe"], dir: "/apps", inApps: true },
      },
    },
  });
  try {
    const { page } = s;
    await page.locator(".topbar").waitFor();
    const card = page.locator("article[data-slug='test-port']");
    await card.waitFor();
    // Open the card menu via right-click (popup menu)
    await card.click({ button: "right" });
    await page.locator(".game-menu").waitFor();
    // Open Manage directly (without clicking More)
    await page.locator('.game-menu [role="menuitem"]', { hasText: "Manage" }).click();
    const playWithTrigger = page.locator('.game-submenu [role="menuitem"]', { hasText: "Choose executable" });
    await playWithTrigger.waitFor();
    await playWithTrigger.click();
    // Both executables from list_programs appear as checkable menu items
    const gameExe = page.getByRole("menuitemcheckbox", { name: "Game.exe" });
    await gameExe.waitFor();
    await gameExe.click();
    await s.until(async () => (await gameExe.getAttribute("aria-checked")) === "true");
    // Verify saved installs include the chosen executable
    const saved = await page.evaluate(() => window.__calls.filter((c) => c.cmd === "write_state" && c.args.name === "installs").at(-1)?.args.value);
    assert.deepEqual(saved?.["entry_test-port"]?.launch?.programs, ["Game.exe"]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("#717: custom repo switches and merges into an uninstalled official catalog card already in Library", async () => {
  const CUSTOM = "github:quiver/test-port";
  const s = await openApp({
    state: {
      settings: {},
      library: [
        { id: CUSTOM, slug: "", addedAt: 1, custom: { provider: "github", repository: "quiver/test-port", name: "My Custom Port" } },
        { id: "entry_test-port", slug: "test-port", addedAt: 2 },
      ],
      collections: [{ key: "fav", name: "Favorites", tags: [], consoles: [], apps: [CUSTOM, "entry_test-port"], order: 0 }],
      installs: {
        [CUSTOM]: { version: "v1.0.0", folder: "MyCustomPort", executables: ["game.exe"], dir: "/apps", inApps: true, playTime: 3600 },
      },
    },
  });
  try {
    const { page } = s;
    await page.locator(".topbar").waitFor();
    // Open the custom repo app page
    await page.locator("article").filter({ hasText: "My Custom Port" }).getByRole("button", { name: "My Custom Port", exact: true }).click();
    await page.locator(".app-page h1").waitFor();
    // "Switch to the catalog's" banner must appear even though entry_test-port is already in Library (uninstalled)
    const switchBtn = page.getByRole("button", { name: "Switch to the catalog's" });
    await switchBtn.waitFor();
    await switchBtn.click();
    // Page transitions to the official catalog entry and keeps the install (Play button visible)
    await page.getByRole("heading", { name: "Test Port", exact: true }).first().waitFor();
    await page.getByRole("button", { name: "Play", exact: true }).first().waitFor();
    // Verify library has no duplicate and collections were deduplicated
    const stateCheck = await page.evaluate(() => {
      const lib = window.__calls.filter((c) => c.cmd === "write_state" && c.args.name === "library").at(-1)?.args.value ?? [];
      const cols = window.__calls.filter((c) => c.cmd === "write_state" && c.args.name === "collections").at(-1)?.args.value ?? [];
      const inst = window.__calls.filter((c) => c.cmd === "write_state" && c.args.name === "installs").at(-1)?.args.value ?? {};
      return { lib, cols, inst };
    });
    assert.equal(stateCheck.lib.filter((i) => i.id === "entry_test-port" && !i.removed).length, 1);
    assert.equal(stateCheck.lib.filter((i) => i.id === CUSTOM && !i.removed).length, 0);
    assert.equal(stateCheck.inst["entry_test-port"]?.playTime, 3600);
    assert.equal(stateCheck.inst[CUSTOM], undefined);
    assert.deepEqual(stateCheck.cols[0]?.apps, ["entry_test-port"]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("#717: custom repo whose URL does not match offers Link to a catalog app and merges into uninstalled official entry", async () => {
  const CUSTOM = "github:someone/renamed-port";
  const s = await openApp({
    state: {
      settings: {},
      library: [
        { id: CUSTOM, slug: "", addedAt: 1, custom: { provider: "github", repository: "someone/renamed-port", name: "Renamed Port" } },
        { id: "entry_test-port", slug: "test-port", addedAt: 2 },
      ],
      installs: {
        [CUSTOM]: { version: "v0.9.0", folder: "RenamedPort", executables: ["game.exe"], dir: "/apps", inApps: true, playTime: 1800 },
      },
    },
  });
  try {
    const { page } = s;
    await page.route("https://api.github.com/repos/someone/renamed-port/**", (route) =>
      route.fulfill({ headers: { "Access-Control-Allow-Origin": "*" }, json: [] }),
    );
    await page.locator(".topbar").waitFor();
    await page.locator("article").filter({ hasText: "Renamed Port" }).getByRole("button", { name: "Renamed Port", exact: true }).click();
    await page.locator(".app-page h1").waitFor();
    await page.getByRole("tab", { name: /Manage/ }).click();
    const linkBtn = page.getByRole("button", { name: "Link to a catalog app" });
    await linkBtn.waitFor();
    await linkBtn.click();
    await page.getByLabel("Search the catalog").fill("Test Port");
    await page.locator(".link-catalog .pick-listed button", { hasText: "Test Port" }).first().click();
    await page.getByRole("button", { name: "Link", exact: true }).click();
    await page.getByRole("heading", { name: "Test Port", exact: true }).first().waitFor();
    await page.getByRole("button", { name: "Play", exact: true }).first().waitFor();
    const inst = await page.evaluate(() => window.__calls.filter((c) => c.cmd === "write_state" && c.args.name === "installs").at(-1)?.args.value ?? {});
    assert.equal(inst["entry_test-port"]?.playTime, 1800);
    assert.equal(inst[CUSTOM], undefined);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
