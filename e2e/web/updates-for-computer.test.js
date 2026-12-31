/**
 * An app's newest verified release may only have another system's build: what a player is offered, and what installs,
 * is the newest with one for their computer. As Wario Land 4's, whose Linux release came just after its Windows one.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

const ID = "entry_test-port";
const when = (y, m) => Date.UTC(y, m, 1);
const release = (version, releasedAt, ...files) => ({
  id: `release_${version}`,
  version,
  releasedAt,
  prerelease: false,
  assets: files.map(([filename, os]) => ({ id: filename, url: `https://example.com/${filename}`, filename, os, architecture: "x64", format: "zip", checksum: `sha256:${"a".repeat(64)}` })),
});
// The mock's verified release is 1.0.0, of January 2026.
const LINUX = release("1.0.0", when(2026, 0), ["Port-1.0.0.AppImage", "linux"]);
const WINDOWS = release("0.5.0", when(2025, 11), ["Port-0.5.0-Windows.zip", "windows"]);
const OLDER = release("0.4.0", when(2025, 10), ["Port-0.4.0-Windows.zip", "windows"]);
const onWindows = { os: "windows", arch: "x64" };
const onLinux = { os: "linux", arch: "x64" };
const UPDATE = ".tile-update, .tile-icon-update";
const installed = (version, more = {}) => ({ [ID]: { version, releasedAt: version === "0.5.0" ? WINDOWS.releasedAt : OLDER.releasedAt, folder: "test-port", executables: [], ...more } });

const open = (releases, installs, config = onWindows) =>
  openApp({ state: { library: [{ id: ID, slug: "test-port", addedAt: 1 }], installs }, config, prepare: (api) => api.setReleases("test-port", releases) });
const looked = (s) => s.until(() => s.api.catalogQueries().some((q) => q.path === "catalog:releases"));
const menu = async (s) => {
  await s.page.locator("article[data-slug]").first().click({ button: "right" });
  // Its other items are under More (card-menu.tsx).
  await s.page.locator('.game-menu-more[aria-expanded="false"]').first().click();
  return s.page.locator('[role="menu"] [role="menuitem"]');
};
const installedFile = async (s) => {
  await s.page.waitForFunction(() => window.__calls.some((c) => c.cmd === "install"));
  return s.page.evaluate(() => window.__calls.find((c) => c.cmd === "install").args.request.filename);
};

after(stop);

test("a Windows player is offered the newest Windows release, and it installs without asking", async () => {
  const s = await open([LINUX, WINDOWS, OLDER], installed("0.4.0"));
  try {
    await s.page.locator(UPDATE).first().waitFor({ state: "attached" });
    const items = await menu(s);
    await items.filter({ hasText: "Update to v0.5.0" }).click();
    assert.equal(await installedFile(s), "Port-0.5.0-Windows.zip");
    assert.equal(await s.page.locator(".choose").count(), 0);
  } finally {
    await s.close();
  }
});

test("a Windows player on the newest Windows release has no update", async () => {
  const s = await open([LINUX, WINDOWS, OLDER], installed("0.5.0"));
  try {
    await looked(s);
    await s.page.waitForTimeout(300);
    const items = await menu(s);
    await items.first().waitFor();
    assert.equal(await items.filter({ hasText: "Update to" }).count(), 0);
    assert.equal(await s.page.locator(UPDATE).count(), 0);
  } finally {
    await s.close();
  }
});

test("Install on Windows installs the newest Windows release", async () => {
  const s = await open([LINUX, WINDOWS, OLDER], {});
  try {
    const items = await menu(s);
    await items.filter({ hasText: "Install" }).first().click();
    assert.equal(await installedFile(s), "Port-0.5.0-Windows.zip");
    assert.equal(await s.page.locator(".choose").count(), 0);
  } finally {
    await s.close();
  }
});

test("Install's own choices name the release it installs on this computer", async () => {
  const s = await open([LINUX, WINDOWS, OLDER], {});
  try {
    await s.page.locator("article[data-slug]").first().hover();
    await s.page.locator(".tile-get-more").first().click();
    const get = s.page.locator(".get-choices button.primary");
    await get.filter({ hasText: "Install v0.5.0" }).waitFor();
    // Linux's release says so, and only a file the player chooses can install; Windows' say nothing.
    const row = (version) => s.page.locator(".versions li", { hasText: version });
    assert.equal(await row("0.5.0").locator(".other-system-tag").count(), 0);
    assert.equal(await row("1.0.0").locator(".other-system-tag").innerText(), "Linux only");
    await row("1.0.0").getByText("No Windows build").waitFor();
    assert.deepEqual(await row("1.0.0").getByRole("button").allInnerTexts(), ["Choose file…"]);
    await row("0.4.0").getByRole("button", { name: "Install", exact: true }).waitFor();
    await get.click();
    assert.equal(await installedFile(s), "Port-0.5.0-Windows.zip");
  } finally {
    await s.close();
  }
});

test("Skip this update stops offering it, and the app's page can still install it", async () => {
  const s = await open([LINUX, WINDOWS, OLDER], installed("0.4.0"));
  try {
    await s.page.locator(UPDATE).first().waitFor({ state: "attached" });
    let items = await menu(s);
    await items.filter({ hasText: "Skip this update" }).click();
    await s.page.locator(UPDATE).first().waitFor({ state: "detached" });
    items = await menu(s);
    await items.first().waitFor();
    assert.equal(await items.filter({ hasText: "Update to" }).count(), 0);
    await s.page.keyboard.press("Escape");
    await s.page.locator("article[data-slug]").first().hover();
    await s.page.locator("article[data-slug] .card-open").first().click();
    await s.page.getByText("You skipped v0.5.0.").waitFor();
    await s.page.locator(".release-pinned-line button", { hasText: "Update to v0.5.0" }).click();
    assert.equal(await installedFile(s), "Port-0.5.0-Windows.zip");
  } finally {
    await s.close();
  }
});

test("Auto Update never stops to ask, with no build for this computer or several to pick from", async () => {
  const two = release("0.5.0", when(2025, 11), ["Port-0.5.0-Windows-A.zip", "windows"], ["Port-0.5.0-Windows-B.zip", "windows"]);
  for (const releases of [[LINUX, OLDER], [LINUX, two, OLDER]]) {
    const s = await open(releases, installed("0.4.0", { updates: "auto" }));
    try {
      await looked(s);
      await s.page.waitForTimeout(500);
      assert.equal(await s.page.locator(".choose").count(), 0);
      assert.equal(await s.page.evaluate(() => window.__calls.filter((c) => c.cmd === "install").length), 0);
    } finally {
      await s.close();
    }
  }
});

test("an update keeps Linux to the build installed: Windows' through Wine, or its own", async () => {
  const wine = await open([LINUX, WINDOWS, OLDER], installed("0.4.0", { wine: true }), onLinux);
  try {
    const items = await menu(wine);
    await items.filter({ hasText: "Update to v0.5.0" }).click();
    assert.equal(await installedFile(wine), "Port-0.5.0-Windows.zip");
  } finally {
    await wine.close();
  }
  const windowsNewest = release("1.0.0", when(2026, 0), ["Port-1.0.0-Windows.zip", "windows"]);
  const native = await open([windowsNewest, release("0.5.0", when(2025, 11), ["Port-0.5.0.AppImage", "linux"])], installed("0.4.0"), onLinux);
  try {
    const items = await menu(native);
    await items.filter({ hasText: "Update to v0.5.0" }).click();
    assert.equal(await installedFile(native), "Port-0.5.0.AppImage");
  } finally {
    await native.close();
  }
});

test("a copy whose version Quiver doesn't know becomes the release the player says it is, nothing downloaded", async () => {
  // A folder the player unzipped and located: 3.x's 0.0.0, with no release date.
  const s = await open([LINUX, WINDOWS, OLDER], { [ID]: { version: "0.0.0", folder: "test-port", dir: "C:\\Games\\Port", executables: [] } });
  try {
    await s.page.locator('article[data-slug="test-port"]').first().hover();
    await s.page.locator('article[data-slug="test-port"] .card-open').first().click();
    const line = s.page.locator(".release-pinned-line", { hasText: "doesn't know which version this is" });
    await line.waitFor();
    assert.match(await s.page.locator(".app-version").innerText(), /Installed, version unknown/);
    if (process.env.SHOT_DIR) await line.screenshot({ path: `${process.env.SHOT_DIR}/unknown-line.png` });
    await line.getByRole("button", { name: "I have v0.5.0" }).click();
    await line.waitFor({ state: "detached" });
    assert.match(await s.page.locator(".app-version").innerText(), /Installed v0\.5\.0/);
    const calls = await s.page.evaluate(() => window.__calls);
    assert.deepEqual(calls.find((c) => c.cmd === "mark_version")?.args, { folder: "test-port", dir: "C:\\Games\\Port", version: "0.5.0" });
    assert.equal(calls.some((c) => c.cmd === "install"), false);
  } finally {
    await s.close();
  }
});

test("large library with many verified and Newest-right-away updates resolves 12/12 without dropping in-flight checks", async () => {
  const count = 12;
  const library = Array.from({ length: count }, (_, i) => ({ id: `entry_app-${i + 1}`, slug: `app-${i + 1}`, addedAt: 1000 + i }));
  const installs = Object.fromEntries(
    Array.from({ length: count }, (_, i) => [
      `entry_app-${i + 1}`,
      {
        version: i < 6 ? "0.4.0" : "1.0.0",
        releasedAt: i < 6 ? when(2025, 10) : when(2026, 0),
        folder: `app-${i + 1}`,
        executables: [],
      },
    ]),
  );
  const s = await openApp({
    config: onWindows,
    state: { library, installs, settings: { setupDone: true, appUpdates: "newest" } },
    prepare(api) {
      api.addApps(count, (i) =>
        i < 6
          ? { lastReleaseVersion: "1.0.0", lastReleaseAt: when(2026, 0) }
          : { lastReleaseVersion: "2.0.0", lastReleaseAt: when(2026, 1) },
      );
      for (let i = 0; i < count; i++) {
        const slug = `app-${i + 1}`;
        if (i < 6) {
          api.setReleases(slug, [
            release("1.0.0", when(2026, 0), [`${slug}-1.0.0-Windows.zip`, "windows"]),
            release("0.4.0", when(2025, 10), [`${slug}-0.4.0-Windows.zip`, "windows"]),
          ]);
        } else {
          api.setReleases(slug, [release("1.0.0", when(2026, 0), [`${slug}-1.0.0-Windows.zip`, "windows"])]);
          api.setUnverified(slug, [
            {
              releaseId: `rel_${slug}_2.0.0`,
              version: "2.0.0",
              releasedAt: when(2026, 1),
              prerelease: false,
              state: "unverified",
              reasons: [],
              checkEndsAt: Date.now() + 36 * 3600_000,
              scan: { verdict: "clean", url: "https://example.com/vt" },
              assets: [
                {
                  id: `${slug}-2.0.0`,
                  url: `https://example.com/${slug}-2.0.0-Windows.zip`,
                  filename: `${slug}-2.0.0-Windows.zip`,
                  os: "windows",
                  architecture: "x64",
                  format: "zip",
                  checksum: `sha256:${"b".repeat(64)}`,
                },
              ],
            },
          ]);
        }
      }
    },
  });
  try {
    // All 12 apps (6 verified + 6 early/unverified under Newest right away) must show update indicators without any being dropped.
    await s.until(async () => (await s.page.locator(UPDATE).count()) === count, 15000);
    assert.equal(await s.page.locator(UPDATE).count(), count);
    // And the Updates tab / Downloads badge must report all 12 updates.
    await s.page.locator("button", { hasText: /Updates\s*\(12\)/ }).first().waitFor();
  } finally {
    await s.close();
  }
});

test("stale release-history missing lastReleaseVersion does not poison persisted early state", async () => {
  const staleState = {
    library: [{ id: ID, slug: "test-port", addedAt: 1 }],
    installs: { [ID]: { version: "1.0.0", releasedAt: when(2026, 0), folder: "test-port", executables: [] } },
    settings: { setupDone: true, appUpdates: "newest" },
  };
  // 1. First load: release-status advertises lastReleaseVersion 2.0.0, but release-history is stale (only 1.0.0).
  const first = await openApp({
    config: onWindows,
    state: staleState,
    prepare(api) {
      api.setEntry("test-port", { lastReleaseVersion: "2.0.0", lastReleaseAt: when(2026, 1) });
      api.setReleases("test-port", [release("1.0.0", when(2026, 0), ["Port-1.0.0-Windows.zip", "windows"])]);
      api.setUnverified("test-port", []);
    },
  });
  let savedCatalog;
  try {
    await first.until(() => first.api.catalogQueries().some((q) => q.path === "catalog:releaseHistory"));
    await first.page.waitForTimeout(350);
    // The stale lookup must NOT have persisted a poisoned `early: { of: "2.0.0:...", release: undefined }`.
    const saves = await first.page.evaluate(() => window.__calls.filter((c) => c.cmd === "save_state"));
    savedCatalog = saves.at(-1)?.args?.state?.catalog;
    assert.equal(savedCatalog?.[ID]?.early, undefined);
  } finally {
    await first.close();
  }

  // 2. Next load with the persisted catalog once release-history catches up immediately surfaces v2.0.0.
  const second = await openApp({
    config: onWindows,
    state: { ...staleState, ...(savedCatalog ? { catalog: savedCatalog } : {}) },
    prepare(api) {
      api.setEntry("test-port", { lastReleaseVersion: "2.0.0", lastReleaseAt: when(2026, 1) });
      api.setReleases("test-port", [release("1.0.0", when(2026, 0), ["Port-1.0.0-Windows.zip", "windows"])]);
      api.setUnverified("test-port", [
        {
          releaseId: "rel_test-port_2.0.0",
          version: "2.0.0",
          releasedAt: when(2026, 1),
          prerelease: false,
          state: "unverified",
          reasons: [],
          checkEndsAt: Date.now() + 36 * 3600_000,
          scan: { verdict: "clean", url: "https://example.com/vt" },
          assets: [
            {
              id: "test-port-2.0.0",
              url: "https://example.com/Port-2.0.0-Windows.zip",
              filename: "Port-2.0.0-Windows.zip",
              os: "windows",
              architecture: "x64",
              format: "zip",
              checksum: `sha256:${"b".repeat(64)}`,
            },
          ],
        },
      ]);
    },
  });
  try {
    await second.page.locator(UPDATE).first().waitFor({ state: "attached" });
    await second.page.locator("button", { hasText: /Updates\s*\(1\)/ }).first().waitFor();
  } finally {
    await second.close();
  }
});

test("App Details shows Latest version (48h wait) + Available version on Wait 48h, and clean Latest version on Newest right away", async () => {
  const unverifiedV2 = {
    releaseId: "rel_test-port_2.0.0",
    version: "2.0.0",
    releasedAt: when(2026, 1),
    prerelease: false,
    state: "unverified",
    reasons: [],
    checkEndsAt: Date.now() + 36 * 3600_000,
    scan: { verdict: "clean", url: "https://example.com/vt" },
    assets: [
      {
        id: "test-port-2.0.0",
        url: "https://example.com/Port-2.0.0-Windows.zip",
        filename: "Port-2.0.0-Windows.zip",
        os: "windows",
        architecture: "x64",
        format: "zip",
        checksum: `sha256:${"b".repeat(64)}`,
      },
    ],
  };
  const prepare = (api) => {
    api.setEntry("test-port", { lastReleaseVersion: "2.0.0", lastReleaseAt: when(2026, 1) });
    api.setReleases("test-port", [release("1.0.0", when(2026, 0), ["Port-1.0.0-Windows.zip", "windows"])]);
    api.setUnverified("test-port", [unverifiedV2]);
  };
  const baseState = {
    library: [{ id: ID, slug: "test-port", addedAt: 1 }],
    installs: { [ID]: { version: "1.0.0", releasedAt: when(2026, 0), folder: "test-port", executables: [] } },
  };

  // 1. Wait 48 hours (default): App Details shows both Latest version (48h wait · v2.0.0) and Available version (v1.0.0).
  const wait = await openApp({
    config: onWindows,
    state: { ...baseState, settings: { setupDone: true, appUpdates: "wait" } },
    prepare,
  });
  try {
    await wait.page.locator('article[data-slug="test-port"]').first().hover();
    await wait.page.locator('article[data-slug="test-port"] .card-open').first().click();
    const details = wait.page.locator("section.project-details").first();
    await details.getByText("Available version").waitFor();
    assert.equal(await details.getByText("48h wait").count(), 1);
    assert.equal(await details.getByRole("button", { name: "v2.0.0" }).count(), 1);
    assert.equal(await details.getByRole("button", { name: "v1.0.0" }).count(), 1);
  } finally {
    await wait.close();
  }

  // 2. Newest right away: App Details shows only a clean Latest version (v2.0.0) with no 48h wait pill and no Available version row.
  const newest = await openApp({
    config: onWindows,
    state: { ...baseState, settings: { setupDone: true, appUpdates: "newest" } },
    prepare,
  });
  try {
    await newest.page.locator('article[data-slug="test-port"]').first().hover();
    await newest.page.locator('article[data-slug="test-port"] .card-open').first().click();
    const details = newest.page.locator("section.project-details").first();
    await details.getByRole("button", { name: "v2.0.0" }).waitFor();
    assert.equal(await details.getByText("48h wait").count(), 0);
    assert.equal(await details.getByText("Available version").count(), 0);
  } finally {
    await newest.close();
  }
});
