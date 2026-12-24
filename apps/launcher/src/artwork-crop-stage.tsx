/**
 * Quiver-native interactive framing canvas for the right-hand Inspector column:
 * - Aspect-locked crop window with subtle rule-of-thirds guides while dragging
 * - Clean zoom stepper/slider, Fit / Fill / Center controls, and in-place Live Preview toggle
 * - Supports pointer drag-to-pan, mouse-wheel zoom, and transparent checkerboard for Logo/Icon
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { Crosshair, Eye, Maximize2, Minimize2, Minus, Move, Plus } from "lucide-react";
import type { ArtSlot } from "./custom-art";
import {
  SLOT_CROP_SPEC,
  clampTransform,
  drawRect,
  fillScale,
  fitScale,
  initialTransform,
  scaleBounds,
  type CropTransform,
} from "./artwork-cropper";

export type LoadedCropImage = {
  src: string;
  width: number;
  height: number;
  element: HTMLImageElement;
};

/** Computes the largest crop frame fitting cleanly inside the inspector stage box. */
function computeStageFrame(stageW: number, stageH: number, aspect: number): { width: number; height: number } {
  const padX = 20;
  const padTop = 36;
  const padBottom = 18;
  const availW = Math.max(72, stageW - padX * 2);
  const availH = Math.max(72, stageH - padTop - padBottom);
  if (availW / availH > aspect) {
    return { height: availH, width: availH * aspect };
  }
  return { width: availW, height: availW / aspect };
}

export function ArtworkCropStage({
  slot,
  src,
  fallbackSrc,
  loading,
  transform,
  previewing,
  onTogglePreview,
  onTransformChange,
  onImageReady,
  emptyHint,
}: {
  slot: ArtSlot;
  src?: string;
  fallbackSrc?: string;
  loading?: boolean;
  transform: CropTransform;
  previewing: boolean;
  onTogglePreview: () => void;
  onTransformChange: (next: CropTransform) => void;
  onImageReady?: (img: LoadedCropImage | null) => void;
  emptyHint: string;
}) {
  const spec = SLOT_CROP_SPEC[slot];
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 292, height: 320 });
  const [loaded, setLoaded] = useState<LoadedCropImage | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setStageSize({ width: r.width, height: r.height });
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const obs = new ResizeObserver(measure);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!src) {
      setLoaded(null);
      onImageReady?.(null);
      return;
    }
    let live = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (!live) return;
      const next: LoadedCropImage = {
        src,
        width: img.naturalWidth || spec.width,
        height: img.naturalHeight || spec.height,
        element: img,
      };
      setLoaded(next);
      onImageReady?.(next);
    };
    img.onerror = () => {
      if (!live) return;
      setLoaded(null);
      onImageReady?.(null);
    };
    img.src = src;
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, slot]);

  const frame = computeStageFrame(stageSize.width, stageSize.height, spec.aspect);
  const bounds = loaded ? scaleBounds(loaded.width, loaded.height, spec.aspect) : { min: 0.4, max: 3.5 };
  const clamped = loaded ? clampTransform(transform, loaded.width, loaded.height, spec.aspect) : transform;
  const imgRect = loaded ? drawRect(clamped, loaded.width, loaded.height, frame.width, frame.height) : null;
  const baseScale = loaded ? fillScale(loaded.width, loaded.height, spec.aspect) : 1;
  const zoomPct = Math.round((clamped.scale / Math.max(0.01, baseScale)) * 100);

  const update = (next: CropTransform) => {
    if (!loaded) return;
    onTransformChange(clampTransform(next, loaded.width, loaded.height, spec.aspect));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      {/* Tall interactive framing stage */}
      <div
        ref={stageRef}
        className={`relative min-h-[260px] w-full flex-1 overflow-hidden rounded-xl border border-line bg-bg select-none ${
          loaded && !previewing ? (dragging ? "cursor-grabbing" : "cursor-grab") : ""
        }`}
        onPointerDown={(e) => {
          if (!loaded || previewing || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          dragOrigin.current = { x: e.clientX, y: e.clientY, offsetX: clamped.offsetX, offsetY: clamped.offsetY };
        }}
        onPointerMove={(e) => {
          if (!dragging || !dragOrigin.current || !loaded) return;
          const dx = (e.clientX - dragOrigin.current.x) / frame.height;
          const dy = (e.clientY - dragOrigin.current.y) / frame.height;
          update({ scale: clamped.scale, offsetX: dragOrigin.current.offsetX + dx, offsetY: dragOrigin.current.offsetY + dy });
        }}
        onPointerUp={() => {
          setDragging(false);
          dragOrigin.current = null;
        }}
        onPointerCancel={() => {
          setDragging(false);
          dragOrigin.current = null;
        }}
        onWheel={(e) => {
          if (!loaded || previewing) return;
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.08 : 0.92;
          update({ ...clamped, scale: clamped.scale * factor });
        }}
      >
        {spec.preserveAlpha && (
          <div
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                "linear-gradient(45deg, var(--line-strong) 25%, transparent 25%), linear-gradient(-45deg, var(--line-strong) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, var(--line-strong) 75%), linear-gradient(-45deg, transparent 75%, var(--line-strong) 75%)",
              backgroundSize: "14px 14px",
              backgroundPosition: "0 0, 0 7px, 7px -7px, -7px 0px",
            }}
            aria-hidden="true"
          />
        )}

        {/* Crop frame */}
        <div
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ top: "calc(50% + 14px)", width: frame.width, height: frame.height }}
        >
          {loaded && imgRect ? (
            <img
              src={loaded.src}
              alt=""
              draggable={false}
              className="pointer-events-none absolute max-w-none select-none"
              style={{
                left: imgRect.x,
                top: imgRect.y,
                width: imgRect.width,
                height: imgRect.height,
              }}
            />
          ) : !loading && fallbackSrc ? (
            <img
              src={fallbackSrc}
              alt=""
              draggable={false}
              className={`pointer-events-none block size-full opacity-55 ${
                spec.preserveAlpha ? "object-contain p-2" : "object-cover"
              }`}
            />
          ) : null}

          <div
            className="pointer-events-none absolute inset-0 rounded-md border border-accent shadow-[0_0_0_9999px_rgba(7,12,22,0.62)]"
            aria-hidden="true"
          />

          {loaded && dragging && (
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              <div className="absolute inset-y-0 left-1/3 w-px bg-white/30" />
              <div className="absolute inset-y-0 left-2/3 w-px bg-white/30" />
              <div className="absolute inset-x-0 top-1/3 h-px bg-white/30" />
              <div className="absolute inset-x-0 top-2/3 h-px bg-white/30" />
            </div>
          )}

          {!loaded && !loading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-bg/55 px-3 text-center text-[11px] leading-snug text-text-2 backdrop-blur-[1px]">
              <Move size={15} className="text-accent" aria-hidden="true" />
              <span>{emptyHint}</span>
            </div>
          )}
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center bg-bg/75 text-xs font-medium text-strong">
              <Trans>Loading artwork…</Trans>
            </div>
          )}
        </div>

        {/* Top bar pills inside stage */}
        <span className="pointer-events-none absolute top-2 left-2 rounded-full border border-line bg-panel/85 px-2 py-0.5 text-[10px] font-medium tabular-nums text-muted backdrop-blur-md">
          {spec.width}×{spec.height}
        </span>
        <button
          type="button"
          aria-pressed={previewing}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onTogglePreview}
          className={`absolute top-2 right-2 inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold backdrop-blur-md transition-colors ${
            previewing
              ? "border-accent bg-accent text-on-accent"
              : "border-line-strong bg-panel/85 text-fg hover:border-accent hover:text-strong"
          }`}
        >
          <Eye size={12} aria-hidden="true" />
          <span>{previewing ? <Trans>Back to crop</Trans> : <Trans>Live preview</Trans>}</span>
        </button>
      </div>

      {/* Framing controls underneath the canvas (clean, never overlapping) */}
      <div className="flex flex-col gap-2 rounded-xl border border-line bg-bg/60 p-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!loaded}
            aria-label={t`Zoom out`}
            onClick={() => update({ ...clamped, scale: clamped.scale * 0.9 })}
            className="grid size-6 shrink-0 place-items-center rounded text-muted transition-colors hover:bg-field hover:text-strong disabled:opacity-40"
          >
            <Minus size={12} aria-hidden="true" />
          </button>
          <input
            type="range"
            aria-label={t`Zoom artwork`}
            min={bounds.min}
            max={bounds.max}
            step={0.01}
            value={clamped.scale}
            disabled={!loaded}
            onChange={(e) => update({ ...clamped, scale: Number(e.target.value) })}
            className="h-1 flex-1 cursor-pointer accent-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
          />
          <button
            type="button"
            disabled={!loaded}
            aria-label={t`Zoom in`}
            onClick={() => update({ ...clamped, scale: clamped.scale * 1.1 })}
            className="grid size-6 shrink-0 place-items-center rounded text-muted transition-colors hover:bg-field hover:text-strong disabled:opacity-40"
          >
            <Plus size={12} aria-hidden="true" />
          </button>
          <span className="w-9 shrink-0 text-right text-[11px] font-medium tabular-nums text-muted">
            {loaded ? `${zoomPct}%` : "—"}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={!loaded}
            onClick={() => loaded && update({ scale: fitScale(loaded.width, loaded.height, spec.aspect), offsetX: 0, offsetY: 0 })}
            className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-line bg-field px-2 text-[11px] font-medium text-fg transition-colors hover:bg-field-hover hover:text-strong disabled:opacity-40"
          >
            <Minimize2 size={11} aria-hidden="true" />
            <Trans>Fit</Trans>
          </button>
          <button
            type="button"
            disabled={!loaded}
            onClick={() => loaded && update({ scale: fillScale(loaded.width, loaded.height, spec.aspect), offsetX: 0, offsetY: 0 })}
            className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-line bg-field px-2 text-[11px] font-medium text-fg transition-colors hover:bg-field-hover hover:text-strong disabled:opacity-40"
          >
            <Maximize2 size={11} aria-hidden="true" />
            <Trans>Fill</Trans>
          </button>
          <button
            type="button"
            disabled={!loaded}
            onClick={() => loaded && update(initialTransform(loaded.width, loaded.height, slot))}
            className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-line bg-field px-2 text-[11px] font-medium text-fg transition-colors hover:bg-field-hover hover:text-strong disabled:opacity-40"
          >
            <Crosshair size={11} aria-hidden="true" />
            <Trans>Center</Trans>
          </button>
        </div>
      </div>
    </div>
  );
}
