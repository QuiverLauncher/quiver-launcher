// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { i18n } from "@lingui/core";
import { GameCredits, GameFacts, GameRatingBadge, formatGameReleaseDate } from "./game";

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

  it("formats UTC release dates without local timezone shift", () => {
    const formatted = formatGameReleaseDate(Date.UTC(2003, 4, 14));
    expect(formatted).toContain("2003");
    expect(formatted).toContain("14");
  });
});
