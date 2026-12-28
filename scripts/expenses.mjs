/**
 * Expenses: every player character has a lifestyle (Low … Luxurious, a custom amount, or none).
 * On top of it the GM can add recurring charges (a rate, a licence …: reason, amount a week, and a
 * number of payments or until removed). On every Debyte Day the CDBF collects a week of all that from
 * the character's money (Bits, Bytes, Chunks on the sheet); what they cannot pay stays as debt and is
 * collected first next time.
 *
 * World setting "Expenses on Debyte Day": collect automatically, ask the GM first, or off.
 * Only the active GM collects. Every Debyte Day counts once – also when time jumps over several
 * (they are collected together), and not again when the GM steps back and forward.
 *
 * Data: actor flag `expenses` = { tier, custom (Bits a week), debt (Bits), charges: [{ id, reason,
 * amount (Bits a week), left (payments, null = until removed) }] };
 * world setting `expensePrices` = Bits a week per tier.
 */
import { MODULE_ID } from "./data.mjs";
import { CALENDAR_HOOKS, getDate } from "./calendar.mjs";
import { formatDate } from "./calendar-rules.mjs";
import { formatCost, cleanWallet } from "./money.mjs";
import {
  CHOICES, DEFAULT_PRICES, CHARGES_MAX, cleanPrices, cleanExpense, cleanCharge, weeklyCost, chargesPerWeek, bitsToCost,
  debyteDaysBetween, chargeCharacter
} from "./expense-rules.mjs";
import { overviewCharacters } from "./crafting-overview.mjs";
import { cardHtml } from "./calendar-cards.mjs";
import { esc } from "./gm.mjs";
import { ask } from "./dialogs.mjs";

export const EXPENSES_MODE_SETTING = "expensesMode";
export const EXPENSES_PRICES_SETTING = "expensePrices";
const CHARGED_SETTING = "expensesCharged";
const FLAG = "expenses";
/** Redraw hook for the windows that show expenses. */
export const EXPENSES_HOOK = `${MODULE_ID}.expensesChanged`;

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

/** Bits as "1 Chunk · 3 Bytes". */
export const money = n => formatCost(bitsToCost(n));
export const tierLabel = tier => L(`MBF.Expenses.Tier.${CHOICES.includes(tier) ? tier : "none"}`);

export function registerExpenses() {
  game.settings.register(MODULE_ID, EXPENSES_MODE_SETTING, {
    name: "MBF.Settings.Expenses.Name",
    hint: "MBF.Settings.Expenses.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      auto: "MBF.Settings.Expenses.auto",
      ask: "MBF.Settings.Expenses.ask",
      off: "MBF.Settings.Expenses.off"
    },
    default: "auto",
    onChange: () => Hooks.callAll(EXPENSES_HOOK)
  });
  game.settings.register(MODULE_ID, EXPENSES_PRICES_SETTING, {
    scope: "world",
    config: false,
    type: Object,
    default: { ...DEFAULT_PRICES },
    onChange: () => Hooks.callAll(EXPENSES_HOOK)
  });
  game.settings.register(MODULE_ID, CHARGED_SETTING, {
    scope: "world",
    config: false,
    type: Object,
    default: { day: null }
  });
}

/* -------------------------------------------- */
/*  Reading and setting                         */
/* -------------------------------------------- */

export const expensesMode = () => game.settings.get(MODULE_ID, EXPENSES_MODE_SETTING);
export const prices = () => cleanPrices(game.settings.get(MODULE_ID, EXPENSES_PRICES_SETTING));
export const expenseOf = actor => cleanExpense(actor?.getFlag(MODULE_ID, FLAG));

const perWeek = n => F("MBF.Expenses.PerWeekOf", { amount: money(n) });

/** "6 payments left", "Last payment" or "" (runs until it is removed). */
export function leftText(left) {
  if (left === null) return "";
  return left === 1 ? L("MBF.Expenses.LastPayment") : F("MBF.Expenses.PaymentsLeft", { n: left });
}

/** What the windows show about a character: lifestyle, other charges, cost per week, debt. */
export function expenseView(actor) {
  const e = expenseOf(actor);
  const weekly = weeklyCost(e, prices());
  const total = weekly + chargesPerWeek(e);
  return {
    id: actor.id, name: actor.name, tier: e.tier, tierLabel: tierLabel(e.tier),
    weekly, weeklyText: weekly ? perWeek(weekly) : "–",
    charges: e.charges.map(c => ({ ...c, amountText: perWeek(c.amount), leftText: leftText(c.left) })),
    total, totalText: total ? perWeek(total) : "–",
    debt: e.debt, debtText: e.debt ? money(e.debt) : "", custom: e.custom
  };
}

/** What the CDBF would collect from a character now for one week, and how much of it they cannot pay (Bits). */
export function dueNow(actor) {
  const r = chargeCharacter({ wallet: actor.system.gold, expense: expenseOf(actor), prices: prices() });
  return { due: r?.due ?? 0, short: r?.debt ?? 0 };
}

/** GM: change a character's lifestyle ({ tier, custom }), debt ({ debt }) or charges, amounts in Bits. */
export async function setExpense(actor, changes) {
  if (!game.user.isGM) throw new Error(L("MBF.GM.OnlyGM"));
  const next = cleanExpense({ ...expenseOf(actor), ...changes });
  await actor.setFlag(MODULE_ID, FLAG, next);
  return next;
}

/** A charge as typed, checked: reason, amount and payments (empty = until removed). */
function checkedCharge(data) {
  if (!String(data.reason ?? "").trim()) throw new Error(L("MBF.Expenses.Error.Reason"));
  if (!(Number(data.amount) >= 1)) throw new Error(L("MBF.Expenses.Error.Amount"));
  const open = data.left === null || data.left === undefined || data.left === "";
  if (!open && !(Number(data.left) >= 1)) throw new Error(L("MBF.Expenses.Error.Payments"));
  return cleanCharge(data);
}

/** GM: a new recurring charge { reason, amount (Bits a week), left (payments; empty = until removed) }. */
export async function addCharge(actor, data) {
  const { charges } = expenseOf(actor);
  if (charges.length >= CHARGES_MAX) throw new Error(F("MBF.Expenses.Error.TooMany", { max: CHARGES_MAX }));
  const charge = checkedCharge({ ...data, id: foundry.utils.randomID() });
  await setExpense(actor, { charges: [...charges, charge] });
  return charge;
}

/** GM: change a charge. */
export async function updateCharge(actor, id, changes) {
  const { charges } = expenseOf(actor);
  const old = charges.find(c => c.id === id);
  if (!old) throw new Error(L("MBF.Expenses.Error.Gone"));
  const charge = checkedCharge({ ...old, ...changes, id });
  await setExpense(actor, { charges: charges.map(c => (c.id === id ? charge : c)) });
  return charge;
}

/** GM: remove a charge. */
export async function removeCharge(actor, id) {
  await setExpense(actor, { charges: expenseOf(actor).charges.filter(c => c.id !== id) });
}

/** GM: new prices (Bits a week per tier; missing tiers stay). */
export async function setPrices(changes) {
  if (!game.user.isGM) throw new Error(L("MBF.GM.OnlyGM"));
  await game.settings.set(MODULE_ID, EXPENSES_PRICES_SETTING, cleanPrices({ ...prices(), ...changes }));
}

/** Is there anything for the CDBF to collect? (Then the expenses card replaces the plain Debyte card.) */
export function expensesDue() {
  if (expensesMode() === "off") return false;
  const p = prices();
  return overviewCharacters().some(actor => {
    const e = expenseOf(actor);
    return e.debt > 0 || e.charges.length > 0 || weeklyCost(e, p) > 0;
  });
}

/* -------------------------------------------- */
/*  Collecting                                  */
/* -------------------------------------------- */

function bill(weeks) {
  const p = prices();
  return overviewCharacters().map(actor => {
    const result = chargeCharacter({ wallet: actor.system.gold, expense: expenseOf(actor), prices: p, weeks });
    return result && { actor, ...result };
  }).filter(Boolean);
}

/** What a sum is made of: "Lifestyle 2 Chunks + Sanfid rate 4 Bytes" – "" when it is the lifestyle alone. */
function partsText(r) {
  if (!r.billed.length && !(r.oldDebt && r.lifestyle)) return r.oldDebt ? L("MBF.Expenses.OldDebt") : "";
  return [
    ...(r.oldDebt ? [`${L("MBF.Expenses.OldDebt")} ${money(r.oldDebt)}`] : []),
    ...(r.lifestyle ? [`${L("MBF.Expenses.Lifestyle")} ${money(r.lifestyle)}`] : []),
    ...r.billed.map(b => `${b.reason} ${money(b.amount)}${b.last ? ` (${L("MBF.Expenses.LastPayment")})` : ""}`)
  ].join(" + ");
}
const partsHtml = r => (partsText(r) ? `<span class="mbf-exp-parts">${esc(partsText(r))}</span>` : "");

/** The bill of the CDBF: one entry per character, what it is made of, and who cannot pay. */
function askToCollect(rows, weeks, date) {
  const lines = rows.map(r => `<li>
      <strong>${esc(r.actor.name)}</strong><span class="mbf-exp-due">${esc(money(r.due))}</span>
      ${partsHtml(r)}${r.debt ? `<span class="mbf-exp-short">${esc(F("MBF.Expenses.Short", { amount: money(r.debt) }))}</span>` : ""}
    </li>`).join("");
  return ask({
    title: L("MBF.Expenses.AskTitle"), icon: "fa-coins", width: 520, classes: ["mbf-expenses-ask"],
    body: `<div class="mb-ticket mbf-exp-sheet">
      <div class="mbf-exp-bind"><strong>${esc(L("MBF.Calendar.CDBF"))}</strong><span>${esc(L("MBF.Expenses.Bank"))}</span><span class="mbf-exp-when">${esc(formatDate(date))}</span></div>
      <div class="mbf-exp-title"><h3>${esc(weeks > 1 ? F("MBF.Expenses.AskMany", { weeks }) : L("MBF.Expenses.AskOne"))}</h3></div>
      <ul class="mbf-exp-bill">${lines}</ul>
    </div>`,
    yes: L("MBF.Expenses.Collect"), yesIcon: "fa-coins", no: L("MBF.Expenses.Skip")
  });
}

/**
 * GM: collect `weeks` weeks of expenses and charges now (debts first). ask: show the list and wait for a yes.
 * Posts the Debyte card (to the GM and the owners of the characters). Returns the rows collected.
 */
export async function collectExpenses({ weeks = 1, date = getDate(), ask: first = false } = {}) {
  if (!game.user.isGM) throw new Error(L("MBF.GM.OnlyGM"));
  if (!bill(weeks).length) {
    if (first) ui.notifications.info(L("MBF.Expenses.Nothing"));
    return [];
  }
  if (first && !(await askToCollect(bill(weeks), weeks, date))) {
    ui.notifications.info(L("MBF.Expenses.Skipped"));
    return [];
  }
  // Read the money again after the question: it may have changed meanwhile.
  const rows = bill(weeks);
  for (const r of rows) {
    const wallet = cleanWallet(r.wallet);
    await r.actor.update({
      "system.gold.coins": wallet.coins,
      "system.gold.handfuls": wallet.handfuls,
      "system.gold.bags": wallet.bags,
      [`flags.${MODULE_ID}.${FLAG}`]: { ...expenseOf(r.actor), debt: r.debt, charges: r.charges }
    });
  }
  if (rows.length) await postExpensesCard(rows, weeks, date);
  return rows;
}

function cardLine(r) {
  const actor = `<strong>${esc(r.actor.name)}</strong>`;
  if (!r.debt) return F("MBF.Expenses.Card.Paid", { actor, paid: esc(money(r.paid)) });
  if (!r.paid) return F("MBF.Expenses.Card.Nothing", { actor, debt: esc(money(r.debt)) });
  return F("MBF.Expenses.Card.PaidOwes", { actor, paid: esc(money(r.paid)), debt: esc(money(r.debt)) });
}

async function postExpensesCard(rows, weeks, date) {
  const owners = new Set(game.users.filter(u => u.isGM).map(u => u.id));
  for (const r of rows) {
    for (const u of game.users) if (!u.isGM && r.actor.testUserPermission(u, "OWNER")) owners.add(u.id);
  }
  const lines = rows.map(r => cardLine(r) + partsHtml(r));
  if (weeks > 1) lines.unshift(esc(F("MBF.Expenses.Card.Weeks", { weeks })));
  await ChatMessage.create({
    speaker: { alias: L("MBF.Calendar.CDBF") },
    whisper: [...owners],
    content: cardHtml({ kind: "debyte", icon: "fa-coins", head: L("MBF.Calendar.Card.DebyteHead"), date: date.text ?? formatDate(date), lines }),
    flags: { [MODULE_ID]: { calendarCard: "expenses" } }
  });
}

/** The Debyte Days a move of time went over: [from, to] in absolute days, counted only once. */
let chargedDay = null;

async function onNewDay(now, before) {
  if (!game.user.isActiveGM || !(now.abs > before.abs)) return;
  const mode = expensesMode();
  if (mode === "off") return;
  const stored = game.settings.get(MODULE_ID, CHARGED_SETTING)?.day;
  const last = Math.max(...[before.abs, stored, chargedDay].filter(Number.isFinite));
  const weeks = debyteDaysBetween(last, now.abs);
  if (!weeks) return;
  chargedDay = now.abs;
  await game.settings.set(MODULE_ID, CHARGED_SETTING, { day: now.abs });
  try {
    await collectExpenses({ weeks, date: now, ask: mode === "ask" });
  } catch (err) {
    console.error(`${MODULE_ID} | expenses`, err);
    ui.notifications.error(err.message);
  }
}

/** Ready: collect on Debyte Day, redraw when a character's money or lifestyle changes. */
export function registerExpensesClock() {
  Hooks.on(CALENDAR_HOOKS.newDay, onNewDay);
  Hooks.on("updateActor", (actor, changes) => {
    if (actor.type !== "character") return;
    if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.${FLAG}`) || foundry.utils.hasProperty(changes, "system.gold")) {
      Hooks.callAll(EXPENSES_HOOK);
    }
  });
}
