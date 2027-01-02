/**
 * The catalog's filters as Quiver Launcher and quiverlauncher.com show them: their names, the tabs and Games' subtypes,
 * Group by game, the filters on as chips to remove, the "More filters" panel, the rows they're in on a computer, and on
 * a phone the sheet that has them all. Everything comes as props; what each filter can be, and how it's asked for, is
 * in @quiverlauncher/api (catalog-filters.ts).
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type Ref, type RefObject } from "react";
import type { MessageDescriptor } from "@lingui/core";
import { msg, t } from "@lingui/core/macro";
import { i18n } from "@quiverlauncher/i18n";
import {
  AI_FILTERS, ARCHS, CATEGORIES, RELEASE_FORMATS, SUBTYPES, VERDICTS, categoryOf, withCategory,
  type Arch, type CatalogFilters, type CatalogOffers, type Category, type Feature, type Genre, type ProjectType, type ReleaseFormat, type Subtype, type Verdict,
} from "@quiverlauncher/api";
import { Check, Gamepad2, SlidersHorizontal, X } from "lucide-react";
import { genreLabel } from "./game";

export const ARCH_LABELS: Record<Arch, MessageDescriptor> = {
  x64: msg({ message: "x64", comment: "Processor filter: 64-bit Intel and AMD processors" }),
  x86: msg({ message: "x86 (32-bit)", comment: "Processor filter: older 32-bit Intel and AMD processors" }),
  arm64: msg({ message: "ARM64", comment: "Processor filter: 64-bit ARM processors" }),
  arm: msg({ message: "ARM (32-bit)", comment: "Processor filter: older 32-bit ARM processors" }),
};
export const CATEGORY_LABELS: Record<Category, MessageDescriptor> = {
  all: msg({ message: "All", comment: "Catalog tab: every app, whatever its type" }),
  games: msg({ message: "Games", comment: "Catalog tab: ports of games, and standalone games" }),
  emulators: msg({ message: "Emulators", comment: "Catalog tab" }),
  tools: msg({ message: "Tools", comment: "Catalog tab: apps such as mod managers and launchers" }),
};
export const SUBTYPE_LABELS: Record<Subtype, MessageDescriptor> = {
  recomp: msg({ message: "Recomps", comment: "Catalog filter: ports made by recompiling the original game" }),
  sourcePort: msg({ message: "Source ports", comment: "Catalog filter: ports made from a game's source code, decompilations too" }),
  recreation: msg({ message: "Recreations", comment: "Catalog filter: ports that remake the game in a new engine" }),
  original: msg({ message: "Original", comment: "Catalog filter under Games: games of their own, which aren't ports of another" }),
};
export const PROJECT_TYPE_LABELS: Record<ProjectType, MessageDescriptor> = {
  port: msg({ message: "Port", comment: "Project type: a game ported to another platform" }),
  tool: msg({ message: "Tool", comment: "Project type" }),
  emulator: msg({ message: "Emulator", comment: "Project type" }),
  game: msg({ message: "Standalone game", comment: "Project type" }),
};
export const VERDICT_LABELS: Record<Verdict, MessageDescriptor> = {
  runs: msg`Runs great`,
  minor: msg({ message: "Minor issues", comment: "Verdict filter: most players said it runs well, with minor issues" }),
  major: msg({ message: "Major issues", comment: "Verdict filter: most players said it runs poorly, with major issues" }),
  broken: msg`Doesn't run`,
  unrated: msg`Not rated yet`,
};
export const RELEASE_FORMAT_LABELS: Record<ReleaseFormat, MessageDescriptor> = {
  archive: msg({ message: "Archive (.zip, .7z, .tar)", comment: "Download format filter: compressed archive files" }),
  exe: msg({ message: "EXE", comment: "Download format filter: Windows .exe executable or installer" }),
  msi: msg({ message: "MSI", comment: "Download format filter: Windows .msi installer package" }),
  appimage: msg({ message: "AppImage", comment: "Download format filter: Linux AppImage package" }),
  flatpak: msg({ message: "Flatpak", comment: "Download format filter: Linux Flatpak bundle" }),
  dmg: msg({ message: "DMG", comment: "Download format filter: macOS .dmg disk image" }),
  apk: msg({ message: "APK", comment: "Download format filter: Android .apk package" }),
};
export const AI_LABELS: Record<(typeof AI_FILTERS)[number], MessageDescriptor> = {
  "no-generated": msg`Hide mostly AI-generated`,
  "no-ai": msg`Hide any AI use`,
};

/** The features picked by themselves, each of which an app must have. */
const ABILITIES = ["retroachievements", "save-states", "portable"] as const satisfies readonly Feature[];
/** What an app can need and a player may not have, so it can be left out. */
const NEEDS = ["vr-only", "dual-screen-only"] as const satisfies readonly Feature[];
export const ABILITY_LABELS: Record<(typeof ABILITIES)[number], MessageDescriptor> = {
  retroachievements: msg({ message: "RetroAchievements", comment: "Catalog filter: apps that work with the RetroAchievements service. A name, not translated" }),
  "save-states": msg({ message: "Quick save or save state", comment: "Catalog filter: apps where the player can save at any moment" }),
  portable: msg({ message: "Portable", comment: "Catalog filter: apps that keep all their files in their own folder" }),
};
export const NEED_LABELS: Record<(typeof NEEDS)[number], MessageDescriptor> = {
  "vr-only": msg({ message: "Hide VR only", comment: "Catalog filter: leaves out apps that can't be played without a VR headset" }),
  "dual-screen-only": msg({ message: "Hide dual screen only", comment: "Catalog filter: leaves out apps that can't be played without two screens" }),
};
export const SUPPORT_LABELS: Record<"vr" | "dualScreen", MessageDescriptor> = {
  vr: msg({ message: "Supports VR / XR", comment: "Catalog filter that's on: apps that can be played with a VR or XR headset, or need one" }),
  dualScreen: msg({ message: "Supports dual screen", comment: "Catalog filter that's on: apps that can use two screens, or need them" }),
};

/** A processor's name, after its platform's when the list is for that one: "Linux ARM64". */
export const archLabel = (arch: Arch, platform?: string) => {
  const name = i18n._(ARCH_LABELS[arch]);
  return platform ? t({ message: `${platform} ${name}`, comment: "A platform and a processor together, as in Linux ARM64" }) : name;
};

/** What a chip or a summary needs to name the filters that are ids. */
export type FilterNames = {
  /** A console's name by its id, or its maker's by "maker:Nintendo". */
  system: (id: string) => string;
  /** The readable name of the developer filtered by. */
  developer?: string;
  /** The one platform the list is for, which its processors are named with. */
  platform?: string;
  /** Names the tab too, for where it isn't seen. Games' subtypes, and a mix of types no tab has, always are. */
  tab?: boolean;
};

/** One of Games' subtypes by itself, away from the tabs: "Original games" where its button says "Original". */
const subtypeName = (subtype: Subtype) =>
  subtype === "original" ? t({ message: "Original games", comment: "Catalog filter that's on: games of their own, which aren't ports of another" }) : i18n._(SUBTYPE_LABELS[subtype]);

/** The tab the filters are on, or Games' subtypes, in a few words; for a mix of types no tab has, the types. Nothing on All. */
export function typeName(filters: Filters): string | undefined {
  const on = categoryOf(filters);
  if (on?.subtypes.length) return on.subtypes.map(subtypeName).join(", ");
  if (on) return on.category === "all" ? undefined : i18n._(CATEGORY_LABELS[on.category]);
  const types = [
    ...(filters.projectTypes ?? []).map((type) => i18n._(PROJECT_TYPE_LABELS[type])),
    ...(filters.kinds ?? []).map((kind) => i18n._(SUBTYPE_LABELS[kind])),
  ].join(", ");
  return t({ message: `Type: ${types}`, comment: "Catalog filter that's on: several project types at once, as in Type: Port, Tool" });
}

/** The filters a list has besides its platforms, which each app offers its own way. */
type Filters = Omit<CatalogFilters, "platforms">;

/** One filter that's on, and the filters with it taken off. */
export type ActiveFilter<F> = { id: string; label: string; without: F };

/** Each filter that's on, one for each thing picked, in the same order wherever they're named. */
export function activeFilters<F extends Filters>(filters: F, names: FilterNames): ActiveFilter<F>[] {
  const each = <K extends "consoles" | "genres" | "archs" | "formats" | "verdicts" | "features" | "excludeFeatures">(key: K, label: (value: string) => string): ActiveFilter<F>[] => {
    const picked = (filters[key] ?? []) as readonly string[];
    return picked.map((value) => {
      const left = picked.filter((v) => v !== value);
      return { id: `${key}:${value}`, label: label(value), without: { ...filters, [key]: left.length ? left : undefined } };
    });
  };
  const named = (labels: Record<string, MessageDescriptor>) => (value: string) => (labels[value] ? i18n._(labels[value]) : value);
  const on = categoryOf(filters);
  const subtypes = on?.subtypes ?? [];
  const typed = !on || (names.tab && !subtypes.length) ? typeName(filters) : undefined;
  return [
    ...(typed ? [{ id: "type", label: typed, without: withCategory(filters, "all") }] : []),
    ...subtypes.map((subtype) => ({ id: `type:${subtype}`, label: subtypeName(subtype), without: withCategory(filters, "games", subtypes.filter((s) => s !== subtype)) })),
    ...(filters.developer
      ? [{ id: "developer", label: t({ message: `By ${names.developer ?? filters.developer}`, comment: "Filter chip: only this developer's apps" }), without: { ...filters, developer: undefined } }]
      : []),
    ...each("consoles", names.system),
    ...each("genres", (g) => genreLabel(g as Genre)),
    ...each("archs", (a) => archLabel(a as Arch, names.platform)),
    ...each("formats", named(RELEASE_FORMAT_LABELS)),
    ...(filters.setup ? [{ id: "setup", label: t`Easy setup`, without: { ...filters, setup: undefined } }] : []),
    ...each("features", named(ABILITY_LABELS)),
    ...(["vr", "dualScreen"] as const).flatMap((key) => (filters[key] ? [{ id: key, label: i18n._(SUPPORT_LABELS[key]), without: { ...filters, [key]: undefined } }] : [])),
    ...each("excludeFeatures", named(NEED_LABELS)),
    ...(filters.ai ? [{ id: "ai", label: i18n._(AI_LABELS[filters.ai]), without: { ...filters, ai: undefined } }] : []),
    ...each("verdicts", named(VERDICT_LABELS)),
  ];
}

/** How many of the "More filters" panel's filters are on. Each feature is one of its own, as an app must pass them all. */
export const panelFiltersOn = (f: Filters) =>
  [f.archs?.length, f.formats?.length, f.setup, f.ai, f.verdicts?.length, f.vr, f.dualScreen, ...(f.features ?? []), ...(f.excludeFeatures ?? [])].filter(Boolean).length;

export type FilterGroup = {
  id: string;
  label: string;
  /** Under its choices, what they mean. */
  hint?: string;
  /** `line`: the one of the group's lines it's on, by name; `name`: what it's called away from that line. */
  options: { value: string; label: string; line?: string; name?: string }[];
  picked: readonly string[];
  /** One choice at a time: picking another takes its place. */
  one?: boolean;
  /** No more than this many at once. */
  max?: number;
  /** With more choices than this, the rest wait behind "Show all". */
  short?: number;
  onChange: (picked: string[]) => void;
};

/**
 * The "More filters" panel's groups over `filters`: Runs on, Download format, Features, VR and dual screen, Reviews and AI use.
 * `offers`: what the site can filter by, from its facets; a choice it can't answer isn't there, nor a group with none.
 */
export function moreFilterGroups<F extends Filters>(filters: F, onChange: (next: F) => void, offers: CatalogOffers = {}): FilterGroup[] {
  const options = <T extends string>(values: readonly T[], labels: Record<T, MessageDescriptor>) => values.map((value) => ({ value, label: i18n._(labels[value]) }));
  // Every choice picked is the same as none, but not for processors: apps whose files say none are out of them all.
  const set = (key: "archs" | "formats" | "verdicts", all: number) => (picked: string[]) =>
    onChange({ ...filters, [key]: picked.length && (key === "archs" || picked.length < all) ? picked : undefined });
  const offered = ARCHS.filter((a) => offers.architectures?.includes(a) || filters.archs?.includes(a));
  const has = (feature: Feature) => offers.features?.includes(feature) || filters.features?.includes(feature) || filters.excludeFeatures?.includes(feature);
  const abilities = ABILITIES.filter(has);
  const supports = (key: "vr" | "dualScreen") => offers[key]?.includes("supported") || filters[key];
  const screens = [
    { key: "vr", need: "vr-only", line: t({ message: "VR / XR", comment: "Catalog filter: virtual and mixed reality headsets" }) },
    { key: "dualScreen", need: "dual-screen-only", line: t({ message: "Dual screen", comment: "Catalog filter: devices with two screens, such as some handhelds" }) },
  ] as const;
  const onScreens = screens.flatMap(({ key, need, line }) => [
    ...(supports(key) ? [{ value: key, label: t({ message: "Supports it", comment: "After VR / XR or Dual screen: apps that can use it, or need it" }), line, name: i18n._(SUPPORT_LABELS[key]) }] : []),
    ...(has(need) ? [{ value: need, label: i18n._(NEED_LABELS[need]), line }] : []),
  ]);
  const some = <T,>(values: T[]) => (values.length ? values : undefined);
  return [
    ...(offered.length
      ? [
          {
            id: "archs",
            label: t({ message: "Runs on", comment: "Catalog filter: the processors an app has downloads for" }),
            hint: t`x64 is most PCs and Intel Macs. ARM64 is Apple silicon Macs, Windows on ARM, and most phones and Android handhelds.`,
            options: options(offered, ARCH_LABELS),
            picked: filters.archs ?? [],
            onChange: set("archs", ARCHS.length),
          },
        ]
      : []),
    {
      id: "formats",
      label: t({ message: "Download format", comment: "Catalog filter for the file formats an app's releases provide" }),
      options: options(RELEASE_FORMATS, RELEASE_FORMAT_LABELS),
      picked: filters.formats ?? [],
      onChange: set("formats", RELEASE_FORMATS.length),
    },
    {
      id: "features",
      label: t({ message: "Features", comment: "Catalog filter: what an app can do. An app must have every one picked" }),
      hint: t`Easy setup: Quiver Launcher finds your copy of the game and puts it where the app needs it.`,
      options: [{ value: "easy", label: t`Easy setup` }, ...options(abilities, ABILITY_LABELS)],
      picked: [...(filters.setup ? ["easy"] : []), ...(filters.features ?? [])],
      onChange: (picked) => onChange({ ...filters, setup: picked.includes("easy") ? "easy" : undefined, features: some(ABILITIES.filter((f) => picked.includes(f))) }),
    },
    ...(onScreens.length
      ? [
          {
            id: "screens",
            label: t({ message: "VR and dual screen", comment: "Catalog filter: apps for a VR headset or for two screens" }),
            options: onScreens,
            picked: [...screens.flatMap(({ key }) => (filters[key] ? [key] : [])), ...(filters.excludeFeatures ?? [])],
            onChange: (picked: string[]) =>
              onChange({
                ...filters,
                vr: picked.includes("vr") ? "supported" : undefined,
                dualScreen: picked.includes("dualScreen") ? "supported" : undefined,
                excludeFeatures: some(NEEDS.filter((f) => picked.includes(f))),
              }),
          },
        ]
      : []),
    {
      id: "verdicts",
      label: t({ message: "Reviews", comment: "Catalog filter for what players say about an app" }),
      options: options(VERDICTS, VERDICT_LABELS),
      picked: filters.verdicts ?? [],
      onChange: set("verdicts", VERDICTS.length),
    },
    {
      id: "ai",
      label: t`AI use`,
      options: options(AI_FILTERS, AI_LABELS),
      picked: filters.ai ? [filters.ai] : [],
      one: true,
      onChange: ([ai]) => onChange({ ...filters, ai: ai as F["ai"] }),
    },
  ];
}

/** Opens the panel; `count` is how many of its filters are on. */
export function MoreFiltersButton({ open, count, controls, onClick, className = "" }: { open: boolean; count: number; controls: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      aria-label={count ? t({ message: `More filters, ${count} on`, comment: "The More filters button, with how many of its filters are on" }) : t`More filters`}
      onClick={onClick}
      className={`more-filters inline-flex h-[30px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        open || count ? "border-accent bg-accent-soft text-strong" : "border-line bg-panel text-text-2 hover:border-line-strong hover:text-strong"
      } ${className}`}
    >
      <SlidersHorizontal size={13} aria-hidden="true" />
      {t`More filters`}
      {count > 0 && <span className="grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[11px] leading-none font-semibold text-on-accent tabular-nums">{count}</span>}
    </button>
  );
}

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const pill = (on: boolean) => (on ? "border-accent bg-accent-soft text-strong" : "border-line bg-field text-text-2 hover:border-line-strong hover:text-strong");

/** For a finger: 36px tall, with the 4px above and under it to press too. */
const TALL = "relative h-9 px-3.5 before:absolute before:-inset-y-1 before:inset-x-0 before:content-['']";

/** One of the panel's cells: a filter under its name. */
function FilterCell({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="min-w-0" data-filter={id}>
      <div className="mb-2 text-[13px] font-medium text-strong" aria-hidden="true">
        {label}
      </div>
      {children}
    </div>
  );
}

/** One filter's choices, as pills, on lines of their own where they have them. `touch`: large enough for a finger, in the sheet. */
function FilterChoices({ group: { id, label, hint, options, picked, one, max, short, onChange }, touch }: { group: FilterGroup; touch?: boolean }) {
  const [all, setAll] = useState(false);
  const shown = all || !short || options.length <= short ? options : options.filter((o, i) => i < short || picked.includes(o.value));
  const full = max !== undefined && picked.length >= max;
  const lines = [...new Set(options.flatMap((o) => o.line ?? []))];
  const gap = touch ? "gap-2" : "gap-1.5";
  const choice = ({ value, label: name }: FilterGroup["options"][number]) => {
    const on = picked.includes(value);
    // In the options' order, whichever order they were picked in, so the same picks are the same list.
    const next = one ? (on ? [] : [value]) : options.map((o) => o.value).filter((v) => (v === value ? !on : picked.includes(v)));
    return (
      <button
        key={value}
        type="button"
        aria-pressed={on}
        disabled={full && !on}
        onClick={() => onChange(next)}
        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border text-left transition-colors disabled:cursor-default disabled:opacity-50 ${touch ? "min-h-11 min-w-11 justify-center px-4 py-1.5 text-sm" : "min-h-[30px] px-3 py-1 text-[13px]"} ${FOCUS} ${pill(on)}`}
      >
        {on && <Check size={13} className="shrink-0 text-accent" aria-hidden="true" />}
        {name}
      </button>
    );
  };
  return (
    <FilterCell id={id} label={label}>
      {lines.length ? (
        <div className={`grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 ${touch ? "gap-y-3" : "gap-y-2"}`}>
          {lines.map((line) => (
            <div key={line} role="group" aria-label={line} className="col-span-2 grid grid-cols-subgrid items-baseline">
              <span className={`text-text-2 ${touch ? "text-sm" : "text-[13px]"}`} aria-hidden="true">
                {line}
              </span>
              <div className={`flex flex-wrap ${gap}`}>{shown.filter((o) => o.line === line).map(choice)}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className={`flex flex-wrap ${gap}`}>
          {shown.map(choice)}
          {shown.length < options.length && (
            <button type="button" className={`cursor-pointer rounded-full px-3 font-medium text-accent hover:bg-accent-soft ${touch ? "min-h-11 text-sm" : "min-h-[30px] text-[13px]"} ${FOCUS}`} onClick={() => setAll(true)}>
              {t({ message: `Show all ${options.length}`, comment: "Under a filter's first few choices, such as systems: shows the rest" })}
            </button>
          )}
        </div>
      )}
      {hint && <p className="mt-2 mb-0 text-xs leading-normal text-muted">{hint}</p>}
    </FilterCell>
  );
}

/**
 * Several filters in one panel, each a labelled group of choices, in three columns, or fewer where it's narrow.
 * `library`: an app's own controls for what's in the player's library, in a cell of their own after them.
 */
export function MoreFiltersPanel({ id, groups, library, className = "" }: { id: string; groups: FilterGroup[]; library?: ReactNode; className?: string }) {
  return (
    <div id={id} role="region" aria-label={t`More filters`} className={`more-filters-panel @container rounded-xl border border-line bg-panel p-4 text-left ${className}`}>
      <div className="grid grid-cols-1 gap-x-8 gap-y-5 @min-[520px]:grid-cols-[repeat(2,minmax(0,1fr))] @min-[840px]:grid-cols-[repeat(3,minmax(0,1fr))]">
        {groups.map((group) => (
          <FilterChoices key={group.id} group={group} />
        ))}
        {library && (
          <FilterCell id="library" label={t`Library`}>
            <div className="flex flex-wrap items-center gap-1.5">{library}</div>
          </FilterCell>
        )}
      </div>
    </div>
  );
}

/** Opens the sheet on a phone; `count` is how many filters are on. */
export function FiltersButton({ open, count, onClick, ref, className = "" }: { open: boolean; count: number; onClick: () => void; ref?: Ref<HTMLButtonElement>; className?: string }) {
  return (
    <button
      ref={ref}
      type="button"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={onClick}
      className={`filters-button inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-[10px] border px-3 text-sm whitespace-nowrap transition-colors ${FOCUS} ${pill(count > 0)}`.concat(className && ` ${className}`)}
    >
      <SlidersHorizontal size={15} aria-hidden="true" />
      {count ? t({ message: `Filters (${count})`, comment: "Button on a phone that opens the catalog's filters, with how many are on" }) : t`Filters`}
    </button>
  );
}

/**
 * Every filter in a sheet from the bottom of a phone's screen, over the page, which stays where it is. Closes with its
 * button, a tap outside, Escape, or the phone's back button, and gives the focus back to `opener`. The groups scroll
 * inside it; Clear all (left out with nothing on) and Show results stay under them.
 */
export function FilterSheet({
  open,
  onClose,
  onClearAll,
  opener,
  groups,
}: {
  open: boolean;
  onClose: () => void;
  onClearAll?: () => void;
  opener: RefObject<HTMLElement | null>;
  groups: FilterGroup[];
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    // Where there's no showModal (an old webview, a test's DOM) it still shows.
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    // Its name, not a control: that says what opened, and takes the on-screen keyboard away from the search.
    heading.current?.focus();
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";
    // A step of its own in the history, for the phone's back button to take back instead of leaving the page.
    let back = false;
    history.pushState(history.state, "");
    const popped = () => {
      back = true;
      close.current();
    };
    window.addEventListener("popstate", popped);
    const from = opener.current;
    return () => {
      window.removeEventListener("popstate", popped);
      if (!back) history.back();
      root.style.overflow = overflow;
      if (typeof dialog.close === "function") dialog.close();
      else dialog.removeAttribute("open");
      from?.focus({ preventScroll: true });
    };
  }, [open, opener]);
  // Tab goes round inside it, rather than out to the browser's own buttons.
  const keepFocus = (e: KeyboardEvent<HTMLDialogElement>) => {
    if (e.key !== "Tab") return;
    const stops = [...e.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), select:not(:disabled), input:not(:disabled), a[href]")];
    const [first, last] = [stops[0], stops.at(-1)];
    const at = document.activeElement;
    if (e.shiftKey ? at !== first && at !== heading.current : at !== last) return;
    e.preventDefault();
    (e.shiftKey ? last : first)?.focus();
  };
  // Not there at all while it's closed: an app may take any dialog in the page for an open one.
  if (!open) return null;
  return (
    <dialog
      ref={ref}
      // Named as well as implied, for the launcher's own checks for an open dialog.
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="filter-sheet fixed inset-x-0 top-auto bottom-0 m-0 mx-auto max-h-[85dvh] w-full max-w-[640px] flex-col overflow-hidden rounded-t-2xl border border-b-0 border-line bg-panel p-0 text-left text-fg backdrop:bg-black/60 open:flex"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // A tap outside lands on the dialog element itself.
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={keepFocus}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line py-1 pr-2 pl-4">
        <h2 ref={heading} id={titleId} tabIndex={-1} className="m-0 text-base font-semibold text-strong outline-none">
          {t`Filters`}
        </h2>
        <button type="button" aria-label={t`Close`} className={`grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-muted hover:bg-field hover:text-strong ${FOCUS}`} onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain p-4">
        <div className="grid gap-5">
          {groups.map((group) => (
            <FilterChoices key={group.id} group={group} touch />
          ))}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2 border-t border-line px-4 pt-3 pb-[calc(12px+var(--safe-bottom,env(safe-area-inset-bottom,0px)))]">
        {onClearAll && (
          <button type="button" className={`min-h-11 flex-1 cursor-pointer rounded-[10px] border border-line bg-field px-4 text-sm font-medium text-strong hover:border-line-strong ${FOCUS}`} onClick={onClearAll}>
            {t`Clear all`}
          </button>
        )}
        <button type="button" className={`min-h-11 flex-1 cursor-pointer rounded-[10px] border border-accent bg-accent px-4 text-sm font-semibold text-on-accent ${FOCUS}`} onClick={onClose}>
          {t({ message: "Show results", comment: "Button that closes the catalog's filters on a phone, to the list they leave" })}
        </button>
      </div>
    </dialog>
  );
}

/**
 * All, Games, Emulators and Tools. `value` is undefined for a mix of types none of them has, and then none is picked.
 * `touch`: across a phone's whole width, and as tall as a finger needs.
 */
export function CategoryTabs({ value, onChange, touch, className = "" }: { value: Category | undefined; onChange: (value: Category) => void; touch?: boolean; className?: string }) {
  return (
    <div
      role="group"
      aria-label={t({ message: "Category", comment: "Names the catalog's tabs: All, Games, Emulators, Tools" })}
      className={`category-tabs flex max-w-full gap-0.5 overflow-x-auto rounded-[10px] border border-line bg-field [scrollbar-width:none] ${touch ? "w-full" : "h-[42px] w-max p-[3px]"} ${className}`}
    >
      {CATEGORIES.map((category) => (
        <button
          key={category}
          type="button"
          aria-pressed={value === category}
          onClick={() => onChange(category)}
          className={`flex-auto cursor-pointer rounded-[7px] border-0 bg-transparent text-[13px] font-medium whitespace-nowrap text-muted transition-colors hover:text-strong focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent aria-pressed:bg-accent-soft aria-pressed:font-semibold aria-pressed:text-strong ${touch ? "min-h-11 px-2" : "px-3.5"}`}
        >
          {i18n._(CATEGORY_LABELS[category])}
        </button>
      ))}
    </div>
  );
}

/**
 * What Games is narrowed to, any of them together; none is all games, and so are all four. A quiet strip after "Kind:",
 * or with `touch`, pills. What's picked has a check, as in the panel.
 */
export function SubtypePills({ value, onChange, touch, className = "" }: { value: readonly Subtype[]; onChange: (value: Subtype[]) => void; touch?: boolean; className?: string }) {
  return (
    <div role="group" aria-label={t({ message: "Kind of game", comment: "Names the choices under the Games tab: All games, Recomps, Source ports, Recreations, Original" })} className={`subtype-pills flex flex-wrap items-center ${touch ? "gap-2" : "gap-1"} ${className}`}>
      {!touch && (
        <span className="mr-1.5 text-[13px] text-muted" aria-hidden="true">
          {t({ message: "Kind:", comment: "Before the choices under the Games tab: All games, Recomps, Source ports, Recreations, Original" })}
        </span>
      )}
      {[undefined, ...SUBTYPES].map((subtype) => {
        const on = subtype ? value.includes(subtype) : !value.length;
        return (
          <button
            key={subtype ?? "all"}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(subtype ? SUBTYPES.filter((s) => (s === subtype ? !on : value.includes(s))) : [])}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border text-[13px] whitespace-nowrap transition-colors ${FOCUS} ${touch ? `${TALL} ${pill(on)}` : `h-7 border-transparent px-2.5 ${on ? "bg-accent-soft font-medium text-strong" : "bg-transparent text-muted hover:bg-field hover:text-strong"}`}`}
          >
            {on && <Check size={13} className="shrink-0 text-accent" aria-hidden="true" />}
            {i18n._(subtype ? SUBTYPE_LABELS[subtype] : msg({ message: "All games", comment: "Under the Games tab: every kind of game" }))}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The catalog's first row on a computer: the tabs at its left edge, the search in all the room between, and the sort and
 * the page's buttons at its right edge. Where that doesn't fit, the tools go under it, from the one edge to the other
 * (the sort, their first, on the left), and then the search too; the order is the same, for Tab and a controller.
 */
export function CatalogTopRow({ tabs, search, tools, className = "" }: { tabs: ReactNode; search: ReactNode; tools: ReactNode; className?: string }) {
  return (
    <div className={`catalog-top-row flex flex-wrap items-center gap-x-3 gap-y-2 ${className}`}>
      {tabs}
      {/* It takes the room before the tools do, which grow only on a line of their own. */}
      <div className="min-w-[min(240px,100%)] shrink grow-[9999] basis-60">{search}</div>
      <div className="catalog-tools flex max-w-full grow items-center gap-1 *:first:mr-auto">{tools}</div>
    </div>
  );
}

/** The second row: the filters used most and More filters from the left edge, and `end` (Group by game) at the right one, on the last line where they take several. */
export function CatalogFilterRow({ id, children, end, className = "" }: { id?: string; children: ReactNode; end?: ReactNode; className?: string }) {
  return (
    <div id={id} role="group" aria-label={t`Catalog filters`} className={`filter-bar flex flex-wrap items-center gap-2 ${className}`}>
      {children}
      {end && <div className="ml-auto flex">{end}</div>}
    </div>
  );
}

/** Lists the original games, each with its ways to play, instead of the apps. */
export function GroupByGameToggle({ on, onChange, touch, className = "" }: { on: boolean; onChange: (on: boolean) => void; touch?: boolean; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={t`List the original games, each with all the ways to play it`}
      onClick={() => onChange(!on)}
      className={`group-by-game inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border text-[13px] whitespace-nowrap transition-colors ${touch ? TALL : "h-[30px] px-3"} ${FOCUS} ${pill(on)} ${className}`}
    >
      <Gamepad2 size={14} className={on ? "text-accent" : ""} aria-hidden="true" />
      {t({ message: "Group by game", comment: "Toggle on the catalog: lists the original games instead of each app" })}
    </button>
  );
}

/**
 * The filters that are on, each with a button that takes it off, and one that takes them all off. Nothing with none on.
 * `touch`: on a phone, one line that scrolls sideways, its buttons large enough for a finger.
 */
export function ActiveFilterChips({ chips, onClearAll, touch, className = "" }: { chips: { id: string; label: string; onRemove: () => void }[]; onClearAll?: () => void; touch?: boolean; className?: string }) {
  if (!chips.length) return null;
  return (
    <div role="group" aria-label={t`Active filters`} className={`active-filters flex items-center gap-2 ${touch ? "h-11 overflow-x-auto [scrollbar-width:none]" : "flex-wrap"} ${className}`}>
      {chips.map(({ id, label: on, onRemove }) => (
        <span key={id} className={`filter-chip inline-flex items-center gap-0.5 rounded-full bg-accent-soft pl-3 text-[13px] text-strong ${touch ? "h-9 shrink-0" : "h-[30px] max-w-full"}`}>
          <span className="truncate">{on}</span>
          <button
            type="button"
            className={`pill-clear grid ${touch ? "-my-1 size-11" : "mr-1 ml-0.5 size-[22px]"} shrink-0 cursor-pointer place-items-center rounded-full text-text-2 transition-colors hover:bg-accent-soft hover:text-strong focus-visible:bg-accent-soft focus-visible:text-strong focus-visible:outline-2 focus-visible:outline-accent`}
            aria-label={t`Remove filter ${on}`}
            onClick={onRemove}
          >
            <X size={12} aria-hidden="true" />
          </button>
        </span>
      ))}
      {onClearAll && (
        <button type="button" className={`cursor-pointer rounded-md px-2 py-1 text-[13px] font-medium whitespace-nowrap text-accent transition-colors hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent ${touch ? "min-h-11 shrink-0" : ""}`} onClick={onClearAll}>
          {t`Clear all`}
        </button>
      )}
    </div>
  );
}
