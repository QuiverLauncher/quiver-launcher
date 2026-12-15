/**
 * The parts of an app's page beyond Get and Play: its repository, README and
 * releases, the project's details, shortcuts, picking another version, and
 * the player's tags.
 */
import { Sparkles as TitleSparkles } from "lucide-react";
import { EZ_CREATE } from "./share-setup-ui";
import { canShareSetup } from "./share-setup";
import { ezOffered } from "./own-copy";
import { Say } from "./popup-text";
import { Zap as BtnZap, ZapOff as BtnZapOff, Trash2 as BtnTrash2 } from "lucide-react";
import { CardArt } from "./library-view";
import { Anchor as AnchorIcon } from "lucide-react";
import { ezAbout } from "./own-copy-setup";
import { ListMusic as GroupPlaylists, Tag as GroupTag, Tags as GroupCatalogTags, Gamepad2 as GroupConsoles } from "lucide-react";
import { SettingRow } from "./settings-heading";
import { createContext, Fragment, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type SVGProps, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, BadgeCheck, Ban, Check, ChevronDown, ChevronRight, CircleCheck, CircleX, Download, ExternalLink, GitBranch, Github, Gitlab, History, Package, ShieldAlert, ShieldCheck, ShieldX, ThumbsUp, TriangleAlert, X, BadgeHelp as UnverifiedBadge, ShieldQuestion as LatestUnverified } from "lucide-react";
import { Info as SectionInfo, BookOpen as SectionBookOpen } from "lucide-react";
import { Annoyed as FaceMixed, Frown as FaceSad, Meh as FaceMeh, Smile as FaceHappy } from "lucide-react";
import { Monitor as FeatureMonitor, RectangleHorizontal as FeatureRectangleHorizontal, Gauge as FeatureGauge, Scaling as FeatureScaling, Gamepad2 as FeatureGamepad2, Keyboard as FeatureKeyboard, Users as FeatureUsers, Columns2 as FeatureColumns2, SquareSplitHorizontal as FeatureSquareSplitHorizontal, Globe as FeatureGlobe, Glasses as FeatureGlasses, Puzzle as FeaturePuzzle } from "lucide-react";
import { FaSteam, FaDiscord, FaPatreon, FaGithub, FaPaypal, FaYoutube, FaReddit, FaXTwitter, FaBluesky, FaGlobe, FaBook, FaMastodon, FaTwitch, FaLink, FaFileLines } from "react-icons/fa6";
import { SiKofi, SiBuymeacoffee } from "react-icons/si";
import { msg, plural, t } from "@lingui/core/macro";
import { Plural, Trans } from "@lingui/react/macro";
import { Download as TagDownload, Save as TagSave, Gamepad2 as TagGamepad, Puzzle as TagPuzzle, SlidersHorizontal as TagSliders, Image as TagImage, Music as TagMusic, Terminal as TagTerminal, Laptop as TagLaptop, Gamepad as TagHandheld, ListChecks as TagList, Wrench as TagWrench, Hammer as TagHammer, CircleHelp as TagHelp, Users as TagUsers, Keyboard as TagKeyboard } from "lucide-react";
import { Filter, Search as SearchIcon, Zap as PioneerIcon, ScrollText as NotesIcon, History as ReleasesIcon, FileText, MonitorCheck as PlatformOnlyIcon, Package as KindStable, FlaskConical as KindBeta, Moon as KindNightly, ClockArrowUp as LatestOnlyIcon, Layers as GroupIcon, Layers2 as GroupLatestIcon, Hourglass, Globe, CircleCheckBig as ShowInstalledIcon } from "lucide-react";
import type { MessageDescriptor } from "@lingui/core";
import { ApiError, providerFor, type AiUse, type Asset, type Checking, type Client, type DeveloperProfile, type Detail, type Entry, type HistoryRelease, type Os, type Page, type Readme as ReadmeText, type Release, type ReleaseScan, type RepositoryRef, type Withdrawn } from "@quiverlauncher/api";
import { EzSetupIcon, EzShareIcon, OS_ICONS, OS_NAMES, ReleaseBadge, alertTitles, badgeState, fullDate, platformList, relativeTime, tagLabel } from "@quiverlauncher/ui";
import { hiddenOnApp, hideOnApp, hideableTags } from "./catalog-tags";
import { Markdown, readmeImages, resolveUrl } from "@quiverlauncher/ui/markdown";
import { chaptersOf, features, gameTagsOf, iconFor, linkListOf, ReadmeChapters, searchWords, suggestionsFor } from "./readme-chapters";
import { cacheOf, keepsReadme } from "./cache";
import { FIRST_RELEASES, answer, appKey, keptAnswer, prefetchApp } from "./app-memory";
import { foldFeatureLists } from "./readme-features";
import { i18n } from "@quiverlauncher/i18n";
import { updatesOf, earlyHereFor, pioneerOn, onlyPrereleases, pulledVerified, useLauncher, type Install, type Settings } from "./store";
import { launchCopies } from "./own-copy";
import { bare, changesUpTo, installedAssetName, saidOf, scanAsks, unverifiedFile, unverifiedIn, versionLabel, versionList, withdrawnAsBlocked, type Said, type Version } from "./versions";
import { native, type ShortcutRequest } from "./native";
import { AUXILIARY, formatChoices, hasBuildFor, installable, installPreference, otherSystems, releaseFor, runsHere, wantedFiles } from "./assets";
import { useAccount } from "./account";
import { correctionClient } from "./corrections";
import { track } from "./telemetry";
import { fromKey, isCustom, isLocal } from "./custom";
import { Dialog, PlaylistChoices } from "./library";
import { haloMoved } from "./spatial";

export type Source = RepositoryRef & { url: string };

/** What a source's host is called on screen. */
export const providerName = (provider: string, host?: string) =>
  provider === "github" ? "GitHub" : provider === "gitlab" ? "GitLab" : provider === "gitea" ? "Gitea / Forgejo" : provider === "bitbucket" ? "Bitbucket" : host ?? provider;

const sourceOf = (provider: string, repository?: string, host?: string): Source | null => {
  // A Gitea or Forgejo repository can be on any host: without one, there's nothing to link to.
  if (!repository || (provider === "gitea" && !host)) return null;
  const ref: RepositoryRef = { provider, ...(host ? { host } : {}), repository };
  const found = providerFor(ref);
  return found ? { ...ref, url: found.webUrl(ref) } : null;
};

/**
 * The app's page on the site, and where its code lives. Each is undefined
 * while loading, null when there's none (apps the player added have no page).
 */
export function useAppDetail(entry: Entry): { source: Source | null | undefined; detail: Detail | null | undefined } {
  const { client, library } = useLauncher();
  const custom = library.find((i) => i.id === entry.id)?.custom;
  const own = isCustom(entry.id) || isLocal(entry.id);
  // One asked ahead (app-memory.ts) draws the page whole at once.
  const [detail, setDetail] = useState<Detail | null | undefined>(() => (own ? null : keptAnswer<Detail>(appKey.detail(entry.slug))));
  useEffect(() => {
    if (own) return;
    let live = true;
    // The README with it, not after it.
    prefetchApp(client, entry.slug);
    answer(appKey.detail(entry.slug), () => client.app(entry.slug)).then(
      (d) => live && setDetail(d),
      () => live && setDetail(null),
    );
    return () => void (live = false);
  }, [client, entry.slug, own]);
  const source = custom
    ? sourceOf(custom.provider, custom.repository, custom.host)
    : isCustom(entry.id)
      ? (() => {
          const app = fromKey(entry.id);
          return sourceOf(app.provider, app.repository, app.host);
        })()
      : detail === undefined
        ? undefined
        : detail && sourceOf(detail.project.provider, detail.project.repository, detail.project.host);
  return { source, detail };
}

/** The catalog's apps for one the player added from its repository, once the catalog lists it. */
export function useListed(entry: Entry): Entry[] {
  const { listedAs, moved } = useLauncher();
  const custom = isCustom(entry.id);
  // Asked again once its repository turns out to have a new name, which the catalog may list it under.
  const now = moved[entry.id];
  const [listed, setListed] = useState<Entry[]>([]);
  useEffect(() => {
    setListed([]);
    if (!custom) return;
    let live = true;
    listedAs(entry.id).then(
      (e) => live && setListed(e),
      () => {},
    );
    return () => void (live = false);
  }, [entry.id, custom, now]); // eslint-disable-line react-hooks/exhaustive-deps
  return listed;
}

/** A release its developer marked as a pre-release, with what that means on hover. */
export function PrereleaseTag() {
  return (
    <span
      className="prerelease-tag"
      title={t`An early or experimental build the developer marked as a pre-release. It may change how things work or leave out some systems.`}
    >
      <Trans comment="A release its developer marked as a pre-release: an early or experimental build">Pre-release</Trans>
    </span>
  );
}

/**
 * The releases the site approved, newest first: 5, then 10 more at a time. Asked for once `on`: only the feedback
 * form lists them, and the site keeps no copy of this answer, so asked with every page it was the site's biggest read.
 */
export function useReleases(entry: Entry, on: boolean) {
  const { client } = useLauncher();
  const first = () => keptAnswer<Page<Release>>(appKey.releases(entry.slug));
  const [items, setItems] = useState<Release[] | undefined>(() => first()?.items);
  const [next, setNext] = useState<string | null>(() => {
    const page = first();
    return page && !page.isDone ? page.nextCursor : null;
  });
  const [loading, setLoading] = useState(false);
  function load(cursor: string | null, count: number) {
    setLoading(true);
    // The first few as app-memory.ts keeps them, maybe asked ahead; more as asked.
    const asked = cursor ? client.releases(entry.slug, count, cursor) : answer(appKey.releases(entry.slug), () => client.releases(entry.slug, count, null));
    asked.then(
      (page) => {
        setItems((list) => (cursor ? [...(list ?? []), ...page.items] : page.items));
        setNext(page.isDone ? null : page.nextCursor);
        setLoading(false);
      },
      () => (setItems((list) => list ?? []), setLoading(false)),
    );
  }
  useEffect(() => {
    if (on) return load(null, FIRST_RELEASES);
    // Not wanted yet: none of another app's, should the page have gone on to this one.
    const page = first();
    setItems(page?.items);
    setNext(page && !page.isDone ? page.nextCursor : null);
  }, [client, entry.slug, on]); // eslint-disable-line react-hooks/exhaustive-deps
  return { items, more: Boolean(next), loading, loadMore: () => load(next, 10) };
}
export type Releases = ReturnType<typeof useReleases>;

/** A verified release as the full list has it, for a site that doesn't list every release yet. */
const asHistory = (r: Release): HistoryRelease => ({
  releaseId: r.id,
  version: r.version,
  releasedAt: r.releasedAt,
  notes: r.notes ?? "",
  prerelease: r.prerelease,
  state: "verified",
  reasons: [],
  assets: r.assets,
  ...(r.installationOverride ? { installationOverride: r.installationOverride } : {}),
});

/** Releases the Releases tab shows at first, and how many more each time. */
const HISTORY_SHOWN = 10;
/**
 * Asked a hundred at a time: the site keeps that one address for every
 * launcher and clears it when the history changes, so it rarely reaches
 * the site's database. Any other size is worked out again each time.
 */
const HISTORY_PAGE = 100;

/** A page of the app's history; of its verified releases from a site that doesn't list them all yet. */
const historyPage = (client: Client, slug: string, cursor?: string | null) =>
  client.releaseHistory(slug, HISTORY_PAGE, cursor).catch((e: unknown) => {
    if (!(e instanceof ApiError && e.status === 404)) throw e;
    return client.releases(slug, HISTORY_PAGE, cursor).then((page) => ({ ...page, items: page.items.map(asHistory) }));
  });

/** The first page of every release, kept with the app's page (app-memory.ts). */
const historyFirst = (client: Client, slug: string) => answer(appKey.history(slug), () => historyPage(client, slug, null));

/**
 * An app's releases asked ahead with its page, as the pointer or the focus rests on its card (App.tsx): the page opens
 * with its Releases tab's count, and the tab whole. The address every launcher asks, which the site's cache keeps.
 */
export function prefetchHistory(client: Client, slug: string) {
  historyFirst(client, slug).catch(() => {});
}

/**
 * Every release of the app's repository, newest first, verified or not, as
 * the website's Releases tab lists them: 10, then 10 more at a time. A site
 * that doesn't list them all yet gives its verified ones. Asked for once
 * `on`; one asked ahead (prefetchHistory) shows at once, `on` or not.
 */
export function useReleaseHistory(entry: Entry, on: boolean) {
  const { client } = useLauncher();
  const [kept] = useState(() => keptAnswer<Page<HistoryRelease>>(appKey.history(entry.slug)));
  const [all, setAll] = useState<HistoryRelease[] | undefined>(kept?.items);
  const [shown, setShown] = useState(HISTORY_SHOWN);
  const [next, setNext] = useState<string | null>(kept && !kept.isDone ? kept.nextCursor : null);
  const [loading, setLoading] = useState(false);
  function load(cursor: string | null) {
    setLoading(true);
    (cursor ? historyPage(client, entry.slug, cursor) : historyFirst(client, entry.slug)).then(
      (page) => {
        setAll((list) => (cursor ? [...(list ?? []), ...page.items] : page.items));
        setNext(page.isDone ? null : page.nextCursor);
        setLoading(false);
      },
      () => (setAll((list) => list ?? []), setLoading(false)),
    );
  }
  useEffect(() => {
    setShown(HISTORY_SHOWN);
    if (on) load(null);
  }, [client, entry.slug, on]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = all?.slice(0, shown);
  return {
    items,
    more: (all?.length ?? 0) > shown || Boolean(next),
    loading,
    loadMore: () => {
      setShown((n) => n + HISTORY_SHOWN);
      if (all && shown + HISTORY_SHOWN > all.length && next) load(next);
    },
  };
}
export type ReleaseHistory = ReturnType<typeof useReleaseHistory>;

/** A project's repository: its host's mark (named for a screen reader), then its path, onto another line only after a slash. */
/** An app's repository on two lines, each a link of its own: its owner (their page on the host), then the repository. */
/** The icon of where an app's code is: GitHub's, GitLab's, or a branch for any other. */
function HostMark({ source }: { source: Source }) {
  const Mark = source.provider === "github" ? Github : source.provider === "gitlab" ? Gitlab : GitBranch;
  return <Mark size={14} aria-hidden="true" />;
}

function RepositoryLines({ source, developer, own, badges }: { source: Source; developer?: { key: string; name: string }; own?: boolean; badges?: Detail["developerBadges"] }) {
  const { client } = useLauncher();
  const ask = Boolean(developer && !own && !badges);
  const [asked, setAsked] = useState<DeveloperProfile | null | undefined>(() => (ask && developer ? keptAnswer<DeveloperProfile | null>(appKey.developer(developer.key)) : undefined));
  useEffect(() => {
    if (!ask || !developer) return;
    let live = true;
    answer(appKey.developer(developer.key), () => client.developer(developer.key)).then(
      (p) => live && setAsked(p),
      () => live && setAsked(null),
    );
    return () => void (live = false);
  }, [client, developer, ask]);
  const resolved = badges ?? (asked ? { trusted: asked.trusted, verified: asked.verified } : undefined);
  const host = providerName(source.provider, source.host);
  const Mark = source.provider === "github" ? Github : source.provider === "gitlab" ? Gitlab : GitBranch;
  const parts = source.repository.split("/");
  const name = parts.pop() ?? "";
  const owner = parts.join("/");
  const ownerUrl = source.url.replace(/\/+$/, "").split("/").slice(0, -1).join("/");
  return (
    <>
      {owner && (
        <a
          className="repo-link"
          href={ownerUrl}
          aria-label={`${host}: ${owner}`}
          // The modern tooltip: green and verified, or grey and not (data-tip-tone, tooltips.ts).
          data-tip={resolved?.trusted ? t`Trusted creator` : resolved?.verified ? t`Verified creator` : t`Unverified creator`}
          data-tip-icon={resolved?.trusted || resolved?.verified ? "verified" : "unverified"}
          data-tip-tone={resolved?.trusted || resolved?.verified ? "good" : "muted"}
          // Under it, what that means.
          data-tip-desc={
            resolved?.trusted
              ? t({ message: "Quiver's maintainers know and trust this creator.", comment: "Tooltip on an app's author, under Trusted creator" })
              : resolved?.verified
                ? t({ message: "The developer proved to Quiver that they make this app.", comment: "Tooltip on an app's author, under Verified creator" })
                : t({ message: "The developer hasn't proved to Quiver that they make this app yet.", comment: "Tooltip on an app's author, under Unverified creator" })
          }
        >
          {/* Before the author, their badge when Quiver trusts them or they proved they make it. */}
          {resolved?.trusted ? (
            <ShieldCheck size={14} className="trusted-badge-icon" aria-label={t`Quiver's maintainers trust this creator`} />
          ) : resolved?.verified ? (
            <BadgeCheck size={14} className="verified-badge-icon" aria-label={t`The developer proved they make this app`} />
          ) : (
            <UnverifiedBadge size={14} className="unverified-badge-icon" aria-label={t`The developer hasn't proved they make this app yet`} />
          )}
          <span>{owner}</span>
        </a>
      )}
      {/* A slash after the author, as in its path: plain, not part of the link. */}
      {owner && <span className="repo-slash" aria-hidden="true">/</span>}
      <a className="repo-link" href={source.url} title={`${host}: ${source.repository}`}>
        <Mark size={14} aria-hidden="true" />
        <span>{name}</span>
      </a>
    </>
  );
}

export function RepositoryLink({ source }: { source: Source }) {
  const host = providerName(source.provider, source.host);
  const Mark = source.provider === "github" ? Github : source.provider === "gitlab" ? Gitlab : GitBranch;
  const parts = source.repository.split("/");
  return (
    <a className="repo-link" href={source.url} title={`${host}: ${source.repository}`} aria-label={`${host}: ${source.repository}`}>
      <Mark size={14} aria-hidden="true" />
      {/* Each part whole (a name's hyphens aren't where it breaks), its slash at the end of the line before. */}
      <span>
        {parts.map((part, i) => (
          <span key={i} className="repo-part">
            {part}
            {i < parts.length - 1 && "/"}
          </span>
        ))}
      </span>
    </a>
  );
}

/**
 * Long text cut to its start, `height` pixels of it fading out, with Read more to show the rest and Show less to fold it
 * again: what's under a README, or a release's long notes, stays in reach. Text that nearly fits shows whole.
 */
function Clipped({ height, opened = false, children }: { height: number; opened?: boolean; children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(opened);
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    // Its whole height, as pictures in it load too.
    const measure = () => setLong(el.scrollHeight > height + 80);
    measure();
    if (typeof ResizeObserver === "undefined" || !el.firstElementChild) return;
    const sized = new ResizeObserver(measure);
    sized.observe(el.firstElementChild);
    return () => sized.disconnect();
  }, [height]);
  // Where the fold was, once it's open: the focus waits there for the d-pad (or the keys) to read on from.
  const fold = useRef<HTMLSpanElement>(null);
  const folded = long && !open;
  return (
    <>
      <div
        ref={body}
        className={folded ? "clipped" : "clip-open"}
        style={folded ? { maxHeight: height } : undefined}
        // Tab to a link under the fold: it opens, so what has the focus shows.
        onFocus={(e) => folded && e.target.getBoundingClientRect().bottom > e.currentTarget.getBoundingClientRect().bottom && setOpen(true)}
      >
        {children}
        {long && open && <span ref={fold} className="clip-fold" tabIndex={-1} style={{ top: height }} />}
      </div>
      {long && (
        <button
          type="button"
          className="clip-toggle"
          aria-expanded={open}
          onClick={(e) => {
            const button = e.currentTarget;
            // A controller's A or the keys (not a click, detail 0): the focus to the fold, as the button goes to the end.
            const keyed = e.detail === 0;
            setOpen(!open);
            requestAnimationFrame(() =>
              // Folding it back, from far down a long text: back to where it now ends.
              open ? button.scrollIntoView({ block: "nearest" }) : keyed && fold.current?.focus({ preventScroll: true }),
            );
          }}
        >
          {open ? <Trans>Show less</Trans> : <Trans>Read more</Trans>}
        </button>
      )}
    </>
  );
}

/** Over a README the download cache kept, shown as quiverlauncher.com can't be reached: that it's a saved copy, and from when. */
function KeptReadmeNote({ at }: { at: number }) {
  const when = new Date(at).toLocaleDateString(i18n.locale, { year: "numeric", month: "short", day: "numeric" });
  return (
    <p className="readme-kept" role="note">
      <Trans>quiverlauncher.com can't be reached, so this is the copy saved in your download cache on {when}.</Trans>
    </p>
  );
}

/**
 * The project's README: the site's copy, else straight from its host. Asked for (`asked`), it's shown whole, scrolled to, with the focus to read on
 * from. `onArrived` hears once it came, or that there's none: what's under it waits for that, so it isn't pushed down.
 */
export function Readme({ entry, source, asked, tall: _tall, onArrived }: { entry: Entry; source: Source | null | undefined; asked?: boolean; tall?: boolean; onArrived?: () => void }) {
  const { client, providers, settings, setSettings, config, installs } = useLauncher();
  // A kept copy, while quiverlauncher.com can't be reached: its pictures, and when it was kept. The site's copy, when
  // one asked ahead came (app-memory.ts), is drawn with the page.
  const [readme, setReadme] = useState<(ReadmeText & { images?: Record<string, string>; keptAt?: number }) | null | undefined>(() =>
    isCustom(entry.id) || isLocal(entry.id) ? undefined : (keptAnswer<ReadmeText | null>(appKey.readme(entry.slug)) ?? undefined),
  );
  const start = useRef<HTMLSpanElement>(null);
  const arrived = readme !== undefined;
  useEffect(() => {
    if (!asked || !arrived) return;
    start.current?.parentElement?.scrollIntoView({ block: "start" });
    start.current?.focus({ preventScroll: true });
  }, [asked, arrived]);
  useEffect(() => {
    if (arrived) onArrived?.();
  }, [arrived]); // eslint-disable-line react-hooks/exhaustive-deps
  const top = asked && <span ref={start} className="clip-fold" tabIndex={-1} />;
  useEffect(() => {
    if (source === undefined || isLocal(entry.id)) return;
    let live = true;
    const upstream = () => (source ? providers.readme(source) : Promise.resolve(null)).catch(() => null);
    const cache = cacheOf(settings.cache, config.cacheDir ?? "");
    void (async () => {
      // The site's copy, else straight from its host, as ever: always the newest there is, when either answers.
      const site = isCustom(entry.id) ? undefined : await answer(appKey.readme(entry.slug), () => client.readme(entry.slug)).then((r) => ({ r, reached: true }), () => ({ r: null, reached: false }));
      const online = site?.r ?? (await upstream());
      if (online) {
        if (live) setReadme(online);
        // Kept for the download cache's apps, in place of the copy before when it changed.
        if (!isCustom(entry.id) && keepsReadme(cache, entry.id, Boolean(installs[entry.id])))
          void native.cacheReadmeSave(cache.dir, entry.id, entry.slug, online, readmeImages(online.markdown, online)).catch(() => {});
        return;
      }
      // Only when the site couldn't be reached at all (not when it has none): the copy the cache keeps.
      const kept = site && !site.reached && cache.on ? await native.cacheReadmeRead(cache.dir, entry.id, entry.slug).catch(() => null) : null;
      if (live) setReadme(kept);
    })();
    return () => void (live = false);
  }, [client, providers, entry.id, entry.slug, source]); // eslint-disable-line react-hooks/exhaustive-deps
  // As App details: a collapsible panel, its title the same (an icon, small capitals), kept open or closed as left.
  // Asked for ("Read the README"), always open so the player lands straight in it.
  const open = asked || !settings.readmeClosed;
  const [query, setQuery] = useState("");
  // The searched words in the README, picked out in yellow (app.css's ::highlight) wherever they show, chapters opening
  // and closing included: marked over the text, so the README's own drawing is left as it is.
  const readmeBody = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = readmeBody.current;
    const words = searchWords(query);
    if (!root || !words || typeof CSS === "undefined" || !("highlights" in CSS)) return;
    const mark = () => {
      const ranges: Range[] = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        for (const found of (node.nodeValue ?? "").matchAll(words)) {
          const range = new Range();
          range.setStart(node, found.index);
          range.setEnd(node, found.index + found[0].length);
          ranges.push(range);
        }
      }
      CSS.highlights.set("readme-search", new Highlight(...ranges));
    };
    let frame = 0;
    const again = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(mark);
    });
    mark();
    again.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      again.disconnect();
      cancelAnimationFrame(frame);
      CSS.highlights.delete("readme-search");
    };
  }, [query, open]);
  const flip = () => setSettings({ ...settings, readmeClosed: open || undefined });
  // Its title, then anything beside it (View full README), then the arrow: the whole row opens and closes it, but a link in it.
  const toggle = (title: ReactNode, beside?: ReactNode) => (
    <div className="readme-head" data-stacked="" onClick={(e) => !(e.target as Element).closest("a, button, .readme-search") && flip()}>
      <button type="button" className="eyebrow project-details-toggle" aria-expanded={open} onClick={flip}>
        <span className="section-title">
          <SectionBookOpen size={15} aria-hidden="true" />
          {title}
        </span>
      </button>
      {beside}
      <ChevronDown className="readme-chevron" size={16} aria-hidden="true" />
    </div>
  );
  const rawMarkdown = readme?.markdown;
  const { head, listed, markdown } = useMemo(() => {
    if (!rawMarkdown) return { head: null, listed: null, markdown: "" };
    // A big logo and the app's name at its top, as READMEs often open: taken out of it, shown small in its title row.
    const h = logoHeadOf(rawMarkdown);
    // Its own list of links (Website, Discord…), taken out and shown as buttons under its logo.
    const l = linkListOf(h ? h.rest : rawMarkdown);
    // Its long feature lists near its start kept short: a few items, the rest folded (readme-features.ts).
    const md = foldFeatureLists(l ? l.rest : h ? h.rest : rawMarkdown, (n, of) => t({ message: `Show full ${of} list (${n})`, comment: "Button over a README's folded feature list; 'of' is what the list is of, by its heading (feature, mods…)" }));
    return { head: h, listed: l, markdown: md };
  }, [rawMarkdown]);
  // No README: what the catalog says about it, as on the website.
  if (readme === null && entry.description.trim() && !isLocal(entry.id))
    return (
      <section className="panel content-panel readme" data-open={open || undefined}>
        {top}
        <h2>
          {toggle(
            // As README's title: the app's icon before it, its book icon and name beside.
            <span className="readme-title-stack">
              <span className="readme-title-word">
                <SectionBookOpen size={15} aria-hidden="true" />
                <Trans comment="Title of an app's info page section, in capitals: what the catalog says about it, when it has no README">ABOUT THIS APP</Trans>
              </span>
              <span className="readme-app-name readme-app-icon">
                <CardArt entry={entry} image="icon" />
              </span>
            </span>,
          )}
        </h2>
        {open && <p className="detail-description">{entry.description}</p>}
      </section>
    );
  if (!readme) return null;
  const host = source && providerName(source.provider, source.host);
  // Search in README, in the middle of its title row (while it's open); the end of the row (View full README) as wide
  // as the title's, so it sits centred.
  // Shown folded too: searching opens it, to show what it finds.
  const search = (
    <ReadmeSearch
      value={query}
      set={(value) => {
        setQuery(value);
        if (value.trim() && !open) flip();
      }}
      markdown={readme.markdown}
    />
  );
  const headLogo = head ? resolveUrl(head.logo, "src", readme) : "";
  return (
    <section className="panel content-panel readme" data-open={open || undefined}>
      {top}
      {/* Beside its title, before the arrow: the whole README, store badges included, as its host shows it. */}
      <h2>
        {toggle(
          head ? (
            <span className="readme-title-stack">
              {/* The logo down both rows at the left; README (its icon with it) over the name, both from one left edge. */}
              <span className="readme-title-word">
                <SectionBookOpen size={15} aria-hidden="true" />
                README
              </span>
            </span>
          ) : (
            // No logo of its own at its top: the app's icon before README, where the logo would be.
            <span className="readme-title-stack">
              <span className="readme-title-word">
                <SectionBookOpen size={15} aria-hidden="true" />
                README
              </span>
            </span>
          ),
          <>
            {search}
            <span className="readme-head-end">
              {source && (
                <>
                  {/* Short (its icon, View full), opening out to the left to say all of it under the pointer, as Open
                      folder by Play does. Over its place, so nothing beside it moves: an unseen short copy holds that. */}
                  <span className="readme-full-room" aria-hidden="true">
                    <HostMark source={source} />
                    <Trans comment="Short link to an app's whole README on its host; opens out to: View full README on GitHub">View full</Trans>
                    <ArrowUpRight size={13} />
                  </span>
                  <a className="readme-full readme-full-grow" href={source.url} aria-label={t`View full README on ${host ?? ""}`}>
                    <HostMark source={source} />
                    <span aria-hidden="true">
                      <Trans comment="Short link to an app's whole README on its host; opens out to: View full README on GitHub">View full</Trans>
                      <span className="grow-text">
                        {" "}
                        <Trans comment="The rest of the README link once it opens out, after View full">README on {host}</Trans>
                      </span>
                    </span>
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </a>
                </>
              )}
            </span>
          </>,
        )}
      </h2>
      {open && (
      <div ref={readmeBody} className="readme-body">
        {/* Its first row: its logo and name (its own, else the app's icon and name), not in the title row. */}
        <div className="readme-first-row">
          {head ? <ReadmeAppName logo={readme.images?.[headLogo] ?? headLogo} name={head.name} /> : (
            <span className="readme-app-name readme-app-icon">
              <CardArt entry={entry} image="icon" />
              <span className="readme-app-name-text">{entry.projectName}</span>
            </span>
          )}
        </div>
        {/* In chapters, each folded (readme-chapters.tsx): no Read more, the chapters keep it short. */}
        <ReadmeChapters remember={entry.id} markdown={withoutName(markdown, head?.name ?? entry.projectName)} unfolded={asked} imageStrip={{ previous: t`Previous pictures`, next: t`Next pictures` }} links={listed && <ReadmeLinkButtons links={listed.links} />} note={readme.keptAt !== undefined && <KeptReadmeNote at={readme.keptAt} />} rawBase={readme.rawBase} htmlBase={readme.htmlBase} alertTitles={alertTitles()} images={readme.images} query={query} />
      </div>
      )}
    </section>
  );
}

/**
 * Under README in its title row: the README's own logo and the app's name. A long, wide logo is taken for one with the
 * name in it already: alone, no name repeated.
 */
/** A README without its first heading when that only says the name its first row shows already. */
function withoutName(markdown: string, name: string) {
  const flat = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const first = markdown.match(/^\s*#{1,6}\s+(.+?)\s*#*\s*(?:\r?\n|$)/);
  return first && flat(first[1]) === flat(name) ? markdown.slice(first[0].length) : markdown;
}

function ReadmeAppName({ logo, name }: { logo: string; name: string }) {
  const [wide, setWide] = useState(false);
  return (
    <span className="readme-app-name" data-wide={wide || undefined}>
      <img src={logo} alt={wide ? name : ""} onLoad={(e) => setWide(e.currentTarget.naturalWidth > e.currentTarget.naturalHeight * 2.2)} />
      {!wide && <span className="readme-app-name-text">{name}</span>}
    </span>
  );
}

/**
 * A README's opening logo and name (a picture, alone or in its first heading, and that heading), with the README
 * without them; nothing when it doesn't open so. Only its first few blocks are looked at, before anything else.
 */
function logoHeadOf(markdown: string): { logo: string; name: string; rest: string } | null {
  const blocks = markdown.replace(/^\s+/, "").split(/\n\s*\n/);
  const imageIn = (block: string) => block.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i)?.[1] ?? block.match(/!\[[^\]]*\]\(\s*<?([^)\s>]+)/)?.[1];
  // Only a picture (in its paragraph, div, link or picture element): no words beside it.
  // One picture, not a badge (shields and the like, or a row of them).
  const onlyImage = (block: string) => Boolean(imageIn(block)) && (block.match(/<img\b|!\[/gi)?.length ?? 0) === 1 && !/shields\.io|badge|badgen/i.test(imageIn(block) ?? "") && !block.replace(/<[^>]+>|!\[[^\]]*\]\([^)]*\)|\[|\]\([^)]*\)/g, "").trim();
  const headingIn = (block: string) => {
    const html = block.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
    const md = block.match(/^#\s+(.+)$/m)?.[1] ?? block.match(/^(.+)\n=+\s*$/m)?.[1];
    const raw = html ?? md;
    const name = raw?.replace(/<[^>]+>|!\[[^\]]*\]\([^)]*\)|[*_`#]/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").trim();
    return name ? { name, image: raw && imageIn(raw) } : null;
  };
  let logo: string | undefined;
  let name: string | undefined;
  let used = 0;
  for (const block of blocks.slice(0, 3)) {
    const heading = headingIn(block);
    if (heading && !name) {
      name = heading.name;
      // The logo in the same block (one wrapper holding both), when nothing but the two is in it.
      const outside = block.replace(/<h1\b[\s\S]*?<\/h1>|^#\s+.+$|^.+\n=+\s*$/im, "");
      logo ??= heading.image ?? (onlyImage(outside) ? imageIn(outside) : undefined);
      used++;
      if (logo) break;
    } else if (!logo && onlyImage(block)) {
      logo = imageIn(block);
      used++;
      if (name) break;
    } else break;
  }
  const rest = blocks.slice(used).join("\n\n");
  if (!logo || !name || name.length > 60 || !rest.trim()) return null;
  return { logo, name, rest };
}

/** What the README search's placeholder shows in turn, each for two seconds, fading from one to the next. */
const README_HINTS = [
  msg({ message: "Search in README", comment: "Placeholder of the search in an app's README" }),
  msg({ message: "Try looking up “Saves”", comment: "Placeholder of the search in an app's README: an example search" }),
  msg({ message: "Try looking up “Install”", comment: "Placeholder of the search in an app's README: an example search" }),
  msg({ message: "Try looking up “Controller”", comment: "Placeholder of the search in an app's README: an example search" }),
  msg({ message: "Try looking up “Mods”", comment: "Placeholder of the search in an app's README: an example search" }),
  msg({ message: "Try looking up “Linux”", comment: "Placeholder of the search in an app's README: an example search" }),
];

/** The README's search: its placeholder cycling through examples while it's empty; an × clears it, as Escape does. */
/** Words a README's search often wants: the ones this README has a chapter for become its tag pills. */
const README_TAGS = ["Install", "Saves", "Controller", "Mods", "Settings", "Graphics", "Audio", "Linux", "macOS", "Steam Deck", "Requirements", "Troubleshooting", "Build", "FAQ", "Multiplayer", "Shortcuts"];
const TAGS_AT_ONCE = 3;
/** Suggested words' pills, while searching: hues either side of the search's yellow. */
/** A game's own tag's colour: a hue from its letters, the same each time. */
const hueOf = (tag: string) => [...tag].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const YELLOWS = [45, 30, 58, 20, 70, 38];
/** Each tag pill's icon and colour (a hue, app.css's --tag-hue). */
const TAG_LOOKS: Record<string, [typeof SearchIcon, number]> = {
  Install: [TagDownload, 205],
  Saves: [TagSave, 145],
  Controller: [TagGamepad, 275],
  Mods: [TagPuzzle, 325],
  Settings: [TagSliders, 180],
  Graphics: [TagImage, 250],
  Audio: [TagMusic, 350],
  Linux: [TagTerminal, 35],
  macOS: [TagLaptop, 225],
  "Steam Deck": [TagHandheld, 195],
  Requirements: [TagList, 55],
  Troubleshooting: [TagWrench, 10],
  Build: [TagHammer, 85],
  FAQ: [TagHelp, 165],
  Multiplayer: [TagUsers, 115],
  Shortcuts: [TagKeyboard, 295],
};

function ReadmeSearch({ value, set, markdown }: { value: string; set: (value: string) => void; markdown: string }) {
  const [hint, setHint] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const [typing, setTyping] = useState(false);
  // Only the pills that fit whole show, in order (none when the bar is short): each past the room left hidden.
  const tagsBox = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const box = tagsBox.current;
    if (!box) return;
    const fit = () => {
      const pills = [...box.children] as HTMLElement[];
      pills.forEach((p) => (p.hidden = false));
      const room = box.parentElement!.getBoundingClientRect().right - 8;
      let full = false;
      for (const p of pills) {
        if (full || p.getBoundingClientRect().right > room) (full = true), (p.hidden = true);
      }
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box.parentElement!);
    return () => watch.disconnect();
  }, [value, markdown]);
  const pilled = Boolean(value.trim()) && !typing;
  // Its tag pills (as wide as the row allows, app.css): the words with a chapter here, three at a time, the next three
  // fading in every few seconds; a click searches it.
  // The usual words this README has a chapter for, mixed one for one with its own (gameTagsOf: its chapters and main
  // features), each found in a chapter and none twice.
  const allTags = useMemo(() => {
    const { chapters } = chaptersOf(markdown, true);
    const found = (tag: string) => chapters.some((c) => features(c.title, c.body, tag));
    const usual = README_TAGS.filter(found);
    const same = (a: string, b: string) => {
      const words = searchWords(a);
      return Boolean(words && (words.lastIndex = 0, words.test(b)));
    };
    const own = gameTagsOf(markdown)
      .filter((tag) => found(tag) && !usual.some((u) => same(u, tag) || same(tag, u)))
      .slice(0, 8);
    const mixed: string[] = [];
    for (let i = 0; i < Math.max(usual.length, own.length); i++) mixed.push(...(usual[i] ? [usual[i]] : []), ...(own[i] ? [own[i]] : []));
    return mixed;
  }, [markdown]);
  // Searching: words that go with it and this README has, in place of the tags (in yellows, app.css).
  const suggested = useMemo(() => (value.trim() ? suggestionsFor(value, chaptersOf(markdown).chapters, true) : []), [value, markdown]);
  const suggesting = suggested.length > 0;
  const tags = suggesting ? suggested : allTags;
  const [page, setPage] = useState(0);
  const [tagsFading, setTagsFading] = useState(false);
  useEffect(() => {
    if (tags.length <= TAGS_AT_ONCE) return;
    let swap: ReturnType<typeof setTimeout> | undefined;
    const timer = setInterval(() => {
      setTagsFading(true);
      swap = setTimeout(() => {
        setPage((p) => p + 1);
        setTagsFading(false);
      }, 700);
    }, 7000);
    return () => {
      clearInterval(timer);
      clearTimeout(swap);
    };
  }, [tags.length]);
  const pages = Math.max(1, Math.ceil(tags.length / TAGS_AT_ONCE));
  const shownTags = tags.slice((page % pages) * TAGS_AT_ONCE, (page % pages) * TAGS_AT_ONCE + TAGS_AT_ONCE);
  const [fading, setFading] = useState(false);
  // "Search in README" for longer, then two examples, back to it, the next two… each fading out and the next in.
  const [examples, setExamples] = useState(0);
  useEffect(() => {
    if (value) return;
    let swap: ReturnType<typeof setTimeout> | undefined;
    const next = setTimeout(() => {
      setFading(true);
      swap = setTimeout(() => {
        const count = README_HINTS.length - 1;
        const step = examples + 1;
        setExamples(step);
        // After every second example, Search in README again.
        setHint(step % 3 === 0 ? 0 : 1 + ((Math.floor(step / 3) * 2 + (step % 3) - 1) % count));
        setFading(false);
      }, 600);
    }, hint === 0 ? 8000 : 5000);
    return () => {
      clearTimeout(next);
      clearTimeout(swap);
    };
  }, [value, examples, hint]);
  return (
    <span className="readme-search-row">
    <span className="readme-search" data-searching={value.trim() ? "" : undefined}>
      <SearchIcon size={14} aria-hidden="true" />
      <input
        ref={field}
        type="search"
        value={value}
        data-pilled={pilled || undefined}
        aria-label={i18n._(README_HINTS[0])}
        onFocus={() => setTyping(true)}
        onBlur={() => setTyping(false)}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) (e.stopPropagation(), set(""));
          if (e.key === "Enter") field.current?.blur();
        }}
      />
      {/* Searched (not being typed): the word as a yellow pill; a click to change it. */}
      {pilled && (
        <button type="button" className="readme-search-pill" onClick={() => field.current?.focus()}>
          {value.trim()}
        </button>
      )}
      {!value && (
        <span className="readme-search-hint" data-fading={fading || undefined} aria-hidden="true">
          {i18n._(README_HINTS[hint])}
        </span>
      )}
      {/* Its tag pills inside it, before the ×, while there is room. */}
      {shownTags.length > 0 && (
        <span ref={tagsBox} className="readme-tags" data-fading={tagsFading || undefined}>
          {shownTags.map((tag) => (
            <button key={tag} type="button" className="readme-tag" data-suggested={suggesting || undefined} style={{ "--tag-hue": suggesting ? YELLOWS[tags.indexOf(tag) % YELLOWS.length] : (TAG_LOOKS[tag]?.[1] ?? hueOf(tag)) } as CSSProperties} aria-pressed={value.trim().toLowerCase() === tag.toLowerCase()} onClick={() => set(value.trim().toLowerCase() === tag.toLowerCase() ? "" : tag)}>
              {(() => {
                const Icon = TAG_LOOKS[tag]?.[0] ?? iconFor(tag);
                return <Icon size={12} aria-hidden="true" />;
              })()}
              {tag}
            </button>
          ))}
        </span>
      )}
      {value && (
        <button type="button" className="readme-search-clear" aria-label={t`Clear search`} onClick={() => set("")}>
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </span>
    </span>
  );
}

/** Where a newer, unverified release stands, as the website words it; kept current each minute. */
export function CheckingStatus({ checking }: { checking: Checking }) {
  return <>{useCheckingWords(checking)}</>;
}

/**
 * A release being checked, on its badge: Unverified, then (a couple of seconds on, when it has an end) a turning
 * hourglass and the hours left until it's verified.
 */
function UnverifiedCountdown({ endsAt, onCounting }: { endsAt: number | undefined; onCounting?: (on: boolean) => void }) {
  const [counting, setCounting] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endsAt === undefined) {
      setCounting(false);
      onCounting?.(false);
      return;
    }
    // Back and forth, each for a few seconds, for as long as it's shown.
    const swap = setInterval(() => setCounting((c) => !c), 3000);
    const tick = setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      clearInterval(swap);
      clearInterval(tick);
      onCounting?.(false);
    };
  }, [endsAt, onCounting]);
  useEffect(() => {
    onCounting?.(counting && endsAt !== undefined);
  }, [counting, endsAt, onCounting]);
  if (!counting || endsAt === undefined)
    return <span key="said" className={endsAt === undefined ? "badge-swap still" : "badge-swap"}>{t({ message: "Unverified", comment: "Badge beside a release being checked, on an app's Releases tab" })}</span>;
  const hours = Math.ceil((endsAt - now) / 3_600_000);
  return (
    <span key="count" className="badge-swap badge-countdown">
      <Hourglass size={13} aria-hidden="true" />
      {hours <= 0
        ? t({ message: "Verified shortly", comment: "Badge beside a release being checked: its check ends within the hour" })
        : plural(hours, { one: "# hour left", other: "# hours left" })}
    </span>
  );
}

/** CheckingStatus's words, for a tooltip; nothing without `checking`. */
function useCheckingWords(checking: Checking | undefined): string | undefined {
  const [now, setNow] = useState(() => Date.now());
  const endsAt = checking?.checkEndsAt;
  useEffect(() => {
    if (endsAt === undefined) return;
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [endsAt]);
  if (!checking) return undefined;
  // Each follows "Version 1.2 is".
  if (checking.checkEndsAt === undefined)
    return checking.needsReview
      ? t({ message: "not offered yet · waiting for a maintainer", comment: "Follows “Version 1.2 is”" })
      : t({ message: "not offered yet · being checked", comment: "Follows “Version 1.2 is”" });
  const hours = Math.ceil((checking.checkEndsAt - now) / 3_600_000);
  return hours <= 0
    ? t({ message: "not offered yet · available shortly", comment: "Follows “Version 1.2 is”" })
    : plural(hours, { one: "not offered yet · available in about # hour", other: "not offered yet · available in about # hours" });
}

/**
 * The newer release being checked, shown only when the app has an approved one to install meanwhile: the one its
 * entry says the launcher installs (`verified`), which is there exactly when its list of approved releases isn't empty.
 */
export const checkingOf = (detail: Detail | null | undefined, entry: Pick<Entry, "verified">) => ((detail?.entry.verified ?? entry.verified) ? detail?.checking : undefined);

/**
 * One release, in release order with the others, as on the website: a
 * verified one links its files; an unverified one stands out in orange and
 * says why, with its files under a warning; a blocked one stands out in red,
 * says why and links nothing.
 */
/** A release's kind, before its version: its icon and its name, grey with its colour in it. */
type FileAction = { kind: "installed" } | { kind: "install"; label: string; state: string; run: () => void } | { kind: "open"; url: string };

/** One of a release's files on one line: its icon and facts on the left, its button on the right. */
function FileRow({ file, release, action, primary }: { file: Asset; release: HistoryRelease; action: FileAction; primary?: boolean }) {
  return (
    <div className={primary ? "release-file-row primary" : "release-file-row"}>
      <span className="release-file-facts">
        <FileText size={16} aria-hidden="true" />
        <FileFacts file={file} release={release} />
      </span>
      {action.kind === "installed" ? (
        <span className="release-tag installed">
          <Check size={14} aria-hidden="true" />
          <Trans>Installed</Trans>
        </span>
      ) : action.kind === "install" ? (
        <button type="button" className={`release-install ${action.state}`} onClick={action.run}>
          <Download size={16} aria-hidden="true" /> {action.label}
        </button>
      ) : (
        <a className="release-file-open" href={action.url}>
          <Trans>Open</Trans>
          <ExternalLink size={14} aria-hidden="true" />
        </a>
      )}
    </div>
  );
}

/** A release kind's icon alone. */
export function KindMark({ release }: { release: { prerelease: boolean; version: string } }) {
  const Icon = KIND_ICONS[kindOf(release)];
  return <Icon size={15} aria-hidden="true" />;
}

export function ReleaseKindIcon({ release }: { release: { prerelease: boolean; version: string } }) {
  const kind = kindOf(release);
  const Icon = KIND_ICONS[kind];
  const name = kind === "stable" ? t`Stable` : kind === "beta" ? t`Beta` : t`Nightly`;
  return (
    <span className="release-kind" data-kind={kind}>
      <Icon size={16} aria-hidden="true" />
      {name}
    </span>
  );
}

/** Its version without its kind's own name, which is said before it: "nightly-2024-05-01" as 2024-05-01, "1.2-beta" as 1.2. */
export function shortVersion(release: { prerelease: boolean; version: string }) {
  const kind = kindOf(release);
  const words = kind === "nightly" ? /(^|[^a-z])(nightly|nightlies)(?=[^a-z]|$)/gi : kind === "beta" ? /(^|[^a-z])beta(?=[^a-z]|$)/gi : null;
  if (!words) return release.version;
  const short = release.version.replace(words, "$1").replace(/[-_.\s]{2,}/g, (m) => m[0] ?? "").replace(/^[-_.\s]+|[-_.\s]+$/g, "");
  return short || release.version;
}

function ReleaseCard({
  entryId,
  release,
  open,
  onToggle,
  host,
  installed,
  offered,
  checking,
  said,
  onInstall,
  onPickFile,
  runsHere,
  forHere = () => true,
  installedFile,
  canInstallFile,
}: {
  entryId: string;
  /** A withdrawn one is blocked (withdrawnAsBlocked), with why. */
  release: HistoryRelease & { withdrawn?: Withdrawn };
  open: boolean;
  onToggle: () => void;
  host: string;
  /** The version installed on this computer. */
  installed: boolean;
  /** With Newest right away, the release that's this app's update ahead of its wait: available, as the card has it. */
  offered: boolean;
  /** Where it stands while the site still checks it (how long its wait has left, say): said in its header, with Not offered. */
  checking?: Checking;
  said?: Said;
  /** Installs this release, asking first as Change version does: `asset`, the file the player chose. Unset when it can't install now. */
  onInstall?: (asset?: string) => void;
  /** Opens Which download? for this release (after its warning/consent prompt when blocked). */
  onPickFile?: () => void;
  /** Whether this computer can install a file: those it can install it in place of opening it on its host. */
  runsHere: (asset: Asset) => boolean;
  /** This system's files only (Releases' Platform only): others' aren't listed. */
  forHere?: (asset: Asset) => boolean;
  /** The file installed from this app, by name: the main one on its version (and its like on others). */
  installedFile?: string;
  /** Whether this computer can install an unoffered file picked by hand (whatever system the site says it's for). */
  canInstallFile: (asset: Asset) => boolean;
}) {
  const { state, scan, withdrawn, version } = release;
  const files = release.assets.length;
  const otherAssets = state === "blocked" ? [] : (release.otherAssets ?? []).filter((a) => !AUXILIARY.test(a.filename) && forHere(a));
  // A release the site lists no files for (a blocked one from before blocked installs, or one with nothing to install) can't install, as in Change version.
  const install = onInstall && !(state !== "verified" && files === 0 && otherAssets.length === 0) ? onInstall : undefined;
  // On the version already installed, individual files can still be switched to, while the main Install button hides.
  const mainInstall = !installed ? install : undefined;
  const hours = release.checkEndsAt !== undefined ? hoursFrom(release.checkEndsAt) : 0;
  const checkingText = useCheckingWords(checking);
  const checkingWords = checkingText && checkingText.charAt(0).toUpperCase() + checkingText.slice(1);
  const engines = scan?.engines ?? t({ message: "flagged", comment: "What VirusTotal said of a release's files, after “VirusTotal:”" });
  // The one file this computer runs is named by Install, which installs it, and not listed again; with several, Install asks which.
  const here = state !== "blocked" ? release.assets.filter(runsHere) : [];
  const one = here.length === 1 ? here[0] : undefined;
  // A blocked one doesn't link its files.
  const listed = state === "blocked" ? [] : release.assets.filter((a) => a !== one && forHere(a));
  const [others, setOthers] = useState(false);
  const [countingBadge, setCountingBadge] = useState(false);
  // The main file: the one installed (this version), else the one like it the player has (another version's), else
  // the one Quiver installs here; the rest, and the files Quiver doesn't offer, fold under it.
  const sameKind = (name: string) => name.toLowerCase().replace(/\d+/g, "#");
  const main =
    state === "blocked"
      ? undefined
      : (installedFile && release.assets.find((a) => a.filename === installedFile)) ||
        (installedFile && here.length > 1 ? here.find((a) => sameKind(a.filename) === sameKind(installedFile)) : undefined) ||
        one ||
        here[0];
  const rest = state === "blocked" ? [] : release.assets.filter((a) => a !== main && forHere(a));
  const moreCount = rest.length + otherAssets.length;
  const isInstalledFile = (a: Asset) => installed && (installedFile ? a.filename === installedFile : a === main);
  // Each file's button: Installed for the one installed; Install (Switch, on the installed version) for one this computer
  // runs; else Open, on its host.
  const mainAction = (a: Asset): FileAction =>
    isInstalledFile(a)
      ? { kind: "installed" }
      : install && runsHere(a)
        ? { kind: "install", label: installed ? fileVerb : installLabel(version), state, run: () => install(a.filename) }
        : { kind: "open", url: a.url };
  const [showUnoffered, setShowUnoffered] = useState(false);
  const unofferedOpen = files === 0 || showUnoffered;
  const fileVerb = installed
    ? t({ message: "Switch", comment: "Button on the currently installed release that switches to a different download file of the same version" })
    : t({ message: "Install", comment: "Button that installs this version" });
  return (
    <article className={`panel release release-${state}${open ? " open" : ""}`} data-installed={installed || undefined} data-version={bare(release.version)}>
      {/* A quick second click (a double-click) mustn't select the words it opened. */}
      <button type="button" className="release-summary" aria-expanded={open} onMouseDown={(e) => e.detail > 1 && e.preventDefault()} onClick={onToggle}>
        <span>
          <strong>
            {/* Installed: a blue tick before everything, its word on hover. */}
            {/* Its place kept on every release, so their names line up with the installed one's. */}
            {installed ? (
              <span className="release-installed-tick" role="img" aria-label={t({ message: "Installed", context: "release", comment: "This release is the one on this computer" })} data-tip={t({ message: "Installed", context: "release", comment: "This release is the one on this computer" })}>
                <Check size={16} strokeWidth={3} aria-hidden="true" />
              </span>
            ) : (
              <span className="release-installed-tick" data-empty aria-hidden="true">
                <Check size={16} strokeWidth={3} />
              </span>
            )}
            {/* Its kind's icon, as on the filter pills: Stable, Beta or Nightly. */}
            <ReleaseKindIcon release={release} />
            {shortVersion(release)}
            {/* No Pre-release tag: its kind (Beta or Nightly, just before) says so already. */}
          </strong>
        </span>
        {/* Everything right of the name, together: on a narrow screen it goes under the name as one. */}
        {/* What players said of it, at the middle of the row, at the same place on every release. */}
        {said && (
          <span className="release-said-spot">
            <SaidLine said={said} />
          </span>
        )}
        <span className="release-side">
          {/* How many files, left of its status. */}
          <small className="release-file-count">{plural(files, { one: "# file", other: "# files" })}</small>
          <span className="release-tags">
            {withdrawn && (
              <span className="release-tag withdrawn" title={withdrawn.reason}>
                <Ban size={13} aria-hidden="true" /> <Trans comment="A release that was taken back">Withdrawn</Trans>
              </span>
            )}
          </span>
          {/* One status each: Withdrawn says it all, in place of Blocked. */}
          {/* Being checked: Unverified, the longer words (waiting for a maintainer…) on hover. */}
          {!withdrawn && (
            <span className="release-badge-tip" data-countdown={countingBadge || undefined} data-tip={!offered && checking ? t({ message: "Unverified", comment: "Badge beside a release being checked, on an app's Releases tab" }) : undefined} data-tip-desc={!offered && checking ? checkingWords : undefined}>
            <ReleaseBadge
              state={offered || checking ? state : badgeState(release)}
              label={
                offered ? (
                  t({ message: "Available", comment: "A release Quiver Launcher offers: its files have been out for 48 hours" })
                ) : checking || (badgeState(release) === "unverified" && release.checkEndsAt !== undefined) ? (
                  // Its own check's end, else the app's newer one being checked.
                  <UnverifiedCountdown endsAt={release.checkEndsAt ?? checking?.checkEndsAt} onCounting={setCountingBadge} />
                ) : badgeState(release) === "verified" ? (
                  // On the Releases tab a verified one says so (the website's own badge says Available).
                  t({ message: "Verified", comment: "Badge beside a release on an app's Releases tab: Quiver checked it and offers it" })
                ) : undefined
              }
              title={offered ? t`Apps are set to update to the newest release right away, so Quiver Launcher offers this one now` : undefined}
            />
            </span>
          )}
          <span className="release-chevron" aria-hidden="true">
            <ChevronDown size={20} />
          </span>
        </span>
      </button>
      {(state === "blocked" || (state === "unverified" && open)) && (
        <div className="release-why">
          {release.reasons.map((r) => (
            <p key={r}>{r}</p>
          ))}
          {release.checkEndsAt !== undefined && (
            <>
              <p>
                {plural(hours, {
                  one: "It's in its 48-hour waiting period, which ends in about # hour.",
                  other: "It's in its 48-hour waiting period, which ends in about # hours.",
                })}
              </p>
              <p className="muted">
                <Trans>Quiver waits until each file has been out for 48 hours, so a hacked or malicious update can be caught before it reaches you.</Trans>
              </p>
            </>
          )}
          {/* Not offered, in words a player knows: an update won't bring it, and installing it is theirs to choose. */}
          {state === "unverified" && !offered && install && (
            <p>
              <Trans>Updates won&apos;t install it for you, but you can still install it here. You&apos;ll be asked to confirm first.</Trans>
            </p>
          )}
          {state === "blocked" && (
            <p>
              <strong>
                {installed
                  ? t`You have it installed. If you're happy to accept the risk, you can keep using it; otherwise, remove it and install an available release instead.`
                  : t`If you installed it and are happy to accept the risk, you can keep using it; otherwise, remove it and install an available release instead.`}
              </strong>
            </p>
          )}
          {scan?.url && (scan.verdict === "flagged" || scan.verdict === "warning") && (
            <a className="release-hold-link" href={scan.url}>
              VirusTotal: {engines}
              <ArrowUpRight size={13} aria-hidden="true" />
            </a>
          )}
        </div>
      )}
      {open && (
        <div className="release-details">
          {state === "blocked" ? (
            <p className="release-files-note">
              {withdrawn
                ? t`This release was withdrawn, so it doesn't link its files. Installing it asks you to accept the risk first.`
                : t`Quiver blocked this release, so it doesn't link its files. Installing it asks you to accept the risk first.`}
            </p>
          ) : (
            // Not offered, it says so over its files (release-why); offered, nothing, unless its scan still makes it ask (versions.ts's scanAsks).
            state === "unverified" &&
            offered &&
            scanAsks(scan) && (
              <p className="release-files-note">
                <Trans>VirusTotal hasn&apos;t cleared this release, so installing it asks you to confirm first.</Trans>
              </p>
            )
          )}
          {/* Getting it, in a box of its own over the notes: Install, the file it installs beside it, and the release's other files. */}
          {(mainInstall || (state === "blocked" && install && onPickFile) || listed.length > 0 || otherAssets.length > 0) && (
            <section className="release-get" aria-label={t`Get ${version}`}>
              {main ? (
                <>
                  {/* The file Quiver would install (or the one installed), on one line: its facts, Install on the right. */}
                  <FileRow file={main} release={release} action={mainAction(main)} primary />
                  {/* The release's other files under it, folded: "3 more files", the whole row opening them. */}
                  {moreCount > 0 && (
                    <button type="button" className="release-more-files" aria-expanded={others} onClick={() => setOthers((o) => !o)}>
                      {plural(moreCount, { one: "# more file", other: "# more files" })}
                      <ChevronDown size={16} aria-hidden="true" />
                    </button>
                  )}
                  {others && rest.length > 0 && (
                    <div className="release-more-list">
                      {rest.map((a) => (
                        <FileRow key={a.id} file={a} release={release} action={mainAction(a)} />
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
                {(mainInstall || (state === "blocked" && install && onPickFile)) && (
                  <div className="release-get-main">
                    {mainInstall && (
                      <button type="button" className={`release-install ${state}`} onClick={() => mainInstall(one?.filename)}>
                        <Download size={18} aria-hidden="true" /> {installLabel(version)}
                      </button>
                    )}
                    {state === "blocked" && install && onPickFile && (
                      <button type="button" className="release-choose-file" onClick={onPickFile}>
                        <Trans comment="Button on a version row that opens the file picker for that release">Choose file…</Trans>
                      </button>
                    )}
                    {one && (
                      <span className="release-get-file">
                        <FileFacts file={one} release={release} />
                      </span>
                    )}
                  </div>
                )}
                {listed.length > 0 && (
                  <div className="release-files">
                    {/* Under the file Install names, the rest fold away, so Install stays the first thing in sight. */}
                    {one ? (
                      <button type="button" className="release-files-toggle" aria-expanded={others} onClick={() => setOthers((o) => !o)}>
                        {plural(listed.length, { one: "# other file", other: "# other files" })}
                        <ChevronDown size={16} aria-hidden="true" />
                      </button>
                    ) : (
                      (mainInstall || installed) && <h4 className="release-get-title">{t({ message: "Files", comment: "Over a release's files" })}</h4>
                    )}
                    {(!one || others) && (
                      <div className="download-list">
                        {listed.map((a) =>
                          // One this computer runs installs, as the player chose it; any other opens on its host.
                          install && runsHere(a) ? (
                            <button type="button" className="download" key={a.id} onClick={() => install(a.filename)}>
                              <Download size={16} aria-hidden="true" />
                              <FileFacts file={a} release={release} />
                              <span className="download-go">{fileVerb}</span>
                            </button>
                          ) : (
                            <a className="download" key={a.id} href={a.url}>
                              <Download size={16} aria-hidden="true" />
                              <FileFacts file={a} release={release} />
                              <ExternalLink size={14} aria-hidden="true" />
                            </a>
                          ),
                        )}
                      </div>
                    )}
                  </div>
                )}
                </>
              )}
              {otherAssets.length > 0 && (!main || others) && (
                <div className="release-unoffered">
                  {files > 0 ? (
                    <button type="button" className="release-files-toggle unoffered-toggle" aria-expanded={unofferedOpen} onClick={() => setShowUnoffered((o) => !o)}>
                      {unofferedOpen
                        ? plural(otherAssets.length, { one: "Hide # file Quiver doesn't offer", other: "Hide # files Quiver doesn't offer" })
                        : plural(otherAssets.length, { one: "Show # file Quiver doesn't offer", other: "Show # files Quiver doesn't offer" })}
                      <ChevronDown size={16} aria-hidden="true" />
                    </button>
                  ) : (
                    <h4 className="release-get-title">
                      <Trans comment="Over a release's files that Quiver doesn't offer">Files Quiver doesn&apos;t offer</Trans>
                    </h4>
                  )}
                  {unofferedOpen && (
                    <>
                      <p className="muted release-unoffered-note">
                        <Trans>These files aren&apos;t offered by Quiver and may not run on your computer. Installing one asks you to confirm first.</Trans>
                      </p>
                      <div className="download-list">
                        {otherAssets.map((a) => {
                          const flagged = a.scan?.verdict === "flagged";
                          return install && canInstallFile(a) ? (
                            <button type="button" className={`download unoffered${flagged ? " flagged" : ""}`} key={a.id} onClick={() => install(a.filename)}>
                              <Download size={16} aria-hidden="true" />
                              <UnofferedFileFacts file={a} />
                              <span className="download-go quiet">{fileVerb}</span>
                            </button>
                          ) : (
                            <a className={`download unoffered${flagged ? " flagged" : ""}`} key={a.id} href={a.url}>
                              <Download size={16} aria-hidden="true" />
                              <UnofferedFileFacts file={a} />
                              <ExternalLink size={14} aria-hidden="true" />
                            </a>
                          );
                        })}
                      </div>
                      <SuggestPlatform
                        entryId={entryId}
                        version={release.version}
                        unapproved={otherAssets.map((a) => a.id)}
                        files={[...release.assets, ...otherAssets]}
                        from="releases_tab"
                      />
                    </>
                  )}
                </div>
              )}
            </section>
          )}
          {/* Its notes after its files, cut to their start: a long changelog doesn't push them out of sight. */}
          {/* A line across the whole release first, then its title with an icon. */}
          <hr className="release-notes-divider" />
          <h4 className="release-notes-title">
            <NotesIcon size={15} aria-hidden="true" />
            <Trans comment="Over a release's notes">Release notes</Trans>
          </h4>
          {release.notes.trim() ? (
            <div className="release-notes">
              {/* In chapters as the README (Added, Fixed…), each folded; notes without any, cut to their start. */}
              {chaptersOf(release.notes, true).chapters.length > 0 ? (
                // Summary open at first, titled with its version ("v0.3.9 Summary").
                <ReadmeChapters
                  markdown={release.notes}
                  upTo
                  opened={(title) => /^summary$/i.test(title.trim())}
                  label={(title) => (/^summary$/i.test(title.trim()) ? `${version} ${title}` : title)}
                  alertTitles={alertTitles()}
                />
              ) : (
                <Clipped height={180}>
                  <Markdown text={release.notes} alertTitles={alertTitles()} />
                </Clipped>
              )}
            </div>
          ) : (
            <p className="muted release-notes">
              <Trans>No release notes provided.</Trans>
            </p>
          )}
          {state !== "verified" && release.upstreamUrl && (
            <a className="release-hold-link" href={release.upstreamUrl}>
              <Trans>
                View {version} on {host}
              </Trans>
              <ArrowUpRight size={13} aria-hidden="true" />
            </a>
          )}
        </div>
      )}
    </article>
  );
}

/**
 * A release's file: its system, architecture and name, marked when it isn't verified with its release, as on the
 * website, so a player sees which one waits.
 */
function FileFacts({ file: a, release }: { file: Asset; release: HistoryRelease }) {
  const why = unverifiedFile(a, release);
  const changed = why === "changed" ? changedFile(a.checkEndsAt) : undefined;
  return (
    <>
      <span className="file-facts">
        <strong>
          {a.os === "unknown" ? t`Platform unspecified` : (OS_NAMES[a.os] ?? a.os)} · {a.architecture}
        </strong>
        <small>{a.filename}</small>
        {changed && <small className="file-why">{changed}</small>}
      </span>
      {changed && (
        <span className="file-mark">
          <ReleaseBadge state="unverified" title={changed} />
        </span>
      )}
      {why === "unchecked" && (
        <span className="file-mark unchecked">{t({ message: "Not checked by Quiver", comment: "A release's file Quiver has no checksum for, though it has for the release's other files" })}</span>
      )}
    </>
  );
}

/** A release's unoffered file: its system, name, approval reason, and VirusTotal status. */
function UnofferedFileFacts({ file: a }: { file: Asset }) {
  const verdict = a.scan?.verdict;
  const engines = a.scan?.engines;
  const mark =
    verdict === "flagged"
      ? engines
        ? t`Flagged by VirusTotal (${engines})`
        : t`Flagged by VirusTotal`
      : verdict === "warning"
        ? engines
          ? t`VirusTotal warning (${engines})`
          : t`VirusTotal warning`
        : verdict === "pending"
          ? t({ message: "Virus scan not finished", comment: "A release file Quiver doesn't offer while its virus scan runs, in Which download?'s Show all files" })
          : t({ message: "Not approved", comment: "A release file a maintainer didn't tick for the app, in Which download?'s Show all files" });
  return (
    <>
      <span className="file-facts">
        <strong>
          {a.os === "unknown" ? t`Platform unspecified` : (OS_NAMES[a.os] ?? a.os)}
          {a.architecture !== "unknown" ? ` · ${a.architecture}` : ""}
        </strong>
        <small>{a.filename}</small>
      </span>
      <span className={`file-mark ${verdict === "flagged" ? "flagged" : verdict === "warning" ? "warning" : "unapproved"}`}>{mark}</span>
    </>
  );
}

/**
 * Under Which download?'s and Releases tab's files Quiver doesn't offer: tells the maintainers, in a click, which file
 * is the build for which system, so they can tick it and set its platform. Sent as a correction to the app's downloads,
 * as Report a problem sends one; signed in only, as that is.
 */
export function SuggestPlatform({
  entryId,
  version,
  unapproved,
  files,
  from = "file_choice",
}: {
  entryId: string;
  version: string;
  unapproved: string[];
  files: Asset[];
  from?: string;
}) {
  const { config, installs } = useLauncher();
  const { user, suggestCorrection } = useAccount();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(unapproved[0]);
  const [os, setOs] = useState<string>(config.os in OS_NAMES ? config.os : "windows");
  const [state, setState] = useState<"busy" | "sent" | { error: string }>();
  if (!user)
    return (
      <p className="muted suggest-signin">
        <Trans>Sign in to tell the maintainers which file is for which system.</Trans>
      </p>
    );
  if (state === "sent")
    return (
      <p className="correction-sent" role="status">
        <CircleCheck size={14} aria-hidden="true" /> <Trans>Sent. A maintainer will take a look.</Trans>
      </p>
    );
  if (!open)
    return (
      <button type="button" className="show-all" onClick={() => setOpen(true)}>
        <Trans>Tell the maintainers which file is for which system</Trans>
      </button>
    );
  const send = () => {
    const asset = files.find((a) => a.id === file);
    if (!asset) return;
    setState("busy");
    // For the maintainers, who read corrections in English.
    const system = OS_NAMES[os] ?? os;
    suggestCorrection({
      entryId,
      topic: "downloads",
      body: `${asset.filename} in ${versionLabel(version)} is the ${system} build${unapproved.includes(asset.id) ? ", but it isn't offered" : `, but it's marked for ${asset.os === "unknown" ? "no platform" : (OS_NAMES[asset.os] ?? asset.os)}`}. Please tick it and set its platform to ${system}. (Sent from Quiver Launcher.)`,
      client: correctionClient(config, installs[entryId]?.version),
    }).then(
      () => (track("correction_sent", { topic: "downloads", from }), setState("sent")),
      (error) => setState({ error: error instanceof Error ? error.message : String(error) }),
    );
  };
  return (
    <div className="suggest-platform" role="group" aria-labelledby={`suggest-platform-title-${version}`}>
      <h3 id={`suggest-platform-title-${version}`}>
        <Trans>Submit a correction for a release file&apos;s platform</Trans>
      </h3>
      <label className="field">
        <Trans>File</Trans>
        <select value={file} onChange={(e) => setFile(e.target.value)}>
          {files.map((a) => (
            <option key={a.id} value={a.id}>
              {a.filename}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <Trans comment="Which download?: the system a release file is the build for, to tell the maintainers">Is for</Trans>
        <select value={os} onChange={(e) => setOs(e.target.value)}>
          {Object.entries(OS_NAMES).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <button type="button" disabled={state === "busy"} onClick={send}>
        <Trans comment="Sends the maintainers which system a release file is for">Send</Trans>
      </button>
      {typeof state === "object" && (
        <p className="job-error" role="status">
          {state.error}
        </p>
      )}
    </div>
  );
}

/** "Install v1.2", as the button that takes an app off a withdrawn release says it. */
function installLabel(release: string) {
  const version = versionLabel(release);
  return t`Install ${version}`;
}

/**
 * Why a file of a verified release isn't verified with it, as the website says it: it changed on GitHub since, and
 * when it's verified by itself, unless the site's automatic verification is paused (no `checkEndsAt`).
 */
function changedFile(checkEndsAt?: number) {
  if (checkEndsAt === undefined) return t`Changed on GitHub after this release finished its 48-hour wait.`;
  // "in 31 hours", as the player's language says it.
  const when = new Intl.RelativeTimeFormat(i18n.locale, { numeric: "auto" }).format(hoursFrom(checkEndsAt), "hour");
  return t({ message: `Changed on GitHub after this release finished its 48-hour wait. Its own wait ends ${when}`, comment: "{when} reads “in 31 hours”" });
}

/**
 * Every release of the app in release order, verified or not, as on the
 * website's Releases tab. Each but the installed one installs from here, or
 * one of its files does, asking first as Change version does.
 */
/**
 * A release's kind, from its version's words as developers name them: nightly (built on its own, maybe every day: nightly,
 * daily, dev, snapshot, canary, and wip, test, experimental, unstable), beta (put out by hand to try: beta, rc, alpha,
 * preview, pre), else stable. Marked a pre-release where it was put out (GitHub's own box) without a word saying which: beta.
 */
export type ReleaseKind = "stable" | "beta" | "nightly";
const word = (words: string) => new RegExp(`(^|[^a-z])(${words})([^a-z]|$)`, "i");
const NIGHTLY_WORDS = word("nightly|nightlies|daily|dev|snapshot|canary|wip|test|testing|experimental|unstable");
const BETA_WORDS = word("beta|rc|alpha|preview|pre|prerelease");
export const kindOf = (r: { prerelease: boolean; version: string }): ReleaseKind =>
  NIGHTLY_WORDS.test(r.version) ? "nightly" : BETA_WORDS.test(r.version) || r.prerelease ? "beta" : "stable";

/**
 * The releases' timeline, left of the list: each item's day of the month on a line, the line cut between months, each
 * month's name at its foot (its year too, before this one): how often releases came, at a glance.
 */
type When = { day: number; short: string; month: string; first: boolean; last: boolean; /** Out the same day as the one above: its day not said again. */ again: boolean };
function withTimeline<I extends ShownRelease<{ releasedAt: number }>>(items: I[]): { item: I; when: When | undefined }[] {
  const at = (item: I) => ("group" in item ? item.group[0]?.releasedAt : item.release.releasedAt) ?? 0;
  const key = (time: number) => {
    const d = new Date(time);
    return d.getFullYear() * 12 + d.getMonth();
  };
  return items.map((item, i) => {
    const time = at(item);
    if (!time) return { item, when: undefined };
    const date = new Date(time);
    const before = items[i - 1];
    const after = items[i + 1];
    const month = new Intl.DateTimeFormat(i18n.locale, date.getFullYear() === new Date().getFullYear() ? { month: "long" } : { month: "long", year: "numeric" }).format(date);
    const short = new Intl.DateTimeFormat(i18n.locale, { month: "short" }).format(date).replace(/\.$/, "");
    const again = Boolean(before && at(before) && new Date(at(before)).toDateString() === date.toDateString());
    return { item, when: { again, day: date.getDate(), short, month, first: !before || !at(before) || key(at(before)) !== key(time), last: !after || !at(after) || key(at(after)) !== key(time) } };
  });
}

function TimelineRow({ when, children }: { when: When | undefined; children: ReactNode }) {
  return (
    <div className="release-row" data-first={when?.first || undefined} data-last={when?.last || undefined} data-again={when?.again || undefined}>
      <span className="release-when" aria-hidden="true">
        <span className="release-when-line top" />
        {when && !when.again && (
          <span className="release-when-day">
            {when.day}
            {/* Its month, short, under it (DEC). */}
            <small>{when.short}</small>
          </span>
        )}
        <span className="release-when-line" />
      </span>
      <div className="release-row-item">{children}</div>
    </div>
  );
}

/** How many releases (or groups) the list shows at first, and more each time Show more is pressed. */
const SHOWN_AT_FIRST = 6;

/** Verified only's tooltip: its important words bold, those with an icon after it (tooltips.ts), in the player's language. */
const VERIFIED_MARKS = (): [string, string][] => [
  [t({ message: "48-hour wait", comment: "Marked in bold in the Verified only tooltip, as it is in its sentence" }), "mark-clock"],
  [t({ message: "48 hours", comment: "Marked in bold in the Verified only tooltip, as it is in its sentence" }), "mark-clock"],
  [t({ message: "Settings, Updates", comment: "Marked in bold in the Verified only tooltip, as it is in its sentence" }), "mark-settings"],
  [t({ message: "Not offered", comment: "Marked in bold in the Verified only tooltip, as it is in its sentence" }), "mark-hidden"],
  [t({ message: "Blocked", comment: "Marked in bold in the Verified only tooltip, as it is in its sentence" }), "mark-ban"],
  [t({ message: "hasn't changed", comment: "Marked in bold in the Verified only tooltip, as it is in its sentence" }), "release-verified"],
  [t({ message: "newest release", comment: "Marked in bold in the Verified only tooltip, as it is in its sentence" }), "release-latest"],
  [t({ message: "withdrawn", comment: "Marked in bold in the Verified only tooltip, as it is in its sentence" }), ""],
  [t({ message: "choose it and confirm", comment: "Marked in bold in the Verified only tooltip, as it is in its sentence" }), ""],
];

const KIND_ICONS = { stable: KindStable, beta: KindBeta, nightly: KindNightly };

/** Releases' filter pills: each its key, its name, its icon, its words on the pill and its tooltip's. */
/** Where Make global keeps the Releases tab's filters for every app without its own. */
const GLOBAL_KINDS_KEY = "release-kinds-global";

const RELEASE_PILLS = (): [ReleaseKind | "latest" | "group" | "groupLatest" | "platform" | "showInstalled", string, typeof KindStable, string, string][] => [
  ["stable", t`Stable`, KindStable, t`Stable`, t`Finished releases, meant for everyone.`],
  ["beta", t`Beta`, KindBeta, t`Beta`, t`Nearly finished, put out by the developer to try: betas, release candidates, alphas and previews. May have bugs.`],
  ["nightly", t`Nightly`, KindNightly, t`Nightly`, t`Built on their own, often every day, from the newest code: nightlies, dev and test builds. Can break.`],
  ["latest", t`Latest only`, LatestOnlyIcon, t`Latest only`, t`Only the newest release of each kind shown.`],
  ["group", t`Bundle`, GroupIcon, t`Bundle`, t`Betas or nightlies one after another are bundled into one row, opened with a click.`],
  ["groupLatest", t`Latest of each bundle`, GroupLatestIcon, t`Latest of each bundle`, t`Betas or nightlies one after another show only their newest, as one release. An older one you have installed may not be listed.`],
  ["showInstalled", t`Always show installed`, ShowInstalledIcon, t`Always show installed`, t`The version you have installed stays in the list whatever the other filters, in its place by date among the releases shown.`],
  ["platform", t`Platform only`, PlatformOnlyIcon, t`Platform only`, t`Only files for your system are listed: on Windows, Linux and Mac files are hidden.`],
];

/** A file name saying it's for a system other than `os`: Linux, Mac, Android… or their file types (.dmg, .AppImage). */
const SYSTEM_WORDS: Record<string, RegExp> = {
  windows: /(^|[^a-z])(win|win32|win64|windows)([^a-z]|$)|\.(exe|msi)$/i,
  linux: /(^|[^a-z])(linux|ubuntu|debian|fedora|arch|flatpak|steamdeck|deck)([^a-z]|$)|\.(appimage|deb|rpm|flatpak)$|\.tar\.(gz|xz|zst)$/i,
  macos: /(^|[^a-z])(mac|macos|osx|darwin|apple)([^a-z]|$)|\.(dmg|pkg)$/i,
  android: /(^|[^a-z])android([^a-z]|$)|\.apk$/i,
  ios: /(^|[^a-z])(ios|iphone|ipad)([^a-z]|$)|\.ipa$/i,
};
const otherSystemNamed = (name: string, os: Os) => Object.entries(SYSTEM_WORDS).some(([system, words]) => system !== os && words.test(name));

type ShownRelease<R> = { release: R } | { group: R[]; kind: ReleaseKind };
/** The releases as the pills show them: only the kinds on, each kind's newest only, and runs grouped. */
function shownReleases<R extends { prerelease: boolean; version: string; state: string }>(releases: R[], on: Partial<Record<ReleaseKind | "latest" | "group" | "groupLatest" | "platform" | "showInstalled" | "verified", boolean>>): ShownRelease<R>[] {
  let list = releases.filter((r) => on[kindOf(r)] && (!on.verified || r.state === "verified"));
  if (on.latest) {
    const seen = new Set<ReleaseKind>();
    list = list.filter((r) => !seen.has(kindOf(r)) && Boolean(seen.add(kindOf(r))));
  }
  // Latest of each group: of betas, or nightlies, one after another, only the newest.
  if (on.groupLatest) list = list.filter((r, i) => kindOf(r) === "stable" || i === 0 || kindOf(list[i - 1] as R) !== kindOf(r));
  if (!on.group) return list.map((release) => ({ release }));
  // Two or more betas, or nightlies, one after another: one group. Stable releases stay each on its own.
  const out: ShownRelease<R>[] = [];
  for (let i = 0; i < list.length; ) {
    const kind = kindOf(list[i] as R);
    let j = i + 1;
    while (j < list.length && kindOf(list[j] as R) === kind) j++;
    const run = list.slice(i, j);
    if (kind !== "stable" && run.length > 1) out.push({ group: run, kind });
    else for (const release of run) out.push({ release });
    i = j;
  }
  return out;
}

/**
 * Pioneer mode's switch, for one app (My installation, on its Releases tab): its line under it; either way it asks
 * first (PioneerDialog).
 */
export function PioneerMode({ entry, anchored }: { entry: Entry; anchored?: boolean }) {
  const { installs, settings, setSettings, confirmUninstall } = useLauncher();
  const install = installs[entry.id];
  const pioneer = pioneerOn(settings, entry.id);
  const everywhere = settings.appUpdates === "newest";
  const [pioneerAsk, setPioneerAsk] = useState<"on" | "off" | null>(null);
  // This app alone; or, with `all`, every app's default too: on (Newest right away), or back to verified only.
  const setPioneer = (on: boolean, all: boolean) =>
    setSettings((s) => {
      const without = (list?: string[]) => {
        const rest = (list ?? []).filter((id) => id !== entry.id);
        return rest.length ? rest : undefined;
      };
      if (all) return on ? { ...s, appUpdates: "newest", pioneerOffApps: undefined } : { ...s, appUpdates: undefined, pioneerApps: without(s.pioneerApps), pioneerOffApps: undefined };
      if (s.appUpdates === "newest") return { ...s, pioneerOffApps: on ? without(s.pioneerOffApps) : [...(without(s.pioneerOffApps) ?? []), entry.id] };
      return { ...s, pioneerApps: on ? [...(without(s.pioneerApps) ?? []), entry.id] : without(s.pioneerApps) };
    });
  return (
    <>
    <SettingRow
      sub
      off={anchored}
      tip={anchored ? t`Anchored to its version: updates are up to you, so Pioneer mode does nothing` : undefined}
      icon={<PioneerIcon size={17} aria-hidden="true" />}
      name={<Trans comment="Toggle on an app's Releases tab: install its newest releases as soon as they're out, before Quiver verifies them">Pioneer mode</Trans>}
      description={<Trans comment="Under Pioneer mode in My installation">Which releases this app gets as soon as they&apos;re out.</Trans>}
    >
      {/* Its two choices as the releases mark them; either way it asks first (PioneerDialog), changing once the player
          says so. */}
      <div className="segmented" role="group" aria-label={t`Pioneer mode`}>
        <button type="button" disabled={anchored} aria-pressed={!pioneer} data-tip={t`Only releases Quiver has verified. Takes 48 h from release to verify`} onClick={() => pioneer && setPioneerAsk("off")}>
          <ShieldCheck size={14} aria-hidden="true" />
          <span className="seg-label">{t({ message: "Verified only", comment: "Pioneer mode choice: verified releases only" })}</span>
        </button>
        <button type="button" disabled={anchored} aria-pressed={pioneer} data-warn data-tip={t`Unverified releases too, as soon as they're out`} onClick={() => !pioneer && setPioneerAsk("on")}>
          <LatestUnverified size={14} aria-hidden="true" />
          <span className="seg-label">{t({ message: "Unverified", comment: "Pioneer mode choice: unverified releases too" })}</span>
        </button>
      </div>
    </SettingRow>
    {pioneerAsk && (
      <PioneerDialog
        turning={pioneerAsk}
        everywhere={everywhere}
        unverified={install && !install.local && install.unverified ? install.version : undefined}
        onClose={() => setPioneerAsk(null)}
        onConfirm={(uninstall, all) => {
          setPioneer(pioneerAsk === "on", all);
          setPioneerAsk(null);
          if (uninstall) confirmUninstall({ entry });
        }}
      />
    )}
    </>
  );
}

/**
 * Pioneer mode asked about, on or off. On: what verified and not yet verified releases are, and that this app then gets
 * its newest as soon as it's out, shown as any other. Off: back to verified ones; one installed that isn't verified yet
 * can be uninstalled with it.
 */
export function PioneerDialog({ turning, everywhere, unverified, onClose, onConfirm }: { turning: "on" | "off"; everywhere: boolean; unverified?: string; onClose: () => void; onConfirm: (uninstall: boolean, all: boolean) => void }) {
  // Every app's default as well: turning on, for all apps; turning off while that's on, back to verified only for all.
  const [all, setAll] = useState(false);
  const offersAll = turning === "on" ? !everywhere : everywhere;
  return (
    <Dialog label={turning === "on" ? t`Turn on Pioneer mode` : t`Turn off Pioneer mode`} onClose={onClose}>
      <div className="detail-body unverified-prompt pioneer-prompt">
        <h2>
          <PioneerIcon size={18} aria-hidden="true" /> {turning === "on" ? t`Turn on Pioneer mode for this app?` : t`Turn off Pioneer mode for this app?`}
        </h2>
        {/* The two kinds side by side, each its badge, word and colour as the Releases tab marks them. */}
        <div className="pioneer-kinds">
          <div className="pioneer-kind verified">
            <span className="badge-word verified">
              <ShieldCheck size={15} aria-hidden="true" />
              <Trans comment="Pioneer mode dialog: heading for releases Quiver has verified">Verified</Trans>
            </span>
            <p>
              <Say lines>{t`Each of their files has been out for 48 hours. That's time for a bad upload to be spotted and pulled. Quiver only offers these by default.`}</Say>
            </p>
          </div>
          <div className="pioneer-kind unverified">
            <span className="badge-word unverified">
              <LatestUnverified size={15} aria-hidden="true" />
              <Trans comment="Pioneer mode dialog: heading for releases not verified yet">Unverified</Trans>
            </span>
            <p>
              <Say lines>{t`Still in that wait. Usually fine, but nobody has had time to catch a problem yet.`}</Say>
            </p>
          </div>
        </div>
        {turning === "on" ? (
          <p>
            <Say lines>{t`With Pioneer mode on, this app gets each release as soon as it's out. Unverified releases show like any other. Quiver still checks no download changed after its release.`}</Say>
          </p>
        ) : (
          <p>
            <Trans>With Pioneer mode off, this app goes back to verified releases only.</Trans>{" "}
            {unverified && <Trans>You have {unverified} installed, which isn&apos;t verified yet. Uninstall it?</Trans>}
          </p>
        )}
        {offersAll && (
          <label className="toggle pioneer-all">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
            <span>
              {turning === "on" ? (
                <Trans comment="Pioneer mode dialog: also make Pioneer mode every app's default">Turn on Pioneer mode for all apps</Trans>
              ) : (
                <Trans comment="Pioneer mode dialog, while it's every app's default: back to verified releases only for all apps">Restore the default for all apps: verified only</Trans>
              )}
            </span>
          </label>
        )}
        <div className="row">
          {turning === "on" ? (
            <>
              <button className="primary" autoFocus onClick={() => onConfirm(false, all)}><BtnZap size={16} aria-hidden="true" />
                <Trans>Turn on Pioneer mode</Trans>
              </button>
              <button onClick={onClose}>
                <Trans>Cancel</Trans>
              </button>
            </>
          ) : unverified ? (
            <>
              <button className="primary" autoFocus onClick={() => onConfirm(false, all)}><BtnZapOff size={16} aria-hidden="true" />
                <Trans>Turn off and keep it</Trans>
              </button>
              <button className="danger" onClick={() => onConfirm(true, all)}><BtnTrash2 size={16} aria-hidden="true" />
                <Trans>Turn off and uninstall it</Trans>
              </button>
              <button onClick={onClose}>
                <Trans>Cancel</Trans>
              </button>
            </>
          ) : (
            <>
              <button className="primary" autoFocus onClick={() => onConfirm(false, all)}><BtnZapOff size={16} aria-hidden="true" />
                <Trans>Turn off Pioneer mode</Trans>
              </button>
              <button onClick={onClose}>
                <Trans>Cancel</Trans>
              </button>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}

export function ReleasesTab({
  entry,
  detail,
  history,
  checking,
  openVersion,
  openAsk,
}: {
  entry: Entry;
  detail: Detail | null | undefined;
  history: ReleaseHistory;
  /** A newer release the site is still checking, said over the list. */
  checking?: Checking;
  /** A version whose notes start open too, as the one just installed (Downloads' See changelog). */
  openVersion?: string;
  /** Changes each time the version above is asked for again (At a glance's changelog cards): it opens and comes into view. */
  openAsk?: number;
}) {
  // Every release folded at first, but the ones the player left open on this app's page today (kept with the day; a
  // new day, all folded again). The same for groups.
  const openKey = `releases-open:${entry.id}`;
  const today = new Date().toDateString();
  const keptOpen = (which: "releases" | "groups") => {
    try {
      const kept = JSON.parse(localStorage.getItem(openKey) ?? "null") as { day: string; releases?: string[]; groups?: string[] } | null;
      return new Set(kept?.day === today ? (kept[which] ?? []) : []);
    } catch {
      return new Set<string>();
    }
  };
  const [toggled, setToggled] = useState<Set<string>>(() => keptOpen("releases"));
  // Its filter pills: Stable, Nightly / Beta; on, only those; none on, all.
  // Its filter pills: Stable, Beta, Nightly; then toggles, Latest only (each kind's newest) and Group (a run of betas or
  // nightlies one after another as one, opened on a click).
  // Stable, Beta and Nightly all on at first; as the player leaves them, kept for this app (its own, in this computer's
  // storage). Latest only and Group off at first, each time.
  const kindsKey = `release-kinds:${entry.id}`;
  const [kinds, setKindsState] = useState<Partial<Record<ReleaseKind | "latest" | "group" | "groupLatest" | "platform" | "showInstalled" | "verified", boolean>>>(() => {
    try {
      // Every filter as it was last left for this app (older saves kept only the kinds).
      // This app's own, else the ones made global (Make global), else everything shown.
      const kept = JSON.parse(localStorage.getItem(kindsKey) ?? localStorage.getItem(GLOBAL_KINDS_KEY) ?? "null") as Partial<Record<ReleaseKind | "latest" | "group" | "groupLatest" | "platform" | "showInstalled" | "verified", boolean>> | null;
      if (kept) return { stable: Boolean(kept.stable), beta: Boolean(kept.beta), nightly: Boolean(kept.nightly), latest: Boolean(kept.latest), group: Boolean(kept.group), groupLatest: Boolean(kept.groupLatest), showInstalled: Boolean(kept.showInstalled), platform: Boolean(kept.platform), verified: Boolean(kept.verified) };
    } catch {
      /* None kept. */
    }
    return { stable: true, beta: true, nightly: true };
  });
  // The filters' box, open at first; how many filters differ from showing everything, on its button.
  // Open at first; once closed by hand, it stays closed (every app's page) until opened again.
  const [filtersOpen, setFiltersOpenState] = useState(() => localStorage.getItem("release-filters-open") !== "0");
  const setFiltersOpen = (open: boolean) => {
    setFiltersOpenState(open);
    try {
      localStorage.setItem("release-filters-open", open ? "1" : "0");
    } catch {
      /* Not kept: it still opens and closes. */
    }
  };
  const filtersOn = (["stable", "beta", "nightly"] as const).filter((k) => !kinds[k]).length + (["latest", "group", "groupLatest", "platform", "showInstalled", "verified"] as const).filter((k) => kinds[k]).length;
  // Make global: these filters for every app's Releases tab, each app's own forgotten.
  const [madeGlobal, setMadeGlobal] = useState(false);
  const makeGlobal = () => {
    try {
      for (const key of Object.keys(localStorage)) if (key.startsWith("release-kinds:")) localStorage.removeItem(key);
      localStorage.setItem(GLOBAL_KINDS_KEY, JSON.stringify(kinds));
    } catch {
      /* Not kept: this page still shows them. */
    }
    setMadeGlobal(true);
    window.setTimeout(() => setMadeGlobal(false), 2000);
  };
  const setKinds = (next: typeof kinds) => {
    setKindsState(next);
    try {
      localStorage.setItem(kindsKey, JSON.stringify({ stable: next.stable, beta: next.beta, nightly: next.nightly, latest: next.latest, group: next.group, groupLatest: next.groupLatest, showInstalled: next.showInstalled, platform: next.platform, verified: next.verified }));
    } catch {
      /* Not kept: the page still shows it. */
    }
  };
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => keptOpen("groups"));
  useEffect(() => {
    try {
      localStorage.setItem(openKey, JSON.stringify({ day: today, releases: [...toggled], groups: [...openGroups] }));
    } catch {
      /* Not kept: they still open and fold. */
    }
  }, [toggled, openGroups]); // eslint-disable-line react-hooks/exhaustive-deps
  const [shownCount, setShownCount] = useState(SHOWN_AT_FIRST);
  const { items } = history;
  const { client, installs, jobs, catalog, config, settings, library } = useLauncher();
  // Pioneer mode, for this app: its newest release installed as soon as it's out, verified or not (store.tsx).
  const pioneer = pioneerOn(settings, entry.id);
  const install = installs[entry.id];
  // A release the player chose to install, with the file they chose, in Change version's dialog for its questions.
  const [chosen, setChosen] = useState<{ version: string; asset?: string; pickFile?: boolean } | null>(null);
  const job = jobs[entry.id];
  // The player's own files are never downloaded over, and one download at a time.
  const canInstall = !isLocal(entry.id) && !install?.local && !(job && !("error" in job));
  const fits = (a: Asset) => runsHere(a, config.os, config.arch);
  // Platform only: a file for this system, or one the site couldn't place whose name says no other system's.
  const forHere = (a: Asset) => a.os === config.os || (a.os === "unknown" && !otherSystemNamed(a.filename, config.os));
  const canInstallFile = (a: Asset) => installable([a], config.os).length > 0;
  // What players said of each version, from the newest feedback: the first page, the one address the site keeps for every launcher.
  const [said, setSaid] = useState<Map<string, Said>>(new Map());
  useEffect(() => {
    let live = true;
    client.reviews(entry.slug, null, 10).then(
      (page) => live && setSaid(saidOf(page.items)),
      () => undefined,
    );
    return () => void (live = false);
  }, [client, entry.slug]);
  const custom = library.find((i) => i.id === entry.id)?.custom;
  const host = custom ? providerName(custom.provider, custom.host) : providerName(detail?.project.provider ?? "github", detail?.project.host);
  // A withdrawn release is blocked, whatever the site still says of it.
  const releases = items && withdrawnAsBlocked<HistoryRelease & { withdrawn?: Withdrawn }>(items, (r) => r.version, detail?.withdrawn);
  // Asked for from At a glance: that release open (not folded by an earlier click), and scrolled to once it's listed.
  const scrolledFor = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (openAsk === undefined || openVersion === undefined) return;
    const mine = releases?.find((r) => bare(r.version) === bare(openVersion));
    if (!mine) return;
    if (scrolledFor.current === openAsk) return;
    scrolledFor.current = openAsk;
    setToggled((t) => {
      if (!t.has(mine.releaseId)) return t;
      const next = new Set(t);
      next.delete(mine.releaseId);
      return next;
    });
    // In a folded group (nightlies, say): the group opened too, so its box is on the page.
    const group = shownReleases(releases!, kinds).find((item) => "group" in item && item.group.some((r) => r.releaseId === mine.releaseId));
    const groupId = group && "group" in group ? group.group[0]?.releaseId : undefined;
    if (groupId) setOpenGroups((s) => (s.has(groupId) ? s : new Set(s).add(groupId)));
    // Scrolled to once it's drawn (the tab and the box may take a moment to come).
    let tries = 0;
    const find = () => {
      const el = document.querySelector(`.release[data-version="${CSS.escape(bare(openVersion))}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        // Lit up in yellow for a moment, so it's clear which one.
        el.removeAttribute("data-asked");
        void (el as HTMLElement).offsetWidth;
        el.setAttribute("data-asked", "");
        setTimeout(() => el.removeAttribute("data-asked"), 3000);
      }
      else if (tries++ < 30) setTimeout(find, 50);
    };
    setTimeout(find, 120);
  }, [openAsk, openVersion, releases]); // eslint-disable-line react-hooks/exhaustive-deps
  // Put in the sentence by name, as it was on the page's top.
  const checkingVersion = checking?.version;
  // With Newest right away, the release that's this install's update though its wait isn't over.
  const early = earlyHereFor(catalog[entry.id] ?? entry, install)?.version;
  // Always show installed: the installed release, when the list doesn't show it, put in among those shown by its
  // place in release order (last, when it's older than all of them; further up once more are loaded).
  const withInstalled = <T extends ShownRelease<HistoryRelease & { withdrawn?: Withdrawn }>>(list: T[]): T[] => {
    if (!kinds.showInstalled || !install || install.local || !releases) return list;
    const mine = releases.find((r) => bare(r.version) === bare(install.version));
    if (!mine) return list;
    const firstOf = (item: T) => ("group" in item ? item.group : [item.release]);
    if (list.some((item) => firstOf(item).includes(mine))) return list;
    const at = releases.indexOf(mine);
    const before = list.findIndex((item) => releases.indexOf(firstOf(item)[0] as (typeof releases)[number]) > at);
    const out = [...list];
    out.splice(before < 0 ? out.length : before, 0, { release: mine } as T);
    return out;
  };
  const isChecking = (r: HistoryRelease & { withdrawn?: Withdrawn }) => Boolean(checking && r.state === "unverified" && !r.withdrawn && bare(r.version) === bare(checking.version));
  const checkingListed = Boolean(releases?.some(isChecking));
  // One release's card, in the list or a group.
  const card = (release: HistoryRelease & { withdrawn?: Withdrawn }) => {
      // Folded unless left open today (or the one just installed, from Downloads' See changelog).
      const open = (openVersion !== undefined && bare(release.version) === bare(openVersion)) !== toggled.has(release.releaseId);
      // A fresh set each time: React may run this twice, so it mustn't change the one it's given.
      const flip = () =>
        setToggled((t) => {
          const next = new Set(t);
          if (!next.delete(release.releaseId)) next.add(release.releaseId);
          return next;
        });
      const installed = Boolean(install && !install.local && bare(install.version) === bare(release.version));
      const offered = Boolean(early && release.state === "unverified" && bare(early) === bare(release.version));
      const facts = { installed, offered, checking: !offered && isChecking(release) ? checking : undefined, said: said.get(bare(release.version)) };
      const onInstall = canInstall ? (asset?: string) => setChosen({ version: release.version, ...(asset ? { asset } : {}) }) : undefined;
      const onPickFile = canInstall ? () => setChosen({ version: release.version, pickFile: true }) : undefined;
      return <ReleaseCard key={release.releaseId} entryId={entry.id} release={release} open={open} onToggle={flip} host={host} onInstall={onInstall} onPickFile={onPickFile} runsHere={fits} forHere={kinds.platform ? forHere : undefined} installedFile={install && !install.local ? install.filename : undefined} canInstallFile={canInstallFile} {...facts} />;
  };
  // A release, or a group of them, in the list.
  const itemView = (item: ShownRelease<HistoryRelease & { withdrawn?: Withdrawn }>) => {
      if ("group" in item) {
        const id = item.group[0]?.releaseId ?? "";
        const opened = openGroups.has(id);
        const Icon = KIND_ICONS[item.kind];
        return (
          <div key={`group-${id}`} className="release-group" data-open={opened || undefined}>
            {/* As a single release's row: its kind (icon, name), the newest's version and date; after its version, how
                many, on a filled group badge, so it shows it's a group. */}
            {/* Greyed out as a single release is when none of its releases is offered (verified). */}
                  <article data-installed={(install && !install.local && item.group.some((r) => bare(install.version) === bare(r.version))) || undefined} className={`panel release release-group-row${opened ? " open" : ""}${item.group.every((r) => r.state !== "verified") ? (item.group.every((r) => r.state === "blocked") ? " release-blocked" : " release-unverified") : ""}`}>
              <button
                type="button"
                className="release-summary"
                aria-expanded={opened}
                onClick={() =>
                  setOpenGroups((s) => {
                    const next = new Set(s);
                    if (!next.delete(id)) next.add(id);
                    return next;
                  })
                }
              >
                <span>
                  <strong>
                    {/* The tick's place, as on a release's row, so the group's name lines up with theirs. */}
                    <span className="release-installed-tick" data-empty aria-hidden="true">
                      <Check size={16} strokeWidth={3} />
                    </span>
                    <span className="release-kind" data-kind={item.kind}>
                      <Icon size={16} aria-hidden="true" />
                      {item.kind === "nightly" ? <Plural value={item.group.length} one="Nightly build" other="Nightly builds" /> : <Plural value={item.group.length} one="Beta" other="Betas" />}
                    </span>
                    {/* The newest of them, by name; then how many, on the filled group badge. */}
                    {shortVersion(item.group[0]!)}
                    <span className="release-group-count" data-kind={item.kind}>
                      <GroupIcon size={13} aria-hidden="true" />
                      {item.group.length}
                    </span>
                  </strong>
                </span>
                <span className="release-side">
                  <span className="release-chevron" aria-hidden="true">
                    <ChevronDown size={20} />
                  </span>
                </span>
              </button>
            </article>
            {opened && <div className="release-group-list">
                {/* Each with its day of the month, as on the timeline. */}
                {item.group.map((release) => (
                  <div key={release.releaseId} className="release-group-entry">
                    <span className="release-group-day" aria-hidden="true">{release.releasedAt ? new Date(release.releasedAt).getDate() : ""}</span>
                    {card(release)}
                  </div>
                ))}
              </div>}
          </div>
        );
      }
      return card(item.release);
  };
  return (
    <section className="release-section" data-pioneer={pioneer || undefined}>
      {/* As on the website: a newer release the site is still checking. */}
      {/* How releases are offered, first: the notices under it are about this app's own. */}
      {/* How releases are offered: the Verified only toggle's tooltip says it. */}
      {/* Only when its release isn't in the list below, whose header says it. */}
      {checking && !checkingListed && !(early && bare(early) === bare(checking.version)) && (
        <p className="release-checking-line">
          <ShieldAlert size={14} aria-hidden="true" />
          <span>
            <Trans>
              Version {checkingVersion} is <CheckingStatus checking={checking} />
            </Trans>
          </span>
        </p>
      )}
      {onlyPrereleases(catalog[entry.id] ?? entry) && (
        <div className="prerelease-notice" role="note">
          <Trans>This project only publishes pre-releases, so Quiver Launcher offers its newest one.</Trans>
        </div>
      )}
      {releases === undefined ? (
        <div className="more" role="status" aria-label={t`Loading releases`}>
          <span className="spinner" />
        </div>
      ) : releases.length === 0 ? (
        <div className="empty compact panel">
          <Package size={28} />
          <h3>
            <Trans>Releases are being cataloged</Trans>
          </h3>
          <p>
            <Trans>There are no releases yet. Check the upstream project for downloads.</Trans>
          </p>
        </div>
      ) : (
        <>
          <h3 className="release-section-title release-list-title">
            <ReleasesIcon size={16} aria-hidden="true" />
            <Trans comment="Title over the filters and list of an app's releases, on its Releases tab">Filters</Trans>
            {/* With the filters' box away: what the list shows, in words, quietly on the title's line left of its button.
                Group and My platform aren't said: they only change how it's shown. */}
            {!filtersOpen && (
              <span className="release-filters-said">
                {(() => {
                  const shown = RELEASE_PILLS().filter(([key]) => (key === "stable" || key === "beta" || key === "nightly") && kinds[key]);
                  // One sentence for the kinds and Latest only: "Showing only the latest of all 3 types of builds".
                  const names = shown.map(([, name]) => name.toLowerCase()).join(" & ");
                  const words =
                    shown.length === 0
                      ? t({ message: "Showing no builds", comment: "Releases tab, filters hidden: every kind is hidden" })
                      : kinds.latest
                        ? shown.length === 3
                          ? t({ message: "Showing only the latest of all 3 types of builds", comment: "Releases tab, filters hidden: Latest only on, every kind shown" })
                          : t({ message: `Showing only the latest ${names} builds`, comment: "Releases tab, filters hidden: Latest only on, these kinds shown, e.g. stable & beta" })
                        : shown.length === 3
                          ? t({ message: "Showing all 3 types of builds", comment: "Releases tab, filters hidden: every kind (stable, beta, nightly) shown" })
                          : t({ message: `Showing only ${names} builds`, comment: "Releases tab, filters hidden: only these kinds shown, e.g. stable & beta" });
                  return (
                    <span>
                      <KindStable size={13} aria-hidden="true" />
                      {words}
                    </span>
                  );
                })()}
                <span>
                  <ShieldCheck size={13} aria-hidden="true" />
                  {kinds.verified
                    ? t({ message: "Verified only", comment: "Releases tab, filters hidden: only verified releases are shown" })
                    : t({ message: "Unverified ones too", comment: "Releases tab, filters hidden: unverified releases are shown as well as verified ones" })}
                </span>
              </span>
            )}
            {/* At the far right, as Player feedback's: its filters' box shown or not, how many are on in a circle. */}
            <button
              type="button"
              className={`tool icon-only review-filter-button${filtersOpen ? " on" : ""}`}
              aria-label={t`Filters`}
              data-tip={t`Filters`}
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              <Filter size={16} aria-hidden="true" />
              {filtersOn > 0 && <span className="review-filter-count">{filtersOn}</span>}
            </button>
          </h3>
          {filtersOpen && (
          <div className="review-filters-box">
          <div className="release-filters filter-pills" role="group" aria-label={t`Release filters`}>
            {/* Verified only first, its tooltip saying how releases are offered; then a line, and the kinds. */}
            <label
              className="toggle release-toggle"
              data-tip={t`Verified only`}
              data-tip-icon="release-verified"
              data-tip-marks={JSON.stringify(VERIFIED_MARKS())}
              data-tip-desc={settings.appUpdates === "newest" ? t`Apps are set to update to the newest release right away (Settings, Updates), so Quiver Launcher offers an app's newest release as soon as it's out, without the 48-hour wait. A release marked Not offered or Blocked installs only if you choose it and confirm. Quiver Launcher checks that every download hasn't changed since its release came out.` : t`Quiver Launcher offers a release once each of its files has been out for 48 hours, so there was time for a bad upload to be spotted and withdrawn. A release marked Not offered or Blocked installs only if you choose it and confirm. Quiver Launcher checks that every download hasn't changed since its release came out. If a file is replaced after that, the new one waits its own 48 hours.`}
            >
              <input type="checkbox" checked={Boolean(kinds.verified)} onChange={(e) => setKinds({ ...kinds, verified: e.target.checked })} />
              <span className="toggle-text">
                <ShieldCheck size={14} aria-hidden="true" />
                <Trans>Verified only</Trans>
              </span>
            </label>
            <span className="release-filters-gap" aria-hidden="true" />
            {RELEASE_PILLS().map(([key, name, Icon, tip, desc]) =>
              key === "latest" || key === "group" || key === "groupLatest" || key === "platform" || key === "showInstalled" ? (
                // Latest only and Group: toggles, after a line.
                <Fragment key={key}>
                  {key === "latest" && <span className="release-filters-gap" aria-hidden="true" />}
                  <label className="toggle release-toggle" data-tip={name} data-tip-icon={`release-${key}`} data-tip-desc={desc}>
                    <input type="checkbox" checked={Boolean(kinds[key])} onChange={(e) => setKinds({ ...kinds, [key]: e.target.checked })} />
                    <span className="toggle-text">
                      <Icon size={14} aria-hidden="true" />
                      {tip}
                    </span>
                  </label>
                </Fragment>
              ) : (
              <Fragment key={key}>
                <button
                  type="button"
                  className={kinds[key] ? "pill release-pill on" : "pill release-pill"}
                  data-kind={key}
                  aria-pressed={Boolean(kinds[key])}
                  data-tip={name}
                  data-tip-icon={`release-${key}`}
                  data-tip-desc={desc}
                  onClick={() => setKinds({ ...kinds, [key]: !kinds[key] })}
                >
                  <Icon size={14} aria-hidden="true" />
                  {tip}
                </button>
              </Fragment>
              ),
            )}
            {/* At the right: these filters for every app's page. */}
            <button type="button" className="release-make-global" data-tip={t({ message: "Use these filters on every app's Releases tab", comment: "Tooltip on the Releases filters' Make global button" })} onClick={makeGlobal}>
              <Globe size={14} aria-hidden="true" />
              {madeGlobal ? t({ message: "Made global", comment: "Releases filters' Make global button, just pressed" }) : t({ message: "Make global", comment: "Button at the right of an app's Releases filters: they apply to every app" })}
            </button>
          </div>
          </div>
          )}
          {withTimeline(withInstalled(shownReleases(releases, kinds).slice(0, shownCount))).map(({ item, when }) => (
            <Fragment key={"group" in item ? `group-${item.group[0]?.releaseId}` : item.release.releaseId}>
              <TimelineRow when={when}>{itemView(item)}</TimelineRow>
            </Fragment>
          ))}
          {/* Six at first; Show more, six more each time; Show less, back to six. */}
          {(shownReleases(releases, kinds).length > shownCount || shownCount > SHOWN_AT_FIRST) && (
            <div className="release-more">
              {shownReleases(releases, kinds).length > shownCount && (
                <button className="button secondary" onClick={() => setShownCount(shownCount + SHOWN_AT_FIRST)}>
                  <Trans>Show more</Trans>
                </button>
              )}
              {shownCount > SHOWN_AT_FIRST && (
                <button className="button secondary" onClick={() => setShownCount(SHOWN_AT_FIRST)}>
                  <Trans>Show less</Trans>
                </button>
              )}
            </div>
          )}
        </>
      )}
      {chosen && <VersionsDialog entry={catalog[entry.id] ?? entry} start={chosen} onClose={() => setChosen(null)} />}
      {/* Older ones from the site, once all those here are shown. */}
      {history.more && !(releases && shownReleases(releases, kinds).length > shownCount) && (
        <button className="button secondary" disabled={history.loading} onClick={history.loadMore}>
          <Trans>Show older releases</Trans>
        </button>
      )}
    </section>
  );
}

/**
 * A release's notes, read over the page and closed again, with its buttons always in sight. It starts on Close, so a
 * controller's A can't update by accident, and the whole dialog is what the d-pad and the right stick scroll.
 */
export function NotesDialog({
  title,
  releases,
  other,
  update,
  onClose,
}: {
  title: string;
  /** Newest first; undefined while loading, none when they couldn't load. */
  releases: { version: string; releasedAt?: number; notes: string }[] | undefined;
  /** The way to more, at the buttons' start. */
  other: ReactNode;
  /** The way to update, at their end, if there's an update to take. */
  update?: ReactNode;
  onClose: () => void;
}) {
  // Not autoFocus, which would scroll the notes' start away to bring Close clear of the scroll padding (app.css).
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus({ preventScroll: true }), []);
  // Over the page, as Change version's dialog is.
  return createPortal(
    <Dialog label={title} className="changelog" onClose={onClose}>
      <h2 className="changelog-head">
        <TitleSparkles size={26} aria-hidden="true" /> {title}
      </h2>
      <div className="changelog-notes">
        {releases === undefined ? (
          <div className="more" role="status" aria-label={t`Loading releases`}>
            <span className="spinner" />
          </div>
        ) : releases.length === 0 ? (
          <p className="muted">
            <Trans>Couldn&apos;t load the release notes.</Trans>
          </p>
        ) : (
          releases.map((release) => (
            <article key={release.version}>
              <h3>
                {versionLabel(release.version)}
                {release.releasedAt ? <small>{fullDate(release.releasedAt)}</small> : null}
              </h3>
              {release.notes.trim() ? (
                <div className="release-notes">
                  <Markdown text={release.notes} alertTitles={alertTitles()} />
                </div>
              ) : (
                <p className="muted release-notes">
                  <Trans>No release notes provided.</Trans>
                </p>
              )}
            </article>
          ))
        )}
      </div>
      <div className="changelog-foot">
        {other}
        <button type="button" ref={close} onClick={onClose}>
          <Trans>Close</Trans>
        </button>
        {update}
      </div>
    </Dialog>,
    document.body,
  );
}

/** Downloads' See changelog: what an update brings, from the app's history. */
export function ChangelogDialog({
  entry,
  to,
  have,
  onUpdate,
  onAll,
  onClose,
}: {
  entry: Entry;
  to: string;
  /** The version installed, for an update still to come: the notes go back to it. */
  have?: string;
  /** Updates to `to`; none once it's installed. */
  onUpdate?: () => void;
  /** The app's Releases, with all the rest. */
  onAll: () => void;
  onClose: () => void;
}) {
  const { client, catalog } = useLauncher();
  const [history, setHistory] = useState<HistoryRelease[] | undefined>();
  useEffect(() => {
    let live = true;
    historyPage(client, entry.slug).then(
      (page) => live && setHistory(page.items),
      () => live && setHistory([]),
    );
    return () => void (live = false);
  }, [client, entry.slug]);
  const releases = history && changesUpTo(withdrawnAsBlocked(history, (r) => r.version, catalog[entry.id]?.withdrawn), to, have);
  const name = entry.projectName;
  const out = versionLabel(to);
  return (
    <NotesDialog
      title={t`What's new in ${name}`}
      releases={releases}
      other={
        <button type="button" className="changelog-other" onClick={onAll}>
          <Trans>See all releases</Trans>
        </button>
      }
      update={
        onUpdate && (
          <button type="button" className="primary" onClick={onUpdate}>
            <Download size={15} /> <Trans>Update to {out}</Trans>
          </button>
        )
      }
      onClose={onClose}
    />
  );
}

/** A version's feedback, in its title bar: how many said it runs great, had minor or major issues, or found it broken. */
function SaidLine({ said }: { said: Said }) {
  // How many players said each: "3 runs great", "1 minor issues", "2 broken".
  const { runs, minor, major, broken } = said;
  const parts: [keyof Said, string, ReactNode][] = [
    ["runs", plural(runs, { one: "# runs great", other: "# runs great" }), <ThumbsUp size={13} aria-hidden="true" />],
    ["minor", plural(minor, { one: "# minor issues", other: "# minor issues" }), <CircleCheck size={13} aria-hidden="true" />],
    ["major", plural(major, { one: "# major issues", other: "# major issues" }), <TriangleAlert size={13} aria-hidden="true" />],
    ["broken", plural(broken, { one: "# broken", other: "# broken" }), <CircleX size={13} aria-hidden="true" />],
  ];
  const total = runs + minor + major + broken;
  // Too narrow for all four beside the row's other parts (they'd overlap): a face instead, the four on hover.
  const self = useRef<HTMLSpanElement>(null);
  const full = useRef(0);
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const spot = self.current?.closest<HTMLElement>(".release-said-spot");
    const row = spot?.closest<HTMLElement>(".release-summary") ?? spot?.parentElement;
    if (!spot || !row) return;
    const check = () => {
      // The one shown now (the counts, or the face, each its own element): the counts' width kept while they show.
      const el = self.current;
      if (!el) return;
      if (!el.dataset.compact) full.current = el.offsetWidth;
      if (!full.current) return;
      // Laid in line with the rest (a narrow row puts it under the name): nothing for it to overlap.
      if (getComputedStyle(spot).position !== "absolute") return setCompact(false);
      const s = spot.getBoundingClientRect();
      const mid = s.left + s.width / 2;
      // Room to spare before going back to the counts from the face (not the moment they'd just fit), so it never
      // flips back and forth at the edge.
      const pad = el.dataset.compact ? 48 : 8;
      const left = mid - full.current / 2 - pad;
      const right = mid + full.current / 2 + pad;
      // What the row shows besides it, piece by piece (its words and icons: a part can stretch wider than they are).
      const rects: DOMRect[] = [];
      const walk = document.createTreeWalker(row, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (spot.contains(n)) continue;
        if (n.nodeType === Node.TEXT_NODE) {
          if (!n.textContent?.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          rects.push(range.getBoundingClientRect());
        } else if (!(n as Element).firstElementChild) rects.push((n as Element).getBoundingClientRect());
      }
      const hits = rects.some((r) => r.width > 0 && r.right > left && r.left < right && r.bottom > s.top && r.top < s.bottom);
      setCompact(hits);
    };
    check();
    // Again as anything in the row changes size (its name arriving, the window), and once things have settled.
    const watch = new ResizeObserver(check);
    watch.observe(row);
    [...row.children].forEach((c) => watch.observe(c));
    const later = setTimeout(check, 400);
    return () => {
      watch.disconnect();
      clearTimeout(later);
    };
  }, []);
  if (compact) {
    // Happy, so-so or sad as most said (at least twice any other); mixed, a grey puzzled face.
    const groups: [string, number][] = [["good", runs], ["meh", minor], ["bad", major + broken]];
    const [top, next] = [...groups].sort((a, b) => b[1] - a[1]);
    const mood = top[1] > 0 && top[1] >= 2 * next[1] ? top[0] : "mixed";
    const Face = mood === "good" ? FaceHappy : mood === "meh" ? FaceMeh : mood === "bad" ? FaceSad : FaceMixed;
    return (
      <span ref={self} className="release-said release-said-face" data-compact="1" data-mood={mood} data-tip={parts.map(([, words]) => words).join(" · ")}>
        <Face size={17} aria-label={parts.map(([, words]) => words).join(", ")} />
        {/* How many reviews it is from, always beside it. */}
        <span className="said-total">{total}</span>
      </span>
    );
  }
  return (
    <span
      ref={self}
      className="release-said"
      title={plural(total, {
        one: "From the newest player feedback: # report on this version",
        other: "From the newest player feedback: # reports on this version",
      })}
    >
      {/* All four, each its icon and number (0 too), the words on hover. */}
      {parts.map(([key, words, icon]) => (
        <span key={key} className={`said-${key}`} data-none={said[key] ? undefined : true} data-tip={words}>
          {icon} {said[key]}
        </span>
      ))}
    </span>
  );
}

const DEVELOPER_SAYS: Record<string, MessageDescriptor> = { none: msg`No AI used`, assisted: msg`Some AI assistance`, generated: msg`Mostly AI-generated` };
/** Where the AI use row's finding came from, each a whole sentence: {date} is when it was checked. */
const AI_SOURCES: Record<AiUse["source"], MessageDescriptor> = {
  developer: msg({ message: "Based on the developer's answer, checked {date}" }),
  readme: msg({ message: "Based on the project's README, checked {date}" }),
  signals: msg({ message: "Based on repository signals, checked {date}" }),
  admin: msg({ message: "Based on a moderator, checked {date}" }),
};

/** How much AI wrote it, as the website's AI use row says it: the finding, where it came from, and what the developer says. */
function aiFindings(ai?: AiUse) {
  const label = !ai || ai.level === "none"
    ? ai?.source === "readme" || (ai?.developerAnswer === "none" && ai.answeredBy === "developer") ? t`Developer states no AI` : t`No AI use found`
    : ai.level === "assisted" ? t`AI-assisted` : t`Mostly AI-generated`;
  const answer = ai?.developerAnswer && ai.developerAnswer !== "unknown" && ai.source !== "developer" ? ai.developerAnswer : undefined;
  const says = answer && answer !== "credited" ? i18n._(DEVELOPER_SAYS[answer]) : "";
  return {
    label,
    from: ai ? i18n._({ ...AI_SOURCES[ai.source], values: { date: fullDate(ai.checkedAt) } }) : t`Not checked yet`,
    developer: answer && (answer === "credited" ? t`Developer wasn't sure` : t`Developer says: ${says}`),
  };
}

/**
 * The AI use's finding alone, and the way to the rest (AiEvidence), which shows under all the facts: down this narrow
 * column it ran a few words a line, far past the others. Not checked yet, it says so here.
 */
function AiUseSummary({ ai, evidence, onEvidence }: { ai?: AiUse; evidence: boolean; onEvidence: () => void }) {
  const { label, from } = aiFindings(ai);
  return (
    <div className="ai-use">
      <strong>{label}</strong>
      {ai ? (
        <button type="button" className="ai-evidence-toggle" aria-expanded={evidence} aria-controls="ai-evidence" onClick={onEvidence}>
          <ChevronRight size={14} aria-hidden="true" />
          <Trans>Evidence</Trans>
        </button>
      ) : (
        <span className="muted"> · {from}</span>
      )}
    </div>
  );
}

/** Where the AI use's finding came from, what the developer says, and the evidence, across the panel. */
function AiEvidence({ ai }: { ai: AiUse }) {
  const { from, developer } = aiFindings(ai);
  return (
    <div className="ai-evidence" id="ai-evidence">
      <p className="muted">{developer ? `${from} · ${developer}` : from}</p>
      {ai.evidence.length > 0 && (
        <ul>
          {ai.evidence.map((e, i) => (
            <li key={i}>{e.url ? <a href={e.url}>{e.detail}</a> : e.detail}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Who made it: a link to their profile on the website, with the badges it gives them (Trusted creator, Verified
 * developer). The app's details say which (`badges`), so they show with the page. A site whose details don't yet is
 * asked for the profile, as before; an older site still, or an app the player added, has no profile, and the name is
 * plain.
 */
function DeveloperLink({ developer, name, own, badges }: { developer: { key: string; name: string }; name: string; own: boolean; badges?: Detail["developerBadges"] }) {
  const { client } = useLauncher();
  const ask = !own && !badges;
  // One asked for before (app-memory.ts) shows with the page, not a moment after.
  const [asked, setAsked] = useState<DeveloperProfile | null | undefined>(() => (ask ? keptAnswer<DeveloperProfile | null>(appKey.developer(developer.key)) : undefined));
  useEffect(() => {
    if (!ask) return;
    let live = true;
    answer(appKey.developer(developer.key), () => client.developer(developer.key)).then(
      (p) => live && setAsked(p),
      () => live && setAsked(null),
    );
    return () => void (live = false);
  }, [client, developer.key, ask]);
  const profile = own ? undefined : badges ? { name, trusted: badges.trusted, verified: badges.verified } : asked;
  if (!profile) return <>{name}</>;
  return (
    <>
      <a className="developer-link" href={`https://quiverlauncher.com/developers/${encodeURIComponent(developer.key)}`} title={t`See ${profile.name} on quiverlauncher.com`}>
        {name}
      </a>
      {profile.trusted && (
        <span className="trusted-badge" title={t`Quiver's maintainers trust this creator`}>
          <ShieldCheck size={12} aria-hidden="true" /> <Trans>Trusted creator</Trans>
        </span>
      )}
      {!profile.trusted && profile.verified && (
        <span className="verified-developer-badge" title={t`The developer proved they make this app`}>
          <BadgeCheck size={12} aria-hidden="true" /> <Trans>Verified</Trans>
        </span>
      )}
    </>
  );
}

/**
 * The app's facts at the top of its page's Overview: who made it, where it runs and its repository, its latest
 * release and its use of AI. It folds away to a line, and stays folded for every app once the player folds it.
 */
/** The community and support sites an app links to, by what each address looks like. */
const LINK_KINDS = {
  discord: { name: "Discord", Icon: FaDiscord, match: /https?:\/\/(?:www\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/[\w-]+/gi },
  kofi: { name: "Ko-fi", Icon: SiKofi, match: /https?:\/\/(?:www\.)?ko-fi\.com\/[\w-]+/gi },
  patreon: { name: "Patreon", Icon: FaPatreon, match: /https?:\/\/(?:www\.)?patreon\.com\/(?:c\/)?[\w-]+/gi },
  coffee: { name: "Buy Me a Coffee", Icon: SiBuymeacoffee, match: /https?:\/\/(?:www\.)?buymeacoffee\.com\/[\w-]+/gi },
  sponsors: { name: "GitHub Sponsors", Icon: FaGithub, match: /https?:\/\/github\.com\/sponsors\/[\w-]+/gi },
  paypal: { name: "PayPal", Icon: FaPaypal, match: /https?:\/\/(?:www\.)?paypal\.(?:me|com\/paypalme)\/[\w-]+/gi },
  youtube: { name: "YouTube", Icon: FaYoutube, match: /https?:\/\/(?:www\.)?(?:youtube\.com\/(?:@|c\/|channel\/)[\w.-]+|youtu\.be\/[\w-]+)/gi },
  reddit: { name: "Reddit", Icon: FaReddit, match: /https?:\/\/(?:www\.|old\.)?reddit\.com\/r\/[\w-]+/gi },
  x: { name: "X", Icon: FaXTwitter, match: /https?:\/\/(?:www\.)?(?:x|twitter)\.com\/[\w-]+(?=[\s)"'\]]|$)/gi },
  bluesky: { name: "Bluesky", Icon: FaBluesky, match: /https?:\/\/bsky\.app\/profile\/[\w.-]+/gi },
  twitch: { name: "Twitch", Icon: FaTwitch, match: /https?:\/\/(?:www\.)?twitch\.tv\/[\w-]+/gi },
  mastodon: { name: "Mastodon", Icon: FaMastodon, match: /(?!)/g },
  // Known by the words the README links them with (its list of links), not their address.
  website: { name: "Website", Icon: FaGlobe, match: /(?!)/g },
  wiki: { name: "Wiki", Icon: FaBook, match: /(?!)/g },
  docs: { name: "Docs", Icon: FaFileLines, match: /(?!)/g },
  other: { name: "", Icon: FaLink, match: /(?!)/g },
} as const;

/** A link from a README's list of links, by its address where it's a known place, else by its words. */
function linkKindOf(name: string, url: string): LinkKind {
  for (const kind of Object.keys(LINK_KINDS) as LinkKind[]) {
    const match = LINK_KINDS[kind].match;
    match.lastIndex = 0;
    if (match.test(url)) return kind;
  }
  if (/discord/i.test(url)) return "discord";
  if (/mastodon|@\w+@/i.test(name)) return "mastodon";
  if (/^(?:official\s+)?(?:web\s?site|home\s?page|site)$/i.test(name)) return "website";
  if (/wiki/i.test(name)) return "wiki";
  if (/^(?:docs?|documentation|manual|guide)$/i.test(name)) return "docs";
  return "other";
}

/** A README's own links (linkListOf) as buttons, centred under its logo: each its icon and words. */
function ReadmeLinkButtons({ links }: { links: { name: string; url: string }[] }) {
  return (
    <div className="readme-link-buttons">
      {links.map(({ name, url }) => {
        const kind = linkKindOf(name, url);
        const { Icon } = LINK_KINDS[kind];
        return (
          <a key={url} className="readme-link-button" data-kind={kind} href={url} target="_blank" rel="noreferrer" data-tip={url.replace(/^https?:\/\//, "")}>
            <Icon aria-hidden="true" />
            {name}
          </a>
        );
      })}
    </div>
  );
}
type LinkKind = keyof typeof LINK_KINDS;

/** Each link of LINK_KINDS in a text, once (a badge's address not counted: only its link). */
function linksIn(text: string): { kind: LinkKind; url: string; name?: string }[] {
  const out: { kind: LinkKind; url: string; name?: string }[] = [];
  for (const kind of Object.keys(LINK_KINDS) as LinkKind[])
    for (const found of text.matchAll(LINK_KINDS[kind].match)) {
      const url = found[0].replace(/[).,]+$/, "");
      if (!out.some((l) => l.url.toLowerCase() === url.toLowerCase())) out.push({ kind, url });
    }
  return out.slice(0, 6);
}

/** An app's community and support links (Discord, Ko-fi…), as App details finds them: its website, its README's. */
export function useAppLinks(entry: Entry, detail: Detail | null | undefined): { kind: string; name: string; url: string; Icon: ComponentType<{ size?: number }> }[] {
  const { client } = useLauncher();
  const [readmeText, setReadmeText] = useState<string | undefined>(() => keptAnswer<ReadmeText | null>(appKey.readme(entry.slug))?.markdown);
  useEffect(() => {
    if (isLocal(entry.id) || isCustom(entry.id)) return;
    let live = true;
    answer(appKey.readme(entry.slug), () => client.readme(entry.slug)).then(
      (r) => live && setReadmeText(r?.markdown),
      () => {},
    );
    return () => void (live = false);
  }, [entry.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  const website = detail?.project.website;
  const detailDesc = detail?.project.description;
  const entryDesc = entry.description;
  return useMemo(() => {
    const listed = (readmeText && linkListOf(readmeText)?.links) || [];
    const found = [
      ...(website ? [{ kind: "website" as LinkKind, url: website }] : []),
      ...listed.map(({ name, url }) => ({ kind: linkKindOf(name, url), url })),
      ...linksIn([readmeText, detailDesc, entryDesc].filter(Boolean).join("\n")),
    ];
    return found
      .filter((l, i) => found.findIndex((o) => o.kind === l.kind) === i)
      .filter((l) => l.kind !== "other")
      .map((l) => ({ kind: l.kind, name: LINK_KINDS[l.kind].name, url: l.url, Icon: LINK_KINDS[l.kind].Icon }));
  }, [readmeText, website, detailDesc, entryDesc]);
}

export function ProjectDetails({ entry, detail, source }: { entry: Entry; detail: Detail | null | undefined; source: Source | null | undefined }) {
  const { settings, setSettings, client, config, installs } = useLauncher();
  // EZ setup offered: the catalog's files, or the installed app's own.
  const offered = ezOffered(entry, config.os, installs[entry.id]);
  // Links: Discord, Ko-fi and the like, found in its README (asked as the README box asks it, shared) and its website.
  const [readmeText, setReadmeText] = useState<string | undefined>(() => keptAnswer<ReadmeText | null>(appKey.readme(entry.slug))?.markdown);
  useEffect(() => {
    if (isLocal(entry.id) || isCustom(entry.id)) return;
    let live = true;
    answer(appKey.readme(entry.slug), () => client.readme(entry.slug)).then(
      (r) => live && setReadmeText(r?.markdown),
      () => {},
    );
    return () => void (live = false);
  }, [entry.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  // Its website first, then the README's own list of links (Website, Wiki…), then the known places found anywhere in it.
  const website = detail?.project.website;
  const detailDesc = detail?.project.description;
  const entryDesc = entry.description;
  const links = useMemo(() => {
    const listed = (readmeText && linkListOf(readmeText)?.links) || [];
    const found = [
      ...(website ? [{ kind: "website" as LinkKind, url: website }] : []),
      ...listed.map(({ name, url }) => ({ kind: linkKindOf(name, url), url, name })),
      ...linksIn([readmeText, detailDesc, entryDesc].filter(Boolean).join("\n")),
    ];
    return found
      .filter((l, i) => found.findIndex((o) => o.url.replace(/\/+$/, "").toLowerCase() === l.url.replace(/\/+$/, "").toLowerCase() || (o.kind === l.kind && l.kind !== "other")) === i)
      .slice(0, 8);
  }, [readmeText, website, detailDesc, entryDesc]);
  const open = !settings.projectDetailsClosed;
  const latest = entry.verified
    ? { version: entry.verified.version, at: entry.verified.releasedAt }
    : entry.lastReleaseAt
      ? { version: entry.lastReleaseVersion, at: entry.lastReleaseAt }
      : undefined;
  const stale = latest && Date.now() - latest.at > 365 * 24 * 60 * 60 * 1000;
  const developer = detail?.entry.developer ?? entry.developer;
  const ai = detail?.project.aiUse;
  const [evidence, setEvidence] = useState(false);
  return (
    <section className="panel content-panel project-details" data-open={open || undefined} aria-label={t`App details`}>
      <button type="button" className="eyebrow project-details-toggle" aria-expanded={open} onClick={() => setSettings({ ...settings, projectDetailsClosed: open || undefined })}>
        <span className="section-title">
          <SectionInfo size={15} aria-hidden="true" />
          <Trans>APP DETAILS</Trans>
        </span>
        <ChevronDown size={19} aria-hidden="true" />
      </button>
      {open && (
        <dl>
          {/* Who made it and where its code is, as one: each its own link, a little apart. The source's there (…) while the
              site's answer is on its way, so the list doesn't grow when it comes. */}
          {(developer || source !== null) && (
            <div data-cell="made">
              <dt>
                {developer ? <Trans>Made by</Trans> : <Trans comment="Where an app's code is: a link to its repository">Source</Trans>}
              </dt>
              {/* Its repository as two lines, each its own link: who made it (their page on the host), then the app's code.
                  The author's name apart is left out, the first line saying it; with no repository, it's that name. */}
              <dd className="made-by">
                {source ? <RepositoryLines source={source} developer={developer} own={!detail} badges={detail?.developerBadges} /> : source === undefined ? <span className="muted">…</span> : developer && <DeveloperLink developer={developer} name={detail?.project.author || developer.name} own={!detail} badges={detail?.developerBadges} />}
              </dd>
            </div>
          )}
          {/* Its community and support links, each with its icon: between who made it and where it runs. */}
          {links.length > 0 && (
            <div data-cell="links">
              <dt>
                <Trans comment="App details: the app's community and support links, such as Discord or Ko-fi">Links</Trans>
              </dt>
              <dd className="app-links">
                {links.map(({ kind, url, ...l }) => {
                  const { Icon } = LINK_KINDS[kind];
                  const name = kind === "other" ? (("name" in l && l.name) || url.replace(/^https?:\/\/(?:www\.)?/, "").split("/")[0]) : LINK_KINDS[kind].name;
                  return (
                    <a key={url} className="app-link" data-kind={kind} href={url} target="_blank" rel="noreferrer" data-tip={url.replace(/^https?:\/\//, "")}>
                      <Icon aria-hidden="true" />
                      {name}
                    </a>
                  );
                })}
              </dd>
            </div>
          )}
          <div data-cell="platforms">
            <dt>
              <Trans comment="App details: short for Supported platforms, kept to one short line">Supp. platforms</Trans>
            </dt>
            {/* Each with its icon, as Features' chips look. */}
            <dd>
              {/* In the usual order (Windows, macOS…); none known, as before: Not confirmed yet. */}
              {!(Object.keys(OS_NAMES) as Os[]).some((os) => entry.supportedOS.includes(os)) ? platformList(entry.supportedOS) : (
              <ul className="feature-list platform-list platform-icons">
                {/* Every system as its icon alone (its name on hover): the ones it isn't for greyed, the ones it is for
                    brighter, this computer's white. */}
                {(Object.keys(OS_NAMES) as Os[]).map((os) => {
                  const Icon = OS_ICONS[os];
                  const on = entry.supportedOS.includes(os);
                  const state = !on ? "off" : os === config.os ? "here" : "on";
                  return (
                    <li key={os} data-state={state} aria-label={OS_NAMES[os]} data-tip={on ? OS_NAMES[os] : t`${OS_NAMES[os]}: not available`}>
                      {Icon ? <Icon size={18} aria-hidden="true" /> : OS_NAMES[os]}
                    </li>
                  );
                })}
              </ul>
              )}
            </dd>
          </div>
          {/* EZ setup: a cell of its own, Offered or Not offered. */}
          <div data-cell="ez-setup">
            <dt>
              <Trans comment="App details: whether Quiver's EZ setup sets up this game's files">EZ setup</Trans>
            </dt>
            <dd className={offered ? "ez-offered" : "ez-offered off"} data-tip={`${offered ? t`Offered for this app.` : t`Not offered for this app yet.`} ${ezAbout()}`}>
              <EzSetupIcon size={15} /> {offered ? t({ message: "Offered", comment: "App details: EZ setup is offered for this app" }) : t({ message: "Not offered", comment: "App details: EZ setup isn't offered for this app" })}
              {/* Not offered: Create fades in on hover, opening the window to help create it. */}
              {!offered && canShareSetup(entry, installs[entry.id], config.os) && (
                <button type="button" className="ez-create" onClick={() => window.dispatchEvent(new CustomEvent(EZ_CREATE, { detail: entry.id }))}>
                  <EzShareIcon size={13} /> {t({ message: "Create", comment: "App details: button beside Not offered, to help create EZ setup for this app" })}
                </button>
              )}
            </dd>
          </div>

          <div data-cell="release">
            <dt>
              <Trans>Latest release</Trans>
            </dt>
            <dd>
              {latest ? (
                <span className="latest-release" title={fullDate(latest.at)}>
                  {/* Before it, as the version box at the top right has: verified, or not. */}
                  {entry.verified ? (
                    <ShieldCheck size={14} className="verified" aria-label={t`Verified`} />
                  ) : (
                    <LatestUnverified size={14} className="unverified" aria-label={t`Not verified`} />
                  )}
                  {latest.version && <span>{latest.version}</span>}
                  {/* How long ago, quieter than the version. */}
                  <span className={stale ? "release-age stale" : "release-age"}>{relativeTime(latest.at)}</span>
                </span>
              ) : (
                t`No releases found`
              )}
            </dd>
          </div>
          <div data-cell="ai">
            <dt>
              <Trans>AI use</Trans>
            </dt>
            <dd>{detail === undefined ? <span className="muted">…</span> : <AiUseSummary ai={ai} evidence={evidence} onEvidence={() => setEvidence(!evidence)} />}
            </dd>
          </div>
          {/* A port's features, one more item of the group, as the others: its chips wrapping in a squarish block. */}
          {entry.projectType === "port" && <Features entry={entry} />}
          {/* AI use's evidence, opened: a row of its own under the rest, across the whole box. */}
          {evidence && ai && (
            <div data-cell="evidence">
              <AiEvidence ai={ai} />
            </div>
          )}
        </dl>
      )}
    </section>
  );
}

/**
 * A port's features, as on the website (its convex/featureTags.ts and labels.ts): its feature tags in the site's order,
 * display, input, multiplayer, then extras, and Mod support for one with mods set up.
 */
const FEATURES: [string, MessageDescriptor][] = [
  ["widescreen", msg`Widescreen`],
  ["ultrawide", msg`Ultrawide`],
  ["unlocked framerate", msg`Unlocked framerate`],
  ["increased internal resolution", msg`Increased int. res.`],
  ["controller support", msg`Controller support`],
  ["keyboard and mouse", msg`Keyboard and mouse`],
  ["online co-op", msg`Online co-op`],
  ["split-screen co-op", msg`Split-screen co-op`],
  ["split screen", msg`Split screen`],
  ["online multiplayer", msg`Online multiplayer`],
  ["vr", msg`VR`],
  ["mod support", msg`Mod support`],
];

/** A port's feature (Widescreen, say): listed under Features in App details, so not among its tags. */
export const isFeatureTag = (tag: string) => FEATURES.some(([feature]) => feature === tag);

/** Each feature's icon, before its name. */
const FEATURE_ICONS: Record<string, typeof FeatureMonitor> = {
  "widescreen": FeatureMonitor,
  "ultrawide": FeatureRectangleHorizontal,
  "unlocked framerate": FeatureGauge,
  "increased internal resolution": FeatureScaling,
  "controller support": FeatureGamepad2,
  "keyboard and mouse": FeatureKeyboard,
  "online co-op": FeatureUsers,
  "split-screen co-op": FeatureColumns2,
  "split screen": FeatureSquareSplitHorizontal,
  "online multiplayer": FeatureGlobe,
  "vr": FeatureGlasses,
  "mod support": FeaturePuzzle,
};

/** How many features show before Show more. */
const FEATURES_SHOWN = 4;

/** An app's features' names, as App details lists them (the page's info box shows a few). */
export function featureNames(entry: Entry): string[] {
  return featureIcons(entry).map(([, name]) => name);
}
/** Its features as App details lists them, each its tag (widescreen, vr…) and its name. */
export function featureTags(entry: Entry): [string, string][] {
  if (entry.projectType !== "port") return [];
  const has = new Set([...(entry.tags ?? []), ...(entry.launcher?.mods ? ["mod support"] : []), ...(/\bvr\b/i.test(entry.projectName) ? ["vr"] : [])]);
  return FEATURES.filter(([tag]) => has.has(tag)).map(([tag, name]) => [tag, i18n._(name)]);
}
/** Its features, each its icon (where it has one) and its name. */
export function featureIcons(entry: Entry): [typeof FeatureMonitor | undefined, string][] {
  const has = new Set([...(entry.tags ?? []), ...(entry.launcher?.mods ? ["mod support"] : []), ...(/\bvr\b/i.test(entry.projectName) ? ["vr"] : [])]);
  return FEATURES.filter(([tag]) => has.has(tag)).map(([tag, name]) => [FEATURE_ICONS[tag], i18n._(name)]);
}

function Features({ entry }: { entry: Entry }) {
  // VR also for any port with VR in its name (Half-Life VR, say), as a word on its own, whatever its tags.
  const has = new Set([...(entry.tags ?? []), ...(entry.launcher?.mods ? ["mod support"] : []), ...(/\bvr\b/i.test(entry.projectName) ? ["vr"] : [])]);
  const features = FEATURES.filter(([tag]) => has.has(tag));
  // Every chip's width: the widest feature there is, as the unseen sizer below measures.
  const sizer = useRef<HTMLLIElement>(null);
  const [chip, setChip] = useState(0);
  // Past the first four, the rest there when asked for.
  const [all, setAll] = useState(false);
  useLayoutEffect(() => {
    const li = sizer.current;
    if (!li) return;
    const watch = new ResizeObserver(() => setChip(li.offsetWidth + 1));
    watch.observe(li);
    return () => watch.disconnect();
  }, [features.length]);
  return (
    <div className="features-detail">
      <dt>
        <Trans comment="Heading over a port's features, as Widescreen or Controller support">Features</Trans>
      </dt>
      <dd>
      {features.length ? (
        <ul className="feature-list platform-list" style={chip ? ({ "--chip": `${chip}px` } as CSSProperties) : undefined}>
          {(all ? features : features.slice(0, FEATURES_SHOWN)).map(([tag, name]) => (
            <li key={tag}>
              {(() => {
                const Icon = FEATURE_ICONS[tag];
                return Icon && <Icon size={13} aria-hidden="true" />;
              })()}
              {i18n._(name)}
            </li>
          ))}
          {/* Unseen: every feature there is, to size the chips by. */}
          <li ref={sizer} className="feature-sizer" aria-hidden="true">
            {FEATURES.map(([tag, name]) => {
              const Icon = FEATURE_ICONS[tag];
              return (
                <span key={tag}>
                  {Icon && <Icon size={13} />}
                  {i18n._(name)}
                </span>
              );
            })}
          </li>
        </ul>
      ) : (
        <p className="muted feature-empty">
          <Trans>No features listed yet.</Trans>
        </p>
      )}
      {features.length > FEATURES_SHOWN && (
        <button type="button" className="features-more" aria-expanded={all} onClick={() => setAll(!all)}>
          <ChevronDown size={14} aria-hidden="true" />
          {all ? <Trans comment="Under an app's features list: show fewer">Show less</Trans> : <Trans comment="Under an app's features list: show them all">Show more</Trans>}
        </button>
      )}
      </dd>
    </div>
  );
}

/** Why Add to Steam is greyed out where Steam is running Quiver (lib.rs); on Linux it can add games even then. */
export const steamRunsUsNote = () => t`Steam is running Quiver, so it can't add games now. Close Steam and start Quiver on its own, then add it from there.`;

/** A desktop shortcut through Quiver, and a Steam shortcut that launches through Quiver or bypasses it. */
/** A screen with a shortcut's arrow in it. */
const DesktopShortcutIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <rect x="2" y="3" width="20" height="14" rx="2" />
    <path d="M8 21h8M12 17v4" />
    <path d="M9.5 12.5 14.5 7.5M10.5 7.5h4v4" />
  </svg>
);

/** Quiver's crown, flat in one colour; `bypass`, smaller under an arrow going over it. */
function QuiverFlat({ bypass, ...props }: { bypass?: boolean } & SVGProps<SVGSVGElement>) {
  const crown = (
    <>
      <path d="M3.5 7.5 8 11 12 2.5 16 11 20.5 7.5 18.5 14.5H5.5Z" />
      <path d="M5.5 16H18.5L15.8 21H8.2Z" />
    </>
  );
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" {...props}>
      {bypass ? (
        <>
          <g transform="translate(5.4 8) scale(0.55)">{crown}</g>
          <path d="M3 9.5C6 2.5 18 2.5 21 9.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path d="M21.6 5.4 21 9.5 17.1 8.2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        crown
      )}
    </svg>
  );
}

export function Shortcuts({ entry }: { entry: Entry }) {
  const { installs, config, settings } = useLauncher();
  const install = installs[entry.id];
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  if (!shortcutsOn(config.os)) return null;
  // Not installed: the same buttons, greyed, saying why.
  const missing = !install;
  const request = install && shortcutRequest(entry, install, settings);
  const run = (action: Promise<string>) =>
    action.then(
      (text) => setMessage({ text }),
      (e) => setMessage({ text: String(e), error: true }),
    );
  return (
    <div className="shortcuts" data-tip={missing ? t`Install the app first` : undefined}>
      <button className="panel-action" disabled={missing} onClick={() => request && run(native.createShortcut(request))}>
        <DesktopShortcutIcon aria-hidden="true" /> <Trans>Desktop shortcut</Trans>
      </button>
      <div className="steam-choices">
        <p className="muted steam-choices-title"><FaSteam size={15} aria-hidden="true" /><Trans>Add to Steam</Trans></p>
        <button className="panel-action" disabled={missing || (config.steamRunsUs && config.os !== "linux")} onClick={() => request && run(native.addToSteam(request))}>
          <QuiverFlat aria-hidden="true" /> <Trans>Launch through Quiver</Trans>
        </button>
        <button className="panel-action" disabled={missing || (config.steamRunsUs && config.os !== "linux")} onClick={() => request && run(native.addToSteam(request, true))}>
          <QuiverFlat bypass aria-hidden="true" /> <Trans>Bypass Quiver (no cloud saves)</Trans>
        </button>
      </div>
      {config.steamRunsUs && config.os !== "linux" && <p className="muted">{steamRunsUsNote()}</p>}
      {message && (
        <p className={message.error ? "job-error" : "muted"} role="status">
          {message.text}
        </p>
      )}
    </div>
  );
}

/** The title of a form opened in the app page's side panel, and its close button. */
export function PanelFormHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="panel-form-head">
      <h4>{title}</h4>
      <button type="button" className="panel-close" aria-label={t({ message: `Close ${title}`, comment: "Close button of a form; {title} is the form's name" })} title={t`Close`} onClick={onClose}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

/** Desktop and Steam shortcuts are made on Windows and Linux. */
export const shortcutsOn = (os: string) => os === "windows" || os === "linux";

/** Android keeps an app's files to itself: there's no folder to open, or program to choose. */
export const foldersOn = (os: string) => os !== "android" && os !== "ios";

/** What a desktop or Steam shortcut to an installed app starts, and its pictures; `settings` has the runner for Windows programs on Linux. */
export function shortcutRequest(entry: Entry, install: Install, settings: Settings): ShortcutRequest {
  const art = entry.libraryArt ?? {};
  return {
    id: entry.id,
    name: entry.projectName,
    folder: install.folder,
    dir: install.dir,
    preferred: install.executables,
    wine: Boolean(install.wine),
    program: install.program,
    launch: { ...install.launch, windowsRunner: settings.windowsRunner, copies: launchCopies(entry, install) },
    art: { icon: entry.artwork ?? art.logo, header: art.header, capsule: art.capsule, hero: art.hero, logo: art.logo },
  };
}

/** About how many hours from now, at least one, for a release's wait. */
export const hoursFrom = (at: number) => Math.max(1, Math.ceil((at - Date.now()) / 3_600_000));

/** What VirusTotal said, for a player deciding. */
export function scanText(scan: ReleaseScan) {
  // Each follows "VirusTotal:"; engines reads "1 of 70 engines".
  const { engines } = scan;
  if (scan.verdict === "clean") return t({ message: "no antivirus engine flags its files.", comment: "Follows “VirusTotal:”" });
  if (scan.verdict === "warning")
    return engines
      ? t({ message: `${engines} flag one of its files. A lone detection is often a false alarm.`, comment: "Follows “VirusTotal:”; {engines} reads “1 of 70 engines”" })
      : t({ message: "an engine flags one of its files. A lone detection is often a false alarm.", comment: "Follows “VirusTotal:”" });
  if (scan.verdict === "flagged")
    return engines
      ? t({ message: `${engines} flag one of its files.`, comment: "Follows “VirusTotal:”; {engines} reads “3 of 70 engines”" })
      : t({ message: "several engines flag one of its files.", comment: "Follows “VirusTotal:”" });
  if (scan.verdict === "pending") return t({ message: "still scanning its files.", comment: "Follows “VirusTotal:”" });
  return t({ message: "couldn't scan every file.", comment: "Follows “VirusTotal:”" });
}

/** Keeps the app on a version: pressed while it's pinned there. Its label expands on hover or focus, like Open folder and Uninstall. */
function PinButton({ pressed, onClick }: { pressed: boolean; onClick: () => void }) {
  const hint = pressed ? t`Anchored: click to unanchor` : t`Always stay on this version`;
  const label = pressed
    ? t({ message: "Unanchor", comment: "Short label shown on hover/focus over an anchored version's anchor button" })
    : t({ message: "Anchor version", comment: "Short label shown on hover/focus over a version's anchor button (keeps the app on this version)" });
  return (
    <button type="button" className="pin-button" aria-pressed={pressed} aria-label={hint} title={hint} onClick={onClick}>
      <AnchorIcon size={14} aria-hidden="true" />
      <span className="pin-label" aria-hidden="true">
        {label}
      </span>
    </button>
  );
}

/**
 * Every release of the app, verified or not. A verified one installs from
 * the site's checked files. For a catalog app, an unverified one asks
 * first, steering toward waiting for it to be verified; a blocked one asks
 * harder, and installs only once the player ticks that they understand.
 * Installing one only installs it: staying on it is the pin, which the
 * player sets on purpose (never on a blocked one).
 */
export function Versions({
  entry,
  source,
  onClose,
  start,
  getting,
  over,
}: {
  entry: Entry;
  source: Source | null | undefined;
  /** Set, the list opens at once in a dialog of its own, which this closes. */
  onClose?: () => void;
  /** A release the player chose already, on the Releases tab: it installs as if picked from the list, which shows only when it isn't there. `asset` is the file they chose; `pickFile` opens Which download?. */
  start?: { version: string; asset?: string; pickFile?: boolean };
  /** Set, it's Get's own choices, from beside Get: what Get would install first, and the build to install where there's a choice. */
  getting?: boolean;
  /** Its dialog over a floating panel that stays open under it (Dialog's `over`). */
  over?: boolean;
}) {
  const { client, providers, installs, get, jobs, setUpdates, catalog, config, settings, library } = useLauncher();
  // On Linux, an app with a build for each: Windows' runs through Wine, which plays some apps better.
  const builds: Os[] = getting && config.os === "linux" && entry.supportedOS.includes("linux") && entry.supportedOS.includes("windows") ? ["linux", "windows"] : [];
  const [platform, setPlatform] = useState<Os | undefined>(builds[0]);
  const lacks = (release: Release) => Boolean(platform) && release.assets.length > 0 && !hasBuildFor(release.assets, config.os, config.arch, platform!);
  const [versions, setVersions] = useState<Version[] | string | null>(null);
  // The list growing the dialog moves Get's button in it, the focus's box with it.
  useEffect(() => haloMoved(), [versions]);
  // The release from `start`, once it's found in the list: cancelling its question closes the dialog, as there's no list behind it.
  const [started, setStarted] = useState<Version | null>(null);
  // An unverified release the player chose, waiting for them to confirm; `pin` keeps the app on it after.
  const [asking, setAsking] = useState<{ version: Version; pin: boolean; pickFile?: boolean } | null>(null);
  // A blocked release the player chose: installed only once they tick that they understand; `pin` keeps the app on it after.
  const [insisting, setInsisting] = useState<{ version: Version; pin?: boolean; pickFile?: boolean } | null>(null);
  // An older version picked while updates are Automatic.
  const [switching, setSwitching] = useState<{ version: Version; pickFile: boolean } | null>(null);
  const [understood, setUnderstood] = useState(false);
  const install = installs[entry.id];
  const pinned = install?.updates === "pinned";
  // A custom app has nothing Quiver checks, so nothing to mark or warn about.
  const custom = isCustom(entry.id);
  const app = entry.projectName;
  // As a dialog, the list loads as soon as it knows where the app's releases are.
  useEffect(() => {
    if (onClose && source !== undefined && versions === null) void load();
  }, [source]); // eslint-disable-line react-hooks/exhaustive-deps
  // Before it paints: the list only flashes by otherwise.
  useLayoutEffect(() => {
    if (!start || started || !Array.isArray(versions)) return;
    const chosen = versions.find((v) => bare(v.release.version) === bare(start.version));
    if (!chosen) return;
    setStarted(chosen);
    pick(chosen, false, Boolean(start.pickFile));
  }, [versions]); // eslint-disable-line react-hooks/exhaustive-deps
  if (source === undefined || jobs[entry.id]) return null;
  async function load() {
    setVersions("loading");
    const upstream = async (count = 50) => (!source ? [] : providers.releases(source, count));
    const missing = (e: unknown) => {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    };
    try {
      // A withdrawn version is blocked here too: installed only when the player insists.
      const pulled = (list: Version[]) => withdrawnAsBlocked(list, (v) => v.release.version, catalog[entry.id]?.withdrawn);
      if (custom) return setVersions(versionList([], [], await upstream()));
      // The site's history marks every release of the repository itself, at the
      // one address Cloudflare keeps for every launcher. The host only
      // adds the newest few, which the site may not have seen yet: the host
      // allows a network only 60 requests an hour, so the list doesn't wait on it.
      const [checked, history, newest] = await Promise.all([
        // Every verified release, pre-releases too: the player picks.
        client.releases(entry.slug, 100, null, true).then((p) => p.items),
        client.releaseHistory(entry.slug, 100).then((p) => p.items, missing),
        upstream(3).catch((): Release[] => []),
      ]);
      if (history) {
        const otherByVersion = new Map(history.filter((h) => h.otherAssets?.length).map((h) => [bare(h.version), h.otherAssets!]));
        return setVersions(pulled(versionList(checked, unverifiedIn(history), newest, otherByVersion)));
      }
      // A site that doesn't list the history yet: the releases it knows, and the rest from the host.
      const [unverified, others] = await Promise.all([client.unverifiedReleases(entry.slug).catch(missing), upstream()]);
      setVersions(pulled(versionList(checked, unverified, others)));
    } catch (e) {
      setVersions(e instanceof Error ? e.message : String(e));
    }
  }
  async function installVersion(version: Version, pin: boolean, pickFile = false, method?: "ask" | "auto") {
    // Going back while updates are Automatic: asked first whether to keep it so.
    const newest = (catalog[entry.id] ?? entry).verified;
    if (!pin && !method && newest && version.release.releasedAt < newest.releasedAt && updatesOf(settings, install) === "auto") return setSwitching({ version, pickFile });
    const blocked = !custom && version.state === "blocked" ? (version.reasons[0] ?? "Quiver blocked this release.") : undefined;
    // By its version: a verified one installs from the effect that found it, before `started` is set.
    const asset = start && bare(version.release.version) === bare(start.version) ? start.asset : undefined;
    const result = await get(entry, version.release, { pin, unverified: !custom && version.state !== "verified", ...(blocked ? { blocked } : {}), ...(asset ? { asset } : {}), ...(pickFile ? { pickFile: true } : {}), ...(platform ? { platform } : {}) });
    // If the player cancelled a prompt (e.g. Which download?) from the Versions list, keep Versions open so they return right to it.
    if (result === "cancelled" && !start) return;
    if (method === "ask" && result !== "cancelled") setUpdates(entry.id, "ask");
    setVersions(null);
    onClose?.();
  }
  function pick(version: Version, pin = false, pickFile = false) {
    if (version.state === "blocked" && !custom) return (setUnderstood(false), setInsisting({ version, pin, pickFile }));
    // With Newest right away the app's update installs without the question, here as from Update (store.tsx), unless its scan asks.
    const early = earlyHereFor(catalog[entry.id] ?? entry, install)?.version;
    const offered = Boolean(early && bare(early) === bare(version.release.version)) && !scanAsks(version.scan);
    if (version.state === "unverified" && !custom && !offered) return setAsking({ version, pin, pickFile });
    void installVersion(version, pin, pickFile);
  }
  if (switching) {
    const close = () => (switching.version === started ? onClose?.() : setSwitching(null));
    const version = versionLabel(switching.version.release.version);
    const go = (pin: boolean, method?: "ask" | "auto") => {
      setSwitching(null);
      setInsisting(null);
      setAsking(null);
      void installVersion(switching.version, pin, switching.pickFile, method);
    };
    return (
      <Dialog label={t`Updates are set to Automatic`} onClose={close}>
        <div className="detail-body unverified-prompt">
          <h2>
            <Trans>Updates are set to Automatic</Trans>
          </h2>
          <p>
            <Trans>You're installing {version}, an older version. Automatic won't put the latest back now, but it installs the next new release by itself. Switch the update method?</Trans>
          </p>
          <div className="row">
            <button className="primary" autoFocus onClick={() => go(true)}>
              <Trans>Anchor to {version}</Trans>
            </button>
            <button onClick={() => go(false, "ask")}>
              <Trans>Switch to Offer</Trans>
            </button>
            <button onClick={() => go(false, "auto")}>
              <Trans>Keep Automatic</Trans>
            </button>
          </div>
        </div>
      </Dialog>
    );
  }
  if (insisting) {
    const close = () => (insisting.version === started ? onClose?.() : setInsisting(null));
    const { release, reasons, scan, withdrawn } = insisting.version;
    const keep = install && !install.local ? versionLabel(install.version) : undefined;
    // Withdrawn or blocked, the same insisting: only the words differ.
    const { version } = release;
    return (
      <Dialog label={withdrawn ? t`Install a withdrawn release` : t`Install a blocked release`} onClose={close}>
        <div className="detail-body unverified-prompt blocked-prompt">
          <h2>
            <ShieldX size={18} /> {withdrawn ? t`Install a withdrawn release?` : t`Install a blocked release?`}
          </h2>
          <p>
            {withdrawn ? t`${version} was withdrawn, so it's not meant to be installed.` : t`Quiver blocked ${version}, so it's not meant to be installed.`}{" "}
            <Trans>Quiver Launcher never updates to it. Install it only if you know why you need this exact version and accept the risk.</Trans>
          </p>
          {reasons.length > 0 && (
            <ul className="unverified-reasons">
              {reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
          {scan && (
            <p className="scan-line">
              VirusTotal: {scanText(scan)}{" "}
              {scan.url && (
                <a href={scan.url} target="_blank" rel="noreferrer">
                  <Trans>See the report</Trans>
                </a>
              )}
            </p>
          )}
          <label className="blocked-consent">
            <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />{" "}
            {withdrawn ? t`I understand this release was withdrawn, and I accept the risk` : t`I understand Quiver blocked this release`}
          </label>
          {insisting.pin && (
            <p>
              <Trans>{app} then stays on this version until you unpin it.</Trans>
            </p>
          )}
          <div className="row">
            {/* Keeping what they have is the easy choice: it's first, and where a controller starts. */}
            <button className="primary" autoFocus onClick={close}>
              {keep ? t`Keep ${keep}` : t`Cancel`}
            </button>
            <button
              className="danger"
              disabled={!understood}
              onClick={() => {
                setInsisting(null);
                void installVersion(insisting.version, Boolean(insisting.pin), insisting.pickFile);
              }}
            >
              {insisting.pickFile ? <Trans>Choose file from {version}</Trans> : <Trans>Install {version} anyway</Trans>}
            </button>
          </div>
        </div>
      </Dialog>
    );
  }
  if (asking) {
    const close = () => (asking.version === started ? onClose?.() : setAsking(null));
    const { version, pin, pickFile } = asking;
    const host = providerName(source?.provider ?? "github", source?.host);
    const waits = version.checkEndsAt !== undefined;
    const hours = waits ? hoursFrom(version.checkEndsAt!) : 0;
    const release = version.release.version;
    // Why it asks, by how apps update (Settings, Updates). Newest right away: this app's update, which only its scan
    // holds back, as Update asks of it (App.tsx). Waiting 48 hours: one still in its wait, which is the player's choice.
    const rightAway = settings.appUpdates === "newest";
    const early = earlyHereFor(catalog[entry.id] ?? entry, install)?.version;
    const scanned = version.known && rightAway && Boolean(early && bare(early) === bare(release));
    const chose = version.known && !rightAway && waits;
    const title = scanned
      ? t`Install ${release} with a virus scan warning?`
      : chose
        ? t`Install ${release} before its 48 hours are up?`
        : t`Install ${release} before Quiver offers it?`;
    return (
      <Dialog label={scanned || chose ? title : t`Install a release before Quiver offers it`} onClose={close}>
        <div className="detail-body unverified-prompt">
          <h2>
            <ShieldAlert size={18} /> {title}
          </h2>
          <p>
            {version.known
              ? scanned
                ? t`Apps are set to update to the newest release right away, and ${release} is the newest. Quiver Launcher is asking in this case because of its virus scan.`
                : chose
                  ? t`You've chosen to wait 48 hours for updates, so Quiver Launcher won't install ${release} yet unless you choose to.`
                  : t`Quiver Launcher isn't offering this release as an update yet.`
              : t`Quiver hasn't checked this release's files. It downloads straight from ${host}, as the developer published it.`}
          </p>
          {version.reasons.length > 0 && (
            <ul className="unverified-reasons">
              {version.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
          {version.scan && (
            <p className="scan-line">
              VirusTotal: {scanText(version.scan)}{" "}
              {version.scan.url && (
                <a href={version.scan.url} target="_blank" rel="noreferrer">
                  <Trans>See the report</Trans>
                </a>
              )}
            </p>
          )}
          {waits && (
            <p className="wait-line">
              <ShieldCheck size={14} aria-hidden="true" />{" "}
              {plural(hours, {
                one: "If you wait, its 48 hours are up in about # hour, and it's offered as an update then.",
                other: "If you wait, its 48 hours are up in about # hours, and it's offered as an update then.",
              })}
            </p>
          )}
          {pin && (
            <p>
              <Trans>{app} then stays on this version until you unpin it.</Trans>
            </p>
          )}
          <div className="row">
            {/* Waiting is the easy choice: it's first, and where a controller starts. */}
            <button className="primary" autoFocus onClick={close}>
              {waits ? t({ message: "Wait", comment: "Button: waits for the release to be verified instead of installing it now" }) : t`Cancel`}
            </button>
            <button
              onClick={() => {
                setAsking(null);
                void installVersion(version, pin, pickFile);
              }}
            >
              <Trans>Install anyway</Trans>
            </button>
          </div>
        </div>
      </Dialog>
    );
  }
  // Get's own choices: the build, then what Get installs of it (its newest verified release), over the other versions.
  const newest = entry.verified && !pulledVerified(catalog[entry.id] ?? entry) ? entry.verified.version : undefined;
  // The newest verified one this computer can install, as Get would take: the site's newest may only have another system's build.
  const listed = Array.isArray(versions) ? versions : [];
  const checked = listed.filter((v) => custom || v.state === "verified").map((v) => v.release);
  const stable = custom && checked.some((r) => !r.prerelease) ? checked.filter((r) => !r.prerelease) : checked;
  const fitting = newest ? releaseFor(stable, config.os, config.arch, { filter: custom ? undefined : (r) => (r.installationOverride ?? entry.launcher).releaseAssetFilter, platform, files: library.find((i) => i.id === entry.id)?.overrides?.releaseFiles }) : undefined;
  const newestRelease = fitting ?? listed.find((v) => newest && bare(v.release.version) === bare(newest))?.release;
  const buildName = (os: Os) => (os === "windows" ? t`Windows (Wine)` : (OS_NAMES[os] ?? os));
  const build = platform && buildName(platform);
  const missing = build && t`No ${build} build`;
  const version = versionLabel(newestRelease?.version);
  const head = getting && (
    <div className="get-choices">
      <PanelFormHead title={t`Install ${app}`} onClose={onClose!} />
      {builds.length > 0 && (
        <div className="segmented" role="group" aria-label={t({ message: "Build", comment: "Which platform's build of an app to install, as Linux or Windows through Wine" })}>
          {builds.map((os) => (
            <button key={os} type="button" aria-pressed={os === platform} onClick={() => setPlatform(os)}>
              {(() => {
                const Icon = OS_ICONS[os];
                return Icon && <Icon size={14} aria-hidden="true" />;
              })()}
              {buildName(os)}
            </button>
          ))}
        </div>
      )}
      {newestRelease && lacks(newestRelease) ? (
        <p className="muted">{missing}</p>
      ) : (
        <button
          className="primary"
          autoFocus
          onClick={async () => {
            const result = await get(entry, undefined, platform ? { platform } : undefined);
            if (result !== "cancelled") onClose?.();
          }}
        >
          <Download size={15} aria-hidden="true" /> {newestRelease ? t`Install ${version}` : t({ message: "Install", comment: "Button that installs an app" })}
        </button>
      )}
    </div>
  );
  // As a dialog: the list, or how it's loading, in one.
  const shown = (body: ReactNode) =>
    onClose ? (
      <Dialog label={getting ? t`Install ${app}` : t`Versions`} className="versions-window" onClose={onClose} over={over}>
        <div className="detail-body versions-dialog">
          {head}
          {body}
        </div>
      </Dialog>
    ) : (
      body
    );
  if (versions === null)
    return onClose ? null : (
      <button className="panel-action opens" onClick={load}>
        <History size={16} aria-hidden="true" /> <Trans>Change version</Trans>
      </button>
    );
  if (typeof versions === "string")
    return shown(versions === "loading" ? <span className="spinner" /> : <p className="job-error">{versions}</p>);
  return shown(
    <section className="panel-form versions" aria-label={t`Versions`}>
      {getting ? (
        <h3 className="versions-heading">
          <Trans comment="Over the list of an app's versions, under Get's own button for its newest">Other versions</Trans>
        </h3>
      ) : (
        <PanelFormHead title={onClose ? t`${app} versions` : t`Versions`} onClose={onClose ?? (() => setVersions(null))} />
      )}
      {versions.length === 0 && (
        <p className="muted">
          <Trans>No releases found.</Trans>
        </p>
      )}
      <ul>
        {versions.map((version) => {
          const { release, state, reasons } = version;
          const hasOtherFiles = Boolean(release.otherAssets?.some((a) => !AUXILIARY.test(a.filename)));
          const hasAnyFiles = release.assets.length > 0 || hasOtherFiles;
          // A site from before blocked installs lists no files for one; a release with nothing to install has none either.
          const unavailable = !custom && state !== "verified" && !hasAnyFiles;
          const why =
            custom || state !== "blocked" ? "" : [...(version.withdrawn ? [t({ message: "Withdrawn:", comment: "Before why a release was withdrawn" })] : []), ...reasons, ...(unavailable ? [t`Quiver won't install it.`] : [])].join(" ");
          // "No files" for one with nothing to install, though not for one Quiver hasn't seen, whose files the host lists.
          const badge = version.known ? badgeState({ state, assets: hasAnyFiles ? (release.assets.length ? release.assets : (release.otherAssets ?? [])) : [] }) : state;
          // Files for other systems only: still the player's to install, as the site can mark a file wrongly, but it says so.
          const elsewhere = otherSystems(release.assets, config.os, config.arch);
          const systems = platformList(elsewhere);
          const canPickFiles = hasAnyFiles;
          const isInstalled = Boolean(install && bare(install.version) === bare(release.version));
          const installedName = isInstalled ? installedAssetName(install, release) : undefined;
          const releaseFilter = (release.installationOverride ?? entry.launcher).releaseAssetFilter;
          const mine = library.find((i) => i.id === entry.id)?.overrides?.releaseFiles;
          const kind = install?.installer === "msi" ? "msi" : install ? "files" : undefined;
          const recommended = !isInstalled
            ? formatChoices(wantedFiles(release.assets, mine), config.os, config.arch, releaseFilter, kind, platform, install ? "automatic" : installPreference(settings))
            : [];
          const recFile = recommended.length === 1 ? recommended[0].filename : undefined;
          const installTitle = recFile
            ? t`Install recommended download (${recFile})`
            : t`Install recommended download for this computer`;
          // One row each: the badge as its icon (its word for screen readers and on hover), the version with when under it, its buttons, and why.
          return (
            <li key={release.id + release.version} className={`version ${custom ? "verified" : state}`}>
              {!custom && <ReleaseBadge state={badge} title={reasons.join(" ") || undefined} />}
              <strong>{release.version}</strong>
              {(release.releasedAt || release.prerelease || elsewhere.length > 0 || installedName) && (
                <span className="version-date muted">
                  {release.releasedAt ? <span>{fullDate(release.releasedAt)}</span> : null}
                  {release.prerelease && <PrereleaseTag />}
                  {elsewhere.length > 0 && (
                    <span className="other-system-tag">
                      <Trans comment="A release with files for these systems and none for this computer, as 'Linux only'">{systems} only</Trans>
                    </span>
                  )}
                  {installedName && (
                    <span className="version-installed-file" title={installedName}>
                      <Trans comment="Label before the filename of the currently installed download on a version row">Installed file:</Trans> <code>{installedName}</code>
                    </span>
                  )}
                </span>
              )}
              {isInstalled ? (
                <span className="version-actions">
                  {canPickFiles && (
                    <button type="button" className={state === "blocked" && !custom ? "quiet blocked version-files" : "quiet version-files"} title={t`Switch to a different file from ${release.version}`} onClick={() => pick(version, false, true)}>
                      <Trans comment="Button on a version row that opens the file picker for that release">Choose file…</Trans>
                    </button>
                  )}
                  <span className="installed version-primary">
                    <Trans context="release" comment="This version is the one on this computer">Installed</Trans>
                  </span>
                  <PinButton pressed={pinned} onClick={() => setUpdates(entry.id, pinned ? undefined : "pinned")} />
                </span>
              ) : unavailable ? null : lacks(release) ? (
                <span className="version-actions muted">
                  {canPickFiles && (
                    <button type="button" className={state === "blocked" && !custom ? "quiet blocked version-files" : "quiet version-files"} title={t`Choose a specific file from ${release.version} to install`} onClick={() => pick(version, false, true)}>
                      <Trans comment="Button on a version row that opens the file picker for that release">Choose file…</Trans>
                    </button>
                  )}
                  {missing}
                </span>
              ) : (
                <span className="version-actions">
                  {/* Install first, saying the file it installs (its name cut short, quieter); beside it, joined, a chevron
                      choosing another file instead. */}
                  <span className="version-install-split">
                    <button className={state === "verified" || custom ? "version-primary" : `version-primary quiet ${state}`} title={installTitle} onClick={() => pick(version)}>
                      <Trans comment="Button that installs this version">Install</Trans>
                      {recFile && <span className="version-install-file" title={recFile}>{shortFileName(recFile, release.version)}</span>}
                    </button>
                    {canPickFiles && (
                      <button type="button" className={`version-install-more${state === "verified" || custom ? "" : ` quiet ${state}`}`} aria-label={t`Choose a specific file from ${release.version} to install`} data-tip={t`Choose a specific file from ${release.version} to install`} onClick={() => pick(version, false, true)}>
                        <ChevronDown size={15} aria-hidden="true" />
                      </button>
                    )}
                  </span>
                  <PinButton pressed={false} onClick={() => pick(version, true)} />
                </span>
              )}
              {why && <span className="version-why">{why}</span>}
            </li>
          );
        })}
      </ul>
    </section>,
  );
}

/**
 * Set inside a floating panel that stays open under the dialogs opened from it (a game's ports, from its card): their
 * versions show over it, and closing them goes back to it.
 */
export const OverMenu = createContext(false);

/**
 * A file's name kept short for a button: its start up to its version number where it has it (else its first few
 * letters), "…", then its end, the kind of file (".zip", ".tar.gz"). Short enough already, whole.
 */
export function shortFileName(name: string, version: string): string {
  if (name.length <= 26) return name;
  const kind = name.match(/(\.tar\.(?:gz|xz|bz2|zst)|\.[A-Za-z0-9]{1,6})$/)?.[0] ?? "";
  const base = name.slice(0, name.length - kind.length);
  const v = bare(version);
  const at = v ? base.indexOf(v) : -1;
  const head = at >= 0 && at + v.length <= 30 ? base.slice(0, at + v.length) : base.slice(0, 14);
  return head.length >= base.length ? name : `${head}…${kind}`;
}

/**
 * The app's versions in a dialog of their own, from a library card's Install button or its menu's Change version;
 * from the Releases tab, the one release the player chose (`start`). Inside OverMenu, over the panel it came from.
 */
export function VersionsDialog({ entry, onClose, start, getting }: { entry: Entry; onClose: () => void; start?: { version: string; asset?: string; pickFile?: boolean }; getting?: boolean }) {
  const { source } = useAppDetail(entry);
  const over = useContext(OverMenu);
  // Over the page, not in the card, which a lifted (transformed) card would hold it inside.
  return createPortal(<Versions entry={entry} source={source} onClose={onClose} start={start} getting={getting} over={over} />, document.body);
}

/**
 * The consoles a library app is for, as the library groups and filters it:
 * the catalog's (or its game's, for an app the player added), unless the
 * player picked their own. The catalog's consoles by maker, to pick from.
 */
export function useConsolePicks(id: string) {
  const { library, catalog, consoles, setConsoles } = useLauncher();
  const own = library.find((i) => i.id === id)?.overrides?.consoles;
  const chosen = own ?? catalog[id]?.consoles ?? [];
  const brands = [...new Set(consoles.map((c) => c.brand))].map((brand) => ({
    brand,
    label: brand === "OtherPlatforms" ? t`Other platforms` : brand,
    consoles: consoles.filter((c) => c.brand === brand),
  }));
  return {
    chosen,
    brands,
    /** Picked by the player rather than the catalog's. */
    own: Boolean(own),
    toggle: (console: string) => setConsoles(id, chosen.includes(console) ? chosen.filter((c) => c !== console) : [...chosen, console]),
    reset: () => setConsoles(id, undefined),
  };
}

/** The consoles the app is for, to add to or take away from; the library's sections and filters go by them. */
export function Consoles({ id }: { id: string }) {
  const { consoleNames } = useLauncher();
  const { chosen, brands, own, toggle, reset } = useConsolePicks(id);
  return (
    <section className="tags" aria-label={t`Consoles`}>
      <div className="tag-field">
        <div className="consoles-head">
          <span className="field-label">
            <GroupConsoles size={16} aria-hidden="true" /> <Trans>Consoles</Trans>
          </span>
          {/* Beside its title: picking one adds it, the choice going back to the prompt. */}
          <select className="add-console" aria-label={t`Add a console`} value="" onChange={(e) => e.target.value && toggle(e.target.value)}>
            <option value="">{t`Add a console…`}</option>
            {brands.map(({ brand, label, consoles }) => (
              <optgroup key={brand} label={label}>
                {consoles
                  .filter((c) => !chosen.includes(c.id))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {consoleNames[c.id] ?? c.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="chips">
          {chosen.map((c) => {
            const name = consoleNames[c] ?? c.toUpperCase();
            return (
              <button type="button" key={c} className="chip on" aria-label={t`Remove console ${name}`} onClick={() => toggle(c)}>
                {name} ×
              </button>
            );
          })}
        </div>
        {own && (
          <button type="button" className="link-button" onClick={reset}>
            <Trans>Use the catalog&apos;s consoles</Trans>
          </button>
        )}
      </div>
    </section>
  );
}

/** An app's tags with a typed one added: within what a tag and an app may have, and not one it has already. */
export const withTag = (tags: string[], input: string) => {
  const tag = input.trim().slice(0, 50);
  return tag && !tags.some((t) => t.toLowerCase() === tag.toLowerCase()) && tags.length < 20 ? [...tags, tag] : tags;
};

/** The player's playlists the app is on (or a new one), and their own tags on it. */
/** Its playlists and tags; `part` "catalog" only the catalog's tags, "mine" all but those. */
export function Tags({ id, part }: { id: string; part?: "catalog" | "mine" }) {
  const { library, collections, setTags, catalog, settings, setSettings, consoleNames } = useLauncher();
  const tags = library.find((i) => i.id === id)?.overrides?.tags ?? [];
  const theirs = hideableTags(catalog[id], settings.hiddenTags, consoleNames);
  const [input, setInput] = useState("");
  // Under the card: the catalog's first few tags, the rest behind Show more.
  const [allTheirs, setAllTheirs] = useState(false);
  const FEW = 6;
  const cut = part === "catalog" && !allTheirs && theirs.length > FEW;
  const has = (tag: string) => tags.some((t) => t.toLowerCase() === tag.toLowerCase());
  const toggle = (tag: string) => setTags(id, has(tag) ? tags.filter((t) => t.toLowerCase() !== tag.toLowerCase()) : [...tags, tag]);
  return (
    <section className="tags" data-part={part} aria-label={t`Playlists and tags`}>
      {part !== "catalog" && (
      <>
      <div className="tag-field">
        {/* Beside its title: the box to make a new one. */}
        <div className="consoles-head">
          <span className="field-label">
            <GroupPlaylists size={16} aria-hidden="true" /> <Trans>Playlists</Trans>
          </span>
          <PlaylistChoices id={id} playlists={[]} part="new" />
        </div>
        <div className="chips">
          {/* On none: said, in grey. */}
          {!collections.some((c) => !c.follows && c.apps?.includes(id)) && <span className="tags-none">{t`Isn't in any playlist`}</span>}
          <PlaylistChoices id={id} playlists={collections.filter((c) => !c.follows)} part="list" />
        </div>
      </div>
      <form
        className="tag-field"
        onSubmit={(e) => {
          e.preventDefault();
          const next = withTag(tags, input);
          if (next !== tags) setTags(id, next);
          setInput("");
        }}
      >
        {/* Beside its title: the box to add one. */}
        <div className="consoles-head">
          <span className="field-label">
            <GroupTag size={16} aria-hidden="true" /> <Trans>Your tags</Trans>
          </span>
          <input className="add-tag" aria-label={t`Add a tag`} placeholder={t`Add a tag…`} value={input} onChange={(e) => setInput(e.target.value)} />
        </div>
        <div className="chips">
          {tags.length === 0 && <span className="tags-none">{t`Isn't assigned any of your tags`}</span>}
          {tags.map((tag) => (
            <button type="button" key={tag} className="chip on" aria-label={t`Remove tag ${tag}`} onClick={() => toggle(tag)}>
              {tag} ×
            </button>
          ))}
        </div>
      </form>
      </>
      )}
      {part !== "mine" && theirs.length > 0 && (
        <div className="tag-field">
          <span className="field-label">
            <GroupCatalogTags size={16} aria-hidden="true" /> <Trans comment="Label on an app's page, over the tags the catalog gave it">From the catalog</Trans>
          </span>
          <div className="chips" data-cut={cut || undefined}>
            {(cut ? theirs.slice(0, FEW) : theirs).map((tag) => {
              const off = hiddenOnApp(settings.hiddenTags, id, tag);
              const name = tagLabel(tag);
              return (
                <button
                  type="button"
                  key={tag}
                  className={off ? "chip" : "chip on"}
                  aria-pressed={!off}
                  aria-label={off ? t`Show the catalog's tag ${name} on this app` : t`Hide the catalog's tag ${name} on this app`}
                  onClick={() => setSettings((s) => ({ ...s, hiddenTags: hideOnApp(s.hiddenTags, id, tag, !off) }))}
                >
                  {name}
                  {!off && " ×"}
                </button>
              );
            })}
          </div>
          {part === "catalog" && theirs.length > FEW && (
            <button type="button" className="tags-more" onClick={() => setAllTheirs(!allTheirs)}>
              {allTheirs ? t`Show less` : t`Show ${theirs.length - FEW} more`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
