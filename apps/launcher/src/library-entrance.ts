import { windowBox } from "./zoom";

/**
 * The library coming into view (at the start, back from a page or from Discover): its banners slide down and fade in,
 * then a moment after its search bar's row, then a moment after that its cards one after another. Only what's on the
 * screen as it comes, and only once: cards drawn again just after (the catalog arriving) don't play it again.
 *
 * Started before the first picture of it is drawn (App.tsx's layout effect, or a MutationObserver's callback, both
 * before the page is painted), so nothing shows first and then moves. Script, not CSS: a CSS animation's clock ran on
 * while a large library was still being drawn, and its cards showed whole first.
 */
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const DROP: Keyframe[] = [
  { opacity: 0, transform: "translateY(-10px)" },
  // No opacity at the end: each part fades to its own, so a see-through card (Uninstalled transparency) lands see-through.
  { transform: "none" },
];
/** The same for the Single row layout's cards, by `translate`: their transform is the grown card's, and moves them aside. */
const DROP_ROW: Keyframe[] = [
  { opacity: 0, translate: "0 -10px" },
  { translate: "0 0" },
];
/** When each part starts, in ms: the banners, a moment later the search bar's row, a moment later the cards. */
const BANNERS = 0;
const BAR = 180;
const CARDS = 360;
/** Between one card and the next. */
const STEP = 45;

/** Plays it in `layer` as soon as the library's cards are there. Gives back a way to stop waiting. */
export function enterLibrary(layer: HTMLElement): () => void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  const played: Animation[] = [];
  const play = () => {
    const split = layer.querySelector<HTMLElement>(".library-split");
    if (split) {
      // Sidebar/List layout renders immediately with a crisp fade instead of holding the whole workspace blank for 360ms.
      played.push(split.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: 0, easing: EASE, fill: "none" }));
      return true;
    }
    const cards = [...layer.querySelectorAll<HTMLElement>(".library-grid > .entry-card")];
    if (!cards.length) return false;
    const { height, width } = windowBox();
    // On the screen across too: the Single row layout's cards run on past its side.
    const onScreen = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.bottom > 0 && r.top < height && r.right > 0 && r.left < width && r.width > 0;
    };
    const drop = (el: Element, delay: number) =>
      played.push(el.animate(el.parentElement?.closest(".bottom-row") ? DROP_ROW : DROP, { duration: 500, delay, easing: EASE, fill: "backwards" }));
    layer.querySelectorAll(".banner-slides, :not(.banner-slide) > .continue").forEach((el) => onScreen(el) && drop(el, BANNERS));
    layer.querySelectorAll(".playlists, .search-row").forEach((el) => onScreen(el) && drop(el, BAR));
    layer.querySelectorAll(".console-section > h2").forEach((el) => onScreen(el) && drop(el, CARDS));
    // Stop scanning once cards pass below the viewport (grid) or past the right edge (single row)
    // so off-screen `content-visibility: auto` cards aren't forced into layout.
    let n = 0;
    let seenOnScreen = false;
    const rowMode = Boolean(cards[0]?.parentElement?.closest(".bottom-row"));
    for (const card of cards) {
      const r = card.getBoundingClientRect();
      if (r.bottom > 0 && r.top < height && r.right > 0 && r.left < width && r.width > 0) {
        seenOnScreen = true;
        drop(card, CARDS + n++ * STEP);
      } else if (seenOnScreen && (rowMode ? r.left >= width : r.top >= height)) {
        break;
      }
    }
    return true;
  };
  if (play()) return () => {};
  // Not there yet (the library still loading): as soon as they are, before they're drawn.
  const watch = new MutationObserver(() => play() && stop());
  const giveUp = setTimeout(() => stop(), 4000);
  const stop = () => {
    watch.disconnect();
    clearTimeout(giveUp);
  };
  watch.observe(layer, { childList: true, subtree: true });
  return stop;
}
