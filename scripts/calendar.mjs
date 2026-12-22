/**
 * Ferrond's calendar: the clock (Foundry's world time), the known years and Foundry's own calendar.
 *
 * World time is the only clock: 86 400 seconds are a day, world time 0 is 1/1/489. The module keeps
 * the list of years whose length is known (world setting). Foundry's calendar is set to a subclass
 * that reads the same list, so game.time.components and game.time.calendar give Ferrond's year and
 * day of year to other modules – also when a year has 50 or 72 weeks:
 *   components.year      years since 489 (Foundry counts from 0)
 *   components.day       day of the year (0-based)
 *   components.dayOfWeek 0–7 (3 = Debyte Day, 7 = Mendurance Day)
 *   components.month     0–7, 8 = the Overdraft (weeks 65 and later)
 * The simpler way to read the date is the API: game.modules.get("motherboard-ferrond").api.calendar.
 *
 * Hooks (Hooks.callAll on every client; dates as from api.calendar.getDate()):
 *   motherboard-ferrond.newDay         (date, previous)  every change of the day, forwards or back
 *   motherboard-ferrond.debyteDay      (date)            time moved forward onto a Debyte Day
 *   motherboard-ferrond.menduranceDay  (date)            … onto a Mendurance Day (the Whiteout is one too)
 *   motherboard-ferrond.whiteout       (date)            … onto the Whiteout
 *   motherboard-ferrond.newYear        (date, previous)  … into a new year (1/1 after the Whiteout)
 *   motherboard-ferrond.calendarEvents (events)          the events changed (what this user may see)
 */
import { MODULE_ID } from "./data.mjs";
import { requireGM } from "./gm.mjs";
import {
  START_YEARS, SECONDS_PER_DAY, DAYS_PER_WEEK, FULL_WEEKS, MONTHS, MIN_WEEKS, MAX_WEEKS, NAMED_DAYS, cleanYears,
  dateOfDay, dateOfTime, dayOfDate, dateProblem, parseDate, yearsForDate, setYearWeeks, yearStartDay,
  daysUntil as daysUntilRule, formatDate, cleanEvent, cleanEvents, visibleEvents, eventsOn, compareDates, daysBetween,
  nextOccurrence, occurrencesBetween,
  ROLL_DEFAULTS, cleanScheme, rollWeeks
} from "./calendar-rules.mjs";

export const YEARS_SETTING = "calendarYears";
export const COLLAPSED_SETTING = "calendarCollapsed";
export const EVENTS_SETTING = "calendarEvents";
/** Scrap Shack on a Mendurance Day: "ask" · "close" · "nothing". */
export const SHOP_MENDURANCE_SETTING = "calendarShopOnMendurance";
/** Lumenwerk's roll after 488: steps per year and the limits. */
const SCHEME_SETTINGS = {
  meanStep: "calendarMeanStep",
  spreadStep: "calendarSpreadStep",
  min: "calendarMinWeeks",
  max: "calendarMaxWeeks"
};
/** Fired when the date or the known years change (redraw). */
export const CALENDAR_HOOK = `${MODULE_ID}.calendar`;
/** The hooks for other modules (see the top of this file). */
export const CALENDAR_HOOKS = {
  newDay: `${MODULE_ID}.newDay`,
  debyteDay: `${MODULE_ID}.debyteDay`,
  menduranceDay: `${MODULE_ID}.menduranceDay`,
  whiteout: `${MODULE_ID}.whiteout`,
  newYear: `${MODULE_ID}.newYear`,
  events: `${MODULE_ID}.calendarEvents`
};

const L = key => game.i18n.localize(key);

/* -------------------------------------------- */
/*  State                                       */
/* -------------------------------------------- */

/** The years whose length is known: [{ year, weeks }], oldest first. */
export function knownYears() {
  try {
    return cleanYears(game.settings.get(MODULE_ID, YEARS_SETTING));
  } catch {
    return cleanYears(START_YEARS);
  }
}

/** Today (or the date of a world time). */
export function getDate(time = game.time.worldTime) {
  return dateOfTime(time, knownYears());
}

/** A date for hooks and the API: a copy with its text (3/27/489). */
export const publicDate = d => ({ ...d, text: formatDate(d) });

/** Seconds since the start of the day, kept when the date changes. */
function timeOfDay(time = game.time.worldTime) {
  return ((Math.floor(Number(time) || 0) % SECONDS_PER_DAY) + SECONDS_PER_DAY) % SECONDS_PER_DAY;
}

/* -------------------------------------------- */
/*  Foundry's calendar                          */
/* -------------------------------------------- */

const dayName = n =>
  n === NAMED_DAYS.debyte ? "MBF.Calendar.Debyte" : n === NAMED_DAYS.mendurance ? "MBF.Calendar.Mendurance" : `MBF.Calendar.Day${n}`;

/** Foundry's calendar config: 8 weekdays, 8 months of 64 days and the Overdraft. */
export const FERROND_CALENDAR_CONFIG = {
  name: "Ferrond",
  description: "The calendar of Ferrond: 8 days a week, 8 weeks a month, a year of whole weeks that ends with the Whiteout.",
  years: { yearZero: START_YEARS[0].year, firstWeekday: 0, leapYear: null },
  months: {
    values: [
      ...Array.from({ length: MONTHS }, (_, n) => ({
        name: `MBF.Calendar.Month${n + 1}`, abbreviation: String(n + 1), ordinal: n + 1, days: 8 * DAYS_PER_WEEK
      })),
      // Long enough for any year: weeks 65 to 128.
      { name: "MBF.Calendar.Beyond", abbreviation: "+", ordinal: MONTHS + 1, days: (MAX_WEEKS - FULL_WEEKS) * DAYS_PER_WEEK }
    ]
  },
  days: {
    values: Array.from({ length: DAYS_PER_WEEK }, (_, n) => ({ name: dayName(n + 1), abbreviation: String(n + 1), ordinal: n + 1 })),
    daysPerYear: FULL_WEEKS * DAYS_PER_WEEK,
    hoursPerDay: 24,
    minutesPerHour: 60,
    secondsPerMinute: 60
  },
  seasons: { values: [] }
};

let FerrondCalendar = null;

function calendarClass() {
  if (FerrondCalendar) return FerrondCalendar;
  FerrondCalendar = class extends foundry.data.CalendarData {
    /** The year comes from the list of known years, not from a fixed length. */
    _decomposeTimeYears(time) {
      const d = dateOfDay(Math.floor((Number(time) || 0) / SECONDS_PER_DAY), knownYears());
      return { year: d.year - knownYears()[0].year, second: time - d.yearStart * SECONDS_PER_DAY, leapYear: false };
    }

    /** Components back to seconds; a year counts as long as it really is (deltas without a year stay plain). */
    componentsToTime(components) {
      const year = components.year ?? 0;
      const days = (year ? yearStartDay(knownYears()[0].year + year, knownYears()) : 0) + (components.day ?? 0);
      return days * SECONDS_PER_DAY + (components.hour ?? 0) * 3600 + (components.minute ?? 0) * 60 + (components.second ?? 0);
    }
  };
  return FerrondCalendar;
}

/** Foundry's "timestamp" for Ferrond: 3/27/489 08:00. Other calendars keep Foundry's own. */
function ferrondTimestamp(original) {
  return (calendar, components, options) => {
    if (!(calendar instanceof calendarClass())) return original(calendar, components, options);
    const time = calendar.componentsToTime(components);
    const pad = n => String(n).padStart(2, "0");
    return `${formatDate(dateOfTime(time, knownYears()))} ${pad(components.hour ?? 0)}:${pad(components.minute ?? 0)}`;
  };
}

/** Init: the settings and Foundry's calendar. */
export function registerCalendar() {
  game.settings.register(MODULE_ID, YEARS_SETTING, {
    scope: "world",
    config: false,
    type: Object,
    default: { years: START_YEARS.map(y => ({ ...y })) },
    onChange: () => {
      game.time?.initializeCalendar();
      Hooks.callAll(CALENDAR_HOOK);
    }
  });
  game.settings.register(MODULE_ID, EVENTS_SETTING, {
    scope: "world",
    config: false,
    type: Object,
    default: { events: [] },
    onChange: () => {
      Hooks.callAll(CALENDAR_HOOKS.events, getEvents());
      Hooks.callAll(CALENDAR_HOOK);
    }
  });
  // Visible in Configure Settings.
  game.settings.register(MODULE_ID, SHOP_MENDURANCE_SETTING, {
    name: "MBF.Settings.ShopMendurance.Name",
    hint: "MBF.Settings.ShopMendurance.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      ask: "MBF.Settings.ShopMendurance.ask",
      close: "MBF.Settings.ShopMendurance.close",
      nothing: "MBF.Settings.ShopMendurance.nothing"
    },
    default: "ask"
  });
  for (const [key, id] of Object.entries(SCHEME_SETTINGS)) {
    const whole = key === "min" || key === "max";
    game.settings.register(MODULE_ID, id, {
      name: `MBF.Settings.Scheme.${key}.Name`,
      hint: `MBF.Settings.Scheme.${key}.Hint`,
      scope: "world",
      config: true,
      type: new foundry.data.fields.NumberField({
        required: true, nullable: false, integer: whole, ...(whole ? { min: MIN_WEEKS, max: MAX_WEEKS } : { step: 0.005 })
      }),
      default: ROLL_DEFAULTS[key]
    });
  }
  game.settings.register(MODULE_ID, COLLAPSED_SETTING, {
    scope: "client",
    config: false,
    type: Boolean,
    default: false,
    onChange: () => Hooks.callAll(CALENDAR_HOOK)
  });
  CONFIG.time.worldCalendarClass = calendarClass();
  CONFIG.time.worldCalendarConfig = FERROND_CALENDAR_CONFIG;
  CONFIG.time.formatters.timestamp = ferrondTimestamp(CONFIG.time.formatters.timestamp);
  // game.time does not exist yet: Foundry builds it after init, with this calendar.
}

/** Ready: redraw whenever the world time moves, and tell other modules when a day begins. */
export function registerCalendarClock() {
  Hooks.on("updateWorldTime", (worldTime, delta) => {
    Hooks.callAll(CALENDAR_HOOK);
    const now = getDate(worldTime);
    const before = getDate(worldTime - (Number(delta) || 0));
    if (now.abs === before.abs) return;
    Hooks.callAll(CALENDAR_HOOKS.newDay, publicDate(now), publicDate(before));
    // The named days only count when time moves forward onto them (not when the GM steps back).
    if (now.abs < before.abs) return;
    if (now.year > before.year) Hooks.callAll(CALENDAR_HOOKS.newYear, publicDate(now), publicDate(before));
    if (now.named === "debyte") Hooks.callAll(CALENDAR_HOOKS.debyteDay, publicDate(now));
    if (now.named === "mendurance") Hooks.callAll(CALENDAR_HOOKS.menduranceDay, publicDate(now));
    if (now.whiteout) Hooks.callAll(CALENDAR_HOOKS.whiteout, publicDate(now));
  });
}

/* -------------------------------------------- */
/*  Events                                      */
/* -------------------------------------------- */

function storedEvents() {
  try {
    return cleanEvents(game.settings.get(MODULE_ID, EVENTS_SETTING));
  } catch {
    return [];
  }
}

/**
 * The events this user may see (the GM all, players only the public ones), in date order.
 *   getEvents()                      all, a repeating event once with its first day
 *   getEvents({ date })              one day: { day, week, year } or "3/27/489"
 *   getEvents({ from, to })          a range (both days included; either may be left out)
 * With a date or a range a repeating event is there for every day it falls on (without `to`: only for
 * its next one). day, week, year and date are then that day, `first` is the first one.
 */
export function getEvents({ date, from, to } = {}) {
  const events = visibleEvents(storedEvents(), game.user.isGM);
  const on = (ev, day) => ({ ...ev, ...day, date: formatDate(day ?? ev), first: formatDate(ev) });
  if (date) {
    const day = asDate(date);
    return day ? eventsOn(events, day).map(ev => on(ev, { day: day.day, week: day.week, year: day.year })) : [];
  }
  if (!from && !to) return events.map(ev => on(ev));
  const years = knownYears();
  return events
    .flatMap(ev => {
      const start = (from && asDate(from)) || ev;
      if (to) return occurrencesBetween(ev, start, asDate(to) ?? start, years).map(day => on(ev, day));
      const next = nextOccurrence(ev, start, years);
      return next ? [on(ev, next)] : [];
    })
    .sort(compareDates);
}

const asDate = d => (typeof d === "string" ? parseDate(d) : d);

/** Can an event sit on this date? Known years: a real day. Later years: any week up to 128. */
function eventDateProblem(date) {
  const problem = dateProblem(date, knownYears());
  return problem === "MBF.Calendar.Error.UnknownYear" ? null : problem;
}

/** The last day of a repeating event (date or "3/40/489"); null when it has no end. */
function eventUntil({ repeat, until }, first) {
  if (!repeat || !until) return null;
  const date = asDate(until);
  const problem = date ? eventDateProblem(date) : "MBF.Calendar.Error.Invalid";
  if (problem) throw new Error(L(problem));
  if (compareDates(date, first) < 0) throw new Error(L("MBF.Calendar.Error.Until"));
  return date;
}

async function saveEvents(events) {
  await game.settings.set(MODULE_ID, EVENTS_SETTING, { events });
}

/**
 * GM: a new event. { title, text, gmOnly, day, week, year, repeat, until, source, flags } – without a
 * date it goes on today. repeat: "week" or "month"; until: the last possible day (date or "3/40/489").
 * Returns the event (with its id).
 */
export async function createEvent(data = {}) {
  requireGM();
  const today = getDate();
  const date = { day: data.day ?? today.day, week: data.week ?? today.week, year: data.year ?? today.year };
  const problem = eventDateProblem(date);
  if (problem) throw new Error(L(problem));
  const event = cleanEvent({ ...data, ...date, until: eventUntil(data, date), id: foundry.utils.randomID() });
  if (!event) throw new Error(L("MBF.Calendar.Error.NoTitle"));
  await saveEvents([...storedEvents(), event]);
  return event;
}

/** GM: change an event (any of title, text, gmOnly, day, week, year, repeat, until, flags) – all its days. */
export async function updateEvent(id, changes = {}) {
  requireGM();
  const events = storedEvents();
  const index = events.findIndex(ev => ev.id === id);
  if (index < 0) throw new Error(L("MBF.Calendar.Error.NoEvent"));
  const merged = { ...events[index], ...changes, id };
  const problem = eventDateProblem(merged);
  if (problem) throw new Error(L(problem));
  const event = cleanEvent({ ...merged, until: eventUntil(merged, merged) });
  if (!event) throw new Error(L("MBF.Calendar.Error.NoTitle"));
  events[index] = event;
  await saveEvents(events);
  return event;
}

/** GM: delete an event (a repeating one with all its days). */
export async function deleteEvent(id) {
  requireGM();
  const events = storedEvents();
  if (!events.some(ev => ev.id === id)) throw new Error(L("MBF.Calendar.Error.NoEvent"));
  await saveEvents(events.filter(ev => ev.id !== id));
  return true;
}

/* -------------------------------------------- */
/*  GM actions                                  */
/* -------------------------------------------- */

/**
 * The next days, but never past the Whiteout: it stops on the Whiteout, and the new year starts only
 * with the next step. Returns the new date.
 */
export async function advance(days = 1) {
  requireGM();
  days = Math.trunc(Number(days));
  if (!Number.isInteger(days) || days === 0) throw new Error(L("MBF.Calendar.Error.Days"));
  const today = getDate();
  const toWhiteout = daysUntilRule("whiteout", today);
  if (days > 0 && toWhiteout !== null && toWhiteout > 0 && days > toWhiteout) days = toWhiteout;
  if (days < 0 && today.abs + days < 0) throw new Error(L("MBF.Calendar.Error.BeforeStart"));
  await game.time.advance(days * SECONDS_PER_DAY);
  return getDate();
}

/**
 * Set the date ("3/27/489" or { day, week, year }). Going back to an earlier year makes the later years
 * unknown again. The time of day stays.
 */
export async function setDate(date) {
  requireGM();
  if (typeof date === "string") date = parseDate(date) ?? { day: NaN };
  const years = yearsForDate(date, knownYears());
  const problem = dateProblem(date, years);
  if (problem) throw new Error(L(problem));
  if (years.length !== knownYears().length) await game.settings.set(MODULE_ID, YEARS_SETTING, { years });
  await game.time.set(dayOfDate(date, years) * SECONDS_PER_DAY + timeOfDay());
  return getDate();
}

/** The length of the running year in weeks (also for a year Lumenwerk has not announced yet). */
export async function setYearLength(weeks) {
  requireGM();
  const result = setYearWeeks(getDate(), weeks, knownYears());
  if (result.error) throw new Error(game.i18n.format(result.error, { max: MAX_WEEKS, week: getDate().week }));
  await game.settings.set(MODULE_ID, YEARS_SETTING, { years: result.years });
  return getDate();
}

/**
 * Days until the next Debyte Day, Mendurance Day or Whiteout ("debyte", "mendurance", "whiteout"),
 * or until a date ({ day, week, year } or "3/27/489"; negative if it has passed).
 * null: the Whiteout is not announced yet, or the date lies in a year whose length is not known.
 */
export function daysUntil(name) {
  const today = getDate();
  if (typeof name === "string" && !name.includes("/")) return daysUntilRule(name, today);
  const date = typeof name === "string" ? parseDate(name) : name;
  return date ? daysBetween(today, date, knownYears()) : null;
}

/* -------------------------------------------- */
/*  Lumenwerk's roll                            */
/* -------------------------------------------- */

/** The GM's scheme (settings), always usable. */
export function rollScheme() {
  const raw = {};
  for (const [key, id] of Object.entries(SCHEME_SETTINGS)) {
    try {
      raw[key] = game.settings.get(MODULE_ID, id);
    } catch {
      raw[key] = ROLL_DEFAULTS[key];
    }
  }
  return cleanScheme(raw);
}

/** Foundry's dice generator (Mersenne Twister) when there is one. */
const uniform = () => (typeof CONFIG.Dice?.randomUniform === "function" ? CONFIG.Dice.randomUniform() : Math.random());

/**
 * GM: roll the length of a year with Lumenwerk's scheme (default: the running year).
 * The roll goes to the chat for the GM only (chat: false to keep it quiet). It does not change the
 * calendar – set it with setYearLength or in Lumenwerk's announcement.
 */
export async function rollYearLength(year, { chat = true } = {}) {
  requireGM();
  const r = rollWeeks(year ?? getDate().year, rollScheme(), uniform);
  if (chat) {
    const clamped = r.raw !== r.weeks ? ` ${game.i18n.format("MBF.Calendar.Roll.Clamped", { raw: r.raw, min: r.min, max: r.max })}` : "";
    await ChatMessage.create({
      speaker: { alias: L("MBF.Calendar.Lumenwerk") },
      whisper: game.users.filter(u => u.isGM).map(u => u.id),
      content: `<div class="mbf-ui mbf-cal-card is-roll">
        <div class="mbf-cal-card-head"><i class="fa-solid fa-dice"></i><strong>${game.i18n.format("MBF.Calendar.Roll.Head", { year: r.year })}</strong></div>
        <p>${game.i18n.format("MBF.Calendar.Roll.Line", { mean: r.mean, spread: r.spread, value: r.value.toFixed(1), weeks: r.weeks })}${clamped}</p>
      </div>`
    });
  }
  return r;
}

/** For the API: plain copies, so nobody changes the state by accident. */
export const calendarApi = {
  hooks: { ...CALENDAR_HOOKS },
  getDate: time => publicDate(getDate(time)),
  format: time => formatDate(getDate(time)),
  knownYears: () => knownYears().map(y => ({ ...y })),
  daysUntil,
  advance,
  /** setDate(3, 27, 489), setDate("3/27/489") or setDate({ day, week, year }). */
  setDate: (day, week, year) => setDate(typeof day === "number" ? { day, week, year } : day),
  setYearLength,
  rollYearLength,
  rollScheme,
  getEvents,
  createEvent,
  updateEvent,
  deleteEvent
};
