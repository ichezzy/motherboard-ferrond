/**
 * The Rustling window: one per character, the printed Rustling sheet in the Motherboard look
 * (accent Blaurausch blue). Opened from the "Rustling" button in the inventory bar, or by the GM
 * from the Rustling overview.
 *
 *   Blue Static – the three stages, the five Corruption Point boxes, Advance at 5, Blaze of Glory.
 *   Overdrive   – "Used this scene" and the three boosts.
 *   Corruption  – the four rules; Roll Fear Die after a long rest; Maintenance with the Backsplicer stamps.
 * The GM also sees the netshadow switch (never shown to players).
 */
import { MODULE_ID } from "./data.mjs";
import { BOOSTS, LAST_STAGE, canAdvance, canOverdrive, pointBoxes } from "./rustling-rules.mjs";
import {
  rustlingState, inShadow, markCorruption, clearCorruption, advanceStage, setStage, setOverdriveUsed,
  maintenance, setShadow, useOverdrive, cancelOverdrive, fearDieDue, rollFearDie, RUSTLING_HOOK
} from "./rustling.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);
const RULES = ["blueStatic", "violent", "longRest", "maintenance"];
const MIN_STAMPS = 3;

export class RustlingWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["mbf-rustling", "mbf-ui"],
    window: { title: "MBF.Rustling.Title", icon: "fa-solid fa-wave-square", resizable: true },
    position: { width: 900, height: 840 },
    // Every action starts with "mbf": Foundry handles "close" and "tab" itself.
    actions: {
      mbfBox: RustlingWindow.#onBox,
      mbfAdvance: RustlingWindow.#onAdvance,
      mbfStage: RustlingWindow.#onStage,
      mbfUsed: RustlingWindow.#onUsed,
      mbfOverdrive: RustlingWindow.#onOverdrive,
      mbfCancel: RustlingWindow.#onCancel,
      mbfMaintain: RustlingWindow.#onMaintain,
      mbfFearDie: RustlingWindow.#onFearDie,
      mbfShadow: RustlingWindow.#onShadow
    }
  };

  static PARTS = {
    body: { template: `modules/${MODULE_ID}/templates/rustling.hbs`, scrollable: [".mb-main"] }
  };

  constructor(actor, options = {}) {
    super({ ...options, id: `mbf-rustling-${actor.id}` });
    this.actor = actor;
  }

  get title() {
    return F("MBF.Rustling.WindowTitle", { actor: this.actor.name });
  }

  async _prepareContext() {
    return rustlingContext(this.actor);
  }

  /* ---------- Actions (this = the window) ---------- */

  static async #onBox(event, target) {
    const n = Number(target.dataset.n);
    const state = rustlingState(this.actor);
    if (n === state.points + 1) await run(() => markCorruption(this.actor));
    else if (n === state.points && game.user.isGM) await run(() => clearCorruption(this.actor));
  }

  static async #onAdvance() {
    await run(() => advanceStage(this.actor));
  }

  static async #onStage(event, target) {
    await run(() => setStage(this.actor, target.dataset.stage));
  }

  static async #onUsed(event, target) {
    await run(() => setOverdriveUsed(this.actor, target.dataset.used === "true"));
  }

  static async #onOverdrive() {
    await run(() => useOverdrive(this.actor));
  }

  static async #onCancel() {
    await run(() => cancelOverdrive(this.actor));
  }

  static async #onMaintain() {
    await maintenanceDialog(this.actor);
  }

  static async #onFearDie(event, target) {
    target.disabled = true;
    if (!(await run(() => rollFearDie(this.actor)))) target.disabled = false;
  }

  static async #onShadow(event, target) {
    await run(() => setShadow(this.actor, target.dataset.on === "true"));
  }
}

/** Everything the template needs (exported for the template test's sample data shape). */
export function rustlingContext(actor) {
  const s = rustlingState(actor);
  const isGM = game.user.isGM;
  const canEdit = Boolean(actor.isOwner);
  const isLast = s.stage >= LAST_STAGE;

  const stages = [1, 2, 3].map(n => ({
    n,
    label: F("MBF.Rustling.Stage", { n }),
    big: L(`MBF.Rustling.StageBig.${n}`),
    small: L(`MBF.Rustling.StageSmall.${n}`),
    current: s.stage === n,
    reached: s.stage >= n,
    // The GM can set a stage by hand (a correction).
    canSet: isGM && s.stage !== n
  }));

  const boxes = pointBoxes(s).map(b => {
    const canMark = b.next && canEdit;
    const canClear = b.last && isGM;
    return {
      ...b,
      canClick: canMark || canClear,
      tooltip: canMark ? L("MBF.Rustling.MarkPoint") : canClear ? L("MBF.Rustling.ClearPoint") : ""
    };
  });

  const stamps = s.maintenance.map(m => ({ by: m.by, date: m.date, empty: false }));
  while (stamps.length < MIN_STAMPS) stamps.push({ by: "", date: "", empty: true });

  return {
    actorName: actor.name,
    isGM,
    canEdit,
    shadow: inShadow(actor),
    stage: s.stage,
    stageLabel: F("MBF.Rustling.Stage", { n: s.stage }),
    points: s.points,
    pointsText: F("MBF.Rustling.PointsOf", { points: s.points }),
    stages,
    boxes,
    canAdvance: canAdvance(s) && canEdit,
    nextStage: s.stage + 1,
    advanceLabel: F("MBF.Rustling.AdvanceTo", { n: s.stage + 1 }),
    isLast,
    blaze: L("MBF.Rustling.Blaze"),
    overdriveUsed: s.overdriveUsed,
    armed: s.cywareArmed,
    canOverdrive: canEdit && canOverdrive(s),
    boosts: BOOSTS.map(key => ({ key, name: L(`MBF.Rustling.Boost.${key}.name`), text: L(`MBF.Rustling.Boost.${key}.text`) })),
    rules: RULES.map(key => ({
      key, name: L(`MBF.Rustling.Rule.${key}.name`), text: L(`MBF.Rustling.Rule.${key}.text`),
      isMaintenance: key === "maintenance",
      isLongRest: key === "longRest"
    })),
    // After a long rest: the Fear Die waits (never in the netshadow, never at Stage 3).
    restDue: fearDieDue(actor),
    stamps,
    canMaintain: isGM && s.points > 0
  };
}

/** GM: Maintenance – who removed the point (a Backsplicer by name, or just "Backsplicer"). */
export async function maintenanceDialog(actor) {
  const esc = v => foundry.utils.escapeHTML(String(v ?? ""));
  const content = `<div class="mb-gm-main standard-form">
    <p class="mb-hint">${F("MBF.Rustling.MaintenanceLead", { actor: esc(actor.name) })}</p>
    <div class="form-group"><label>${esc(L("MBF.Rustling.Backsplicer"))}</label><div class="form-fields"><input type="text" name="by" maxlength="40" placeholder="${esc(L("MBF.Rustling.Backsplicer"))}" autofocus></div></div>
  </div>`;
  const data = await foundry.applications.api.DialogV2.prompt({
    window: { title: L("MBF.Rustling.MaintenanceTitle"), icon: "fa-solid fa-syringe" },
    classes: ["mbf-ui", "mb-gm", "mbf-rustling"],
    position: { width: 460 },
    content,
    ok: {
      label: L("MBF.Rustling.MaintenanceOk"),
      icon: "fa-solid fa-minus",
      callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
    },
    rejectClose: false
  });
  if (data) await run(() => maintenance(actor, data.by));
}

/** Runs an action and shows its error as a warning. */
export async function run(fn) {
  try {
    await fn();
    return true;
  } catch (err) {
    ui.notifications.warn(err.message);
    return false;
  }
}

/** Open a character's Rustling window. */
export function openRustling(actor) {
  if (!actor || actor.type !== "character") return;
  const app = foundry.applications.instances.get(`mbf-rustling-${actor.id}`) ?? new RustlingWindow(actor);
  return app.render({ force: true });
}

/** Re-render open Rustling windows when their character changes, or the netshadow (GM). */
export function registerRustlingRefresh() {
  Hooks.on("updateActor", actor => {
    const app = foundry.applications.instances.get(`mbf-rustling-${actor.id}`);
    if (app?.rendered) app.render();
  });
  Hooks.on(RUSTLING_HOOK, () => {
    for (const app of foundry.applications.instances.values()) if (app instanceof RustlingWindow && app.rendered) app.render();
  });
}
