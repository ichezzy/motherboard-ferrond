/**
 * The calendar (for everyone): the months of the running year on the left, a month as 8 weeks × 8 days.
 * Today is highlighted, the Whiteout marked, all weeks past 64 are one block, the Overdraft.
 * Earlier years cannot be looked at – each calendar only reaches the running year.
 * Click a day to see it and its events; the next events are listed below. Players see the public
 * events only. The GM also gets the controls: events (add, change, delete), a day on, a week on,
 * make the chosen day today, set a date, set the length of the running year.
 */
import { MODULE_ID } from "./data.mjs";
import {
  getDate, knownYears, advance, setDate, setYearLength, getEvents, createEvent, updateEvent, deleteEvent, CALENDAR_HOOK
} from "./calendar.mjs";
import {
  DAYS_PER_WEEK, FULL_WEEKS, MAX_WEEKS, NAMED_DAYS, TITLE_MAX, TEXT_MAX, monthsOfYear, weeksOfMonth, monthOfWeek,
  isBeyond, formatDate, parseDate, eventsOn, upcomingEvents, daysBetween
} from "./calendar-rules.mjs";
import { durationText, monthLabel, namedLabel } from "./calendar-display.mjs";
import { run } from "./rustling-window.mjs";
import { openAnnouncement } from "./lumenwerk.mjs";
import { EXPENSES_HOOK, expenseView } from "./expenses.mjs";
import { openExpenses } from "./expenses-window.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);
const APP_ID = "mbf-calendar";

export class CalendarWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: APP_ID,
    classes: ["mbf-calendar", "mbf-ui", "mb-gm"],
    window: { title: "MBF.Calendar.Title", icon: "fa-solid fa-calendar-days", resizable: true },
    position: { width: 940, height: 720 },
    actions: {
      mbfMonth: CalendarWindow.#onMonth,
      mbfSelect: CalendarWindow.#onSelect,
      mbfAdvance: CalendarWindow.#onAdvance,
      mbfMakeToday: CalendarWindow.#onMakeToday,
      mbfSetDate: CalendarWindow.#onSetDate,
      mbfYearLength: CalendarWindow.#onYearLength,
      mbfAddEvent: CalendarWindow.#onAddEvent,
      mbfEditEvent: CalendarWindow.#onEditEvent,
      mbfDeleteEvent: CalendarWindow.#onDeleteEvent,
      mbfAnnounce: () => openAnnouncement(),
      mbfExpenses: () => openExpenses()
    }
  };

  static PARTS = {
    body: { template: `modules/${MODULE_ID}/templates/calendar.hbs`, scrollable: [".mb-main"] }
  };

  /** The month on screen (1–8, 9 = the Overdraft); null follows today. */
  #month = null;
  /** The chosen day: { week, day } of the running year; null = today. */
  #selected = null;
  /** The year the window was drawn for (a new year resets month and choice). */
  #year = null;

  async _prepareContext() {
    const today = getDate();
    if (this.#year !== today.year) {
      this.#year = today.year;
      this.#month = null;
      this.#selected = null;
    }
    // A year whose length is not announced yet shows at least the eight months.
    const weeks = today.weeks ?? Math.max(FULL_WEEKS, today.week);
    const months = monthsOfYear(weeks);
    if (this.#month !== null && !months.includes(this.#month)) this.#month = null;
    const month = this.#month ?? today.month;
    if (this.#selected && this.#selected.week > weeks) this.#selected = null;
    const sel = this.#selected ?? { week: today.week, day: today.day };
    const isGM = game.user.isGM;
    const events = getEvents();
    const cellEvents = (day, week) => eventsOn(events, { day, week, year: today.year });
    const eventView = ev => ({ id: ev.id, title: ev.title, text: ev.text, gmOnly: ev.gmOnly, date: ev.date });

    const nav = months.map(m => ({
      month: m,
      label: m > 8 ? L("MBF.Calendar.Beyond") : F("MBF.Calendar.MonthN", { n: m }),
      range: rangeText(weeksOfMonth(m, weeks)),
      active: m === month,
      current: m === today.month,
      beyond: m > 8
    }));

    const columns = Array.from({ length: DAYS_PER_WEEK }, (_, n) => {
      const day = n + 1;
      const name = day === NAMED_DAYS.debyte ? "debyte" : day === NAMED_DAYS.mendurance ? "mendurance" : null;
      return { day, name: name ? namedLabel(name) : "", named: !!name, cls: name ? `is-${name}` : "" };
    });

    const rows = weeksOfMonth(month, weeks).map(week => ({
      week,
      beyond: isBeyond(week),
      days: columns.map(({ day }) => {
        const offset = (week - today.week) * DAYS_PER_WEEK + (day - today.day);
        const whiteout = today.weeks !== null && week === today.weeks && day === DAYS_PER_WEEK;
        const cls = [
          offset === 0 ? "is-today" : offset < 0 ? "is-past" : "",
          day === NAMED_DAYS.debyte ? "is-debyte" : day === NAMED_DAYS.mendurance ? "is-mendurance" : "",
          whiteout ? "is-whiteout" : "",
          sel.week === week && sel.day === day ? "is-selected" : ""
        ].filter(Boolean).join(" ");
        const evs = cellEvents(day, week);
        return {
          day, week, cls: cls + (evs.length ? " has-events" : ""), whiteout,
          events: evs.slice(0, 2).map(eventView),
          more: evs.length > 2 ? `+${evs.length - 2}` : "",
          label: F("MBF.Calendar.DayLabel", { date: `${day}/${week}/${today.year}` }) + (evs.length ? ` · ${evs.map(e => e.title).join(", ")}` : "")
        };
      })
    }));

    // The chosen day.
    const offset = (sel.week - today.week) * DAYS_PER_WEEK + (sel.day - today.day);
    const selName = sel.day === NAMED_DAYS.debyte ? "debyte" : sel.day === NAMED_DAYS.mendurance ? "mendurance" : null;
    const selWhiteout = today.weeks !== null && sel.week === today.weeks && sel.day === DAYS_PER_WEEK;
    const chosen = {
      date: `${sel.day}/${sel.week}/${today.year}`,
      month: monthLabel({ beyond: isBeyond(sel.week), month: monthOfWeek(sel.week) }),
      name: selWhiteout ? L("MBF.Calendar.Whiteout") : selName ? namedLabel(selName) : "",
      when: offset === 0 ? L("MBF.Calendar.Today")
        : offset > 0 ? F("MBF.Calendar.In", { time: durationText(offset) })
        : F("MBF.Calendar.Ago", { time: durationText(-offset) }),
      isToday: offset === 0,
      events: cellEvents(sel.day, sel.week).map(eventView)
    };

    // The next events from today on (this year and later ones).
    const years = knownYears();
    const upcoming = upcomingEvents(events, today, 8).map(ev => {
      const days = daysBetween(today, ev, years);
      return {
        ...eventView(ev),
        when: days === 0 ? L("MBF.Calendar.Today") : days === null ? "" : F("MBF.Calendar.In", { time: durationText(days) }),
        thisYear: ev.year === today.year,
        week: ev.week,
        day: ev.day
      };
    });

    const toWhiteout = today.weeks === null ? null : today.weeks * DAYS_PER_WEEK - 1 - today.dayOfYear;
    const whiteoutText = toWhiteout === null ? L("MBF.Calendar.NotAnnounced")
      : F("MBF.Calendar.WhiteoutOn", { date: `${DAYS_PER_WEEK}/${today.weeks}/${today.year}` });

    return {
      isGM,
      today: formatDate(today),
      sub: [monthLabel(today), whiteoutText].join(" · "),
      nav,
      month,
      monthTitle: month > 8 ? L("MBF.Calendar.Beyond") : F("MBF.Calendar.MonthN", { n: month }),
      monthRange: F("MBF.Calendar.WeeksOf", { range: rangeText(weeksOfMonth(month, weeks)) }),
      beyondView: month > 8,
      columns,
      rows,
      chosen,
      yearWeeks: today.weeks ?? "",
      pending: today.weeks === null,
      yearInfo: today.weeks === null
        ? F("MBF.Calendar.YearPending", { year: today.year })
        : F("MBF.Calendar.YearInfo", { year: today.year, weeks: today.weeks, days: today.weeks * DAYS_PER_WEEK }),
      upcoming,
      hasUpcoming: upcoming.length > 0,
      // Players see the lifestyle, charges and debt of their own characters (the GM has the Expenses window).
      expenses: isGM ? [] : game.actors
        .filter(a => a.type === "character" && a.isOwner)
        .map(expenseView)
        .filter(e => e.tier !== "none" || e.charges.length > 0 || e.debt > 0)
        .map(e => ({ ...e, hasLifestyle: e.tier !== "none" })),
      maxWeeks: MAX_WEEKS,
      minWeeks: today.week
    };
  }

  /** Enter in a field presses its button. */
  _onRender(context, options) {
    super._onRender?.(context, options);
    for (const [name, action] of [["mbfDate", "mbfSetDate"], ["mbfWeeks", "mbfYearLength"]]) {
      this.element.querySelector(`input[name='${name}']`)?.addEventListener("keydown", event => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        this.element.querySelector(`[data-action='${action}']`)?.click();
      });
    }
  }

  static #onMonth(event, target) {
    this.#month = Number(target.dataset.month);
    this.render();
  }

  static #onSelect(event, target) {
    this.#selected = { week: Number(target.dataset.week), day: Number(target.dataset.day) };
    this.render();
  }

  static async #onAdvance(event, target) {
    await run(() => advance(Number(target.dataset.days)));
  }

  static async #onMakeToday() {
    const today = getDate();
    const sel = this.#selected;
    if (!sel) return;
    if (await run(() => setDate({ day: sel.day, week: sel.week, year: today.year }))) this.#selected = null;
  }

  static async #onSetDate() {
    const input = this.element.querySelector("input[name='mbfDate']");
    if (await run(() => setDate(String(input?.value ?? "")))) {
      this.#month = null;
      this.#selected = null;
    }
  }

  static async #onAddEvent() {
    const today = getDate();
    const sel = this.#selected ?? { week: today.week, day: today.day };
    await eventDialog({ day: sel.day, week: sel.week, year: today.year });
  }

  static async #onEditEvent(event, target) {
    const ev = getEvents().find(e => e.id === target.dataset.id);
    if (ev) await eventDialog(ev);
  }

  static async #onDeleteEvent(event, target) {
    const ev = getEvents().find(e => e.id === target.dataset.id);
    if (!ev) return;
    const yes = await foundry.applications.api.DialogV2.confirm({
      window: { title: L("MBF.Calendar.DeleteEvent"), icon: "fa-solid fa-trash" },
      classes: ["mbf-ui", "mb-gm"],
      content: `<p class="mb-lead">${foundry.utils.escapeHTML(F("MBF.Calendar.DeleteAsk", { title: ev.title, date: ev.date }))}</p>`,
      rejectClose: false
    });
    if (yes) await run(() => deleteEvent(ev.id));
  }

  static async #onYearLength() {
    const input = this.element.querySelector("input[name='mbfWeeks']");
    await run(() => setYearLength(Number(input?.value)));
  }
}

/** "1–8", or "65" for a single week. */
const rangeText = weeks => (!weeks.length ? "" : weeks.length === 1 ? String(weeks[0]) : `${weeks[0]}–${weeks.at(-1)}`);

/** GM: add (no id) or change an event. */
async function eventDialog(ev) {
  const esc = v => foundry.utils.escapeHTML(String(v ?? ""));
  const date = `${ev.day}/${ev.week}/${ev.year}`;
  const content = `<div class="mb-gm-main standard-form mbf-cal-event-form">
    <div class="form-group"><label>${esc(L("MBF.Calendar.EventTitle"))}</label><div class="form-fields"><input type="text" name="title" maxlength="${TITLE_MAX}" value="${esc(ev.title)}" required autofocus></div></div>
    <div class="form-group"><label>${esc(L("MBF.Calendar.EventDate"))}</label><div class="form-fields"><input type="text" name="date" value="${esc(date)}" placeholder="3/27/489"></div></div>
    <div class="form-group stacked"><label>${esc(L("MBF.Calendar.EventText"))}</label><textarea name="text" maxlength="${TEXT_MAX}" rows="3">${esc(ev.text)}</textarea></div>
    <div class="form-group"><label>${esc(L("MBF.Calendar.EventGmOnly"))}</label><div class="form-fields"><input type="checkbox" name="gmOnly" ${ev.gmOnly ? "checked" : ""}></div></div>
  </div>`;
  const data = await foundry.applications.api.DialogV2.prompt({
    window: { title: L(ev.id ? "MBF.Calendar.EditEvent" : "MBF.Calendar.AddEvent"), icon: "fa-solid fa-calendar-plus" },
    classes: ["mbf-ui", "mb-gm", "mbf-calendar-dialog"],
    position: { width: 480 },
    content,
    ok: {
      label: L(ev.id ? "MBF.Calendar.Save" : "MBF.Calendar.AddEvent"),
      icon: "fa-solid fa-check",
      callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
    },
    rejectClose: false
  });
  if (!data) return;
  const parsed = parseDate(data.date) ?? { day: NaN, week: NaN, year: NaN };
  const changes = { title: data.title, text: data.text, gmOnly: !!data.gmOnly, ...parsed };
  await run(() => (ev.id ? updateEvent(ev.id, changes) : createEvent(changes)));
}

/** Open the calendar (everyone). */
export function openCalendar() {
  const app = foundry.applications.instances.get(APP_ID) ?? new CalendarWindow();
  return app.render({ force: true });
}

/** Redraw the open calendar when the date or the year changes. */
export function registerCalendarRefresh() {
  const refresh = foundry.utils.debounce(() => {
    const app = foundry.applications.instances.get(APP_ID);
    if (app?.rendered) app.render();
  }, 50);
  Hooks.on(CALENDAR_HOOK, refresh);
  Hooks.on(EXPENSES_HOOK, refresh);
}
