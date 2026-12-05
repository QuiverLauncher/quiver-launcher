/**
 * The launcher's small sounds: a soft tick as a card is picked, by the pointer or a controller. Made on the spot (Web
 * Audio), no file; quiet, and nothing before the player's first click or key, which a browser won't let make a sound.
 */
let audio: AudioContext | null = null;
/** Settings → Sounds → Selection tick turned off. */
let off = false;
export const setUiSounds = ({ selectionSoundOff }: { selectionSoundOff?: boolean }) => void (off = Boolean(selectionSoundOff));

export function tick() {
  if (off) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    if (audio.state !== "running") return;
    const now = audio.currentTime;
    const tone = audio.createOscillator();
    const level = audio.createGain();
    tone.type = "sine";
    tone.frequency.setValueAtTime(2200, now);
    tone.frequency.exponentialRampToValueAtTime(1400, now + 0.03);
    level.gain.setValueAtTime(0.0001, now);
    level.gain.exponentialRampToValueAtTime(0.06, now + 0.002);
    level.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    tone.connect(level).connect(audio.destination);
    tone.start(now);
    tone.stop(now + 0.05);
  } catch {
    // No sound where there's no audio: nothing else changes.
  }
}

/** A soft whoosh as the Single row slides along: a puff of noise, its pitch sweeping up then down. */
export function whoosh() {
  if (off) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    if (audio.state !== "running") return;
    const now = audio.currentTime;
    const length = 0.32;
    const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * length), audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = audio.createBufferSource();
    noise.buffer = buffer;
    const band = audio.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = 1.2;
    band.frequency.setValueAtTime(500, now);
    band.frequency.exponentialRampToValueAtTime(2400, now + 0.13);
    band.frequency.exponentialRampToValueAtTime(700, now + length);
    const level = audio.createGain();
    level.gain.setValueAtTime(0.0001, now);
    level.gain.exponentialRampToValueAtTime(0.09, now + 0.1);
    level.gain.exponentialRampToValueAtTime(0.0001, now + length);
    noise.connect(band).connect(level).connect(audio.destination);
    noise.start(now);
    noise.stop(now + length);
  } catch {
    // No sound where there's no audio: nothing else changes.
  }
}
