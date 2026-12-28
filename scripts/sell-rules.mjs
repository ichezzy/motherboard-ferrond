/**
 * Choosing what to sell – plain functions (tested in tests/sell.test.mjs).
 * rows: [{ id, kind, value, have }] – one per stack of scrap; chosen: { <row id>: how many }.
 */
import { salePrice } from "./data.mjs";
import { addCosts } from "./money.mjs";

const whole = n => Math.max(0, Math.trunc(Number(n) || 0));

/** Never more than there is, nothing that is gone, no zeros. */
export function clampChosen(chosen, rows) {
  return Object.fromEntries(rows
    .map(r => [r.id, Math.min(whole(chosen?.[r.id]), whole(r.have))])
    .filter(([, n]) => n > 0));
}

export const isAll = (chosen, rows) => rows.length > 0 && rows.every(r => chosen[r.id] === r.have);

/** "All": every piece of these rows – or none of them, if every piece is chosen already. */
export function toggleAll(chosen, rows) {
  const next = { ...chosen };
  const off = isAll(chosen, rows);
  for (const r of rows) {
    if (off) delete next[r.id];
    else next[r.id] = r.have;
  }
  return next;
}

export const countOf = chosen => Object.values(chosen).reduce((sum, n) => sum + n, 0);

/** What the chosen pieces are worth, as a cost block. */
export function worthOf(chosen, rows) {
  return rows.reduce((sum, r) => {
    if (!chosen[r.id]) return sum;
    const { currency, amount } = salePrice(r.kind, r.value, chosen[r.id]);
    return addCosts(sum, { [currency]: amount });
  }, { coins: 0, handfuls: 0, bags: 0 });
}
