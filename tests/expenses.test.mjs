import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PRICES, cleanPrices, cleanExpense, weeklyCost, bitsToCost, costToBits,
  debyteDaysBetween, collect, chargeCharacter
} from "../scripts/expense-rules.mjs";
import { toBits } from "../scripts/money.mjs";

test("expenses: prices and lifestyles", () => {
  assert.deepEqual(cleanPrices(null), DEFAULT_PRICES);
  assert.equal(cleanPrices({ low: "100", high: -5 }).low, 100);
  assert.equal(cleanPrices({ high: -5 }).high, 0);
  assert.equal(cleanPrices({ medium: null }).medium, DEFAULT_PRICES.medium);
  assert.deepEqual(cleanExpense(undefined), { tier: "none", custom: 0, debt: 0 });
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
