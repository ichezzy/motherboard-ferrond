import { test } from "node:test";
import assert from "node:assert/strict";
import { recipe } from "../scripts/crafting-rules.mjs";
import {
  needsPatcher, workshopCan, wageFor, durationOf, approvalReason, commissionOrder, cleanWorkshop
} from "../scripts/commission-rules.mjs";

test("Crystal or Silver in the recipe is Patcher work", () => {
  assert.equal(needsPatcher(recipe("blauglas")), true);
  assert.equal(needsPatcher(recipe("guard")), true); // Silver
  assert.equal(needsPatcher(recipe("seilwinde")), false);
  assert.equal(workshopCan("scraphead", recipe("seilwinde")), true);
  assert.equal(workshopCan("scraphead", recipe("blauglas")), false);
  assert.equal(workshopCan("patcher", recipe("blauglas")), true);
  assert.equal(workshopCan("patcher", recipe("seilwinde")), false);
  assert.equal(workshopCan("both", recipe("seilwinde")), true);
  assert.equal(cleanWorkshop("nonsense"), "scraphead");
});

test("wage examples from the vault: most valuable part × stage factor", () => {
  assert.deepEqual(wageFor(recipe("magnetzug")), { currency: "bags", amount: 16 }); // Relay 8 × 2
  assert.deepEqual(wageFor(recipe("zapfer")), { currency: "bags", amount: 30 }); // Battery 10 × 3
  assert.deepEqual(wageFor(recipe("override")), { currency: "bags", amount: 50 }); // Battery 10 × 5
  assert.deepEqual(wageFor(recipe("stolperdraht")), { currency: "handfuls", amount: 5 }); // Cobalt 5 × 1
});

test("how long the workshop takes", () => {
  assert.equal(durationOf(recipe("flickblech")), "minutes");
  assert.equal(durationOf(recipe("fernlinse")), "minutes");
  assert.equal(durationOf(recipe("magnetzug")), "hours");
  assert.equal(durationOf(recipe("zapfer")), "day");
});

test("when the GM has to agree", () => {
  assert.equal(approvalReason(recipe("magnetzug"), false), null);
  assert.equal(approvalReason(recipe("zapfer"), true), null);
  assert.equal(approvalReason(recipe("zapfer"), false), "blueprint");
  assert.equal(approvalReason(recipe("block"), true), "favour");
});

test("missing parts are bought from the stock and added to the price", () => {
  const r = recipe("flickblech"); // 3 Aluminum · 1 Wire · 1 Copper
  const order = commissionOrder(r, { aluminum: 4, wire: 0 }, { wire: 5, copper: 0 }, 2);
  assert.deepEqual(order.take, { aluminum: 4 });
  assert.deepEqual(order.buy, { aluminum: 2, wire: 2, copper: 2 });
  assert.equal(order.stockShort, true, "no Copper in stock");
  // wage: Copper (3 Bytes) × 1 per piece = 6 Bytes; parts: 2 Aluminum (2 Bytes) + 2 Wire (6 Bits) + 2 Copper (6 Bytes)
  assert.deepEqual(order.wage, { coins: 0, handfuls: 6, bags: 0 });
  assert.deepEqual(order.cost, { coins: 6, handfuls: 14, bags: 0 });
});
