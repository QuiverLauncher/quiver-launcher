/**
 * What players say about how an app runs, as on the website's Player feedback
 * tab: the list, and sharing your own (signed in; anyone can start, and
 * signing in comes first).
 */
import { animalFor } from "./animal-avatar";
import { kindOf, type ReleaseKind } from "./detail";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { Send, ArrowDownWideNarrow as SortNewest, ArrowUpNarrowWide as SortOldest, Monitor, PackageCheck, BadgeCheck, ChevronDown, CircleCheck, CircleX, Cpu, MessageSquare, Pencil, TriangleAlert, History, Gamepad2, Globe } from "lucide-react";
import { PenLine as SectionPenLine } from "lucide-react";
import { Activity as SectionActivity, MessageSquareText as SectionMessageSquareText, Filter } from "lucide-react";
import { msg, plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { MessageDescriptor } from "@lingui/core";
import { i18n } from "@quiverlauncher/i18n";
import { tierOf, type Entry, type Feedback, type FeedbackSpecs, type FeedbackTier, type Os, type Page, type Release } from "@quiverlauncher/api";
import { OS_ICONS, OS_NAMES, Score, fullDate, PlatformIcons } from "@quiverlauncher/ui";
import { useLauncher } from "./store";
import { useAccount } from "./account";
import { NOTE_LIMIT, NOT_SURE, clearDraft, missing, readDraft, saveDraft } from "./reviewDraft";
import { moveFocus } from "./spatial";
import { pcSpecs } from "./specs";
import { FIRST_REVIEWS, answer, appKey, keptAnswer } from "./app-memory";

export type Result = FeedbackTier;
/** What the player asked to do: give feedback with this answer, or edit what they gave. */
export type Intent = Result | "edit";

// The labels put in the language when shown, not here, where the module loads before any is picked.
/** The results in a word or two, for the Your experience box's buttons. */
const SHORT_RESULTS: Record<Result, MessageDescriptor> = {
  runs: msg({ message: "Great", comment: "Button: the app runs great" }),
  minor: msg({ message: "Minor issues", comment: "Button: the app runs well, with minor issues" }),
  major: msg({ message: "Major issues", comment: "Button: the app runs poorly, with major issues" }),
  broken: msg({ message: "Doesn't run", comment: "Button: the app doesn't run" }),
};

const RESULTS: Record<Result, { label: MessageDescriptor; tone: string; Icon: typeof CircleCheck }> = {
  runs: { label: msg`Runs great`, tone: "positive", Icon: CircleCheck },
  minor: { label: msg`Runs well, minor issues`, tone: "minor", Icon: CircleCheck },
  major: { label: msg`Runs poorly, major issues`, tone: "caution", Icon: TriangleAlert },
  broken: { label: msg`Doesn't run`, tone: "negative", Icon: CircleX },
};
/** The answers, best first. */
const TIERS: readonly Result[] = ["runs", "minor", "major", "broken"];

/** The review list's filters: what's chosen in each. */
type ReviewFilterState = {
  mySystem: boolean;
  myVersion: boolean;
  similarPc: boolean;
  version: "all" | "stable" | "beta" | "nightly" | "older";
  results: Record<Result, boolean>;
  written: boolean;
  replied: boolean;
  hideFixed: boolean;
  sort: "newest" | "oldest";
};
const NO_FILTERS: ReviewFilterState = {
  mySystem: false,
  myVersion: false,
  similarPc: false,
  version: "all",
  results: { runs: true, minor: true, major: true, broken: true },
  written: false,
  replied: false,
  hideFixed: false,
  sort: "newest",
};

/** A version as compared: no "v", no case. */
const bareVersion = (v: string | undefined) => (v ?? "").trim().replace(/^v/i, "").toLowerCase();

/** The newest release of each kind (Stable, Beta, Nightly, as the Releases tab sorts them), by its version. */
function latestOf(releases: Release[]): Partial<Record<ReleaseKind, string>> {
  const out: Partial<Record<ReleaseKind, string>> = {};
  for (const r of releases) out[kindOf(r)] ??= r.version;
  return out;
}

/** A graphics card's maker and series ("nvidia 40" for an RTX 4070): two cards alike when they match. */
function gpuFamily(gpu: string | null | undefined): string | null {
  if (!gpu) return null;
  const name = gpu.toLowerCase();
  const maker = /nvidia|geforce|rtx|gtx/.test(name) ? "nvidia" : /amd|radeon|\brx\b/.test(name) ? "amd" : /intel|arc|iris|uhd/.test(name) ? "intel" : /apple|\bm[1-9]\b/.test(name) ? "apple" : null;
  const model = name.match(/\b(\d{3,5})\b/)?.[1];
  return maker && model ? `${maker} ${model.slice(0, model.length - 2)}` : maker;
}

function filterReviews(
  items: Feedback[],
  f: ReviewFilterState,
  here: { os: string; myVersion?: string; myGpu: string | null; latest: Partial<Record<ReleaseKind, string>> },
): Feedback[] {
  const latestAll = new Set(Object.values(here.latest).map(bareVersion));
  const myFamily = gpuFamily(here.myGpu);
  const out = items.filter((r) => {
    if (f.mySystem && r.platform !== here.os) return false;
    if (f.myVersion && (!here.myVersion || bareVersion(r.version) !== bareVersion(here.myVersion))) return false;
    if (f.similarPc && (!myFamily || gpuFamily(r.specs?.gpu) !== myFamily)) return false;
    if (f.version === "older" ? latestAll.has(bareVersion(r.version)) || !r.version : f.version !== "all" && bareVersion(r.version) !== bareVersion(here.latest[f.version])) return false;
    if (!f.results[tierOf(r)]) return false;
    if (f.written && !r.body.trim()) return false;
    if (f.replied && !r.replies?.length) return false;
    return true;
  });
  return f.sort === "oldest" ? [...out].sort((a, b) => a.createdAt - b.createdAt) : [...out].sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * The review list's filters, as the Releases tab's: toggles for your setup, pills for the version (Latest stable with
 * its number), coloured pills for each result, then toggles for the rest and the order.
 */
/** The reviews' order, as the library's sort beside its search: at the top right, on their title's row. */
function ReviewSort({ value: f, set }: { value: ReviewFilterState; set: (f: ReviewFilterState) => void }) {
  return (
    <span className="quiet-select review-sort">
      {f.sort === "newest" ? <SortNewest size={15} className="quiet-select-icon" aria-hidden="true" /> : <SortOldest size={15} className="quiet-select-icon" aria-hidden="true" />}
      <select aria-label={t`Sort`} value={f.sort} onChange={(e) => set({ ...f, sort: e.target.value as ReviewFilterState["sort"] })}>
        <option value="newest">{t`Newest first`}</option>
        <option value="oldest">{t`Oldest first`}</option>
      </select>
      <ChevronDown size={14} aria-hidden="true" />
    </span>
  );
}

const GLOBAL_REVIEW_FILTERS = "review-filters-global";
/** The filters made global (Make global), else none on. */
function globalReviewFilters(): ReviewFilterState {
  try {
    const kept = JSON.parse(localStorage.getItem(GLOBAL_REVIEW_FILTERS) ?? "null") as Partial<ReviewFilterState> | null;
    return { ...NO_FILTERS, ...kept, results: { ...NO_FILTERS.results, ...kept?.results } };
  } catch {
    return NO_FILTERS;
  }
}

function ReviewFilters({ value: f, set, latest, myVersion, os }: { value: ReviewFilterState; set: (f: ReviewFilterState) => void; latest: Partial<Record<ReleaseKind, string>>; myVersion?: string; os: string }) {
  const toggle = (key: "mySystem" | "myVersion" | "similarPc" | "written" | "replied" | "hideFixed", Icon: ComponentType<{ size?: number; "aria-hidden"?: boolean | "true" }>, name: ReactNode, tip: string, disabled = false) => (
    // A pill pressed on or off, blue while on.
    <button type="button" className="filter-toggle-pill" aria-pressed={f[key]} disabled={disabled} data-tip={tip} onClick={() => set({ ...f, [key]: !f[key] })}>
      <Icon size={14} aria-hidden="true" />
      {name}
    </button>
  );
  // Make global: these filters as every app's starting ones.
  const [madeGlobal, setMadeGlobal] = useState(false);
  const makeGlobal = () => {
    try {
      localStorage.setItem(GLOBAL_REVIEW_FILTERS, JSON.stringify(f));
    } catch {
      /* Not kept: this page still shows them. */
    }
    setMadeGlobal(true);
    window.setTimeout(() => setMadeGlobal(false), 2000);
  };
  const versions: [ReviewFilterState["version"], ReactNode, string | undefined][] = [
    ["all", t`All versions`, undefined],
    ["stable", t`Latest stable`, latest.stable],
    ["beta", t`Latest beta`, latest.beta],
    ["nightly", t`Latest nightly`, latest.nightly],
    ["older", t`Older`, undefined],
  ];
  return (
    <div className="review-filters" role="group" aria-label={t`Review filters`}>
      {/* Every toggle on one row (your setup | the rest), every pill on the next (version | result | order), lines between. */}
      <div className="release-filters filter-pills">
        {/* With this computer's system's own icon (Windows', Apple's, Linux'…). */}
        {toggle("mySystem", OS_ICONS[os] ?? Monitor, t`My OS only`, t`Only reviews from players on the same operating system as you.`)}
        {toggle(
          "myVersion",
          PackageCheck,
          myVersion ? (
            <>
              {t`My version`} <b className="pill-version">{myVersion}</b>
            </>
          ) : (
            t`My version`
          ),
          t`Only reviews of the version you have installed.`,
          !myVersion,
        )}
        {toggle("similarPc", Cpu, t`Similar PC`, t`Only reviews from players with a graphics card like yours, where they shared it.`)}
        <span className="release-filters-gap" aria-hidden="true" />
        {toggle("written", MessageSquare, t`With written review`, t`Hides ratings that have no words.`)}
        {toggle("replied", BadgeCheck, t`Developer replied`, t`Only reviews the app's developer answered.`)}
        {toggle("hideFixed", CircleCheck, t`Hide fixed`, t`Hides reviews the developer says an update fixed.`)}
      </div>
      <div className="release-filters filter-pills">
        {/* One version at a time: side by side, as Settings' choices. */}
        <div className="segmented review-versions" role="group" aria-label={t`Version`}>
          {versions
            .filter(([key, , v]) => key === "all" || key === "older" || v)
            .map(([key, name, v]) => (
              <button key={key} type="button" aria-pressed={f.version === key} onClick={() => set({ ...f, version: key })}>
                {name}
                {v && <b className="pill-version">{v}</b>}
              </button>
            ))}
        </div>
        <span className="release-filters-gap" aria-hidden="true" />
        {TIERS.map((result) => {
          const { label, Icon } = RESULTS[result];
          return (
            <button
              key={result}
              type="button"
              className={f.results[result] ? "pill release-pill on" : "pill release-pill"}
              data-result={result}
              aria-pressed={f.results[result]}
              data-tip={i18n._(label)}
              onClick={() => set({ ...f, results: { ...f.results, [result]: !f.results[result] } })}
            >
              <Icon size={14} aria-hidden="true" />
              {/* Short (Great, Minor issues…), the whole on hover. */}
              {i18n._(SHORT_RESULTS[result])}
            </button>
          );
        })}
        {/* At the right: these filters for every app's page, as the Releases filters have. */}
        <button type="button" className="release-make-global" data-tip={t({ message: "Use these filters on every app's Reviews tab", comment: "Tooltip on the review filters' Make global button" })} onClick={makeGlobal}>
          <Globe size={14} aria-hidden="true" />
          {madeGlobal ? t({ message: "Made global", comment: "Releases filters' Make global button, just pressed" }) : t({ message: "Make global", comment: "Button at the right of an app's Releases filters: they apply to every app" })}
        </button>
      </div>
    </div>
  );
}

/**
 * One review's box: tinted with its result's colour, half the list's width, as tall as the one beside it, cut to a
 * height. When what's in it doesn't fit, an arrow at its foot opens its row (`open`): both boxes, whole.
 */
function ReviewBox({ tone, open = false, onToggle, own, children }: { tone: string; open?: boolean; onToggle?: () => void; /** The player's own, in the first row. */ own?: boolean; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const wide = open;
  const [over, setOver] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || wide) return;
    const check = () => setOver(el.scrollHeight > el.clientHeight + 2);
    check();
    const seen = new ResizeObserver(check);
    seen.observe(el);
    return () => seen.disconnect();
  }, [wide]);
  return (
    // A stop of its own, for a controller's d-pad (and Tab) to read down the list, which has no buttons.
    <article ref={box} className={own ? "review panel own-review-card" : "review panel"} data-tone={tone} data-wide={wide || undefined} data-over={(over && !wide) || undefined} tabIndex={0}>
      {children}
      {over && onToggle && (
        <button type="button" className="review-expand" aria-expanded={wide} aria-label={wide ? t`Show less` : t`Show all`} onClick={onToggle}>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      )}
    </article>
  );
}

export function ResultBadge({ result }: { result: Result }) {
  const { label, tone, Icon } = RESULTS[result];
  return (
    <span className={`result-badge ${tone}`}>
      <Icon size={15} /> {i18n._(label)}
    </span>
  );
}

/** Why others can't see the player's own feedback, if they can't. */
const ownStatus = (own: Feedback) =>
  own.moderatorHidden
    ? t`A moderator hid your feedback, so others can't see it.`
    : own.underReview
      ? t`Your feedback is waiting for a moderator to review it before others can see it.`
      : null;

/** The release a player tried, among the facts under their name. */
/**
 * A review's opening words, picked out when they're one of the short phrases players often start with ("Runs amazing",
 * "Few issues"…): at most four words, before the first comma or full stop.
 */
const LEAD_PHRASES =
  /^((?:it |game |app )?(?:runs?|works?|plays?) (?:amazing(?:ly)?|great|perfect(?:ly)?|flawless(?:ly)?|fine|well|smooth(?:ly)?|good|ok(?:ay)?|badly|poorly|terribly)|(?:a )?(?:few|some|minor|small|major|lots of|many) (?:issues|problems|bugs|glitches|crashes|hiccups)|(?:no|zero) (?:issues|problems|bugs|crashes)(?: at all)?|(?:doesn't|does not|won't|will not|can't|cannot) (?:run|work|start|launch|boot|open)|(?:crashes|freezes|stutters) (?:a lot|constantly|often|sometimes|on (?:start|launch|startup|boot))|(?:not|barely) (?:playable|working)|(?:fully |almost |mostly )?playable|(?:perfect|flawless|great|solid|smooth|stable|unplayable|broken)(?: experience| port| performance)?)(?=[\s]*[.,!:;\-—–]|$)/i;

function withLead(body: string): ReactNode {
  const found = body.match(LEAD_PHRASES);
  if (!found || found[0].split(/\s+/).length > 4) return body;
  return (
    <>
      <span className="review-lead">{found[0]}</span>
      {body.slice(found[0].length)}
    </>
  );
}

/** Themes players often bring up, each with its tone (its pill's colour) and the words that bring it up. */
const THEMES: [MessageDescriptor, "good" | "bad" | "note", RegExp][] = [
  [msg({ message: "100% completion", comment: "A theme of recent reviews: players finished the whole game with it" }), "good", /100\s?%|\bcomplet(?:ed|ion)\b|\bbeat (?:it|the game)\b|\bfinished (?:it|the game)\b/i],
  [msg({ message: "Easy setup", comment: "A theme of recent reviews" }), "good", /\beasy (?:to )?(?:set ?up|install)|\bsetup was easy|\bout of the box\b|\bplug and play\b/i],
  [msg({ message: "Smooth performance", comment: "A theme of recent reviews" }), "good", /\bsmooth(?:ly)?\b|\b(?:60|120|144) ?fps\b|\bno (?:lag|stutter)/i],
  [msg({ message: "Controller works", comment: "A theme of recent reviews" }), "good", /\b(?:controller|gamepad)s? (?:works?|worked|support is great)\b/i],
  [msg({ message: "Online works", comment: "A theme of recent reviews" }), "good", /\b(?:online|multiplayer|netplay) (?:works?|worked)\b/i],
  [msg({ message: "Mods work", comment: "A theme of recent reviews" }), "good", /\bmods? (?:works?|worked|loads?)\b/i],
  [msg({ message: "Crashes after start screen", comment: "A theme of recent reviews" }), "bad", /\bcrash\w* (?:after|at|on) (?:the )?(?:start|title|splash|menu|loading)/i],
  [msg({ message: "Random crashes", comment: "A theme of recent reviews" }), "bad", /\brandom(?:ly)? crash|\bcrashes randomly\b|\bcrashes (?:a lot|often|constantly)\b/i],
  [msg({ message: "Black screen", comment: "A theme of recent reviews" }), "bad", /\bblack screen\b/i],
  [msg({ message: "Stuttering", comment: "A theme of recent reviews" }), "bad", /\bstutter|\bframe ?drops?\b|\blaggy\b/i],
  [msg({ message: "Audio problems", comment: "A theme of recent reviews" }), "bad", /\b(?:audio|sound) (?:issues?|problems?|glitch\w*|bugs?|crackl\w*|stutter\w*|cuts? out)|\bcrackling\b|\bno (?:sound|audio)\b/i],
  [msg({ message: "Graphics glitches", comment: "A theme of recent reviews" }), "bad", /\bgraphic(?:al|s)? (?:glitch\w*|bugs?|issues?)|\btexture (?:glitch\w*|issues?)|\bflicker/i],
  [msg({ message: "Lost saves", comment: "A theme of recent reviews" }), "bad", /\b(?:lost|lose|losing|corrupt\w*) (?:my |the |all )?saves?\b|\bsaves? (?:got )?(?:corrupt|deleted|lost)/i],
  [msg({ message: "Controller problems", comment: "A theme of recent reviews" }), "bad", /\b(?:controller|gamepad) (?:not|doesn'?t|isn'?t|issues?|problems?)|\binput lag\b/i],
  [msg({ message: "Hard to set up", comment: "A theme of recent reviews" }), "bad", /\bhard to (?:set ?up|install)|\bconfusing setup\b|\bsetup (?:is|was) (?:hard|confusing|a pain)/i],
  [msg({ message: "Needs game files", comment: "A theme of recent reviews: players had to supply ROMs, BIOS, keys or the original game" }), "note", /\bneed(?:s|ed)? (?:the |your |a )?(?:roms?|bios|keys|firmware|original (?:game|files))\b/i],
  [msg({ message: "No crashes", comment: "A theme of recent reviews: players say it never crashed" }), "good", /\bno crash|\bnever crash|\bzero crash|\bwithout (?:a single |any )?crash|\brock[- ]solid\b/i],
];

/**
 * A theme said the other way round ("doesn't stutter", "controller doesn't work"): the one it then means, by its place
 * in THEMES (Stuttering → Smooth performance, Random crashes → No crashes…); null when it then means nothing.
 */
const FLIPPED: Record<number, number | null> = { 1: 14, 2: 9, 3: 13, 6: 16, 7: 16, 9: 2, 13: 3, 14: 1 };
/** Words that turn what follows round, close before it in the same part of a sentence. */
const NEGATED = /\b(?:no|not|never|without|zero|hardly|barely|doesn'?t|don'?t|didn'?t|isn'?t|wasn'?t|won'?t|can'?t|couldn'?t|haven'?t|hasn'?t|nor)\b[^.!?,;:]{0,22}$/i;

const THEME_PATTERNS = THEMES.map(([, , words]) => new RegExp(words.source, "gi"));

/** The themes one review brings up, each said as it means it (a "no" before a theme turns it round, FLIPPED). */
function themesOf(body: string): Set<number> {
  const found = new Set<number>();
  THEME_PATTERNS.forEach((pattern, i) => {
    pattern.lastIndex = 0;
    for (const match of body.matchAll(pattern)) {
      const before = body.slice(Math.max(0, (match.index ?? 0) - 40), match.index);
      // Already a "no" in the words themselves ("no lag", "no crashes"): as it is.
      const negated = !/^(?:no|never|zero|without)\b/i.test(match[0]) && NEGATED.test(before);
      if (!negated) found.add(i);
      else if (FLIPPED[i] != null) found.add(FLIPPED[i] as number);
    }
  });
  return found;
}

/**
 * The themes several recent reviews bring up ("Easy setup", "Crashes after start screen"), as bubbles rising behind
 * Overall health, each in its own tone.
 */
function WordBubbles({ reviews }: { reviews?: Feedback[] }) {
  const found = useMemo(() => {
    if (!reviews?.length) return [];
    const least = Math.max(2, Math.ceil(reviews.length * 0.05));
    const each = reviews.map((r) => themesOf(r.body));
    return THEMES.map(([label, tone], i) => ({ label, tone, count: each.filter((themes) => themes.has(i)).length }))
      .filter((theme) => theme.count >= least)
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);
  }, [reviews]);
  if (!found.length) return null;
  return (
    <div className="health-bubbles" aria-hidden="true">
      {found.map(({ label, tone }, i) => (
        <span key={label.id} className="health-bubble" data-tone={tone} data-depth={i < 2 ? "near" : "mid"} style={{ left: `${[4, 54, 28, 74][i]}%`, animationDelay: `${-i * 1.25}s` }}>
          {i18n._(label)}
        </span>
      ))}
    </div>
  );
}

/**
 * The computer a piece of feedback was tried on, in one line: system, processor, graphics card, memory. Specs its
 * author kept from other players (only they, the developer and Quiver staff get them) say so.
 */
/** A computer's parts in few words: Windows 11 as W11, Intel Core i9-13900K as i9-13900K, NVIDIA GeForce RTX 4070 as
 * NVIDIA RTX 4070, Processor as CPU. */
const tidy = (name: string) => name.replace(/\((R|TM|C)\)|®|™/gi, "").replace(/\s{2,}/g, " ").trim();
const shortOs = (os: string) => tidy(os).replace(/^(Microsoft\s+)?Windows\s*(\d+)(\s+(Home|Pro|Enterprise|Education|N))*\b/i, "W$2");
const shortCpu = (cpu: string) =>
  tidy(cpu)
    .replace(/@\s*[\d.]+\s*GHz/i, "")
    .replace(/\b\d+-Core\b/i, "")
    .replace(/\bwith Radeon.*$/i, "")
    .replace(/^Intel\s+Core\s+(?=(i\d|Ultra))/i, "")
    .replace(/^Intel\s+Core\s+/i, "Core ")
    .replace(/^AMD\s+(?=Ryzen)/i, "")
    .replace(/\b(\d+(th|rd|nd|st) Gen)\b/i, "")
    .replace(/\bCPU\b/i, "")
    .replace(/\bProcessor\b/i, "CPU")
    .replace(/\s{2,}/g, " ")
    .trim();
const shortGpu = (gpu: string) =>
  tidy(gpu)
    .replace(/\bGeForce\s+/i, "")
    .replace(/\bLaptop GPU\b/i, "Laptop")
    .replace(/^(Intel)\s+(.*?)\s*Graphics\b/i, "$1 $2")
    .replace(/\s{2,}/g, " ")
    .trim();

/** Handhelds and console-like PCs, by their chip where only they have it, or by name where the player writes it. */
const DEVICES: { name: string; said: RegExp; chip?: RegExp }[] = [
  { name: "Steam Deck", said: /\bsteam ?deck\b/i, chip: /custom (apu|gpu) 0(405|932)|van ?gogh|sephiroth/i },
  { name: "Steam Machine", said: /\bsteam ?machine\b/i },
  { name: "ROG Xbox Ally", said: /\bxbox (rog )?ally\b|\brog xbox ally\b/i },
  { name: "ROG Ally", said: /\brog ally\b/i },
  { name: "Legion Go", said: /\blegion go\b/i },
  { name: "MSI Claw", said: /\bmsi claw\b/i },
];

/** The device a player tried an app on: told by its parts first, else by what they wrote. */
export function devicesOf(specs: FeedbackSpecs | undefined, words: string) {
  const parts = specs ? [specs.cpu, specs.gpu].join(" ") : "";
  const byChip = DEVICES.filter((d) => d.chip?.test(parts));
  return (byChip.length ? byChip : DEVICES.filter((d) => d.said.test(words))).map((d) => d.name);
}

export function SpecsLine({ specs, specsPublic, words = "" }: { specs?: FeedbackSpecs; specsPublic?: boolean; words?: string }) {
  const devices = devicesOf(specs, words);
  if (!specs && !devices.length) return null;
  specs ??= {};
  const ram = specs.ramGb === undefined ? undefined : i18n.number(specs.ramGb);
  const parts = [
    specs.osVersion && shortOs(specs.osVersion),
    specs.cpu && shortCpu(specs.cpu),
    specs.gpu && shortGpu(specs.gpu),
    ram !== undefined && t({ message: `${ram} GB RAM`, comment: "The memory of the computer a player tried an app on" }),
  ].filter(Boolean);
  // A known device: its name as a pill, in place of the parts (which its tooltip keeps).
  if (devices.length)
    return (
      <p className="review-specs review-devices">
        {devices.map((name) => (
          <span key={name} className="review-device-pill" data-tip={parts.length ? parts.join(" · ") : undefined}>
            <Gamepad2 size={13} aria-hidden="true" />
            {name}
          </span>
        ))}
        {specsPublic === false && (
          <span className="chip">
            <Trans comment="On PC specs only the app's developer and the player who shared them can see">Not shown to other players</Trans>
          </span>
        )}
      </p>
    );
  if (!parts.length) return null;
  return (
    // The whole line as its tooltip too: cut short with "…" where it doesn't fit.
    <p className="review-specs" data-tip={parts.join(" · ")}>
      <Cpu size={13} aria-hidden />
      <span>
        <span className="sr-only">
          <Trans comment="Before the computer a player tried an app on">PC specs:</Trans>
        </span>
        {parts.join(" · ")}
        {specsPublic === false && (
          <span className="chip">
            <Trans comment="On PC specs only the app's developer and the player who shared them can see">Not shown to other players</Trans>
          </span>
        )}
      </span>
    </p>
  );
}

/**
 * The player's own feedback on an app, one for each platform they said how it ran on, newest first (`mine`), and the
 * newest (`own`): undefined while loading, none signed out.
 */
export function useOwnFeedback(entry: Entry, on: boolean) {
  const { user, ownReviews } = useAccount();
  const [mine, setMine] = useState<Feedback[] | undefined>();
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!on || !user) {
      setMine([]);
      return;
    }
    let live = true;
    ownReviews(entry.id).then(
      (r) => live && setMine(r),
      () => live && setMine([]),
    );
    return () => void (live = false);
  }, [entry.id, user?.id, on, round]); // eslint-disable-line react-hooks/exhaustive-deps
  return { own: mine && (mine[0] ?? null), mine, refresh: () => setRound((r) => r + 1) };
}

/** Beside the other tabs, as on the website: one tap to say how it ran. */
export function ReportPrompt({ entry, count, own, onShare }: { entry: Entry; count: number; own: Feedback | null | undefined; onShare: (intent: Intent) => void }) {
  const { user } = useAccount();
  if (user && readDraft(user.id, entry.id))
    return (
      <section className="panel report-prompt done draft">
        <p>
          <Pencil size={16} aria-hidden /> <Trans>Your feedback isn't shared yet. What you wrote is still here.</Trans>
        </p>
        <button type="button" className="text-button" onClick={() => onShare("edit")}>
          <Trans>Finish your feedback</Trans>
        </button>
      </section>
    );
  if (own)
    return (
      <section className="panel report-prompt done">
        <p>
          <CircleCheck size={16} aria-hidden /> {ownStatus(own) ?? t`Thanks for sharing how it ran.`}
        </p>
        <button type="button" className="text-button" onClick={() => onShare("edit")}>
          <Trans>Update your feedback</Trans>
        </button>
      </section>
    );
  return (
    <section className="panel report-prompt" aria-label={t`How did it run`}>
      <h2>
        <Trans>Played it? How did it run?</Trans>
      </h2>
      <p className="muted">{count ? t`Your feedback helps the next player know what to expect.` : t`Nobody has said yet. Be the first.`}</p>
      <div className="report-prompt-answers">
        {TIERS.map((result) => (
          <button key={result} type="button" className={`report-answer ${RESULTS[result].tone}`} onClick={() => onShare(result)}>
            {
              {
                runs: t`Runs great`,
                minor: t({ message: "Minor issues", comment: "Answer to “How did it run?”: it runs well, with minor issues" }),
                major: t({ message: "Major issues", comment: "Answer to “How did it run?”: it runs poorly, with major issues" }),
                broken: t`Doesn't run`,
              }[result]
            }
          </button>
        ))}
      </div>
    </section>
  );
}

/**
 * Beside a wide page's tabs: what players said of how it runs, the four answers as one bar, and the way to all they
 * said (the Player feedback tab), or to be the first to say. On that tab (no `onOpen`), just what they said.
 */
/** How many reports before Overall health shows bubbles of what they said. */
const BUBBLES_FROM = 5;

/** Words that say nothing on their own, left out of what reviews have in common. */
const PLAIN = new Set("a an the and or but if so to of in on at by for with from as is are was were be been being it its it's this that these those i i'm i've me my we our you your he she they them their there here have has had do does did done not no yes very really just also too much more most some any all can could would should will get got go going one two still even only than then when what which who how about into over out up down like well lot lots bit game app thing things way time quite pretty works work worked working run runs running play played playing make made use used using need needs".split(" "));
const WORD = /[\p{L}\p{N}'-]+/gu;
const wordsOf = (body: string) => (body.toLowerCase().replace(/[#>*_`~[\]()!]/g, " ").match(WORD) ?? []).map((w) => w.replace(/^['-]+|['-]+$/g, "")).filter(Boolean);
/** A review's runs of one to three words, none starting or ending on a plain word. */
function phrasesOf(body: string): string[] {
  const w = wordsOf(body);
  const out = new Set<string>();
  for (let i = 0; i < w.length; i++)
    for (let n = 1; n <= 3 && i + n <= w.length; n++) {
      const run = w.slice(i, i + n);
      if (PLAIN.has(run[0]) || PLAIN.has(run[n - 1]) || run.some((x) => x.length < 2 && !/\d/.test(x))) continue;
      if (n === 1 && run[0].length < 4) continue;
      out.add(run.join(" "));
    }
  return [...out];
}
/** A few of a review's own words, around what it has in common with others ("…the high frame rate is…"). */
function quoteOf(body: string, phrase?: string) {
  const plain = body.replace(/[#>*_`~[\]()!]/g, " ").split(/\s+/).filter(Boolean);
  const low = plain.map((w) => w.toLowerCase().replace(/^['-]+|[^\p{L}\p{N}]+$/gu, ""));
  const key = phrase?.toLowerCase().split(" ") ?? [];
  let at = key.length ? low.findIndex((_, i) => key.every((k, j) => low[i + j] === k)) : -1;
  if (at < 0) at = 0;
  const from = Math.max(0, at - 1);
  const to = Math.min(plain.length, at + Math.max(key.length, 1) + 1);
  const words = plain.slice(from, to).join(" ").replace(/[.,;:]+$/, "");
  return `${from > 0 ? "…" : ""}${words}${to < plain.length ? "…" : ""}`;
}

/**
 * Each review's say in a few words: of its own phrases, the one the most other reviews share too (a longer one
 * winning a tie: "high frame rate" over "frame"), else its likeliest on its own.
 */
/** Each review's shared phrase (common), and its most its-own one (unique): words no other review uses. */
function keyPhrasesBoth(reviews: Feedback[]): { common: Map<string, string>; unique: Map<string, string> } {
  const cap = (ph: string) => ph.charAt(0).toUpperCase() + ph.slice(1);
  const per0 = reviews.map((r) => [r.id, phrasesOf(r.body)] as const);
  const shared0 = new Map<string, number>();
  for (const [, ps] of per0) for (const ph of ps) shared0.set(ph, (shared0.get(ph) ?? 0) + 1);
  const unique = new Map<string, string>();
  for (const [id, ps] of per0) {
    // Its own: used by it alone, the longest (two or three words saying something), else its longest word.
    const own = ps.filter((ph) => shared0.get(ph) === 1).sort((a, b) => b.split(" ").length - a.split(" ").length || b.length - a.length)[0];
    if (own) unique.set(id, cap(own));
  }
  return { common: keyPhrasesShared(per0, shared0, cap), unique };
}
function keyPhrasesShared(per: (readonly [string, string[]])[], shared: Map<string, number>, cap: (s: string) => string): Map<string, string> {
  const out = new Map<string, string>();
  for (const [id, ps] of per) {
    let best = "";
    let score = 0;
    for (const ph of ps) {
      const n = ph.split(" ").length;
      const sc = (shared.get(ph) ?? 1) * (1 + 0.35 * (n - 1)) + ph.length / 100;
      if (sc > score) [best, score] = [ph, sc];
    }
    if (best) out.set(id, cap(best));
  }
  return out;
}

/**
 * Enough reviews, mostly saying the same: a few of them rising behind a box as bubbles, each the player's animal, their
 * result's mark and a word or two of what they said; most say what most said, but a few always say something else.
 */
export function HealthBubbles({ entry, reviews }: { entry: Entry; reviews?: Feedback[] }) {
  const { client } = useLauncher();
  // Not just the first few: up to a few pages of them, so the bubbles can go round many different players.
  const issues = entry.reportIssues ?? 0;
  const minor = entry.reportMinor ?? 0;
  const said: Record<Result, number> = { runs: entry.recommended ?? 0, minor, major: issues - minor, broken: entry.reportBroken ?? 0 };
  const total = said.runs + issues + said.broken;
  const many = `bubbles|${entry.slug}`;
  const [own, setOwn] = useState<Feedback[] | undefined>(() => keptAnswer<Feedback[]>(many));
  useEffect(() => {
    if (total < BUBBLES_FROM || (reviews && reviews.length > 0)) return;
    let live = true;
    answer(many, async () => {
      const got: Page<Feedback> = await client.reviews(entry.slug, null, 50);
      return got.items;
    }).then(
      (all) => live && setOwn(all),
      () => {},
    );
    return () => void (live = false);
  }, [entry.slug, total, Boolean(reviews?.length)]); // eslint-disable-line react-hooks/exhaustive-deps
  const pool = own?.length ? own : reviews;
  // Shared by every place: the next review in turn, and which each place shows now, so no two show the same at once.
  const shared = useRef({ next: 0, showing: new Map<number, string>() });
  const both = useMemo(() => (pool?.length ? keyPhrasesBoth(pool) : null), [pool]);
  if (total < BUBBLES_FROM || !pool || !both) return null;
  const consensus = TIERS.reduce((best, r) => (said[r] > said[best] ? r : best), TIERS[0]);
  // Most saying the same: at least half of them.
  if (said[consensus] * 2 < total) return null;
  const words = both.common;
  const worded = pool.filter((r) => words.has(r.id));
  const most = worded.filter((r) => tierOf(r) === consensus).slice(0, 8);
  // Every other say there is, once at least (two of the commonest).
  const others = TIERS.filter((r) => r !== consensus).flatMap((r) => worded.filter((x) => tierOf(x) === r).slice(0, 1));
  const picked = [...most, ...others.slice(0, 4)];
  if (!most.length || picked.length < 2) return null;
  // The others spread among the rest, not all at the end.
  const mixed = picked.map((r, i) => [r, (i * 7) % picked.length] as const).sort((x, y) => x[1] - y[1]).map(([r]) => r);
  // Every worded review in turn, those first; each place takes the next one each time round, so they don't repeat.
  const queue = [...mixed, ...worded.filter((r) => !mixed.includes(r))];
  const depths: Depth[] = [..."nm".split("").map((d) => (d === "n" ? "near" : "mid") as Depth), ...Array<Depth>(8).fill("far")];
  return (
    <div className="health-bubbles" aria-hidden="true">
      {depths.map((depth, i) => (
        <Bubble key={i} queue={queue} start={i} shared={shared.current} depth={depth} words={words} unique={both.unique} />
      ))}
    </div>
  );
}

type Depth = "near" | "mid" | "far";

/** One place a bubble rises from: each time round another review, said another way, from somewhere else along it. */
function Bubble({ queue, start, shared, depth, words, unique }: { queue: Feedback[]; start: number; shared: { next: number; showing: Map<number, string> }; depth: Depth; words: Map<string, string>; unique: Map<string, string> }) {
  const [round, setRound] = useState(0);
  // The next review in turn not shown by another place right now (when there are enough to choose from).
  const take = () => {
    const others = new Set([...shared.showing].filter(([at]) => at !== start).map(([, id]) => id));
    for (let tries = 0; tries < queue.length; tries++) {
      const i = shared.next++ % queue.length;
      if (!others.has(queue[i].id)) return i;
    }
    return shared.next++ % queue.length;
  };
  const [at, setAt] = useState(take);
  const r = queue[at % queue.length];
  shared.showing.set(start, r.id);
  const tier = tierOf(r);
  const Mark = RESULTS[tier].Icon;
  // A mix: some say how it ran (its mark and name), others in their own words, as speech or a thought.
  const kind = (["result", "speech", "thought"] as const)[(start + round) % 3];
  const left = 2 + ((start * 37 + round * 53) % 84);
  return (
    // Some nearer (bigger, clearer, quicker), some further off (smaller, fainter, slower); spread through their rise
    // from the start, already on their way.
    <span
      className="health-bubble"
      data-tone={RESULTS[tier].tone}
      data-depth={depth}
      data-kind={kind}
      style={{ left: `${left}%`, "--from": `${(start * 23 + round * 37) % 55}%`, animationDelay: `${-((start * 1.7) % (depth === "far" ? 11 : 8))}s` } as CSSProperties}
      onAnimationIteration={() => {
        shared.showing.delete(start);
        setAt(take());
        setRound((n) => n + 1);
      }}
    >
      <span className="health-bubble-animal">{animalFor(r.author)}</span>
      {kind === "result" ? (
        <>
          <Mark size={12} />
          {i18n._(RESULTS[tier].label)}
        </>
      ) : (
        // Mostly around what it shares with others; every third time round, something only it said.
        <span className="health-bubble-quote">“{quoteOf(r.body, ((start * 5 + round * 2) % 3 === 0 && unique.get(r.id)) || words.get(r.id))}”</span>
      )}
    </span>
  );
}

/** At a glance's say of how it runs: its bubbles, its bar, and one plain line in the colour of what most said. */
export function HealthGlance({ entry }: { entry: Entry }) {
  const issues = entry.reportIssues ?? 0;
  const minor = entry.reportMinor ?? 0;
  const said: Record<Result, number> = { runs: entry.recommended ?? 0, minor, major: issues - minor, broken: entry.reportBroken ?? 0 };
  const total = said.runs + issues + said.broken;
  // Too few to say what most think: it says so, and asks.
  if (total < BUBBLES_FROM)
    return (
      <div className="health-glance" data-tone="few">
        <p className="health-glance-line">{t({ message: "Not many reviews yet", comment: "At a glance: an app with fewer than 5 reviews" })}</p>
        <p className="health-glance-sub">{t`Played it? Share how it runs.`}</p>
      </div>
    );
  const top = TIERS.reduce((best, r) => (said[r] > said[best] ? r : best), TIERS[0]);
  const share = said[top] / total;
  // The general tone of the reviews, in a few words: no numbers.
  const strong = share >= 0.7;
  const line =
    share < 0.5
      ? t({ message: "Reviews are mixed", comment: "At a glance: no one answer from over half the reviews" })
      : top === "runs"
        ? strong
          ? t({ message: "Reviews are glowing!", comment: "At a glance: nearly all reviews say it runs great" })
          : t({ message: "Reviews are looking good!", comment: "At a glance: most reviews say it runs great" })
        : top === "minor"
          ? strong
            ? t({ message: "Reviews are mostly positive", comment: "At a glance: nearly all reviews say it runs with minor issues" })
            : t({ message: "Reviews are fairly positive", comment: "At a glance: most reviews say it runs with minor issues" })
          : top === "major"
            ? strong
              ? t({ message: "Reviews are mostly negative", comment: "At a glance: nearly all reviews say it has major issues" })
              : t({ message: "Reviews are lukewarm", comment: "At a glance: most reviews say it has major issues" })
            : strong
              ? t({ message: "Reviews are negative", comment: "At a glance: nearly all reviews say it doesn't run" })
              : t({ message: "Reviews are mostly negative", comment: "At a glance: most reviews say it doesn't run" });
  return (
    <div className="health-glance" data-tone={share >= 0.5 ? RESULTS[top].tone : "mixed"}>
      <HealthBubbles entry={entry} />
      <p className="health-glance-line">{line}</p>
      <div className="runs-bar" aria-hidden="true">
        {TIERS.map((r) => said[r] > 0 && <span key={r} className={`runs-${RESULTS[r].tone}`} style={{ flexGrow: said[r] }} />)}
      </div>
    </div>
  );
}

export function HowItRuns({ entry, onOpen, recentReviews, bubbles = true }: { entry: Entry; onOpen?: () => void; /** Its bubbles behind it (not where what holds it has its own). */ bubbles?: boolean; /** Player feedback's: the reviews its bubbles are read from. */ recentReviews?: Feedback[] }) {
  // `reportIssues` counts minor and major issues; older sites don't tell them apart, so theirs read as major.
  const issues = entry.reportIssues ?? 0;
  const minor = entry.reportMinor ?? 0;
  const said: Record<Result, number> = { runs: entry.recommended ?? 0, minor, major: issues - minor, broken: entry.reportBroken ?? 0 };
  const total = said.runs + issues + said.broken;
  // Beside the page's tabs: the recent reviews' themes too, once there are more than five (the first page, as the
  // Player feedback tab asks it, shared).
  const { client } = useLauncher();
  const [recent, setRecent] = useState<Feedback[] | undefined>(() => (onOpen ? keptAnswer<Page<Feedback>>(appKey.reviews(entry.slug))?.items : undefined));
  useEffect(() => {
    if (!onOpen) return;
    let live = true;
    answer(appKey.reviews(entry.slug), () => client.reviews(entry.slug, null, FIRST_REVIEWS)).then(
      (page) => live && setRecent(page.items),
      () => {},
    );
    return () => void (live = false);
  }, [entry.slug, onOpen ? 1 : 0]); // eslint-disable-line react-hooks/exhaustive-deps
  // What most players said, tinting the box (app.css): the answer given most.
  const box = useRef<HTMLElement>(null);
  // Its counts in full ("7 people said it ran great") that don't fit on one row: without "people" ("7 said it ran
  // great"), marked tight (app.css). Measured in full each time the box changes size.
  const countsRow = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = countsRow.current;
    const outer = box.current;
    if (!el || !outer) return;
    // Always one row: each in full at first; too long, the small ones shortened first (without "person/people", then
    // short: "7 run great"), the big one (said most) last, only if still needed.
    const check = () => {
      const kids = [...el.children] as HTMLElement[];
      const bottom = (k: HTMLElement) => k.offsetTop + k.offsetHeight;
      const wraps = () => el.scrollWidth > el.clientWidth + 1 || kids.some((k) => Math.abs(bottom(k) - bottom(kids[0])) > 2);
      for (const k of kids) delete k.dataset.say;
      const small = kids.filter((k) => !k.classList.contains("runs-lead"));
      const big = kids.filter((k) => k.classList.contains("runs-lead"));
      for (const [which, say] of [[small, "mid"], [small, "short"], [big, "mid"], [big, "short"]] as const) {
        if (!wraps()) return;
        for (const k of which) k.dataset.say = say;
      }
    };
    check();
    const sized = new ResizeObserver(check);
    sized.observe(outer);
    return () => sized.disconnect();
  }, [total, said.runs, said.minor, said.major, said.broken]);
  const consensus = total > 0 ? TIERS.reduce((best, result) => (said[result] > said[best] ? result : best), TIERS[0]) : undefined;
  return (
    <section ref={box} className="panel content-panel how-it-runs" data-consensus={consensus ? RESULTS[consensus].tone : undefined} aria-labelledby="how-it-runs-title">
      {/* What most said, as a review's badge, at the top right (said once: not again under it). */}
      {consensus && <ResultBadge result={consensus} />}
      {bubbles && <HealthBubbles entry={entry} reviews={recentReviews ?? recent} />}
      <WordBubbles reviews={recentReviews ?? recent} />
      <h2 id="how-it-runs-title" className="eyebrow section-title">
        <SectionActivity size={15} aria-hidden="true" />
        <Trans comment="Heading beside an app's README: what players said of how it runs, overall">OVERALL HEALTH</Trans>
      </h2>
      <Score runs={said.runs} issues={issues} minor={minor} broken={said.broken} />
      {/* Its counts each in their own colour, as the bar's parts (Score's own grey ones hidden here); said in full where
          the box is wide enough (app.css). */}
      {total > 0 && (() => {
        // One said by far the most (at least twice as many as any other): bigger and bolder.
        const counts = { runs: said.runs, minor: said.minor, major: said.major, broken: said.broken };
        const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
        const lead = sorted[0][1] > 0 && sorted[0][1] >= 2 * sorted[1][1] ? sorted[0][0] : undefined;
        const leads = (k: string) => (lead === k ? " runs-lead" : "");
        return (
        <span ref={countsRow} className="runs-counts">
          {said.runs > 0 && <span className={`runs-positive${leads("runs")}`}><><span className="runs-short">{plural(said.runs, { one: "# runs great", other: "# run great" })}</span><span className="runs-long">{plural(said.runs, { one: "# person said it ran great", other: "# people said it ran great" })}</span><span className="runs-mid">{plural(said.runs, { one: "# said it ran great", other: "# said it ran great" })}</span></></span>}
          {said.minor > 0 && <span className={`runs-minor${leads("minor")}`}><><span className="runs-short">{plural(said.minor, { one: "# minor issues", other: "# minor issues" })}</span><span className="runs-long">{plural(said.minor, { one: "# person had minor issues", other: "# people had minor issues" })}</span><span className="runs-mid">{plural(said.minor, { one: "# had minor issues", other: "# had minor issues" })}</span></></span>}
          {said.major > 0 && <span className={`runs-caution${leads("major")}`}><><span className="runs-short">{plural(said.major, { one: "# major issues", other: "# major issues" })}</span><span className="runs-long">{plural(said.major, { one: "# person had major issues", other: "# people had major issues" })}</span><span className="runs-mid">{plural(said.major, { one: "# had major issues", other: "# had major issues" })}</span></></span>}
          {said.broken > 0 && <span className={`runs-negative${leads("broken")}`}><><span className="runs-short">{plural(said.broken, { one: "# doesn't run", other: "# don't run" })}</span><span className="runs-long">{plural(said.broken, { one: "# person said it doesn't run", other: "# people said it doesn't run" })}</span><span className="runs-mid">{plural(said.broken, { one: "# said it doesn't run", other: "# said it doesn't run" })}</span></></span>}
        </span>
        );
      })()}
      {/* The split the words beside it give, drawn. */}
      {total > 0 && (
        <div className="runs-bar" aria-hidden="true">
          {TIERS.map((result) => said[result] > 0 && <span key={result} className={`runs-${RESULTS[result].tone}`} style={{ flexGrow: said[result] }} />)}
        </div>
      )}
      {onOpen && (
        <button type="button" className="text-button" onClick={onOpen}>
          {total ? <Trans>See what players said</Trans> : <Trans>Be the first to say how it runs</Trans>}
        </button>
      )}
    </section>
  );
}

/**
 * Beside an app's page, on every tab: what players said of how it runs (all of it is on the Player feedback tab under
 * it); opened, the player's own say (ReportPrompt), which closes again once they've answered, the tab's form taking it from there.
 * Closed to start with, so the page's top stays simple, unless the player left feedback unfinished, which it shows to
 * come back to.
 */
export function FeedbackBox({
  entry,
  count,
  own,
  onShare,
}: {
  entry: Entry;
  count: number;
  own: Feedback | null | undefined;
  onShare: (intent: Intent) => void;
}) {
  const { user } = useAccount();
  const [open, setOpen] = useState(() => Boolean(user && readDraft(user.id, entry.id)));
  const box = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  // Escape or Back closes it, ahead of the page going back. Not from under a dialog or menu, or on a page covered by another.
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !box.current?.getClientRects().length || document.querySelector('[role="dialog"], [role="menu"], .menu.floating')) return;
      e.stopImmediatePropagation();
      if (box.current.contains(document.activeElement)) toggle.current?.focus({ preventScroll: true });
      setOpen(false);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [open]);
  const name = entry.projectName;
  return (
    <section ref={box} className="panel feedback-box" data-open={open || undefined} aria-label={t`What players said`}>
      <h2 className="eyebrow section-title">
        <SectionMessageSquareText size={15} aria-hidden="true" />
        <Trans comment="Heading over what players said of how an app runs, and the player's own say">WHAT PLAYERS SAID</Trans>
      </h2>
      <div className="feedback-box-head">
        <Score runs={entry.recommended} issues={entry.reportIssues} minor={entry.reportMinor} broken={entry.reportBroken} />
        <button
          ref={toggle}
          type="button"
          className="feedback-box-toggle"
          aria-expanded={open}
          aria-label={open ? t`Hide your feedback for ${name}` : t`Say how ${name} ran for you`}
          title={open ? t`Hide` : t`Say how it ran for you`}
          onClick={() => setOpen(!open)}
        >
          <ChevronDown size={18} aria-hidden="true" />
        </button>
      </div>
      {open && <ReportPrompt entry={entry} count={count} own={own} onShare={(intent) => (setOpen(false), onShare(intent))} />}
    </section>
  );
}

export function FeedbackTab({
  entry,
  releases,
  own,
  mine,
  onSaved,
  intent,
  onIntentDone,
  onShare,
  part,
}: {
  entry: Entry;
  /** Only one part of it, as its own box on a wide page: the player's review, the overall health, or the rest (the reviews). */
  part?: "review" | "health" | "list";
  /** The releases loaded so far, to say which one was tested. */
  releases: Release[] | undefined;
  own: Feedback | null | undefined;
  /** All the player's feedback on it, one for each platform, newest first (useOwnFeedback). */
  mine: Feedback[] | undefined;
  onSaved: () => void;
  intent: Intent | null;
  onIntentDone: () => void;
  onShare: (intent: Intent) => void;
}) {
  const { client, config, installs } = useLauncher();
  const { user } = useAccount();
  const install = installs[entry.id];
  // The list's filters (ReviewFilters): as left for this app, while the page is open.
  const [filters, setFilters] = useState<ReviewFilterState>(globalReviewFilters);
  // The filters in their box under the title, opened by the filter button beside the order.
  // As left last, on every app's page: closed by hand, it stays closed.
  const [filtersOpen, setFiltersOpenState] = useState(() => localStorage.getItem("review-filters-open") === "1");
  const setFiltersOpen = (open: boolean) => {
    setFiltersOpenState(open);
    try {
      localStorage.setItem("review-filters-open", open ? "1" : "0");
    } catch {
      /* Not kept: it still opens and closes. */
    }
  };
  // How many filters are on (the order isn't one): on the filter button, so they show while their box is closed.
  const filtersOn =
    (["mySystem", "myVersion", "similarPc", "written", "replied", "hideFixed"] as const).filter((k) => filters[k]).length +
    (filters.version !== "all" ? 1 : 0) +
    (Object.values(filters.results).some((on) => !on) ? 1 : 0);
  // This computer's graphics card, for Similar PC: read once it's asked for.
  const [myGpu, setMyGpu] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!filters.similarPc || myGpu !== undefined) return;
    pcSpecs(config).then(
      (specs) => setMyGpu(specs?.gpu ?? null),
      () => setMyGpu(null),
    );
  }, [filters.similarPc, myGpu, config]);
  // The first page, when it was asked ahead (app-memory.ts's prefetchReviews), drawn as the tab opens.
  const kept = keptAnswer<Page<Feedback>>(appKey.reviews(entry.slug));
  const [list, setList] = useState<Feedback[] | undefined>(() => kept?.items);
  // Four at first, two rows of two (the Discussions box comes under them, App.tsx); Show more, four more, loading more
  // as it needs; Show less, back to four.
  const [shown, setShown] = useState(4);
  // The reviews the filters let through, in the order chosen.
  const latest = latestOf(releases ?? []);
  // The player's own review isn't listed with the others: it's shown in the share box instead.
  const shownOf = (items: Feedback[]) => filterReviews(user ? items.filter((r) => r.userId !== user.id) : items, filters, { os: config.os, myVersion: install && !install.local ? install.version : undefined, myGpu: myGpu ?? null, latest });
  const [openRows, setOpenRows] = useState<Set<number>>(new Set());
  const [next, setNext] = useState<string | null>(() => (kept && !kept.isDone ? kept.nextCursor : null));
  const [round, setRound] = useState(0);
  // The form, with the answer picked to open it, if any; `asked` counts the presses that asked for it (an answer in the
  // box at the page's top, a button here), each taking the focus to its answer.
  // `platform` is "" for feedback on another platform than those they've said how it ran on.
  const [form, setForm] = useState<{ picked?: Result; platform?: ""; asked: number } | null>(null);
  const ask = (picked?: Result, platform?: "") => setForm((f) => ({ picked, platform, asked: (f?.asked ?? 0) + 1 }));
  function load(cursor: string | null) {
    // Ten at a time: the first page is the one address the site keeps for
    // every launcher, so it rarely reaches the site's database.
    // The first page shared with one asked ahead; after a change (`round`), asked anew.
    const asked = cursor || round ? client.reviews(entry.slug, cursor, FIRST_REVIEWS) : answer(appKey.reviews(entry.slug), () => client.reviews(entry.slug, null, FIRST_REVIEWS));
    asked.then(
      (page) => {
        setList((l) => (cursor ? [...(l ?? []), ...page.items] : page.items));
        setNext(page.isDone ? null : page.nextCursor);
      },
      () => setList((l) => l ?? []),
    );
  }
  useEffect(() => {
    load(null);
  }, [client, entry.slug, round]); // eslint-disable-line react-hooks/exhaustive-deps
  // Keep separate FeedbackTab parts (review / health / list) in sync when a review is saved.
  useEffect(() => {
    const onSync = (e: Event) => {
      if ((e as CustomEvent<string>).detail === entry.id) setRound((r) => r + 1);
    };
    window.addEventListener("quiver-review-saved", onSync);
    return () => window.removeEventListener("quiver-review-saved", onSync);
  }, [entry.id]);
  // Asked for before signing in, or from elsewhere on the page: the form opens once signed in.
  useEffect(() => {
    if (!user || !intent || part === "health" || part === "list") return;
    ask(intent === "edit" ? undefined : intent);
    onIntentDone();
  }, [user, intent]); // eslint-disable-line react-hooks/exhaustive-deps
  // Unsent feedback from before (another tab, or a restart) opens the form again, leaving the focus be.
  useEffect(() => {
    if (part !== "health" && part !== "list" && user && readDraft(user.id, entry.id)) setForm((f) => f ?? { asked: 0 });
  }, [user?.id, entry.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const empty = list !== undefined && list.length === 0 && !next;
  const reviewEl = (
    <>
      {/* Sharing happens in the Your experience box itself, page by page, in its place in the row. */}
      {/* Signed in with nothing shared yet: the form, empty, straight away (as Change opens it). */}
      {user && (form || (mine !== undefined && !own)) ? (
        <ReviewEditor
          userId={user.id}
          entry={entry}
          mine={mine}
          picked={form?.picked}
          startPlatform={form?.platform}
          asked={form?.asked ?? 0}
          releases={releases ?? []}
          onCancel={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            onSaved();
            setRound((r) => r + 1);
            window.dispatchEvent(new CustomEvent("quiver-review-saved", { detail: entry.id }));
          }}
        />
      ) : user && own && mine ? (
        // Their review just as anyone's is shown; only its You tag, and Published and Change at its foot, differ.
        card(
          own,
          -1,
          <>
            {ownStatus(own) && <p className="muted own-review-status">{ownStatus(own)}</p>}
            <div className="own-review-foot">
              <span className="own-review-published">
                <CircleCheck size={15} aria-hidden="true" />
                <Trans comment="On the player's own review, once shared">Published</Trans>
              </span>
              <button type="button" className="button secondary" onClick={() => ask()}>
                <Pencil size={13} aria-hidden="true" /> <Trans comment="Button on the player's own published review: change it">Change</Trans>
              </button>
              <button type="button" className="button secondary" onClick={() => ask(undefined, "")}>
                <Trans comment="Button on the player's own published review: share how it ran on another OS">Add another platform</Trans>
              </button>
            </div>
          </>,
        )
      ) : (
        <div className="share-prompt panel">
          <MessageSquare size={24} />
          <h3>{empty ? t`Nobody has shared how it runs yet` : t`Your experience helps the next person`}</h3>
          <p>{!user ? t`Sign in to share how it runs for you.` : empty ? t`Be the first to say how it went.` : t`Tell others how it ran after following the setup.`}</p>
          {/* The first step itself: how it ran, four short buttons in its colours; one picked opens the next page. */}
          <div className="share-results">
            {(Object.keys(RESULTS) as Result[]).map((result) => {
              const { Icon, tone } = RESULTS[result];
              return (
                <button key={result} type="button" className={`share-result ${tone}`} data-tip={i18n._(RESULTS[result].label)} onClick={() => onShare(result)}>
                  <Icon size={15} aria-hidden="true" />
                  {i18n._(SHORT_RESULTS[result])}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
  // One box of the page on its own (a wide page shows each where the player put it): the player's review, or the health.
  if (part === "review" || part === "health")
    return (
      <section className="feedback feedback-part" aria-label={t`Reviews`}>
        <div className="feedback-first-row" data-part={part}>
          {part === "review" ? (
            // Its own box, as Overall health's: its title, and as tall; blue until shared, then the colour of what it says.
            <div className="panel content-panel my-review-box" data-tone={user && own && mine && !form ? RESULTS[tierOf(own)]?.tone : undefined}>
              <h2 className="eyebrow section-title my-review-title">
                <SectionPenLine size={15} aria-hidden="true" />
                <Trans comment="Title of the player's own review box on an app's page, in capitals">MY REVIEW</Trans>
              </h2>
              {reviewEl}
            </div>
          ) : (
            <HowItRuns entry={entry} recentReviews={list} />
          )}
        </div>
      </section>
    );
  return (
    <section className="feedback" aria-label={t`Reviews`}>
      {/* The first row: the prompt (or what you shared), How it runs, and what recent reviews say, side by side. */}
      {part !== "list" && <div className="feedback-first-row">
      {reviewEl}
      <HowItRuns entry={entry} recentReviews={list} />
      </div>}
      {/* The reviews' own title, as the Releases tab's, then their filters. */}
      <h3 className="release-section-title feedback-list-title">
        <SectionMessageSquareText size={16} aria-hidden="true" />
        <Trans comment="Title over the list of players' reviews and its filters, in the Reviews box">Reviews</Trans>
        {/* As the library's search bar has it: lit while the filters show. */}
        <button type="button" className={`tool icon-only review-filter-button${filtersOpen ? " on" : ""}`} aria-label={t`Filters`}
          data-tip={t`Filters`}
          data-tip-key={t({ message: "Left click", comment: "In a tooltip, beside a mouse with its left button filled in: left-clicking the button…" })}
          data-tip-mouse="left"
          data-tip-hint={filtersOpen ? t({ message: "Hide filters", comment: "Player feedback's filter button: what a click does" }) : t({ message: "Show filters", comment: "Player feedback's filter button: what a click does" })}
          data-tip-key2={filtersOn > 0 ? t({ message: "Right-click", comment: "In a tooltip, beside a mouse: right-clicking the button…" }) : undefined}
          data-tip-hint2={filtersOn > 0 ? t({ message: "Clear all filters", comment: "Player feedback's filter button: what a right-click does" }) : undefined}
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen(!filtersOpen)}
          // A right-click clears every filter (the order stays).
          onContextMenu={(e) => {
            e.preventDefault();
            setFilters({ ...NO_FILTERS, sort: filters.sort });
          }}
        >
          <Filter size={16} aria-hidden="true" />
          {filtersOn > 0 && <span className="review-filter-count">{filtersOn}</span>}
        </button>
        <ReviewSort value={filters} set={setFilters} />
      </h3>
      {filtersOpen && (
        <div className="review-filters-box">
          <ReviewFilters value={filters} set={setFilters} latest={latestOf(releases ?? [])} myVersion={install && !install.local ? install.version : undefined} os={config.os} />
        </div>
      )}
      {list === undefined ? (
        <div className="more" role="status" aria-label={t`Loading player notes`}>
          <span className="spinner" />
        </div>
      ) : (
        <>
          {/* Two side by side, each half as wide; one too long for its box opens across both. */}
          <div className="review-grid">{shownOf(list.filter((r) => !r.fixed)).slice(0, shown).map((review, i) => card(review, i))}</div>
          {!filters.hideFixed && shownOf(list.filter((r) => r.fixed)).length > 0 && (
            <details className="fixed-reviews">
              <summary>{t`Fixed in an update (${shownOf(list.filter((r) => r.fixed)).length})`}</summary>
              {shownOf(list.filter((r) => r.fixed)).map((review) => card(review))}
            </details>
          )}
        </>
      )}
      {list !== undefined && (shownOf(list.filter((r) => !r.fixed)).length > shown || next || shown > 4) && (
        <div className="feedback-more">
        {(shownOf(list.filter((r) => !r.fixed)).length > shown || next) && (
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            setShown(shown + 4);
            if (next && shownOf(list.filter((r) => !r.fixed)).length <= shown + 4) load(next);
          }}
        >
          <Trans>Show more</Trans>
        </button>
        )}
        {shown > 4 && (
          <button type="button" className="button secondary" onClick={() => setShown(4)}>
            <Trans>Show less</Trans>
          </button>
        )}
        </div>
      )}
    </section>
  );
  function card(review: Feedback, i = -1, foot?: ReactNode) {
    // Its row (two reviews to a row): opened together by either one's arrow.
    const row = i < 0 ? -1 - i : Math.floor(i / 2);
    return (
          // A stop of its own, for a controller's d-pad (and Tab) to read down the list, which has no buttons.
          <ReviewBox
            key={review.id}
            own={Boolean(foot)}
            tone={RESULTS[tierOf(review)].tone}
            open={i >= 0 && openRows.has(row)}
            onToggle={
              i >= 0
                ? () =>
                    setOpenRows((s) => {
                      const next = new Set(s);
                      if (!next.delete(row)) next.add(row);
                      return next;
                    })
                : undefined
            }
          >
            <div className="review-header">
              <div className="review-author">
                <span className="avatar animal" aria-hidden="true">{animalFor(review.author)}</span>
                <div>
                  <strong>
                    {review.author}
                    {user?.id === review.userId && <span className="you-tag">
                        <Trans comment="Tag by the player's own name on their feedback">You</Trans>
                      </span>}
                  </strong>
                  <small>
                    {fullDate(review.createdAt)}
                    {review.platform && <span className="review-os" data-tip={OS_NAMES[review.platform]}> · <PlatformIcons os={[review.platform]} /></span>}
                  </small>
                </div>
              </div>
              {/* As My review's: the version it was tried on above how it ran, at the right. */}
              <div className="review-picks">
                {review.version && (
                  <span className="review-version-chip">
                    <History size={14} aria-hidden="true" />
                    {review.version}
                  </span>
                )}
                <ResultBadge result={tierOf(review)} />
              </div>
            </div>
            {review.body && <p className="review-body">{withLead(review.body)}</p>}
            <SpecsLine specs={review.specs} specsPublic={review.specsPublic} words={review.body} />
            {review.fixed && (
              <p className="fixed-note">
                <CircleCheck size={13} aria-hidden /> {t`The developer says ${review.fixed.version} fixed this.`}
              </p>
            )}
            {!review.fixed && review.disputed && (
              <p className="fixed-note disputed">
                <TriangleAlert size={13} aria-hidden /> <Trans>Its author says it's still broken after the last fix.</Trans>
              </p>
            )}
            {!!review.replies?.length && (
              <div className="review-replies">
                {review.replies.map((reply) => (
                  <div key={reply.id} className="review-reply">
                    <div className="review-reply-head">
                      <strong>{reply.author}</strong>
                      <span className="developer-tag">
                        <BadgeCheck size={11} aria-hidden /> <Trans comment="Tag on a reply from the app's verified developer">Developer</Trans>
                      </span>
                      <small>{fullDate(reply.createdAt)}</small>
                    </div>
                    <p>{reply.body}</p>
                  </div>
                ))}
              </div>
            )}
            {foot}
          </ReviewBox>
    );
  }
}

// Put in the language when shown, as RESULTS are.
const CHOICES: [Result, MessageDescriptor][] = [
  ["runs", msg`A nearly flawless experience after following the setup on this page.`],
  ["minor", msg`Mostly enjoyable, with infrequent or minor issues, or I had to do some setup this page didn't mention.`],
  ["major", msg`It runs, but has frequent or severe problems, such as crashes, broken controls or features, or very poor performance, which make it unpleasant to play.`],
  ["broken", msg`It wouldn't install, open, or start.`],
];

/**
 * The website's form: how it went, where, which release, and a note. Saving
 * again replaces what the player said before for that platform; what they
 * said for other platforms stays. It starts on their feedback for this
 * computer's platform, or else their newest. The app needn't be installed.
 * The release starts on the installed one; otherwise the player picks one, or
 * Not sure, so a report never lacks it only because nobody looked. Anything
 * but "Runs great" needs a note saying what went wrong. Tried on this
 * computer's platform, its PC specs go with it: shown to other players unless
 * unticked, and to the app's developer either way.
 */
function ReviewEditor({
  userId,
  entry,
  mine,
  picked,
  startPlatform,
  asked,
  releases,
  onCancel,
  onSaved,
}: {
  userId: string;
  entry: Entry;
  /** Their feedback on it, one for each platform, newest first; undefined while loading. */
  mine: Feedback[] | undefined;
  picked?: Result;
  /** "" to start on a platform of their choosing, for feedback on another one. */
  startPlatform?: "";
  /** More with each press that asks for the form (FeedbackTab), which takes the focus to its answer. */
  asked: number;
  releases: Release[];
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { config, installs, catalog } = useLauncher();
  const { review, user } = useAccount();
  const userName = user?.name ?? "";
  const install = installs[entry.id];
  // A release the site withdrew can't be named.
  // The release played a good while, lately: the installed one, half an hour or more in all, played in the last 30 days.
  const playedLately = install?.releaseId && (install.playTime ?? 0) >= 1800 && install.lastPlayed && Date.now() - install.lastPlayed < 30 * 86_400_000 ? install.releaseId : undefined;
  const installed = install?.releaseId && !catalog[entry.id]?.withdrawn?.some((w) => w.version === install.version) ? install.releaseId : undefined;
  // Unsent changes from earlier (another tab, or before a restart) come back.
  const [draft] = useState(() => readDraft(userId, entry.id));
  // What they said before from the start, when it's here, so the focus goes to that answer.
  const here = config.os === "unknown" ? "" : config.os;
  // Feedback from before it named a platform is taken over by the first platform saved without feedback of its own
  // (reviews.save on the site).
  const unnamed = mine?.find((r) => !r.platform || r.platform === "unknown");
  const forPlatform = (p: string) => (p && mine?.find((r) => r.platform === p)) || unnamed;
  /** Where the form starts: on another platform when asked, else this computer's if they said, else their newest. */
  const startOn = () => {
    if (startPlatform === "") return "";
    // This computer's, set already: nothing to choose.
    if (here) return here;
    const newest = mine?.[0]?.platform;
    return here && (forPlatform(here) || !newest || newest === "unknown") ? here : (newest ?? "");
  };
  const [platform, setPlatform] = useState<string>(draft?.platform ?? startOn());
  const existing = forPlatform(platform);
  const named = (mine ?? []).filter((r) => r.platform && r.platform !== "unknown");
  // Nothing picked on an empty form: its dropdown says to pick.
  const [result, setResult] = useState<Result | "">(picked ?? draft?.result ?? (existing ? tierOf(existing) : ""));
  const [releaseId, setReleaseId] = useState(draft?.releaseId ?? (installed && releases.some((r) => r.id === installed) ? installed : ""));
  const [body, setBody] = useState(draft?.body ?? "");
  // Whether other players see the specs, once the player changed it; until then, what they chose before (shown by default).
  const [specsPublic, setSpecsPublic] = useState(draft?.specsPublic);
  const showSpecs = specsPublic ?? existing?.specsPublic ?? true;
  // This computer's specs, read as the form opens: null when none could be.
  const [specs, setSpecs] = useState<FeedbackSpecs | null>(null);
  useEffect(() => {
    let live = true;
    pcSpecs(config).then((s) => live && setSpecs(s), () => undefined);
    return () => void (live = false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Only the computer it was tried on: feedback on another platform says nothing of this one.
  const sendsSpecs = !!specs && platform === config.os;
  const shownSpecs = sendsSpecs ? specs : platform === existing?.platform ? existing?.specs : undefined;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // Changed here since opening (or kept from before): what's kept if they leave.
  const [changed, setChanged] = useState(!!draft);
  /** What they said before for a platform, in the form. */
  const load = (r: Feedback) => {
    setResult(picked ?? tierOf(r));
    setBody(r.body);
    setReleaseId(r.entryReleaseId ?? NOT_SURE);
  };
  // What they said before, when it arrives, unless they've changed it since.
  const loaded = useRef(false);
  useEffect(() => {
    if (!mine || loaded.current) return;
    loaded.current = true;
    if (changed) return;
    const p = startOn();
    setPlatform(p);
    const r = forPlatform(p);
    if (r) load(r);
  }, [mine]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Another platform: what they said for it, when they did, in the form; else what's there stays. */
  const choosePlatform = (p: string) => {
    const theirs = p ? mine?.find((r) => r.platform === p) : undefined;
    if (theirs && theirs !== existing) load(theirs);
    setChanged(true);
    setPlatform(p);
  };
  // The installed release, once the releases it's among have loaded.
  useEffect(() => {
    if (!changed && !existing && !releaseId && installed && releases.some((r) => r.id === installed)) setReleaseId(installed);
  }, [releases]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (changed) saveDraft(userId, entry.id, { result, platform, releaseId, body, ...(specsPublic === undefined ? {} : { specsPublic }) });
  }, [changed, userId, entry.id, result, platform, releaseId, body, specsPublic]);
  // Asked for by a press: its answer, if it named one (picked again in the box while the form's open, too), and the
  // focus on the answer, eased into view.
  const answers = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!asked) return;
    if (picked) setResult(picked);
    const answer = answers.current?.querySelector("select");
    if (answer instanceof HTMLElement) moveFocus(answer);
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  const edit =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      setChanged(true);
      set(value);
    };
  return (
    <form
      className="review-editor panel"
      onSubmit={(e) => {
        e.preventDefault();
        if (!result) return setMessage(t({ message: "Choose how it ran.", comment: "Review form: the How it ran dropdown is still empty" }));
        const needs = missing({ result, platform, releaseId, body }, releases.length > 0);
        if (needs)
          return setMessage(
            {
              platform: t`Choose the platform you tried.`,
              release: t`Choose the release you tried, or Not sure.`,
              note: t`Say what went wrong, so the developer and other players can make sense of it.`,
            }[needs],
          );
        setBusy(true);
        setMessage("");
        review({
          entryId: entry.id,
          result,
          body: body.trim(),
          platform: platform as Exclude<typeof config.os, "unknown">,
          ...(releaseId && releaseId !== NOT_SURE ? { entryReleaseId: releaseId } : {}),
          ...(sendsSpecs ? { specs, specsPublic: showSpecs } : specsPublic !== undefined ? { specsPublic } : {}),
        }).then(() => {
          clearDraft(userId, entry.id);
          onSaved();
        }, (error) => {
          setMessage(error instanceof Error ? error.message : String(error));
          setBusy(false);
        });
      }}
    >
      {/* As a finished review looks: their animal and name, today's date, their system (set by this computer), the
          release and how it ran as dropdowns where a review shows them; the note an empty box where its words go. */}
      <div className="review-header review-editor-head">
        <div className="review-author">
          <span className="avatar animal" aria-hidden="true">{animalFor(existing?.author ?? userName)}</span>
          <div>
            <strong>
              {existing?.author ?? userName}
              <span className="you-tag">
                <Trans comment="Tag by the player's own name on their feedback">You</Trans>
              </span>
            </strong>
            <small>
              {fullDate(Date.now())}
              {" · "}
              {here && startPlatform !== "" ? (
                <span className="review-os" data-tip={OS_NAMES[platform] ?? OS_NAMES[here]}>
                  <PlatformIcons os={[OS_NAMES[platform] ? (platform as Os) : (here as Os)]} />
                </span>
              ) : (
                <select className="review-editor-pick" aria-label={t`Tested on`} required value={platform} onChange={(e) => choosePlatform(e.target.value)}>
                  <option value="">{t`Choose a platform`}</option>
                  {Object.entries(OS_NAMES).map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </small>
          </div>
        </div>
        <div className="review-editor-picks">
            <span className="review-version-button" data-tip={t`The version you tried`} data-picked={releaseId ? "" : undefined}>
              <History size={14} aria-hidden="true" />
              <span>{releaseId === NOT_SURE ? t({ message: "Not sure", comment: "Which release the player tested" }) : (releases.find((r) => r.id === releaseId)?.version ?? t`Choose version`)}</span>
              <ChevronDown size={13} aria-hidden="true" />
              <select className="review-version-pick" aria-label={t`Tested release`} required={releases.length > 0} value={releaseId} onChange={(e) => edit(setReleaseId)(e.target.value)}>
                <option value="">{t`Choose version`}</option>
                <option value={NOT_SURE}>{t({ message: "Not sure", comment: "Which release the player tested" })}</option>
                {releases.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id === playedLately ? `${r.version}   ▶ ${t({ message: "You've recently played", comment: "In Tested release's list, after the version the player has played a lot lately" })}` : r.version}
                  </option>
                ))}
              </select>
            </span>
        <div ref={answers} className={`result-badge review-editor-result ${result ? RESULTS[result].tone : "empty"}`}>
          {result &&
            (() => {
              const Icon = RESULTS[result].Icon;
              return <Icon size={15} aria-hidden="true" />;
            })()}
          <select aria-label={t`How it ran`} required value={result} onChange={(e) => edit(setResult)(e.target.value as Result)}>
            {!result && <option value="">{t({ message: "How did it run?", comment: "Review form: the How it ran dropdown before one is picked" })}</option>}
            {CHOICES.map(([value]) => (
              <option key={value} value={value}>
                {i18n._(RESULTS[value].label)}
              </option>
            ))}
          </select>
          <ChevronDown size={13} aria-hidden="true" />
        </div>
        </div>
      </div>
      <textarea
        className="review-editor-note"
        aria-label={t({ message: "Note", comment: "The player's note about how the app ran" })}
        aria-describedby="review-note-count"
        maxLength={NOTE_LIMIT}
        required={Boolean(result) && result !== "runs"}
        rows={4}
        value={body}
        placeholder={
          result === "runs" || !result
            ? t`What worked well, and what didn't? Did you do anything to get it running or fix a problem?`
            : t`What went wrong, and when? What did you try to fix it?`
        }
        onChange={(e) => edit(setBody)(e.target.value)}
      />
      <CharacterCount id="review-note-count" length={body.length} limit={NOTE_LIMIT} />
      {shownSpecs && (
        <div className="review-specs-choice">
          <SpecsLine specs={shownSpecs} words={body} />
          <label className="toggle" data-tip={t`Show my PC specs`} data-tip-desc={t`Other players see the computer you tried it on beside your review: system, processor, graphics card and memory. Switched off, only you, the app's developer and Quiver staff can see them.`}>
            <input type="checkbox" checked={showSpecs} onChange={(e) => edit(setSpecsPublic)(e.target.checked)} />
            <span>
              <Trans>Show my PC specs</Trans>
            </span>
          </label>
        </div>
      )}
      {platform && named.some((r) => r.platform !== platform) && (
        <p className="muted review-platform-note">
          {existing
            ? t`This updates your feedback for ${OS_NAMES[platform]}. What you said for other platforms stays as it is.`
            : t`This adds feedback for ${OS_NAMES[platform]}. What you said for other platforms stays as it is.`}
        </p>
      )}
      <div className="review-editor-actions">
        <button className="button" disabled={busy}>
          <Send size={14} aria-hidden="true" />
          {busy ? t`Saving…` : existing ? t`Update notes` : t({ message: "Share", comment: "Button: share the player's feedback" })}
        </button>
        <button
          type="button"
          className="button secondary"
          disabled={busy}
          onClick={() => {
            clearDraft(userId, entry.id);
            setResult(existing ? tierOf(existing) : "");
            setBody(existing?.body ?? "");
            setReleaseId(existing?.entryReleaseId ?? (existing ? NOT_SURE : ""));
            setChanged(false);
            setMessage("");
            onCancel();
          }}
        >
          <Trans>Cancel</Trans>
        </button>
      </div>
      {message && <p role="status">{message}</p>}
    </form>
  );
}

/** "120/500" under the note, and a clear message once it's full, so typing never just stops. */
export function CharacterCount({ id, length, limit }: { id: string; length: number; limit: number }) {
  const full = length >= limit;
  return (
    <div id={id} className={`character-count${full ? " full" : ""}`}>
      <span aria-live="polite">{full ? t`You've reached the ${limit}-character limit.` : ""}</span>
      <span>
        {length}/{limit}
      </span>
    </div>
  );
}
