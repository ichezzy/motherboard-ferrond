/**
 * The failing screen in the Rustling window – pure functions (no Foundry).
 *
 * The character's portrait is a picture on a monitor, cut into 40 bands. Every Corruption Point costs
 * four of them, from the bottom up: ten points (five at Stage 1, five at Stage 2) and the picture is lost.
 * Fresh losses are only torn sideways; the older a loss, the further it drifts and the more of it is gone.
 */
import { LAST_STAGE, MAX_POINTS, canMark } from "./rustling-rules.mjs";

export const BANDS = 40;
/** All boxes before the last stage. */
export const TOTAL_POINTS = (LAST_STAGE - 1) * MAX_POINTS;
const PER_POINT = BANDS / TOTAL_POINTS;

/** How many of the ten boxes are marked, over both stages. */
export const screenPosition = s => (s.stage >= LAST_STAGE ? TOTAL_POINTS : (s.stage - 1) * MAX_POINTS + s.points);

/** The same number for the same band, every time (0–1): the picture must not flicker between renders. */
const noise = n => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

/** The bands from top to bottom: { top %, shift % (the picture inside), move px, lost, gone, fresh }. */
export function screenBands(s, { fresh = false } = {}) {
  const isLast = s.stage >= LAST_STAGE;
  const pos = screenPosition(s);
  return Array.from({ length: BANDS }, (_, i) => {
    const slice = TOTAL_POINTS - 1 - Math.floor(i / PER_POINT); // 0 = the lowest slice
    const lost = isLast || slice < pos;
    const age = pos - 1 - slice; // 0 = lost with the latest point
    const reach = isLast ? 150 : 14 + age * 11;
    return {
      top: (i * 100) / BANDS,
      shift: -i * 100,
      move: lost ? Math.round((noise(i * 3 + 1) - 0.5) * 2 * reach) : 0,
      lost,
      gone: lost && noise(i * 7 + 5) < (isLast ? 0.6 : Math.min(0.62, age * 0.085)),
      fresh: Boolean(fresh) && lost && !isLast && age === 0
    };
  });
}

/** The ten boxes from top (Stage 2, point 5) to bottom (Stage 1, point 1). Only the current stage's can be used. */
export function screenCells(s) {
  return Array.from({ length: TOTAL_POINTS }, (_, k) => {
    const i = TOTAL_POINTS - 1 - k;
    const stage = Math.floor(i / MAX_POINTS) + 1;
    const n = (i % MAX_POINTS) + 1;
    const past = stage < s.stage;
    const here = stage === s.stage;
    return {
      stage,
      n,
      past,
      here,
      filled: past || (here && n <= s.points),
      next: here && n === s.points + 1 && canMark(s),
      last: here && n === s.points
    };
  });
}
