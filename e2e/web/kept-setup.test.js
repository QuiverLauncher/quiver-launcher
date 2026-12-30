/**
 * A download that turns out to be a setup program while "Run setup programs" is off: Quiver asks before running it, and
 * one kept as a file says so on its page, where its setup runs later. The stand-in plays the Rust side: it says a file
 * is a setup program (`keptSetup`), and no program is ever run.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(stop);

const PORT = "entry_test-port";
const REMAKE = "entry_test-remake";
const item = (id, slug) => ({ id, slug, addedAt: 1 });
const asset = (filename) => ({ id: filename, url: `https://example.com/${filename}`, filename, os: "windows", architecture: "x64", format: "exe", checksum: `sha256:${"b".repeat(64)}` });
const release = (version, filename) => ({ id: `release_${version}`, version, releasedAt: Date.UTC(2026, 0, Number(version[0])), prerelease: false, assets: [asset(filename)] });
const both = (api) => {
  api.setReleases("test-port", [release("1.0.0", "Port.exe")]);
  api.setReleases("test-remake", [release("1.0.0", "Remake.exe")]);
};

const open = (state = {}, options = {}) =>
  openApp({ state: { library: [item(PORT, "test-port"), item(REMAKE, "test-remake")], installs: {}, ...state }, config: { os: "windows", arch: "x64" }, prepare: both, ...options });
const prompt = (s) => s.page.locator(".setup-prompt");
const button = (s, name) => s.page.locator(".app-main-actions").getByRole("button", { name, exact: true });
const install = (s, id) => s.app.execute((id) => window.__files.installs[id], id);
const setups = (s) => s.app.execute(() => window.__calls.filter((c) => c.cmd === "run_kept_setup").map((c) => c.args.folder));
const launches = (s) => s.app.execute(() => window.__calls.filter((c) => c.cmd === "launch").length);
/** The download comes in, as a setup program Quiver kept or any other file. */
const comesIn = async (s, id, keptSetup) => {
  await s.until(() => s.app.execute((id) => window.__installs.has(id), id));
  await s.app.execute(([id, keptSetup]) => (window.__installs.get(id).resolve(keptSetup ? { keptSetup } : {}), window.__installs.delete(id)), [id, keptSetup]);
};
/** The setup's window closes: installed (`done`), or with an error. */
const setupEnds = async (s, folder, { done, error }) => {
  await s.until(() => s.app.execute((folder) => Boolean(window.__setups?.has(folder)), folder));
  await s.app.execute(([folder, done, error]) => (error ? window.__setups.get(folder).reject(error) : window.__setups.get(folder).resolve(done), window.__setups.delete(folder)), [folder, done, error]);
};
const HERE = { setup: true, installer: null, program: null, location: null };
const page = async (s, slug = "test-port") => {
  await s.page.locator(`article[data-slug="${slug}"] .card-open, article[data-slug="${slug}"]`).first().click();
  await s.page.locator(".app-main-actions").waitFor();
};

test("a setup program asks before it runs: Run its setup installs the game, and Play starts it", async () => {
  const s = await open();
  try {
    await page(s);
    await button(s, "Install").click();
    await comesIn(s, PORT, "Port.exe");
    await prompt(s).waitFor();
    assert.match(await prompt(s).innerText(), /Open Test Port's setup program\?[\s\S]*you can run its setup later from the app's page/);
    assert.deepEqual(await setups(s), [], "nothing runs before the player says so");
    assert.equal(await s.app.execute(() => window.__installRequests[0].runSetup), false);
    await prompt(s).getByRole("button", { name: "Run its setup" }).click();
    await s.page.getByText("Installing: finish its setup window").waitFor();
    await setupEnds(s, "test-port", { done: HERE });
    await button(s, "Play").waitFor();
    assert.equal(await s.page.locator(".kept-setup").count(), 0);
    await s.until(async () => (await install(s, PORT)).setup === true);
    assert.equal((await install(s, PORT)).keptSetup, undefined);
    await button(s, "Play").click();
    await s.until(async () => (await launches(s)) === 1);
    assert.equal(await prompt(s).count(), 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("keeping the file says so on its page and in Downloads, never asks again by itself, and runs its setup later", async () => {
  const s = await open();
  try {
    await page(s);
    await button(s, "Install").click();
    await comesIn(s, PORT, "Port.exe");
    await prompt(s).getByRole("button", { name: "Keep the file" }).click();
    await prompt(s).waitFor({ state: "detached" });
    await button(s, "Run its setup").waitFor();
    assert.equal(await button(s, "Play").count(), 0);
    assert.match(await s.page.locator(".kept-setup").innerText(), /setup program, and it hasn't run yet/);
    await s.page.locator(".downloads-button").click();
    await s.page.getByText(/Downloaded v1\.0\.0, but its setup hasn't run yet/).waitFor();
    await s.page.locator('.download-row').getByText("Test Port").first().click();
    await button(s, "Run its setup").waitFor();
    // Kept across a restart, and nothing asks.
    const saved = await s.app.execute(() => JSON.parse(JSON.stringify(window.__files.installs)));
    const again = await open({ installs: saved });
    try {
      // A card's Play asks rather than opening the setup.
      await page(again);
      await button(again, "Run its setup").waitFor();
      assert.equal(await prompt(again).count(), 0);
      await again.page.locator(".app-page .back-link").click();
      await again.page.locator('article[data-slug="test-port"]').first().click({ button: "right" });
      await again.page.locator('[role="menu"] [role="menuitem"]').filter({ hasText: "Play" }).first().click();
      await prompt(again).waitFor();
      await again.page.keyboard.press("Escape");
      await prompt(again).waitFor({ state: "detached" });
      assert.equal(await launches(again), 0);
      assert.deepEqual(await setups(again), []);
    } finally {
      await again.close();
    }
    // Closed before it's done: still there to run. Failed: says why, and Try again runs the setup, not the download.
    await button(s, "Run its setup").click();
    assert.equal(await prompt(s).count(), 0, "the button is the yes");
    await setupEnds(s, "test-port", { error: "cancelled" });
    await button(s, "Run its setup").click();
    await setupEnds(s, "test-port", { error: "Its installer stopped with error 3, so it didn't install." });
    await s.page.getByText("stopped with error 3").first().waitFor();
    await button(s, "Try again").click();
    await setupEnds(s, "test-port", { done: { ...HERE, installer: "setup", program: "D:\\Games\\Port\\Port.exe" } });
    await button(s, "Play").waitFor();
    await s.until(async () => (await install(s, PORT)).program === "D:\\Games\\Port\\Port.exe");
    assert.equal(await s.app.execute(() => window.__installRequests.length), 1, "downloaded once");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a portable program, and any setup with the setting on, ask nothing", async () => {
  for (const settings of [{}, { runSetupPrograms: true }]) {
    const s = await open({ settings });
    try {
      await page(s);
      await button(s, "Install").click();
      await comesIn(s, PORT);
      await button(s, "Play").waitFor();
      assert.equal(await prompt(s).count(), 0);
      assert.equal(await s.app.execute(() => window.__installRequests[0].runSetup), settings.runSetupPrograms ? undefined : false);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  }
});

test("an update that's a setup program asks too; kept, Play starts the game the player chose, with the setup beside it", async () => {
  const was = { version: "0.5.0", releasedAt: 1, folder: "test-port", executables: [], installedAt: 1, launch: { executable: "D:\\Games\\Port\\Port.exe" } };
  const s = await open({ installs: { [PORT]: was } });
  try {
    await page(s);
    await s.page.locator(".app-main-actions").getByRole("button", { name: /^Update to/ }).click();
    await comesIn(s, PORT, "Port.exe");
    await prompt(s).waitFor();
    assert.match(await prompt(s).innerText(), /updates with its own setup program/);
    await prompt(s).getByRole("button", { name: "Keep the file" }).click();
    const note = s.page.locator(".kept-setup");
    assert.match(await note.innerText(), /v1\.0\.0 is a setup program[\s\S]*Play starts the program you chose/);
    await button(s, "Play").click();
    await s.until(async () => (await launches(s)) === 1);
    await note.getByRole("button", { name: "Run its setup" }).click();
    await setupEnds(s, "test-port", { done: HERE });
    await note.waitFor({ state: "detached" });
    assert.equal((await install(s, PORT)).launch.executable, "D:\\Games\\Port\\Port.exe");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Auto Update never asks, and leaves a kept setup's next update to the player", async () => {
  const was = { version: "0.5.0", releasedAt: 1, folder: "test-port", executables: [], installedAt: 1 };
  const auto = { settings: { autoUpdates: true } };
  const first = await open({ ...auto, installs: { [PORT]: was } });
  try {
    await comesIn(first, PORT, "Port.exe");
    await first.until(async () => (await install(first, PORT)).keptSetup === "Port.exe");
    await page(first);
    await button(first, "Run its setup").waitFor();
    assert.equal(await prompt(first).count(), 0);
  } finally {
    await first.close();
  }
  const next = await open({ ...auto, installs: { [PORT]: { ...was, keptSetup: "Port.exe" } } });
  try {
    await page(next);
    await next.page.locator(".app-main-actions").getByRole("button", { name: /^Update to/ }).waitFor();
    await new Promise((r) => setTimeout(r, 1000));
    assert.equal(await next.app.execute(() => window.__installs.size), 0);
  } finally {
    await next.close();
  }
});

test("setups that come in one after the other ask in turn, and a question open holds up no other download", async () => {
  const s = await open({ settings: { downloadsAtOnce: 1 } });
  try {
    for (const slug of ["test-port", "test-remake"]) {
      await page(s, slug);
      await button(s, "Install").click();
      await s.page.locator(".app-page .back-link").click();
    }
    // Test Remake waits its turn behind Test Port, and starts while the question about Test Port is open.
    assert.equal(await s.app.execute(() => window.__installs.size), 1);
    await comesIn(s, PORT, "Port.exe");
    await prompt(s).waitFor();
    await comesIn(s, REMAKE, "Remake.exe");
    await s.until(async () => (await install(s, REMAKE))?.keptSetup === "Remake.exe");
    assert.match(await prompt(s).innerText(), /Open Test Port's setup program\?/);
    await prompt(s).getByRole("button", { name: "Run its setup" }).click();
    await s.until(async () => /Open Test Remake's setup program\?/.test(await prompt(s).innerText()));
    await prompt(s).getByRole("button", { name: "Keep the file" }).click();
    await setupEnds(s, "test-port", { done: HERE });
    assert.deepEqual(await setups(s), ["test-port"], "only the one the player said yes to");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("apps updated together are asked about once, and Keep the files keeps them all", async () => {
  const was = (folder) => ({ version: "0.5.0", releasedAt: 1, folder, executables: [], installedAt: 1 });
  const s = await open({ installs: { [PORT]: was("test-port"), [REMAKE]: was("test-remake") } });
  try {
    await s.page.locator(".downloads-button").click();
    await s.page.locator(".downloads-page").getByRole("button", { name: "Update all (2)" }).click();
    await comesIn(s, PORT, "Port.exe");
    await comesIn(s, REMAKE, "Remake.exe");
    await s.until(async () => /Open the setup programs of 2 apps\?/.test(await prompt(s).innerText()));
    assert.match(await prompt(s).innerText(), /Test Port and Test Remake[\s\S]*Run their setups/);
    await prompt(s).getByRole("button", { name: "Keep the files" }).click();
    await prompt(s).waitFor({ state: "detached" });
    for (const id of [PORT, REMAKE]) assert.ok((await install(s, id)).keptSetup);
    assert.deepEqual(await setups(s), []);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
