/**
 * Selling scrap from the inventory. The item menu (⋮) of a scrap item gets "Sell":
 *  - a shop is open: the Scrap Shack opens at Sell – an open shop is the GM's approval;
 *  - no shop: the window "Sell scrap" with the same list. The GM gets one request for everything
 *    chosen ("Approve / Deny" – in Ferrond you sell in town). Only on approval the pieces leave the
 *    inventory and their worth is added: Shards → Bits, Metals → Bytes, Components → Chunks.
 */
import { MODULE_ID, QUERY, CURRENCY } from "./data.mjs";
import { askGM, once, requireGM, esc } from "./gm.mjs";
import { cleanWallet, formatCost, DENOMINATIONS } from "./money.mjs";
import { scrapInfo } from "./scrap.mjs";
import { SellList, SELL_LIST, sellLabel, readSale, settleSale } from "./sale.mjs";
import { shopState } from "./shop.mjs";
import { openShopWindow } from "./shop-window.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

/** The GM has up to ten minutes to answer. */
const ANSWER_TIME = 10 * 60 * 1000;

export function registerSellQueries() {
  CONFIG.queries[QUERY.sell] = handleSell;
}

/** Hook "getCharacterSheetContextOptions": add "Sell" for scrap items. */
export function addSellOption(app, options) {
  options.push({
    label: "MBF.Sell.Menu",
    icon: '<i class="fa-solid fa-hand-holding-dollar"></i>',
    visible: target => {
      const item = itemFromTarget(target);
      return Boolean(item?.isOwner && scrapInfo(item) && (item.system.quantity ?? 0) > 0);
    },
    onClick: (event, target) => {
      const item = itemFromTarget(target);
      if (item) startSale(item);
    }
  });
}

function itemFromTarget(target) {
  const uuid = target?.closest?.("[data-item-uuid]")?.dataset.itemUuid;
  if (!uuid) return null;
  const item = fromUuidSync(uuid);
  return item?.documentName === "Item" ? item : null;
}

/** Open the right list with every piece of this item chosen. */
export function startSale(item) {
  const actor = item?.parent;
  if (actor?.documentName !== "Actor" || !scrapInfo(item)) return;
  if (shopState().open && actor.type === "character") return openShopWindow({ sell: item });
  const app = foundry.applications.instances.get(windowId(actor)) ?? new SellWindow(actor);
  app.choose(item);
  return app.render({ force: true });
}

/* -------------------------------------------- */
/*  Player: what and how many                   */
/* -------------------------------------------- */

const windowId = actor => `mbf-sell-${actor.id}`;

export class SellWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["mbf-sell-window", "mbf-ui"],
    window: { title: "MBF.Sell.Title", icon: "fa-solid fa-hand-holding-dollar", resizable: true },
    position: { width: 1080, height: "auto" },
    actions: {
      mbfSellQty: SellWindow.#onQty,
      mbfSellAll: SellWindow.#onAll,
      mbfSell: SellWindow.#onSell
    }
  };

  static PARTS = {
    body: { template: `modules/${MODULE_ID}/templates/sell-window.hbs`, templates: [SELL_LIST], scrollable: [".mb-main"] }
  };

  #list = new SellList();
  /** The GM is being asked. */
  #waiting = false;

  constructor(actor, options = {}) {
    super({ ...options, id: windowId(actor) });
    this.actor = actor;
  }

  choose(item) {
    if (!this.#waiting) this.#list.add(item);
  }

  async _prepareContext() {
    const wallet = cleanWallet(this.actor.system.gold);
    const sell = this.#list.context(this.actor, { locked: this.#waiting });
    const isGM = game.user.isGM;
    return {
      sell,
      actorName: this.actor.name,
      note: isGM ? "" : L("MBF.Sell.NeedsGM"),
      wallet: [...DENOMINATIONS].reverse().map(d => ({ icon: CURRENCY[d].icon, label: CURRENCY[d].label, value: wallet[d] })),
      button: this.#waiting ? L("MBF.Sell.WaitingShort") : isGM ? sellLabel(sell.count) : L("MBF.Sell.Ask"),
      buttonIcon: this.#waiting ? "fa-hourglass-half" : "fa-hand-holding-dollar",
      off: this.#waiting || !sell.count
    };
  }

  static #onQty(event, target) {
    this.#list.step(target);
    this.render();
  }

  static #onAll(event, target) {
    this.#list.all(this.actor, target);
    this.render();
  }

  static async #onSell() {
    const items = this.#list.items(this.actor);
    if (this.#waiting || !Object.keys(items).length) return;
    this.#waiting = true;
    this.render();
    let sold = false;
    try {
      const result = await askGM(QUERY.sell, { actorUuid: this.actor.uuid, items }, { timeout: ANSWER_TIME });
      sold = Boolean(result?.approved);
      if (sold) ui.notifications.info(F("MBF.Sell.Done", { price: formatCost(result.earned) }));
      else ui.notifications.warn("MBF.Sell.Denied", { localize: true });
    } catch (err) {
      ui.notifications.error(err.message ?? String(err));
    }
    this.#waiting = false;
    if (!this.rendered) return; // closed while the GM decided
    if (sold) return this.close();
    this.render();
  }
}

/** The list follows the inventory and the money. */
export function registerSellWindowRefresh() {
  const refresh = actor => {
    const app = actor?.id ? foundry.applications.instances.get(windowId(actor)) : null;
    if (app?.rendered) app.render();
  };
  Hooks.on("updateActor", refresh);
  for (const event of ["createItem", "updateItem", "deleteItem"]) Hooks.on(event, item => refresh(item.parent));
}

/* -------------------------------------------- */
/*  GM: approve, then sell                      */
/* -------------------------------------------- */

async function handleSell({ actorUuid, items }, { user }) {
  requireGM();
  return once(`sell.${actorUuid}`, async () => {
    const actor = await fromUuid(actorUuid);
    if (actor?.documentName !== "Actor") throw new Error(L("MBF.Sell.NoItem"));
    if (!user.isGM && !actor.testUserPermission(user, "OWNER")) throw new Error(L("MBF.Sell.NotYours"));
    let sale = readSale(actor, items);

    // The GM decides. A sale the GM starts needs no second question.
    if (!user.isGM) {
      const parts = sale.pieces.map(({ item, qty }) => `<span class="mb-part"><img src="${esc(item.img)}" alt="">${qty} ${esc(item.name)}</span>`).join("");
      const approved = await DialogV2.confirm({
        window: { title: "MBF.Sell.RequestTitle", icon: "fa-solid fa-hand-holding-dollar" },
        classes: ["mbf-ui", "mb-gm"],
        position: { width: 480 },
        content: `<div class="mb-gm-main">
          <p class="mb-lead">${F("MBF.Sell.Request", { user: esc(user.name), actor: `<strong>${esc(actor.name)}</strong>` })}</p>
          <div class="mbf-pouch">${parts}</div>
          <div><div class="mb-caps">${esc(L("MBF.Sell.For"))}</div><div class="mb-bar-total">${esc(formatCost(sale.earned))}</div></div>
        </div>`,
        yes: { label: "MBF.Sell.Approve", icon: "fa-solid fa-check" },
        no: { label: "MBF.Sell.Deny", icon: "fa-solid fa-xmark" },
        rejectClose: false
      });
      if (!approved) return { approved: false };
      // The inventory may have changed while the GM was deciding.
      try {
        sale = readSale(actor, items);
      } catch {
        throw new Error(L("MBF.Sell.Changed"));
      }
    }

    const list = sale.pieces.map(({ item, qty }) => `${qty} × ${esc(item.name)}`).join(", ");
    await settleSale(actor, sale);
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<p class="mbf-sale"><i class="fa-solid fa-hand-holding-dollar"></i> ${F("MBF.Sell.Chat", {
        actor: esc(actor.name), items: list, price: esc(formatCost(sale.earned))
      })}</p>`
    });
    return { approved: true, earned: sale.earned };
  });
}
