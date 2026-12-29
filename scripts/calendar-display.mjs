/**
 * The date for everyone: a small field bottom left, right above the player list.
 *   3/27/489 · Month 4
 *   Debyte Day in 1 day
 *   Whiteout in 40 weeks, 5 days
 * On a Mendurance Day it says the grid is down. It folds down to the date line (per user);
 * a click on the date opens the calendar.
 */
import { MODULE_ID } from "./data.mjs";
import { getDate, COLLAPSED_SETTING, CALENDAR_HOOK } from "./calendar.mjs";
import { nextNamedDay, daysUntil, splitDays, formatDate } from "./calendar-rules.mjs";

const ID = "mbf-calendar-display";
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

/** "40 weeks, 5 days" – "1 week" – "3 days". */
export function durationText(n) {
  const { weeks, days } = splitDays(n);
  const w = weeks === 1 ? L("MBF.Calendar.OneWeek") : F("MBF.Calendar.Weeks", { n: weeks });
  const d = days === 1 ? L("MBF.Calendar.OneDay") : F("MBF.Calendar.Days", { n: days });
  if (!weeks) return d;
  if (!days) return w;
  return `${w}, ${d}`;
}

/** The digits a flap display shows now (read before it is drawn again). */
export const flapDigits = root => [...(root?.querySelectorAll(".mbf-flap") ?? [])].map(el => el.textContent);

/** After drawing: every flap whose digit changed drops its old one (the stylesheet animates data-old). */
export function turnFlaps(root, before) {
  const now = [...root.querySelectorAll(".mbf-flap")];
  if (before.length !== now.length) return;
  now.forEach((el, i) => { if (el.textContent !== before[i]) el.dataset.old = before[i]; });
}

export const monthLabel = d => (d.beyond ? L("MBF.Calendar.Beyond") : F("MBF.Calendar.MonthN", { n: d.month }));
export const namedLabel = name => L(name === "debyte" ? "MBF.Calendar.Debyte" : "MBF.Calendar.Mendurance");

/** What a special day means, with its icon ("debyte", "mendurance", "whiteout" – empty for any other day). */
export function dayNote(name) {
  if (name === "whiteout") return { note: L("MBF.Calendar.WhiteoutToday"), icon: "fa-sun" };
  if (name === "mendurance") return { note: L("MBF.Calendar.GridDown"), icon: "fa-plug-circle-xmark" };
  if (name === "debyte") return { note: L("MBF.Calendar.DebyteToday"), icon: "fa-coins" };
  return { note: "", icon: "" };
}

function context() {
  const d = getDate();
  const collapsed = game.settings.get(MODULE_ID, COLLAPSED_SETTING);
  const next = nextNamedDay(d);
  const toWhiteout = daysUntil("whiteout", d);
  const { note: todayLabel, icon: todayIcon } = dayNote(d.whiteout ? "whiteout" : d.named);
  return {
    debyte: d.named === "debyte",
    date: formatDate(d),
    flaps: [...formatDate(d)].map(char => ({ char, digit: char !== "/" })),
    month: monthLabel(d),
    beyond: d.beyond,
    collapsed,
    toggleLabel: L(collapsed ? "MBF.Calendar.Expand" : "MBF.Calendar.Collapse"),
    todayLabel,
    todayIcon,
    gridDown: d.named === "mendurance",
    whiteout: d.whiteout,
    nextName: namedLabel(next.name),
    nextIn: F("MBF.Calendar.In", { time: durationText(next.days) }),
    whiteoutIn: toWhiteout === null ? L("MBF.Calendar.NotAnnounced")
      : toWhiteout === 0 ? L("MBF.Calendar.Today") : F("MBF.Calendar.In", { time: durationText(toWhiteout) })
  };
}

/** Draw (or redraw) the field right above the player list. */
export async function renderCalendarDisplay() {
  const players = document.getElementById("players");
  if (!players?.parentElement) return;
  let el = document.getElementById(ID);
  if (!el) {
    el = document.createElement("section");
    el.id = ID;
    el.className = "mbf-ui mbf-cal-display";
    el.addEventListener("click", onClick);
  }
  if (el.nextElementSibling !== players) players.before(el);
  const ctx = context();
  el.classList.toggle("is-collapsed", ctx.collapsed);
  el.classList.toggle("is-grid-down", ctx.gridDown);
  el.classList.toggle("is-debyte", ctx.debyte);
  el.classList.toggle("is-whiteout", ctx.whiteout);
  const before = flapDigits(el);
  el.innerHTML = await foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/calendar-display.hbs`, ctx);
  turnFlaps(el, before);
}

async function onClick(event) {
  const button = event.target.closest("[data-mbf-cal]");
  if (!button) return;
  if (button.dataset.mbfCal === "toggle") {
    await game.settings.set(MODULE_ID, COLLAPSED_SETTING, !game.settings.get(MODULE_ID, COLLAPSED_SETTING));
  } else {
    const { openCalendar } = await import("./calendar-window.mjs");
    openCalendar();
  }
}

/** Ready: draw it, and again when the date changes or Foundry redraws the player list. */
export function registerCalendarDisplay() {
  const redraw = foundry.utils.debounce(() => renderCalendarDisplay(), 50);
  Hooks.on(CALENDAR_HOOK, redraw);
  Hooks.on("renderPlayers", redraw);
  redraw();
}
