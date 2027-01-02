// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { Client } from "@quiverlauncher/api";
import { useGameYears } from "./game-years";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A site whose answers wait to be let go. */
function site() {
  const asked: string[] = [];
  const held: (() => void)[] = [];
  const game = async (slug: string) => {
    asked.push(slug);
    await new Promise<void>((go) => held.push(go));
    return { game: { year: 1999 } };
  };
  const answer = () => act(async () => {
    held.splice(0).forEach((go) => go());
    await new Promise((r) => setTimeout(r, 80));
  });
  return { client: { game: vi.fn(game) } as unknown as Client, asked, held, answer };
}

const roots: Root[] = [];
function open(client: Client, slugs: string[]) {
  const root = createRoot(document.createElement("div"));
  roots.push(root);
  const now = {} as { years: Record<string, number | null> };
  const Years = ({ wanted }: { wanted: boolean }) => ((now.years = useGameYears(client, slugs, wanted)), null);
  return { now, show: (wanted: boolean) => act(async () => root.render(<Years wanted={wanted} />)), close: () => act(async () => root.unmount()) };
}
afterEach(() => act(async () => roots.splice(0).forEach((root) => root.unmount())));

const slugsOf = (name: string) => Array.from({ length: 10 }, (_, i) => `${name}-${i}`);

it("asks for every game's year, a few at a time", async () => {
  const { client, asked, answer } = site();
  const slugs = slugsOf("all");
  const { now, show } = open(client, slugs);
  await show(true);
  expect(asked).toEqual(slugs.slice(0, 4));
  for (let i = 0; i < 3; i++) await answer();
  expect(asked).toEqual(slugs);
  expect(slugs.every((slug) => now.years[slug] === 1999)).toBe(true);
});

it("stops asking once the years aren't wanted, and asks for the rest when they are again", async () => {
  const { client, asked, answer } = site();
  const slugs = slugsOf("stopped");
  const { show } = open(client, slugs);
  await show(true);
  await show(false);
  await answer();
  await answer();
  expect(asked).toEqual(slugs.slice(0, 4));
  await show(true);
  for (let i = 0; i < 2; i++) await answer();
  expect(asked).toEqual(slugs);
});

it("leaves another list that wants the same years to ask for them", async () => {
  const { client, asked, answer } = site();
  const slugs = slugsOf("shared");
  const [first, second] = [open(client, slugs), open(client, slugs)];
  await first.show(true);
  await second.show(true);
  await first.close();
  for (let i = 0; i < 4; i++) await answer();
  expect([...asked].sort()).toEqual(slugs);
  expect(slugs.every((slug) => second.now.years[slug] === 1999)).toBe(true);
});
