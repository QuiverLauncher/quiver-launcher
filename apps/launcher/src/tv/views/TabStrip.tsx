/**
 * The top bar: Quiver's mark, the tabs (LB  Home  All  N64 …  RB │ LT  Discover
 * Downloads  RT) with an underline that slides to the selected one, and on the
 * right downloads, controllers and the time. The library's tabs use short
 * console names when the full ones don't fit, and scroll if even those don't.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpCircle, Gamepad2, LogOut, Menu, Search, Settings as SettingsIcon } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { i18n } from "@quiverlauncher/i18n";
import { useLauncherUpdate } from "../../update";
import { versionLabel } from "../../versions";
import { useTv } from "../context";
import type { Tab } from "../consoles/tabs";
import { Glyph } from "./Glyph";
import { revealInRow } from "./glide";

function TabLabel({ tab, selected, scrubbing, dimmed, focused, compact, hasLauncherUpdate = false, onSelect }: { tab: Tab; selected: boolean; scrubbing: boolean; dimmed: boolean; focused: boolean; compact: boolean; hasLauncherUpdate?: boolean; onSelect: (id: string) => void }) {
  return (
    <span
      role="tab"
      aria-selected={selected}
      data-tab={tab.id}
      data-focused={focused ? "true" : undefined}
      data-scrubbing={scrubbing ? "true" : undefined}
      className={`tv-tab inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[calc(var(--u)*15)] font-semibold tracking-[0.01em] transition-[color,background-color,box-shadow] duration-160 [.tv-root.tv-pointer_&]:cursor-pointer${
        focused
          ? " focused bg-white/16 text-white shadow-[0_0_0_calc(var(--u)*2)_#fff,0_0_calc(var(--u)*18)_var(--tv-glow)]"
          : scrubbing
            ? " scrubbing bg-white/14 text-white [text-shadow:0_0_calc(var(--u)*12)_#ffffff40]"
            : selected && !dimmed
              ? " selected text-white [text-shadow:0_0_calc(var(--u)*12)_#ffffff40]"
              : `${selected ? " selected" : ""} text-muted`
      }${selected && (focused || scrubbing) ? " selected" : ""}`}
      onClick={() => onSelect(tab.id)}
    >
      {compact && tab.kind === "console" ? tab.short : tab.label}
      {tab.kind === "downloads" && tab.count ? (
        <span className="tv-tab-count min-w-[calc(var(--u)*18)] rounded-full bg-accent px-1.5 py-[calc(var(--u)*1)] text-center text-[calc(var(--u)*11)] font-extrabold text-on-accent">
          {tab.count}
        </span>
      ) : tab.kind === "downloads" && hasLauncherUpdate ? (
        <span
          className="tv-tab-update-dot inline-block size-2 rounded-full bg-accent shadow-[0_0_calc(var(--u)*8)_var(--tv-glow)]"
          aria-hidden="true"
        />
      ) : null}
    </span>
  );
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return now.toLocaleTimeString(i18n.locale, { hour: "numeric", minute: "2-digit" });
}

/** A ring filling with the active download, and how many are going. */
function DownloadStatus() {
  const { bridge } = useTv();
  const busy = bridge.apps.filter((a) => a.state === "downloading" || a.state === "updating" || a.state === "queued");
  if (!busy.length) return null;
  const p = busy.find((a) => a.progress !== null)?.progress ?? 0;
  const active = busy.length;
  return (
    <span
      className="tv-status-downloads relative inline-grid size-[calc(var(--u)*26)] place-items-center text-[calc(var(--u)*10)] font-extrabold"
      title={plural(active, { one: "# downloading", other: "# downloading" })}
    >
      <svg className="absolute inset-0 size-full -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="15" className="track fill-none stroke-[#ffffff22] stroke-[3.5]" />
        <circle
          cx="18"
          cy="18"
          r="15"
          className="fill fill-none stroke-accent stroke-[3.5] [stroke-dasharray:94.25] [stroke-linecap:round] transition-[stroke-dashoffset] duration-300 ease-linear"
          style={{ strokeDashoffset: 94.25 * (1 - p) }}
        />
      </svg>
      <span>{busy.length}</span>
    </span>
  );
}

export function TabStrip({
  tabs,
  selected,
  scrubId = null,
  focusedId = null,
  onSelect,
  onLibrary,
  onLauncherUpdate,
  onSearch,
  onSettings,
  onExit,
}: {
  tabs: Tab[];
  selected: string;
  scrubId?: string | null;
  focusedId?: string | null;
  onSelect: (id: string) => void;
  onLibrary?: () => void;
  onLauncherUpdate?: () => void;
  onSearch?: () => void;
  onSettings?: () => void;
  onExit?: () => void;
}) {
  const { pads, tap, scale, touch, exit, bridge } = useTv();
  const { available: launcherUpdate } = useLauncherUpdate();
  const android = bridge.config.os === "android";
  const clock = useClock();
  const nav = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);
  const [resized, setResized] = useState(0);
  /** Library tabs past the row's edges (more consoles than fit): each side fades to say so. */
  const [more, setMore] = useState({ left: false, right: false });
  const library = tabs.filter((t) => t.kind !== "discover" && t.kind !== "downloads");
  const end = tabs.filter((t) => t.kind === "discover" || t.kind === "downloads");
  const inLibrary = selected !== "discover" && selected !== "downloads";
  const activeTabId = scrubId ?? selected;
  const key = library.map((t) => t.id).join(" ");

  const tabLabel = (tab: Tab) => (
    <TabLabel
      key={tab.id}
      tab={tab}
      selected={tab.id === selected}
      scrubbing={scrubId === tab.id}
      dimmed={Boolean(scrubId && scrubId !== tab.id)}
      focused={focusedId === tab.id}
      compact={compact}
      hasLauncherUpdate={Boolean(launcherUpdate)}
      onSelect={onSelect}
    />
  );

  useEffect(() => {
    const onResize = () => setResized((n) => n + 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Full names first whenever the tabs, scale, or window width change; short ones if they overflow.
  useLayoutEffect(() => setCompact(false), [key, scale, resized, inLibrary]);
  // By the tabs' own boxes, not scrollWidth.
  useLayoutEffect(() => {
    if (!inLibrary) return;
    const el = scroller.current;
    const items = el ? ([...el.children] as HTMLElement[]) : [];
    if (!el || compact || !items.length) return;
    const style = getComputedStyle(el);
    const room = el.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
    const last = items[items.length - 1];
    if (last.offsetLeft + last.offsetWidth - items[0].offsetLeft > room + 1) setCompact(true);
  }, [compact, key, scale, resized, inLibrary]);
  // The underline follows the scrubbing or selected tab; when navigating along the top bar, reveal the focused tab too.
  useLayoutEffect(() => {
    const activeTarget = focusedId && focusedId !== "__update" && focusedId !== "__search" && focusedId !== "__settings" && focusedId !== "__exit" ? focusedId : activeTabId;
    const revealed = nav.current?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(activeTarget)}"]`);
    if (inLibrary) revealInRow(scroller.current, revealed);
    const tab = nav.current?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(activeTabId)}"]`);
    const frame = nav.current?.getBoundingClientRect();
    const box = tab?.getBoundingClientRect();
    setBar(frame && box ? { left: box.left - frame.left, width: box.width } : null);
    const el = scroller.current;
    if (inLibrary && el) {
      const next = { left: el.scrollLeft > 1, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 };
      setMore((m) => (m.left === next.left && m.right === next.right ? m : next));
    }
  }, [selected, activeTabId, focusedId, compact, key, tabs.length, scale, resized, inLibrary]);

  const glyphBtn =
    "tv-glyph-button inline-grid shrink-0 place-items-center border-0 bg-transparent p-0 text-inherit [.tv-root.tv-pointer_&]:cursor-pointer";
  const tabMask =
    more.left && more.right
      ? "linear-gradient(90deg, transparent, #000 calc(var(--u) * 56), #000 calc(100% - var(--u) * 56), transparent)"
      : more.left
        ? "linear-gradient(90deg, transparent, #000 calc(var(--u) * 56))"
        : more.right
          ? "linear-gradient(90deg, #000 calc(100% - var(--u) * 56), transparent)"
          : undefined;

  return (
    <nav className="tv-topbar relative z-1 flex items-center gap-3 bg-[linear-gradient(180deg,#090c12f0,#090c1200)] px-[clamp(14px,3vw,32px)]" aria-label={t`Library`} ref={nav}>
      <img className="tv-mark mr-2.5 size-7 shrink-0 [filter:drop-shadow(0_0_calc(var(--u)*8)_#38bdf855)]" src="/quiver-icon-96.png" alt="Quiver" />
      {inLibrary ? (
        <>
          {!touch && (
            <button
              type="button"
              className={glyphBtn}
              aria-label={t({ message: "Previous tab", comment: "Controller action: the tab before the open one, as on an app's page" })}
              onClick={() => tap("tabPrev")}
            >
              <Glyph action="tabPrev" />
            </button>
          )}
          <div
            className={`tv-tabs -my-2 flex min-w-0 flex-[0_1_auto] items-center gap-1 overflow-x-auto overflow-y-hidden px-1 py-2 whitespace-nowrap touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden${more.left ? " more-left" : ""}${more.right ? " more-right" : ""}`}
            style={tabMask ? { maskImage: tabMask, WebkitMaskImage: tabMask } : undefined}
            ref={scroller}
            role="tablist"
          >
            {library.map(tabLabel)}
          </div>
          {!touch && (
            <button
              type="button"
              className={glyphBtn}
              aria-label={t({ message: "Next tab", comment: "Controller action: the tab after the open one, as on an app's page" })}
              onClick={() => tap("tabNext")}
            >
              <Glyph action="tabNext" />
            </button>
          )}
          <div className="tv-tabs-end ml-1 flex flex-none items-center gap-1 border-l border-line pl-2.5 whitespace-nowrap" role="tablist">
            {/* LT / RT go straight between the library tab, Discover and Downloads. */}
            {!touch && (
              <button
                type="button"
                className={glyphBtn}
                aria-label={t({ message: "Library, Discover, Downloads: back", comment: "TV mode's button that steps back between the library, Discover and Downloads" })}
                onClick={() => tap("pagePrev")}
              >
                <Glyph action="pagePrev" size={22} />
              </button>
            )}
            {end.map(tabLabel)}
            {!touch && (
              <button
                type="button"
                className={glyphBtn}
                aria-label={t({ message: "Library, Discover, Downloads: forward", comment: "TV mode's button that steps on between the library, Discover and Downloads" })}
                onClick={() => tap("pageNext")}
              >
                <Glyph action="pageNext" size={22} />
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="tv-tabs-end flex flex-none items-center gap-1 whitespace-nowrap" role="tablist">
          {/* On Discover & Downloads, collapse Library console tabs into one Library pill so only one console row shows. */}
          {!touch && (
            <button
              type="button"
              className={glyphBtn}
              aria-label={t({ message: "Library, Discover, Downloads: back", comment: "TV mode's button that steps back between the library, Discover and Downloads" })}
              onClick={() => tap("pagePrev")}
            >
              <Glyph action="pagePrev" size={22} />
            </button>
          )}
          <span
            role="tab"
            aria-selected={false}
            data-tab="__library"
            data-focused={focusedId === "__library" ? "true" : undefined}
            className={`tv-tab inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[calc(var(--u)*15)] font-semibold tracking-[0.01em] transition-[color,background-color,box-shadow] duration-160 [.tv-root.tv-pointer_&]:cursor-pointer${
              focusedId === "__library"
                ? " focused bg-white/16 text-white shadow-[0_0_0_calc(var(--u)*2)_#fff,0_0_calc(var(--u)*18)_var(--tv-glow)]"
                : " text-muted"
            }`}
            onClick={() => onLibrary?.()}
          >
            {t`Library`}
          </span>
          {end.map(tabLabel)}
          {!touch && (
            <button
              type="button"
              className={glyphBtn}
              aria-label={t({ message: "Library, Discover, Downloads: forward", comment: "TV mode's button that steps on between the library, Discover and Downloads" })}
              onClick={() => tap("pageNext")}
            >
              <Glyph action="pageNext" size={22} />
            </button>
          )}
        </div>
      )}
      {bar && (
        <span
          className="tv-tab-bar pointer-events-none absolute bottom-3 h-[calc(var(--u)*3)] rounded-[calc(var(--u)*2)] bg-white shadow-[0_0_calc(var(--u)*10)_var(--tv-glow)] transition-[left,width] duration-240 ease-[var(--tv-ease)]"
          style={{ left: bar.left, width: bar.width }}
        />
      )}
      <div className="tv-status ml-auto flex shrink-0 items-center gap-3 pl-3 text-text-2">
        <DownloadStatus />
        {launcherUpdate && onLauncherUpdate && (() => {
          const ver = versionLabel(launcherUpdate.version);
          const label = t`Quiver Launcher ${ver} is available`;
          return (
            <button
              type="button"
              data-focused={focusedId === "__update" ? "true" : undefined}
              className={`tv-status-update inline-flex h-[calc(var(--u)*30)] cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[calc(var(--u)*12.5)] font-bold whitespace-nowrap transition-[background-color,color,box-shadow] ${
                focusedId === "__update"
                  ? "focused border-transparent bg-accent text-on-accent shadow-[0_0_0_calc(var(--u)*2)_#fff,0_0_calc(var(--u)*18)_var(--tv-glow)]"
                  : "border-accent/55 bg-accent/18 text-[#e0f2fe] hover:bg-accent/28 hover:text-white"
              }`}
              aria-label={label}
              title={label}
              onClick={onLauncherUpdate}
            >
              <ArrowUpCircle className={`size-[calc(var(--u)*15)] shrink-0 ${focusedId === "__update" ? "text-on-accent" : "text-accent"}`} aria-hidden="true" />
              <span>
                <Trans comment="Short pill in Big TV top bar when a Quiver Launcher update is ready">Update</Trans>
              </span>
            </button>
          );
        })()}
        {onSearch && !android && (
          <button
            type="button"
            data-focused={focusedId === "__search" ? "true" : undefined}
            className={`tv-status-search inline-flex size-[calc(var(--u)*30)] cursor-pointer items-center justify-center rounded-lg border transition-[background-color,color,box-shadow] hover:bg-white/12 hover:text-white ${
              focusedId === "__search"
                ? "focused border-transparent bg-white/18 text-white shadow-[0_0_0_calc(var(--u)*2)_#fff,0_0_calc(var(--u)*18)_var(--tv-glow)]"
                : "border-white/10 bg-white/5 text-text-2"
            }`}
            aria-label={t({ message: "Search", comment: "TV mode's top bar button: opens the on-screen keyboard to search" })}
            title={t`Search (View / /)`}
            onClick={onSearch}
          >
            <Search className="size-[calc(var(--u)*15)]" aria-hidden="true" />
          </button>
        )}
        {onSettings && !android && (
          <button
            type="button"
            data-focused={focusedId === "__settings" ? "true" : undefined}
            className={`tv-status-settings inline-flex size-[calc(var(--u)*30)] cursor-pointer items-center justify-center rounded-lg border transition-[background-color,color,box-shadow] hover:bg-white/12 hover:text-white ${
              focusedId === "__settings"
                ? "focused border-transparent bg-white/18 text-white shadow-[0_0_0_calc(var(--u)*2)_#fff,0_0_calc(var(--u)*18)_var(--tv-glow)]"
                : "border-white/10 bg-white/5 text-text-2"
            }`}
            aria-label={t`Settings`}
            title={t`Settings (Menu / F10)`}
            onClick={onSettings}
          >
            <SettingsIcon className="size-[calc(var(--u)*16)]" aria-hidden="true" />
          </button>
        )}
        {!android && (
          <button
            type="button"
            data-focused={focusedId === "__exit" ? "true" : undefined}
            className={`tv-status-exit inline-flex size-[calc(var(--u)*30)] cursor-pointer items-center justify-center rounded-lg border transition-[background-color,color,box-shadow] hover:bg-white/12 hover:text-white ${
              focusedId === "__exit"
                ? "focused border-transparent bg-white/18 text-white shadow-[0_0_0_calc(var(--u)*2)_#fff,0_0_calc(var(--u)*18)_var(--tv-glow)]"
                : "border-white/10 bg-white/5 text-text-2"
            }`}
            aria-label={t`Exit TV mode`}
            title={t`Exit TV mode`}
            onClick={onExit ?? exit}
          >
            <LogOut className="size-[calc(var(--u)*16)]" aria-hidden="true" />
          </button>
        )}
        {!touch && (
          <span
            className={`tv-status-pads inline-flex items-center gap-1 text-xs font-bold [&>svg]:size-5${pads.length ? " on text-[#e2e8f0]" : " text-[#5c6879]"}`}
            title={pads.join(", ") || t`No controller connected`}
          >
            <Gamepad2 aria-hidden="true" />
            {pads.length > 1 ? pads.length : null}
          </span>
        )}
        {android && (
          <>
            <button
              type="button"
              className="tv-touch-menu inline-flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-full border border-white/14 bg-white/8 text-[#f1f5f9] active:bg-white/20"
              aria-label={t({ message: "Menu", comment: "TV mode's controller hint: what Start does, opening its menu (Settings)" })}
              onClick={() => tap("menu")}
            >
              <Menu size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tv-touch-exit inline-flex h-[30px] cursor-pointer items-center gap-[5px] rounded-full border border-white/14 bg-white/8 px-[11px] text-[12px] font-semibold text-[#f1f5f9] active:bg-white/20"
              aria-label={t`Exit TV mode`}
              onClick={exit}
            >
              <LogOut size={14} aria-hidden="true" />
              <Trans comment="Button in TV mode top bar on Android: exits TV mode">Exit</Trans>
            </button>
          </>
        )}
        <span className="tv-clock whitespace-nowrap text-[calc(var(--u)*15)] font-semibold tabular-nums max-[520px]:hidden">{clock}</span>
      </div>
    </nav>
  );
}
