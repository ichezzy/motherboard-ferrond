/**
 * Expenses as plain functions: every character's lifestyle costs money each week, and the CDBF
 * collects it on Debyte Day, together with their other charges (rates, licences …: a reason and an
 * amount a week). What a character cannot pay stays as debt and is collected first next time.
 * Amounts are whole Bits (8 Bits = 1 Byte, 8 Bytes = 1 Chunk). No Foundry globals in here
 * (tested in tests/expenses.test.mjs).
 */
import { UNIT, DENOMINATIONS, cleanWallet, toBits, payOne } from "./money.mjs";
import { DAYS_PER_WEEK, NAMED_DAYS } from "./calendar-rules.mjs";

/** The lifestyles, cheapest first. "custom" has its own amount, "none" costs nothing. */
export const TIERS = ["low", "standard", "medium", "high", "luxurious"];
export const CHOICES = ["none", ...TIERS, "custom"];

/**
 * Prices per week in Bits, from "Preise in Ferrond": food is a good 1½ Bytes a day, rent per day
 * on top. Low = a bunk in Rostgrund (1 Chunk), Standard = a room there (2), Medium = a flat in
 * Nodport (4), High = a flat with a workshop in Nodport (8), Luxurious = a flat in Cachemont (32).
 */
export const DEFAULT_PRICES = { low: 64, standard: 128, medium: 256, high: 512, luxurious: 2048 };

/** The most a week may cost or a debt may grow to (1 000 000 Chunks). */
export const MAX_BITS = 64_000_000;

const bits = n => Math.min(MAX_BITS, Math.max(0, Math.trunc(Number(n) || 0)));

/** Prices from the setting: every tier a whole number of Bits; a broken value falls back. */
export function cleanPrices(prices) {
  return Object.fromEntries(TIERS.map(t => [t, prices?.[t] == null ? DEFAULT_PRICES[t] : bits(prices[t])]));
}

/** Longest reason, most charges per character, most payments of one charge. */
export const REASON_MAX = 60;
export const CHARGES_MAX = 20;
export const PAYMENTS_MAX = 999;

/**
 * One recurring charge: { id, reason, amount (Bits a week), left (payments still to come, null =
 * until it is removed) }. Null when it has no reason, no amount or no payments left.
 */
export function cleanCharge(charge) {
  const reason = String(charge?.reason ?? "").trim().slice(0, REASON_MAX);
  const amount = bits(charge?.amount);
  const left = charge?.left === null || charge?.left === undefined || charge.left === ""
    ? null : Math.min(PAYMENTS_MAX, Math.max(0, Math.trunc(Number(charge.left) || 0)));
  if (!reason || !amount || left === 0) return null;
  return { id: String(charge?.id ?? ""), reason, amount, left };
}

/** A character's expenses flag: { tier, custom (Bits a week), debt (Bits), charges }. */
export function cleanExpense(flag) {
  const tier = CHOICES.includes(flag?.tier) ? flag.tier : "none";
  const charges = (Array.isArray(flag?.charges) ? flag.charges : []).map(cleanCharge).filter(Boolean).slice(0, CHARGES_MAX);
  return { tier, custom: bits(flag?.custom), debt: bits(flag?.debt), charges };
}

/** The other charges of one week, in Bits. */
export const chargesPerWeek = expense => bits(cleanExpense(expense).charges.reduce((sum, c) => sum + c.amount, 0));

/** What a week of the lifestyle costs this character, in Bits. */
export function weeklyCost(expense, prices) {
  const e = cleanExpense(expense);
  if (e.tier === "none") return 0;
  if (e.tier === "custom") return e.custom;
  return cleanPrices(prices)[e.tier];
}

/** Bits as money, largest pieces first: 200 → { bags: 3, handfuls: 1, coins: 0 }. */
export function bitsToCost(n) {
  let rest = bits(n);
  const cost = {};
  for (const d of [...DENOMINATIONS].reverse()) {
    cost[d] = Math.floor(rest / UNIT[d]);
    rest -= cost[d] * UNIT[d];
  }
  return cost;
}

/** Money typed as { bags, handfuls, coins } back to Bits. */
export const costToBits = cost => bits(toBits(cost));

/**
 * How many Debyte Days lie after day `from` up to and including day `to` (absolute days).
 * Every year has whole weeks and starts on a multiple of 8, so day 4 of a week is abs % 8 = 3.
 */
export function debyteDaysBetween(from, to) {
  if (!(to > from)) return 0;
  const offset = NAMED_DAYS.debyte - 1;
  const upTo = n => Math.floor((n - offset) / DAYS_PER_WEEK);
  return upTo(to) - upTo(from);
}

/**
 * Collect `due` Bits from a wallet. Enough money: it is paid, with change in smaller pieces.
 * Not enough: everything is taken and the rest is debt.
 * Returns { wallet, paid, debt } (paid and debt in Bits).
 */
export function collect(wallet, due) {
  const w = cleanWallet(wallet);
  const owed = bits(due);
  const have = toBits(w);
  if (owed === 0) return { wallet: w, paid: 0, debt: 0 };
  if (have >= owed) return { wallet: payOne(w, "coins", owed), paid: owed, debt: 0 };
  return { wallet: cleanWallet({}), paid: have, debt: owed - have };
}

/**
 * One character on Debyte Day: the old debt, `weeks` weeks of the lifestyle and of every charge.
 * A charge with a number of payments counts them down and ends after the last one – also when the
 * character cannot pay (then the amount is part of the debt).
 * Returns null when nothing is due, otherwise
 *   { due, paid, debt, wallet,
 *     oldDebt, lifestyle       parts of `due`, in Bits
 *     billed                   the other parts: [{ reason, amount, last }]
 *     charges }                the charges that stay
 */
export function chargeCharacter({ wallet, expense, prices, weeks = 1 }) {
  const e = cleanExpense(expense);
  const count = Math.max(0, Math.trunc(weeks));
  const lifestyle = bits(weeklyCost(e, prices) * count);
  const billed = [];
  const charges = [];
  for (const c of e.charges) {
    const times = c.left === null ? count : Math.min(count, c.left);
    const left = c.left === null ? null : c.left - times;
    if (times) billed.push({ reason: c.reason, amount: bits(c.amount * times), last: left === 0 });
    if (left !== 0) charges.push({ ...c, left });
  }
  const due = bits(e.debt + lifestyle + billed.reduce((sum, b) => sum + b.amount, 0));
  if (!due) return null;
  return { due, oldDebt: e.debt, lifestyle, billed, charges, ...collect(wallet, due) };
}
