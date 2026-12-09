/**
 * Tauri IPC contract parity test.
 *
 * Keeps the three sides of the Tauri command seam locked in sync deterministically:
 *   1. `apps/launcher/src-tauri/src/lib.rs` (`tauri::generate_handler![...]`)
 *   2. `apps/launcher/src/native.ts` (`invoke(...)` calls)
 *   3. `e2e/stand-in.js` (mocked command handlers for WebKit E2E)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(import.meta.dirname, "..", "..", "..");
const libRs = readFileSync(resolve(repoRoot, "apps/launcher/src-tauri/src/lib.rs"), "utf8");
const nativeTs = readFileSync(resolve(repoRoot, "apps/launcher/src/native.ts"), "utf8");
const standInJs = readFileSync(resolve(repoRoot, "e2e/stand-in.js"), "utf8");

function registeredRustCommands(source: string): string[] {
  const match = source.match(/tauri::generate_handler!\[([\s\S]*?)\]/);
  if (!match) throw new Error("Could not find tauri::generate_handler![...] in lib.rs");
  return match[1]
    .replace(/\/\/[^\n]*/g, "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => entry.split("::").at(-1)!);
}

function invokedNativeCommands(source: string): string[] {
  const found: string[] = [];
  for (const m of source.matchAll(/\binvoke\b/g)) {
    let i = (m.index ?? 0) + m[0].length;
    while (i < source.length && /\s/.test(source[i])) i++;
    if (source[i] === "<") {
      let depth = 0;
      for (; i < source.length; i++) {
        if (source[i] === "<") depth++;
        else if (source[i] === ">") {
          depth--;
          if (depth === 0) {
            i++;
            break;
          }
        }
      }
      while (i < source.length && /\s/.test(source[i])) i++;
    }
    const call = source.slice(i).match(/^\(\s*"([a-z0-9_]+)"/);
    if (call) found.push(call[1]);
  }
  return found;
}

function standInMockedCommands(source: string): string[] {
  const match = source.match(/\bconst\s+answers\s*=\s*\{([\s\S]*?)\r?\n {2}\};/);
  if (!match) throw new Error("Could not find `const answers = { ... }` in e2e/stand-in.js");
  const found: string[] = [];
  for (const m of match[1].matchAll(/^\s{4}([a-z][a-z0-9_]*)\s*:/gm)) {
    found.push(m[1]);
  }
  return found;
}

describe("Tauri IPC contract parity", () => {
  const rustList = registeredRustCommands(libRs);
  const rustSet = new Set(rustList);
  const nativeList = invokedNativeCommands(nativeTs);
  const nativeSet = new Set(nativeList);
  const standInList = standInMockedCommands(standInJs);

  it("extracts commands from all three IPC files", () => {
    expect(rustSet.size).toBeGreaterThan(100);
    expect(nativeSet.size).toBeGreaterThan(100);
    expect(standInList.length).toBeGreaterThan(30);
  });

  it("has no duplicate command registrations in lib.rs", () => {
    const seen = new Set<string>();
    const duplicates: string[] = [];
    for (const cmd of rustList) {
      if (seen.has(cmd)) duplicates.push(cmd);
      seen.add(cmd);
    }
    expect(duplicates).toEqual([]);
  });

  it("ensures every invoke() in native.ts is registered in lib.rs", () => {
    const unregistered = [...nativeSet].filter((cmd) => !rustSet.has(cmd)).sort();
    expect(unregistered).toEqual([]);
  });

  it("ensures every command registered in lib.rs is wired through native.ts", () => {
    const unwired = [...rustSet].filter((cmd) => !nativeSet.has(cmd)).sort();
    expect(unwired).toEqual([]);
  });

  it("ensures every command mocked in e2e/stand-in.js exists in lib.rs", () => {
    const staleMocks = standInList.filter((cmd) => !rustSet.has(cmd)).sort();
    expect(staleMocks).toEqual([]);
  });
});
