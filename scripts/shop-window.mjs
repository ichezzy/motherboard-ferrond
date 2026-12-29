/**
 * Scrap Shack window for players (and the GM): buy, sell and have something built.
 * Every tab works the same way: choose on the left – scrap on shelves, your own scrap, or what the
 * workshop builds – and the slip on the right says what it comes to and has the button: a receipt
 * for buying and selling, a work order for commissions. Quantities survive re-renders (another
 * player buying, money changing).
 */
import { MODULE_ID, SCRAP_ITEMS, KINDS, KIND_ORDER, CURRENCY, formatAmount, scrapIcon } from "./data.mjs";
import { basketCost, cleanBasket } from "./shop-rules.mjs";
import { pay, addCosts, cleanWallet, formatCost, DENOMINATIONS } from "./money.mjs";
import { shopState, pieceView, buy, sell, commission, SHOP_HOOK } from "./shop.mjs";
import { SellList, SELL_LIST, sellLabel } from "./sale.mjs";
import { STAGES, PRODUCT_TYPES } from "./recipes.mjs";
import { allRecipes, productIcon, knowsRecipe } from "./crafting-rules.mjs";
import { workshopCan, commissionOrder, approvalReason, wageFor, durationOf } from "./commission-rules.mjs";
import { scrapCounts, blueprintKeys } from "./crafted-items.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);
const ID = "mbf-shop-window";
/** The shelves as a partial template (the GM's window shows the same ones). */
export const SHELVES = `modules/${MODULE_ID}/templates/shop-shelves.hbs`;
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

/** For the receipt: "5 Bits" never breaks between number and coin. */
const together = text => text.replace(/(\d) /g, "$1\u00a0");
const moneyText = cost => (Object.values(cost).some(n => n > 0) ? together(formatCost(cost)) : L("MBF.UI.Nothing"));
/** "Buy 3 pieces" – like the button for selling. */
const buyLabel = count => (count ? F(count === 1 ? "MBF.Shop.BuyOne" : "MBF.Shop.BuyMany", { count }) : L("MBF.Shop.Buy"));

export class ShopWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: ID,
    classes: ["mbf-shop-window", "mbf-ui"],
    window: { title: "MBF.Shop.Title", icon: "fa-solid fa-store", resizable: true },
    position: { width: 1166, height: 806 },
    // Every action starts with "mbf": Foundry handles "close" and "tab" itself.
    actions: {
      mbfTab: ShopWindow.#onTab,
      mbfQty: ShopWindow.#onQty,
      mbfSellQty: ShopWindow.#onSellQty,
      mbfSellAll: ShopWindow.#onSellAll,
      mbfJob: ShopWindow.#onJob,
      mbfPieces: ShopWindow.#onPieces,
      mbfBuy: ShopWindow.#onBuy,
      mbfSell: ShopWindow.#onSell,
      mbfCommission: ShopWindow.#onCommission
    }
  };

  static PARTS = {
    body: { template: `modules/${MODULE_ID}/templates/shop-window.hbs`, templates: [SELL_LIST, SHELVES], scrollable: [".mb-main"] }
  };

  #tab = "buy";
  #actorUuid = null;
  #buy = {};
  #sell = new SellList();
  #job = null;
  #pieces = {};

  /** Open at Sell with every piece of this item chosen (from its item menu). */
  offer(item) {
    if (this.actor !== item.parent) this.#sell.clear();
    this.#actorUuid = item.parent.uuid;
    this.#tab = "sell";
    this.#sell.add(item);
  }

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
          stock, stockText: stock ? F("MBF.UI.InStock", { count: stock }) : L("MBF.UI.SoldOut"),
          out: !stock, qty, canDec: qty > 0, canInc: qty < stock
        };
      })
    }));

    /* ---------- Sell ---------- */
    context.sell = this.#sell.context(actor);

    /* ---------- Receipt ---------- */
    if (this.#tab === "buy") {
      const basket = cleanBasket(this.#buy);
      const cost = basketCost(basket);
      const count = Object.values(basket).reduce((sum, n) => sum + n, 0);
      const rest = pay(wallet, cost);
      context.receipt = {
        title: L("MBF.UI.ShopTab.buy"), empty: L("MBF.UI.ReceiptEmpty.buy"),
        lines: Object.entries(basket).map(([key, qty]) => ({ qty, name: SCRAP_NAME[key], sum: formatCost(basketCost({ [key]: qty })) })),
        totalLabel: L("MBF.Commission.TotalLabel"), total: count ? together(formatCost(cost)) : "–",
        after: count && rest ? moneyText(rest) : "",
        note: count && !rest ? L("MBF.Shop.NotEnoughShort") : "",
        button: buyLabel(count), icon: "fa-cart-shopping", action: "mbfBuy", off: !count || !rest || !shop.open
      };
    } else if (this.#tab === "sell") {
      const { count, total, earned, lines } = context.sell;
      context.receipt = {
        title: L("MBF.UI.ShopTab.sell"), empty: L("MBF.UI.ReceiptEmpty.sell"), lines,
        totalLabel: L("MBF.UI.YouGet"), total: together(total), after: count ? moneyText(addCosts(wallet, earned)) : "", note: "",
        button: sellLabel(count), icon: "fa-hand-holding-dollar", action: "mbfSell", off: !count || !shop.open
      };
    }

    /* ---------- Have it built ---------- */
    if (this.#tab === "commission") Object.assign(context, this.#commissionContext(actor, shop, wallet));
    return context;
  }

  /** What this workshop builds for this character – Rare and up only with the character's blueprint. */
  #commissionContext(actor, shop, wallet) {
    const have = scrapCounts(actor);
    const blueprints = blueprintKeys(actor);
    const quote = (r, pieces = r.type === "consumable" ? Math.max(1, this.#pieces[r.key] ?? 1) : 1) => {
      const order = commissionOrder(r, have, shop.stock, pieces);
      const enough = pay(wallet, order.cost) !== null;
      return { pieces, order, enough, ok: !order.stockShort && enough && shop.open };
    };
    // What can be ordered now comes first (one piece counts, so that + and − do not move the list).
    const listed = allRecipes().filter(r => workshopCan(shop.workshop, r) && knowsRecipe(r, blueprints)).map(r => ({ r, now: quote(r, 1).ok }));
    const jobsHere = [...listed.filter(x => x.now), ...listed.filter(x => !x.now)].map(x => x.r);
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
      this.#sell.clear();
      this.render();
    });
  }

  /* ---------- Actions (this = the shop window) ---------- */

  static #onTab(event, target) {
    this.#tab = TABS.some(t => t.id === target.dataset.tab) ? target.dataset.tab : "buy";
    this.render();
  }

  static #onQty(event, target) {
    const key = target.dataset.key;
    this.#buy[key] = Math.max(0, (this.#buy[key] ?? 0) + Number(target.dataset.delta || 0));
    this.render(); // the context clamps to the stock
  }

  static #onSellQty(event, target) {
    this.#sell.step(target);
    this.render();
  }

  static #onSellAll(event, target) {
    this.#sell.all(this.actor, target);
    this.render();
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
    const items = this.#sell.items(actor);
    target.disabled = true;
    try {
      await sell(actor, items);
      this.#sell.clear();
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

/** sell: a scrap item to offer right away. */
export function openShopWindow({ sell } = {}) {
  if (!shopState().open) return ui.notifications.warn("MBF.Shop.Closed", { localize: true });
  const app = foundry.applications.instances.get(ID) ?? new ShopWindow();
  if (sell) app.offer(sell);
  return app.render({ force: true });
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
