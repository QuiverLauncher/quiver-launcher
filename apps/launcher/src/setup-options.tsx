/**
 * What a port's own setup step asks the player before it runs (prepare_options.rs): a tick for each thing it can do or
 * leave out, such as a developer's tools it downloads once the player accepts their license. Play opens it when the step
 * is about to run and hasn't been answered; the app's Easy setup rows, and TV mode's Options, open it to change an answer.
 */
import { useEffect, useState } from "react";
import { ExternalLink, ListChecks, Play, TriangleAlert } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { Entry } from "@quiverlauncher/api";
import { DIALOG_TITLE_CLASS, Dialog } from "./library";
import { native, type PrepareOptions } from "./native";
import { TvPrepareBanner } from "./port-prepare";
import { bigTvOn, useLauncher, type SetUpCopyRequest } from "./store";

/** What the options are called where the player changes them: with the game's name, for a game of a pack. */
export function useOptionsName(id: string): (asked: PrepareOptions) => string {
  const { manifestGames } = useLauncher();
  return ({ scope }) => {
    const games = manifestGames[id]?.games.flatMap((g) => [g, ...g.editions]) ?? [];
    const name = scope ? games.find((g) => g.id === scope)?.name : undefined;
    return name ? t`Setup choices for ${name}` : t`Setup choices`;
  };
}

/** The ones that are on, by name. */
export function optionsOn({ options }: PrepareOptions): string {
  return options.filter((o) => o.on).map((o) => o.label).join(", ") || t({ message: "None turned on", comment: "None of the choices for an app's setup step are ticked" });
}

export function SetupOptionsPrompt() {
  const { settingUpCopy: asking, catalog, installs } = useLauncher();
  const entry = asking ? catalog[asking.id] : undefined;
  if (!asking?.options || !entry || !installs[asking.id]) return null;
  return <SetupOptions key={`${asking.id} ${asking.options.scope ?? ""}`} asking={asking} asked={asking.options} entry={entry} />;
}

function SetupOptions({ asking, asked, entry }: { asking: SetUpCopyRequest; asked: PrepareOptions; entry: Entry }) {
  const { config, settings, setSettings, setUpCopy, answerOptions, play } = useLauncher();
  const tv = bigTvOn(settings, config);
  const name = entry.projectName;
  const title = useOptionsName(asking.id)(asked);
  const { options } = asked;
  const [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries(options.map((o) => [o.id, o.on])));
  const [starting, setStarting] = useState(false);
  const needed = options.find((o) => o.required && !on[o.id]);
  const startGame = (withoutSetup: boolean) => {
    setUpCopy(null);
    const pack = asking.portGameId || asking.gameId ? { portGameId: asking.portGameId, gameId: asking.gameId } : undefined;
    void play(asking.id, undefined, withoutSetup, asking.shortcut, undefined, pack, asking.skipped);
  };
  // Started from here once the store has the answers, so Play sees them.
  useEffect(() => {
    if (starting) startGame(false);
  }, [starting]); // eslint-disable-line react-hooks/exhaustive-deps
  // Closed without playing: a shortcut waiting on it hears it won't start (own-copy-setup.tsx's `cancel`).
  const cancel = () => {
    const waiting = asking.shortcut;
    setUpCopy(null);
    if (!waiting) return;
    const hidden = waiting.hidden ? native.shortcutWindow(false).catch(() => {}) : Promise.resolve();
    void hidden.then(() => native.shortcutRefuse(waiting.request, "")).catch(() => {});
  };
  const save = () => {
    answerOptions(asking.id, asked, on);
    if (asking.play) setStarting(true);
    else setUpCopy(null);
  };
  const height = tv ? "min-h-11" : "min-h-9";
  const button = `inline-flex ${height} flex-auto items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap hover:bg-field-hover hover:text-strong`;
  return (
    <Dialog label={t`Setup choices for ${name}`} size={tv ? "lg" : "md"} className="setup-options" onClose={cancel}>
      <TvPrepareBanner id={asking.id} name={name} />
      <div className="detail-body grid gap-3 px-6 pt-5 pb-6">
        <h2 className={DIALOG_TITLE_CLASS}>
          <ListChecks size={18} className="text-accent" aria-hidden="true" />
          <span>{title}</span>
        </h2>
        <p className="m-0 text-sm text-fg">
          {asking.play ? (
            <Trans>{name} has its own setup step to run before it can start. Choose what goes into it.</Trans>
          ) : (
            <Trans>If you change these, {name} runs its setup step again the next time you play.</Trans>
          )}
        </p>
        <ul className="m-0 grid list-none divide-y divide-line border-y border-line p-0">
          {options.map((o, i) => (
            <li key={o.id} className="grid gap-1 py-3">
              <label className={`flex cursor-pointer items-start gap-2.5 ${tv ? "min-h-8" : ""}`}>
                <input
                  type="checkbox"
                  className="mt-[3px] size-4 shrink-0 cursor-pointer accent-accent"
                  checked={Boolean(on[o.id])}
                  autoFocus={i === 0}
                  aria-describedby={needed?.id === o.id ? "setup-options-needed" : undefined}
                  onChange={(e) => {
                    const { checked } = e.target;
                    setOn((now) => ({ ...now, [o.id]: checked }));
                  }}
                />
                <span className="grid min-w-0 gap-0.5">
                  <span className="text-sm font-medium text-strong">{o.label}</span>
                  {o.note && <span className="text-xs text-muted">{o.note}</span>}
                </span>
              </label>
              {o.license && (
                <p className="m-0 pl-6.5 text-xs text-muted">
                  <Trans>
                    Ticking this accepts its license:{" "}
                    <button
                      type="button"
                      role="link"
                      className="link-button inline cursor-pointer border-0 bg-transparent p-0 text-left text-xs text-link underline underline-offset-2 hover:text-strong focus-visible:text-strong"
                      title={o.license.url}
                      onClick={() => void native.openUrl(o.license!.url).catch(() => {})}
                    >
                      {o.license.name}
                      <ExternalLink size={12} className="ml-1 inline align-[-1px]" aria-hidden="true" />
                    </button>
                  </Trans>
                </p>
              )}
            </li>
          ))}
        </ul>
        {needed && (
          <p id="setup-options-needed" className="m-0 flex items-start gap-1.5 text-[13px] text-fg [&>svg]:mt-[3px] [&>svg]:shrink-0 [&>svg]:text-caution" role="status">
            <TriangleAlert size={14} aria-hidden="true" />
            <span>{t`${name} can't be set up without this: ${needed.label}`}</span>
          </p>
        )}
        <div className="row flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={`primary inline-flex ${height} flex-auto items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap text-on-accent hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-45`}
            disabled={Boolean(needed) || starting}
            onClick={save}
          >
            {asking.play ? (
              <>
                <Play size={15} aria-hidden="true" /> {t`Set up and play`}
              </>
            ) : (
              t`Save`
            )}
          </button>
          {asking.play && (
            <button type="button" className={button} onClick={() => startGame(true)}>
              <Trans>Play anyway</Trans>
            </button>
          )}
          <button type="button" className={button} onClick={cancel}>
            {t`Cancel`}
          </button>
        </div>
        {asking.play && (
          <div className="border-t border-line pt-3">
            <button
              type="button"
              className="link-button inline-flex min-h-0 w-auto cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left text-xs text-muted hover:text-strong hover:underline"
              onClick={() => {
                setSettings((s) => ({ ...s, easySetupOff: [...new Set([...(s.easySetupOff ?? []), asking.id])] }));
                cancel();
              }}
            >
              <Trans>Never offer Easy setup for this app</Trans>
            </button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
