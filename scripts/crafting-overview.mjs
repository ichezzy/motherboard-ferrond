/**
 * The GM's crafting overview (wrench in the Ferrond controls): every player character at once.
 * Areas (left rail):
 *   Projects   – each character's tickets: progress, Difficulty (editable), last roll;
 *                allow or take back the long-rest rolls by hand.
 *   Requests   – what players asked to build (custom crafting): work it out or turn it down.
 *   Blueprints – who has which blueprint (Rare and up, and custom); tick to give one, untick to take it away.
 *   Recipes    – the custom recipes: change, delete, or make a new one.
 */
import { MODULE_ID } from "./data.mjs";
import { STAGES, PRODUCT_TYPES } from "./recipes.mjs";
import { recipe, blueprintRecipes, countdownBoxes, productIcon } from "./crafting-rules.mjs";
import { blueprintKeys, partsText } from "./crafted-items.mjs";
import { craftingState, actorTier, setProjectDC, setRollReady, setBlueprint } from "./crafting.mjs";
import { openWorkbench } from "./workbench.mjs";
import { customRequests, customRecipes, customEntry, idOfKey } from "./custom-store.mjs";
import { CUSTOM_HOOK, declineRequest, deleteCustomRecipe } from "./custom-crafting.mjs";
import { openRecipeEditor, confirm } from "./recipe-editor.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);
const APP_ID = "mbf-crafting-overview";

const VIEWS = [
  { id: "projects", icon: "fa-solid fa-hammer" },
  { id: "requests", icon: "fa-solid fa-lightbulb" },
  { id: "blueprints", icon: "fa-solid fa-scroll" },
  { id: "recipes", icon: "fa-solid fa-book" }
];

const STAGE_ORDER = Object.keys(STAGES);
const pad = n => String(n).padStart(3, "0");
const subOf = r => [...new Set([PRODUCT_TYPES[r.type].label, STAGES[r.stage].label])].join(" · ");

/** The characters the overview shows: those a player owns. */
export function overviewCharacters() {
  return game.actors
    .filter(a => a.type === "character" && a.hasPlayerOwner)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export class CraftingOverview extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: APP_ID,
    classes: ["mbf-crafting-overview", "mbf-ui", "mb-gm"],
    window: { title: "MBF.Overview.Title", icon: "fa-solid fa-wrench", resizable: true },
    position: { width: 1000, height: 720 },
    // Every action starts with "mbf": Foundry handles "close" and "tab" itself.
    actions: {
      mbfView: CraftingOverview.#onView,
      mbfGrant: CraftingOverview.#onGrant,
      mbfOpen: CraftingOverview.#onOpen,
      mbfWorkOut: CraftingOverview.#onWorkOut,
      mbfDecline: CraftingOverview.#onDecline,
      mbfNewRecipe: () => openRecipeEditor(),
      mbfEditRecipe: CraftingOverview.#onWorkOut,
      mbfDeleteRecipe: CraftingOverview.#onDeleteRecipe
    }
  };

  static PARTS = {
    body: { template: `modules/${MODULE_ID}/templates/crafting-overview.hbs`, scrollable: [".mb-main"] }
  };

  #view = "projects";

  /** Open on an area ("requests", …). */
  show(view) {
    if (VIEWS.some(v => v.id === view)) this.#view = view;
    return this.render({ force: true });
  }

  async _prepareContext() {
    const actors = overviewCharacters();

    /* ---------- Projects ---------- */
    const characters = actors.map(actor => {
      const state = craftingState(actor);
      const projects = Object.entries(state.projects)
        .map(([id, p]) => {
          const r = recipe(p.key);
          const good = ["critical", "hope", "fear"].includes(p.last?.outcome);
          const last = p.last?.outcome ? `${L(`MBF.Crafting.Outcome.${p.last.outcome}`)} · ${p.last.step}` : "";
          return {
            id, actorId: actor.id, sortNr: Number(p.nr) || 0, nr: pad(Number(p.nr) || 0),
            name: r?.name ?? p.key, img: productIcon(p.key), sub: r ? subOf(r) : "",
            dc: p.dc, done: Boolean(p.done),
            boxes: countdownBoxes(p),
            progressText: F("MBF.UI.Ticked", { done: p.start - p.progress, start: p.start }),
            last, hasLast: Boolean(last), lastCls: good ? "is-ready" : "is-warn",
            dcLabel: F("MBF.Overview.DcLabel", { item: r?.name ?? p.key })
          };
        })
        .sort((a, b) => a.sortNr - b.sortNr);
      return {
        id: actor.id, name: actor.name, tier: actorTier(actor),
        rollReady: state.rollReady, studyReady: state.studyReady,
        projects, hasProjects: projects.length > 0
      };
    });
    const openProjects = characters.reduce((n, c) => n + c.projects.filter(p => !p.done).length, 0);

    /* ---------- Blueprints ---------- */
    const known = actors.map(a => blueprintKeys(a));
    const rows = blueprintRecipes()
      .sort((a, b) => STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage) || a.name.localeCompare(b.name))
      .map(r => ({
        key: r.key, name: r.name, img: productIcon(r.key),
        sub: `${subOf(r)} · ${L("MBF.UI.Tier")} ${r.tier}`,
        cells: actors.map((a, i) => ({
          key: r.key, actorId: a.id, has: known[i].has(r.key),
          label: F("MBF.Overview.BlueprintLabel", { actor: a.name, item: r.name })
        }))
      }));

    /* ---------- Requests and own recipes ---------- */
    const actorName = id => game.actors.get(id)?.name ?? "–";
    const requests = customRequests().map(e => ({ id: e.id, name: e.name, idea: e.idea, actor: actorName(e.actorId) }));
    const recipes = customRecipes().map(r => ({
      id: idOfKey(r.key), name: r.name, img: r.img, sub: `${subOf(r)} · ${L("MBF.UI.Tier")} ${r.tier}`,
      parts: partsText(r.parts),
      designer: r.designer ? actorName(r.designer) : L("MBF.Custom.GMMade"),
      known: actors.filter(a => blueprintKeys(a).has(r.key)).map(a => a.name).join(", ") || "–"
    }));

    const badge = { projects: openProjects, requests: requests.length, recipes: recipes.length };
    return {
      sub: actors.length === 1 ? L("MBF.Overview.SubOne") : F("MBF.Overview.SubMany", { count: actors.length }),
      nav: VIEWS.map(v => ({
        ...v, label: L(`MBF.Overview.View.${v.id}`), active: this.#view === v.id,
        badge: badge[v.id] ?? 0, hasBadge: Boolean(badge[v.id]), accent: v.id === "requests"
      })),
      isProjects: this.#view === "projects", isBlueprints: this.#view === "blueprints",
      isRequests: this.#view === "requests", isRecipes: this.#view === "recipes",
      requests, hasRequests: requests.length > 0,
      recipes, hasRecipes: recipes.length > 0,
      hasCharacters: actors.length > 0,
      characters,
      columns: actors.map(a => ({ id: a.id, name: a.name })),
      rows
    };
  }

  /** Difficulty fields and blueprint ticks act at once. */
  _onRender(context, options) {
    super._onRender?.(context, options);
    for (const input of this.element.querySelectorAll("input[data-mbf-dc]")) {
      input.addEventListener("change", event => {
        const actor = game.actors.get(input.dataset.actor);
        if (actor) run(() => setProjectDC(actor, input.dataset.mbfDc, event.target.value));
      });
    }
    for (const box of this.element.querySelectorAll("input[data-mbf-bp]")) {
      box.addEventListener("change", event => {
        const actor = game.actors.get(box.dataset.actor);
        if (actor) run(() => setBlueprint(actor, box.dataset.mbfBp, event.target.checked));
      });
    }
  }

  /* ---------- Actions (this = the overview) ---------- */

  static #onView(event, target) {
    this.#view = target.dataset.view;
    this.render();
  }

  static async #onGrant(event, target) {
    const actor = game.actors.get(target.dataset.actor);
    if (actor) await run(() => setRollReady(actor, target.dataset.ready === "true", target.dataset.kind));
  }

  static #onOpen(event, target) {
    const actor = game.actors.get(target.dataset.actor);
    if (actor) openWorkbench(actor);
  }

  static #onWorkOut(event, target) {
    openRecipeEditor(target.dataset.id);
  }

  static async #onDecline(event, target) {
    const entry = customEntry(target.dataset.id);
    if (!entry) return;
    const esc = v => foundry.utils.escapeHTML(String(v ?? ""));
    const actor = game.actors.get(entry.actorId);
    const yes = await confirm(L("MBF.Custom.DeclineTitle"), F("MBF.Custom.DeclineHint", { item: esc(entry.name), actor: esc(actor?.name ?? "") }));
    if (yes) await run(() => declineRequest(entry.id));
  }

  static async #onDeleteRecipe(event, target) {
    const entry = customEntry(target.dataset.id);
    if (!entry) return;
    const yes = await confirm(L("MBF.Custom.DeleteTitle"), F("MBF.Custom.DeleteHint", { item: foundry.utils.escapeHTML(entry.name) }));
    if (yes) await run(() => deleteCustomRecipe(entry.id));
  }
}

/** Runs an action and shows its error as a warning. */
async function run(fn) {
  try {
    await fn();
  } catch (err) {
    ui.notifications.warn(err.message);
  }
}

/** GM: open the crafting overview, optionally on an area ("requests", …). */
export function openCraftingOverview(view) {
  if (!game.user.isGM) return ui.notifications.warn(L("MBF.GM.OnlyGM"));
  const app = foundry.applications.instances.get(APP_ID) ?? new CraftingOverview();
  return app.show(view);
}

/** Re-render the open overview when characters, their items or their crafting flags change. */
export function registerCraftingOverviewRefresh() {
  if (!game.user.isGM) return;
  const refresh = foundry.utils.debounce(() => {
    const app = foundry.applications.instances.get(APP_ID);
    if (app?.rendered) app.render();
  }, 100);
  const isCharacter = actor => actor?.documentName === "Actor" && actor.type === "character";
  for (const hook of ["createActor", "updateActor", "deleteActor"]) {
    Hooks.on(hook, actor => isCharacter(actor) && refresh());
  }
  for (const hook of ["createItem", "updateItem", "deleteItem"]) {
    Hooks.on(hook, item => isCharacter(item.parent) && refresh());
  }
  Hooks.on(CUSTOM_HOOK, refresh);
}
