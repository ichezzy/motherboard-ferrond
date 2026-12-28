/**
 * Rustling Transformation in Foundry: the state of a character (actor flag) and the changes to it.
 *
 * - The GM switches a character on as a Rustling. Only then the inventory shows the Rustling button.
 * - Owner and GM mark Corruption Points and advance the stage at 5; only the GM takes points away
 *   (Maintenance by a Backsplicer, or a correction).
 * - The netshadow (GM rule, never shown to players) is a world setting, not part of the character.
 * - Chat lines go to the character's owners and the GM only: the transformation may be a secret.
 * - Overdrive arms the next action roll as the Cyware Roll. Daggerheart reports every duality roll
 *   (hook "daggerheart.postRollDuality") on the client that rolls; there the result is applied:
 *   Blue Static marks a point, the player picks the boosts on a chat card, and the GM alone gets
 *   the Violent Override card with "Spend a Fear".
 * - After a long rest the Fear Die (d12) is due: the player rolls it from the chat line or in the
 *   Rustling window. Not in the netshadow and not at Stage 3.
 * - Every line carries the "next" flag: what is due now (Advance, Fear Die) is a button on the newest
 *   one (next-steps.mjs). The GM can make it due or take it back in the overview.
 */
import { MODULE_ID, QUERY, LONG_REST_HOOK } from "./data.mjs";
import { askGM, esc, requireGM } from "./gm.mjs";
import {
  cleanRustling, canMark, canAdvance, markPoint, advance, maintain, LAST_STAGE, BOOSTS,
  canOverdrive, armOverdrive, disarmOverdrive, newScene, cywareOutcome, canRestRoll, setRestDue, restOutcome
} from "./rustling-rules.mjs";

const FLAG = "rustling";
export const SHADOW_SETTING = "rustlingShadow";
/** Called when the netshadow changes (the character flags refresh the windows by themselves). */
export const RUSTLING_HOOK = `${MODULE_ID}.rustlingChanged`;

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);
const L2 = key => esc(L(key));

export function rustlingState(actor) {
  return cleanRustling(actor?.getFlag(MODULE_ID, FLAG));
}

export const isRustling = actor => actor?.type === "character" && rustlingState(actor).active;

/** GM rule: while a character is in the netshadow there is no long-rest roll. */
export function inShadow(actor) {
  const map = game.settings.get(MODULE_ID, SHADOW_SETTING) ?? {};
  return Boolean(actor && map[actor.id]);
}

export function registerRustling() {
  game.settings.register(MODULE_ID, SHADOW_SETTING, {
    scope: "world",
    config: false,
    type: Object,
    default: {},
    onChange: () => Hooks.callAll(RUSTLING_HOOK)
  });
  // A long rest (on the client that took it: the player's or the GM's) makes the Fear Die due.
  Hooks.on(LONG_REST_HOOK, actors => {
    afterLongRest(actors).catch(err => console.error(`${MODULE_ID} | Fear Die after a long rest`, err));
  });
}

async function save(actor, state) {
  await actor.setFlag(MODULE_ID, FLAG, cleanRustling(state));
}

function requireOwner(actor) {
  if (!actor?.isOwner) throw new Error(L("MBF.Crafting.NotYours"));
}

function requireRustling(actor) {
  if (!isRustling(actor)) throw new Error(F("MBF.Rustling.NotRustling", { actor: actor?.name ?? "" }));
}

/** Owners and GMs: the chat lines are whispers. */
function readers(actor) {
  return game.users.filter(u => u.isGM || actor.testUserPermission(u, "OWNER")).map(u => u.id);
}

const nextFlag = actor => ({ next: [{ kind: "rustling", actors: [actor.id] }] });

export async function rustlingChat(actor, html) {
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    whisper: readers(actor),
    content: `<div class="mbf-rustling-chat"><i class="fa-solid fa-wave-square"></i> ${html}</div>`,
    flags: { [MODULE_ID]: nextFlag(actor) }
  });
}

/** GM: make a character a Rustling or take it back (the state is kept). */
export async function setRustling(actor, active) {
  requireGM();
  if (actor?.type !== "character") return;
  await save(actor, { ...rustlingState(actor), active: Boolean(active) });
}

/** Mark one Corruption Point (the next empty box). */
export async function markCorruption(actor) {
  requireOwner(actor);
  requireRustling(actor);
  const state = rustlingState(actor);
  if (!canMark(state)) throw new Error(L(state.stage >= LAST_STAGE ? "MBF.Rustling.NoBoxes" : "MBF.Rustling.AdvanceFirst"));
  const next = markPoint(state);
  await save(actor, next);
  await rustlingChat(actor, F("MBF.Rustling.Chat.mark", { actor: esc(actor.name), points: next.points }));
  return next;
}

/** GM: clear the last marked box (a correction – Maintenance is the way in play). */
export async function clearCorruption(actor) {
  requireGM();
  requireRustling(actor);
  const state = rustlingState(actor);
  if (state.points <= 0) return state;
  const next = { ...state, points: state.points - 1 };
  await save(actor, next);
  return next;
}

/** At 5 points, after the action and its boosts: one stage up, all boxes cleared. */
export async function advanceStage(actor) {
  requireOwner(actor);
  requireRustling(actor);
  const state = rustlingState(actor);
  if (!canAdvance(state)) throw new Error(L("MBF.Rustling.NotFull"));
  const next = advance(state);
  await save(actor, next);
  await rustlingChat(actor, F("MBF.Rustling.Chat.advance", { actor: esc(actor.name), stage: next.stage }));
  if (next.stage >= LAST_STAGE) await rustlingChat(actor, F("MBF.Rustling.Chat.blaze", { actor: esc(actor.name) }));
  return next;
}

/** GM: set the stage by hand (to correct a mistake – in play stages never decrease). */
export async function setStage(actor, stage) {
  requireGM();
  requireRustling(actor);
  const state = rustlingState(actor);
  const n = Math.trunc(Number(stage));
  if (!(n >= 1 && n <= LAST_STAGE) || n === state.stage) return state;
  const next = cleanRustling({ ...state, stage: n });
  await save(actor, next);
  return next;
}

/** The "Used this scene" box of Overdrive. Unticking it also takes back an armed Cyware Roll. */
export async function setOverdriveUsed(actor, used) {
  requireOwner(actor);
  requireRustling(actor);
  const state = rustlingState(actor);
  await save(actor, used ? { ...state, overdriveUsed: true } : newScene(state));
}

/** GM: a Backsplicer removes 1 Corruption Point; the sheet gets a stamp with name and date. */
export async function maintenance(actor, by) {
  requireGM();
  requireRustling(actor);
  const state = rustlingState(actor);
  if (state.points <= 0) throw new Error(F("MBF.Rustling.NoPoints", { actor: actor.name }));
  const name = String(by ?? "").trim() || L("MBF.Rustling.Backsplicer");
  const date = new Date().toLocaleDateString();
  const next = maintain(state, name, date);
  await save(actor, next);
  await rustlingChat(actor, F("MBF.Rustling.Chat.maintenance", { by: esc(name), actor: esc(actor.name), points: next.points }));
  return next;
}

/** GM: put a character into the netshadow or take it out. Players never see this. */
export async function setShadow(actor, on) {
  requireGM();
  const map = { ...(game.settings.get(MODULE_ID, SHADOW_SETTING) ?? {}) };
  if (on) map[actor.id] = true;
  else delete map[actor.id];
  await game.settings.set(MODULE_ID, SHADOW_SETTING, map);
}

/* -------------------------------------------- */
/*  The Fear Die after a long rest              */
/* -------------------------------------------- */

/** Is the Fear Die waiting for this character? (Never in the netshadow.) */
export function fearDieDue(actor) {
  const s = rustlingState(actor);
  return s.restRollDue && canRestRoll(s) && !inShadow(actor);
}

/** After a long rest: the Fear Die is due for every Rustling in it (not in the netshadow, not at Stage 3). */
export async function afterLongRest(actors) {
  for (const actor of actors ?? []) {
    if (!isRustling(actor) || !actor.isOwner || inShadow(actor)) continue;
    const state = rustlingState(actor);
    if (!canRestRoll(state) || state.restRollDue) continue;
    await save(actor, setRestDue(state, true));
    await rustlingChat(actor, F("MBF.Rustling.Chat.restDue", { actor: esc(actor.name) }));
  }
}

/** GM: make the Fear Die due by hand (a rest outside the rest windows) or take it back. */
export async function setFearDieDue(actor, due) {
  requireGM();
  requireRustling(actor);
  const state = rustlingState(actor);
  if (due && !canRestRoll(state)) throw new Error(L("MBF.Rustling.NoRestRollLast"));
  await save(actor, setRestDue(state, due));
  // The player hears of it, as after a rest in the rest window.
  if (fearDieDue(actor) && !state.restRollDue) await rustlingChat(actor, F("MBF.Rustling.Chat.restDue", { actor: esc(actor.name) }));
}

/** The player rolls the Fear Die (d12): on 1–3 at Stage 1 or 1–6 at Stage 2 a point is marked. */
export async function rollFearDie(actor) {
  requireOwner(actor);
  requireRustling(actor);
  if (!fearDieDue(actor)) throw new Error(L("MBF.Rustling.NoRestRoll"));
  const state = rustlingState(actor);
  const roll = await new Roll("1d12").evaluate();
  const out = restOutcome(state, roll.total);
  await save(actor, out.state);
  const lines = [
    `<strong>${L2("MBF.Rustling.FearDie")}</strong> · ${F("MBF.Rustling.Rest.rule", { stage: state.stage, upTo: out.upTo })}`,
    out.marked ? F("MBF.Rustling.Rest.marked", { result: roll.total, points: out.state.points })
      : out.blocked ? F("MBF.Rustling.Rest.blocked", { result: roll.total })
      : F("MBF.Rustling.Rest.clear", { result: roll.total })
  ];
  if (out.marked && out.advanceDue) lines.push(L("MBF.Rustling.Card.advance"));
  const data = await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `<div class="mbf-rustling-chat mbf-fear-die"><i class="fa-solid fa-dice-d12"></i> ${lines.join("<br>")}</div>`,
    flags: { [MODULE_ID]: nextFlag(actor) }
  }, { create: false });
  data.whisper = readers(actor);
  data.blind = false;
  await ChatMessage.create(data);
  return out;
}

/* -------------------------------------------- */
/*  Overdrive and the Cyware Roll               */
/* -------------------------------------------- */

const DUALITY_HOOK = "daggerheart.postRollDuality";
const DH_FEAR = ["daggerheart", "ResourcesFear"];
const gmIds = () => game.users.filter(u => u.isGM).map(u => u.id);

/** Overdrive: the next action roll of this character is a Cyware Roll. */
export async function useOverdrive(actor) {
  requireOwner(actor);
  requireRustling(actor);
  const state = rustlingState(actor);
  if (!canOverdrive(state)) throw new Error(L(state.stage >= LAST_STAGE ? "MBF.Rustling.NoOverdriveLast" : "MBF.Rustling.OverdriveUsed"));
  await save(actor, armOverdrive(state));
  await rustlingChat(actor, F("MBF.Rustling.Chat.overdrive", { actor: esc(actor.name) }));
}

/** Taken back before the roll: Overdrive counts as not used. */
export async function cancelOverdrive(actor) {
  requireOwner(actor);
  requireRustling(actor);
  await save(actor, disarmOverdrive(rustlingState(actor)));
}

/** GM: a new scene – these Rustlings (default: all) can use Overdrive again. Returns how many. */
export async function startNewScene(actors) {
  requireGM();
  const list = (actors ?? [...game.actors]).filter(a => isRustling(a));
  for (const actor of list) {
    const state = rustlingState(actor);
    if (state.overdriveUsed || state.cywareArmed) await save(actor, newScene(state));
  }
  return list.length;
}

/** The end of a combat is the end of a scene for everyone who fought in it. */
export function registerSceneReset() {
  Hooks.on("deleteCombat", combat => {
    if (game.users.activeGM?.id !== game.user.id) return;
    const actors = [...combat.combatants].map(c => c.actor).filter(a => isRustling(a));
    if (actors.length) startNewScene(actors).catch(err => console.error(`${MODULE_ID} | new scene`, err));
  });
}

/** Init: watch Daggerheart's duality rolls; the GM answers the Violent Override query. */
export function registerCywareWatch() {
  Hooks.on(DUALITY_HOOK, config => {
    onDualityRoll(config).catch(err => console.error(`${MODULE_ID} | Cyware Roll`, err));
  });
  CONFIG.queries[QUERY.violentOverride] = handleViolent;
}

async function waitFor(test, ms) {
  const end = Date.now() + ms;
  while (!test() && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 100));
}

async function onDualityRoll(config) {
  const actor = config?.actor;
  if (actor?.type !== "character" || !actor.isOwner) return;
  const state = rustlingState(actor);
  if (!state.active || !state.cywareArmed) return;
  // A Cyware Roll is an action roll – reaction rolls leave Overdrive armed.
  if (config.actionType === "reaction") return;
  const roll = config.evaluated;
  if (!roll) return;
  const out = cywareOutcome(state, { isCritical: roll.isCritical, withFear: roll.withFear, success: config.roll?.success });
  await save(actor, out.state);
  // The card goes below Daggerheart's roll message.
  await waitFor(() => config.message, 3000);
  await cywareCard(actor, roll, out);
  if (out.violent) {
    try {
      await askGM(QUERY.violentOverride, { actorId: actor.id });
    } catch (err) {
      console.warn(`${MODULE_ID} | Violent Override: ${err.message}`);
    }
  }
}

async function cywareCard(actor, roll, out) {
  const result = roll.isCritical ? "critical" : roll.withHope ? "hope" : "fear";
  const head = [L("MBF.Rustling.CywareRoll"), L(`MBF.Rustling.Result.${result}`)];
  if (out.successKnown) head.push(L(out.success ? "MBF.Rustling.Success" : "MBF.Rustling.Failure"));
  const lines = [`<strong>${esc(head.join(" · "))}</strong>`];
  if (out.marked) lines.push(F("MBF.Rustling.Card.marked", { points: out.state.points }));
  if (out.boosts > 0) {
    const ask = out.boosts === 1 ? L("MBF.Rustling.Card.boostOne") : F("MBF.Rustling.Card.boostMany", { n: out.boosts });
    lines.push(out.successKnown ? ask : `${ask} ${L("MBF.Rustling.Card.ifSuccess")}`);
  }
  // First the boosts, then the stage: the order of play.
  const last = out.advanceDue ? `<p class="mbf-cyware-last">${L("MBF.Rustling.Card.advance")}</p>` : "";
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    whisper: readers(actor),
    content: `<div class="mbf-rustling-chat mbf-cyware"><i class="fa-solid fa-wave-square"></i> ${lines.join("<br>")}<div class="mbf-cyware-boosts"></div>${last}</div>`,
    flags: { [MODULE_ID]: { ...nextFlag(actor), cyware: { actorId: actor.id, boosts: out.boosts, chosen: [] } } }
  });
}

/** Chat card of a Cyware Roll: the chosen boosts with their rule, and buttons until all are picked. */
export function renderCywareCard(message, html) {
  const data = message.getFlag(MODULE_ID, "cyware");
  const box = html.querySelector(".mbf-cyware-boosts");
  if (!data || !box || box.dataset.ready) return;
  box.dataset.ready = "1";
  const chosen = (Array.isArray(data.chosen) ? data.chosen : []).filter(k => BOOSTS.includes(k));
  for (const key of chosen) {
    const p = document.createElement("p");
    p.innerHTML = `<strong>${L2(`MBF.Rustling.Boost.${key}.name`)}:</strong> ${L2(`MBF.Rustling.Boost.${key}.text`)}`;
    box.append(p);
  }
  const left = Math.max(0, (Number(data.boosts) || 0) - chosen.length);
  if (!left || !message.isOwner) return;
  const row = document.createElement("div");
  row.className = "mbf-ui mbf-rustling mbf-cyware-pick";
  for (const key of BOOSTS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mb-btn is-small";
    button.textContent = L(`MBF.Rustling.Boost.${key}.name`);
    button.addEventListener("click", async () => {
      row.querySelectorAll("button").forEach(b => (b.disabled = true));
      await message.setFlag(MODULE_ID, "cyware", { ...data, chosen: [...chosen, key] });
    });
    row.append(button);
  }
  box.append(row);
}

/** GM (query): the Violent Override card, for the GM's eyes only. */
async function handleViolent(data, { user }) {
  const actor = game.actors.get(data?.actorId);
  if (!actor || !actor.testUserPermission(user, "OWNER") || !isRustling(actor)) return false;
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    whisper: gmIds(),
    content: `<div class="mbf-rustling-chat mbf-violent"><i class="fa-solid fa-wave-square"></i> ${F("MBF.Rustling.Card.violent", { actor: esc(actor.name) })}<div class="mbf-violent-fear"></div></div>`,
    flags: { [MODULE_ID]: { violent: { actorId: actor.id, spent: false } } }
  });
  return true;
}

/** GM: spend one Fear through Daggerheart's Fear tracker. */
async function spendFear() {
  const current = Number(game.settings.get(...DH_FEAR)) || 0;
  if (current <= 0) throw new Error(L("MBF.Rustling.Card.noFear"));
  if (ui.resources?.updateFear) await ui.resources.updateFear(current - 1);
  else await game.settings.set(...DH_FEAR, current - 1);
}

/** Violent Override card: "Spend a Fear" for the GM, or what was done. */
export function renderViolentCard(message, html) {
  const data = message.getFlag(MODULE_ID, "violent");
  const box = html.querySelector(".mbf-violent-fear");
  if (!data || !box || box.dataset.ready) return;
  box.dataset.ready = "1";
  if (data.spent) {
    box.innerHTML = `<em>${L2("MBF.Rustling.Card.fearSpent")}</em>`;
    return;
  }
  if (!game.user.isGM) return;
  box.classList.add("mbf-ui", "mbf-rustling");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "mb-btn";
  button.innerHTML = `<i class="fa-solid fa-skull"></i> ${L2("MBF.Rustling.Card.spendFear")}`;
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      await spendFear();
      await message.setFlag(MODULE_ID, "violent", { ...data, spent: true });
    } catch (err) {
      ui.notifications.warn(err.message);
      button.disabled = false;
    }
  });
  box.append(button);
}
