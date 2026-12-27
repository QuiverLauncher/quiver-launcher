import { describe, expect, it } from "vitest";
import type { HistoryRelease } from "@quiverlauncher/api";
import { projectDetailsVersions } from "./detail";
import { earlyKey, type CatalogEntry, type Install } from "./store";

const offered = { version: "v1.27.0", releasedAt: 100, prerelease: false, pinned: true };
const waiting = { version: "v1.28.0", releasedAt: 200 };
const baseEntry = {
  id: "entry_crimson",
  slug: "crimson",
  name: "Crimson Skies",
  projectName: "Crimson Skies Repo",
  verified: offered,
  lastReleaseVersion: "v1.28.0",
  lastReleaseAt: 200,
} as unknown as CatalogEntry;
const install = { version: "v1.27.0", releasedAt: 100, folder: "crimson", executables: [] } as unknown as Install;

function historyItem(overrides: Partial<HistoryRelease>): HistoryRelease {
  return {
    releaseId: "rel-1",
    version: "v1.28.0",
    releasedAt: 200,
    notes: "",
    prerelease: false,
    state: "unverified",
    reasons: [],
    assets: [{ id: "a1", url: "https://example.com/a.zip", filename: "a.zip", os: "windows", architecture: "x64", format: "zip" }],
    ...overrides,
  };
}

describe("projectDetailsVersions", () => {
  it("shows Latest version (with 48h wait) + Available version when Wait 48 hours is active and a newer release is waiting", () => {
    const entry: CatalogEntry = {
      ...baseEntry,
      early: { of: earlyKey(baseEntry, install)!, release: waiting },
    };
    const res = projectDetailsVersions({ entry, install, rightAway: false, wantsPre: false });
    expect(res.latestVersion).toBe("v1.28.0");
    expect(res.latestVersionNote).toBe("48h wait");
    expect(res.availableVersion).toBe("v1.27.0");
    expect(res.latestReleaseAt).toBe(200);
  });

  it("shows only a clean Latest version row (no pill, no Available version) when Newest right away is active", () => {
    const entry: CatalogEntry = {
      ...baseEntry,
      early: { of: earlyKey(baseEntry, install)!, release: waiting, now: true },
    };
    const res = projectDetailsVersions({ entry, install, rightAway: true, wantsPre: false });
    expect(res.latestVersion).toBe("v1.28.0");
    expect(res.latestVersionNote).toBeUndefined();
    expect(res.availableVersion).toBeUndefined();
    expect(res.latestReleaseAt).toBe(200);
  });

  it("shows a single Latest version row once the newest release is already offered", () => {
    const entry: CatalogEntry = {
      ...baseEntry,
      verified: { version: "v1.28.0", releasedAt: 200, prerelease: false, pinned: true },
    };
    const res = projectDetailsVersions({ entry, install, rightAway: false, wantsPre: false });
    expect(res.latestVersion).toBe("v1.28.0");
    expect(res.latestVersionNote).toBeUndefined();
    expect(res.availableVersion).toBeUndefined();
    expect(res.latestReleaseAt).toBe(200);
  });

  it("skips prereleases and blocked releases in historyItems when wantsPre is false", () => {
    const res = projectDetailsVersions({
      entry: baseEntry,
      historyItems: [
        historyItem({ releaseId: "r-beta", version: "v1.28.1-beta1", releasedAt: 300, prerelease: true }),
        historyItem({ releaseId: "r-blocked", version: "v1.28.0", releasedAt: 200, state: "blocked" }),
      ],
      rightAway: false,
      wantsPre: false,
    });
    expect(res.latestVersion).toBe("v1.27.0");
    expect(res.latestVersionNote).toBeUndefined();
    expect(res.availableVersion).toBeUndefined();
    expect(res.latestReleaseAt).toBe(100);
  });

  it("picks the newest waiting stable release behind a newer beta when wantsPre is false", () => {
    const res = projectDetailsVersions({
      entry: baseEntry,
      historyItems: [
        historyItem({ releaseId: "r-beta", version: "v1.28.1-beta1", releasedAt: 300, prerelease: true }),
        historyItem({ releaseId: "r-stable", version: "v1.28.0", releasedAt: 200, prerelease: false }),
      ],
      rightAway: false,
      wantsPre: false,
    });
    expect(res.latestVersion).toBe("v1.28.0");
    expect(res.latestVersionNote).toBe("48h wait");
    expect(res.availableVersion).toBe("v1.27.0");
    expect(res.latestReleaseAt).toBe(200);
  });
});
