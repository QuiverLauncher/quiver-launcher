/**
 * Choosing a file or a folder in Steam's Game Mode (picker.rs): GTK's
 * dialog there is a desktop window that a controller can't get around and
 * a trackpad's clicks miss, so the launcher asks here instead, as any other
 * of its dialogs. Places to start from (home, Downloads, a microSD card),
 * Up, a row for each folder (and file, for a program), and Choose this
 * folder or Cancel; B cancels.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, File, Folder, FolderCheck, FolderOpen } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { native, type Listing, type PickAsk } from "./native";
import { closesOutside } from "./overlay";
import { TvFileBrowser } from "./tv/views/TvFileBrowser";

/** Answers the pickers' questions one at a time, in the order they came; `onAsking` hears whether one is open. */
export function FilePicker({ tv = false, onAsking }: { tv?: boolean; onAsking?: (asking: boolean) => void }) {
  const [asks, setAsks] = useState<PickAsk[]>([]);
  useEffect(() => {
    const off = native.onPick((ask) => setAsks((q) => [...q, ask]));
    return () => void off.then((stop) => stop());
  }, []);
  const ask = asks[0];
  const asking = Boolean(ask);
  // As the browser goes, not some time after (useEffect): TV mode gives the controls back to the dialog under it on
  // hearing this, and a press in between would be dropped.
  useLayoutEffect(() => onAsking?.(asking), [asking, onAsking]);
  if (!ask) return null;
  const done = (path: string | null) => {
    void native.picked(ask.id, path);
    setAsks((q) => q.slice(1));
  };
  return tv ? <TvFileBrowser key={ask.id} ask={ask} onDone={done} /> : <Browser key={ask.id} ask={ask} onDone={done} />;
}

function Browser({ ask, onDone }: { ask: PickAsk; onDone: (path: string | null) => void }) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const go = (path: string | null) =>
    native.browse(path).then(
      (l) => (setListing(l), setProblem(null)),
      (e) => setProblem(String(e)),
    );
  useEffect(() => void go(ask.dir ?? null), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onDone(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDone]);
  // Each folder opened starts on its first row, so the d-pad goes down it.
  useEffect(() => list.current?.querySelector<HTMLElement>(".file-picker-list button, .file-picker-up")?.focus(), [listing?.path]);
  const sep = listing?.path.includes("\\") ? "\\" : "/";
  const inside = (name: string) => (listing!.path.endsWith(sep) ? listing!.path + name : listing!.path + sep + name);
  const wanted = (name: string) => !ask.extensions.length || ask.extensions.includes(name.split(".").pop()?.toLowerCase() ?? "");
  const shown = listing?.entries.filter((e) => e.folder || (!ask.folder && wanted(e.name))) ?? [];
  return (
    <div className="overlay fixed inset-0 z-1002 flex items-center justify-center bg-overlay pt-[calc(24px+var(--safe-top))] pr-[calc(24px+var(--safe-right))] pl-[calc(24px+var(--safe-left))] pb-[calc(24px+max(var(--safe-bottom),var(--pad-hints,0px),var(--steam-keyboard,0px)))] [@media(max-height:500px)]:pt-[calc(10px+var(--safe-top))] [@media(max-height:500px)]:pb-[calc(10px+max(var(--safe-bottom),var(--pad-hints,0px),var(--steam-keyboard,0px)))]" {...closesOutside(() => onDone(null))}>
      <section
        className="detail choose file-picker relative max-h-full min-w-0 max-w-full w-[min(640px,100%)] overflow-auto overscroll-contain rounded-xl border border-line bg-raised text-sm leading-normal text-fg shadow-[var(--shadow-dialog)] [overflow-wrap:anywhere]"
        role="dialog"
        aria-label={ask.title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="detail-body flex flex-col gap-3 px-6 pt-5 pb-6" ref={list}>
          <h2 className="m-0 inline-flex items-center gap-2 text-lg font-semibold text-strong">
            {ask.folder ? <FolderOpen size={20} className="text-accent" aria-hidden="true" /> : <File size={20} className="text-accent" aria-hidden="true" />}
            {ask.title}
          </h2>
          {listing && listing.places.length > 0 && (
            <div className="row file-picker-places flex flex-wrap items-center gap-2" role="group" aria-label={t`Places`}>
              {listing.places.map((place) => (
                <button
                  key={place.path}
                  className={
                    place.path === listing.path
                      ? "chosen inline-flex min-h-9 flex-[0_1_auto] items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold text-on-accent"
                      : "inline-flex min-h-9 flex-[0_1_auto] items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
                  }
                  onClick={() => void go(place.path)}
                >
                  {place.name}
                </button>
              ))}
            </div>
          )}
          {listing && (
            <div className="file-picker-path flex min-w-0 items-center gap-2.5 text-xs text-muted">
              <button
                className="file-picker-up inline-flex min-h-9 flex-none items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold hover:enabled:bg-field-hover hover:enabled:text-strong"
                disabled={!listing.parent}
                onClick={() => void go(listing.parent ?? null)}
              >
                <ArrowUp size={15} aria-hidden="true" /> <Trans comment="Goes to the folder around the one shown">Up</Trans>
              </button>
              <span className="min-w-0 [overflow-wrap:anywhere]">{listing.path}</span>
            </div>
          )}
          {listing && (
            <ul className="file-picker-list m-0 grid max-h-[min(46vh,360px)] list-none gap-1 overflow-auto p-0" aria-label={t`In this folder`}>
              {shown.map((entry) => (
                <li key={entry.name}>
                  <button
                    className="flex min-h-9 w-full items-center justify-start gap-2.5 rounded-lg bg-field px-3 py-[9px] text-left text-[13px] font-normal hover:bg-field-hover hover:text-strong"
                    onClick={() => (entry.folder ? void go(inside(entry.name)) : onDone(inside(entry.name)))}
                  >
                    {entry.folder ? <Folder size={16} aria-hidden="true" className="flex-none text-accent" /> : <File size={16} aria-hidden="true" className="flex-none text-accent" />}
                    <span className="min-w-0 [overflow-wrap:anywhere]">{entry.name}</span>
                  </button>
                </li>
              ))}
              {!shown.length && (
                <li className="muted px-3 py-[9px] text-[13px] text-muted">{ask.folder ? t`No folders in here.` : t`Nothing to choose in this folder.`}</li>
              )}
            </ul>
          )}
          {problem && (
            <p className="job-error text-[13px] text-danger" role="status">
              {problem}
            </p>
          )}
          <div className="row flex flex-wrap items-center gap-2">
            {ask.folder && listing && (
              <button
                className="primary inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold text-on-accent hover:bg-accent-hover"
                onClick={() => onDone(listing.path)}
              >
                <FolderCheck size={16} aria-hidden="true" />
                <Trans>Choose this folder</Trans>
              </button>
            )}
            <button
              className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
              onClick={() => onDone(null)}
            >
              <Trans>Cancel</Trans>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
