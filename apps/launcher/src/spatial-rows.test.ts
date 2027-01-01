// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from "vitest";
import { move } from "./spatial";

vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));
vi.mock("./native", () => ({ native: {} }));

// jsdom has no layout: each element says where it is in data-box="left top width height".
beforeEach(() => {
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const [x, y, w, h] = (this.getAttribute("data-box") ?? "0 0 0 0").split(" ").map(Number);
    return new DOMRect(x, y, w, h);
  };
  Element.prototype.getClientRects = function (this: Element) {
    return (this.hasAttribute("data-box") ? [this.getBoundingClientRect()] : []) as unknown as DOMRectList;
  };
});

const box = (id: string, x: number, y: number, w: number, h: number) => `data-box="${x} ${y} ${w} ${h}" id="${id}"`;
const press = (from: string, direction: "up" | "down" | "left" | "right") => {
  document.getElementById(from)!.focus();
  move(direction);
  return document.activeElement?.id;
};

test("Down from a toggle over a list goes to the first item's button, at the list's right end, not past the list", () => {
  document.body.innerHTML = `<main data-box="0 0 600 800">
    <div ${box("head", 0, 0, 600, 40)}><button ${box("toggle", 10, 5, 40, 24)}></button></div>
    <div ${box("list", 0, 60, 600, 260)}>
      <div ${box("row1", 0, 60, 600, 50)}><span ${box("main1", 0, 60, 400, 50)}></span><div ${box("acts1", 460, 70, 130, 30)}><button ${box("restore1", 460, 70, 90, 30)}></button><button ${box("trash1", 556, 70, 30, 30)}></button></div></div>
      <div ${box("row2", 0, 116, 600, 50)}><div ${box("acts2", 460, 126, 130, 30)}><button ${box("restore2", 460, 126, 90, 30)}></button><button ${box("trash2", 556, 126, 30, 30)}></button></div></div>
    </div>
    <button ${box("below", 0, 340, 300, 30)}></button>
  </main>`;
  expect(press("toggle", "down")).toBe("restore1");
  expect(press("restore1", "down")).toBe("restore2");
  expect(press("restore2", "up")).toBe("restore1");
  expect(press("below", "up")).toBe("restore2");
});

test("a grid still goes straight down, not to the first card of the next row", () => {
  document.body.innerHTML = `<main data-box="0 0 600 800">
    <div ${box("row1", 0, 0, 600, 100)}><button ${box("a1", 0, 0, 180, 100)}></button><button ${box("a2", 200, 0, 180, 100)}></button><button ${box("a3", 400, 0, 180, 100)}></button></div>
    <div ${box("row2", 0, 120, 600, 100)}><button ${box("b1", 0, 120, 180, 100)}></button><button ${box("b2", 200, 120, 180, 100)}></button><button ${box("b3", 400, 120, 180, 100)}></button></div>
  </main>`;
  expect(press("a2", "down")).toBe("b2");
  expect(press("a3", "down")).toBe("b3");
  expect(press("b3", "up")).toBe("a3");
});

test("side by side columns keep to their own column going down", () => {
  document.body.innerHTML = `<main data-box="0 0 600 800">
    <div ${box("left", 0, 0, 280, 400)}><button ${box("l1", 0, 0, 280, 30)}></button><button ${box("l2", 0, 100, 280, 30)}></button></div>
    <div ${box("right", 320, 0, 280, 400)}><div ${box("r1row", 320, 40, 280, 40)}><button ${box("r1", 320, 40, 280, 30)}></button></div></div>
  </main>`;
  // The right column's row isn't over l1, so it is no row of the column l1 is in.
  expect(press("l1", "down")).toBe("l2");
});
