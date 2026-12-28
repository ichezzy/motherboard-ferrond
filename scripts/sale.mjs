/**
 * A sale of scrap: the list to choose from (the same in the Scrap Shack and in the "Sell scrap"
 * window) and, on the GM's client, checking and carrying it out.
 */
import { MODULE_ID, KINDS, KIND_ORDER, CURRENCY, formatAmount } from "./data.mjs";
import { cleanWallet, addCosts, formatCost } from "./money.mjs";
import { scrapInfo } from "./scrap.mjs";
import { clampChosen, isAll, toggleAll, countOf, worthOf } from "./sell-rules.mjs";

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

/** The list as a partial template; windows name it in their part's "templates". */
export const SELL_LIST = `modules/${MODULE_ID}/templates/sell-list.hbs`;

/** "Sell 9 pieces" – the button says what is about to go. */
export const sellLabel = count => (count ? F(count === 1 ? "MBF.Sell.SellOne" : "MBF.Sell.SellMany", { count }) : L("MBF.Sell.Sell"));

/** A character's scrap, in the order of the shop: Shards, Metals, Components, each by worth. */
function sellRows(actor) {
  return (actor?.items ?? [])
    .filter(item => scrapInfo(item) && (item.system.quantity ?? 0) > 0)
    .map(item => {
      const { kind, value } = scrapInfo(item);
      return { id: item.id, name: item.name, img: item.img, kind, value, have: Math.trunc(item.system.quantity) };
    })
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.value - b.value || a.name.localeCompare(b.name));
}

/** What a window has chosen to sell. Survives re-renders; always held against the inventory. */
export class SellList {
  #chosen = {};

  clear() {
    this.#chosen = {};
  }

  /** Add every piece of one item (from its item menu). */
  add(item) {
    this.#chosen[item.id] = Infinity;
  }

  /** { <item id>: quantity } */
  items(actor) {
    return clampChosen(this.#chosen, sellRows(actor));
  }

  /** locked: the GM is being asked, nothing can be changed. */
  context(actor, { locked = false } = {}) {
    const rows = sellRows(actor);
    const chosen = this.#chosen = clampChosen(this.#chosen, rows);
    const count = countOf(chosen);
    const earned = worthOf(chosen, rows);
    return {
      earned,
      lines: rows.filter(r => chosen[r.id]).map(r => ({ qty: chosen[r.id], name: r.name, sum: formatAmount(r.value * chosen[r.id], KINDS[r.kind].currency) })),
      any: rows.length > 0, locked, count, everything: isAll(chosen, rows), total: count ? formatCost(earned) : "–",
      groups: KIND_ORDER.map(kind => {
        const list = rows.filter(r => r.kind === kind);
        return {
          kind, label: KINDS[kind].plural, all: isAll(chosen, list), locked,
          rows: list.map(r => {
            const qty = chosen[r.id] ?? 0;
            return {
              ...r, qty, locked, all: qty === r.have, coin: CURRENCY[KINDS[kind].currency].icon, price: formatAmount(r.value, KINDS[kind].currency),
              canDec: !locked && qty > 0, canInc: !locked && qty < r.have
            };
          })
        };
      })
    };
  }

  /** − and + */
  step(target) {
    const key = target.dataset.key;
    this.#chosen[key] = Math.max(0, (this.#chosen[key] ?? 0) + Number(target.dataset.delta || 0));
  }

  /** "All" of one piece (data-key), of a group (data-kind) or of everything. */
  all(actor, target) {
    const { key, kind } = target.dataset;
    const rows = sellRows(actor).filter(r => (key ? r.id === key : kind ? r.kind === kind : true));
    this.#chosen = toggleAll(this.items(actor), rows);
  }
}

/* -------------------------------------------- */
/*  The GM's client                             */
/* -------------------------------------------- */

/** Check items { <item id>: quantity } against the inventory → { pieces: [{ item, qty }], earned, scrap: { <key>: qty } }. */
export function readSale(actor, items) {
  const pieces = [];
  const scrap = {};
  let earned = { coins: 0, handfuls: 0, bags: 0 };
  for (const [id, quantity] of Object.entries(items ?? {})) {
    const qty = Math.trunc(Number(quantity));
    if (!(qty > 0)) continue;
    const item = actor.items.get(id);
    const info = scrapInfo(item);
    if (!info) throw new Error(L("MBF.Sell.NoItem"));
    const have = item.system.quantity ?? 0;
    if (qty > have) throw new Error(F("MBF.Sell.BadQuantity", { max: have }));
    earned = addCosts(earned, worthOf({ [id]: qty }, [{ id, ...info }]));
    if (info.key) scrap[info.key] = (scrap[info.key] ?? 0) + qty;
    pieces.push({ item, qty });
  }
  if (!pieces.length) throw new Error(L("MBF.Shop.Empty"));
  return { pieces, earned, scrap };
}

/** The pieces leave the inventory, their worth is added to the money. */
export async function settleSale(actor, { pieces, earned }) {
  for (const { item, qty } of pieces) {
    const rest = item.system.quantity - qty;
    if (rest > 0) await item.update({ "system.quantity": rest });
    else await item.delete();
  }
  const gold = cleanWallet(actor.system.gold);
  await actor.update({
    "system.gold.coins": gold.coins + earned.coins,
    "system.gold.handfuls": gold.handfuls + earned.handfuls,
    "system.gold.bags": gold.bags + earned.bags
  });
}
