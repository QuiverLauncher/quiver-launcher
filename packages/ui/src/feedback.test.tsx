// @vitest-environment jsdom
import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { FeedbackFilterBar, HowItRunsCard, ReviewTierButtons, formatShortSpecs, shortCpu, shortGpu, shortOs } from "./feedback";

describe("@quiverlauncher/ui/feedback short hardware specs", () => {
  it("shortens verbose Windows, Intel, AMD, and NVIDIA strings cleanly", () => {
    expect(shortOs("Microsoft Windows 11 Pro")).toBe("W11");
    expect(shortOs("Windows 10 Home")).toBe("W10");
    expect(shortOs("SteamOS 3.7.13")).toBe("SteamOS 3.7.13");

    expect(shortCpu("13th Gen Intel(R) Core(TM) i9-13900K @ 3.00GHz")).toBe("i9-13900K");
    expect(shortCpu("AMD Ryzen 7 7800X3D 8-Core Processor")).toBe("Ryzen 7 7800X3D CPU");
    expect(shortCpu("AMD Custom APU 0405")).toBe("AMD Custom APU 0405");

    expect(shortGpu("NVIDIA GeForce RTX 4070 Laptop GPU")).toBe("NVIDIA RTX 4070 Laptop");
    expect(shortGpu("Intel(R) Iris(R) Xe Graphics")).toBe("Intel Iris Xe");
    expect(shortGpu("AMD Custom GPU 0405")).toBe("AMD Custom GPU 0405");
  });

  it("preserves full raw specs alongside shortened display parts", () => {
    const formatted = formatShortSpecs({
      osVersion: "Microsoft Windows 11 Pro",
      cpu: "13th Gen Intel(R) Core(TM) i9-13900K @ 3.00GHz",
      gpu: "NVIDIA GeForce RTX 4070 Laptop GPU",
      ramGb: 32,
    });
    expect(formatted.short).toEqual(["W11", "i9-13900K", "NVIDIA RTX 4070 Laptop", "32 GB RAM"]);
    expect(formatted.full).toEqual([
      "Microsoft Windows 11 Pro",
      "13th Gen Intel(R) Core(TM) i9-13900K @ 3.00GHz",
      "NVIDIA GeForce RTX 4070 Laptop GPU",
      "32 GB RAM",
    ]);
  });
});

describe("result filters", () => {
  afterEach(cleanup);
  const html = (element: ReactElement) => render(element).container.innerHTML;
  const counts = { runs: 2, minor: 1, major: 0, broken: 0 };
  const bar = (props: Partial<Parameters<typeof FeedbackFilterBar>[0]>) =>
    html(<FeedbackFilterBar counts={counts} total={3} tierFilter="minor" onTierChange={() => {}} showSmartFilters onWrittenToggle={() => {}} collapsible open={false} {...props} />);
  const RESULTS = 'aria-label="Filter feedback by result"';

  it("keeps the results behind Filters unless tiersShown puts them on a row of their own", () => {
    expect(bar({})).not.toContain(RESULTS);
    expect(bar({ open: true })).toContain(RESULTS);
    expect(bar({ tiersShown: true }).split(RESULTS)).toHaveLength(2);
    expect(bar({ tiersShown: true, open: true }).split(RESULTS)).toHaveLength(2);
    // Nothing else to filter by: no Filters button that opens an empty panel.
    expect(bar({ tiersShown: true, showSmartFilters: false })).not.toContain("aria-expanded");
  });

  it("keeps HowItRunsCard's counts as buttons for a page that passes onOpen, and shows none without it", () => {
    const card = { runs: 2, issues: 1, minor: 1, broken: 0 };
    expect(html(<HowItRunsCard {...card} onOpen={() => {}} activeTier="minor" />)).toContain('aria-pressed="true"');
    expect(html(<HowItRunsCard {...card} />)).not.toContain("<button");
  });

  it("names each shortcut by what it shows", () => {
    const shortcuts = html(<ReviewTierButtons said={counts} onOpen={() => {}} />);
    expect(shortcuts).toContain('aria-label="Show Minor issues reviews (1)"');
    expect(shortcuts).not.toContain("aria-pressed");
    expect(shortcuts).not.toContain("Major issues");
    expect(html(<ReviewTierButtons said={{ runs: 0, minor: 0, major: 0, broken: 0 }} onOpen={() => {}} />)).toBe("");
  });
});
