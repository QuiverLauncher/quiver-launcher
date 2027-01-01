/**
 * Play, through the update policy: straight in, or the update prompt
 * (Update & play, Play without updating, Skip this version, Cancel), or updating
 * first with its progress (B stops the game starting; the download carries on,
 * as upstream can't stop one), and if the update fails, playing the version
 * already installed. While the launcher is still finding out whether a newer release is an update here (just after it
 * starts, mostly), Play waits a moment for the answer, then goes on without it; whatever the player does meanwhile
 * calls it off.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { AlertTriangle, ArrowUpCircle } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { SourcedImage, heroSources } from "@quiverlauncher/ui";
import { useTv, useInputHandler } from "../context";
import type { TvApp } from "../bridge";
import type { Bridge } from "../useBridge";
import type { TvSettings } from "../settings";
import type { InputAction } from "../input/actions";
import type { InputGate } from "../input/gate";
import { LAYER, type ButtonHint, type InputRouter } from "../input/router";
import { versionLabel } from "../../versions";
import { Glyph } from "../views/Glyph";
import { GameLogo } from "../views/GameHeader";
import { HINT } from "../views/tileActions";
import {
  TV_DIALOG,
  TV_DIALOG_BACKDROP,
  TV_DIALOG_BODY_AFTER_BANNER,
  TV_DIALOG_BUTTON,
  TV_DIALOG_BUTTONS,
  TV_DIALOG_BUTTON_PRIMARY,
  TV_DIALOG_LEAD,
  TV_DIALOG_LEAD_SMALL,
  TV_DIALOG_TITLE,
  TV_PROGRESS_BAR,
} from "../views/TvPrimitives";
import { onMovedOn } from "./movedOn";
import { CHECK_WAIT_MS, afterCheck, decide, noteLines, updateMatters } from "./policy";

type Flow =
  | { kind: "ask"; app: TvApp; notes: string[] }
  | { kind: "updating"; id: string }
  /** The wait for its check, or its update, is over: on to starting it, or to what Play does with what is known now. */
  | { kind: "settled"; id: string; start: boolean; retried?: boolean }
  | { kind: "failed"; app: TvApp; error: string }
  | null;

const bare = (version = "") => version.trim().replace(/^v/i, "");

export function usePlayFlow({ bridge, settings, router, gate, inGame, asking, launch, decline }: { bridge: Bridge; settings: TvSettings; router: InputRouter; gate: InputGate; inGame: boolean; asking: boolean; launch: (id: string) => void; decline: (id: string, version: string) => void }) {
  const [flow, setFlowState] = useState<Flow>(null);
  // Async steps check the flow is still theirs: the player may have backed out meanwhile.
  const current = useRef<Flow>(null);
  const setFlow = (next: Flow) => setFlowState((current.current = next));
  /** Backed out of: drawn at once, or the next press goes to the dialog that was there. */
  const close = () => flushSync(() => setFlow(null));
  const latest = useRef({ bridge, settings });
  latest.current = { bridge, settings };

  async function updateThenLaunch(app: TvApp) {
    const mine: Flow = { kind: "updating", id: app.id };
    setFlow(mine);
    const outcome = await latest.current.bridge.updateAndWait(app.id);
    if (current.current !== mine) return;
    if (typeof outcome === "object") setFlow({ kind: "failed", app, error: outcome.error });
    else if (outcome === "installed" || outcome === "unchanged" || outcome === "needs-choice") setFlow({ kind: "settled", id: app.id, start: outcome !== "needs-choice" });
    // The player's own no to the update: nothing was installed, and nothing starts.
    else setFlow(null);
  }

  /** Stops listening for what calls off the Play that waits for its game's update check. */
  const waiting = useRef<() => void>(null);
  const stopWaiting = () => {
    waiting.current?.();
    waiting.current = null;
  };
  const callOff = () => {
    stopWaiting();
    if (current.current?.kind === "settled") setFlow(null);
  };
  // A question opened over it meanwhile.
  useEffect(() => {
    if (asking) callOff();
  }, [asking]); // eslint-disable-line react-hooks/exhaustive-deps
  // Another game started, or TV mode was left: whatever this was about to start doesn't.
  const drop = () => {
    stopWaiting();
    if (current.current) setFlow(null);
  };
  useEffect(() => {
    if (inGame) drop();
  }, [inGame]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => drop, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The check or the update is over. As a state of its own, it's drawn with what they changed in the launcher, so what
  // happens next goes by that, not by how things were a render ago.
  useEffect(() => {
    if (flow?.kind !== "settled" || current.current !== flow) return;
    const app = bridge.apps.find((a) => a.id === flow.id);
    // An update that ended as this was drawn: how it ended is in the next one.
    const stale = app?.state === "updating" && !bridge.updatingNow(flow.id);
    if (stale && !flow.retried) return setFlow({ ...flow, retried: true });
    stopWaiting();
    setFlow(null);
    // Still said to be updating, with no update known: nothing starts, and the player can go on.
    if (stale) return;
    if (flow.start) return launch(flow.id);
    if (!app || !bridge.input.installs[flow.id]) return;
    // The launcher found the update and installs it by itself: the game starts after that.
    if (bridge.updatingNow(flow.id)) void updateThenLaunch(app);
    else go(app);
  }, [flow]); // eslint-disable-line react-hooks/exhaustive-deps

  /** The last wait's end: Play pressed again on its game goes on with the same wait. */
  const lastWait = useRef({ id: "", end: 0 });

  function play(id: string) {
    callOff();
    const { bridge, settings } = latest.current;
    const app = bridge.apps.find((a) => a.id === id);
    if (!app) return;
    if (!updateMatters(app, settings.updateBehavior) || !bridge.checkingUpdate(id)) return go(app);
    const now = performance.now();
    if (lastWait.current.id !== id || lastWait.current.end <= now) lastWait.current = { id, end: now + CHECK_WAIT_MS };
    const stopCheck = afterCheck(
      () => latest.current.bridge.checkingUpdate(id),
      lastWait.current.end,
      () => setFlow({ kind: "settled", id, start: false }),
    );
    const stopListening = onMovedOn(router, gate, callOff);
    waiting.current = () => (stopCheck(), stopListening());
  }

  function go(app: TvApp) {
    const { bridge, settings } = latest.current;
    const id = app.id;
    const decision = decide(app, settings.updateBehavior);
    if (decision === "launch") return launch(id);
    if (decision === "update") return void updateThenLaunch(app);
    setFlow({ kind: "ask", app, notes: [] });
    // The offered version's notes, when the site has them: never another's.
    if (app.slug)
      void bridge
        .history(app.slug)
        .then((page) => {
          const release = page.items.find((r) => bare(r.version) === bare(app.latestVersion));
          const now = current.current;
          if (now?.kind === "ask" && now.app.id === id) setFlow({ ...now, notes: noteLines(release?.notes) });
        })
        .catch(() => {});
  }

  const ui =
    flow?.kind === "ask" ? (
      <UpdatePrompt
        app={flow.app}
        notes={flow.notes}
        onChoice={(choice) => {
          if (choice === "cancel") return close();
          setFlow(null);
          if (choice === "update") void updateThenLaunch(flow.app);
          else if (choice === "updateOnly") void latest.current.bridge.update(flow.app.id);
          else if (choice === "play") launch(flow.app.id);
          else if (choice === "skip") {
            // The launcher's own skip: no update shown for it anywhere until a newer one comes.
            if (flow.app.latestVersion) decline(flow.app.id, flow.app.latestVersion);
            launch(flow.app.id);
          }
        }}
      />
    ) : flow?.kind === "updating" ? (
      <Updating id={flow.id} onBack={close} />
    ) : flow?.kind === "failed" ? (
      <UpdateFailed
        app={flow.app}
        error={flow.error}
        onChoice={(playOld) => {
          if (!playOld) return close();
          setFlow(null);
          launch(flow.app.id);
        }}
      />
    ) : null;

  return { play, ui };
}

/** A dialog's buttons, also in the hint bar; navigable with D-pad/stick/arrows and clickable. */
function DialogButtons({
  hints,
  focused,
  onFocus,
  onPress,
}: {
  hints: ButtonHint[];
  focused?: number;
  onFocus?: (index: number) => void;
  onPress: (action: InputAction) => void;
}) {
  return (
    <div className={TV_DIALOG_BUTTONS}>
      {hints.map((h, i) => {
        const isFocused = focused !== undefined ? i === focused : h.action === "accept";
        return (
          <button
            key={h.action}
            type="button"
            data-focused={isFocused ? "true" : undefined}
            className={isFocused ? TV_DIALOG_BUTTON_PRIMARY : TV_DIALOG_BUTTON}
            onMouseMove={() => onFocus?.(i)}
            onClick={() => onPress(h.action)}
          >
            <Glyph action={h.action} size={22} />
            {h.label}
          </button>
        );
      })}
    </div>
  );
}

function Dialog({ app, children }: { app: TvApp; children: ReactNode }) {
  const banner = app.art.hero ?? app.art.capsule;
  return (
    <div className={TV_DIALOG_BACKDROP} role="dialog" aria-modal="true" aria-label={app.title}>
      <section className={TV_DIALOG}>
        <div className="tv-dialog-banner relative flex h-[calc(var(--u)*150)] items-end overflow-hidden px-[calc(var(--u)*26)] py-[calc(var(--u)*18)]">
          {banner && (
            <SourcedImage
              key={banner}
              className="absolute inset-0 size-full object-cover [mask-image:linear-gradient(180deg,#000_40%,transparent)] [-webkit-mask-image:linear-gradient(180deg,#000_40%,transparent)]"
              sources={heroSources(banner)}
              alt=""
              priority
              onFail={() => {}}
            />
          )}
          <GameLogo app={app} className="relative max-h-16" />
        </div>
        <div className={TV_DIALOG_BODY_AFTER_BANNER}>{children}</div>
      </section>
    </div>
  );
}

type Choice = "update" | "updateOnly" | "play" | "skip" | "cancel";

function UpdatePrompt({ app, notes, onChoice }: { app: TvApp; notes: string[]; onChoice: (choice: Choice) => void }) {
  const hints: ButtonHint[] = [
    { action: "accept", label: t`Update & play` },
    // As X on its tile: the update alone, to play later.
    { action: "secondary", label: t({ message: "Update", comment: "Button: update the one app with an update" }) },
    { action: "details", label: t`Play without updating` },
    { action: "menu", label: t`Skip this version` },
    { action: "back", label: t`Cancel` },
  ];
  const [focused, setFocused] = useState(0);
  const atRef = useRef(0);
  const moveTo = (i: number) => {
    const next = Math.max(0, Math.min(hints.length - 1, i));
    atRef.current = next;
    setFocused(next);
  };
  const trigger = (action: InputAction) => {
    const choice = ({ accept: "update", secondary: "updateOnly", details: "play", menu: "skip", back: "cancel" } as Partial<Record<InputAction, Choice>>)[action];
    if (choice) onChoice(choice);
  };
  const press = (action: InputAction) => {
    if (action === "left" || action === "up") return moveTo(atRef.current - 1);
    if (action === "right" || action === "down") return moveTo(atRef.current + 1);
    if (action === "accept") return trigger(hints[atRef.current]?.action ?? "accept");
    trigger(action);
  };
  useInputHandler({ onAction: press, hints: () => hints }, LAYER.dialog);
  return (
    <Dialog app={app}>
      <h2 className={TV_DIALOG_TITLE}>
        <ArrowUpCircle aria-hidden="true" /> <Trans>Update available</Trans>
      </h2>
      <p className="tv-dialog-delta m-0 text-[calc(var(--u)*17)] font-bold text-[#e0f2fe] tabular-nums [&>span]:mx-1.5 [&>span]:text-accent">
        {app.installedLabel && (
          <>
            {app.installedLabel} <span>→</span>{" "}
          </>
        )}
        {versionLabel(app.latestVersion)}
      </p>
      {notes.length > 0 && (
        <ul className="tv-dialog-notes m-0 max-h-[calc(var(--u)*140)] list-disc overflow-y-auto rounded-lg bg-white/5 py-2.5 pr-3.5 pl-[calc(var(--u)*30)] text-[calc(var(--u)*13.5)] leading-normal text-text-2 [scrollbar-width:thin]">
          {notes.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      )}
      <DialogButtons hints={hints} focused={focused} onFocus={moveTo} onPress={trigger} />
    </Dialog>
  );
}

function Updating({ id, onBack }: { id: string; onBack: () => void }) {
  const { bridge } = useTv();
  const app = bridge.apps.find((a) => a.id === id);
  const hints: ButtonHint[] = [{ action: "back", label: t({ message: "Don't start it", comment: "Controller hint while a game updates before it starts: it won't start once updated; the update carries on" }) }];
  useInputHandler({ onAction: (a) => a === "back" && onBack(), hints: () => hints }, LAYER.dialog);
  if (!app) return null;
  const waiting = app.state === "queued";
  const version = versionLabel(app.latestVersion);
  const percent = app.progress !== null ? Math.round(app.progress * 100) : null;
  return (
    <Dialog app={app}>
      <h2 className={TV_DIALOG_TITLE}>{waiting ? t`Waiting to update…` : t`Updating to ${version}…`}</h2>
      <p className={TV_DIALOG_LEAD}>
        <Trans>It starts as soon as the update is installed.</Trans>
      </p>
      <div className={`tv-dialog-progress h-2 overflow-hidden rounded-full bg-white/8${app.progress === null ? " indeterminate" : ""}`}>
        <i
          className={`${TV_PROGRESS_BAR} shadow-[0_0_calc(var(--u)*10)_var(--tv-glow)]${app.progress === null ? " animate-[tv-slide_1.2s_ease-in-out_infinite]" : ""}`}
          style={{ width: `${(app.progress ?? 0.3) * 100}%` }}
        />
      </div>
      <p className={TV_DIALOG_LEAD_SMALL}>
        {app.phase === "installing"
          ? t`Installing`
          : waiting
            ? t`Another download is ahead of it`
            : percent !== null
              ? t({ message: `${percent}%`, comment: "How much of an update has downloaded" })
              : t`Downloading`}
      </p>
      <DialogButtons hints={hints} onPress={onBack} />
    </Dialog>
  );
}

function UpdateFailed({ app, error, onChoice }: { app: TvApp; error: string; onChoice: (playOld: boolean) => void }) {
  const installed = app.installedLabel;
  const hints: ButtonHint[] = [
    { action: "accept", label: installed ? t({ message: `Play ${installed}`, comment: "Button: plays the version already installed, as in Play v1.2" }) : HINT.play() },
    { action: "back", label: t({ message: "Back", comment: "Controller hint: what Back does, closing or going back" }) },
  ];
  const [focused, setFocused] = useState(0);
  const atRef = useRef(0);
  const moveTo = (i: number) => {
    const next = Math.max(0, Math.min(hints.length - 1, i));
    atRef.current = next;
    setFocused(next);
  };
  const trigger = (action: InputAction) => (action === "accept" ? onChoice(true) : action === "back" ? onChoice(false) : undefined);
  const press = (action: InputAction) => {
    if (action === "left" || action === "up") return moveTo(atRef.current - 1);
    if (action === "right" || action === "down") return moveTo(atRef.current + 1);
    if (action === "accept") return trigger(hints[atRef.current]?.action ?? "accept");
    trigger(action);
  };
  useInputHandler({ onAction: press, hints: () => hints }, LAYER.dialog);
  return (
    <Dialog app={app}>
      <h2 className={`${TV_DIALOG_TITLE} danger [&>svg]:text-danger!`}>
        <AlertTriangle aria-hidden="true" /> <Trans>Update failed</Trans>
      </h2>
      <p className={TV_DIALOG_LEAD}>{error}</p>
      <DialogButtons hints={hints} focused={focused} onFocus={moveTo} onPress={trigger} />
    </Dialog>
  );
}
