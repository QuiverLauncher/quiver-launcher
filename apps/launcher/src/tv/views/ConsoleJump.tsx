/**
 * Fast 2D "Jump to" console & section picker overlay for TV mode.
 * Reachable with L3 (LeftThumb), keyboard J, or the top bar's Jump button so players with 15+ consoles
 * can leap straight to any console, Home, All, Playlists, Discover, Downloads, or Settings in 2 presses.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Compass, Download, Gamepad2, Home as HomeIcon, LayoutGrid, ListMusic, Settings as SettingsIcon } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { Tab } from "../consoles/tabs";
import { useInputHandler } from "../context";
import { LAYER } from "../input/router";
import { TV_DIALOG_BACKDROP } from "./TvPrimitives";

type JumpItem =
  | { kind: "tab"; id: string; tab: Tab }
  | { kind: "settings"; id: "__settings" };

const COLS = 4;

export function ConsoleJump({
  tabs,
  selectedId,
  onPickTab,
  onOpenSettings,
  onClose,
}: {
  tabs: Tab[];
  selectedId: string;
  onPickTab: (id: string) => void;
  onOpenSettings: () => void;
  onClose: () => void;
}) {
  const items = useMemo<JumpItem[]>(
    () => [...tabs.map((tab): JumpItem => ({ kind: "tab", id: tab.id, tab })), { kind: "settings", id: "__settings" }],
    [tabs],
  );

  const initial = Math.max(0, items.findIndex((it) => it.kind === "tab" && it.id === selectedId));
  const [index, setIndex] = useState(initial);
  const atRef = useRef(initial);
  const gridRef = useRef<HTMLDivElement>(null);

  const move = (next: number) => {
    const clamped = Math.max(0, Math.min(items.length - 1, next));
    atRef.current = clamped;
    setIndex(clamped);
  };

  useEffect(() => {
    gridRef.current?.querySelector<HTMLElement>("[data-focused='true']")?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const activate = (item: JumpItem | undefined) => {
    if (!item) return;
    if (item.kind === "settings") {
      onClose();
      onOpenSettings();
    } else {
      onPickTab(item.id);
      onClose();
    }
  };

  const colsNow = () => {
    const el = gridRef.current;
    if (!el) return COLS;
    const cols = getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).filter(Boolean).length;
    return cols > 0 ? cols : COLS;
  };

  useInputHandler(
    {
      onAction(action) {
        if (action === "back") return onClose();
        const cols = colsNow();
        if (action === "left") move(atRef.current - 1);
        else if (action === "right") move(atRef.current + 1);
        else if (action === "up") {
          if (atRef.current - cols >= 0) move(atRef.current - cols);
        } else if (action === "down") {
          if (atRef.current + cols < items.length) move(atRef.current + cols);
          else if (Math.floor(atRef.current / cols) < Math.floor((items.length - 1) / cols)) move(items.length - 1);
        } else if (action === "accept") activate(items[atRef.current]);
        else if (action === "menu") {
          onClose();
          onOpenSettings();
        }
      },
      hints: () => [
        { action: "accept", label: t`Jump` },
        { action: "back", label: t`Close` },
      ],
    },
    LAYER.dialog,
  );

  const iconOf = (item: JumpItem) => {
    if (item.kind === "settings") return <SettingsIcon className="size-[calc(var(--u)*18)] shrink-0" aria-hidden="true" />;
    switch (item.tab.kind) {
      case "home":
        return <HomeIcon className="size-[calc(var(--u)*18)] shrink-0" aria-hidden="true" />;
      case "all":
        return <LayoutGrid className="size-[calc(var(--u)*18)] shrink-0" aria-hidden="true" />;
      case "playlists":
        return <ListMusic className="size-[calc(var(--u)*18)] shrink-0" aria-hidden="true" />;
      case "discover":
        return <Compass className="size-[calc(var(--u)*18)] shrink-0" aria-hidden="true" />;
      case "downloads":
        return <Download className="size-[calc(var(--u)*18)] shrink-0" aria-hidden="true" />;
      default:
        return <Gamepad2 className="size-[calc(var(--u)*18)] shrink-0" aria-hidden="true" />;
    }
  };

  return (
    <div
      className={TV_DIALOG_BACKDROP}
      role="dialog"
      aria-modal="true"
      aria-label={t`Jump to console or section`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="tv-console-jump flex max-h-[82vh] w-[min(calc(var(--u)*860),92vw)] flex-col overflow-hidden rounded-[calc(var(--u)*18)] border border-white/14 bg-[linear-gradient(180deg,#161f2ef7,#0c111af7)] shadow-[0_calc(var(--u)*24)_calc(var(--u)*64)_#000c] animate-[tv-pop_180ms_var(--tv-ease)]">
        <header className="flex items-center justify-between gap-4 border-b border-white/10 px-[calc(var(--u)*28)] py-[calc(var(--u)*18)]">
          <div>
            <h2 className="m-0 text-[calc(var(--u)*22)] font-extrabold text-strong">
              <Trans>Jump to</Trans>
            </h2>
            <p className="m-0 mt-0.5 text-[calc(var(--u)*13)] text-muted">
              <Trans>Pick a console or section directly</Trans>
            </p>
          </div>
        </header>
        <div
          ref={gridRef}
          className="grid min-h-0 flex-1 grid-cols-4 gap-[calc(var(--u)*10)] overflow-y-auto p-[calc(var(--u)*24)] max-[860px]:grid-cols-3 max-[600px]:grid-cols-2 [scrollbar-width:none]"
        >
          {items.map((item, i) => {
            const isFocused = i === index;
            const isCurrent = item.kind === "tab" && item.id === selectedId;
            const title = item.kind === "settings" ? t`Settings` : item.tab.label;
            const sub =
              item.kind === "settings"
                ? t`Launcher & TV`
                : item.tab.kind === "console" && item.tab.count !== undefined
                  ? plural(item.tab.count, { one: "# game", other: "# games" })
                  : item.tab.kind === "downloads" && item.tab.count
                    ? plural(item.tab.count, { one: "# active", other: "# active" })
                    : null;
            return (
              <button
                key={item.id}
                type="button"
                data-focused={isFocused ? "true" : undefined}
                className={`flex min-h-[calc(var(--u)*68)] cursor-pointer items-center gap-[calc(var(--u)*12)] rounded-xl border px-[calc(var(--u)*14)] py-[calc(var(--u)*12)] text-left font-[inherit] transition-[background-color,border-color,box-shadow] duration-140 ${
                  isFocused
                    ? "border-white bg-white/16 text-white shadow-[inset_calc(var(--u)*3)_0_0_var(--accent),0_0_calc(var(--u)*20)_var(--tv-glow)]"
                    : isCurrent
                      ? "border-accent/50 bg-accent/14 text-[#e0f2fe]"
                      : "border-white/9 bg-white/[0.04] text-fg hover:border-white/18 hover:bg-white/[0.08]"
                }`}
                onMouseMove={() => move(i)}
                onClick={() => activate(item)}
              >
                <span className={isFocused || isCurrent ? "text-accent" : "text-muted"}>{iconOf(item)}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[calc(var(--u)*14.5)] font-bold">{title}</span>
                  {sub && <span className="truncate text-[calc(var(--u)*11.5)] text-muted">{sub}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
