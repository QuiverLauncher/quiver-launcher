/**
 * Downloads: Quiver Launcher update (when available), Update all (when games have updates), then what's
 * downloading, waiting, failed, and finished this session. A updates Quiver, plays a finished game, or
 * retries a failed one; Y opens release notes or game details; X updates all, puts off Quiver's update, or (held)
 * cancels a download.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowUpCircle, CheckCircle2, Clock, Download, RefreshCw } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { SourcedImage, cardSources } from "@quiverlauncher/ui";
import { Markdown } from "@quiverlauncher/ui/markdown";
import { useTv, useInputHandler } from "../context";
import type { TvApp } from "../bridge";
import type { InputAction } from "../input/actions";
import { LAYER, type ButtonHint } from "../input/router";
import { native, type LauncherUpdate } from "../../native";
import { useLauncher } from "../../store";
import { useLauncherUpdate } from "../../update";
import { versionLabel } from "../../versions";
import { glideIntoView } from "./glide";
import { CANCEL_HOLD_MS, HINT, cancellable, useTileActions, type Back } from "./tileActions";
import { downloadRows, type DownloadRow } from "./lists";
import { TV_DIALOG, TV_DIALOG_BACKDROP, TV_DIALOG_BODY, TV_DIALOG_TITLE, TV_EMPTY, TV_PROGRESS_BAR } from "./TvPrimitives";

/** "Finished this session" counts from when the launcher started. */
const SESSION_START = Date.now();

type TvDownloadRow = { kind: "launcherUpdate"; update: LauncherUpdate } | DownloadRow;

type Props = {
  active?: boolean;
  onTopEdge?: () => void;
  onPointerFocus?: () => void;
  onFocus: (app: TvApp | null) => void;
  onGlobal: (action: InputAction, repeat?: boolean) => boolean;
  back?: Back;
  onDetails: (app: TvApp) => void;
};

/** TV-scaled What's new dialog for a Quiver Launcher update, scrollable with D-pad and right stick. */
function TvLauncherNotes({
  update,
  installing,
  onInstall,
  onClose,
}: {
  update: LauncherUpdate;
  installing: boolean;
  onInstall: () => void;
  onClose: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const ver = versionLabel(update.version);

  useEffect(() => {
    const onFast = (e: Event) => {
      const dir = (e as CustomEvent<number>).detail > 0 ? 1 : -1;
      scrollRef.current?.scrollBy({ top: dir * 280, behavior: "smooth" });
    };
    const onTop = () => scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    window.addEventListener("quiver-tv-fast-scroll", onFast);
    window.addEventListener("quiver-tv-top", onTop);
    return () => {
      window.removeEventListener("quiver-tv-fast-scroll", onFast);
      window.removeEventListener("quiver-tv-top", onTop);
    };
  }, []);

  useInputHandler(
    {
      onAction(action) {
        if (action === "up") scrollRef.current?.scrollBy({ top: -180, behavior: "smooth" });
        else if (action === "down") scrollRef.current?.scrollBy({ top: 180, behavior: "smooth" });
        else if (action === "accept" && !installing) {
          onClose();
          onInstall();
        } else if (action === "back") onClose();
      },
      hints: () => [
        ...(!installing
          ? [{ action: "accept" as const, label: update.manual ? t`View on GitHub` : t`Update now` }]
          : []),
        { action: "back", label: t`Close` },
      ],
    },
    LAYER.dialog,
  );

  return (
    <div
      className={TV_DIALOG_BACKDROP}
      role="dialog"
      aria-modal="true"
      aria-label={t`What's new in Quiver Launcher ${ver}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className={`${TV_DIALOG} tv-launcher-notes flex max-h-[82vh] w-[min(calc(var(--u)*820),92vw)] flex-col`}>
        <div className={`${TV_DIALOG_BODY} flex min-h-0 flex-1 flex-col gap-4`}>
          <h2 className={TV_DIALOG_TITLE}>
            <ArrowUpCircle className="text-accent" aria-hidden="true" />
            <span>{t`Quiver Launcher ${ver}`}</span>
          </h2>
          <div
            ref={scrollRef}
            className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-white/10 bg-[#0b101899] px-5 py-4 text-[calc(var(--u)*14)] leading-relaxed text-text-2 [scrollbar-width:none]"
          >
            <Markdown text={update.notes} />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              className="cursor-pointer rounded-xl border border-white/14 bg-white/8 px-4 py-2 text-sm font-semibold text-strong transition-colors hover:bg-white/14"
              onClick={onClose}
            >
              <Trans>Close</Trans>
            </button>
            {!installing && (
              <button
                type="button"
                className="cursor-pointer rounded-xl border-0 bg-accent px-4 py-2 text-sm font-bold text-on-accent transition-colors hover:bg-accent-hover"
                onClick={() => {
                  onClose();
                  onInstall();
                }}
              >
                {update.manual ? <Trans>View on GitHub</Trans> : <Trans>Update now</Trans>}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function statusOf(row: Extract<DownloadRow, { kind: "app" }>) {
  const { app, status } = row;
  if (status === "active") {
    if (app.phase === "installing") return t`Installing…`;
    // Behind others while Settings' Downloads at once is reached.
    if (app.phase === "waiting") return t`Waiting its turn`;
    if (app.progress === null) return t`Downloading…`;
    const percent = Math.round(app.progress * 100);
    return t`Downloading ${percent}%`;
  }
  if (status === "queued") return t`Waiting for the download ahead`;
  if (status === "failed") return app.error ?? t({ message: "Failed", comment: "A download that didn't finish, when there's no message saying why" });
  if (app.keptSetup) {
    const version = versionLabel(app.keptSetup);
    return t`Downloaded ${version}, but its setup hasn't run yet`;
  }
  const version = app.installedLabel;
  if (!version) return t`Installed, version unknown`;
  return t({ message: `Installed ${version}`, comment: "A finished download: the version now installed, as in Installed v1.2" });
}

function hintsFor(row: TvDownloadRow | undefined, launcherInstalling: boolean, back?: Back): ButtonHint[] {
  const hints: ButtonHint[] = [];
  if (row?.kind === "launcherUpdate") {
    if (!launcherInstalling) {
      hints.push({ action: "accept", label: row.update.manual ? t`View on GitHub` : t`Update now` });
      hints.push({ action: "secondary", label: t({ message: "Remind me in 7 days", comment: "Button: puts off Quiver Launcher's own update for 7 days" }) });
    }
    if (row.update.notes) hints.push({ action: "details", label: t`What's new` });
  } else if (row?.kind === "updateAll") hints.push({ action: "secondary", label: t`Update all` });
  else if (row?.kind === "app" && row.app.waits && (row.status === "done" || row.status === "failed")) hints.push({ action: "accept", label: t`Run its setup` });
  else if (row?.status === "done") hints.push({ action: "accept", label: HINT.play() });
  else if (row?.status === "failed") {
    hints.push({ action: "accept", label: row.app.installedVersion ? HINT.play() : HINT.retry() });
    // An update that didn't install: X tries it again.
    if (row.app.state === "updateAvailable") hints.push({ action: "secondary", label: HINT.retry() });
  }
  else if (row?.kind === "app" && cancellable(row.app)) hints.push({ action: "secondary", label: HINT.cancel(), hold: true });
  if (row?.kind === "app") hints.push({ action: "details", label: HINT.details() });
  if (back) hints.push({ action: "back", label: back.label });
  return hints;
}

export function Downloads({ active = true, onTopEdge, onPointerFocus, onFocus, onGlobal, back, onDetails }: Props) {
  const { bridge, settings } = useTv();
  const actions = useTileActions(() => {});
  const { runKeptSetup } = useLauncher();
  const { available: launcherUpdate, installing: launcherInstalling, error: launcherError, install: installLauncherUpdate, remindLater } = useLauncherUpdate();
  const [notesOpen, setNotesOpen] = useState(false);

  const rows: TvDownloadRow[] = useMemo(
    () => [
      ...(launcherUpdate ? [{ kind: "launcherUpdate" as const, update: launcherUpdate }] : []),
      ...downloadRows(bridge.apps, SESSION_START),
    ],
    [launcherUpdate, bridge.apps],
  );
  // Focus follows the row's app, not its place: rows move as downloads finish.
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const keyOf = (r: TvDownloadRow) => (r.kind === "launcherUpdate" ? "launcherUpdate" : r.kind === "updateAll" ? "updateAll" : r.app.id);
  const found = rows.findIndex((r) => keyOf(r) === focusKey);
  const index = found >= 0 ? found : 0;
  const row = rows[index];
  const app = row?.kind === "app" ? row.app : null;

  useEffect(() => onFocus(app), [app, onFocus]);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (list.current) glideIntoView(list.current, list.current.querySelector(".tv-dl-row.focused"), settings.reduceMotion);
  }, [index, settings.reduceMotion]);

  const runLauncherUpdate = (u: LauncherUpdate) => {
    if (launcherInstalling) return;
    if (u.manual) void native.openUrl(u.url);
    else void installLauncherUpdate(u.version);
  };

  /** Puts Quiver's update off. The focus goes to the row after it, or with none left, up to the Downloads tab. */
  const putOffLauncherUpdate = () => {
    if (launcherInstalling) return;
    remindLater();
    setFocusKey(rows[1] ? keyOf(rows[1]) : null);
    if (!rows[1]) onTopEdge?.();
  };

  const move = (to: number) => rows[to] && setFocusKey(keyOf(rows[to]));
  const act = (r: TvDownloadRow | undefined, action: InputAction) => {
    if (!r) return;
    if (r.kind === "launcherUpdate") {
      if (action === "accept") runLauncherUpdate(r.update);
      else if (action === "secondary") putOffLauncherUpdate();
      else if (action === "details" && r.update.notes) setNotesOpen(true);
    } else if (r.kind === "updateAll") {
      if (action === "secondary" || action === "accept") actions.updateAll(r.apps);
    } else if (action === "accept" && (r.status === "done" || r.status === "failed")) r.app.waits ? void runKeptSetup(r.app.id) : actions.primary(r.app);
    else if (action === "secondary" && r.status === "failed" && r.app.state === "updateAvailable") actions.update(r.app);
    else if (action === "details") onDetails(r.app);
  };

  useInputHandler({
    onAction(action, repeat) {
      if (onGlobal(action, repeat)) return;
      if (action === "up") {
        if (index === 0 || !rows.length) onTopEdge?.();
        else move(index - 1);
      } else if (action === "down") move(index + 1);
      else if (action === "back") back?.go();
      else act(row, action);
    },
    holdFor: (action) => (action === "secondary" && row?.kind === "app" && cancellable(row.app) ? CANCEL_HOLD_MS : undefined),
    holdTarget: () => app?.id,
    onHold: (action) => action === "secondary" && actions.cancel(app),
    hints: () => hintsFor(row, Boolean(launcherInstalling), back),
  }, undefined, active && !notesOpen);

  if (!rows.length) {
    return (
      <div className={TV_EMPTY}>
        <h2>
          <Trans>Nothing downloading</Trans>
        </h2>
        <p>
          <Trans>Games you get in Discover, and updates, download here.</Trans>
        </p>
      </div>
    );
  }

  const rowCls = (focused: boolean) =>
    `flex flex-none items-center gap-4 rounded-[calc(var(--u)*10)] border border-white/7 px-4 py-2.5 transition-[background-color,box-shadow] duration-140 [.tv-root.tv-pointer_&]:cursor-pointer ${
      focused ? "focused bg-white/10 shadow-[0_0_0_calc(var(--u)*2)_#fff,0_0_calc(var(--u)*22)_var(--tv-glow)]" : "bg-white/4"
    }`;

  return (
    <>
      <div className="tv-downloads flex h-full flex-col gap-2 overflow-y-auto px-[calc(var(--u)*120)] py-6 [scrollbar-width:none]" ref={list}>
        {rows.map((r, i) => {
          const focused = active && !notesOpen && i === index;
          const click = () => {
            if (!active) onPointerFocus?.();
            move(i);
            act(r, r.kind === "updateAll" ? "secondary" : "accept");
          };
          if (r.kind === "launcherUpdate") {
            const ver = versionLabel(r.update.version);
            const pct = launcherInstalling?.total ? Math.min(100, Math.floor((launcherInstalling.done / launcherInstalling.total) * 100)) : null;
            return (
              <div
                key="launcherUpdate"
                className={`tv-dl-row launcher-update ${rowCls(focused)} border-accent/30 bg-accent/10`}
                onMouseMove={() => move(i)}
                onClick={click}
              >
                <span className="tv-dl-icon grid size-11 flex-none place-items-center rounded-lg bg-accent/18 text-accent [&>svg]:size-7">
                  <ArrowUpCircle aria-hidden="true" />
                </span>
                <span className="tv-dl-text flex min-w-0 flex-1 flex-col gap-[calc(var(--u)*5)] [&>strong]:truncate [&>strong]:text-base">
                  <strong>{t`Quiver Launcher ${ver}`}</strong>
                  <span className={`tv-dl-status inline-flex items-center gap-1.5 text-[calc(var(--u)*13)] [&>svg]:size-3.5 ${launcherError ? "text-[#f3c2bc]" : "text-muted"}`}>
                    {launcherInstalling ? (
                      <>
                        <Download aria-hidden="true" />
                        {pct !== null ? t`Downloading ${pct}%` : t`Installing update…`}
                      </>
                    ) : launcherError ? (
                      <>
                        <AlertTriangle aria-hidden="true" />
                        {launcherError}
                      </>
                    ) : r.update.manual ? (
                      <Trans>Available on GitHub</Trans>
                    ) : (
                      <Trans>Update available</Trans>
                    )}
                  </span>
                  {launcherInstalling && (
                    <span className={`tv-dl-progress h-1.5 overflow-hidden rounded-full bg-white/8${pct === null ? " indeterminate" : ""}`}>
                      <i
                        className={`${TV_PROGRESS_BAR}${pct === null ? " animate-[tv-slide_1.2s_ease-in-out_infinite]" : ""}`}
                        style={{ width: `${pct ?? 30}%` }}
                      />
                    </span>
                  )}
                </span>
                <span className="tv-dl-version text-[calc(var(--u)*13)] font-bold text-accent">{ver}</span>
              </div>
            );
          }
          if (r.kind === "updateAll") {
            const count = r.apps.length;
            return (
              <div key="updateAll" className={`tv-dl-row update-all ${rowCls(focused)}`} onMouseMove={() => move(i)} onClick={click}>
                <span className="tv-dl-icon grid size-11 flex-none place-items-center text-accent [&>svg]:size-7">
                  <RefreshCw aria-hidden="true" />
                </span>
                <span className="tv-dl-text flex min-w-0 flex-1 flex-col gap-[calc(var(--u)*5)] [&>strong]:truncate [&>strong]:text-base">
                  <strong>
                    <Trans>Update all</Trans>
                  </strong>
                  <span className="text-[calc(var(--u)*13)] text-muted">{plural(count, { one: "# game has an update", other: "# games have updates" })}</span>
                </span>
              </div>
            );
          }
          const Icon = r.status === "done" ? CheckCircle2 : r.status === "failed" ? AlertTriangle : r.status === "queued" ? Clock : Download;
          return (
            <div key={r.app.id} className={`tv-dl-row ${r.status} ${rowCls(focused)}`} onMouseMove={() => move(i)} onClick={click}>
              {r.app.art.capsule ? (
                <SourcedImage key={r.app.art.capsule} className="tv-dl-art pointer-events-none h-[calc(var(--u)*66)] w-11 flex-none rounded-[calc(var(--u)*5)] bg-[#1a2130] object-cover" sources={cardSources(r.app.art.capsule, "96px")} alt="" onFail={() => {}} />
              ) : (
                <span className="tv-dl-art h-[calc(var(--u)*66)] w-11 flex-none rounded-[calc(var(--u)*5)] bg-[#1a2130]" />
              )}
              <span className="tv-dl-text flex min-w-0 flex-1 flex-col gap-[calc(var(--u)*5)] [&>strong]:truncate [&>strong]:text-base">
                <strong>{r.app.title}</strong>
                <span
                  className={`tv-dl-status inline-flex items-center gap-1.5 text-[calc(var(--u)*13)] [&>svg]:size-3.5 ${
                    r.status === "done" ? "text-green" : r.status === "failed" ? "text-[#f3c2bc]" : "text-muted"
                  }`}
                >
                  <Icon aria-hidden="true" />
                  {statusOf(r)}
                </span>
                {r.status === "active" && (
                  <span className={`tv-dl-progress h-1.5 overflow-hidden rounded-full bg-white/8${r.app.progress === null ? " indeterminate" : ""}`}>
                    <i
                      className={`${TV_PROGRESS_BAR}${r.app.progress === null ? " animate-[tv-slide_1.2s_ease-in-out_infinite]" : ""}`}
                      style={{ width: `${(r.app.progress ?? 0.3) * 100}%` }}
                    />
                  </span>
                )}
              </span>
              {r.app.latestVersion && <span className="tv-dl-version text-[calc(var(--u)*13)] font-semibold text-[#5c6879]">{versionLabel(r.app.latestVersion)}</span>}
            </div>
          );
        })}
      </div>
      {notesOpen && launcherUpdate && (
        <TvLauncherNotes
          update={launcherUpdate}
          installing={Boolean(launcherInstalling)}
          onInstall={() => runLauncherUpdate(launcherUpdate)}
          onClose={() => setNotesOpen(false)}
        />
      )}
    </>
  );
}
