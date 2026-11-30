/**
 * "Bauen lassen" – having something built at a workshop (pure, tested in tests/commission.test.mjs).
 *
 * Vault (✅ Chezzy, 25. and 30.11.2026): the Scraphead builds the body (metal, mechanics, current),
 * the Patcher works the Aether – whatever has Crystal (holds Aether) or Silver (conducts Aether) in
 * its recipe is Patcher work. No roll, no countdown; it costs the parts and a wage:
 * the worth of the most valuable part × the stage's wage factor, in that part's currency.
 * From Rare on the workshop needs the blueprint; from Very Rare on it wants a favour (the GM decides).
 */
import { scrapItem, KINDS } from "./data.mjs";
import { STAGES } from "./recipes.mjs";
import { UNIT } from "./money.mjs";
import { basketCost } from "./shop-rules.mjs";

export const WORKSHOPS = ["scraphead", "patcher", "both"];
export const cleanWorkshop = w => (WORKSHOPS.includes(w) ? w : "scraphead");

const AETHER_PARTS = ["crystal", "silver"];

/** Does the recipe need a Patcher (Crystal or Silver in it)? */
export const needsPatcher = r => r.parts.some(p => AETHER_PARTS.includes(p.key));

/** Can this workshop build the recipe? */
export function workshopCan(workshop, r) {
  const w = cleanWorkshop(workshop);
  if (w === "both") return true;
  return w === "patcher" ? needsPatcher(r) : !needsPatcher(r);
}

/** The wage: { currency, amount } – most valuable part (by its worth in Bits) × the stage factor. */
export function wageFor(r) {
  let best = null;
  for (const p of r.parts) {
    const item = scrapItem(p.key);
    const currency = KINDS[item.kind].currency;
    const bits = item.value * UNIT[currency];
    if (!best || bits > best.bits) best = { currency, value: item.value, bits };
  }
  return { currency: best.currency, amount: best.value * STAGES[r.stage].wage };
}

/** How long the workshop takes: "minutes" | "hours" | "day". */
export function durationOf(r) {
  if (r.stage === "consumable" || r.stage === "common") return "minutes";
  if (r.stage === "uncommon") return "hours";
  return "day";
}

/**
 * Why the GM has to agree, or null.
 *  "blueprint" – Rare or better without the blueprint (the workshop only knows up to Uncommon)
 *  "favour"    – Very Rare or Legendary: the workshop wants a favour or a job
 */
export function approvalReason(r, hasBlueprint) {
  if (r.stage === "veryRare" || r.stage === "legendary") return "favour";
  if (r.stage === "rare" && !hasBlueprint) return "blueprint";
  return null;
}

/**
 * The whole order: parts from the inventory, missing parts bought from the shop's stock.
 * have = { coil: 5, … } (inventory), stock = shop stock, pieces = how many (consumables).
 * Returns { take, buy, wage, cost, stockShort } – cost is wage plus the bought parts.
 */
export function commissionOrder(r, have, stock, pieces = 1) {
  const n = Math.max(1, Math.trunc(Number(pieces)) || 1);
  const take = {};
  const buy = {};
  let stockShort = false;
  for (const p of r.parts) {
    const need = p.count * n;
    const own = Math.min(need, have[p.key] ?? 0);
    if (own > 0) take[p.key] = own;
    const missing = need - own;
    if (missing > 0) {
      buy[p.key] = missing;
      if (missing > (stock?.[p.key] ?? 0)) stockShort = true;
    }
  }
  const w = wageFor(r);
  const wage = { coins: 0, handfuls: 0, bags: 0, [w.currency]: w.amount * n };
  const parts = basketCost(buy);
  const cost = { coins: wage.coins + parts.coins, handfuls: wage.handfuls + parts.handfuls, bags: wage.bags + parts.bags };
  return { take, buy, wage, cost, stockShort, pieces: n };
}
