// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import {
  AppDetailsCard,
  MIN_ACTIVE_PLAYERS,
  formatByteSize,
  formatCompactCount,
  pickInstalledSize,
  repoHostLabel,
} from "./app-details";

afterEach(cleanup);

describe("AppDetailsCard helpers", () => {
  it("formats compact counts cleanly", () => {
    expect(formatCompactCount(420)).toBe("420");
    expect(formatCompactCount(9_342)).toMatch(/^9\.3K$/i);
    expect(formatCompactCount(556_120)).toMatch(/^556K$/i);
  });

  it("formats byte sizes cleanly across KB, MB, and GB", () => {
    expect(formatByteSize(512 * 1024)).toBe("512 KB");
    expect(formatByteSize(12.3 * 1024 * 1024)).toBe("12.3 MB");
    expect(formatByteSize(163 * 1024 * 1024)).toBe("163 MB");
    expect(formatByteSize(1.5 * 1024 * 1024 * 1024)).toBe("1.5 GB");
  });

  it("detects well-known repository hosts", () => {
    expect(repoHostLabel("https://github.com/org/repo")).toBe("GitHub");
    expect(repoHostLabel("https://gitlab.com/org/repo")).toBe("GitLab");
    expect(repoHostLabel("https://codeberg.org/org/repo")).toBe("Codeberg");
    expect(repoHostLabel("https://git.example.org/org/repo")).toBeUndefined();
  });

  it("prefers the requested OS when picking unpacked installed size", () => {
    const stats = {
      installedSize: {
        windows: { bytes: 200 * 1024 * 1024, sampleCount: 12, version: "1.0.0", updatedAt: 1 },
        linux: { bytes: 150 * 1024 * 1024, sampleCount: 4, version: "1.0.0", updatedAt: 1 },
      },
    };
    expect(pickInstalledSize(stats, "linux")?.os).toBe("linux");
    expect(pickInstalledSize(stats, "macos")?.os).toBe("windows");
    expect(pickInstalledSize(stats)?.os).toBe("windows");
  });
});

describe("shared AppDetailsCard", () => {
  it("renders repoStats, launcherStats, platforms, and interactive controls", () => {
    const onOpenReleases = vi.fn();
    const onOpenUrl = vi.fn();
    const onToggle = vi.fn();
    const first = Date.UTC(2025, 9, 29, 12);
    const latest = Date.UTC(2026, 11, 14, 12);

    const { getByRole, getByText, queryByText } = render(
      <AppDetailsCard
        open
        onToggle={onToggle}
        latestVersion="v0.5.3"
        latestReleaseAt={latest}
        downloadBytes={112 * 1024 * 1024}
        preferredOs="windows"
        supportedOS={["windows", "linux"]}
        repoUrl="https://github.com/example/port"
        websiteUrl="https://example.org/port"
        onOpenUrl={onOpenUrl}
        onOpenReleases={onOpenReleases}
        repoStats={{
          stars: 9_342,
          license: "MIT",
          licenseName: "MIT License",
          firstReleaseAt: first,
          releaseCount: 27,
          totalDownloads: 556_120,
          archived: true,
          isFork: true,
          parentRepository: "upstream/port",
        }}
        launcherStats={{
          activePlayers90d: 4_473,
          installedSize: {
            windows: { bytes: 163 * 1024 * 1024, sampleCount: 10, version: "0.5.3", updatedAt: latest },
          },
        }}
      />,
    );

    expect(getByText("Archived")).toBeTruthy();
    expect(getByText("v0.5.3")).toBeTruthy();
    expect(getByText("Size on disk")).toBeTruthy();
    expect(getByText("163 MB")).toBeTruthy();
    expect(getByText("27")).toBeTruthy();
    expect(getByText("556K")).toBeTruthy();
    expect(getByText("Played on Quiver")).toBeTruthy();
    expect(getByText("4,473")).toBeTruthy();
    expect(getByText("last 90 days")).toBeTruthy();
    expect(getByText("Stars on GitHub")).toBeTruthy();
    expect(getByText("9.3K")).toBeTruthy();
    expect(getByText("MIT")).toBeTruthy();
    expect(getByText("Windows")).toBeTruthy();
    expect(getByText("Linux")).toBeTruthy();
    expect(getByText("upstream/port")).toBeTruthy();
    expect(queryByText("Download size")).toBeNull();

    fireEvent.click(getByRole("button", { name: "v0.5.3" }));
    fireEvent.click(getByRole("button", { name: "27" }));
    expect(onOpenReleases).toHaveBeenCalledTimes(2);

    fireEvent.click(getByRole("button", { name: /example\.org\/port/ }));
    expect(onOpenUrl).toHaveBeenCalledWith("https://example.org/port");

    fireEvent.click(getByRole("button", { name: "APP DETAILS" }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("hides Played on Quiver below threshold, falls back to Download size, and deduplicates Website == repoUrl", () => {
    const latest = Date.UTC(2026, 11, 14, 12);
    const { getByText, queryByText } = render(
      <AppDetailsCard
        latestVersion="v1.0.0"
        latestReleaseAt={latest}
        downloadBytes={42 * 1024 * 1024}
        supportedOS={["windows"]}
        repoUrl="https://gitlab.com/team/app"
        websiteUrl="https://gitlab.com/team/app/"
        repoStats={{
          stars: 120,
          license: "NOASSERTION",
          firstReleaseAt: latest,
          releaseCount: 1,
        }}
        launcherStats={{
          activePlayers90d: MIN_ACTIVE_PLAYERS - 1,
        }}
      />,
    );

    expect(getByText("Download size")).toBeTruthy();
    expect(getByText("42.0 MB")).toBeTruthy();
    expect(getByText("Stars on GitLab")).toBeTruthy();
    expect(queryByText("Played on Quiver")).toBeNull();
    expect(queryByText("License")).toBeNull();
    expect(queryByText("First release")).toBeNull();
    expect(queryByText("Website")).toBeNull();
  });

  it("renders Latest version with 48h wait note and a separate Available version row when a newer release is waiting", () => {
    const onOpenReleases = vi.fn();
    const { getByText, queryByText, rerender } = render(
      <AppDetailsCard
        latestVersion="v1.28.0"
        latestVersionNote="48h wait"
        latestVersionTitle="Out less than 48 hours."
        availableVersion="v1.27.0"
        latestReleaseAt={Date.UTC(2026, 11, 27, 8)}
        supportedOS={["windows"]}
        onOpenReleases={onOpenReleases}
      />,
    );

    expect(getByText("Latest version")).toBeTruthy();
    expect(getByText("48h wait")).toBeTruthy();
    expect(getByText("Available version")).toBeTruthy();
    fireEvent.click(getByText("v1.28.0"));
    fireEvent.click(getByText("v1.27.0"));
    expect(onOpenReleases).toHaveBeenCalledTimes(2);

    // When availableVersion matches latestVersion (or is omitted), the extra row disappears.
    rerender(
      <AppDetailsCard
        latestVersion="v1.28.0"
        availableVersion="v1.28.0"
        latestReleaseAt={Date.UTC(2026, 11, 27, 8)}
        supportedOS={["windows"]}
        onOpenReleases={onOpenReleases}
      />,
    );
    expect(queryByText("Available version")).toBeNull();
    expect(queryByText("48h wait")).toBeNull();
  });

  it("never renders RecompLauncher or other launcher URLs as Website and constrains long links against overflow", () => {
    const { queryByText, getByRole, rerender } = render(
      <AppDetailsCard
        supportedOS={["windows", "linux"]}
        repoUrl="https://github.com/nacholuver1/Crimson-Skies-High-Road-To-Revenge-Repo"
        websiteUrl="https://recomplauncher.com/game/crimson-skies-high-road-to-revenge-repo"
        repoStats={{
          homepage: "https://recomplauncher.com/game/crimson-skies-high-road-to-revenge-repo",
        }}
      />,
    );
    expect(queryByText("Website")).toBeNull();

    // Other third-party launchers are also blocked, while a clean fallback homepage still works.
    rerender(
      <AppDetailsCard
        supportedOS={["windows"]}
        websiteUrl="https://lutris.net/games/crimson-skies/"
        repoStats={{
          homepage: "https://crimson-skies-recomp.example.org/docs/very-long-getting-started-guide",
        }}
      />,
    );
    const link = getByRole("link", { name: /crimson-skies-recomp\.example\.org/ });
    expect(link.getAttribute("href")).toBe(
      "https://crimson-skies-recomp.example.org/docs/very-long-getting-started-guide",
    );
    expect(link.className).toContain("max-w-full");
    expect(link.className).toContain("min-w-0");
    const labelSpan = link.querySelector("span");
    expect(labelSpan?.className).toContain("min-w-0");
    expect(labelSpan?.className).toContain("truncate");
  });
});
