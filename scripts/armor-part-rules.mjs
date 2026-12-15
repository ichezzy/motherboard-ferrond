/**
 * Armor parts as plain data (no Foundry globals; tests import this).
 *
 * An armor part is built into a suit of armor – one per armor (vault: "ein Teil an der Panzerung,
 * eines je Rüstung"). Installed, it is a Daggerheart armor feature registered by the module, so the
 * system adds its action to the armor. Its "once per long rest" becomes the action's uses,
 * which Daggerheart's rest refreshes.
 */
import { RECIPES } from "./recipes-data.mjs";
import { productIcon } from "./crafting-rules.mjs";
import { customRecipe, customRecipes } from "./custom-store.mjs";

export const ARMOR_PARTS = RECIPES.filter(r => r.type === "armorPart");
/** …and the custom armor parts the GM worked out. */
export const allArmorParts = () => [...ARMOR_PARTS, ...customRecipes().filter(r => r.type === "armorPart")];
export const armorPart = key => ARMOR_PARTS.find(r => r.key === key) ?? (customRecipe(key)?.type === "armorPart" ? customRecipe(key) : null);

export const PART_PREFIX = "ferrond-part-";
export const partFeatureId = key => `${PART_PREFIX}${key}`;
export const keyOfPartFeature = id => (String(id).startsWith(PART_PREFIX) ? String(id).slice(PART_PREFIX.length) : null);

/** How often an armor part works, and what it costs (from its rule text). */
export const ARMOR_PART_RULES = {
  prallblech: { recovery: "longRest", stress: 1 }, // mark a Stress instead of an Armor Slot
  hitzefutter: { recovery: "longRest" } // reduce tech damage by one threshold
};

/** The armor feature config Daggerheart reads (CONFIG.DH.ITEM.armorFeatures[partFeatureId(key)]). */
export function armorFeatureFor(recipe, labelSuffix = "Armor Part") {
  const rule = ARMOR_PART_RULES[recipe.key] ?? {};
  const feature = { label: `${recipe.name} (${labelSuffix})`, description: recipe.effect, effects: [], actions: [] };
  if (rule.recovery) {
    feature.actions.push({
      type: "effect",
      chatDisplay: true,
      name: recipe.name,
      description: recipe.effect,
      img: productIcon(recipe.key),
      uses: { value: 0, max: "1", recovery: rule.recovery, consumeOnSuccess: false },
      cost: rule.stress ? [{ key: "stress", value: rule.stress }] : []
    });
  }
  return feature;
}
