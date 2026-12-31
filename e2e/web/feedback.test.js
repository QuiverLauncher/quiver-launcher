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
async function form(installs) {
  const s = await openApp({
    state: { library: [{ id: ID, slug: "test-port", addedAt: 1 }], installs },
    config: { os: "linux", osVersion: "steamos 3.7.13", pcSpecs: { cpu: "AMD Custom APU 0405", gpu: "AMD Custom GPU 0405", ramGb: 14.5 } },
  });
  const { page } = s;
  await page.locator('article[data-slug="test-port"]').first().hover();
  await page.locator('article[data-slug="test-port"] .card-open').first().click();
  await page.getByRole("tab", { name: /Reviews/ }).click();
  await page.getByRole("button", { name: "Share how it ran" }).click();
  const dialog = page.locator('[role="dialog"]');
  await dialog.locator('form > button[type="button"]').last().click();
  await dialog.locator('input[autocomplete="username"]').fill("feedback");
  await dialog.locator('input[autocomplete="new-password"]').fill("a password for the test");
  await dialog.locator("button.primary").click();
  const editor = page.locator(".review-editor");
  await editor.waitFor();
  // The releases listed, so the form can start on the installed one.
  await editor.locator(`select option[value="${RELEASE}"]`).waitFor({ state: "attached" });
  return { ...s, editor, release: editor.locator("select").nth(1), note: editor.locator("textarea") };
}
const share = (editor) => editor.getByRole("button", { name: "Share", exact: true }).click();
const invalid = (field) => field.evaluate((el) => !el.validity.valid);

test(`a "Doesn't run" answer needs a note, and the installed release is the one it names`, async () => {
  const s = await form({ [ID]: { version: "1.0.0", releaseId: RELEASE, folder: "test-port", executables: [] } });
  try {
    const { editor, release, note } = s;
    assert.equal(await release.inputValue(), RELEASE, "the installed release, to start with");
    await editor.getByRole("button", { name: /^Doesn't run/ }).click();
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
    const { editor, release, note } = s;
    assert.equal(await release.inputValue(), "", "no release picked for the player");
    await editor.getByRole("button", { name: /^Runs great/ }).click();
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
    const box = editor.getByRole("checkbox", { name: "Show my PC specs to other players" });
    assert.ok(await box.isChecked(), "shown, to start with");
    await editor.locator(".review-specs").filter({ hasText: "SteamOS 3.7.13 · AMD Custom APU 0405 · AMD Custom GPU 0405 · 14.5 GB RAM" }).waitFor();
    await box.uncheck();
    await editor.getByRole("button", { name: "Share", exact: true }).click();
    await editor.waitFor({ state: "detached" });
    assert.equal(s.api.reviews[0].specsPublic, false);
    assert.ok(s.api.reviews[0].specs, "the developer still gets them");

    // On Windows, feedback says nothing of this Linux computer: no specs, and no box. It's feedback of its own, beside
    // the Linux one.
    await page.getByRole("button", { name: /Add another platform/ }).click();
    const again = page.locator(".review-editor");
    assert.equal(await again.locator("select").first().inputValue(), "", "a platform to choose");
    await again.locator("select").first().selectOption("windows");
    await again.getByText("This adds feedback for Windows. What you said for other platforms stays as it is.").waitFor();
    assert.equal(await again.getByRole("checkbox").count(), 0);
    await again.getByRole("button", { name: /^Runs great/ }).click();
    await again.locator("select").nth(1).selectOption({ label: "Not sure" });
    await again.getByRole("button", { name: "Share", exact: true }).click();
    await again.waitFor({ state: "detached" });
    assert.equal(s.api.reviews.at(-1).specs, undefined);
    // Both platform reviews show inside My review once the refresh completes; updating starts on this computer's platform.
    await page.waitForFunction(() => document.querySelectorAll(".own-review article.review").length === 2);
    await page.locator(".own-review").getByRole("button", { name: /Change/ }).click();
    const linux = page.locator(".review-editor");
    assert.equal(await linux.locator("select").first().inputValue(), "linux");
    await linux.getByText("This updates your feedback for Linux. What you said for other platforms stays as it is.").waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("review editor opens in the wide primary column, sole own review is never blank, and changing verdict updates game status immediately", async () => {
  const s = await form({ [ID]: { version: "1.0.0", releaseId: RELEASE, folder: "test-port", executables: [] } });
  try {
    const { page, editor, note } = s;
    await page.setViewportSize({ width: 1440, height: 900 });

    // Review editor opens in the wide primary column, never squeezed inside the right <aside>.
    assert.equal(await page.locator("section.feedback aside .review-editor").count(), 0, "editor must not be inside right aside");
    const editorBox = await editor.boundingBox();
    assert.ok(editorBox && editorBox.width > 500, `expected wide review editor (>500px), got ${editorBox?.width}`);

    // Submit the sole review as "Doesn't run".
    await editor.getByRole("button", { name: /^Doesn't run/ }).click();
    await note.fill("Crashes right on launch.");
    await share(editor);
    await editor.waitFor({ state: "detached" });

    // Overall health immediately updates to 1 broken report, and our review is pinned under My review without duplication.
    const feedback = page.locator("section.feedback");
    await feedback.locator(".how-it-runs").getByText(/1 doesn't run/i).waitFor();
    await feedback.locator(".own-review").getByText("Crashes right on launch.").waitFor();
    assert.equal(await page.getByText("Crashes right on launch.").count(), 1, "own review is not duplicated");

    // Change the verdict to "Runs great" -> status and pinned review both update immediately.
    await feedback.locator(".own-review").getByRole("button", { name: /Change/ }).click();
    const editForm = page.locator(".review-editor");
    await editForm.waitFor();
    await editForm.getByRole("button", { name: /^Runs great/ }).click();
    await editForm.locator("textarea").fill("Fixed with latest patch, runs smoothly.");
    await editForm.getByRole("button", { name: "Update notes", exact: true }).click();
    await editForm.waitFor({ state: "detached" });

    await feedback.locator(".how-it-runs").getByText(/4 reports/i).waitFor();
    await feedback.locator(".own-review").getByText("Fixed with latest patch, runs smoothly.").waitFor();
    assert.equal(await page.getByText("Fixed with latest patch, runs smoothly.").count(), 1, "own review is not duplicated");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("app removed from catalog (404) shows dismissible notice that collapses to a quiet pill and hides Reviews & Discussions tabs", async () => {
  const goneEntry = {
    id: "entry_gone-port",
    slug: "gone-port",
    name: "Gone Port",
    projectName: "Gone Port",
    description: "No longer listed.",
    games: [{ id: "game_gone", slug: "gone", title: "Gone Game" }],
    tags: ["port"],
    launcher: { folderName: "gone-port" },
    projectType: "port",
    supportedOS: ["linux", "windows"],
    recommended: 2,
    reviewCount: 4,
    reportIssues: 2,
    reportBroken: 0,
    addedAt: Date.now() - 86400_000,
    verified: { version: "1.0.0", releasedAt: Date.now() - 86400_000, prerelease: false, pinned: true },
  };
  const s = await openApp({
    state: {
      library: [{ id: goneEntry.id, slug: goneEntry.slug, addedAt: Date.now() - 86400_000 }],
      catalog: { [goneEntry.id]: goneEntry },
      installs: { [goneEntry.id]: { version: "1.0.0", folder: "gone-port", executables: [] } },
      settings: { setupDone: true },
    },
  });
  const { page } = s;
  try {
    await page.locator('article[data-slug="gone-port"] .card-open').click();
    // Dismissible notice appears calmly once 404 is detected.
    const notice = page.locator(".removed-catalog-notice");
    await notice.waitFor();
    assert.match(await notice.innerText(), /No longer on Quiver/);
    // Clicking Hide collapses it into a quiet pill in the hero row.
    await notice.getByRole("button", { name: "Hide notice" }).click();
    await notice.waitFor({ state: "detached" });
    const pill = page.locator(".removed-catalog-pill");
    await pill.waitFor();
    // Clicking the quiet pill restores the notice if wanted.
    await pill.click();
    await notice.waitFor();
    // Reviews and Discussions tabs are hidden so there's no stale count or broken empty tab.
    assert.equal(await page.getByRole("tab", { name: /Reviews/ }).count(), 0);
    assert.equal(await page.getByRole("tab", { name: /Discussions/ }).count(), 0);
    assert.equal(await page.getByRole("tab", { name: /Overview/ }).count(), 1);
    assert.equal(await page.getByRole("tab", { name: /Manage/ }).count(), 1);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("banner compatibility buttons open Reviews, filter by tier and restore all reports", async () => {
  const s = await openApp({
    state: { library: [{ id: ID, slug: "test-port", addedAt: 1 }] },
    prepare(api) {
      api.setEntry("test-port", { recommended: 1, reportIssues: 2, reportMinor: 1, reportBroken: 1 });
      api.seedReview("sam", "minor", "A little stutter in menus.", Date.UTC(2026, 8, 21));
      api.seedReview("jo", "broken", "Stops at launch.", Date.UTC(2026, 8, 22));
    },
  });
  try {
    const { page } = s;
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.locator('article[data-slug="test-port"] .card-open').first().click();
    const banner = page.locator(".feedback-box");
    const reviews = page.locator("section.feedback");
    const authors = ["ada", "sam", "lin", "jo"];
    const check = async (expected) => {
      for (const author of authors) {
        await reviews.getByText(author, { exact: true }).waitFor({ state: expected.includes(author) ? "visible" : "hidden" });
      }
    };
    for (const [index, label] of ["Runs great", "Minor issues", "Major issues", "Doesn't run"].entries()) {
      const chip = banner.getByRole("button", { name: new RegExp(label) });
      if (index % 2) await chip.press("Enter");
      else await chip.click();
      await check([authors[index]]);
      await reviews.locator('[role="region"] [data-clear-tier]:focus').waitFor();
      assert.equal(await page.getByRole("tab", { name: /Reviews/ }).getAttribute("aria-selected"), "true");
      assert.equal(await chip.getAttribute("aria-pressed"), "true");
      const health = reviews.locator(".how-it-runs").getByRole("button", { name: new RegExp(label) });
      assert.equal(await health.getAttribute("aria-pressed"), "true");
      if (index % 2) await reviews.getByRole("button", { name: /Clear filter/ }).click();
      else await health.press("Space");
      await check(authors);
      await reviews.locator('[role="region"] button[aria-expanded]:focus', { hasText: "Filters" }).waitFor();
      assert.equal(await chip.getAttribute("aria-pressed"), "false");
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

for (const [where, card] of [["the game's banner", ".feedback-box"], ["Overall health", ".how-it-runs"]])
  test(`with a controller, Down after a tier is picked in ${where}, or cleared, goes on in the reviews`, async () => {
    const s = await openApp({
      state: { library: [{ id: ID, slug: "test-port", addedAt: 1 }] },
      height: 700,
      prepare: (api) => api.setEntry("test-port", { recommended: 1, reportIssues: 1, reportMinor: 0, reportBroken: 0 }),
    });
    try {
      const { page } = s;
      await page.locator('article[data-slug="test-port"] .card-open').first().click();
      if (card === ".how-it-runs") await page.getByRole("tab", { name: /Reviews/ }).click();
      const list = page.locator('section.feedback [role="region"]');
      /** Down from what has the focus, on to another control in the reviews. */
      const down = async (when) => {
        const from = await page.evaluateHandle(() => document.activeElement);
        await s.tap("DPadDown");
        const moved = (from) => document.activeElement !== from && Boolean(document.activeElement?.closest('section.feedback [role="region"]'));
        await page.waitForFunction(moved, from, { timeout: 5000 }).catch(async () =>
          assert.fail(`Down after ${when} it: ${await page.evaluate((from) => (document.activeElement === from ? "still on " : "went to ") + document.activeElement?.outerHTML.slice(0, 200), from)}`),
        );
      };
      const chip = page.locator(card).getByRole("button", { name: /Major issues/ });
      await chip.focus();
      await s.tap("South");
      await list.locator("[data-clear-tier]:focus").waitFor();
      await down("picking");
      // Cleared from the same button: on in the reviews again.
      await chip.focus();
      await s.tap("South");
      await list.locator("button[aria-expanded]:focus").waitFor();
      await down("clearing");
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  });

for (const [where, card] of [["the game's banner", ".feedback-box"], ["Overall health", ".how-it-runs"]])
  test(`a tier picked in ${where}, then cleared, scrolls only the page: the top bar stays whole`, async () => {
    const s = await openApp({
      state: { library: [{ id: ID, slug: "test-port", addedAt: 1 }] },
      width: 1280,
      height: 700,
      prepare(api) {
        api.setEntry("test-port", { recommended: 1, reportIssues: 13, reportMinor: 12, reportBroken: 0 });
        // More than a page of them, so the list is long whether filtered or not.
        for (let i = 0; i < 12; i++) api.seedReview(`player${i}`, "minor", "A little stutter in menus.", Date.UTC(2026, 8, 21, i));
      },
    });
    try {
      const { page } = s;
      await page.locator('article[data-slug="test-port"] .card-open').first().click();
      if (card === ".how-it-runs") await page.getByRole("tab", { name: /Reviews/ }).click();
      const list = page.locator('section.feedback [role="region"]');
      const check = async (when) => {
        const at = await page.evaluate(async () => {
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          const main = document.querySelector(".shell > main");
          const scrolled = window.scrollY ? [`window ${window.scrollY}`] : [];
          for (let el = main.parentElement; el; el = el.parentElement) if (el.scrollTop) scrolled.push(`${el.tagName} ${el.scrollTop}`);
          const box = (el) => (({ top, bottom }) => ({ top, bottom }))(el.getBoundingClientRect());
          return { scrolled, bar: box(document.querySelector(".topbar")), page: main.scrollTop, view: box(main), list: box(document.querySelector('section.feedback [role="region"]')), focus: box(document.activeElement) };
        });
        assert.deepEqual(at.scrolled, [], `${when}: nothing around the page scrolled`);
        assert.ok(at.bar.top >= 0 && at.bar.bottom > at.bar.top && at.bar.bottom <= at.view.top + 1, `${when}: the top bar shows whole ${JSON.stringify(at)}`);
        assert.ok(at.page > 0, `${when}: the page itself scrolled`);
        assert.ok(at.list.top >= at.view.top && at.list.top < at.view.top + 150, `${when}: the reviews start near the page's top ${JSON.stringify(at)}`);
        assert.ok(at.focus.top >= at.view.top && at.focus.bottom <= at.view.bottom, `${when}: what has the focus shows ${JSON.stringify(at)}`);
      };
      const chip = page.locator(card).getByRole("button", { name: /Minor issues/ });
      await chip.click();
      await list.locator("[data-clear-tier]:focus").waitFor();
      await check("picked");
      await chip.click();
      await list.locator("button[aria-expanded]:focus", { hasText: "Filters" }).waitFor();
      await check("cleared from the same button");
      await chip.click();
      await list.locator("[data-clear-tier]:focus").waitFor();
      await list.locator("[data-clear-tier]").click();
      await list.locator("button[aria-expanded]:focus", { hasText: "Filters" }).waitFor();
      await check("cleared from the list");
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  });
