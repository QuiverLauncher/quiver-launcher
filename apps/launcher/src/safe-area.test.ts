// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, expect, test } from "vitest";
import { applySafeArea, startSafeArea } from "./safe-area";

const root = () => document.documentElement.style;
const bridge = (insets: unknown) => ((window as unknown as { quiverSafeArea?: unknown }).quiverSafeArea = { get: () => JSON.stringify(insets) });

afterEach(() => {
  delete (window as unknown as { quiverSafeArea?: unknown }).quiverSafeArea;
  document.documentElement.removeAttribute("style");
  Object.defineProperty(window, "devicePixelRatio", { value: 1, configurable: true });
});

test("without Android's bridge the variables stay app.css's env() defaults", () => {
  applySafeArea();
  expect(root().getPropertyValue("--safe-top")).toBe("");
});

test("Android's insets, in device pixels, become CSS pixels no smaller than the webview's own", () => {
  Object.defineProperty(window, "devicePixelRatio", { value: 2.625, configurable: true });
  bridge({ top: 63, right: 0, bottom: 126, left: "x" });
  applySafeArea();
  expect(root().getPropertyValue("--safe-top")).toBe("max(calc(env(safe-area-inset-top, 0px) / 1), 24px)");
  expect(root().getPropertyValue("--safe-bottom")).toBe("max(calc(env(safe-area-inset-bottom, 0px) / 1), 48px)");
  expect(root().getPropertyValue("--safe-left")).toBe("max(calc(env(safe-area-inset-left, 0px) / 1), 0px)");
});

test("a change Android sends is applied, and a broken answer is ignored", () => {
  bridge({ top: 24 });
  startSafeArea();
  bridge({ top: 0, right: 48 });
  window.dispatchEvent(new Event("quiver-safe-area"));
  expect(root().getPropertyValue("--safe-top")).toBe("max(calc(env(safe-area-inset-top, 0px) / 1), 0px)");
  expect(root().getPropertyValue("--safe-right")).toBe("max(calc(env(safe-area-inset-right, 0px) / 1), 48px)");
  (window as unknown as { quiverSafeArea: unknown }).quiverSafeArea = { get: () => "not json" };
  window.dispatchEvent(new Event("quiver-safe-area"));
  expect(root().getPropertyValue("--safe-right")).toBe("max(calc(env(safe-area-inset-right, 0px) / 1), 48px)");
});

test("at another interface size (html's zoom) the room is the bars' size on the screen", () => {
  Object.defineProperty(window, "devicePixelRatio", { value: 2, configurable: true });
  document.documentElement.style.setProperty("zoom", "0.5");
  bridge({ top: 48 });
  applySafeArea();
  expect(root().getPropertyValue("--safe-top")).toBe("max(calc(env(safe-area-inset-top, 0px) / 0.5), 48px)");
});

test("the launcher keeps clear of the system bars only through the --safe-* variables", () => {
  // A bare env(safe-area-inset-*) is 0 on older Android WebViews (issue 861): use var(--safe-top) and the rest.
  const dir = import.meta.dirname;
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => /\.(tsx?|css)$/.test(f) && !f.endsWith(".test.ts") && f !== "safe-area.ts");
  const bare = files.flatMap((f) =>
    readFileSync(resolve(dir, f), "utf8")
      .split(/\r?\n/)
      .flatMap((line, i) => (/env\(\s*safe-area-inset/.test(line) && !line.startsWith(":root {") ? [`${f}:${i + 1}`] : [])),
  );
  expect(bare).toEqual([]);
});
