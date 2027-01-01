import { ApiError, type Detail, type Entry } from "@quiverlauncher/api";
import { expect, it, vi } from "vitest";
import type { CloudApi, CloudCopy, CloudMine } from "./cloud-saves";
import { finishMove, inLineAfter, inLineBefore, inPlaylists, listedNow, mergedItem, movedInstall, movedLibrary, movedSettings, moveListing, sentAfter, unfinished, unmet, withMoved, withoutReplaced, type MoveVia, type Unfinished } from "./move-listing";
import type { native, SaveBackup, SavesCloud, SavesOf } from "./native";
import type { Install, LibraryItem, Settings } from "./store";
import { joinAccount, changesFrom, type Collection } from "./sync";

const entry = (id: string, more: Partial<Entry> = {}) => ({ id, slug: `${id}-slug`, projectName: id, supportedOS: ["windows"], launcher: { folderName: id, filesToAdd: [], preferredExecutables: { windows: [`${id}.exe`] } }, ...more }) as unknown as Entry;
const to = { id: "b", slug: "b-slug", name: "New Listing" };
const install: Install = {
  version: "1.4", releasedAt: 5, releaseId: "r", checksum: "sha256:1", folder: "Game", dir: "D:/Games/Game", executables: ["old.exe"], pick: "*win*", filename: "game-win.zip",
  playTime: 3600, lastPlayed: 9, installedAt: 1, launch: { command: "%command% -x" }, skip: "1.5", declined: "1.6", updates: "pinned", copies: { rom: { path: "x" } as never }, files: ["portable.txt"],
};
const item: LibraryItem = { id: "a", slug: "a-slug", addedAt: 3, account: "me", overrides: { name: "Mine", tags: ["fun"], pictures: { cover: "art/a.png" } } as LibraryItem["overrides"] };

const old = entry("a");
const all = [{ key: "1", name: "Mine", tags: [], consoles: [], apps: ["x", "a"] }] as unknown as Collection[];
type Disk = { installs: Record<string, Install>; library: LibraryItem[]; collections: Collection[]; settings: Settings; saves: Record<string, string[]>; stage?: string[] };
const full = () => new Error("disk full");

/**
 * A launcher with the old listing installed and ten backups of it: what's on its disk, and the move's way to it. Each
 * change to the disk is a step, and the `stop`th fails: that one alone, or with `crash` everything after it too.
 */
function world(more: Partial<MoveVia> & { installs?: Record<string, Install>; stop?: number; crash?: boolean } = {}) {
  const disk: Disk = {
    installs: more.installs ?? { a: install }, library: [item], collections: all, settings: {} as Settings,
    saves: { a: Array.from({ length: 10 }, (_, n) => `a${n}`), b: ["b0"] },
  };
  const before = structuredClone(disk);
  const steps: string[] = [];
  let [left, dead] = [more.stop ?? Infinity, false];
  const change = async (what: string, how: () => void) => {
    if (dead || left-- === 0) {
      dead = Boolean(more.crash);
      throw full();
    }
    steps.push(what);
    how();
  };
  // What the launcher has in memory, read from the disk as it starts.
  let live = disk;
  let sent: Partial<Record<string, { value: unknown; how: Promise<unknown> }>> = {};
  const start = () => {
    live = structuredClone(disk);
    sent = Object.fromEntries((["library", "collections", "settings", "installs"] as const).map((name) => [name, { value: live[name], how: Promise.resolve() }]));
  };
  const write = (name: "installs" | "library" | "collections" | "settings", value = live[name]) => change(name, () => void Object.assign(disk, structuredClone({ [name]: value })));
  const undo = vi.fn(() => change("undo", () => delete disk.stage));
  const finish = (move: Unfinished, again = false) => {
    const { from, to } = move;
    return finishMove({
      rest: () =>
        void Object.assign(live, {
          library: movedLibrary(live.library, move, "me", again),
          ...(again ? {} : { collections: inPlaylists(live.collections, from, to, "me"), settings: movedSettings(live.settings, from, { id: to, slug: move.slug }) }),
        }),
      // As `usePersist`: each file when it changed, once, and how that went.
      written: () =>
        Promise.all(
          (["library", "collections", "settings", "installs"] as const).map((name) => {
            if (sent[name]?.value !== live[name]) sent[name] = { value: live[name], how: write(name) };
            return sent[name]!.how;
          }),
        ),
      // As saves_move.rs, whose own steps its own tests stop at: no stage, nothing to do.
      saves: () =>
        change("saves", () => {
          if (!disk.stage) return;
          disk.saves[to] = [...new Set([...(disk.saves[to] ?? []), ...disk.stage])];
          if (!again) (disk.saves[`${from}.moved-1`] = disk.saves[from]), delete disk.saves[from];
          delete disk.stage;
        }),
      done: () => {
        const { unfinishedMove: _, ...rest } = live.installs[to];
        live.installs = { ...live.installs, [to]: rest as Install };
      },
      failed: () => {},
    });
  };
  const via = {
    os: "windows",
    now: () => live.installs,
    app: vi.fn(async () => ({ entry: entry("b") }) as unknown as Detail),
    runs: () => true,
    copy: vi.fn(() => change("copy", () => void (disk.stage = [...disk.saves.a]))),
    undo,
    inLine: vi.fn(async () => [] as Awaited<ReturnType<MoveVia["inLine"]>>),
    told: [],
    record: (was: Install, e: Entry) => movedInstall(was, "a", old, "windows", e.slug),
    write: (installs: Record<string, Install>) => write("installs", installs),
    moved: vi.fn((e: Entry) => void (live.installs = withMoved(live.installs, "a", e.id, (was) => movedInstall(was, "a", old, "windows", e.slug)))),
    ...more,
  } satisfies MoveVia;
  start();
  const move = async () => {
    const how = await moveListing("a", to, via);
    if (typeof how === "object" && "slug" in how) await finish({ from: "a", to: how.id, slug: how.slug });
    return how;
  };
  /** The launcher started again, with the disk working: what it does before anything else. */
  const restart = async () => {
    [left, dead] = [Infinity, false];
    start();
    const moves = unfinished(live.installs);
    if (!moves.length) delete disk.stage;
    for (const m of moves) await finish(m, Boolean(live.installs[m.from]));
  };
  return { disk, steps, via, before, move, restart };
}

it("moves the install, its folder and what the player chose, as a version Quiver doesn't know", async () => {
  const { disk, steps, via, move } = world();
  await move();
  // The copies twice, as the cloud's may have come in between, then the one file that makes it count, then the rest.
  expect(steps).toEqual(["copy", "copy", "installs", "library", "collections", "settings", "installs", "saves", "installs"]);
  expect(via.undo).not.toHaveBeenCalled();
  expect(disk.installs).toEqual({
    b: {
      version: "0.0.0", folder: "Game", dir: "D:/Games/Game", executables: ["a.exe"], pick: "*win*", filename: "game-win.zip", playTime: 3600, lastPlayed: 9, installedAt: 1,
      launch: { command: "%command% -x" }, updates: "ask", copies: { rom: { path: "x" } }, files: ["portable.txt"], movedFrom: { asIs: true },
    },
  });
  expect(disk.library.find((i) => i.id === "b")).toMatchObject({ slug: "b-slug", addedAt: 3, overrides: { name: "Mine", tags: ["fun"], pictures: { cover: "art/a.png" } }, pending: { added: true } });
  expect(disk.library.find((i) => i.id === "a")?.removed).toBe(true);
  expect(disk.collections[0].apps).toEqual(["x", "b"]);
  expect(disk.settings.movedApps).toEqual({ a: "b" });
});

it("whichever step fails or is the last before a crash, the game is there to play, and the rest is done later", async () => {
  for (const crash of [false, true])
    for (let stop = 0; ; stop++) {
      const at = `${crash ? "crash" : "failure"} at step ${stop}`;
      const w = world({ stop, crash });
      const failed = await w.move().then(() => false, () => true);
      const here = Object.keys(w.disk.installs);
      const counts = here[0] === "b";
      expect(here, at).toHaveLength(1);
      expect(failed, at).toBe(!counts);
      // Before it counts nothing but the copies was made; from then on the old shortcut leads to the new app.
      if (!counts) expect({ ...w.disk, stage: undefined }, at).toEqual({ ...w.before, stage: undefined });
      expect(listedNow("a", w.disk.settings.movedApps, w.disk.installs), at).toBe(here[0]);
      for (const _ of [1, 2]) {
        await w.restart();
        const { installs, library, collections, settings, saves, stage } = w.disk;
        expect(stage, at).toBeUndefined();
        if (!counts) expect(w.disk, at).toEqual(w.before);
        else {
          expect(unfinished(installs), at).toEqual([]);
          expect([library.filter((i) => !i.removed).map((i) => i.id), collections[0].apps, settings.movedApps], at).toEqual([["b"], ["x", "b"], { a: "b" }]);
          expect(saves, at).toEqual({ b: ["b0", ...w.before.saves.a], "a.moved-1": w.before.saves.a });
        }
      }
      if (!counts) await w.move();
      expect(Object.keys(w.disk.installs), at).toEqual(["b"]);
      if (stop > w.steps.length) break;
    }
});

it("stops for the player's word before anything counts, and takes the copies away again", async () => {
  for (const [met, told, moves] of [["stopped", [], false], [["cloud", "folder"], [], false], [["cloud", "folder"], ["cloud"], false], [["folder"], ["cloud", "folder"], true]] as const) {
    const w = world({ inLine: async () => (met === "stopped" ? met : [...met]), told: [...told] });
    const how = await w.move();
    expect(Object.keys(w.disk.installs)).toEqual([moves ? "b" : "a"]);
    if (!moves) expect([how, w.disk]).toEqual([met, w.before]);
  }
});

it("looks for the new listing before the saves are touched", async () => {
  const inLine = vi.fn(async () => []);
  const { steps, move } = world({ app: () => Promise.reject(new ApiError(503, "down")), inLine });
  await expect(move()).rejects.toThrow(/couldn't reach the catalog/);
  expect(steps).toEqual([]);
  expect(inLine).not.toHaveBeenCalled();
});

it("leads an old id to the one place it went last, when its app was installed again and moved elsewhere", async () => {
  const w = world();
  await w.move();
  const settings = movedSettings(w.disk.settings, "a", { id: "c", slug: "c-slug" });
  const installs = { ...w.disk.installs, c: w.disk.installs.b };
  expect(listedNow("a", settings.movedApps, installs)).toBe("c");
  // At every start from then on.
  expect(unfinished(installs)).toEqual([]);
});

it("leaves the old app in the library when it was installed again before the move was finished", async () => {
  const w = world({ stop: 3, crash: true });
  await w.move();
  w.disk.installs.a = install;
  await w.restart();
  expect(w.disk.library.filter((i) => !i.removed).map((i) => i.id)).toEqual(["a", "b"]);
  expect([w.disk.collections[0].apps, w.disk.saves.a]).toEqual([["x", "a"], w.before.saves.a]);
  expect(unfinished(w.disk.installs)).toEqual([]);
});

it("moves nothing to an app that isn't the one named, left the catalog, has nothing for this system, or is installed", async () => {
  const gone = vi.fn(() => Promise.reject(new ApiError(404, "gone")));
  const other = vi.fn(async () => ({ entry: entry("c") }) as unknown as Detail);
  const cases: [Parameters<typeof world>[0], RegExp][] = [
    [{ app: other }, /isn't available/],
    [{ app: gone }, /isn't available/],
    [{ runs: () => false }, /no version for this computer/],
    [{ runs: () => false, os: "android" }, /no version for this device/],
    [{ installs: { a: install, b: { ...install, folder: "Other" } } }, /installed too/],
  ];
  for (const [how, why] of cases) {
    const { disk, before, steps, move } = world(how);
    await expect(move()).rejects.toThrow(why);
    expect(disk).toEqual(before);
    expect(steps).toEqual([]);
  }
});

it("merges with the new app where it's in the library already, whose own choices win", () => {
  // The account's copy has every field, set or not: an empty one never takes the old one's.
  const theirs: LibraryItem = { id: "b", slug: "b-slug", addedAt: 7, account: "me", overrides: { name: undefined, cover: undefined, tags: ["new"] } as LibraryItem["overrides"] };
  const merged = mergedItem(item, theirs, entry("b"), "me");
  expect(merged).toMatchObject({ addedAt: 3, overrides: { name: "Mine", tags: ["new", "fun"], pictures: { cover: "art/a.png" } }, pending: { name: true, tags: true } });
  expect(merged.pending).not.toHaveProperty("added");
  expect(mergedItem(item, { ...theirs, overrides: { name: "Theirs" } }, entry("b"), "me").overrides?.name).toBe("Theirs");
});

it("takes the old app out of this library only: other computers of the account may still have it installed", () => {
  const library = withoutReplaced([item, { id: "b", slug: "b-slug", addedAt: 1 }], "a");
  expect(library[0]).toEqual({ id: "a", slug: "a-slug", addedAt: 3, removed: true });
  expect(withoutReplaced(library, "a")).toBe(library);
  // Signing in again neither sends it nor brings it back.
  expect(joinAccount(library, "me")[0]).toEqual(library[0]);
  expect(changesFrom(joinAccount(library, "me"), "me").map((c) => c.key)).toEqual(["b"]);
});

it("puts the new app where the old one was in the player's playlists, never in one they follow", () => {
  const all = [{ key: "1", name: "Mine", tags: [], consoles: [], apps: ["x", "a", "b"], icon: "a" }, { key: "2", name: "Theirs", tags: [], consoles: [], apps: ["a"], follows: "list" }] as unknown as Parameters<typeof inPlaylists>[0];
  const [mine, followed] = inPlaylists(all, "a", "b", "me");
  expect(mine).toMatchObject({ apps: ["x", "b"], icon: "b", pending: true });
  expect(followed).toBe(all[1]);
  expect(inPlaylists([mine, followed], "zzz", "b", "me")).toEqual([mine, followed]);
});

it("moves every setting kept by app, and remembers where the old one went", () => {
  const settings = {
    hidden: ["a"], shareSetupHidden: ["a"], linuxBuildHidden: ["a", "b"], setupPillsHidden: ["a"], easySetupOff: ["a"], pioneerApps: ["a"], pioneerOffApps: ["x"],
    pillsDismissed: ["a/rom", "ab/rom"], gamePorts: { g: "a" }, packGames: { a: ["1"], b: ["2"] }, hiddenPackGames: { a: ["3"] }, hiddenTags: { everywhere: ["x"], apps: { a: ["slow"], b: ["new"] } }, cache: { on: true, apps: [{ id: "a", slug: "a-slug" }] }, tv: { pinned: ["x", "a"] }, movedApps: { z: "a" },
  } as unknown as Settings;
  const moved = movedSettings(settings, "a", to);
  expect(moved).toMatchObject({
    hidden: ["b"], shareSetupHidden: ["b"], linuxBuildHidden: ["b"], setupPillsHidden: ["b"], easySetupOff: ["b"], pioneerApps: ["b"], pioneerOffApps: ["x"],
    pillsDismissed: ["b/rom", "ab/rom"], gamePorts: { g: "b" }, packGames: { b: ["2", "1"] }, hiddenPackGames: { b: ["3"] }, hiddenTags: { everywhere: ["x"], apps: { b: ["new", "slow"] } }, cache: { on: true, apps: [{ id: "b", slug: "b-slug" }] }, tv: { pinned: ["x", "b"] }, movedApps: { z: "b", a: "b" },
  });
  expect(moved.hiddenTags?.apps).not.toHaveProperty("a");
  // Done again after a crash, nothing changes.
  expect(movedSettings(moved, "a", to)).toEqual(moved);
});

it("finds the app a shortcut made for the old listing starts", () => {
  const moved = { z: "a", a: "b" };
  const b = install;
  expect(listedNow("a", moved, { b })).toBe("b");
  expect(listedNow("z", moved, { b })).toBe("b");
  expect(listedNow("a", moved, { a: b, b })).toBe("a");
  expect(listedNow("other", moved, {})).toBe("other");
  expect(listedNow("constructor", {}, {})).toBe("constructor");
  expect(["a", "b"]).toContain(listedNow("a", { a: "b", b: "a" }, {}));
  // Before the settings know of it, the install does.
  expect(listedNow("z", { z: "a" }, { b: { ...b, unfinishedMove: { from: "a", slug: "b-slug" } } })).toBe("b");
});

const [A, B, C] = ["a", "b", "c"].map((x) => x.repeat(64));
const of: SavesOf = { id: "a", folder: "Game", wine: false, locations: [], names: [] };
const backup = (hash: string, name = "1.zip"): SaveBackup => ({ name, at: 1, size: 1, files: 1, reason: "played", device: "HERE", os: "windows", hash });
const copy = (hash: string): CloudCopy => ({ id: `copy-${hash[0]}`, size: 1, hash, os: "windows", device: "LAPTOP", files: 1, reason: "played", madeAt: 2, createdAt: 2 });
/** The account's copies of one app, as the site answers, beside the saves here. */
function account(state: Partial<SavesCloud>, copies: CloudCopy[], answer: Partial<CloudMine> | null | Error = {}) {
  const here = { hash: A, synced: null, off: false, os: "windows", ...state } as SavesCloud;
  const order: string[] = [];
  const api = {
    mine: vi.fn(async () => {
      if (answer instanceof Error) throw answer;
      return answer && ({ on: true, allowed: true, limit: 1, used: 0, keep: 5, maxCopy: 1, copies, ...answer } as CloudMine);
    }),
    usage: vi.fn(),
    begin: vi.fn(async () => ({ status: "have", id: "x" }) as const),
    finish: vi.fn(async () => true),
    download: vi.fn(async () => ({ url: "https://bucket/get", size: 1 })),
    remove: vi.fn(),
  };
  const files = {
    savesCloud: vi.fn(async () => ({ ...here })),
    savesInfo: vi.fn(async () => ({ places: [], from: "found", backups: [backup(here.hash!)] })),
    savesSynced: vi.fn(async (_: SavesOf, hash: string | null) => void (here.synced = hash)),
    savesDownload: vi.fn(async () => backup(copies[0].hash, "9.zip")),
    savesRestorePlan: vi.fn(async () => []),
    savesRestore: vi.fn(async () => (order.push("restore"), (here.hash = copies[0].hash), 1)),
    savesBackup: vi.fn(async () => null),
    savesUpload: vi.fn(async () => {}),
  };
  const ask = vi.fn(async (): Promise<"cloud" | "here" | null> => null);
  const via = { api: api as unknown as CloudApi, folder: undefined, native: files as unknown as typeof native, ask, changed: vi.fn() };
  return { api, files, ask, here, via };
}
/** What the site says of an app that left the catalog: its copies are there, and it takes no more. */
const archived = { allowed: false };

it("before a move, brings in newer saves from the old listing's copies in the account, which the site only lets be read", async () => {
  // Not changed here since they last matched: the newer one is put in place, as Play does.
  const newer = account({ synced: A }, [copy(B)], archived);
  expect(await inLineBefore(of, entry("a"), newer.via)).toEqual([]);
  expect(newer.ask).not.toHaveBeenCalled();
  expect(newer.here.hash).toBe(B);
  // Both changed: the player says, and closing the question moves nothing.
  const both = account({ hash: C, synced: A }, [copy(B)], archived);
  expect(await inLineBefore(of, entry("a"), both.via)).toBe("stopped");
  both.ask.mockResolvedValue("here");
  expect(await inLineBefore(of, entry("a"), both.via)).toEqual([]);
  expect(both.here.hash).toBe(C);
  // Nothing of the old listing's in the account is added to or removed.
  for (const { api } of [newer, both]) expect([api.begin, api.remove].flatMap((f) => f.mock.calls)).toEqual([]);
});

it("before a move, looks in the account and the sync folder each on its own, and says which couldn't be checked", async () => {
  const offline = new Error("offline");
  const folder = (state: object | Error) => vi.fn(async () => {
    if (state instanceof Error) throw state;
    return { hash: A, synced: null, os: "windows", there: true, readable: true, copies: [], ...state };
  });
  const before = (from: ReturnType<typeof account>, looked: ReturnType<typeof folder>, more = {}) => {
    Object.assign(from.files, { savesFolderState: looked });
    return inLineBefore(of, entry("a"), { ...from.via, folder: "D:/Sync", ...more });
  };
  const answers: [Error | null | undefined, object | Error, string[]][] = [
    [undefined, {}, []],
    // A drive that isn't plugged in, a folder that can't be opened, and one that fails.
    [undefined, { there: false }, ["folder"]],
    [undefined, { readable: false }, ["folder"]],
    [undefined, offline, ["folder"]],
    [offline, {}, ["cloud"]],
    [null, {}, ["cloud"]],
    [offline, { there: false }, ["cloud", "folder"]],
  ];
  for (const [answer, state, unchecked] of answers) {
    const looked = folder(state);
    expect(await before(account({}, [], answer), looked)).toEqual(unchecked);
    expect(looked).toHaveBeenCalled();
  }
  // The folder's newer saves come along though the account can't be reached.
  const there = account({ synced: A }, [copy(B)], offline);
  Object.assign(there.files, { savesFolderTake: vi.fn(async () => backup(B, "9.zip")), savesFolderSynced: vi.fn(async () => {}) });
  expect(await before(there, folder({ synced: A, copies: [backup(B)] }))).toEqual(["cloud"]);
  expect(there.here.hash).toBe(B);
  // Nor is it checked when the saves here can't be read, or the account's copy can't be put in place.
  const unread = account({}, []);
  unread.files.savesCloud.mockRejectedValue("no");
  expect(await inLineBefore(of, entry("a"), unread.via)).toEqual(["cloud"]);
  const gone = account({ synced: A }, [copy(B)], archived);
  gone.api.download.mockRejectedValue(new Error("gone"));
  expect(await inLineBefore(of, entry("a"), gone.via)).toEqual(["cloud"]);
  expect(gone.here.hash).toBe(A);
  // Switched off for this app, or for every app: nothing to check.
  expect(await inLineBefore(of, entry("a"), account({ off: true }, [copy(B)]).via)).toEqual([]);
  expect(await inLineBefore(of, entry("a"), { ...account({}, []).via, api: null })).toEqual([]);
});

it("after a move, sends the newest backup to the new listing, or keeps it for later", async () => {
  const first = account({}, []);
  expect(await inLineAfter({ ...of, id: "b" }, entry("b"), first.via)).toBe("send");
  expect(await sentAfter({ ...of, id: "b" }, "b", first.via)).toBe(true);
  expect(first.api.begin).toHaveBeenCalledWith(expect.objectContaining({ entryId: "b", hash: A }));
  expect(first.here.synced).toBe(A);
  for (const answer of [new Error("offline"), { on: false }, { allowed: false }]) expect(await inLineAfter(of, entry("b"), account({}, [], answer).via)).toBe("later");
  for (const status of ["full", "off", "busy"]) {
    const none = account({}, []);
    none.api.begin.mockResolvedValue({ status } as never);
    expect(await sentAfter(of, "b", none.via)).toBe(false);
  }
  // No backup matches the saves as they are: nothing was sent, and that's not "sent".
  const unmatched = account({}, []);
  unmatched.files.savesInfo.mockResolvedValue({ places: [], from: "found", backups: [backup(B)] });
  expect(await sentAfter(of, "b", unmatched.via)).toBe(false);
  expect(unmatched.api.begin).not.toHaveBeenCalled();
  // What's there already, or no saves at all, leaves nothing to send.
  for (const state of [{ synced: A }, { hash: null }]) expect(await sentAfter(of, "b", account(state, []).via)).toBe(true);
  const unread = account({}, []);
  unread.files.savesCloud.mockRejectedValue("no");
  expect([await inLineAfter(of, entry("b"), unread.via), await sentAfter(of, "b", unread.via)]).toEqual(["later", false]);
  const off = account({ off: true }, []);
  expect(await inLineAfter(of, entry("b"), off.via)).toBe("met");
  expect(off.api.begin).not.toHaveBeenCalled();
});

it("after a second computer's move, asks between its saves and the copies the first sent, and never sends over them", async () => {
  const second = account({ hash: C }, [copy(B)]);
  expect(await inLineAfter(of, entry("b"), second.via)).toBe("met");
  expect(second.ask).toHaveBeenCalledTimes(1);
  expect(second.api.begin).not.toHaveBeenCalled();
  expect(second.here.hash).toBe(C);
  // Until it's answered, no backup of this computer's goes up as the newest.
  const moved = { movedFrom: {} };
  const copies = async () => [copy(B)];
  expect(await unmet(moved, null, copies)).toBe(true);
  expect(await unmet(moved, C, copies)).toBe(false);
  expect(await unmet({}, null, copies)).toBe(false);
  expect(await unmet(moved, null, async () => [])).toBe(false);
  second.ask.mockResolvedValue("cloud");
  await inLineAfter(of, entry("b"), second.via);
  expect(second.here).toMatchObject({ hash: B, synced: B });
  const same = account({}, [copy(A)]);
  await inLineAfter(of, entry("b"), same.via);
  expect(same.ask).not.toHaveBeenCalled();
  expect(same.here.synced).toBe(A);
});
