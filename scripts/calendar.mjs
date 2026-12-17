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
 *   components.month     0–7, 8 = beyond the eighth month
 * The simpler way to read the date is the API: game.modules.get("motherboard-ferrond").api.calendar.
 */
import { MODULE_ID } from "./data.mjs";
import { requireGM } from "./gm.mjs";
import {
  START_YEARS, SECONDS_PER_DAY, DAYS_PER_WEEK, FULL_WEEKS, MONTHS, MAX_WEEKS, NAMED_DAYS, cleanYears,
  dateOfDay, dateOfTime, dayOfDate, dateProblem, parseDate, yearsForDate, setYearWeeks, yearStartDay,
  daysUntil as daysUntilRule, formatDate
} from "./calendar-rules.mjs";

export const YEARS_SETTING = "calendarYears";
export const COLLAPSED_SETTING = "calendarCollapsed";
/** Fired when the date or the known years change (redraw). */
export const CALENDAR_HOOK = `${MODULE_ID}.calendar`;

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

/** Seconds since the start of the day, kept when the date changes. */
function timeOfDay(time = game.time.worldTime) {
  return ((Math.floor(Number(time) || 0) % SECONDS_PER_DAY) + SECONDS_PER_DAY) % SECONDS_PER_DAY;
}

/* -------------------------------------------- */
/*  Foundry's calendar                          */
/* -------------------------------------------- */

const dayName = n =>
  n === NAMED_DAYS.debyte ? "MBF.Calendar.Debyte" : n === NAMED_DAYS.mendurance ? "MBF.Calendar.Mendurance" : `MBF.Calendar.Day${n}`;

/** Foundry's calendar config: 8 weekdays, 8 months of 64 days and the block beyond the eighth month. */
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

/** Ready: redraw whenever the world time moves. */
export function registerCalendarClock() {
  Hooks.on("updateWorldTime", () => Hooks.callAll(CALENDAR_HOOK));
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

/** Days until the next Debyte Day, Mendurance Day or Whiteout (null: the Whiteout is not announced). */
export function daysUntil(name) {
  return daysUntilRule(name, getDate());
}

/** For the API: plain copies, so nobody changes the state by accident. */
export const calendarApi = {
  getDate: time => ({ ...getDate(time), text: formatDate(getDate(time)) }),
  format: time => formatDate(getDate(time)),
  knownYears: () => knownYears().map(y => ({ ...y })),
  daysUntil,
  advance,
  setDate,
  setYearLength
};
