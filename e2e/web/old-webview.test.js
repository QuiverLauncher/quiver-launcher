/**
 * Webviews older than Chromium 111 (an Android 13 handheld's built-in WebView 109, issue 860) can't draw
 * `color-mix()`, so they get the stylesheet's fallbacks: what's written before each `@supports (color: color-mix(in
 * lab, red, red))` block. This takes those blocks out of the page, which then looks as it would there.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { openApp } from "./app.js";

/** Removes every `@supports (color: color-mix(…))` rule, at any depth, from the page's stylesheets; returns how many. */
function dropColorMix() {
  let dropped = 0;
  const walk = (holder) => {
    for (let i = holder.cssRules.length - 1; i >= 0; i--) {
      const rule = holder.cssRules[i];
      if (rule instanceof CSSSupportsRule && /color-mix\(\s*in\s+lab/i.test(rule.conditionText)) {
        holder.deleteRule(i);
        dropped++;
      } else if (rule.cssRules) walk(rule);
    }
  };
  for (const sheet of document.styleSheets) walk(sheet);
  return dropped;
}

test("without color-mix(), the focus box stays see-through and Sign in keeps its panel colour (issue 860)", async () => {
  const own = await openApp();
  try {
    const dropped = await own.page.evaluate(dropColorMix);
    assert.ok(dropped > 50, `the stylesheet has its color-mix() blocks (${dropped})`);
    await own.page.getByRole("button", { name: /^Discover/ }).first().click();
    await own.page.locator(".entry-card").first().waitFor();
    await own.page.keyboard.press("ArrowDown");
    await own.page.keyboard.press("ArrowDown");
    await own.until(() => own.page.evaluate(() => !document.querySelector(".pad-halo")?.classList.contains("off")));

    const looks = await own.page.evaluate(() => {
      const colour = (el, prop) => getComputedStyle(el)[prop];
      const probe = document.body.appendChild(document.createElement("i"));
      probe.style.color = "var(--panel)";
      const panel = getComputedStyle(probe).color;
      probe.style.color = "var(--accent)";
      const accent = getComputedStyle(probe).color;
      probe.remove();
      const signIn = document.querySelector(".account-sign-in");
      return { halo: colour(document.querySelector(".pad-halo"), "backgroundColor"), signIn: colour(signIn, "backgroundColor"), panel, accent };
    });
    // Before, both were the accent colour at full strength: a solid block over the selected card, and a blank square.
    assert.notEqual(looks.halo, looks.accent, "the focus box isn't filled with the accent colour");
    assert.equal(looks.halo, "rgba(0, 0, 0, 0)", "the focus box's faint fill falls back to none");
    assert.notEqual(looks.signIn, looks.accent, "Sign in isn't an accent square");
    assert.equal(looks.signIn, looks.panel, "Sign in falls back to the panel colour under its tint");
    assert.deepEqual(own.errors, []);
  } finally {
    await own.close();
  }
});

test("a Discover card's cover fills the card's width, whatever a button lines up its children by on its own", async () => {
  const own = await openApp();
  try {
    await own.page.getByRole("button", { name: /^Discover/ }).first().click();
    const open = own.page.locator(".entry-card.box .card-open").first();
    await open.waitFor();
    // Chromium before 113 gave a button `align-items: flex-start` in its own stylesheet, which shrank the cover to a few
    // pixels. The same rule here, in a layer ahead of all of the launcher's, stands in for it.
    const sizes = await open.evaluate((el) => {
      const ua = document.createElement("style");
      ua.textContent = "@layer old-webview { button { align-items: flex-start; } }";
      document.head.prepend(ua);
      return { open: el.getBoundingClientRect().width, cover: el.querySelector(".card-cover").getBoundingClientRect().width, align: getComputedStyle(el).alignItems };
    });
    assert.equal(sizes.align, "normal", "the launcher sets buttons back to today's default");
    assert.ok(Math.abs(sizes.cover - sizes.open) < 1, `cover ${sizes.cover}px wide in a ${sizes.open}px card`);
  } finally {
    await own.close();
  }
});
