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
import { cleanRustling } from "../scripts/rustling-rules.mjs";
import { screenBands, screenCells } from "../scripts/rustling-screen.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const TEMPLATES = path.join(ROOT, "templates");

// Stand-ins for Foundry's helpers.
const H = Handlebars.create();
H.registerHelper("localize", key => key);
H.registerHelper("checked", value => (value ? "checked" : ""));
H.registerHelper("selectOptions", (options, o) => new H.SafeString(Object.entries(options)
  .map(([k, v]) => `<option value="${k}"${k === o.hash.selected ? " selected" : ""}>${v}</option>`).join("")));

const SELL = {
  any: true, total: "2 Bits", count: 1, groups: [
    { kind: "shard", label: "Shards", rows: [{ id: "i1", name: "Coil", img: "c.webp", have: 3, coin: "mbf-currency", price: "2 Bits", qty: 1, canDec: true, canInc: true }] },
    { kind: "metal", label: "Metals", rows: [] }
  ]
};
H.registerPartial("modules/motherboard-ferrond/templates/sell-list.hbs", fs.readFileSync(path.join(TEMPLATES, "sell-list.hbs"), "utf8"));
H.registerPartial("modules/motherboard-ferrond/templates/shop-shelves.hbs", fs.readFileSync(path.join(TEMPLATES, "shop-shelves.hbs"), "utf8"));

const SAMPLE = {
  sell: SELL,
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
  // Workbench (shared defaults; the tests below switch the areas)
  isGM: true, canEdit: true, rollReady: true, studyReady: false, actorName: "Mara", tier: 1,
  nav: [{ id: "overview", icon: "fa-solid fa-table-cells-large", label: "Overview", active: true, badge: 1, hasBadge: true }],
  isOverview: true,
  projects: [
    { id: "p1", nr: "014", name: "Haftsohlen", img: "h.webp", type: "Device", stage: "Uncommon", dc: 12,
      boxes: [{ filled: true }, { filled: false }], progressText: "1 of 2", parts: "6 Coil", hasLast: true, last: "Success with Hope · −2",
      lastCls: "is-ready", done: false, canRoll: true },
    { id: "p2", nr: "015", name: "Seilwinde", img: "s.webp", type: "Device", stage: "Common", dc: 10,
      boxes: [{ filled: true }], progressText: "Finished", parts: "4 Gear", hasLast: false, done: true, canRoll: false }
  ],
  readyList: [{ key: "seilwinde", name: "Seilwinde", stage: "Common", img: "s.webp" }],
  blueprints: [{ name: "Zapfer", stage: "Rare" }],
  pouch: [{ img: "g.webp", name: "Gear", count: 5 }],
  filters: [{ id: "all", label: "All", count: 3, active: true }],
  buildList: [{ key: "magnetzug", name: "Magnetzug", img: "m.webp", type: "Augment", stage: "Uncommon", chip: "1 part missing", chipCls: "is-warn", active: true }],
  hasSel: true,
  sel: { key: "magnetzug", name: "Magnetzug", img: "m.webp", type: "Augment", stage: "Uncommon", dc: 12, effect: "<p>x</p>",
    rows: [{ img: "r.webp", name: "Relay", need: 2, missing: true, haveText: "have 1 · 1 missing" }], ready: false, reason: "Buy it." },
  consumables: [{ key: "flickblech", name: "Flickblech", img: "f.webp", effect: "<p>x</p>", count: 2, canDec: true, canInc: false, canBuild: true, note: "ok",
    rows: [{ img: "a.webp", name: "Aluminum", need: 3, missing: false, haveText: "have 6" }] }],
  hasIkonis: true,
  invAugments: [{ id: "i1", name: "Guard", img: "g.webp", qty: 2, multi: true, stage: "Uncommon", effect: "<p>x</p>",
    targets: [{ weaponId: "w1", label: "Install" }], hasTargets: true }],
  hasArmor: true,
  armors: [{ id: "a1", name: "Leather Armor", img: "l.webp", tags: "3", equipped: true, part: { name: "Prallblech", img: "p.webp", effect: "<p>x</p>" } },
    { id: "a2", name: "Gambeson", img: "g.webp", tags: "2", equipped: false, part: null }],
  invParts: [{ id: "i2", name: "Hitzefutter", img: "h.webp", effect: "<p>x</p>", targets: [{ armorId: "a2", label: "Build in" }], hasTargets: true }],
  pieces: [
    { id: "i3", name: "Kick", img: "k.webp", type: "Augment", stage: "Rare", qty: 1, multi: false, known: false, parts: "", studyable: true, studyDC: 20, canStudy: false },
    { id: "i4", name: "Seilwinde", img: "s.webp", type: "Device", stage: "Common", qty: 2, multi: true, known: true, parts: "4 Gear", studyable: false }
  ],
  // Scrap Shack (shares actor, wallet, etc. with the samples above)
  shopName: "Rooks Stand", day: 3, kind: "Scraphead",
  tabsShop: null
};

const WORKBENCH_AREAS = ["isOverview", "isBuild", "isConsumables", "isDesign", "isIkonis", "isArmor", "isTakeApart"];
const DESIGNS = [
  { key: "custom-a", name: "Charger", idea: "Charges itself.", img: "w.webp", waiting: true, sub: "", effect: "", rows: [], dc: null, canDesign: false, note: "" },
  { key: "custom-b", name: "Spark", idea: "", img: "s.webp", waiting: false, sub: "Augment · Rare", effect: "<p>x</p>",
    rows: [{ img: "c.webp", name: "Coil", need: 2, missing: true, haveText: "have 1" }], dc: 15, canDesign: true, note: "" }
];
const IKONIS_WEAPONS = [{
  id: "w1", name: "Mara's Ikonis", img: "w.webp", tags: "Finesse · Far", slotText: "1 / 2 slots · Tier 1",
  slots: [{ filled: true, key: "force", name: "Force", img: "f.webp", effect: "<p>+1</p>" }, { filled: false }]
}];

test("the workbench renders one root element in every area", () => {
  const template = H.compile(fs.readFileSync(path.join(TEMPLATES, "workbench.hbs"), "utf8"));
  for (const area of WORKBENCH_AREAS) {
    const data = { ...SAMPLE, ikonis: IKONIS_WEAPONS, designs: DESIGNS, isOverview: false, [area]: true };
    assert.equal(rootCount(template(data)), 1, area);
  }
  // the bench: a work order, with and without a roll ready; others wait or are finished
  const order = { id: "p1", nr: "003", name: "Zapfer", img: "z.webp", type: "Augment", stage: "Rare", dc: 15, boxes: [{ filled: true }, { filled: false }], progressText: "1 of 2 ticked", parts: "2 Coil", canRoll: true };
  const benchData = { ...SAMPLE, isOverview: true, canEdit: true, hasSide: true, bench: { ...order, last: "Success with Hope · −2", lastCls: "is-ready" },
    waiting: [{ ...order, id: "p2" }, { ...order, id: "p3" }],
    finished: [{ ...order, id: "p4", key: "guard", view: "ikonis", note: "In your inventory" }, { ...order, id: "p5", key: "seilwinde", view: null, note: "" }],
    studyNext: [{ view: "takeApart", icon: "fa-scroll", label: "Study a piece" }] };
  const bench = template(benchData);
  assert.equal(rootCount(bench), 1);
  assert.equal((bench.match(/data-action="mbfRoll"/g) ?? []).length, 1);
  assert.equal((bench.match(/data-action="mbfToInstall"/g) ?? []).length, 1);
  assert.equal(rootCount(template({ ...benchData, canEdit: false, isGM: true, rollReady: false })), 1);
  assert.equal(rootCount(template({ ...benchData, bench: null, waiting: [], finished: [], hasSide: false, studyNext: [] })), 1);

  const empty = { ...SAMPLE, ikonis: [], projects: [], readyList: [], pouch: [], buildList: [], hasSel: false, consumables: [], invAugments: [], armors: [], invParts: [], pieces: [] };
  for (const area of WORKBENCH_AREAS) {
    assert.equal(rootCount(template({ ...empty, isOverview: false, [area]: true, canEdit: false, isGM: false })), 1, `empty ${area}`);
  }
});

test("the crafting overview renders one root element in both areas", () => {
  const template = H.compile(fs.readFileSync(path.join(TEMPLATES, "crafting-overview.hbs"), "utf8"));
  const overview = {
    sub: "2 characters · GM view", hasCharacters: true,
    nav: [{ id: "projects", icon: "fa-solid fa-hammer", label: "Projects", active: true, badge: 1, hasBadge: true }],
    characters: [
      { id: "a1", name: "Mara", tier: 2, rollReady: true, studyReady: false, hasProjects: true, projects: [
        { id: "p1", actorId: "a1", nr: "014", name: "Haftsohlen", img: "h.webp", sub: "Device · Uncommon", dc: 12, done: false,
          boxes: [{ filled: true }, { filled: false }], progressText: "1 of 2 ticked", hasLast: true, last: "Success with Hope · −2", lastCls: "is-ready", dcLabel: "Difficulty of Haftsohlen" },
        { id: "p2", actorId: "a1", nr: "015", name: "Seilwinde", img: "s.webp", sub: "Device · Common", dc: 10, done: true, boxes: [], progressText: "", hasLast: false }
      ] },
      { id: "a2", name: "Vanya", tier: 1, rollReady: false, studyReady: true, hasProjects: false, projects: [] }
    ],
    columns: [{ id: "a1", name: "Mara" }, { id: "a2", name: "Vanya" }],
    rows: [{ key: "zapfer", name: "Zapfer", img: "z.webp", sub: "Augment · Rare · Tier 2",
      cells: [{ key: "zapfer", actorId: "a1", has: true, label: "Mara: Zapfer" }, { key: "zapfer", actorId: "a2", has: false, label: "Vanya: Zapfer" }] }]
  };
  overview.requests = [{ id: "r1", name: "Charger", idea: "Charges itself.", actor: "Mara" }, { id: "r2", name: "Hook", idea: "", actor: "Vanya" }];
  overview.hasRequests = true;
  overview.recipes = [{ id: "c1", name: "Spark", img: "s.webp", sub: "Augment · Rare · Tier 2", parts: "2 Coil", designer: "Mara", known: "Mara" }];
  overview.hasRecipes = true;
  for (const area of ["isProjects", "isRequests", "isBlueprints", "isRecipes"]) {
    assert.equal(rootCount(template({ ...overview, [area]: true })), 1, area);
    const empty = { ...overview, hasCharacters: false, characters: [], columns: [], rows: [], requests: [], hasRequests: false, recipes: [], hasRecipes: false };
    assert.equal(rootCount(template({ ...empty, [area]: true })), 1, `empty ${area}`);
  }
});

test("the recipe editor renders one root element for a request and a new recipe", () => {
  const template = H.compile(fs.readFileSync(path.join(TEMPLATES, "recipe-editor.hbs"), "utf8"));
  const editor = {
    heading: "Work it out", sub: "Design for Mara", idea: "Charges itself.", name: "Charger", img: "w.webp", effect: "**Mark a Stress**",
    isConsumable: false, facts: "Difficulty 12",
    types: [{ key: "device", label: "Device", selected: true }], stages: [{ key: "uncommon", label: "Uncommon · Tier 1", selected: true }],
    groups: [{ label: "Shards", pieces: [{ key: "coil", name: "Coil", img: "c.webp", priceText: "2 Bits", count: 2 }] }]
  };
  assert.equal(rootCount(template(editor)), 1);
  assert.equal(rootCount(template({ ...editor, idea: "", isConsumable: true })), 1);
});

test("the Rustling window renders one root element at every stage, for players and the GM", () => {
  const template = H.compile(fs.readFileSync(path.join(TEMPLATES, "rustling.hbs"), "utf8"));
  const s = cleanRustling({ active: true, stage: 1, points: 2 });
  const sheet = {
    actorName: "Mara", isGM: false, canEdit: true, shadow: false, stageLabel: "Stage 1", screenLabel: "Stage 1 · 2/5",
    distance: "3 Corruption Points from Stage 2", portrait: "mara.webp", level: 20,
    stages: [3, 2, 1].map(n => ({ n, label: `Stage ${n}`, current: n === 1, past: false, canSet: false })),
    cells: screenCells(s).map(c => ({ ...c, canClick: c.next, tooltip: "Mark" })), bands: screenBands(s),
    isLast: false, main: { action: "mbfOverdrive", icon: "fa-bolt", label: "Overdrive", note: "x" }, overdriveUsed: false,
    infoHead: "1 boost on a success", keys: ["power", "rules"].map(key => ({ key, name: key, on: key === "power" })),
    lines: [{ head: "x", text: "<strong>x</strong>" }],
    stamps: [{ by: "Cell", date: "15.12.2026", empty: false }, { empty: true }, { empty: true }], older: null, canMaintain: true
  };
  assert.equal(rootCount(template(sheet)), 1);
  assert.match(template(sheet), /data-action="mbfBox" data-n="3"/);
  assert.equal((template(sheet).match(/is-key/g) ?? []).length, 1);
  assert.equal(rootCount(template({ ...sheet, isGM: true, shadow: true, stages: sheet.stages.map(st => ({ ...st, canSet: st.n !== 1 })) })), 1);
  // nothing to press: the key's place shows how things stand
  const armed = template({ ...sheet, main: { action: null, on: true, canCancel: true, icon: "fa-bolt", label: "Cyware Roll next", note: "x" }, overdriveUsed: true });
  assert.equal(rootCount(armed), 1);
  assert.doesNotMatch(armed, /is-key/);
  assert.match(armed, /data-action="mbfCancel"/);
  // another step comes first
  assert.equal(rootCount(template({ ...sheet, main: { action: "mbfFearDie", icon: "fa-dice-d12", label: "Roll Fear Die", note: "x" }, alsoOverdrive: true })), 1);
  assert.equal(rootCount(template({ ...sheet, canEdit: false, alsoArmed: true, older: { count: 2, text: "Cell" } })), 1);
  const last = template({ ...sheet, isLast: true, main: null, keys: [], bands: screenBands(cleanRustling({ stage: 3 })) });
  assert.equal(rootCount(last), 1);
  assert.doesNotMatch(last, /is-key|mbfOverdrive/);
});

test("the Rustling overview renders one root element with and without characters", () => {
  const template = H.compile(fs.readFileSync(path.join(TEMPLATES, "rustling-overview.hbs"), "utf8"));
  const rows = [{ id: "a", name: "Mara", active: true }, { id: "c", name: "Ilse", active: true }, { id: "b", name: "Vanya", active: false }];
  const s = cleanRustling({ active: true, stage: 2, points: 1 });
  const screen = {
    portrait: "mara.webp", bands: screenBands(s), level: 60, stageLabel: "Stage 2", boxes: [{ filled: true }, { filled: false }], pointsText: "1/5",
    state: { icon: "fa-bolt", cls: "is-on", label: "Overdrive ready" }, restLabel: "Make due", restOffLabel: "Take back"
  };
  const rustlings = [
    { ...screen, id: "a", name: "Mara", shadow: true, last: "Cell · 15.12.2026", canMaintain: true },
    { ...screen, id: "c", name: "Ilse", restDue: true, due: true, state: { icon: "fa-dice-d12", cls: "is-due", label: "Fear Die due" } },
    { ...screen, id: "d", name: "Oren", canMakeDue: true },
    { ...screen, id: "e", name: "Nika", isLast: true, due: true, bands: screenBands(cleanRustling({ stage: 3 })) }
  ];
  const wall = template({ sub: "4 Rustlings", rows, rustlings, hasRows: true, hasRustlings: true });
  assert.equal(rootCount(wall), 1);
  assert.equal((wall.match(/data-due="false"/g) ?? []).length, 1);
  assert.equal((wall.match(/data-due="true"/g) ?? []).length, 1);
  assert.equal(rootCount(template({ sub: "0", rows, rustlings: [], hasRows: true })), 1);
  assert.equal(rootCount(template({ sub: "0", rows: [], rustlings: [], hasRows: false })), 1);
});

test("the calendar: the sheet offers what fits the chosen day, and only to the GM", () => {
  const render = H.compile(fs.readFileSync(path.join(TEMPLATES, "calendar.hbs"), "utf8"));
  const chosen = { day: 3, week: "Week 27", month: "Month 4", year: 489, cls: "is-today", note: "", icon: "", when: "today", isToday: true, events: [] };
  const base = { today: "3/27/489", nav: [{ month: 4, label: "Month 4", range: "25–32", active: true, current: true }], columns: [{ day: 1 }], rows: [{ week: 27, days: [{ day: 1, week: 27, events: [] }] }], chosen, upcoming: [], expenses: [] };
  const actions = ctx => {
    const html = render(ctx);
    assert.equal(rootCount(html), 1);
    return new Set([...html.matchAll(/data-action="(\w+)"/g)].map(m => m[1]));
  };
  const gm = actions({ ...base, isGM: true });
  for (const a of ["mbfAdvance", "mbfAddEvent", "mbfControls", "mbfExpenses"]) assert.ok(gm.has(a), a);
  assert.ok(!gm.has("mbfMakeToday") && !gm.has("mbfToday"));

  const other = { ...chosen, isToday: false, cls: "is-mendurance", note: "grid down", events: [{ id: "e1", title: "Pit fight", repeat: "week", repeatText: "Every week" }] };
  const away = actions({ ...base, isGM: true, chosen: other });
  for (const a of ["mbfMakeToday", "mbfAddEvent", "mbfToday", "mbfEditEvent", "mbfDeleteEvent"]) assert.ok(away.has(a), a);
  assert.ok(!away.has("mbfAdvance"), "time only moves on from today's sheet");

  const controls = actions({ ...base, isGM: true, controlsView: true });
  for (const a of ["mbfSetDate", "mbfYearLength", "mbfAnnounce"]) assert.ok(controls.has(a), a);

  assert.deepEqual([...actions({ ...base, chosen: other })].sort(), ["mbfMonth", "mbfSelect", "mbfToday", "mbfYear"]);
  assert.deepEqual([...actions(base)].sort(), ["mbfMonth", "mbfSelect", "mbfYear"]);
});

test("the expenses statement: debt and charges stand below their character, the slip collects", () => {
  const render = H.compile(fs.readFileSync(path.join(TEMPLATES, "expenses.hbs"), "utf8"));
  const inputs = [{ d: "bags", value: 1, label: "Chunks" }];
  const row = { id: "a1", name: "Mara", hasText: "Has 1 Byte", choices: [{ value: "low", label: "Low", selected: true }], dueText: "1 Chunk", customInputs: inputs, charges: [] };
  const base = { hasRows: true, anyDue: true, total: "1 Chunk", rows: [row], prices: [{ tier: "low", label: "Low", where: "A bunk", inputs }], currencies: ["Chunks"] };
  const count = (html, action) => html.split(`data-action="${action}"`).length - 1;

  const plain = render(base);
  assert.equal(rootCount(plain), 1);
  assert.equal(count(plain, "mbfCollect"), 1);
  assert.equal(count(plain, "mbfAddCharge"), 1);
  assert.equal(count(plain, "mbfClearDebt") + count(plain, "mbfEditCharge") + count(plain, "mbfRemoveCharge"), 0);
  assert.ok(!plain.includes("data-mbf-custom"));

  const full = render({ ...base, rows: [{ ...row, debt: 3, debtText: "3 Bits", isCustom: true, shortText: "1 Bit short", charges: [{ id: "c1", reason: "Rate", sumText: "4 Bits", leftText: "" }] }] });
  for (const a of ["mbfClearDebt", "mbfEditCharge", "mbfRemoveCharge"]) assert.equal(count(full, a), 1, a);
  assert.ok(full.includes('data-actor="a1" data-id="c1"') && full.includes('data-mbf-custom="a1"'));

  assert.match(render({ ...base, anyDue: false }), /mbfCollect"[^>]*disabled/);
  assert.equal(rootCount(render({ ...base, hasRows: false, rows: [] })), 1);
});

test("the GM's shop front: closed offers Open shop, open offers New day and Close shop", () => {
  const render = H.compile(fs.readFileSync(path.join(TEMPLATES, "shop-manager.hbs"), "utf8"));
  const base = { name: "Rook's", workshops: [{ key: "both", label: "Both", selected: true }], status: "Closed", groups: [{ label: "Shards", die: "daily stock 1d10", rows: [{ key: "gear", name: "Gear", img: "g.webp", coin: "x", price: "1 Bit", edit: true, stock: 0, out: true, max: 99 }] }] };
  const has = (html, ...actions) => actions.map(a => html.includes(`data-action="${a}"`));

  const closed = render({ ...base, open: false });
  assert.equal(rootCount(closed), 1);
  assert.deepEqual(has(closed, "mbfOpenShop", "mbfReroll", "mbfNewDay", "mbfCloseShop", "mbfBrowse"), [true, true, false, false, false]);
  assert.ok(closed.includes('data-mbf-stock="gear"') && !closed.includes("mbfQty"), "the GM types the stock, also of a sold-out piece");

  const open = render({ ...base, open: true });
  assert.deepEqual(has(open, "mbfOpenShop", "mbfReroll", "mbfNewDay", "mbfCloseShop", "mbfBrowse"), [false, false, true, true, true]);
});

test("the shop window renders one root element on every tab", () => {
  const template = H.compile(fs.readFileSync(path.join(TEMPLATES, "shop-window.hbs"), "utf8"));
  const shop = {
    ...SAMPLE,
    tabs: [{ id: "buy", icon: "fa-solid fa-cart-shopping", label: "Buy", active: true }],
    buyGroups: [{ label: "Shards", rows: [
      { key: "gear", name: "Gear", img: "g.webp", coin: "mbf-currency", price: "1 Bit", stock: 7, stockText: "7 in stock", out: false, qty: 1, canDec: true, canInc: true },
      { key: "coil", name: "Coil", img: "c.webp", coin: "mbf-currency", price: "2 Bits", stock: 0, stockText: "sold out", out: true, qty: 0 }
    ] }],
    receipt: { title: "Buy", empty: "Pick pieces.", lines: [{ qty: 1, name: "Gear", sum: "1 Bit" }], totalLabel: "Total", total: "1 Bit", after: "2 Bits", note: "", button: "Buy 1 piece", icon: "fa-cart-shopping", action: "mbfBuy", off: false },
    jobs: [{ key: "seilwinde", name: "Seilwinde", img: "s.webp", type: "Device", stage: "Common", total: "3 Chunks", chip: "Can order", chipCls: "is-ready", active: true, favour: true }],
    hasJob: true,
    job: { key: "flickblech", name: "Flickblech", img: "f.webp", type: "Consumable", stage: "Consumable", duration: "minutes", consumable: true, pieces: 2,
      canDec: true, canInc: true, rows: [{ img: "a.webp", name: "Aluminum", need: 6, buying: true, text: "buy 2" }],
      partsCost: "2 Bytes", wage: "6 Bytes", wageNote: "3 Bytes × 1", total: "8 Bytes", ok: true, note: "ok" },
    otherWork: "Patcher work is not done here."
  };
  for (const tab of ["isBuy", "isSell", "isCommission"]) {
    const data = { ...shop, isBuy: false, isSell: false, isCommission: false, [tab]: true };
    assert.equal(rootCount(template(data)), 1, tab);
  }

  // One slip with one button per tab; sold out has no − and +.
  const count = (html, action) => html.split(`data-action="${action}"`).length - 1;
  const buy = template({ ...shop, isBuy: true, isSell: false, isCommission: false });
  assert.equal(count(buy, "mbfBuy"), 1);
  assert.equal(count(buy, "mbfQty"), 2);
  assert.ok(buy.includes("sold out") && buy.includes("1 × Gear") && !buy.includes("mbfCommission"));
  assert.match(template({ ...shop, isBuy: true, isSell: false, isCommission: false, receipt: { ...shop.receipt, off: true } }), /mbfBuy"[^>]*disabled/);
  const order = template({ ...shop, isBuy: false, isSell: false, isCommission: true, receipt: undefined });
  assert.equal(count(order, "mbfCommission"), 1);
  assert.ok(!order.includes("mbf-receipt"));
  assert.equal(rootCount(template({ ...shop, isBuy: false, isSell: true, sell: { any: false, total: "–" } })), 1, "nothing to sell");
  assert.equal(rootCount(template({ ...shop, actor: null })), 1, "no character");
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
