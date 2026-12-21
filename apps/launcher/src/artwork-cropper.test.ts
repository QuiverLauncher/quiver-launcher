import { describe, expect, it } from "vitest";
import { clampTransform, drawRect, fillScale, fitScale, initialTransform } from "./artwork-cropper";

describe("artwork-cropper geometry", () => {
  it("computes fit and fill scales accurately for wide and tall sources", () => {
    // Wide 16:9 image inside a 2:3 portrait box frame
    const boxAspect = 2 / 3;
    expect(fillScale(1600, 900, boxAspect)).toBeCloseTo(1, 4);
    expect(fitScale(1600, 900, boxAspect)).toBeCloseTo(boxAspect / (16 / 9), 4);

    // Tall 2:3 image inside a wide 1920x620 banner frame
    const bannerAspect = 1920 / 620;
    expect(fitScale(600, 900, bannerAspect)).toBeCloseTo(1, 4);
    expect(fillScale(600, 900, bannerAspect)).toBeCloseTo(bannerAspect / (2 / 3), 4);
  });

  it("defaults photos to fill and logos/icons to fit", () => {
    const box = initialTransform(1600, 900, "box");
    expect(box.scale).toBeCloseTo(1, 4);
    expect(box.offsetX).toBe(0);
    expect(box.offsetY).toBe(0);

    const logo = initialTransform(1000, 1000, "logo");
    expect(logo.scale).toBeCloseTo(1, 4);

    const wideLogo = initialTransform(2000, 500, "logo");
    expect(wideLogo.scale).toBeLessThan(1);
  });

  it("clamps pan offsets so edges never pull away from a filled frame", () => {
    const aspect = 2 / 3;
    // 16:9 image filled vertically in 2:3 frame: width = 16/9, frame width = 2/3, max pan = (16/9 - 2/3)/2 = 5/9
    const clamped = clampTransform({ scale: 1, offsetX: 5, offsetY: -5 }, 1600, 900, aspect);
    expect(clamped.offsetX).toBeCloseTo(5 / 9, 4);
    expect(clamped.offsetY).toBeCloseTo(0, 4);
  });

  it("maps normalized transform identically across frame sizes", () => {
    const t = { scale: 1.5, offsetX: 0.1, offsetY: -0.05 };
    const small = drawRect(t, 1200, 1800, 200, 300);
    const exportRect = drawRect(t, 1200, 1800, 600, 900);
    expect(exportRect.x).toBeCloseTo(small.x * 3, 4);
    expect(exportRect.y).toBeCloseTo(small.y * 3, 4);
    expect(exportRect.width).toBeCloseTo(small.width * 3, 4);
    expect(exportRect.height).toBeCloseTo(small.height * 3, 4);
  });
});
