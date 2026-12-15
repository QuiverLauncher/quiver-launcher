/**
 * The blue dot after a setting's name while the library layout picked has its own value of it (its "custom" settings),
 * popping in as it comes: Settings' per-layout parts (settings-page.tsx) and Library look's options (library-view.tsx).
 */
import { createContext, useContext } from "react";
import type { Settings } from "./store";
import { t } from "@lingui/core/macro";

/** Library look's settings and their saving, as its options change them: the layout showing's own (ViewOptions gives them). */
export const LookScope = createContext<{ settings: Settings; setSettings: (next: Settings) => void } | null>(null);

/** A Library look option's custom value made the global one, by its keys (ViewOptions gives it): its dot goes. */
export const LookPromote = createContext<((keys: readonly string[]) => void) | null>(null);
/** Options only one layout uses (library-view.tsx's LookSub): no dot, there's nothing for them to differ from. */
export const LookSingle = createContext(false);

/** Which of Library look's options, by their keys, the layout showing has its own value of (ViewOptions gives it). */
export const LookDiffers = createContext<(keys: readonly string[]) => boolean>(() => false);

export function CustomDot({ on, onGlobal }: { on: boolean; onGlobal?: () => void }) {
  if (!on) return null;
  const says = t({ message: "Custom for this layout", comment: "Settings: a dot after a setting's name, while the library layout picked beside the part's title has its own value for it" });
  return (
    <span
      className="custom-dot"
      role="img"
      aria-label={says}
      data-tip={says}
      data-tip-custom=""
      data-tip-key={onGlobal ? t({ message: "Right-click", comment: "In a tooltip, beside a mouse: right-clicking the button…" }) : undefined}
      data-tip-hint={onGlobal ? t({ message: "Make this custom option global", comment: "In the tooltip of a custom setting's dot, after Right-click: its value becomes the one all layouts share, and the dot goes" }) : undefined}
      onContextMenu={
        onGlobal &&
        ((e) => {
          e.preventDefault();
          e.stopPropagation();
          onGlobal();
        })
      }
    />
  );
}

/** A Library look option's dot: shown while the layout showing has its own value of any of `keys`. */
export function LookDot({ keys }: { keys: readonly string[] }) {
  const differs = useContext(LookDiffers);
  const promote = useContext(LookPromote);
  const single = useContext(LookSingle);
  return (
    <>
      {/* Which settings it is, for Settings' preview to light up what they change (library-view.tsx). */}
      <span hidden data-keys={keys.join(" ")} />
      <CustomDot on={!single && differs(keys)} onGlobal={promote ? () => promote(keys) : undefined} />
    </>
  );
}
