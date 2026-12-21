// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { placeholderFits } from "./fitting-placeholder";

function inputWithWidth(clientWidth: number, paddingLeft = 0, paddingRight = 0) {
  const el = document.createElement("input");
  Object.defineProperty(el, "clientWidth", { value: clientWidth, configurable: true });
  el.style.paddingLeft = `${paddingLeft}px`;
  el.style.paddingRight = `${paddingRight}px`;
  return el;
}

describe("placeholderFits", () => {
  const measure = (text: string) => text.length * 8;

  it("returns true when text fits inside available width", () => {
    const el = inputWithWidth(180);
    expect(placeholderFits(el, "Search your library", measure)).toBe(true);
  });

  it("returns false when text exceeds available width after horizontal padding", () => {
    const el = inputWithWidth(140, 12, 12);
    expect(placeholderFits(el, "Search your library", measure)).toBe(false);
  });

  it("returns true when layout width is not yet measured (0px)", () => {
    const el = inputWithWidth(0);
    expect(placeholderFits(el, "Search your library", measure)).toBe(true);
  });
});
