/**
 * The GM's Rustling overview (Ferrond controls): a wall of screens, one per Rustling.
 * Each shows the failing portrait, stage and Corruption Points and how things stand – what is due is
 * filled. On it: the netshadow (no long-rest roll – players never see it), the Fear Die (make it due
 * or take it back), Maintenance, and their Rustling window. Below: who is a Rustling.
 */
import { MODULE_ID } from "./data.mjs";
import { LAST_STAGE, pointBoxes, canRestRoll, canAdvance } from "./rustling-rules.mjs";
import { TOTAL_POINTS, screenBands, screenPosition } from "./rustling-screen.mjs";
import { rustlingState, inShadow, setRustling, setShadow, startNewScene, fearDieDue, setFearDieDue, RUSTLING_HOOK } from "./rustling.mjs";
import { openRustling, maintenanceDialog, hideBrokenPortraits, run } from "./rustling-window.mjs";
import { overviewCharacters } from "./crafting-overview.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);
const APP_ID = "mbf-rustling-overview";

/** The one line on a screen, most urgent first (the same order as the key in the Rustling window). */
function howItStands(s, restDue) {
  if (s.stage >= LAST_STAGE) return { icon: "fa-explosion", cls: "is-due", due: true, label: L("MBF.Rustling.BlazeTitle") };
  if (canAdvance(s)) return { icon: "fa-angles-up", cls: "is-due", due: true, label: F("MBF.Rustling.AdvanceTo", { n: s.stage + 1 }) };
  if (restDue) return { icon: "fa-dice-d12", cls: "is-due", due: true, label: L("MBF.Rustling.RestDue") };
  if (s.cywareArmed) return { icon: "fa-bolt", cls: "is-on", due: false, label: L("MBF.Rustling.Armed") };
  if (s.overdriveUsed) return { icon: "fa-bolt", cls: "", due: false, label: L("MBF.Rustling.OverdriveSpent") };
  return { icon: "fa-bolt", cls: "is-on", due: false, label: L("MBF.Rustling.OverdriveReady") };
}

export class RustlingOverview extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: APP_ID,
    classes: ["mbf-rustling-overview", "mbf-rustling", "mbf-ui", "mb-gm"],
    window: { title: "MBF.Rustling.GMTitle", icon: "fa-solid fa-wave-square", resizable: true },
    position: { width: 1126, height: 726 },
    actions: {
      mbfOpen: RustlingOverview.#onOpen,
      mbfMaintain: RustlingOverview.#onMaintain,
      mbfNewScene: RustlingOverview.#onNewScene,
      mbfFearDieDue: RustlingOverview.#onFearDieDue
    }
  };

  static PARTS = {
    body: { template: `modules/${MODULE_ID}/templates/rustling-overview.hbs`, scrollable: [".mb-main"] }
  };

  async _prepareContext() {
    const actors = overviewCharacters();
    const rows = actors.map(actor => ({
      id: actor.id, name: actor.name, active: rustlingState(actor).active, activeLabel: F("MBF.Rustling.ActiveLabel", { actor: actor.name })
    }));
    const rustlings = actors.filter(a => rustlingState(a).active).map(actor => {
      const s = rustlingState(actor);
      const last = s.maintenance.at(-1);
      const isLast = s.stage >= LAST_STAGE;
      const restDue = fearDieDue(actor);
      const state = howItStands(s, restDue);
      return {
        id: actor.id, name: actor.name, portrait: actor.img, shadow: inShadow(actor), isLast,
        stageLabel: isLast ? L("MBF.Rustling.StageLast") : F("MBF.Rustling.Stage", { n: s.stage }),
        bands: screenBands(s), level: (screenPosition(s) * 100) / TOTAL_POINTS,
        boxes: pointBoxes(s),
        pointsText: F("MBF.Rustling.PointsOf", { points: s.points }),
        last: last ? `${last.by} · ${last.date}` : "",
        state, due: state.due,
        canMaintain: s.points > 0,
        // The Fear Die: only before Stage 3 and outside the netshadow.
        restDue, canMakeDue: canRestRoll(s) && !inShadow(actor) && !restDue,
        restLabel: F("MBF.Rustling.RestDueOn", { actor: actor.name }),
        restOffLabel: F("MBF.Rustling.RestDueOff", { actor: actor.name }),
        shadowLabel: F("MBF.Rustling.ShadowLabel", { actor: actor.name })
      };
    });
    const count = rustlings.length;
    return {
      sub: count === 1 ? L("MBF.Rustling.SubOne") : F("MBF.Rustling.SubMany", { count }),
      rows, rustlings,
      hasRows: rows.length > 0,
      hasRustlings: count > 0
    };
  }

  /** The switches act at once. */
  _onRender(context, options) {
    super._onRender?.(context, options);
    hideBrokenPortraits(this.element);
    for (const box of this.element.querySelectorAll("input[data-mbf-active]")) {
      box.addEventListener("change", event => {
        const actor = game.actors.get(box.dataset.mbfActive);
        if (actor) run(() => setRustling(actor, event.target.checked));
      });
    }
    for (const box of this.element.querySelectorAll("input[data-mbf-shadow]")) {
      box.addEventListener("change", event => {
        const actor = game.actors.get(box.dataset.mbfShadow);
        if (actor) run(() => setShadow(actor, event.target.checked));
      });
    }
  }

  static #onOpen(event, target) {
    const actor = game.actors.get(target.dataset.actor);
    if (actor) openRustling(actor);
  }

  static async #onNewScene() {
    await run(async () => {
      const count = await startNewScene();
      ui.notifications.info(game.i18n.format("MBF.Rustling.NewSceneDone", { count }));
    });
  }

  static async #onFearDieDue(event, target) {
    const actor = game.actors.get(target.dataset.actor);
    if (actor) await run(() => setFearDieDue(actor, target.dataset.due === "true"));
  }

  static async #onMaintain(event, target) {
    const actor = game.actors.get(target.dataset.actor);
    if (actor) await maintenanceDialog(actor);
  }
}

/** GM: open the Rustling overview. */
export function openRustlingOverview() {
  if (!game.user.isGM) return ui.notifications.warn(L("MBF.GM.OnlyGM"));
  const app = foundry.applications.instances.get(APP_ID) ?? new RustlingOverview();
  return app.render({ force: true });
}

/** Re-render the open overview when a character changes or the netshadow does. */
export function registerRustlingOverviewRefresh() {
  if (!game.user.isGM) return;
  const refresh = foundry.utils.debounce(() => {
    const app = foundry.applications.instances.get(APP_ID);
    if (app?.rendered) app.render();
  }, 100);
  for (const hook of ["createActor", "updateActor", "deleteActor"]) {
    Hooks.on(hook, actor => actor?.type === "character" && refresh());
  }
  Hooks.on(RUSTLING_HOOK, refresh);
}
