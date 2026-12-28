import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanRustling, canMark, canAdvance, markPoint, advance, maintain, restMarks, boostsAt, pointBoxes, MAX_POINTS,
  canOverdrive, armOverdrive, disarmOverdrive, newScene, cywareOutcome, canRestRoll, setRestDue, restOutcome
} from "../scripts/rustling-rules.mjs";
import { BANDS, screenBands, screenCells, screenPosition } from "../scripts/rustling-screen.mjs";

test("a stored state is cleaned; nobody is a Rustling until switched on", () => {
  assert.deepEqual(cleanRustling(undefined), { active: false, stage: 1, points: 0, overdriveUsed: false, cywareArmed: false, restRollDue: false, maintenance: [] });
  const s = cleanRustling({ active: 1, stage: 9, points: -3, maintenance: [{ by: "  Cell  ", date: "15.12.2026" }, null] });
  assert.equal(s.active, true);
  assert.equal(s.stage, 3);
  assert.equal(s.points, 0);
  assert.deepEqual(s.maintenance, [{ by: "Cell", date: "15.12.2026" }]);
  assert.equal(cleanRustling({ stage: 2, points: 12 }).points, MAX_POINTS);
  // Stage 3 has no boxes.
  assert.equal(cleanRustling({ stage: 3, points: 4 }).points, 0);
});

test("five points, then advance: one stage up, boxes cleared, never down", () => {
  let s = cleanRustling({ active: true });
  for (let i = 0; i < 5; i++) s = markPoint(s);
  assert.equal(s.points, 5);
  assert.equal(canMark(s), false);
  assert.equal(markPoint(s), s);
  assert.equal(canAdvance(s), true);
  s = advance(s);
  assert.deepEqual([s.stage, s.points], [2, 0]);
  assert.equal(advance(s), s, "advancing needs 5 points");
  for (let i = 0; i < 5; i++) s = markPoint(s);
  s = advance(s);
  assert.deepEqual([s.stage, s.points], [3, 0]);
  assert.equal(canMark(s), false, "Stage 3: no boxes left");
  assert.equal(canAdvance(cleanRustling({ stage: 3, points: 5 })), false);
});

test("maintenance removes one point and leaves a stamp", () => {
  const s = maintain(cleanRustling({ active: true, points: 3 }), "Cell", "15.12.2026");
  assert.equal(s.points, 2);
  assert.deepEqual(s.maintenance, [{ by: "Cell", date: "15.12.2026" }]);
  const none = cleanRustling({ active: true });
  assert.equal(maintain(none, "Cell", "x"), none, "nothing to remove");
});

test("long rest: the Fear Die marks on 1–3 at Stage 1, 1–6 at Stage 2", () => {
  assert.deepEqual([1, 3, 4].map(r => restMarks(1, r)), [true, true, false]);
  assert.deepEqual([1, 6, 7, 12].map(r => restMarks(2, r)), [true, true, false, false]);
  assert.equal(restMarks(3, 1), false);
});

test("boosts per stage", () => {
  assert.deepEqual([1, 2, 3].map(boostsAt), [1, 2, 0]);
});

test("the five boxes: filled, the next one, the last marked one", () => {
  const boxes = pointBoxes(cleanRustling({ points: 2 }));
  assert.deepEqual(boxes.map(b => [b.filled, b.next, b.last]), [
    [true, false, false], [true, false, true], [false, true, false], [false, false, false], [false, false, false]
  ]);
  assert.equal(pointBoxes(cleanRustling({ points: 5 })).some(b => b.next), false);
});

test("Overdrive: once per scene, not at Stage 3; taking it back frees it again", () => {
  const s = cleanRustling({ active: true });
  assert.equal(canOverdrive(s), true);
  const armed = armOverdrive(s);
  assert.deepEqual([armed.overdriveUsed, armed.cywareArmed], [true, true]);
  assert.equal(canOverdrive(armed), false);
  assert.equal(armOverdrive(armed), armed);
  assert.deepEqual([disarmOverdrive(armed).overdriveUsed, disarmOverdrive(armed).cywareArmed], [false, false]);
  const used = { ...armed, cywareArmed: false };
  assert.equal(canOverdrive(used), false, "used this scene");
  assert.equal(canOverdrive(newScene(used)), true);
  assert.equal(canOverdrive(cleanRustling({ active: true, stage: 3 })), false);
  assert.equal(canOverdrive(cleanRustling({ active: false })), false);
  assert.equal(cleanRustling({ stage: 3, cywareArmed: true }).cywareArmed, false);
});

test("Cyware Roll with Hope: boosts by stage, no point", () => {
  const s = armOverdrive(cleanRustling({ active: true, points: 2 }));
  const out = cywareOutcome(s, { isCritical: false, withFear: false, success: true });
  assert.deepEqual([out.marked, out.violent, out.boosts, out.successKnown, out.state.points, out.state.cywareArmed], [false, false, 1, true, 2, false]);
  assert.equal(out.state.overdriveUsed, true, "still used this scene");
  const two = cywareOutcome(armOverdrive(cleanRustling({ active: true, stage: 2 })), { withFear: false, success: true });
  assert.equal(two.boosts, 2);
});

test("Cyware Roll with Fear: Blue Static marks a point, succeed or fail", () => {
  const s = armOverdrive(cleanRustling({ active: true, points: 1 }));
  const fail = cywareOutcome(s, { withFear: true, success: false });
  assert.deepEqual([fail.marked, fail.state.points, fail.boosts, fail.violent], [true, 2, 0, false]);
  const unknown = cywareOutcome(s, { withFear: true, success: undefined });
  assert.deepEqual([unknown.boosts, unknown.successKnown], [1, false]);
});

test("Violent Override: with Fear at Stage 2 – and on the roll that first brings you to Stage 2", () => {
  const stage2 = cywareOutcome(armOverdrive(cleanRustling({ active: true, stage: 2 })), { withFear: true, success: true });
  assert.equal(stage2.violent, true);
  const toStage2 = cywareOutcome(armOverdrive(cleanRustling({ active: true, points: 4 })), { withFear: true, success: true });
  assert.deepEqual([toStage2.violent, toStage2.advanceDue, toStage2.state.points], [true, true, 5]);
  const notYet = cywareOutcome(armOverdrive(cleanRustling({ active: true, points: 3 })), { withFear: true, success: true });
  assert.equal(notYet.violent, false);
  const hope = cywareOutcome(armOverdrive(cleanRustling({ active: true, stage: 2 })), { withFear: false, success: true });
  assert.equal(hope.violent, false);
});

test("a critical is a success and never marks a point", () => {
  const out = cywareOutcome(armOverdrive(cleanRustling({ active: true, stage: 2 })), { isCritical: true, withFear: true, success: undefined });
  assert.deepEqual([out.marked, out.violent, out.boosts, out.successKnown], [false, false, 2, true]);
});

test("after a long rest the Fear Die is due – not at Stage 3, not for a non-Rustling; the GM can take it back", () => {
  const s = cleanRustling({ active: true, stage: 1 });
  assert.equal(canRestRoll(s), true);
  assert.equal(setRestDue(s, true).restRollDue, true);
  assert.equal(setRestDue(setRestDue(s, true), false).restRollDue, false);
  assert.equal(setRestDue(cleanRustling({ active: false }), true).restRollDue, false);
  const last = cleanRustling({ active: true, stage: 3 });
  assert.equal(canRestRoll(last), false);
  assert.equal(setRestDue(last, true).restRollDue, false);
  // A stored flag at Stage 3 is cleaned away.
  assert.equal(cleanRustling({ active: true, stage: 3, restRollDue: true }).restRollDue, false);
});

test("the Fear Die marks on 1–3 at Stage 1 and 1–6 at Stage 2, and is no longer due afterwards", () => {
  const one = cleanRustling({ active: true, stage: 1, points: 1, restRollDue: true });
  let out = restOutcome(one, 3);
  assert.equal(out.marked, true);
  assert.equal(out.state.points, 2);
  assert.equal(out.state.restRollDue, false);
  assert.equal(out.upTo, 3);
  out = restOutcome(one, 4);
  assert.equal(out.marked, false);
  assert.equal(out.hits, false);
  assert.equal(out.state.points, 1);
  assert.equal(out.state.restRollDue, false);
  const two = cleanRustling({ active: true, stage: 2, points: 4, restRollDue: true });
  out = restOutcome(two, 6);
  assert.equal(out.marked, true);
  assert.equal(out.state.points, 5);
  assert.equal(out.advanceDue, true);
  assert.equal(restOutcome(two, 7).marked, false);
});

test("with all five boxes full the Fear Die marks nothing more – the character advances first", () => {
  const full = cleanRustling({ active: true, stage: 1, points: 5, restRollDue: true });
  const out = restOutcome(full, 2);
  assert.equal(out.hits, true);
  assert.equal(out.marked, false);
  assert.equal(out.blocked, true);
  assert.equal(out.state.points, 5);
  assert.equal(out.state.restRollDue, false);
});

test("the screen loses four bands per Corruption Point, from the bottom up", () => {
  const lost = raw => screenBands(cleanRustling(raw)).map((b, i) => (b.lost ? i : -1)).filter(i => i >= 0);
  assert.deepEqual(lost({ stage: 1, points: 0 }), []);
  assert.deepEqual(lost({ stage: 1, points: 1 }), [36, 37, 38, 39]);
  assert.equal(lost({ stage: 1, points: 5 }).length, 20);
  // advancing clears the boxes but not the damage
  assert.equal(lost({ stage: 2, points: 0 }).length, 20);
  assert.equal(lost({ stage: 2, points: 5 }).length, BANDS);
  assert.equal(lost({ stage: 3 }).length, BANDS);
  assert.equal(screenPosition(cleanRustling({ stage: 2, points: 3 })), 8);
});

test("only the newest slice tears, and the picture is the same on every render", () => {
  const s = cleanRustling({ stage: 2, points: 1 });
  assert.deepEqual(screenBands(s, { fresh: true }).map((b, i) => (b.fresh ? i : -1)).filter(i => i >= 0), [16, 17, 18, 19]);
  assert.equal(screenBands(s).some(b => b.fresh), false);
  assert.deepEqual(screenBands(s), screenBands(s));
  // a fresh loss is torn, never gone
  assert.equal(screenBands(s).slice(16, 20).some(b => b.gone), false);
});

test("the ten boxes: only the current stage's can be used", () => {
  const cells = screenCells(cleanRustling({ stage: 2, points: 2 }));
  assert.equal(cells.length, 10);
  assert.deepEqual([cells[0].stage, cells[0].n, cells[9].stage, cells[9].n], [2, 5, 1, 1]);
  assert.equal(cells.filter(c => c.filled).length, 7);
  assert.deepEqual(cells.filter(c => c.next).map(c => [c.stage, c.n]), [[2, 3]]);
  assert.deepEqual(cells.filter(c => c.last).map(c => [c.stage, c.n]), [[2, 2]]);
  assert.equal(screenCells(cleanRustling({ stage: 1, points: 5 })).some(c => c.next), false);
  const last = screenCells(cleanRustling({ stage: 3 }));
  assert.equal(last.every(c => c.filled && c.past && !c.next && !c.last), true);
});
