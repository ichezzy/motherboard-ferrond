/**
 * The calendar (for everyone): the months of the running year on the left, a month as 8 weeks × 8 days.
 * Today is highlighted, the Whiteout marked, all weeks past 64 are one block, the Overdraft. Above the
 * months the whole year on one page: a cell per week, a click opens its month.
 * Earlier years cannot be looked at – each calendar only reaches the running year.
 * On the right hangs the sheet of the chosen day (today, until another is clicked) with its events,
 * below it the next events. Players see the public events only. The GM tears off the sheet: a day on,
 * a week on, a day back; on another day the sheet adds an event or makes that day today. "Controls"
 * sets a date, the length of the running year and opens Lumenwerk's announcement.
 */
import { MODULE_ID } from "./data.mjs";
import {
  getDate, knownYears, advance, setDate, setYearLength, getEvents, createEvent, updateEvent, deleteEvent, CALENDAR_HOOK
} from "./calendar.mjs";
import {
  DAYS_PER_WEEK, FULL_WEEKS, MAX_WEEKS, NAMED_DAYS, TITLE_MAX, TEXT_MAX, REPEATS, monthsOfYear, weeksOfMonth, monthOfWeek, yearRows,
  isBeyond, formatDate, parseDate, eventsOn, upcomingEvents, daysBetween
} from "./calendar-rules.mjs";
import { dayNote, durationText, monthLabel, namedLabel } from "./calendar-display.mjs";
import { run } from "./rustling-window.mjs";
import { openAnnouncement } from "./lumenwerk.mjs";
import { EXPENSES_HOOK, expenseView } from "./expenses.mjs";
import { openExpenses } from "./expenses-window.mjs";
import { ask } from "./dialogs.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);
const APP_ID = "mbf-calendar";

export class CalendarWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: APP_ID,
    classes: ["mbf-calendar", "mbf-ui", "mb-gm"],
    window: { title: "MBF.Calendar.Title", icon: "fa-solid fa-calendar-days", resizable: true },
    position: { width: 1240, height: 780 },
    actions: {
      mbfYear: CalendarWindow.#onYear,
      mbfControls: CalendarWindow.#onControls,
      mbfToday: CalendarWindow.#onToday,
      mbfYearWeek: CalendarWindow.#onYearWeek,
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
  /** What the board shows: a "month", the whole "year" or the GM's "controls". */
  #view = "month";
  /** Today as it was drawn last: when time has moved on since, the old sheet comes off. */
  #drawn = null;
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
    const eventView = ev => ({
      id: ev.id, title: ev.title, text: ev.text, gmOnly: ev.gmOnly, date: formatDate(ev), repeat: ev.repeat, repeatText: repeatText(ev)
    });

    const nav = months.map(m => ({
      month: m,
      label: m > 8 ? L("MBF.Calendar.Beyond") : F("MBF.Calendar.MonthN", { n: m }),
      range: rangeText(weeksOfMonth(m, weeks)),
      active: this.#view === "month" && m === month,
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

    // The whole year: a cell per week. What comes every week is left out, it would mark every cell.
    const seldom = events.filter(ev => ev.repeat !== "week");
    const yearView = this.#view !== "year" ? null : yearRows(weeks).map(row => ({
      ...row,
      label: row.month > 8 ? L("MBF.Calendar.Beyond") : F("MBF.Calendar.MonthN", { n: row.month }),
      beyond: row.month > 8,
      current: row.month === today.month,
      weeks: row.weeks.map(({ week, exists }) => {
        const evs = !exists ? [] : columns.flatMap(({ day }) => eventsOn(seldom, { day, week, year: today.year }).map(ev => ({ ev, day })));
        const whiteout = week === today.weeks;
        const titles = evs.map(({ ev, day }) => `${day}/${week}/${today.year} ${ev.title}`);
        const notes = [
          F("MBF.Calendar.WeekN", { n: week }),
          !exists ? L("MBF.Calendar.NotThisYear") : "",
          week === today.week ? L("MBF.Calendar.ThisWeek") : "",
          whiteout ? L("MBF.Calendar.Whiteout") : ""
        ].filter(Boolean).join(" · ");
        return {
          week, exists, whiteout, notes,
          titles: titles.map(t => foundry.utils.escapeHTML(t)),   // a tooltip reads its text as HTML
          cls: [
            week === today.week ? "is-today" : week < today.week ? "is-past" : "",
            whiteout ? "is-whiteout" : "",
            sel.week === week ? "is-selected" : ""
          ].filter(Boolean).join(" "),
          marks: evs.slice(0, 4).map(({ ev }) => ({ gmOnly: ev.gmOnly })),
          more: evs.length > 4 ? `+${evs.length - 4}` : "",
          aria: [notes, ...titles].join(", ")
        };
      })
    }));

    // The chosen day.
    const offset = (sel.week - today.week) * DAYS_PER_WEEK + (sel.day - today.day);
    const selName = sel.day === NAMED_DAYS.debyte ? "debyte" : sel.day === NAMED_DAYS.mendurance ? "mendurance" : null;
    const selWhiteout = today.weeks !== null && sel.week === today.weeks && sel.day === DAYS_PER_WEEK;
    const chosen = {
      day: sel.day,
      week: F("MBF.Calendar.WeekN", { n: sel.week }),
      month: monthLabel({ beyond: isBeyond(sel.week), month: monthOfWeek(sel.week) }),
      year: today.year,
      cls: [selWhiteout ? "is-whiteout" : selName ? `is-${selName}` : "", offset === 0 ? "is-today" : ""].filter(Boolean).join(" "),
      ...dayNote(selWhiteout ? "whiteout" : selName),
      when: offset === 0 ? L("MBF.Calendar.Today")
        : offset > 0 ? F("MBF.Calendar.In", { time: durationText(offset) })
        : F("MBF.Calendar.Ago", { time: durationText(-offset) }),
      isToday: offset === 0,
      events: cellEvents(sel.day, sel.week).map(eventView)
    };

    // The next events from today on (this year and later ones).
    const years = knownYears();
    const upcoming = upcomingEvents(events, today, 8, years).map(ev => {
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
      yearView,
      controlsView: isGM && this.#view === "controls",
      yearTitle: F("MBF.Calendar.YearN", { year: today.year }),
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
    const { day, week, year } = getDate();
    const before = this.#drawn;
    this.#drawn = { day, week, year };
    if (before && (year - before.year || week - before.week || day - before.day) > 0) {
      this.element.querySelector(".mbf-cal-sheet.is-today")?.setAttribute("data-torn", before.day);
    }
    for (const [name, action] of [["mbfDate", "mbfSetDate"], ["mbfWeeks", "mbfYearLength"]]) {
      this.element.querySelector(`input[name='${name}']`)?.addEventListener("keydown", event => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        this.element.querySelector(`[data-action='${action}']`)?.click();
      });
    }
  }

  static #onYear() {
    this.#view = "year";
    this.render();
  }

  static #onControls() {
    this.#view = "controls";
    this.render();
  }

  /** Back to the sheet of today and its month. */
  static #onToday() {
    this.#view = "month";
    this.#month = null;
    this.#selected = null;
    this.render();
  }

  /** A week in the year: its month opens, with today or the first day of the week chosen. */
  static #onYearWeek(event, target) {
    const today = getDate();
    const week = Number(target.dataset.week);
    this.#show({ week, day: week === today.week ? today.day : 1 });
  }

  static #onMonth(event, target) {
    this.#view = "month";
    this.#month = Number(target.dataset.month);
    this.render();
  }

  static #onSelect(event, target) {
    this.#show({ week: Number(target.dataset.week), day: Number(target.dataset.day) });
  }

  /** Choose a day and open its month (today's month keeps following today). */
  #show({ week, day }) {
    const month = monthOfWeek(week);
    this.#view = "month";
    this.#month = month === getDate().month ? null : month;
    this.#selected = { week, day };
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
    const { escapeHTML } = foundry.utils;
    const yes = await ask({
      title: L("MBF.Calendar.DeleteEvent"), icon: "fa-trash", danger: true,
      question: F("MBF.Calendar.DeleteAsk", { title: escapeHTML(ev.title) }),
      note: ev.repeat ? F("MBF.Calendar.DeleteNoteAll", { date: escapeHTML(ev.date), repeat: escapeHTML(repeatText(ev)) }) : escapeHTML(ev.date),
      yes: L("MBF.Calendar.DeleteEvent"), yesIcon: "fa-trash"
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

/** "Every week", "Every month until 3/40/489" – "" for an event that comes once. */
function repeatText(ev) {
  if (!ev.repeat) return "";
  const every = L(`MBF.Calendar.Repeat.${ev.repeat}`);
  return ev.until ? F("MBF.Calendar.Repeat.Until", { every, date: formatDate(ev.until) }) : every;
}

/** GM: add (no id) or change an event. */
async function eventDialog(ev) {
  const esc = v => foundry.utils.escapeHTML(String(v ?? ""));
  const date = `${ev.day}/${ev.week}/${ev.year}`;
  const content = `<div class="mb-gm-main standard-form mbf-cal-event-form">
    <div class="form-group"><label>${esc(L("MBF.Calendar.EventTitle"))}</label><div class="form-fields"><input type="text" name="title" maxlength="${TITLE_MAX}" value="${esc(ev.title)}" required autofocus></div></div>
    <div class="form-group"><label>${esc(L("MBF.Calendar.EventDate"))}</label><div class="form-fields"><input type="text" name="date" value="${esc(date)}" placeholder="3/27/489"></div></div>
    <div class="form-group"><label>${esc(L("MBF.Calendar.Repeat.Label"))}</label><div class="form-fields"><select name="repeat">
      ${["", ...REPEATS].map(r => `<option value="${r}" ${(ev.repeat ?? "") === r ? "selected" : ""}>${esc(L(`MBF.Calendar.Repeat.${r || "once"}`))}</option>`).join("")}
    </select></div></div>
    <div class="form-group" data-mbf-until ${ev.repeat ? "" : "hidden"}><label>${esc(L("MBF.Calendar.Repeat.UntilLabel"))}</label><div class="form-fields"><input type="text" name="until" value="${ev.until ? esc(formatDate(ev.until)) : ""}" placeholder="${esc(L("MBF.Calendar.Repeat.NoEnd"))}"></div></div>
    <div class="form-group stacked"><label>${esc(L("MBF.Calendar.EventText"))}</label><textarea name="text" maxlength="${TEXT_MAX}" rows="3">${esc(ev.text)}</textarea></div>
    <div class="form-group"><label>${esc(L("MBF.Calendar.EventGmOnly"))}</label><div class="form-fields"><input type="checkbox" name="gmOnly" ${ev.gmOnly ? "checked" : ""}></div></div>
  </div>`;
  const data = await foundry.applications.api.DialogV2.prompt({
    window: { title: L(ev.id ? "MBF.Calendar.EditEvent" : "MBF.Calendar.AddEvent"), icon: "fa-solid fa-calendar-plus" },
    classes: ["mbf-ui", "mb-gm", "mbf-calendar-dialog"],
    position: { width: 480 },
    content,
    // The end only makes sense for an event that repeats.
    render: (event, dialog) => {
      const form = (dialog.element ?? dialog).querySelector(".mbf-cal-event-form");
      const select = form?.querySelector("select[name='repeat']");
      select?.addEventListener("change", () => { form.querySelector("[data-mbf-until]").hidden = !select.value; });
    },
    ok: {
      label: L(ev.id ? "MBF.Calendar.Save" : "MBF.Calendar.AddEvent"),
      icon: "fa-solid fa-check",
      callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
    },
    rejectClose: false
  });
  if (!data) return;
  const parsed = parseDate(data.date) ?? { day: NaN, week: NaN, year: NaN };
  const changes = { title: data.title, text: data.text, gmOnly: !!data.gmOnly, repeat: data.repeat || null, until: String(data.until ?? "").trim() || null, ...parsed };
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
