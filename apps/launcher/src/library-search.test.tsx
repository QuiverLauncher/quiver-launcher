// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIBRARY_SEARCH_DEBOUNCE_MS, LibrarySearchInput, buildSearchHaystack } from "./library-search";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  while (roots.length) {
    const root = roots.pop()!;
    act(() => root.unmount());
  }
  document.body.innerHTML = "";
  vi.useRealTimers();
});

function setNativeValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("LibrarySearchInput", () => {
  it("reflects rapid typing synchronously in the input while debouncing onCommit", () => {
    const onCommit = vi.fn();
    const liveValueRef = { current: "" };
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    roots.push(root);

    act(() => {
      root.render(
        <LibrarySearchInput
          value=""
          onCommit={onCommit}
          liveValueRef={liveValueRef}
          variant="sidebar"
          placeholder="Search"
          labelClassName="search"
          activeClassName="active"
          inactiveClassName="inactive"
          inputClassName="input"
        />,
      );
    });

    const input = host.querySelector("input")!;
    // Rapidly type "zelda" one character every 25ms (< 150ms debounce)
    for (const partial of ["z", "ze", "zel", "zeld", "zelda"]) {
      act(() => {
        setNativeValue(input, partial);
      });
      expect(input.value).toBe(partial);
      expect(liveValueRef.current).toBe(partial);
      act(() => {
        vi.advanceTimersByTime(25);
      });
    }

    // No expensive library filter commit has fired during rapid typing!
    expect(onCommit).not.toHaveBeenCalled();

    // Once the debounce window elapses after the last keystroke, it commits once with the full query.
    act(() => {
      vi.advanceTimersByTime(LIBRARY_SEARCH_DEBOUNCE_MS);
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("zelda");
  });

  it("flushes immediately on Enter and clears immediately on Clear button or Escape", () => {
    const onCommit = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    roots.push(root);

    act(() => {
      root.render(
        <LibrarySearchInput
          value=""
          onCommit={onCommit}
          variant="bar"
          placeholder="Search your library"
          labelClassName="search"
          activeClassName="active"
          inactiveClassName="inactive"
          inputClassName="input"
        />,
      );
    });

    const input = host.querySelector("input")!;
    act(() => {
      setNativeValue(input, "mario");
    });
    expect(onCommit).not.toHaveBeenCalled();

    // Pressing Enter commits immediately without waiting for the debounce timer.
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("mario");

    // Clicking the clear button resets local value and commits "" immediately.
    const clearBtn = host.querySelector<HTMLButtonElement>(".search-clear")!;
    expect(clearBtn).not.toBeNull();
    act(() => {
      clearBtn.click();
    });
    expect(input.value).toBe("");
    expect(onCommit).toHaveBeenCalledTimes(2);
    expect(onCommit).toHaveBeenLastCalledWith("");

    // Escape also clears immediately when text is present.
    act(() => {
      setNativeValue(input, "sonic");
    });
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(input.value).toBe("");
    expect(onCommit).toHaveBeenCalledTimes(2); // still "" since committed was already ""
  });
});

describe("buildSearchHaystack", () => {
  it("indexes projectName, linked games, catalog tags, and user override tags case-insensitively", () => {
    const haystack = buildSearchHaystack(
      {
        projectName: "007: From Russia with Love - XBE Recomp",
        games: [{ id: "g1", slug: "frwl", title: "007: From Russia with Love" }],
        tags: ["Xbox", "Action"],
      },
      { overrides: { tags: ["Favorites"] } },
    );
    expect(haystack).toContain("xbe recomp");
    expect(haystack).toContain("from russia with love");
    expect(haystack).toContain("xbox");
    expect(haystack).toContain("favorites");
  });
});
