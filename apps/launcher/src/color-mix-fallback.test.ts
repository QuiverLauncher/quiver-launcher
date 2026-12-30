import { describe, expect, it } from "vitest";
import { colorMixFallbacks, largerColours } from "./color-mix-fallback";

const SUPPORTS = "@supports (color: color-mix(in lab, red, red))";

describe("largerColours", () => {
  it("picks the colour with the larger share", () => {
    expect(largerColours("color-mix(in srgb, var(--accent) 16%, var(--panel))")).toBe("var(--panel)");
    expect(largerColours("color-mix(in oklab, var(--text) 60%, transparent)")).toBe("var(--text)");
    expect(largerColours("color-mix(in srgb, transparent, var(--accent) 70%)")).toBe("var(--accent)");
  });

  it("against transparent, drops a faint tint but keeps one from a quarter up", () => {
    expect(largerColours("color-mix(in srgb, var(--accent) 9%, transparent)")).toBe("transparent");
    expect(largerColours("color-mix(in srgb, var(--accent) 24%, transparent)")).toBe("transparent");
    expect(largerColours("color-mix(in srgb, var(--accent) 25%, transparent)")).toBe("var(--accent)");
    expect(largerColours("color-mix(in srgb, transparent 68%, var(--accent))")).toBe("var(--accent)");
  });

  it("takes the first colour on a tie or when no share is given", () => {
    expect(largerColours("color-mix(in srgb, var(--a), var(--b))")).toBe("var(--a)");
    expect(largerColours("color-mix(in srgb, var(--a) 50%, var(--b) 50%)")).toBe("var(--a)");
    expect(largerColours("color-mix(in srgb, var(--a) 30%, var(--b))")).toBe("var(--b)");
  });

  it("handles each mix in a longer value, and mixes inside mixes", () => {
    expect(largerColours("0 0 22px 2px color-mix(in srgb, var(--accent) 15%, transparent), inset 0 1px color-mix(in srgb,var(--line) 80%,#000)")).toBe(
      "0 0 22px 2px transparent, inset 0 1px var(--line)",
    );
    expect(largerColours("color-mix(in srgb, color-mix(in srgb, var(--a) 20%, var(--b)) 90%, transparent)")).toBe("var(--b)");
    expect(largerColours("var(--x, color-mix(in srgb, var(--a) 5%, transparent))")).toBe("var(--x, transparent)");
  });

  it("leaves a value it can't read as it was", () => {
    expect(largerColours("color-mix(var(--a), var(--b))")).toBe("color-mix(var(--a), var(--b))");
    expect(largerColours("var(--accent)")).toBe("var(--accent)");
    // Tailwind's shadow colours carry their share in a variable.
    const shadow = "0 1px var(--tw-shadow-color, color-mix(in oklab, var(--accent) var(--tw-shadow-alpha), transparent))";
    expect(largerColours(shadow)).toBe(shadow);
    expect(largerColours("color-mix(in srgb, var(--a) calc(var(--p) * 1%), transparent)")).toBe("color-mix(in srgb, var(--a) calc(var(--p) * 1%), transparent)");
  });
});

describe("colorMixFallbacks", () => {
  it("fixes the fallback of a block nested in its rule (Tailwind's own output, as a dev server serves it)", () => {
    const css = `.pad-halo {\n  border: 3px solid var(--accent);\n  background: var(--accent);\n  ${SUPPORTS} {\n    background: color-mix(in srgb, var(--accent) 9%, transparent);\n  }\n}`;
    const out = colorMixFallbacks(css);
    expect(out).toContain("background: transparent;");
    expect(out).toContain("background: color-mix(in srgb, var(--accent) 9%, transparent);");
    expect(out).toContain("border: 3px solid var(--accent);");
  });

  it("fixes the fallback of a block inside a variant's @media in its rule", () => {
    const css = `.c {\n  &:hover {\n    @media (hover: hover) {\n      color: var(--accent);\n      ${SUPPORTS} {\n        color: color-mix(in srgb, var(--accent) 9%, transparent);\n      }\n    }\n  }\n}`;
    expect(colorMixFallbacks(css)).toContain("color: transparent;");
  });

  it("fixes the fallback in the rule before a flattened block (a build's output)", () => {
    const css = `.pad-halo{background:var(--accent);top:0}.other{background:var(--accent)}${SUPPORTS.replace(/: /, ":").replace(/, /g, ",")}{.pad-halo{background:color-mix(in srgb,var(--accent) 9%,transparent)}}`;
    const out = colorMixFallbacks(css);
    expect(out).toContain(".pad-halo{background:transparent;top:0}");
    expect(out).toContain(".other{background:var(--accent)}");
  });

  it("looks past a rule with the same selector that hasn't the property", () => {
    const css = `.x{color:var(--accent)}.x{top:0}${SUPPORTS}{.x{color:color-mix(in srgb,var(--accent) 10%,transparent)}}`;
    expect(colorMixFallbacks(css)).toContain(".x{color:transparent}");
  });

  it("leaves a fallback Tailwind kept a color-mix() in, and other @supports blocks, alone", () => {
    const kept = `.x{color:color-mix(in srgb,#f00 10%,transparent)}${SUPPORTS}{.x{color:color-mix(in srgb,#f00 10%,transparent)}}`;
    expect(colorMixFallbacks(kept)).toBe(kept);
    const other = `.x{color:var(--accent)}@supports (display: grid){.x{color:color-mix(in srgb,var(--accent) 10%,transparent)}}`;
    expect(colorMixFallbacks(other)).toBe(other);
  });
});
