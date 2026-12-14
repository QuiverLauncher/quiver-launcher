/**
 * The first start's setup: a few questions in turn, in place of a banner
 * for each. The language, where apps install, a Quiver Launcher 3 library
 * to import (and whether its apps move there), where the player keeps their game copies, how apps update,
 * whether Quiver's own music plays, usage data, and signing in, each answered or skipped, and
 * Settings has them all after. Only on a computer's first start; Skip setup
 * leaves what wasn't answered to the banners that ask it otherwise.
 */
import { useEffect, useRef, useState, type ReactNode, type CSSProperties } from "react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { ArrowUpDown, Bug, ChevronLeft, ChevronRight, CircleCheck, Clock3, Cloud, Disc3, Download, FolderSearch, Gamepad2, Languages, Laptop, ListPlus, ListVideo, Maximize, MessageSquare, Monitor, Music, LayoutGrid, SkipForward, Check, BarChart3, FolderDown, History, Hand, RefreshCw, Save, Share2, ShieldCheck, Sofa, Sparkles, Tv, UserRound, Users, VolumeX, type LucideIcon } from "lucide-react";
import { useLauncher, type Settings } from "./store";
import { native } from "./native";
import { SetupWaves } from "./library-background";
import { FaDiscord, FaGithub, FaPatreon } from "react-icons/fa6";
import { BadgeCheck, Code, Globe, Heart, Server } from "lucide-react";
import { LANGUAGES, type Language } from "@quiverlauncher/i18n";
import { BANNER_ICONS, BANNER_PLACES_ICONS, BANNER_SIZES, Choice, LAYOUT_ICONS, LibraryLookPreview, NAME_PLACE_ICONS, NAME_PLACES, SEARCH_ALIGNS, SEARCH_ALIGNS_ICONS, SEARCH_SIZES, SEARCH_SIZES_ICONS } from "./library-view";
import { BANNER_PLACES, LAYOUTS, viewOf, type LibraryView } from "./view";
import { GalleryThumbnails, Search, Type } from "lucide-react";
import { dropLookKey } from "./look-own";
import { useAccount } from "./account";
import { AppsFolder, MoveOldApps } from "./settings-page";
import { notImported, OldLibraryStep } from "./old-library";
import { GameCopySettings } from "./own-copy-settings";
import { AppUpdatesSetting } from "./app-updates";
import { TelemetrySetting, useTelemetrySwitch } from "./telemetry-ui";
import { track, trackScreen } from "./telemetry";
import { BUILT_IN_MUSIC } from "./music";

type Step = "welcome" | "language" | "apps" | "v3" | "copies" | "updates" | "look" | "music" | "usage" | "account" | "support";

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
  const steps = (["welcome", "language", !phone && "apps", !phone && "v3", !phone && "copies", "updates", !phone && "look", !phone && "music", available && "usage", "account", "support"] as const).filter(Boolean) as Step[];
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
  // A new player's library starts as a grid with its playlists in the side panel, grouped by console, each group on a
  // single row; one who's chosen already keeps theirs.
  const finish = (skipped: boolean) => {
    setSettings((s) => ({
      ...s,
      ...(skipped ? {} : answered(step)),
      ...(s.groupBy === undefined && !s.byConsole ? { groupBy: "console" } : {}),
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
  const backRef = useRef(back);
  backRef.current = back;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (e.key === "Escape" && dialogs[dialogs.length - 1] === dialog.current) backRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const titles: Record<Step, string> = {
    welcome: t`Welcome to Quiver Launcher!`,
    language: t({ message: "Choose your language", comment: "The first start's setup: the language step's title" }),
    v3: imported ? t`Your Quiver Launcher 3 apps are in your library` : offering ? t`Bring your apps over from Quiver Launcher 3?` : t`Coming from Quiver Launcher 3?`,
    apps: t`Where apps install`,
    copies: t`Where are your games?`,
    updates: t`How should apps update?`,
    look: t({ message: "How do you like your games?", comment: "The first start's setup: the library style step's title" }),
    music: t({ message: "Play music in the background?", comment: "The first start's setup: the step that asks whether Quiver plays its own music" }),
    usage: t`Usage data`,
    account: t`Sign in to sync your library`,
    support: t({ message: "Keep Quiver going", comment: "The first start's setup: the last step's title, Quiver's links and donations" }),
  };
  // The last page holds for a while before the setup can end: a bar along the window's foot fills meanwhile.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(false);
    if (step !== "support") return;
    const timer = window.setTimeout(() => setReady(true), SUPPORT_WAIT);
    return () => window.clearTimeout(timer);
  }, [step]);
  // Each step's small note, centred between the buttons at the foot.
  const signedIn = Boolean(useAccount().user?.name);
  const notes: Partial<Record<Step, ReactNode>> = {
    welcome: <Trans>Just a few quick questions.<br />You can change anything later in <strong>Settings</strong>.</Trans>,
    language: <Trans>Change it anytime in <strong>Settings</strong>.</Trans>,
    apps: <Trans>Add <strong>more folders</strong> anytime in <strong>Settings</strong>.</Trans>,
    copies: <Trans>Not now? No problem. Add folders anytime in <strong>Settings</strong>.</Trans>,
    updates: <Trans>You can always update any app <strong>early</strong> yourself.</Trans>,
    look: <Trans>Fine-tune <strong>everything</strong> later in <strong>Settings → Library look</strong>.</Trans>,
    music: <Trans><strong>"Ethos"</strong> by Epic Spectrum, from freetouse.com. Swap in your own music anytime in <strong>Settings → Sounds</strong>.</Trans>,
    usage: <Trans><strong>Never</strong> your files or folders, and <strong>never linked</strong> to your account.</Trans>,
    support: <Trans>Thank you for being here. <strong>Enjoy Quiver!</strong></Trans>,
    ...(signedIn ? {} : { account: <Trans>No account? <strong>Everything still works.</strong></Trans> }),
  };
  // The timeline's name and icon for each step.
  const marks: Record<Step, [string, LucideIcon]> = {
    welcome: [t({ message: "Welcome", comment: "The setup's timeline: the first step" }), Hand],
    language: [t({ message: "Language", comment: "The setup's timeline: the language" }), Languages],
    apps: [t({ message: "Apps folder", comment: "The setup's timeline: where apps install" }), FolderDown],
    v3: [t({ message: "Quiver 3", comment: "The setup's timeline: bringing apps over from Quiver Launcher 3" }), History],
    copies: [t({ message: "Game copies", comment: "The setup's timeline: where the player's games are" }), Disc3],
    updates: [t({ message: "Updates", comment: "The setup's timeline: how apps update" }), ShieldCheck],
    look: [t({ message: "Library style", comment: "The setup's timeline: how the library looks" }), LayoutGrid],
    music: [t({ message: "Music", comment: "The setup's timeline: background music" }), Music],
    usage: [t({ message: "Usage data", comment: "The setup's timeline: usage data" }), BarChart3],
    account: [t({ message: "Account", comment: "The setup's timeline: signing in" }), UserRound],
    support: [t({ message: "Support", comment: "The setup's timeline: Quiver's links and donations" }), Heart],
  };
  // Next and Back: the page slides out (left going on, right going back), then the next slides in from the other side.
  const [moving, setMoving] = useState<{ out?: "left" | "right"; in: "left" | "right" }>({ in: "right" });
  const slideTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(slideTimer.current), []);
  const slide = (go: () => void, forward: boolean) => {
    if (moving.out) return;
    setMoving({ out: forward ? "left" : "right", in: forward ? "right" : "left" });
    window.clearTimeout(slideTimer.current);
    slideTimer.current = window.setTimeout(() => {
      go();
      setMoving({ in: forward ? "right" : "left" });
    }, 180);
  };
  return (
    <div className="overlay setup-overlay">
      {/* The library's waves across the window behind it. */}
      <SetupWaves />
      {/* The timeline over the setup's window, outside it. */}
      <div className="setup setup-frame">
        {/* Every step, in turn: its icon and name; the one it's on lit, the ones done before it ticked off. */}
        <ol className="setup-timeline">
          {steps.map((s, i) => {
            const [name, Icon] = marks[s];
            return (
              <li key={s} data-at={i === at || undefined} data-done={i < at || undefined} aria-current={i === at ? "step" : undefined}>
                {/* A click goes straight to that step, as Next and Back do, a step left by going on counting as answered. */}
                <button
                  type="button"
                  disabled={busy || i === at}
                  onClick={() =>
                    slide(() => {
                      if (i > at) setSettings((st) => ({ ...st, ...answered(step) }));
                      setOffering(false);
                      setAt(i);
                    }, i > at)
                  }
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{name}</span>
                </button>
              </li>
            );
          })}
        </ol>
      <section ref={dialog} className="detail choose setup" role="dialog" aria-label={t`Set up Quiver Launcher`}>
        <div className="detail-body">
          <div className="setup-page" key={step} data-out={moving.out} data-in={moving.in}>
          <h2 className="setup-title">
            {(() => {
              const Icon = marks[step][1];
              return <Icon size={26} aria-hidden="true" />;
            })()}
            <span>{titles[step]}</span>
          </h2>
          <div className="setup-step" data-step={step}>
            {step === "welcome" && <Welcome />}
            {step === "language" && <LanguageStep />}
            {step === "v3" && imported && (
              <>
                {imported.missing.length > 0 && <p role="status">{notImported(imported.missing)}</p>}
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
            {step === "updates" && <UpdatesStep />}
            {step === "look" && <LookStep />}
            {step === "music" && <MusicStep />}
            {step === "usage" && <UsageStep />}
            {step === "account" && <AccountStep onSignIn={onSignIn} />}
            {step === "support" && <SupportStep />}
          </div>
          </div>
          <div className="setup-nav" data-step={step}>
            <div className="setup-nav-start">
            {at > 0 && (
              <button className="setup-back" disabled={busy} onClick={() => slide(back, false)}>
                <ChevronLeft size={16} aria-hidden="true" />
                <Trans comment="The setup's previous step">Back</Trans>
              </button>
            )}
            </div>
            <p className="setup-nav-note" key={step}>{notes[step]}</p>
            <div className="setup-nav-end">
            {step !== "support" && (
              <button className="setup-skip" disabled={busy} onClick={() => finish(true)}>
                <SkipForward size={16} aria-hidden="true" />
                <Trans>Skip setup</Trans>
              </button>
            )}
            <button className={offering ? "setup-next" : "setup-next primary"} disabled={busy || (step === "support" && !ready)} onClick={() => (at >= steps.length - 1 ? next() : slide(next, true))}>
              {offering ? t`Not now` : at < steps.length - 1 ? t({ message: "Next", comment: "The setup's next step" }) : t`Start using Quiver`}
              {at < steps.length - 1 || offering ? <ChevronRight size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
            </button>
            </div>
          </div>
        </div>
        {step === "support" && (
          <div className="setup-timer" aria-hidden="true">
            <span style={{ animationDuration: `${SUPPORT_WAIT}ms` }} />
          </div>
        )}
      </section>
      </div>
    </div>
  );
}

/** How long the Support page holds before Start using Quiver can be pressed. */
const SUPPORT_WAIT = 10_000;

/** Where each of a cost's falling dollar signs starts, how big it is, and how long after the cost it falls. */
const MONEY: [string, string, string][] = [
  ["6%", "16px", "0s"],
  ["28%", "12px", "0.15s"],
  ["52%", "18px", "0.05s"],
  ["74%", "13px", "0.25s"],
  ["92%", "15px", "0.1s"],
];

/**
 * The last page: a word on what keeps Quiver running and who pays for it, and Patreon, big, to chip in; Quiver's other
 * places small under it.
 */
function SupportStep() {
  const PATREON = "https://www.patreon.com/c/quiverlauncher";
  const costs: [ReactNode, ReactNode][] = [
    [<Server size={18} aria-hidden="true" />, <Trans>The <strong>servers</strong> behind the website, the app catalog and your account</Trans>],
    [<Cloud size={18} aria-hidden="true" />, <Trans>Storage for everyone's <strong>cloud saves</strong></Trans>],
    [<ShieldCheck size={18} aria-hidden="true" />, <Trans><strong>Checking releases</strong> so harmful ones get stopped</Trans>],
    [<BadgeCheck size={18} aria-hidden="true" />, <Trans><strong>Signing certificates</strong> so Windows and macOS trust Quiver</Trans>],
  ];
  const others: [string, ReactNode, string][] = [
    ["https://quiverlauncher.com", <Globe size={15} aria-hidden="true" />, t({ message: "Website", comment: "The setup's Support page: a link" })],
    ["https://discord.gg/5XRThpWHGk", <FaDiscord size={15} aria-hidden="true" />, t({ message: "Discord", comment: "The setup's Support page: a link" })],
    ["https://github.com/QuiverLauncher/quiver-launcher", <FaGithub size={15} aria-hidden="true" />, t({ message: "GitHub", comment: "The setup's Support page: a link" })],
    ["https://quiverlauncher.com/developers/", <Code size={15} aria-hidden="true" />, t({ message: "For developers", comment: "The setup's Support page: a link" })],
  ];
  return (
    <>
      <p>
        <Trans>Quiver is <strong>free</strong>, and it's <strong>growing fast</strong>. Every bit of it is paid for by its developers, out of their own pockets, <strong>out of love</strong>:</Trans>
      </p>
      <ul className="setup-costs">
        {costs.map(([icon, text], i) => (
          <li key={i} style={{ "--i": i } as CSSProperties}>
            {icon}
            <span>{text}</span>
            {/* A few green dollar signs falling as it pops in. */}
            <span className="setup-cost-money" aria-hidden="true">
              {MONEY.map(([x, size, delay], n) => (
                <span key={n} style={{ "--x": x, "--s": size, "--d": delay } as CSSProperties}>
                  $
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
      {/* Patreon, the page's heart: its logo big, hearts floating round it, one big button. */}
      <div className="setup-patreon">
        <span className="setup-patreon-hearts" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Heart key={i} className={`setup-heart setup-heart-${i}`} />
          ))}
        </span>
        <FaPatreon className="setup-patreon-logo" aria-hidden="true" />
        <p>
          <Trans>Having a good time? Consider a <strong>small donation</strong>. Even a little keeps the lights on and new features coming.</Trans>
        </p>
        <button type="button" className="primary setup-patreon-button" onClick={() => void native.openUrl(PATREON)}>
          <Heart size={17} aria-hidden="true" />
          <Trans>Support us on Patreon</Trans>
        </button>
      </div>
      <div className="setup-other-links">
        {others.map(([url, icon, name]) => (
          <button key={url} type="button" onClick={() => void native.openUrl(url)}>
            {icon}
            {name}
          </button>
        ))}
      </div>
    </>
  );
}

/**
 * The first step: a word from the Quiver team on what Quiver Launcher 4 is to someone who knows 3 (rebuilt, the
 * same things and some more, some of it in new places), then what the setup is, and the language.
 */
function Welcome() {
  return (
    <>
      <p>
        <Trans>Find, install and play <strong>modern ports</strong> and <strong>fan projects</strong> from <strong>GitHub</strong>, <strong>GitLab</strong>, <strong>Codeberg</strong> and more. All in one place.</Trans>
      </p>
      <p>
        <Trans>Quiver Launcher 4 is <strong>rebuilt from scratch</strong>. Everything you loved, plus some shiny extras:</Trans>
      </p>
      <p>
        <Trans>A few things have moved around. Take a look and make yourself at home.</Trans>
      </p>
      <FeatureTour />
    </>
  );
}

type Feature = { key: string; title: string; text: ReactNode; art: ReactNode };

/** A picture for a feature: its icon large, with smaller ones round it for what it does. */
const art = (Main: LucideIcon, around: LucideIcon[]) => (
  <>
    <span className="tour-main">
      <Main size={46} strokeWidth={1.6} />
    </span>
    {around.map((Icon, i) => (
      <span key={i} className={`tour-around tour-around-${i}`}>
        <Icon size={20} />
      </span>
    ))}
  </>
);

/** What's new in Quiver Launcher 4, a slide at a time, each with a picture. */
function features(): Feature[] {
  return [
    { key: "cloud", title: t`Cloud saves`, text: <Trans>Your saves back up <strong>every time you play</strong>, and follow you to <strong>every computer</strong> you sign in on.</Trans>, art: art(Cloud, [Save, Laptop, Monitor]) },
    { key: "account", title: t`Sign in and sync`, text: <Trans><strong>One account</strong> for the website and Quiver. Sync your apps and playlists, share feedback and report issues without ever leaving.</Trans>, art: art(UserRound, [RefreshCw, MessageSquare, Bug]) },
    { key: "easy", title: t`Quiver's EZ setup`, text: <Trans>Just bring your <strong>ROM</strong> or <strong>disc image</strong>. Quiver finds it and handles the rest.</Trans>, art: art(Disc3, [FolderSearch, Sparkles, CircleCheck]) },
    {
      key: "protection",
      title: t`Simpler protection`,
      text: <Trans>Update <strong>right away</strong>, or wait <strong>48 hours</strong> so the Quiver team can pull a bad release first.</Trans>,
      art: (
        <>
          {art(ShieldCheck, [Download, Users])}
          <span className="tour-hours" aria-hidden="true">
            <Clock3 size={14} /> 48h
          </span>
        </>
      ),
    },
    {
      key: "views",
      title: t`Two library views`,
      text: <Trans><strong>List</strong>, inspired by Steam, or <strong>Grid</strong>, with box art, covers or icons. Your playlists, right where you want them.</Trans>,
      art: (
        <>
          <span className="tour-list">
            {[0, 1, 2, 3].map((i) => (
              <span key={i}>
                <i />
                <b />
              </span>
            ))}
          </span>
          <span className="tour-grid">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <i key={i} />
            ))}
          </span>
        </>
      ),
    },
    { key: "tv", title: t`TV mode`, text: <Trans>A <strong>full-screen</strong> launcher built for the <strong>couch</strong> and a <strong>controller</strong>.</Trans>, art: art(Tv, [Gamepad2, Sofa, Maximize]) },
    { key: "playlists", title: t`Playlists`, text: <Trans>Pick your apps, arrange them your way and <strong>share</strong> them. Follow other people's too: they <strong>stay synced</strong>.</Trans>, art: art(ListVideo, [ListPlus, ArrowUpDown, Share2]) },
    {
      key: "languages",
      title: t`Ten languages`,
      text: <Trans>Quiver speaks <strong>ten languages</strong>. Pick yours next.</Trans>,
      art: (
        <>
          {art(Languages, [])}
          {/* Each in itself, so no translation. */}
          {["Deutsch", "Français", "한국어", "Español", "中文", "Русский"].map((name, i) => (
            <span key={name} className={`tour-word tour-word-${i}`} lang={["de", "fr", "ko", "es", "zh", "ru"][i]}>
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
  // The mouse wheel over it turns the slides (one a turn, not a run of them), not the page.
  const tour = useRef<HTMLElement>(null);
  const turn = useRef(go);
  turn.current = go;
  const atNow = useRef(at);
  atNow.current = at;
  useEffect(() => {
    const el = tour.current;
    if (!el) return;
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (!delta) return;
      e.preventDefault();
      const now = Date.now();
      if (now - last < 450) return;
      last = now;
      turn.current(atNow.current + (delta > 0 ? 1 : -1));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  const n = at + 1;
  return (
    <section
      ref={tour}
      className="tour"
      aria-roledescription={t({ message: "carousel", comment: "What a screen reader calls the setup's slides of new features" })}
      aria-label={t`New in Quiver Launcher 4`}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setHeld(false)}
      onPointerDown={(e) => (swipe.current = e.clientX)}
      onPointerUp={(e) => {
        const from = swipe.current;
        swipe.current = null;
        if (from === null || Math.abs(e.clientX - from) < 40) return;
        go(at + (e.clientX < from ? 1 : -1));
      }}
    >
      <div className="tour-slides" aria-live={picked ? "polite" : "off"}>
        {slides.map((slide, i) => (
          <div
            key={slide.key}
            className="tour-slide"
            data-feature={slide.key}
            data-shown={i === at || undefined}
            role="group"
            aria-roledescription={t({ message: "slide", comment: "What a screen reader calls one of the setup's slides of new features" })}
            aria-label={t`${n} of ${total}`}
            aria-hidden={i !== at || undefined}
            inert={i !== at || undefined}
          >
            <div className="tour-art" aria-hidden="true">
              {slide.art}
            </div>
            <h3>{slide.title}</h3>
            <p>{slide.text}</p>
          </div>
        ))}
      </div>
      <div className="tour-nav">
        <button className="icon" aria-label={t`Previous feature`} title={t`Previous feature`} onClick={() => go(at - 1)}>
          <ChevronLeft size={18} />
        </button>
        <div className="tour-dots">
          {slides.map((slide, i) => (
            <button key={slide.key} className="tour-dot" aria-label={slide.title} title={slide.title} aria-current={i === at || undefined} onClick={() => go(i)} />
          ))}
        </div>
        <button className="icon" aria-label={t`Next feature`} title={t`Next feature`} onClick={() => go(at + 1)}>
          <ChevronRight size={18} />
        </button>
      </div>
    </section>
  );
}

/** The language: every one listed (each in itself), the one in use lit, a click picks it. */
function LanguageStep() {
  const { settings, setSettings } = useLauncher();
  const value = settings.language ?? "system";
  const options: [string, string, string | undefined][] = [["system", t`Same as the system`, undefined], ...LANGUAGES.map((l) => [l.code, l.name, l.code] as [string, string, string])];
  return (
    <>
    <div className="setup-languages" role="radiogroup" aria-label={t`Language`}>
      {options.map(([code, name, lang]) => (
        <button
          key={code}
          type="button"
          role="radio"
          aria-checked={value === code}
          lang={lang}
          onClick={() => setSettings((s) => ({ ...s, language: code === "system" ? undefined : (code as Language) }))}
        >
          <span>{name}</span>
          {value === code && <Check size={16} aria-hidden="true" />}
        </button>
      ))}
    </div>
    </>
  );
}

/**
 * How the library looks: its preview (as Settings' Library look has it) over a few of the main choices, each changing
 * it as it's picked. The layout first.
 */
function LookStep() {
  const { settings, setSettings } = useLauncher();
  // A new player's playlists start in the side panel (as finishing the setup has it): the preview shows them there.
  useEffect(() => {
    if (settings.library?.playlists === undefined) setSettings((s) => ({ ...s, library: { ...s.library, playlists: "side" } }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const view = viewOf(settings.library);
  // For every layout: a layout's own setting of the same (one changed in Settings before) gives way to it.
  const set = (change: Partial<LibraryView>) =>
    setSettings((s) => {
      let out: Settings = { ...s, library: { ...s.library, ...change } };
      if (!("layout" in change)) for (const layout of ["grid", "row", "sidebar"] as const) for (const key of Object.keys(change)) out = dropLookKey(out, layout, key);
      return out;
    });
  return (
    <>
      <LibraryLookPreview key={view.layout} layout={view.layout} />
      <div className="setup-look-layout">
        <Choice bare label={t({ message: "Layout", comment: "Library view option" })} options={LAYOUTS} icons={LAYOUT_ICONS} value={view.layout} onChange={(layout) => set({ layout })} />
      </div>
      {/* A few of Settings' Library look choices, as it has them. */}
      {/* The List layout has none of these: they fade in for the Grid and Simple ones. */}
      {view.layout !== "sidebar" && (
      <div className="setup-look-options view-options" key="options">
        <Choice
          labelIcon={<GalleryThumbnails size={15} aria-hidden="true" />}
          label={t({ message: "Banners", comment: "Library view option: Continue playing's banner above the library (Off, On or Tall)" })}
          options={BANNER_SIZES}
          icons={BANNER_ICONS}
          value={!view.continuePlaying ? "off" : view.tallBanner ? "tall" : "on"}
          onChange={(size) => set({ continuePlaying: size !== "off", tallBanner: size === "tall" })}
        />
        <Choice
          bare
          label={t({ message: "Place", comment: "Library view option: where the banners go (Top or Middle)" })}
          options={BANNER_PLACES}
          icons={BANNER_PLACES_ICONS}
          value={view.bannerPlace}
          onChange={(bannerPlace) => set({ bannerPlace })}
        />
        <hr className="setup-look-divider" />
        <Choice
          labelIcon={<Search size={15} aria-hidden="true" />}
          label={t({ message: "Search bar size", comment: "Library view option: the search bar small, medium or large" })}
          options={SEARCH_SIZES.filter(([size]) => size !== "1")}
          icons={SEARCH_SIZES_ICONS}
          value={String(view.searchSize) as "0" | "1" | "2"}
          onChange={(size) => set({ searchSize: Number(size) })}
        />
        <Choice
          bare
          label={t({ message: "Alignment", comment: "Library view option: the search bar in the middle or at the left" })}
          options={SEARCH_ALIGNS}
          icons={SEARCH_ALIGNS_ICONS}
          value={view.searchAlign}
          onChange={(searchAlign) => set({ searchAlign })}
        />
        <hr className="setup-look-divider" />
        <Choice
          labelIcon={<Type size={15} aria-hidden="true" />}
          label={t({ message: "Names", comment: "Library view option: where cards show their names: Off, Inside (on the picture) or Below (under it)" })}
          options={NAME_PLACES}
          icons={NAME_PLACE_ICONS}
          value={!view.names ? "off" : view.namesInside ? "inside" : "below"}
          onChange={(place) => set(place === "off" ? { names: false } : { names: true, namesInside: place === "inside" })}
        />
      </div>
      )}
    </>
  );
}

/** How apps update, said simply first. */
function UpdatesStep() {
  return (
    <>
      <p>
        <Trans>Fresh updates the moment they drop, or a little <strong>safety buffer</strong>? You pick.</Trans>
      </p>
      <AppUpdatesSetting inSetup />
    </>
  );
}

/** Usage data, said simply first. */
function UsageStep() {
  return (
    <>
      <p>
        <Trans>Help make Quiver <strong>even better</strong>. It only takes a tick.</Trans>
      </p>
      <TelemetrySetting inSetup />
    </>
  );
}

/** Where apps install: the one folder, with a way to change it. The rest of Settings' apps folders waits there. */
function AppsStep({ onBusy }: { onBusy: (busy: boolean) => void }) {
  return (
    <>
      <p className="muted">
        <Trans>New apps land here. Short on space? Pick another drive, like a <strong>Steam Deck's microSD card</strong>.</Trans>
      </p>
      <AppsFolder inSetup onBusy={onBusy} />
    </>
  );
}

function CopiesStep() {
  return (
    <>
      <p className="muted">
        <Trans>Most apps need your own copy of a game, like a <strong>ROM</strong> or <strong>disc image</strong>. Add a folder or two and let <strong>Quiver's EZ setup</strong> do the rest.</Trans>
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
      <p>
        <Trans>Set the <strong>mood</strong> while you browse.</Trans>
      </p>
      {/* Styled as the updates step's choices. */}
      <div className="app-updates">
        <div className="update-choices" role="radiogroup" aria-label={t`Background music`}>
          <button type="button" role="radio" aria-checked={on} className="add-choice update-choice" onClick={() => pick(true)}>
            <Music size={22} aria-hidden="true" />
            <span>
              <strong>{t({ message: "Play music", comment: "The setup's music step: Quiver plays its own music in the background" })}</strong>
              <small><Trans>Quiver's own soundtrack while you browse. It <strong>fades out</strong> when you play.</Trans></small>
            </span>
          </button>
          <button type="button" role="radio" aria-checked={!on} className="add-choice update-choice" onClick={() => pick(false)}>
            <VolumeX size={22} aria-hidden="true" />
            <span>
              <strong>{t({ message: "No music", comment: "The setup's music step: Quiver plays no music" })}</strong>
              <small><Trans>Peace and quiet.</Trans></small>
            </span>
          </button>
        </div>
      </div>
    </>
  );
}

function AccountStep({ onSignIn }: { onSignIn: () => void }) {
  const { user } = useAccount();
  const name = user?.name;
  let body: ReactNode;
  if (name) body = <p role="status">{t`You're signed in as ${name}.`}</p>;
  else
    body = (
      <>
        <p className="muted">
          <Trans>Sync your library <strong>across devices</strong> and review your favourite apps.</Trans>
        </p>
        <button className="primary" onClick={onSignIn}>
          <Trans>Sign in</Trans>
        </button>
      </>
    );
  return body;
}
