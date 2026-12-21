/**
 * Local copies of library artwork (`library_art.rs`), kept in `<data>/library-art/`
 * and served over the `quiverart` protocol so the library, app pages, TV mode and
 * shortcuts keep their pictures while offline.
 */
import { convertFileSrc } from "@tauri-apps/api/core";
import type { Entry, LibraryArt } from "@quiverlauncher/api";
import type { Pictures } from "./custom-art";

/** Source `https://` artwork URL → cached filename (`lib-<hash>.<ext>`). */
export type CachedArt = Readonly<Record<string, string>>;

/** Original remote URLs saved on derived catalog entries so `keptAsSent` always restores them. */
export type RemoteArt = { artwork?: string; libraryArt?: LibraryArt };

export type ArtEntry = Pick<Entry, "artwork" | "libraryArt"> & { remoteArt?: RemoteArt };

export type ArtLibraryItem = {
  id: string;
  removed?: boolean;
  overrides?: { cover?: string; pictures?: Pictures };
};

const ART_SLOTS = ["capsule", "header", "hero", "logo"] as const;

export const isCacheableArtUrl = (value: unknown): value is string =>
  typeof value === "string" && /^https:\/\/\S+$/.test(value);

/** The `quiverart` URL for a cached library artwork filename (`lib-<hash>.<ext>`). */
export const cachedArtSrc = (file: string): string => convertFileSrc(file, "quiverart");

/** Resolves `url` to its local cached `quiverart` URL when kept on disk, else returns `url`. */
export const resolveCachedArt = (url: string, cached?: CachedArt): string =>
  cached && Object.hasOwn(cached, url) ? cachedArtSrc(cached[url]) : url;

/**
 * Every unique `https://` artwork URL referenced by active entries in `library`
 * (their catalog art plus any custom `https://` overrides), sorted for a stable key.
 */
export function libraryArtUrls(
  library: readonly ArtLibraryItem[],
  catalog: Readonly<Record<string, Pick<Entry, "artwork" | "libraryArt">>>,
): string[] {
  const urls = new Set<string>();
  const add = (value: unknown) => {
    if (isCacheableArtUrl(value)) urls.add(value);
  };
  for (const item of library) {
    if (item.removed) continue;
    const entry = catalog[item.id];
    if (entry) {
      add(entry.artwork);
      for (const slot of ART_SLOTS) add(entry.libraryArt?.[slot]);
    }
    if (item.overrides) {
      add(item.overrides.cover);
      if (item.overrides.pictures) {
        for (const value of Object.values(item.overrides.pictures)) add(value);
      }
    }
  }
  return [...urls].sort();
}

/** Whether two cached-artwork maps have the exact same URL → filename entries. */
export function sameCachedArt(a: CachedArt, b: CachedArt): boolean {
  if (a === b) return true;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((k) => Object.hasOwn(b, k) && a[k] === b[k]);
}

/** Restores an entry's original remote artwork URLs, removing the derived `remoteArt` backup. */
export function withRemoteArt<E extends ArtEntry>(entry: E): E {
  if (!entry.remoteArt) return entry;
  const { remoteArt, ...rest } = entry;
  return {
    ...rest,
    ...(remoteArt.artwork !== undefined ? { artwork: remoteArt.artwork } : {}),
    ...(remoteArt.libraryArt !== undefined ? { libraryArt: remoteArt.libraryArt } : {}),
  } as E;
}

/**
 * Replaces an entry's cached `artwork` and `libraryArt` URLs with their local
 * `quiverart` copies while preserving the originals in `remoteArt`. Returns
 * `entry` unchanged when none of its URLs are in `cached`.
 */
export function withCachedArt<E extends ArtEntry>(entry: E, cached: CachedArt): E {
  const base = withRemoteArt(entry);
  const nextArtwork = base.artwork && Object.hasOwn(cached, base.artwork) ? cachedArtSrc(cached[base.artwork]) : base.artwork;
  let nextLibraryArt = base.libraryArt;
  if (base.libraryArt) {
    let changed = false;
    const updated: LibraryArt = { ...base.libraryArt };
    for (const slot of ART_SLOTS) {
      const url = base.libraryArt[slot];
      if (url && Object.hasOwn(cached, url)) {
        updated[slot] = cachedArtSrc(cached[url]);
        changed = true;
      }
    }
    if (changed) nextLibraryArt = updated;
  }
  if (nextArtwork === base.artwork && nextLibraryArt === base.libraryArt) return base;
  const remoteArt: RemoteArt = {
    ...(base.artwork !== undefined ? { artwork: base.artwork } : {}),
    ...(base.libraryArt !== undefined ? { libraryArt: base.libraryArt } : {}),
  };
  return {
    ...base,
    ...(nextArtwork !== undefined ? { artwork: nextArtwork } : {}),
    ...(nextLibraryArt !== undefined ? { libraryArt: nextLibraryArt } : {}),
    remoteArt,
  };
}
