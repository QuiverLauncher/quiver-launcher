/**
 * End-to-end checks for PR #687 features: Simple (Single row) layout, Group options (single row groups, backgrounds,
 * shadows, right-click menu), and per-layout settings overrides in Settings.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(() => stop());

const now = Date.now();
const library = [
  { id: "entry_test-port", slug: "test-port", addedAt: now - 3000 },
  { id: "entry_test-remake", slug: "test-remake", addedAt: now - 2000 },
  { id: "entry_second-game", slug: "second-game", addedAt: now - 1000 },
];
const installs = {
  "entry_test-port": { dir: "/apps/test-port", version: "1.0.0", installedAt: now - 5000, lastPlayed: now - 4000, executables: ["test-port"] },
};

test("Simple layout grows one card at a time, shifts following cards, hides Group by, and toggles back via the top bar", async () => {
  const s = await openApp({ state: { library, installs } });
  const { page } = s;
  try {
    await page.locator(".library-grid .entry-card").first().waitFor();
    const rowButton = page.locator(".topbar .row-button");
    await rowButton.click();

    const row = page.locator(".group-row.bottom-row");
    await row.waitFor();
    assert.equal(await rowButton.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator('.library-bar button[aria-label^="Group by"]').count(), 0, "Group by is hidden in Simple layout");

    const cards = row.locator(".library-grid > .entry-card");
    assert.ok((await cards.count()) >= 2, "at least two cards in the row");
    await s.until(async () => (await cards.nth(0).getAttribute("data-grown")) !== null);
    assert.equal(await cards.nth(0).getAttribute("data-after-grown"), null);
    assert.notEqual(await cards.nth(1).getAttribute("data-after-grown"), null);

    // Focusing the second card grows it and clears data-after-grown on it.
    await cards.nth(1).locator(".card-open").focus();
    await s.until(async () => (await cards.nth(1).getAttribute("data-grown")) !== null);
    assert.equal(await cards.nth(0).getAttribute("data-grown"), null);
    assert.equal(await cards.nth(1).getAttribute("data-after-grown"), null);
    if ((await cards.count()) >= 3) assert.notEqual(await cards.nth(2).getAttribute("data-after-grown"), null);

    // Clicking the Simple top bar button again returns to Grid.
    await rowButton.click();
    await row.waitFor({ state: "detached" });
    assert.equal(await rowButton.getAttribute("aria-pressed"), "false");
  } finally {
    await s.close();
  }

  // With box art at 1920x1080, un-grown cards keep their normal ~168px base width and the active card visibly grows over them.
  const sBox = await openApp({ width: 1920, height: 1080, state: { library, installs, settings: { library: { layout: "row", image: "box" } } } });
  try {
    const row = sBox.page.locator(".group-row.bottom-row");
    await row.locator(".library-grid > .entry-card").first().waitFor();
    const cards = row.locator(".library-grid > .entry-card");
    await sBox.until(async () => (await cards.nth(0).getAttribute("data-grown")) !== null);
    // Its growing is a transition that openApp's still style doesn't stop (app.css's is !important), and it moves on only
    // as frames are drawn: on a busy runner it can still be at its start after any set time, so wait for the size itself.
    let grownBox, otherBox;
    const grownLarger = async () => {
      [grownBox, otherBox] = await Promise.all([cards.nth(0).boundingBox(), cards.nth(1).boundingBox()]);
      return Boolean(grownBox && otherBox) && grownBox.width >= otherBox.width * 1.3;
    };
    await sBox.until(grownLarger).catch(() => assert.fail(`grown box card (${grownBox?.width}px) is visibly larger than un-grown (${otherBox?.width}px)`));
    assert.ok(otherBox.width <= 200, `un-grown box card kept base width (${otherBox.width}px)`);
  } finally {
    await sBox.close();
  }
});

test("Simple layout grows the first card however late its details come, and leaves a card the player picked grown", async () => {
  const s = await openApp({ state: { library, installs, settings: { library: { layout: "row", image: "box" } } } });
  const { page } = s;
  try {
    const cards = page.locator(".group-row.bottom-row .library-grid > .entry-card");
    const grown = () => cards.evaluateAll((all) => all.map((card) => card.hasAttribute("data-grown")));
    const focused = () => cards.evaluateAll((all) => all.map((card) => card.contains(document.activeElement)));
    const second = cards.filter({ hasText: "Test Remake" });
    const connect = async () => {
      await s.emit("pads", ["Xbox Controller"]);
      await s.until(async () => (await focused()).join() === "true");
    };
    // What happens while the second card is there alone, and whether that's the player picking it. `focus`: where the
    // focus is after, the same card as the grown one, or on none.
    const cases = [
      { name: "nothing", picks: false, focus: false, act: async () => {} },
      { name: "a controller there, which the app gives the focus", picks: false, focus: true, act: connect },
      { name: "the window back in front with the app's focus as it was", picks: false, focus: true, act: async () => {
        await connect();
        await page.evaluate(() => {
          // As it comes back without its ring.
          const at = document.activeElement;
          at.blur();
          at.focus({ focusVisible: false });
          window.dispatchEvent(new Event("focus"));
        });
      } },
      { name: "a controller's press on the card that's grown already", picks: true, focus: true, act: async () => (await connect(), await s.tap("DPadRight")) },
      { name: "a controller's move away and back to it", picks: true, focus: true, act: async () => {
        await connect();
        // The first press only shows where the focus is.
        await s.tap("DPadRight");
        await s.tap("DPadUp");
        await s.until(async () => (await focused()).join() === "false");
        await s.tap("DPadDown");
        await s.until(async () => (await focused()).join() === "true");
      } },
      { name: "the keys' focus", picks: true, focus: true, act: () => second.locator(".card-open").focus() },
      { name: "the mouse on it, the focus the app's", picks: true, focus: true, act: async () => (await connect(), await second.hover()) },
    ];
    // Nothing kept from the page before, cleared before the app starts: Discover's lists are (browse-memory.ts), and
    // brought the first card in with no request to hold.
    await page.addInitScript(() => localStorage.clear());
    // One route for every case, not one each: with requests still finishing as a route is taken off, Playwright can
    // empty its list of routes again after the next one's on. Nothing was held then, and both cards came at once.
    let held;
    await page.route(/\/api\/v1\/(?!apps\/test-remake$)/, async (route) => {
      await held;
      await route.continue();
    });
    for (const { name, picks, focus, act } of cases) {
      // Opened again with the first card's app answered last: nothing but the second's own details till then, as what
      // the app looks up ahead (the page of the game that has the focus, Discover's lists) has the first's in it too.
      let answer;
      held = new Promise((resolve) => (answer = resolve));
      await page.mouse.move(0, 0);
      await page.reload();
      await s.until(async () => (await grown()).join() === "true");
      await act();
      answer();
      await s.until(async () => (await cards.count()) === 2);
      assert.deepEqual(await grown(), [!picks, picks], `after ${name}, the ${picks ? "second card stays" : "first card is"} grown`);
      assert.deepEqual(await focused(), focus ? [!picks, picks] : [false, false], `after ${name}, the focus is ${focus ? "on the grown card" : "on neither"}`);
    }
    await page.unrouteAll({ behavior: "wait" });
  } finally {
    await s.close();
  }
});

// More cards than a wide window's row shows, Continue playing's banner and the "1 update available." notice both showing (the install is older than the release).
const crowded = { library: [...library, ...Array.from({ length: 12 }, (_, i) => ({ id: `entry_app-${i + 1}`, slug: `app-${i + 1}`, addedAt: now - 9000 - i }))], installs: { "entry_test-port": { ...installs["entry_test-port"], version: "0.1.0" } }, settings: { library: { layout: "row" } } };
const CARDS = ".group-row.bottom-row .library-grid > .entry-card";
/** The page's scroll, and where its second card is against what shows of the page. */
const rowPage = (page) =>
  page.evaluate((cards) => {
    const view = document.querySelector(".shell > main");
    const box = view.getBoundingClientRect();
    const card = document.querySelectorAll(cards)[1].getBoundingClientRect();
    return { top: view.scrollTop, whole: card.top >= box.top && card.bottom <= box.bottom, slid: document.querySelector(".bottom-row .library-grid").scrollLeft };
  }, CARDS);
const openCrowded = async (width, height) => {
  const s = await openApp({ width, height, state: crowded, prepare: (api) => api.addApps(12) });
  await s.page.locator(CARDS).nth(1).waitFor();
  await s.page.getByText("1 update available.").first().waitFor();
  await s.page.locator(".banner-slides, .continue").first().waitFor();
  return s;
};

for (const [width, height] of [[960, 600], [760, 500], [1280, 800]]) {
  test(`Simple layout at ${width}x${height}, a banner and a notice over the cards: the page scrolls to them`, async () => {
    const s = await openCrowded(width, height);
    const { page } = s;
    try {
      const whole = async () => (await rowPage(page)).whole;
      const toTop = async () => {
        await page.evaluate(() => (document.querySelector(".shell > main").scrollTop = 0));
        await s.until(async () => !(await whole()));
      };
      await s.until(async () => !(await whole()));

      // The wheel, over the cards: down to them, and there it stays.
      await page.mouse.move(width / 2, height - 20);
      await page.mouse.wheel(0, 600);
      await s.until(whole);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      assert.ok(await whole(), "the page stays where the wheel left it");

      // Its scrollbar, dragged.
      await toTop();
      const bar = await page.locator(".page-scrollbar").boundingBox();
      await page.mouse.move(bar.x + bar.width / 2, bar.y + 20);
      await page.mouse.down();
      await page.mouse.move(bar.x + bar.width / 2, height, { steps: 4 });
      await page.mouse.up();
      await s.until(whole);

      // The keys: the card they go to in full view.
      await toTop();
      await page.locator(CARDS).first().locator(".card-open").focus();
      await page.keyboard.press("ArrowRight");
      await s.until(whole);

      // A controller: still in view as its hints come at the foot of the page, and Down brings it back.
      await s.emit("pads", ["Xbox Controller"]);
      await page.locator(".pad-hints").waitFor();
      await s.until(whole);
      await toTop();
      await s.tap("DPadDown");
      await s.until(whole);

      // A window it all fits in again: back at the top.
      await page.setViewportSize({ width: 1280, height: 1000 });
      await s.until(async () => (await rowPage(page)).top === 0 && (await whole()));
      assert.deepEqual(s.errors, []);
    } finally {
      await s.close();
    }
  });
}

test("Simple layout in a window it all fits: the page doesn't scroll, and the wheel slides the row", async () => {
  const s = await openCrowded(1280, 1000);
  const { page } = s;
  try {
    await s.until(async () => (await rowPage(page)).whole);
    await page.mouse.move(640, 900);
    await page.mouse.wheel(0, 600);
    await s.until(async () => (await rowPage(page)).slid > 0);
    assert.equal((await rowPage(page)).top, 0, "the wheel leaves the page where it is");
    await page.evaluate(() => (document.querySelector(".shell > main").scrollTop = 20));
    await s.until(async () => (await rowPage(page)).top === 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.close();
  }
});

test("Group options: left-click toggles Console grouping with its word in the search bar, right-click opens options for single row groups, backgrounds and shadows", async () => {
  const s = await openApp({ state: { library, installs } });
  const { page } = s;
  try {
    await page.locator(".library-grid .entry-card").first().waitFor();
    const groupBtn = page.locator('.library-bar .search button[aria-label="Group by"]');
    // Left-click turns groups on (Console by default) and shows the grouping word in the search bar.
    await groupBtn.click();

    await page.locator(".console-section").first().waitFor();
    assert.match((await page.locator(".library-bar .group-cluster .group-word").textContent()) ?? "", /Console/);
    // New groupings start folded; expand the first group so its cards and row render.
    await page.locator(".console-section > h2 > .section-fold").first().click();

    // Right-clicking the group button opens the Group options menu.
    await page.locator(".library-bar .group-cluster .group-by-toggle > button").click({ button: "right" });
    const panel = page.locator(".menu.group-by-panel");
    await panel.waitFor();

    await panel.getByRole("checkbox", { name: "Single row groups" }).click();
    await s.until(async () => (await page.locator(".console-section > .group-row").count()) > 0);

    await panel.getByRole("checkbox", { name: "Group backgrounds" }).click();
    await s.until(async () => (await page.locator(".console-section.boxed").count()) > 0);

    await panel.getByRole("checkbox", { name: "Group shadows" }).click();
    await s.until(async () => (await page.locator(".console-section.boxed.shadowed").count()) > 0);
  } finally {
    await s.close();
  }
});

test("Per-layout settings in Settings → Navigation let Simple override Mouse horizontal scrolling without changing Global", async () => {
  const s = await openApp({ state: { library, installs } });
  const { page } = s;
  try {
    await page.locator(".topbar button[aria-label='Settings']").click();
    await page.locator(".settings-nav").waitFor();
    await page.locator('.settings-nav button', { hasText: "Navigation" }).click();

    // Open Mouse if folded (3-column or 2-column folded mode).
    const mouseSide = page.locator(".settings-side-item", { hasText: "Mouse" });
    if (await mouseSide.count()) await mouseSide.first().click();
    else {
      const mouseHead = page.locator('section[aria-label="Mouse"] > h3');
      if ((await mouseHead.getAttribute("aria-expanded")) === "false") await mouseHead.click();
    }

    const picker = page.locator('.layout-pick[aria-label="Settings for"]');
    await picker.waitFor();

    // Pick Simple in the per-layout picker and set Card by card.
    const simpleBtn = picker.locator('button[aria-label*="Simple"]');
    await simpleBtn.click();
    assert.equal(await simpleBtn.getAttribute("aria-pressed"), "true");

    const cardByCard = page.locator(".settings-pane .segmented button", { hasText: "Card by card" });
    const entireRow = page.locator(".settings-pane .segmented button", { hasText: "Entire row" });
    await cardByCard.click();
    assert.equal(await cardByCard.getAttribute("aria-pressed"), "true");
    await page.locator(".settings-pane .custom-dot").first().waitFor();

    // Switching back to Global leaves Global on Entire row.
    const globalBtn = picker.locator('button[aria-label*="Global"]');
    await globalBtn.click();
    assert.equal(await entireRow.getAttribute("aria-pressed"), "true");
    assert.equal(await cardByCard.getAttribute("aria-pressed"), "false");
  } finally {
    await s.close();
  }
});

test("Grid view with top playlists keeps clear spacing between playlists (+ button), search bar, and library tools at 1280px and 1920px", async () => {
  const collections = [
    { key: "favorites", name: "Favorites", tags: [], consoles: [], apps: ["entry_test-port"], order: 0 },
    { key: "n64-classics", name: "N64 Classics", tags: [], consoles: [], apps: ["entry_test-remake"], order: 1 },
    { key: "weekend", name: "Weekend", tags: [], consoles: [], apps: ["entry_second-game"], order: 2 },
  ];
  for (const width of [1280, 1440, 1920]) {
    const s = await openApp({
      width,
      height: 800,
      state: { library, installs, collections, settings: { library: { playlists: "top", searchSize: 2 } } },
    });
    const { page } = s;
    try {
      await page.locator(".library-grid .entry-card").first().waitFor();
      const playlists = page.locator(".library-bar > nav.playlists");
      const addBtn = playlists.locator('button[aria-label="Add a playlist"]');
      const search = page.locator(".library-bar > .search-row > .search");
      const searchRow = page.locator(".library-bar > .search-row");
      const tools = page.locator(".library-bar > .library-tools");

      await playlists.waitFor();
      await addBtn.waitFor();
      await search.waitFor();
      await tools.waitFor();

      const [plBox, addBox, searchBox, rowBox, toolsBox] = await Promise.all([
        playlists.boundingBox(),
        addBtn.boundingBox(),
        search.boundingBox(),
        searchRow.boundingBox(),
        tools.boundingBox(),
      ]);
      assert.ok(plBox && addBox && searchBox && rowBox && toolsBox, `all bar elements measured at ${width}px`);

      // The playlists container and its + button must stay inside their column and clearly left of the search bar (>= 8px gap).
      assert.ok(addBox.x + addBox.width <= plBox.x + plBox.width + 2, `at ${width}px: + button right (${addBox.x + addBox.width}) overflowed playlists (${plBox.x + plBox.width})`);
      assert.ok(addBox.x + addBox.width <= rowBox.x - 8, `at ${width}px: + button right (${addBox.x + addBox.width}) overlaps search row left (${rowBox.x})`);
      assert.ok(addBox.x + addBox.width <= searchBox.x - 8, `at ${width}px: + button right (${addBox.x + addBox.width}) overlaps search left (${searchBox.x})`);
      assert.ok(plBox.x + plBox.width <= rowBox.x - 8, `at ${width}px: playlists right (${plBox.x + plBox.width}) overlaps search row left (${rowBox.x})`);
      // The search row must also stay clearly left of the right-hand library tools.
      assert.ok(rowBox.x + rowBox.width <= toolsBox.x - 8, `at ${width}px: search row right (${rowBox.x + rowBox.width}) overlaps tools left (${toolsBox.x})`);

      // Clicking the + button opens its menu cleanly (not intercepted by the search bar).
      await addBtn.click();
      await page.getByRole("menuitem", { name: "New playlist" }).waitFor();
      await page.keyboard.press("Escape");
    } finally {
      await s.close();
    }
  }
});

test("Background picture picker inside Library look stacks label over description with clean spacing from its button", async () => {
  const s = await openApp({ state: { library, installs, pickBackground: "/home/player/Pictures/missing-wallpaper.png" } });
  const { page } = s;
  try {
    await page.locator(".library-grid .entry-card").first().waitFor();
    await page.getByRole("button", { name: /^Library look/ }).first().click();
    const panel = page.locator(".menu.view-panel");
    await panel.waitFor();

    const bgHead = panel.locator('.view-section[data-section="background"] > .view-section-head');
    if ((await bgHead.getAttribute("aria-expanded")) !== "true") await bgHead.click();
    const bgBody = panel.locator('.view-section[data-section="background"] > .view-section-body');

    // Off hides irrelevant background controls.
    assert.equal(await bgBody.locator(".steam-row-line").count(), 0, "Picture controls hidden when Off");
    assert.equal(await bgBody.getByText("Opacity", { exact: true }).count(), 0, "Opacity hidden when Off");

    // Bubbles shows only Style, Opacity, Speed, Colour (no Picture / Blur colours).
    await bgBody.locator(".segmented button", { hasText: "Bubbles" }).click();
    await bgBody.getByText("Opacity", { exact: true }).waitFor();
    await bgBody.getByText("Speed", { exact: true }).waitFor();
    await bgBody.getByText("Colour", { exact: true }).waitFor();
    assert.equal(await bgBody.locator(".steam-row-line").count(), 0, "Picture controls hidden for Bubbles");
    assert.equal(await bgBody.getByText("Blur colours", { exact: true }).count(), 0, "Blur colours hidden for Bubbles");
    assert.equal(await bgBody.getByText("Blur", { exact: true }).count(), 0, "Picture Blur hidden for Bubbles");

    // Blurred shows Blur colours + Speed, and hides Speed when Banner is selected.
    await bgBody.locator(".segmented button", { hasText: "Blurred" }).click();
    await bgBody.getByText("Blur colours", { exact: true }).waitFor();
    assert.equal(await bgBody.getByText("Speed", { exact: true }).count(), 1, "Speed shown for Blurred Card/Auto");
    await bgBody.locator(".segmented button", { hasText: "Banner" }).click();
    assert.equal(await bgBody.getByText("Speed", { exact: true }).count(), 0, "Speed hidden for Blurred Banner");

    // Picture shows Picture file, Darken, Blur, and nothing overspills the container or footer.
    await bgBody.locator(".segmented button", { hasText: "Picture" }).click();
    assert.equal(await bgBody.getByText("Speed", { exact: true }).count(), 0, "Speed hidden for Picture");
    assert.equal(await bgBody.getByText("Colour", { exact: true }).count(), 0, "Colour hidden for Picture");

    const row = bgBody.locator(".steam-row-line");
    const name = row.locator(".option-name");
    const desc = row.locator(".option-description");
    const choose = row.locator(".music-buttons button").first();
    await name.waitFor();
    await desc.waitFor();
    await choose.waitFor();

    const [nameBox, descBox, textBox, btnBox, bodyBox, footerBox] = await Promise.all([
      name.boundingBox(),
      desc.boundingBox(),
      row.locator(".option-text").boundingBox(),
      choose.boundingBox(),
      bgBody.boundingBox(),
      panel.getByRole("button", { name: /Open in Settings/ }).boundingBox(),
    ]);
    assert.ok(nameBox && descBox && textBox && btnBox && bodyBox && footerBox, "background picker row boxes measured");
    // Container never overlaps the "Open in Settings" footer below it.
    assert.ok(bodyBox.y + bodyBox.height <= footerBox.y + 1, `Background container (${bodyBox.y + bodyBox.height}) overlapped footer (${footerBox.y})`);
    // Label ("Picture file") sits strictly above the description ("None chosen..."), never squished inline.
    assert.ok(nameBox.y + nameBox.height <= descBox.y + 1, `Picture file label (${nameBox.y + nameBox.height}) collided with description (${descBox.y})`);
    // Text block and Choose button never overlap (either cleanly side-by-side with gap or cleanly stacked).
    const sideBySide = textBox.x + textBox.width <= btnBox.x - 8;
    const stacked = textBox.y + textBox.height <= btnBox.y - 4;
    assert.ok(sideBySide || stacked, `option-text (${JSON.stringify(textBox)}) squished against button (${JSON.stringify(btnBox)})`);
  } finally {
    await s.close();
  }
});

test("Grid Spacing option scales card gap, search bar margin, and side panel gap, and Layout hides irrelevant options", async () => {
  const s = await openApp({ state: { library, installs, settings: { library: { playlists: "side" } } } });
  const { page } = s;
  try {
    await page.locator(".library-grid .entry-card").first().waitFor();
    await page.getByRole("button", { name: /^Library look/ }).first().click();
    const panel = page.locator(".menu.view-panel");
    await panel.waitFor();

    const layoutHead = panel.locator('.view-section[data-section="layout"] > .view-section-head');
    if ((await layoutHead.getAttribute("aria-expanded")) !== "true") await layoutHead.click();
    const layoutBody = panel.locator('.view-section[data-section="layout"] > .view-section-body');

    // Grid shows Spacing and hides Simple-only Scroll on arrow hover.
    await layoutBody.getByText("Spacing", { exact: true }).waitFor();
    assert.equal(await layoutBody.getByText("Scroll on arrow hover").count(), 0, "Simple-only option hidden in Grid");

    const measure = () =>
      page.evaluate(() => {
        const grid = document.querySelector(".library-grid");
        const bar = document.querySelector(".library-bar");
        const panelled = document.querySelector(".library-panelled");
        return {
          cardGap: parseFloat(getComputedStyle(grid).columnGap),
          barMb: parseFloat(getComputedStyle(bar).marginBottom),
          panelGap: parseFloat(getComputedStyle(panelled).columnGap),
        };
      });

    await layoutBody.locator(".segmented button", { hasText: "Compact" }).click();
    const compact = await measure();
    await layoutBody.locator(".segmented button", { hasText: "Normal" }).click();
    const normal = await measure();
    await layoutBody.locator(".segmented button", { hasText: "Comfortable" }).click();
    const comfortable = await measure();

    assert.ok(compact.cardGap < normal.cardGap && normal.cardGap < comfortable.cardGap, `expected card gap to grow: ${JSON.stringify({ compact, normal, comfortable })}`);
    assert.ok(compact.barMb < normal.barMb && normal.barMb < comfortable.barMb, `expected bar margin to grow: ${JSON.stringify({ compact, normal, comfortable })}`);
    assert.ok(compact.panelGap < normal.panelGap && normal.panelGap < comfortable.panelGap, `expected side panel gap to grow: ${JSON.stringify({ compact, normal, comfortable })}`);
  } finally {
    await s.close();
  }
});

test("Switching between Grid, Simple and List never calls set_min_size while the window is maximized", async () => {
  const s = await openApp({ maximized: true, state: { library, installs } });
  const { page } = s;
  try {
    await page.locator(".library-grid .entry-card").first().waitFor();
    await page.locator(".topbar .row-button").click();
    await page.locator(".group-row.bottom-row").waitFor();

    await page.locator(".topbar .layout-button").click();
    await page.locator(".library-sidebar").waitFor();

    await page.locator(".topbar .grid-button").click();
    await page.locator(".library-grid").waitFor();

    const minSizeCalls = await page.evaluate(() => window.__calls.filter((c) => c.cmd === "plugin:window|set_min_size"));
    assert.deepEqual(minSizeCalls, [], "set_min_size must not be called while the window is maximized");
  } finally {
    await s.close();
  }
});

test("Account shows by default, can be hidden and reordered in Settings → UI → Top Bar, and defaults keep backgrounds, hover blur and bottom scroll mask off", async () => {
  const s = await openApp({
    state: {
      library,
      installs,
      settings: { topBarHidden: ["tv"] },
    },
  });
  const { page } = s;
  try {
    await page.locator(".library-grid .entry-card").first().waitFor();

    // Account button is shown by default in the top bar.
    assert.equal(await page.locator(".topbar .account").isVisible(), true, "Account button shows by default in header");

    // Defaults: no blurred coloured background layer, no hover-blur on cards, and no bottom mask-image on cards.
    assert.equal(await page.locator(".library-background").count(), 0, "blurred background off by default");
    assert.equal(await page.locator(".library-grid.hover-blur").count(), 0, "card hover blur off by default");
    const cardMask = await page.locator(".library-grid > .entry-card").first().evaluate((el) => getComputedStyle(el).maskImage);
    assert.equal(cardMask, "none", "library cards have no intense bottom scroll mask");

    // Resizing the window keeps the UI live at full opacity with no jarring logo overlay.
    const resizeLogos = await page.evaluate(() => [...document.querySelectorAll('body > img[aria-hidden="true"]')].filter((el) => el.getAttribute("src")?.includes("quiver-icon")).length);
    assert.equal(resizeLogos, 0, "no resize logo overlay attached to body");
    await page.setViewportSize({ width: 1100, height: 760 });
    await page.waitForTimeout(50);
    const rootOpacity = await page.evaluate(() => Number(getComputedStyle(document.getElementById("root")).opacity));
    assert.equal(rootOpacity, 1, "resizing never fades the app to blank");
    await page.setViewportSize({ width: 1280, height: 800 });

    // Settings → UI → Top Bar lets the player hide Account, show it again, and reorder it.
    await page.locator(".topbar button[aria-label='Settings']").click();
    await page.locator(".settings-nav").waitFor();
    await page.locator('.settings-nav button[data-section="look"]').click();
    const topBarSide = page.locator(".settings-side-item", { hasText: "Top Bar" });
    if (await topBarSide.count()) await topBarSide.first().click();
    else {
      const topBarHead = page.locator('section[aria-label="Top Bar"] > h3');
      if ((await topBarHead.getAttribute("aria-expanded")) === "false") await topBarHead.click();
    }
    await page.locator(".top-bar-chips").waitFor();
    const accountChip = page.locator('.top-bar-chips .top-bar-chip[data-button="account"]');
    assert.equal(await accountChip.count(), 1, "Account chip is present for toggling and reordering");
    await accountChip.click();
    assert.equal(await page.locator(".topbar .account").count(), 0, "Clicking Account chip hides it from top bar");
    await accountChip.click();
    assert.equal(await page.locator(".topbar .account").isVisible(), true, "Clicking Account chip again restores it");
    assert.ok((await accountChip.getAttribute("class"))?.includes("on"), "Account chip is active again after restoring");

    // Reordering Account via keyboard moves it in the top bar (two ArrowRight steps cross the divider and Community).
    const indexOfAccount = () =>
      page.evaluate(() => [...document.querySelectorAll(".topbar > [data-topbar-item]")].findIndex((el) => el.dataset.topbarItem === "account"));
    const beforeIndex = await indexOfAccount();
    await accountChip.focus();
    await page.keyboard.press("ContextMenu");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    const afterIndex = await indexOfAccount();
    assert.ok(afterIndex > beforeIndex, `Account moved right in top bar (${beforeIndex} -> ${afterIndex})`);
    assert.equal(await page.locator('.top-bar-chips .top-bar-chip[data-button="tv"]').count(), 1, "Other buttons remain configurable");
  } finally {
    await s.close();
  }
});
