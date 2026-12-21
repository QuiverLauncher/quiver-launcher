/**
 * Shared README chapter splitter, collapsible numbered sections, and inline search
 * for Quiver Launcher and quiverlauncher.com.
 * Pure Tailwind CSS v4 component with zero platform IPC or data fetching.
 */
import { useMemo, useState, type ComponentProps, type MouseEvent } from "react";
import {
  AlertTriangle,
  BookOpen,
  Bug,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Code2,
  Download,
  FileText,
  Gamepad2,
  Gauge,
  Hammer,
  Heart,
  HelpCircle,
  Image as ImageIcon,
  Info,
  Keyboard,
  Languages,
  ListChecks,
  Monitor,
  Puzzle,
  RefreshCw,
  Save,
  Scale,
  Search,
  Settings2,
  Shield,
  Sparkles,
  Users,
  Volume2,
  Wifi,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { Markdown } from "./markdown";

export type ReadmeChapter = {
  id: string;
  title: string;
  body: string;
};

export type SplitReadme = {
  intro: string;
  chapters: ReadmeChapter[];
};

const CHAPTER_ICONS: [RegExp, LucideIcon][] = [
  [/^(summary|tl;?dr|overview|about|introduction|highlights?)\b/i, Info],
  [/install|setup|getting started|quick ?start|download|play|usage|how to/i, Download],
  [/feature|what'?s new|capabilities|inside|enhancement/i, Sparkles],
  [/control|gamepad|controller|input/i, Gamepad2],
  [/keyboard|hotkey|shortcut|keybind/i, Keyboard],
  [/graphic|display|resolution|widescreen|render|video|visual|texture|shader/i, Monitor],
  [/audio|sound|music|volume/i, Volume2],
  [/\bsav(?:e|es|ing)\b|save ?data|memory card|backup|storage/i, Save],
  [/multiplayer|online|netplay|co-?op\b|\blan\b|network/i, Wifi],
  [/mod(?:s|ding)?\b|plugin|addon|pack/i, Puzzle],
  [/update|changelog|release|version|history/i, RefreshCw],
  [/config|setting|option|customiz/i, Settings2],
  [/performance|speed|optimi[sz]|benchmark/i, Gauge],
  [/language|translat|locali[sz]/i, Languages],
  [/screenshot|gallery|media|preview/i, ImageIcon],
  [/build|compil|develop|contribut|architect|source|api/i, Hammer],
  [/code|script|tech|intern/i, Code2],
  [/troubleshoot|faq|known issue|problem|help|support/i, HelpCircle],
  [/bug|issue|fix|report/i, Bug],
  [/warning|important|caution|disclaimer|legal|dmca/i, AlertTriangle],
  [/security|privacy|verif/i, Shield],
  [/roadmap|todo|plan|checklist|status|progress/i, ListChecks],
  [/credit|thanks|acknowledg|author|team|communit|discord/i, Users],
  [/donat|sponsor|patron/i, Heart],
  [/licen[cs]e|copyright/i, Scale],
  [/doc|guide|wiki|manual/i, BookOpen],
  [/tool|util|debug/i, Wrench],
];

/** Picks a matching Lucide icon for a README chapter heading. */
export function chapterIconFor(title: string): LucideIcon {
  for (const [pattern, icon] of CHAPTER_ICONS) {
    if (pattern.test(title)) return icon;
  }
  return FileText;
}

/** Strips inline Markdown/HTML syntax from a heading line so chapter titles read cleanly. */
function cleanHeadingTitle(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[`*_~]/g, "")
    .replace(/\s+#+\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** GitHub-style heading slug so `#install-and-play` links in the README intro can open the matching chapter. */
export function slugifyHeading(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
}

/**
 * Splits a Markdown README at its primary ATX heading level (the shallowest level from `#` to `###`
 * that occurs at least twice, ignoring headings inside fenced code blocks).
 * Link reference definitions (`[ref]: url`) are appended to each piece so links keep resolving.
 */
export function splitReadmeChapters(markdown: string): SplitReadme {
  const lines = markdown.split(/\r?\n/);
  const headings: { line: number; level: number; title: string }[] = [];
  const refLines: string[] = [];
  let fence: { char: string; len: number } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const fenceMatch = /^[ ]{0,3}(`{3,}|~{3,})/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1]!;
      const ch = marker[0]!;
      if (!fence) {
        fence = { char: ch, len: marker.length };
      } else if (fence.char === ch && marker.length >= fence.len && /^[ ]{0,3}[`~]+[ ]*$/.test(line)) {
        fence = null;
      }
      continue;
    }
    if (fence) continue;

    if (/^[ ]{0,3}\[[^\]]+\]:\s+\S+/.test(line)) {
      refLines.push(line);
    }

    const headingMatch = /^[ ]{0,3}(#{1,3})[ \t]+(.+?)[ \t]*$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1]!.length;
      const title = cleanHeadingTitle(headingMatch[2]!);
      if (title) headings.push({ line: i, level, title });
    }
  }

  // Pick the shallowest heading level (#..###) that appears at least twice.
  let mainLevel: number | null = null;
  for (const lvl of [1, 2, 3]) {
    if (headings.filter((h) => h.level === lvl).length >= 2) {
      mainLevel = lvl;
      break;
    }
  }

  if (mainLevel === null) {
    return { intro: markdown, chapters: [] };
  }

  const mainHeadings = headings.filter((h) => h.level === mainLevel);
  const refs = refLines.length ? `\n\n${refLines.join("\n")}` : "";
  const introRaw = lines.slice(0, mainHeadings[0]!.line).join("\n").trim();
  const intro = introRaw ? `${introRaw}${refs}` : "";

  const seenIds = new Map<string, number>();
  const chapters: ReadmeChapter[] = mainHeadings.map((h, idx) => {
    const endLine = idx + 1 < mainHeadings.length ? mainHeadings[idx + 1]!.line : lines.length;
    const bodyRaw = lines.slice(h.line + 1, endLine).join("\n").trim();
    const baseId = slugifyHeading(h.title) || `section-${idx + 1}`;
    const count = seenIds.get(baseId) ?? 0;
    seenIds.set(baseId, count + 1);
    const id = count === 0 ? baseId : `${baseId}-${count}`;
    return {
      id,
      title: h.title,
      body: bodyRaw ? `${bodyRaw}${refs}` : "",
    };
  });

  return { intro, chapters };
}

/** Counts case-insensitive occurrences of `needle` inside `haystack`. */
function countMatches(haystack: string, needle: string): number {
  if (!needle) return 0;
  const lower = haystack.toLowerCase();
  const q = needle.toLowerCase();
  let count = 0;
  let pos = 0;
  while ((pos = lower.indexOf(q, pos)) !== -1) {
    count++;
    pos += q.length;
  }
  return count;
}

export function ReadmeChapters({
  text,
  rawBase,
  htmlBase,
  alertTitles,
  images,
  query = "",
  defaultExpanded = false,
  className = "",
}: {
  text: string;
  rawBase?: string;
  htmlBase?: string;
  alertTitles?: ComponentProps<typeof Markdown>["alertTitles"];
  images?: Record<string, string>;
  /** Optional inline search query; when non-empty, matching chapters auto-expand and show match counts. */
  query?: string;
  /** Start with every chapter expanded (e.g. when explicitly navigating straight into the README). */
  defaultExpanded?: boolean;
  className?: string;
}) {
  const split = useMemo(() => splitReadmeChapters(text), [text]);
  const [expanded, setExpanded] = useState<Set<string>>(() =>
    defaultExpanded ? new Set(split.chapters.map((c) => c.id)) : new Set(),
  );
  const trimmed = query.trim();

  const toggleChapter = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const allExpanded = split.chapters.length > 0 && split.chapters.every((c) => expanded.has(c.id));
  const toggleAll = () => {
    setExpanded(allExpanded ? new Set() : new Set(split.chapters.map((c) => c.id)));
  };

  // Intercept internal #anchor links inside the intro/chapters so clicking a TOC link opens the target chapter.
  const onContainerClick = (e: MouseEvent<HTMLDivElement>) => {
    const anchor = (e.target as HTMLElement | null)?.closest("a");
    const href = anchor?.getAttribute("href");
    if (!href || !href.startsWith("#")) return;
    const targetSlug = decodeURIComponent(href.slice(1)).toLowerCase();
    const match = split.chapters.find((c) => c.id === targetSlug || slugifyHeading(c.title) === targetSlug);
    if (!match) return;
    e.preventDefault();
    setExpanded((prev) => (prev.has(match.id) ? prev : new Set([...prev, match.id])));
    requestAnimationFrame(() => {
      document.getElementById(`readme-chapter-${match.id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  };

  // Short READMEs with fewer than 2 top-level sections render straight through.
  if (split.chapters.length < 2) {
    const hits = trimmed ? countMatches(text, trimmed) : 0;
    return (
      <div className={className}>
        {trimmed && (
          <p className="mb-3 text-xs text-muted" role="status">
            {hits > 0
              ? plural(hits, { one: "# match in README", other: "# matches in README" })
              : t`No matches for "${trimmed}" in README.`}
          </p>
        )}
        <Markdown text={text} rawBase={rawBase} htmlBase={htmlBase} alertTitles={alertTitles} images={images} />
      </div>
    );
  }

  const introMatches = trimmed ? countMatches(split.intro, trimmed) : 0;
  const chapterMatches = split.chapters.map((c) => ({
    chapter: c,
    hits: trimmed ? countMatches(`${c.title}\n${c.body}`, trimmed) : 0,
  }));
  const matchingChapters = trimmed ? chapterMatches.filter((c) => c.hits > 0) : chapterMatches;
  const totalMatches = introMatches + chapterMatches.reduce((sum, c) => sum + c.hits, 0);

  return (
    <div className={`readme-chapters flex flex-col gap-4 ${className}`.trim()} onClick={onContainerClick}>
      {trimmed && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-field/60 px-3 py-2 text-xs text-muted" role="status">
          <span>
            {totalMatches > 0
              ? plural(totalMatches, { one: "# match found in README", other: "# matches found in README" })
              : t`No matches for "${trimmed}" in README.`}
          </span>
          {matchingChapters.length > 0 && (
            <span className="tabular-nums text-accent">
              {plural(matchingChapters.length, { one: "# section", other: "# sections" })}
            </span>
          )}
        </div>
      )}

      {split.intro && (!trimmed || introMatches > 0) && (
        <div className="readme-intro">
          <Markdown text={split.intro} rawBase={rawBase} htmlBase={htmlBase} alertTitles={alertTitles} images={images} />
        </div>
      )}

      {matchingChapters.length > 0 && (
        <div className="flex flex-col">
          {!trimmed && (
            <div className="mb-1.5 flex items-center justify-end">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted transition-colors hover:bg-field-hover hover:text-strong"
                onClick={toggleAll}
              >
                {allExpanded ? <ChevronsDownUp size={13} aria-hidden="true" /> : <ChevronsUpDown size={13} aria-hidden="true" />}
                <span>{allExpanded ? t`Collapse all` : t`Expand all`}</span>
              </button>
            </div>
          )}
          <ol className="m-0 flex list-none flex-col border-l-2 border-accent/45 pl-3.5" aria-label={t`README sections`}>
            {matchingChapters.map(({ chapter, hits }) => {
              const index = split.chapters.indexOf(chapter) + 1;
              const Icon = chapterIconFor(chapter.title);
              const isOpen = trimmed ? true : expanded.has(chapter.id);
              return (
                <li
                  key={chapter.id}
                  id={`readme-chapter-${chapter.id}`}
                  className="border-b border-line/70 last:border-b-0"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => toggleChapter(chapter.id)}
                    className="group flex w-full cursor-pointer items-center gap-2.5 bg-transparent py-3 text-left transition-colors hover:text-strong focus-visible:rounded-md"
                  >
                    <span className="w-5 shrink-0 text-right text-xs font-medium tabular-nums text-muted">
                      {index}.
                    </span>
                    <Icon size={15} className="shrink-0 text-muted transition-colors group-hover:text-accent" aria-hidden="true" />
                    <span className="min-w-0 flex-1 text-[15px] font-semibold text-strong [overflow-wrap:anywhere]">
                      {chapter.title}
                    </span>
                    {trimmed && hits > 0 && (
                      <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold tabular-nums text-accent">
                        {plural(hits, { one: "# match", other: "# matches" })}
                      </span>
                    )}
                    <ChevronDown
                      size={16}
                      aria-hidden="true"
                      className={`shrink-0 text-muted transition-transform duration-150 motion-reduce:transition-none ${isOpen ? "rotate-180 text-accent" : ""}`}
                    />
                  </button>
                  {isOpen && chapter.body && (
                    <div className="pb-4 pl-7">
                      <Markdown text={chapter.body} rawBase={rawBase} htmlBase={htmlBase} alertTitles={alertTitles} images={images} />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}

/** Compact search input paired with `ReadmeChapters` in a README card header. */
export function ReadmeSearchInput({
  value,
  onChange,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <label
      className={`readme-search inline-flex h-8 w-full max-w-[240px] min-w-[140px] items-center gap-1.5 rounded-lg border border-line bg-field px-2.5 text-xs text-fg transition-[border-color,box-shadow] focus-within:border-accent focus-within:shadow-[0_0_0_2px_var(--accent-soft)] ${className}`.trim()}
    >
      <Search size={13} className="shrink-0 text-muted" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.stopPropagation();
            onChange("");
          }
        }}
        placeholder={t`Search in README`}
        aria-label={t`Search in README`}
        className="min-w-0 flex-1 bg-transparent text-xs text-fg outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={t`Clear README search`}
          className="grid size-4 shrink-0 place-items-center rounded-full text-muted hover:bg-field-hover hover:text-strong"
        >
          <X size={11} aria-hidden="true" />
        </button>
      )}
    </label>
  );
}
