/**
 * Keeps a page's sound off the speakers of the computer running the tests. Playwright's headless WebKit plays what the
 * page does, and has no switch for it as Chromium has (--mute-audio, which Playwright passes to a headless one).
 *
 * Only what reaches the speakers is silenced: the launcher's sound settings stay as they are, and its sounds are still
 * made and played, so a test can check them.
 *
 * Passed to Playwright's addInitScript, so it can use nothing from outside itself.
 */
export function silenceOutput() {
  // Web Audio (ui-sound.ts, tv/sound.ts): what goes to the speakers goes through a volume of 0 first.
  const { connect } = AudioNode.prototype;
  const muted = new WeakMap();
  AudioNode.prototype.connect = function (to, ...rest) {
    if (!(to instanceof AudioDestinationNode)) return connect.call(this, to, ...rest);
    if (!muted.has(to)) {
      const off = new GainNode(to.context, { gain: 0 });
      connect.call(off, to);
      muted.set(to, off);
    }
    connect.call(this, muted.get(to), ...rest);
    return to;
  };
  // Audio and video (music.ts, a video's player): muted once playing starts, not before, as a browser lets muted media
  // play where it wouldn't let it with sound. The page still reads and sets `muted` as its own.
  const media = HTMLMediaElement.prototype;
  const { play } = media;
  const real = Object.getOwnPropertyDescriptor(media, "muted");
  const own = new WeakMap();
  const mute = (element) => {
    if (own.has(element)) return;
    own.set(element, real.get.call(element));
    real.set.call(element, true);
  };
  Object.defineProperty(media, "muted", {
    ...real,
    get() {
      return own.has(this) ? own.get(this) : real.get.call(this);
    },
    set(value) {
      if (own.has(this)) own.set(this, Boolean(value));
      else real.set.call(this, value);
    },
  });
  media.play = function () {
    const playing = play.call(this);
    mute(this);
    return playing;
  };
  // One that starts by itself (autoplay).
  addEventListener("play", (e) => e.target instanceof HTMLMediaElement && mute(e.target), true);
}
