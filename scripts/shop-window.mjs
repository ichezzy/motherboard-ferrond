/**
 * Scrap Shack window for players (and the GM): buy, sell and have something built.
 * Look and flow follow the design canvas "Ferrond Workbench" (styles/ferrond-ui.css):
 * steppers instead of number fields, a basket bar for buying and selling, and a work order
 * for commissions. Quantities survive re-renders (another player buying, money changing).
 */
import { MODULE_ID, SCRAP_ITEMS, KINDS, KIND_ORDER, CURRENCY, formatAmount, salePrice, scrapIcon } from "./data.mjs";
import { basketCost, cleanBasket } from "./shop-rules.mjs";
import { pay, cleanWallet, formatCost, addCosts, DENOMINATIONS } from "./money.mjs";
import { shopState, pieceView, buy, sell, commission, SHOP_HOOK } from "./shop.mjs";
import { scrapInfo } from "./scrap.mjs";
import { STAGES, PRODUCT_TYPES } from "./recipes.mjs";
import { RECIPES } from "./recipes-data.mjs";
import { productIcon, knowsRecipe } from "./crafting-rules.mjs";
import { workshopCan, commissionOrder, approvalReason, wageFor, durationOf } from "./commission-rules.mjs";
import { scrapCounts, blueprintKeys } from "./crafted-items.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);
const ID = "mbf-shop-window";
const SCRAP_NAME = Object.fromEntries(SCRAP_ITEMS.map(i => [i.key, i.name]));
const TABS = [
  { id: "buy", icon: "fa-solid fa-cart-shopping" },
  { id: "sell", icon: "fa-solid fa-hand-holding-dollar" },
  { id: "commission", icon: "fa-solid fa-hammer" }
];

/** Characters this user may trade for: own characters (GM: all), own assigned one first. */
function traders() {
  const list = game.actors.filter(a => a.type === "character" && (game.user.isGM || a.isOwner));
  const mine = game.user.character;
  return list.sort((a, b) => (b === mine) - (a === mine) || a.name.localeCompare(b.name));
}

const coinIcon = kind => CURRENCY[KINDS[kind].currency].icon;
/** "Device · Common"; a consumable is just "Consumable" (its stage has the same name). */
const subOf = r => [...new Set([PRODUCT_TYPES[r.type].label, STAGES[r.stage].label])].join(" · ");

export class ShopWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: ID,
    classes: ["mbf-shop-window", "mbf-ui"],
    window: { title: "MBF.Shop.Title", icon: "fa-solid fa-store", resizable: true },
    position: { width: 1040, height: 740 },
    // Every action starts with "mbf": Foundry handles "close" and "tab" itself.
    actions: {
      mbfTab: ShopWindow.#onTab,
      mbfQty: ShopWindow.#onQty,
      mbfJob: ShopWindow.#onJob,
      mbfPieces: ShopWindow.#onPieces,
      mbfBuy: ShopWindow.#onBuy,
      mbfSell: ShopWindow.#onSell,
      mbfCommission: ShopWindow.#onCommission
    }
  };

  static PARTS = {
    body: { template: `modules/${MODULE_ID}/templates/shop-window.hbs`, scrollable: [".mbf-main"] }
  };

  #tab = "buy";
  #actorUuid = null;
  #buy = {};
  #sell = {};
  #job = null;
  #pieces = {};

  get actor() {
    const list = traders();
    return list.find(a => a.uuid === this.#actorUuid) ?? list[0] ?? null;
  }

  async _prepareContext() {
    const shop = shopState();
    const actor = this.actor;
    this.#actorUuid = actor?.uuid ?? null;
    const wallet = cleanWallet(actor?.system.gold);
    const context = {
      shopName: shop.name || L("MBF.Shop.DefaultName"),
      day: shop.day,
      open: shop.open,
      kind: L(`MBF.Commission.Workshop.${shop.workshop}`),
      actor,
      actors: traders().map(a => ({ uuid: a.uuid, name: a.name, selected: a === actor })),
      multipleActors: traders().length > 1,
      wallet: [...DENOMINATIONS].reverse().map(d => ({ icon: CURRENCY[d].icon, label: CURRENCY[d].label, value: wallet[d] })),
      tabs: TABS.map(t => ({ ...t, label: L(`MBF.UI.ShopTab.${t.id}`), tip: L(`MBF.UI.ShopTip.${t.id}`), active: this.#tab === t.id })),
      isBuy: this.#tab === "buy",
      isSell: this.#tab === "sell",
      isCommission: this.#tab === "commission"
    };
    if (!actor) return context;

    /* ---------- Buy ---------- */
    context.buyGroups = KIND_ORDER.map(kind => ({
      label: KINDS[kind].plural,
      rows: SCRAP_ITEMS.filter(i => i.kind === kind).map(i => {
        const p = pieceView(i.key);
        const stock = shop.stock[i.key] ?? 0;
        const qty = Math.min(this.#buy[i.key] ?? 0, stock);
        this.#buy[i.key] = qty;
        return {
          key: i.key, name: p.name, img: p.img, coin: coinIcon(kind), price: formatAmount(p.price, p.currency),
          stockText: stock ? F("MBF.UI.InStock", { count: stock }) : L("MBF.UI.SoldOut"),
          out: !stock, qty, canDec: qty > 0, canInc: qty < stock
        };
      })
    }));

    /* ---------- Sell ---------- */
    context.sellRows = actor.items
      .filter(item => scrapInfo(item) && (item.system.quantity ?? 0) > 0)
      .sort((a, b) => KIND_ORDER.indexOf(scrapInfo(a).kind) - KIND_ORDER.indexOf(scrapInfo(b).kind) || a.name.localeCompare(b.name))
      .map(item => {
        const info = scrapInfo(item);
        const have = item.system.quantity;
        const qty = Math.min(this.#sell[item.id] ?? 0, have);
        this.#sell[item.id] = qty;
        return {
          key: item.id, name: item.name, img: item.img, have, coin: coinIcon(info.kind),
          price: formatAmount(info.value, KINDS[info.kind].currency), qty, canDec: qty > 0, canInc: qty < have
        };
      });

    /* ---------- Basket bar ---------- */
    if (this.#tab === "buy") {
      const basket = cleanBasket(this.#buy);
      const cost = basketCost(basket);
      const empty = !Object.keys(basket).length;
      const enough = pay(wallet, cost) !== null;
      Object.assign(context, {
        basketLabel: L("MBF.UI.Basket"), basketTotal: empty ? "–" : formatCost(cost),
        basketNote: !empty && !enough ? L("MBF.Shop.NotEnoughShort") : "",
        basketButton: L("MBF.Shop.Buy"), basketAction: "mbfBuy", basketOff: empty || !enough || !shop.open
      });
    } else if (this.#tab === "sell") {
      const earned = this.#sellEarnings();
      const empty = !Object.values(this.#sell).some(n => n > 0);
      Object.assign(context, {
        basketLabel: L("MBF.UI.YouGet"), basketTotal: empty ? "–" : formatCost(earned),
        basketNote: "", basketButton: L("MBF.Shop.Sell"), basketAction: "mbfSell", basketOff: empty || !shop.open
      });
    }

    /* ---------- Have it built ---------- */
    if (this.#tab === "commission") Object.assign(context, this.#commissionContext(actor, shop, wallet));
    return context;
  }

  #sellEarnings() {
    let earned = { coins: 0, handfuls: 0, bags: 0 };
    for (const [id, qty] of Object.entries(this.#sell)) {
      const info = scrapInfo(this.actor?.items.get(id));
      if (!info || !qty) continue;
      const { currency, amount } = salePrice(info.kind, info.value, qty);
      earned = addCosts(earned, { [currency]: amount });
    }
    return earned;
  }

  /** What this workshop builds for this character – Rare and up only with the character's blueprint. */
  #commissionContext(actor, shop, wallet) {
    const have = scrapCounts(actor);
    const blueprints = blueprintKeys(actor);
    const jobsHere = RECIPES.filter(r => workshopCan(shop.workshop, r) && knowsRecipe(r, blueprints));
    const quote = r => {
      const pieces = r.type === "consumable" ? Math.max(1, this.#pieces[r.key] ?? 1) : 1;
      const order = commissionOrder(r, have, shop.stock, pieces);
      const enough = pay(wallet, order.cost) !== null;
      return { pieces, order, enough, ok: !order.stockShort && enough && shop.open };
    };
    if (!jobsHere.some(r => r.key === this.#job)) this.#job = jobsHere[0]?.key ?? null;

    const jobs = jobsHere.map(r => {
      const q = quote(r);
      const chip = q.order.stockShort ? L("MBF.UI.NotInStock") : !q.enough ? L("MBF.UI.TooExpensive") : L("MBF.UI.CanOrder");
      return {
        key: r.key, name: r.name, img: productIcon(r.key), type: PRODUCT_TYPES[r.type].label, stage: STAGES[r.stage].label, sub: subOf(r),
        total: formatCost(q.order.cost), chip, chipCls: q.ok ? "is-ready" : "is-warn", active: r.key === this.#job,
        favour: approvalReason(r, true) === "favour"
      };
    });

    const r = jobsHere.find(x => x.key === this.#job);
    let job = null;
    if (r) {
      const q = quote(r);
      const w = wageFor(r);
      const reason = approvalReason(r, blueprints.has(r.key));
      job = {
        key: r.key, name: r.name, img: productIcon(r.key), type: PRODUCT_TYPES[r.type].label, stage: STAGES[r.stage].label, sub: subOf(r),
        duration: L(`MBF.Commission.Duration.${durationOf(r)}`),
        consumable: r.type === "consumable", pieces: q.pieces, canDec: q.pieces > 1, canInc: q.pieces < 20,
        rows: r.parts.map(p => {
          const need = p.count * q.pieces;
          const buyN = q.order.buy[p.key] ?? 0;
          return {
            img: scrapIcon(p.key), name: SCRAP_NAME[p.key], need, buying: buyN > 0,
            text: buyN ? F("MBF.UI.BuyFromStock", { count: buyN }) : L("MBF.UI.FromPouch")
          };
        }),
        partsCost: Object.keys(q.order.buy).length ? formatCost(basketCost(q.order.buy)) : "–",
        wage: formatCost(q.order.wage),
        wageNote: F("MBF.UI.WageNote", { factor: STAGES[r.stage].wage, value: formatAmount(w.amount / STAGES[r.stage].wage, w.currency) }),
        total: formatCost(q.order.cost),
        ok: q.ok,
        note: q.order.stockShort ? L("MBF.UI.ShortNote") : !q.enough ? L("MBF.UI.MoneyNote")
          : reason === "favour" ? L("MBF.Commission.Needs.favour") : ""
      };
    }
    // Only said when the workshop turns work away.
    const otherWork = shop.workshop === "both" ? "" : L(`MBF.UI.OtherWork.${shop.workshop}`);
    return { jobs, job, hasJob: Boolean(job), otherWork };
  }

  _onRender(context, options) {
    super._onRender(context, options);
    this.element.querySelector("select[data-mbf-actor]")?.addEventListener("change", event => {
      this.#actorUuid = event.target.value;
      this.#sell = {};
      this.render();
    });
  }

  /* ---------- Actions (this = the shop window) ---------- */

  static #onTab(event, target) {
    this.#tab = TABS.some(t => t.id === target.dataset.tab) ? target.dataset.tab : "buy";
    this.render();
  }

  static #onQty(event, target) {
    const map = target.dataset.mode === "sell" ? this.#sell : this.#buy;
    const key = target.dataset.key;
    map[key] = Math.max(0, (map[key] ?? 0) + Number(target.dataset.delta || 0));
    this.render(); // the context clamps to stock / to what the character has
  }

  static #onJob(event, target) {
    this.#job = target.dataset.key;
    this.render();
  }

  static #onPieces(event, target) {
    const key = target.dataset.key;
    this.#pieces[key] = Math.min(20, Math.max(1, (this.#pieces[key] ?? 1) + Number(target.dataset.delta || 0)));
    this.render();
  }

  static async #onBuy(event, target) {
    const actor = this.actor;
    if (!actor) return;
    target.disabled = true;
    try {
      await buy(actor, this.#buy);
      this.#buy = {};
      ui.notifications.info("MBF.Shop.BuyDone", { localize: true });
    } catch (err) {
      ui.notifications.error(err.message ?? String(err));
    }
    this.render();
  }

  static async #onSell(event, target) {
    const actor = this.actor;
    if (!actor) return;
    const items = Object.fromEntries(Object.entries(this.#sell).filter(([, n]) => n > 0));
    target.disabled = true;
    try {
      await sell(actor, items);
      this.#sell = {};
      ui.notifications.info("MBF.Shop.SellDone", { localize: true });
    } catch (err) {
      ui.notifications.error(err.message ?? String(err));
    }
    this.render();
  }

  static async #onCommission(event, target) {
    const actor = this.actor;
    const key = this.#job;
    if (!actor || !key) return;
    target.disabled = true;
    try {
      await commission(actor, key, this.#pieces[key] ?? 1);
      ui.notifications.info("MBF.Commission.Done", { localize: true });
    } catch (err) {
      ui.notifications.error(err.message ?? String(err));
    }
    this.render();
  }
}

export function openShopWindow() {
  if (!shopState().open) return ui.notifications.warn("MBF.Shop.Closed", { localize: true });
  const existing = foundry.applications.instances.get(ID);
  if (existing) return existing.render({ force: true });
  return new ShopWindow().render({ force: true });
}

/** Re-render on shop changes and on changes to the trading character's money or items. */
export function registerShopWindowRefresh() {
  const refresh = actor => {
    const app = foundry.applications.instances.get(ID);
    if (!app?.rendered) return;
    if (!actor || app.actor === actor) app.render();
  };
  Hooks.on(SHOP_HOOK, shop => {
    const app = foundry.applications.instances.get(ID);
    if (!shop.open && app?.rendered) {
      ui.notifications.info("MBF.Shop.ClosedNow", { localize: true });
      return app.close();
    }
    refresh(null);
  });
  Hooks.on("updateActor", actor => refresh(actor));
  for (const event of ["createItem", "updateItem", "deleteItem"]) {
    Hooks.on(event, item => refresh(item.parent));
  }
}
