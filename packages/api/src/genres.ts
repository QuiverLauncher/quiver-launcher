/**
 * Canonical game genres shared across the catalog API, website, and launcher.
 * Maps raw IGDB `genres` and whitelisted gameplay `themes` into 21 stable IDs
 * that fit inside a single 32-bit integer bitmask for fast D1/Convex filtering.
 */
export const GENRES = [
  "action",
  "adventure",
  "arcade",
  "card-board",
  "fighting",
  "hack-and-slash",
  "horror",
  "music",
  "party",
  "platformer",
  "puzzle",
  "racing",
  "rpg",
  "sandbox",
  "shooter",
  "simulator",
  "sports",
  "stealth",
  "strategy",
  "survival",
  "visual-novel",
] as const;

export type Genre = (typeof GENRES)[number];

const GENRE_ALIASES: Readonly<Record<string, Genre>> = {
  action: "action",
  adventure: "adventure",
  "point-and-click": "adventure",
  "point and click": "adventure",
  arcade: "arcade",
  pinball: "arcade",
  "card-board": "card-board",
  "card & board": "card-board",
  "card & board game": "card-board",
  "card and board": "card-board",
  "card and board game": "card-board",
  "board game": "card-board",
  "card game": "card-board",
  fighting: "fighting",
  "hack-and-slash": "hack-and-slash",
  "hack & slash": "hack-and-slash",
  "hack and slash": "hack-and-slash",
  "hack and slash/beat 'em up": "hack-and-slash",
  "beat 'em up": "hack-and-slash",
  "beat em up": "hack-and-slash",
  horror: "horror",
  music: "music",
  "music & rhythm": "music",
  "music and rhythm": "music",
  rhythm: "music",
  party: "party",
  platformer: "platformer",
  platformers: "platformer",
  platform: "platformer",
  puzzle: "puzzle",
  "quiz/trivia": "puzzle",
  quiz: "puzzle",
  trivia: "puzzle",
  racing: "racing",
  rpg: "rpg",
  "role-playing (rpg)": "rpg",
  "role-playing": "rpg",
  "role playing": "rpg",
  sandbox: "sandbox",
  "sandbox & open world": "sandbox",
  "sandbox and open world": "sandbox",
  "open world": "sandbox",
  "open-world": "sandbox",
  shooter: "shooter",
  shooters: "shooter",
  simulator: "simulator",
  simulation: "simulator",
  sports: "sports",
  sport: "sports",
  stealth: "stealth",
  strategy: "strategy",
  "real time strategy (rts)": "strategy",
  rts: "strategy",
  "turn-based strategy (tbs)": "strategy",
  tbs: "strategy",
  tactical: "strategy",
  moba: "strategy",
  survival: "survival",
  "visual-novel": "visual-novel",
  "visual novel": "visual-novel",
};

/** Normalizes a canonical genre id or raw IGDB genre/theme string, or undefined if unrecognized/ignored. */
export function canonicalGenre(raw: string): Genre | undefined {
  const key = raw.trim().toLowerCase().replace(/\s+/g, " ");
  return key ? GENRE_ALIASES[key] : undefined;
}

/**
 * Normalizes raw IGDB `genres` and optional gameplay `themes` into deduplicated
 * canonical genre IDs, preserving `genres` ahead of `themes` so specific genres
 * stay first.
 */
export function canonicalGenres(genres?: readonly string[], themes?: readonly string[]): Genre[] {
  const seen = new Set<Genre>();
  const out: Genre[] = [];
  for (const list of [genres, themes]) {
    if (!list) continue;
    for (const raw of list) {
      const id = canonicalGenre(raw);
      if (id && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  return out;
}

/**
 * Picks a game/app's primary genre for single-bucket grouping (e.g. Library Group by genre):
 * prefers any specific gameplay genre over broad `"action"`, falling back to `"action"` only
 * when it is the sole genre.
 */
export function primaryGenre(genres?: readonly string[], themes?: readonly string[]): Genre | undefined {
  const list = canonicalGenres(genres, themes);
  return list.find((g) => g !== "action") ?? list[0];
}

/** Encodes canonical genres as a bitmask in `GENRES` order (21 bits, safe for 32-bit SQLite and JS bitwise ops). */
export function genreBits(genres?: readonly string[]): number {
  if (!genres?.length) return 0;
  let bits = 0;
  for (const raw of genres) {
    const id = canonicalGenre(raw);
    if (!id) continue;
    const index = GENRES.indexOf(id);
    if (index >= 0) bits |= 1 << index;
  }
  return bits;
}
