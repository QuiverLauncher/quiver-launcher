import { describe, expect, it } from "vitest";
import type { Entry } from "@quiverlauncher/api";
import type { ManifestGames } from "./native";
import type { Install } from "./store";
import { isSubGameReady, projectLibraryEntries, projectSubGame, resolvePackGames, withGameArtwork, withHydratedGameArts } from "./packs";
import { libraryModeOf } from "./view";
import { packCollageArts } from "@quiverlauncher/ui";
import { isStack, stacks } from "./group";

const makeEntry = (id: string, projectName: string, games: { id: string; title: string; art?: string; portGameId?: string }[], extra: Partial<Entry> = {}): Entry =>
  ({
    id,
    slug: id,
    name: projectName,
    description: "",
    projectName,
    games: games.map((g) => ({ slug: g.id, ...g })),
    tags: [],
    launcher: { folderName: id, filesToAdd: [] },
    projectType: "port",
    supportedOS: ["windows"],
    recommended: 0,
    reviewCount: 0,
    reportIssues: 0,
    reportBroken: 0,
    addedAt: 0,
    ...extra,
  }) as Entry;

const manifestPack = (games: { id: string; name: string; inputs?: string[]; args?: boolean; console?: string }[]): ManifestGames => ({
  kind: "pack",
  games: games.map((g) => ({
    id: g.id,
    name: g.name,
    console: g.console ?? null,
    hasArgs: g.args ?? true,
    inputs: g.inputs ?? [],
    saves: [],
    editions: [],
  })),
});

describe("multi-game pack projection and Combine same game", () => {
  const countryBox = makeEntry("country-box", "Country-Box", [
    { id: "dkcr", title: "Donkey Kong Country Returns HD", art: "https://cdn/dkcr.webp", portGameId: "dkcr" },
    { id: "dkctf", title: "Donkey Kong Country: Tropical Freeze", art: "https://cdn/dkctf.webp", portGameId: "dkctf" },
  ]);
  const countryManifest = manifestPack([
    { id: "dkcr", name: "Donkey Kong Country Returns HD", console: "switch" },
    { id: "dkctf", name: "Donkey Kong Country: Tropical Freeze", console: "switch" },
  ]);

  const g1r = makeEntry("g1r", "G1R Deluxe", [
    { id: "pk-red", title: "Pokemon Red", art: "https://cdn/red.webp", portGameId: "red" },
    { id: "pk-blue", title: "Pokemon Blue", art: "https://cdn/blue.webp", portGameId: "blue" },
    { id: "pk-yellow", title: "Pokemon Yellow", art: "https://cdn/yellow.webp", portGameId: "yellow" },
    { id: "pk-gold", title: "Pokemon Gold", art: "https://cdn/gold.webp", portGameId: "gold" },
  ]);
  const g1rManifest = manifestPack([
    { id: "red", name: "Pokemon Red", inputs: ["rom-red"] },
    { id: "blue", name: "Pokemon Blue", inputs: ["rom-blue"] },
    { id: "yellow", name: "Pokemon Yellow", inputs: ["rom-yellow"] },
    { id: "gold", name: "Pokemon Gold", inputs: ["rom-gold"], console: "gbc" },
  ]);
  const pokeRedStandalone = makeEntry("pokered", "PokeRed Recomp", [{ id: "pk-red", title: "Pokemon Red", art: "https://cdn/red.webp" }]);
  const buildLauncher = makeEntry(
    "build-launcher",
    "Build Launcher",
    [
      { id: "duke3d", title: "Duke Nukem 3D" },
      { id: "blood", title: "Blood" },
    ],
    { projectType: "tool" },
  );

  it("auto-splits small packs (<=3 games) under Smart mode, and keeps engines unsplit", () => {
    const projected = projectLibraryEntries([countryBox, buildLauncher], {
      byGame: true,
      splitPacks: "smart",
      manifests: { "country-box": countryManifest },
      installs: {},
      pinned: {},
      hidden: {},
    });
    expect(projected.map((e) => e.packGame?.title ?? e.projectName)).toEqual([
      "Donkey Kong Country Returns HD",
      "Donkey Kong Country: Tropical Freeze",
      "Build Launcher",
    ]);
    expect(projected[0].libraryArt?.capsule).toBe("https://cdn/dkcr.webp");
    expect(projected[1].libraryArt?.capsule).toBe("https://cdn/dkctf.webp");
  });

  it("keeps 4+ game packs compact under Smart mode, showing only set-up or pinned sub-games alongside the pack", () => {
    const install = {
      folder: "g1r",
      version: "1.0",
      installedAt: 1,
      executables: [],
      copies: { "port-rom-gold": { path: "/roms/gold.gbc", at: 1 } },
    } as unknown as Install;
    const projected = projectLibraryEntries([g1r], {
      byGame: true,
      splitPacks: "smart",
      manifests: { g1r: g1rManifest },
      installs: { g1r: install },
      pinned: {},
      hidden: {},
    });
    expect(projected.map((e) => e.packGame?.title ?? e.projectName)).toEqual(["G1R Deluxe", "Pokemon Gold"]);
    expect(projected[1].consoles).toEqual(["gbc"]);
  });

  it("counts a sub-game as set up without its optional files", () => {
    // As the setup file says, whether or not the optional one is among the files asked for just now.
    const portFiles = [{ id: "port-rom", portInput: "rom", label: "ROM", accepted: [] }];
    const manifest = { ...g1rManifest, games: g1rManifest.games.map((g) => ({ ...g, inputs: ["rom", "music"], optionalInputs: ["music"] })) };
    const target = resolvePackGames(g1r, manifest).games[0];
    const rom = { path: "/roms/red.gb", at: 1 };
    expect(isSubGameReady(g1r, { portFiles, copies: { "port-rom": rom } }, target)).toBe(true);
    expect(isSubGameReady(g1r, { portFiles, copies: { "port-music": rom } }, target)).toBe(false);
    expect(isSubGameReady(g1r, { portFiles, copies: { "port-rom": rom, "port-music": { ...rom, wrong: "bad file" } } }, target)).toBe(false);
    // Nothing given is nothing set up.
    expect(isSubGameReady(g1r, { portFiles, copies: {} }, { ...target, inputs: ["music"] })).toBe(false);
  });

  it("merges split pack games with standalone ports into one Combine same game stack", () => {
    const projected = projectLibraryEntries([g1r, pokeRedStandalone], {
      byGame: true,
      splitPacks: "all",
      manifests: { g1r: g1rManifest },
      installs: {},
      pinned: {},
      hidden: {},
    });
    const cards = stacks(projected, () => ({ installed: false }));
    const redCard = cards.find((c) => isStack(c) && c.game.id === "pk-red");
    expect(redCard && isStack(redCard)).toBe(true);
    if (redCard && isStack(redCard)) {
      expect(redCard.ports.map((p) => p.projectName)).toEqual(["G1R Deluxe", "PokeRed Recomp"]);
      expect(redCard.ports[0].packGame?.portGameId).toBe("red");
    }
  });

  it("keeps every pack as one card under One card mode", () => {
    const projected = projectLibraryEntries([countryBox, g1r], {
      byGame: true,
      splitPacks: "none",
      manifests: { "country-box": countryManifest, g1r: g1rManifest },
      installs: {},
      pinned: {},
      hidden: {},
    });
    expect(projected.map((e) => e.projectName)).toEqual(["Country-Box", "G1R Deluxe"]);
  });

  it("matches catalog games by normalized title when portGameId isn't set in catalog yet", () => {
    const unmapped = makeEntry("g1r", "G1R Deluxe", [
      { id: "pk-red", title: "Pokémon Red", art: "https://cdn/red.webp" },
      { id: "pk-gold", title: "Pokémon Gold", art: "https://cdn/gold.webp" },
    ]);
    const res = resolvePackGames(unmapped, g1rManifest);
    expect(res.games[0].gameId).toBe("pk-red");
    expect(res.games[0].art).toBe("https://cdn/red.webp");
    expect(res.games[3].gameId).toBe("pk-gold");
  });

  it("never stamps games[0] box art onto other split games and hydrates each game's own libraryArt", () => {
    const legacyG1r = makeEntry(
      "g1r",
      "G1R Deluxe",
      [
        { id: "pk-red", title: "Pokemon Red" },
        { id: "pk-blue", title: "Pokemon Blue" },
        { id: "pk-gold", title: "Pokemon Gold" },
      ],
      {
        libraryArt: { capsule: "https://cdn/red-capsule.webp", header: "https://cdn/red-header.webp" },
        artwork: "https://cdn/red-icon.webp",
        artworkFromGame: true,
        launcher: { folderName: "g1r", filesToAdd: [], multiGamePack: true },
      },
    );

    // Before hydration: Red keeps games[0]'s art, while Blue and Gold must NOT show Red's box art.
    const before = projectLibraryEntries([legacyG1r], {
      byGame: true,
      splitPacks: "all",
      manifests: {},
      installs: {},
      pinned: {},
      hidden: {},
    });
    expect(before[0].libraryArt?.capsule).toBe("https://cdn/red-capsule.webp");
    expect(before[1].libraryArt).toBeUndefined();
    expect(before[2].libraryArt).toBeUndefined();

    // After CDN hydration: each game gets its own capsule/header/hero/icon.
    const gameArts = {
      "pk-red": {
        libraryArt: { capsule: "https://cdn/red-capsule.webp", header: "https://cdn/red-header.webp" },
        artwork: "https://cdn/red-icon.webp",
      },
      "pk-blue": {
        libraryArt: { capsule: "https://cdn/blue-capsule.webp", header: "https://cdn/blue-header.webp" },
        artwork: "https://cdn/blue-icon.webp",
      },
      "pk-gold": {
        libraryArt: { capsule: "https://cdn/gold-capsule.webp", header: "https://cdn/gold-header.webp" },
        artwork: "https://cdn/gold-icon.webp",
      },
    };
    const after = projectLibraryEntries([legacyG1r], {
      byGame: true,
      splitPacks: "all",
      manifests: {},
      installs: {},
      pinned: {},
      hidden: {},
      gameArts,
    });
    expect(after.map((e) => e.libraryArt?.capsule)).toEqual([
      "https://cdn/red-capsule.webp",
      "https://cdn/blue-capsule.webp",
      "https://cdn/gold-capsule.webp",
    ]);
    expect(after.map((e) => e.libraryArt?.header)).toEqual([
      "https://cdn/red-header.webp",
      "https://cdn/blue-header.webp",
      "https://cdn/gold-header.webp",
    ]);
    expect(after[1].artwork).toBe("https://cdn/blue-icon.webp");

    // Unsplit pack card also gets hydrated games[].art so PackCollage shows distinct covers.
    const hydratedPack = withHydratedGameArts(legacyG1r, gameArts);
    expect(packCollageArts(hydratedPack)).toEqual([
      "https://cdn/red-capsule.webp",
      "https://cdn/blue-capsule.webp",
      "https://cdn/gold-capsule.webp",
    ]);

    // Projected sub-game does not retain parent's cached remoteArt backup.
    const withCachedParent = { ...legacyG1r, remoteArt: { libraryArt: legacyG1r.libraryArt } } as Entry;
    const projectedBlue = projectSubGame(withCachedParent, resolvePackGames(legacyG1r, undefined, undefined, gameArts).games[1]);
    expect("remoteArt" in projectedBlue).toBe(false);
  });

  it("splits multi-game catalog ports without recomplauncher.json and stacks matching games across ports, honoring multiGamePack: false", () => {
    const oracleGames = [
      { id: "ooa", title: "The Legend of Zelda: Oracle of Ages", art: "https://cdn/ooa.webp" },
      { id: "oos", title: "The Legend of Zelda: Oracle of Seasons", art: "https://cdn/oos.webp" },
    ];
    const oraclePortable = makeEntry("oracle-portable", "Oracle Portable", oracleGames);
    const oraclesDecomp = makeEntry("oracles-decomp", "Oracles Decomp", oracleGames);
    const oraclesProject = makeEntry("oracles-project", "The Oracles Project", oracleGames);
    const optedOut = makeEntry("opted-out", "Opted Out Pack", oracleGames, {
      launcher: { folderName: "opted-out", filesToAdd: [], multiGamePack: false },
    });

    const projected = projectLibraryEntries([oraclePortable, oraclesDecomp, oraclesProject, optedOut], {
      byGame: true,
      splitPacks: "smart",
      manifests: {},
      installs: {},
      pinned: {},
      hidden: {},
    });
    const cards = stacks(projected, () => ({ installed: false }));
    const agesStack = cards.find((c) => isStack(c) && c.game.id === "ooa");
    const seasonsStack = cards.find((c) => isStack(c) && c.game.id === "oos");
    expect(agesStack && isStack(agesStack) ? agesStack.ports.map((p) => p.projectName) : []).toEqual([
      "Oracle Portable",
      "Oracles Decomp",
      "The Oracles Project",
    ]);
    expect(seasonsStack && isStack(seasonsStack) ? seasonsStack.ports.map((p) => p.projectName) : []).toEqual([
      "Oracle Portable",
      "Oracles Decomp",
      "The Oracles Project",
    ]);
    // Opted-out port stays on its own unsplit card.
    expect(cards.some((c) => !isStack(c) && c.id === "opted-out")).toBe(true);
  });

  it("withGameArtwork uses the original game's box art when Card artwork is Game, preserving player custom art overrides", () => {
    const soh = makeEntry(
      "soh",
      "Ship of Harkinian",
      [{ id: "oot", title: "The Legend of Zelda: Ocarina of Time" }],
      { libraryArt: { capsule: "https://cdn/soh-capsule.webp", header: "https://cdn/soh-header.webp" } },
    );
    const gameArts = {
      oot: {
        libraryArt: { capsule: "https://cdn/oot-capsule.webp", header: "https://cdn/oot-header.webp" },
      },
    };
    const asGame = withGameArtwork(soh, { hasCustomArt: false, gameArts });
    expect(asGame.libraryArt?.capsule).toBe("https://cdn/oot-capsule.webp");
    expect(asGame.libraryArt?.header).toBe("https://cdn/oot-header.webp");

    // Player's manual custom override always wins.
    const withCustom = withGameArtwork(soh, { hasCustomArt: true, gameArts });
    expect(withCustom).toBe(soh);
    expect(withCustom.libraryArt?.capsule).toBe("https://cdn/soh-capsule.webp");

    // libraryModeOf detects pure Games, pure Apps, and custom hybrids.
    expect(libraryModeOf({ byGame: true, nameOrder: "game", artSource: "game" })).toBe("games");
    expect(libraryModeOf({ byGame: false, nameOrder: "app", artSource: "app" })).toBe("apps");
    expect(libraryModeOf({ byGame: true, nameOrder: "game", artSource: "app" })).toBeNull();
  });
});
