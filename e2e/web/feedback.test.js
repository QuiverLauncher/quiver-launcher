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

/** Puts the caret at `at` in a text field, presses `key` for real, and says whether the field kept the focus, and where its caret is now. */
async function arrow(page, field, at, key) {
  await field.evaluate((el, at) => (el.focus(), el.setSelectionRange(at, at)), at);
  await page.keyboard.press(key);
  return field.evaluate((el) => ({ stayed: el === document.activeElement, caret: el.selectionStart }));
}
/** Lines alike, so the caret keeps its place in them from one to the next in any font. */
const LINES = "ooo\nooo\nooo";

test("a keyboard's arrows move the caret through a note's lines, and never leave it, even from its very start and end", async () => {
  const s = await form({});
  try {
    const { page, note } = s;
    await note.fill(LINES);
    // From the middle line: a character or a line on.
    for (const [key, caret] of [["ArrowLeft", 4], ["ArrowRight", 6], ["ArrowUp", 1], ["ArrowDown", 9]]) assert.deepEqual(await arrow(page, note, 5, key), { stayed: true, caret }, key);
    for (const at of [0, LINES.length]) for (const key of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) assert.ok((await arrow(page, note, at, key)).stayed, `${key} from ${at}`);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("on a Steam Deck's desktop, where the d-pad comes as the arrow keys, they move within a note and leave it from its edges", async () => {
  const s = await form({});
  try {
    const { page, note } = s;
    await s.emit("pad-labels", { kind: "steam", south: "A", east: "B", west: "X", north: "Y", desktop: true, deckKeys: true });
    // The stand-in hands events out on a timer of its own.
    await page.evaluate(() => new Promise((r) => setTimeout(r)));
    await note.fill(LINES);
    for (const [key, caret] of [["ArrowLeft", 4], ["ArrowRight", 6], ["ArrowUp", 1], ["ArrowDown", 9]]) assert.deepEqual(await arrow(page, note, 5, key), { stayed: true, caret }, key);
    for (const [key, at] of [["ArrowUp", 1], ["ArrowDown", 9]]) assert.equal((await arrow(page, note, at, key)).stayed, false, `${key} from ${at}`);
    // Whether anything is beside the note to go to depends on the fonts: that Quiver takes the key to move with, rather than the note.
    await note.evaluate((el) => el.addEventListener("keydown", (e) => (el.dataset.taken = String(e.defaultPrevented))));
    for (const [key, at, taken] of [["ArrowLeft", 0, "true"], ["ArrowRight", LINES.length, "true"], ["ArrowLeft", 5, "false"], ["ArrowRight", 5, "false"]]) {
      await arrow(page, note, at, key);
      assert.equal(await note.getAttribute("data-taken"), taken, `${key} from ${at}`);
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("a Steam Deck's desktop d-pad leaves a note from its first and last line with another controller connected too, whose buttons the hints show", async () => {
  const s = await form({});
  try {
    const { page, note } = s;
    const leaves = async (key, at) => !(await arrow(page, note, at, key)).stayed;
    const labels = async (labels) => {
      await s.emit("pad-labels", labels);
      await page.evaluate(() => new Promise((r) => setTimeout(r)));
    };
    const playstation = { kind: "playstation", south: "Cross", east: "Circle", west: "Square", north: "Triangle", desktop: false };
    await note.fill(LINES);
    await s.emit("pads", ["Steam Deck", "DualSense Wireless Controller"]);
    await labels({ ...playstation, deckKeys: true });
    await page.locator('.pad-hints[data-kind="playstation"]').waitFor();
    for (const [key, at] of [["ArrowUp", 1], ["ArrowDown", 9]]) assert.ok(await leaves(key, at), `${key} from ${at}`);
    assert.deepEqual(await arrow(page, note, 5, "ArrowDown"), { stayed: true, caret: 9 }, "within the note, the caret's");
    // The same controller where no Deck's controls come as keys: the arrows are a keyboard's, and stay.
    await labels({ ...playstation, deckKeys: false });
    for (const [key, at] of [["ArrowUp", 1], ["ArrowDown", 9]]) assert.ok(!(await leaves(key, at)), `${key} from ${at}, a keyboard's`);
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

test("an app removed from the catalog shows its project link and reason only when the site gives them, for that very app", async () => {
  const project = { provider: "gitea", host: "git.example.dev", repository: "owner/gone-port" };
  const id = "entry_gone-port";
  // As long as the site allows, with a word that never ends and text that looks like markup.
  const reason = `Moved to <b>another</b> place, see https://git.example.dev and [here](https://git.example.dev).\nSecond line. ${"w".repeat(380)}`;
  for (const { name, removed, linked } of [
    { name: "link only", removed: { id, project }, linked: true },
    { name: "reason only", removed: { id, reason }, linked: false },
    { name: "both", removed: { id, project, reason }, linked: true },
    { name: "nothing said", removed: undefined, linked: false },
    { name: "another app's", removed: { id: "entry_other", project, reason }, linked: false },
  ]) {
    const entry = {
      id,
      slug: "gone-port",
      name: "Gone Port",
      projectName: "Gone Port",
      description: "No longer listed.",
      games: [{ id: "game_gone", slug: "gone", title: "Gone Game" }],
      tags: ["port"],
      launcher: { folderName: "gone-port" },
      projectType: "port",
      supportedOS: ["linux", "windows"],
      recommended: 0,
      reviewCount: 0,
      reportIssues: 0,
      reportBroken: 0,
      addedAt: 1,
    };
    const s = await openApp({
      state: {
        library: [{ id, slug: "gone-port", addedAt: 1 }],
        catalog: { [id]: entry },
        installs: { [id]: { version: "1.0.0", folder: "gone-port", executables: [] } },
        settings: { setupDone: true },
      },
      prepare: (api) => removed && api.setRemoved("gone-port", removed),
    });
    const { page } = s;
    try {
      await page.locator('article[data-slug="gone-port"] .card-open').click();
      const notice = page.locator(".removed-catalog-notice");
      await notice.waitFor();
      // In the notice, and as App details' Source.
      const links = page.getByRole("link", { name: "Gitea / Forgejo: owner/gone-port" });
      assert.equal(await links.count(), linked ? 2 : 0, name);
      assert.equal(await notice.getByRole("link").count(), linked ? 1 : 0, name);
      for (const link of await links.all()) assert.equal(await link.getAttribute("href"), "https://git.example.dev/owner/gone-port", name);
      const why = notice.locator(".removed-catalog-reason");
      const shown = removed?.id === id && !!removed.reason;
      assert.equal(await why.count(), shown ? 1 : 0, name);
      if (shown) {
        assert.equal(await why.locator("[dir=auto]").textContent(), reason, name);
        for (const width of [1280, 420]) {
          await page.setViewportSize({ width, height: 800 });
          assert.equal(await notice.evaluate((el) => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth), true, `${name}: wraps at ${width}`);
        }
      }
      assert.deepEqual(s.errors, [], name);
    } finally {
      await s.close();
    }
  }
});

/** Test Port's page, with a report of each result: ada's, sam's, lin's and jo's. */
async function reported(more = {}) {
  const s = await openApp({
    state: { library: [{ id: ID, slug: "test-port", addedAt: 1 }], ...more.state },
    width: more.width ?? 1440,
    height: more.height ?? 960,
    prepare(api) {
      api.setEntry("test-port", { recommended: 1, reportIssues: 2, reportMinor: 1, reportBroken: 1, tags: ["widescreen", "controller support", "online multiplayer", "mod support"] });
      api.seedReview("sam", "minor", "A little stutter in menus.", Date.UTC(2026, 8, 21));
      api.seedReview("jo", "broken", "Stops at launch.", Date.UTC(2026, 8, 22));
    },
  });
  const { page } = s;
  if (more.state?.settings) await page.locator('.sidebar-row[data-slug="test-port"]').click();
  else await page.locator('article[data-slug="test-port"] .card-open').first().click();
  const reviews = page.locator("section.feedback");
  const results = reviews.getByRole("group", { name: "Filter feedback by result" });
  return {
    ...s,
    reviews,
    /** The counts at the page's top. */
    shortcut: (label) => page.locator(".feedback-box").getByRole("button", { name: `Show ${label} reviews (1)`, exact: true }),
    /** A result over the list, All or one of the four; `chosen` waits for it to be the one. */
    result: (label) => results.getByRole("button", { name: new RegExp(`^${label}`) }),
    async chosen(label, focused = true) {
      await results.locator(`button[aria-pressed="true"]${focused ? ":focus" : ""}`, { hasText: label }).waitFor();
      assert.equal(await results.locator('button[aria-pressed="true"]').count(), 1);
    },
    async shows(...expected) {
      for (const author of ["ada", "sam", "lin", "jo"]) await reviews.getByText(author, { exact: true }).waitFor({ state: expected.includes(author) ? "visible" : "hidden" });
    },
  };
}
const EVERYONE = ["ada", "sam", "lin", "jo"];

test("the counts at the page's top are shortcuts to the reviews with that result, from any tab; the row over the list chooses and clears", async () => {
  const s = await reported();
  try {
    const { page, reviews, shortcut, result, chosen, shows } = s;
    for (const [index, label] of ["Runs great", "Minor issues", "Major issues", "Doesn't run"].entries()) {
      // From Overview by mouse or keyboard, then again from Reviews with it already chosen: still chosen, not cleared.
      await page.getByRole("tab", { name: "Overview" }).click();
      const go = () => (index % 2 ? shortcut(label).press("Enter") : shortcut(label).click());
      for (let twice = 0; twice < 2; twice++) {
        await go();
        await chosen(label);
        await shows(EVERYONE[index]);
        assert.equal(await page.getByRole("tab", { name: /Reviews/ }).getAttribute("aria-selected"), "true");
        assert.equal(await shortcut(label).getAttribute("aria-pressed"), null, "a shortcut, with no state of its own");
      }
    }
    // From one result to another, and in the row by mouse, then keyboard.
    await shortcut("Minor issues").click();
    await chosen("Minor issues");
    await result("All").click();
    await shows(...EVERYONE);
    await result("Major issues").click();
    await shows("lin");
    await result("All").press("Enter");
    await chosen("All");
    await shows(...EVERYONE);
    await result("Doesn't run").press("Space");
    await chosen("Doesn't run");
    await shows("jo");
    assert.equal(await reviews.locator(".how-it-runs button").count(), 0, "Overall health only informs");
    await reviews.locator(".how-it-runs .runs-bar").waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("the result chosen from the page's top keeps the focus as the reviews come in", async () => {
  const s = await reported();
  try {
    const { page, reviews, shortcut, chosen, shows } = s;
    let answer;
    const answered = new Promise((done) => (answer = done));
    await page.route(/\/reviews\b/, async (route) => (await answered, route.continue()));
    await shortcut("Minor issues").click();
    await chosen("Minor issues");
    await reviews.getByRole("status", { name: "Loading player notes" }).waitFor();
    const button = await page.evaluateHandle(() => document.activeElement);
    answer();
    await shows("sam");
    await reviews.getByRole("button", { name: /^Filters/ }).waitFor();
    // The very same button, not another drawn in its place, which the focus is lost with.
    assert.ok(await button.evaluate((el) => el.isConnected && el === document.activeElement), "the button that had the focus still does");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Filters counts only its own filters; Reset, there with only a result chosen, clears that too", async () => {
  const s = await reported();
  try {
    const { reviews, shortcut, chosen, shows } = s;
    const filters = reviews.getByRole("button", { name: /^Filters/ });
    const reset = reviews.getByRole("button", { name: "Reset", exact: true });
    await shortcut("Minor issues").click();
    await shows("sam");
    assert.equal((await filters.innerText()).trim(), "Filters");
    await reset.click();
    await chosen("All", false);
    await shows(...EVERYONE);
    assert.equal(await reset.count(), 0);

    await shortcut("Minor issues").click();
    await filters.click();
    await reviews.getByRole("button", { name: "With note" }).click();
    assert.match((await filters.innerText()).trim(), /^Filters\s*1$/);
    await reset.click();
    await chosen("All", false);
    assert.equal(await reviews.getByRole("button", { name: "With note" }).getAttribute("aria-pressed"), "false");
    assert.equal((await filters.innerText()).trim(), "Filters");
    await shows(...EVERYONE);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("with a controller, a count at the page's top leads to its result over the list; Left and A clear it, and Down goes on in the reviews", async () => {
  const s = await reported({ width: 1280, height: 700 });
  try {
    const { page, shortcut, chosen, shows } = s;
    /** Down from what has the focus, on to another control in the reviews. */
    const down = async (when) => {
      const from = await page.evaluateHandle(() => document.activeElement);
      await s.tap("DPadDown");
      const moved = (from) => document.activeElement !== from && Boolean(document.activeElement?.closest('section.feedback [role="region"]'));
      await page.waitForFunction(moved, from, { timeout: 5000 }).catch(async () =>
        assert.fail(`Down after ${when}: ${await page.evaluate((from) => (document.activeElement === from ? "still on " : "went to ") + document.activeElement?.outerHTML.slice(0, 200), from)}`),
      );
    };
    for (const from of ["Overview", "Reviews"]) {
      await page.getByRole("tab", { name: new RegExp(from) }).click();
      await shortcut("Runs great").focus();
      await s.tap("South");
      await chosen("Runs great");
      await shows("ada");
      await down("choosing");
      await down("the first Down");
      // Again from the count, then Left to All.
      await shortcut("Runs great").focus();
      await s.tap("South");
      await chosen("Runs great");
      await s.tap("DPadLeft");
      await s.tap("South");
      await chosen("All");
      await shows(...EVERYONE);
      await down("clearing");
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

/** Where the box at the page's top, what's in it and what's beside it are. */
const hero = (page) =>
  page.evaluate(() => {
    const place = (el) => {
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return { left, top, right, bottom };
    };
    const all = (selector) => [...document.querySelectorAll(selector)];
    const [box, verdict, toggle, features, tabs] = [".feedback-box", ".feedback-box .score", ".feedback-box-toggle", '[aria-label="Features"]', '[aria-label="App sections"]'].map((selector) => place(document.querySelector(selector)));
    return {
      ...{ box, verdict, toggle, features, tabs },
      play: place(document.querySelector(".feedback-box").closest(".app-hero-meta").previousElementSibling),
      counts: all('.feedback-box [aria-label^="Show "]').map(place),
      columns: getComputedStyle(document.querySelector('[aria-label="Features"]')).gridTemplateColumns.split(" ").length,
      cut: [...all('[aria-label="Features"] .truncate, .feedback-box .score, .feedback-box [aria-label^="Show "]'), document.documentElement, document.querySelector(".shell > main")].filter((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).display !== "inline").map((el) => el.outerHTML.slice(0, 120)),
    };
  });
const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;

// Where the box is, as wide windows have it: over the features at the right; in a strip under Play beside them; or, on a phone, over them.
for (const [width, height, where, columns, layout] of [[390, 844, "stacked", 2], [720, 800, "strip", 2], [960, 800, "strip", 3], [1100, 800, "strip", 2, "sidebar"], [1280, 700, "right", 2], [1440, 900, "right", 2]])
  test(`at ${width} wide${layout ? ", beside the library's sidebar," : ""} the verdict and the counts under it fit their box, which moves nothing beside it`, async () => {
    const s = await reported({ width, height, state: layout ? { settings: { library: { layout } } } : undefined });
    try {
      const { page, shortcut, chosen } = s;
      await shortcut("Doesn't run").waitFor();
      const at = await hero(page);
      const { box, verdict, toggle, features, tabs, play, counts } = at;
      const seen = JSON.stringify(at);
      assert.equal(counts.length, 4);
      assert.deepEqual(at.cut, [], "nothing is cut off");
      // The verdict on the arrow's line, the counts under both, in two rows at most.
      assert.ok(verdict.top >= toggle.top && verdict.bottom <= toggle.bottom && verdict.right <= toggle.left, seen);
      assert.ok(counts.every((count) => count.top >= toggle.bottom), seen);
      assert.ok(new Set(counts.map((count) => Math.round(count.top))).size <= 2, seen);
      const inside = [verdict, toggle, ...counts];
      assert.ok(inside.every((it) => it.left >= box.left && it.right <= box.right && it.top >= box.top && it.bottom <= box.bottom), seen);
      inside.forEach((a, i) => inside.slice(i + 1).forEach((b) => assert.ok(apart(a, b), seen)));
      assert.ok(box.bottom - box.top <= 100, `the box is ${box.bottom - box.top} tall`);
      // The box in its place.
      assert.equal(at.columns, columns, "the features' columns");
      const wide = box.right - box.left;
      if (where === "strip") assert.ok(box.top >= play.bottom && Math.abs(wide - 280) < 1 && Math.abs(features.left - box.right - 16) < 1 && Math.abs(features.top - box.top) < 1, seen);
      else assert.ok(features.top >= box.bottom && Math.abs(features.left - box.left) < 1, seen);
      if (where === "right") assert.ok(Math.abs(wide - 300) < 1 && box.left >= play.right, seen);
      if (where === "stacked") assert.ok(box.top >= play.bottom && Math.abs(box.right - features.right) < 1, seen);
      assert.ok(tabs.top >= Math.max(box.bottom, features.bottom), seen);
      await shortcut("Minor issues").hover();
      assert.deepEqual(await hero(page), at, "hovering moves nothing");
      // In a wide window the box grows up into free room: without the counts, the features and the tabs are where they were.
      if (where === "right") {
        const counts = await page.addStyleTag({ content: '.feedback-box [aria-label^="Show "] { display: none }' });
        const bare = await hero(page);
        assert.deepEqual([bare.features, bare.tabs], [features, tabs]);
        await counts.evaluate((el) => el.remove());
      }
      await shortcut("Minor issues").click();
      await chosen("Minor issues");
      assert.deepEqual((await hero(page)).cut, []);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  });

for (const [verdict, tone, reports, counts] of [
  ["Runs great", "positive", { recommended: 4 }, ["Show Runs great reviews (4)"]],
  ["Minor issues", "minor", { recommended: 1, reportIssues: 4, reportMinor: 4 }, ["Show Runs great reviews (1)", "Show Minor issues reviews (4)"]],
  ["Major issues", "caution", { recommended: 2, reportIssues: 3, reportMinor: 1 }, ["Show Runs great reviews (2)", "Show Minor issues reviews (1)", "Show Major issues reviews (2)"]],
  ["Doesn't run", "negative", { reportBroken: 3 }, ["Show Doesn't run reviews (3)"]],
  ["Not rated yet", "muted", {}, []],
])
  test(`the box at the page's top says "${verdict}" as words, not a button, over only the results players gave`, async () => {
    const s = await openApp({
      state: { library: [{ id: "entry_test-port", slug: "test-port", addedAt: 1 }] },
      prepare: (api) => api.setEntry("test-port", { recommended: 0, reportIssues: 0, reportMinor: 0, reportBroken: 0, ...reports }),
    });
    try {
      const { page } = s;
      await page.locator('article[data-slug="test-port"] .card-open').first().click();
      const box = page.locator(".feedback-box");
      await box.locator(`.score.${tone}`).waitFor();
      assert.equal(await box.locator(".score").innerText(), verdict);
      assert.equal(await box.locator("button .score, [role=button] .score, .score [role=button], .score button").count(), 0);
      assert.deepEqual(await box.locator('[aria-label^="Show "]').evaluateAll((all) => all.map((el) => el.getAttribute("aria-label"))), counts);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  });

test("a count at the page's top scrolls only the page: the top bar stays whole, with the reviews and the chosen result in view", async () => {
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
    // From Overview, again from Reviews with it chosen, then to a result with a single review.
    for (const [when, label] of [["from Overview", "Minor issues"], ["already chosen", "Minor issues"], ["another", "Major issues"]]) {
      await page.locator(".feedback-box").getByRole("button", { name: new RegExp(`Show ${label}`) }).click();
      await list.locator('button[aria-pressed="true"]:focus', { hasText: label }).waitFor();
      await check(when);
    }
    await list.getByRole("button", { name: /^All/ }).press("Enter");
    await list.getByText("Showing 1–8 of 14").waitFor();
    await check("cleared");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

/** Test Port's Reviews with two pages and more: twelve run great, and the only one that doesn't is the oldest of all. */
async function buried({ prepare, ...more } = {}) {
  const s = await openApp({
    state: { library: [{ id: ID, slug: "test-port", addedAt: 1 }] },
    width: 1440,
    height: 960,
    prepare(api) {
      api.setEntry("test-port", { recommended: 13, reportIssues: 1, reportMinor: 0, reportBroken: 1 });
      for (let i = 0; i < 12; i++) api.seedReview(`player${i}`, "runs", "Fine here.", Date.UTC(2026, 8, 21, i));
      api.seedReview("jo", "broken", "Stops at launch.", Date.UTC(2026, 8, 1));
      prepare?.(api);
    },
    ...more,
  });
  await s.page.locator('article[data-slug="test-port"] .card-open').first().click();
  const reviews = s.page.locator("section.feedback");
  return {
    ...s,
    reviews,
    result: (label) => reviews.getByRole("group", { name: "Filter feedback by result" }).getByRole("button", { name: new RegExp(`^${label}`) }),
    openReviews: () => s.page.getByRole("tab", { name: /Reviews/ }).click(),
    /** What was asked of the site for the reviews, oldest first. */
    asked: () => s.api.apiRequests().filter((r) => r.includes("/test-port/reviews")).map((r) => r.split("?")[1]),
  };
}

test("a result whose only review is pages in shows it at once, from the row over the list and from the page's top", async () => {
  for (const from of ["the row", "the page's top"]) {
    const s = await buried();
    try {
      const { page, reviews, result, openReviews, asked } = s;
      if (from === "the row") {
        await openReviews();
        await reviews.getByText("player11", { exact: true }).waitFor();
        assert.equal(await reviews.getByText("jo", { exact: true }).count(), 0, "not among the first");
        const before = await result("Doesn't run").boundingBox();
        await result("Doesn't run").click();
        await reviews.getByText("Stops at launch.").waitFor();
        assert.deepEqual(await result("Doesn't run").boundingBox(), before, "the row stays where it is");
      } else {
        // Reviews hasn't been opened: only the chosen result is asked for.
        await page.locator(".feedback-box").getByRole("button", { name: "Show Doesn't run reviews (1)", exact: true }).click();
        await reviews.getByText("Stops at launch.").waitFor();
      }
      assert.equal(await reviews.locator("article.review").count(), 1);
      assert.equal(await reviews.getByRole("button", { name: "Load more reviews" }).count(), 0);
      await reviews.getByRole("button", { name: "Sort feedback" }).filter({ hasText: "Newest first" }).waitFor();
      await reviews.getByRole("button", { name: /^Filters/ }).waitFor();
      assert.deepEqual(asked(), from === "the row" ? ["limit=10", "limit=10&verdict=broken"] : ["limit=10&verdict=broken"]);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  }
});

test("more of a result, and the oldest first, are asked of the site; once every review is here, nothing is", async () => {
  const s = await buried();
  try {
    const { reviews, result, openReviews, asked } = s;
    await openReviews();
    await result("Runs great").click();
    await reviews.getByText("player11", { exact: true }).waitFor();
    await reviews.getByRole("button", { name: "Next page", exact: true }).click();
    await reviews.getByText("ada", { exact: true }).waitFor();
    assert.match(asked().at(-1), /^limit=10&cursor=[^&]+&verdict=runs$/);
    await result("All").click();
    await reviews.getByRole("button", { name: "Sort feedback" }).filter({ hasText: "Newest first" }).click();
    await reviews.getByText("jo", { exact: true }).waitFor();
    assert.equal(asked().at(-1), "limit=10&sort=oldest");
    await reviews.getByRole("button", { name: "Next page", exact: true }).click();
    await reviews.getByText("player11", { exact: true }).waitFor();
    const sofar = asked().length;
    await result("Doesn't run").click();
    await reviews.getByText("Stops at launch.").waitFor();
    await reviews.getByRole("button", { name: "Sort feedback" }).filter({ hasText: "Oldest first" }).click();
    await result("Major issues").click();
    await reviews.getByText("lin", { exact: true }).waitFor();
    assert.equal(asked().length, sofar, "every review was here");
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("an answer for the result chosen before is left out, and one that didn't come can be asked for again", async () => {
  const s = await buried();
  try {
    const { page, reviews, result, openReviews } = s;
    await openReviews();
    await reviews.getByText("player11", { exact: true }).waitFor();
    let answer;
    const answered = new Promise((done) => (answer = done));
    await page.route(/verdict=runs/, async (route) => (await answered, route.continue()));
    let down = true;
    await page.route(/verdict=broken/, (route) => (down ? route.fulfill({ status: 503, contentType: "application/json", body: "{}" }) : route.continue()));
    await result("Runs great").click();
    await reviews.getByRole("status", { name: "Loading player notes" }).waitFor();
    await result("Doesn't run").click();
    await reviews.getByText("Couldn't load reviews right now").waitFor();
    down = false;
    await reviews.getByRole("button", { name: "Try again" }).click();
    await reviews.getByText("Stops at launch.").waitFor();
    const late = page.waitForResponse(/verdict=runs/);
    answer();
    await (await late).finished();
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r))));
    assert.equal(await reviews.locator("article.review").count(), 1);
    await reviews.getByText("Stops at launch.").waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("with a site that doesn't know results or the oldest first yet, the loaded reviews are filtered and sorted, with Load more for the rest", async () => {
  const s = await buried({ prepare: (api) => api.setOldReviews() });
  try {
    const { page, reviews, result, openReviews } = s;
    await openReviews();
    await reviews.getByRole("button", { name: "Sort feedback" }).filter({ hasText: "Newest first" }).click();
    await reviews.getByRole("button", { name: "Sort feedback" }).filter({ hasText: "Oldest first" }).waitFor();
    await reviews.locator("article.review").first().getByText("player2", { exact: true }).waitFor();
    assert.equal(await reviews.getByText("Couldn't load reviews right now").count(), 0);
    await result("Doesn't run").click();
    await reviews.getByText("No loaded reviews match these filters yet.").waitFor();
    assert.equal(await page.getByText("Nobody has shared how it runs yet").count(), 0);
    await reviews.getByRole("button", { name: "Load more reviews" }).click();
    await reviews.getByText("Stops at launch.").waitFor();
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});
