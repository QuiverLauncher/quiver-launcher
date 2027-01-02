// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CatalogFilters } from "@quiverlauncher/api";
import { ActiveFilterChips, MoreFiltersButton, MoreFiltersPanel, activeFilters, moreFilterGroups } from "./catalog-filters";

afterEach(cleanup);
const names = { system: (id: string) => ({ n64: "Nintendo 64", "maker:Sega": "All Sega" })[id] ?? id, developer: "Harbour Masters" };

describe("activeFilters", () => {
  const all: CatalogFilters = {
    consoles: ["n64", "maker:Sega"], genres: ["rpg"], kinds: ["sourcePort"], archs: ["arm64"], formats: ["flatpak"], setup: "easy", projectTypes: ["tool"], ai: "no-ai", verdicts: ["runs", "minor"], developer: "hm64",
  };
  it("names every filter that's on", () => {
    expect(activeFilters(all, { ...names, platform: "Linux" }).map((f) => f.label)).toEqual([
      "By Harbour Masters", "Nintendo 64", "All Sega", "RPG", "Source ports", "Linux ARM64", "Flatpak", "Easy setup", "Tool", "Hide any AI use", "Runs great", "Minor issues",
    ]);
    expect(activeFilters({ archs: ["arm64"] }, names)[0]!.label).toBe("ARM64");
  });
  it("takes each off alone, and ends with none on", () => {
    let left = all;
    for (let n = activeFilters(all, names).length; n; n--) {
      const on = activeFilters(left, names);
      expect(on).toHaveLength(n);
      left = on[0]!.without;
    }
    expect(Object.values(left).filter(Boolean)).toEqual([]);
  });
});

describe("MoreFiltersPanel", () => {
  const show = (filters: CatalogFilters, archs?: ("x64" | "arm64")[]) => {
    const onChange = vi.fn();
    render(<MoreFiltersPanel id="more" groups={moreFilterGroups(filters, onChange, { archs })} />);
    const press = (group: string, name: string) => fireEvent.click(within(screen.getByRole("group", { name: group })).getByRole("button", { name }));
    return { onChange, press };
  };
  it("has the processors first, and only those the site can filter by", () => {
    show({}, ["x64", "arm64"]);
    expect(screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"))).toEqual(["Runs on", "Download format", "Setup", "Project type", "AI use", "Player reports"]);
    expect(within(screen.getByRole("group", { name: "Runs on" })).getAllByRole("button").map((b) => b.textContent)).toEqual(["x64", "ARM64"]);
    cleanup();
    show({});
    expect(screen.queryByRole("group", { name: "Runs on" })).toBeNull();
  });
  it("adds to a filter of several choices, takes one off, and replaces one of one choice", () => {
    const { onChange, press } = show({ archs: ["arm64"], ai: "no-ai", formats: ["exe"] }, ["x64", "arm64"]);
    press("Runs on", "x64");
    expect(onChange.mock.lastCall![0].archs).toEqual(["x64", "arm64"]);
    press("Download format", "EXE");
    expect(onChange.mock.lastCall![0].formats).toBeUndefined();
    press("AI use", "Hide mostly AI-generated");
    expect(onChange.mock.lastCall![0].ai).toBe("no-generated");
  });
  it("lets a project type take the place of a kind of port", () => {
    const { onChange, press } = show({ kinds: ["recomp"] });
    press("Project type", "Tool");
    expect(onChange.mock.lastCall![0]).toMatchObject({ kinds: undefined, projectTypes: ["tool"] });
  });
});

it("counts the panel's filters on its button, and removes a chip's or them all", () => {
  render(<MoreFiltersButton open={false} count={2} controls="more" onClick={() => {}} />);
  expect(screen.getByRole("button", { name: "More filters, 2 on" }).getAttribute("aria-expanded")).toBe("false");
  const [one, all] = [vi.fn(), vi.fn()];
  const { rerender, container } = render(<ActiveFilterChips chips={[{ id: "a", label: "Linux ARM64", onRemove: one }]} onClearAll={all} />);
  fireEvent.click(screen.getByRole("button", { name: "Remove filter Linux ARM64" }));
  fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
  expect([one.mock.calls.length, all.mock.calls.length]).toEqual([1, 1]);
  rerender(<ActiveFilterChips chips={[]} onClearAll={all} />);
  expect(container.textContent).toBe("");
});
