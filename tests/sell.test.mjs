import { test } from "node:test";
import assert from "node:assert/strict";
import { clampChosen, isAll, toggleAll, countOf, worthOf } from "../scripts/sell-rules.mjs";

const rows = [
  { id: "coil", kind: "shard", value: 2, have: 9 },
  { id: "gear", kind: "shard", value: 1, have: 7 },
  { id: "copper", kind: "metal", value: 3, have: 4 },
  { id: "fuse", kind: "component", value: 1, have: 3 }
];

test("chosen pieces are held against the inventory", () => {
  assert.deepEqual(clampChosen({ coil: Infinity, gear: 3, copper: 0, fuse: -2, gone: 5 }, rows), { coil: 9, gear: 3 });
  assert.deepEqual(clampChosen(undefined, rows), {});
});

test("All picks every piece of a row or a group, a second click none of it", () => {
  const shards = rows.filter(r => r.kind === "shard");
  const some = toggleAll({ gear: 3, copper: 2 }, shards);
  assert.deepEqual(some, { coil: 9, gear: 7, copper: 2 });
  assert.equal(isAll(some, shards), true);
  assert.equal(isAll(some, rows), false);
  assert.deepEqual(toggleAll(some, shards), { copper: 2 });
});

test("everything at once, and what it is worth", () => {
  const all = toggleAll({}, rows);
  assert.equal(countOf(all), 23);
  assert.deepEqual(worthOf(all, rows), { coins: 25, handfuls: 12, bags: 3 });
  assert.deepEqual(worthOf({}, rows), { coins: 0, handfuls: 0, bags: 0 });
  assert.equal(isAll({}, []), false);
});
