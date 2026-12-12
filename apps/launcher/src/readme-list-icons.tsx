import { Accessibility, Bug, Camera, Cpu, Download, FolderOpen, Gamepad2, Gauge, Glasses, Globe, Image, Keyboard, Languages, Monitor, MousePointer, Music, Puzzle, Save, Settings, Smartphone, Sparkles, Timer, Trophy, Users, Wrench, Zap } from "lucide-react";
import { FaAndroid, FaApple, FaLinux, FaSteam, FaWindows } from "react-icons/fa6";
import type { ElementType } from "react";

// A README's list titles, by the words in them: the first match wins, so the more particular come first.
const ICONS: [RegExp, ElementType][] = [
  [/steam ?deck|steam ?os|\bsteam\b/i, FaSteam],
  [/windows|\bwin(32|64)\b/i, FaWindows],
  [/linux|ubuntu|debian|fedora|\barch\b|flatpak|appimage/i, FaLinux],
  [/mac ?os|\bmac\b|apple|\bosx\b|\bios\b/i, FaApple],
  [/android/i, FaAndroid],
  [/mobile|phone|touch/i, Smartphone],
  [/\bvr\b|virtual reality/i, Glasses],
  [/online|netplay|network|internet|web/i, Globe],
  [/multiplayer|co-?op|split.?screen|players?\b|versus/i, Users],
  [/fps\b|frame ?rate|refresh|\bhz\b|interpolation/i, Gauge],
  [/wide ?screen|screen|display|resolution|aspect|monitor|\bhud\b|window(ed)?\b|\b4k\b|\bhd\b/i, Monitor],
  [/camera|field of view|\bfov\b/i, Camera],
  [/mouse|\baim|cursor/i, MousePointer],
  [/keyboard|key ?bind|hotkey|shortcut/i, Keyboard],
  [/control|gamepad|input|gyro|rumble|button|joystick/i, Gamepad2],
  [/texture|graphic|visual|render|shader|lighting|shadow|anti.?alias|filter|model/i, Image],
  [/audio|sound|music|voice|volume|soundtrack/i, Music],
  [/\bmods?\b|modding|plugin|add-?on|randomi[sz]er/i, Puzzle],
  [/\bsave|auto.?save|backup|checkpoint/i, Save],
  [/language|translat|subtitle|locali[sz]/i, Languages],
  [/accessib|colou?r.?blind/i, Accessibility],
  [/achievement|trophy|unlock/i, Trophy],
  [/speed ?run|timer|fast.?forward|skip/i, Timer],
  [/performance|load(ing)? (time|speed)|fast|quick|speed|optimi/i, Zap],
  [/cpu|gpu|processor|memory|\bram\b|vulkan|direct ?x|opengl|metal|requirement|hardware/i, Cpu],
  [/install|download|setup/i, Download],
  [/\brom\b|\biso\b|file|folder|asset|dump/i, FolderOpen],
  [/bug|fix|crash|issue/i, Bug],
  [/setting|option|config|menu|custom/i, Settings],
  [/build|compil|tool|debug/i, Wrench],
  [/new|enhance|improve|quality of life|\bqol\b|extra|restor/i, Sparkles],
];

/** The icon before a README list item's title, if its words say what it's about. */
export function listIcon(title: string) {
  const Icon = ICONS.find(([words]) => words.test(title))?.[1];
  return Icon && <Icon className="md-lead-icon" aria-hidden="true" />;
}
