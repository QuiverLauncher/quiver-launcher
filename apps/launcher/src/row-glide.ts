// A row's side-to-side scroll, snappier than the browser's own smooth scroll: quick to start, easing gently into place
// (ease-out quint). A second slide while one runs carries on from where the first was going.

const GLIDE_MS = 380;
const ease = (p: number) => 1 - (1 - p) ** 5;
const gliding = new WeakMap<HTMLElement, { to: number; frame: number; snap: string; stop: () => void }>();

export function glideBy(el: HTMLElement, by: number) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return el.scrollBy({ left: by, behavior: "auto" });
  const prior = gliding.get(el);
  const snap = prior ? prior.snap : el.style.scrollSnapType;
  if (prior) {
    cancelAnimationFrame(prior.frame);
    prior.stop();
  }
  const from = el.scrollLeft;
  const to = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, (prior?.to ?? from) + by));
  // The row's snapping would pull against each step of the glide: off while it moves.
  el.style.scrollSnapType = "none";
  const finish = () => {
    const cur = gliding.get(el);
    if (cur) {
      cancelAnimationFrame(cur.frame);
      cur.stop();
      gliding.delete(el);
    }
    el.style.scrollSnapType = snap;
  };
  const onUser = () => finish();
  const stop = () => {
    el.removeEventListener("wheel", onUser);
    el.removeEventListener("touchstart", onUser);
    el.removeEventListener("pointerdown", onUser);
  };
  el.addEventListener("wheel", onUser, { passive: true, once: true });
  el.addEventListener("touchstart", onUser, { passive: true, once: true });
  el.addEventListener("pointerdown", onUser, { passive: true, once: true });
  const start = performance.now();
  const step = (now: number) => {
    const p = Math.max(0, Math.min(1, (now - start) / GLIDE_MS));
    el.scrollLeft = from + (to - from) * ease(p);
    if (p < 1) gliding.set(el, { to, frame: requestAnimationFrame(step), snap, stop });
    else finish();
  };
  gliding.set(el, { to, frame: requestAnimationFrame(step), snap, stop });
}
