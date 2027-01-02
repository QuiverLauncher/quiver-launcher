/** The box to tell Quiver a suggested save folder was wrong (save-correction.ts), in the question and on the Saves tab. TV mode's is tv/programs/SaveCorrection.tsx. */
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { correctionLabel, correctionLead, correctionText, useCorrection, type SaveCorrection } from "./save-correction";

export function SaveCorrectionForm({ correction, close, buttonClass }: { correction: SaveCorrection; close: () => void; buttonClass: string }) {
  const { ticked, setTicked, sending, said, done } = useCorrection(correction, close);
  return (
    <div className="save-correction flex flex-col gap-2.5" role="group" aria-label={correctionLabel()}>
      {said ? (
        <p className={`m-0 text-[13px] ${said.error ? "text-danger" : "text-fg"}`} role={said.error ? "alert" : "status"}>
          {said.text}
        </p>
      ) : (
        <>
          <label className="flex w-fit cursor-pointer items-center gap-2 text-[13px] font-semibold text-strong">
            <input type="checkbox" checked={ticked} disabled={sending} onChange={(e) => setTicked(e.target.checked)} /> {correctionLabel()}
          </label>
          <p className="m-0 text-xs text-muted">{correctionLead(correction.report)}</p>
          <dl className="m-0 grid max-h-[200px] grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 overflow-y-auto text-xs">
            {correctionText(correction).map(({ label, values }) => (
              <div key={label} className="contents">
                <dt className="text-muted">{label}</dt>
                <dd className="m-0 flex flex-col font-mono text-fg select-text [overflow-wrap:anywhere]">
                  {values.map((value, i) => (
                    <span key={i} className="whitespace-break-spaces">{value}</span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <div className="flex">
        <button type="button" className={buttonClass} disabled={sending} onClick={done}>
          {sending ? t`Sending…` : <Trans>Done</Trans>}
        </button>
      </div>
    </div>
  );
}
