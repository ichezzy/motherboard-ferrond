/**
 * The GM's Expenses window (from the calendar): every player character with their lifestyle, what a
 * week costs, their money and their debt; the prices per week below. Changes save at once.
 * "Collect now" collects one week from everyone (after a question).
 */
import { MODULE_ID, CURRENCY } from "./data.mjs";
import { DENOMINATIONS, formatCost, cleanWallet } from "./money.mjs";
import { CHOICES, TIERS, bitsToCost, costToBits } from "./expense-rules.mjs";
import {
  EXPENSES_HOOK, expensesMode, prices, expenseOf, expenseView, setExpense, setPrices, collectExpenses, money
} from "./expenses.mjs";
import { daysUntil } from "./calendar.mjs";
import { durationText } from "./calendar-display.mjs";
import { overviewCharacters } from "./crafting-overview.mjs";
import { run } from "./rustling-window.mjs";
import { esc } from "./gm.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);
const APP_ID = "mbf-expenses";

/** Chunks, Bytes, Bits – the order the inputs stand in. */
const ORDER = [...DENOMINATIONS].reverse();
const moneyInputs = n => {
  const cost = bitsToCost(n);
  return ORDER.map(d => ({ d, value: cost[d], label: CURRENCY[d].label }));
};

export class ExpensesWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: APP_ID,
    classes: ["mbf-expenses", "mbf-ui", "mb-gm"],
    window: { title: "MBF.Expenses.Title", icon: "fa-solid fa-wallet", resizable: true },
    position: { width: 980, height: 640 },
    actions: {
      mbfCollect: ExpensesWindow.#onCollect,
      mbfClearDebt: ExpensesWindow.#onClearDebt
    }
  };

  static PARTS = {
    body: { template: `modules/${MODULE_ID}/templates/expenses.hbs`, scrollable: [".mb-main"] }
  };

  async _prepareContext() {
    const p = prices();
    const rows = overviewCharacters().map(actor => {
      const view = expenseView(actor);
      return {
        ...view,
        choices: CHOICES.map(c => ({ value: c, label: L(`MBF.Expenses.Tier.${c}`), selected: c === view.tier })),
        isCustom: view.tier === "custom",
        customInputs: moneyInputs(view.custom),
        wallet: formatCost(cleanWallet(actor.system.gold)),
        tierAria: F("MBF.Expenses.TierOf", { actor: actor.name }),
        clearLabel: F("MBF.Expenses.ClearDebt", { actor: actor.name })
      };
    });
    const total = rows.reduce((sum, r) => sum + r.weekly, 0);
    const next = daysUntil("debyte");
    const mode = expensesMode();
    return {
      sub: [
        next ? F("MBF.Expenses.NextIn", { when: durationText(next) }) : L("MBF.Expenses.NextToday"),
        L(`MBF.Settings.Expenses.${mode}`)
      ].join(" · "),
      off: mode === "off",
      rows,
      hasRows: rows.length > 0,
      total: total ? F("MBF.Expenses.Total", { amount: money(total) }) : "",
      currencies: ORDER.map(d => CURRENCY[d].label),
      prices: TIERS.map(t => ({
        tier: t, label: L(`MBF.Expenses.Tier.${t}`), where: L(`MBF.Expenses.Where.${t}`), inputs: moneyInputs(p[t])
      }))
    };
  }

  /** Changes save at once: the lifestyle, a custom amount, a price. */
  _onRender(context, options) {
    super._onRender?.(context, options);
    const amountOf = row => costToBits(Object.fromEntries(
      [...row.querySelectorAll("input[data-mbf-coin]")].map(i => [i.dataset.mbfCoin, Number(i.value) || 0])
    ));
    for (const select of this.element.querySelectorAll("select[data-mbf-tier]")) {
      select.addEventListener("change", () => {
        const actor = game.actors.get(select.dataset.mbfTier);
        if (actor) run(() => setExpense(actor, { tier: select.value }));
      });
    }
    for (const input of this.element.querySelectorAll("[data-mbf-custom] input[data-mbf-coin]")) {
      input.addEventListener("change", () => {
        const row = input.closest("[data-mbf-custom]");
        const actor = game.actors.get(row.dataset.mbfCustom);
        if (actor) run(() => setExpense(actor, { custom: amountOf(row) }));
      });
    }
    for (const input of this.element.querySelectorAll("[data-mbf-price] input[data-mbf-coin]")) {
      input.addEventListener("change", () => {
        const row = input.closest("[data-mbf-price]");
        run(() => setPrices({ [row.dataset.mbfPrice]: amountOf(row) }));
      });
    }
  }

  static async #onCollect() {
    await run(() => collectExpenses({ weeks: 1, ask: true }));
  }

  static async #onClearDebt(event, target) {
    const actor = game.actors.get(target.dataset.actor);
    if (!actor) return;
    const debt = expenseOf(actor).debt;
    const yes = await foundry.applications.api.DialogV2.confirm({
      window: { title: L("MBF.Expenses.Title"), icon: "fa-solid fa-wallet" },
      classes: ["mbf-ui", "mb-gm"],
      content: `<p class="mb-lead">${esc(F("MBF.Expenses.ClearDebtAsk", { actor: actor.name, amount: money(debt) }))}</p>`,
      rejectClose: false
    });
    if (yes) await run(() => setExpense(actor, { debt: 0 }));
  }
}

/** GM: open the Expenses window. */
export function openExpenses() {
  if (!game.user.isGM) return ui.notifications.warn(L("MBF.GM.OnlyGM"));
  const app = foundry.applications.instances.get(APP_ID) ?? new ExpensesWindow();
  return app.render({ force: true });
}

/** Redraw the open window when money, lifestyle, prices or the date change. */
export function registerExpensesRefresh(calendarHook) {
  const refresh = foundry.utils.debounce(() => {
    const app = foundry.applications.instances.get(APP_ID);
    if (app?.rendered) app.render();
  }, 50);
  Hooks.on(EXPENSES_HOOK, refresh);
  Hooks.on(calendarHook, refresh);
}
