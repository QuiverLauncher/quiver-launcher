/**
 * Fullscreen controller-first file & folder browser for TV mode (`picker.rs`).
 * Renders above `.tv-root` and `.tv-picker-layer` at TV `--u` scale, with a left Places rail (Quick access,
 * Drives with free space, Quiver Library), a spacious right directory list, and a bottom controller hint bar.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  ArrowUp,
  ChevronRight,
  Download,
  File,
  FileText,
  Filter,
  Folder,
  FolderCheck,
  FolderOpen,
  HardDrive,
  Home,
  Library,
  Monitor,
  RefreshCw,
} from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { native, type BrowseEntry, type BrowsePlace, type Listing, type PickAsk } from "../../native";
import { useLauncher } from "../../store";
import { DEFAULT_KEYS, DEFAULT_PAD, withDefaults } from "../../spatial";
import { usePadLabels, usePads } from "../../pad-hints";
import { sizeLabel } from "../../downloads";
import { useWindowSize } from "../useWindowHeight";
import type { InputFamily } from "../context";
import { keyAction, padAction, type InputAction } from "../input/actions";
import { RepeatFilter } from "../input/repeat";
import { playFor } from "../sound";
import { setTvPadLast, useTvPadLast, useTvSettings } from "../mode";
import { GlyphIcon } from "./Glyph";

const familyOf = (kind: string | undefined): InputFamily =>
  kind === "playstation" || kind === "nintendo" || kind === "steam" ? kind : "xbox";

const normPath = (p: string) => p.replace(/[\\/]+$/, "").toLowerCase();

type Pane = "places" | "entries";
type ListRow =
  | { kind: "use" }
  | { kind: "up"; path: string }
  | { kind: "refresh" }
  | { kind: "filter" }
  | { kind: "entry"; entry: BrowseEntry };

type PlaceGroup = { id: "quick" | "drive" | "library"; label: string; items: { place: BrowsePlace; flatIndex: number }[] };

function placeIcon(place: BrowsePlace) {
  if (place.kind === "drive") return <HardDrive className="size-[calc(var(--u)*18)] shrink-0" aria-hidden="true" />;
  if (place.kind === "library") return <Library className="size-[calc(var(--u)*18)] shrink-0" aria-hidden="true" />;
  const low = place.name.toLowerCase();
  if (low === "desktop") return <Monitor className="size-[calc(var(--u)*18)] shrink-0" aria-hidden="true" />;
  if (low === "documents") return <FileText className="size-[calc(var(--u)*18)] shrink-0" aria-hidden="true" />;
  if (low === "downloads") return <Download className="size-[calc(var(--u)*18)] shrink-0" aria-hidden="true" />;
  if (low === "home") return <Home className="size-[calc(var(--u)*18)] shrink-0" aria-hidden="true" />;
  return <Folder className="size-[calc(var(--u)*18)] shrink-0" aria-hidden="true" />;
}

const PAGE_STEP = 8;

export function TvFileBrowser({ ask, onDone }: { ask: PickAsk; onDone: (path: string | null) => void }) {
  const { settings: launcherSettings } = useLauncher();
  const { settings: tvSettings } = useTvSettings();
  const pads = usePads();
  const labels = usePadLabels();
  const { width, height } = useWindowSize();
  const scale = Math.max(0.55, Math.min(height / 720, width / 960) * (launcherSettings.scale ?? 1));

  const padLast = useTvPadLast();
  const family: InputFamily = padLast || pads.length > 0 ? familyOf(labels?.kind) : "keyboard";
  const bindings = useMemo(
    () => ({
      keys: withDefaults(launcherSettings.keys, DEFAULT_KEYS),
      pad: withDefaults(launcherSettings.pad, DEFAULT_PAD),
    }),
    [launcherSettings.keys, launcherSettings.pad],
  );
  const boundRef = useRef(bindings);
  boundRef.current = bindings;
  const soundsRef = useRef(tvSettings.sounds);
  soundsRef.current = tvSettings.sounds;

  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const [showAllFiles, setShowAllFiles] = useState(false);
  const [pane, setPane] = useState<Pane>("entries");
  const [placeIndex, setPlaceIndex] = useState(0);
  const [rowIndex, setRowIndex] = useState(0);

  const placesRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const reqId = useRef(0);

  const go = useCallback((path: string | null, focusAfter?: Pane) => {
    const turn = ++reqId.current;
    setLoading(true);
    native.browse(path).then(
      (next) => {
        if (turn !== reqId.current) return;
        setListing(next);
        setProblem(null);
        setLoading(false);
        setRowIndex(0);
        if (focusAfter) setPane(focusAfter);
        const match = next.places.findIndex((p) => normPath(p.path) === normPath(next.path));
        if (match >= 0) setPlaceIndex(match);
      },
      (e) => {
        if (turn !== reqId.current) return;
        setLoading(false);
        setProblem(String(e));
      },
    );
  }, []);

  useEffect(() => {
    go(ask.dir ?? null, "entries");
  }, [ask.dir, go]);

  const places = useMemo(() => listing?.places ?? [], [listing?.places]);
  const placeGroups = useMemo<PlaceGroup[]>(() => {
    const groups: PlaceGroup[] = [
      { id: "quick", label: t`Quick access`, items: [] },
      { id: "drive", label: t`Drives`, items: [] },
      { id: "library", label: t`Game library`, items: [] },
    ];
    places.forEach((place, flatIndex) => {
      const kind = place.kind === "drive" || place.kind === "library" ? place.kind : "quick";
      groups.find((g) => g.id === kind)!.items.push({ place, flatIndex });
    });
    return groups.filter((g) => g.items.length > 0);
  }, [places]);

  const hasFilter = !ask.folder && ask.extensions.length > 0;
  const shownEntries = useMemo(() => {
    const all = listing?.entries ?? [];
    if (ask.folder) return all.filter((e) => e.folder);
    if (!hasFilter || showAllFiles) return all;
    const allowed = new Set(ask.extensions.map((ext) => ext.toLowerCase()));
    return all.filter((e) => e.folder || allowed.has(e.name.split(".").pop()?.toLowerCase() ?? ""));
  }, [listing?.entries, ask.folder, ask.extensions, hasFilter, showAllFiles]);

  const rows = useMemo<ListRow[]>(() => {
    if (!listing) return [];
    const out: ListRow[] = [];
    if (ask.folder) out.push({ kind: "use" });
    if (listing.parent) out.push({ kind: "up", path: listing.parent });
    out.push({ kind: "refresh" });
    if (hasFilter) out.push({ kind: "filter" });
    for (const entry of shownEntries) out.push({ kind: "entry", entry });
    return out;
  }, [listing, ask.folder, hasFilter, shownEntries]);

  const clampedPlace = places.length ? Math.min(placeIndex, places.length - 1) : 0;
  const clampedRow = rows.length ? Math.min(rowIndex, rows.length - 1) : 0;

  const sep = listing?.path.includes("\\") ? "\\" : "/";
  const joinPath = useCallback(
    (name: string) => {
      if (!listing) return name;
      return listing.path.endsWith(sep) ? listing.path + name : listing.path + sep + name;
    },
    [listing, sep],
  );

  // Scroll the focused item smoothly into view whenever focus moves.
  useEffect(() => {
    const container = pane === "places" ? placesRef.current : listRef.current;
    container?.querySelector<HTMLElement>("[data-focused='true']")?.scrollIntoView({ block: "nearest" });
  }, [pane, clampedPlace, clampedRow, listing?.path]);

  const activateRow = useCallback(
    (row: ListRow | undefined) => {
      if (!row || !listing) return;
      if (row.kind === "use") onDone(listing.path);
      else if (row.kind === "up") go(row.path, "entries");
      else if (row.kind === "refresh") go(listing.path);
      else if (row.kind === "filter") setShowAllFiles((v) => !v);
      else if (row.entry.folder) go(joinPath(row.entry.name), "entries");
      else onDone(joinPath(row.entry.name));
    },
    [listing, onDone, go, joinPath],
  );

  const activatePlace = useCallback(
    (place: BrowsePlace | undefined) => {
      if (!place) return;
      go(place.path, "entries");
    },
    [go],
  );

  // Keep latest handlers in a ref for the controller/keyboard listeners.
  const stateRef = useRef({
    pane,
    places,
    rows,
    clampedPlace,
    clampedRow,
    listing,
    hasFilter,
    ask,
    go,
    onDone,
    activateRow,
    activatePlace,
  });
  stateRef.current = {
    pane,
    places,
    rows,
    clampedPlace,
    clampedRow,
    listing,
    hasFilter,
    ask,
    go,
    onDone,
    activateRow,
    activatePlace,
  };

  const handleAction = useCallback((action: InputAction, repeat: boolean) => {
    const s = stateRef.current;
    if (soundsRef.current) playFor(action, repeat);
    if (action === "up") {
      if (s.pane === "places") {
        const next = Math.max(0, s.clampedPlace - 1);
        s.clampedPlace = next;
        setPlaceIndex(next);
      } else {
        const next = Math.max(0, s.clampedRow - 1);
        s.clampedRow = next;
        setRowIndex(next);
      }
    } else if (action === "down") {
      if (s.pane === "places") {
        const next = Math.min(Math.max(0, s.places.length - 1), s.clampedPlace + 1);
        s.clampedPlace = next;
        setPlaceIndex(next);
      } else {
        const next = Math.min(Math.max(0, s.rows.length - 1), s.clampedRow + 1);
        s.clampedRow = next;
        setRowIndex(next);
      }
    } else if (action === "tabPrev" || action === "pagePrev") {
      if (s.pane === "places") {
        const next = Math.max(0, s.clampedPlace - PAGE_STEP);
        s.clampedPlace = next;
        setPlaceIndex(next);
      } else {
        const next = Math.max(0, s.clampedRow - PAGE_STEP);
        s.clampedRow = next;
        setRowIndex(next);
      }
    } else if (action === "tabNext" || action === "pageNext") {
      if (s.pane === "places") {
        const next = Math.min(Math.max(0, s.places.length - 1), s.clampedPlace + PAGE_STEP);
        s.clampedPlace = next;
        setPlaceIndex(next);
      } else {
        const next = Math.min(Math.max(0, s.rows.length - 1), s.clampedRow + PAGE_STEP);
        s.clampedRow = next;
        setRowIndex(next);
      }
    } else if (action === "left") {
      if (s.pane === "entries" && s.places.length > 0) {
        s.pane = "places";
        setPane("places");
      }
    } else if (action === "right") {
      if (s.pane === "places" && s.rows.length > 0) {
        s.pane = "entries";
        setPane("entries");
      }
    } else if (action === "accept" && !repeat) {
      if (s.pane === "places") s.activatePlace(s.places[s.clampedPlace]);
      else s.activateRow(s.rows[s.clampedRow]);
    } else if (action === "back" && !repeat) {
      if (s.pane === "entries" && s.listing?.parent) s.go(s.listing.parent, "entries");
      else s.onDone(null);
    } else if (action === "secondary" && !repeat) {
      if (s.ask.folder && s.listing) s.onDone(s.listing.path);
      else if (s.hasFilter) setShowAllFiles((v) => !v);
    } else if (action === "details" && !repeat) {
      s.onDone(null);
    }
  }, []);

  useEffect(() => {
    const filter = new RepeatFilter((e) => {
      if (e.phase === "release") return;
      handleAction(e.action, e.phase === "repeat");
    });
    const keysDown = new Map<string, InputAction>();
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      if (down && e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setTvPadLast(false);
        stateRef.current.onDone(null);
        return;
      }
      if (down && e.key === "Backspace") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setTvPadLast(false);
        handleAction("back", false);
        return;
      }
      if (down && e.key === "F5" && stateRef.current.listing) {
        e.preventDefault();
        e.stopImmediatePropagation();
        stateRef.current.go(stateRef.current.listing.path);
        return;
      }
      const action = down ? keyAction(e, boundRef.current.keys) : keysDown.get(e.code);
      if (!action) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (down) {
        if (e.repeat) return;
        keysDown.set(e.code, action);
        setTvPadLast(false);
      } else {
        keysDown.delete(e.code);
      }
      filter.input(`key:${e.code}`, action, down);
    };
    const keyDown = onKey(true);
    const keyUp = onKey(false);
    window.addEventListener("keydown", keyDown, true);
    window.addEventListener("keyup", keyUp, true);
    // A key let go while another window has the focus is never heard here: nothing stays held once the focus goes.
    const letGo = () => filter.reset();
    window.addEventListener("blur", letGo);

    const pad = listen<{ key: string; down: boolean }>("pad", ({ payload }) => {
      const action = padAction(payload.key, boundRef.current.pad);
      if (!action) return;
      if (payload.down) setTvPadLast(true);
      filter.input(`pad:${payload.key}`, action, payload.down);
    });

    return () => {
      filter.reset();
      window.removeEventListener("keydown", keyDown, true);
      window.removeEventListener("keyup", keyUp, true);
      window.removeEventListener("blur", letGo);
      void pad.then((stop) => stop());
    };
  }, [handleAction]);

  const focusedRow = pane === "entries" ? rows[clampedRow] : undefined;
  const backGoesUp = Boolean(pane === "entries" && listing?.parent);
  const acceptLabel =
    pane === "places"
      ? t`Open`
      : focusedRow?.kind === "use"
        ? t`Use this folder`
        : focusedRow?.kind === "up"
          ? t`Up a folder`
          : focusedRow?.kind === "refresh"
            ? t`Refresh`
            : focusedRow?.kind === "filter"
              ? showAllFiles
                ? t`Filter files`
                : t`Show all files`
              : focusedRow?.kind === "entry" && !focusedRow.entry.folder
              ? t`Select file`
              : t`Open`;
  const backLabel = backGoesUp ? t`Up a folder` : t`Cancel`;
  const showBackHint = !(backGoesUp && focusedRow?.kind === "up");
  const showUseFolderHint = Boolean(ask.folder && listing && focusedRow?.kind !== "use");
  const filterLabel = ask.extensions.map((ext) => `.${ext}`).join(", ");

  return (
    <div
      className="tv-file-browser tv-root fixed inset-0 z-1002 box-border grid select-none grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_max(44px,calc(var(--u)*54))] overflow-hidden bg-[#090c12] bg-[image:radial-gradient(calc(var(--u)*1050)_calc(var(--u)*620)_at_10%_-12%,#1f324d_0%,transparent_62%),radial-gradient(calc(var(--u)*860)_calc(var(--u)*500)_at_100%_110%,#122138_0%,transparent_60%),linear-gradient(180deg,#101724_0%,#090c12_100%)] font-['Inter_Variable',Inter,'Segoe_UI',system-ui,sans-serif] text-[#f1f5f9] animate-[tv-fade_160ms_ease]"
      style={{ "--u": `${scale}px` } as CSSProperties}
      role="dialog"
      aria-modal="true"
      aria-label={ask.title}
    >
      {/* Top location bar */}
      <header className="flex min-w-0 items-center justify-between gap-4 border-b border-white/10 bg-[#0b1018cc] px-[calc(var(--u)*36)] py-[calc(var(--u)*16)] backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-[calc(var(--u)*14)]">
          <span className="grid size-[calc(var(--u)*40)] shrink-0 place-items-center rounded-xl border border-accent/35 bg-accent/14 text-accent">
            {ask.folder ? <FolderOpen className="size-[calc(var(--u)*20)]" aria-hidden="true" /> : <File className="size-[calc(var(--u)*20)]" aria-hidden="true" />}
          </span>
          <div className="min-w-0">
            <h1 className="m-0 truncate text-[calc(var(--u)*22)] leading-[1.2] font-bold tracking-[-0.01em] text-strong">{ask.title}</h1>
            <p className="m-0 mt-[calc(var(--u)*2)] truncate font-mono text-[calc(var(--u)*12.5)] text-muted">
              {listing?.path ?? (loading ? t`Opening folder…` : "")}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          {hasFilter && (
            <button
              type="button"
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[calc(var(--u)*12.5)] font-semibold transition-colors ${
                showAllFiles
                  ? "border-accent/55 bg-accent/16 text-[#e0f2fe]"
                  : "border-white/14 bg-white/6 text-text-2 hover:bg-white/10 hover:text-white"
              }`}
              onClick={() => setShowAllFiles((v) => !v)}
            >
              <Filter className="size-[calc(var(--u)*14)] text-accent" aria-hidden="true" />
              {showAllFiles ? t`Showing all files` : t`Matching ${filterLabel}`}
            </button>
          )}
          {ask.folder && listing && (
            <button
              type="button"
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-accent px-4 py-2 text-[calc(var(--u)*13.5)] font-bold text-[#04121b] shadow-[0_0_calc(var(--u)*18)_var(--tv-glow)] transition-colors hover:bg-[#5ccbfa]"
              onClick={() => onDone(listing.path)}
            >
              <FolderCheck className="size-[calc(var(--u)*16)]" aria-hidden="true" />
              <Trans>Use this folder</Trans>
            </button>
          )}
        </div>
      </header>

      {/* Main two-pane workspace */}
      <div className="grid min-h-0 grid-cols-[clamp(calc(var(--u)*210),25vw,calc(var(--u)*310))_minmax(0,1fr)]">
        {/* Left Places rail */}
        <aside
          ref={placesRef}
          aria-label={t`Places`}
          className="tv-file-places flex min-h-0 flex-col gap-[calc(var(--u)*18)] overflow-y-auto border-r border-white/10 bg-[#0b10187a] px-[calc(var(--u)*22)] py-[calc(var(--u)*20)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {placeGroups.map((group) => (
            <section key={group.id} className="flex flex-col gap-1.5">
              <h2 className="m-0 px-2.5 pb-1 text-[calc(var(--u)*11)] font-bold tracking-[0.09em] text-muted uppercase">{group.label}</h2>
              {group.items.map(({ place, flatIndex }) => {
                const isCurrent = Boolean(listing && normPath(place.path) === normPath(listing.path));
                const isFocused = pane === "places" && clampedPlace === flatIndex;
                return (
                  <button
                    key={place.path}
                    type="button"
                    data-focused={isFocused ? "true" : undefined}
                    className={`flex w-full cursor-pointer items-center gap-[calc(var(--u)*11)] rounded-xl border px-[calc(var(--u)*13)] py-[calc(var(--u)*10)] text-left font-[inherit] transition-[background-color,border-color,box-shadow] duration-140 ${
                      isFocused
                        ? "border-white bg-white/14 text-white shadow-[inset_calc(var(--u)*3)_0_0_var(--accent),0_0_calc(var(--u)*22)_var(--tv-glow)]"
                        : isCurrent
                          ? "border-accent/45 bg-accent/12 text-[#e0f2fe]"
                          : "border-white/7 bg-white/[0.035] text-text-2 hover:border-white/15 hover:bg-white/[0.07] hover:text-white"
                    }`}
                    onMouseMove={() => {
                      setPane("places");
                      setPlaceIndex(flatIndex);
                    }}
                    onClick={() => activatePlace(place)}
                  >
                    <span className={isFocused || isCurrent ? "text-accent" : "text-muted"}>{placeIcon(place)}</span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[calc(var(--u)*14)] font-semibold">{place.name}</span>
                      {place.free != null && (
                        <span className="truncate text-[calc(var(--u)*11.5)] text-muted">
                          {t`${sizeLabel(place.free)} free`}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </section>
          ))}
        </aside>

        {/* Right directory contents */}
        <section
          ref={listRef}
          aria-label={t`In this folder`}
          className="tv-file-list flex min-h-0 flex-col gap-[calc(var(--u)*8)] overflow-y-auto px-[calc(var(--u)*32)] py-[calc(var(--u)*20)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {problem && (
            <p className="m-0 mb-1 rounded-xl border border-[#e38c8766] bg-[#2a1214cc] px-4 py-3 text-[calc(var(--u)*13.5)] text-[#fde2df]" role="status">
              {problem}
            </p>
          )}
          {rows.map((row, i) => {
            const isFocused = pane === "entries" && clampedRow === i;
            const rowClass = `flex w-full cursor-pointer items-center gap-[calc(var(--u)*13)] rounded-xl border px-[calc(var(--u)*16)] py-[calc(var(--u)*12)] text-left font-[inherit] transition-[background-color,border-color,box-shadow] duration-140 ${
              isFocused
                ? "border-white bg-white/14 text-white shadow-[inset_calc(var(--u)*4)_0_0_var(--accent),0_0_calc(var(--u)*24)_var(--tv-glow)]"
                : row.kind === "use"
                  ? "border-accent/40 bg-accent/10 text-[#e0f2fe] hover:border-accent/70 hover:bg-accent/16"
                  : "border-white/7 bg-white/[0.035] text-fg hover:border-white/15 hover:bg-white/[0.075] hover:text-white"
            }`;
            if (row.kind === "use") {
              return (
                <button
                  key="__use"
                  type="button"
                  data-focused={isFocused ? "true" : undefined}
                  className={rowClass}
                  onMouseMove={() => {
                    setPane("entries");
                    setRowIndex(i);
                  }}
                  onClick={() => activateRow(row)}
                >
                  <FolderCheck className="size-[calc(var(--u)*19)] shrink-0 text-accent" aria-hidden="true" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[calc(var(--u)*14.5)] font-bold">
                      <Trans>Use this folder</Trans>
                    </span>
                    <span className="truncate font-mono text-[calc(var(--u)*12)] text-muted">{listing?.path}</span>
                  </span>
                </button>
              );
            }
            if (row.kind === "up") {
              return (
                <button
                  key="__up"
                  type="button"
                  data-focused={isFocused ? "true" : undefined}
                  className={rowClass}
                  onMouseMove={() => {
                    setPane("entries");
                    setRowIndex(i);
                  }}
                  onClick={() => activateRow(row)}
                >
                  <ArrowUp className="size-[calc(var(--u)*18)] shrink-0 text-muted" aria-hidden="true" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[calc(var(--u)*14)] font-semibold">
                      <Trans>Up a folder</Trans>
                    </span>
                    <span className="truncate font-mono text-[calc(var(--u)*11.5)] text-muted">{row.path}</span>
                  </span>
                </button>
              );
            }
            if (row.kind === "refresh") {
              return (
                <button
                  key="__refresh"
                  type="button"
                  data-focused={isFocused ? "true" : undefined}
                  className={rowClass}
                  onMouseMove={() => {
                    setPane("entries");
                    setRowIndex(i);
                  }}
                  onClick={() => activateRow(row)}
                >
                  <RefreshCw className={`size-[calc(var(--u)*17)] shrink-0 text-muted${loading ? " animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" />
                  <span className="text-[calc(var(--u)*14)] font-semibold">
                    <Trans>Refresh</Trans>
                  </span>
                </button>
              );
            }
            if (row.kind === "filter") {
              return (
                <button
                  key="__filter"
                  type="button"
                  data-focused={isFocused ? "true" : undefined}
                  className={rowClass}
                  onMouseMove={() => {
                    setPane("entries");
                    setRowIndex(i);
                  }}
                  onClick={() => activateRow(row)}
                >
                  <Filter className="size-[calc(var(--u)*17)] shrink-0 text-accent" aria-hidden="true" />
                  <span className="min-w-0 flex-1 text-[calc(var(--u)*14)] font-semibold">
                    {showAllFiles ? t`Show only ${filterLabel} files` : t`Show all files`}
                  </span>
                  <span className="shrink-0 text-[calc(var(--u)*12.5)] text-muted">
                    {showAllFiles ? t`All files` : filterLabel}
                  </span>
                </button>
              );
            }
            const { entry } = row;
            return (
              <button
                key={`${entry.folder ? "d:" : "f:"}${entry.name}`}
                type="button"
                data-focused={isFocused ? "true" : undefined}
                className={rowClass}
                onMouseMove={() => {
                  setPane("entries");
                  setRowIndex(i);
                }}
                onClick={() => activateRow(row)}
              >
                {entry.folder ? (
                  <Folder className="size-[calc(var(--u)*18)] shrink-0 text-accent" aria-hidden="true" />
                ) : (
                  <File className="size-[calc(var(--u)*18)] shrink-0 text-[#93c5fd]" aria-hidden="true" />
                )}
                <span className="min-w-0 flex-1 truncate text-[calc(var(--u)*14.5)] font-medium">{entry.name}</span>
                {entry.folder ? (
                  <ChevronRight className="size-[calc(var(--u)*16)] shrink-0 text-muted" aria-hidden="true" />
                ) : entry.size != null ? (
                  <span className="shrink-0 text-[calc(var(--u)*12.5)] text-muted tabular-nums">{sizeLabel(entry.size)}</span>
                ) : null}
              </button>
            );
          })}
          {listing && !loading && shownEntries.length === 0 && (
            <div className="mt-2 rounded-xl border border-dashed border-white/12 bg-white/[0.02] px-5 py-7 text-center text-[calc(var(--u)*14)] text-muted">
              {ask.folder
                ? t`No subfolders here.`
                : hasFilter && !showAllFiles
                  ? t`No ${filterLabel} files in this folder.`
                  : t`Nothing to choose in this folder.`}
            </div>
          )}
        </section>
      </div>

      {/* Bottom TV controller hint bar */}
      <footer className="tv-hints relative z-20 flex items-center gap-[clamp(10px,2vw,24px)] overflow-x-auto border-t border-line bg-[#090c12e6] px-[clamp(14px,3vw,32px)] text-sm font-semibold whitespace-nowrap backdrop-blur-[min(calc(var(--u)*14),24px)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {backGoesUp && (
          <button
            type="button"
            className="inline-flex shrink-0 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 font-[inherit] text-inherit text-muted hover:text-white"
            onClick={() => onDone(null)}
          >
            <GlyphIcon action="details" keyControl="Escape" family={family} bindings={bindings} labels={labels} />
            <Trans>Cancel</Trans>
          </button>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-[clamp(10px,2vw,24px)]">
          <button
            type="button"
            className="inline-flex shrink-0 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 font-[inherit] text-inherit text-[#f1f5f9]"
            onClick={() => handleAction("accept", false)}
          >
            <GlyphIcon action="accept" family={family} bindings={bindings} labels={labels} />
            {acceptLabel}
          </button>
          {showBackHint && (
            <button
              type="button"
              className="inline-flex shrink-0 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 font-[inherit] text-inherit text-[#f1f5f9]"
              onClick={() => handleAction("back", false)}
            >
              <GlyphIcon action="back" keyControl={backGoesUp ? "Backspace" : "Escape"} family={family} bindings={bindings} labels={labels} />
              {backLabel}
            </button>
          )}
          {showUseFolderHint && listing && (
            <button
              type="button"
              className="inline-flex shrink-0 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 font-[inherit] text-inherit text-[#f1f5f9]"
              onClick={() => onDone(listing.path)}
            >
              <GlyphIcon action="secondary" family={family} bindings={bindings} labels={labels} />
              <Trans>Use this folder</Trans>
            </button>
          )}
          {hasFilter && (
            <button
              type="button"
              className="inline-flex shrink-0 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 font-[inherit] text-inherit text-[#f1f5f9]"
              onClick={() => setShowAllFiles((v) => !v)}
            >
              <GlyphIcon action="secondary" family={family} bindings={bindings} labels={labels} />
              {showAllFiles ? t`Filter files` : t`Show all files`}
            </button>
          )}
          {rows.length > 10 && (
            <span className="inline-flex shrink-0 items-center gap-1.5 text-muted">
              <GlyphIcon action="tabPrev" family={family} bindings={bindings} labels={labels} size={22} />
              <GlyphIcon action="tabNext" family={family} bindings={bindings} labels={labels} size={22} />
              <Trans>Page</Trans>
            </span>
          )}
        </span>
      </footer>
    </div>
  );
}
