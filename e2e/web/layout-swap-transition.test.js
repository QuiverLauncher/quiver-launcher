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

    // Record opacity & mounted layout on every animation frame while switching.
    const startWatch = () =>
      page.evaluate(() => {
        window.__swapFrames = [];
        window.__swapWatching = true;
        const opacityOf = (sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          let o = 1;
          for (let cur = el; cur && cur !== document.documentElement; cur = cur.parentElement) {
            o *= parseFloat(getComputedStyle(cur).opacity || "1");
          }
          return o;
        };
        const tick = () => {
          window.__swapFrames.push({
            hasGrid: Boolean(document.querySelector(".library-grid")),
            hasSidebar: Boolean(document.querySelector(".library-sidebar")),
            gridOpacity: opacityOf(".library-grid"),
            sidebarOpacity: opacityOf(".library-sidebar"),
            swapAttr: document.documentElement.hasAttribute("data-library-swap"),
          });
          if (window.__swapWatching) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });

    const stopWatch = () =>
      page.evaluate(() => {
        window.__swapWatching = false;
        return window.__swapFrames;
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
    const toListFrames = await stopWatch();

    // Once Grid drops below 0.5 opacity during fade-out, Grid must never rise back above 0.5 before unmounting.
    const firstDimGrid = toListFrames.findIndex((f) => f.hasGrid && f.gridOpacity !== null && f.gridOpacity < 0.5);
    assert.ok(firstDimGrid >= 0, "expected Grid to fade out before swapping to List");
    const gridCameBack = toListFrames.slice(firstDimGrid).some((f) => f.hasGrid && f.gridOpacity !== null && f.gridOpacity > 0.5);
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
    const toGridFrames = await stopWatch();

    const firstDimSidebar = toGridFrames.findIndex((f) => f.hasSidebar && f.sidebarOpacity !== null && f.sidebarOpacity < 0.5);
    assert.ok(firstDimSidebar >= 0, "expected List to fade out before swapping to Grid");
    const sidebarCameBack = toGridFrames.slice(firstDimSidebar).some((f) => f.hasSidebar && f.sidebarOpacity !== null && f.sidebarOpacity > 0.5);
    assert.equal(sidebarCameBack, false, "List must not fade back in before switching to Grid");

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
