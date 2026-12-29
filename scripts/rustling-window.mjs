/**
 * The Rustling window: one per character (accent Blaurausch blue). Opened from the "Rustling" button in
 * the inventory bar, or by the GM from the Rustling overview.
 *
 *   Left   – a failing screen with the character's portrait. The ten boxes beside it are the Corruption
 *            Points of Stage 1 and 2; every point costs a slice of the picture (rustling-screen.mjs).
 *   Right  – the stage, one key with the next step (Advance, Fear Die, Cyware Roll, Overdrive), and
 *            the boosts and rules to look up.
 *   Bottom – Maintenance with the Backsplicer stickers.
 * The GM also sees the netshadow switch (never shown to players).
 */
import { MODULE_ID } from "./data.mjs";
import { BOOSTS, LAST_STAGE, MAX_POINTS, RUSTLING_STAGES, boostsAt, canAdvance, canOverdrive } from "./rustling-rules.mjs";
import { TOTAL_POINTS, screenBands, screenCells, screenPosition } from "./rustling-screen.mjs";
import {
  rustlingState, inShadow, markCorruption, clearCorruption, advanceStage, setStage, setOverdriveUsed,
  maintenance, setShadow, useOverdrive, cancelOverdrive, fearDieDue, rollFearDie, RUSTLING_HOOK
} from "./rustling.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);
const RULES = ["blueStatic", "violent", "longRest", "maintenance"];
const STAMPS = 3;

export class RustlingWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["mbf-rustling", "mbf-ui"],
    window: { title: "MBF.Rustling.Title", icon: "fa-solid fa-wave-square", resizable: true },
    position: { width: 926, height: 828 },
    // Every action starts with "mbf": Foundry handles "close" and "tab" itself.
    actions: {
      mbfBox: RustlingWindow.#onBox,
      mbfAdvance: RustlingWindow.#onAdvance,
      mbfStage: RustlingWindow.#onStage,
      mbfInfo: RustlingWindow.#onInfo,
      mbfUsed: RustlingWindow.#onUsed,
      mbfOverdrive: RustlingWindow.#onOverdrive,
      mbfCancel: RustlingWindow.#onCancel,
      mbfMaintain: RustlingWindow.#onMaintain,
      mbfFearDie: RustlingWindow.#onFearDie,
      mbfShadow: RustlingWindow.#onShadow
    }
  };

  static PARTS = {
    body: { template: `modules/${MODULE_ID}/templates/rustling.hbs`, scrollable: [".mb-main", ".mbf-rs-screen"] }
  };

  constructor(actor, options = {}) {
    super({ ...options, id: `mbf-rustling-${actor.id}` });
    this.actor = actor;
  }

  get title() {
    return F("MBF.Rustling.WindowTitle", { actor: this.actor.name });
  }

  /** What the lookup shows: a boost or "rules". */
  #info = BOOSTS[0];
  /** Where the picture stood at the last render: a new point tears its slice once. */
  #position = null;

  async _prepareContext() {
    const position = screenPosition(rustlingState(this.actor));
    const fresh = this.#position !== null && position > this.#position;
    this.#position = position;
    return rustlingContext(this.actor, { info: this.#info, fresh });
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    hideBrokenPortraits(this.element);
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

  static async #onInfo(event, target) {
    this.#info = target.dataset.key;
    await this.render();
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

/** A portrait that doesn't load leaves the screen dark (no broken-image icons). */
export function hideBrokenPortraits(element) {
  for (const img of element.querySelectorAll(".mbf-rs-band img")) {
    img.addEventListener("error", () => { img.hidden = true; }, { once: true });
  }
}

/** Everything the template needs (exported for the template test's sample data shape). */
export function rustlingContext(actor, { info = BOOSTS[0], fresh = false } = {}) {
  const s = rustlingState(actor);
  const isGM = game.user.isGM;
  const canEdit = Boolean(actor.isOwner);
  const isLast = s.stage >= LAST_STAGE;
  // After a long rest: the Fear Die waits (never in the netshadow, never at Stage 3).
  const restDue = fearDieDue(actor);
  const main = isLast ? null : nextStep(s, { canEdit, restDue });
  const waiting = main?.step === "advance" || main?.step === "fearDie";

  const stages = [3, 2, 1].map(n => ({
    n,
    label: n === LAST_STAGE ? L("MBF.Rustling.StageLast") : F("MBF.Rustling.Stage", { n }),
    current: s.stage === n,
    past: s.stage > n,
    // The GM can set a stage by hand (a correction).
    canSet: isGM && s.stage !== n
  }));

  const cells = screenCells(s).map(c => {
    const canMark = c.next && canEdit;
    const canClear = c.last && isGM;
    return {
      ...c,
      canClick: canMark || canClear,
      tooltip: canMark ? L("MBF.Rustling.MarkPoint") : canClear ? L("MBF.Rustling.ClearPoint") : ""
    };
  });

  const boosts = BOOSTS.map(key => ({ key, name: L(`MBF.Rustling.Boost.${key}.name`) }));
  // At Stage 3 there is no Overdrive left: only the rules.
  const open = isLast ? "rules" : info;
  const count = boostsAt(s.stage);

  const entries = s.maintenance;
  const stamps = entries.slice(-STAMPS).map(m => ({ by: m.by, date: m.date, empty: false }));
  while (stamps.length < STAMPS) stamps.push({ empty: true });
  const old = entries.slice(0, -STAMPS);

  return {
    actorName: actor.name,
    isGM,
    canEdit,
    shadow: inShadow(actor),
    stageLabel: F("MBF.Rustling.Stage", { n: s.stage }),
    screenLabel: `${F("MBF.Rustling.Stage", { n: s.stage })} · ${F("MBF.Rustling.PointsOf", { points: s.points })}`,
    distance: distance(s),
    portrait: actor.img,
    bands: screenBands(s, { fresh }),
    level: (screenPosition(s) * 100) / TOTAL_POINTS,
    stages,
    cells,
    isLast,
    main,
    overdriveUsed: s.overdriveUsed,
    // While another step comes first, Overdrive keeps a small button beside it.
    alsoOverdrive: waiting && canEdit && canOverdrive(s),
    alsoArmed: waiting && s.cywareArmed,
    infoHead: isLast ? L("MBF.Rustling.Rules") : F(count === 1 ? "MBF.Rustling.BoostOne" : "MBF.Rustling.BoostMany", { n: count }),
    keys: isLast ? [] : [...boosts, { key: "rules", name: L("MBF.Rustling.Rules") }].map(k => ({ ...k, on: k.key === open })),
    lines: open === "rules"
      ? RULES.map(key => ({ head: L(`MBF.Rustling.Rule.${key}.name`), text: L(`MBF.Rustling.Rule.${key}.text`) }))
      : [{ head: L(`MBF.Rustling.Boost.${open}.brief`), text: L(`MBF.Rustling.Boost.${open}.text`) }],
    stamps,
    older: old.length ? { count: old.length, text: old.map(m => `${m.by} · ${m.date}`).join(", ") } : null,
    canMaintain: isGM && s.points > 0
  };
}

/** The one next step, most urgent first. Without an action it only says how things stand. */
function nextStep(s, { canEdit, restDue }) {
  const act = action => (canEdit ? action : null);
  if (canAdvance(s)) return {
    step: "advance", action: act("mbfAdvance"), icon: "fa-angles-up",
    label: F("MBF.Rustling.AdvanceTo", { n: s.stage + 1 }), note: L("MBF.Rustling.AdvanceHint")
  };
  if (restDue) return {
    step: "fearDie", action: act("mbfFearDie"), icon: "fa-dice-d12", on: true,
    label: L("MBF.Rustling.RollFearDie"), note: F("MBF.Rustling.RestHint", { upTo: RUSTLING_STAGES[s.stage].restUpTo })
  };
  if (s.cywareArmed) return {
    step: "armed", action: null, icon: "fa-bolt", on: true, canCancel: canEdit,
    label: L("MBF.Rustling.Armed"), note: L("MBF.Rustling.ArmedHint")
  };
  if (s.overdriveUsed) return {
    step: "used", action: null, icon: "fa-bolt",
    label: L("MBF.Rustling.OverdriveSpent"), note: L("MBF.Rustling.SpentHint")
  };
  return {
    step: "overdrive", action: act("mbfOverdrive"), icon: "fa-bolt", on: true,
    label: L("MBF.Rustling.OverdriveBtn"), note: L("MBF.Rustling.OverdriveHint")
  };
}

/** The line under the stage: how far it is to the next one. */
function distance(s) {
  if (s.stage >= LAST_STAGE) return L("MBF.Rustling.DistanceLast");
  const left = MAX_POINTS - s.points;
  if (left <= 0) return L("MBF.Rustling.DistanceFull");
  return F(left === 1 ? "MBF.Rustling.DistanceOne" : "MBF.Rustling.DistanceMany", { left, n: s.stage + 1 });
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
    position: { width: 480 },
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
