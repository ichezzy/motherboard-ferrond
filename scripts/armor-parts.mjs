/**
 * Armor parts in Foundry: registered as Daggerheart armor features (init), built in and taken out
 * on a tab of Daggerheart's armor sheet (setup). One part per armor; the owner swaps them, and
 * every swap is posted in the chat.
 */
import { MODULE_ID } from "./data.mjs";
import { esc } from "./gm.mjs";
import { ask } from "./dialogs.mjs";
import { STAGES } from "./recipes.mjs";
import { productIcon } from "./crafting-rules.mjs";
import { ARMOR_PARTS, armorPart, partFeatureId, keyOfPartFeature, armorFeatureFor } from "./armor-part-rules.mjs";
import { craftedKeyOf, addProduct } from "./crafted-items.mjs";

const TAB = "mbfArmorPart";
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

export function registerArmorParts() {
  const features = CONFIG.DH?.ITEM?.armorFeatures;
  if (!features) {
    console.warn(`${MODULE_ID} | CONFIG.DH.ITEM.armorFeatures is missing – armor parts do nothing.`);
    return;
  }
  for (const recipe of ARMOR_PARTS) features[partFeatureId(recipe.key)] = armorFeatureFor(recipe);
}

const ownerOf = armor => (armor?.parent?.documentName === "Actor" ? armor.parent : null);

/** Key of the part built into this armor, or null. */
export function installedPart(armor) {
  return Object.keys(armor?.system?.itemFeatures ?? {}).map(keyOfPartFeature).find(k => k && armorPart(k)) ?? null;
}

/** Armor-part items in the owner's inventory. */
export function availableParts(armor) {
  const actor = ownerOf(armor);
  if (!actor) return [];
  return actor.items.filter(i => {
    const key = craftedKeyOf(i);
    return key && armorPart(key) && i.type === "loot" && (i.system.quantity ?? 1) > 0;
  });
}

async function chat(armor, text) {
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: ownerOf(armor) }),
    content: `<p class="mbf-crafting-chat"><i class="fa-solid fa-shield-halved"></i> ${text}</p>`
  });
}

export async function installArmorPart(armor, item) {
  const actor = ownerOf(armor);
  if (!actor || item?.parent !== actor || !armor.isOwner) throw new Error(L("MBF.ArmorPart.NotYours"));
  const key = craftedKeyOf(item);
  if (!armorPart(key)) throw new Error(L("MBF.ArmorPart.NoPart"));
  if (installedPart(armor)) throw new Error(L("MBF.ArmorPart.Full"));
  const id = partFeatureId(key);
  await armor.update({ "system.itemFeatures": { [id]: { value: id } } });
  const left = (item.system.quantity ?? 1) - 1;
  if (left > 0) await item.update({ "system.quantity": left });
  else await item.delete();
  await chat(armor, F("MBF.ArmorPart.InstalledChat", { actor: esc(actor.name), part: esc(armorPart(key).name), armor: esc(armor.name) }));
}

export async function removeArmorPart(armor) {
  const key = installedPart(armor);
  if (!key) return;
  if (!armor.isOwner) throw new Error(L("MBF.ArmorPart.NotYours"));
  await armor.update({ "system.itemFeatures": { [partFeatureId(key)]: _del } });
  const actor = ownerOf(armor);
  if (actor) await addProduct(actor, key, 1);
  await chat(armor, F("MBF.ArmorPart.RemovedChat", { actor: esc(actor?.name ?? ""), part: esc(armorPart(key).name), armor: esc(armor.name) }));
}

/* -------------------------------------------- */
/*  The tab on Daggerheart's armor sheet        */
/* -------------------------------------------- */

export function registerArmorPartTab() {
  const Armor = game.system?.api?.applications?.sheets?.items?.Armor;
  if (!Armor) {
    console.warn(`${MODULE_ID} | Daggerheart's armor sheet was not found – no armor part tab.`);
    return;
  }
  // Own copy of the tabs for the armor sheet, the new tab before "Effects".
  if (!Object.hasOwn(Armor, "TABS")) Armor.TABS = foundry.utils.deepClone(Armor.TABS);
  const tabs = Armor.TABS.primary.tabs;
  if (!tabs.some(t => t.id === TAB)) {
    const at = tabs.findIndex(t => t.id === "effects");
    tabs.splice(at < 0 ? tabs.length : at, 0, { id: TAB, label: L("MBF.ArmorPart.Tab") });
  }
  if (!Armor.PARTS[TAB]) {
    const part = { template: `modules/${MODULE_ID}/templates/armor-part-tab.hbs`, scrollable: [""] };
    const parts = {};
    for (const [id, p] of Object.entries(Armor.PARTS)) {
      if (id === "effects") parts[TAB] = part;
      parts[id] = p;
    }
    parts[TAB] ??= part;
    Armor.PARTS = parts;
  }
  // Not "close" or "tab": Foundry handles those itself.
  Object.assign(Armor.DEFAULT_OPTIONS.actions, {
    mbfPartInstall: onInstall,
    mbfPartRemove: onRemove,
    mbfOpenWorkbench: async function () {
      const actor = ownerOf(this.document);
      if (!actor) return;
      const { openWorkbench } = await import("./workbench.mjs");
      openWorkbench(actor, "armor");
    }
  });

  const prepare = Armor.prototype._preparePartContext;
  Armor.prototype._preparePartContext = async function (partId, context, options) {
    const result = await prepare.call(this, partId, context, options);
    if (partId === TAB) (result ?? context).armorPart = tabContext(this.document);
    return result ?? context;
  };
}

function tabContext(armor) {
  const key = installedPart(armor);
  const recipe = key && armorPart(key);
  const canEdit = armor.isOwner && Boolean(ownerOf(armor));
  return {
    canEdit,
    hasOwner: Boolean(ownerOf(armor)),
    installed: recipe ? { key, name: recipe.name, img: productIcon(key), stage: STAGES[recipe.stage].label, effect: recipe.effect } : null,
    canInstall: canEdit && !recipe && availableParts(armor).length > 0,
    noPartsHint: canEdit && !recipe && !availableParts(armor).length
  };
}

async function run(fn) {
  try {
    await fn();
  } catch (err) {
    ui.notifications.warn(err.message);
  }
}

async function onInstall() {
  const armor = this.document;
  const items = availableParts(armor);
  if (!items.length) return ui.notifications.info("MBF.ArmorPart.NoPartsHint", { localize: true });
  const rows = items.map((item, n) => {
    const recipe = armorPart(craftedKeyOf(item));
    return `<label class="mbf-augment-choice">
      <input type="radio" name="part" value="${item.id}"${n === 0 ? " checked" : ""}>
      <img src="${esc(item.img)}" alt="">
      <span><strong>${esc(recipe.name)}</strong> <em>${esc(STAGES[recipe.stage].label)}</em>${recipe.effect}</span>
    </label>`;
  });
  const id = await foundry.applications.api.DialogV2.prompt({
    window: { title: L("MBF.ArmorPart.InstallTitle"), icon: "fa-solid fa-shield-halved" },
    classes: ["mbf-ui", "mb-gm"],
    position: { width: 520 },
    content: `<div class="mb-gm-main"><div class="mbf-augment-choices">${rows.join("")}</div></div>`,
    ok: { label: L("MBF.ArmorPart.Install"), icon: "fa-solid fa-wrench", callback: (event, button) => button.form.elements.part.value },
    rejectClose: false
  });
  if (!id) return;
  await run(() => installArmorPart(armor, ownerOf(armor)?.items.get(id)));
}

async function onRemove() {
  const armor = this.document;
  const key = installedPart(armor);
  if (!key) return;
  const yes = await ask({
    title: L("MBF.ArmorPart.RemoveTitle"), icon: "fa-shield-halved", img: productIcon(key),
    question: F("MBF.ArmorPart.RemoveHint", { part: esc(armorPart(key).name), armor: esc(armor.name) }), note: L("MBF.Dialog.BackToInventory"),
    yes: L("MBF.Dialog.TakeOut"), yesIcon: "fa-screwdriver"
  });
  if (yes) await run(() => removeArmorPart(armor));
}
