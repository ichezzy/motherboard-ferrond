/**
 * What happens when a day begins (only the active GM's client acts, so nothing comes twice):
 *   Debyte Day      a card for the GM only: the CDBF collects – unless expenses are collected,
 *                   then their card comes instead (expenses.mjs)
 *   Mendurance Day  a card for everyone: Lumenwerk takes the grid down; if the Scrap Shack is open,
 *                   it closes or the GM is asked (setting)
 *   Whiteout        on the last Mendurance Day: its own card for everyone instead
 *   1/1 of a year   Lumenwerk's announcement opens for the GM (unless the length is already known)
 * The cards only come when time moves forward onto the day (not when the GM steps back).
 */
import { MODULE_ID } from "./data.mjs";
import { CALENDAR_HOOKS, SHOP_MENDURANCE_SETTING, getDate } from "./calendar.mjs";
import { shopState, closeShop } from "./shop.mjs";
import { esc } from "./gm.mjs";
import { ask } from "./dialogs.mjs";
import { expensesDue } from "./expenses.mjs";

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);
const gmIds = () => game.users.filter(u => u.isGM).map(u => u.id);

/** A calendar card: icon, head, date, lines. */
export function cardHtml({ kind, icon, head, date, lines = [] }) {
  return `<div class="mbf-ui mbf-cal-card is-${kind}">
    <div class="mbf-cal-card-head"><i class="fa-solid ${icon}"></i><strong>${esc(head)}</strong>${date ? `<span>${esc(date)}</span>` : ""}</div>
    ${lines.map(line => `<p>${line}</p>`).join("")}
  </div>`;
}

async function post({ alias, whisper, ...card }) {
  await ChatMessage.create({
    speaker: { alias },
    ...(whisper ? { whisper } : {}),
    content: cardHtml(card),
    flags: { [MODULE_ID]: { calendarCard: card.kind } }
  });
}

async function onDebyte(date) {
  if (!game.user.isActiveGM || expensesDue()) return;
  await post({
    alias: L("MBF.Calendar.CDBF"), whisper: gmIds(), kind: "debyte", icon: "fa-coins",
    head: L("MBF.Calendar.Card.DebyteHead"), date: date.text, lines: [esc(L("MBF.Calendar.Card.DebyteText"))]
  });
}

async function onMendurance(date) {
  if (!game.user.isActiveGM) return;
  if (date.whiteout) {
    await post({
      alias: L("MBF.Calendar.Lumenwerk"), kind: "whiteout", icon: "fa-sun",
      head: L("MBF.Calendar.Card.WhiteoutHead"), date: date.text,
      lines: [esc(F("MBF.Calendar.Card.WhiteoutText", { year: date.year }))]
    });
  } else {
    await post({
      alias: L("MBF.Calendar.Lumenwerk"), kind: "mendurance", icon: "fa-plug-circle-xmark",
      head: L("MBF.Calendar.Card.MenduranceHead"), date: date.text, lines: [esc(L("MBF.Calendar.Card.MenduranceText"))]
    });
  }
  await shopOnMendurance();
}

/** The Scrap Shack on a Mendurance Day: close it, ask, or leave it. */
async function shopOnMendurance() {
  if (!shopState().open) return;
  const mode = game.settings.get(MODULE_ID, SHOP_MENDURANCE_SETTING);
  if (mode === "nothing") return;
  if (mode === "ask") {
    const yes = await ask({
      title: L("MBF.Calendar.Card.ShopTitle"), icon: "fa-store",
      question: F("MBF.Calendar.Card.ShopAsk", { name: esc(shopState().name) }), note: L("MBF.Calendar.Card.ShopNote"),
      yes: L("MBF.Shop.Close"), yesIcon: "fa-store-slash", no: L("MBF.Calendar.Card.ShopStay")
    });
    if (!yes) return;
  }
  try {
    await closeShop();
  } catch (err) {
    ui.notifications.warn(err.message);
  }
}

async function onNewYear(date) {
  if (!game.user.isActiveGM) return;
  // The year after the Whiteout: Lumenwerk has not announced its length yet.
  if (getDate().weeks !== null) return;
  const { openAnnouncement } = await import("./lumenwerk.mjs");
  openAnnouncement();
}

/** The card for everyone after Lumenwerk's announcement. */
export async function postAnnouncementCard(date) {
  await post({
    alias: L("MBF.Calendar.Lumenwerk"), kind: "announce", icon: "fa-tower-broadcast",
    head: F("MBF.Calendar.Card.AnnounceHead", { year: date.year }),
    lines: [esc(F("MBF.Calendar.Card.AnnounceText", { weeks: date.weeks, days: date.weeks * 8, whiteout: `8/${date.weeks}/${date.year}` }))]
  });
}

export function registerCalendarCards() {
  Hooks.on(CALENDAR_HOOKS.debyteDay, onDebyte);
  Hooks.on(CALENDAR_HOOKS.menduranceDay, onMendurance);
  Hooks.on(CALENDAR_HOOKS.newYear, onNewYear);
}
