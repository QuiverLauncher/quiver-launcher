/**
 * "Ask me before using a save folder": after an app closes the player confirms the folder its backups come from, and
 * nothing is sent until they do. The Rust side's answers (saves.rs, with its own tests of what waits) are stood in for
 * by a few lines that keep the same state: what's confirmed, what was answered "Not now", and what closed.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

const ID = "entry_test-port";
const SYNC = "/home/player/Dropbox/Quiver Saves";
const catalog = { from: "catalog", places: [{ template: "localData/HarborLights/saves", path: "/home/player/.local/share/HarborLights/saves", exists: true }] };
const moved = { from: "catalog", places: [{ template: "documents/HarborLights", path: "/home/player/Documents/HarborLights", exists: true }] };
const none = { from: "none", places: [] };

/** Rust's side of the setting, in the page. `window.__at` is where the app's saves are now. */
function savesInRust([ID, at]) {
  const { invoke } = window.__TAURI_INTERNALS__;
  const keep = (window.__kept = { confirmed: null, notNow: null, ask: false, made: false, put: false });
  window.__at = at;
  const on = () => Boolean(window.__files.settings?.askSaveFolder);
  const key = () => window.__at.places.map((p) => p.template).join();
  const waiting = () => on() && ["catalog", "found"].includes(window.__at.from) && keep.confirmed !== key();
  const asks = () => on() && (window.__at.from === "none" || waiting()) && keep.notNow !== key();
  const backup = () => ({ name: "2000.zip", at: 2000, size: 48_000, files: 3, version: "1.0.0", reason: "played", device: "pc", os: "linux", hash: "a".repeat(64), ...(waiting() ? { unconfirmed: true } : {}) });
  const info = () => ({ ...window.__at, backups: keep.made ? [backup()] : [], keep: 10, waiting: waiting(), ask: keep.ask && asks() });
  const answers = {
    saves_info: info,
    saves_played: () => ((keep.ask = asks()), window.__at.from !== "none" && !keep.made ? ((keep.made = true), backup()) : null),
    saves_to_ask: () => (keep.ask && asks() && !window.__running ? [ID] : []),
    saves_confirm: ({ shown }) => (shown.join() === key() && Object.assign(keep, { confirmed: key(), ask: false }), info()),
    saves_not_now: ({ shown }) => void Object.assign(keep, { notNow: shown.join(), ask: false }),
    saves_choose: ({ path }) => {
      if (path === "/home/player/.ssh") return Promise.reject("Quiver doesn't back up that folder: it holds keys or another program's own data.");
      window.__at = { from: "you", places: [{ template: "abs:chosen", path, exists: true }] };
      keep.ask = false;
      return info();
    },
    saves_backup: () => null,
    saves_folder_state: () => ({ hash: keep.made ? backup().hash : null, synced: null, os: "linux", there: true, readable: true, waiting: waiting(), copies: keep.put ? [backup()] : [] }),
    saves_folder_put: () => ((keep.put = true), backup()),
    pick_folder: () => window.__picked,
  };
  window.__TAURI_INTERNALS__.invoke = (cmd, args) => {
    if (!(cmd in answers)) return invoke(cmd, args);
    window.__calls.push({ cmd, args });
    return Promise.resolve().then(() => answers[cmd](args));
  };
}

async function open(at, settings = {}, more = {}) {
  const state = {
    settings: { syncFolder: SYNC, ...settings },
    library: [{ id: ID, slug: "test-port", addedAt: 1 }],
    installs: { [ID]: { version: "1.0.0", folder: "test-port", executables: [], lastPlayed: 1000, playTime: 60 } },
  };
  const s = await openApp({ state, ready: "article[data-slug]", ...more });
  await s.page.evaluate(savesInRust, [ID, at]);
  const calls = (cmd) => s.page.evaluate((cmd) => window.__calls.filter((c) => c.cmd === cmd).map((c) => c.args), cmd);
  return {
    ...s,
    calls,
    dialog: s.page.getByRole("dialog"),
    /** The app closes, and Quiver has looked at its saves. */
    async closes() {
      const before = (await calls("saves_played")).length;
      await s.emit("app-closed", { id: ID, seconds: 5 });
      await s.until(async () => (await calls("saves_played")).length > before);
    },
    /** No question comes: what would ask has had its answers. */
    async quiet() {
      await s.page.waitForTimeout(400);
      assert.equal(await s.page.getByRole("dialog").count(), 0);
    },
  };
}
after(stop);

test("with the setting off nothing is asked, and the backup goes to the sync folder as ever", async () => {
  const s = await open(catalog);
  try {
    await s.closes();
    await s.until(async () => (await s.calls("saves_folder_put")).length === 1);
    await s.quiet();
    assert.deepEqual(await s.calls("saves_to_ask"), []);
  } finally {
    await s.close();
  }
});

test("turned on in Settings, the folder is asked about after the app closes, and confirming it sends the backup once", async () => {
  const s = await open(catalog);
  try {
    await s.page.locator(".topbar button[aria-label='Settings']").click();
    await s.page.locator(".settings-search input").fill("save folder");
    await s.page.getByRole("checkbox", { name: /Ask me before using a save folder/ }).check();
    await s.until(() => s.page.evaluate(() => window.__files.settings.askSaveFolder === true));
    await s.closes();
    await s.dialog.getByText("Is this where Test Port saves?").waitFor();
    await s.dialog.getByText(catalog.places[0].path).waitFor();
    await s.dialog.getByText("From Quiver's catalog.").waitFor();
    assert.deepEqual(await s.calls("saves_folder_put"), [], "nothing is sent before the player says so");
    await s.dialog.getByRole("button", { name: "Use this folder" }).click();
    await s.until(async () => (await s.calls("saves_folder_put")).length === 1);
    assert.deepEqual((await s.calls("saves_confirm")).map((c) => c.shown), [[catalog.places[0].template]]);
    await s.closes();
    await s.quiet();
    assert.equal((await s.calls("saves_folder_put")).length, 1);
  } finally {
    await s.close();
  }
});

test("Not now sends nothing and isn't asked again, until the folder changes; the Saves tab confirms it", async () => {
  const s = await open(catalog, { askSaveFolder: true });
  try {
    await s.closes();
    await s.dialog.waitFor();
    await s.page.keyboard.press("Escape");
    await s.until(async () => (await s.calls("saves_not_now")).length === 1);
    await s.closes();
    await s.quiet();
    await s.page.evaluate((at) => void (window.__at = at), moved);
    await s.closes();
    await s.dialog.getByText(moved.places[0].path).waitFor();
    await s.dialog.getByRole("button", { name: "Not now" }).click();
    await s.dialog.waitFor({ state: "detached" });
    assert.deepEqual(await s.calls("saves_folder_put"), []);

    await s.page.locator("article[data-slug] .card-open").first().click();
    await s.page.getByRole("tab", { name: "Manage" }).click();
    await s.page.locator(".manage-accordion").getByRole("button", { name: "Saves" }).click();
    const panel = s.page.locator(".saves-panel");
    await panel.getByRole("note", { name: "Waiting for you to confirm" }).waitFor();
    await panel.getByText(/Folder not confirmed/).waitFor();
    await panel.getByRole("button", { name: "Use this folder" }).click();
    await panel.getByRole("note", { name: "Waiting for you to confirm" }).waitFor({ state: "detached" });
    await s.until(async () => (await s.calls("saves_folder_put")).length === 1);
    assert.equal(await panel.getByText(/Folder not confirmed/).count(), 0);
  } finally {
    await s.close();
  }
});

test("no folder found: the player chooses one, and one that's refused can be chosen again", async () => {
  const s = await open(none, { askSaveFolder: true });
  try {
    await s.closes();
    await s.dialog.getByText("Where does Test Port save?").waitFor();
    await s.page.evaluate(() => void (window.__picked = "/home/player/.ssh"));
    await s.dialog.getByRole("button", { name: "Choose folder" }).click();
    await s.dialog.getByRole("alert").getByText(/it holds keys/).waitFor();
    await s.page.evaluate(() => void (window.__picked = "/home/player/Harbor"));
    await s.dialog.getByRole("button", { name: "Choose folder" }).click();
    await s.dialog.waitFor({ state: "detached" });
    assert.deepEqual((await s.calls("saves_choose")).map((c) => c.path), ["/home/player/.ssh", "/home/player/Harbor"]);
    assert.deepEqual(await s.calls("saves_confirm"), []);
  } finally {
    await s.close();
  }
});

test("a window that isn't on screen asks nothing until the player opens it, and the question waits for a dialog in its way", async () => {
  const s = await open(catalog, { askSaveFolder: true });
  try {
    await s.page.evaluate(() => void (window.__visible = false));
    await s.emit("app-closed", { id: ID, seconds: 5, via: "shortcut_hidden" });
    // A Quiver a shortcut started still quits.
    await s.until(async () => (await s.calls("shortcut_done")).length === 1);
    await s.quiet();
    assert.deepEqual((await s.calls("shortcut_window")).filter((c) => c.show), []);
    await s.page.evaluate(() => {
      const other = document.body.appendChild(document.createElement("div"));
      other.id = "other";
      other.setAttribute("role", "dialog");
      window.__visible = true;
      window.dispatchEvent(new Event("focus"));
    });
    await s.page.waitForTimeout(1200);
    assert.equal(await s.page.locator(".save-folder-ask").count(), 0);
    await s.page.evaluate(() => document.getElementById("other").remove());
    await s.page.locator(".save-folder-ask").waitFor();
  } finally {
    await s.close();
  }
});

test("TV mode asks with the controller: down and up, A to use the folder, B for Not now", async () => {
  const s = await open(catalog, { askSaveFolder: true, tvMode: "on", tv: { style: "big" } }, { ready: ".tv-tab.selected" });
  const focused = () => s.page.locator(".tv-save-folder .focused").innerText();
  try {
    await s.closes();
    await s.dialog.getByText("Is this where Test Port saves?").waitFor();
    assert.equal((await focused()).trim(), "Use this folder");
    for (const name of ["Choose another folder…", "Not now"]) {
      await s.tap("DPadDown");
      await s.until(async () => (await focused()).trim() === name);
    }
    await s.tap("East");
    await s.until(async () => (await s.calls("saves_not_now")).length === 1);
    assert.deepEqual(await s.calls("saves_folder_put"), []);
    await s.page.evaluate((at) => void (window.__at = at), moved);
    await s.closes();
    await s.dialog.getByText(moved.places[0].path).waitFor();
    await s.tap("South");
    await s.until(async () => (await s.calls("saves_folder_put")).length === 1);
    // It closes once the copy is in the folder.
    await s.dialog.waitFor({ state: "detached" });
  } finally {
    await s.close();
  }
});

// Confirmed, but it looks like more than saves, and another computer has a newer copy: saying these are the saves
// sends nothing over it. With no other copy it does.
for (const [mode, tv] of [["the Saves tab", false], ["TV mode's Saves drawer", true]])
  test(`"These are my saves" in ${mode} never sends over another computer's newer copy`, async () => {
    const [HERE, THERE] = ["a".repeat(64), "b".repeat(64)];
    for (const copies of [[THERE], []]) {
      const s = await openApp({
        state: {
          settings: { askSaveFolder: true, setupDone: true, ...(tv ? { tvMode: "on", tv: { style: "big" } } : {}) },
          library: [{ id: ID, slug: "test-port", addedAt: 1 }],
          installs: { [ID]: { version: "1.0.0", folder: "test-port", executables: [], lastPlayed: 1000, playTime: 60 } },
        },
        ready: tv ? ".tv-tab.selected" : "article[data-slug]",
        prepare: (api) => api.cloudSaves.rows.push(...copies.map((hash) => ({ id: "theirs", user: "player", entryId: ID, status: "stored", size: 4, hash, os: "linux", device: "laptop", files: 1, reason: "played", madeAt: 3000, createdAt: 3000 }))),
        async beforeLoad(page, api) {
          const r = await fetch(`${api.account}/signin`, { method: "POST", body: JSON.stringify({ username: "player", password: "pw", create: true }) });
          const { token } = await r.json();
          await page.exposeFunction("__put", (url) => fetch(url, { method: "PUT", body: "save" }).then(() => null));
          await page.addInitScript(
            ([places, hash, token]) => {
              window.__files.secrets = { testToken: token };
              const { invoke } = window.__TAURI_INTERNALS__;
              const backup = { name: "1.zip", at: 2000, size: 4, files: 1, reason: "played", device: "pc", os: "linux", hash };
              let fine = false;
              const answers = {
                saves_info: () => ({ ...places, keep: 10, backups: [backup], ...(fine ? {} : { paused: true, look: { reasons: ["many"], bytes: 4, files: 900, kinds: [] } }) }),
                saves_cloud: () => ({ off: false, hash, synced: null, os: "linux", ...(fine ? {} : { hold: true }) }),
                saves_fine: () => void (fine = true),
                saves_upload: ({ url }) => window.__put(url),
                saves_synced: () => {},
              };
              window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
                if (!(cmd in answers)) return invoke(cmd, args);
                window.__calls.push({ cmd, args });
                return answers[cmd](args);
              };
            },
            [catalog, HERE, token],
          );
        },
      });
      const { page } = s;
      try {
        if (tv) {
          await page.locator(".tv-tile.focused").waitFor();
          await s.tap("North");
          await page.locator(".tv-details-button").filter({ hasText: /^Saves$/ }).click();
          await page.locator(".tv-saves").getByText("These are my saves").waitFor();
          // The account's copies are in: the drawer knows cloud saves are on.
          await page.locator(".tv-saves").getByText("Cloud saves for this game").waitFor();
          await page.locator(".tv-saves").getByText("These are my saves").click();
        } else {
          await page.locator("article[data-slug] .card-open").first().click();
          await page.getByRole("tab", { name: "Manage" }).click();
          await page.locator(".manage-accordion").getByRole("button", { name: "Saves" }).click();
          const panel = page.locator(".saves-panel");
          await panel.getByRole("tab", { name: /^Cloud/ }).filter({ hasText: String(copies.length) }).waitFor();
          await panel.getByRole("button", { name: "These are my saves" }).click();
        }
        await page.getByText("These are my saves", { exact: true }).waitFor({ state: "detached" });
        const stored = () => s.api.cloudSaves.rows.map((r) => r.hash);
        if (!copies.length) await s.until(async () => stored().includes(HERE));
        else await page.waitForTimeout(500);
        assert.deepEqual(stored(), copies.length ? [THERE] : [HERE]);
      } finally {
        await s.close();
      }
    }
  });
