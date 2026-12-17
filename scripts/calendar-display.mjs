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

export const monthLabel = d => (d.beyond ? L("MBF.Calendar.Beyond") : F("MBF.Calendar.MonthN", { n: d.month }));
export const namedLabel = name => L(name === "debyte" ? "MBF.Calendar.Debyte" : "MBF.Calendar.Mendurance");

function context() {
  const d = getDate();
  const collapsed = game.settings.get(MODULE_ID, COLLAPSED_SETTING);
  const next = nextNamedDay(d);
  const toWhiteout = daysUntil("whiteout", d);
  let todayLabel = "";
  let todayIcon = "";
  if (d.whiteout) [todayLabel, todayIcon] = [L("MBF.Calendar.WhiteoutToday"), "fa-sun"];
  else if (d.named === "mendurance") [todayLabel, todayIcon] = [L("MBF.Calendar.GridDown"), "fa-plug-circle-xmark"];
  else if (d.named === "debyte") [todayLabel, todayIcon] = [L("MBF.Calendar.DebyteToday"), "fa-coins"];
  return {
    date: formatDate(d),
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
  el.innerHTML = await foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/calendar-display.hbs`, ctx);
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
