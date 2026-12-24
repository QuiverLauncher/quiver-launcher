/**
 * The first start's setup: a few questions in turn, in place of a banner
 * for each. The language, where apps install, a Quiver Launcher 3 library
 * to import (and whether its apps move there), where the player keeps their game copies, how apps update,
 * whether Quiver's own music plays, usage data, and signing in, each answered or skipped, and
 * Settings has them all after. Only on a computer's first start; Skip setup
 * leaves what wasn't answered to the banners that ask it otherwise.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { ArrowUpDown, ArrowUpRight, BarChart3, Bug, Check, ChevronLeft, ChevronRight, CircleCheck, Clock3, Cloud, Code, Disc3, Download, FolderDown, FolderSearch, Gamepad, Globe, Gamepad2, Hand, History, Languages, Laptop, LayoutGrid, List, ListPlus, ListVideo, Maximize, MessageSquare, Monitor, Music, Palette, RefreshCw, Save, Share2, ShieldCheck, SkipForward, Sofa, Sparkles, Tv, UserRound, Users, VolumeX, type LucideIcon } from "lucide-react";
import { FaDiscord, FaGithub } from "react-icons/fa6";
import { useLauncher, type Settings } from "./store";
import { useAccount } from "./account";
import { AppsFolder, LanguageSetting, MoveOldApps } from "./settings-page";
import { notImported, OldLibraryStep } from "./old-library";
import { GameCopySettings } from "./own-copy-settings";
import { AppUpdatesSetting } from "./app-updates";
import { TelemetrySetting, useTelemetrySwitch } from "./telemetry-ui";
import { track, trackScreen } from "./telemetry";
import { BUILT_IN_MUSIC } from "./music";
import { native } from "./native";
import { viewOf, type Layout } from "./view";

type Step = "welcome" | "apps" | "v3" | "copies" | "updates" | "look" | "music" | "usage" | "account" | "community";

/** Whether a start shows the setup: the first on this computer, until it's done. */
export const showsSetup = (settings: Pick<Settings, "launched" | "setupDone">) => !settings.launched && !settings.setupDone;

/** `onClose` says whether a Quiver Launcher 3 library came over, so the library shows its apps rather than Browse. */
export function Setup({ onClose, onSignIn }: { onClose: (brought: boolean) => void; onSignIn: () => void }) {
  const { setSettings, config } = useLauncher();
  const { available } = useTelemetrySwitch();
  const phone = config.os === "android" || config.os === "ios";
  // Quiver Launcher 3, an apps folder and game copies are a computer's; usage data only where it's sent.
  // Where apps install comes before Quiver Launcher 3, whose apps can then move there.
  // Music only on a computer: a phone's Settings have no Sounds to turn it off again.
  const steps = (["welcome", !phone && "apps", !phone && "v3", !phone && "copies", "updates", !phone && "look", !phone && "music", available && "usage", "account", "community"] as const).filter(Boolean) as Step[];
  const [at, setAt] = useState(0);
  const step = steps[Math.min(at, steps.length - 1)];
  const [offering, setOffering] = useState(false);
  // A Quiver Launcher 3 library that came over on this run: the names of the apps that couldn't, and its installs' folders.
  const [imported, setImported] = useState<{ missing: string[]; dirs: string[] } | null>(null);
  const brought = Boolean(imported);
  // An import under way: the setup's own buttons wait for it.
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLElement>(null);
  useEffect(() => void trackScreen({ screen: "setup", step }), [step]);
  // Each step starts on what answers it, so a controller's A goes on.
  useEffect(() => {
    const body = dialog.current;
    (body?.querySelector<HTMLElement>('.setup-step button.primary, .setup-step .add-choice[aria-checked="true"], .setup-step .add-choice:not([role="radio"])') ?? body?.querySelector<HTMLElement>(".setup-next"))?.focus();
  }, [step, brought]);
  /** Leaving a step answers it: its banner has nothing more to ask. */
  const answered = (s: Step): Partial<Settings> =>
    s === "v3" ? { oldLibraryNoticeSeen: true } : s === "usage" ? { telemetryNoticeSeen: true } : s === "copies" ? { copyFoldersAsked: true } : s === "updates" ? { appUpdatesAsked: true } : {};
  // From the settings as they are by then: an import that finishes on a step saves the apps it hid.
  // A new player's library starts as a grid with its playlists in the side panel; one who's chosen already keeps theirs.
  const finish = (skipped: boolean) => {
    setSettings((s) => ({
      ...s,
      ...(skipped ? {} : answered(step)),
      library: { ...s.library, playlists: s.library?.playlists ?? "side", groupRow: s.library?.groupRow ?? true },
      setupDone: true,
    }));
    track("setup_finished", { skipped, step, brought });
    onClose(brought);
  };
  const next = () => {
    if (at >= steps.length - 1) return finish(false);
    setSettings((s) => ({ ...s, ...answered(step) }));
    setOffering(false);
    setAt(at + 1);
  };
  const back = () => at > 0 && !busy && (setOffering(false), setAt(at - 1));
  // As the step is now, for an import that finishes after the render that started it.
  const onward = useRef(next);
  onward.current = next;
  // Escape, or a controller's B, goes back a step; never out of the setup, which Skip setup is for. A dialog over it
  // (signing in) takes it instead.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (e.key === "Escape" && dialogs[dialogs.length - 1] === dialog.current) back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const titles: Record<Step, string> = {
    welcome: t`Welcome to Quiver Launcher!`,
    v3: imported ? t`Your Quiver Launcher 3 apps are in your library` : offering ? t`Bring your apps over from Quiver Launcher 3?` : t`Coming from Quiver Launcher 3?`,
    apps: t`Where apps install`,
    copies: t`Where are your games?`,
    updates: t`How should apps update?`,
    look: t({ message: "Style your library", comment: "The first start's setup: choosing the library layout" }),
    music: t({ message: "Play music in the background?", comment: "The first start's setup: the step that asks whether Quiver plays its own music" }),
    usage: t`Usage data`,
    account: t`Sign in to sync your library`,
    community: t({ message: "You're all set", comment: "The first start's setup: the final step with community links" }),
  };
  const marks: Record<Step, [string, LucideIcon]> = {
    welcome: [t({ message: "Welcome", comment: "The setup's timeline: the first step" }), Hand],
    apps: [t({ message: "Apps folder", comment: "The setup's timeline: where apps install" }), FolderDown],
    v3: [t({ message: "Quiver 3", comment: "The setup's timeline: bringing apps over from Quiver Launcher 3" }), History],
    copies: [t({ message: "Game copies", comment: "The setup's timeline: where the player's games are" }), Disc3],
    updates: [t({ message: "Updates", comment: "The setup's timeline: how apps update" }), ShieldCheck],
    look: [t({ message: "Library look", comment: "The setup's timeline: library layout style" }), Palette],
    music: [t({ message: "Music", comment: "The setup's timeline: background music" }), Music],
    usage: [t({ message: "Usage data", comment: "The setup's timeline: usage data" }), BarChart3],
    account: [t({ message: "Account", comment: "The setup's timeline: signing in" }), UserRound],
    community: [t({ message: "Community", comment: "The setup's timeline: final step with community links" }), Users],
  };
  const jumpTo = (index: number) => {
    if (busy || index === at) return;
    if (index > at) setSettings((st) => ({ ...st, ...answered(step) }));
    setOffering(false);
    setAt(index);
  };
  const notes: Partial<Record<Step, string>> = {
    apps: t`You can add more folders or move apps anytime in Settings.`,
    copies: t`Your game files always stay on your computer.`,
    updates: t`You can override this per app in its Manage tab.`,
    look: t`Every library option stays one click away in Library look.`,
    music: t`"Ethos" by Epic Spectrum (freetouse.com). Change in Settings → Sounds.`,
  };
  const n = at + 1;
  const total = steps.length;
  const StepIcon = marks[step][1];
  return (
    <div className="overlay setup-overlay fixed inset-0 z-10 flex flex-col items-center justify-center gap-3.5 bg-overlay pt-[calc(24px+env(safe-area-inset-top,0px))] pr-[calc(24px+env(safe-area-inset-right,0px))] pl-[calc(24px+env(safe-area-inset-left,0px))] pb-[calc(24px+max(env(safe-area-inset-bottom,0px),var(--pad-hints,0px),var(--steam-keyboard,0px)))] [@media(max-height:500px)]:pt-[calc(10px+env(safe-area-inset-top,0px))] [@media(max-height:500px)]:pb-[calc(10px+max(env(safe-area-inset-bottom,0px),var(--pad-hints,0px),var(--steam-keyboard,0px)))] backdrop-blur-sm">
      <div className="setup-frame flex w-[min(760px,100%)] max-h-full flex-col gap-3">
        {/* Clickable horizontal step timeline above the setup window */}
        <ol className="setup-timeline m-0 flex list-none flex-wrap items-center justify-center gap-1.5 p-0" aria-label={t`Setup steps`}>
          {steps.map((s, i) => {
            const [name, Icon] = marks[s];
            const current = i === at;
            const done = i < at;
            return (
              <li key={s} aria-current={current ? "step" : undefined}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => jumpTo(i)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                    current
                      ? "border-accent bg-accent text-on-accent shadow-sm"
                      : done
                        ? "border-accent/40 bg-accent-soft text-strong hover:border-accent"
                        : "border-line bg-raised/90 text-muted hover:border-line-strong hover:text-fg"
                  }`}
                >
                  {done ? <Check size={13} strokeWidth={2.5} className="shrink-0 text-accent" aria-hidden="true" /> : <Icon size={13} className="shrink-0" aria-hidden="true" />}
                  <span>{name}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <section
          ref={dialog}
          className="detail choose setup relative max-h-full w-full overflow-auto overscroll-contain rounded-2xl border border-line-strong bg-raised shadow-2xl [&_.settings-section]:border-t-0 [&_.settings-section]:pt-0"
          role="dialog"
          aria-label={t`Set up Quiver Launcher`}
        >
          <div className="detail-body flex min-h-[440px] flex-col gap-3.5 px-7 pb-6 pt-6">
            <div className="flex items-center justify-between gap-3 border-b border-line pb-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent" aria-hidden="true">
                  <StepIcon size={20} />
                </span>
                <div className="min-w-0">
                  <p className="muted setup-count m-0 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                    <Trans>
                      Step {n} of {total}
                    </Trans>
                  </p>
                  <h2 className="m-0 text-balance text-xl font-semibold leading-tight text-strong">{titles[step]}</h2>
                </div>
              </div>
            </div>
            <div className="setup-step flex flex-1 flex-col gap-3 [&_.add-choice]:ml-0" key={step}>
              {step === "welcome" && <Welcome />}
              {step === "v3" && imported && (
                <>
                  {imported.missing.length > 0 && (
                    <p className="m-0 text-sm text-fg" role="status">
                      {notImported(imported.missing)}
                    </p>
                  )}
                  <MoveOldApps dirs={imported.dirs} onBusy={setBusy} onKeep={() => onward.current()} />
                </>
              )}
              {step === "v3" && !imported && (
                <OldLibraryStep
                  onOffer={setOffering}
                  onBusy={setBusy}
                  onImported={(missing, dirs) => {
                    // The step stays, to say what came and offer to move its installs. Here, not by the step's onBusy,
                    // which goes with the step.
                    setImported({ missing, dirs });
                    setOffering(false);
                    setBusy(false);
                  }}
                />
              )}
              {step === "apps" && <AppsStep onBusy={setBusy} />}
              {step === "copies" && <CopiesStep />}
              {step === "updates" && <AppUpdatesSetting inSetup />}
              {step === "look" && <LookStep />}
              {step === "music" && <MusicStep />}
              {step === "usage" && <TelemetrySetting inSetup />}
              {step === "account" && <AccountStep onSignIn={onSignIn} />}
              {step === "community" && <CommunityStep />}
            </div>
            <div className="setup-nav mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
              <div className="flex items-center gap-2">
                {at > 0 && (
                  <button
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-field px-3.5 py-2 text-sm font-medium text-fg transition-colors hover:bg-field-hover hover:text-strong"
                    disabled={busy}
                    onClick={back}
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                    <Trans comment="The setup's previous step">Back</Trans>
                  </button>
                )}
                {step !== "community" && (
                  <button
                    className="setup-skip inline-flex items-center gap-1.5 bg-transparent px-2 py-2 text-sm font-normal text-muted shadow-none transition-colors hover:text-strong"
                    disabled={busy}
                    onClick={() => finish(true)}
                  >
                    <SkipForward size={15} aria-hidden="true" />
                    <Trans>Skip setup</Trans>
                  </button>
                )}
              </div>
              {notes[step] && <p className="m-0 hidden flex-1 px-2 text-center text-xs text-muted min-[680px]:block">{notes[step]}</p>}
              <button
                className={
                  offering
                    ? "setup-next inline-flex items-center gap-1.5 rounded-lg border border-line bg-field px-4 py-2 text-sm font-medium text-fg transition-colors hover:bg-field-hover hover:text-strong"
                    : "setup-next primary inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
                }
                disabled={busy}
                onClick={next}
              >
                {offering ? t`Not now` : at < steps.length - 1 ? t({ message: "Next", comment: "The setup's next step" }) : t`Start using Quiver`}
                {at < steps.length - 1 || offering ? <ChevronRight size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * The first step: a word from the Quiver team on what Quiver Launcher 4 is to someone who knows 3 (rebuilt, the
 * same things and some more, some of it in new places), then what the setup is, and the language.
 */
function Welcome() {
  return (
    <>
      <p className="m-0 text-sm leading-relaxed text-text-2">
        <Trans>Quiver Launcher is one place to find, install, update and play the games and apps people release on GitHub, GitLab, Codeberg and other sites, such as modern ports (source ports and recompilations) and fan projects.</Trans>
      </p>
      <p className="m-0 text-sm leading-relaxed text-text-2">
        <Trans>Quiver Launcher 4 has been rebuilt from the ground up. We've tried to make sure it does everything Quiver Launcher 3 did, with some extras:</Trans>
      </p>
      <FeatureTour />
      <p className="m-0 text-sm leading-relaxed text-text-2">
        <Trans>Some things look and work differently now. Take a moment to find your way around.</Trans>
      </p>
      <p className="muted setup-questions mt-1 border-t border-line pt-4 text-sm text-muted">
        <Trans>A few quick questions to get you started. You can change any of these later in Settings.</Trans>
      </p>
      <LanguageSetting />
    </>
  );
}

type Feature = { key: string; title: string; text: string; art: ReactNode };

const TOUR_AROUND_POS = ["left-3.5 top-3.5 -rotate-8", "right-3.5 top-[22px] rotate-7", "bottom-3.5 right-[26px] -rotate-5"];

const TOUR_WORD_POS = ["left-2.5 top-3.5", "right-2.5 top-5", "left-3.5 top-[62px]", "right-2 top-[92px]", "bottom-3.5 left-[26px]", "bottom-2 right-10"];

const TOUR_GRADIENT: Record<string, string> = {
  cloud: "from-sky-500 to-indigo-600",
  account: "from-violet-500 to-pink-600",
  easy: "from-emerald-500 to-cyan-700",
  protection: "from-amber-500 to-red-600",
  views: "from-cyan-500 to-blue-600",
  tv: "from-indigo-500 to-indigo-950",
  playlists: "from-pink-500 to-orange-500",
  languages: "from-teal-500 to-violet-600",
};

/** A picture for a feature: its icon large, with smaller ones round it for what it does. */
const art = (Main: LucideIcon, around: LucideIcon[], compact = false) => (
  <>
    <span
      className={`tour-main absolute left-1/2 top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/15 shadow-[0_0_0_10px_rgb(255_255_255/0.07),0_10px_30px_rgb(0_0_0/0.2)] ${compact ? "h-[70px] w-[70px]" : "h-[84px] w-[84px]"}`}
    >
      <Main size={46} strokeWidth={1.6} />
    </span>
    {around.map((Icon, i) => (
      <span
        key={i}
        className={`tour-around tour-around-${i} absolute grid h-[38px] w-[38px] place-items-center rounded-xl bg-white/18 shadow-[0_6px_16px_rgb(0_0_0/0.14)] backdrop-blur-[2px] ${TOUR_AROUND_POS[i] ?? ""}`}
      >
        <Icon size={20} />
      </span>
    ))}
  </>
);

/** What's new in Quiver Launcher 4, a slide at a time, each with a picture. */
function features(): Feature[] {
  return [
    { key: "cloud", title: t`Cloud saves`, text: t`Your saves are backed up each time you play, and when you sign in they follow you to your other computers.`, art: art(Cloud, [Save, Laptop, Monitor]) },
    { key: "account", title: t`Sign in and sync`, text: t`Use the same account as the website to sync your apps and playlists, share feedback and report issues without leaving Quiver.`, art: art(UserRound, [RefreshCw, MessageSquare, Bug]) },
    { key: "easy", title: t`Easy setup`, text: t`For apps that support it, you only provide your ROM or disc image, and Quiver finds it in the folders you set up.`, art: art(Disc3, [FolderSearch, Sparkles, CircleCheck]) },
    {
      key: "protection",
      title: t`Simpler protection`,
      text: t`Get updates right away, or wait 48 hours in case a release is harmful, which gives the Quiver team time to withdraw it.`,
      art: (
        <>
          {art(ShieldCheck, [Download, Users])}
          <span
            className="tour-hours absolute bottom-4 left-4 inline-flex items-center gap-1 rounded-full bg-white px-[9px] py-[3px] text-xs font-bold text-slate-900"
            aria-hidden="true"
          >
            <Clock3 size={14} /> 48h
          </span>
        </>
      ),
    },
    {
      key: "views",
      title: t`Two library views`,
      text: t`List, inspired by Steam, and Grid, with box art, covers or icons, and your playlists along the top or in a side panel.`,
      art: (
        <>
          <span className="tour-list absolute bottom-[22px] left-3.5 top-[22px] grid w-[78px] auto-rows-fr gap-1.5 rounded-lg bg-white/15 p-2 shadow-[0_8px_22px_rgb(0_0_0/0.2)]">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="flex items-center gap-[5px]">
                <i className="h-3 w-3 flex-none rounded bg-white" />
                <b className="h-[5px] flex-1 rounded bg-white/60" />
              </span>
            ))}
          </span>
          <span className="tour-grid absolute bottom-[22px] right-3.5 top-[22px] grid w-[92px] grid-cols-3 gap-1.5 rounded-lg bg-white/15 p-2 shadow-[0_8px_22px_rgb(0_0_0/0.2)]">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <i key={i} className={i % 2 === 0 ? "rounded bg-white/50" : "rounded bg-white/75"} />
            ))}
          </span>
        </>
      ),
    },
    { key: "tv", title: t`TV mode`, text: t`A full-screen launcher made for playing with a controller from the couch.`, art: art(Tv, [Gamepad2, Sofa, Maximize]) },
    { key: "playlists", title: t`Playlists`, text: t`Choose the apps you want in your playlists and arrange them your way. Share them too, and add other people's that stay synced.`, art: art(ListVideo, [ListPlus, ArrowUpDown, Share2]) },
    {
      key: "languages",
      title: t`Ten languages`,
      text: t`Quiver speaks ten languages. Choose yours below.`,
      art: (
        <>
          {art(Languages, [], true)}
          {/* Each in itself, so no translation. */}
          {["Deutsch", "Français", "한국어", "Español", "中文", "Русский"].map((name, i) => (
            <span
              key={name}
              className={`tour-word tour-word-${i} absolute whitespace-nowrap rounded-full bg-white/18 px-2 py-0.5 text-[11px] font-semibold ${TOUR_WORD_POS[i] ?? ""}`}
              lang={["de", "fr", "ko", "es", "zh", "ru"][i]}
            >
              {name}
            </span>
          ))}
        </>
      ),
    },
  ];
}

/** How long a slide shows before the next, while nobody's looking at it or has picked one. */
const TOUR_STEP = 6000;

/**
 * Quiver Launcher 4's new features as slides: a picture, a name and a line each, one at a time. Moves on by itself until
 * the player picks one (an arrow, a dot or a swipe), and holds while the pointer or the focus is on it; not at all for a
 * player who'd rather have less motion. Every slide is laid in the same place, so the tallest sets the height and
 * nothing below jumps.
 */
function FeatureTour() {
  const slides = features();
  const total = slides.length;
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState(false);
  const [held, setHeld] = useState(false);
  const still = useRef(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  const go = (i: number) => {
    setPicked(true);
    setAt((i + total) % total);
  };
  useEffect(() => {
    if (picked || held || still.current) return;
    const timer = window.setTimeout(() => setAt((i) => (i + 1) % total), TOUR_STEP);
    return () => window.clearTimeout(timer);
  }, [at, picked, held, total]);
  const swipe = useRef<number | null>(null);
  const wheeled = useRef(0);
  const n = at + 1;
  return (
    <section
      className="tour grid touch-pan-y select-none grid-cols-1 gap-x-[18px] gap-y-2.5 rounded-xl border border-line bg-panel p-3.5 min-[621px]:grid-cols-[210px_minmax(0,1fr)]"
      aria-roledescription={t({ message: "carousel", comment: "What a screen reader calls the setup's slides of new features" })}
      aria-label={t`New in Quiver Launcher 4`}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setHeld(false)}
      onWheel={(e) => {
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (!delta) return;
        const now = performance.now();
        if (now - wheeled.current < 450) return;
        wheeled.current = now;
        go(at + (delta > 0 ? 1 : -1));
      }}
      onPointerDown={(e) => (swipe.current = e.clientX)}
      onPointerUp={(e) => {
        const from = swipe.current;
        swipe.current = null;
        if (from === null || Math.abs(e.clientX - from) < 40) return;
        go(at + (e.clientX < from ? 1 : -1));
      }}
    >
      <div className="tour-slides col-span-full row-start-1 grid" aria-live={picked ? "polite" : "off"}>
        {slides.map((slide, i) => (
          <div
            key={slide.key}
            className={`tour-slide col-start-1 row-start-1 grid content-start grid-cols-1 grid-rows-[auto_1fr] gap-x-[18px] gap-y-1.5 transition-[opacity,transform] duration-350 ease-out motion-reduce:transform-none motion-reduce:transition-none min-[621px]:grid-cols-[210px_minmax(0,1fr)] ${i === at ? "visible translate-x-0 opacity-100" : "invisible translate-x-3.5 opacity-0"}`}
            data-feature={slide.key}
            data-shown={i === at || undefined}
            role="group"
            aria-roledescription={t({ message: "slide", comment: "What a screen reader calls one of the setup's slides of new features" })}
            aria-label={t`${n} of ${total}`}
            aria-hidden={i !== at || undefined}
            inert={i !== at || undefined}
          >
            <div
              className={`tour-art relative mb-1.5 h-[130px] overflow-hidden rounded-xl bg-gradient-to-br text-white before:absolute before:inset-0 before:bg-[radial-gradient(circle_at_30%_20%,rgb(255_255_255/0.25),transparent_55%),radial-gradient(circle_at_80%_110%,rgb(0_0_0/0.19),transparent_60%)] before:content-[''] min-[621px]:row-span-2 min-[621px]:mb-0 min-[621px]:h-[150px] ${TOUR_GRADIENT[slide.key] ?? "from-sky-500 to-indigo-600"}`}
              aria-hidden="true"
            >
              {slide.art}
            </div>
            <h3 className="m-0 self-end text-lg font-semibold text-strong">{slide.title}</h3>
            <p className="m-0 pb-0 text-sm leading-relaxed text-text-2 min-[621px]:pb-[42px]">{slide.text}</p>
          </div>
        ))}
      </div>
      <div className="tour-nav relative z-1 col-start-1 row-start-2 flex items-center justify-center gap-1 min-[621px]:col-start-2 min-[621px]:row-start-1 min-[621px]:justify-start min-[621px]:self-end">
        <button
          className="icon grid h-8 w-8 place-items-center rounded-full bg-transparent p-0 text-text-2 transition-colors hover:bg-field hover:text-strong"
          aria-label={t`Previous feature`}
          title={t`Previous feature`}
          onClick={() => go(at - 1)}
        >
          <ChevronLeft size={18} />
        </button>
        <div className="tour-dots flex flex-nowrap justify-center">
          {slides.map((slide, i) => (
            <button
              key={slide.key}
              className={`tour-dot relative h-6 w-5 max-[400px]:w-[18px] rounded-full bg-transparent p-0 shadow-none after:absolute after:left-1/2 after:top-1/2 after:h-2 after:-translate-x-1/2 after:-translate-y-1/2 after:rounded-full after:transition-[width,background-color] after:duration-250 after:ease-out after:content-[''] motion-reduce:after:transition-none ${i === at ? "after:w-4 after:bg-accent" : "after:w-2 after:bg-line-strong hover:after:bg-muted"}`}
              aria-label={slide.title}
              title={slide.title}
              aria-current={i === at || undefined}
              onClick={() => go(i)}
            />
          ))}
        </div>
        <button
          className="icon grid h-8 w-8 place-items-center rounded-full bg-transparent p-0 text-text-2 transition-colors hover:bg-field hover:text-strong"
          aria-label={t`Next feature`}
          title={t`Next feature`}
          onClick={() => go(at + 1)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </section>
  );
}

/** Where apps install: the one folder, with a way to change it. The rest of Settings' apps folders waits there. */
function AppsStep({ onBusy }: { onBusy: (busy: boolean) => void }) {
  return (
    <>
      <p className="muted m-0 text-sm text-muted">
        <Trans>New apps install here. Pick another drive or folder if this one is short of space, such as a Steam Deck's microSD card.</Trans>
      </p>
      <AppsFolder inSetup onBusy={onBusy} />
    </>
  );
}

function CopiesStep() {
  return (
    <>
      <p className="muted m-0 text-sm text-muted">
        <Trans>Most apps need your own copy of a game, like a ROM or a disc image, and Quiver Launcher has Easy setup for some of them. Add folders for a console or two now, and add more in Settings anytime.</Trans>
      </p>
      <GameCopySettings inSetup />
    </>
  );
}

/**
 * Whether Quiver's own music plays behind it (music.ts): no music until the player picks it, so a new player chooses.
 * Picked, it starts at once, to hear. A player updating from an earlier version never sees this, and has none.
 */
function MusicStep() {
  const { settings, setSettings } = useLauncher();
  const on = settings.music === BUILT_IN_MUSIC;
  const pick = (play: boolean) => {
    if (play === on) return;
    setSettings((s) => ({ ...s, music: play ? BUILT_IN_MUSIC : undefined }));
    track("setup_music_set", { play });
  };
  return (
    <>
      <div className="update-choices grid gap-2.5" role="radiogroup" aria-label={t`Background music`}>
        <button
          type="button"
          role="radio"
          aria-checked={on}
          className="add-choice update-choice flex w-full items-center justify-start gap-3.5 rounded-xl border border-line bg-panel px-4 py-3.5 text-left transition-colors hover:border-accent focus-visible:border-accent aria-checked:border-accent aria-checked:bg-accent-soft [&>svg]:shrink-0 [&>svg]:text-muted aria-checked:[&>svg]:text-accent"
          onClick={() => pick(true)}
        >
          <Music size={22} aria-hidden="true" />
          <span className="grid min-w-0 gap-0.5">
            <strong className={on ? "font-semibold text-strong" : "font-semibold text-fg"}>
              {t({ message: "Play music", comment: "The setup's music step: Quiver plays its own music in the background" })}
            </strong>
            <small className="text-xs text-muted">{t`Quiver plays its own music while it's open. It fades out while you play.`}</small>
          </span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={!on}
          className="add-choice update-choice flex w-full items-center justify-start gap-3.5 rounded-xl border border-line bg-panel px-4 py-3.5 text-left transition-colors hover:border-accent focus-visible:border-accent aria-checked:border-accent aria-checked:bg-accent-soft [&>svg]:shrink-0 [&>svg]:text-muted aria-checked:[&>svg]:text-accent"
          onClick={() => pick(false)}
        >
          <VolumeX size={22} aria-hidden="true" />
          <span className="grid min-w-0 gap-0.5">
            <strong className={!on ? "font-semibold text-strong" : "font-semibold text-fg"}>
              {t({ message: "No music", comment: "The setup's music step: Quiver plays no music" })}
            </strong>
            <small className="text-xs text-muted">{t`Quiver stays quiet.`}</small>
          </span>
        </button>
      </div>
      <p className="muted setup-music-credit m-0 text-xs text-muted">
        <Trans>"Ethos" by Epic Spectrum, from freetouse.com. Change it, or choose music of your own, in Settings → Sounds.</Trans>
      </p>
    </>
  );
}

function AccountStep({ onSignIn }: { onSignIn: () => void }) {
  const { user } = useAccount();
  const name = user?.name;
  let body: ReactNode;
  if (name)
    body = (
      <p className="m-0 text-sm text-fg" role="status">
        {t`You're signed in as ${name}.`}
      </p>
    );
  else
    body = (
      <>
        <p className="muted m-0 text-sm text-muted">
          <Trans>Your library syncs across your devices, and you can review apps. Everything works without an account too.</Trans>
        </p>
        <button
          className="primary self-start rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
          onClick={onSignIn}
        >
          <Trans>Sign in</Trans>
        </button>
      </>
    );
  return body;
}

/** Lets a new player pick their preferred library layout with a clean live schematic preview. */
function LookStep() {
  const { settings, setSettings } = useLauncher();
  const view = viewOf(settings.library);
  const setLayout = (layout: Layout) => {
    setSettings((s) => ({ ...s, library: { ...s.library, layout } }));
  };
  const choices: [Layout, string, string, LucideIcon][] = [
    ["grid", t({ message: "Grid", comment: "Library layout option: grid of cards" }), t`A clean shelf of cover art cards with search and filters on top.`, LayoutGrid],
    ["row", t({ message: "Simple (Single row)", comment: "Library layout option: single horizontal showcase row" }), t`One focused horizontal row — great with a controller or handheld.`, Gamepad],
    ["sidebar", t({ message: "List", comment: "Library layout option: classic sidebar list beside app details" }), t`A compact list on the left with the selected app's page beside it.`, List],
  ];
  const patchLib = (patch: Partial<ReturnType<typeof viewOf>>) => setSettings((s) => ({ ...s, library: { ...s.library, ...patch } }));
  const segBtn = (on: boolean) =>
    `rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${on ? "bg-accent text-on-accent" : "text-text-2 hover:bg-field-hover hover:text-strong"}`;
  return (
    <>
      <p className="muted m-0 text-sm text-muted">
        <Trans>Pick how your library starts. You can fine-tune every detail anytime in Settings or the Library view menu.</Trans>
      </p>
      <div className="rounded-xl border border-line bg-bg p-3" aria-hidden="true">
        {view.layout === "grid" && (
          <div className="flex flex-col gap-2">
            {view.continuePlaying && <div className="flex h-7 items-center gap-2 rounded-lg border border-line bg-panel/90 px-2.5"><span className="h-2 w-20 rounded bg-accent/45" /><span className="ml-auto h-1.5 w-12 rounded bg-line-strong" /></div>}
            <div className="grid grid-cols-5 gap-2">
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className={`flex flex-col gap-1 rounded-lg border p-1.5 ${i === 0 ? "border-accent bg-panel" : "border-line bg-panel/70"}`}>
                  <div className={`aspect-[5/6] rounded ${i === 0 ? "bg-accent/25" : "bg-field"}`} />
                  <div className="h-1.5 w-4/5 rounded bg-line-strong" />
                </div>
              ))}
            </div>
          </div>
        )}
        {view.layout === "row" && (
          <div className="flex flex-col gap-2.5">
            {view.continuePlaying && <div className="h-9 rounded-lg border border-line bg-panel/90 px-3 py-2 flex items-center gap-2"><span className="h-2.5 w-24 rounded bg-accent/45" /></div>}
            <div className="flex items-end gap-2.5 overflow-hidden py-1">
              <div className="w-24 shrink-0 rounded-lg border border-accent bg-panel p-1.5">
                <div className="aspect-[2/3] rounded bg-accent/25" />
                <div className="mt-1.5 h-2 w-4/5 rounded bg-accent/55" />
              </div>
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="w-16 shrink-0 rounded-lg border border-line bg-panel/70 p-1">
                  <div className="aspect-[2/3] rounded bg-field" />
                  <div className="mt-1 h-1.5 w-3/4 rounded bg-line-strong" />
                </div>
              ))}
            </div>
          </div>
        )}
        {view.layout === "sidebar" && (
          <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-2.5">
            <div className="flex flex-col gap-1.5 rounded-lg border border-line bg-panel p-2">
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className={`flex items-center gap-2 rounded px-1.5 py-1 ${i === 0 ? "bg-accent-soft" : ""}`}>
                  <span className={`size-3.5 rounded ${i === 0 ? "bg-accent" : "bg-field"}`} />
                  <span className={`h-2 flex-1 rounded ${i === 0 ? "bg-accent/70" : "bg-line-strong"}`} />
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-2 rounded-lg border border-line bg-panel p-3">
              <div className="h-14 rounded-lg bg-field" />
              <div className="h-2.5 w-1/3 rounded bg-accent/45" />
              <div className="h-2 w-3/4 rounded bg-line-strong" />
              <div className="h-2 w-2/3 rounded bg-line" />
            </div>
          </div>
        )}
      </div>
      <div className="grid gap-2" role="radiogroup" aria-label={t`Library layout`}>
        {choices.map(([layout, label, desc, Icon]) => {
          const checked = view.layout === layout;
          return (
            <button
              key={layout}
              type="button"
              role="radio"
              aria-checked={checked}
              className="add-choice flex w-full items-center justify-start gap-3 rounded-xl border border-line bg-panel px-3.5 py-2.5 text-left transition-colors hover:border-accent focus-visible:border-accent aria-checked:border-accent aria-checked:bg-accent-soft [&>svg]:shrink-0 [&>svg]:text-muted aria-checked:[&>svg]:text-accent"
              onClick={() => setLayout(layout)}
            >
              <Icon size={20} aria-hidden="true" />
              <span className="grid min-w-0 gap-0.5">
                <strong className={checked ? "text-sm font-semibold text-strong" : "text-sm font-semibold text-fg"}>{label}</strong>
                <small className="text-xs text-muted">{desc}</small>
              </span>
            </button>
          );
        })}
      </div>
      {view.layout !== "sidebar" && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-line bg-panel px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted">{t`Banners`}</span>
            <div className="inline-flex rounded-lg bg-field p-0.5" role="group" aria-label={t`Banners`}>
              <button type="button" className={segBtn(!view.continuePlaying)} aria-pressed={!view.continuePlaying} onClick={() => patchLib({ continuePlaying: false })}>{t`Off`}</button>
              <button type="button" className={segBtn(view.continuePlaying && !view.tallBanner)} aria-pressed={view.continuePlaying && !view.tallBanner} onClick={() => patchLib({ continuePlaying: true, tallBanner: false })}>{t`On`}</button>
              <button type="button" className={segBtn(view.continuePlaying && view.tallBanner)} aria-pressed={view.continuePlaying && view.tallBanner} onClick={() => patchLib({ continuePlaying: true, tallBanner: true })}>{t`Tall`}</button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted">{t`Card names`}</span>
            <div className="inline-flex rounded-lg bg-field p-0.5" role="group" aria-label={t`Card names`}>
              <button type="button" className={segBtn(!view.names)} aria-pressed={!view.names} onClick={() => patchLib({ names: false })}>{t`Off`}</button>
              <button type="button" className={segBtn(view.names && view.namesInside)} aria-pressed={view.names && view.namesInside} onClick={() => patchLib({ names: true, namesInside: true })}>{t`Inside`}</button>
              <button type="button" className={segBtn(view.names && !view.namesInside)} aria-pressed={view.names && !view.namesInside} onClick={() => patchLib({ names: true, namesInside: false })}>{t`Below`}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Final step: clean wrap-up with community and project links (no donation asks). */
function CommunityStep() {
  const links: { url: string; icon: ReactNode; name: string; description: string }[] = [
    {
      url: "https://quiverlauncher.com",
      icon: <Globe size={18} aria-hidden="true" />,
      name: t({ message: "Website", comment: "Setup Community step link" }),
      description: t`Browse the catalog, player reviews, and discussions on the web.`,
    },
    {
      url: "https://discord.gg/5XRThpWHGk",
      icon: <FaDiscord size={18} aria-hidden="true" />,
      name: t({ message: "Discord", comment: "Setup Community step link" }),
      description: t`Chat with players, get help with ports, and share what you're playing.`,
    },
    {
      url: "https://github.com/QuiverLauncher/quiver-launcher",
      icon: <FaGithub size={18} aria-hidden="true" />,
      name: t({ message: "GitHub", comment: "Setup Community step link" }),
      description: t`Report bugs, suggest features, or follow development.`,
    },
    {
      url: "https://quiverlauncher.com/developer",
      icon: <Code size={18} aria-hidden="true" />,
      name: t({ message: "For developers", comment: "Setup Community step link" }),
      description: t`Submit a port, fan project, or tool to Quiver's catalog.`,
    },
  ];
  return (
    <>
      <p className="m-0 text-sm leading-relaxed text-text-2">
        <Trans>Everything is ready. Browse Discover to add apps to your library, or connect with the Quiver community anytime:</Trans>
      </p>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {links.map((item) => (
          <button
            key={item.url}
            type="button"
            className="group flex items-start gap-3 rounded-xl border border-line bg-panel px-4 py-3.5 text-left transition-colors hover:border-accent hover:bg-field focus-visible:border-accent"
            onClick={() => void native.openUrl(item.url)}
          >
            <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
              {item.icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1 text-sm font-semibold text-strong">
                <span>{item.name}</span>
                <ArrowUpRight size={13} className="shrink-0 text-muted transition-colors group-hover:text-accent" aria-hidden="true" />
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted">{item.description}</span>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
