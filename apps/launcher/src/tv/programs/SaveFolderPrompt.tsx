/**
 * The question about an app's save folder (save-folder-ask.ts) in TV mode, with the controller: back is "Not now".
 * Choosing a folder opens TV mode's own file browser (picker.rs, TvFileBrowser.tsx). The desktop's is
 * save-folder-prompt.tsx.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CircleCheck, Clock, FolderSearch } from "lucide-react";
import { t } from "@lingui/core/macro";
import { useLauncher } from "../../store";
import { confirmFolderLabel, savesFrom, useSaveFolderAnswers } from "../../save-folder-ask";
import { useInputHandler } from "../context";
import { LAYER } from "../input/router";
import { SaveCorrection } from "./SaveCorrection";
import {
  TV_ASSET_LIST,
  TV_DIALOG,
  TV_DIALOG_BACKDROP,
  TV_DIALOG_BODY,
  TV_DIALOG_LEAD,
  TV_DIALOG_TITLE,
  TV_ERROR,
  tvAssetItemClass,
} from "../views/TvPrimitives";

export function SaveFolderPrompt() {
  const { saveFolderAsk: asked } = useLauncher();
  const { error, confirm, choose, notNow } = useSaveFolderAnswers(asked);
  const [index, showIndex] = useState(0);
  const atRef = useRef(0);
  const placesRef = useRef<HTMLUListElement>(null);
  const places = asked?.info.places ?? [];
  const found = places.length > 0;
  const rows: { id: string; icon: ReactNode; label: string; run: () => void }[] = [
    ...(found ? [{ id: "use", icon: <CircleCheck aria-hidden="true" />, label: confirmFolderLabel(places.length), run: () => void confirm() }] : []),
    { id: "choose", icon: <FolderSearch aria-hidden="true" />, label: found ? t`Choose another folder…` : t`Choose folder…`, run: () => void choose() },
    { id: "not-now", icon: <Clock aria-hidden="true" />, label: t`Not now`, run: notNow },
  ];
  const setIndex = (i: number) => {
    atRef.current = Math.max(0, Math.min(rows.length - 1, i));
    showIndex(atRef.current);
  };
  useEffect(() => {
    atRef.current = 0;
    showIndex(0);
  }, [asked]);

  useInputHandler(
    {
      onAction(action) {
        // More places than fit: left and right move through them, up and down through the answers.
        if (action === "left" || action === "right") placesRef.current?.scrollBy({ top: action === "left" ? -120 : 120, behavior: "smooth" });
        else if (action === "up") setIndex(atRef.current - 1);
        else if (action === "down") setIndex(atRef.current + 1);
        else if (action === "accept") rows[atRef.current]?.run();
        else if (action === "back") notNow();
      },
      hints: () => [
        { action: "accept", label: t({ message: "Select", comment: "Controller hint in a TV mode drawer: picks the focused item" }) },
        { action: "back", label: t`Not now` },
      ],
    },
    LAYER.dialog,
    Boolean(asked && !asked.chosen),
  );

  if (!asked) return null;
  if (asked.chosen) return <SaveCorrection {...asked.chosen} />;
  const { name, info } = asked;
  const title = found ? t`Is this where ${name} saves?` : t`Where does ${name} save?`;
  return (
    <div
      className={TV_DIALOG_BACKDROP}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) notNow();
      }}
    >
      <section className={`${TV_DIALOG} tv-save-folder`}>
        <div className={TV_DIALOG_BODY}>
          <h2 className={TV_DIALOG_TITLE}>{title}</h2>
          <p className={TV_DIALOG_LEAD}>
            {found ? t`Until you confirm, backups stay on this computer.` : t`Quiver didn't find a save folder, so these saves aren't backed up yet.`}
          </p>
          {found && (
            <ul ref={placesRef} className="m-0 flex max-h-[calc(var(--u)*200)] list-none flex-col gap-2 overflow-y-auto rounded-lg border border-white/12 px-3 py-2.5 [scrollbar-width:none]">
              {places.map((place) => (
                <li key={place.template} className="font-mono text-sm text-strong [overflow-wrap:anywhere]">
                  {place.path || place.template}
                </li>
              ))}
              <li className="text-[calc(var(--u)*13)] text-muted">{savesFrom(info.from)}</li>
            </ul>
          )}
          {error && (
            <p className={TV_ERROR} role="alert">
              {error}
            </p>
          )}
          <ul className={TV_ASSET_LIST}>
            {rows.map((row, i) => (
              <li key={row.id} className={tvAssetItemClass(i === index)} onMouseMove={() => setIndex(i)} onClick={row.run}>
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
