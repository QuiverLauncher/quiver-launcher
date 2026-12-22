// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { i18n } from "@quiverlauncher/i18n";
import type { GameCatalogItem } from "@quiverlauncher/api";
import { CatalogViewToggle, GameCard, GameCredits, GameFacts, GameRatingBadge, formatGameReleaseDate } from "./game";

i18n.load("en", {});
i18n.activate("en");

afterEach(cleanup);

const wrap = (ui: React.ReactNode) => render(ui);

describe("GameRatingBadge", () => {
  it("renders score, count tooltip, and calls onOpenUrl when clicked in launcher mode", () => {
    const onOpenUrl = vi.fn();
    wrap(<GameRatingBadge rating={72.4} ratingCount={142} igdbUrl="https://www.igdb.com/games/enter-the-matrix" onOpenUrl={onOpenUrl} />);
    const btn = screen.getByRole("button");
    expect(btn.textContent).toContain("72/100");
    expect(btn.textContent).toContain("IGDB");
    expect(btn.getAttribute("title")).toContain("142 IGDB ratings");
    fireEvent.click(btn);
    expect(onOpenUrl).toHaveBeenCalledWith("https://www.igdb.com/games/enter-the-matrix");
  });

  it("renders an external anchor when onOpenUrl is omitted", () => {
    wrap(<GameRatingBadge rating={85} igdbUrl="https://www.igdb.com/games/example" />);
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("https://www.igdb.com/games/example");
  });

  it("renders nothing when both rating and igdbUrl are missing", () => {
    const { container } = wrap(<GameRatingBadge />);
    expect(container.textContent).toBe("");
  });
});

describe("GameCredits & GameFacts", () => {
  it("renders developers, publishers, genres, and play modes", () => {
    wrap(
      <>
        <GameCredits developers={["Shiny Entertainment"]} publishers={["Atari", "Infogrames"]} />
        <GameFacts genres={["Shooter", "Fighting"]} gameModes={["Single player"]} />
      </>,
    );
    expect(screen.getByText("Shiny Entertainment")).toBeTruthy();
    expect(screen.getByText("Atari, Infogrames")).toBeTruthy();
    expect(screen.getByText("Shooter")).toBeTruthy();
    expect(screen.getByText("Single player")).toBeTruthy();
  });

  it("renders clickable canonical genre chips including gameplay themes", () => {
    const onGenreClick = vi.fn();
    wrap(<GameFacts genres={["Platform", "Role-playing (RPG)"]} themes={["Horror", "Fantasy"]} onGenreClick={onGenreClick} />);
    expect(screen.queryByText("Fantasy")).toBeNull();
    const horror = screen.getByRole("button", { name: "Horror" });
    expect(screen.getByRole("button", { name: "Platformer" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "RPG" })).toBeTruthy();
    fireEvent.click(horror);
    expect(onGenreClick).toHaveBeenCalledWith("horror");
  });

  it("formats UTC release dates without local timezone shift", () => {
    const formatted = formatGameReleaseDate(Date.UTC(2003, 4, 14));
    expect(formatted).toContain("2003");
    expect(formatted).toContain("14");
  });
});

describe("CatalogViewToggle & GameCard", () => {
  it("switches between Apps and Games with accessible pressed state", () => {
    const onChange = vi.fn();
    wrap(<CatalogViewToggle value="apps" onChange={onChange} />);
    const appsBtn = screen.getByRole("button", { name: "Apps" });
    const gamesBtn = screen.getByRole("button", { name: "Games" });
    expect(appsBtn.getAttribute("aria-pressed")).toBe("true");
    expect(gamesBtn.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(gamesBtn);
    expect(onChange).toHaveBeenCalledWith("games");
  });

  it("renders multi-port GameCard with uniform genres subtitle, ways count footer, and no per-port ratings", () => {
    const onOpen = vi.fn();
    const game: GameCatalogItem = {
      id: "g_oot",
      slug: "ocarina-of-time",
      title: "The Legend of Zelda: Ocarina of Time",
      year: 1998,
      originalSystems: ["n64"],
      genres: ["Adventure", "Role-playing (RPG)"],
      appCount: 3,
      supportedOS: ["windows", "linux", "macos"],
      easySetup: true,
      recommended: 12,
      reportIssues: 1,
      reportMinor: 1,
      reportBroken: 0,
      addedAt: 1000,
    };
    wrap(<GameCard game={game} consoleNames={{ n64: "Nintendo 64" }} badge="In library" onOpen={onOpen} />);
    expect(screen.getByText("The Legend of Zelda: Ocarina of Time")).toBeTruthy();
    expect(screen.getByText("Nintendo 64 · 1998")).toBeTruthy();
    expect(screen.getByText("Adventure · RPG")).toBeTruthy();
    expect(screen.getByText("3 ways to play")).toBeTruthy();
    expect(screen.queryByText(/Runs great/)).toBeNull();
    expect(screen.getByText("In library")).toBeTruthy();
    expect(screen.getByText("Easy setup")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "The Legend of Zelda: Ocarina of Time" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("renders single-port GameCard with the same uniform genres + ways-to-play layout and shows matched alias when searching", () => {
    const single: GameCatalogItem = {
      id: "g_mm",
      slug: "majoras-mask",
      title: "Majora's Mask",
      originalSystems: ["n64"],
      genres: ["Puzzle", "Adventure"],
      appCount: 1,
      singleApp: { id: "e_2ship", slug: "2ship2harkinian", projectName: "2Ship2Harkinian" },
      supportedOS: ["windows"],
      recommended: 5,
      reportIssues: 0,
      reportBroken: 0,
      addedAt: 1000,
    };
    wrap(<GameCard game={single} consoleNames={{ n64: "Nintendo 64" }} onOpen={() => {}} />);
    expect(screen.getByText("Puzzle · Adventure")).toBeTruthy();
    expect(screen.getByText("1 way to play")).toBeTruthy();
    expect(screen.queryByText("2Ship2Harkinian")).toBeNull();
    expect(screen.queryByText(/Runs great|Not rated yet/)).toBeNull();

    cleanup();
    wrap(<GameCard game={{ ...single, matched: "Zelda Gaiden (Japan)" }} onOpen={() => {}} />);
    expect(screen.getByText("Also known as Zelda Gaiden (Japan)")).toBeTruthy();
    expect(screen.getByText("1 way to play")).toBeTruthy();
  });
});
