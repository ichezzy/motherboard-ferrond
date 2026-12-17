/**
 * Rustling Transformation – the rules as plain data and pure functions (no Foundry).
 * Source: the vault note "Rustling Transformation (DH)", version 12, and the printed Rustling sheet.
 *
 * Blue Static has three stages. Corruption Points fill five boxes; at 5 the character finishes the
 * action and its boosts, then advances one stage and clears the boxes. Stages never decrease.
 * Stage 3 is the last action (Blaze of Glory); after it the character is no longer playable.
 */

export const MAX_POINTS = 5;
export const LAST_STAGE = 3;

/** Per stage: boosts on a successful Cyware Roll, and the Fear Die results that mark a point at a long rest. */
export const RUSTLING_STAGES = {
  1: { boosts: 1, restUpTo: 3 },
  2: { boosts: 2, restUpTo: 6 },
  3: { boosts: 0, restUpTo: 0 }
};

export const BOOSTS = ["power", "reach", "speed"];

const clampInt = (value, min, max, fallback) => {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** A maintenance entry: who removed the point and when (a date text, as written on the sheet). */
function cleanMaintenance(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter(e => e && typeof e === "object")
    .map(e => ({
      by: String(e.by ?? "").replace(/\s+/g, " ").trim().slice(0, 40),
      date: String(e.date ?? "").trim().slice(0, 30)
    }))
    .slice(-20);
}

/** The stored state of a character, cleaned. Not a Rustling until the GM switches it on. */
export function cleanRustling(raw) {
  const state = raw && typeof raw === "object" ? raw : {};
  const stage = clampInt(state.stage, 1, LAST_STAGE, 1);
  return {
    active: Boolean(state.active),
    stage,
    // Stage 3 has no boxes left to fill.
    points: stage === LAST_STAGE ? 0 : clampInt(state.points, 0, MAX_POINTS, 0),
    overdriveUsed: Boolean(state.overdriveUsed),
    // Overdrive was used and the next action roll is the Cyware Roll.
    cywareArmed: stage < LAST_STAGE && Boolean(state.cywareArmed),
    // A long rest was taken: the Fear Die (d12) waits to be rolled. Stage 3 has no rest roll.
    restRollDue: stage < LAST_STAGE && Boolean(state.restRollDue),
    maintenance: cleanMaintenance(state.maintenance)
  };
}

/** Can one more point be marked? (Not at 5 – then the character advances first – and not at Stage 3.) */
export const canMark = s => s.stage < LAST_STAGE && s.points < MAX_POINTS;

/** At 5 points the character advances (once the action and its boosts are done). */
export const canAdvance = s => s.stage < LAST_STAGE && s.points >= MAX_POINTS;

export function markPoint(s) {
  if (!canMark(s)) return s;
  return { ...s, points: s.points + 1 };
}

/** One stage up, all boxes cleared. */
export function advance(s) {
  if (!canAdvance(s)) return s;
  return { ...s, stage: s.stage + 1, points: 0 };
}

/** Maintenance: a Backsplicer removes 1 point and the sheet gets a stamp. */
export function maintain(s, by, date) {
  if (s.points <= 0) return s;
  return { ...s, points: s.points - 1, maintenance: cleanMaintenance([...s.maintenance, { by, date }]) };
}

/** Long rest: does this Fear Die result (d12) mark a point at this stage? */
export function restMarks(stage, result) {
  const upTo = RUSTLING_STAGES[stage]?.restUpTo ?? 0;
  return result >= 1 && result <= upTo;
}

/** Does a long rest bring a Fear Die roll? Only for a Rustling before Stage 3 (the netshadow is checked by the caller). */
export const canRestRoll = s => s.active && s.stage < LAST_STAGE;

/** After a long rest: the Fear Die is due (or, by the GM, taken back). */
export function setRestDue(s, due) {
  if (due && !canRestRoll(s)) return s;
  return { ...s, restRollDue: Boolean(due) };
}

/**
 * The Fear Die after a long rest (result 1–12). On 1–3 at Stage 1 or 1–6 at Stage 2 it marks a point –
 * unless all five boxes are full (then the character advances first and nothing more is marked).
 */
export function restOutcome(s, result) {
  const hits = restMarks(s.stage, result);
  let next = { ...s, restRollDue: false };
  let marked = false;
  if (hits && canMark(next)) {
    next = markPoint(next);
    marked = true;
  }
  return { state: next, hits, marked, blocked: hits && !marked, upTo: RUSTLING_STAGES[s.stage]?.restUpTo ?? 0, advanceDue: canAdvance(next) };
}

/** Boosts a successful Cyware Roll gives at this stage. */
export const boostsAt = stage => RUSTLING_STAGES[stage]?.boosts ?? 0;

/**
 * The five boxes for the sheet: filled up to the points. Clicking the next empty box marks one;
 * the GM may also clear the last filled one.
 */
export function pointBoxes(s) {
  return Array.from({ length: MAX_POINTS }, (_, i) => ({
    n: i + 1,
    filled: i < s.points,
    next: i === s.points && canMark(s),
    last: i === s.points - 1
  }));
}

/** Overdrive: once per scene, before an action roll. Not at Stage 3 (the last action can't be pushed). */
export const canOverdrive = s => s.active && s.stage < LAST_STAGE && !s.overdriveUsed && !s.cywareArmed;

export function armOverdrive(s) {
  if (!canOverdrive(s)) return s;
  return { ...s, overdriveUsed: true, cywareArmed: true };
}

/** Taken back before the roll: Overdrive was not used after all. */
export function disarmOverdrive(s) {
  if (!s.cywareArmed) return s;
  return { ...s, overdriveUsed: false, cywareArmed: false };
}

/** A new scene: Overdrive can be used again. */
export const newScene = s => ({ ...s, overdriveUsed: false, cywareArmed: false });

/**
 * What a Cyware Roll does. roll = { isCritical, withFear, success } – success is undefined when the
 * Difficulty is not known (the player then decides).
 *   Blue Static     – with Fear: mark 1 Corruption Point, whether you succeed or fail.
 *   Violent Override – with Fear at Stage 2; also on the roll that first brings you to Stage 2.
 *   Boosts          – on a success: 1 at Stage 1, 2 at Stage 2.
 */
export function cywareOutcome(s, roll) {
  const fear = Boolean(roll.withFear) && !roll.isCritical;
  let next = { ...s, cywareArmed: false };
  let marked = false;
  if (fear && canMark(next)) {
    next = markPoint(next);
    marked = true;
  }
  const success = roll.isCritical ? true : roll.success;
  return {
    state: next,
    marked,
    success,
    violent: fear && (next.stage >= 2 || next.points >= MAX_POINTS),
    boosts: success === false ? 0 : boostsAt(s.stage),
    successKnown: typeof success === "boolean",
    advanceDue: canAdvance(next)
  };
}
