/**
 * A player's own name for an app in their library: from its card's menu (Manage, Rename…) and from its name on its
 * page, without a visit to its Manage tab; and the menu's way straight to that tab (All options…).
 */
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

const state = {
  settings: {},
  library: [{ id: "entry_test-port", slug: "test-port", addedAt: 1 }],
  installs: { "entry_test-port": { version: "1.0.0", folder: "test-port", executables: [] } },
};
let s, page;

before(async () => {
  s = await openApp({ state });
  ({ page } = s);
});

beforeEach(async () => {
  await page.reload();
  await page.locator("article[data-slug]").first().waitFor();
  s.errors.length = 0;
});

after(async () => {
  await s?.close();
  await stop();
});

const card = () => page.locator("article[data-slug='test-port']");
/** The card's menu, opened with a right-click, at `text` under Manage. */
const manage = async (text) => {
  await card().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Manage", exact: true }).click();
  await page.getByRole("menu", { name: "Manage" }).getByRole("menuitem", { name: text, exact: true }).click();
};
const dialog = (name) => page.getByRole("dialog", { name });

test("Rename, on the app's Releases & Folders tab, gives the app the player's name and restores the catalog's name", async () => {
  await manage("More options in app page…");
  await page.locator(".app-page .app-title").waitFor();
  await page.locator(".app-page .app-title").getByRole("button", { name: "Rename Test Port" }).click();
  const field = dialog("Rename Test Port").getByRole("textbox", { name: "Name" });
  // Its name now fills the field: just after the dialog shows (RenamePrompt's effect), so read once it has.
  await s.until(async () => (await field.inputValue()) === "Test Port");
  await field.fill("  My favourite port ");
  await dialog("Rename Test Port").getByRole("button", { name: "Save" }).click();
  await dialog("Rename Test Port").waitFor({ state: "detached" });
  await page.locator(".app-page .back-link").click();
  await card().getByRole("button", { name: "My favourite port", exact: true }).waitFor();
  // The catalog's name comes back from the same prompt.
  await manage("More options in app page…");
  await page.locator(".app-page .app-title").getByRole("button", { name: "Rename My favourite port" }).click();
  await dialog("Rename My favourite port").getByRole("button", { name: "Use the catalog's name" }).click();
  await page.locator(".app-page .back-link").click();
  await card().getByRole("button", { name: "Test Port", exact: true }).waitFor();
  assert.deepEqual(s.errors, []);
});

test("an app's name on its page renames it: the pencil beside it, or a double click", async () => {
  await card().hover();
  await card().locator(".card-open").click();
  const title = page.locator(".app-page .app-title");
  await title.getByRole("button", { name: "Rename Test Port" }).click();
  await dialog("Rename Test Port").getByRole("textbox", { name: "Name" }).fill("Port of mine");
  await page.keyboard.press("Enter");
  await title.locator("h1", { hasText: "Port of mine" }).waitFor();
  await title.locator("h1").dblclick();
  const field = dialog("Rename Port of mine").getByRole("textbox", { name: "Name" });
  // Emptied, it's the catalog's again.
  await field.fill("");
  await page.keyboard.press("Enter");
  await title.locator("h1", { hasText: "Test Port" }).waitFor();
  assert.equal(await dialog("Rename Port of mine").getByRole("button", { name: "Use the catalog's name" }).count(), 0);
  assert.deepEqual(s.errors, []);
});

test("More options in app page…, last under Manage, opens the app's page at its Releases & Folders tab", async () => {
  await manage("More options in app page…");
  await page.getByRole("tab", { name: "Releases & Folders" }).waitFor();
  assert.equal(await page.getByRole("tab", { name: "Releases & Folders" }).getAttribute("aria-selected"), "true");
  assert.deepEqual(s.errors, []);
});
