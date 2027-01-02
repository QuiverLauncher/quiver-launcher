// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { Client, Release } from "@quiverlauncher/api";
import { useAppTargets } from "./app-targets";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const release = (n: number, prerelease: boolean, architecture: string) =>
  ({ id: `r${n}`, version: `${n}`, releasedAt: n, prerelease, assets: [{ id: `a${n}`, os: "linux", architecture }] }) as Release;

/** What `releases` (newest first) run on, and how often the site was asked. */
async function targets(list: Release[]) {
  const releases = vi.fn(async (_slug: string, limit = 5) => ({ items: list.slice(0, limit), nextCursor: list.length > limit ? "next" : null, isDone: list.length <= limit }));
  const client = { releases } as unknown as Client;
  const apps = [{ id: "app", slug: "app" }];
  let found: ReturnType<typeof useAppTargets> | undefined;
  const Asks = () => ((found = useAppTargets(client, apps, true)), null);
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Asks />));
  await vi.waitFor(() => expect(found?.waiting).toBe(false));
  act(() => root.unmount());
  return { runs: [...found!.targets.app!].sort(), asked: releases.mock.calls.length };
}

it("counts an app's stable release behind twenty newer pre-releases, with one request", async () => {
  const pre = Array.from({ length: 20 }, (_, i) => release(40 - i, true, "x64"));
  expect(await targets([...pre, release(1, false, "arm64")])).toEqual({ runs: ["linux:arm64", "linux:x64"], asked: 1 });
  // The most releases the site publishes of an app.
  const most = Array.from({ length: 99 }, (_, i) => release(200 - i, true, "x64"));
  expect(await targets([...most, release(1, false, "arm64")])).toEqual({ runs: ["linux:arm64", "linux:x64"], asked: 1 });
});

it("counts only the newest stable release and a newer pre-release, or the newest pre-release alone", async () => {
  expect((await targets([release(4, true, "x64"), release(3, true, "arm"), release(2, false, "arm64"), release(1, false, "x86")])).runs).toEqual(["linux:arm64", "linux:x64"]);
  expect((await targets([release(4, false, "x64"), release(3, true, "arm64")])).runs).toEqual(["linux:x64"]);
  expect((await targets([release(4, true, "arm64"), release(3, true, "x64")])).runs).toEqual(["linux:arm64"]);
});
