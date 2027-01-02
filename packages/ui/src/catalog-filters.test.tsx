// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CatalogFilters, CatalogOffers } from "@quiverlauncher/api";
import {
  ActiveFilterChips, CategoryTabs, FilterSheet, GroupByGameToggle, MoreFiltersButton, MoreFiltersPanel, SubtypePills, activeFilters, moreFilterGroups, panelFiltersOn, typeName,
  type FilterGroup,
} from "./catalog-filters";

afterEach(cleanup);
const names = { system: (id: string) => ({ n64: "Nintendo 64", "maker:Sega": "All Sega" })[id] ?? id, developer: "Harbour Masters" };

describe("activeFilters", () => {
  const all: CatalogFilters = {
    consoles: ["n64", "maker:Sega"], genres: ["rpg"], archs: ["arm64"], formats: ["flatpak"], setup: "easy", ai: "no-ai", verdicts: ["runs", "minor"], developer: "hm64",
    features: ["retroachievements", "portable"], vr: "supported", dualScreen: "supported", excludeFeatures: ["vr-only", "dual-screen-only"],
    gpuApis: ["vulkan", "software"], localPlayers: 4, onlinePlayers: 16, mpModes: ["local", "online", "coop", "split-screen"],
  };
  it("names every filter that's on", () => {
    expect(activeFilters(all, { ...names, platform: "Linux" }).map((f) => f.label)).toEqual([
      "By Harbour Masters", "Nintendo 64", "All Sega", "RPG", "Linux ARM64", "Flatpak", "Vulkan", "Software graphics", "Easy setup",
      "RetroAchievements", "Portable", "Supports VR / XR", "Supports dual screen", "Hide VR only", "Hide dual screen only",
      "4+ players, same device", "16+ players, online", "Local multiplayer", "Online multiplayer", "Co-op", "Split-screen", "Hide any AI use", "Runs great", "Minor issues",
    ]);
    // Everything but the developer, console and genre, which are out of the panel; the two verdicts are one filter, as are the two graphics.
    expect(panelFiltersOn(all)).toBe(18);
    expect(activeFilters({ archs: ["arm64"] }, names)[0]!.label).toBe("ARM64");
  });
  it("names each of Games' subtypes, the tab only where it isn't seen, and a mix no tab has always", () => {
    const typed = (f: CatalogFilters, tab?: boolean) => activeFilters(f, { ...names, tab }).map((x) => [x.label, x.without]);
    const mix: CatalogFilters = { projectTypes: ["port", "tool"] };
    expect(typed(mix)).toEqual([["Type: Port, Tool", { projectTypes: undefined, kinds: undefined }]]);
    expect(typed({ projectTypes: ["port"] })[0]![0]).toBe("Type: Port");
    expect(typed({ kinds: ["recomp"] })).toEqual([["Recomps", { projectTypes: ["port", "game"], kinds: undefined }]]);
    expect(typed({ kinds: ["recomp", "sourcePort"], projectTypes: ["game"] }, true)).toEqual([
      ["Recomps", { projectTypes: ["game"], kinds: ["sourcePort"] }],
      ["Source ports", { projectTypes: ["game"], kinds: ["recomp"] }],
      ["Original games", { projectTypes: undefined, kinds: ["recomp", "sourcePort"] }],
    ]);
    expect(typed({ projectTypes: ["tool"] })).toEqual([]);
    expect(typed({ projectTypes: ["tool"] }, true)[0]![0]).toBe("Tools");
    expect(typeName({ kinds: ["recomp"], projectTypes: ["game"] })).toBe("Recomps, Original games");
    expect([typeName({}), typeName({ projectTypes: ["game"] }), typeName({ projectTypes: ["port", "game"] })]).toEqual([undefined, "Original games", "Games"]);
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
  const show = (filters: CatalogFilters, architectures?: ("x64" | "arm64")[], more?: CatalogOffers) => {
    const onChange = vi.fn();
    render(<MoreFiltersPanel id="more" groups={moreFilterGroups(filters, onChange, { architectures, ...more })} />);
    const press = (group: string, name: string) => fireEvent.click(within(screen.getByRole("group", { name: group })).getByRole("button", { name }));
    return { onChange, press };
  };
  it("has the processors first, and only those the site can filter by", () => {
    show({}, ["x64", "arm64"]);
    expect(screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"))).toEqual(["Runs on", "Download format", "Features", "Reviews", "AI use"]);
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
  it("has a feature, and VR and dual screen a line each, only where the site can answer", () => {
    const buttons = (group: string) => within(screen.getByRole("group", { name: group })).getAllByRole("button").map((b) => b.textContent);
    show({});
    expect(buttons("Features")).toEqual(["Easy setup"]);
    cleanup();
    const features = ["retroachievements", "portable", "vr-only", "dual-screen-only"] as const;
    show({}, [], { features: [...features] });
    expect([buttons("Features"), buttons("VR / XR"), buttons("Dual screen")]).toEqual([["Easy setup", "RetroAchievements", "Portable"], ["Hide VR only"], ["Hide dual screen only"]]);
    cleanup();
    const { onChange, press } = show({ vr: "supported", setup: "easy", features: ["portable"] }, [], { features: [...features], vr: ["supported"], dualScreen: ["supported"] });
    press("VR / XR", "Hide VR only");
    expect(onChange.mock.lastCall![0]).toMatchObject({ vr: "supported", excludeFeatures: ["vr-only"] });
    press("Dual screen", "Supports it");
    expect(onChange.mock.lastCall![0]).toMatchObject({ vr: "supported", dualScreen: "supported", excludeFeatures: undefined });
    press("Features", "RetroAchievements");
    expect(onChange.mock.lastCall![0]).toMatchObject({ setup: "easy", features: ["retroachievements", "portable"] });
    press("Features", "Easy setup");
    expect(onChange.mock.lastCall![0]).toMatchObject({ setup: undefined, features: ["portable"] });
  });
  it("has the graphics, and the players with one choice a line, only where the site can answer", () => {
    const offers: CatalogOffers = { gpuApis: ["vulkan", "metal"], localPlayerBuckets: [2, 4], onlinePlayerBuckets: [2], mpModes: ["single", "local", "online", "coop"] };
    const buttons = (group: string) => within(screen.getByRole("group", { name: group })).getAllByRole("button").map((b) => b.textContent);
    const { onChange, press } = show({ gpuApis: ["metal"], localPlayers: 2, mpModes: ["online", "coop"] }, ["x64"], offers);
    expect(screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"))).toEqual(["Runs on", "Download format", "Graphics", "Features", "Players", "Same device", "Online", "Modes", "Reviews", "AI use"]);
    expect([buttons("Graphics"), buttons("Same device"), buttons("Online"), buttons("Modes")]).toEqual([["Vulkan", "Metal"], ["Supports it", "2+", "4+"], ["Supports it", "2+"], ["Co-op"]]);
    const after = (group: string, name: string) => (press(group, name), onChange.mock.lastCall![0]);
    expect(after("Graphics", "Vulkan").gpuApis).toEqual(["vulkan", "metal"]);
    expect(after("Same device", "4+")).toMatchObject({ localPlayers: 4, onlinePlayers: undefined, mpModes: ["online", "coop"] });
    expect(after("Same device", "2+").localPlayers).toBeUndefined();
    expect(after("Same device", "Supports it")).toMatchObject({ localPlayers: undefined, mpModes: ["local", "online", "coop"] });
    expect(after("Online", "2+")).toMatchObject({ localPlayers: 2, onlinePlayers: 2, mpModes: ["coop"] });
    expect(after("Modes", "Co-op")).toMatchObject({ localPlayers: 2, mpModes: ["online"] });
  });
  it("holds back a long list's rest, but not what's picked in it, and stops at the most it takes", () => {
    const systems: FilterGroup = { id: "s", label: "System", options: ["a", "b", "c", "d"].map((value) => ({ value, label: value })), picked: ["d"], short: 2, max: 1, onChange: vi.fn() };
    render(<MoreFiltersPanel id="more" groups={[systems]} />);
    const choices = () => screen.getAllByRole("button").map((b) => b.textContent);
    expect(choices()).toEqual(["a", "b", "d", "Show all 4"]);
    fireEvent.click(screen.getByRole("button", { name: "Show all 4" }));
    expect(choices()).toEqual(["a", "b", "c", "d"]);
    expect((screen.getByRole("button", { name: "a" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "d" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

it("has the tabs, subtypes and grouping say what's picked", () => {
  const [category, subtype, grouped] = [vi.fn(), vi.fn(), vi.fn()];
  render(
    <>
      <CategoryTabs value={undefined} onChange={category} />
      <SubtypePills value={["sourcePort"]} onChange={subtype} />
      <GroupByGameToggle on onChange={grouped} />
    </>,
  );
  const tabs = within(screen.getByRole("group", { name: "Category" })).getAllByRole("button");
  expect(tabs.map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([["All", "false"], ["Games", "false"], ["Emulators", "false"], ["Tools", "false"]]);
  fireEvent.click(tabs[2]!);
  const subtypes = within(screen.getByRole("group", { name: "Kind of game" })).getAllByRole("button");
  expect(subtypes.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent)).toEqual(["Source ports"]);
  fireEvent.click(subtypes[0]!);
  fireEvent.click(screen.getByRole("button", { name: "Group by game", pressed: true }));
  expect([category.mock.lastCall, subtype.mock.lastCall, grouped.mock.lastCall]).toEqual([["emulators"], [[]], [false]]);
});

it("turns each subtype on and off, in one order, with a check on what's picked and All games on with none", () => {
  const onChange = vi.fn();
  const pills = (value: ("recomp" | "sourcePort" | "recreation" | "original")[]) => <SubtypePills value={value} onChange={onChange} />;
  const { rerender } = render(pills([]));
  const checked = () => screen.getAllByRole("button").filter((b) => b.querySelector("svg")).map((b) => b.textContent);
  const press = (name: string) => (fireEvent.click(screen.getByRole("button", { name })), onChange.mock.lastCall![0]);
  expect(checked()).toEqual(["All games"]);
  expect(press("Original")).toEqual(["original"]);
  rerender(pills(["original"]));
  expect(press("Recomps")).toEqual(["recomp", "original"]);
  rerender(pills(["recomp", "original"]));
  expect(checked()).toEqual(["Recomps", "Original"]);
  expect(press("Original")).toEqual(["recomp"]);
  expect(press("All games")).toEqual([]);
});

it("takes the sheet's own step back out of the history, however it closes", () => {
  const back = vi.spyOn(history, "back").mockImplementation(() => {});
  const onClose = vi.fn();
  const opener = { current: null };
  const sheet = (open: boolean) => <FilterSheet open={open} onClose={onClose} opener={opener} groups={[]} />;
  const { rerender } = render(sheet(false));
  const steps = history.length;
  rerender(sheet(true));
  expect([history.length, document.documentElement.style.overflow]).toEqual([steps + 1, "hidden"]);
  fireEvent.click(screen.getByRole("button", { name: "Show results" }));
  expect(onClose).toHaveBeenCalledTimes(1);
  rerender(sheet(false));
  expect([back.mock.calls.length, document.documentElement.style.overflow]).toEqual([1, ""]);
  // The phone's own back button has taken it already.
  rerender(sheet(true));
  window.dispatchEvent(new PopStateEvent("popstate"));
  expect(onClose).toHaveBeenCalledTimes(2);
  rerender(sheet(false));
  expect(back).toHaveBeenCalledTimes(1);
  back.mockRestore();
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
