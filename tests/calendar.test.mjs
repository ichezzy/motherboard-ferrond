import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FULL_DAYS, SECONDS_PER_DAY, START_YEARS, cleanYears, yearStartDay, dateOfDay, dateOfTime, formatDate,
  parseDate, dateProblem, dayOfDate, yearsForDate, setYearWeeks, daysUntil, nextNamedDay, splitDays,
  weeksOfMonth, monthsOfYear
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

test("calendar: months and the block beyond the eighth month", () => {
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
