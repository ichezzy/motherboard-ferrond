/**
 * GM window "Recipe": work out a player's request (type, rarity, parts, rules text) and approve it,
 * change an own recipe, or make a new one. Opened from the crafting overview and the request card.
 */
import { MODULE_ID, SCRAP_ITEMS, KINDS, KIND_ORDER, formatAmount } from "./data.mjs";
import { STAGES, PRODUCT_TYPES } from "./recipes.mjs";
import { customEntry, draftFacts, CUSTOM_ICON } from "./custom-store.mjs";
import { saveCustomRecipe, declineRequest, deleteCustomRecipe, CUSTOM_HOOK } from "./custom-crafting.mjs";
import { pieceView } from "./shop.mjs";
import { ask } from "./dialogs.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);
const EMPTY = { name: "", type: "", stage: "", parts: {}, effect: "", img: "" };

/** "Difficulty 12 · Countdown 2 · Tier 1 · Scraphead" for the hint under the rarity. */
export function factsText(type, stage, parts) {
  const f = draftFacts(type, stage, parts);
  if (!f) return L("MBF.Custom.FactsMissing");
  const workshop = L(`MBF.Commission.Workshop.${f.workshop}`);
  return f.countdown
    ? F("MBF.Custom.Facts", { dc: f.dc, countdown: f.countdown, tier: f.tier, workshop })
    : F("MBF.Custom.FactsConsumable", { dc: f.dc, tier: f.tier, workshop });
}

export class RecipeEditor extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["mbf-recipe-editor", "mbf-ui", "mb-gm"],
    window: { title: "MBF.Custom.EditorTitle", icon: "fa-solid fa-wrench", resizable: true },
    position: { width: 786, height: 826 },
    form: { handler: RecipeEditor.#onSubmit, closeOnSubmit: false },
    actions: {
      mbfDecline: RecipeEditor.#onDecline,
      mbfDelete: RecipeEditor.#onDelete
    }
  };

  // Foundry 14: every part must render exactly one root element, so the footer is its own part.
  static PARTS = {
    form: { template: `modules/${MODULE_ID}/templates/recipe-editor.hbs`, scrollable: [".mb-gm-main"] },
    footer: { template: "templates/generic/form-footer.hbs" }
  };

  constructor(entryId = null, options = {}) {
    super({ ...options, id: `mbf-recipe-editor-${entryId ?? "new"}` });
    this.entryId = entryId;
  }

  get entry() {
    return this.entryId ? customEntry(this.entryId) : null;
  }

  async _prepareContext() {
    const entry = this.entry;
    const draft = entry ?? EMPTY;
    const isRequest = entry?.status === "requested";
    const actor = entry?.actorId ? game.actors.get(entry.actorId) : null;
    const isConsumable = draft.type === "consumable";

    const buttons = isRequest
      ? [
        { type: "button", action: "mbfDecline", icon: "fa-solid fa-ban", label: "MBF.Custom.Decline" },
        { type: "submit", icon: "fa-solid fa-check", label: "MBF.Custom.Approve" }
      ]
      : entry
        ? [
          { type: "button", action: "mbfDelete", icon: "fa-solid fa-trash", label: "MBF.Custom.Delete" },
          { type: "submit", icon: "fa-solid fa-floppy-disk", label: "MBF.Custom.Save" }
        ]
        : [{ type: "submit", icon: "fa-solid fa-floppy-disk", label: "MBF.Custom.Save" }];

    return {
      heading: isRequest ? L("MBF.Custom.HeadRequest") : entry ? draft.name : L("MBF.Custom.HeadNew"),
      sub: actor ? F("MBF.Custom.SubFor", { actor: actor.name }) : L("MBF.Custom.SubGM"),
      idea: draft.idea ?? "",
      name: draft.name,
      img: draft.img || CUSTOM_ICON,
      effect: draft.effect,
      isConsumable,
      types: Object.entries(PRODUCT_TYPES).map(([key, t]) => ({ key, label: t.label, selected: draft.type === key })),
      stages: Object.entries(STAGES).filter(([key]) => key !== "consumable")
        .map(([key, s]) => ({ key, label: `${s.label} · ${L("MBF.UI.Tier")} ${s.tier}`, selected: draft.stage === key })),
      facts: factsText(draft.type, draft.stage, draft.parts),
      groups: KIND_ORDER.map(kind => ({
        label: KINDS[kind].plural,
        pieces: SCRAP_ITEMS.filter(i => i.kind === kind).map(i => {
          const p = pieceView(i.key);
          return { key: i.key, name: i.name, img: p.img, priceText: formatAmount(p.price, p.currency), count: draft.parts[i.key] ?? 0 };
        })
      })),
      buttons
    };
  }

  #listening = false;

  /** Keep the facts line and the rarity field in step with the form while the GM types. */
  _onRender(context, options) {
    super._onRender?.(context, options);
    // The form element stays across renders: listen only once.
    if (this.#listening) return;
    this.#listening = true;
    const form = this.element;
    const update = () => {
      const data = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(form).object);
      const stage = form.querySelector("select[name='stage']");
      if (stage) stage.disabled = data.type === "consumable";
      const facts = form.querySelector("[data-mbf-facts]");
      if (facts) facts.textContent = factsText(data.type, data.stage ?? stage?.value, data.parts);
    };
    form.addEventListener("change", update);
  }

  static async #onSubmit(event, form, formData) {
    const data = foundry.utils.expandObject(formData.object);
    try {
      await saveCustomRecipe(this.entryId, {
        name: data.name, type: data.type, stage: data.stage, img: data.img, effect: data.effect, parts: data.parts ?? {}
      });
      ui.notifications.info(F("MBF.Custom.SavedNote", { item: String(data.name ?? "").trim() }));
      await this.close();
    } catch (err) {
      ui.notifications.warn(err.message);
    }
  }

  static async #onDecline() {
    const entry = this.entry;
    if (!entry) return this.close();
    const actor = entry.actorId ? game.actors.get(entry.actorId) : null;
    const yes = await askDecline(entry, actor);
    if (!yes) return;
    await declineRequest(entry.id);
    await this.close();
  }

  static async #onDelete() {
    const entry = this.entry;
    if (!entry) return this.close();
    const yes = await askDelete(entry);
    if (!yes) return;
    await deleteCustomRecipe(entry.id);
    await this.close();
  }
}

const esc = value => foundry.utils.escapeHTML(String(value ?? ""));

export const askDecline = (entry, actor) => ask({
  title: L("MBF.Custom.DeclineTitle"), icon: "fa-lightbulb", danger: true,
  question: F("MBF.Custom.DeclineHint", { item: esc(entry.name) }), note: F("MBF.Custom.DeclineNote", { actor: esc(actor?.name ?? "") }),
  yes: L("MBF.Custom.Decline"), yesIcon: "fa-xmark"
});

export const askDelete = entry => ask({
  title: L("MBF.Custom.DeleteTitle"), icon: "fa-trash", danger: true, width: 500,
  question: F("MBF.Custom.DeleteHint", { item: esc(entry.name) }), note: L("MBF.Custom.DeleteNote"),
  yes: L("MBF.Custom.DeleteTitle"), yesIcon: "fa-trash"
});

/** GM: open the editor for a request or a recipe (by entry id), or for a new recipe (no id). */
export function openRecipeEditor(entryId = null) {
  if (!game.user.isGM) return ui.notifications.warn(L("MBF.GM.OnlyGM"));
  if (entryId && !customEntry(entryId)) return ui.notifications.warn(L("MBF.Custom.Gone"));
  const app = foundry.applications.instances.get(`mbf-recipe-editor-${entryId ?? "new"}`) ?? new RecipeEditor(entryId);
  return app.render({ force: true });
}

/** An editor whose entry was removed (turned down or deleted elsewhere) closes. */
export function registerRecipeEditorRefresh() {
  Hooks.on(CUSTOM_HOOK, () => {
    for (const app of foundry.applications.instances.values()) {
      if (app instanceof RecipeEditor && app.entryId && !app.entry) app.close();
    }
  });
}
