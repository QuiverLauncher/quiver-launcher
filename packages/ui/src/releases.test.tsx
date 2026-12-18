import { describe, expect, it } from "vitest";
import { buildReleaseTimeline, groupReleaseRuns, releaseKindOf } from "./releases";

describe("@quiverlauncher/ui/releases", () => {
  const sample = [
    { version: "v2.0.0", prerelease: false, releasedAt: Date.UTC(2026, 11, 15) },
    { version: "v2.0.0-nightly.3", prerelease: true, releasedAt: Date.UTC(2026, 11, 14) },
    { version: "v2.0.0-nightly.2", prerelease: true, releasedAt: Date.UTC(2026, 11, 13) },
    { version: "v2.0.0-nightly.1", prerelease: true, releasedAt: Date.UTC(2026, 11, 13) },
    { version: "v1.9.0-beta.2", prerelease: true, releasedAt: Date.UTC(2026, 10, 20) },
    { version: "v1.9.0-beta.1", prerelease: true, releasedAt: Date.UTC(2026, 10, 19) },
    { version: "v1.0.0", prerelease: false, releasedAt: Date.UTC(2025, 5, 1) },
  ];

  it("classifies stable, beta, and nightly releases", () => {
    expect(releaseKindOf(sample[0]!)).toBe("stable");
    expect(releaseKindOf(sample[1]!)).toBe("nightly");
    expect(releaseKindOf(sample[4]!)).toBe("beta");
  });

  it("bundles consecutive pre-releases when groupRuns is enabled", () => {
    const { rows, hasRuns } = groupReleaseRuns(sample, true);
    expect(hasRuns).toBe(true);
    expect(rows.map((r) => (r.kind === "single" ? r.release.version : `${r.runKind}:${r.items.length}`))).toEqual([
      "v2.0.0",
      "nightly:3",
      "beta:2",
      "v1.0.0",
    ]);
  });

  it("keeps only the newest release per pre-release run when latestPerRun is enabled", () => {
    const { rows, hasRuns } = groupReleaseRuns(sample, false, true);
    expect(hasRuns).toBe(true);
    expect(rows.map((r) => (r.kind === "single" ? r.release.version : "run"))).toEqual([
      "v2.0.0",
      "v2.0.0-nightly.3",
      "v1.9.0-beta.2",
      "v1.0.0",
    ]);
  });

  it("leaves all releases unbundled when both groupRuns and latestPerRun are false", () => {
    const { rows, hasRuns } = groupReleaseRuns(sample, false, false);
    expect(hasRuns).toBe(true);
    expect(rows).toHaveLength(sample.length);
  });

  it("annotates timeline day, month boundaries, and same-day flags", () => {
    const timeline = buildReleaseTimeline(sample.slice(1, 5), (r) => r.releasedAt);
    expect(timeline[0]?.mark?.first).toBe(true);
    expect(timeline[1]?.mark?.sameDay).toBe(false);
    expect(timeline[2]?.mark?.sameDay).toBe(true);
    expect(timeline[2]?.mark?.last).toBe(true);
    expect(timeline[3]?.mark?.first).toBe(true);
  });
});
