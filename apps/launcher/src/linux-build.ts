import type { Entry, Release } from "@quiverlauncher/api";
import { hasLinuxBuild } from "./assets";
import type { Install } from "./store";
import { bare } from "./versions";

/**
 * What an app's page says of a Linux build, for a player on Linux who installed Windows' build through Wine:
 * - `none`: nothing to tell, as when the release they installed had a Linux build too, so they chose Windows'.
 * - `ask`: the app's releases are needed to tell.
 * - `offer`: a Linux build came out after they installed Windows' build, which had none then.
 */
export type LinuxBuildOffer = { state: "none" } | { state: "ask" } | { state: "offer"; version: string };

const NONE: LinuxBuildOffer = { state: "none" };

export function linuxBuildOffer({
  entry,
  install,
  os,
  arch,
  hidden,
  releases,
}: {
  entry: Pick<Entry, "id" | "supportedOS" | "launcher" | "verified">;
  install: Install | undefined;
  os: string;
  arch: string;
  /** Apps the player said Not now to. */
  hidden: string[] | undefined;
  /** The app's approved releases, newest first, once asked for. */
  releases: Pick<Release, "version" | "releasedAt" | "prerelease" | "assets" | "installationOverride">[] | undefined;
}): LinuxBuildOffer {
  if (os !== "linux" || !install?.wine || install.local || install.installer || install.setup) return NONE;
  if (!entry.supportedOS.includes("linux") || hidden?.includes(entry.id) || install.linuxBuild) return NONE;
  if (!releases) return { state: "ask" };
  const linux = (r: (typeof releases)[number]) => hasLinuxBuild(r.assets, arch, (r.installationOverride ?? entry.launcher).releaseAssetFilter);
  const at = releases.findIndex((r) => bare(r.version) === bare(install.version));
  // Installed before Quiver kept whether there was a Linux build: its release says, when it's among these.
  if (install.linuxBuild === undefined && (at < 0 || linux(releases[at]))) return NONE;
  // The one installed counts too: an update keeps Windows' build, and what they were on before it had no Linux one.
  const since = at < 0 ? releases.filter((r) => install.releasedAt === undefined || r.releasedAt >= install.releasedAt) : releases.slice(0, at + 1);
  const newer = since.find((r) => (!r.prerelease || Boolean(entry.verified?.prerelease)) && linux(r));
  return newer ? { state: "offer", version: newer.version } : NONE;
}
