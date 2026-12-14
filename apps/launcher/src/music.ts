/**
 * Music behind the launcher, as Quiver Launcher 3 had: one sound file the player picks in Settings, looped at their
 * volume. It fades out while the launcher isn't in front (another window has it, it's minimised or hidden, a phone's
 * home screen) and as Play starts a game, without waiting for the game's window; and back in when the launcher is in
 * front again. By the page's own focus, not the window's, which Chromium's (CEF's) runtime on Linux never reports.
 */
import { t } from "@lingui/core/macro";
import type { MusicPlaylist } from "./store";
import { native } from "./native";

export const DEFAULT_MUSIC_VOLUME = 0.2;
/**
 * Quiver's own music, in the launcher (public/music): what the first start's setup offers. Its setting is this name,
 * not a file's path. "Ethos" by Epic Spectrum, free to use, from freetouse.com.
 */
export const BUILT_IN_MUSIC = "quiver:ethos";
/** The built-in music's name, for Settings to show in place of a file's. */
export const BUILT_IN_MUSIC_NAME = "Ethos – Epic Spectrum (freetouse.com)";
const BUILT_IN_MUSIC_URL = "/music/ethos.mp3";
const FADE_MS = 500;
/** A game started that never took the launcher's place (no window, or it failed): the music comes back after this. */
const HOLD_MS = 20_000;

let path: string | undefined;
let volume = DEFAULT_MUSIC_VOLUME;
let audio: HTMLAudioElement | null = null;
let url: string | null = null;
/** How far faded in, 0 to 1, times the volume. */
let level = 0;
let fading: ReturnType<typeof setInterval> | undefined;
/** Play started a game: quiet until the launcher has been left and come back to, or `HOLD_MS` pass. */
let held = false;
let left = false;
let holding: ReturnType<typeof setTimeout> | undefined;
/** Another app is making sound, and Settings has the launcher go quiet for it (App.tsx). */
let othersPlaying = false;
export function musicForOthers(on: boolean) {
  if (on === othersPlaying) return;
  othersPlaying = on;
  follow();
}

/** What went wrong with the music file, for Settings to say; null when it plays, or there's none. */
let problem: string | null = null;
const watchers = new Set<() => void>();
const report = (next: string | null) => {
  problem = next;
  for (const watch of watchers) watch();
};
export const musicProblem = () => problem;
export function watchMusicProblem(watch: () => void) {
  watchers.add(watch);
  return () => void watchers.delete(watch);
}

/** The player's music and its volume (Settings); a new file loads, none stops it. */
/** The music list's files that play: those on, in groups that are on; the one chosen file before there was a list. */
export function musicQueue(music: string | undefined, list: MusicPlaylist | undefined): string[] {
  if (!list) return music ? [music] : [];
  return list.groups.filter((g) => !g.off).flatMap((g) => g.files.filter((f) => !g.offFiles?.includes(f)));
}

let queue: string[] = [];
let shuffle = false;
let loadGen = 0;
/** The next file in the queue, once one ends: the one after it, or any other at random. */
function next() {
  if (queue.length < 2) return;
  const at = path ? queue.indexOf(path) : -1;
  let to = (at + 1) % queue.length;
  if (shuffle && new Set(queue).size > 1) {
    do to = Math.floor(Math.random() * queue.length);
    while (queue[to] === path);
  }
  path = queue[to];
  playingChanged();
  fadeAway();
  report(null);
  void load(path, loadGen);
}

export function setMusic({ music: file, musicVolume, musicOff, musicUnfocused, musicPlaylist }: { music?: string; musicVolume?: number; musicOff?: boolean; musicUnfocused?: boolean; musicPlaylist?: MusicPlaylist }) {
  // Settings → Sounds' Keep playing when app not in focus: no fading out while another window has it.
  if (Boolean(musicUnfocused) !== keepUnfocused) {
    keepUnfocused = Boolean(musicUnfocused);
    follow();
  }
  // Turned off in Settings: as if there were none, the file kept for turning on again.
  queue = musicOff ? [] : musicQueue(file, musicPlaylist);
  shuffle = Boolean(musicPlaylist?.shuffle);
  volume = Math.min(1, Math.max(0, musicVolume ?? DEFAULT_MUSIC_VOLUME));
  if (audio) {
    audio.volume = volume * level;
    audio.loop = queue.length < 2;
  }
  // Still in the queue: it plays on.
  if (path && queue.includes(path)) return;
  const music = shuffle ? queue[Math.floor(Math.random() * queue.length)] : queue[0];
  if (music === path) return;
  path = music;
  playingChanged();
  // Another file (a layout with its own, say): the one playing fades out as the new one fades in.
  fadeAway();
  report(null);
  if (path) void load(path, loadGen);
}

/** Play started a game: the music fades now, not once the game's window is up. */
export function musicForGame() {
  if (!audio) return;
  held = true;
  left = false;
  clearTimeout(holding);
  holding = setTimeout(() => ((held = false), follow()), HOLD_MS);
  follow();
}

async function load(from: string, gen: number) {
  // Quiver's own: played from the launcher's files, as it comes.
  if (from === BUILT_IN_MUSIC) return start(BUILT_IN_MUSIC_URL);
  // Gone since it was picked, most likely: moved, renamed or deleted.
  const bytes = await native.readMusic(from).catch(() => (report(t`Quiver couldn't open that music file. It may have been moved or deleted.`), null));
  if (gen !== loadGen || from !== path || !bytes) return;
  url = URL.createObjectURL(new Blob([bytes]));
  start(url);
}

function start(src: string) {
  audio = new Audio(src);
  audio.loop = queue.length < 2;
  audio.addEventListener("ended", next);
  audio.volume = 0;
  level = 0;
  audio.addEventListener("error", () => report(cantPlay()));
  listen();
  follow();
}

/** The music playing faded out and let go, while the next comes in. */
function fadeAway() {
  loadGen++;
  const old = audio;
  const oldUrl = url;
  const from = old?.volume ?? 0;
  clearInterval(fading);
  audio = null;
  url = null;
  level = 0;
  old?.removeEventListener("ended", next);
  if (!old || old.paused || !from) {
    old?.pause();
    if (oldUrl) URL.revokeObjectURL(oldUrl);
    return;
  }
  const since = performance.now();
  const out = setInterval(() => {
    const t = Math.min(1, (performance.now() - since) / FADE_MS);
    old.volume = from * (1 - t);
    if (t < 1) return;
    clearInterval(out);
    old.pause();
    if (oldUrl) URL.revokeObjectURL(oldUrl);
  }, 30);
}

const cantPlay = () => t`Quiver can't play that file. Try an MP3 or OGG.`;

let keepUnfocused = false;
const inFront = () => keepUnfocused || (document.visibilityState === "visible" && document.hasFocus());

/** Faded in or out, as the launcher is in front or not; at once when it's hidden, where timers are slowed to a crawl. */
function follow() {
  if (!audio) return;
  const quiet = held || othersPlaying || !inFront();
  if (quiet && document.visibilityState === "hidden") {
    clearInterval(fading);
    level = 0;
    audio.volume = 0;
    audio.pause();
    return;
  }
  fadeTo(quiet ? 0 : 1);
}

function fadeTo(target: number) {
  const playing = audio!;
  clearInterval(fading);
  if (target > 0 && playing.paused) playing.play().then(() => report(null), afterGesture);
  const from = level;
  const since = performance.now();
  fading = setInterval(() => {
    const t = Math.min(1, (performance.now() - since) / (FADE_MS * Math.abs(target - from) || 1));
    level = from + (target - from) * t;
    playing.volume = volume * level;
    if (t < 1) return;
    clearInterval(fading);
    if (target === 0) playing.pause();
  }, 30);
}

/**
 * Sound that starts by itself can need the player to have pressed something first: it starts with their first click
 * or key. Anything else is a file that won't play.
 */
let waitingGesture = false;
function afterGesture(e: unknown) {
  if (!(e instanceof DOMException && e.name === "NotAllowedError")) return report(cantPlay());
  if (waitingGesture) return;
  waitingGesture = true;
  const again = () => {
    waitingGesture = false;
    for (const type of ["pointerdown", "keydown"]) window.removeEventListener(type, again, true);
    follow();
  };
  for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, again, true);
}

let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener("blur", () => ((left = true), follow()));
  window.addEventListener("focus", () => {
    // Back from the game it started: it's the launcher's music again.
    if (held && left) {
      held = false;
      clearTimeout(holding);
    }
    follow();
  });
  document.addEventListener("visibilitychange", () => (document.visibilityState === "hidden" && (left = true), follow()));
}

/** The file playing now, if any. */
export const musicPlaying = () => path;
const playingWatchers = new Set<() => void>();
function playingChanged() {
  playingWatchers.forEach((w) => w());
}
/** For useSyncExternalStore: told each time another file starts playing. */
export function watchMusicPlaying(watch: () => void) {
  playingWatchers.add(watch);
  return () => void playingWatchers.delete(watch);
}

/** Settings → Sounds' music list: a track clicked plays now, to hear it, whether it's in the queue or not. */
export function playNow(file: string) {
  if (file === path) return;
  path = file;
  playingChanged();
  fadeAway();
  report(null);
  void load(file, loadGen);
}
