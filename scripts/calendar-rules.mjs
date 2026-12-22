/**
 * Ferrond's calendar as plain data and pure functions (no Foundry globals; tests import this).
 *
 * 8 days are a week, 8 weeks a month, 8 months the full year (512 days) – like Bits, Bytes and Chunks.
 * The real year ends with the Whiteout on a Mendurance Day, after whole weeks, so a year has as many
 * weeks as Lumenwerk announces: sometimes fewer than 64, sometimes more. All weeks past 64 are the
 * Overdraft. A date is written day/week/year: 3/27/489.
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

/** Month of a week: weeks 1–8 are month 1 … weeks 57–64 month 8; every later week, however many, is month 9 – the Overdraft. */
export const monthOfWeek = week => Math.min(Math.ceil(week / WEEKS_PER_MONTH), MONTHS + 1);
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

/** The weeks a month shows in a year of `weeks` weeks (month 9 = the Overdraft: all weeks past 64). */
export function weeksOfMonth(month, weeks) {
  const from = (month - 1) * WEEKS_PER_MONTH + 1;
  const to = month > MONTHS ? weeks : Math.min(month * WEEKS_PER_MONTH, weeks);
  const out = [];
  for (let w = from; w <= to; w++) out.push(w);
  return out;
}

/** The months a year has: 1 … 8, the Overdraft only if the year runs past 64 weeks. */
export function monthsOfYear(weeks) {
  const count = Math.min(MONTHS, monthOfWeek(weeks));
  const out = Array.from({ length: count }, (_, n) => n + 1);
  if (weeks > FULL_WEEKS) out.push(MONTHS + 1);
  return out;
}

/**
 * The year as a table: 8 rows (months) of 8 weeks, then the Overdraft in rows of 8.
 * [{ month (9 = Overdraft), first (first row of its month), weeks: [{ week, exists }] }] – weeks of the
 * 64 that this year does not reach are there with exists = false.
 */
export function yearRows(weeks) {
  const rows = [];
  for (let from = 1; from <= Math.max(FULL_WEEKS, weeks); from += WEEKS_PER_MONTH) {
    const beyond = from > FULL_WEEKS;
    const length = beyond ? Math.min(WEEKS_PER_MONTH, weeks - from + 1) : WEEKS_PER_MONTH;
    rows.push({
      month: monthOfWeek(from),
      first: from <= FULL_WEEKS + 1,
      weeks: Array.from({ length }, (_, n) => ({ week: from + n, exists: from + n <= weeks }))
    });
  }
  return rows;
}

/* -------------------------------------------- */
/*  Events                                      */
/* -------------------------------------------- */

/**
 * An event on a day: { id, day, week, year, title, text, gmOnly, repeat, until, source, flags }.
 * repeat: null (once), "week" (the same day every week) or "month" (the same day of the same week in
 * every month, so every 8 weeks; the count starts again with each year, and the Overdraft goes on like
 * a ninth month). day/week/year are then the first time; until is the last possible day (null = no end).
 * gmOnly hides it from the players (in the calendar; the world setting itself is readable by all).
 * source is the module that made it (e.g. "motherboard-quest-log"), flags its own data (e.g. a quest id).
 */
export const TITLE_MAX = 80;
export const TEXT_MAX = 500;
export const REPEATS = ["week", "month"];

/** Order of two dates: negative if a is earlier. */
export const compareDates = (a, b) => a.year - b.year || a.week - b.week || a.day - b.day;
export const sameDate = (a, b) => compareDates(a, b) === 0;

/** Only day, week and year of a date, or null if it is not a possible one. */
function plainDate(raw) {
  const [day, week, year] = [int(raw?.day), int(raw?.week), int(raw?.year)];
  if (![day, week, year].every(Number.isInteger)) return null;
  return day < 1 || day > DAYS_PER_WEEK || week < 1 || week > MAX_WEEKS ? null : { day, week, year };
}

/** A clean event, or null if it has no title or no possible date. */
export function cleanEvent(raw) {
  if (!raw || typeof raw !== "object") return null;
  const date = plainDate(raw);
  const title = String(raw.title ?? "").trim().slice(0, TITLE_MAX);
  if (!title || !date) return null;
  const repeat = REPEATS.includes(raw.repeat) ? raw.repeat : null;
  const until = repeat && raw.until ? plainDate(raw.until) : null;
  const id = String(raw.id ?? "").trim();
  if (!id) return null;
  return {
    id, ...date, title,
    text: String(raw.text ?? "").trim().slice(0, TEXT_MAX),
    gmOnly: raw.gmOnly === true,
    repeat,
    until: until && compareDates(until, date) >= 0 ? until : null,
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

/** Does an event fall on this date? (A repeating one also on its later days.) */
export function occursOn(ev, date) {
  if (!ev.repeat) return sameDate(ev, date);
  if (ev.day !== date.day || compareDates(date, ev) < 0) return false;
  if (ev.until && compareDates(date, ev.until) > 0) return false;
  return ev.repeat === "week" || (date.week - ev.week) % WEEKS_PER_MONTH === 0;
}

/** The events of one day. */
export const eventsOn = (events, date) => events.filter(ev => occursOn(ev, date));

/**
 * The first day from `from` on (that day included) on which an event falls: { day, week, year } or null.
 * years: the known years; a year whose length is not known counts as 64 weeks.
 */
export function nextOccurrence(ev, from, years = []) {
  const first = { day: ev.day, week: ev.week, year: ev.year };
  if (!ev.repeat) return compareDates(first, from) >= 0 ? first : null;
  const at = compareDates(from, first) > 0 ? from : first;
  const step = ev.repeat === "week" ? 1 : WEEKS_PER_MONTH;
  let week = ev.day >= at.day ? at.week : at.week + 1;
  // A short year may not have the week at all: then the next one that has it.
  for (let year = at.year; year < at.year + 50; year++) {
    week += (((ev.week - week) % step) + step) % step;
    const length = years.find(y => y.year === year)?.weeks ?? Math.max(FULL_WEEKS, year === at.year ? at.week : 0);
    if (week <= length) {
      const date = { day: ev.day, week, year };
      return ev.until && compareDates(date, ev.until) > 0 ? null : date;
    }
    week = 1;
  }
  return null;
}

/** All days from `from` to `to` (both included) on which an event falls, 1000 at most. */
export function occurrencesBetween(ev, from, to, years = []) {
  const out = [];
  let next = nextOccurrence(ev, from, years);
  while (next && compareDates(next, to) <= 0 && out.length < 1000) {
    out.push(next);
    next = ev.repeat ? nextOccurrence(ev, { ...next, day: next.day + 1 }, years) : null;
  }
  return out;
}

/** The next events from a date on (that day included), each once with its next day, in date order. */
export function upcomingEvents(events, from, limit = 8, years = []) {
  return events
    .map(ev => ({ ev, next: nextOccurrence(ev, from, years) }))
    .filter(x => x.next)
    .sort((a, b) => compareDates(a.next, b.next))
    .slice(0, limit)
    .map(({ ev, next }) => ({ ...ev, ...next }));
}

/** Days from one date to another (null if either cannot be placed with the known years). */
export function daysBetween(from, to, years) {
  const a = dayOfDate(from, years);
  const b = dayOfDate(to, years);
  return a === null || b === null ? null : b - a;
}

/* -------------------------------------------- */
/*  The length of a year (Lumenwerk's roll)     */
/* -------------------------------------------- */

/**
 * The scheme the years 1 to 489 came from (Welt/Jahreslängen Ferronds): weeks = a normal distribution
 * with mean m and spread s, rounded, kept between 50 and 72. m and s run in straight lines between
 * these anchors; after 488 they go on by a step per year (GM settings).
 */
export const MEAN_ANCHORS = [[1, 64], [141, 63.8], [372, 62.5], [401, 62.0], [488, 59.5]];
export const SPREAD_ANCHORS = [[1, 0.6], [101, 0.8], [141, 1.2], [372, 2.2], [401, 3.0], [429, 3.6], [463, 4.3], [488, 5.0]];
export const ROLL_DEFAULTS = { meanStep: -0.03, spreadStep: 0.025, min: 50, max: 72 };

/** The GM's scheme settings, always usable: whole limits between 1 and 128, min ≤ max. */
export function cleanScheme(raw = {}) {
  const num = (v, d) => (Number.isFinite(Number(v)) && v !== "" && v !== null ? Number(v) : d);
  const lim = (v, d) => Math.min(MAX_WEEKS, Math.max(MIN_WEEKS, Math.round(num(v, d))));
  let min = lim(raw.min, ROLL_DEFAULTS.min);
  let max = lim(raw.max, ROLL_DEFAULTS.max);
  if (min > max) [min, max] = [max, min];
  return { meanStep: num(raw.meanStep, ROLL_DEFAULTS.meanStep), spreadStep: num(raw.spreadStep, ROLL_DEFAULTS.spreadStep), min, max };
}

function along(anchors, year, step) {
  const [firstYear, firstValue] = anchors[0];
  const [lastYear, lastValue] = anchors.at(-1);
  if (year <= firstYear) return firstValue;
  if (year >= lastYear) return lastValue + (year - lastYear) * step;
  for (let n = 1; n < anchors.length; n++) {
    const [y1, v1] = anchors[n];
    if (year > y1) continue;
    const [y0, v0] = anchors[n - 1];
    return v0 + ((v1 - v0) * (year - y0)) / (y1 - y0);
  }
  return lastValue;
}

const two = v => Math.round(v * 100) / 100;
/** Mean m of a year, rounded to hundredths (490 → 59.44). */
export const meanFor = (year, scheme = ROLL_DEFAULTS) => two(along(MEAN_ANCHORS, int(year), cleanScheme(scheme).meanStep));
/** Spread s of a year, never below 0 (490 → 5.05). */
export const spreadFor = (year, scheme = ROLL_DEFAULTS) => Math.max(0, two(along(SPREAD_ANCHORS, int(year), cleanScheme(scheme).spreadStep)));

/**
 * Roll the length of a year: { year, mean, spread, z, value, raw, weeks, min, max }.
 * random gives numbers in [0, 1) (Foundry's dice generator in the game, a fixed list in the tests).
 */
export function rollWeeks(year, scheme = ROLL_DEFAULTS, random = Math.random) {
  const s = cleanScheme(scheme);
  const mean = meanFor(year, s);
  const spread = spreadFor(year, s);
  // Box–Muller: two even numbers become one from the standard normal distribution.
  const u1 = 1 - random();
  const u2 = random();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const value = mean + spread * z;
  const raw = Math.round(value);
  return { year: int(year), mean, spread, z, value, raw, weeks: Math.min(s.max, Math.max(s.min, raw)), min: s.min, max: s.max };
}

/* -------------------------------------------- */
/*  Long rest: one rest of the group            */
/* -------------------------------------------- */

/** Players finish a rest window one by one: their signals within this time are one rest of the group. */
export const REST_GROUP_MS = 15 * 60000;
/** The same signal twice within this time is still the same rest. */
export const REST_ECHO_MS = 10000;

/**
 * Is this signal a new rest, or part of the rest that is going on? A new rest begins after
 * REST_GROUP_MS, or as soon as somebody rests who already rested in the current one (they cannot
 * rest twice in one rest). Returns { fresh, state } – keep state for the next signal.
 */
export function restSignal(state, actorIds, now) {
  const ids = [...new Set(actorIds)];
  const current = state ?? { started: -Infinity, last: -Infinity, actors: [] };
  const age = now - current.started;
  const again = ids.some(id => current.actors.includes(id));
  const echo = now - current.last < REST_ECHO_MS;
  if (age >= REST_GROUP_MS || (again && !echo)) return { fresh: true, state: { started: now, last: now, actors: ids } };
  return { fresh: false, state: { ...current, last: now, actors: [...new Set([...current.actors, ...ids])] } };
}
