import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanEntry, cleanStore, cleanParts, cleanStage, entryProblem, toRecipe, effectHtml, workshopForParts, draftFacts,
  setCustomSource, customRecipes, customRequests, customRecipe, customKey, isCustomKey, idOfKey, designDC, CUSTOM_ICON
} from "../scripts/custom-store.mjs";
import { recipe, allRecipes, needsBlueprint, knowsRecipe, blueprintRecipes, productIcon, canStudy, studyDC } from "../scripts/crafting-rules.mjs";
import { augment, allAugments, augmentIcon } from "../scripts/ikonis-rules.mjs";
import { armorPart, allArmorParts } from "../scripts/armor-part-rules.mjs";
import { RECIPES } from "../scripts/recipes-data.mjs";

const approved = (id, extra = {}) => ({
  status: "approved", name: "Charger", idea: "Charges itself when switched on.", actorId: "actor1", userId: "user1", created: 2,
  type: "device", stage: "uncommon", parts: { coil: 2, battery: 1 }, effect: "**Mark a Stress** to recharge a device.\n\nOnce per scene.", ...extra
});

test("parts: only the 18 scrap pieces, whole numbers 1 to 20", () => {
  assert.deepEqual(cleanParts({ coil: "3", gear: 0, battery: 99, unobtanium: 4, wire: -2, lens: 1.7 }), { coil: 3, lens: 1, battery: 20 });
});

test("a consumable has the consumable stage; nothing else does", () => {
  assert.equal(cleanStage("consumable", "rare"), "consumable");
  assert.equal(cleanStage("device", "consumable"), "");
  assert.equal(cleanStage("augment", "rare"), "rare");
  assert.equal(cleanStage("augment", "mythic"), "");
});

test("an entry is cleaned, broken ones are dropped", () => {
  assert.equal(cleanEntry("x", { status: "maybe", name: "A" }), null);
  assert.equal(cleanEntry("", { status: "approved" }), null);
  const e = cleanEntry("ab-1", { status: "requested", name: "  Long   name ", idea: "x".repeat(900), img: "<script>" });
  assert.equal(e.id, "ab1");
  assert.equal(e.name, "Long name");
  assert.equal(e.idea.length, 600);
  assert.equal(e.img, "");
  assert.deepEqual(Object.keys(cleanStore({ a: approved("a"), b: { status: "nope" }, c: null })), ["a"]);
  // The default picture is not stored, so a later default applies (the blueprint).
  assert.equal(cleanEntry("a", approved("a", { img: CUSTOM_ICON })).img, "");
  assert.equal(cleanEntry("a", approved("a", { img: "modules/motherboard-ferrond/assets/icons/tools/wrench.webp" })).img, "");
  assert.equal(cleanEntry("a", approved("a", { img: "worlds/x/charger.webp" })).img, "worlds/x/charger.webp");
  assert.ok(CUSTOM_ICON.endsWith("/crafting/bauplan.webp"));
});

test("what still stops the GM from approving", () => {
  assert.equal(entryProblem(cleanEntry("a", { status: "requested", name: "" })), "MBF.Custom.Problem.name");
  assert.equal(entryProblem(cleanEntry("a", { status: "requested", name: "X" })), "MBF.Custom.Problem.type");
  assert.equal(entryProblem(cleanEntry("a", { status: "requested", name: "X", type: "device" })), "MBF.Custom.Problem.stage");
  assert.equal(entryProblem(cleanEntry("a", { status: "requested", name: "X", type: "consumable" })), "MBF.Custom.Problem.parts");
  assert.equal(entryProblem(cleanEntry("a", approved("a"))), null);
});

test("rules text: escaped, **bold** costs, paragraphs", () => {
  assert.equal(effectHtml("**Mark a Stress** <b>x</b>\nnext\n\nTwo"), "<p><strong>Mark a Stress</strong> &lt;b&gt;x&lt;/b&gt;<br>next</p><p>Two</p>");
  assert.equal(effectHtml("  "), "");
});

test("Crystal or Silver makes it Patcher work", () => {
  assert.equal(workshopForParts({ coil: 1 }), "scraphead");
  assert.equal(workshopForParts({ coil: 1, silver: 2 }), "patcher");
  assert.equal(workshopForParts({ crystal: 1 }), "patcher");
});

test("an approved entry is a recipe like the vault's", () => {
  const r = toRecipe(cleanEntry("abc", approved("abc")));
  assert.equal(r.key, "custom-abc");
  assert.equal(r.tier, 1);
  assert.deepEqual(r.parts, [{ key: "coil", count: 2 }, { key: "battery", count: 1 }]);
  assert.deepEqual(r.roll, { trait: "finesse", dc: 12, countdown: 2 });
  assert.equal(r.workshop, "scraphead");
  assert.equal(r.img, CUSTOM_ICON);
  assert.equal(r.custom, true);
  assert.equal(r.designer, "actor1");
  assert.equal(designDC(r), 12);
  assert.equal(toRecipe(cleanEntry("abc", { ...approved("abc"), status: "requested" })), null);
  const rare = toRecipe(cleanEntry("r", approved("r", { stage: "rare", type: "augment" })));
  assert.equal(rare.tier, 2);
  assert.equal(designDC(rare), 15);
});

test("the editor's facts line", () => {
  assert.equal(draftFacts("", "rare", {}), null);
  assert.deepEqual(draftFacts("consumable", "", { silver: 1 }), { dc: 10, countdown: null, tier: 1, workshop: "patcher" });
  assert.deepEqual(draftFacts("armorPart", "veryRare", { coil: 1 }), { dc: 18, countdown: 4, tier: 3, workshop: "scraphead" });
});

test("custom keys", () => {
  assert.equal(customKey("abc"), "custom-abc");
  assert.equal(isCustomKey("custom-abc"), true);
  assert.equal(isCustomKey("zapfer"), false);
  assert.equal(idOfKey("custom-abc"), "abc");
  assert.equal(idOfKey("zapfer"), null);
});

test("custom recipes join every lookup – and always need their blueprint", () => {
  setCustomSource(() => ({
    dev: approved("dev"),
    aug: approved("aug", { name: "Spark", type: "augment", stage: "rare", img: "worlds/x/spark.webp" }),
    arm: approved("arm", { name: "Plate", type: "armorPart", stage: "common" }),
    ask: { status: "requested", name: "Later", actorId: "actor2", created: 1 }
  }));
  try {
    assert.equal(customRecipes().length, 3);
    assert.deepEqual(customRequests().map(e => e.name), ["Later"]);
    assert.equal(recipe("custom-dev").name, "Charger");
    assert.equal(recipe("custom-ask"), null);
    assert.equal(allRecipes().length, RECIPES.length + 3);
    assert.equal(needsBlueprint(recipe("custom-dev")), true);
    assert.equal(knowsRecipe(recipe("custom-dev"), new Set()), false);
    assert.equal(knowsRecipe(recipe("custom-dev"), new Set(["custom-dev"])), true);
    assert.ok(blueprintRecipes().some(r => r.key === "custom-arm"));
    assert.equal(productIcon("custom-aug"), "worlds/x/spark.webp");
    assert.equal(productIcon("custom-dev"), CUSTOM_ICON);
    assert.equal(augment("custom-aug").name, "Spark");
    assert.equal(augment("custom-dev"), null);
    assert.equal(augmentIcon("custom-aug"), "worlds/x/spark.webp");
    assert.ok(allAugments().some(a => a.key === "custom-aug"));
    assert.equal(armorPart("custom-arm").name, "Plate");
    assert.ok(allArmorParts().some(a => a.key === "custom-arm"));
    // Taken apart, a custom piece can be studied for its blueprint (Difficulty + 5).
    assert.equal(canStudy(recipe("custom-dev")), true);
    assert.equal(studyDC(recipe("custom-dev")), 17);
    // The vault's recipes are untouched.
    assert.equal(needsBlueprint(recipe("magnetzug")), false);
    assert.equal(customRecipe("zapfer"), null);
  } finally {
    setCustomSource(null);
  }
  assert.equal(recipe("custom-dev"), null);
});

test("a store that cannot be read yet is tried again", () => {
  let ready = false;
  setCustomSource(() => {
    if (!ready) throw new Error("too early");
    return { dev: approved("dev") };
  });
  try {
    assert.equal(customRecipes().length, 0);
    ready = true;
    assert.equal(customRecipes().length, 1);
  } finally {
    setCustomSource(null);
  }
});
