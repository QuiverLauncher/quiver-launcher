/**
 * What a controller brings to every screen: the hints along the bottom, the focus's ring, and the shoulder buttons. (controller.js has what these share.)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { app, appPage, everything, home, open, page, pause, s, useSharedApp } from "./controller.js";
import * as reach from "../reach.js";

useSharedApp();

test("with a controller connected, the bottom says what its buttons do, as it labels them, and Settings hides it", async () => {
  // As gamepad.rs says a controller has come (and which), so it runs the same with none plugged in.
  const send = (event, payload) => app.execute((event, payload) => window.__TAURI_INTERNALS__.invoke("plugin:event|emit", { event, payload }), event, payload);
  const xbox = { kind: "xbox", south: "A", east: "B", west: "X", north: "Y" };
  // A PlayStation symbol is drawn (pad-glyph.tsx), not text.
  const hints = () => app.execute(() => [...document.querySelectorAll(".pad-hints > span:not([data-minor])")].map((s) => `${s.querySelector(".pad-symbol")?.dataset.symbol ?? ""} ${s.innerText}`.replace(/\s+/g, " ").trim()));
  await send("pads", ["Test pad"]);
  await send("pad-labels", xbox);
  await home();
  await open(".topbar nav button", { text: "Library" });
  await s.until(async () => (await hints()).length > 0);
  // On a library card: A plays it, Y opens its menu, X its page.
  await app.execute(() => document.querySelector(".library-tile .card-open").focus());
  await s.until(async () => (await hints()).join(", ").startsWith("A Play, Y More options, X Info page"));
  // On a catalog card: A opens it, Y opens its menu, X adds it, with that button showing X.
  await open("button", { text: "Discover" });
  await app.execute(() => document.querySelector('article[data-slug="tampered-port"] .card-open').focus());
  await s.until(async () => (await hints()).join(", ").startsWith("A Open, Y More options, X Add"));
  await s.until(() => app.execute(() => document.querySelector('article[data-slug="tampered-port"] .card-action .primary')?.getAttribute("data-pad-glyph") === "X"));
  await open(".topbar nav button", { text: "Library" });
  // It doesn't cover the page: the d-pad still gets everywhere, every move in sight above it.
  await everything("the library, with the hints");
  // In the List layout: only beside the list, which runs to the window's bottom.
  const layout = async (name) => {
    await open('button[aria-label="Library look"]');
    // Its sections open folded, one open at a time: Layout has Grid and List.
    await app.execute(() => [...document.querySelectorAll('.view-section-head[aria-expanded="false"]')].find((b) => b.textContent.trim() === "Layout")?.click());
    await pause(300);
    await app.execute((name) => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === name).focus(), name);
    await reach.press(app, "South");
    await reach.press(app, "East");
  };
  await layout("List");
  const at = () =>
    app.execute(() => {
      const side = document.querySelector(".library-sidebar").getBoundingClientRect();
      const top = document.querySelector(".topbar").getBoundingClientRect().height;
      return { bar: document.querySelector(".pad-hints").getBoundingClientRect().left, side: side.right, tall: side.height, room: document.documentElement.clientHeight - top };
    });
  await s.until(async () => {
    const { bar, side } = await at();
    return Math.abs(bar - side) < 2;
  });
  // As tall as the window under the top bar: not cut short for the hints.
  const { tall, room } = await at();
  assert.ok(Math.abs(tall - room) < 2, `the sidebar runs to the bottom (${tall} of ${room})`);
  // Its foot's strip and the hints beside it: their tops one line, once the page has scrolled the sidebar up under the top bar.
  await app.execute(() => document.querySelector(".shell > main").scrollTo(0, document.querySelector(".shell > main").scrollHeight));
  const tops = () => app.execute(() => [".library-sidebar .sidebar-foot", ".pad-hints"].map((s) => document.querySelector(s).getBoundingClientRect().top));
  await s.until(async () => {
    const [foot, hints] = await tops();
    return Math.abs(foot - hints) < 1.5;
  }, 5000).catch(async () => assert.fail(`the foot's top and the hints' top: ${(await tops()).join(" and ")}`));
  await app.execute(() => document.querySelector(".shell > main").scrollTo(0, 0));
  await everything("the sidebar layout, with the hints");
  await layout("Grid");
  // On a page: B goes back.
  assert.equal(await appPage(), "page: Test Port");
  await s.until(async () => (await hints()).includes("B Back"));
  // A PlayStation pad's labels.
  await send("pad-labels", { kind: "playstation", south: "Cross", east: "Circle", west: "Square", north: "Triangle" });
  await s.until(async () => (await hints()).some((h) => h.startsWith("✕ ")) && (await hints()).includes("○ Back"));
  // Settings › Controllers: its switch, with the controller, hides it and shows it again.
  await home();
  await open('button[aria-label="Settings"]');
  await open('nav[aria-label="Settings sections"] button', { text: "Navigation" });
  const showing = () => app.execute(() => Boolean(document.querySelector(".pad-hints")));
  await app.execute(() => [...document.querySelectorAll(".settings-pane label.toggle")].find((l) => l.textContent.includes("Show what the buttons do")).querySelector("input").focus());
  await reach.press(app, "South");
  await s.until(async () => !(await showing()));
  await reach.press(app, "South");
  await s.until(showing);
  // And none connected, none shown.
  await send("pads", []);
  await s.until(async () => !(await app.execute(() => Boolean(document.querySelector(".pad-hints")))));
});

test("after a mouse click, and back in front of other windows, a controller's focus has its ring", async () => {
  await home();
  const ringed = () => app.execute(() => document.activeElement?.matches(":focus-visible") ?? false);
  // A click with the mouse, then the d-pad: the browser alone would leave the ring off.
  await page.getByRole("button", { name: /^Discover ?\d*$/ }).click();
  await reach.press(app, "DPadDown");
  assert.ok(await ringed(), "the d-pad's focus shows after a click");
  // Back in front of other windows, as the controller left it: the ring the browser dropped comes back. A script's
  // focus after a ringed one keeps the ring in WebView2 and WebKitGTK alike, so this may not drop it; either way it shows after.
  await app.execute(() => {
    const at = document.activeElement;
    at.blur();
    at.focus();
  });
  const dropped = !(await ringed());
  await app.execute(() => window.dispatchEvent(new FocusEvent("focus")));
  assert.ok(await ringed(), dropped ? "the window's focus brings it back" : "the window's focus keeps it");
});

test("a keyboard's Left and Right stay in a single-line field at its ends, and Up and Down leave it; a Steam Deck's desktop d-pad leaves it from its ends", async () => {
  await open("button", { text: "Discover" });
  const search = page.getByRole("textbox", { name: "Search the catalog" });
  await search.fill("port");
  const stays = async (at, key) => {
    await search.evaluate((el, at) => (el.focus(), el.setSelectionRange(at, at)), at);
    await page.keyboard.press(key);
    return search.evaluate((el) => el === document.activeElement);
  };
  assert.ok(await stays(0, "ArrowLeft"), "Left from its start");
  assert.ok(await stays(4, "ArrowRight"), "Right from its end");
  for (const key of ["ArrowUp", "ArrowDown"]) assert.ok(!(await stays(2, key)), key);
  // There the d-pad comes as the arrow keys.
  await s.emit("pad-labels", { kind: "steam", south: "A", east: "B", west: "X", north: "Y", desktop: true, deckKeys: true });
  await page.evaluate(() => new Promise((r) => setTimeout(r)));
  for (const key of ["ArrowLeft", "ArrowRight"]) assert.ok(await stays(2, key), `${key} mid-text on a Deck`);
  assert.ok(!(await stays(0, "ArrowLeft")), "Left from its start on a Deck");
  assert.ok(!(await stays(4, "ArrowRight")), "Right from its end on a Deck");
  await s.emit("pad-labels", null);
  await search.fill("");
  await home();
});

test("outside TV mode, the shoulder buttons go between Library and Browse, as they do between TV mode's tabs", async () => {
  const showing = () => app.execute(() => document.querySelector('.topbar [data-tabs] [aria-current="page"]')?.innerText.trim() ?? "");
  assert.match(await showing(), /^Library/);
  await reach.press(app, "RightTrigger");
  await s.until(async () => /^Discover/.test(await showing()));
  await reach.press(app, "LeftTrigger");
  await s.until(async () => /^Library/.test(await showing()));
});

test("a PlayStation pad's four symbols are drawn the same size, on one line, wherever they show", async () => {
  await s.emit("pads", ["Test pad"]);
  await s.emit("pad-labels", { kind: "playstation", south: "Cross", east: "Circle", west: "Square", north: "Triangle" });
  const measure = (selector) =>
    app.execute(
      (selector) =>
        [...document.querySelectorAll(selector)].map((svg) => {
          const shape = svg.querySelector("path").getBoundingClientRect();
          const around = (svg.closest(".pad-glyph") ?? svg).getBoundingClientRect();
          return { symbol: svg.dataset.symbol, width: shape.width, height: shape.height, off: shape.top + shape.height / 2 - around.top - around.height / 2, ring: [around.width, around.height], middle: around.top + around.height / 2 };
        }),
      selector,
    );
  const alike = (found) => {
    const spread = (of) => Math.max(...found.map(of)) - Math.min(...found.map(of));
    const all = JSON.stringify(found);
    assert.ok(spread((f) => f.height) <= 0.5, `as tall as each other: ${all}`);
    // The triangle's a little wider, as it looks smaller than it is.
    assert.ok(spread((f) => f.width) <= 1.5, `as wide as each other: ${all}`);
    assert.ok(found.every((f) => f.height >= 7 && Math.abs(f.off) <= 1), `large enough, and in the middle: ${all}`);
    assert.ok(spread((f) => f.ring[0]) <= 0.5 && spread((f) => f.ring[1]) <= 0.5, `the same around each: ${all}`);
  };
  // The hints on a library card: Play, More options and Info page, in a line, each in a round ring.
  await app.execute(() => document.querySelector(".library-tile .card-open").focus());
  const inHints = () => measure(".pad-hints .pad-symbol");
  await s.until(async () => (await inHints()).map((f) => f.symbol).join("") === "✕△□").catch(async () => assert.fail(JSON.stringify(await inHints())));
  const hints = await inHints();
  alike(hints);
  assert.ok(hints.every((f) => Math.abs(f.ring[0] - f.ring[1]) <= 0.5 && Math.abs(f.middle - hints[0].middle) <= 0.5), `round, and in a line: ${JSON.stringify(hints)}`);
  // The mark on the button that Quick action presses: drawn in its ring, and text again for an Xbox pad's.
  await open("button", { text: "Discover" });
  await app.execute(() => document.querySelector('article[data-slug="tampered-port"] .card-open').focus());
  const mark = () =>
    app.execute(() => {
      const button = document.querySelector("[data-pad-glyph]");
      if (!button) return null;
      const after = getComputedStyle(button, "::after");
      return { symbol: button.dataset.padSymbol ?? "", content: after.content, drawn: /svg/.test(after.maskImage || after.webkitMaskImage), size: [after.width, after.height].join(" ") };
    });
  await s.until(async () => (await mark())?.symbol === "□");
  assert.deepEqual(await mark(), { symbol: "□", content: '""', drawn: true, size: "20px 20px" });
  await s.emit("pad-labels", { kind: "xbox", south: "A", east: "B", west: "X", north: "Y" });
  await s.until(async () => (await mark())?.symbol === "");
  const letter = await mark();
  assert.deepEqual([letter.content, letter.drawn], ['"X"', false]);
  // Settings' table of bindings has all four.
  await s.emit("pad-labels", { kind: "playstation", south: "Cross", east: "Circle", west: "Square", north: "Triangle" });
  await home();
  await open('button[aria-label="Settings"]');
  await open('nav[aria-label="Settings sections"] button', { text: "Navigation" });
  const inTable = () => measure("table.bindings .pad-symbol");
  await s.until(async () => new Set((await inTable()).map((f) => f.symbol)).size === 4);
  alike(await inTable());
});
