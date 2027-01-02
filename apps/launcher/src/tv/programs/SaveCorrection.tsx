/**
 * The folder the player chose, and the box to tell Quiver its suggestion was wrong (save-correction.ts), in TV mode:
 * after the question, and over the Saves drawer. Back closes it and sends nothing.
 */
import { useEffect, useRef, useState } from "react";
import { Check, Square, SquareCheck } from "lucide-react";
import { t } from "@lingui/core/macro";
import { correctionLabel, correctionLead, correctionText, useCorrection, type SaveCorrection as Correction } from "../../save-correction";
import { useInputHandler } from "../context";
import { LAYER } from "../input/router";
import { TV_ASSET_LIST, TV_DIALOG, TV_DIALOG_BACKDROP, TV_DIALOG_BODY, TV_DIALOG_LEAD, TV_DIALOG_LEAD_SMALL, TV_DIALOG_TITLE, TV_ERROR, tvAssetItemClass } from "../views/TvPrimitives";

export function SaveCorrection({ correction, path, close }: { correction: Correction; path: string; close: () => void }) {
  const { ticked, setTicked, sending, said, done } = useCorrection(correction, close);
  const textRef = useRef<HTMLDListElement>(null);
  const rows = [
    ...(said ? [] : [{ id: "tell", icon: ticked ? <SquareCheck aria-hidden="true" /> : <Square aria-hidden="true" />, label: correctionLabel(), run: () => void (!sending && setTicked(!ticked)) }]),
    { id: "done", icon: <Check aria-hidden="true" />, label: sending ? t`Sending…` : t`Done`, run: done },
  ];
  // On Done: a button pressed twice while choosing the folder ticks nothing.
  const [at, setAt] = useState<"tell" | "done">("done");
  useEffect(() => setAt("done"), [correction]);
  const focused = Math.max(0, rows.findIndex((row) => row.id === at));
  const move = (by: number) => setAt(rows[Math.max(0, Math.min(rows.length - 1, focused + by))]!.id as typeof at);

  useInputHandler(
    {
      onAction(action) {
        if (action === "left" || action === "right") textRef.current?.scrollBy({ top: action === "left" ? -120 : 120, behavior: "smooth" });
        else if (action === "up") move(-1);
        else if (action === "down") move(1);
        else if (action === "accept") rows[focused]?.run();
        else if (action === "back") close();
      },
      hints: () => [
        { action: "accept", label: t({ message: "Select", comment: "Controller hint in a TV mode drawer: picks the focused item" }) },
        { action: "back", label: t`Close` },
      ],
    },
    LAYER.dialog,
  );

  const title = t`Save folder set`;
  return (
    <div className={TV_DIALOG_BACKDROP} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.target === e.currentTarget && close()}>
      <section className={`${TV_DIALOG} tv-save-correction`}>
        <div className={TV_DIALOG_BODY}>
          <h2 className={TV_DIALOG_TITLE}>{title}</h2>
          <p className="m-0 font-mono text-sm text-strong [overflow-wrap:anywhere]">{path}</p>
          {said ? (
            <p className={said.error ? TV_ERROR : TV_DIALOG_LEAD} role={said.error ? "alert" : "status"}>
              {said.text}
            </p>
          ) : (
            <>
              <p className={TV_DIALOG_LEAD_SMALL}>{correctionLead(correction.report)}</p>
              <dl ref={textRef} className="m-0 grid max-h-[calc(var(--u)*200)] grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1 overflow-y-auto text-[calc(var(--u)*13)] [scrollbar-width:none]">
                {correctionText(correction).map(({ label, values }) => (
                  <div key={label} className="contents">
                    <dt className="text-muted">{label}</dt>
                    <dd className="m-0 flex flex-col font-mono text-strong [overflow-wrap:anywhere]">
                      {values.map((value, i) => (
                        <span key={i} className="whitespace-break-spaces">{value}</span>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          <ul className={TV_ASSET_LIST}>
            {rows.map((row, i) => (
              <li
                key={row.id}
                {...(row.id === "tell" ? { role: "checkbox", "aria-checked": ticked } : {})}
                className={tvAssetItemClass(i === focused)}
                onMouseMove={() => setAt(row.id as typeof at)}
                onClick={row.run}
              >
                {row.icon}
                <span>{row.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
