/**
 * After a long rest the calendar can move to the next day (world setting):
 *   "auto"     the day moves on without a question
 *   "ask"      the GM is asked (default); without a yes nothing changes
 *   "nothing"  the calendar stays
 * The signal is Ferrond's long rest (Daggerheart's rest window on the client that took it, or the
 * downtime of "Daggerheart: Quick Actions" on the GM's). It goes to the active GM, who counts a rest
 * of the whole group once: players who finish the rest window one by one are one rest; as soon as
 * somebody rests again, or after 15 minutes, it is a new rest (see restSignal).
 */
import { MODULE_ID, QUERY, LONG_REST_HOOK } from "./data.mjs";
import { advance } from "./calendar.mjs";
import { formatDate, restSignal } from "./calendar-rules.mjs";
import { askGM, esc } from "./gm.mjs";
import { ask } from "./dialogs.mjs";

export const REST_SETTING = "calendarRest";

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

/** GM side: the rest going on ({ started, last, actors }); null after a change of the setting. */
let restState = null;

export function registerCalendarRest() {
  game.settings.register(MODULE_ID, REST_SETTING, {
    name: "MBF.Settings.CalendarRest.Name",
    hint: "MBF.Settings.CalendarRest.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      auto: "MBF.Settings.CalendarRest.auto",
      ask: "MBF.Settings.CalendarRest.ask",
      nothing: "MBF.Settings.CalendarRest.nothing"
    },
    default: "ask",
    // A new setting starts afresh: the next rest counts.
    onChange: () => {
      restState = null;
    }
  });
  CONFIG.queries[QUERY.calendarRest] = handleRest;
  // On the client that took the rest: tell the GM.
  Hooks.on(LONG_REST_HOOK, actors => {
    if (game.settings.get(MODULE_ID, REST_SETTING) === "nothing") return;
    const ids = (actors ?? []).map(a => a?.id).filter(Boolean);
    if (!ids.length) return;
    askGM(QUERY.calendarRest, { actorIds: ids }).catch(err => console.warn(`${MODULE_ID} | Calendar after a long rest: ${err.message}`));
  });
}

/** GM (query): a long rest happened. Answers at once; the question to the GM runs on its own. */
function handleRest(data, { user }) {
  const actors = (Array.isArray(data?.actorIds) ? data.actorIds : [])
    .map(id => game.actors.get(id))
    .filter(a => a?.type === "character" && a.testUserPermission(user, "OWNER"));
  if (!actors.length) return false;
  const mode = game.settings.get(MODULE_ID, REST_SETTING);
  if (mode === "nothing") return false;
  // The same rest of the group: counted once.
  const signal = restSignal(restState, actors.map(a => a.id), Date.now());
  restState = signal.state;
  if (!signal.fresh) return false;
  nextDayAfterRest(actors, mode).catch(err => console.warn(`${MODULE_ID} | Calendar after a long rest`, err));
  return true;
}

async function nextDayAfterRest(actors, mode) {
  if (mode === "ask") {
    const names = actors.map(a => a.name).join(", ");
    const yes = await ask({
      title: L("MBF.Calendar.Rest.Title"), icon: "fa-bed",
      question: L("MBF.Calendar.Rest.Ask"), note: F("MBF.Calendar.Rest.Note", { names: esc(names) }),
      yes: L("MBF.Calendar.Rest.Yes"), yesIcon: "fa-forward", no: L("MBF.Calendar.Rest.No")
    });
    if (!yes) return;
  }
  try {
    const date = await advance(1);
    ui.notifications.info(F("MBF.Calendar.Rest.Moved", { date: formatDate(date) }));
  } catch (err) {
    ui.notifications.warn(err.message);
  }
}
