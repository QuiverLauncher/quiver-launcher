/**
 * Controller-first README tab inside TV mode's Details screen.
 * Fetches the catalog README (sharing app-memory's cache with desktop), splits it into
 * chapters via `@quiverlauncher/ui/readme-chapters`, lets Left/Right switch chapters,
 * and scrolls smoothly with Up/Down and the right stick.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Loader2 } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { Entry } from "@quiverlauncher/api";
import { Markdown } from "@quiverlauncher/ui/markdown";
import { splitReadmeChapters } from "@quiverlauncher/ui/readme-chapters";
import { useLauncher } from "../../store";
import { answer, appKey, keptAnswer } from "../../app-memory";
import { isLocal } from "../../custom";
import { atOnce, useInputHandler } from "../context";

type ReadmeText = NonNullable<Awaited<ReturnType<ReturnType<typeof useLauncher>["client"]["readme"]>>>;
import { LAYER, type ButtonHint } from "../input/router";
import { revealInRow } from "./glide";

export function TvDetailsReadme({
  entry,
  active,
  onTabStep,
  onTopUp,
  onOptions,
  onMenu,
  onBack,
}: {
  entry: Entry;
  active: boolean;
  onTabStep: (by: -1 | 1) => void;
  onTopUp?: () => void;
  onOptions: () => void;
  onMenu?: () => void;
  onBack: () => void;
}) {
  const { client } = useLauncher();
  const [readme, setReadme] = useState<ReadmeText | null | undefined>(() =>
    isLocal(entry.id) || !entry.slug ? null : (keptAnswer<ReadmeText | null>(appKey.readme(entry.slug)) ?? undefined),
  );
  const [chapterIndex, setChapterIndex] = useState(0);
  const chapterRef = useRef(0);
  const chipRowRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setChapterIndex(0);
    chapterRef.current = 0;
    if (isLocal(entry.id) || !entry.slug) {
      setReadme(null);
      return;
    }
    const kept = keptAnswer<ReadmeText | null>(appKey.readme(entry.slug));
    if (kept !== undefined) setReadme(kept);
    else setReadme(undefined);
    let live = true;
    void answer(appKey.readme(entry.slug), () => client.readme(entry.slug)).then(
      (r) => live && setReadme(r),
      () => live && setReadme(null),
    );
    return () => void (live = false);
  }, [client, entry.id, entry.slug]);

  const split = useMemo(() => (readme ? splitReadmeChapters(readme.markdown) : null), [readme]);
  const tabs = useMemo(() => {
    if (!split || split.chapters.length < 2) return [];
    const items: { id: string; title: string; markdown: string }[] = [];
    if (split.intro.trim()) items.push({ id: "__intro", title: t`Overview`, markdown: split.intro });
    for (const ch of split.chapters) items.push({ id: ch.id, title: ch.title, markdown: `## ${ch.title}\n\n${ch.body}` });
    return items;
  }, [split]);

  const clampedChapter = tabs.length ? Math.min(chapterIndex, tabs.length - 1) : 0;
  chapterRef.current = clampedChapter;

  const selectChapter = (next: number) => {
    if (!tabs.length) return;
    const clamped = Math.max(0, Math.min(tabs.length - 1, next));
    chapterRef.current = clamped;
    setChapterIndex(clamped);
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  useEffect(() => {
    const row = chipRowRef.current;
    const activeChip = row?.querySelector<HTMLElement>("[data-chapter-active='true']");
    if (row && activeChip) revealInRow(row, activeChip);
  }, [clampedChapter, tabs.length]);

  // Right-stick fast scroll & R3 back-to-top.
  useEffect(() => {
    if (!active) return;
    const onFast = (e: Event) => {
      const dir = (e as CustomEvent<number>).detail > 0 ? 1 : -1;
      scrollRef.current?.scrollBy({ top: dir * 280, behavior: "smooth" });
    };
    const onTop = () => scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    window.addEventListener("quiver-tv-fast-scroll", onFast);
    window.addEventListener("quiver-tv-top", onTop);
    return () => {
      window.removeEventListener("quiver-tv-fast-scroll", onFast);
      window.removeEventListener("quiver-tv-top", onTop);
    };
  }, [active]);

  useInputHandler(
    {
      onAction: atOnce((action) => {
        if (action === "tabPrev") return onTabStep(-1);
        if (action === "tabNext") return onTabStep(1);
        if (action === "left") selectChapter(chapterRef.current - 1);
        else if (action === "right") selectChapter(chapterRef.current + 1);
        else if (action === "down") scrollRef.current?.scrollBy({ top: 180, behavior: "smooth" });
        else if (action === "up") {
          if ((scrollRef.current?.scrollTop ?? 0) <= 4 && onTopUp) onTopUp();
          else scrollRef.current?.scrollBy({ top: -180, behavior: "smooth" });
        }
        else if (action === "secondary") onOptions();
        else if (action === "menu") onMenu?.();
        else if (action === "back" || action === "details") onBack();
      }),
      hints: (): ButtonHint[] => [
        ...(tabs.length > 1 ? [{ action: "right" as const, label: t`Chapters` }] : []),
        { action: "down", label: t`Scroll` },
        { action: "secondary", label: t`Options` },
        { action: "back", label: t({ message: "Back", comment: "Controller hint: what Back does, closing or going back" }) },
      ],
    },
    LAYER.overlay,
    active,
  );

  const shownMarkdown = tabs.length ? tabs[clampedChapter].markdown : readme?.markdown ?? "";

  return (
    <div className="tv-details-readme flex min-h-0 flex-1 flex-col gap-3">
      {tabs.length > 1 && (
        <div
          ref={chipRowRef}
          className="flex flex-none items-center gap-2 overflow-x-auto px-1 py-1.5 [scrollbar-width:none]"
          role="tablist"
          aria-label={t`README chapters`}
        >
          {tabs.map((ch, i) => {
            const isCur = i === clampedChapter;
            return (
              <button
                key={ch.id}
                type="button"
                role="tab"
                aria-selected={isCur}
                data-chapter-active={isCur ? "true" : undefined}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 font-[inherit] text-[calc(var(--u)*13)] font-semibold transition-colors [.tv-root.tv-pointer_&]:cursor-pointer ${
                  isCur
                    ? "border-transparent bg-accent text-[#04121b] shadow-[0_0_calc(var(--u)*14)_var(--tv-glow)]"
                    : "border-white/12 bg-white/6 text-text-2 hover:bg-white/12 hover:text-white"
                }`}
                onClick={() => selectChapter(i)}
              >
                {ch.title}
              </button>
            );
          })}
        </div>
      )}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-white/10 bg-[#0d1420cc] px-7 py-6 text-[calc(var(--u)*14.5)] leading-relaxed text-fg [scrollbar-width:thin]"
      >
        {readme === undefined ? (
          <div className="flex items-center gap-2.5 py-8 text-muted" role="status">
            <Loader2 className="size-5 animate-spin text-accent" aria-hidden="true" />
            <Trans>Loading README…</Trans>
          </div>
        ) : !readme ? (
          <div className="flex flex-col gap-2 py-4">
            <h3 className="m-0 flex items-center gap-2 text-base font-bold text-strong">
              <BookOpen className="size-4 text-accent" aria-hidden="true" />
              <Trans>About this app</Trans>
            </h3>
            <p className="m-0 whitespace-pre-line text-text-2">
              {entry.description.trim() || t`No README or setup notes are listed for this app yet.`}
            </p>
          </div>
        ) : (
          <Markdown
            text={shownMarkdown}
            rawBase={readme.rawBase}
            htmlBase={readme.htmlBase}
          />
        )}
      </div>
    </div>
  );
}
