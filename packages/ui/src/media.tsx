/**
 * Shared YouTube media gallery for Quiver Launcher and quiverlauncher.com.
 * Shows lazy thumbnails until played, one player active at a time, with kind filters.
 */
import { useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ExternalLink, Film, Maximize2, Play } from "lucide-react";
import type { MessageDescriptor } from "@lingui/core";
import { msg, t } from "@lingui/core/macro";
import { MEDIA_KINDS, type MediaKind, type MediaVideo } from "@quiverlauncher/api";
import { i18n } from "@quiverlauncher/i18n";

export const MEDIA_KIND_LABELS: Record<MediaKind, MessageDescriptor> = {
  trailer: msg({ message: "Trailer", comment: "A kind of video" }),
  gameplay: msg({ message: "Gameplay", comment: "A kind of video" }),
  review: msg({ message: "Review", comment: "A kind of video" }),
  other: msg({ message: "Other", comment: "A kind of video" }),
};

const UNTITLED_VIDEO: Record<MediaKind, MessageDescriptor> = {
  trailer: msg`Trailer video`,
  gameplay: msg`Gameplay video`,
  review: msg`Review video`,
  other: msg`Other video`,
};

/** The video's YouTube thumbnail, which needs no player loaded. */
export const thumbnailUrl = (youtubeId: string) => `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;

/** The video on YouTube itself, at its start time. */
export const youtubeUrl = (video: MediaVideo) => `https://www.youtube.com/watch?v=${video.youtubeId}${video.start ? `&t=${video.start}s` : ""}`;

/** Privacy-enhanced YouTube embed URL (default for web; desktop can pass its own relay URL). */
export function youtubeNoCookieEmbedUrl(video: MediaVideo) {
  const params = new URLSearchParams({ autoplay: "1", rel: "0" });
  if (video.start) params.set("start", String(video.start));
  return `https://www.youtube-nocookie.com/embed/${video.youtubeId}?${params}`;
}

export function MediaGallery({
  videos,
  embedUrl = youtubeNoCookieEmbedUrl,
  externalLink = true,
  heroFirst = true,
  onPlay,
}: {
  videos: MediaVideo[];
  /** Custom embed URL builder (e.g. desktop launcher relay). Defaults to youtube-nocookie.com. */
  embedUrl?: (video: MediaVideo) => string;
  /** Open YouTube link in a new tab (`target="_blank" rel="noreferrer"`). */
  externalLink?: boolean;
  /** Span the first video across both columns on desktop. */
  heroFirst?: boolean;
  /** Optional analytics callback fired when the user clicks play on a thumbnail. */
  onPlay?: (video: MediaVideo, index: number) => void;
}) {
  const [kind, setKind] = useState<MediaKind | "all">("all");
  const [playing, setPlaying] = useState<number | null>(null);
  const kinds = MEDIA_KINDS.filter((k) => videos.some((v) => v.kind === k));
  const shown = videos.map((video, index) => ({ video, index })).filter(({ video }) => kind === "all" || video.kind === kind);

  return (
    <section className="media-section flex flex-col gap-4" aria-label={t`Media`}>
      {kinds.length > 1 && (
        <div className="media-filters flex flex-wrap gap-1.5" role="group" aria-label={t`Show videos`}>
          {(["all", ...kinds] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] transition-colors ${
                kind === k
                  ? "border-chip-line bg-chip-bg font-medium text-chip-fg"
                  : "border-line bg-raised text-text-2 hover:text-strong"
              }`}
            >
              {k === "all" ? t({ message: "All", comment: "Shows videos of every kind" }) : i18n._(MEDIA_KIND_LABELS[k])}
              <span className="tab-count">{k === "all" ? videos.length : videos.filter((v) => v.kind === k).length}</span>
            </button>
          ))}
        </div>
      )}
      <div className="media-grid grid grid-cols-1 gap-4 md:grid-cols-2">
        {shown.map(({ video, index }, pos) => {
          const kindName = i18n._(MEDIA_KIND_LABELS[video.kind]);
          const name = video.title || i18n._(UNTITLED_VIDEO[video.kind]);
          return (
            <figure
              className={`media-card panel m-0 overflow-hidden rounded-xl border border-line bg-panel p-0 ${heroFirst && pos === 0 ? "md:col-span-2" : ""}`}
              key={index}
            >
              <div className="media-frame relative aspect-video bg-black">
                {playing === index ? (
                  <iframe
                    className="absolute inset-0 h-full w-full border-0"
                    src={embedUrl(video)}
                    title={name}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                  />
                ) : (
                  <button
                    type="button"
                    className="media-play group absolute inset-0 h-full w-full cursor-pointer border-0 bg-transparent p-0 focus-visible:rounded-t-xl focus-visible:-outline-offset-3"
                    aria-label={t`Play ${name}`}
                    onClick={() => {
                      setPlaying(index);
                      onPlay?.(video, index);
                    }}
                  >
                    <img className="block h-full w-full object-cover" src={thumbnailUrl(video.youtubeId)} alt="" loading="lazy" />
                    <span
                      className="media-play-icon absolute top-1/2 left-1/2 grid h-[42px] w-[60px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-xl bg-black/75 text-white transition-colors group-hover:bg-[#e62117] group-focus-visible:bg-[#e62117]"
                      aria-hidden="true"
                    >
                      <Play size={22} fill="currentColor" />
                    </span>
                  </button>
                )}
              </div>
              <figcaption className="flex items-center gap-2.5 px-3.5 py-3 text-[13px]">
                <span className={`media-kind ${video.kind} shrink-0 rounded border border-chip-line bg-chip-bg px-2 py-0.5 text-[11px] font-medium text-chip-fg`}>
                  {kindName}
                </span>
                {video.title && <span className="media-title min-w-0 truncate text-strong">{video.title}</span>}
                <a
                  className="text-link media-youtube ml-auto inline-flex shrink-0 items-center gap-1 text-link no-underline hover:underline"
                  href={youtubeUrl(video)}
                  {...(externalLink ? { target: "_blank", rel: "noreferrer" } : {})}
                >
                  YouTube <ExternalLink size={12} aria-hidden="true" />
                </a>
              </figcaption>
            </figure>
          );
        })}
      </div>
    </section>
  );
}

/**
 * Compact right-rail Media card for Overview sidebars.
 * Keeps chrome ultra-slim (~32px header/footer) so artwork/video thumbnails stay prominent,
 * uses manual-only slide controls (zero auto-cycling), and lets the player watch inline or expand.
 */
export function MediaRailCard({
  videos,
  embedUrl = youtubeNoCookieEmbedUrl,
  externalLink = true,
  onPlay,
  onExpand,
  playInExpanded = false,
  className = "",
}: {
  videos: MediaVideo[];
  embedUrl?: (video: MediaVideo) => string;
  externalLink?: boolean;
  onPlay?: (video: MediaVideo, index: number) => void;
  /** Optional callback to open the full media theater/gallery in a wider modal/lightbox. */
  onExpand?: (index: number, autoPlay?: boolean) => void;
  /** When true (and `onExpand` is provided), clicking Play opens the wide modal immediately instead of playing inside the narrow rail. */
  playInExpanded?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(true);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  if (!videos.length) return null;
  const safeIndex = Math.min(index, videos.length - 1);
  const video = videos[safeIndex]!;
  const kindName = i18n._(MEDIA_KIND_LABELS[video.kind]);
  const name = video.title || i18n._(UNTITLED_VIDEO[video.kind]);
  const go = (next: number) => {
    setPlaying(false);
    setIndex((next + videos.length) % videos.length);
  };

  return (
    <section
      className={`media-rail-card overflow-hidden rounded-xl border border-line bg-panel p-0 ${className}`.trim()}
      aria-label={t`Media`}
    >
      {open && (
        <div className="media-frame relative aspect-video w-full bg-black">
          {playing ? (
            <iframe
              className="absolute inset-0 h-full w-full border-0"
              src={embedUrl(video)}
              title={name}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          ) : (
            <button
              type="button"
              className="media-play group absolute inset-0 h-full w-full cursor-pointer border-0 bg-transparent p-0 focus-visible:-outline-offset-3"
              aria-label={t`Play ${name}`}
              onClick={() => {
                if (playInExpanded && onExpand) {
                  onPlay?.(video, safeIndex);
                  onExpand(safeIndex, true);
                  return;
                }
                setPlaying(true);
                onPlay?.(video, safeIndex);
              }}
            >
              <img className="block h-full w-full object-cover" src={thumbnailUrl(video.youtubeId)} alt="" loading="lazy" />
              <span
                className="media-play-icon absolute top-1/2 left-1/2 grid h-10 w-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-xl bg-black/75 text-white shadow-lg transition-colors group-hover:bg-[#e62117] group-focus-visible:bg-[#e62117]"
                aria-hidden="true"
              >
                <Play size={18} fill="currentColor" />
              </span>
            </button>
          )}
        </div>
      )}
      <div className="flex items-center gap-1.5 px-3 py-2 text-xs">
        <button
          type="button"
          aria-expanded={open}
          title={name}
          onClick={() => {
            if (open) setPlaying(false);
            setOpen((v) => !v);
          }}
          className="inline-flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left text-[11px] font-semibold tracking-[0.06em] text-muted uppercase hover:text-strong"
        >
          <Film size={13} className="shrink-0" aria-hidden="true" />
          <span className="shrink-0">{t`Media`}</span>
          {open && videos.length === 1 && (
            <span className="ml-0.5 truncate font-normal tracking-normal text-text-2 normal-case">
              {kindName}
              {video.title ? ` · ${video.title}` : ""}
            </span>
          )}
        </button>
        {open && videos.length > 1 && (
          <div className="inline-flex shrink-0 items-center gap-0.5" role="group" aria-label={t`Choose video`}>
            <button
              type="button"
              aria-label={t`Previous video`}
              onClick={() => go(safeIndex - 1)}
              className="grid size-6 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-field-hover hover:text-strong"
            >
              <ChevronLeft size={14} aria-hidden="true" />
            </button>
            <span className="px-0.5 text-[11px] font-medium tabular-nums text-muted">
              {safeIndex + 1}/{videos.length}
            </span>
            <button
              type="button"
              aria-label={t`Next video`}
              onClick={() => go(safeIndex + 1)}
              className="grid size-6 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-field-hover hover:text-strong"
            >
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        )}
        {onExpand && (
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              onExpand(safeIndex, false);
            }}
            aria-label={t`Open full media gallery`}
            title={t`Open full media gallery`}
            className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-field-hover hover:text-strong"
          >
            <Maximize2 size={12} aria-hidden="true" />
          </button>
        )}
        {!onExpand && (
          <a
            className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-link no-underline hover:underline"
            href={youtubeUrl(video)}
            {...(externalLink ? { target: "_blank", rel: "noreferrer" } : {})}
          >
            YouTube <ExternalLink size={11} aria-hidden="true" />
          </a>
        )}
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? t`Collapse media` : t`Expand media`}
          onClick={() => {
            if (open) setPlaying(false);
            setOpen((v) => !v);
          }}
          className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-field-hover hover:text-strong"
        >
          <ChevronDown size={14} className={`transition-transform duration-150 ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

/**
 * Spacious theater player for wide modal lightboxes:
 * keeps the active video full-width (so YouTube's volume, seek, and quality controls work smoothly)
 * with a clean clickable thumbnail strip below when multiple videos exist.
 */
export function MediaTheater({
  videos,
  initialIndex = 0,
  autoPlay = false,
  embedUrl = youtubeNoCookieEmbedUrl,
  externalLink = true,
  onPlay,
}: {
  videos: MediaVideo[];
  initialIndex?: number;
  autoPlay?: boolean;
  embedUrl?: (video: MediaVideo) => string;
  externalLink?: boolean;
  onPlay?: (video: MediaVideo, index: number) => void;
}) {
  const [selected, setSelected] = useState(() => Math.min(Math.max(0, initialIndex), Math.max(0, videos.length - 1)));
  const [playing, setPlaying] = useState(autoPlay);
  if (!videos.length) return null;
  const active = videos[selected]!;
  const activeKind = i18n._(MEDIA_KIND_LABELS[active.kind]);
  const activeName = active.title || i18n._(UNTITLED_VIDEO[active.kind]);

  const selectVideo = (index: number) => {
    setSelected(index);
    setPlaying(true);
    onPlay?.(videos[index]!, index);
  };

  return (
    <section className="media-theater flex flex-col gap-3.5" aria-label={t`Media`}>
      <figure className="m-0 overflow-hidden rounded-xl border border-line bg-panel">
        <div className="media-frame relative aspect-video w-full bg-black">
          {playing ? (
            <iframe
              key={`${active.youtubeId}:${active.start ?? 0}`}
              className="absolute inset-0 h-full w-full border-0"
              src={embedUrl(active)}
              title={activeName}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          ) : (
            <button
              type="button"
              className="media-play group absolute inset-0 h-full w-full cursor-pointer border-0 bg-transparent p-0 focus-visible:-outline-offset-3"
              aria-label={t`Play ${activeName}`}
              onClick={() => {
                setPlaying(true);
                onPlay?.(active, selected);
              }}
            >
              <img className="block h-full w-full object-cover" src={thumbnailUrl(active.youtubeId)} alt="" />
              <span
                className="media-play-icon absolute top-1/2 left-1/2 grid h-[52px] w-[74px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-2xl bg-black/75 text-white shadow-xl transition-colors group-hover:bg-[#e62117] group-focus-visible:bg-[#e62117]"
                aria-hidden="true"
              >
                <Play size={26} fill="currentColor" />
              </span>
            </button>
          )}
        </div>
        <figcaption className="flex flex-wrap items-center gap-2.5 px-4 py-3 text-[13px]">
          <span className={`media-kind ${active.kind} shrink-0 rounded border border-chip-line bg-chip-bg px-2 py-0.5 text-[11px] font-medium text-chip-fg`}>
            {activeKind}
          </span>
          {active.title && <span className="media-title min-w-0 flex-1 truncate font-medium text-strong">{active.title}</span>}
          <a
            className="text-link media-youtube ml-auto inline-flex shrink-0 items-center gap-1 text-link no-underline hover:underline"
            href={youtubeUrl(active)}
            {...(externalLink ? { target: "_blank", rel: "noreferrer" } : {})}
          >
            YouTube <ExternalLink size={12} aria-hidden="true" />
          </a>
        </figcaption>
      </figure>

      {videos.length > 1 && (
        // content-start: macOS 14's WebKit otherwise stretches the rows to a height it takes from the window.
        <div className="grid grid-cols-2 content-start gap-2.5 sm:grid-cols-3 md:grid-cols-4" role="listbox" aria-label={t`Choose video`}>
          {videos.map((v, i) => {
            const isCurrent = i === selected;
            const kindLabel = i18n._(MEDIA_KIND_LABELS[v.kind]);
            const label = v.title || i18n._(UNTITLED_VIDEO[v.kind]);
            return (
              <button
                key={`${v.youtubeId}-${i}`}
                type="button"
                role="option"
                aria-selected={isCurrent}
                onClick={() => selectVideo(i)}
                className={`group flex flex-col overflow-hidden rounded-lg border bg-panel text-left transition-colors ${
                  isCurrent ? "border-accent ring-1 ring-accent" : "border-line hover:border-line-strong"
                }`}
              >
                <div className="relative aspect-video w-full overflow-hidden bg-black">
                  <img className="block size-full object-cover" src={thumbnailUrl(v.youtubeId)} alt="" loading="lazy" />
                  <span
                    className={`absolute inset-0 grid place-items-center transition-colors ${
                      isCurrent ? "bg-black/25" : "bg-black/15 group-hover:bg-black/35"
                    }`}
                    aria-hidden="true"
                  >
                    <span className="grid size-7 place-items-center rounded-full bg-black/75 text-white">
                      <Play size={12} fill="currentColor" />
                    </span>
                  </span>
                </div>
                <div className="flex flex-col gap-0.5 px-2 py-1.5">
                  <span className="truncate text-[11px] font-medium text-strong" title={label}>
                    {v.title || kindLabel}
                  </span>
                  <span className="text-[10px] text-muted">{kindLabel}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
