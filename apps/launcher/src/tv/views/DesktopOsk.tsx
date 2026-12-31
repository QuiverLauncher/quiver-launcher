/**
 * Controller-first on-screen keypad for Desktop TV mode (`spatial.ts:edit()`).
 * Reuses `Osk`'s `LAYOUT` and `moveKey` navigation, adds Shift/uppercase support for general text inputs
 * (search, playlists, paths, reviews), syncs live into the target `<input>`/`<textarea>`, and works with
 * controllers, physical keyboards, and mouse clicks.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { listen } from "@tauri-apps/api/event";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { DEFAULT_KEYS, DEFAULT_PAD, focusOn, suspendSpatialNavigation, withDefaults } from "../../spatial";
import { useLauncher } from "../../store";
import { usePadLabels, usePads } from "../../pad-hints";
import { describeField, setFieldValue, type TextField } from "../../desktop-osk";
import type { InputFamily } from "../context";
import { keyAction, padAction, type InputAction } from "../input/actions";
import { RepeatFilter } from "../input/repeat";
import { playFor } from "../sound";
import { setTvPadLast, TV_LAYER_TOKENS, useTvPadLast, useTvSettings } from "../mode";
import { LAYOUT, moveKey, type Key } from "./Osk";
import { GlyphIcon } from "./Glyph";

const SHIFT_MAP: Record<string, string> = {
  "1": "!",
  "2": "@",
  "3": "#",
  "4": "$",
  "5": "%",
  "6": "^",
  "7": "&",
  "8": "*",
  "9": "(",
  "0": ")",
  "@": "'",
  "-": "+",
  _: "?",
  ".": ",",
  ":": ";",
  "/": "\\",
};

const familyOf = (kind: string | undefined): InputFamily =>
  kind === "playstation" || kind === "nintendo" || kind === "steam" ? kind : "xbox";

function shiftedChar(ch: string, shifted: boolean): string {
  if (!shifted) return ch;
  if (ch >= "a" && ch <= "z") return ch.toUpperCase();
  return SHIFT_MAP[ch] ?? ch;
}

function keyDisplay(key: Key, shifted: boolean): string {
  return key.type ? shiftedChar(key.type, shifted) : key.label;
}

export function DesktopOsk({ field, onClose, dark = false }: { field: TextField; onClose: () => void; dark?: boolean }) {
  const { settings: launcherSettings } = useLauncher();
  const { settings: tvSettings } = useTvSettings();
  const pads = usePads();
  const labels = usePadLabels();
  const padLast = useTvPadLast();
  const family: InputFamily = padLast || pads.length > 0 ? familyOf(labels?.kind) : "keyboard";

  const bindings = useMemo(
    () => ({
      keys: withDefaults(launcherSettings.keys, DEFAULT_KEYS),
      pad: withDefaults(launcherSettings.pad, DEFAULT_PAD),
    }),
    [launcherSettings.keys, launcherSettings.pad],
  );
  const boundRef = useRef(bindings);
  boundRef.current = bindings;
  const soundsRef = useRef(tvSettings.sounds);
  soundsRef.current = tvSettings.sounds;

  const initialValueRef = useRef(field.value);
  const meta = useMemo(() => describeField(field, t`Enter text`), [field]);

  const [value, setValue] = useState(field.value);
  const [caret, setCaret] = useState(() => {
    try {
      return typeof field.selectionEnd === "number" ? field.selectionEnd : field.value.length;
    } catch {
      return field.value.length;
    }
  });
  const [shifted, setShifted] = useState(false);
  const [at, showAt] = useState({ r: 1, c: 0 });
  const atRef = useRef({ r: 1, c: 0 });
  const valueRef = useRef(value);
  const caretRef = useRef(caret);
  const shiftedRef = useRef(shifted);
  shiftedRef.current = shifted;

  const setAt = useCallback((next: { r: number; c: number }) => {
    atRef.current = next;
    showAt(next);
  }, []);

  // Suspend desktop spatial navigation and lift bottom-near dialogs above the keypad while open.
  useLayoutEffect(() => {
    suspendSpatialNavigation(true);
    document.documentElement.style.setProperty("--steam-keyboard", "44vh");
    // Keep the edited field visible above the bottom-docked keypad.
    requestAnimationFrame(() => {
      if (field.isConnected) field.scrollIntoView({ block: "center", inline: "nearest" });
    });
    return () => {
      document.documentElement.style.removeProperty("--steam-keyboard");
      suspendSpatialNavigation(false);
      // Restore controller focus onto the edited field once spatial nav resumes.
      requestAnimationFrame(() => {
        if (field.isConnected) focusOn(field);
      });
    };
  }, [field]);

  // Close automatically if the underlying input unmounts (e.g., dialog closed externally).
  useEffect(() => {
    const check = () => {
      if (!field.isConnected) onClose();
    };
    const obs = new MutationObserver(check);
    obs.observe(document.body, { subtree: true, childList: true });
    return () => obs.disconnect();
  }, [field, onClose]);

  const applyValue = useCallback(
    (next: string, nextCaret: number) => {
      const clamped = Math.max(0, Math.min(next.length, nextCaret));
      valueRef.current = next;
      caretRef.current = clamped;
      setValue(next);
      setCaret(clamped);
      setFieldValue(field, next);
    },
    [field],
  );

  const moveCaret = useCallback((delta: number) => {
    const clamped = Math.max(0, Math.min(valueRef.current.length, caretRef.current + delta));
    caretRef.current = clamped;
    setCaret(clamped);
  }, []);

  const typeText = useCallback(
    (text: string) => {
      const v = valueRef.current;
      const c = caretRef.current;
      applyValue(v.slice(0, c) + text + v.slice(c), c + text.length);
    },
    [applyValue],
  );

  const removeChar = useCallback(() => {
    const v = valueRef.current;
    const c = caretRef.current;
    if (c > 0) applyValue(v.slice(0, c - 1) + v.slice(c), c - 1);
  }, [applyValue]);

  const finish = useCallback(() => {
    setFieldValue(field, valueRef.current, true);
    onClose();
  }, [field, onClose]);

  const cancel = useCallback(() => {
    setFieldValue(field, initialValueRef.current, false);
    onClose();
  }, [field, onClose]);

  const pressKey = useCallback(
    (key: Key) => {
      if (key.type) typeText(shiftedChar(key.type, shiftedRef.current));
      else if (key.action === "space") typeText(" ");
      else if (key.action === "delete") removeChar();
      else if (key.action === "done") finish();
    },
    [typeText, removeChar, finish],
  );

  const handleAction = useCallback(
    (action: InputAction, repeat: boolean) => {
      if (soundsRef.current) playFor(action, repeat);
      if (action === "up" || action === "down" || action === "left" || action === "right") {
        setAt(moveKey(LAYOUT, atRef.current, action));
      } else if (action === "accept" && !repeat) {
        pressKey(LAYOUT[atRef.current.r][atRef.current.c]);
      } else if (action === "secondary") {
        removeChar();
      } else if (action === "details" && !repeat) {
        typeText(" ");
      } else if (action === "tabPrev") {
        moveCaret(-1);
      } else if (action === "tabNext") {
        moveCaret(1);
      } else if ((action === "pagePrev" || action === "pageNext") && !repeat) {
        setShifted((s) => !s);
      } else if (action === "menu" && !repeat) {
        finish();
      } else if (action === "back" && !repeat) {
        cancel();
      }
    },
    [setAt, pressKey, removeChar, typeText, moveCaret, finish, cancel],
  );

  useEffect(() => {
    const filter = new RepeatFilter((e) => {
      if (e.phase === "release") return;
      handleAction(e.action, e.phase === "repeat");
    });
    const keysDown = new Map<string, InputAction>();
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      if (down && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopImmediatePropagation();
          setTvPadLast(false);
          cancel();
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          e.stopImmediatePropagation();
          setTvPadLast(false);
          if (e.shiftKey && field instanceof HTMLTextAreaElement) typeText("\n");
          else finish();
          return;
        }
        if (e.key === "Backspace") {
          e.preventDefault();
          e.stopImmediatePropagation();
          setTvPadLast(false);
          removeChar();
          return;
        }
        if (e.key.length === 1) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setTvPadLast(false);
          typeText(e.key);
          return;
        }
      }
      const action = down ? keyAction(e, boundRef.current.keys) : keysDown.get(e.code);
      if (!action) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (down) {
        if (e.repeat) return;
        keysDown.set(e.code, action);
        setTvPadLast(false);
      } else {
        keysDown.delete(e.code);
      }
      filter.input(`key:${e.code}`, action, down);
    };
    const keyDown = onKey(true);
    const keyUp = onKey(false);
    window.addEventListener("keydown", keyDown, true);
    window.addEventListener("keyup", keyUp, true);
    // A key let go while another window has the focus is never heard here: nothing stays held once the focus goes.
    const letGo = () => filter.reset();
    window.addEventListener("blur", letGo);

    const pad = listen<{ key: string; down: boolean }>("pad", ({ payload }) => {
      const action = padAction(payload.key, boundRef.current.pad);
      if (!action) return;
      if (payload.down) setTvPadLast(true);
      filter.input(`pad:${payload.key}`, action, payload.down);
    });

    return () => {
      filter.reset();
      window.removeEventListener("keydown", keyDown, true);
      window.removeEventListener("keyup", keyUp, true);
      window.removeEventListener("blur", letGo);
      void pad.then((stop) => stop());
    };
  }, [handleAction, cancel, finish, removeChar, typeText, field]);

  const shownValue = meta.masked ? "•".repeat(value.length) : value;
  const glyph = (action: InputAction, size = 18, keyControl?: string) => (
    <GlyphIcon family={family} bindings={bindings} labels={labels} action={action} size={size} keyControl={keyControl} />
  );

  return (
    <div
      className="desktop-osk-backdrop fixed inset-0 z-1002 flex items-end justify-center bg-black/45 p-4 pb-5 backdrop-blur-[2px]"
      style={{ ...(dark ? TV_LAYER_TOKENS : {}), "--u": "1px" } as CSSProperties}
      role="dialog"
      aria-modal="true"
      aria-label={meta.title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) cancel();
      }}
    >
      <section className="desktop-osk w-[min(760px,96vw)] rounded-2xl border border-line-strong bg-panel p-4 text-strong shadow-2xl">
        <header className="mb-3 flex items-center gap-3">
          <span className="max-w-[180px] truncate text-xs font-bold tracking-[0.06em] text-muted uppercase">{meta.title}</span>
          <div
            className="desktop-osk-field flex min-h-10 flex-1 items-center overflow-hidden rounded-lg border border-accent/45 bg-field px-3.5 text-base font-semibold whitespace-pre text-strong"
            aria-live="polite"
          >
            <span>{shownValue.slice(0, caret)}</span>
            <i className="mx-[1px] h-5 w-[2px] bg-accent animate-pulse" />
            <span>{shownValue.slice(caret)}</span>
            {!value && meta.placeholder && <span className="text-muted">{meta.placeholder}</span>}
          </div>
          <button
            type="button"
            aria-pressed={shifted}
            onClick={() => setShifted((s) => !s)}
            className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
              shifted
                ? "border-accent bg-accent/20 text-accent"
                : "border-line bg-field text-muted hover:border-line-strong hover:text-strong"
            }`}
          >
            <span>{shifted ? "ABC" : "abc"}</span>
          </button>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted">
            {glyph("tabPrev", 18)}
            {glyph("tabNext", 18)}
            <Trans comment="On-screen keyboard: after the shoulder buttons' pictures, which move the caret">caret</Trans>
          </span>
        </header>
        <div className="desktop-osk-keys flex flex-col gap-1.5">
          {LAYOUT.map((row, r) => (
            <div key={r} className="desktop-osk-row flex gap-1.5">
              {row.map((key, c) => {
                const focused = at.r === r && at.c === c;
                const display = keyDisplay(key, shifted);
                return (
                  <button
                    key={`${r}-${c}-${key.action ?? key.type}`}
                    type="button"
                    data-osk-key={key.action ?? display}
                    data-focused={focused ? "true" : undefined}
                    className={`desktop-osk-key h-11 min-w-0 flex-1 cursor-pointer rounded-lg border font-[inherit] font-bold transition-colors ${
                      key.action ? "text-sm" : "text-[17px]"
                    } ${
                      focused
                        ? "border-accent bg-accent text-white shadow-[0_0_16px_color-mix(in_srgb,var(--accent)_45%,transparent)]"
                        : key.action === "done"
                          ? "border-accent/40 bg-accent/15 text-accent hover:bg-accent/25"
                          : "border-line bg-field text-strong hover:border-line-strong"
                    }`}
                    style={{ flexGrow: key.wide ?? 1 }}
                    onMouseMove={() => setAt({ r, c })}
                    onClick={() => pressKey(key)}
                  >
                    {display}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <footer className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 border-t border-line pt-2.5 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            {glyph("accept", 18)}
            {t({ message: "Type", comment: "Controller hint: what Confirm does on a text field" })}
          </span>
          <span className="inline-flex items-center gap-1.5">
            {glyph("secondary", 18, "Backspace")}
            {t({ message: "Delete", comment: "On-screen keyboard's controller hint: deletes the letter before the caret" })}
          </span>
          <span className="inline-flex items-center gap-1.5">
            {glyph("details", 18, "Space")}
            {t({ message: "Space", comment: "On-screen keyboard: the space bar, and the controller hint that types a space" })}
          </span>
          <span className="inline-flex items-center gap-1.5">
            {glyph("pagePrev", 18)}
            {shifted ? t`Lowercase` : t`Uppercase`}
          </span>
          <span className="inline-flex items-center gap-1.5">
            {glyph("menu", 18, "Enter")}
            {t({ message: "Done", comment: "On-screen keyboard: the key, and the controller hint, that finishes typing" })}
          </span>
          <span className="inline-flex items-center gap-1.5">
            {glyph("back", 18, "Escape")}
            {t`Cancel`}
          </span>
        </footer>
      </section>
    </div>
  );
}
