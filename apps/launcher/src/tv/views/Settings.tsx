/**
 * Settings (Menu / Options): TV mode settings plus full, reusable Quiver Launcher settings sections
 * (`General`, `UI`, `Apps`, `Navigation` with live controller/keyboard rebinding, `Quiver App`, `Integration`).
 *
 * Every tab is reachable by D-pad / analog stick / keyboard arrows (Up from the top row enters the section
 * tabs, Left/Right glides across all sections, Down enters the section) as well as LB/RB and mouse.
 * Also exports `ConsolePicker`, `useRows`, and `RowList` used across TV overlays.
 */
import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ChevronLeft, ChevronRight, Compass, Gamepad2, LayoutGrid, Loader2, Monitor, X } from "lucide-react";
import { listen } from "@tauri-apps/api/event";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { i18n } from "@quiverlauncher/i18n";
import type { Entry } from "@quiverlauncher/api";
import { useTv, useInputHandler } from "../context";
import { LAYER } from "../input/router";
import type { TvApp } from "../bridge";
import { tvNative } from "../tvNative";
import { TV_SORTS, type TvSettings } from "../settings";
import { TV_LAYER_TOKENS, setTvSpatialOverlay } from "../mode";
import { sortName } from "./SortList";
import { OTHER } from "../consoles/consoles";
import { useLauncher } from "../../store";
import { native } from "../../native";
import { CLOSE_COMBOS } from "../../controls";
import { usePadLabels } from "../../pad-hints";
import { isCapturing, label as padLabel } from "../../spatial";
import { pickerPanel } from "../../select-picker";
import { INTERFACE_SIZES, nearestInterfaceSize } from "../../zoom";
import { SETTINGS_SECTION_LIST, type SettingsSection } from "../../settings-heading";
import { resolveConsole } from "../consoles/resolve";
import { Glyph } from "./Glyph";
import { TvDialogHintBar } from "./TvDialogHintBar";
import {
  TV_DIALOG,
  TV_DIALOG_BACKDROP,
  TV_DIALOG_BODY,
  TV_DIALOG_LEAD,
  TV_DIALOG_TITLE,
  TV_SETTINGS_LIST,
  tvSettingsRowClass,
} from "./TvPrimitives";

const LazySectionBody = lazy(() => import("../../settings-page").then((m) => ({ default: m.SectionBody })));

type Option<T> = { value: T; label: string };
export type RowGroup = { id: string; title: string; summary?: string; icon?: ReactNode };
export type Row =
  | { kind: "choice"; label: string; detail?: string; group?: RowGroup; toggle?: boolean; options: Option<unknown>[]; value: unknown; set: (value: unknown) => void }
  | { kind: "action"; label: string; detail?: string; group?: RowGroup; value?: string; run: () => void };

/** A setting's On and Off, in the language shown. */
const onOff = (): Option<boolean>[] => [
  { value: true, label: t({ message: "On", comment: "A TV mode setting's value: turned on" }) },
  { value: false, label: t({ message: "Off", comment: "A TV mode setting's value: turned off" }) },
];
/** The launcher's interface sizes, as percentages in the language shown. */
const scales = () => {
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent" });
  return INTERFACE_SIZES.map((value) => ({ value, label: percent.format(value) }));
};

/** A list of rows with the focused one's value changeable left and right; `accept`, A's hint on an action's row, if not Open. */
export function useRows(
  rows: Row[],
  onBack: () => void,
  layer: (typeof LAYER)[keyof typeof LAYER] = LAYER.overlay,
  active = true,
  accept?: string,
  onTabStep?: (by: -1 | 1) => void,
  onTopUp?: () => void,
) {
  const [index, showIndex] = useState(0);
  // The focus and each choice's value as of the last press, not the last render: presses quicker than a render (a held
  // direction, or two buttons at once) each act on what the one before left.
  const at = useRef(0);
  const values = useRef(new Map<string, unknown>());
  for (const r of rows) if (r.kind === "choice") values.current.set(r.label, r.value);
  const setIndex = (i: number) => showIndex((at.current = i));
  const clamped = rows.length ? Math.min(index, rows.length - 1) : 0;
  at.current = clamped;
  const row = rows[clamped];
  /** Moves a choice's value along: the focused row's, or the one clicked. */
  const step = (by: 1 | -1, which: Row | undefined = rows[Math.min(at.current, rows.length - 1)]) => {
    if (which?.kind !== "choice") return;
    const now = values.current.get(which.label);
    const from = which.options.findIndex((o) => o.value === now);
    const next = which.options[(Math.max(0, from) + by + which.options.length) % which.options.length].value;
    values.current.set(which.label, next);
    which.set(next);
  };
  useInputHandler(
    {
      onAction(action) {
        if (action === "tabPrev" && onTabStep) return onTabStep(-1);
        if (action === "tabNext" && onTabStep) return onTabStep(1);
        const focused = rows[Math.min(at.current, rows.length - 1)];
        if (action === "up" && rows.length) {
          if (at.current === 0 && onTopUp) onTopUp();
          else setIndex(Math.max(0, at.current - 1));
        } else if (action === "down" && rows.length) setIndex(Math.min(rows.length - 1, at.current + 1));
        else if (action === "left") step(-1);
        else if (action === "right") step(1);
        else if (action === "accept") (focused?.kind === "action" ? focused.run() : step(1));
        else if (action === "back" || action === "menu") onBack();
      },
      hints: () => [
        ...(row?.kind === "choice"
          ? [{ action: "right" as const, label: t({ message: "Change", comment: "Controller hint in TV mode's settings: changes the focused setting's value" }) }]
          : [{ action: "accept" as const, label: accept ?? t({ message: "Open", comment: "Controller hint in TV mode's settings: opens or does the focused item" }) }]),
        { action: "back", label: t({ message: "Back", comment: "Controller hint: what Back does, closing or going back" }) },
      ],
    },
    layer,
    active,
  );
  return { index: clamped, setIndex, step };
}

export function RowList({
  rows,
  index,
  setIndex,
  step,
  showFocus = true,
  className = "",
}: {
  rows: Row[];
  index: number;
  setIndex: (i: number) => void;
  step: (by: 1 | -1, which?: Row) => void;
  showFocus?: boolean;
  className?: string;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const sectionedRef = useRef<HTMLDivElement>(null);
  const sectioned = rows.some((r) => Boolean(r.group));
  useEffect(() => {
    if (!showFocus) return;
    const container = sectioned ? sectionedRef.current : listRef.current;
    if (!container) return;
    if (sectioned && index === 0) {
      container.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    container.querySelector(".focused")?.scrollIntoView({ block: "nearest" });
  }, [index, showFocus, sectioned]);

  if (sectioned) {
    const groups: { group: RowGroup; items: { row: Row; flatIndex: number }[] }[] = [];
    rows.forEach((row, flatIndex) => {
      const grp = row.group ?? { id: "default", title: "" };
      const last = groups[groups.length - 1];
      if (last && last.group.id === grp.id) last.items.push({ row, flatIndex });
      else groups.push({ group: grp, items: [{ row, flatIndex }] });
    });
    return (
      <div
        ref={sectionedRef}
        className={`tv-settings-list m-0 flex min-h-0 w-full max-w-[calc(var(--u)*920)] flex-1 flex-col gap-4 overflow-y-auto scroll-py-[calc(var(--u)*64)] p-0 pr-2 pb-10 [scrollbar-color:rgba(255,255,255,0.22)_transparent]${className ? ` ${className}` : ""}`}
      >
        {groups.map(({ group, items }) => (
          <section key={group.id} className="flex flex-col gap-2.5 rounded-2xl border border-white/10 bg-[#101724cc] p-5">
            {group.title && (
              <div className="mb-1 flex items-start gap-2.5">
                {group.icon && <span className="mt-0.5 flex-none text-accent [&>svg]:size-5">{group.icon}</span>}
                <div className="min-w-0 flex-1">
                  <h3 className="m-0 text-[calc(var(--u)*18)] font-bold leading-snug text-strong">{group.title}</h3>
                  {group.summary && <p className="m-0 mt-0.5 text-[calc(var(--u)*12.5)] text-muted">{group.summary}</p>}
                </div>
              </div>
            )}
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {items.map(({ row, flatIndex }) => {
                const focused = showFocus && flatIndex === index;
                const value = row.kind === "choice" ? (row.options.find((o) => o.value === row.value)?.label ?? "") : row.value;
                const isToggle = row.kind === "choice" && Boolean(row.toggle);
                const checked = isToggle && Boolean(row.value);
                return (
                  <li
                    key={row.label}
                    className={`flex min-h-[calc(var(--u)*56)] items-center justify-between gap-5 rounded-xl border px-4 py-3 transition-[background-color,border-color,box-shadow] duration-140 [.tv-root.tv-pointer_&]:cursor-pointer ${
                      focused
                        ? "focused border-white/85 bg-white/12 text-white shadow-[inset_calc(var(--u)*4)_0_0_var(--accent),0_0_calc(var(--u)*20)_var(--tv-glow)]"
                        : "border-white/8 bg-white/[0.035] text-[#f1f5f9] hover:border-white/16 hover:bg-white/[0.07]"
                    }`}
                    onMouseMove={() => setIndex(flatIndex)}
                    onClick={() => (row.kind === "action" ? row.run() : (setIndex(flatIndex), step(1, row)))}
                  >
                    <span className="tv-settings-label flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[calc(var(--u)*15)] font-semibold leading-snug">{row.label}</span>
                      {row.detail && (
                        <small className={`text-[calc(var(--u)*12.5)] font-normal leading-snug ${focused ? "text-[#cbd5e1]" : "text-muted"}`}>
                          {row.detail}
                        </small>
                      )}
                    </span>
                    {isToggle ? (
                      <span className="tv-settings-value inline-flex flex-none items-center gap-2.5 text-[calc(var(--u)*13.5)] font-semibold">
                        <span className={checked ? "text-[#e0f2fe]" : "text-muted"}>{value}</span>
                        <span
                          aria-hidden="true"
                          className={`inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors duration-150 ${
                            checked ? "bg-accent" : "bg-white/18"
                          }`}
                        >
                          <span
                            className={`block size-5 rounded-full bg-white shadow transition-transform duration-150 ${
                              checked ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </span>
                      </span>
                    ) : row.kind === "choice" ? (
                      <span className="tv-settings-value inline-flex flex-none items-center gap-1.5 rounded-lg border border-white/10 bg-[#0b101899] px-3 py-1.5 text-[calc(var(--u)*13.5)] font-semibold text-[#e0f2fe] [&>svg]:size-[calc(var(--u)*16)] [&>svg]:text-accent">
                        {focused && <ChevronLeft aria-hidden="true" onClick={(e) => (e.stopPropagation(), step(-1))} />}
                        <span>{value}</span>
                        {focused && <ChevronRight aria-hidden="true" onClick={(e) => (e.stopPropagation(), step(1))} />}
                      </span>
                    ) : (
                      <span className="tv-settings-value inline-flex flex-none items-center gap-1.5 text-[calc(var(--u)*13.5)] font-semibold text-[#e0f2fe] [&>svg]:size-[calc(var(--u)*18)] [&>svg]:text-accent">
                        {value}
                        <ChevronRight aria-hidden="true" />
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    );
  }

  return (
    <ul ref={listRef} className={`${TV_SETTINGS_LIST}${className ? ` ${className}` : ""}`}>
      {rows.map((row, i) => {
        const focused = showFocus && i === index;
        const value = row.kind === "choice" ? (row.options.find((o) => o.value === row.value)?.label ?? "") : row.value;
        return (
          <li
            key={row.label}
            className={tvSettingsRowClass(focused)}
            onMouseMove={() => setIndex(i)}
            onClick={() => (row.kind === "action" ? row.run() : (setIndex(i), step(1, row)))}
          >
            <span className="tv-settings-label flex flex-col gap-[calc(var(--u)*3)] [&>small]:text-[calc(var(--u)*12.5)] [&>small]:font-medium [&>small]:text-muted">
              {row.label}
              {focused && row.detail && <small>{row.detail}</small>}
            </span>
            {row.kind === "choice" ? (
              <span className="tv-settings-value inline-flex flex-none items-center gap-1.5 text-[#e0f2fe] [&>svg]:size-[calc(var(--u)*18)] [&>svg]:text-accent">
                {focused && <ChevronLeft aria-hidden="true" onClick={(e) => (e.stopPropagation(), step(-1))} />}
                {value}
                {focused && <ChevronRight aria-hidden="true" onClick={(e) => (e.stopPropagation(), step(1))} />}
              </span>
            ) : (
              <span className="tv-settings-value inline-flex flex-none items-center gap-1.5 text-[#e0f2fe] [&>svg]:size-[calc(var(--u)*18)] [&>svg]:text-accent">
                {value}
                <ChevronRight aria-hidden="true" />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Which console tab a game goes in: the catalog's (Automatic), or one the player picks. The pick is the first of the
 * app's own consoles, as its page in the launcher shows them; No console files it under Apps & Tools or Other.
 */
export function ConsolePicker({ app, onClose }: { app: TvApp; onClose: () => void }) {
  const { consoles } = useTv();
  const { setConsoles } = useLauncher();
  const own = app.ownConsoles;
  const automatic = consoles.get(resolveConsole({ ...app, ownConsoles: undefined })).name;
  const rows: Row[] = useMemo(() => {
    const ids = [...consoles.ids()].map((id) => consoles.get(id)).sort(consoles.compare);
    const chosen = own ?? app.consoles;
    const pick = (consoles: string[] | undefined) => () => {
      setConsoles(app.id, consoles);
      onClose();
    };
    return [
      { kind: "action", label: t({ message: `Automatic (${automatic})`, comment: "A game's console in TV mode: the catalog's, named in brackets" }), value: own ? "" : "✓", run: pick(undefined) },
      ...ids.map((c): Row => ({ kind: "action", label: c.name, value: own?.[0] === c.id ? "✓" : "", run: pick([c.id, ...chosen.filter((id) => id !== c.id)]) })),
      { kind: "action", label: t({ message: "No console", comment: "A game's console in TV mode: none, so it's under Apps & Tools or Other" }), value: own && !own.length ? "✓" : "", run: pick([]) },
    ];
  }, [consoles, setConsoles, app.id, app.consoles, own, automatic, onClose]);
  const list = useRows(rows, onClose, LAYER.dialog);
  const name = app.title;
  const heading = t`Console for ${name}`;
  return (
    <div
      className={TV_DIALOG_BACKDROP}
      role="dialog"
      aria-label={heading}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className={`${TV_DIALOG} tv-picker`}>
        <div className={TV_DIALOG_BODY}>
          <h2 className={TV_DIALOG_TITLE}>{heading}</h2>
          <p className={TV_DIALOG_LEAD}>
            <Trans>Which tab it's in. Automatic follows the catalog.</Trans>
          </p>
          <RowList rows={rows} {...list} className="max-h-[calc(var(--u)*380)]" />
        </div>
      </section>
    </div>
  );
}

/** Games filed under Other: pick each one's console. */
function Unassigned({ onClose }: { onClose: () => void }) {
  const { bridge, consoles } = useTv();
  const [picking, setPicking] = useState<TvApp | null>(null);
  const games = bridge.apps.filter((a) => resolveConsole(a) === OTHER);
  const other = consoles.get(OTHER).name;
  const rows: Row[] = games.map((app) => ({ kind: "action", label: app.title, value: other, run: () => setPicking(app) }));
  const shown: Row[] = rows.length ? rows : [{ kind: "action", label: t`Nothing here: every game has a console`, run: onClose }];
  const list = useRows(shown, onClose, LAYER.overlay, !picking);
  const title = t`Unassigned games`;
  return (
    <>
      <section
        className="tv-overlay tv-settings fixed inset-0 z-10 flex flex-col bg-[linear-gradient(90deg,#070a10f8_0%,#070a10ee_55%,#070a10cc_100%)] px-[clamp(24px,8vw,calc(var(--u)*120))] pt-[max(24px,calc(var(--u)*40))] pb-[max(56px,calc(var(--u)*70))] backdrop-blur-[min(calc(var(--u)*10),20px)] animate-[tv-fade_180ms_ease]"
        role="dialog"
        aria-label={title}
      >
        <h2 className="m-0 mb-1.5 text-[calc(var(--u)*28)] font-extrabold">{title}</h2>
        <p className="tv-settings-note m-0 mb-2.5 max-w-[calc(var(--u)*640)] text-sm text-muted">
          <Trans>Games the catalog doesn't place on a console are under Other. Pick their console here.</Trans>
        </p>
        <RowList rows={shown} {...list} />
      </section>
      {picking && <ConsolePicker app={picking} onClose={() => setPicking(null)} />}
    </>
  );
}

type TvSettingsTab = "tv" | SettingsSection;

export function Settings({
  onClose,
  onOpenEntry,
}: {
  onClose: () => void;
  onOpenEntry?: (entry: Entry) => void;
}) {
  const { settings: s, setSettings, exit, bridge, pointer } = useTv();
  const launcher = useLauncher();
  const labels = usePadLabels();
  const [section, setSection] = useState<TvSettingsTab>("tv");
  const [focusArea, setFocusArea] = useState<"body" | "tabs">("body");
  const [screen, setScreen] = useState<"main" | "unassigned">("main");
  const [monitors, setMonitors] = useState<string[]>([]);
  const [navFlag, setNavFlag] = useState(() => document.documentElement.hasAttribute("data-navigating"));
  const rootRef = useRef<HTMLElement>(null);
  const tabBarRef = useRef<HTMLDivElement>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const pendingFocusRef = useRef<"tab" | "body" | null>(null);

  useEffect(() => {
    void tvNative.monitors().then((m) => setMonitors(Array.isArray(m) ? m : []), () => {});
    // Prefetch desktop SectionBody while on TV Mode tab so switching to General/UI/Apps is instant with zero Suspense lag.
    void import("../../settings-page").catch(() => {});
  }, []);

  // Mirror html[data-navigating] AND TV's non-pointer state so focus rings are immediately visible when entering
  // any Launcher Settings tab via controller or keyboard.
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setNavFlag(root.hasAttribute("data-navigating"));
    sync();
    const watch = new MutationObserver(sync);
    watch.observe(root, { attributes: true, attributeFilter: ["data-navigating"] });
    return () => watch.disconnect();
  }, []);
  const ringOn = navFlag || !pointer;

  const isLauncherSection = section !== "tv" && screen === "main";

  // Highlight the entire enclosing setting row inside `.tv-settings-launcher-host` whenever any control inside it
  // receives DOM focus (matches TV Mode tab's whole-row highlight without CSS :has(:focus)).
  useEffect(() => {
    if (!isLauncherSection) return;
    const host = paneRef.current;
    if (!host) return;
    let marked: HTMLElement | null = null;
    const ROW_SEL = ".toggle, .ql-field, .view-choice, .setting-row, .steam-row-line, tr";
    const clear = () => {
      marked?.removeAttribute("data-tv-row-focused");
      marked = null;
    };
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      const row = target?.closest<HTMLElement>(ROW_SEL) ?? null;
      if (row === marked) return;
      clear();
      if (row && host.contains(row)) {
        row.setAttribute("data-tv-row-focused", "true");
        marked = row;
      }
    };
    const onFocusOut = (e: FocusEvent) => {
      const next = e.relatedTarget instanceof Element ? e.relatedTarget : null;
      if (!next || !host.contains(next)) clear();
    };
    host.addEventListener("focusin", onFocusIn);
    host.addEventListener("focusout", onFocusOut);
    return () => {
      clear();
      host.removeEventListener("focusin", onFocusIn);
      host.removeEventListener("focusout", onFocusOut);
    };
  }, [isLauncherSection, section]);

  // Yield TV Mode's router to spatial.ts whenever a reusable Launcher Settings section is active so D-pad,
  // analog stick, keyboard arrows, dropdowns, and live controller/keyboard rebinding (`captureNext`) work natively.
  useLayoutEffect(() => {
    setTvSpatialOverlay(isLauncherSection);
    return () => setTvSpatialOverlay(false);
  }, [isLauncherSection]);

  // Place DOM focus synchronously before spatial.ts resumes so an immediate D-pad / arrow press after switching
  // from TV Mode to General (or between sections) starts on the active tab pill rather than document.body.
  useLayoutEffect(() => {
    if (!isLauncherSection) return;
    const target = pendingFocusRef.current ?? "tab";
    pendingFocusRef.current = null;
    if (target === "tab") {
      const btn = tabBarRef.current?.querySelector<HTMLButtonElement>(`[data-settings-tab="${section}"]`);
      if (btn) {
        btn.focus({ preventScroll: true });
        btn.scrollIntoView({ block: "nearest", inline: "nearest" });
        return;
      }
    }
    const first = paneRef.current?.querySelector<HTMLElement>(
      ':is(button, input, select, textarea, a[href]):not(:disabled)',
    );
    if (first) first.focus({ preventScroll: true });
    else tabBarRef.current?.querySelector<HTMLButtonElement>(`[data-settings-tab="${section}"]`)?.focus({ preventScroll: true });
  }, [isLauncherSection, section]);

  // While spatial.ts drives a Launcher Settings section, Escape (including controller B synthesized by spatial.ts),
  // F10, and Start close Settings — unless a binding capture, select dropdown, or nested modal dialog is on top.
  useEffect(() => {
    if (!isLauncherSection) return;
    const isTopDialog = () => {
      const dialogs = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].filter(
        (el) => el.isConnected && el.getClientRects().length > 0 && !el.closest("[hidden], [inert]"),
      );
      return dialogs[dialogs.length - 1] === rootRef.current;
    };
    const canClose = () => !isCapturing() && !pickerPanel() && isTopDialog();
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "Escape" || e.key === "F10") && canClose()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    const pad = listen<{ key: string; down: boolean }>("pad", ({ payload }) => {
      if (payload.down && payload.key === "Start" && canClose()) onClose();
    });
    return () => {
      window.removeEventListener("keydown", onKey);
      void pad.then((stop) => stop());
    };
  }, [isLauncherSection, onClose]);

  const set = <K extends keyof TvSettings>(key: K) => (value: unknown) => setSettings({ [key]: value } as Partial<TvSettings>);
  const unassigned = bridge.apps.filter((a) => resolveConsole(a) === OTHER).length;

  const onOffOptions = onOff();
  const aToZ = t({ message: "A–Z", comment: "TV mode's order of tabs or games: by name" });
  const android = bridge.config.os === "android";

  const sections: { id: TvSettingsTab; label: string }[] = useMemo(
    () => [
      { id: "tv", label: t`TV Mode` },
      ...SETTINGS_SECTION_LIST.map(([id, desc]) => ({ id, label: i18n._(desc) })),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [i18n.locale],
  );

  const selectSection = (next: TvSettingsTab, focus: "tab" | "body" = "tab") => {
    if (next === section) return;
    if (next === "tv") {
      setFocusArea(focus === "tab" ? "tabs" : "body");
      setSection("tv");
    } else {
      pendingFocusRef.current = focus;
      setFocusArea("body");
      setSection(next);
    }
  };

  // A press that moves the controls elsewhere (list to tabs, or TV mode's router to spatial.ts) draws at once: the next
  // press can come before React's own render, and went to what had them before (Up then Right changed the first setting).
  const moveFocusArea = (area: "body" | "tabs") => flushSync(() => setFocusArea(area));

  const stepSection = (by: -1 | 1, focus: "tab" | "body" = "tab") => {
    const idx = sections.findIndex((sec) => sec.id === section);
    const nextIdx = Math.max(0, Math.min(sections.length - 1, Math.max(0, idx) + by));
    if (nextIdx !== idx) flushSync(() => selectSection(sections[nextIdx].id, focus));
  };

  const playGroup: RowGroup = {
    id: "play-discover",
    title: t`Play & Discover`,
    summary: t`Updates before playing, getting new games, and controller prompts`,
    icon: <Compass aria-hidden="true" />,
  };
  const libraryGroup: RowGroup = {
    id: "library",
    title: t`Library & browsing`,
    summary: t`Tabs, console ordering, game sorting, and unassigned apps`,
    icon: <LayoutGrid aria-hidden="true" />,
  };
  const displayGroup: RowGroup = {
    id: "display",
    title: t`Style & display`,
    summary: t`TV layout style, interface scale, monitor, motion, and UI sounds`,
    icon: <Monitor aria-hidden="true" />,
  };
  const sessionGroup: RowGroup = {
    id: "session",
    title: t`Controller & session`,
    summary: t`Controller shortcuts while playing and switching modes`,
    icon: <Gamepad2 aria-hidden="true" />,
  };

  const closeComboRow: Row = {
    // The launcher's setting (Settings → Navigation → Controller): off, or the buttons that close a game.
    kind: "choice",
    group: sessionGroup,
    label: t`Close a game from the controller`,
    detail: t`Hold these buttons together for a second while a game runs, for games with no way to quit`,
    options: [
      onOffOptions[1],
      ...CLOSE_COMBOS.map((buttons) => ({ value: buttons.join("+"), label: buttons.map((b) => padLabel("pad", b, labels)).join(" + ") })),
    ],
    value: launcher.settings.closeComboOff ? false : (launcher.settings.closeCombo ?? CLOSE_COMBOS[0]).join("+"),
    set: (value: unknown) =>
      launcher.setSettings((settings) =>
        value === false
          ? { ...settings, closeComboOff: true }
          : { ...settings, closeComboOff: false, closeCombo: value === CLOSE_COMBOS[0].join("+") ? undefined : String(value).split("+") },
      ),
  };

  const selectPointerRow: Row = {
    kind: "choice",
    group: sessionGroup,
    toggle: true,
    label: t`Mouse pointer with Select`,
    detail: t`While a game runs, hold Select: right stick moves the pointer, RT clicks, LT right-clicks, left stick scrolls`,
    options: onOffOptions,
    value: Boolean(launcher.settings.selectPointer),
    set: (value: unknown) => launcher.setSettings((settings) => ({ ...settings, selectPointer: value ? true : undefined })),
  };

  const tvRows: Row[] = [
    ...(android ? [{ kind: "action" as const, group: playGroup, label: t`Exit TV mode`, detail: t`Back to standard view`, run: exit }] : []),
    {
      kind: "choice",
      group: playGroup,
      label: t`Updates when playing`,
      detail: t`When a game has an update: ask, play the installed version, or update first`,
      options: [
        { value: "ask", label: t({ message: "Ask", comment: "TV mode setting, Updates when playing: ask whether to update a game before it starts" }) },
        { value: "off", label: t({ message: "Don't update", comment: "TV mode setting, Updates when playing: play the version installed" }) },
        { value: "auto", label: t({ message: "Update first", comment: "TV mode setting, Updates when playing: update a game, then start it" }) },
      ],
      value: s.updateBehavior,
      set: set("updateBehavior"),
    },
    {
      kind: "choice",
      group: playGroup,
      label: t`After getting a game`,
      detail: t`Stay in Discover to get more, or go to the game in your library`,
      options: [
        { value: "stay", label: t({ message: "Stay in Discover", comment: "TV mode setting, After getting a game" }) },
        { value: "library", label: t({ message: "Go to it", comment: "TV mode setting, After getting a game: go to the game in the library" }) },
      ],
      value: s.afterGet,
      set: set("afterGet"),
    },
    {
      kind: "choice",
      group: playGroup,
      toggle: true,
      label: t`Offer TV mode when a controller connects`,
      detail: t`Outside TV mode, a note offers it when you turn a controller on`,
      options: onOffOptions,
      value: s.offerOnController,
      set: set("offerOnController"),
    },
    {
      kind: "choice",
      group: libraryGroup,
      toggle: true,
      label: t({ message: "Home tab", comment: "TV mode setting: whether the Home tab shows" }),
      detail: t`Show the Home tab with recently played games and pinned shelves`,
      options: onOffOptions,
      value: s.showHomeTab,
      set: set("showHomeTab"),
    },
    {
      kind: "choice",
      group: libraryGroup,
      label: t`Console tab order`,
      detail: t`How console tabs are ordered along the top bar`,
      options: [
        { value: "manufacturerThenYear", label: t({ message: "Maker, then year", comment: "TV mode's order of console tabs: by maker, then by when each came out" }) },
        { value: "gameCount", label: t({ message: "Most games first", comment: "TV mode's order of console tabs" }) },
        { value: "alphabetical", label: aToZ },
      ],
      value: s.consoleTabOrder,
      set: set("consoleTabOrder"),
    },
    {
      kind: "choice",
      group: libraryGroup,
      label: t({ message: "Sort", comment: "Label of the library's sort order" }),
      detail: t`The order of the games on All and each console's tab; X there changes it too`,
      options: TV_SORTS.map((sort) => ({ value: sort, label: sortName(sort) })),
      value: s.sort,
      set: set("sort"),
    },
    {
      kind: "choice",
      group: libraryGroup,
      toggle: true,
      label: t({ message: "Installed only", comment: "TV mode library filter: hide uninstalled library games from All and console tabs" }),
      detail: t`Only show installed games on All and console tabs; X there changes it too`,
      options: onOffOptions,
      value: s.installedOnly,
      set: set("installedOnly"),
    },
    {
      kind: "action",
      group: libraryGroup,
      label: t`Unassigned games`,
      detail: t`Give games under Other their console`,
      value: String(unassigned),
      run: () => setScreen("unassigned"),
    },
    ...(!android
      ? [
          {
            kind: "choice" as const,
            group: displayGroup,
            label: t({ message: "TV mode style", comment: "TV mode setting: couch-scaled Desktop TV or opt-in fullscreen console-style Big TV (Beta)" }),
            detail: t`Desktop TV is the classic couch-scaled desktop layout; Big TV (Beta) is the opt-in fullscreen console interface`,
            options: [
              { value: "desktop", label: t({ message: "Desktop TV", comment: "TV mode style setting: couch-scaled full-screen desktop layout (classic 4.3 TV style)" }) },
              { value: "big", label: t({ message: "Big TV (Beta)", comment: "TV mode style setting: opt-in fullscreen console-style interface" }) },
            ],
            value: s.style,
            set: set("style"),
          },
        ]
      : []),
    {
      kind: "choice",
      group: displayGroup,
      label: t({ message: "Size", comment: "TV mode setting: the launcher's interface size" }),
      detail: t`Everything bigger or smaller, on top of fitting the screen: the launcher's interface size`,
      options: scales(),
      value: nearestInterfaceSize(launcher.settings.scale ?? 1),
      set: (value) => launcher.setSettings((settings) => ({ ...settings, scale: value as number })),
    },
    ...(!android
      ? [
          {
            kind: "choice" as const,
            group: displayGroup,
            label: t({ message: "Screen", comment: "TV mode setting: the monitor it fills" }),
            detail: t`Which monitor TV mode fills`,
            options: [
              { value: null, label: t({ message: "Where Quiver is", comment: "TV mode setting, Screen: the monitor Quiver's window is on" }) },
              ...monitors.map((m) => ({ value: m, label: m.replace(/^\\\\\.\\/, "") })),
            ],
            value: s.monitor,
            set: (value: unknown) => {
              set("monitor")(value);
              void tvNative.useMonitor((value as string | null) ?? null).catch(() => {});
            },
          },
        ]
      : []),
    {
      kind: "choice",
      group: displayGroup,
      toggle: true,
      label: t`Reduce motion`,
      detail: t`No zooming, sliding or sweeping`,
      options: onOffOptions,
      value: s.reduceMotion,
      set: set("reduceMotion"),
    },
    {
      kind: "choice",
      group: displayGroup,
      toggle: true,
      label: t({ message: "Sounds", comment: "TV mode setting: sounds as the controller moves and chooses" }),
      detail: t`A soft click as you move, choose and go back`,
      options: onOffOptions,
      value: s.sounds,
      set: set("sounds"),
    },
    ...(!android ? [closeComboRow] : []),
    ...(bridge.config.os === "linux" ? [selectPointerRow] : []),
    ...(!android ? [{ kind: "action" as const, group: sessionGroup, label: t`Switch to desktop mode`, detail: t`Signing in and accounts are there too`, run: exit }] : []),
    // Steam's Game Mode has no window buttons: the way out of Quiver, back to Steam.
    ...(launcher.config.gameMode
      ? [{ kind: "action" as const, group: sessionGroup, label: t`Close Quiver`, detail: t`Back to Steam`, run: () => void native.closeWindow() }]
      : []),
  ];

  // Native TV Mode row list handler (active when on TV Mode tab and focus is in the list).
  const tvList = useRows(
    tvRows,
    onClose,
    LAYER.overlay,
    screen === "main" && section === "tv" && focusArea === "body",
    undefined,
    (by) => stepSection(by, "body"),
    () => moveFocusArea("tabs"),
  );

  // Tab bar handler when on TV Mode tab and focus moved Up onto the section tabs.
  useInputHandler(
    {
      onAction(action) {
        if (action === "right" || action === "tabNext") stepSection(1, "tab");
        else if (action === "tabPrev") stepSection(-1, "tab");
        else if (action === "down" || action === "accept") moveFocusArea("body");
        else if (action === "back" || action === "menu") onClose();
      },
      hints: () => [
        { action: "right", label: t`Section` },
        { action: "accept", label: t({ message: "Open", comment: "Controller hint in TV mode's settings: opens or does the focused item" }) },
        { action: "back", label: t({ message: "Back", comment: "Controller hint: what Back does, closing or going back" }) },
      ],
    },
    LAYER.overlay,
    screen === "main" && section === "tv" && focusArea === "tabs",
  );

  const title = t`Settings`;

  return (
    <>
      <section
        ref={rootRef}
        className={`tv-overlay tv-settings${ringOn ? " tv-settings-ring" : ""} fixed inset-0 z-10 flex flex-col bg-[linear-gradient(90deg,#070a10fb_0%,#070a10f5_60%,#070a10eb_100%)] px-[clamp(24px,6vw,calc(var(--u)*100))] pt-[max(24px,calc(var(--u)*36))] pb-[max(56px,calc(var(--u)*68))] backdrop-blur-[min(calc(var(--u)*10),20px)] animate-[tv-fade_180ms_ease]`}
        role="dialog"
        aria-label={title}
      >
        <div className="mb-3 flex max-w-[calc(var(--u)*920)] flex-wrap items-center justify-between gap-3">
          <h2 className="m-0 text-[calc(var(--u)*28)] font-extrabold">{title}</h2>
          {android && (
            <button
              type="button"
              className="inline-flex h-[32px] w-[32px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/14 bg-white/8 text-[#f1f5f9] active:bg-white/20"
              aria-label={t`Close`}
              onClick={onClose}
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>
        {/* Section tabs: reachable via D-pad / analog / keyboard Up+Left/Right, LB/RB, or click. */}
        <div
          ref={tabBarRef}
          className="tv-settings-tabs mb-4 flex max-w-[calc(var(--u)*920)] flex-none items-center gap-2 overflow-x-auto px-1 py-1.5 [scrollbar-width:none]"
          role="tablist"
          aria-label={t`Settings sections`}
        >
          <Glyph action="tabPrev" size={20} />
          {sections.map((sec) => {
            const active = sec.id === section;
            const tvTabFocused = section === "tv" && focusArea === "tabs" && active;
            return (
              <button
                key={sec.id}
                type="button"
                role="tab"
                data-settings-tab={sec.id}
                aria-selected={active}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 font-[inherit] text-[calc(var(--u)*13.5)] font-bold transition-all [.tv-root.tv-pointer_&]:cursor-pointer ${
                  active
                    ? "border-transparent bg-white text-[#0b1018] shadow-[0_0_calc(var(--u)*14)_var(--tv-glow)]"
                    : "border-white/12 bg-white/6 text-text-2 hover:bg-white/12 hover:text-white"
                }${
                  tvTabFocused
                    ? " scale-105 ring-2 ring-accent ring-offset-2 ring-offset-[#070a10]"
                    : " focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [.tv-settings-ring_&:focus]:outline-2 [.tv-settings-ring_&:focus]:outline-offset-2 [.tv-settings-ring_&:focus]:outline-accent"
                }`}
                onFocus={() => {
                  // Moving Left/Right along the tab strip with D-pad/analog/arrows immediately switches section.
                  if (isLauncherSection && sec.id !== section) {
                    if (sec.id === "tv") {
                      setFocusArea("tabs");
                      setSection("tv");
                    } else {
                      pendingFocusRef.current = "tab";
                      setSection(sec.id);
                    }
                  }
                }}
                onClick={() => selectSection(sec.id, "tab")}
              >
                {sec.label}
              </button>
            );
          })}
          <Glyph action="tabNext" size={20} />
        </div>

        {section === "tv" ? (
          <RowList
            rows={tvRows}
            {...tvList}
            showFocus={focusArea === "body"}
            setIndex={(i) => {
              setFocusArea("body");
              tvList.setIndex(i);
            }}
          />
        ) : (
          <div
            ref={paneRef}
            className="tv-settings-launcher-host min-h-0 w-full max-w-[calc(var(--u)*920)] flex-1 overflow-y-auto scroll-py-[calc(var(--u)*64)] pr-2 pb-10 [scrollbar-color:rgba(255,255,255,0.22)_transparent] [&_:focus-visible]:rounded-lg [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:outline-accent [.tv-settings-ring_&_:focus]:rounded-lg [.tv-settings-ring_&_:focus]:outline-2 [.tv-settings-ring_&_:focus]:outline-offset-2 [.tv-settings-ring_&_:focus]:outline-accent"
            data-theme="dark"
            style={TV_LAYER_TOKENS as CSSProperties}
          >
            <div className="settings-pane mx-0 grid w-full min-w-0 content-start gap-4 p-0 text-[#f1f5f9] [&_select]:min-h-[36px] [&_select]:min-w-0 [&_select]:max-w-full [&_select]:rounded-lg [&_select]:border-white/14 [&_select]:bg-[#0b1018cc] [&_select]:px-3 [&_select]:text-[calc(var(--u)*13.5)] [&_select]:font-semibold [&_select]:text-[#e0f2fe] [&_.settings-section]:m-0! [&_.settings-section]:gap-2.5! [&_.settings-section]:rounded-2xl! [&_.settings-section]:border! [&_.settings-section]:border-white/10! [&_.settings-section]:bg-[#101724cc]! [&_.settings-section]:p-5! [&_.settings-section>h3]:text-[calc(var(--u)*18)]! [&_.settings-section>h3]:font-bold! [&_.settings-section>h3]:text-strong! [&_.settings-section>h3>svg]:text-accent! [&_.settings-section>*:not(h3)]:ml-0! [&_.settings-section>*:not(h3)]:mr-0! [&_.settings-group-title]:mt-2! [&_.settings-group-title]:mb-0.5! [&_.settings-group-title]:px-0.5! [&_.settings-group-title]:text-[calc(var(--u)*12.5)]! [&_.settings-group-title]:tracking-[0.04em]! [&_.settings-group-title]:uppercase! [&_.toggle]:m-0! [&_.toggle]:min-h-[calc(var(--u)*56)]! [&_.toggle]:rounded-xl! [&_.toggle]:border! [&_.toggle]:border-white/8! [&_.toggle]:bg-white/[0.035]! [&_.toggle]:px-4! [&_.toggle]:py-3! [&_.toggle]:text-[#f1f5f9]! [&_.ql-field]:m-0! [&_.ql-field]:min-h-[calc(var(--u)*56)]! [&_.ql-field]:rounded-xl! [&_.ql-field]:border! [&_.ql-field]:border-white/8! [&_.ql-field]:bg-white/[0.035]! [&_.ql-field]:px-4! [&_.ql-field]:py-3! [&_.ql-field]:text-[#f1f5f9]! [&_.home-choice]:m-0! [&_.home-choice]:p-0! [&_.home-choice]:gap-2! [&_.view-choice]:m-0! [&_.view-choice]:min-h-[calc(var(--u)*56)]! [&_.view-choice]:rounded-xl! [&_.view-choice]:border! [&_.view-choice]:border-white/8! [&_.view-choice]:bg-white/[0.035]! [&_.view-choice]:px-4! [&_.view-choice]:py-3! [&_.view-choice]:text-[#f1f5f9]! [&_.setting-row]:m-0! [&_.setting-row]:min-h-[calc(var(--u)*56)]! [&_.setting-row]:rounded-xl! [&_.setting-row]:border! [&_.setting-row]:border-white/8! [&_.setting-row]:bg-white/[0.035]! [&_.setting-row]:px-4! [&_.setting-row]:py-3! [&_.setting-row]:text-[#f1f5f9]! [&_.steam-row-line]:m-0! [&_.steam-row-line]:min-h-[calc(var(--u)*56)]! [&_.steam-row-line]:rounded-xl! [&_.steam-row-line]:border! [&_.steam-row-line]:border-white/8! [&_.steam-row-line]:bg-white/[0.035]! [&_.steam-row-line]:px-4! [&_.steam-row-line]:py-3! [&_.steam-row-line]:text-[#f1f5f9]! [&_.option-name]:text-[calc(var(--u)*15)]! [&_.option-name]:font-semibold! [&_.option-name]:text-inherit! [&_.option-description]:text-[calc(var(--u)*12.5)]! [&_.option-description]:text-muted! [&_.ql-field-label]:text-[calc(var(--u)*15)]! [&_.ql-field-label]:font-semibold! [&_.view-label]:text-[calc(var(--u)*15)]! [&_.view-label]:font-semibold! [&_input[type='checkbox'].appearance-none]:h-6! [&_input[type='checkbox'].appearance-none]:w-11! [&_input[type='checkbox'].appearance-none]:bg-white/18! [&_input[type='checkbox'].appearance-none]:checked:bg-accent! [&_input[type='checkbox'].appearance-none]:bg-[image:radial-gradient(circle_closest-side,#fff_82%,transparent_86%)]! [&_input[type='checkbox'].appearance-none]:bg-size-[calc(var(--u)*24)_calc(var(--u)*24)]! [.tv-settings-ring_&_[data-tv-row-focused='true']]:border-white/85! [.tv-settings-ring_&_[data-tv-row-focused='true']]:bg-white/12! [.tv-settings-ring_&_[data-tv-row-focused='true']]:text-white! [.tv-settings-ring_&_[data-tv-row-focused='true']]:shadow-[inset_calc(var(--u)*4)_0_0_var(--accent),0_0_calc(var(--u)*20)_var(--tv-glow)]!">
              <Suspense
                fallback={
                  <div className="flex items-center gap-2.5 py-8 text-[15px] text-muted">
                    <Loader2 className="size-5 animate-spin text-accent" aria-hidden="true" />
                    <Trans>Loading settings…</Trans>
                  </div>
                }
              >
                <LazySectionBody
                  key={section}
                  section={section}
                  inBigTv
                  onRunSetup={() => {
                    onClose();
                    exit();
                  }}
                  onOpen={(entry) => {
                    if (onOpenEntry) onOpenEntry(entry);
                    else onClose();
                  }}
                />
              </Suspense>
            </div>
          </div>
        )}
      </section>
      {isLauncherSection && <TvDialogHintBar />}
      {screen === "unassigned" && <Unassigned onClose={() => setScreen("main")} />}
    </>
  );
}
