/**
 * The footer: Menu on the left, always, and Search beside it while a tab is
 * in front (nothing open over it); on the right what the buttons do now,
 * which is always the top handler's hints.
 */
import { useSyncExternalStore, type PointerEvent } from "react";
import { Menu, Search } from "lucide-react";
import { t } from "@lingui/core/macro";
import { useTv } from "../context";
import { Glyph } from "./Glyph";
import type { InputAction } from "../input/actions";
import { LAYER } from "../input/router";

/** Pressing a hint with the mouse presses its button, held as long as the mouse is, so holds work too. */
function useHintPress() {
  const { router } = useTv();
  return (action: InputAction) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      router.dispatch({ action, phase: "press" });
    },
    onPointerUp: () => router.dispatch({ action, phase: "release" }),
    onPointerCancel: () => router.dispatch({ action, phase: "release" }),
  });
}

export function HintBar() {
  const { router, family, touch } = useTv();
  const press = useHintPress();
  useSyncExternalStore(router.subscribe, router.snapshot);
  // On a keyboard, what it does by itself (typing on the on-screen keyboard) needs no hint.
  const hints = router.hints().filter((hint) => !(family === "keyboard" && hint.key === null));
  // Hide the left Menu shortcut while a modal dialog (e.g., UpdatePrompt) claims the menu button for a dialog action.
  const showMenu = router.topLayer !== LAYER.dialog;
  const hintCls = touch
    ? "tv-hint inline-flex h-[30px] shrink-0 cursor-pointer items-center gap-[6px] rounded-full border border-white/14 bg-white/8 px-[12px] text-[12px] font-semibold text-[#f1f5f9] animate-[tv-fade_160ms_ease] active:bg-white/20"
    : "tv-hint inline-flex shrink-0 items-center gap-2 animate-[tv-fade_160ms_ease] [.tv-root.tv-pointer_&]:cursor-pointer";
  return (
    <footer className="tv-hints relative row-start-3 z-20 flex items-center gap-[clamp(10px,2vw,24px)] overflow-x-auto border-t border-line bg-[#090c12d9] px-[clamp(14px,3vw,32px)] text-sm font-semibold whitespace-nowrap backdrop-blur-[min(calc(var(--u)*14),24px)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {showMenu && (
        <span className={`${hintCls} tv-hint-menu${touch ? "" : " text-muted"}`} role="button" {...press("menu")}>
          {touch ? <Menu size={14} aria-hidden="true" /> : <Glyph action="menu" />}
          {t({ message: "Menu", comment: "TV mode's controller hint: what Start does, opening its menu (Settings)" })}
        </span>
      )}
      {router.topLayer === LAYER.view && (
        <span className={`${hintCls} tv-hint-menu${touch ? "" : " text-muted"}`} role="button" {...press("search")}>
          {touch ? <Search size={14} aria-hidden="true" /> : <Glyph action="search" />}
          {t({ message: "Search", comment: "TV mode's controller hint: what Select (View) does, opening the search" })}
        </span>
      )}
      <span className="tv-hints-right ml-auto flex shrink-0 items-center gap-[clamp(10px,2vw,24px)]">
        {hints.map((hint) => (
          <span key={hint.action} className={hintCls} role="button" {...press(hint.action)}>
            {!touch && <Glyph action={hint.action} keyControl={hint.key ?? undefined} />}
            {hint.label}
            {hint.hold && (
              <span className="tv-hold-note rounded-sm bg-white/8 px-1.5 py-[calc(var(--u)*1)] text-[calc(var(--u)*11)] font-bold tracking-[0.04em] text-muted uppercase">
                {t({ message: "hold", comment: "After a controller hint, such as Cancel: the button must be held down to do it" })}
              </span>
            )}
          </span>
        ))}
      </span>
    </footer>
  );
}
