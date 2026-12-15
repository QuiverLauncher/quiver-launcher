/**
 * Sharing feedback on an app: the form starts on the installed release, asks for one (or Not sure) when it can't
 * tell, and anything but a "Runs great" answer needs a note before it's shared. Feedback is kept for each platform.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(stop);

const ID = "entry_test-port";
const RELEASE = "release_test-port_1.0.0";

/** Test Port's Player feedback tab, signed in, with its form open. */
async function form(installs, config = { os: "linux", osVersion: "steamos 3.7.13", pcSpecs: { cpu: "AMD Custom APU 0405", gpu: "AMD Custom GPU 0405", ramGb: 14.5 } }) {
  const s = await openApp({
    state: { library: [{ id: ID, slug: "test-port", addedAt: 1 }], installs },
    config,
  });
  const { page } = s;
  await page.locator('article[data-slug="test-port"]').first().hover();
  await page.locator('article[data-slug="test-port"] .card-open').first().click();
  await page.getByRole("tab", { name: /Reviews/ }).click();
  await page.locator(".share-prompt .share-result").first().click();
  const dialog = page.locator('[role="dialog"]');
  await dialog.locator("button.sign-in-provider").last().click();
  await dialog.locator('input[autocomplete="username"]').waitFor();
  await dialog.locator('form > button[type="button"]').last().click();
  await dialog.locator('input[autocomplete="username"]').fill("feedback");
  await dialog.locator('input[autocomplete="new-password"]').fill("a password for the test");
  await dialog.locator("button.primary").click();
  const editor = page.locator(".review-editor");
  await editor.waitFor();
  // The releases listed, so the form can start on the installed one.
  await editor.locator(`select option[value="${RELEASE}"]`).waitFor({ state: "attached" });
  return {
    ...s,
    editor,
    release: editor.getByLabel("Tested release"),
    result: editor.getByLabel("How it ran"),
    note: editor.locator("textarea"),
  };
}
const share = (editor) => editor.getByRole("button", { name: "Share", exact: true }).click();
const invalid = (field) => field.evaluate((el) => !el.validity.valid);

test(`a "Doesn't run" answer needs a note, and the installed release is the one it names`, async () => {
  const s = await form({ [ID]: { version: "1.0.0", releaseId: RELEASE, folder: "test-port", executables: [] } });
  try {
    const { editor, release, result, note } = s;
    assert.equal(await release.inputValue(), RELEASE, "the installed release, to start with");
    await result.selectOption("broken");
    await share(editor);
    assert.ok(await invalid(note), "a note is asked for");
    assert.match(await note.getAttribute("placeholder"), /What went wrong/);
    assert.equal(s.api.reviews.length, 0, "nothing was shared");
    await note.fill("It closes at the title screen.");
    await share(editor);
    await editor.waitFor({ state: "detached" });
    const [sent] = s.api.reviews;
    assert.deepEqual(
      { result: sent.result, body: sent.body, platform: sent.platform, entryReleaseId: sent.entryReleaseId },
      { result: "broken", body: "It closes at the title screen.", platform: "linux", entryReleaseId: RELEASE },
    );
    // This computer's PC specs go with it, shown to other players.
    assert.deepEqual(sent.specs, { osVersion: "SteamOS 3.7.13", cpu: "AMD Custom APU 0405", gpu: "AMD Custom GPU 0405", ramGb: 14.5 });
    assert.equal(sent.specsPublic, true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test(`not installed, the release is picked, or Not sure, before it's shared; a "Runs great" answer needs no note`, async () => {
  const s = await form({});
  try {
    const { editor, release, result, note } = s;
    assert.equal(await release.inputValue(), "", "no release picked for the player");
    await result.selectOption("runs");
    await share(editor);
    assert.ok(await invalid(release), "a release is asked for");
    assert.ok(!(await invalid(note)), "but no note");
    assert.equal(s.api.reviews.length, 0, "nothing was shared");
    await release.selectOption({ label: "Not sure" });
    await share(editor);
    await editor.waitFor({ state: "detached" });
    const [sent] = s.api.reviews;
    assert.equal(sent.result, "runs");
    assert.equal(sent.entryReleaseId, undefined, "Not sure names no release");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("PC specs can be kept from other players, and aren't sent for feedback on another platform", async () => {
  const s = await form({ [ID]: { version: "1.0.0", releaseId: RELEASE, folder: "test-port", executables: [] } });
  try {
    const { page, editor } = s;
    const box = editor.getByRole("checkbox", { name: "Show my PC specs" });
    assert.ok(await box.isChecked(), "shown, to start with");
    const pill = editor.locator(".review-device-pill", { hasText: "Steam Deck" });
    await pill.waitFor({ state: "attached" });
    assert.equal(await pill.getAttribute("data-tip"), "SteamOS 3.7.13 · AMD Custom APU 0405 · AMD Custom GPU 0405 · 14.5 GB RAM");
    await box.uncheck();
    await editor.getByRole("button", { name: "Share", exact: true }).click();
    await editor.waitFor({ state: "detached" });
    assert.equal(s.api.reviews[0].specsPublic, false);
    assert.ok(s.api.reviews[0].specs, "the developer still gets them");
    // Published review shows Change, which reopens the editor for this computer's platform.
    await page.locator(".own-review-foot").getByRole("button", { name: "Change" }).click();
    const again = page.locator(".review-editor");
    await again.waitFor();
    await again.getByRole("button", { name: "Update notes" }).waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
  // When choosing another platform manually (no detected OS match), PC specs are not offered or sent.
  const other = await form({}, { os: "unknown", osVersion: "SteamOS 3.7.13", pcSpecs: { cpu: "AMD Custom APU 0405", gpu: "AMD Custom GPU 0405", ramGb: 14.5 } });
  try {
    const { editor, release, result } = other;
    await editor.getByLabel("Tested on").selectOption("windows");
    assert.equal(await editor.getByRole("checkbox").count(), 0);
    await result.selectOption("runs");
    await release.selectOption({ label: "Not sure" });
    await editor.getByRole("button", { name: "Share", exact: true }).click();
    await editor.waitFor({ state: "detached" });
    assert.equal(other.api.reviews.at(-1).specs, undefined);
    assert.deepEqual(other.errors, []);
  } finally {
    await other.close();
  }
});
