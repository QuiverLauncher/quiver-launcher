import { describe, expect, it, vi } from "vitest";
import type { Entry } from "@quiverlauncher/api";
import { libraryArtUrls, sameCachedArt, withCachedArt, withRemoteArt, type ArtEntry } from "./library-art";
import { withPictures } from "./custom-art";
import { mergedInto, type CatalogEntry } from "./store";
import { toTvApp, type BridgeInput } from "./tv/bridge";

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (file: string, protocol: string) => `${protocol}://localhost/${file}`,
  invoke: vi.fn(),
}));

const entry = {
  id: "a",
  slug: "app-a",
  name: "Game A",
  projectName: "App A",
  projectType: "port",
  games: [],
  tags: [],
  supportedOS: ["windows"],
  artwork: "https://cdn.quiverlauncher.com/art/v1/icon.webp",
  libraryArt: {
    capsule: "https://cdn.quiverlauncher.com/art/v1/box.webp",
    header: "https://cdn.quiverlauncher.com/art/v1/cover.webp",
    hero: "https://cdn.quiverlauncher.com/art/v1/hero.webp",
    logo: "https://cdn.quiverlauncher.com/art/v1/logo.webp",
  },
} as unknown as CatalogEntry;

describe("libraryArtUrls", () => {
  it("collects unique https artwork URLs from active library entries and overrides only", () => {
    const urls = libraryArtUrls(
      [
        {
          id: "a",
          overrides: {
            cover: "https://custom.example/cover.png",
            pictures: {
              box: "file:box-1.jpg",
              banner: "https://custom.example/banner.jpg",
              logo: "http://insecure.example/logo.png",
            },
          },
        },
        {
          id: "removed",
          removed: true,
          overrides: { cover: "https://removed.example/cover.png" },
        },
      ],
      {
        a: entry,
        removed: { artwork: "https://removed.example/icon.png" },
        browseOnly: { artwork: "https://browse.example/icon.png" },
      },
    );

    expect(urls).toEqual([
      "https://cdn.quiverlauncher.com/art/v1/box.webp",
      "https://cdn.quiverlauncher.com/art/v1/cover.webp",
      "https://cdn.quiverlauncher.com/art/v1/hero.webp",
      "https://cdn.quiverlauncher.com/art/v1/icon.webp",
      "https://cdn.quiverlauncher.com/art/v1/logo.webp",
      "https://custom.example/banner.jpg",
      "https://custom.example/cover.png",
    ]);
  });
});

describe("withCachedArt / withRemoteArt", () => {
  it("replaces cached slots with quiverart URLs, preserves originals, and restores them losslessly", () => {
    const cached = {
      "https://cdn.quiverlauncher.com/art/v1/box.webp": "lib-00000000000000000000000000000001.webp",
      "https://cdn.quiverlauncher.com/art/v1/icon.webp": "lib-00000000000000000000000000000002.webp",
    };

    const derived = withCachedArt(entry, cached);
    expect(derived.artwork).toBe("quiverart://localhost/lib-00000000000000000000000000000002.webp");
    expect(derived.libraryArt).toEqual({
      capsule: "quiverart://localhost/lib-00000000000000000000000000000001.webp",
      header: "https://cdn.quiverlauncher.com/art/v1/cover.webp",
      hero: "https://cdn.quiverlauncher.com/art/v1/hero.webp",
      logo: "https://cdn.quiverlauncher.com/art/v1/logo.webp",
    });
    expect(derived.remoteArt).toEqual({
      artwork: entry.artwork,
      libraryArt: entry.libraryArt,
    });

    // Idempotent when re-applied and restores exact originals with withRemoteArt.
    expect(withCachedArt(derived, cached)).toEqual(derived);
    const restored = withRemoteArt(derived);
    expect(restored).toEqual(entry);
    expect(restored.remoteArt).toBeUndefined();
  });

  it("keeps referential identity when no URLs are cached", () => {
    expect(withCachedArt(entry, {})).toBe(entry);
    expect(withRemoteArt(entry)).toBe(entry);
  });

  it("prevents derived cached artwork from overwriting rawCatalog via mergedInto", () => {
    const cached = { "https://cdn.quiverlauncher.com/art/v1/box.webp": "lib-00000000000000000000000000000001.webp" };
    const derived = withCachedArt(entry, cached);
    const raw = { a: entry };
    expect(mergedInto(raw, [derived])).toBe(raw);
    expect(mergedInto({}, [derived]).a).toEqual(entry);
  });
});

describe("custom HTTPS overrides & TV bridge with cachedArt", () => {
  it("resolves custom https cover/pictures to local cached copies while leaving file: overrides intact", () => {
    const cached = {
      "https://me/cover.png": "lib-00000000000000000000000000000003.png",
      "https://me/logo.png": "lib-00000000000000000000000000000004.png",
    };
    const pics = withPictures(
      entry as Entry,
      { cover: "https://me/cover.png", pictures: { box: "file:box-1.jpg", logo: "https://me/logo.png" } },
      cached,
    );
    expect(pics.libraryArt?.header).toBe("quiverart://localhost/lib-00000000000000000000000000000003.png");
    expect(pics.libraryArt?.hero).toBe("quiverart://localhost/lib-00000000000000000000000000000003.png");
    expect(pics.libraryArt?.capsule).toBe("quiverart://localhost/box-1.jpg");
    expect(pics.libraryArt?.logo).toBe("quiverart://localhost/lib-00000000000000000000000000000004.png");
  });

  it("applies cachedArt to TV mode overrides", () => {
    const cached = { "https://me/cover.png": "lib-00000000000000000000000000000003.png" };
    const input: BridgeInput = { library: [], installs: {}, jobs: {}, catalog: { a: entry }, cachedArt: cached };
    const app = toTvApp(entry, input, { id: "a", slug: "app-a", addedAt: 1, overrides: { cover: "https://me/cover.png" } });
    expect(app.art.header).toBe("quiverart://localhost/lib-00000000000000000000000000000003.png");
  });
});

describe("sameCachedArt", () => {
  it("compares maps by exact keys and values", () => {
    const a: Record<string, string> = { "https://a": "lib-1.webp" };
    expect(sameCachedArt(a, a)).toBe(true);
    expect(sameCachedArt(a, { "https://a": "lib-1.webp" })).toBe(true);
    expect(sameCachedArt(a, { "https://a": "lib-2.webp" })).toBe(false);
    expect(sameCachedArt(a, {})).toBe(false);
    const partial: ArtEntry = { artwork: undefined, libraryArt: undefined };
    expect(withCachedArt(partial, a)).toBe(partial);
  });
});
