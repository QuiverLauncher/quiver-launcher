/**
 * A player without a picture: an animal for the first letter of their name, in place of the letter (C, a cat, for
 * Captain Sparrow). Accents don't count (É is E); a name starting with no letter A to Z gets a paw.
 */
const ANIMALS: Record<string, string> = {
  A: "🐵", B: "🐻", C: "🐱", D: "🐶", E: "🐘", F: "🦊", G: "🦒", H: "🐹", I: "🦎", J: "🪼", K: "🐨", L: "🦁", M: "🐭",
  N: "🐋", O: "🦉", P: "🐼", Q: "🐦", R: "🐰", S: "🐑", T: "🐯", U: "🦄", V: "🦅", W: "🐺", X: "🐟", Y: "🐂", Z: "🦓",
};

export const animalFor = (name: string) => ANIMALS[name.normalize("NFD").trim().charAt(0).toUpperCase()] ?? "🐾";
