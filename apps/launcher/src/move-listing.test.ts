import { ApiError, type Detail, type Entry } from "@quiverlauncher/api";
import { expect, it, vi } from "vitest";
import type { CloudApi, CloudCopy, CloudMine } from "./cloud-saves";
import { inLineAfter, inLineBefore, inPlaylists, listedNow, mergedItem, movedInstall, movedSettings, moveListing, sentAfter, unmet, unsettled, withMoved, withoutReplaced, type MoveVia } from "./move-listing";
import type { native, SaveBackup, SavesCloud, SavesOf } from "./native";
import type { Install, LibraryItem, Settings } from "./store";
import { joinAccount, changesFrom } from "./sync";

const entry = (id: string, more: Partial<Entry> = {}) => ({ id, slug: `${id}-slug`, projectName: id, supportedOS: ["windows"], launcher: { folderName: id, filesToAdd: [], preferredExecutables: { windows: [`${id}.exe`] } }, ...more }) as unknown as Entry;
const to = { id: "b", slug: "b-slug", name: "New Listing" };
const install: Install = {
  version: "1.4", releasedAt: 5, releaseId: "r", checksum: "sha256:1", folder: "Game", dir: "D:/Games/Game", executables: ["old.exe"], pick: "*win*", filename: "game-win.zip",
  playTime: 3600, lastPlayed: 9, installedAt: 1, launch: { command: "%command% -x" }, skip: "1.5", declined: "1.6", updates: "pinned", copies: { rom: { path: "x" } as never }, files: ["portable.txt"],
};
const item: LibraryItem = { id: "a", slug: "a-slug", addedAt: 3, account: "me", overrides: { name: "Mine", tags: ["fun"], pictures: { cover: "art/a.png" } } as LibraryItem["overrides"] };

/** A launcher with the old listing installed: what's on its disk, and the move's way to it. */
function world(more: Partial<MoveVia> & { installs?: Record<string, Install>; library?: LibraryItem[] } = {}) {
  const disk = { installs: more.installs ?? { a: install }, library: more.library ?? [item] };
  const live = { ...disk };
  const steps: string[] = [];
  const via = {
    os: "windows",
    now: () => live,
    app: vi.fn(async () => ({ entry: entry("b") }) as unknown as Detail),
    runs: () => true,
    saves: vi.fn(async () => void steps.push("saves")),
    joined: (l: LibraryItem[], e: Entry) => [...l.filter((i) => i.id !== e.id), mergedItem(l.find((i) => i.id === "a"), l.find((i) => i.id === e.id), e, "me")],
    record: (was: Install) => movedInstall(was, "a", entry("a"), "windows"),
    write: vi.fn(async (name: "library" | "installs", value: never) => {
      steps.push(name);
      disk[name] = value;
    }) as unknown as MoveVia["write"],
    moved: vi.fn(() => void steps.push("moved")),
    ...more,
  } satisfies MoveVia;
  return { disk, steps, via, before: structuredClone(disk) };
}

it("moves the install, its folder and what the player chose, as a version Quiver doesn't know", async () => {
  const { disk, steps, via } = world();
  await moveListing("a", to, via);
  // The saves first, then the new app in the library, then the one file that moves the install.
  expect(steps).toEqual(["saves", "library", "installs", "moved"]);
  expect(disk.installs).toEqual({
    b: {
      version: "0.0.0", folder: "Game", dir: "D:/Games/Game", executables: ["a.exe"], pick: "*win*", filename: "game-win.zip", playTime: 3600, lastPlayed: 9, installedAt: 1,
      launch: { command: "%command% -x" }, updates: "ask", copies: { rom: { path: "x" } }, files: ["portable.txt"], movedFrom: { ids: ["a"], asIs: true },
    },
  });
  expect(disk.library.find((i) => i.id === "b")).toMatchObject({ slug: "b-slug", addedAt: 3, overrides: { name: "Mine", tags: ["fun"], pictures: { cover: "art/a.png" } }, pending: { added: true } });
});

it("leaves the old app as it was when any step fails, and can be tried again", async () => {
  const full = () => Promise.reject(new Error("disk full"));
  const offline = vi.fn(() => Promise.reject(new ApiError(503, "down")));
  for (const broken of [{ app: offline }, { saves: full }, { write: full as never }]) {
    const { disk, via, before } = world(broken);
    await expect(moveListing("a", to, via)).rejects.toThrow();
    expect(disk).toEqual(before);
    expect(via.moved).not.toHaveBeenCalled();
  }
  // The library was written and the installs can't be: it's put back.
  const { disk, via, before } = world();
  const write = via.write as unknown as ReturnType<typeof vi.fn>;
  const whole = write.getMockImplementation()!;
  write.mockImplementation(async (name: string, value: never) => (name === "installs" ? full() : whole(name, value)));
  await expect(moveListing("a", to, via)).rejects.toThrow(/couldn't save the move/);
  expect(disk).toEqual(before);
  write.mockImplementation(whole);
  await moveListing("a", to, via);
  expect(Object.keys(disk.installs)).toEqual(["b"]);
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
    const { disk, via, before } = world(how);
    await expect(moveListing("a", to, via)).rejects.toThrow(why);
    expect(disk).toEqual(before);
    expect(via.saves).not.toHaveBeenCalled();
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
  expect(listedNow("a", moved, { b: 1 })).toBe("b");
  expect(listedNow("z", moved, { b: 1 })).toBe("b");
  expect(listedNow("a", moved, { a: 1, b: 1 })).toBe("a");
  expect(listedNow("other", moved, {})).toBe("other");
  expect(listedNow("constructor", {}, {})).toBe("constructor");
  expect(["a", "b"]).toContain(listedNow("a", { a: "b", b: "a" }, {}));
});

it("knows of a move the launcher closed in the middle of", () => {
  const installs = withMoved({ a: install }, "a", "b", (was) => movedInstall(was, "a", entry("a"), "windows"));
  expect(unsettled(installs, {})).toEqual([{ id: "a", to: "b" }]);
  expect(unsettled(installs, { movedApps: { a: "b" } })).toEqual([]);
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
  expect(await inLineBefore(of, entry("a"), newer.via)).toBe("ok");
  expect(newer.ask).not.toHaveBeenCalled();
  expect(newer.here.hash).toBe(B);
  // Both changed: the player says, and closing the question moves nothing.
  const both = account({ hash: C, synced: A }, [copy(B)], archived);
  expect(await inLineBefore(of, entry("a"), both.via)).toBe("stopped");
  both.ask.mockResolvedValue("here");
  expect(await inLineBefore(of, entry("a"), both.via)).toBe("ok");
  expect(both.here.hash).toBe(C);
  // The saves here are backed up before any are put in their place, and nothing is while the game runs.
  expect(newer.files.savesBackup).toHaveBeenCalledWith(of, "update");
  const running = account({ synced: A }, [copy(B)], archived);
  running.files.savesBackup.mockRejectedValue("Close the app first.");
  await expect(inLineBefore(of, entry("a"), running.via)).rejects.toBe("Close the app first.");
  expect(running.files.savesRestore).not.toHaveBeenCalled();
  // Nothing of the old listing's in the account is added to or removed.
  for (const { api } of [newer, both]) expect([api.begin, api.remove].flatMap((f) => f.mock.calls)).toEqual([]);
});

it("before a move, says when the copies in the account couldn't be checked or put in place", async () => {
  expect(await inLineBefore(of, entry("a"), account({}, [], new Error("offline")).via)).toBe("cloud");
  expect(await inLineBefore(of, entry("a"), account({}, [], null).via)).toBe("cloud");
  const gone = account({ synced: A }, [copy(B)], archived);
  gone.api.download.mockRejectedValue(new Error("gone"));
  expect(await inLineBefore(of, entry("a"), gone.via)).toBe("cloud");
  expect(gone.here.hash).toBe(A);
  // Switched off for this app, or for every app: nothing to check.
  expect(await inLineBefore(of, entry("a"), account({ off: true }, [copy(B)]).via)).toBe("ok");
  expect(await inLineBefore(of, entry("a"), { ...account({}, []).via, api: null })).toBe("ok");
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
  const moved = { movedFrom: { ids: ["a"] } };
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
