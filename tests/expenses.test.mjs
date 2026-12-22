import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PRICES, cleanPrices, cleanExpense, weeklyCost, bitsToCost, costToBits,
  debyteDaysBetween, collect, chargeCharacter, cleanCharge, chargesPerWeek
} from "../scripts/expense-rules.mjs";
import { toBits } from "../scripts/money.mjs";

test("expenses: prices and lifestyles", () => {
  assert.deepEqual(cleanPrices(null), DEFAULT_PRICES);
  assert.equal(cleanPrices({ low: "100", high: -5 }).low, 100);
  assert.equal(cleanPrices({ high: -5 }).high, 0);
  assert.equal(cleanPrices({ medium: null }).medium, DEFAULT_PRICES.medium);
  assert.deepEqual(cleanExpense(undefined), { tier: "none", custom: 0, debt: 0, charges: [] });
  assert.equal(cleanExpense({ tier: "royal" }).tier, "none");
  assert.equal(weeklyCost({ tier: "standard" }), 128);
  assert.equal(weeklyCost({ tier: "standard" }, { standard: 100 }), 100);
  assert.equal(weeklyCost({ tier: "custom", custom: 40 }), 40);
  assert.equal(weeklyCost({ tier: "none", custom: 40 }), 0);
});

test("expenses: Bits and money", () => {
  assert.deepEqual(bitsToCost(200), { bags: 3, handfuls: 1, coins: 0 });
  assert.deepEqual(bitsToCost(7), { bags: 0, handfuls: 0, coins: 7 });
  assert.equal(costToBits({ bags: 2, handfuls: 3, coins: 1 }), 2 * 64 + 3 * 8 + 1);
});

test("expenses: Debyte Days between two days", () => {
  // 1/1/489 is day 0; its Debyte Day (4/1) is day 3, the next one day 11.
  assert.equal(debyteDaysBetween(2, 3), 1);
  assert.equal(debyteDaysBetween(3, 4), 0);
  assert.equal(debyteDaysBetween(3, 10), 0);
  assert.equal(debyteDaysBetween(3, 11), 1);
  assert.equal(debyteDaysBetween(0, 8), 1);
  assert.equal(debyteDaysBetween(0, 8 * 10), 10);
  assert.equal(debyteDaysBetween(11, 3), 0);
  // Across the Whiteout: the last week of 489 (67 weeks) and the first of 490 both have one.
  assert.equal(debyteDaysBetween(66 * 8 + 3, 67 * 8 + 3), 1);
});

test("expenses: collecting with change, or all of it and debt", () => {
  // 2 Chunks due from 1 Chunk 9 Bytes 4 Bits (= 140 Bits): pays, 12 Bits left.
  const ok = collect({ bags: 1, handfuls: 9, coins: 4 }, 128);
  assert.equal(ok.paid, 128);
  assert.equal(ok.debt, 0);
  assert.equal(toBits(ok.wallet), 12);
  // Breaking a Chunk gives change.
  const change = collect({ bags: 1 }, 3);
  assert.deepEqual(change.wallet, { coins: 5, handfuls: 7, bags: 0 });
  // Not enough: everything goes, the rest is debt.
  const short = collect({ bags: 1, coins: 3 }, 128);
  assert.equal(short.paid, 67);
  assert.equal(short.debt, 61);
  assert.equal(toBits(short.wallet), 0);
});

test("expenses: a character's Debyte Day – debt first, then the weeks", () => {
  assert.equal(chargeCharacter({ wallet: { bags: 5 }, expense: { tier: "none" } }), null);
  const one = chargeCharacter({ wallet: { bags: 5 }, expense: { tier: "low" } });
  assert.equal(one.due, 64);
  assert.equal(toBits(one.wallet), 4 * 64);
  const debt = chargeCharacter({ wallet: { bags: 1 }, expense: { tier: "low", debt: 32 }, weeks: 2 });
  assert.equal(debt.due, 32 + 128);
  assert.equal(debt.paid, 64);
  assert.equal(debt.debt, 96);
  // Only debt, no lifestyle: still collected.
  const paysBack = chargeCharacter({ wallet: { handfuls: 8 }, expense: { tier: "none", debt: 40 } });
  assert.equal(paysBack.due, 40);
  assert.equal(paysBack.debt, 0);
  assert.equal(toBits(paysBack.wallet), 24);
});

test("expenses: a charge needs a reason and an amount", () => {
  assert.deepEqual(cleanCharge({ id: "a", reason: " Sanfid rate ", amount: "32", left: "6" }),
    { id: "a", reason: "Sanfid rate", amount: 32, left: 6 });
  for (const left of [null, undefined, ""]) assert.equal(cleanCharge({ reason: "Licence", amount: 8, left }).left, null);
  assert.equal(cleanCharge({ reason: "", amount: 8 }), null);
  assert.equal(cleanCharge({ reason: "Rate", amount: 0 }), null);
  assert.equal(cleanCharge({ reason: "Rate", amount: 8, left: 0 }), null);
  const e = { tier: "low", charges: [{ id: "a", reason: "Rate", amount: 32 }, { reason: "", amount: 5 }, { id: "b", reason: "Licence", amount: 8 }] };
  assert.equal(cleanExpense(e).charges.length, 2);
  assert.equal(chargesPerWeek(e), 40);
  assert.equal(weeklyCost(e), 64);
});

test("expenses: charges run with the lifestyle and end after their last payment", () => {
  const expense = {
    tier: "low", debt: 10,
    charges: [{ id: "a", reason: "Sanfid rate", amount: 32, left: 2 }, { id: "b", reason: "Licence", amount: 8 }]
  };
  const one = chargeCharacter({ wallet: { bags: 5 }, expense });
  assert.equal(one.due, 10 + 64 + 32 + 8);
  assert.equal(one.oldDebt, 10);
  assert.equal(one.lifestyle, 64);
  assert.deepEqual(one.billed, [{ reason: "Sanfid rate", amount: 32, last: false }, { reason: "Licence", amount: 8, last: false }]);
  assert.deepEqual(one.charges.map(c => c.left), [1, null]);
  // Three Debyte Days at once: only the two payments that are left, then the rate is gone.
  const three = chargeCharacter({ wallet: {}, expense, weeks: 3 });
  assert.equal(three.due, 10 + 3 * 64 + 2 * 32 + 3 * 8);
  assert.equal(three.debt, three.due);
  assert.equal(three.billed[0].last, true);
  assert.deepEqual(three.charges.map(c => c.id), ["b"]);
  // No lifestyle, only a charge.
  assert.equal(chargeCharacter({ wallet: { bags: 1 }, expense: { charges: [{ reason: "Licence", amount: 8 }] } }).paid, 8);
});
