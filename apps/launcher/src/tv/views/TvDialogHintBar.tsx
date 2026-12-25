/**
 * Bottom controller hint bar shown while a shared setup/install/confirmation dialog is open over TV mode
 * (`TvHost.tsx`), so players always see which controller buttons move, confirm, and cancel.
 */
import { useEffect, useMemo, type CSSProperties } from "react";
import { listen } from "@tauri-apps/api/event";
import { t } from "@lingui/core/macro";
import { useLauncher } from "../../store";
import { DEFAULT_KEYS, DEFAULT_PAD, withDefaults } from "../../spatial";
import { usePadLabels, usePads } from "../../pad-hints";
import { setTvPadLast, useTvPadLast } from "../mode";
import { useWindowSize } from "../useWindowHeight";
import type { InputFamily } from "../context";
import { GlyphIcon } from "./Glyph";

const familyOf = (kind: string | undefined): InputFamily =>
  kind === "playstation" || kind === "nintendo" || kind === "steam" ? kind : "xbox";

export function TvDialogHintBar() {
  const { settings } = useLauncher();
  const pads = usePads();
  const labels = usePadLabels();
  const padLast = useTvPadLast();
  const { width, height } = useWindowSize();
  const scale = Math.max(0.55, Math.min(height / 720, width / 960) * (settings.scale ?? 1));

  // Keep glyph family live while a shared dialog is open if the player switches between controller and keyboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isTrusted) setTvPadLast(false);
    };
    window.addEventListener("keydown", onKey, true);
    const pad = listen<{ key: string; down: boolean }>("pad", ({ payload }) => {
      if (payload.down) setTvPadLast(true);
    });
    return () => {
      window.removeEventListener("keydown", onKey, true);
      void pad.then((stop) => stop());
    };
  }, []);

  const family: InputFamily = padLast || pads.length > 0 ? familyOf(labels?.kind) : "keyboard";
  const bindings = useMemo(
    () => ({
      keys: withDefaults(settings.keys, DEFAULT_KEYS),
      pad: withDefaults(settings.pad, DEFAULT_PAD),
    }),
    [settings.keys, settings.pad],
  );
  return (
    <div
      className="tv-dialog-hints pointer-events-none fixed inset-x-0 bottom-0 z-1001 flex h-[max(44px,calc(var(--u)*54))] items-center justify-end gap-[clamp(12px,2vw,26px)] border-t border-white/10 bg-[#090c12e6] px-[clamp(14px,3vw,32px)] font-['Inter_Variable',Inter,'Segoe_UI',system-ui,sans-serif] text-[calc(var(--u)*14)] font-semibold whitespace-nowrap text-[#f1f5f9] backdrop-blur-md"
      style={{ "--u": `${scale}px` } as CSSProperties}
      aria-hidden="true"
    >
      <span className="inline-flex items-center gap-2 text-text-2">
        <GlyphIcon action="down" family={family} bindings={bindings} labels={labels} />
        {t({ message: "Move", comment: "TV mode controller hint in a dialog: D-pad or stick moves between buttons" })}
      </span>
      <span className="inline-flex items-center gap-2">
        <GlyphIcon action="accept" family={family} bindings={bindings} labels={labels} />
        {t({ message: "Select", comment: "TV mode controller hint in a dialog: confirms the focused button" })}
      </span>
      <span className="inline-flex items-center gap-2">
        <GlyphIcon action="back" family={family} bindings={bindings} labels={labels} />
        {t({ message: "Back", comment: "TV mode controller hint in a dialog: closes the dialog" })}
      </span>
    </div>
  );
}
