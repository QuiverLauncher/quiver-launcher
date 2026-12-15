/**
 * Library look's sections (New library look, library-view.tsx), each a layout (List, Grid, Simple) can have its own of,
 * as Settings' parts can (layout-settings.ts): unset, a layout follows the global ones, the library's own (its saved
 * view and the background's settings). Of its own, only the settings it changed by hand are its own; the rest follow
 * the global ones. Turned off, they're kept for turning on again; a right-click removes them.
 */
import type { Settings } from "./store";
import { viewOf, type Layout, type LibraryView } from "./view";

export type LookSection =
  | "layout-list-grid"
  | "layout-simple"
  | "layout-list"
  | "banners"
  | "search-bar"
  | "search-bar-grid"
  | "playlists"
  | "card-shape"
  | "card-names"
  | "card-names-grid"
  | "card-names-list"
  | "card-details"
  | "card-hover"
  | "background";

/** Each section's settings: the library view's, and the settings of their own (the background's, the list's width). */
export const SECTION_KEYS: Record<LookSection, { view: (keyof LibraryView)[]; own: (keyof Settings)[] }> = {
  // Layout's: each part only some layouts use, a group of its own.
  "layout-list-grid": { view: ["padding"], own: [] },
  "layout-simple": { view: ["arrowScroll"], own: [] },
  "layout-list": { view: [], own: ["sidebarWidth"] },
  banners: { view: ["continuePlaying", "tallBanner", "bannerPlace", "bannerShows", "bannerSlides", "bannerScroll", "bannerGlance"], own: [] },
  "search-bar": { view: ["searchAlign", "searchSize", "searchShadow", "searchLook"], own: [] },
  "search-bar-grid": { view: ["stickySearch"], own: [] },
  playlists: { view: ["playlists"], own: [] },
  "card-shape": { view: ["image", "cardScale", "byGame", "fadeUninstalled"], own: [] },
  "card-names": { view: ["nameOrder", "cardFont"], own: [] },
  "card-names-grid": { view: ["names", "namesInside", "nameLines", "wrapNames"], own: [] },
  "card-names-list": { view: ["bothNames"], own: [] },
  "card-details": { view: ["details", "marks", "installedMarks"], own: [] },
  "card-hover": { view: ["cardClick", "cardButton", "hoverDarken", "hoverBlur", "hoverColour"], own: [] },
  background: {
    view: [],
    own: ["libraryBackground", "libraryBackgroundOpacity", "libraryBackgroundLevel", "libraryBackgroundSpeed", "libraryBackgroundColor", "libraryBackgroundGames", "libraryBackgroundEffect", "libraryBackgroundDarken", "libraryBackgroundBlur"],
  },
};
export const LOOK_SECTIONS = Object.keys(SECTION_KEYS) as LookSection[];

type Own = NonNullable<NonNullable<NonNullable<Settings["lookOwn"]>[Layout]>[LookSection]>;
const ownOf = (s: Settings, layout: Layout, section: LookSection): Own | undefined => s.lookOwn?.[layout]?.[section];

/** Whether a layout has its own of a section, on. */
export const hasLookOwn = (s: Settings, layout: Layout, section: LookSection) => Boolean(ownOf(s, layout, section) && !ownOf(s, layout, section)?.off);
/** Whether a layout has its own of a section kept, on or turned off. */
export const keepsLookOwn = (s: Settings, layout: Layout, section: LookSection) => Boolean(ownOf(s, layout, section));
/** Whether any section of a layout's is its own, on. */
export const anyLookOwn = (s: Settings, layout: Layout) => Object.keys(s.lookOwn?.[layout] ?? {}).some((section) => hasLookOwn(s, layout, section as LookSection));
/** The settings a layout changed by hand in a section, while on (Card details by each: details.icon). */
export const lookChangedIn = (s: Settings, layout: Layout, section: LookSection): string[] => (hasLookOwn(s, layout, section) ? (ownOf(s, layout, section)?.changed ?? []) : []);

/** `s` with a layout's section set to `own` (undefined: removed). */
function putOwn(s: Settings, layout: Layout, section: LookSection, own: Own | undefined): Settings {
  const mine = { ...s.lookOwn?.[layout] };
  if (own) mine[section] = own;
  else delete mine[section];
  const all = { ...s.lookOwn, [layout]: mine };
  if (!Object.keys(mine).length) delete all[layout];
  return { ...s, lookOwn: Object.keys(all).length ? all : undefined };
}

/** A value with what a layout changed by hand put over the global one: Card details by each detail. */
function overlay(global: unknown, own: Own, key: string): unknown {
  if (key !== "details") return own.values[key];
  const mine = (own.values.details ?? []) as string[];
  let out = [...((global ?? []) as string[])];
  for (const path of own.changed) {
    if (!path.startsWith("details.")) continue;
    const d = path.slice("details.".length);
    out = out.filter((x) => x !== d);
    if (mine.includes(d)) out.push(d);
  }
  return out;
}
const changedKeys = (own: Own) => new Set(own.changed.map((p) => p.split(".")[0]));

/** The library view as `layout` has it: the global one, what it changed by hand in its sections over it. */
export function lookViewFor(s: Settings, layout: Layout, view: LibraryView = viewOf(s.library)): LibraryView {
  let out = view;
  for (const section of LOOK_SECTIONS) {
    const own = ownOf(s, layout, section);
    if (!own || own.off) continue;
    const keys = changedKeys(own);
    for (const k of SECTION_KEYS[section].view) if (keys.has(k)) out = { ...out, [k]: overlay(out[k], own, k) };
  }
  return out;
}

/** The settings as `layout` has them: the global ones, the settings of their own it changed by hand over them. */
export function lookSettingsFor(s: Settings, layout: Layout): Settings {
  let out = s;
  for (const section of LOOK_SECTIONS) {
    const own = ownOf(s, layout, section);
    if (!own || own.off) continue;
    const keys = changedKeys(own);
    for (const k of SECTION_KEYS[section].own) if (keys.has(k)) out = { ...out, [k]: own.values[k] };
  }
  return out;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * A layout's section saved: `nextView` and `nextSettings` (as shown for it, changed). What changed from how it showed is
 * kept as changed by hand, with what was before, while on; the section on, if it was off.
 */
export function saveLookOwn(s: Settings, layout: Layout, section: LookSection, nextView: LibraryView, nextSettings: Settings): Settings {
  const was = lookViewFor(s, layout);
  const wasOwn = lookSettingsFor(s, layout);
  const { view: vKeys, own: oKeys } = SECTION_KEYS[section];
  const now: string[] = [];
  for (const k of vKeys) {
    if (k === "details") {
      const [a, b] = [(was.details ?? []) as string[], (nextView.details ?? []) as string[]];
      for (const d of new Set([...a, ...b])) if (a.includes(d) !== b.includes(d)) now.push(`details.${d}`);
    } else if (!same(was[k], nextView[k])) now.push(k);
  }
  for (const k of oKeys) if (!same(wasOwn[k], nextSettings[k])) now.push(k);
  const before = lookChangedIn(s, layout, section);
  const values: Record<string, unknown> = {};
  for (const k of vKeys) values[k] = nextView[k];
  for (const k of oKeys) values[k] = nextSettings[k];
  return putOwn(s, layout, section, { values, changed: [...new Set([...before, ...now])] });
}

/** A layout's section on or off: off keeps it; on brings it back, or starts it with nothing changed. */
export function toggleLookOwn(s: Settings, layout: Layout, section: LookSection): Settings {
  const own = ownOf(s, layout, section);
  if (!own) return putOwn(s, layout, section, { values: {}, changed: [] });
  const { off: _, ...on } = own;
  return putOwn(s, layout, section, own.off ? on : { ...own, off: true });
}

/** A layout's section removed: it follows the global ones again. */
export const dropLookOwn = (s: Settings, layout: Layout, section: LookSection) => putOwn(s, layout, section, undefined);

/** The settings of a layout's, changed: each section with something changed saved as its own (saveLookOwn), the rest as they are. */
export function saveLook(s: Settings, layout: Layout, nextView: LibraryView, nextSettings: Settings): Settings {
  const was = lookViewFor(s, layout);
  const wasOwn = lookSettingsFor(s, layout);
  let out = s;
  for (const section of LOOK_SECTIONS) {
    const { view: vKeys, own: oKeys } = SECTION_KEYS[section];
    const moved = vKeys.some((k) => !same(was[k], nextView[k])) || oKeys.some((k) => !same(wasOwn[k], nextSettings[k]));
    if (moved) out = saveLookOwn(out, layout, section, nextView, nextSettings);
  }
  return out;
}

/** Every setting a layout changed by hand, in all its sections (their dots). */
export const lookChangedAll = (s: Settings, layout: Layout): string[] => LOOK_SECTIONS.flatMap((section) => lookChangedIn(s, layout, section));

/** `s` with one setting no longer changed by a layout: it follows the global one again. */
export function dropLookKey(s: Settings, layout: Layout, key: string): Settings {
  let out = s;
  for (const section of LOOK_SECTIONS) {
    const own = ownOf(out, layout, section);
    if (!own?.changed.some((p) => p.split(".")[0] === key)) continue;
    const changed = own.changed.filter((p) => p.split(".")[0] !== key);
    out = putOwn(out, layout, section, changed.length ? { ...own, changed } : undefined);
  }
  return out;
}
