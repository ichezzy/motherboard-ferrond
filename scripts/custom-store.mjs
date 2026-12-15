/**
 * Custom crafting: recipes the GM works out with a player at the table (vault "Crafting (DH)",
 * "Custom Crafting"). Plain data and pure functions (no Foundry globals; tests import this).
 *
 * Kept in the world setting "customCrafting" as { <id>: entry }:
 *   entry = { id, status: "requested" | "approved", name, idea, actorId, userId, created,
 *             type, stage, parts: { coil: 2, … }, effect (plain text), img }
 * A player asks (status "requested", only name and idea). The GM sets type, rarity, parts and the
 * rules text and approves it. An approved entry is a recipe like the vault's, keyed "custom-<id>".
 * It always needs a blueprint; its rules text is only text – the GM applies it at the table.
 */
import { SCRAP_ITEMS, ICON_PATH } from "./data.mjs";
import { STAGES, PRODUCT_TYPES } from "./recipes.mjs";

export const CUSTOM_PREFIX = "custom-";
export const customKey = id => `${CUSTOM_PREFIX}${id}`;
export const isCustomKey = key => String(key ?? "").startsWith(CUSTOM_PREFIX);
export const idOfKey = key => (isCustomKey(key) ? String(key).slice(CUSTOM_PREFIX.length) : null);

/** Picture of a custom piece until the GM picks one: the blueprint (as in the compendium). */
export const CUSTOM_ICON = `${ICON_PATH}/crafting/bauplan.webp`;
/** The first default (wrench); stored entries that still carry it mean "no picture chosen". */
const OLD_DEFAULT_ICON = `${ICON_PATH}/tools/wrench.webp`;

export const STATUSES = ["requested", "approved"];
export const MAX_PART_COUNT = 20;
const LIMITS = { name: 60, idea: 600, effect: 2000, img: 300 };
const SCRAP_KEYS = SCRAP_ITEMS.map(i => i.key);
const AETHER_PARTS = ["crystal", "silver"];

const line = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const block = (value, max) => String(value ?? "").replace(/\r\n?/g, "\n").trim().slice(0, max);
const cleanId = id => String(id ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 32);

/** Parts as { key: count } – only the 18 scrap pieces, whole numbers from 1 to 20. */
export function cleanParts(parts) {
  const out = {};
  for (const key of SCRAP_KEYS) {
    const n = Math.min(MAX_PART_COUNT, Math.max(0, Math.trunc(Number(parts?.[key])) || 0));
    if (n > 0) out[key] = n;
  }
  return out;
}

/** A consumable has the stage "consumable"; everything else one of the other stages. */
export function cleanStage(type, stage) {
  if (type === "consumable") return "consumable";
  return STAGES[stage] && stage !== "consumable" ? stage : "";
}

/** One stored entry, cleaned – or null if it is not one. */
export function cleanEntry(id, raw) {
  const cid = cleanId(id ?? raw?.id);
  if (!cid || !raw || typeof raw !== "object" || !STATUSES.includes(raw.status)) return null;
  const type = PRODUCT_TYPES[raw.type] ? raw.type : "";
  const img = line(raw.img, LIMITS.img);
  return {
    id: cid,
    status: raw.status,
    name: line(raw.name, LIMITS.name),
    idea: block(raw.idea, LIMITS.idea),
    actorId: raw.actorId ? cleanId(raw.actorId) : null,
    userId: raw.userId ? cleanId(raw.userId) : null,
    created: Number(raw.created) || 0,
    type,
    stage: cleanStage(type, raw.stage),
    parts: cleanParts(raw.parts),
    effect: block(raw.effect, LIMITS.effect),
    // Only a picture path, never markup; the default picture is not stored.
    img: /^[^<>"']+$/.test(img) && img !== CUSTOM_ICON && img !== OLD_DEFAULT_ICON ? img : ""
  };
}

export function cleanStore(raw) {
  const out = {};
  for (const [id, entry] of Object.entries(raw && typeof raw === "object" ? raw : {})) {
    const clean = cleanEntry(id, entry);
    if (clean) out[clean.id] = clean;
  }
  return out;
}

/** What still stops the GM from approving an entry (an i18n key), or null. */
export function entryProblem(entry) {
  if (!entry?.name) return "MBF.Custom.Problem.name";
  if (!entry.type) return "MBF.Custom.Problem.type";
  if (!entry.stage) return "MBF.Custom.Problem.stage";
  if (!Object.keys(entry.parts ?? {}).length) return "MBF.Custom.Problem.parts";
  return null;
}

/** Crystal or Silver in it → Patcher work, otherwise Scraphead (vault "Bauen lassen"). */
export const workshopForParts = parts => (Object.keys(parts ?? {}).some(k => AETHER_PARTS.includes(k)) ? "patcher" : "scraphead");

const escapeText = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Rules text as HTML: paragraphs on blank lines, **bold** for costs (like the vault's table). */
export function effectHtml(text) {
  const paragraphs = block(text, LIMITS.effect).split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  return paragraphs
    .map(p => `<p>${escapeText(p).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/** An approved entry as a recipe (same shape as the vault's), or null. */
export function toRecipe(entry) {
  if (entry?.status !== "approved" || entryProblem(entry)) return null;
  const stage = STAGES[entry.stage];
  return {
    key: customKey(entry.id),
    name: entry.name,
    type: entry.type,
    stage: entry.stage,
    tier: stage.tier,
    parts: SCRAP_KEYS.filter(k => entry.parts[k]).map(k => ({ key: k, count: entry.parts[k] })),
    workshop: workshopForParts(entry.parts),
    roll: { trait: "finesse", dc: stage.dc, countdown: stage.countdown },
    effect: effectHtml(entry.effect),
    custom: true,
    img: entry.img || CUSTOM_ICON,
    designer: entry.actorId,
    idea: entry.idea
  };
}

/** The Difficulty of working out a design: the stage's, without the +5 of studying (vault). */
export const designDC = r => STAGES[r.stage].dc;

/** What a draft in the GM's editor comes to: { dc, countdown, tier, workshop } – or null. */
export function draftFacts(type, stage, parts) {
  const st = cleanStage(PRODUCT_TYPES[type] ? type : "", stage);
  if (!PRODUCT_TYPES[type] || !st) return null;
  const s = STAGES[st];
  return { dc: s.dc, countdown: s.countdown, tier: s.tier, workshop: workshopForParts(cleanParts(parts)) };
}

/* -------------------------------------------- */
/*  The store (filled by the Foundry side)      */
/* -------------------------------------------- */

let source = () => ({});
let cache = null;

/** Where the entries come from (the world setting). Tests leave it empty or set their own. */
export function setCustomSource(fn) {
  source = typeof fn === "function" ? fn : () => ({});
  cache = null;
}

/** Forget the cached entries (the setting changed). */
export function refreshCustom() {
  cache = null;
}

function load() {
  if (cache) return cache;
  let raw;
  try {
    raw = source() ?? {};
  } catch {
    // Not readable yet (too early): nothing custom, and try again next time.
    return { store: {}, recipes: [] };
  }
  const store = cleanStore(raw);
  const recipes = Object.values(store).map(toRecipe).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  cache = { store, recipes };
  return cache;
}

export const customEntries = () => load().store;
export const customEntry = id => load().store[cleanId(id)] ?? null;
export const customRecipes = () => load().recipes;
export const customRecipe = key => (isCustomKey(key) ? load().recipes.find(r => r.key === key) ?? null : null);
export const customRequests = () => Object.values(load().store).filter(e => e.status === "requested").sort((a, b) => a.created - b.created);
