/**
 * End-to-end tests for animated Library layout switching (Grid <-> List):
 * - Switching layouts fades the old view out, swaps while hidden, and fades the new view in.
 * - The old layout must never fade back in before the new layout appears (even with many cards
 *   calling `useLibraryView()` simultaneously).
 * - Rapidly toggling back mid-fade restores opacity cleanly without stranding `data-library-swap`.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { openApp, stop } from "./app.js";

after(() => stop());

const state = {
  library: [
    { id: "entry_test-port", slug: "test-port", addedAt: 3 },
    { id: "entry_tampered-port", slug: "tampered-port", addedAt: 2 },
    { id: "entry_test-remake", slug: "test-remake", addedAt: 1 },
  ],
  collections: [],
};

test("switching between Grid and List fades out, swaps to the new layout, and fades the new layout in", async () => {
  const s = await openApp({ state, motion: true });
  const { page } = s;
  try {
    await page.locator(".library-grid article[data-slug='test-port']").waitFor();
    // Connect a controller so the bottom hint bar (.pad-hints) is shown and tested during layout swaps.
    await s.emit("pads", ["Xbox Controller"]);
    await page.locator(".pad-hints").waitFor();

    // Record opacity & mounted layout both on every DOM/style mutation (deterministic even on slow CI runners)
    // and on every animation frame while switching.
    const startWatch = () =>
      page.evaluate(() => {
        window.__swapEvents = [];
        window.__swapWatching = true;
        const inlineOpacityZero = (sel) => {
          const el = document.querySelector(sel);
          if (!el) return false;
          for (let cur = el; cur && cur !== document.documentElement; cur = cur.parentElement) {
            if (cur.style.opacity === "0") return true;
          }
          return false;
        };
        const computedOpacity = (sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          let o = 1;
          for (let cur = el; cur && cur !== document.documentElement; cur = cur.parentElement) {
            o *= parseFloat(getComputedStyle(cur).opacity || "1");
          }
          return o;
        };
        const snap = (source) => {
          window.__swapEvents.push({
            source,
            hasGrid: Boolean(document.querySelector(".library-grid")),
            hasSidebar: Boolean(document.querySelector(".library-sidebar")),
            gridFadingOut: inlineOpacityZero(".library-grid"),
            sidebarFadingOut: inlineOpacityZero(".library-sidebar"),
            hintsFadingOut: inlineOpacityZero(".pad-hints"),
            gridOpacity: computedOpacity(".library-grid"),
            sidebarOpacity: computedOpacity(".library-sidebar"),
            swapAttr: document.documentElement.hasAttribute("data-library-swap"),
          });
        };
        const observer = new MutationObserver(() => snap("mutation"));
        observer.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["style", "data-library-swap"],
          childList: true,
          subtree: true,
        });
        window.__swapObserver = observer;
        const tick = () => {
          snap("raf");
          if (window.__swapWatching) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });

    const stopWatch = () =>
      page.evaluate(() => {
        window.__swapWatching = false;
        window.__swapObserver?.disconnect();
        return window.__swapEvents;
      });

    // Grid -> List
    await startWatch();
    await page.locator(".topbar").getByRole("button", { name: /^List\b/ }).click();
    await page.locator(".library-sidebar").waitFor();
    await s.until(async () =>
      page.evaluate(() => {
        const el = document.querySelector(".library-sidebar");
        if (!el || document.documentElement.hasAttribute("data-library-swap")) return false;
        let o = 1;
        for (let cur = el; cur && cur !== document.documentElement; cur = cur.parentElement) {
          o *= parseFloat(getComputedStyle(cur).opacity || "1");
        }
        return o > 0.99;
      }),
    );
    const toListEvents = await stopWatch();

    // Grid must enter fade-out (inline opacity: 0) before List mounts, and once fading out must never
    // clear its opacity back to visible while still mounted.
    const gridFadeIdx = toListEvents.findIndex((e) => e.hasGrid && !e.hasSidebar && e.gridFadingOut);
    assert.ok(gridFadeIdx >= 0, "expected Grid to start fading out before swapping to List");
    const gridCameBack = toListEvents
      .slice(gridFadeIdx)
      .some((e) => e.hasGrid && !e.hasSidebar && !e.gridFadingOut && !e.swapAttr);
    assert.equal(gridCameBack, false, "Grid must not fade back in before switching to List");

    // List -> Grid
    await startWatch();
    await page.locator(".topbar").getByRole("button", { name: /^Grid\b/ }).click();
    await page.locator(".library-grid").waitFor();
    await s.until(async () =>
      page.evaluate(() => {
        const el = document.querySelector(".library-grid");
        if (!el || document.documentElement.hasAttribute("data-library-swap")) return false;
        let o = 1;
        for (let cur = el; cur && cur !== document.documentElement; cur = cur.parentElement) {
          o *= parseFloat(getComputedStyle(cur).opacity || "1");
        }
        return o > 0.99;
      }),
    );
    const toGridEvents = await stopWatch();

    const sidebarFadeIdx = toGridEvents.findIndex((e) => e.hasSidebar && !e.hasGrid && e.sidebarFadingOut);
    assert.ok(sidebarFadeIdx >= 0, "expected List to start fading out before swapping to Grid");
    assert.ok(toGridEvents.some((e) => e.hintsFadingOut), "expected controller hint bar (.pad-hints) to fade out during List -> Grid swap");
    const sidebarCameBack = toGridEvents
      .slice(sidebarFadeIdx)
      .some((e) => e.hasSidebar && !e.hasGrid && !e.sidebarFadingOut && !e.swapAttr);
    assert.equal(sidebarCameBack, false, "List must not fade back in before switching to Grid");
    const hintsLeftInGrid = await page.locator(".pad-hints").evaluate((el) => Math.round(el.getBoundingClientRect().left));
    assert.equal(hintsLeftInGrid, 0, "controller hint bar should span full width in Grid view");

    // Rapid toggle back mid-fade (Grid -> List -> Grid within 60ms) restores Grid at full opacity.
    await page.locator(".topbar").getByRole("button", { name: /^List\b/ }).click();
    await new Promise((r) => setTimeout(r, 60));
    await page.locator(".topbar").getByRole("button", { name: /^Grid\b/ }).click();
    await s.until(async () =>
      page.evaluate(() => {
        const el = document.querySelector(".library-grid");
        if (!el || document.documentElement.hasAttribute("data-library-swap")) return false;
        let o = 1;
        for (let cur = el; cur && cur !== document.documentElement; cur = cur.parentElement) {
          o *= parseFloat(getComputedStyle(cur).opacity || "1");
        }
        return o > 0.99;
      }),
    );
  } finally {
    await s.close();
  }
});
