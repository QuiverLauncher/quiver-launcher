/**
 * A port's optional files (a soundtrack it can use but doesn't need) in Easy setup (own-copy-setup.tsx): "Set up and
 * play" offers each after the files the game needs, marked optional. Skipped, the game starts and nothing waits for
 * it; chosen, it's saved and passed to the port as one chosen from its chip. They never hold Play up by themselves.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";
import { installed } from "./controller.js";

after(stop);

const app = "entry_test-port";
// What the port's own setup file asks for (port_inputs.rs), and the catalog's entries linked to it.
const input = (id, label, more = {}) => ({ id, label, help: null, folder: false, orFolder: false, asGiven: false, optional: false, extensions: ["adf"], ...more });
const DISC = input("disc1", "Disc 1");
const SOUNDTRACK = input("soundtrack", "High quality soundtrack, MP3", { optional: true, extensions: ["mp3"] });
const linked = ({ id, label, optional, extensions }) => ({ id, label, portInput: id, extensions, accepted: [], ...(optional ? { required: false } : {}) });

/** Test Port's page, its setup file asking for `missing`, with `catalog` as the catalog's setup files. */
async function open(missing, catalog = []) {
  const own = await openApp({
    state: { ...installed, portSetup: ["test-port"], portMissing: { "test-port": missing } },
    prepare: (api) => api.setEntry("test-port", { launcher: { folderName: "test-port", setupFiles: catalog } }),
  });
  const { page } = own;
  await page.evaluate(() => {
    const { invoke } = window.__TAURI_INTERNALS__;
    window.launches = [];
    window.__TAURI_INTERNALS__.invoke = (cmd, args) => {
      if (cmd === "launch") return window.launches.push(args), Promise.resolve();
      if (cmd === "pick_copy") return Promise.resolve(`/home/player/games/${args.file.portInput}.${args.file.extensions[0]}`);
      if (cmd === "unpack_copy" || cmd === "place_copy") return Promise.resolve(null);
      if (cmd === "check_copy") return Promise.resolve({ ok: true, verified: false, size: 8 });
      return invoke(cmd, args);
    };
  });
  await page.locator('article[data-slug="test-port"]').first().hover();
  await page.locator('article[data-slug="test-port"] .card-open').first().click();
  await page.locator(".own-copy-chip").first().waitFor();
  return {
    own,
    page,
    dialog: page.getByRole("dialog", { name: "Set up your copy for Test Port" }),
    chip: (text) => page.locator(".own-copy-chip", { hasText: text }),
    launched: (count) => own.until(async () => (await page.evaluate(() => window.launches.length)) === count),
    /** What the last launch gave the port, by its own names for the files. */
    passed: () => page.evaluate(() => window.launches.at(-1).launch.copies.map((c) => [c.portInput, c.path])),
    saved: () => page.evaluate((app) => Object.keys(window.__files.installs[app].copies ?? {}), app),
  };
}

test("an optional file is offered after the needed one, and skipping it starts the game with nothing left to fix", async () => {
  const { own, page, dialog, chip, launched, passed, saved } = await open([DISC, SOUNDTRACK], [linked(DISC), linked(SOUNDTRACK)]);
  try {
    await page.getByRole("button", { name: "Set up and play" }).first().click();
    await dialog.getByRole("heading", { name: "Your copy: Disc 1" }).waitFor();
    await dialog.getByText("1 of 2").waitFor();
    // The game needs this one: no Skip.
    assert.equal(await dialog.getByRole("button", { name: "Skip", exact: true }).count(), 0);
    await dialog.getByRole("button", { name: "Choose a file…" }).click();
    await dialog.getByRole("heading", { name: "High quality soundtrack, MP3 Optional" }).waitFor();
    await dialog.getByText("Test Port plays without this. You can add it later from the app's page.").waitFor();
    await dialog.getByText("2 of 2").waitFor();
    assert.equal(await page.evaluate(() => window.launches.length), 0);
    await dialog.getByRole("button", { name: "Skip", exact: true }).click();
    await launched(1);
    await dialog.waitFor({ state: "detached" });
    assert.deepEqual(await passed(), [["disc1", "/home/player/games/disc1.adf"]]);
    assert.deepEqual(await saved(), ["disc1"]);
    // Still there to add, and nothing waits for it: Play starts the game at once.
    assert.match(await chip("High quality soundtrack").or(chip("game file")).innerText(), /Optional/);
    assert.equal(await page.locator(".own-copy-chip.needed").count(), 0);
    assert.equal(await page.getByRole("alert").count(), 0);
    await page.getByRole("button", { name: "Play", exact: true }).first().click();
    await launched(2);
    assert.equal(await dialog.count(), 0);
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("an optional file chosen in Easy setup is saved, shown with the copies and passed to the port", async () => {
  // Only the port's own setup file lists them here, not the catalog.
  const { own, page, dialog, chip, launched, passed, saved } = await open([DISC, SOUNDTRACK]);
  try {
    await page.getByRole("button", { name: "Set up and play" }).first().click();
    await dialog.getByRole("button", { name: "Choose a file…" }).click();
    await dialog.getByRole("heading", { name: "High quality soundtrack, MP3 Optional" }).waitFor();
    await dialog.getByRole("button", { name: "Choose a file…" }).click();
    await launched(1);
    await dialog.waitFor({ state: "detached" });
    assert.deepEqual(await passed(), [
      ["disc1", "/home/player/games/disc1.adf"],
      ["soundtrack", "/home/player/games/soundtrack.mp3"],
    ]);
    assert.deepEqual(await saved(), ["port-disc1", "port-soundtrack"]);
    assert.match(await chip("game file").innerText(), /Ready/);
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("a port with only optional files starts at once, and offers them from its page", async () => {
  const { own, page, dialog, chip, launched, saved } = await open([SOUNDTRACK]);
  try {
    assert.match(await chip("game file").innerText(), /Optional/);
    await page.getByRole("button", { name: "Play", exact: true }).first().click();
    await launched(1);
    assert.equal(await dialog.count(), 0);
    await chip("game file").click();
    await dialog.getByRole("button", { name: "Choose a file…" }).click();
    await dialog.getByRole("heading", { name: "Ready to play" }).waitFor();
    assert.deepEqual(await saved(), ["port-soundtrack"]);
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("set up from a chip, skipping the last optional file leaves the game ready to play", async () => {
  const { own, page, dialog, chip, saved } = await open([DISC, SOUNDTRACK]);
  try {
    await chip("Disc 1").click();
    await dialog.getByRole("button", { name: "Choose a file…" }).click();
    await dialog.getByRole("heading", { name: "High quality soundtrack, MP3 Optional" }).waitFor();
    await dialog.getByRole("button", { name: "Skip", exact: true }).click();
    await dialog.getByRole("heading", { name: "Ready to play" }).waitFor();
    await dialog.getByRole("button", { name: "Close" }).click();
    assert.deepEqual(await saved(), ["port-disc1"]);
    assert.equal(await page.evaluate(() => window.launches.length), 0);
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("an optional file the port's setup step refuses can be skipped, and the game starts without it", async () => {
  const { own, page, dialog, launched, passed, saved } = await open([DISC, SOUNDTRACK, input("disc2", "Disc 2", { optional: true })]);
  try {
    await page.evaluate((soundtrack) => {
      const { invoke } = window.__TAURI_INTERNALS__;
      const has = (args) => args.launch.copies.some((c) => c.portInput === "soundtrack");
      window.__TAURI_INTERNALS__.invoke = (cmd, args) => {
        if (cmd === "port_prepare_needed") return Promise.resolve({ label: null });
        if (cmd === "port_prepare" && has(args))
          return Promise.reject({ code: 1, lines: [], stuck: false, stopped: false, hint: null, problem: null, wrong: { id: "soundtrack", reason: "That isn't the song.", input: soundtrack } });
        if (cmd === "port_prepare") return Promise.resolve();
        return invoke(cmd, args);
      };
    }, SOUNDTRACK);
    const choose = dialog.getByRole("button", { name: "Choose a file…" });
    const skip = dialog.getByRole("button", { name: "Skip", exact: true });
    await page.getByRole("button", { name: "Set up and play" }).first().click();
    await choose.click();
    await dialog.getByText("2 of 3").waitFor();
    await choose.click();
    await dialog.getByText("3 of 3").waitFor();
    await skip.click();
    // Only the refused one is asked about, not the other optional file skipped a moment ago.
    await dialog.getByText("Setup couldn't use the one you chose. That isn't the song.").waitFor();
    assert.equal(await dialog.getByText(/\d of \d/).count(), 0);
    await skip.click();
    await launched(1);
    await dialog.waitFor({ state: "detached" });
    assert.deepEqual(await passed(), [["disc1", "/home/player/games/disc1.adf"]]);
    assert.deepEqual(await saved(), ["port-disc1"]);
    assert.equal(await page.locator(".own-copy-chip.needed").count(), 0);
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});
