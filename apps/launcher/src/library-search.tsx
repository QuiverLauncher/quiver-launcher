import { startTransition, useEffect, useRef, useState, type MouseEventHandler, type MutableRefObject, type ReactNode, type Ref } from "react";
import { Search, X } from "lucide-react";
import { t } from "@lingui/core/macro";
import type { Entry } from "@quiverlauncher/api";
import type { LibraryItem } from "./store";

/** Debounce delay (ms) before a typed Library search query filters the full list/grid. */
export const LIBRARY_SEARCH_DEBOUNCE_MS = 150;

/**
 * Builds the pre-lowercased search haystack for one library entry so filtering
 * across hundreds of apps never reallocates strings or arrays while typing.
 */
export function buildSearchHaystack(entry: Pick<Entry, "projectName" | "games" | "tags">, item?: Pick<LibraryItem, "overrides">): string {
  const parts: string[] = [entry.projectName];
  for (const g of entry.games) parts.push(g.title);
  for (const tag of entry.tags) parts.push(tag);
  if (item?.overrides?.tags) {
    for (const tag of item.overrides.tags) parts.push(tag);
  }
  return parts.join(" ").toLowerCase();
}

/**
 * Isolated Library search field: keeps typed text in local state so every keystroke
 * paints immediately without re-rendering hundreds of library cards/rows, then
 * commits the query after `LIBRARY_SEARCH_DEBOUNCE_MS` inside a React transition.
 */
export function LibrarySearchInput({
  value,
  onCommit,
  liveValueRef,
  variant,
  placeholder,
  inputRef,
  inputClassName,
  labelClassName,
  activeClassName,
  inactiveClassName,
  onContextMenu,
  children,
}: {
  /** Committed search query owned by LibraryPage. */
  value: string;
  /** Commits the debounced query to LibraryPage (wrapped in startTransition). */
  onCommit: (next: string) => void;
  /** Always holds the latest untrimmed text even before the debounce timer fires (e.g. Save as playlist). */
  liveValueRef?: MutableRefObject<string>;
  variant: "bar" | "sidebar";
  placeholder: string;
  inputRef?: Ref<HTMLInputElement>;
  inputClassName: string;
  labelClassName: string;
  activeClassName: string;
  inactiveClassName: string;
  onContextMenu?: MouseEventHandler<HTMLLabelElement>;
  children?: ReactNode;
}) {
  const [text, setText] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const committed = useRef(value);
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;

  // Sync local input when `value` changes externally (e.g. Clear / reset).
  useEffect(() => {
    if (value !== committed.current) {
      committed.current = value;
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      setText(value);
      if (liveValueRef) liveValueRef.current = value;
    }
  }, [value, liveValueRef]);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const commitNow = (next: string) => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (next === committed.current) return;
    committed.current = next;
    startTransition(() => onCommitRef.current(next));
  };

  const handleChange = (next: string) => {
    setText(next);
    if (liveValueRef) liveValueRef.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      if (next === committed.current) return;
      committed.current = next;
      startTransition(() => onCommitRef.current(next));
    }, LIBRARY_SEARCH_DEBOUNCE_MS);
  };

  const handleClear = () => {
    setText("");
    if (liveValueRef) liveValueRef.current = "";
    commitNow("");
  };

  const isSidebar = variant === "sidebar";

  return (
    <label
      className={`${labelClassName} ${text ? activeClassName : inactiveClassName}`}
      onContextMenu={onContextMenu}
      onPointerDown={(e) => void ((e.target as Element).closest("button") && e.preventDefault())}
    >
      <Search size={isSidebar ? 15 : 16} className="shrink-0" />
      <input
        ref={inputRef}
        className={inputClassName}
        aria-label={t`Search your library`}
        placeholder={placeholder}
        value={text}
        onChange={(e) => handleChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commitNow(text);
          else if (e.key === "Escape" && text) {
            e.stopPropagation();
            handleClear();
          }
        }}
      />
      {text && (
        <button
          type="button"
          className={`search-clear grid shrink-0 place-items-center rounded-full text-muted hover:bg-field hover:text-strong focus-visible:bg-field focus-visible:text-strong ${
            isSidebar ? "size-[22px]" : "size-[26px]"
          }`}
          aria-label={t`Clear search`}
          onClick={handleClear}
        >
          <X size={isSidebar ? 13 : 14} />
        </button>
      )}
      {children}
    </label>
  );
}
