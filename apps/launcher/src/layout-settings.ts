/**
 * Settings that each library layout (List, Grid, Simple) can have its own of, a part at a time: Sounds' Background music
 * and Interface sounds, and Navigation's Mouse and rows. Unset, a layout follows the global ones (Settings' picker
 * beside each part's title, settings-page.tsx). The layout the library is in decides which are used.
 */
import type { Settings } from "./store";
import type { Layout } from "./view";

export type OwnPart = "music" | "sounds" | "rows";
export const PART_KEYS: Record<OwnPart, (keyof Settings)[]> = {
  music: ["music", "musicVolume", "musicOff"],
  sounds: ["uiSoundsOff", "uiSounds", "uiSoundGroups", "uiSoundSlots", "selectionSoundOff"],
  rows: ["rowWheelCards", "rowWheelVertical", "rowHoverOff"],
};
const PARTS = Object.keys(PART_KEYS) as OwnPart[];

/** The layouts a part can have its own of so far; unlisted, all. Interface sounds were made for Simple. */
export const PART_LAYOUTS: Partial<Record<OwnPart, Layout[]>> = { sounds: ["row"] };
/** Whether a layout can have its own of a part yet. */
export const ownAllowed = (layout: Layout, part: OwnPart) => PART_LAYOUTS[part]?.includes(layout) ?? true;

/** A part's settings, out of all of them. */
export const partOf = (s: Settings, part: OwnPart): Partial<Settings> => Object.fromEntries(PART_KEYS[part].map((k) => [k, s[k]]));

/** Whether a layout has its own of a part. */
export const hasOwn = (s: Settings, layout: Layout, part: OwnPart) => ownAllowed(layout, part) && Boolean(s.layoutOwn?.[layout]?.[part]) && !s.layoutOwnOff?.[layout]?.[part];

/** Whether a layout has its own of a part kept, on or turned off. */
export const keepsOwn = (s: Settings, layout: Layout, part: OwnPart) => ownAllowed(layout, part) && Boolean(s.layoutOwn?.[layout]?.[part]);

/** `s` with a layout's part turned off (`off`) or on again. */
function ownOff(s: Settings, layout: Layout, part: OwnPart, off: boolean): Settings {
  const mine = { ...s.layoutOwnOff?.[layout] };
  if (off) mine[part] = true;
  else delete mine[part];
  const all = { ...s.layoutOwnOff, [layout]: mine };
  if (!Object.keys(mine).length) delete all[layout];
  return { ...s, layoutOwnOff: Object.keys(all).length ? all : undefined };
}

/** `s` with the settings a layout changed in a part (their paths, as uiSoundSlots.cardPick.level) set to `paths`. */
function setChanged(s: Settings, layout: Layout, part: OwnPart, paths: string[] | null): Settings {
  const mine: Partial<Record<OwnPart, string[]>> = { ...s.layoutOwnSet?.[layout] };
  if (paths) mine[part] = paths;
  else delete mine[part];
  const all = { ...s.layoutOwnSet, [layout]: mine };
  if (!Object.keys(mine).length) delete all[layout];
  return { ...s, layoutOwnSet: Object.keys(all).length ? all : undefined };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** The paths, from `at`, where `a` and `b` differ: down into objects, to the values changed. */
function changedPaths(a: unknown, b: unknown, at: string): string[] {
  if (isObject(a) || isObject(b)) {
    const x = isObject(a) ? a : {};
    const y = isObject(b) ? b : {};
    return [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap((k) => changedPaths(x[k], y[k], `${at}.${k}`));
  }
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null) ? [] : [at];
}
const getPath = (o: unknown, path: string) => path.split(".").reduce<unknown>((v, k) => (isObject(v) ? v[k] : undefined), o);
/** `o` with `value` at `path`, copied along the way. */
function setPath<T extends object>(o: T, path: string, value: unknown): T {
  const [k, ...rest] = path.split(".");
  const out = { ...o } as Record<string, unknown>;
  if (!rest.length) {
    if (value === undefined) delete out[k];
    else out[k] = value;
  } else out[k] = setPath(isObject(out[k]) ? out[k] : {}, rest.join("."), value);
  return out as T;
}

/**
 * The settings a layout changed in a part, by hand, as paths: they stay its own, even set back as the global ones are,
 * until it's restored to Global (a right-click). The rest follow the global ones. Saved before this: all of the part.
 */
export const changedOf = (s: Settings, layout: Layout, part: OwnPart): string[] => s.layoutOwnSet?.[layout]?.[part] ?? PART_KEYS[part];

/** Whether what `of` reads is one of the settings the layout showing changed in a part (the dot after its name). */
export function readsChanged(s: Settings, layout: Layout, part: OwnPart, of: (s: Settings) => unknown) {
  if (!hasOwn(s, layout, part)) return false;
  const paths = changedOf(s, layout, part);
  if (!paths.length) return false;
  // The changed settings set to other values each time, over the global ones: what `of` reads changes with them if it reads one.
  const read = (x: Settings) => {
    try {
      return JSON.stringify(of(x) ?? null);
    } catch {
      return "";
    }
  };
  const base = read(s);
  return [undefined, true, false, "\u0000a", 1e9].some((v) => read(paths.reduce((o, p) => setPath(o, p, v), s)) !== base);
}

/** A layout's own of a part on or off: off keeps it for later; on brings it back, or starts it as the global ones are. */
export function toggleOwn(s: Settings, layout: Layout, part: OwnPart): Settings {
  if (hasOwn(s, layout, part)) return ownOff(s, layout, part, true);
  if (keepsOwn(s, layout, part)) return ownOff(s, layout, part, false);
  return savePart(s, s, part, layout);
}

/** The settings as `layout` has them: the ones it changed in its own parts over the global ones. */
export function forLayout(s: Settings, layout: Layout): Settings {
  const own = s.layoutOwn?.[layout];
  if (!own) return s;
  let out = s;
  for (const part of PARTS) {
    const mine = own[part];
    if (!mine || !hasOwn(s, layout, part)) continue;
    for (const p of changedOf(s, layout, part)) out = setPath(out, p, getPath(mine, p));
  }
  return out;
}

/**
 * `next` (the settings as shown, changed) saved for `editing`: the part's settings into the global ones, or as that
 * layout's own, the rest as they are. For a layout, what changed is kept as changed by it.
 */
export function savePart(s: Settings, next: Settings, part: OwnPart, editing: Layout | "global"): Settings {
  if (editing === "global") {
    const out = { ...s };
    for (const k of PART_KEYS[part]) (out as Record<string, unknown>)[k] = next[k];
    return out;
  }
  const was = forLayout(s, editing);
  const now = PART_KEYS[part].flatMap((k) => changedPaths(was[k], next[k], k));
  // Changed before, while its own is on: still changed.
  const before = hasOwn(s, editing, part) ? changedOf(s, editing, part) : [];
  const saved = { ...s, layoutOwn: { ...s.layoutOwn, [editing]: { ...s.layoutOwn?.[editing], [part]: partOf(next, part) } } };
  // Changed for a layout: its own on, if it was off.
  return ownOff(setChanged(saved, editing, part, [...new Set([...before, ...now])]), editing, part, false);
}

/** A layout's own of a part let go: it follows the global ones again. */
export function dropOwn(s: Settings, layout: Layout, part: OwnPart): Settings {
  const mine = { ...s.layoutOwn?.[layout] };
  delete mine[part];
  const all = { ...s.layoutOwn, [layout]: mine };
  if (!Object.keys(mine).length) delete all[layout];
  return setChanged(ownOff({ ...s, layoutOwn: Object.keys(all).length ? all : undefined }, layout, part, false), layout, part, null);
}
