/**
 * GM window "Scrap Shack": the shop front – name, workshop, shutter up or down – and the daily stock
 * on the same shelves the players see. While the shop is open every change saves at once; before
 * that they wait in the window until the shop opens.
 */
import { MODULE_ID, SCRAP_ITEMS, KINDS, KIND_ORDER, CURRENCY, formatAmount } from "./data.mjs";
import { MAX_STOCK, STOCK_DIE, cleanStock } from "./shop-rules.mjs";
import { shopState, rollStock, openShop, updateShop, newDay, closeShop, pieceView, SHOP_HOOK } from "./shop.mjs";
import { openShopWindow, SHELVES } from "./shop-window.mjs";
import { run } from "./rustling-window.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

export class ShopManager extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "mbf-shop-manager",
    classes: ["mbf-shop-manager", "mbf-ui", "mb-gm"],
    window: { title: "MBF.Shop.ManagerTitle", icon: "fa-solid fa-store", resizable: true },
    position: { width: 886, height: 910 },
    // Every action starts with "mbf": Foundry handles "close" and "tab" itself.
    actions: {
      mbfOpenShop: ShopManager.#onOpenShop,
      mbfCloseShop: ShopManager.#onCloseShop,
      mbfReroll: ShopManager.#onReroll,
      mbfNewDay: ShopManager.#onNewDay,
      mbfBrowse: () => openShopWindow()
    }
  };

  static PARTS = {
    body: { template: `modules/${MODULE_ID}/templates/shop-manager.hbs`, templates: [SHELVES], scrollable: [".mb-main"] }
  };

  /** What the GM has set while the shop is closed: { name, workshop, stock } (the stock is rolled once). */
  #draft = {};
  /** Changes are saved one after the other: leaving a field and clicking a button come close together. */
  #saving = Promise.resolve();

  #save(fn) {
    return this.#saving = this.#saving.then(() => run(fn));
  }

  /** Render, but never under the GM's fingers: a field being typed in is finished first. */
  refresh() {
    const field = this.element.ownerDocument.activeElement;
    if (this.element.contains(field) && field.matches("input") && field.value !== field.defaultValue) field.addEventListener("blur", () => this.render(), { once: true });
    else this.render();
  }

  async _prepareContext() {
    const shop = shopState();
    if (!shop.open) this.#draft.stock ??= await rollStock();
    const { name, workshop, stock } = shop.open ? shop : { ...shop, ...this.#draft, stock: cleanStock(this.#draft.stock) };
    return {
      name,
      workshops: ["scraphead", "patcher", "both"].map(w => ({ key: w, label: L(`MBF.Commission.Workshop.${w}`), selected: w === workshop })),
      open: shop.open,
      status: shop.open ? F("MBF.Shop.StatusOpen", { day: shop.day }) : L("MBF.Shop.ChipClosed"),
      groups: KIND_ORDER.map(kind => ({
        label: KINDS[kind].plural,
        die: F("MBF.Shop.StockDie", { die: STOCK_DIE[kind] }),
        rows: SCRAP_ITEMS.filter(i => i.kind === kind).map(i => {
          const p = pieceView(i.key);
          return {
            key: i.key, name: p.name, img: p.img, coin: CURRENCY[KINDS[kind].currency].icon, price: formatAmount(p.price, p.currency),
            edit: true, stock: stock[i.key], out: !stock[i.key], max: MAX_STOCK
          };
        })
      }))
    };
  }

  /** A change: saved at once in an open shop, kept in the draft before that. */
  _onRender(context, options) {
    super._onRender?.(context, options);
    const root = this.element;
    root.querySelector("input[name='name']")?.addEventListener("change", e => this.#set({ name: e.target.value.trim() }));
    root.querySelector("select[name='workshop']")?.addEventListener("change", e => this.#set({ workshop: e.target.value }));
    for (const input of root.querySelectorAll("input[data-mbf-stock]")) {
      input.addEventListener("change", () => this.#set({ stock: { [input.dataset.mbfStock]: Number(input.value) } }));
    }
  }

  async #set({ name, workshop, stock }) {
    if (shopState().open) {
      await this.#save(() => updateShop({ name, workshop, stock }));
      if (name === "") this.refresh(); // an empty name is not saved: show the old one again
      return;
    }
    if (name !== undefined) this.#draft.name = name;
    if (workshop) this.#draft.workshop = workshop;
    if (stock) this.#draft.stock = cleanStock({ ...this.#draft.stock, ...stock });
    this.refresh();
  }

  static async #onOpenShop() {
    const { name, workshop, stock } = { ...shopState(), ...this.#draft };
    if (await this.#save(() => openShop(name, cleanStock(stock), workshop))) this.#draft = {};
  }

  static async #onNewDay() {
    await this.#save(() => newDay());
  }

  static async #onReroll() {
    this.#draft.stock = await rollStock();
    this.render();
  }

  static async #onCloseShop() {
    this.#draft = {}; // the window re-renders on the shop change and rolls a fresh stock
    await this.#save(() => closeShop());
  }
}

export function openShopManager() {
  if (!game.user.isGM) return;
  const existing = foundry.applications.instances.get("mbf-shop-manager");
  if (existing) return existing.render({ force: true });
  return new ShopManager().render({ force: true });
}

/** Keep the GM window up to date when the shop changes. */
export function registerShopManagerRefresh() {
  Hooks.on(SHOP_HOOK, () => {
    const app = foundry.applications.instances.get("mbf-shop-manager");
    if (app?.rendered) app.refresh();
  });
}
