/**
 * Lumenwerk's announcement (GM): how many weeks the year has. Opens by itself on 1/1 of a year whose
 * length is not known yet, and from the calendar at any time for the running year.
 * Roll with the scheme (the roll goes to the GM's chat) or type the weeks, change the result if you
 * like, then announce: the length is set and a card tells everyone the new calendar.
 */
import { MODULE_ID } from "./data.mjs";
import { getDate, setYearLength, rollYearLength, rollScheme } from "./calendar.mjs";
import { meanFor, spreadFor, MAX_WEEKS, FULL_WEEKS, DAYS_PER_WEEK } from "./calendar-rules.mjs";
import { postAnnouncementCard } from "./calendar-cards.mjs";
import { run } from "./rustling-window.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);
const APP_ID = "mbf-lumenwerk";

/** "59 weeks (472 days) · Whiteout on 8/59/490", with a note for weeks past 64. */
function previewText(weeks, year, minWeeks) {
  weeks = Number(weeks);
  if (!Number.isInteger(weeks) || weeks < 1) return L("MBF.Calendar.Announce.NoWeeks");
  if (weeks > MAX_WEEKS) return F("MBF.Calendar.Error.Weeks", { max: MAX_WEEKS });
  if (weeks < minWeeks) return F("MBF.Calendar.Error.WeeksBeforeToday", { week: minWeeks });
  const parts = [
    F("MBF.Calendar.Announce.Length", { weeks, days: weeks * DAYS_PER_WEEK }),
    F("MBF.Calendar.WhiteoutOn", { date: `${DAYS_PER_WEEK}/${weeks}/${year}` })
  ];
  if (weeks > FULL_WEEKS) parts.push(F("MBF.Calendar.Announce.BeyondWeeks", { n: weeks - FULL_WEEKS }));
  return parts.join(" · ");
}

export class LumenwerkAnnouncement extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: APP_ID,
    classes: ["mbf-lumenwerk", "mbf-ui", "mb-gm"],
    window: { title: "MBF.Calendar.Announce.Title", icon: "fa-solid fa-tower-broadcast" },
    position: { width: 520, height: "auto" },
    actions: {
      mbfRoll: LumenwerkAnnouncement.#onRoll,
      mbfAnnounce: LumenwerkAnnouncement.#onAnnounce
    }
  };

  static PARTS = {
    body: { template: `modules/${MODULE_ID}/templates/lumenwerk.hbs` }
  };

  /** What is in the field (null: today's length). */
  #weeks = null;
  /** The last roll. */
  #roll = null;

  async _prepareContext() {
    const today = getDate();
    const scheme = rollScheme();
    const weeks = this.#weeks ?? today.weeks ?? "";
    return {
      sub: String(today.year),
      lead: today.weeks === null
        ? F("MBF.Calendar.Announce.LeadNew", { year: today.year })
        : F("MBF.Calendar.Announce.LeadChange", { year: today.year, weeks: today.weeks }),
      mean: meanFor(today.year, scheme),
      spread: spreadFor(today.year, scheme),
      min: scheme.min,
      max: scheme.max,
      weeks,
      minWeeks: today.week,
      maxWeeks: MAX_WEEKS,
      rolled: this.#roll
        ? F("MBF.Calendar.Roll.Line", { mean: this.#roll.mean, spread: this.#roll.spread, value: this.#roll.value.toFixed(1), weeks: this.#roll.weeks })
        : "",
      preview: previewText(weeks, today.year, today.week)
    };
  }

  /** The preview follows the field as you type. */
  _onRender(context, options) {
    super._onRender?.(context, options);
    const input = this.element.querySelector("input[name='weeks']");
    const preview = this.element.querySelector("[data-mbf-preview]");
    input?.addEventListener("input", () => {
      this.#weeks = input.value === "" ? "" : Number(input.value);
      const today = getDate();
      if (preview) preview.textContent = previewText(input.value, today.year, today.week);
    });
    input?.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      this.element.querySelector("[data-action='mbfAnnounce']")?.click();
    });
  }

  static async #onRoll() {
    await run(async () => {
      this.#roll = await rollYearLength(getDate().year);
      this.#weeks = this.#roll.weeks;
      await this.render();
    });
  }

  static async #onAnnounce() {
    const weeks = Number(this.element.querySelector("input[name='weeks']")?.value);
    const done = await run(async () => {
      const date = await setYearLength(weeks);
      await postAnnouncementCard(date);
    });
    if (done) await this.close();
  }

  async close(options) {
    this.#weeks = null;
    this.#roll = null;
    return super.close(options);
  }
}

/** GM: open Lumenwerk's announcement for the running year. */
export function openAnnouncement() {
  if (!game.user.isGM) return ui.notifications.warn(L("MBF.GM.OnlyGM"));
  const app = foundry.applications.instances.get(APP_ID) ?? new LumenwerkAnnouncement();
  return app.render({ force: true });
}
