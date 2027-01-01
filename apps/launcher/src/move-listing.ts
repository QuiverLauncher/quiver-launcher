/**
 * Moving an installed app from a listing that left the catalog to the one that replaced it, when the player says so on
 * its page. The game's folder and its saves stay exactly where they are: what moves is Quiver's record of them, from
 * the old app's id to the new one's, with the player's settings, play time, artwork, tags and playlists, and a copy of
 * the save backups (saves_move.rs).
 *
 * `moveListing` does it, and the move counts once installs.json says so: until then the old app is there to play as it
 * was, with its backups, and what was made ready for the new one is taken away again. In that same file the new record
 * says what's left to do (`Install.unfinishedMove`): its place in the library, playlists and settings, and its backups.
 * `finishMove` does that, as often as it takes, and the record goes once all of it is on the disk. Until then it also
 * leads shortcuts made for the old app to the new one; after it, the settings do (`Settings.movedApps`).
 */
import { msg } from "@lingui/core/macro";
import { ApiError, type Detail, type Entry, type RemovedApp } from "@quiverlauncher/api";
import { beforePlay, sendCurrent, within, type CloudApi, type Conflict } from "./cloud-saves";
import type { native, SavesOf } from "./native";
import { startPatterns } from "./start-programs";
import type { Install, LibraryItem, Settings } from "./store";
import type { Collection } from "./sync";
import { folderBeforePlay } from "./sync-folder";
import { Problem } from "./telemetry";

export type Replacement = NonNullable<RemovedApp["replacement"]>;

/** A move that counts, with something left to do. */
export type Unfinished = { from: string; to: string; slug: string };
type Installs = Record<string, Pick<Install, "unfinishedMove">>;
export const unfinished = (installs: Installs): Unfinished[] => Object.entries(installs).flatMap(([to, install]) => (install.unfinishedMove ? [{ ...install.unfinishedMove, to }] : []));

/** The app an id is now: itself while it's installed, else the one its listing was replaced by, and so on. */
export function listedNow(id: string, settled: Record<string, string> | undefined, installs: Installs): string {
  const moved: Record<string, string> = { ...settled, ...Object.fromEntries(unfinished(installs).map((m) => [m.from, m.to])) };
  let now = id;
  for (const seen = new Set<string>(); !Object.hasOwn(installs, now) && Object.hasOwn(moved, now) && !seen.has(now); now = moved[now]) seen.add(now);
  return now;
}

/**
 * The install as the new listing's, in the folder it's in. Its version is the old listing's, so it's one Quiver doesn't
 * know (`versionKnown`): every release of the new one is its update, which the player takes, and a pin to a version the
 * new one may not have is an offer instead. Its programs stay the ones it starts with until then.
 */
export function movedInstall(was: Install, id: string, old: Pick<Entry, "launcher"> | undefined, os: string, slug: string): Install {
  const { version: _, releasedAt: __, releaseId: ___, checksum: ____, skip: _____, declined: ______, linuxNow: _______, differs: ________, keptSetup: _________, ...kept } = was;
  return {
    ...kept,
    version: "0.0.0",
    executables: startPatterns(was, old, os),
    ...(was.updates === "pinned" ? { updates: "ask" as const } : {}),
    movedFrom: { asIs: true },
    unfinishedMove: { from: id, slug },
  };
}

/** The installs with `id`'s recorded under `to`. As they are when there's none, or `to` has one. */
export function withMoved(installs: Record<string, Install>, id: string, to: string, record: (was: Install) => Install): Record<string, Install> {
  const { [id]: was, ...rest } = installs;
  return !was || rest[to] ? installs : { ...rest, [to]: record(was) };
}

/** Only what's set: the account's copy of an app has each of its fields, empty or not. */
const chosen = (overrides: LibraryItem["overrides"]) => Object.fromEntries(Object.entries(overrides ?? {}).filter(([, v]) => v !== undefined)) as NonNullable<LibraryItem["overrides"]>;

/** The library's item for `entry`, with what the player chose for it and for `old`, which it takes the place of. Its own choices win. */
export function mergedItem(old: LibraryItem | undefined, existing: LibraryItem | undefined, entry: Pick<Entry, "id" | "slug">, account: string | undefined): LibraryItem {
  const [theirs, own] = [chosen(old?.overrides), chosen(existing?.overrides)];
  const both = (key: "tags" | "consoles") => [...new Set([...(own[key] ?? []), ...(theirs[key] ?? [])])];
  const [tags, consoles] = [both("tags"), both("consoles")];
  const pictures = theirs.pictures || own.pictures ? { pictures: { ...theirs.pictures, ...own.pictures } } : {};
  const overrides = { ...theirs, ...own, ...pictures, ...(tags.length ? { tags } : {}), ...(consoles.length ? { consoles } : {}) };
  // One the account has already is edited there: an add only fills what the account left empty.
  const synced = existing?.account && existing.account === account && !existing.pending?.added && !existing.removed;
  const edited = {
    ...(overrides.name !== own.name ? { name: true } : {}),
    ...(overrides.cover !== own.cover ? { cover: true } : {}),
    ...(tags.length !== (own.tags?.length ?? 0) ? { tags: true } : {}),
    ...(consoles.length !== (own.consoles?.length ?? 0) ? { consoles: true } : {}),
  };
  const pending = synced ? { ...existing.pending, ...edited } : { added: true };
  return {
    id: entry.id,
    slug: entry.slug,
    addedAt: Math.min(...[old, existing].flatMap((i) => (i ? [i.addedAt] : [])), Date.now()),
    ...(Object.keys(overrides).length ? { overrides } : {}),
    ...(account ? { account, ...(Object.keys(pending).length ? { pending } : {}) } : {}),
  };
}

/**
 * The library without the old listing. It stays in the account, whose other computers may still have it installed and
 * would lose it from their libraries; what's left of it here says it's gone from this one's, and is never sent.
 */
export const withoutReplaced = (library: LibraryItem[], id: string): LibraryItem[] =>
  library.some((i) => i.id === id && !(i.removed && !i.account))
    ? library.map((i) => (i.id === id ? { id, slug: i.slug, addedAt: i.addedAt, removed: true as const } : i))
    : library;

/** The library after a move: the new app in it as the player had the old one, which stays only when it was installed again (`again`). */
export function movedLibrary(library: LibraryItem[], { from, to, slug }: Unfinished, account: string | undefined, again = false): LibraryItem[] {
  const [old, own] = [from, to].map((id) => library.find((i) => i.id === id));
  const here = own && !own.removed;
  // Done before.
  if (here && (again || !old || (old.removed && !old.account))) return library;
  const joined = [...library.filter((i) => i.id !== to), mergedItem(old, own, { id: to, slug }, account ?? own?.account ?? old?.account)];
  return again ? joined : withoutReplaced(joined, from);
}

/** The playlists with `to` where `id` was. One that follows someone's is theirs. */
export function inPlaylists(all: Collection[], id: string, to: string, account: string | undefined, followed = false): Collection[] {
  return all.some((c) => c.apps?.includes(id) || c.icon === id)
    ? all.map((c) => {
        if (c.removed || (c.follows && !followed) || !(c.apps?.includes(id) || c.icon === id)) return c;
        const synced = c.account ?? account;
        return { ...c, apps: c.apps && swapped(c.apps, id, to), ...(c.icon === id ? { icon: to } : {}), account: synced, pending: synced ? true : undefined };
      })
    : all;
}

const swapped = (ids: string[], id: string, to: string) => [...new Set(ids.map((i) => (i === id ? to : i)))];

/** The settings with everything kept by app under the new one's id, and where the old one went. */
export function movedSettings(settings: Settings, id: string, to: Pick<Entry, "id" | "slug">): Settings {
  const next: Settings = { ...settings };
  for (const key of ["hidden", "shareSetupHidden", "linuxBuildHidden", "setupPillsHidden", "easySetupOff", "pioneerApps", "pioneerOffApps"] as const)
    if (settings[key]?.includes(id)) next[key] = swapped(settings[key], id, to.id);
  // Kept as "app id/file id".
  if (settings.pillsDismissed?.some((k) => k.startsWith(`${id}/`)))
    next.pillsDismissed = [...new Set(settings.pillsDismissed.map((k) => (k.startsWith(`${id}/`) ? `${to.id}${k.slice(id.length)}` : k)))];
  if (settings.gamePorts) next.gamePorts = Object.fromEntries(Object.entries(settings.gamePorts).map(([game, port]) => [game, port === id ? to.id : port]));
  // Lists kept under each app's id.
  const rekeyed = (lists: Record<string, string[]> | undefined) => {
    const { [id]: list, ...rest } = lists ?? {};
    return list && { ...rest, [to.id]: [...new Set([...(rest[to.id] ?? []), ...list])] };
  };
  for (const key of ["packGames", "hiddenPackGames"] as const) next[key] = rekeyed(settings[key]) ?? settings[key];
  const tags = rekeyed(settings.hiddenTags?.apps);
  if (tags) next.hiddenTags = { ...settings.hiddenTags, apps: tags };
  const kept = settings.cache?.apps;
  if (kept?.some((a) => a.id === id)) next.cache = { ...settings.cache, apps: [...kept.filter((a) => a.id !== id && a.id !== to.id), { id: to.id, slug: to.slug }] };
  if (settings.tv?.pinned?.includes(id)) next.tv = { ...settings.tv, pinned: swapped(settings.tv.pinned, id, to.id) };
  // Each that led to the old one leads straight to the new one.
  const { [to.id]: _, ...before } = settings.movedApps ?? {};
  next.movedApps = { ...Object.fromEntries(Object.entries(before).map(([from, at]) => [from, at === id ? to.id : at])), [id]: to.id };
  return next;
}

/**
 * The rest of a move that counts. Each part can be done again, and a part that fails keeps none of the others from
 * being done. Its record goes only when all of it is on the disk; otherwise it's tried again at the next start.
 */
export async function finishMove(via: {
  /** Puts the library, playlists and settings as they are after the move; `written` once they're on the disk. */
  rest: () => void;
  written: () => Promise<unknown>;
  /** The copied backups become the new app's, and the old one's folder is set aside. */
  saves: () => Promise<unknown>;
  /** Takes the record of it away. */
  done: () => void;
  failed: (what: string, e: unknown) => void;
}): Promise<boolean> {
  via.rest();
  const tried = async (what: string, work: () => Promise<unknown>) => work().then(() => true, (e: unknown) => (via.failed(what, e), false));
  const [kept, saves] = [await tried("library, playlists or settings", via.written), await tried("save backups", via.saves)];
  if (!kept || !saves) return false;
  via.done();
  return tried("record", via.written);
}

/** Somewhere the player's saves are also kept, that couldn't be checked for newer ones. */
export type Unchecked = "cloud" | "folder";

type Elsewhere = {
  /** The account's cloud saves, when they're on for this player. */
  api: CloudApi | null;
  /** The player's sync folder. */
  folder: string | undefined;
  native: typeof native;
  ask: (conflict: Conflict) => Promise<"cloud" | "here" | null>;
  changed: (id: string) => void;
};
type Of = Pick<Entry, "id" | "projectName" | "launcher">;

/**
 * Before a move: the saves here are brought in line with the old listing's copies in the account and the sync folder,
 * as Play does it, so a newer one made on another computer comes along, and the player chooses when both changed.
 * "stopped": they closed the question. Otherwise each of the two that couldn't be checked, or whose copy couldn't be
 * put in place: one of them failing doesn't keep the other from being looked at. Play lets such a start go ahead; here
 * the player is asked first.
 */
export async function inLineBefore(of: SavesOf, entry: Of, { api, folder, ...via }: Elsewhere): Promise<"stopped" | Unchecked[]> {
  const unchecked: Unchecked[] = [];
  const failed = (met: { problem?: string; unreached?: string } | null) => !met || met.unreached !== undefined || met.problem !== undefined;
  if (api) {
    // The site takes no more copies of an app that left the catalog, which Play leaves at that. The ones it has can
    // still be read, and nothing is sent or removed there.
    const old: CloudApi = {
      ...api,
      async mine(id) {
        const mine = await api.mine(id);
        if (!mine) throw new Error("signed out");
        return { ...mine, on: true, allowed: true };
      },
      begin: async () => ({ status: "off" }),
    };
    const met = (await via.native.savesCloud(of).catch(() => null)) && (await beforePlay(of, entry, { ...via, api: old }));
    if (met && !met.go) return "stopped";
    if (failed(met)) unchecked.push("cloud");
  }
  if (folder) {
    const savesFolderState: typeof native.savesFolderState = async (...asked) => {
      const state = await via.native.savesFolderState(...asked);
      if (!state.there || !state.readable) throw new Error("the sync folder can't be read");
      return state;
    };
    const met = await folderBeforePlay(of, entry, folder, { ...via, native: { ...via.native, savesFolderState } });
    if (!met.go) return "stopped";
    if (failed(met)) unchecked.push("folder");
  }
  return unchecked;
}

/**
 * After a move: what the new listing has of the player's in the account and the sync folder, from another computer that
 * moved first, meets the saves here with the same question. Resolves to what's left for the account: the saves here to
 * "send", as it has none, nothing ("met"), or "later", when it couldn't be asked or takes none now.
 */
export async function inLineAfter(of: SavesOf, entry: Of, { api, folder, ...via }: Elsewhere): Promise<"send" | "met" | "later"> {
  const cloud = async () => {
    if (!api) return "met";
    const state = await via.native.savesCloud(of).catch(() => null);
    if (!state) return "later";
    if (state.off || state.waiting) return "met";
    const mine = await within(api.mine(entry.id), 6000).catch(() => null);
    if (!mine?.on || !mine.allowed) return state.hash ? "later" : "met";
    if (!mine.copies.length) return "send";
    const met = await beforePlay(of, entry, { ...via, api });
    return met.unreached !== undefined || met.problem !== undefined ? "later" : "met";
  };
  const left = await cloud();
  if (folder) await folderBeforePlay(of, entry, folder, via).catch(() => {});
  return left;
}

/**
 * Sends the newest backup to the new listing's cloud saves. True only when it got there, or there's nothing to send: no
 * saves, or the account has these. Anything else is sent later, as any other backup.
 */
export async function sentAfter(of: SavesOf, id: string, via: { api: CloudApi; native: typeof native }): Promise<boolean> {
  const how = await sendCurrent(of, id, { ...via, manual: true }).catch(() => "later" as const);
  if (how) return how === "sent";
  const state = await via.native.savesCloud(of).catch(() => null);
  return Boolean(state && (state.off || !state.hash || state.hash === state.synced));
}

/**
 * Whether a moved app's saves here were never compared with the copies kept elsewhere under its new listing, which may
 * be another computer's. Sending these would make them the newest unasked: Play asks first.
 */
export const unmet = async (install: Pick<Install, "movedFrom">, synced: string | null | undefined, copies: () => Promise<unknown[] | undefined>): Promise<boolean> =>
  Boolean(install.movedFrom) && !synced && Boolean((await copies())?.length);

export type MoveVia = {
  os: string;
  /** What's installed, as it stands at each step. */
  now: () => Record<string, Install>;
  app: (slug: string) => Promise<Detail>;
  /** Whether this device can run the new app. */
  runs: (entry: Entry) => boolean;
  /** Backs the saves up and makes copies of every backup for the new app, apart from both apps' own. Done again, it starts over. */
  copy: (entry: Entry, was: Install) => Promise<unknown>;
  /** Takes those copies away. */
  undo: () => Promise<unknown>;
  /** `inLineBefore`, where saves are kept at all. */
  inLine: (was: Install) => Promise<"stopped" | Unchecked[]>;
  /** What the player already knows couldn't be checked, and goes on without. */
  told: Unchecked[];
  record: (was: Install, entry: Entry) => Install;
  write: (installs: Record<string, Install>) => Promise<unknown>;
  /** The move counts: the launcher goes on with it. */
  moved: (entry: Entry) => void;
};

/** What's asked of the site before anything is touched: the very app that was named, still in the catalog. */
async function replacementOf(to: Replacement, via: Pick<MoveVia, "app" | "runs" | "os">): Promise<Detail> {
  const name = to.name;
  const detail = await via.app(to.slug).catch((e: unknown) => {
    if (e instanceof ApiError && e.status === 404) return null;
    throw new Problem(msg`Quiver couldn't reach the catalog, so nothing was moved. Check your connection and try again.`);
  });
  if (detail?.entry.id !== to.id) throw new Problem(msg`${name} isn't available right now, so nothing was moved. Try again later.`);
  if (!via.runs(detail.entry))
    throw new Problem(via.os === "android" ? msg`${name} has no version for this device, so nothing was moved.` : msg`${name} has no version for this computer, so nothing was moved.`);
  return detail;
}

/**
 * Moves `id`'s install to the listing that replaced it, neither being played, installed or moved meanwhile. Resolves to
 * the new app, or to why it stopped (`inLineBefore`); rejects with what to say when it can't. The old app is then as it
 * was, every backup it had is there, and it can be tried again.
 */
export async function moveListing(id: string, to: Replacement, via: MoveVia): Promise<Entry | "stopped" | Unchecked[]> {
  const check = () => {
    const was = via.now()[id];
    if (!was) throw new Problem(msg`This app isn't installed any more.`);
    const name = to.name;
    if (via.now()[to.id]) throw new Problem(msg`${name} is installed too, so nothing was moved.`);
    return was;
  };
  check();
  // Before anything here is touched: most of what stops a move is known by now.
  const { entry } = await replacementOf(to, via);
  const was = check();
  let counts = false;
  try {
    // First, so that the saves as they are now are backed up before any are put in their place, and again with those.
    await via.copy(entry, was);
    const met = await via.inLine(was);
    if (met === "stopped" || met.some((where) => !via.told.includes(where))) return met;
    await via.copy(entry, was);
    await via.write(withMoved(via.now(), id, to.id, (i) => via.record(i, entry))).catch((e: unknown) => {
      throw new Problem(msg`Quiver couldn't save the move, so nothing was changed. Check the disk has space and try again.`, { cause: e });
    });
    counts = true;
  } finally {
    if (!counts) await via.undo().catch(() => {});
  }
  via.moved(entry);
  return entry;
}
