/**
 * Custom crafting in Foundry: the world setting, a player's request, the GM's decisions, and the
 * weapon / armor features of custom augments and armor parts. The rules are in custom-store.mjs.
 *
 * Flow (vault "Crafting (DH)"): a player asks for something new (name and one sentence) →
 * the GM sets type, rarity, parts and the rules text and approves it → at a long rest the player
 * takes "Study a Blueprint" and works it out with Knowledge (crafting.mjs, designRecipe) →
 * the blueprint is in the inventory, and it is built like any other recipe.
 */
import { MODULE_ID, QUERY } from "./data.mjs";
import { askGM, once, requireGM, esc } from "./gm.mjs";
import { STAGES, PRODUCT_TYPES } from "./recipes.mjs";
import {
  setCustomSource, refreshCustom, customEntries, customEntry, customRecipes, customRecipe, cleanEntry, cleanStore,
  entryProblem, customKey, CUSTOM_PREFIX, designDC
} from "./custom-store.mjs";
import { featureId, weaponFeatureFor } from "./ikonis-rules.mjs";
import { partFeatureId, armorFeatureFor } from "./armor-part-rules.mjs";

export const CUSTOM_SETTING = "customCrafting";
export const CUSTOM_HOOK = `${MODULE_ID}.customChanged`;

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

/** World setting, store source, query and the features of custom pieces (init). */
export function registerCustomCrafting() {
  game.settings.register(MODULE_ID, CUSTOM_SETTING, {
    scope: "world",
    config: false,
    type: Object,
    default: {},
    onChange: () => {
      refreshCustom();
      syncCustomFeatures();
      Hooks.callAll(CUSTOM_HOOK);
    }
  });
  setCustomSource(() => game.settings.get(MODULE_ID, CUSTOM_SETTING));
  CONFIG.queries[QUERY.designRequest] = handleRequest;
  syncCustomFeatures();
}

/**
 * Custom augments and armor parts as Daggerheart features, so they fit into an Ikonis slot or an
 * armor like the vault's. They carry only their rules text: nothing is automated.
 */
export function syncCustomFeatures() {
  const weapon = CONFIG.DH?.ITEM?.weaponFeatures;
  const armor = CONFIG.DH?.ITEM?.armorFeatures;
  const weaponPrefix = featureId(CUSTOM_PREFIX);
  const armorPrefix = partFeatureId(CUSTOM_PREFIX);
  if (weapon) for (const id of Object.keys(weapon)) if (id.startsWith(weaponPrefix)) delete weapon[id];
  if (armor) for (const id of Object.keys(armor)) if (id.startsWith(armorPrefix)) delete armor[id];
  for (const r of customRecipes()) {
    if (r.type === "augment" && weapon) weapon[featureId(r.key)] = weaponFeatureFor(r);
    if (r.type === "armorPart" && armor) armor[partFeatureId(r.key)] = armorFeatureFor(r);
  }
}

async function saveStore(store) {
  await game.settings.set(MODULE_ID, CUSTOM_SETTING, cleanStore(store));
}

const gmIds = () => game.users.filter(u => u.isGM).map(u => u.id);

/* -------------------------------------------- */
/*  Player: ask for something new               */
/* -------------------------------------------- */

export async function requestDesign(actor, name, idea) {
  if (!actor?.isOwner || actor.type !== "character") throw new Error(L("MBF.Crafting.NotYours"));
  if (!String(name ?? "").trim()) throw new Error(L("MBF.Custom.Problem.name"));
  return askGM(QUERY.designRequest, { actorUuid: actor.uuid, name: String(name), idea: String(idea ?? "") });
}

/** GM side of a request: checks who asks, stores it, tells the GM in the chat. */
async function handleRequest(data, { user }) {
  requireGM();
  const actor = await fromUuid(String(data?.actorUuid ?? ""));
  if (!actor || actor.type !== "character" || !actor.testUserPermission(user, "OWNER")) throw new Error(L("MBF.Crafting.NotYours"));
  return once(`design-${actor.id}`, async () => {
    const id = foundry.utils.randomID();
    const entry = cleanEntry(id, { status: "requested", name: data.name, idea: data.idea, actorId: actor.id, userId: user.id, created: Date.now() });
    if (!entry?.name) throw new Error(L("MBF.Custom.Problem.name"));
    await saveStore({ ...customEntries(), [id]: entry });
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      whisper: [...new Set([...gmIds(), user.id])],
      content: `<div class="mbf-crafting-chat"><i class="fa-solid fa-lightbulb"></i> ${F("MBF.Custom.RequestChat", { actor: esc(actor.name), name: esc(entry.name) })}${entry.idea ? `<br><em>${esc(entry.idea)}</em>` : ""}</div>`,
      flags: { [MODULE_ID]: { designRequest: id } }
    });
    return { id };
  });
}

/** The GM's button on a request card. */
export function renderDesignCard(message, html, openEditor) {
  const id = message.getFlag(MODULE_ID, "designRequest");
  if (!id || !game.user.isGM) return;
  const content = html.querySelector(".message-content");
  if (!content || content.querySelector(".mbf-design-card")) return;
  const box = document.createElement("div");
  box.className = "mbf-ui mbf-design-card";
  const entry = customEntry(id);
  if (entry?.status === "requested") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mb-btn";
    button.innerHTML = `<i class="fa-solid fa-wrench"></i> ${esc(L("MBF.Custom.WorkItOut"))}`;
    button.addEventListener("click", () => openEditor(id));
    box.append(button);
  } else {
    box.innerHTML = `<em>${esc(L(entry ? "MBF.Custom.Handled" : "MBF.Custom.Gone"))}</em>`;
  }
  content.append(box);
}

/* -------------------------------------------- */
/*  GM: work it out, turn it down, delete       */
/* -------------------------------------------- */

/**
 * Save a recipe: a request becomes an approved recipe, an approved one is changed,
 * no id makes a new one (the GM's own, nobody asked for it). Returns its key.
 */
export async function saveCustomRecipe(id, data) {
  requireGM();
  const before = id ? customEntry(id) : null;
  if (id && !before) throw new Error(L("MBF.Custom.Gone"));
  const newId = before?.id ?? foundry.utils.randomID();
  const entry = cleanEntry(newId, {
    ...data,
    status: "approved",
    idea: before?.idea ?? "",
    actorId: before?.actorId ?? null,
    userId: before?.userId ?? null,
    created: before?.created ?? Date.now()
  });
  const problem = entryProblem(entry);
  if (problem) throw new Error(L(problem));
  await saveStore({ ...customEntries(), [newId]: entry });

  // A request was worked out: tell the table what the designer rolls.
  const actor = before?.status === "requested" && entry.actorId ? game.actors.get(entry.actorId) : null;
  if (actor) {
    const r = customRecipe(customKey(newId));
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<div class="mbf-crafting-chat"><i class="fa-solid fa-lightbulb"></i> ${F("MBF.Custom.ApprovedChat", {
        actor: esc(actor.name), item: esc(entry.name),
        kind: esc(`${PRODUCT_TYPES[entry.type].label} · ${STAGES[entry.stage].label}`),
        dc: r ? designDC(r) : STAGES[entry.stage].dc
      })}</div>`,
      flags: { [MODULE_ID]: { next: [{ kind: "study", actors: [actor.id] }] } }
    });
  }
  return customKey(newId);
}

/** Turn a request down: it is removed, and the player gets a note. */
export async function declineRequest(id) {
  requireGM();
  const entry = customEntry(id);
  if (!entry || entry.status !== "requested") return;
  const store = { ...customEntries() };
  delete store[entry.id];
  await saveStore(store);
  const actor = entry.actorId ? game.actors.get(entry.actorId) : null;
  await ChatMessage.create({
    speaker: actor ? ChatMessage.getSpeaker({ actor }) : undefined,
    whisper: [...new Set([...gmIds(), ...(entry.userId ? [entry.userId] : [])])],
    content: `<div class="mbf-crafting-chat"><i class="fa-solid fa-lightbulb"></i> ${F("MBF.Custom.DeclinedChat", { name: esc(entry.name) })}</div>`
  });
}

/** Delete a custom recipe. Pieces already built keep their text but leave the workbench. */
export async function deleteCustomRecipe(id) {
  requireGM();
  const store = { ...customEntries() };
  if (!store[id]) return;
  delete store[id];
  await saveStore(store);
}
