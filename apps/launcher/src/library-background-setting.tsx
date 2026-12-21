/**
 * A picture behind the library's grid (library-background.tsx), as Quiver Launcher 3 had: a file to choose, its darken
 * and blur levels, or the picked game's own artwork when no file is chosen. In Settings' Library look, as its
 * Background section (library-view.tsx).
 */
import { useContext, useState } from "react";
import { Droplets, FileImage, SunDim } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { Button } from "@quiverlauncher/ui/controls";
import { useLauncher } from "./store";
import { native } from "./native";
import { BLURS, DARKENS, PICTURE_OPACITY, useBackgroundImage } from "./library-background";
import { OptionText } from "./settings-heading";
import { LookDot, LookScope } from "./look-dot";

const SEG_CLASS =
  "segmented relative isolate inline-flex flex-none gap-0.5 rounded-lg bg-field p-[3px] max-[520px]:min-w-0 max-[520px]:max-w-full max-[520px]:flex-[0_1_auto] max-[520px]:flex-wrap";
const SEG_BTN_CLASS =
  "inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-transparent px-2.5 py-[5px] text-[13px] font-medium whitespace-nowrap text-text-2 transition-[background-color,color] duration-180 hover:text-strong aria-[pressed=false]:hover:bg-[color-mix(in_srgb,var(--strong)_8%,transparent)] aria-pressed:bg-[var(--segment-on)] aria-pressed:text-strong aria-pressed:shadow-[0_1px_3px_var(--card-shadow),inset_0_0_0_1px_var(--line-strong)] in-[[data-glide]]:aria-pressed:bg-transparent in-[[data-glide]]:aria-pressed:shadow-none disabled:cursor-not-allowed";

/** Greyed out (`disabled`) unless the Background section's Picture is picked. */
export function BackgroundOptions({ disabled }: { disabled?: boolean }) {
  const launcher = useLauncher();
  // Library look's: the layout showing's own (LookScope); else the global ones.
  const { settings, setSettings } = useContext(LookScope) ?? launcher;
  const picture = settings.libraryBackground;
  const name = picture?.split(/[\\/]/).pop();
  const url = useBackgroundImage(picture);
  // A file it read but can't show.
  const [broken, setBroken] = useState<string>();
  const choose = async () => {
    const dir = picture && name ? picture.slice(0, -name.length) : undefined;
    const picked = await native.pickBackground(t`Choose a picture for the library's background`, dir).catch(() => null);
    if (picked) setSettings({ ...settings, libraryBackground: picked });
  };
  const blurPx = BLURS[settings.libraryBackgroundBlur ?? 0];
  const brightness = 1 - DARKENS[settings.libraryBackgroundDarken ?? 0];
  return (
    <fieldset className="view-fieldset m-0 grid min-w-0 gap-1.5 border-0 bg-transparent p-0 transition-opacity duration-150 disabled:opacity-40 in-[.view-options.sectioned]:py-0.5" disabled={disabled}>
      <div className="steam-row-line flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg p-2 transition-colors duration-180 in-[.view-section-body]:mr-0 in-[.view-section-body]:ml-1">
        <OptionText
          name={
            <span className="inline-flex items-center gap-1.5">
              <FileImage size={15} aria-hidden="true" className="shrink-0 text-muted" />
              <Trans comment="Setting: the picture shown behind the library's grid">Picture file</Trans>
              <LookDot keys={["libraryBackground"]} />
            </span>
          }
          description={
            name ?? (
              <Trans comment="Under the Picture file setting, while no picture is chosen">
                None chosen: uses the selected game's artwork. The List layout doesn't show it.
              </Trans>
            )
          }
        />
        <div className="music-buttons m-0 flex flex-none flex-wrap gap-2">
          <Button onClick={() => void choose()}>{picture ? <Trans>Change…</Trans> : <Trans>Choose a picture…</Trans>}</Button>
          {picture && (
            <Button onClick={() => setSettings({ ...settings, libraryBackground: undefined, libraryBackgroundEffect: "off" })}>
              <Trans comment="Button: no background music, or no background picture">Remove</Trans>
            </Button>
          )}
        </div>
      </div>
      {(
        [
          ["libraryBackgroundDarken", t({ message: "Darken", comment: "Setting under the library's background Picture: how dark it's made" }), <SunDim size={15} aria-hidden="true" />, [t`None`, t`Light`, t`Medium`, t`Strong`]],
          ["libraryBackgroundBlur", t({ message: "Blur", comment: "Setting under the library's background Picture: how blurred it is" }), <Droplets size={15} aria-hidden="true" />, [t`None`, t`Light`, t`Medium`, t`Strong`]],
        ] as const
      ).map(([key, label, icon, steps]) => (
        <div key={key} className='view-choice inline-choice -mx-2 flex min-w-0 flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 rounded-lg p-2 transition-[background-color,color] duration-180 hover:bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] in-[.view-section-body]:mr-0 in-[.view-section-body]:ml-1 in-[.view-section-body]:hover:bg-transparent in-[.view-options.sectioned]:m-0 in-[.view-options.sectioned]:bg-transparent in-[.view-options.sectioned]:px-2.5 in-[.view-options.sectioned]:py-2 in-[.view-options.sectioned]:hover:bg-black/18 in-[.view-options.sectioned]:[[data-theme="light"]_&]:hover:bg-[color-mix(in_srgb,var(--strong)_6%,transparent)] in-[.view-options.sectioned]:in-[fieldset:disabled]:hover:bg-transparent'>
          <span className="view-label with-icon inline-flex shrink-0 items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] text-text-3 uppercase [&>svg]:shrink-0">
            {icon}
            {label}
            <LookDot keys={[key]} />
          </span>
          <div className={SEG_CLASS} role="group" aria-label={label}>
            {steps.map((says, i) => (
              <button key={says} type="button" className={SEG_BTN_CLASS} aria-pressed={(settings[key] ?? 0) === i} onClick={() => setSettings({ ...settings, [key]: i })}>
                {says}
              </button>
            ))}
          </div>
        </div>
      ))}
      {url && broken !== url && (
        <div className="background-preview aspect-video w-[min(280px,100%)] overflow-hidden rounded-lg border border-line bg-bg">
          <img className={`block size-full object-cover${blurPx > 0 ? " scale-[1.06]" : ""}`} src={url} alt="" style={{ opacity: PICTURE_OPACITY, ...(blurPx > 0 || brightness < 1 ? { filter: `blur(${blurPx}px) brightness(${brightness})` } : {}) }} onError={() => setBroken(url)} />
        </div>
      )}
      {picture && (url === null || (url && broken === url)) && (
        <p className="job-error m-0 text-[13px] text-danger" role="status">
          <Trans>Quiver couldn't show that picture. It may have been moved or deleted.</Trans>
        </p>
      )}
    </fieldset>
  );
}
