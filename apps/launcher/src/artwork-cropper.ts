/**
 * Pure crop & framing geometry for Quiver's 5 artwork slots (`box`, `cover`, `banner`, `logo`, `icon`).
 * All transforms are expressed in normalized frame-height units (frame height = 1, frame width = `aspect`)
 * so the interactive preview stage, miniature live preview, and exported canvas are 100% pixel-aligned.
 */
import type { ArtSlot } from "./custom-art";

export type SlotCropSpec = {
  width: number;
  height: number;
  aspect: number;
  preserveAlpha: boolean;
  defaultMode: "fill" | "fit";
};

export const SLOT_CROP_SPEC: Record<ArtSlot, SlotCropSpec> = {
  box: { width: 600, height: 900, aspect: 2 / 3, preserveAlpha: false, defaultMode: "fill" },
  cover: { width: 920, height: 430, aspect: 920 / 430, preserveAlpha: false, defaultMode: "fill" },
  banner: { width: 1920, height: 620, aspect: 1920 / 620, preserveAlpha: false, defaultMode: "fill" },
  logo: { width: 1200, height: 675, aspect: 16 / 9, preserveAlpha: true, defaultMode: "fit" },
  icon: { width: 512, height: 512, aspect: 1, preserveAlpha: true, defaultMode: "fit" },
};

export type CropTransform = {
  /** Image height in frame-height units (1 = image height equals frame height). */
  scale: number;
  /** Horizontal offset of image center from frame center, in frame-height units. */
  offsetX: number;
  /** Vertical offset of image center from frame center, in frame-height units. */
  offsetY: number;
};

/** Scale where the whole image fits inside the frame with zero clipping. */
export function fitScale(imgW: number, imgH: number, frameAspect: number): number {
  if (imgW <= 0 || imgH <= 0 || frameAspect <= 0) return 1;
  const imgAspect = imgW / imgH;
  return Math.min(1, frameAspect / imgAspect);
}

/** Scale where the image completely fills the frame with zero empty margins. */
export function fillScale(imgW: number, imgH: number, frameAspect: number): number {
  if (imgW <= 0 || imgH <= 0 || frameAspect <= 0) return 1;
  const imgAspect = imgW / imgH;
  return Math.max(1, frameAspect / imgAspect);
}

/** Minimum and maximum allowed scales for the zoom slider. */
export function scaleBounds(imgW: number, imgH: number, frameAspect: number): { min: number; max: number } {
  const fit = fitScale(imgW, imgH, frameAspect);
  const fill = fillScale(imgW, imgH, frameAspect);
  return { min: Math.max(0.15, fit * 0.6), max: Math.max(fill * 3.5, 4) };
}

/** Clamps scale and offsets so the image never disappears outside the crop frame. */
export function clampTransform(
  t: CropTransform,
  imgW: number,
  imgH: number,
  frameAspect: number,
): CropTransform {
  const imgAspect = imgW > 0 && imgH > 0 ? imgW / imgH : frameAspect;
  const { min, max } = scaleBounds(imgW, imgH, frameAspect);
  const scale = Math.min(max, Math.max(min, t.scale));
  const drawH = scale;
  const drawW = scale * imgAspect;
  const maxX = Math.abs(drawW - frameAspect) / 2;
  const maxY = Math.abs(drawH - 1) / 2;
  return {
    scale,
    offsetX: Math.min(maxX, Math.max(-maxX, t.offsetX)),
    offsetY: Math.min(maxY, Math.max(-maxY, t.offsetY)),
  };
}

/** Initial framing when a new image loads into a slot. */
export function initialTransform(imgW: number, imgH: number, slot: ArtSlot): CropTransform {
  const spec = SLOT_CROP_SPEC[slot];
  const scale = spec.defaultMode === "fit" ? fitScale(imgW, imgH, spec.aspect) : fillScale(imgW, imgH, spec.aspect);
  return { scale, offsetX: 0, offsetY: 0 };
}

/** Computes exact pixel placement of the image inside any frame box `(frameW, frameH)`. */
export function drawRect(
  t: CropTransform,
  imgW: number,
  imgH: number,
  frameW: number,
  frameH: number,
): { x: number; y: number; width: number; height: number } {
  const imgAspect = imgW > 0 && imgH > 0 ? imgW / imgH : frameW / Math.max(1, frameH);
  const height = t.scale * frameH;
  const width = height * imgAspect;
  const x = (frameW - width) / 2 + t.offsetX * frameH;
  const y = (frameH - height) / 2 + t.offsetY * frameH;
  return { x, y, width, height };
}

/**
 * Renders the framed image onto an offscreen canvas at the slot's crisp target resolution
 * and returns a PNG (when alpha should be preserved) or JPEG data URL.
 */
export function renderCroppedDataUrl(
  image: HTMLImageElement,
  transform: CropTransform,
  slot: ArtSlot,
): string {
  const spec = SLOT_CROP_SPEC[slot];
  const canvas = document.createElement("canvas");
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context is unavailable.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  if (!spec.preserveAlpha) {
    ctx.fillStyle = "#0b1220";
    ctx.fillRect(0, 0, spec.width, spec.height);
  }
  const rect = drawRect(transform, image.naturalWidth, image.naturalHeight, spec.width, spec.height);
  ctx.drawImage(image, rect.x, rect.y, rect.width, rect.height);
  return spec.preserveAlpha ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.92);
}
