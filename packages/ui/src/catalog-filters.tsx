/**
 * The catalog's filters as Quiver Launcher and quiverlauncher.com show them: their names, the filters on as chips to
 * remove, and the "More filters" panel. Everything comes as props; what each filter can be, and how it's asked for, is
 * in @quiverlauncher/api (catalog-filters.ts).
 */
import type { ReactNode } from "react";
import type { MessageDescriptor } from "@lingui/core";
import { msg, t } from "@lingui/core/macro";
import { i18n } from "@quiverlauncher/i18n";
import {
  AI_FILTERS, ARCHS, PORT_KINDS, PROJECT_TYPES, RELEASE_FORMATS, VERDICTS, withProjectTypes,
  type Arch, type CatalogFilters, type Genre, type PortKind, type ProjectType, type ReleaseFormat, type Verdict,
} from "@quiverlauncher/api";
import { Check, SlidersHorizontal, X } from "lucide-react";
import { genreLabel } from "./game";

export const ARCH_LABELS: Record<Arch, MessageDescriptor> = {
  x64: msg({ message: "x64", comment: "Processor filter: 64-bit Intel and AMD processors" }),
  x86: msg({ message: "x86 (32-bit)", comment: "Processor filter: older 32-bit Intel and AMD processors" }),
  arm64: msg({ message: "ARM64", comment: "Processor filter: 64-bit ARM processors" }),
  arm: msg({ message: "ARM (32-bit)", comment: "Processor filter: older 32-bit ARM processors" }),
};
export const PORT_KIND_LABELS: Record<PortKind, MessageDescriptor> = {
  recomp: msg({ message: "Recomps", comment: "Catalog filter: ports made by recompiling the original game" }),
  sourcePort: msg({ message: "Source ports", comment: "Catalog filter: ports made from a game's source code, decompilations too" }),
  recreation: msg({ message: "Recreations", comment: "Catalog filter: ports that remake the game in a new engine" }),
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
};

/** The filters a list has besides its platforms, which each app offers its own way. */
type Filters = Omit<CatalogFilters, "platforms">;

/** One filter that's on, and the filters with it taken off. */
export type ActiveFilter<F> = { id: string; label: string; without: F };

/** Each filter that's on, one for each thing picked, in the order the controls have them. */
export function activeFilters<F extends Filters>(filters: F, names: FilterNames): ActiveFilter<F>[] {
  const each = <K extends "consoles" | "genres" | "kinds" | "archs" | "formats" | "projectTypes" | "verdicts">(key: K, label: (value: string) => string): ActiveFilter<F>[] => {
    const picked = (filters[key] ?? []) as readonly string[];
    return picked.map((value) => {
      const left = picked.filter((v) => v !== value);
      return { id: `${key}:${value}`, label: label(value), without: { ...filters, [key]: left.length ? left : undefined } };
    });
  };
  const named = (labels: Record<string, MessageDescriptor>) => (value: string) => (labels[value] ? i18n._(labels[value]) : value);
  return [
    ...(filters.developer
      ? [{ id: "developer", label: t({ message: `By ${names.developer ?? filters.developer}`, comment: "Filter chip: only this developer's apps" }), without: { ...filters, developer: undefined } }]
      : []),
    ...each("consoles", names.system),
    ...each("genres", (g) => genreLabel(g as Genre)),
    ...each("kinds", named(PORT_KIND_LABELS)),
    ...each("archs", (a) => archLabel(a as Arch, names.platform)),
    ...each("formats", named(RELEASE_FORMAT_LABELS)),
    ...(filters.setup ? [{ id: "setup", label: t`Easy setup`, without: { ...filters, setup: undefined } }] : []),
    ...each("projectTypes", named(PROJECT_TYPE_LABELS)),
    ...(filters.ai ? [{ id: "ai", label: i18n._(AI_LABELS[filters.ai]), without: { ...filters, ai: undefined } }] : []),
    ...each("verdicts", named(VERDICT_LABELS)),
  ];
}

/** The kinds of port to pick one of; the first is all of them. */
export const portKindOptions = (): { value: PortKind | ""; label: string }[] => [
  { value: "", label: t({ message: "All kinds", comment: "Catalog filter for the kind of port: off" }) },
  ...PORT_KINDS.map((value) => ({ value, label: i18n._(PORT_KIND_LABELS[value]) })),
];

export type FilterGroup = {
  id: string;
  label: string;
  /** Under its choices, what they mean. */
  hint?: string;
  options: { value: string; label: string }[];
  picked: readonly string[];
  /** One choice at a time: picking another takes its place. */
  one?: boolean;
  onChange: (picked: string[]) => void;
};

/**
 * The "More filters" panel's groups over `filters`: Runs on, Download format, Setup, Project type, AI use and Player
 * reports. `archs`: the processors the site can filter by (its facets' `architectures`); none leaves Runs on out.
 */
export function moreFilterGroups<F extends Filters>(filters: F, onChange: (next: F) => void, { archs = [] }: { archs?: readonly Arch[] } = {}): FilterGroup[] {
  const options = <T extends string>(values: readonly T[], labels: Record<T, MessageDescriptor>) => values.map((value) => ({ value, label: i18n._(labels[value]) }));
  // Every choice picked is the same as none, but not for processors: apps whose files say none are out of them all.
  const set = (key: "archs" | "formats" | "verdicts", all: number) => (picked: string[]) =>
    onChange({ ...filters, [key]: picked.length && (key === "archs" || picked.length < all) ? picked : undefined });
  const offered = ARCHS.filter((a) => archs.includes(a) || filters.archs?.includes(a));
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
      id: "setup",
      label: t({ message: "Setup", comment: "Catalog filter: how much there is to do before an app runs" }),
      hint: t`Easy setup: Quiver Launcher finds your copy of the game and puts it where the app needs it.`,
      options: [{ value: "easy", label: t`Easy setup only` }],
      picked: filters.setup ? [filters.setup] : [],
      one: true,
      onChange: ([setup]) => onChange({ ...filters, setup: setup as F["setup"] }),
    },
    {
      id: "projectTypes",
      label: t`Project type`,
      options: options(PROJECT_TYPES, PROJECT_TYPE_LABELS),
      picked: filters.projectTypes ?? [],
      onChange: (picked) => onChange(withProjectTypes(filters, picked.length < PROJECT_TYPES.length ? (picked as ProjectType[]) : undefined)),
    },
    {
      id: "ai",
      label: t`AI use`,
      options: options(AI_FILTERS, AI_LABELS),
      picked: filters.ai ? [filters.ai] : [],
      one: true,
      onChange: ([ai]) => onChange({ ...filters, ai: ai as F["ai"] }),
    },
    {
      id: "verdicts",
      label: t({ message: "Player reports", comment: "Catalog filter for what players say about an app" }),
      options: options(VERDICTS, VERDICT_LABELS),
      picked: filters.verdicts ?? [],
      onChange: set("verdicts", VERDICTS.length),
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

/** Several filters in one panel, each a labelled group of choices. `children`: an app's own controls, after them. */
export function MoreFiltersPanel({ id, groups, children, className = "" }: { id: string; groups: FilterGroup[]; children?: ReactNode; className?: string }) {
  return (
    <div id={id} role="region" aria-label={t`More filters`} className={`more-filters-panel rounded-xl border border-line bg-panel p-4 text-left ${className}`}>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-x-6 gap-y-4">
        {groups.map(({ id: group, label, hint, options, picked, one, onChange }) => (
          <div key={group} role="group" aria-label={label} className="min-w-0" data-filter={group}>
            <div className="mb-2 text-[13px] font-medium text-strong" aria-hidden="true">
              {label}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {options.map(({ value, label: name }) => {
                const on = picked.includes(value);
                // In the options' order, whichever order they were picked in, so the same picks are the same list.
                const next = one ? (on ? [] : [value]) : options.map((o) => o.value).filter((v) => (v === value ? !on : picked.includes(v)));
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => onChange(next)}
                    className={`inline-flex min-h-[30px] cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-left text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      on ? "border-accent bg-accent-soft text-strong" : "border-line bg-field text-text-2 hover:border-line-strong hover:text-strong"
                    }`}
                  >
                    {on && <Check size={13} className="shrink-0 text-accent" aria-hidden="true" />}
                    {name}
                  </button>
                );
              })}
            </div>
            {hint && <p className="mt-2 mb-0 text-xs leading-normal text-muted">{hint}</p>}
          </div>
        ))}
      </div>
      {children && <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">{children}</div>}
    </div>
  );
}

/** The filters that are on, each with a button that takes it off, and one that takes them all off. Nothing with none on. */
export function ActiveFilterChips({ chips, onClearAll, className = "" }: { chips: { id: string; label: string; onRemove: () => void }[]; onClearAll?: () => void; className?: string }) {
  if (!chips.length) return null;
  return (
    <div role="group" aria-label={t`Active filters`} className={`active-filters flex flex-wrap items-center gap-2 ${className}`}>
      {chips.map(({ id, label: on, onRemove }) => (
        <span key={id} className="filter-chip inline-flex h-[30px] max-w-full items-center gap-0.5 rounded-full bg-accent-soft pl-3 text-[13px] text-strong">
          <span className="truncate">{on}</span>
          <button
            type="button"
            className="pill-clear mr-1 ml-0.5 grid size-[22px] shrink-0 cursor-pointer place-items-center rounded-full text-text-2 transition-colors hover:bg-accent-soft hover:text-strong focus-visible:bg-accent-soft focus-visible:text-strong focus-visible:outline-2 focus-visible:outline-accent"
            aria-label={t`Remove filter ${on}`}
            onClick={onRemove}
          >
            <X size={12} aria-hidden="true" />
          </button>
        </span>
      ))}
      {onClearAll && (
        <button type="button" className="cursor-pointer rounded-md px-2 py-1 text-[13px] font-medium whitespace-nowrap text-accent transition-colors hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent" onClick={onClearAll}>
          {t`Clear all`}
        </button>
      )}
    </div>
  );
}
