// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InputRouter } from "../input/router";
import { useScrub } from "./scrub";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("useScrub", () => {
  let root: Root;
  let box: HTMLElement;
  let router: InputRouter;
  let opened: (string | null)[];
  let scrub: ReturnType<typeof useScrub<string | null>>;

  function Harness() {
    scrub = useScrub<string | null>(router, (id) => opened.push(id));
    return <p>{scrub.scrubbed === undefined ? "-" : String(scrub.scrubbed)}</p>;
  }

  beforeEach(() => {
    router = new InputRouter();
    router.push({ onAction: () => {}, hints: () => [] });
    opened = [];
    box = document.createElement("div");
    root = createRoot(box);
    act(() => root.render(<Harness />));
  });
  afterEach(() => act(() => root.unmount()));

  const release = () => router.dispatch({ action: "tabNext", phase: "release" });

  it("opens the highlighted one on release, once, and clears the highlight", () => {
    act(() => scrub.scrubTo("snes"));
    expect(box.textContent).toBe("snes");
    act(release);
    act(release);
    expect(opened).toEqual(["snes"]);
    expect(box.textContent).toBe("-");
  });

  it("opens the one on the screen when a repeat hasn't been drawn by the release", () => {
    act(() => scrub.scrubTo("gg"));
    act(() => {
      scrub.scrubTo("saturn");
      expect(scrub.scrubbing.current).toBe("saturn");
      expect(box.textContent).toBe("gg");
      release();
    });
    expect(opened).toEqual(["gg"]);
    expect(box.textContent).toBe("-");
  });

  it("opens nothing more than the press did when no repeat has been drawn", () => {
    act(() => {
      scrub.scrubTo("gb");
      release();
    });
    expect(opened).toEqual([]);
    expect(scrub.scrubbing.current).toBeUndefined();
  });

  it("opens null, Discover's All consoles, as any other", () => {
    act(() => scrub.scrubTo(null));
    act(release);
    expect(opened).toEqual([null]);
  });

  it("drops the highlight, opening nothing, when what's held is forgotten, and starts again from the next press", () => {
    act(() => scrub.scrubTo("snes"));
    act(() => router.letGo());
    expect(box.textContent).toBe("-");
    expect(scrub.scrubbing.current).toBeUndefined();
    // Its release, heard late.
    act(release);
    expect(opened).toEqual([]);
    act(() => scrub.scrubTo("gg"));
    act(release);
    expect(opened).toEqual(["gg"]);
  });
});
