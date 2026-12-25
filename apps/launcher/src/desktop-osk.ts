/**
 * Shared state bridge for the Desktop TV on-screen keyboard (`DesktopOsk.tsx`).
 * Kept React-free so `spatial.ts` can open the keypad on controller Confirm without pulling the view into startup.
 */

export type TextField = HTMLInputElement | HTMLTextAreaElement;

let activeField: TextField | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const fn of listeners) fn();
}

export function openDesktopOsk(field: TextField) {
  if (!field.isConnected || field.disabled || field.readOnly) return;
  activeField = field;
  notify();
}

export function closeDesktopOsk() {
  if (!activeField) return;
  activeField = null;
  notify();
}

export function getDesktopOskField(): TextField | null {
  return activeField;
}

export function subscribeDesktopOsk(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Updates a React-controlled `<input>` or `<textarea>` via its native value setter so `onChange` fires immediately. */
export function setFieldValue(field: TextField, next: string, commit = false) {
  if (!field.isConnected) return;
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(field, next);
  else field.value = next;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  if (commit) field.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Derives a short human-readable title and metadata from the target `<input>` / `<textarea>`. */
export function describeField(field: TextField, fallbackTitle: string) {
  const aria = field.getAttribute("aria-label")?.trim();
  const labelledBy = field.getAttribute("aria-labelledby");
  const labelledText = labelledBy
    ? labelledBy
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
        .filter(Boolean)
        .join(" ")
    : "";
  const forLabel = field.id ? document.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(field.id)}"]`)?.textContent?.trim() : "";
  const wrapLabel = field.closest("label")?.textContent?.trim();
  const placeholder = field.placeholder?.trim() || "";
  const title = aria || labelledText || forLabel || wrapLabel || placeholder || fallbackTitle;
  const masked = field instanceof HTMLInputElement && field.type === "password";
  return { title, placeholder, masked };
}
