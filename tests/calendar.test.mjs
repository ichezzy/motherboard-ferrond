import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FULL_DAYS, SECONDS_PER_DAY, START_YEARS, cleanYears, yearStartDay, dateOfDay, dateOfTime, formatDate,
  parseDate, dateProblem, dayOfDate, yearsForDate, setYearWeeks, daysUntil, nextNamedDay, splitDays,
  weeksOfMonth, monthsOfYear, monthOfWeek
} from "../scripts/calendar-rules.mjs";

const Y = START_YEARS;

test("calendar: world time 0 is 1/1/489, a Monday-less week of 8 days", () => {
  const d = dateOfTime(0, Y);
  assert.equal(formatDate(d), "1/1/489");
  assert.equal(d.weeks, 67);
  assert.equal(d.month, 1);
  assert.equal(formatDate(dateOfDay(3, Y)), "4/1/489");
  assert.equal(dateOfDay(3, Y).named, "debyte");
  assert.equal(dateOfDay(7, Y).named, "mendurance");
  assert.equal(formatDate(dateOfDay(8, Y)), "1/2/489");
  assert.equal(formatDate(dateOfTime(SECONDS_PER_DAY * 9 + 3600, Y)), "2/2/489");
});

test("calendar: the Whiteout of 489 is 8/67/489, then 490 is pending", () => {
  const w = dateOfDay(67 * 8 - 1, Y);
  assert.equal(formatDate(w), "8/67/489");
  assert.ok(w.whiteout);
  assert.ok(w.beyond);
  assert.equal(w.month, 9);
  const next = dateOfDay(67 * 8, Y);
  assert.equal(formatDate(next), "1/1/490");
  assert.ok(next.pending);
  assert.equal(next.weeks, null);
  assert.equal(next.whiteout, false);
  // A pending year runs on past 64 weeks until its length is known.
  assert.equal(formatDate(dateOfDay(67 * 8 + 70 * 8, Y)), "1/71/490");
});

test("calendar: dates and days round-trip, also into the pending year", () => {
  for (const abs of [0, 7, 100, 511, 535, 536, 600, 1500]) {
    const d = dateOfDay(abs, Y);
    assert.equal(dayOfDate(d, Y), abs, formatDate(d));
  }
  const years = [{ year: 489, weeks: 67 }, { year: 490, weeks: 60 }];
  assert.equal(yearStartDay(491, years), 67 * 8 + 60 * 8);
  assert.equal(formatDate(dateOfDay(67 * 8 + 60 * 8, years)), "1/1/491");
  assert.equal(yearStartDay(488, Y), -FULL_DAYS);
  assert.equal(dateOfDay(-1, Y).year, 488);
  assert.equal(dateOfDay(-1, Y).known, false);
});

test("calendar: parse and check dates", () => {
  assert.deepEqual(parseDate("3/27/489"), { day: 3, week: 27, year: 489 });
  assert.deepEqual(parseDate(" 8 / 67 / 489 "), { day: 8, week: 67, year: 489 });
  assert.equal(parseDate("3.27.489"), null);
  assert.equal(dateProblem({ day: 9, week: 1, year: 489 }, Y), "MBF.Calendar.Error.Day");
  assert.equal(dateProblem({ day: 1, week: 68, year: 489 }, Y), "MBF.Calendar.Error.Week");
  assert.equal(dateProblem({ day: 1, week: 1, year: 488 }, Y), "MBF.Calendar.Error.BeforeStart");
  assert.equal(dateProblem({ day: 1, week: 1, year: 491 }, Y), "MBF.Calendar.Error.UnknownYear");
  assert.equal(dateProblem({ day: 1, week: 90, year: 490 }, Y), null);
  assert.equal(dayOfDate({ day: 9, week: 1, year: 489 }, Y), null);
});

test("calendar: going back to an earlier year forgets the later years", () => {
  const years = [{ year: 489, weeks: 67 }, { year: 490, weeks: 60 }, { year: 491, weeks: 62 }];
  assert.deepEqual(yearsForDate({ day: 1, week: 3, year: 490 }, years), years.slice(0, 2));
  assert.deepEqual(yearsForDate({ day: 1, week: 3, year: 492 }, years), years);
});

test("calendar: the GM sets the length of the year", () => {
  const today = dateOfDay(67 * 8 + 10 * 8, Y); // 1/11/490, pending
  const r = setYearWeeks(today, 62, Y);
  assert.deepEqual(r.years, [{ year: 489, weeks: 67 }, { year: 490, weeks: 62 }]);
  assert.equal(setYearWeeks(today, 10, Y).error, "MBF.Calendar.Error.WeeksBeforeToday");
  assert.equal(setYearWeeks(today, 0, Y).error, "MBF.Calendar.Error.Weeks");
  // Changing a known year drops the years after it.
  const years = [{ year: 489, weeks: 67 }, { year: 490, weeks: 60 }];
  assert.deepEqual(setYearWeeks(dateOfDay(5, years), 70, years).years, [{ year: 489, weeks: 70 }]);
});

test("calendar: countdowns", () => {
  const d = dateOfDay(0, Y); // 1/1/489
  assert.equal(daysUntil("debyte", d), 3);
  assert.equal(daysUntil("mendurance", d), 7);
  assert.equal(daysUntil("whiteout", d), 67 * 8 - 1);
  assert.equal(daysUntil("debyte", dateOfDay(3, Y)), 0);
  assert.deepEqual(nextNamedDay(dateOfDay(3, Y)), { name: "mendurance", days: 4 });
  assert.equal(dayOfDate({ day: 1, week: 129, year: 490 }, Y), null);
  assert.deepEqual(nextNamedDay(dateOfDay(7, Y)), { name: "debyte", days: 4 });
  assert.equal(daysUntil("whiteout", dateOfDay(600, Y)), null);
  assert.deepEqual(splitDays(325), { weeks: 40, days: 5 });
});

test("calendar: months and the Overdraft", () => {
  // Every week past 64 is month 9, the Overdraft – also more than eight of them.
  assert.equal(monthOfWeek(64), 8);
  assert.equal(monthOfWeek(65), 9);
  assert.equal(monthOfWeek(73), 9);
  assert.equal(monthOfWeek(128), 9);
  assert.deepEqual(weeksOfMonth(9, 80), Array.from({ length: 16 }, (_, n) => 65 + n));
  assert.deepEqual(monthsOfYear(80), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const late = dateOfDay(76 * 8, [{ year: 489, weeks: 80 }]);
  assert.equal(late.week, 77);
  assert.equal(late.month, 9);
  assert.ok(late.beyond);
  assert.deepEqual(monthsOfYear(67), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(monthsOfYear(64), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(monthsOfYear(60), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(weeksOfMonth(8, 60), [57, 58, 59, 60]);
  assert.deepEqual(weeksOfMonth(9, 67), [65, 66, 67]);
  assert.deepEqual(weeksOfMonth(1, 67), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("calendar: stored years are cleaned", () => {
  assert.deepEqual(cleanYears(undefined), START_YEARS);
  assert.deepEqual(cleanYears({ years: [{ year: 489, weeks: 67 }, { year: 491, weeks: 60 }] }), [{ year: 489, weeks: 67 }]);
  assert.deepEqual(cleanYears([{ year: "500", weeks: "62" }]), [{ year: 500, weeks: 62 }]);
});

test("calendar events: cleaned, sorted, filtered", async () => {
  const { cleanEvents, visibleEvents, eventsOn, upcomingEvents, compareDates, daysBetween } = await import("../scripts/calendar-rules.mjs");
  const raw = { events: [
    { id: "b", day: 5, week: 27, year: 489, title: " Raid ", text: "x", gmOnly: true },
    { id: "a", day: 3, week: 27, year: 489, title: "Market", source: "motherboard-quest-log", flags: { quest: "q1" } },
    { id: "c", day: 3, week: 27, year: 489, title: "Second" },
    { id: "a", day: 1, week: 1, year: 489, title: "Duplicate id" },
    { id: "d", day: 9, week: 1, year: 489, title: "No such day" },
    { id: "e", day: 1, week: 1, year: 489, title: "  " }
  ] };
  const all = cleanEvents(raw);
  assert.deepEqual(all.map(e => e.id), ["a", "c", "b"]);
  assert.equal(all[2].title, "Raid");
  assert.equal(all[0].source, "motherboard-quest-log");
  assert.deepEqual(all[0].flags, { quest: "q1" });
  assert.deepEqual(visibleEvents(raw, false).map(e => e.id), ["a", "c"]);
  assert.deepEqual(eventsOn(all, { day: 3, week: 27, year: 489 }).map(e => e.id), ["a", "c"]);
  assert.deepEqual(upcomingEvents(all, { day: 4, week: 27, year: 489 }).map(e => e.id), ["b"]);
  assert.deepEqual(upcomingEvents(all, { day: 3, week: 27, year: 489 }, 2).map(e => e.id), ["a", "c"]);
  assert.ok(compareDates({ day: 8, week: 67, year: 489 }, { day: 1, week: 1, year: 490 }) < 0);
  assert.equal(daysBetween({ day: 3, week: 27, year: 489 }, { day: 1, week: 1, year: 490 }, Y), 67 * 8 - (26 * 8 + 2));
});

test("year length: the anchors of the scheme and the trend after 488", async () => {
  const { meanFor, spreadFor, cleanScheme, ROLL_DEFAULTS } = await import("../scripts/calendar-rules.mjs");
  assert.equal(meanFor(1), 64);
  assert.equal(meanFor(141), 63.8);
  assert.equal(meanFor(372), 62.5);
  assert.equal(meanFor(401), 62);
  assert.equal(meanFor(488), 59.5);
  assert.equal(spreadFor(1), 0.6);
  assert.equal(spreadFor(101), 0.8);
  assert.equal(spreadFor(429), 3.6);
  assert.equal(spreadFor(463), 4.3);
  assert.equal(spreadFor(488), 5);
  // In between: straight lines.
  assert.equal(meanFor(71), 63.9);
  assert.equal(spreadFor(51), 0.7);
  assert.equal(meanFor(444), 60.76);
  // After 488: m −0.03, s +0.025 per year.
  assert.equal(meanFor(489), 59.47);
  assert.equal(meanFor(490), 59.44);
  assert.equal(spreadFor(490), 5.05);
  // The GM's own steps.
  assert.equal(meanFor(498, { meanStep: -0.1 }), 58.5);
  assert.equal(spreadFor(498, { spreadStep: 0 }), 5);
  assert.equal(spreadFor(1000, { spreadStep: -1 }), 0);
  assert.deepEqual(cleanScheme({}), ROLL_DEFAULTS);
  assert.deepEqual(cleanScheme({ min: 80, max: 40, meanStep: "x" }), { ...ROLL_DEFAULTS, min: 40, max: 80 });
  assert.deepEqual(cleanScheme({ min: 0, max: 500 }), { ...ROLL_DEFAULTS, min: 1, max: 128 });
});

test("year length: the roll is rounded and kept within the limits", async () => {
  const { rollWeeks } = await import("../scripts/calendar-rules.mjs");
  const fixed = (...values) => { let n = 0; return () => values[n++ % values.length]; };
  // u1 = 1 - 0.6, u2 = 0 → z = sqrt(-2 ln 0.4) ≈ 1.354
  const r = rollWeeks(490, undefined, fixed(0.6, 0));
  assert.equal(r.mean, 59.44);
  assert.equal(r.spread, 5.05);
  assert.ok(Math.abs(r.z - 1.3537) < 0.001);
  assert.equal(r.weeks, Math.round(59.44 + 5.05 * r.z));
  // A huge z is clamped.
  assert.equal(rollWeeks(490, undefined, fixed(0.999999, 0)).weeks, 72);
  assert.equal(rollWeeks(490, undefined, fixed(0.999999, 0.5)).weeks, 50);
  assert.equal(rollWeeks(490, { min: 55, max: 60 }, fixed(0.999999, 0)).weeks, 60);
  // Many rolls: always whole weeks between 50 and 72, centred near the mean.
  let sum = 0;
  for (let n = 0; n < 4000; n++) {
    const w = rollWeeks(490).weeks;
    assert.ok(Number.isInteger(w) && w >= 50 && w <= 72);
    sum += w;
  }
  assert.ok(Math.abs(sum / 4000 - 59.44) < 0.5);
  // Early years barely move.
  assert.equal(rollWeeks(1, undefined, fixed(0.6, 0)).weeks, 65);
});

test("long rest: a rest of the group counts once, the next rest counts again", async () => {
  const { restSignal, REST_GROUP_MS } = await import("../scripts/calendar-rules.mjs");
  const sec = 1000;
  const min = 60 * sec;
  // Daggerheart's rest window: the players finish it one by one – one rest.
  let r = restSignal(null, ["mara"], 0);
  assert.equal(r.fresh, true);
  r = restSignal(r.state, ["vanya"], 2 * min);
  assert.equal(r.fresh, false);
  r = restSignal(r.state, ["kael"], 3 * min);
  assert.equal(r.fresh, false);
  // Somebody who already rested rests again: a new rest (Quick Actions sends the whole party at once).
  r = restSignal(r.state, ["mara", "vanya", "kael"], 4 * min);
  assert.equal(r.fresh, true);
  r = restSignal(r.state, ["mara", "vanya", "kael"], 4 * min + 38 * sec);
  assert.equal(r.fresh, true);
  // The same signal twice within a few seconds is still the same rest.
  r = restSignal(r.state, ["mara"], 4 * min + 41 * sec);
  assert.equal(r.fresh, false);
  // After the group time anyone starts a new rest.
  r = restSignal(r.state, ["nova"], 4 * min + 38 * sec + REST_GROUP_MS);
  assert.equal(r.fresh, true);
  assert.deepEqual(r.state.actors, ["nova"]);
});

test("calendar events: every week, every month, until", async () => {
  const { cleanEvent, occursOn, nextOccurrence, occurrencesBetween, upcomingEvents, formatDate } = await import("../scripts/calendar-rules.mjs");
  const years = [{ year: 489, weeks: 67 }, { year: 490, weeks: 59 }, { year: 491, weeks: null }];
  const make = (date, more) => { const [day, week, year] = date.split("/").map(Number); return cleanEvent({ id: date, title: "T", day, week, year, ...more }); };
  const on = (ev, date) => { const [day, week, year] = date.split("/").map(Number); return occursOn(ev, { day, week, year }); };
  const next = (ev, date) => { const [day, week, year] = date.split("/").map(Number); const d = nextOccurrence(ev, { day, week, year }, years); return d && formatDate(d); };

  const weekly = make("3/27/489", { repeat: "week" });
  assert.ok(on(weekly, "3/27/489") && on(weekly, "3/28/489") && on(weekly, "3/1/490"));
  assert.ok(!on(weekly, "3/26/489") && !on(weekly, "4/28/489"));
  assert.equal(next(weekly, "1/1/489"), "3/27/489");
  assert.equal(next(weekly, "3/30/489"), "3/30/489");
  assert.equal(next(weekly, "4/30/489"), "3/31/489");
  assert.equal(next(weekly, "4/67/489"), "3/1/490");

  // Week 27 is the third week of its month: 3, 11, 19 … 59, 67 – and again in the next year.
  const monthly = make("3/27/489", { repeat: "month" });
  assert.ok(on(monthly, "3/35/489") && on(monthly, "3/67/489") && on(monthly, "3/3/490"));
  assert.ok(!on(monthly, "3/28/489") && !on(monthly, "3/19/489"));
  assert.equal(next(monthly, "4/27/489"), "3/35/489");
  assert.equal(next(monthly, "4/67/489"), "3/3/490");
  // The eighth week of a month: 490 ends in week 59, so after week 56 comes week 8 of 491.
  assert.equal(next(make("1/8/490", { repeat: "month" }), "2/56/490"), "1/8/491");

  const ends = make("3/27/489", { repeat: "week", until: { day: 2, week: 30, year: 489 } });
  assert.ok(on(ends, "3/29/489") && !on(ends, "3/30/489"));
  assert.equal(next(ends, "4/29/489"), null);
  // An end before the start, or without a repeat, is dropped; an unknown repeat is once.
  assert.equal(make("3/27/489", { repeat: "week", until: { day: 1, week: 1, year: 489 } }).until, null);
  assert.equal(make("3/27/489", { until: { day: 1, week: 40, year: 489 } }).until, null);
  assert.equal(make("3/27/489", { repeat: "hour" }).repeat, null);

  const range = occurrencesBetween(weekly, { day: 1, week: 66, year: 489 }, { day: 3, week: 2, year: 490 }, years).map(formatDate);
  assert.deepEqual(range, ["3/66/489", "3/67/489", "3/1/490", "3/2/490"]);
  // The list has every event once, with its next day, in date order.
  const list = upcomingEvents([monthly, weekly, make("5/28/489")], { day: 4, week: 28, year: 489 }, 8, years);
  assert.deepEqual(list.map(formatDate), ["5/28/489", "3/29/489", "3/35/489"]);
});

test("calendar: the year as a table of weeks", async () => {
  const { yearRows } = await import("../scripts/calendar-rules.mjs");
  const long = yearRows(67);
  assert.equal(long.length, 9);
  assert.deepEqual(long[8].weeks.map(w => w.week), [65, 66, 67]);
  assert.equal(long[8].month, 9);
  const short = yearRows(59);
  assert.equal(short.length, 8);
  assert.deepEqual(short[7].weeks.filter(w => !w.exists).map(w => w.week), [60, 61, 62, 63, 64]);
  // More than eight Overdraft weeks: two rows, named once.
  assert.deepEqual(yearRows(75).slice(8).map(r => [r.month, r.first, r.weeks.length]), [[9, true, 8], [9, false, 3]]);
});
