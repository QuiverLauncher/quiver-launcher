/**
 * Moving an installed app from a listing that left the catalog to the one that replaced it, when the player says so on
 * its page. The game's folder and its saves stay exactly where they are: what moves is Quiver's record of them, from
 * the old app's id to the new one's, with the player's settings, play time, artwork, tags and playlists, and a copy of
 * the save backups (saves_move.rs).
 *
 * `moveListing` does it a step at a time, so that it can stop at any of them: until the installs are written, the old
 * app is there to play as it was, and after it the new one is. The record written then also says which listings it came
 * from (`Install.movedFrom`), in the same file, so shortcuts made for the old one never lose the game. What's left after
 * that is done when the launcher next starts, if it closed in between (`unsettled`).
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

/** The app an id is now: itself while it's installed, else the one its listing was replaced by, and so on. */
export function listedNow(id: string, moved: Record<string, string> | undefined, installs: Record<string, unknown>): string {
  let now = id;
  for (const seen = new Set<string>(); !Object.hasOwn(installs, now) && moved && Object.hasOwn(moved, now) && !seen.has(now); now = moved[now]) seen.add(now);
  return now;
}

/**
 * The install as the new listing's, in the folder it's in. Its version is the old listing's, so it's one Quiver doesn't
 * know (`versionKnown`): every release of the new one is its update, which the player takes, and a pin to a version the
 * new one may not have is an offer instead. Its programs stay the ones it starts with until then.
 */
export function movedInstall(was: Install, id: string, old: Pick<Entry, "launcher"> | undefined, os: string): Install {
  const { version: _, releasedAt: __, releaseId: ___, checksum: ____, skip: _____, declined: ______, linuxNow: _______, differs: ________, keptSetup: _________, ...kept } = was;
  return {
    ...kept,
    version: "0.0.0",
    executables: startPatterns(was, old, os),
    ...(was.updates === "pinned" ? { updates: "ask" as const } : {}),
    movedFrom: { ids: [...(was.movedFrom?.ids ?? []), id], asIs: true },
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

/** Moves the settings don't know of yet: the launcher closed right after the installs were written. */
export const unsettled = (installs: Record<string, Install>, settings: Pick<Settings, "movedApps">): { id: string; to: string }[] =>
  Object.entries(installs).flatMap(([to, install]) =>
    (install.movedFrom?.ids ?? []).filter((id) => !installs[id] && settings.movedApps?.[id] !== to).map((id) => ({ id, to })),
  );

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
 * The saves here are backed up first; rejects with what to say when they can't be, or the app is running. "stopped":
 * they closed the question. "cloud" and "folder": that one couldn't be checked, or its copy not put in place.
 */
export async function inLineBefore(of: SavesOf, entry: Of, { api, folder, ...via }: Elsewhere): Promise<"ok" | "stopped" | "cloud" | "folder"> {
  await via.native.savesBackup(of, "update");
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
    const met = await beforePlay(of, entry, { ...via, api: old });
    if (!met.go) return "stopped";
    if (met.unreached !== undefined || met.problem !== undefined) return "cloud";
  }
  if (folder) {
    const met = await folderBeforePlay(of, entry, folder, via).catch(() => ({ go: true, problem: "" }));
    if (!met.go) return "stopped";
    if (met.problem !== undefined) return "folder";
  }
  return "ok";
}

/**
 * After a move: what the new listing has of the player's in the account and the sync folder, from another computer that
 * moved first, meets the saves here with the same question. Resolves to what's left for the account: the saves here to
 * "send", as it has none, nothing ("met"), or "later", when it couldn't be asked or takes none now.
 */
export async function inLineAfter(of: SavesOf, entry: Of, { api, folder, ...via }: Elsewhere): Promise<"send" | "met" | "later"> {
  const cloud = async () => {
    const state = api && (await via.native.savesCloud(of).catch(() => null));
    if (!api || !state || state.off) return "met";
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

/** Sends the newest backup to the new listing's cloud saves. False when it isn't there yet: it's sent later, as any other. */
export const sentAfter = async (of: SavesOf, id: string, via: { api: CloudApi; native: typeof native }): Promise<boolean> =>
  ["sent", null].includes(await sendCurrent(of, id, { ...via, manual: true }).catch(() => "later" as const));

/**
 * Whether a moved app's saves here were never compared with the copies kept elsewhere under its new listing, which may
 * be another computer's. Sending these would make them the newest unasked: Play asks first.
 */
export const unmet = async (install: Pick<Install, "movedFrom">, synced: string | null | undefined, copies: () => Promise<unknown[] | undefined>): Promise<boolean> =>
  Boolean(install.movedFrom) && !synced && Boolean((await copies())?.length);

type State = { installs: Record<string, Install>; library: LibraryItem[] };
export type MoveVia = {
  os: string;
  /** What's kept now, as it stands at each step. */
  now: () => State;
  app: (slug: string) => Promise<Detail>;
  /** Whether this device can run the new app. */
  runs: (entry: Entry) => boolean;
  /** Backs the saves up and copies every backup to the new app's; the old one's stay. */
  saves: (entry: Entry, was: Install) => Promise<unknown>;
  /** The library with the new app in it, the old one still there. */
  joined: (library: LibraryItem[], entry: Entry) => LibraryItem[];
  record: (was: Install) => Install;
  write: {
    (name: "library", value: LibraryItem[]): Promise<unknown>;
    (name: "installs", value: Record<string, Install>): Promise<unknown>;
  };
  /** The move is on the disk: the launcher goes on with it. */
  moved: (detail: Detail) => void;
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
 * Moves `id`'s install to the listing that replaced it, neither being played, installed or moved meanwhile. Rejects with what to say when it can't: the old app is then as
 * it was, and it can be tried again.
 */
export async function moveListing(id: string, to: Replacement, via: MoveVia): Promise<Entry> {
  const check = () => {
    const was = via.now().installs[id];
    if (!was) throw new Problem(msg`This app isn't installed any more.`);
    const name = to.name;
    if (via.now().installs[to.id]) throw new Problem(msg`${name} is installed too, so nothing was moved.`);
    return was;
  };
  check();
  const detail = await replacementOf(to, via);
  const was = check();
  await via.saves(detail.entry, was);
  // The new app is in the library first: an install with no app there would be out of sight.
  const before = via.now().library;
  try {
    await via.write("library", via.joined(before, detail.entry));
    await via.write("installs", withMoved(via.now().installs, id, to.id, via.record));
  } catch (e) {
    await via.write("library", via.now().library).catch(() => {});
    throw new Problem(msg`Quiver couldn't save the move, so nothing was changed. Check the disk has space and try again.`, { cause: e });
  }
  via.moved(detail);
  return detail.entry;
}
