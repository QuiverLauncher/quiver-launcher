// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { IncludedGamesGrid } from "./included-games";
import { packCollageArts } from "./index";

describe("IncludedGamesGrid", () => {
  it("renders included games, supports filtering large packs, and invokes click handlers", () => {
    const onOpen = vi.fn();
    const games = Array.from({ length: 14 }, (_, i) => ({
      key: `g${i}`,
      title: i === 0 ? "Pokemon Red" : i === 1 ? "Pokemon Gold" : `Game ${i}`,
      art: `https://cdn.example/g${i}.webp`,
      consoleLabel: i === 1 ? "Game Boy Color" : "Game Boy",
      badge: i === 1 ? "Ready" : undefined,
      badgeTone: i === 1 ? ("green" as const) : ("default" as const),
      onOpen: () => onOpen(i),
    }));

    render(<IncludedGamesGrid games={games} />);
    expect(screen.getByText("Includes 14 games")).toBeTruthy();
    expect(screen.getByText("Pokemon Red")).toBeTruthy();
    expect(screen.getByText("Ready")).toBeTruthy();
    // Collapsed at initialLimit=12 with a "Show all 14 games" button.
    expect(screen.getByRole("button", { name: "Show all 14 games" })).toBeTruthy();

    fireEvent.click(screen.getByText("Pokemon Red"));
    expect(onOpen).toHaveBeenCalledWith(0);

    // Filter down to Pokemon Gold.
    fireEvent.change(screen.getByLabelText("Filter included games"), { target: { value: "gold" } });
    expect(screen.getByText("Pokemon Gold")).toBeTruthy();
    expect(screen.queryByText("Pokemon Red")).toBeNull();
  });
});

describe("packCollageArts", () => {
  it("returns distinct game arts when a multi-game app has no bespoke cover of its own", () => {
    const arts = packCollageArts({
      games: [
        { id: "a", title: "DKC Returns HD", art: "https://cdn/dkcr.webp" },
        { id: "b", title: "DKC Tropical Freeze", art: "https://cdn/dkctf.webp" },
      ],
      libraryArt: { capsule: "https://cdn/dkcr.webp" },
    });
    expect(arts).toEqual(["https://cdn/dkcr.webp", "https://cdn/dkctf.webp"]);
  });

  it("respects bespoke pack artwork that differs from individual game arts", () => {
    const arts = packCollageArts({
      games: [
        { id: "a", title: "DKC Returns HD", art: "https://cdn/dkcr.webp" },
        { id: "b", title: "DKC Tropical Freeze", art: "https://cdn/dkctf.webp" },
      ],
      libraryArt: { capsule: "https://cdn/country-box-custom.webp" },
    });
    expect(arts).toEqual([]);
  });
});
