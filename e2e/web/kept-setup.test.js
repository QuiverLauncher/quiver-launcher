/**
 * A download that turns out to be a setup program while "Run setup programs" is off: Quiver asks before running it, and
 * one that's kept says so on its page, where its setup runs later. The stand-in plays the Rust side: it says a file is a
 * setup program (`keptSetup`), and no program is ever run.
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
/** The apps whose kept setups were run: installs of what Quiver kept. */
const setups = (s) => s.app.execute(() => (window.__installRequests ?? []).filter((r) => r.kept).map((r) => r.id));
const downloads = (s) => s.app.execute(() => window.__installRequests.filter((r) => !r.kept).length);
const launches = (s) => s.app.execute(() => window.__calls.filter((c) => c.cmd === "launch").length);
/** The download comes in: a setup program Quiver kept, with nothing else to play (ALONE) or beside the game (BESIDE), or any other file. */
const ALONE = { alone: true };
const BESIDE = { alone: false };
const comesIn = async (s, id, keptSetup) => {
  await s.until(() => s.app.execute((id) => window.__installs.has(id), id));
  await s.app.execute(([id, keptSetup]) => (window.__installs.get(id).resolve(keptSetup ? { keptSetup, checksum: window.__installRequests.findLast((r) => r.id === id).checksum } : {}), window.__installs.delete(id)), [id, keptSetup]);
};
/** The setup's window closes: installed (`done`), or with an error. */
const setupEnds = async (s, id, { done, error }) => {
  await s.until(() => s.app.execute((id) => window.__installs.has(id) && window.__installRequests.findLast((r) => r.id === id).kept, id));
  await s.app.execute(([id, done, error]) => (error ? window.__installs.get(id).reject(error) : window.__installs.get(id).resolve(done), window.__installs.delete(id)), [id, done, error]);
};
/** What an app's record has of a version that was kept. */
const KEPT = (version, alone) => ({ as: { version, releasedAt: Date.UTC(2026, 0, Number(version[0])), executables: [], filename: "Port.exe", checksum: `sha256:${version[0].repeat(64)}` }, asset: { id: "Port.exe", url: "https://example.com/Port.exe", os: "windows", architecture: "x64" }, filesToAdd: [], ...(alone ? { alone } : {}) });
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
    await comesIn(s, PORT, ALONE);
    await prompt(s).waitFor();
    assert.match(await prompt(s).innerText(), /Open Test Port's setup program\?[\s\S]*you can run its setup later from the app's page/);
    assert.deepEqual(await setups(s), [], "nothing runs before the player says so");
    assert.equal(await s.app.execute(() => window.__installRequests[0].runSetup), false);
    await prompt(s).getByRole("button", { name: "Run its setup" }).click();
    await s.page.getByText("Installing: finish its setup window").waitFor();
    await setupEnds(s, PORT, { done: HERE });
    await button(s, "Play").waitFor();
    assert.equal(await s.page.locator(".kept-setup").count(), 0);
    await s.until(async () => (await install(s, PORT)).setup === true);
    const [download, run] = await s.app.execute(() => window.__installRequests);
    assert.deepEqual([run.checksum, run.filename, run.url, run.runSetup], [download.checksum, "Port.exe", download.url, undefined], "the very file that was downloaded");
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
    await comesIn(s, PORT, ALONE);
    await prompt(s).getByRole("button", { name: "Keep the file" }).click();
    await prompt(s).waitFor({ state: "detached" });
    await button(s, "Run its setup").waitFor();
    assert.equal(await button(s, "Play").count(), 0);
    assert.match(await s.page.locator(".kept-setup").innerText(), /setup program, and it hasn't run yet/);
    await s.page.locator(".downloads-button").click();
    await s.page.getByText(/Downloaded v1\.0\.0, but its setup hasn't run yet/).waitFor();
    // Nothing to play yet: Downloads doesn't say Play.
    const row = s.page.locator(".download-buttons");
    await row.getByRole("button", { name: "Run its setup" }).waitFor();
    assert.equal(await row.getByRole("button", { name: "Play" }).count(), 0);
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
    await setupEnds(s, PORT, { error: "cancelled" });
    await button(s, "Run its setup").click();
    await setupEnds(s, PORT, { error: "Its installer stopped with error 3, so it didn't install." });
    await s.page.getByText("stopped with error 3").first().waitFor();
    await button(s, "Try again").click();
    await setupEnds(s, PORT, { done: { ...HERE, installer: "setup", program: "D:\\Games\\Port\\Port.exe" } });
    await button(s, "Play").waitFor();
    await s.until(async () => (await install(s, PORT)).program === "D:\\Games\\Port\\Port.exe");
    assert.equal(await downloads(s), 1, "downloaded once");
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

test("an update that's a setup program asks too; kept, the version there stays and Play starts it, until its setup has run", async () => {
  const was = { version: "0.5.0", releasedAt: 1, folder: "test-port", executables: [], installedAt: 1, checksum: "sha256:old", launch: { command: "-w" } };
  const s = await open({ installs: { [PORT]: was } });
  try {
    await page(s);
    await s.page.locator(".app-main-actions").getByRole("button", { name: /^Update to/ }).click();
    await comesIn(s, PORT, BESIDE);
    await prompt(s).waitFor();
    assert.match(await prompt(s).innerText(), /updates with its own setup program/);
    await prompt(s).getByRole("button", { name: "Keep the file" }).click();
    const note = s.page.locator(".kept-setup");
    assert.match(await note.innerText(), /v1\.0\.0 is a setup program[\s\S]*Play starts the version you have/);
    const { keptSetup, ...kept } = await install(s, PORT);
    assert.deepEqual([kept.version, kept.checksum, keptSetup.as.version], ["0.5.0", "sha256:old", "1.0.0"]);
    assert.equal(await s.page.locator(".app-main-actions").getByRole("button", { name: /^Update to/ }).count(), 0, "not offered again");
    await button(s, "Play").click();
    await s.until(async () => (await launches(s)) === 1);
    await note.getByRole("button", { name: "Run its setup" }).click();
    await setupEnds(s, PORT, { done: HERE });
    await note.waitFor({ state: "detached" });
    await s.until(async () => (await install(s, PORT)).version === "1.0.0");
    const now = await install(s, PORT);
    assert.deepEqual([now.setup, now.launch, now.keptSetup], [true, { command: "-w" }, undefined]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("I've installed it: the version is noted in its folder, and what Quiver kept goes", async () => {
  // Beside a version that plays, and for a new app, whose setup can finish after Quiver was closed.
  for (const alone of [false, true]) {
    const s = await open({ installs: { [PORT]: { version: alone ? "1.0.0" : "0.5.0", releasedAt: 1, folder: "test-port", executables: [], installedAt: 1, keptSetup: KEPT("1.0.0", alone) } } });
    try {
      const calls = (cmd) => s.app.execute((cmd) => window.__calls.filter((c) => c.cmd === cmd).map((c) => c.args), cmd);
      await s.until(async () => (await calls("keep_setups")).at(-1)?.ids.includes(PORT));
      await page(s);
      await s.page.locator(".kept-setup").getByRole("button", { name: "I've installed it" }).click();
      await s.page.locator(".kept-setup").waitFor({ state: "detached" });
      await s.until(async () => (await calls("mark_version")).at(-1)?.version === "1.0.0");
      await s.until(async () => !(await calls("keep_setups")).at(-1).ids.includes(PORT));
      assert.equal((await install(s, PORT)).version, "1.0.0");
      await button(s, "Play").waitFor();
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  }
});

test("a yes is only for the download the question was about", async () => {
  const s = await open({ installs: { [PORT]: { ...KEPT("0.9.0").as, folder: "test-port", installedAt: 1, keptSetup: KEPT("0.9.0", true) } } });
  try {
    await s.page.locator('article[data-slug="test-port"]').first().click({ button: "right" });
    await s.page.locator('[role="menu"] [role="menuitem"]').filter({ hasText: "Play" }).first().click();
    await prompt(s).waitFor();
    // The next version comes in while it's open, by the button under it.
    const press = (selector, text) => s.until(() => s.app.execute(([selector, text]) => { const b = [...document.querySelectorAll(selector)].find((b) => b.innerText.trim().startsWith(text)); b?.click(); return Boolean(b); }, [selector, text]));
    await press(".downloads-button", "");
    await press(".downloads-page button", "Update");
    await comesIn(s, PORT, ALONE);
    await s.until(async () => (await install(s, PORT)).version === "1.0.0");
    await prompt(s).getByRole("button", { name: "Run its setup" }).click();
    await new Promise((r) => setTimeout(r, 500));
    assert.deepEqual(await setups(s), [], "that yes was for v0.9.0");
    await prompt(s).getByRole("button", { name: "Run its setup" }).click();
    await setupEnds(s, PORT, { done: HERE });
    assert.equal(await s.app.execute(() => window.__installRequests.at(-1).checksum), `sha256:${"b".repeat(64)}`);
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
    await comesIn(first, PORT, BESIDE);
    await first.until(async () => (await install(first, PORT)).keptSetup?.as.version === "1.0.0");
    await page(first);
    await first.page.locator(".kept-setup").getByRole("button", { name: "Run its setup" }).waitFor();
    assert.equal(await prompt(first).count(), 0);
  } finally {
    await first.close();
  }
  const next = await open({ ...auto, installs: { [PORT]: { ...was, keptSetup: KEPT("0.9.0") } } });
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
    await comesIn(s, PORT, ALONE);
    await prompt(s).waitFor();
    await comesIn(s, REMAKE, ALONE);
    await s.until(async () => (await install(s, REMAKE))?.keptSetup);
    assert.match(await prompt(s).innerText(), /Open Test Port's setup program\?/);
    await prompt(s).getByRole("button", { name: "Run its setup" }).click();
    await s.until(async () => /Open Test Remake's setup program\?/.test(await prompt(s).innerText()));
    await prompt(s).getByRole("button", { name: "Keep the file" }).click();
    await setupEnds(s, PORT, { done: HERE });
    assert.deepEqual(await setups(s), [PORT], "only the one the player said yes to");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

/** Update all, for both apps. */
const updateBoth = async (s) => {
  await s.page.locator(".downloads-button").click();
  await s.page.locator(".downloads-page").getByRole("button", { name: "Update all (2)" }).click();
  await s.until(() => s.app.execute(() => window.__installs.size === 2));
};
/** Both downloads come in at the same moment: nothing is drawn in between. */
const bothComeIn = (s) => s.app.execute((ids) => ids.forEach((id) => window.__installs.get(id).resolve({ keptSetup: { alone: false }, checksum: window.__installRequests.findLast((r) => r.id === id).checksum })), [PORT, REMAKE]);

test("an app is never added to a question that's showing: it's asked about after it, whatever the answer", async () => {
  const was = (folder) => ({ version: "0.5.0", releasedAt: 1, folder, executables: [], installedAt: 1 });
  for (const [answer, ran] of [["Run its setup", [PORT]], ["Keep the file", []]]) {
    const s = await open({ installs: { [PORT]: was("test-port"), [REMAKE]: was("test-remake") } });
    try {
      await updateBoth(s);
      await comesIn(s, PORT, BESIDE);
      await prompt(s).waitFor();
      // The other one comes in as the player goes for the button.
      await comesIn(s, REMAKE, BESIDE);
      await s.until(async () => (await install(s, REMAKE)).keptSetup);
      await new Promise((r) => setTimeout(r, 300));
      const said = await prompt(s).innerText();
      assert.ok(/Open Test Port's setup program\?/.test(said) && !said.includes("Test Remake"), said);
      // Twice on the button, as an impatient player might: the second isn't an answer to a question they haven't read.
      await prompt(s).getByRole("button", { name: answer }).dblclick();
      await s.until(async () => /Open Test Remake's setup program\?/.test(await prompt(s).innerText()));
      await new Promise((r) => setTimeout(r, 300));
      assert.match(await prompt(s).innerText(), /Open Test Remake's setup program\?/);
      assert.deepEqual(await setups(s), ran);
      await prompt(s).getByRole("button", { name: "Keep the file" }).click();
      await prompt(s).waitFor({ state: "detached" });
      assert.deepEqual(await setups(s), ran);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  }
});

test("apps updated together whose downloads finish almost at once are all asked about", async () => {
  const was = (folder) => ({ version: "0.5.0", releasedAt: 1, folder, executables: [], installedAt: 1 });
  for (const apart of [0, 1, 4, 16]) {
    const s = await open({ installs: { [PORT]: was("test-port"), [REMAKE]: was("test-remake") } });
    try {
      await updateBoth(s);
      await s.app.execute(async ([ids, apart]) => {
        for (const id of ids) {
          window.__installs.get(id).resolve({ keptSetup: { alone: false } });
          if (apart) for (const end = performance.now() + apart; performance.now() < end; ) await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
        }
      }, [[PORT, REMAKE], apart]);
      // In one question, or the later one in its own if the first was showing by then.
      const said = [];
      for (let named = 0; named < 2; named += /2 apps/.test(said.at(-1)) ? 2 : 1) {
        await s.until(async () => (await prompt(s).count()) && !said.includes(await prompt(s).innerText()));
        said.push(await prompt(s).innerText());
        await new Promise((r) => setTimeout(r, 100));
        await prompt(s).getByRole("button", { name: /^Keep the file/ }).click();
      }
      assert.ok(["Test Port", "Test Remake"].every((name) => said.join().includes(name)), said.join());
      await prompt(s).waitFor({ state: "detached" });
    } finally {
      await s.close();
    }
  }
});

test("apps updated together are asked about once, and Keep the files keeps them all", async () => {
  const was = (folder) => ({ version: "0.5.0", releasedAt: 1, folder, executables: [], installedAt: 1 });
  const s = await open({ installs: { [PORT]: was("test-port"), [REMAKE]: was("test-remake") } });
  try {
    await updateBoth(s);
    await bothComeIn(s);
    await s.until(async () => /Open the setup programs of 2 apps\?/.test(await prompt(s).innerText()));
    assert.match(await prompt(s).innerText(), /Test Port and Test Remake[\s\S]*If you keep the files, you can run their setups later from each app's page[\s\S]*Run their setups/);
    await prompt(s).getByRole("button", { name: "Keep the files" }).click();
    await prompt(s).waitFor({ state: "detached" });
    for (const id of [PORT, REMAKE]) assert.ok((await install(s, id)).keptSetup);
    assert.deepEqual(await setups(s), []);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a kept setup asks for its download as its install did: token, link to fall back on, and cache", async () => {
  const id = "github:someone/homebrew";
  const github = { tag_name: "v2.0", draft: false, prerelease: false, published_at: "2026-02-01T00:00:00Z", assets: [{ id: 7, name: "Homebrew.exe", browser_download_url: "https://github.com/someone/homebrew/releases/download/v2.0/Homebrew.exe", size: 5, digest: `sha256:${"b".repeat(64)}` }] };
  const s = await open({ settings: { cache: { mode: "latest" } }, secrets: { githubToken: "secret" }, library: [{ id, slug: "", addedAt: 1, custom: { provider: "github", repository: "someone/homebrew", name: "Homebrew" } }] });
  try {
    await s.page.route("https://api.github.com/repos/someone/homebrew/releases?**", (route) => route.fulfill({ headers: { "Access-Control-Allow-Origin": "*" }, json: [github] }));
    await s.page.reload();
    const card = s.page.locator("article").filter({ hasText: "Homebrew" }).first();
    await card.locator(".tile-get").waitFor({ state: "attached" });
    await card.hover();
    await card.locator(".tile-get").click();
    await comesIn(s, id, ALONE);
    await prompt(s).getByRole("button", { name: "Run its setup" }).click();
    await s.until(async () => (await setups(s)).length === 1);
    const [download, run] = await s.app.execute(() => window.__installRequests);
    // All but the files the cache may not drop: its own is one of them by then.
    const from = ({ url, githubToken, fallbackUrl, cache: { protect: _, ...cache }, checksum }) => ({ url, githubToken, fallbackUrl, cache, checksum });
    assert.equal(download.githubToken, "secret");
    assert.ok(download.cache?.dir && download.fallbackUrl);
    assert.deepEqual(from(run), from(download));
    assert.ok(!JSON.stringify(await install(s, id)).includes("secret"), "the token isn't kept with the install");
  } finally {
    await s.close();
  }
});

test("with no setup kept, Quiver names no app to keep one for", async () => {
  const s = await open({ installs: { [REMAKE]: { ...KEPT("0.9.0").as, folder: "test-remake", installedAt: 1 } } });
  try {
    const ids = () => s.app.execute(() => window.__calls.filter((c) => c.cmd === "keep_setups").map((c) => c.args.ids));
    await s.until(async () => (await ids()).length);
    assert.deepEqual((await ids())[0], []);
  } finally {
    await s.close();
  }
});

test("the page says Downloaded until its setup has run, and Installed once the player chose a program, as in TV mode", async () => {
  for (const [launch, label] of [[{}, "Downloaded v0.9.0"], [{ launch: { executable: "Port.exe" } }, "Installed v0.9.0"]]) {
    const s = await open({ installs: { [PORT]: { ...KEPT("0.9.0").as, folder: "test-port", installedAt: 1, keptSetup: KEPT("0.9.0", true), ...launch } } });
    try {
      await page(s);
      await s.page.locator(".app-page").getByText(label, { exact: true }).first().waitFor({ timeout: 5000 });
    } finally {
      await s.close();
    }
  }
});
