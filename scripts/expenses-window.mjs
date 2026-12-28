/**
 * The GM's Expenses window (from the calendar): the CDBF's statement for one week. Every player
 * character with their money, their lifestyle and what is due, below them old debt and other charges
 * (rates, licences …), and who would fall short. "Collect now" on the slip at the end collects that
 * week from everyone (after a question). Beside it the prices per week. Changes save at once.
 */
import { MODULE_ID, CURRENCY } from "./data.mjs";
import { DENOMINATIONS, formatCost, cleanWallet } from "./money.mjs";
import { CHOICES, TIERS, REASON_MAX, PAYMENTS_MAX, bitsToCost, costToBits } from "./expense-rules.mjs";
import {
  EXPENSES_HOOK, expensesMode, prices, expenseOf, expenseView, dueNow, setExpense, setPrices, collectExpenses, money,
  addCharge, updateCharge, removeCharge
} from "./expenses.mjs";
import { daysUntil } from "./calendar.mjs";
import { durationText } from "./calendar-display.mjs";
import { overviewCharacters } from "./crafting-overview.mjs";
import { run } from "./rustling-window.mjs";
import { esc } from "./gm.mjs";
import { ask } from "./dialogs.mjs";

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
    position: { width: 1100, height: 680 },
    actions: {
      mbfCollect: ExpensesWindow.#onCollect,
      mbfClearDebt: ExpensesWindow.#onClearDebt,
      mbfAddCharge: ExpensesWindow.#onAddCharge,
      mbfEditCharge: ExpensesWindow.#onEditCharge,
      mbfRemoveCharge: ExpensesWindow.#onRemoveCharge
    }
  };

  static PARTS = {
    body: { template: `modules/${MODULE_ID}/templates/expenses.hbs`, scrollable: [".mb-main"] }
  };

  async _prepareContext() {
    const p = prices();
    const rows = overviewCharacters().map(actor => {
      const view = expenseView(actor);
      const { due, short } = dueNow(actor);
      return {
        ...view,
        charges: view.charges.map(c => ({ ...c, sumText: money(c.amount) })),
        due,
        dueText: due ? money(due) : "–",
        shortText: short ? F("MBF.Expenses.Short", { amount: money(short) }) : "",
        // The lifestyle's own price only where the sum holds more than that (a custom one stands in its fields).
        lifestyleText: view.weekly && due !== view.weekly && view.tier !== "custom" ? money(view.weekly) : "",
        choices: CHOICES.map(c => ({ value: c, label: L(`MBF.Expenses.Tier.${c}`), selected: c === view.tier })),
        isCustom: view.tier === "custom",
        customInputs: moneyInputs(view.custom),
        hasText: costToBits(cleanWallet(actor.system.gold)) ? F("MBF.Expenses.Has", { amount: formatCost(cleanWallet(actor.system.gold)) }) : L("MBF.Expenses.HasNothing"),
        tierAria: F("MBF.Expenses.TierOf", { actor: actor.name }),
        clearLabel: F("MBF.Expenses.ClearDebt", { actor: actor.name }),
        addLabel: F("MBF.Expenses.AddChargeTo", { actor: actor.name })
      };
    });
    const total = rows.reduce((sum, r) => sum + r.due, 0);
    const next = daysUntil("debyte");
    const mode = expensesMode();
    return {
      sub: L(`MBF.Expenses.Mode.${mode}`),
      when: next ? F("MBF.Expenses.NextIn", { when: durationText(next) }) : L("MBF.Expenses.NextToday"),
      off: mode === "off",
      rows,
      hasRows: rows.length > 0,
      anyDue: total > 0,
      total: total ? money(total) : "–",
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

  static async #onAddCharge(event, target) {
    const actor = game.actors.get(target.dataset.actor);
    if (actor) await chargeDialog(actor);
  }

  static async #onEditCharge(event, target) {
    const actor = game.actors.get(target.dataset.actor);
    const charge = actor && expenseOf(actor).charges.find(c => c.id === target.dataset.id);
    if (charge) await chargeDialog(actor, charge);
  }

  static async #onRemoveCharge(event, target) {
    const actor = game.actors.get(target.dataset.actor);
    const charge = actor && expenseOf(actor).charges.find(c => c.id === target.dataset.id);
    if (!charge) return;
    const yes = await ask({
      title: L("MBF.Expenses.Title"), icon: "fa-wallet", danger: true,
      question: F("MBF.Expenses.RemoveChargeAsk", { reason: esc(charge.reason) }),
      note: F("MBF.Expenses.RemoveChargeNote", { actor: esc(actor.name), amount: esc(money(charge.amount)) }),
      yes: L("MBF.Expenses.RemoveCharge"), yesIcon: "fa-trash"
    });
    if (yes) await run(() => removeCharge(actor, charge.id));
  }

  static async #onClearDebt(event, target) {
    const actor = game.actors.get(target.dataset.actor);
    if (!actor) return;
    const debt = expenseOf(actor).debt;
    const yes = await ask({
      title: L("MBF.Expenses.Title"), icon: "fa-wallet", danger: true,
      question: F("MBF.Expenses.ClearDebtAsk", { actor: esc(actor.name) }), note: F("MBF.Expenses.ClearDebtNote", { amount: esc(money(debt)) }),
      yes: L("MBF.Expenses.ClearDebtYes"), yesIcon: "fa-eraser"
    });
    if (yes) await run(() => setExpense(actor, { debt: 0 }));
  }
}

/** Add or change a recurring charge: reason, amount a week, number of payments (empty = until removed). */
async function chargeDialog(actor, charge = null) {
  const coins = moneyInputs(charge?.amount ?? 0)
    .map(i => `<label><input type="number" name="${i.d}" min="0" step="1" value="${i.value}"><span class="mb-caps">${esc(i.label)}</span></label>`).join("");
  const content = `<div class="mb-gm-main standard-form mbf-exp-charge-form">
    <div class="form-group"><label>${esc(L("MBF.Expenses.Reason"))}</label><div class="form-fields"><input type="text" name="reason" maxlength="${REASON_MAX}" value="${esc(charge?.reason ?? "")}" placeholder="${esc(L("MBF.Expenses.ReasonHint"))}" required autofocus></div></div>
    <div class="form-group"><label>${esc(L("MBF.Expenses.PerWeek"))}</label><div class="form-fields mbf-exp-money">${coins}</div></div>
    <div class="form-group"><label>${esc(L("MBF.Expenses.Payments"))}</label><div class="form-fields"><input type="number" name="left" min="1" max="${PAYMENTS_MAX}" step="1" value="${charge?.left ?? ""}" placeholder="${esc(L("MBF.Expenses.UntilRemoved"))}"></div></div>
  </div>`;
  const data = await foundry.applications.api.DialogV2.prompt({
    window: { title: F(charge ? "MBF.Expenses.EditChargeOf" : "MBF.Expenses.AddChargeTo", { actor: actor.name }), icon: "fa-solid fa-file-invoice-dollar" },
    classes: ["mbf-ui", "mb-gm", "mbf-expenses-dialog"],
    position: { width: 560 },
    content,
    ok: {
      label: L(charge ? "MBF.Calendar.Save" : "MBF.Expenses.AddCharge"),
      icon: "fa-solid fa-check",
      callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
    },
    rejectClose: false
  });
  if (!data) return;
  const changes = { reason: data.reason, amount: costToBits(data), left: data.left };
  await run(() => (charge ? updateCharge(actor, charge.id, changes) : addCharge(actor, changes)));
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
