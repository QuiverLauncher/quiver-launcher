/** The question about an app's save folder, after it closes (save-folder-ask.ts). TV mode's is tv/programs/SaveFolderPrompt.tsx. */
import { useEffect, useState } from "react";
import { FolderOpen, FolderSearch, Save } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { DIALOG_TITLE_CLASS, Dialog } from "./library";
import { native } from "./native";
import { SaveCorrectionForm } from "./save-correction-form";
import { confirmFolderLabel, savesFrom, useSaveFolderAnswers } from "./save-folder-ask";
import { useLauncher } from "./store";

const BUTTON =
  "inline-flex min-h-9 min-w-0 flex-1 basis-[160px] items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold hover:enabled:bg-field-hover hover:enabled:text-strong disabled:opacity-45";
const MAIN_BUTTON =
  "primary inline-flex min-h-9 min-w-0 flex-1 basis-[160px] items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold text-on-accent hover:enabled:bg-accent-hover disabled:opacity-45";

export function SaveFolderPrompt() {
  const { saveFolderAsk: asked } = useLauncher();
  const { busy, error, confirm, choose, notNow } = useSaveFolderAnswers(asked);
  /** Why a folder couldn't be opened. */
  const [unopened, setUnopened] = useState<string | null>(null);
  // Another app's question, or the same one's with other places.
  useEffect(() => setUnopened(null), [asked]);
  if (!asked) return null;
  const { name, info, of, chosen } = asked;
  if (chosen)
    return (
      <Dialog label={t`Save folder set`} onClose={chosen.close} keepsTab>
        <div className="save-folder-ask flex flex-col gap-3 px-6 pt-5 pb-6">
          <h2 className={DIALOG_TITLE_CLASS}>
            <Save size={18} aria-hidden="true" />
            <span>
              <Trans>Save folder set</Trans>
            </span>
          </h2>
          <p className="m-0 rounded-lg border border-line-strong px-3 py-2 font-mono text-[13px] text-strong select-text [overflow-wrap:anywhere]">{chosen.path}</p>
          <SaveCorrectionForm correction={chosen.correction} close={chosen.close} buttonClass={MAIN_BUTTON} />
        </div>
      </Dialog>
    );
  const found = info.places.length > 0;
  const title = found ? t`Is this where ${name} saves?` : t`Where does ${name} save?`;
  const open = (template: string) => {
    setUnopened(null);
    void native.savesOpen(of, template).catch((e) => setUnopened(String(e)));
  };
  const said = error ?? unopened;
  return (
    <Dialog label={title} onClose={notNow} keepsTab>
      <div className="save-folder-ask flex flex-col gap-3 px-6 pt-5 pb-6">
        <h2 className={DIALOG_TITLE_CLASS}>
          <Save size={18} aria-hidden="true" />
          <span>{title}</span>
        </h2>
        <p className="m-0 text-[13px] text-muted">
          {found ? (
            <Trans>Until you confirm, backups stay on this computer and aren&apos;t sent to your cloud saves or sync folder.</Trans>
          ) : (
            <Trans>Quiver didn&apos;t find a save folder, so these saves aren&apos;t backed up yet. If you haven&apos;t saved in the game, you can do this later from its Saves tab.</Trans>
          )}
        </p>
        {found && (
          <ul className="m-0 flex max-h-[240px] list-none flex-col gap-2 overflow-y-auto p-0">
            {info.places.map((place) => (
              <li key={place.template} className="rounded-lg border border-line-strong px-3 py-2">
                <span className="block font-mono text-[13px] text-strong select-text [overflow-wrap:anywhere]">{place.path || place.template}</span>
                <span className="mt-1 flex min-h-7 flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <span className="min-w-0 flex-1">
                    {savesFrom(info.from)} {!place.exists && <Trans>Not there yet. It&apos;s made when the app first saves.</Trans>}
                  </span>
                  {place.exists && (
                    <button
                      type="button"
                      className="inline-flex h-7 flex-none items-center gap-1.5 rounded-md bg-field px-2.5 text-xs font-medium text-fg hover:bg-field-hover hover:text-strong"
                      onClick={() => open(place.template)}
                    >
                      <FolderOpen size={13} aria-hidden="true" /> <Trans>Open folder</Trans>
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {said && (
          <p className="m-0 text-[13px] text-danger" role="alert">
            {said}
          </p>
        )}
        {found ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BUTTON} disabled={busy} onClick={choose}>
              <Trans>Choose another folder</Trans>
            </button>
            <button type="button" className={MAIN_BUTTON} disabled={busy} onClick={confirm}>
              {confirmFolderLabel(info.places.length)}
            </button>
            <button type="button" className={`${BUTTON} basis-full`} disabled={busy} onClick={notNow}>
              <Trans>Not now</Trans>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BUTTON} disabled={busy} onClick={notNow}>
              <Trans>Not now</Trans>
            </button>
            <button type="button" className={MAIN_BUTTON} disabled={busy} onClick={choose}>
              <FolderSearch size={14} aria-hidden="true" /> <Trans>Choose folder</Trans>
            </button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
