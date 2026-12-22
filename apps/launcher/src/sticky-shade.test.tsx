// @vitest-environment jsdom
import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { notifyScreenShown, useStickyShade } from "./sticky-shade";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];

afterEach(() => {
  while (roots.length) {
    const root = roots.pop()!;
    act(() => root.unmount());
  }
  document.body.innerHTML = "";
});

function mount(container: HTMLElement, enabled = true) {
  const root = createRoot(container);
  roots.push(root);
  act(() => {
    root.render(<Harness enabled={enabled} />);
  });
  return {
    sentinel: container.querySelector<HTMLElement>('[data-testid="sentinel"]')!,
    box: container.querySelector<HTMLElement>('[data-testid="box"]')!,
    shade: container.querySelector<HTMLElement>('[data-testid="shade"]')!,
  };
}

function Harness({ enabled = true }: { enabled?: boolean }) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const shadeRef = useRef<HTMLDivElement>(null);
  useStickyShade({ enabled, sentinelRef, boxRef, shadeRef });
  return (
    <div className="screen">
      <div ref={sentinelRef} data-testid="sentinel" />
      <div ref={boxRef} data-testid="box">
        <div ref={shadeRef} data-testid="shade" />
      </div>
    </div>
  );
}

function setRects(el: HTMLElement, top: number, visible = true) {
  el.getBoundingClientRect = () =>
    ({
      top,
      bottom: top + (visible ? 60 : 0),
      left: 0,
      right: visible ? 1000 : 0,
      width: visible ? 1000 : 0,
      height: visible ? 60 : 0,
      x: 0,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect;
  el.getClientRects = () => (visible ? ([el.getBoundingClientRect()] as unknown as DOMRectList) : ([] as unknown as DOMRectList));
}

describe("useStickyShade", () => {
  it("toggles shade opacity on scroll and preserves it when hidden or detached", () => {
    const shell = document.createElement("div");
    shell.className = "shell";
    const main = document.createElement("main");
    const host = document.createElement("div");
    shell.append(main);
    main.append(host);
    document.body.append(shell);

    const { sentinel, box, shade } = mount(host);

    // Unstuck at top
    setRects(sentinel, 68, true);
    setRects(box, 68, true);
    act(() => {
      main.dispatchEvent(new Event("scroll"));
    });
    expect(shade.style.opacity).toBe("0");
    expect(box.hasAttribute("data-stuck")).toBe(false);

    // Scrolled past pin point
    setRects(sentinel, -200, true);
    setRects(box, 56, true);
    act(() => {
      main.dispatchEvent(new Event("scroll"));
    });
    expect(shade.style.opacity).toBe("1");
    expect(box.hasAttribute("data-stuck")).toBe(true);

    // Hidden while another page is stacked (display: none -> empty client rects, 0/0 rects): must NOT clear opacity!
    setRects(sentinel, 0, false);
    setRects(box, 0, false);
    act(() => {
      main.dispatchEvent(new Event("scroll"));
    });
    expect(shade.style.opacity).toBe("1");

    // Detached by KeptScreen (box.remove()): scrolling main on another tab must NOT clear opacity!
    host.remove();
    act(() => {
      main.dispatchEvent(new Event("scroll"));
    });
    expect(shade.style.opacity).toBe("1");

    // Re-attached at same scrollTop: notifyScreenShown() reconciles immediately even without a scroll event.
    main.append(host);
    setRects(sentinel, -200, true);
    setRects(box, 56, true);
    act(() => {
      notifyScreenShown();
    });
    expect(shade.style.opacity).toBe("1");
    expect(box.hasAttribute("data-stuck")).toBe(true);
  });

  it("still binds to .shell > main if mounted while detached by KeptScreen", () => {
    const shell = document.createElement("div");
    shell.className = "shell";
    const main = document.createElement("main");
    shell.append(main);
    document.body.append(shell);

    // Detached portal container (like KeptScreen when shown={false} on startup)
    const detached = document.createElement("div");
    const { sentinel, box, shade } = mount(detached);

    // Later attached when switching tabs
    main.append(detached);
    setRects(sentinel, -150, true);
    setRects(box, 56, true);
    act(() => {
      notifyScreenShown();
    });
    expect(shade.style.opacity).toBe("1");
    expect(box.hasAttribute("data-stuck")).toBe(true);

    // Subsequent scrolls on main work normally
    setRects(sentinel, 68, true);
    setRects(box, 68, true);
    act(() => {
      main.dispatchEvent(new Event("scroll"));
    });
    expect(shade.style.opacity).toBe("0");
    expect(box.hasAttribute("data-stuck")).toBe(false);
  });
});
