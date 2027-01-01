/**
 * Moving an installed app whose listing left the catalog to the one that replaced it, from its page: the offer and its
 * question, what the saved files say after it, shortcuts made before it, and the player's cloud saves around it. The
 * backups themselves are saves_move.rs's.
 */
import { after, afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

const OLD = "entry_gone";
const NEW = "entry_test-port";
const replacement = { id: NEW, slug: "test-port", name: "Test Port" };
const entry = {
  id: OLD, slug: "gone-port", name: "Gone Port", projectName: "Gone Port", description: "No longer listed.", games: [], tags: ["port"],
  launcher: { folderName: "gone-port", filesToAdd: [], preferredExecutables: { linux: ["gone"] } }, projectType: "port", supportedOS: ["linux", "windows"],
  recommended: 0, reviewCount: 0, reportIssues: 0, reportBroken: 0, addedAt: 1,
};
const install = { version: "9.0.0", releasedAt: Date.now(), folder: "gone-port", executables: [], playTime: 7200, lastPlayed: 1000, launch: { command: "%command% -windowed" } };
const state = {
  library: [{ id: OLD, slug: "gone-port", addedAt: 1, overrides: { tags: ["Favourite"] } }],
  catalog: { [OLD]: entry },
  installs: { [OLD]: install },
  collections: [{ key: "c1", name: "Weekend", tags: [], consoles: [], apps: [OLD] }],
};
const [HERE, THERE] = ["a".repeat(64), "b".repeat(64)];

/** What the saves commands answer in the page: one set of saves, `HERE`, that never matched any copy, and its backup. */
function standInForSaves([HERE, token]) {
  if (token) window.__files.secrets = { testToken: token };
  const { invoke } = window.__TAURI_INTERNALS__;
  const synced = (window.__synced = {});
  const backup = { name: "1.zip", at: 2000, size: 4, files: 1, version: "9.0.0", reason: "played", device: "pc", os: "linux", hash: HERE };
  const answers = {
    saves_cloud: ({ of }) => ({ off: false, hash: window.__hash ?? HERE, synced: synced[of.id] ?? null, os: "linux" }),
    saves_info: () => ({ places: [], from: "found", backups: [backup] }),
    saves_synced: ({ of, hash }) => void (synced[of.id] = hash),
    saves_upload: ({ url }) => window.__put(url),
    saves_move: () => {
      if (window.__refuse) throw window.__refuse;
    },
    saves_move_finish: () => {},
    // What can't be taken away is never in the way of a move, nor of finishing one.
    saves_move_undo: () => {
      throw "in use";
    },
    saves_folder_state: () => ({ hash: HERE, synced: null, os: "linux", there: false, readable: false, copies: [] }),
  };
  window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
    if (cmd === "write_state" && args.name === window.__unwritable) throw "disk full";
    if (!answers[cmd]) return invoke(cmd, args);
    window.__calls.push({ cmd, args });
    return answers[cmd](args);
  };
}

async function open({ signedIn = false, prepare, config, settings, ...more } = {}) {
  const s = await openApp({
    state: { ...state, ...more, settings: { ...settings } },
    config,
    prepare(api) {
      api.setRemoved("gone-port", { id: OLD, reason: "It has a new listing.", replacement });
      prepare?.(api);
    },
    async beforeLoad(page, api) {
      let token;
      if (signedIn) {
        const r = await fetch(`${api.account}/signin`, { method: "POST", body: JSON.stringify({ username: "player", password: "pw", create: true }) });
        ({ token } = await r.json());
      }
      // The bucket's answers are for the Rust side, not a page.
      await page.exposeFunction("__put", (url) => fetch(url, { method: "PUT", body: "save" }).then(() => null));
      await page.addInitScript(standInForSaves, [HERE, token]);
    },
  });
  opened.push(s);
  const { page } = s;
  return {
    ...s,
    notice: page.locator(".removed-catalog-notice"),
    dialog: page.locator('[role="dialog"]').filter({ has: page.locator(".move-listing") }),
    files: () => page.evaluate(() => structuredClone({ installs: window.__files.installs, library: window.__files.library, collections: window.__files.collections, movedApps: window.__files.settings.movedApps })),
    calls: (cmd) => page.evaluate((cmd) => window.__calls.filter((c) => c.cmd === cmd).map((c) => c.args), cmd),
    async ask() {
      await page.locator('article[data-slug="gone-port"] .card-open').click();
      await page.getByRole("button", { name: "Move to Test Port" }).click();
    },
    move: (name = "Move") => page.locator(".move-listing").getByRole("button", { name, exact: true }).click(),
  };
}
const copyOf = (entryId, hash) => ({ id: `row_${entryId}`, user: "player", entryId, status: "stored", size: 4, hash, os: "linux", device: "laptop", files: 1, reason: "played", madeAt: 3000, createdAt: 3000 });

const opened = [];
afterEach(async () => {
  for (const s of opened.splice(0)) await s.close();
});
after(stop);

test("moves the game to its new listing once the player says so, and its old shortcut still starts it", async () => {
  const s = await open();
  const { page } = s;
  const before = await s.files();
  await s.ask();
  await s.dialog.getByRole("button", { name: "Cancel" }).click();
  await s.dialog.waitFor({ state: "detached" });
  assert.deepEqual(await s.files(), before, "cancel changes nothing");
  assert.deepEqual(await s.calls("saves_move"), []);

  await page.getByRole("button", { name: "Move to Test Port" }).click();
  await s.move();
  await page.getByText("Moved to Test Port. Your saves and settings came along.").waitFor();
  await page.getByRole("heading", { name: "Test Port" }).first().waitFor();
  await s.until(async () => !(await s.files()).installs[NEW]?.unfinishedMove);
  const files = await s.files();
  assert.deepEqual(files.movedApps, { [OLD]: NEW });
  assert.deepEqual(Object.keys(files.installs), [NEW]);
  const { movedFrom, launch, playTime, folder, version } = files.installs[NEW];
  assert.deepEqual({ movedFrom, launch, playTime, folder, version }, { movedFrom: { asIs: true }, launch: install.launch, playTime: 7200, folder: "gone-port", version: "0.0.0" });
  assert.deepEqual(files.library.filter((i) => !i.removed).map((i) => [i.id, i.overrides?.tags]), [[NEW, ["Favourite"]]]);
  assert.deepEqual(files.collections[0].apps, [NEW]);
  const [{ of, to }] = await s.calls("saves_move");
  assert.deepEqual([of.id, of.folder, to.id, to.folder], [OLD, "gone-port", NEW, "gone-port"]);
  assert.deepEqual(await s.calls("saves_move_finish"), [{ id: OLD, to: NEW, aside: true }]);
  // The new listing's release is an update, whatever number the old one had.
  await page.getByRole("button", { name: /^Update/ }).first().waitFor();

  await s.emit("shortcut-play", { request: 1, app: OLD, hidden: false });
  await s.until(async () => (await s.calls("shortcut_start")).length === 1);
  const [started] = await s.calls("shortcut_start");
  assert.deepEqual([started.id, started.folder], [NEW, "gone-port"]);
  assert.equal(started.preferred?.[0] ?? started.executables?.[0], "gone", "its programs are still the old listing's");

  // Its first update is held back when its saves can't be backed up.
  await page.evaluate(() => {
    const { invoke } = window.__TAURI_INTERNALS__;
    window.__TAURI_INTERNALS__.invoke = (cmd, args) => (cmd === "saves_backup" ? Promise.reject("too big") : invoke(cmd, args));
  });
  await page.getByRole("button", { name: /^Update/ }).first().click();
  await page.getByText(/couldn't back up this app's saves/).first().waitFor();
  assert.deepEqual(await s.calls("install"), []);
  assert.deepEqual(s.errors, []);
});

test("a move that fails says why, leaves the old app to play, and works when tried again", async () => {
  const s = await open({ library: [...state.library, { id: NEW, slug: "test-port", addedAt: 2 }] });
  const { page } = s;
  // Its new listing is being downloaded: the move waits for it to end.
  await page.locator('article[data-slug="test-port"] .card-open').click();
  await page.getByRole("button", { name: "Install", exact: true }).first().click();
  await s.until(async () => (await s.calls("install")).length === 1);
  await page.keyboard.press("Escape");
  const before = await s.files();
  await s.ask();
  await s.move();
  await s.dialog.getByText("Wait for its download to finish, then try again.").waitFor();
  await page.evaluate((id) => window.__installs.get(id).reject("cancelled"), NEW);
  await page.evaluate(() => void (window.__refuse = "Close the app first."));
  await s.move("Try again");
  await s.dialog.getByText("Close the app first.").waitFor();
  assert.deepEqual(await s.files(), before);
  await page.evaluate(() => void (window.__refuse = null));
  // The listing named is another app's by now.
  await page.route("**/apps/test-port", async (route) => {
    const r = await route.fetch();
    const body = await r.json();
    await route.fulfill({ response: r, body: JSON.stringify(body).replaceAll(NEW, "entry_other") });
  });
  await s.move("Try again");
  await s.dialog.getByText(/isn't available right now/).waitFor();
  assert.deepEqual(await s.files(), before);
  await page.unrouteAll();
  // It was in the library already: one card, with the game's install.
  await s.move("Try again");
  await s.until(async () => (await s.files()).movedApps?.[OLD] === NEW);
  const files = await s.files();
  assert.deepEqual(files.library.filter((i) => !i.removed).map((i) => i.id), [NEW]);
  assert.deepEqual(Object.keys(files.installs), [NEW]);
  assert.deepEqual(s.errors, []);
});

test("with both installed, or nothing installed, there's only the new listing to look at", async () => {
  for (const [installs, said] of [
    [{ [OLD]: install, [NEW]: { ...install, folder: "test-port" } }, /You have both installed/],
    [{}, /has taken its place/],
  ]) {
    const s = await open({ installs });
    await s.page.locator('article[data-slug="gone-port"] .card-open').click();
    await s.notice.getByText(said).waitFor();
    assert.equal(await s.notice.getByRole("button", { name: "Move to Test Port" }).count(), 0);
    await s.notice.getByRole("button", { name: "View Test Port" }).click();
    await s.page.getByRole("heading", { name: "Test Port" }).first().waitFor();
    assert.deepEqual((await s.files()).installs, installs);
  }
});

test("a move that couldn't all be written is finished at the next start, and the old shortcut works meanwhile", async () => {
  const s = await open();
  await s.page.evaluate(() => void (window.__unwritable = "collections"));
  await s.ask();
  await s.move();
  await s.page.getByText("Moved to Test Port, but Quiver couldn't finish all of it.").waitFor();
  const left = await s.files();
  assert.deepEqual(left.installs[NEW].unfinishedMove, { from: OLD, slug: "test-port" });
  assert.deepEqual(left.collections[0].apps, [OLD]);
  await s.emit("shortcut-play", { request: 1, app: OLD, hidden: false });
  await s.until(async () => (await s.calls("shortcut_start")).length === 1);
  assert.equal((await s.calls("shortcut_start"))[0].id, NEW);

  const { movedApps, ...kept } = left;
  const next = await open({ ...kept, settings: { movedApps } });
  await next.until(async () => !(await next.files()).installs[NEW].unfinishedMove);
  const done = await next.files();
  assert.deepEqual([done.collections[0].apps, done.movedApps], [[NEW], { [OLD]: NEW }]);
  assert.deepEqual(await next.calls("saves_move_undo"), [{ but: [NEW] }], "its copies aren't leftovers");
  assert.deepEqual(await next.calls("saves_move_finish"), [{ id: OLD, to: NEW, aside: true }]);
  assert.deepEqual(next.errors, []);
});

test("the newest cloud saves are checked before the move, and kept for the new listing after it", async () => {
  // Another computer's copy under the old listing, which takes no more: both changed.
  // And a sync folder on a drive that isn't plugged in.
  const s = await open({ signedIn: true, settings: { syncFolder: "/media/usb/Quiver Saves" }, prepare: (api) => (api.cloudSaves.rows.push(copyOf(OLD, THERE)), api.cloudSaves.off.add(OLD)) });
  const { page, api } = s;
  const question = page.getByRole("dialog", { name: "Which saves of Gone Port?" });
  // The account can't be reached: said, and nothing is moved unless the player goes on.
  await page.route("**/cloud-saves/mine", (route) => route.abort());
  await s.ask();
  await s.move();
  await s.dialog.getByText(/couldn't check your cloud saves/).waitFor();
  await s.dialog.getByText(/couldn't check the saves in your sync folder/).waitFor();
  await s.dialog.getByRole("button", { name: "Move anyway" }).waitFor();
  assert.deepEqual(Object.keys((await s.files()).installs), [OLD]);
  await page.unrouteAll();
  await s.move("Move anyway");
  await question.getByRole("button", { name: "Not now" }).click();
  await question.waitFor({ state: "detached" });
  assert.deepEqual(Object.keys((await s.files()).installs), [OLD], "closing the question moves nothing");
  await s.move("Move anyway");
  await question.getByRole("button", { name: /Keep the saves on this computer/ }).click();
  await s.until(async () => api.cloudSaves.rows.some((r) => r.entryId === NEW && r.status === "stored"));
  const rows = api.cloudSaves.rows.map((r) => [r.entryId, r.hash]);
  assert.deepEqual(rows, [[OLD, THERE], [NEW, HERE]], "the old copy stays, and the new listing has the newest");
  assert.deepEqual(s.errors, []);
});

test("a second computer's move meets the copies the first sent, and one that can't be sent is said", async () => {
  const second = await open({ signedIn: true, prepare: (api) => (api.cloudSaves.rows.push(copyOf(NEW, THERE)), api.cloudSaves.off.add(OLD)) });
  await second.ask();
  await second.move();
  const question = second.page.getByRole("dialog", { name: "Which saves of Test Port?" });
  await question.getByRole("button", { name: "Not now" }).click();
  await second.until(async () => (await second.files()).movedApps?.[OLD] === NEW);
  // Nothing of this computer's went over the other's unasked, and Play asks again.
  assert.deepEqual(second.api.cloudSaves.rows.map((r) => r.hash), [THERE]);
  await question.waitFor({ state: "detached" });
  await second.page.getByRole("button", { name: "Play", exact: true }).first().click();
  await question.waitFor();

  const paused = await open({ signedIn: true, prepare: (api) => void (api.cloudSaves.why = "paused") });
  await paused.ask();
  await paused.move();
  await paused.page.getByText("Your saves are safe on this computer, but they aren't in your cloud saves yet.").waitFor();
  assert.deepEqual(Object.keys((await paused.files()).installs), [NEW]);
});

test("a moved game, and a shortcut from before, start in TV mode", async () => {
  const moved = { ...install, version: "0.0.0", releasedAt: undefined, executables: ["gone"], movedFrom: { asIs: true }, unfinishedMove: { from: OLD, slug: "test-port" } };
  // The launcher closed right after the move was written: the rest of it is done as it starts.
  const s = await open({ installs: { [NEW]: moved }, settings: { tv: { style: "big" } }, config: { gameMode: true }, ready: ".tv-tab.selected" });
  await s.until(async () => !(await s.files()).installs[NEW].unfinishedMove);
  const done = await s.files();
  assert.deepEqual([done.library.filter((i) => !i.removed).map((i) => i.id), done.collections[0].apps, done.movedApps], [[NEW], [NEW], { [OLD]: NEW }]);
  await s.emit("shortcut-play", { request: 1, app: OLD, hidden: false });
  await s.until(async () => (await s.calls("shortcut_start")).length === 1);
  assert.equal((await s.calls("shortcut_start"))[0].id, NEW);
  // And from TV mode's own shelf, where it's the one card.
  assert.equal(await s.page.getByText("Gone Port").count(), 0);
  await s.tap("South");
  // The new listing's update is offered first, and can wait.
  await s.page.getByText("Play without updating").first().waitFor();
  // Which version it is isn't known, so only the new one is named.
  assert.match(await s.page.locator(".tv-dialog-delta").innerText(), /^v[\d.]+$/);
  assert.equal(await s.page.getByText("v0.0.0").count(), 0);
  await s.tap("North");
  await s.until(async () => (await s.calls("launch")).length === 1);
  assert.equal((await s.calls("launch"))[0].id, NEW);
  assert.deepEqual(s.errors, []);
});
