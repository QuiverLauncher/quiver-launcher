/**
 * Per-game artwork (libraryArt + icon), by game slug, for multi-game packs' split library cards,
 * pack collages, and App Page "Includes N games" grids. When a catalog entry's `games[]` already
 * carries `art` from the site, no fetch is needed; otherwise `client.game(slug)` fetches from the
 * static CDN (`v1/games/<slug>.json`) a few at a time and caches results in localStorage.
 */
import { useEffect, useSyncExternalStore } from "react";
import type { Client, LibraryArt } from "@quiverlauncher/api";

export type GameArtEntry = {
  libraryArt?: LibraryArt;
  artwork?: string;
};

const KEY = "quiver.gameArt";
const AT_ONCE = 4;

function load(): Record<string, GameArtEntry | null> {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

let cached = load();
const failed = new Set<string>();
const asking = new Set<string>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => (listeners.add(listener), () => void listeners.delete(listener));
let current: Record<string, GameArtEntry | null> = cached;
const snapshot = () => current;

let pendingPersist: Record<string, GameArtEntry | null> = {};
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  flushTimer = null;
  if (Object.keys(pendingPersist).length) {
    cached = { ...cached, ...pendingPersist };
    pendingPersist = {};
    try {
      localStorage.setItem(KEY, JSON.stringify(cached));
    } catch {
      // Keep in memory for this session if storage quota is full.
    }
  }
  const next: Record<string, GameArtEntry | null> = { ...cached };
  for (const slug of failed) if (!(slug in next)) next[slug] = null;
  current = next;
  for (const listener of listeners) listener();
}

function scheduleFlush() {
  if (flushTimer === null) flushTimer = setTimeout(flush, 60);
}

/** Portrait/cover art URL best suited for a game's box-art card. */
export const bestGameCardArt = (entry: GameArtEntry | null | undefined): string | undefined =>
  entry?.libraryArt?.capsule || entry?.libraryArt?.header || entry?.artwork;

/** Hydrates per-game artwork for the given slugs from static CDN (`client.game`), cached locally. */
export function useGameArts(client: Client, slugs: readonly string[], wanted = true): Readonly<Record<string, GameArtEntry | null>> {
  const known = useSyncExternalStore(subscribe, snapshot);
  const missing = wanted ? [...new Set(slugs)].filter((slug) => slug && !(slug in known) && !asking.has(slug)) : [];
  const key = missing.join(" ");
  useEffect(() => {
    if (!missing.length) return;
    missing.forEach((slug) => asking.add(slug));
    let next = 0;
    const work = async () => {
      while (next < missing.length) {
        const slug = missing[next++];
        const detail = await client.game(slug).catch(() => undefined);
        asking.delete(slug);
        if (detail !== undefined) {
          failed.delete(slug);
          pendingPersist[slug] = detail
            ? {
                ...(detail.game.libraryArt ? { libraryArt: detail.game.libraryArt } : {}),
                ...(detail.game.artwork ? { artwork: detail.game.artwork } : {}),
              }
            : null;
        } else {
          failed.add(slug);
        }
        scheduleFlush();
      }
    };
    void Promise.all(Array.from({ length: Math.min(AT_ONCE, missing.length) }, work)).then(() => {
      if (flushTimer !== null) {
        clearTimeout(flushTimer);
        flush();
      }
    });
  }, [client, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return known;
}
