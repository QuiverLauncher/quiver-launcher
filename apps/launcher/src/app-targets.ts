/**
 * The system and processor pairs each app has files for, as the catalog works them out (its convex/architectures.ts):
 * from its newest verified release, and a newer pre-release. A catalog entry doesn't say, so where no catalog page can
 * be asked for a processor (Only hidden apps, and TV mode's games already in the library) each app's releases are,
 * once a visit and only while a processor is picked. They come from the CDN's own copy.
 */
import { useEffect, useState } from "react";
import { targetsOf, type Client, type Entry, type Release } from "@quiverlauncher/api";

/**
 * Releases to look through: all of them, as the site publishes at most this many of an app (its publishedReleases), so
 * the newest main one is there behind any number of pre-releases. They're one file of the CDN's, however few are read.
 */
const LOOKED = 100;

/** The pairs `releases` (newest first) run on now. */
export function currentTargets(releases: readonly Pick<Release, "prerelease" | "assets">[]): Set<string> {
  const main = releases.find((r) => !r.prerelease);
  const newest = releases[0];
  return targetsOf([...(main?.assets ?? []), ...(newest?.prerelease ? newest.assets : [])]);
}

const kept = new WeakMap<Client, Map<string, Promise<Set<string>>>>();
function targets(client: Client, slug: string) {
  const asked = kept.get(client) ?? new Map<string, Promise<Set<string>>>();
  kept.set(client, asked);
  const before = asked.get(slug);
  if (before) return before;
  const found = client.releases(slug, LOOKED, null, true).then((page) => currentTargets(page.items));
  asked.set(slug, found);
  // One that couldn't be read is asked for again next time.
  found.catch(() => asked.delete(slug));
  return found;
}

/** Each app's pairs by its id, while `on`; `waiting` until they're all in. One whose releases can't be read has none. */
export function useAppTargets(client: Client, apps: readonly Pick<Entry, "id" | "slug">[], on: boolean) {
  const [found, setFound] = useState<{ key: string; by: Record<string, Set<string>> }>({ key: "", by: {} });
  const key = on ? apps.map((a) => a.slug).sort().join(",") : "";
  useEffect(() => {
    if (!key) return;
    let live = true;
    void Promise.all(apps.map((a) => targets(client, a.slug).then((t) => [a.id, t] as const, () => [a.id, new Set<string>()] as const))).then((all) => live && setFound({ key, by: Object.fromEntries(all) }));
    return () => void (live = false);
  }, [client, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { targets: found.by, waiting: Boolean(key) && found.key !== key };
}
