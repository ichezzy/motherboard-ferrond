/**
 * Foundry 14 refuses to render an application part whose template has more than one root
 * element ("Template part … must render a single HTML element"). Version 0.1.0 broke on exactly
 * that, so every template is rendered here with sample data and its root elements are counted.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Handlebars from "handlebars";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const TEMPLATES = path.join(ROOT, "templates");

// Stand-ins for Foundry's helpers.
const H = Handlebars.create();
H.registerHelper("localize", key => key);
H.registerHelper("checked", value => (value ? "checked" : ""));
H.registerHelper("selectOptions", (options, o) => new H.SafeString(Object.entries(options)
  .map(([k, v]) => `<option value="${k}"${k === o.hash.selected ? " selected" : ""}>${v}</option>`).join("")));

const SAMPLE = {
  difficulties: { easy: "Easy", standard: "Standard" }, difficulty: "standard",
  remnantOptions: { none: "None", some: "Some" }, remnants: "some", dc: 15, maxDice: 20, dcHint: "hint",
  actors: [{ uuid: "Actor.x", name: "Mara", img: "a.webp", checked: true, dice: { shard: 2, metal: 1, component: 0 } }],
  kinds: [{ short: "Shards", die: 6 }], max: 20,
  columns: [{ label: "Easy", dc: 10 }],
  rows: [{ label: "None", cells: [{ dice: [{ name: "none.easy.shard", value: 1, kind: "shard", title: "Shards" }] }] }],
  // Scrap Shack
  name: "Rooks Stand", open: true, status: "Open", groups: [{ label: "Shards", pieces: [{ key: "gear", name: "Gear", img: "g.webp", priceText: "1 Bit", stock: 3 }] }],
  shopName: "Rooks Stand", actor: { name: "Mara" }, multipleActors: true, actors: [{ uuid: "Actor.x", name: "Mara", selected: true }],
  wallet: [{ icon: "mbf-currency", label: "Bits", value: 4 }], isBuy: true, isSell: false,
  buyGroups: [{ label: "Shards", pieces: [{ key: "gear", name: "Gear", img: "g.webp", priceText: "1 Bit", stock: 0, qty: "" }] }],
  sellRows: [{ id: "i1", name: "Coil", img: "c.webp", have: 2, priceText: "2 Bits", qty: 1 }],
  // Ikonis tab
  tabs: { ikonis: { cssClass: "active" }, mbfArmorPart: { cssClass: "active" } },
  armorPart: {
    canEdit: true, canInstall: false, noPartsHint: false,
    installed: { key: "prallblech", name: "Prallblech", img: "p.webp", stage: "Uncommon", effect: "<p>x</p>" }
  },
  workshop: "Scraphead",
  ikonis: {
    isIkonis: true, isGM: true, name: "Ikonis", canEdit: true, owner: "Mara", used: 1, max: 2,
    unmakeLabel: "No longer an Ikonis", makeLabel: "Make Ikonis", intro: "hint",
    augments: [{ key: "force", name: "Force", img: "f.webp", stage: "Uncommon", effect: "<p>+1 damage</p>" }],
    emptySlots: [0], canInstall: true, noAugmentsHint: false
  },
  // Workbench
  isGM: true, canEdit: true, rollReady: true, isProjects: true, blueprints: ["Zapfer"],
  projects: [{
    id: "p1", name: "Magnetzug", img: "m.webp", type: "Augment", stage: "Uncommon", dc: 12, left: 1, start: 2,
    boxes: [{ filled: true }, { filled: false }], parts: [{ name: "Coil", img: "c.webp", count: 6 }]
  }],
  consumables: [{
    key: "flickblech", name: "Flickblech", img: "f.webp", effect: "<p>x</p>", affordable: 2, max: 2, canBuild: true,
    parts: [{ key: "aluminum", name: "Aluminum", img: "a.webp", need: 3, have: 6, ok: true }]
  }]
};

const RECIPE_ROW = {
  key: "zapfer", name: "Zapfer", img: "z.webp", stage: "Rare", effect: "<p>x</p>", blueprint: true, hasBlueprint: false,
  ok: false, problem: "needs blueprint", parts: [{ key: "crystal", name: "Crystal", img: "c.webp", need: 18, have: 2, ok: false }]
};

test("the workbench renders one root element in every view", () => {
  const template = H.compile(fs.readFileSync(path.join(TEMPLATES, "workbench.hbs"), "utf8"));
  const pieces = [{
    id: "i1", name: "Zapfer", img: "z.webp", qty: 2, multi: true, type: "Augment", stage: "Rare",
    parts: [{ name: "Crystal", img: "c.webp", count: 18 }], studyable: true, studyDC: 20, canStudy: false
  }];
  for (const view of ["isProjects", "isNew", "isConsumables", "isDisassemble"]) {
    const data = { ...SAMPLE, isProjects: false, [view]: true, pieces, studyReady: true, groups: [{ label: "Augments", recipes: [RECIPE_ROW] }] };
    assert.equal(rootCount(template(data)), 1, view);
  }
  assert.equal(rootCount(template({ ...SAMPLE, projects: [], blueprints: [] })), 1, "empty");
});

test("the shop window renders one root element on every tab", () => {
  const template = H.compile(fs.readFileSync(path.join(TEMPLATES, "shop-window.hbs"), "utf8"));
  const commissionGroups = [{
    label: "Devices",
    recipes: [{
      key: "seilwinde", name: "Seilwinde", img: "s.webp", stage: "Common", effect: "<p>x</p>", consumable: true, pieces: 2,
      parts: [{ name: "Gear", img: "g.webp", need: 4, buy: 1, mine: 3 }], wageText: "1 Chunk", totalText: "1 Chunk · 1 Bit",
      approval: "needs GM", problem: "", ok: true
    }]
  }];
  for (const tab of ["isBuy", "isSell", "isCommission"]) {
    const data = { ...SAMPLE, isBuy: false, isSell: false, isCommission: false, [tab]: true, commissionGroups };
    assert.equal(rootCount(template(data)), 1, tab);
  }
});

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

/** Number of top-level elements in an HTML string (checks that every tag is closed). */
export function rootCount(html) {
  const re = /<\/?([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*?(\/?)>/g;
  let depth = 0;
  let roots = 0;
  let m;
  while ((m = re.exec(html))) {
    const [tag, name, selfClose] = m;
    if (tag.startsWith("</")) {
      depth -= 1;
      assert.ok(depth >= 0, `stray closing tag </${name}>`);
      continue;
    }
    if (depth === 0) roots += 1;
    if (!VOID.has(name.toLowerCase()) && !selfClose) depth += 1;
  }
  assert.equal(depth, 0, "unclosed tags");
  return roots;
}

test("the root counter catches two roots", () => {
  assert.equal(rootCount("<div><p>a</p><input></div><footer><button>b</button></footer>"), 2);
  assert.equal(rootCount("<div><img src=x><br></div>"), 1);
});

for (const file of fs.readdirSync(TEMPLATES).filter(f => f.endsWith(".hbs"))) {
  test(`template ${file} renders exactly one root element`, () => {
    const html = H.compile(fs.readFileSync(path.join(TEMPLATES, file), "utf8"))(SAMPLE);
    assert.equal(rootCount(html), 1);
  });
}
