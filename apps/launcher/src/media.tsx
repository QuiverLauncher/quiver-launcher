import { useState } from "react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { Film, X } from "lucide-react";
import type { MediaVideo } from "@quiverlauncher/api";
import { MEDIA_KIND_LABELS, MediaRailCard, MediaTheater, thumbnailUrl, youtubeUrl } from "@quiverlauncher/ui/media";
import { DIALOG_TITLE_CLASS, Dialog } from "./library";
import { track } from "./telemetry";

export { MEDIA_KIND_LABELS, thumbnailUrl, youtubeUrl };

/** Default starting playback volume (0–100) requested from the YouTube embed relay. */
const DEFAULT_VIDEO_VOLUME = 65;

/**
 * YouTube's privacy-enhanced player, through the website's page for it:
 * YouTube only plays for a page that says which site it's on, and the
 * launcher's own page can't (tauri:// on macOS and Linux).
 */
export const embedUrl = (video: MediaVideo) => {
  const params = new URLSearchParams({ vol: String(DEFAULT_VIDEO_VOLUME) });
  if (video.start) params.set("start", String(video.start));
  return `https://quiverlauncher.com/embed/youtube/${video.youtubeId}?${params}`;
};

/**
 * An app's videos in the Overview right rail, shared with the website via @quiverlauncher/ui/media:
 * slim thumbnail carousel in the narrow rail; clicking Play or Expand opens a spacious theater lightbox
 * (~960px wide) so YouTube's volume slider, scrubber, and overlays work comfortably.
 */
export function MediaCard({ videos, slug, name }: { videos: MediaVideo[]; slug: string; name: string }) {
  const [theater, setTheater] = useState<{ index: number; autoPlay: boolean } | null>(null);
  if (!videos.length) return null;
  return (
    <>
      <MediaRailCard
        videos={videos}
        embedUrl={embedUrl}
        externalLink={false}
        playInExpanded
        onPlay={(video, index) => track("media_played", { slug, kind: video.kind, position: index + 1 })}
        onExpand={(index, autoPlay = false) => setTheater({ index, autoPlay })}
      />
      {theater && (
        <Dialog
          label={t`${name} media`}
          size="wide"
          className="w-[min(960px,94vw)]"
          onClose={() => setTheater(null)}
          over
        >
          <div className="detail-body flex flex-col gap-4 px-5 pt-4 pb-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className={`${DIALOG_TITLE_CLASS} m-0`}>
                <Film size={18} className="text-accent" aria-hidden="true" />
                <span>
                  <Trans>{name} media</Trans>
                </span>
              </h2>
              <button
                type="button"
                aria-label={t`Close`}
                onClick={() => setTheater(null)}
                className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-field hover:text-strong"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <MediaTheater
              videos={videos}
              initialIndex={theater.index}
              autoPlay={theater.autoPlay}
              embedUrl={embedUrl}
              externalLink={false}
              onPlay={(video, index) => track("media_played", { slug, kind: video.kind, position: index + 1 })}
            />
          </div>
        </Dialog>
      )}
    </>
  );
}
