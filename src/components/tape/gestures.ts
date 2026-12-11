// Shared swipe rules for the feed (up/down) and the pane switcher (left/right). Numbers follow Android's
// ViewPager, Swiper and use-gesture (see PLAN-cesto.md, "Gestures").

/** Movement before a gesture picks its direction (Android touch slop ≈ 8dp; Embla/Ionic 10px). */
export const SLOP = 10;
/** Sideways only when the movement is at least this many times more sideways than vertical (ViewPager's 2:1). */
export const SIDEWAYS_RATIO = 2;
/** Touches that start this close to the left or right edge belong to iOS (back swipe), not to us. */
export const EDGE = 20;
/** A flick: fast enough, far enough and short enough. */
export const FLICK = { velocity: 500, distance: 25, ms: 250 }; // px/s, px, ms

/** The direction a gesture locked to, once it has moved past the slop. */
export function lockAxis(dx: number, dy: number): "x" | "y" | null {
  if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return null;
  return Math.abs(dx) > Math.abs(dy) * SIDEWAYS_RATIO ? "x" : "y";
}

/** Whether a finished drag turns the page: a long drag (`share` of the page) or a flick. */
export function turnsPage(offset: number, velocity: number, ms: number, page: number, share: number) {
  if (Math.abs(offset) >= page * share) return true;
  return Math.abs(velocity) >= FLICK.velocity && Math.abs(offset) >= FLICK.distance && ms <= FLICK.ms && Math.sign(velocity) === Math.sign(offset);
}

// How many fingers are down right now (a second finger cancels a swipe).
let fingers = 0;
let multiTouch = false;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") return;
    fingers += 1;
    if (fingers > 1) multiTouch = true;
  }, { capture: true, passive: true });
  const up = (e: PointerEvent) => {
    if (e.pointerType === "mouse") return;
    fingers = Math.max(0, fingers - 1);
    if (fingers === 0) setTimeout(() => (multiTouch = false), 0);
  };
  window.addEventListener("pointerup", up, { capture: true, passive: true });
  window.addEventListener("pointercancel", up, { capture: true, passive: true });
}
/** True if more than one finger touched during the current gesture. */
export const wasMultiTouch = () => multiTouch;

/** Touches starting in the iOS home-indicator strip or at the side edges are left to the system. */
export function inSystemZone(x: number, y: number, horizontal: boolean) {
  const bottom = typeof window !== "undefined" ? window.innerHeight - 34 : Infinity;
  if (y >= bottom) return true;
  if (!horizontal) return false;
  const width = typeof window !== "undefined" ? window.innerWidth : Infinity;
  return x <= EDGE || x >= width - EDGE;
}
