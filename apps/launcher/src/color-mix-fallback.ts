/**
 * Fallbacks for webviews older than Chromium 111 / Safari 16.2, which can't draw `color-mix()` (an Android 13
 * handheld's built-in WebView 109, issue 860).
 *
 * Tailwind writes every declaration with a `color-mix()` it can't work out at build time (one of a `var()`, as nearly
 * all of ours are) twice: a fallback, then the declaration itself under `@supports (color: color-mix(in lab, red,
 * red))`. Its fallback is the mix's first colour at full strength, so `color-mix(in srgb, var(--accent) 9%,
 * transparent)`, the focus box's faint fill, became a solid accent block over the item it marks, and the Sign in
 * button's `var(--accent) 16%, var(--panel)` an accent square with accent text on it.
 *
 * This puts the colour with the larger share of each mix in the fallback instead (the first on a tie): a faint tint
 * falls back to its `transparent` or to the colour under it, and a mostly-solid colour to itself. Only fallbacks that
 * Tailwind left without a `color-mix()` are changed; one it kept has fixed colours that the build works out on its own.
 */
import postcss, { type AtRule, type ChildNode, type Container, type Declaration, type Rule } from "postcss";

const SUPPORTS = /^\(\s*color\s*:\s*color-mix\(\s*in\s+lab\s*,\s*red\s*,\s*red\s*\)\s*\)$/i;

/** `css` with the fallback of each `@supports (color: color-mix(…))` declaration given the mix's larger colour. */
export function colorMixFallbacks(css: string): string {
  if (!css.includes("color-mix(in lab")) return css;
  const root = postcss.parse(css);
  let changed = false;
  root.walkAtRules("supports", (rule) => {
    if (!SUPPORTS.test(rule.params.trim())) return;
    const parent = rule.parent;
    // Tailwind's own output nests the block in the rule it belongs to (a dev server's); the build flattens it into a
    // rule of its own with the same selector, after the one with the fallback.
    if (parent?.type === "rule") {
      for (const decl of declarationsOf(rule)) changed = fix(fallbackBefore(parent as Rule, rule, decl.prop), decl) || changed;
      return;
    }
    rule.each((child) => {
      if (child.type !== "rule") return;
      for (const decl of declarationsOf(child)) changed = fix(fallbackAbove(rule, child.selector, decl.prop), decl) || changed;
    });
  });
  return changed ? root.toString() : css;
}

function declarationsOf(container: Container): Declaration[] {
  return (container.nodes ?? []).filter((node): node is Declaration => node.type === "decl");
}

/** The last declaration of `prop` in `rule`, before `before` if given. */
function fallbackBefore(rule: Rule, before: ChildNode | undefined, prop: string): Declaration | undefined {
  const nodes = rule.nodes ?? [];
  const end = before ? nodes.indexOf(before) : nodes.length;
  for (let i = end - 1; i >= 0; i--) {
    const node = nodes[i];
    if (node.type === "decl" && node.prop === prop) return node;
  }
  return undefined;
}

/** The last declaration of `prop` in the nearest rule before `at`, among its siblings, with `selector` and one. */
function fallbackAbove(at: AtRule, selector: string, prop: string): Declaration | undefined {
  for (let node = at.prev(); node; node = node.prev()) {
    if (node.type !== "rule" || node.selector !== selector) continue;
    const found = fallbackBefore(node, undefined, prop);
    if (found) return found;
  }
  return undefined;
}

function fix(target: Declaration | undefined, decl: Declaration): boolean {
  if (!target || target.value.includes("color-mix(")) return false;
  const value = largerColours(decl.value);
  if (value === decl.value || value === target.value) return false;
  target.value = value;
  return true;
}

/** `value` with each `color-mix()` (innermost first) replaced by its colour with the larger share. */
export function largerColours(value: string): string {
  let out = value;
  for (let at = innermost(out); at >= 0; at = innermost(out)) {
    const open = at + "color-mix(".length;
    const close = closing(out, open);
    if (close < 0) return value;
    const larger = largerOf(out.slice(open, close));
    if (larger === undefined) return value;
    out = out.slice(0, at) + larger + out.slice(close + 1);
  }
  return out;
}

/** Where the last `color-mix(` starts: it holds no other one, as any inside it would start later. */
function innermost(value: string): number {
  return value.toLowerCase().lastIndexOf("color-mix(");
}

/** The index of the `)` that closes the bracket opened just before `from`. */
function closing(value: string, from: number): number {
  let depth = 1;
  for (let i = from; i < value.length; i++) {
    if (value[i] === "(") depth++;
    else if (value[i] === ")" && --depth === 0) return i;
  }
  return -1;
}

/** `in srgb, A p%, B q%`'s colour with the larger share, as CSS defines the shares when one or both are left out. */
function largerOf(args: string): string | undefined {
  const parts = splitTop(args);
  if (parts.length !== 3 || !/^in\s/i.test(parts[0])) return undefined;
  const [a, b] = [colourAndShare(parts[1]), colourAndShare(parts[2])];
  const shareA = a.share ?? (b.share === undefined ? 50 : 100 - b.share);
  const shareB = b.share ?? 100 - shareA;
  return shareB > shareA ? b.colour : a.colour;
}

function colourAndShare(part: string): { colour: string; share?: number } {
  const words = splitWords(part.trim());
  const at = words.findIndex((word) => /^-?[\d.]+%$/.test(word));
  if (at < 0) return { colour: words.join(" ") };
  const share = parseFloat(words[at]);
  words.splice(at, 1);
  return { colour: words.join(" "), share };
}

/** Split on commas outside brackets. */
function splitTop(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === "," && depth === 0) {
      parts.push(text.slice(from, i).trim());
      from = i + 1;
    }
  }
  parts.push(text.slice(from).trim());
  return parts;
}

/** Split on spaces outside brackets. */
function splitWords(text: string): string[] {
  const words: string[] = [];
  let depth = 0;
  let word = "";
  for (const c of text) {
    if (c === "(") depth++;
    else if (c === ")") depth--;
    if (/\s/.test(c) && depth === 0) {
      if (word) words.push(word);
      word = "";
    } else word += c;
  }
  if (word) words.push(word);
  return words;
}
