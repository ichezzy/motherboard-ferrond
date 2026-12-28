/**
 * The workbench: one window per character for everything a character builds and fits.
 * Areas (left rail): Overview · Build · Consumables · Design · Ikonis · Armor · Take apart.
 * Look and flow follow the design canvas "Ferrond Workbench" (styles/ferrond-ui.css).
 * Opened from the "Workbench" bar in the inventory (Daggerheart's sheet and Sleek UI).
 */
import { MODULE_ID, SCRAP_ITEMS, scrapIcon } from "./data.mjs";
import { STAGES, PRODUCT_TYPES } from "./recipes.mjs";
import {
  recipe, allRecipes, knowsRecipe, missingCount, piecesAffordable, startProblem, countdownBoxes, productIcon,
  canStudy, studyDC
} from "./crafting-rules.mjs";
import { blueprintKeys, scrapCounts, partsText, craftedKeyOf } from "./crafted-items.mjs";
import {
  craftingState, actorTier, startProject, cancelProject, clearProject, setProjectDC, setRollReady, rollProject,
  buildConsumables, disassemblyKey, disassemble, studyPiece, designRecipe
} from "./crafting.mjs";
import { customEntries, customKey, designDC, CUSTOM_ICON } from "./custom-store.mjs";
import { requestDesign, CUSTOM_HOOK } from "./custom-crafting.mjs";
import { augment, augmentIcon, maxCopies } from "./ikonis-rules.mjs";
import { augmentKeyOf } from "./augments.mjs";
import { isIkonis, slotCount, installedKeys, installAugment, removeAugment, canTakeAnother } from "./ikonis.mjs";
import { armorPart } from "./armor-part-rules.mjs";
import { installedPart, availableParts, installArmorPart, removeArmorPart } from "./armor-parts.mjs";
import { ask } from "./dialogs.mjs";
import { splitBench } from "./next-step-rules.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);
const SCRAP_NAME = Object.fromEntries(SCRAP_ITEMS.map(i => [i.key, i.name]));
const BUILD_TYPES = ["augment", "device", "armorPart"];

const VIEWS = [
  { id: "overview", icon: "fa-solid fa-table-cells-large" },
  { id: "build", icon: "fa-solid fa-hammer" },
  { id: "consumables", icon: "fa-solid fa-flask" },
  { id: "design", icon: "fa-solid fa-lightbulb" },
  { id: "ikonis", icon: "fa-solid fa-microchip" },
  { id: "armor", icon: "fa-solid fa-shield-halved" },
  { id: "takeApart", icon: "fa-solid fa-screwdriver" }
];

const typeLabel = r => PRODUCT_TYPES[r.type].label;
const stageLabel = r => STAGES[r.stage].label;
/** "Device · Common"; a consumable is just "Consumable" (its stage has the same name). */
export const subLabel = r => [...new Set([typeLabel(r), stageLabel(r)])].join(" · ");
const pad = n => String(n).padStart(3, "0");
const freshFirst = (a, b) => Number(b.fresh) - Number(a.fresh);
const tagsOf = item => {
  try {
    return (item.system._getTags?.() ?? []).filter(t => typeof t === "string" && t.trim()).join(" · ");
  } catch {
    return "";
  }
};

export class Workbench extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["mbf-workbench", "mbf-ui"],
    window: { title: "MBF.Crafting.Title", icon: "fa-solid fa-screwdriver-wrench", resizable: true },
    position: { width: 1070, height: 760 },
    // Every action starts with "mbf": Foundry handles "close" and "tab" itself.
    actions: {
      mbfView: Workbench.#onView,
      mbfFilter: Workbench.#onFilter,
      mbfSelect: Workbench.#onSelect,
      mbfStart: Workbench.#onStart,
      mbfRoll: Workbench.#onRoll,
      mbfCancel: Workbench.#onCancel,
      mbfClear: Workbench.#onClear,
      mbfBench: Workbench.#onBench,
      mbfToInstall: Workbench.#onToInstall,
      mbfCount: Workbench.#onCount,
      mbfBuild: Workbench.#onBuild,
      mbfInstall: Workbench.#onInstall,
      mbfEject: Workbench.#onEject,
      mbfPartIn: Workbench.#onPartIn,
      mbfPartOut: Workbench.#onPartOut,
      mbfTakeApart: Workbench.#onTakeApart,
      mbfStudy: Workbench.#onStudy,
      mbfGrant: Workbench.#onGrant,
      mbfNewDesign: Workbench.#onNewDesign,
      mbfDesign: Workbench.#onDesign
    }
  };

  static PARTS = {
    body: { template: `modules/${MODULE_ID}/templates/workbench.hbs`, scrollable: [".mb-main"] }
  };

  constructor(actor, options = {}) {
    super({ ...options, id: `mbf-workbench-${actor.id}` });
    this.actor = actor;
  }

  #view = "overview";
  #filter = "all";
  #selected = null;
  #counts = {};
  /** The project on the bench (its id), once the player picked one. */
  #bench = null;
  /** The finished piece to install (its key): first in its list, marked, scrolled into view once. */
  #fresh = null;
  #showFresh = false;

  get title() {
    return F("MBF.Crafting.WindowTitle", { actor: this.actor.name });
  }

  /** Open on an area (used by the inventory bar, the item-sheet tabs and the chat). fresh: a piece to install. */
  show(view, fresh = null) {
    if (VIEWS.some(v => v.id === view)) this.#view = view;
    this.#fresh = fresh;
    this.#showFresh = Boolean(fresh);
    return this.render({ force: true });
  }

  async _prepareContext() {
    const actor = this.actor;
    const state = craftingState(actor);
    const have = scrapCounts(actor);
    const blueprints = blueprintKeys(actor);
    const tier = actorTier(actor);
    const canEdit = actor.isOwner;
    const isGM = game.user.isGM;

    const statusOf = r => {
      if (tier < r.tier) return { ready: false, cls: "", chip: F("MBF.UI.NeedsTier", { tier: r.tier }), reason: L("MBF.UI.ReasonTier") };
      const missing = missingCount(r, have);
      if (missing > 0) {
        // The materials list already shows what is missing in red – no extra line.
        return { ready: false, cls: "is-warn", chip: F(missing === 1 ? "MBF.UI.MissingOne" : "MBF.UI.MissingMany", { count: missing }), reason: "" };
      }
      return { ready: true, cls: "is-ready", chip: L("MBF.UI.Ready"), reason: "" };
    };
    const partRow = (key, need) => {
      const own = have[key] ?? 0;
      return {
        img: scrapIcon(key), name: SCRAP_NAME[key] ?? key, need,
        missing: own < need,
        haveText: own >= need ? F("MBF.UI.HaveOk", { have: own }) : F("MBF.UI.HaveMissing", { have: own, missing: need - own })
      };
    };

    // Recipes this character knows (from Rare on only with the blueprint) – nobody sees the rest.
    const known = allRecipes().filter(r => knowsRecipe(r, blueprints));
    const buildable = known.filter(r => BUILD_TYPES.includes(r.type)).map(r => ({ r, st: statusOf(r) }));
    const readyCount = buildable.filter(b => b.st.ready).length;

    /* ---------- Overview ---------- */
    const { bench, waiting, finished } = splitBench(state.projects, this.#bench);
    const ticket = p => {
      const r = recipe(p.key);
      const good = ["critical", "hope", "fear"].includes(p.last?.outcome);
      return {
        id: p.id, nr: pad(Number(p.nr) || 0), name: r?.name ?? p.key, img: productIcon(p.key),
        type: r ? typeLabel(r) : "", stage: r ? stageLabel(r) : "", dc: p.dc,
        boxes: countdownBoxes(p),
        progressText: F("MBF.UI.Ticked", { done: p.start - p.progress, start: p.start }),
        parts: partsText(p.parts ?? []),
        last: p.last?.outcome ? `${L(`MBF.Crafting.Outcome.${p.last.outcome}`)} · ${p.last.step}` : "", lastCls: good ? "is-ready" : "is-warn",
        canRoll: canEdit && state.rollReady && Boolean(r)
      };
    };
    const benchTicket = bench ? ticket(bench) : null;
    const rollNow = Boolean(benchTicket?.canRoll);
    const finishedList = finished.map(p => {
      const has = actor.items.some(i => craftedKeyOf(i) === p.key || augmentKeyOf(i) === p.key);
      return { ...ticket(p), key: p.key, note: has ? L("MBF.UI.InInventory") : "", view: canEdit ? installView(actor, p.key) : null, minor: rollNow };
    });

    const readyList = buildable.filter(b => b.st.ready).slice(0, 4)
      .map(({ r }) => ({ key: r.key, name: r.name, stage: stageLabel(r), img: productIcon(r.key) }));
    const blueprintList = [...blueprints].map(k => recipe(k)).filter(Boolean)
      .map(r => ({ name: r.name, stage: stageLabel(r) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const pouch = SCRAP_ITEMS.filter(i => (have[i.key] ?? 0) > 0).map(i => ({ img: scrapIcon(i.key), name: i.name, count: have[i.key] }));

    /* ---------- Build ---------- */
    const shown = buildable.filter(b => this.#filter === "all" || (this.#filter === "ready" ? b.st.ready : !b.st.ready));
    if (!buildable.some(b => b.r.key === this.#selected)) this.#selected = (buildable.find(b => b.st.ready) ?? buildable[0])?.r.key ?? null;
    const selB = buildable.find(b => b.r.key === this.#selected);
    const sel = selB ? {
      key: selB.r.key, name: selB.r.name, img: productIcon(selB.r.key),
      type: typeLabel(selB.r), stage: stageLabel(selB.r), sub: subLabel(selB.r), dc: selB.r.roll.dc ?? STAGES[selB.r.stage].dc,
      effect: selB.r.effect,
      rows: selB.r.parts.map(p => partRow(p.key, p.count)),
      ready: selB.st.ready && canEdit, reason: selB.st.reason
    } : null;
    const filters = [["all", buildable.length], ["ready", readyCount], ["missing", buildable.length - readyCount]]
      .map(([id, count]) => ({ id, count, label: L(`MBF.UI.Filter.${id}`), active: this.#filter === id }));

    /* ---------- Consumables ---------- */
    const consumables = known.filter(r => r.type === "consumable").map(r => {
      const affordable = piecesAffordable(r, have);
      const max = Math.max(1, affordable);
      const count = Math.min(max, Math.max(1, this.#counts[r.key] ?? max));
      return {
        key: r.key, name: r.name, img: productIcon(r.key), effect: r.effect, count,
        rows: r.parts.map(p => partRow(p.key, p.count)),
        canDec: count > 1, canInc: count < max,
        canBuild: canEdit && state.rollReady && affordable > 0,
        // Missing parts are already red; only say what the player can't see.
        note: affordable < 1 ? "" : !state.rollReady ? L("MBF.UI.NeedsProjectRoll") : F("MBF.UI.UpTo", { count: affordable })
      };
    });

    /* ---------- Ikonis ---------- */
    const ikonisWeapons = actor.items.filter(i => isIkonis(i));
    const ikonis = ikonisWeapons.map(w => {
      const keys = installedKeys(w);
      const max = slotCount(w);
      return {
        id: w.id, name: w.name, img: w.img, tags: tagsOf(w),
        slotText: F("MBF.UI.SlotsTier", { used: keys.length, max, tier }),
        slots: [
          ...keys.map(k => ({ filled: true, key: k, name: augment(k)?.name ?? k, img: augmentIcon(k), effect: augment(k)?.effect ?? "" })),
          ...Array.from({ length: Math.max(0, max - keys.length) }, () => ({ filled: false }))
        ]
      };
    });
    const invAugments = actor.items.filter(i => augmentKeyOf(i)).map(item => {
      const key = augmentKeyOf(item);
      const targets = ikonisWeapons
        .filter(w => installedKeys(w).length < slotCount(w) && canTakeAnother(w, key))
        .map(w => ({ weaponId: w.id, label: ikonisWeapons.length > 1 ? F("MBF.UI.InstallIn", { weapon: w.name }) : L("MBF.UI.Install") }));
      return {
        id: item.id, fresh: key === this.#fresh, name: augment(key)?.name ?? item.name, img: item.img, qty: item.system.quantity ?? 1,
        multi: (item.system.quantity ?? 1) > 1, stage: augment(key) ? stageLabel(augment(key)) : "", twice: maxCopies(key) > 1,
        effect: augment(key)?.effect ?? "", targets, hasTargets: targets.length > 0 && canEdit
      };
    }).sort(freshFirst);

    /* ---------- Armor ---------- */
    const armors = actor.items.filter(i => i.type === "armor")
      .sort((a, b) => Number(Boolean(b.system.equipped)) - Number(Boolean(a.system.equipped)));
    const armorList = armors.map(a => {
      const key = installedPart(a);
      const rp = key && armorPart(key);
      return {
        id: a.id, name: a.name, img: a.img, tags: tagsOf(a), equipped: Boolean(a.system.equipped),
        part: rp ? { name: rp.name, img: productIcon(key), effect: rp.effect } : null
      };
    });
    const partItems = armors.length ? availableParts(armors[0]) : [];
    const invParts = partItems.map(item => {
      const targets = armors.filter(a => !installedPart(a))
        .map(a => ({ armorId: a.id, label: armors.length > 1 ? F("MBF.UI.BuildInto", { armor: a.name }) : L("MBF.UI.BuildIn") }));
      const key = craftedKeyOf(item);
      return { id: item.id, fresh: key === this.#fresh, name: item.name, img: item.img, effect: recipe(key)?.effect ?? "", targets, hasTargets: targets.length > 0 && canEdit };
    }).sort(freshFirst);

    /* ---------- Take apart ---------- */
    const pieces = actor.items.filter(i => disassemblyKey(i)).map(item => {
      const key = disassemblyKey(item);
      const r = recipe(key);
      const knownParts = knowsRecipe(r, blueprints);
      const studyable = canStudy(r) && !blueprints.has(key);
      return {
        id: item.id, name: item.name, img: item.img, type: typeLabel(r), stage: stageLabel(r),
        qty: item.system.quantity ?? 1, multi: (item.system.quantity ?? 1) > 1,
        known: knownParts, parts: knownParts ? partsText(r.parts) : "",
        studyable, studyDC: studyable ? studyDC(r) : null,
        canStudy: studyable && canEdit && state.studyReady
      };
    }).sort((a, b) => a.name.localeCompare(b.name));

    /* ---------- Design (custom crafting) ---------- */
    // What this character asked for and has not worked out yet. Once its blueprint is in the
    // inventory, the recipe is under Build or Consumables like any other.
    const designs = Object.values(customEntries())
      .filter(e => e.actorId === actor.id && (e.status === "requested" || !blueprints.has(customKey(e.id))))
      .sort((a, b) => a.created - b.created)
      .map(e => {
        const r = e.status === "approved" ? recipe(customKey(e.id)) : null;
        return {
          key: customKey(e.id), name: e.name, idea: e.idea, img: r?.img ?? CUSTOM_ICON,
          waiting: !r, sub: r ? subLabel(r) : "", effect: r?.effect ?? "",
          rows: r ? r.parts.map(p => partRow(p.key, p.count)) : [],
          dc: r ? designDC(r) : null,
          canDesign: Boolean(r) && canEdit && state.studyReady,
          note: r && !state.studyReady ? L("MBF.Custom.NeedsStudy") : ""
        };
      });

    // A study roll that is ready says where it can go.
    const studyNext = [
      ...(designs.some(d => d.canDesign) ? [{ view: "design", icon: "fa-lightbulb", label: L("MBF.UI.StudyDesign") }] : []),
      ...(pieces.some(p => p.canStudy) ? [{ view: "takeApart", icon: "fa-scroll", label: L("MBF.Next.StudyPiece") }] : [])
    ].map(s => ({ ...s, minor: rollNow }));

    const badge = { overview: Object.keys(state.projects).length, build: readyCount, design: designs.filter(d => !d.waiting).length, takeApart: pieces.length };
    return {
      actorName: actor.name, tier, isGM, canEdit,
      rollReady: state.rollReady, studyReady: state.studyReady,
      nav: VIEWS.map(v => ({ ...v, label: L(`MBF.UI.View.${v.id}`), active: this.#view === v.id, badge: badge[v.id] ?? 0, hasBadge: Boolean(badge[v.id]) })),
      isOverview: this.#view === "overview", isBuild: this.#view === "build", isConsumables: this.#view === "consumables",
      isDesign: this.#view === "design", designs,
      isIkonis: this.#view === "ikonis", isArmor: this.#view === "armor", isTakeApart: this.#view === "takeApart",
      bench: benchTicket, waiting: waiting.map(ticket), finished: finishedList, hasSide: Boolean(bench && canEdit) || waiting.length > 0 || finished.length > 0,
      studyNext, readyList, blueprints: blueprintList, pouch,
      filters, buildList: shown.map(({ r, st }) => ({
        key: r.key, name: r.name, img: productIcon(r.key), type: typeLabel(r), stage: stageLabel(r), sub: subLabel(r),
        chip: st.chip, chipCls: st.cls, active: r.key === this.#selected
      })),
      sel, hasSel: Boolean(sel),
      consumables,
      ikonis, hasIkonis: ikonis.length > 0, invAugments,
      armors: armorList, hasArmor: armorList.length > 0, invParts,
      pieces
    };
  }

  /** Keep the GM's Difficulty fields live. */
  _onRender(context, options) {
    super._onRender?.(context, options);
    for (const input of this.element.querySelectorAll("input[data-mbf-dc]")) {
      input.addEventListener("change", event => run(() => setProjectDC(this.actor, input.dataset.mbfDc, event.target.value)));
    }
    if (this.#showFresh) {
      this.#showFresh = false;
      this.element.querySelector(".mbf-fresh")?.scrollIntoView({ block: "center" });
    }
  }

  /* ---------- Actions (this = the workbench) ---------- */

  static #onView(event, target) {
    this.#view = target.dataset.view;
    this.#fresh = null;
    this.render();
  }

  /** Put another project on the bench. */
  static #onBench(event, target) {
    this.#bench = target.dataset.id;
    this.render();
  }

  /** From the finished piece to the slot it goes into. */
  static #onToInstall(event, target) {
    this.show(target.dataset.view, target.dataset.key);
  }

  static #onFilter(event, target) {
    this.#filter = target.dataset.filter;
    this.render();
  }

  static #onSelect(event, target) {
    this.#selected = target.dataset.key;
    if (target.dataset.view) this.#view = target.dataset.view;
    this.render();
  }

  static async #onStart() {
    const r = recipe(this.#selected);
    if (!r) return;
    const yes = await ask({
      title: L("MBF.Crafting.StartTitle"), icon: "fa-screwdriver-wrench", img: productIcon(r.key),
      question: F("MBF.Crafting.StartHint", { item: foundry.utils.escapeHTML(r.name) }), note: L("MBF.Crafting.StartNote"),
      yes: L("MBF.Crafting.StartYes"), yesIcon: "fa-hammer"
    });
    if (!yes) return;
    // The new work order goes onto the bench.
    if (await run(async () => { this.#bench = await startProject(this.actor, r.key); })) {
      this.#view = "overview";
      this.render();
    }
  }

  static async #onRoll(event, target) {
    await run(() => rollProject(this.actor, target.dataset.id));
  }

  static async #onCancel(event, target) {
    const r = recipe(craftingState(this.actor).projects[target.dataset.id]?.key);
    const yes = await ask({
      title: L("MBF.Crafting.CancelTitle"), icon: "fa-screwdriver-wrench", img: r ? productIcon(r.key) : "", danger: true,
      question: F("MBF.Crafting.CancelHint", { item: foundry.utils.escapeHTML(r?.name ?? L("MBF.Crafting.OneThing")) }), note: L("MBF.Crafting.PartsBack"),
      yes: L("MBF.Crafting.CancelYes"), yesIcon: "fa-ban", no: L("MBF.Crafting.CancelNo")
    });
    if (yes) await run(() => cancelProject(this.actor, target.dataset.id));
  }

  static async #onClear(event, target) {
    await run(() => clearProject(this.actor, target.dataset.id));
  }

  static #onCount(event, target) {
    const key = target.dataset.key;
    const r = recipe(key);
    if (!r) return;
    const max = Math.max(1, piecesAffordable(r, scrapCounts(this.actor)));
    const now = this.#counts[key] ?? max;
    this.#counts[key] = Math.min(max, Math.max(1, now + Number(target.dataset.delta || 0)));
    this.render();
  }

  static async #onBuild(event, target) {
    const key = target.dataset.key;
    const r = recipe(key);
    const max = Math.max(1, piecesAffordable(r, scrapCounts(this.actor)));
    await run(() => buildConsumables(this.actor, key, Math.min(max, this.#counts[key] ?? max)));
  }

  static async #onInstall(event, target) {
    const weapon = this.actor.items.get(target.dataset.weapon);
    const item = this.actor.items.get(target.dataset.item);
    if (weapon && item) await run(() => installAugment(weapon, item));
  }

  static async #onEject(event, target) {
    const weapon = this.actor.items.get(target.dataset.weapon);
    if (weapon) await run(() => removeAugment(weapon, target.dataset.key));
  }

  static async #onPartIn(event, target) {
    const armor = this.actor.items.get(target.dataset.armor);
    const item = this.actor.items.get(target.dataset.item);
    if (armor && item) await run(() => installArmorPart(armor, item));
  }

  static async #onPartOut(event, target) {
    const armor = this.actor.items.get(target.dataset.armor);
    if (armor) await run(() => removeArmorPart(armor));
  }

  static async #onTakeApart(event, target) {
    const item = this.actor.items.get(target.dataset.id);
    if (!item) return;
    const yes = await ask({
      title: L("MBF.Crafting.DisassembleTitle"), icon: "fa-screwdriver", img: item.img,
      question: F("MBF.Crafting.DisassembleHint", { item: foundry.utils.escapeHTML(item.name) }), note: L("MBF.Crafting.PartsBack"),
      yes: L("MBF.Crafting.DisassembleTitle"), yesIcon: "fa-screwdriver"
    });
    if (yes) await run(() => disassemble(this.actor, item));
  }

  static async #onStudy(event, target) {
    const item = this.actor.items.get(target.dataset.id);
    if (!item) return;
    const yes = await ask({
      title: L("MBF.Crafting.StudyConfirmTitle"), icon: "fa-scroll", img: item.img,
      question: F("MBF.Crafting.StudyConfirmHint", { item: foundry.utils.escapeHTML(item.name) }), note: L("MBF.Crafting.StudyConfirmNote"),
      yes: L("MBF.Next.RollKnowledge"), yesIcon: "fa-dice-d12"
    });
    if (yes) await run(() => studyPiece(this.actor, item));
  }

  static async #onNewDesign() {
    const data = await designDialog();
    if (!data) return;
    if (await run(() => requestDesign(this.actor, data.name, data.idea))) ui.notifications.info(L("MBF.Custom.SentNote"));
  }

  static async #onDesign(event, target) {
    await run(() => designRecipe(this.actor, target.dataset.key));
  }

  static async #onGrant(event, target) {
    await run(() => setRollReady(this.actor, target.dataset.ready === "true", target.dataset.kind));
  }
}

/** "What would you like to build?" – name and one or two sentences for the GM. */
async function designDialog() {
  const esc = v => foundry.utils.escapeHTML(String(v ?? ""));
  const content = `<div class="mb-gm-main standard-form">
    <p class="mb-hint">${esc(L("MBF.Custom.DialogLead"))}</p>
    <div class="form-group"><label>${esc(L("MBF.Custom.Name"))}</label><div class="form-fields"><input type="text" name="name" maxlength="60" required autofocus></div></div>
    <div class="form-group stacked"><label>${esc(L("MBF.Custom.IdeaLabel"))}</label><textarea name="idea" rows="4" maxlength="600"></textarea></div>
  </div>`;
  return foundry.applications.api.DialogV2.prompt({
    window: { title: L("MBF.Custom.DialogTitle"), icon: "fa-solid fa-lightbulb" },
    classes: ["mbf-ui", "mb-gm"],
    position: { width: 520 },
    content,
    ok: {
      label: L("MBF.Custom.Send"),
      icon: "fa-solid fa-paper-plane",
      callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
    },
    rejectClose: false
  });
}

/** Runs an action and shows its error as a warning. Returns false on error. */
async function run(fn) {
  try {
    await fn();
    return true;
  } catch (err) {
    ui.notifications.warn(err.message);
    return false;
  }
}

/** Where a piece in the inventory can go in right now: "ikonis", "armor" or null. */
export function installView(actor, key) {
  const type = recipe(key)?.type;
  if (type === "augment") {
    return actor.items.some(i => augmentKeyOf(i) === key)
      && actor.items.some(w => w.type === "weapon" && isIkonis(w) && installedKeys(w).length < slotCount(w) && canTakeAnother(w, key)) ? "ikonis" : null;
  }
  if (type === "armorPart") {
    return actor.items.some(i => i.type === "loot" && craftedKeyOf(i) === key)
      && actor.items.some(a => a.type === "armor" && !installedPart(a)) ? "armor" : null;
  }
  return null;
}

/** Open a character's workbench, optionally on an area ("ikonis", "armor", …) and with a piece to install. */
export function openWorkbench(actor, view, fresh) {
  if (!actor || actor.type !== "character") return;
  const app = foundry.applications.instances.get(`mbf-workbench-${actor.id}`) ?? new Workbench(actor);
  return app.show(view, fresh);
}

/** Re-render open workbenches when their character, its items or its flags change. */
export function registerWorkbenchRefresh() {
  const refresh = actor => {
    if (!actor) return;
    const app = foundry.applications.instances.get(`mbf-workbench-${actor.id}`);
    if (app?.rendered) app.render();
  };
  Hooks.on("updateActor", actor => refresh(actor));
  for (const hook of ["createItem", "updateItem", "deleteItem"]) {
    Hooks.on(hook, item => refresh(item.parent?.documentName === "Actor" ? item.parent : null));
  }
  // Custom recipes changed (a request was answered): every open workbench.
  Hooks.on(CUSTOM_HOOK, () => {
    for (const app of foundry.applications.instances.values()) if (app instanceof Workbench && app.rendered) app.render();
  });
}
