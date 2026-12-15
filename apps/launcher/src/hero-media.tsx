import { t } from "@lingui/core/macro";
import type { Entry, MediaVideo } from "@quiverlauncher/api";
import { SourcedImage, cardSources, type ImageSource } from "@quiverlauncher/ui";
import { readmeImages } from "@quiverlauncher/ui/markdown";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Image as ImageIcon, Images, Telescope } from "lucide-react";
import { answer, appKey } from "./app-memory";
import { launcherHero } from "./discover";
import { thumbnailUrl } from "./media";
import { useLauncher } from "./store";
import { onLeftSide, openLeftPartsMenu } from "./info-left-parts";

/**
 * An app's pictures and videos, one after another: its own picture first (the banner's, or the cover's), then its
 * videos (playing, without sound), then pictures from its README, at most eight, each a few seconds, with little tabs
 * along the foot to pick one. The page's banner shows it when picked (right-click the banner); the cover box always.
 */

type Slide = { kind: "image"; src: string; first?: boolean } | { kind: "video"; video: MediaVideo };

const MAX = 8;
/** Pictures first, up to five (its own, then the README's), then videos. */
const PICTURES = 5;
/** The fewest pictures and videos it shows, topped up with other artwork when it has fewer. */
const MIN = 5;
const PICTURE_FOR = 3000;
const VIDEO_FOR = 7000;

/** Whether the page's banner shows its media, or its still picture (as ever, and at first). */
const BANNER_KEY = "app-banner-media";
const BANNER_CHANGED = "app-banner-media-now";
export function setBannerMedia(on: boolean) {
  try {
    if (on) localStorage.setItem(BANNER_KEY, "1");
    else localStorage.removeItem(BANNER_KEY);
  } catch {
    /* Kept until the window closes. */
  }
  window.dispatchEvent(new Event(BANNER_CHANGED));
}
export function useBannerMedia() {
  const [on, setOn] = useState(() => localStorage.getItem(BANNER_KEY) === "1");
  useEffect(() => {
    const now = () => setOn(localStorage.getItem(BANNER_KEY) === "1");
    window.addEventListener(BANNER_CHANGED, now);
    return () => window.removeEventListener(BANNER_CHANGED, now);
  }, []);
  return on;
}

/** A README picture worth showing big: not a badge, an icon or a drawing. */
const bigPicture = (url: string) => !/\.svg(\?|$)|shields\.io|badge|badgen|\/icons?\//i.test(url);

/**
 * YouTube's own privacy-enhanced player (not the website's page for it, which leaves the sound on), starting at once,
 * always muted, with nothing over it, over and over.
 */
const autoplayUrl = (video: MediaVideo) =>
  `https://www.youtube-nocookie.com/embed/${video.youtubeId}?autoplay=1&mute=1&controls=0&loop=1&playlist=${video.youtubeId}&modestbranding=1&playsinline=1${video.start ? `&start=${video.start}` : ""}`;

/** Cached aspect-ratio probes so repeated renders/mounts never re-download the same remote image. */
const imageProbes = new Map<string, Promise<string | null>>();

function probeNonSquare(src: string): Promise<string | null> {
  const cached = imageProbes.get(src);
  if (cached) return cached;
  const pending = new Promise<string | null>((done) => {
    const img = new Image();
    img.onload = () => {
      const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
      done(ratio > 0.8 && ratio < 1.25 ? null : src);
    };
    img.onerror = () => done(null);
    img.src = src;
  });
  imageProbes.set(src, pending);
  return pending;
}

/**
 * README pictures without square ones (about as wide as tall): those are its icon or logo, which the page already
 * shows elsewhere. Each is loaded once (cached) to learn its shape; one that doesn't load is left out too.
 */
function withoutSquares(urls: string[]) {
  return Promise.all(urls.map(probeNonSquare)).then((kept) => kept.filter((src): src is string => src !== null));
}

/** Its slides, and which one shows, moving on by itself. `still`: its own picture alone. */
function useSlides(entry: Entry, first: string, videos: MediaVideo[], still: boolean, auto = true) {
  const { client, catalog } = useLauncher();
  const [pictures, setPictures] = useState<string[]>([]);
  const [readmeDone, setReadmeDone] = useState(false);
  // Too few to show (under MIN): its own other artwork, then other ports' of the same game, without square ones.
  const [extra, setExtra] = useState<string[]>([]);
  const needExtra = !still && readmeDone && 1 + pictures.length + videos.length < MIN;
  useEffect(() => {
    if (!needExtra) {
      setExtra([]);
      return;
    }
    let live = true;
    const games = new Set(entry.games.map((g) => g.id));
    const art = (o: Entry) => [o.libraryArt?.hero, o.libraryArt?.header, o.libraryArt?.capsule];
    const others = Object.values(catalog).filter((o) => o.id !== entry.id && o.games.some((g) => games.has(g.id)));
    const urls = [...new Set([...art(entry), ...others.flatMap(art)].filter((u): u is string => Boolean(u) && u !== first))].slice(0, 8);
    void withoutSquares(urls).then((kept) => live && setExtra(kept));
    return () => void (live = false);
  }, [entry.id, first, needExtra]); // eslint-disable-line react-hooks/exhaustive-deps
  const [at, setAt] = useState(0);
  // The README's pictures, from the same copy its box reads (asked once for both).
  useEffect(() => {
    if (still) {
      setReadmeDone(false);
      return;
    }
    let live = true;
    setPictures([]);
    setReadmeDone(false);
    void answer(appKey.readme(entry.slug), () => client.readme(entry.slug))
      .then((r) => (r ? withoutSquares(readmeImages(r.markdown, r).filter(bigPicture).slice(0, 8)) : []))
      .then((kept) => {
        if (!live) return;
        setPictures(kept);
        setReadmeDone(true);
      })
      .catch(() => live && setReadmeDone(true));
    return () => void (live = false);
  }, [client, entry.slug, still]);
  const slides: Slide[] = still
    ? [{ kind: "image", src: first, first: true }]
    : [
        ...[{ kind: "image" as const, src: first, first: true }, ...pictures.map((src) => ({ kind: "image" as const, src }))].slice(0, PICTURES),
        ...videos.map((video) => ({ kind: "video" as const, video })),
      ].slice(0, MAX);
  // At least MIN in all, where there's enough to add (the README's pictures past five first, then other artwork).
  if (!still && slides.length < MIN)
    for (const src of [...pictures.slice(PICTURES - 1), ...extra]) {
      if (slides.length >= MIN) break;
      if (!slides.some((s) => s.kind === "image" && s.src === src)) slides.push({ kind: "image", src });
    }
  const current = Math.min(at, slides.length - 1);
  useEffect(() => setAt(0), [entry.slug, still]);
  useEffect(() => {
    if (!auto || slides.length < 2) return;
    const wait = setTimeout(() => {
      if (!document.hidden) setAt((current + 1) % slides.length);
    }, slides[current].kind === "video" ? VIDEO_FOR : PICTURE_FOR);
    return () => clearTimeout(wait);
  }, [auto, current, slides.length]); // eslint-disable-line react-hooks/exhaustive-deps
  return { slides, current, setAt };
}

/**
 * Direct youtube-nocookie.com embeds fail with Error 153 on macOS/Linux (tauri:// sends no HTTP Referer) and
 * throw cross-origin pageerrors in WebKit/WebKitGTK. Keep muted autoplay embeds on Chromium WebViews (Windows WebView2)
 * and show the video's YouTube thumbnail elsewhere (full playback is always available in the Media section).
 */
const CAN_EMBED_DIRECT_YOUTUBE = typeof navigator !== "undefined" && /Chrome|Chromium|Edg\//.test(navigator.userAgent);

function Slides({ slides, current, imgClass, firstSources }: { slides: Slide[]; current: number; imgClass: string; firstSources: ImageSource[] }) {
  return slides.map((slide, i) => (
    <div key={slide.kind === "video" ? `v${slide.video.youtubeId}` : slide.src} className="hero-slide" data-current={i === current || undefined}>
      {slide.kind === "image" ? (
        slide.first ? <SourcedImage className={imgClass} sources={firstSources} alt="" priority onFail={() => {}} /> : <img className={imgClass} src={slide.src} alt="" loading="lazy" />
      ) : CAN_EMBED_DIRECT_YOUTUBE ? (
        // Only the one shown plays; the others wait unloaded.
        i === current && <iframe className="hero-video" src={autoplayUrl(slide.video)} title="" tabIndex={-1} allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" />
      ) : (
        <img className={imgClass} src={thumbnailUrl(slide.video.youtubeId)} alt="" loading="lazy" />
      )}
    </div>
  ));
}

function Tabs({ slides, current, setAt, side }: { slides: Slide[]; current: number; setAt: (i: number) => void; side?: boolean }) {
  if (slides.length < 2) return null;
  // The page's banner: up its side, as the library's banners have them: centred on the one showing, it and one either
  // side in full, the next fainter, the rest faded away.
  if (side)
    return (
      <div className="hero-side-tabs featured-controls" role="tablist" aria-label={t({ message: "Media", comment: "The little tabs under an app's banner or cover, each a picture or video shown in it" })}>
        {slides.map((slide, i) => {
          const off = i - current;
          return (
            <button
              key={i}
              type="button"
              role="tab"
              className="featured-dot"
              data-kind={slide.kind}
              aria-selected={i === current}
              aria-current={i === current || undefined}
              aria-label={slide.kind === "video" ? slide.video.title || t`Video` : t`Picture`}
              data-far={Math.min(3, Math.abs(off))}
              tabIndex={-1}
              style={{ "--y": `${off * 16 + Math.sign(off) * 7}px` } as CSSProperties}
              onClick={() => setAt(i)}
            />
          );
        })}
      </div>
    );
  return (
    <div className="hero-tabs" role="tablist" aria-label={t({ message: "Media", comment: "The little tabs under an app's banner or cover, each a picture or video shown in it" })}>
      {slides.map((slide, i) => (
        <button key={i} type="button" role="tab" className="hero-tab" data-kind={slide.kind} aria-selected={i === current} aria-label={slide.kind === "video" ? slide.video.title || t`Video` : t`Picture`} onClick={() => setAt(i)} />
      ))}
    </div>
  );
}

/** The app page's banner picture: its still picture, or (picked with a right-click) its media. */
export function HeroMedia({ entry, hero, videos }: { entry: Entry; hero: string; videos: MediaVideo[] }) {
  const { settings, setSettings } = useLauncher();
  const media = useBannerMedia();
  const { slides, current } = useSlides(entry, hero, videos, !media);
  // A right-click on the banner: still picture, or scrolling media.
  const art = useRef<HTMLDivElement>(null);
  const menuEl = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number }>();
  useEffect(() => {
    const banner = art.current?.parentElement?.querySelector(":scope > .app-backdrop");
    if (!banner) return;
    const on = (e: Event) => {
      const ev = e as MouseEvent;
      if (ev.defaultPrevented || (ev.target as Element).closest("input, textarea, [contenteditable], [role=menu], [role=dialog], .hero-info")) return;
      ev.preventDefault();
      // The left side of the banner: the parts menu (info-left-parts.tsx), in place of this banner menu.
      if (onLeftSide(ev.clientX, banner)) openLeftPartsMenu(ev.clientX, ev.clientY);
      else setMenu({ x: ev.clientX, y: ev.clientY });
    };
    banner.addEventListener("contextmenu", on);
    return () => banner.removeEventListener("contextmenu", on);
  }, []);
  useEffect(() => {
    if (!menu) return;
    const down = (e: PointerEvent) => !menuEl.current?.contains(e.target as Node) && setMenu(undefined);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setMenu(undefined);
    addEventListener("pointerdown", down, true);
    addEventListener("keydown", key);
    return () => {
      removeEventListener("pointerdown", down, true);
      removeEventListener("keydown", key);
    };
  }, [menu]);
  useLayoutEffect(() => {
    const el = menuEl.current;
    if (!el || !menu) return;
    const b = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(menu.x, innerWidth - b.width - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(menu.y, innerHeight - b.height - 8))}px`;
  }, [menu]);
  const choices: [boolean, ReactNode, string][] = [
    [false, <ImageIcon size={15} />, t({ message: "Still image", comment: "Right-click on an app page's banner: show its one picture" })],
    [true, <Images size={15} />, t({ message: "Scrolling media", comment: "Right-click on an app page's banner: show its pictures and videos one after another" })],
  ];
  return (
    <>
      {menu &&
        createPortal(
          <div ref={menuEl} className="ov-menu" role="menu" aria-label={t`Banner`} style={{ left: menu.x, top: menu.y }}>
            <div className="ov-menu-group">
              <div className="ov-menu-title">{t`Banner`}</div>
              {choices.map(([on, icon, label]) => (
                <button key={label} type="button" role="menuitemradio" aria-checked={media === on} className="ov-menu-item" data-on={media === on || undefined} onClick={() => (setBannerMedia(on), setMenu(undefined))}>
                  <span className="ov-menu-check">{media === on && <Check size={14} aria-hidden="true" />}</span>
                  <span className="ov-menu-icon" aria-hidden="true">{icon}</span>
                  {label}
                </button>
              ))}
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={!settings.infoGlanceOff}
                className="ov-menu-item"
                data-on={!settings.infoGlanceOff || undefined}
                onClick={() => (setSettings((s) => ({ ...s, infoGlanceOff: s.infoGlanceOff ? undefined : true })), setMenu(undefined))}
              >
                <span className="ov-menu-check">{!settings.infoGlanceOff && <Check size={14} aria-hidden="true" />}</span>
                <span className="ov-menu-icon" aria-hidden="true"><Telescope size={15} /></span>
                {t({ message: "At a glance", comment: "Right-click on an app page's banner: show or hide the At a glance card" })}
              </button>
            </div>
          </div>,
          document.body,
        )}
      <div ref={art} className="page-art" aria-hidden="true">
        <Slides slides={slides} current={current} imgClass="page-art-img" firstSources={launcherHero(hero)} />
        <div className="page-art-acrylic" />
      </div>
    </>
  );
}

/** The cover box: its cover, then its media (manual click/wheel only — stays still until interacted with). */
export function CoverMedia({ entry, cover, videos }: { entry: Entry; cover: string; videos: MediaVideo[] }) {
  const { slides, current, setAt } = useSlides(entry, cover, videos, false, false);
  // Folded or open by its title bar, kept as the player left it.
  const [open, setOpen] = useState(() => localStorage.getItem("info-box-open:media") !== "0");
  const toggle = () => {
    try {
      localStorage.setItem("info-box-open:media", open ? "0" : "1");
    } catch {
      /* Not kept: it still opens and folds. */
    }
    setOpen(!open);
  };
  // The wheel over it: the one before or after (one step a turn of the wheel), the page not scrolling meanwhile.
  const box = useRef<HTMLDivElement>(null);
  const step = useRef({ current, count: slides.length, last: 0 });
  step.current.current = current;
  step.current.count = slides.length;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      const { current: now, count, last } = step.current;
      if (count < 2 || !e.deltaY || (e.target as Element).closest("h2")) return;
      e.preventDefault();
      if (e.timeStamp - last < 250) return;
      step.current.last = e.timeStamp;
      setAt((now + (e.deltaY > 0 ? 1 : -1) + count) % count);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [setAt]);
  return (
    <div ref={box} className="panel rail-cover cover-media">
      {open && (
        <>
          <div className="cover-media-frame">
            <Slides slides={slides} current={current} imgClass="cover-media-img" firstSources={cardSources(cover, "600px")} />
          </div>
          <Tabs slides={slides} current={current} setAt={setAt} />
        </>
      )}
      <h2>
        <button type="button" className="eyebrow project-details-toggle cover-media-title" aria-expanded={open} onClick={toggle}>
          <span className="section-title">
            <Images size={16} aria-hidden="true" />
            {t({ message: "Media", comment: "Title bar along the foot of an app page's box of pictures and videos" })}
          </span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      </h2>
    </div>
  );
}
