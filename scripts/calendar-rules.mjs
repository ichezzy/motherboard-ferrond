/**
 * Ferrond's calendar as plain data and pure functions (no Foundry globals; tests import this).
 *
 * 8 days are a week, 8 weeks a month, 8 months the full year (512 days) – like Bits, Bytes and Chunks.
 * The real year ends with the Whiteout on a Mendurance Day, after whole weeks, so a year has as many
 * weeks as Lumenwerk announces: sometimes fewer than 64, sometimes more. Weeks past 64 lie beyond the
 * eighth month. A date is written day/week/year: 3/27/489.
 *
 * Time is Foundry's world time: day 0 (world time 0) is 1/1 of the first year in the list. The list
 * holds every year whose length is known: [{ year: 489, weeks: 67 }]. After the last Whiteout the next
 * year has begun but its length is not announced yet ("pending"); it runs on until it is.
 * Vault: Welt/Zeitstrahl Ferronds (Der Kalender), Welt/Jahreslängen Ferronds.
 */

export const DAYS_PER_WEEK = 8;
export const WEEKS_PER_MONTH = 8;
export const MONTHS = 8;
/** The full year of the Law of Eight. */
export const FULL_WEEKS = WEEKS_PER_MONTH * MONTHS;
export const FULL_DAYS = FULL_WEEKS * DAYS_PER_WEEK;
export const SECONDS_PER_DAY = 86400;

/** The two named days of the week (the other days only have their number). */
export const NAMED_DAYS = { debyte: 4, mendurance: 8 };

/** The campaign's year: 489 has 67 weeks, the Whiteout falls on 8/67/489. */
export const START_YEARS = [{ year: 489, weeks: 67 }];

/** What the GM may type as the length of a year. */
export const MIN_WEEKS = 1;
export const MAX_WEEKS = 128;

const int = v => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : NaN);

/** The stored list of years, always valid: consecutive years, whole weeks between 1 and 128. */
export function cleanYears(raw) {
  const list = Array.isArray(raw?.years) ? raw.years : Array.isArray(raw) ? raw : [];
  const out = [];
  for (const entry of list) {
    const year = int(entry?.year);
    const weeks = int(entry?.weeks);
    if (!Number.isInteger(year) || !Number.isInteger(weeks) || weeks < MIN_WEEKS || weeks > MAX_WEEKS) break;
    if (out.length && year !== out.at(-1).year + 1) break;
    out.push({ year, weeks });
  }
  return out.length ? out : START_YEARS.map(y => ({ ...y }));
}

/** Each known year with the absolute day it starts on. */
export function yearStarts(years) {
  let start = 0;
  return cleanYears(years).map(y => {
    const entry = { ...y, start };
    start += y.weeks * DAYS_PER_WEEK;
    return entry;
  });
}

/**
 * The absolute day a year starts on. Known years from the list; the year after the last one starts
 * after its Whiteout. Years before the first one (or more than one year ahead) count as full years –
 * the calendar never shows them, Foundry only needs a number.
 */
export function yearStartDay(year, years) {
  const ys = yearStarts(years);
  const first = ys[0];
  const last = ys.at(-1);
  const known = ys.find(y => y.year === year);
  if (known) return known.start;
  if (year < first.year) return (year - first.year) * FULL_DAYS;
  const pendingStart = last.start + last.weeks * DAYS_PER_WEEK;
  return pendingStart + (year - last.year - 1) * FULL_DAYS;
}

/** Month of a week: weeks 1–8 are month 1 … weeks 57–64 month 8; later weeks lie beyond the eighth month. */
export const monthOfWeek = week => Math.ceil(week / WEEKS_PER_MONTH);
export const isBeyond = week => week > FULL_WEEKS;

/**
 * The date of an absolute day.
 *  { year, week, day, month, beyond, dayOfYear, abs, weeks (null while pending), pending, known,
 *    yearStart, named ("debyte" | "mendurance" | null), whiteout }
 */
export function dateOfDay(abs, years) {
  abs = Math.floor(Number(abs) || 0);
  const ys = yearStarts(years);
  const first = ys[0];
  let year;
  let weeks;
  let start;
  let known = true;
  if (abs < first.start) {
    // Before the calendar: full years backwards.
    const back = Math.ceil((first.start - abs) / FULL_DAYS);
    year = first.year - back;
    start = first.start - back * FULL_DAYS;
    weeks = FULL_WEEKS;
    known = false;
  } else {
    const hit = ys.find(y => abs < y.start + y.weeks * DAYS_PER_WEEK);
    if (hit) ({ year, weeks, start } = hit);
    else {
      const last = ys.at(-1);
      year = last.year + 1;
      start = last.start + last.weeks * DAYS_PER_WEEK;
      weeks = null;
    }
  }
  const dayOfYear = abs - start;
  const week = Math.floor(dayOfYear / DAYS_PER_WEEK) + 1;
  const day = (dayOfYear % DAYS_PER_WEEK) + 1;
  const named = day === NAMED_DAYS.debyte ? "debyte" : day === NAMED_DAYS.mendurance ? "mendurance" : null;
  return {
    year, week, day, month: monthOfWeek(week), beyond: isBeyond(week), dayOfYear, abs,
    weeks, pending: weeks === null, known, yearStart: start, named,
    whiteout: weeks !== null && week === weeks && day === DAYS_PER_WEEK
  };
}

export const dateOfTime = (time, years) => dateOfDay(Math.floor((Number(time) || 0) / SECONDS_PER_DAY), years);
export const formatDate = d => `${d.day}/${d.week}/${d.year}`;

/** Parse "3/27/489" (or "3 / 27 / 489"). */
export function parseDate(text) {
  const m = String(text ?? "").trim().match(/^(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)$/);
  return m ? { day: Number(m[1]), week: Number(m[2]), year: Number(m[3]) } : null;
}

/**
 * Which years can hold a date right now: the known years and – after the last Whiteout – the next one.
 * Returns the reason when a date cannot exist, or null.
 */
export function dateProblem({ day, week, year }, years) {
  const ys = yearStarts(years);
  const last = ys.at(-1);
  day = int(day);
  week = int(week);
  year = int(year);
  if (![day, week, year].every(Number.isInteger)) return "MBF.Calendar.Error.Invalid";
  if (day < 1 || day > DAYS_PER_WEEK) return "MBF.Calendar.Error.Day";
  if (year < ys[0].year) return "MBF.Calendar.Error.BeforeStart";
  if (year > last.year + 1) return "MBF.Calendar.Error.UnknownYear";
  const known = ys.find(y => y.year === year);
  if (week < 1 || week > (known ? known.weeks : MAX_WEEKS)) return "MBF.Calendar.Error.Week";
  return null;
}

/** Absolute day of a date, or null if it cannot exist (see dateProblem). */
export function dayOfDate(date, years) {
  if (dateProblem(date, years)) return null;
  return yearStartDay(int(date.year), years) + (int(date.week) - 1) * DAYS_PER_WEEK + (int(date.day) - 1);
}

/**
 * Setting the date: a year before the last known one makes the later years unknown again (each
 * calendar only reaches the current year). Returns the years to keep.
 */
export function yearsForDate(date, years) {
  return cleanYears(years).filter(y => y.year <= int(date.year));
}

/**
 * The length of the year a date lies in. Later years are dropped (they are the future again); a year
 * that is still pending gets its length. The year cannot end before today.
 * Returns { years } or { error }.
 */
export function setYearWeeks(today, weeks, years) {
  weeks = int(weeks);
  if (!Number.isInteger(weeks) || weeks < MIN_WEEKS || weeks > MAX_WEEKS) return { error: "MBF.Calendar.Error.Weeks" };
  if (weeks < today.week) return { error: "MBF.Calendar.Error.WeeksBeforeToday" };
  if (!today.known) return { error: "MBF.Calendar.Error.BeforeStart" };
  const kept = cleanYears(years).filter(y => y.year < today.year);
  return { years: cleanYears([...kept, { year: today.year, weeks }]) };
}

/** Days until the next Debyte Day, Mendurance Day or Whiteout (0 = today; null = Whiteout not announced). */
export function daysUntil(name, date) {
  if (name === "whiteout") return date.weeks === null ? null : date.weeks * DAYS_PER_WEEK - 1 - date.dayOfYear;
  const target = NAMED_DAYS[name];
  if (!target) return null;
  return (target - date.day + DAYS_PER_WEEK) % DAYS_PER_WEEK;
}

/** The next named day after today: { name, days }. */
export function nextNamedDay(date) {
  return Object.keys(NAMED_DAYS)
    .map(name => ({ name, days: daysUntil(name, date) || DAYS_PER_WEEK }))
    .sort((a, b) => a.days - b.days)[0];
}

/** A number of days as weeks and days: 325 → { weeks: 40, days: 5 }. */
export const splitDays = n => ({ weeks: Math.floor(n / DAYS_PER_WEEK), days: n % DAYS_PER_WEEK });

/** The weeks a month shows in a year of `weeks` weeks (month 9 = the weeks beyond the eighth month). */
export function weeksOfMonth(month, weeks) {
  const from = (month - 1) * WEEKS_PER_MONTH + 1;
  const to = month > MONTHS ? weeks : Math.min(month * WEEKS_PER_MONTH, weeks);
  const out = [];
  for (let w = from; w <= to; w++) out.push(w);
  return out;
}

/** The months a year has: 1 … 8, the block beyond the eighth month only if the year runs past 64 weeks. */
export function monthsOfYear(weeks) {
  const count = Math.min(MONTHS, monthOfWeek(weeks));
  const out = Array.from({ length: count }, (_, n) => n + 1);
  if (weeks > FULL_WEEKS) out.push(MONTHS + 1);
  return out;
}

/* -------------------------------------------- */
/*  Events                                      */
/* -------------------------------------------- */

/**
 * An event on a day: { id, day, week, year, title, text, gmOnly, source, flags }.
 * gmOnly hides it from the players (in the calendar; the world setting itself is readable by all).
 * source is the module that made it (e.g. "motherboard-quest-log"), flags its own data (e.g. a quest id).
 */
export const TITLE_MAX = 80;
export const TEXT_MAX = 500;

/** Order of two dates: negative if a is earlier. */
export const compareDates = (a, b) => a.year - b.year || a.week - b.week || a.day - b.day;
export const sameDate = (a, b) => compareDates(a, b) === 0;

/** A clean event, or null if it has no title or no possible date. */
export function cleanEvent(raw) {
  if (!raw || typeof raw !== "object") return null;
  const day = int(raw.day);
  const week = int(raw.week);
  const year = int(raw.year);
  const title = String(raw.title ?? "").trim().slice(0, TITLE_MAX);
  if (!title || ![day, week, year].every(Number.isInteger)) return null;
  if (day < 1 || day > DAYS_PER_WEEK || week < 1 || week > MAX_WEEKS) return null;
  const id = String(raw.id ?? "").trim();
  if (!id) return null;
  return {
    id, day, week, year, title,
    text: String(raw.text ?? "").trim().slice(0, TEXT_MAX),
    gmOnly: raw.gmOnly === true,
    source: raw.source ? String(raw.source) : null,
    flags: raw.flags && typeof raw.flags === "object" ? JSON.parse(JSON.stringify(raw.flags)) : {}
  };
}

/** The stored events, clean and in date order (same day: in the order they were made). */
export function cleanEvents(raw) {
  const list = Array.isArray(raw?.events) ? raw.events : Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const out = [];
  for (const entry of list) {
    const ev = cleanEvent(entry);
    if (!ev || seen.has(ev.id)) continue;
    seen.add(ev.id);
    out.push(ev);
  }
  return out.map((ev, n) => ({ ev, n })).sort((a, b) => compareDates(a.ev, b.ev) || a.n - b.n).map(x => x.ev);
}

/** What a user may see: the GM everything, players only the public events. */
export const visibleEvents = (events, isGM) => cleanEvents(events).filter(ev => isGM || !ev.gmOnly);

/** The events of one day. */
export const eventsOn = (events, date) => events.filter(ev => sameDate(ev, date));

/** The next events from a date on (that day included). */
export function upcomingEvents(events, from, limit = 8) {
  return events.filter(ev => compareDates(ev, from) >= 0).slice(0, limit);
}

/** Days from one date to another (null if either cannot be placed with the known years). */
export function daysBetween(from, to, years) {
  const a = dayOfDate(from, years);
  const b = dayOfDate(to, years);
  return a === null || b === null ? null : b - a;
}
