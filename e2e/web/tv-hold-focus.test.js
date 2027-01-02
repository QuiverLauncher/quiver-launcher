/**
 * TV mode: a hold that confirms something (cancelling a download, uninstalling, a save backup, a mod) ends when its
 * window goes behind another or off the screen, where the button's release can go elsewhere. Held again back in front,
 * it confirms. The page's clock stands still but for what each test moves it on, so nothing depends on the machine.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";
import { installed } from "./controller.js";

after(stop);

/** Longer than any hold (TvDrawer.tsx's HOLD_MS, tileActions.ts's CANCEL_HOLD_MS), and less than either. */
const PAST = 3000;
const PART = 400;

/** An installed game with a backup of its saves and a mod, or (`waiting`) one in the library to download. */
async function tv({ os, waiting }) {
  const s = await openApp({
    state: { ...installed, ...(waiting ? { installs: {} } : {}), settings: { tvMode: "on", tv: { style: "big" } } },
    config: { os, arch: "x64" },
    ready: ".tv-tab.selected",
    now: Date.now(),
  });
  await s.page.evaluate(() => {
    const { invoke } = window.__TAURI_INTERNALS__;
    const backup = { name: "1.zip", at: 2000, size: 4, files: 1, reason: "played", device: "pc", os: "windows", hash: "a".repeat(64) };
    const answers = {
      saves_info: { from: "catalog", places: [{ template: "x", path: "/saves", exists: true }], keep: 10, backups: [backup] },
      saves_restore_plan: [],
      installed_mods: [{ key: "thunderstore:a-Mod", name: "Mod", version: "1.0.0", files: [], file: "mod.zip" }],
    };
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      const answer = await invoke(cmd, args);
      return answers[cmd] ?? answer;
    };
  });
  return s;
}

const hint = (s, text) => s.page.locator(".tv-hints-right .tv-hint", { hasText: text });
async function details(s) {
  await s.page.locator(".tv-tile.focused").waitFor();
  await s.tap("North");
  await s.page.locator(".tv-details").waitFor();
}
/** The drawer `button` opens from Details, with `row` focused. */
const drawer = (button, row) => async (s) => {
  await details(s);
  await s.page.locator(".tv-details-button", { hasText: button }).click();
  await s.page.locator(`.tv-drawer-row[data-row-id="${row}"]`).hover();
  await s.page.locator(`.tv-drawer-row.focused[data-row-id="${row}"]`).waitFor();
};

const A = { key: "Enter", pad: "South" };
const X = { key: "g", pad: "West" };
/** What's held, how to get to it, and what the launcher is asked to do once it confirms. */
const HOLDS = {
  "cancelling a download": {
    ...X,
    waiting: true,
    label: "Cancel",
    did: "cancel_install",
    async open(s) {
      await s.tap("RightTrigger");
      await hint(s, "Install").waitFor();
      await s.tap("South");
    },
  },
  "uninstalling a game": { ...A, label: "Uninstall", did: "uninstall", open: drawer("Options", "uninstall") },
  "restoring a save backup": { ...A, label: "Restore backup", did: "saves_restore", open: drawer("Saves", "local:1.zip") },
  "deleting a save backup": { ...X, label: "Delete", did: "saves_remove", open: drawer("Saves", "local:1.zip") },
  "removing a mod": {
    ...X,
    label: "Remove",
    did: "uninstall_mod",
    async open(s) {
      await details(s);
      await s.page.locator(".tv-details-button", { hasText: "Mods" }).click();
      await s.page.locator(".tv-mods").waitFor();
      await s.tap("RightTrigger");
    },
  },
};

const INPUTS = {
  "a key": { down: (s, hold) => s.page.keyboard.down(hold.key), up: (s, hold) => s.page.keyboard.up(hold.key) },
  "a controller's button": { down: (s, hold) => s.pad(hold.pad, true), up: (s, hold) => s.pad(hold.pad, false) },
  "the mouse": {
    async down(s, hold) {
      await hint(s, hold.label).hover();
      await s.page.mouse.down();
    },
    up: (s) => s.page.mouse.up(),
  },
};

/** What the system tells the page as its window goes behind another and comes back: on Linux the page's own focus says (TvMode.tsx). */
const front = (s, os, on) =>
  os === "linux" ? s.page.evaluate((on) => void window.dispatchEvent(new FocusEvent(on ? "focus" : "blur")), on) : s.emit(on ? "tauri://focus" : "tauri://blur", null);
/** Off the screen, or back, with nothing said of the focus. */
const shown = (s, _os, on) =>
  s.page.evaluate((on) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => !on });
    document.dispatchEvent(new Event("visibilitychange"));
  }, on);

for (const [what, { input = "a key", os = "windows", leave = front, how = "goes behind another" }] of [
  ...Object.keys(HOLDS).map((what) => [what, {}]),
  ["uninstalling a game", { input: "a controller's button" }],
  ["uninstalling a game", { input: "the mouse" }],
  ["uninstalling a game", { os: "linux" }],
  ["uninstalling a game", { leave: shown, how: "is hidden" }],
])
  test(`${what} with ${input} held on ${os} ends when the window ${how}, and can be held again after`, async () => {
    const hold = HOLDS[what];
    const { down, up } = INPUTS[input];
    const s = await tv({ os, waiting: hold.waiting });
    try {
      const { page } = s;
      const did = () => page.evaluate((cmd) => window.__calls.filter((c) => c.cmd === cmd).length, hold.did);
      const filling = page.locator(".tv-hints .tv-glyph.holding");
      await hold.open(s);
      await hint(s, hold.label).waitFor();
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));

      await down(s, hold);
      await page.clock.runFor(PART);
      await filling.waitFor();
      await leave(s, os, false);
      // gamepad.rs lets go of a controller's buttons just after, when TV mode no longer listens.
      if (input === "a controller's button") await up(s, hold);
      await page.clock.runFor(PAST);
      assert.equal(await did(), 0, "nothing is confirmed with the window away");
      await filling.waitFor({ state: "detached" });

      // Back in front, a key still down only repeats: that's no new press.
      await leave(s, os, true);
      if (input === "a key") await down(s, hold);
      await page.clock.runFor(PAST);
      assert.equal(await did(), 0, "nor by coming back");

      if (input !== "a controller's button") await up(s, hold);
      await down(s, hold);
      await page.clock.runFor(PAST);
      await s.until(async () => (await did()) === 1);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  });
