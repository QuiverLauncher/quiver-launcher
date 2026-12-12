/**
 * Tooltips for anything with `data-tip`: a rounded box with its text, below it (above where there's no room), after the
 * pointer rests on it a moment or the keys or a controller move to it. One box for the page, on top of everything, so
 * a menu that scrolls doesn't cut it off. Gone as the pointer or focus leaves, or on a press or a scroll.
 */
import { t } from "@lingui/core/macro";
import { zoom } from "./zoom";

/** Icons a tooltip can start with (data-tip-icon), as lucide-react draws them. */
const ICONS: Record<string, string> = {
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  install: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  // A folder in My installation's path (lucide's folder-open).
  folder: '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
  // An app's author on its info page: verified (lucide's badge-check), or not (its circle-help).
  verified: '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m9 12 2 2 4-4"/>',
  unverified: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  // The library layouts', before "Grid layout" and the like: List's as its list icon, or as the top bar's panel.
  // Releases' filter pills (detail.tsx): lucide's circle-check, flask-conical, moon, clock-arrow-up and layers.
  "release-stable": '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7"/><path d="m7.5 4.27 9 5.15"/>',
  "release-beta": '<path d="M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2"/><path d="M6.453 15h11.094"/><path d="M8.5 2h7"/>',
  "release-nightly": '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  "release-latest": '<path d="M13.228 21.925A10 10 0 1 1 21.994 12.338"/><path d="M12 6v6l1.562.781"/><path d="m14 18 4-4 4 4"/><path d="M18 22v-8"/>',
  "release-group": '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/>',
  "release-platform": '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="m9 10 2 2 4-4"/><path d="M12 17v4"/><path d="M8 21h8"/>',
  "release-verified": '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  // Words marked in a rich tooltip (data-tip-marks): lucide's clock, settings, ban and eye-off.
  "mark-clock": '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  "mark-settings": '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  "mark-ban": '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  "mark-hidden": '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
  "layout-sidebar": '<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>',
  "layout-panel": '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>',
  "layout-grid": '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  "layout-row": '<line x1="6" x2="10" y1="12" y2="12"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="15" x2="15.01" y1="13" y2="13"/><line x1="18" x2="18.01" y1="11" y2="11"/><rect width="20" height="12" x="2" y="6" rx="2"/>',
};
/** Icons a tooltip can have in its words (data-tip-inline), with words after them (data-tip-after): the Library look layouts'. */
const INLINE_ICONS: Record<string, string> = {
  global: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  sidebar: '<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>',
  grid: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  row: '<line x1="6" x2="10" y1="12" y2="12"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="15" x2="15.01" y1="13" y2="13"/><line x1="18" x2="18.01" y1="11" y2="11"/><rect width="20" height="12" x="2" y="6" rx="2"/>',
};
/** A layout's icon in a tooltip is for its custom settings: the blue dot its button has, at its top right. */
const CUSTOM_DOT = '<circle cx="22" cy="2" r="3.5" fill="var(--accent)" stroke="none"/>';
for (const name of ["sidebar", "grid", "row"]) INLINE_ICONS[name] += CUSTOM_DOT;
// Without the dot: a layout a section doesn't apply to ("Section doesn't apply to (grid) Grid layout").
INLINE_ICONS["plain-sidebar"] = INLINE_ICONS.sidebar.replace(CUSTOM_DOT, "");
INLINE_ICONS["plain-grid"] = INLINE_ICONS.grid.replace(CUSTOM_DOT, "");
INLINE_ICONS["plain-row"] = INLINE_ICONS.row.replace(CUSTOM_DOT, "");
const icon = (name: string) => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? INLINE_ICONS[name]}</svg>`;

/**
 * A library card under the pointer: its tooltip says what a click on it does, with its icon, as the grid's Click card
 * has it (view.ts's click-play, click-none): its app page, Play or Install, or nothing (no tooltip). Its buttons have their own.
 */
function cardTip(target: EventTarget | null) {
  if (!(target instanceof Element)) return;
  const open = target.closest<HTMLElement>(".library-grid .library-tile .card-open");
  if (!open) return;
  const grid = open.closest(".library-grid");
  const card = open.closest<HTMLElement>(".library-tile");
  // Card by card: ignore hover: a card not picked says nothing, a click only picking it (group-row.tsx).
  const unpicked = !!card && document.documentElement.hasAttribute("data-hover-pick-off") && !!card.closest(".group-row") && !card.hasAttribute(card.closest(".bottom-row") ? "data-grown" : "data-focus");
  const [tip, icon] =
    !grid || !card || unpicked || grid.classList.contains("click-none") || card.closest("[data-ticking]")
      ? [undefined, undefined]
      : grid.classList.contains("click-play")
        ? card.dataset.installed === "true"
          ? [t({ message: "Play", comment: "Tooltip on a library card when a click on it plays the app" }), "play"]
          : [t({ message: "Install", comment: "Tooltip on a library card when a click on it installs the app" }), "install"]
        : [t({ message: "App page", comment: "Tooltip on a library card when a click on it opens the app's page" }), "info"];
  // Changed only where it's different: an attribute set again, even to the same, restyles more than the card.
  if (open.dataset.tip !== tip) tip === undefined ? delete open.dataset.tip : (open.dataset.tip = tip);
  if (open.dataset.tipIcon !== icon) icon === undefined ? delete open.dataset.tipIcon : (open.dataset.tipIcon = icon);
}

const DELAY = 450;
/** A mouse, its right button filled in: for a tooltip's right-click line. */
const MOUSE = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 2v8H5"/><path d="M12 2.5a6.5 6.5 0 0 1 6.5 6.5v1H12z" fill="currentColor" stroke="none"/></svg>';
/** A mouse, its left button filled in: for a tooltip's click line. */
/** A bin: before a tooltip's line that deletes (data-tip-danger2), the line red. */
const TRASH = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>';
const MOUSE_LEFT = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 2v8h7"/><path d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5v1H12z" fill="currentColor" stroke="none"/></svg>';

export function startTooltips() {
  /**
   * The one box, made once with all its parts and kept on the page, hidden between tooltips: only its words change and
   * its parts show or hide. Putting a new box (with its icons) on the page each time made the browser restyle every
   * card that a :has() rule looks inside, as the pointer went from card to card (docs/ui-performance.md).
   */
  let box: HTMLDivElement | null = null;
  let parts: {
    icons: Record<string, SVGElement>;
    text: HTMLSpanElement;
    inline: Record<string, SVGElement>;
    after: HTMLSpanElement;
    layouts: { name: "sidebar" | "grid" | "row"; el: HTMLDivElement; words: HTMLSpanElement }[];
    lines: { el: HTMLDivElement; mouse: SVGElement; left: SVGElement; key: HTMLSpanElement; trash: SVGElement; does: HTMLSpanElement }[];
    desc: HTMLDivElement;
  } | null = null;
  const svg = (html: string) => {
    const holder = document.createElement("span");
    holder.innerHTML = html;
    return holder.firstElementChild as SVGElement;
  };
  /** Words that can have one word in them marked (the blue "Custom" with its dot): before it, the word, after it. */
  const markable = () => {
    const el = document.createElement("span");
    const mark = Object.assign(document.createElement("span"), { className: "tip-custom" });
    mark.append("");
    mark.style.display = "none";
    el.append("", mark, "");
    return el;
  };
  const made = () => {
    if (box && parts) return { box, parts };
    box = Object.assign(document.createElement("div"), { className: "fluent-tooltip" });
    box.setAttribute("role", "tooltip");
    box.style.visibility = "hidden";
    const main = Object.assign(document.createElement("div"), { className: "tip-main" });
    const icons = Object.fromEntries(
      Object.keys(ICONS).map((name) => {
        const el = svg(icon(name));
        el.style.display = "none";
        return [name, el];
      }),
    );
    const text = markable();
    const inline = Object.fromEntries(
      Object.keys(INLINE_ICONS).map((name) => {
        const el = svg(icon(name));
        el.style.display = "none";
        return [name, el];
      }),
    );
    const after = markable();
    after.style.display = "none";
    main.append(...Object.values(icons), text, ...Object.values(inline), after);
    // A sentence under it, saying more (data-tip-desc).
    const desc = Object.assign(document.createElement("div"), { className: "tip-desc" });
    desc.style.display = "none";
    desc.append("");
    box.append(main, desc);
    // The library layouts, a row each, with their icons (data-tip-layouts, data-tip-layouts-off): Global's, which it's for.
    const layouts = (["sidebar", "grid", "row"] as const).map((name) => {
      const el = Object.assign(document.createElement("div"), { className: "tip-layout" });
      el.style.display = "none";
      const words = Object.assign(document.createElement("span"), { className: "tip-layout-name" });
      words.append("");
      el.append(svg(icon(`plain-${name}`)), words);
      box?.append(el);
      return { name, el, words };
    });
    const lines = [0, 1].map(() => {
      const el = Object.assign(document.createElement("div"), { className: "tip-hint" });
      el.style.display = "none";
      const mouse = svg(MOUSE);
      const left = svg(MOUSE_LEFT);
      const key = Object.assign(document.createElement("span"), { className: "tip-key" });
      const does = markable();
      key.append("");
      const trash = svg(TRASH);
      trash.setAttribute("class", "tip-trash");
      el.append(mouse, left, key, trash, does);
      box?.append(el);
      return { el, mouse, left, key, trash, does };
    });
    parts = { icons, text, inline, after, layouts, lines, desc };
    document.body.append(box);
    return { box, parts };
  };
  // Words changed in their own text, never a new one put in: anything put on the page has the browser look again at
  // every card a :has() rule looks inside.
  const say = (el: HTMLElement, words: string) => {
    const text = el.firstChild instanceof Text ? el.firstChild : el.appendChild(document.createTextNode(""));
    if (text.data !== words) text.data = words;
  };
  // A rich description (data-tip-marks): a sentence a paragraph, an empty line between them; each phrase the marks
  // name (a JSON list of [phrase, icon or ""]) bold where it's found, with its icon before it.
  const sayRich = (el: HTMLElement, words: string, marks: string) => {
    if (el.dataset.rich === words + marks) return;
    el.dataset.rich = words + marks;
    let list: [string, string][] = [];
    try {
      list = JSON.parse(marks) as [string, string][];
    } catch {
      /* None. */
    }
    const lines = words.split(/(?<=[.。！？!?])\s+/).filter(Boolean);
    el.replaceChildren(
      ...lines.map((line) => {
        const p = Object.assign(document.createElement("p"), { className: "tip-desc-line" });
        let rest = line;
        while (rest) {
          const found = list
            .map(([phrase, mark]) => ({ phrase, mark, at: rest.toLowerCase().indexOf(phrase.toLowerCase()) }))
            .filter((m) => m.phrase && m.at >= 0)
            .sort((a, b) => a.at - b.at)[0];
          if (!found) {
            p.append(rest);
            break;
          }
          p.append(rest.slice(0, found.at));
          const strong = document.createElement("strong");
          if (found.mark && ICONS[found.mark]) {
            const holder = document.createElement("span");
            holder.className = "tip-mark-icon";
            holder.innerHTML = icon(found.mark);
            strong.append(holder);
          }
          strong.append(rest.slice(found.at, found.at + found.phrase.length));
          p.append(strong);
          rest = rest.slice(found.at + found.phrase.length);
        }
        return p;
      }),
    );
  };
  // Words in a markable(): `word` (any case) marked where it's in them.
  const sayMarked = (el: HTMLElement, words: string, word?: string) => {
    const [before, mark, rest] = el.childNodes as unknown as [Text, HTMLElement, Text];
    const at = word ? words.toLowerCase().indexOf(word.toLowerCase()) : -1;
    const [a, b, c] = at < 0 || !word ? [words, "", ""] : [words.slice(0, at), words.slice(at, at + word.length), words.slice(at + word.length)];
    if (before.data !== a) before.data = a;
    say(mark, b);
    shownIf(mark, at >= 0);
    if (rest.data !== c) rest.data = c;
  };
  const shownIf = (el: Element, on: boolean) => {
    const display = on ? "" : "none";
    if ((el as HTMLElement).style.display !== display) (el as HTMLElement).style.display = display;
  };

  let timer = 0;
  let shown: Element | null = null;

  // On the page from the start, hidden: never put there as the pointer moves.
  made();

  const hide = () => {
    window.clearTimeout(timer);
    shown = null;
    if (box && box.style.visibility !== "hidden") box.style.visibility = "hidden";
  };

  const show = (el: HTMLElement) => {
    const text = el.dataset.tip;
    if (!text || !el.isConnected) return;
    const { box, parts } = made();
    // A layout's custom settings (data-tip-custom): the word Custom in its words bright blue, with the dot after it.
    const custom = "tipCustom" in el.dataset ? t({ message: "Custom", comment: "Marked in tooltips about a library layout's own settings: the word as Custom settings and Toggle between Custom and Global have it" }) : undefined;
    sayMarked(parts.text, text, custom);
    // Its colour (data-tip-tone): green for good news (an author verified), grey for none.
    if ((box.dataset.tone ?? "") !== (el.dataset.tipTone ?? "")) el.dataset.tipTone ? (box.dataset.tone = el.dataset.tipTone) : delete box.dataset.tone;
    // An icon before its words (data-tip-icon): a card's Play, Install or App page.
    for (const [name, svg] of Object.entries(parts.icons)) shownIf(svg, el.dataset.tipIcon === name);
    // An icon in its words, with words after it (data-tip-inline, data-tip-after): "Grid layout uses: (globe) Global settings".
    for (const [name, svg] of Object.entries(parts.inline)) shownIf(svg, el.dataset.tipInline === name);
    sayMarked(parts.after, el.dataset.tipAfter ?? "", custom);
    shownIf(parts.after, Boolean(el.dataset.tipAfter));
    // A folder's path (data-tip-path): the whole of it under the words, grey, its last folder light blue.
    if (el.dataset.tipPath !== undefined) {
      const path = el.dataset.tipPath;
      const cut = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/")) + 1;
      parts.desc.replaceChildren(
        Object.assign(document.createElement("span"), { className: "tip-path-head", textContent: path.slice(0, cut) }),
        Object.assign(document.createElement("span"), { className: "tip-path-last", textContent: path.slice(cut) }),
      );
    } else if (el.dataset.tipMarks !== undefined) sayRich(parts.desc, el.dataset.tipDesc ?? "", el.dataset.tipMarks);
    else {
      if (parts.desc.firstElementChild) parts.desc.replaceChildren();
      say(parts.desc, el.dataset.tipDesc ?? "");
    }
    shownIf(parts.desc, Boolean(el.dataset.tipDesc || el.dataset.tipPath));
    // A row for each layout listed, the ones it isn't for in red.
    const on = (el.dataset.tipLayouts ?? "").split(",");
    const off = (el.dataset.tipLayoutsOff ?? "").split(",");
    for (const row of parts.layouts) {
      shownIf(row.el, on.includes(row.name) || off.includes(row.name));
      if (row.el.classList.contains("off") !== off.includes(row.name)) row.el.classList.toggle("off", off.includes(row.name));
      say(row.words, row.name === "sidebar" ? t({ message: "List layout", comment: "Tooltip on a library layout's button: after its icon" }) : row.name === "grid" ? t({ message: "Grid layout", comment: "Tooltip on a library layout's button: after its icon" }) : t({ message: "Simple layout", comment: "Tooltip on a library layout's button: after its icon" }));
    }
    // A line with a mouse, what to press and what it does (data-tip-key, data-tip-hint): Right-click, On / off. Its
    // mouse's left button filled in with data-tip-mouse="left"; a second line, right-click's, with data-tip-key2 and data-tip-hint2.
    const said = [
      el.dataset.tipKey && el.dataset.tipHint ? { left: el.dataset.tipMouse === "left", key: el.dataset.tipKey, does: el.dataset.tipHint, danger: false } : null,
      el.dataset.tipKey2 && el.dataset.tipHint2 ? { left: false, key: el.dataset.tipKey2, does: el.dataset.tipHint2, danger: "tipDanger2" in el.dataset } : null,
    ].filter((x) => x !== null);
    parts.lines.forEach((line, i) => {
      const it = said[i];
      shownIf(line.el, Boolean(it));
      if (!it) return;
      shownIf(line.mouse, !it.left);
      shownIf(line.left, it.left);
      say(line.key, it.key);
      shownIf(line.trash, it.danger);
      if (line.el.classList.contains("danger") !== it.danger) line.el.classList.toggle("danger", it.danger);
      sayMarked(line.does, it.does, custom);
    });
    // Hidden, not taken off the page, between tooltips (visibility, not display): showing it restyles only itself.
    box.style.visibility = "";
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) box.animate([{ opacity: 0, transform: "translateY(3px)" }, { opacity: 1, transform: "none" }], { duration: 120, easing: "ease-out" });
    // The element's box is on the screen; the tooltip's place is in the page's pixels (zoom.ts).
    const z = zoom();
    const r = el.getBoundingClientRect();
    const [w, h] = [box.offsetWidth, box.offsetHeight];
    const [vw, vh] = [window.innerWidth / z, window.innerHeight / z];
    const below = r.bottom / z + 8;
    const top = below + h > vh - 8 ? r.top / z - h - 8 : below;
    const left = Math.max(8, Math.min(r.left / z + r.width / z / 2 - w / 2, vw - w - 8));
    box.style.left = `${left}px`;
    box.style.top = `${Math.max(8, top)}px`;
    shown = el;
  };

  const soon = (el: HTMLElement | null) => {
    // Onto nothing with a tooltip: one still waiting to show (the card's, the pointer gone onto its button) never does.
    if (el && el === shown) return;
    hide();
    if (el) timer = window.setTimeout(() => show(el), DELAY);
  };

  // On the library (and the menus that open over it), a plain title becomes one of these: its text moves to data-tip,
  // the browser's own square one no longer showing. What it named stays named, as its label where it had none.
  // The library showing: kept mounted under a page (App.tsx), it's hidden then, and that page's titles stay its own.
  const library = () => {
    const bar = document.querySelector("main .library-bar");
    return Boolean(bar && !bar.closest("[hidden]"));
  };
  const adopt = (target: EventTarget | null) => {
    if (!(target instanceof Element) || !library()) return;
    const el = target.closest<HTMLElement>("[title]");
    // Not a page over it, nor a field, whose title is a hint (a path…) rather than its name.
    if (!el || el.closest(".page-layer") || el.matches("input, select, textarea")) return;
    if (!(el.closest("main") || el.closest(".menu, [role='menu'], [role='dialog']"))) return;
    // A card's ⋯: what it is ("More options"), not its name for a screen reader (the app's, then "menu").
    const text = el.matches(".library-tile .tile-overlay .menu-button")
      ? t({ message: "More options", comment: "Tooltip on a library card's ⋯ button, which opens the app's menu" })
      : el.getAttribute("title");
    el.removeAttribute("title");
    if (!text) return;
    el.dataset.tip = text;
    if (!el.hasAttribute("aria-label") && !el.textContent?.trim()) el.setAttribute("aria-label", text);
  };
  // A library card's buttons without a tooltip of their own (Play, Install…): what they say, as one.
  const named = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLElement>(".library-tile .tile-overlay button");
    // Named here before (data-tip-named): again, as its words change (Play, Installing…).
    if (!button || button.hasAttribute("title") || (button.dataset.tip && !button.dataset.tipNamed)) return;
    // Its ⋯: what it is, not its name for a screen reader (the app's, then "menu"). Else its words.
    const text = button.matches(".menu-button")
      ? t({ message: "More options", comment: "Tooltip on a library card's ⋯ button, which opens the app's menu" })
      : button.getAttribute("aria-label") || button.innerText.replace(/\s+/g, " ").trim();
    if (text) Object.assign(button.dataset, { tip: text, tipNamed: "" });
  };
  const tipped = (target: EventTarget | null) => (adopt(target), named(target), target instanceof Element ? target.closest<HTMLElement>("[data-tip]") : null);
  document.addEventListener("pointerover", (e) => (cardTip(e.target), soon(tipped(e.target))), true);
  document.addEventListener("pointerout", (e) => {
    const to = tipped(e.relatedTarget);
    if (to !== tipped(e.target)) soon(to);
  }, true);
  // Not a library card's own (App page, Play…) as a controller or the keys pick it: that's what a click on it does.
  document.addEventListener("focusin", (e) => soon(e.target instanceof Element && e.target.matches(".library-tile .card-open") ? null : tipped(e.target)), true);
  document.addEventListener("focusout", () => hide(), true);
  document.addEventListener("pointerdown", hide, true);
  document.addEventListener("scroll", hide, true);
  window.addEventListener("blur", hide);
}
