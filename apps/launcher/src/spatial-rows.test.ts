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

/** Two shelves, each a title row with See all beside the title, over four cards. */
const shelves = () => {
  const shelf = (n: number, y: number) => `<section ${box(`shelf${n}`, 0, y, 800, 340)}>
      <header ${box(`head${n}`, 0, y, 800, 32)}><h2 ${box(`title${n}`, 0, y, 120, 32)}></h2><button ${box(`all${n}`, 134, y + 4, 60, 24)}></button></header>
      <div ${box(`cards${n}`, 0, y + 44, 800, 296)}>${[0, 1, 2, 3].map((i) => `<article ${box(`card${n}${i}`, i * 200, y + 44, 180, 296)}><button ${box(`open${n}${i}`, i * 200, y + 44, 180, 270)}></button></article>`).join("")}</div>
    </section>`;
  document.body.innerHTML = `<main data-box="0 0 800 800">${shelf(1, 0)}${shelf(2, 370)}</main>`;
};

test.each([
  ["Down", "open13", "down", "open23"],
  ["Down", "open12", "down", "open22"],
  ["Up", "open23", "up", "open13"],
  ["Up", "open22", "up", "open12"],
] as const)("%s from a shelf's card (%s) keeps the column, past the title row's See all", (_, from, direction, to) => {
  shelves();
  expect(press(from, direction)).toBe(to);
});

test("See all, straight ahead of the first card, is still a stop on the way", () => {
  shelves();
  expect(press("open10", "down")).toBe("all2");
  expect(press("all2", "down")).toBe("open20");
  expect(press("open20", "up")).toBe("all2");
  expect(press("all2", "up")).toBe("open10");
});

test.each([
  ["above", "down"],
  ["below", "up"],
] as const)("of a row's side buttons, from %s it: the closest sideways, whatever their heights", (from, direction) => {
  // The far button starts a pixel higher and ends a pixel lower than the near one.
  document.body.innerHTML = `<main data-box="0 0 600 400">
    <button ${box("above", 10, 0, 40, 24)}></button>
    <div ${box("list", 0, 60, 600, 50)}><div ${box("row", 0, 60, 600, 50)}><button ${box("far", 556, 69, 34, 32)}></button><button ${box("near", 460, 70, 90, 30)}></button></div></div>
    <button ${box("below", 10, 160, 40, 24)}></button>
  </main>`;
  expect(press(from, direction)).toBe("near");
});

test.each([
  ["above", "down"],
  ["below", "up"],
] as const)("a row with a control straight ahead, from %s it: goes to that, not to a taller one at the side", (from, direction) => {
  document.body.innerHTML = `<main data-box="0 0 600 400">
    <button ${box("above", 10, 0, 40, 24)}></button>
    <div ${box("row", 0, 60, 600, 50)}><input ${box("tick", 10, 77, 16, 16)}><button ${box("side", 460, 62, 90, 46)}></button></div>
    <button ${box("below", 10, 160, 40, 24)}></button>
  </main>`;
  expect(press(from, direction)).toBe("tick");
});
