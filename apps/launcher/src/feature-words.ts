import { keyFeatureIn } from "./readme-features";
/** A feature's (or a change's) words split into a short name and what it says (features-box.tsx, hero-info.tsx). */

/** Small words a short name doesn't end on. */
const LOOSE_END = /^(?:a|an|the|and|&|or|of|to|with|for|in|on|at|by|from|your|its|then)$/i;

/** Words that say little on their own: a name made from a feature's words leaves them out. */
const FILLER = new Set(
  "the a an is are was were be been being can could will would should may might must only while when if then that this these those it its your you they their there here also just very really which who what so as of to for in on at by with from into than up down out about more most some any each every all both either not no do does did has have had we our my me get gets let lets".split(" "),
);
const short = (words: string[]) => {
  const kept: string[] = [];
  for (const word of words) {
    if ([...kept, word].join(" ").length > 28 || kept.length >= 5) break;
    kept.push(word);
  }
  while (kept.length > 1 && LOOSE_END.test(kept[kept.length - 1])) kept.pop();
  return kept.join(" ");
};
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * A short name made from a long feature's words, of its most telling ones: an order ("Choose a version & a save") as it
 * is; "The right trackpad is a mouse…" as "Right trackpad as mouse"; else its key words, in their order.
 */
function nameFrom(item: string) {
  let text = item.replace(/\s*\([^)]*\)/g, "").split(/(?<=[.!?])\s/)[0];
  text = text.replace(/^(?:on|in|when|if|from|after|before|while|at|once|with)\b[^,]{0,40},\s*/i, "");
  const clause = text.split(/[,;:.]|\s(?:then|so|which|that|to let|so that)\s/i)[0].trim();
  const words = clause.split(/\s+/);
  // "X is a Y": X as Y.
  const is = clause.match(/^(?:the|a|an|your|its)?\s*(.{3,30}?)\s+(?:is|are|becomes|acts as|works as|doubles as)\s+(.+)$/i);
  if (is) {
    // What it is: its first words past "a", "the"…, up to the next small word ("a mouse only while…": mouse).
    const rest = is[2].split(/\s+/);
    const from = rest.findIndex((w) => !FILLER.has(w.toLowerCase()));
    const upTo = rest.findIndex((w, k) => k > from && FILLER.has(w.toLowerCase()));
    const what = from < 0 ? "" : rest.slice(from, upTo < 0 ? from + 2 : Math.min(upTo, from + 2)).join(" ");
    const name = what ? `${is[1]} as ${what}` : "";
    if (name && name.length <= 30) return capital(name);
  }
  // Short and not a statement (no "is", no filler at its end): as it is.
  if (words.length <= 5 && clause.length <= 28 && !/\b(?:is|are|was|were)\b/i.test(clause)) return capital(short(words));
  // Else its telling words, in their order.
  return capital(short(words.filter((w) => !FILLER.has(w.toLowerCase()) && w.length > 1)));
}

/**
 * A feature's name and what it says: "Name: words", "Name — words", a short one as it is; a long one with no name of
 * its own, a short name made from it and all of it under.
 */
/** Names too general to say anything ("Saves", "Settings"): a more particular feature from its words instead. */
const GENERIC = /^(?:saves?|save data|settings|options|config(?:uration)?|mods?|modding|graphics|video|display|audio|sound|controls?|input|gameplay|general|misc(?:ellaneous)?|other|extras?|features?|menus?|ui|interface|versions?|updates?|profiles?|profile menu|launcher|library)$/i;
/** Particular features, each for a general name (its area), by the words that say it: "Saves" with profiles, "Save profiles". */
const PARTICULAR: [RegExp, string, RegExp][] = [
  [/save/i, "Save profiles", /\bprofiles?\b/i],
  [/save/i, "Cloud saves", /\bcloud\b/i],
  [/save/i, "Save import & export", /\bimport\b[^.]*\bexport\b|\bexport\b[^.]*\bimport\b/i],
  [/save/i, "Save backups", /\bback-? ?ups?\b/i],
  [/save/i, "Save slots", /\bslots?\b/i],
  [/mod/i, "Mod catalog", /\bcatalog(?:ue)?\b/i],
  [/mod/i, "Mod manager", /\bmod manager\b/i],
  [/mod/i, "Mod repositories", /\brepositor(?:y|ies)\b/i],
  [/mod/i, "Mod loader", /\bmod loader\b|\bloads? mods\b/i],
  [/mod/i, "Drag-and-drop mods", /\bdrop\b/i],
  [/profile/i, "Player profiles", /\bprofiles?\b|\bplayers?\b/i],
  [/version|update/i, "Multiple installations", /\bseparate installation|\bmultiple (?:installs|installations|versions)\b|\bside by side\b/i],
  [/version|update/i, "Automatic updates", /\bauto(?:matic(?:ally)?)?[- ]?updat/i],
  [/version|update/i, "Version switching", /\b(?:switch|change|roll ?back|downgrade)\b[^.]*\bversions?\b/i],
  [/setting|option|config|launcher|general/i, "Custom data locations", /\b(?:data|cache|save|install)\b[^.]{0,20}\blocations?\b|\bchoose (?:the |a |your )?folders?\b/i],
  [/control|input/i, "Remappable controls", /\b(?:re-?map|rebind)/i],
  [/graphic|video|display/i, "Graphics options", /\b(?:quality|presets?)\b/i],
];

/** A general name (GENERIC) made particular from what it says: a key feature in it (DLSS…), else one for its area. */
function particular(name: string, words: string) {
  if (!GENERIC.test(name.trim())) return name;
  // Only from its first sentence: one named further on (Steam Deck, after the multiplayer it's about) isn't its subject.
  const first = words.split(/(?<=[.!?])\s+/)[0];
  return keyFeatureIn(first) ?? PARTICULAR.find(([area, , says]) => area.test(name) && says.test(words))?.[1] ?? name;
}

export function split(item: string): [string, string] {
  // Its words may run over more than one line (a table's cell, a long list item): all of them.
  const named = item.match(/^([^\n]{2,40}?)(?::\s+|\s+[—–-]\s+)([\s\S]+)$/);
  if (named) {
    // A general name over one of its own ("Features: Online & Local Multiplayer: Play…"): that one's.
    if (GENERIC.test(named[1].trim()) && /^.{2,40}?(?::\s+|\s+[—–-]\s+)./.test(named[2])) return split(named[2]);
    return [particular(named[1].trim(), named[2]), named[2].trim()];
  }
  if (item.length <= 32) return [item, ""];
  // A key feature it names (FSR, gyro, frame generation…) in its first words: that's its title. One named further on
  // (Steam Deck, at the end of a line about multiplayer) isn't what it's about.
  const key = keyFeatureIn(item.split(/(?<=[.!?:])\s+/)[0]);
  if (key) return [key, item];
  const name = nameFrom(item);
  return name.length >= 3 && name.length < item.length ? [name, item] : [item, ""];
}

/** A change's first word, and what it's said as in a short name: "Improved…" as "Better…", "Added…" as nothing. */
const VERBS: Record<string, string> = {
  added: "", add: "", adds: "", new: "New", fixed: "", fix: "", fixes: "", updated: "", update: "", updates: "", implemented: "", introduced: "",
  improved: "Better", improve: "Better", improves: "Better", better: "Better", enhanced: "Better", optimized: "Faster", optimised: "Faster", faster: "Faster", sped: "Faster",
  reduced: "Less", reduce: "Less", lowered: "Less", removed: "No", remove: "No", dropped: "No", disabled: "No", enabled: "", allow: "", allows: "", support: "", supports: "",
  now: "", can: "", restored: "", reworked: "New", redesigned: "New", rewrote: "New", changed: "", tweaked: "",
};
/** Where a short name's words stop: a small joining word after them. */
const STOP = /^(?:&|\+|\/|on|in|for|with|when|while|to|from|that|which|so|by|after|before|during|if|where|because|via|into|at|of|as|and|or|but|instead)$/i;

/**
 * A short name of two or three well-chosen words for a change or feature: its key words, not its verb or small words,
 * "Improved performance on the Steam Deck" as "Better performance", "Reduced stutter when loading" as "Less stutter".
 */
export function shortTitle(raw: string) {
  // No versions, issue numbers or bare numbers: they say nothing on their own ("v0.4.0", "#123").
  const item = raw.replace(/\bv?\d+(?:\.\d+)+\b|#\d+\b/gi, "").replace(/\s+/g, " ").trim();
  const named = item.match(/^(.{2,40}?)(?::\s+|\s+[—–-]\s+)/);
  if (named && named[1].trim().split(/\s+/).length <= 3 && /\p{L}{3}/u.test(named[1])) return named[1].trim();
  // What it's about, by its telling word ("Frame-Rate Dip Regression": frame rate), and whether it's a fix or a
  // betterment: "Frame rate fix", "Better load times". Something new keeps its own words ("Added photo mode": Photo mode).
  const added = /^(?:added|add|adds|new|introduced|implemented)\b/i.test(item);
  const topic = added ? undefined : topicOf(item);
  if (topic) {
    if (/\b(?:fix|fixed|fixes|bug|crash|regression|issue|broken|no longer|resolv|glitch|error)/i.test(item) && !/crash|fix/i.test(topic)) return capital(`${topic} fix`);
    if (/^(?:improved|improve|better|enhanced|optimi[sz]ed|faster|smoother)\b/i.test(item)) return capital(`better ${topic}`);
    return capital(topic);
  }
  const clause = item.replace(/\s*\([^)]*\)/g, "").split(/[,;:!?]|\.(?:\s|$)|\s[—–-]\s/)[0].trim();
  const words = clause.split(/\s+/).filter(Boolean);
  let prefix = "";
  while (words.length && words[0].toLowerCase() in VERBS) {
    prefix = VERBS[words.shift()!.toLowerCase()] || prefix;
  }
  while (words.length && (FILLER.has(words[0].toLowerCase()) || /^support$/i.test(words[0]))) words.shift();
  const kept: string[] = [];
  for (const word of words) {
    if (kept.length && STOP.test(word)) break;
    if (FILLER.has(word.toLowerCase())) continue;
    kept.push(word);
    if (kept.length >= (prefix ? 2 : 3)) break;
  }
  const title = [prefix, ...kept].filter(Boolean).join(" ");
  return capital(title || clause.split(/\s+/).slice(0, 3).join(" "));
}

/** What a change is about, by its telling words: the most telling first. */
const TOPICS: [RegExp, string][] = [
  [/frame.?rate|\bfps\b|stutter|\blag\b|hitch|frame (?:drop|dip|pacing)/i, "frame rate"],
  [/load(?:ing)? time|loading/i, "load times"],
  [/performance|\bcpu\b|\bgpu\b|optimi/i, "performance"],
  [/memory leak|\bram\b|memory/i, "memory use"],
  [/crash|freez|hang/i, "crash fix"],
  [/gyro/i, "gyro aiming"],
  [/controller|gamepad|input|controls?\b|keybind|binding|rebind|remap|mouse|keyboard/i, "controls"],
  [/camera/i, "camera"],
  [/audio|sound|music|voice/i, "audio"],
  [/\bsaves?\b|save file|save data/i, "saves"],
  [/shader|texture|render|graphic|lighting|shadow|resolution|widescreen|anti.?alias/i, "graphics"],
  [/\bmenu|\bui\b|\bhud\b|interface/i, "menus"],
  [/\bmods?\b|modding/i, "mods"],
  [/online|multiplayer|netplay|co-?op/i, "multiplayer"],
  [/language|translat|locali[sz]/i, "languages"],
  [/subtitle|caption/i, "subtitles"],
  [/achievement/i, "achievements"],
  [/install|setup|launcher|updater/i, "setup"],
  [/linux|windows|mac|steam deck|android/i, "platform support"],
];
/** The most telling topic it names (the list goes from the most telling down). */
function topicOf(item: string) {
  return TOPICS.find(([words]) => words.test(item))?.[1];
}
