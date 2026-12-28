/**
 * Crafting yourself: projects with a progress countdown, and consumables in one roll.
 *
 * State on the actor: flags.motherboard-ferrond.crafting = { rollReady, projects: { <id>: project } }.
 * A roll becomes ready when the character takes "Work on a Project" in Daggerheart's rest
 * window (or when the GM allows one). Everything runs on the owner's client; the chat shows it all.
 */
import { MODULE_ID, scrapItem, LONG_REST_HOOK } from "./data.mjs";
import { esc } from "./gm.mjs";
import { STAGES } from "./recipes.mjs";
import { addScrap } from "./scrap.mjs";
import {
  recipe, partsFor, piecesAffordable, startProblem, newProject, outcomeOf, nextProgress, consumableResult,
  stepText, quickActionMoveActors, QA_MOVES, DH_STUDY_MOVE, STUDY_MOVE_LABEL, canDisassemble, canStudy, studyDC, studyResult, splitForBreak, needsBlueprint
} from "./crafting-rules.mjs";
import { blueprintKeys, scrapCounts, removeScrap, addProduct, partsText, craftedKeyOf, addBlueprint, removeBlueprint } from "./crafted-items.mjs";
import { augmentKeyOf, takeAugmentItem } from "./augments.mjs";
import { designDC } from "./custom-store.mjs";

const FLAG = "crafting";
const PATH = `flags.${MODULE_ID}.${FLAG}`;
export const CRAFTING_HOOK = `${MODULE_ID}.craftingChanged`;

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

export function craftingState(actor) {
  const state = actor?.getFlag(MODULE_ID, FLAG) ?? {};
  return {
    rollReady: Boolean(state.rollReady),
    studyReady: Boolean(state.studyReady),
    projects: state.projects ?? {},
    nextNr: Number(state.nextNr) || 1
  };
}

export function actorTier(actor) {
  return actor?.type === "character" ? Number(actor.system.tier) || 1 : 1;
}

function requireOwner(actor) {
  if (!actor?.isOwner) throw new Error(L("MBF.Crafting.NotYours"));
}

/** A crafting line. next = { kind, key? }: the buttons it carries while that step is due (next-steps.mjs). */
async function chat(actor, html, next = null) {
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="mbf-crafting-chat"><i class="fa-solid fa-screwdriver-wrench"></i> ${html}</div>`,
    flags: { [MODULE_ID]: { next: next ? [{ ...next, actors: [actor.id] }] : [] } }
  });
}

/** After a long rest: who can roll now, with the buttons for it. */
async function readyChat(projects, studies) {
  const names = list => esc(list.map(a => a.name).join(", "));
  const lines = [], next = [];
  const add = (kind, key, list) => {
    if (!list.length) return;
    lines.push(F(key, { actors: names(list) }));
    next.push({ kind, actors: list.map(a => a.id) });
  };
  add("project", "MBF.Crafting.RollsReadyChat", projects);
  add("study", "MBF.Crafting.StudyReadyChat", studies);
  if (!lines.length) return;
  await ChatMessage.create({
    content: `<div class="mbf-crafting-chat"><i class="fa-solid fa-screwdriver-wrench"></i> ${lines.join("<br>")}</div>`,
    flags: { [MODULE_ID]: { next } }
  });
}

const countsOf = parts => Object.fromEntries(parts.map(p => [p.key, p.count]));

/* -------------------------------------------- */
/*  Projects                                    */
/* -------------------------------------------- */

export async function startProject(actor, key) {
  requireOwner(actor);
  const r = recipe(key);
  if (!r || r.type === "consumable") throw new Error(L("MBF.Crafting.UnknownRecipe"));
  const problem = startProblem(r, { tier: actorTier(actor), blueprints: blueprintKeys(actor), have: scrapCounts(actor) });
  if (problem) throw new Error(L(problem));
  await removeScrap(actor, partsFor(r));
  const id = foundry.utils.randomID();
  const state = craftingState(actor);
  // Workshop tickets are numbered per character (a little Ferrond touch on the ticket).
  const nr = Math.max(state.nextNr, ...Object.values(state.projects).map(p => (Number(p.nr) || 0) + 1));
  await actor.update({ [`${PATH}.projects.${id}`]: newProject(r, Date.now(), nr), [`${PATH}.nextNr`]: nr + 1 });
  await chat(actor, F("MBF.Crafting.StartedChat", { actor: esc(actor.name), item: esc(r.name), parts: esc(partsText(r.parts)) }), { kind: "project" });
  return id;
}

export async function cancelProject(actor, id) {
  requireOwner(actor);
  const project = craftingState(actor).projects[id];
  if (!project) return;
  // A finished ticket only leaves the bench – its parts are in the item now.
  if (project.done) return clearProject(actor, id);
  await addScrap(actor, countsOf(project.parts));
  await actor.update({ [`${PATH}.projects.${id}`]: _del });
  await chat(actor, F("MBF.Crafting.CancelledChat", { actor: esc(actor.name), item: esc(recipe(project.key)?.name ?? project.key) }));
}

/** Take a finished ticket off the bench. */
export async function clearProject(actor, id) {
  requireOwner(actor);
  if (!craftingState(actor).projects[id]) return;
  await actor.update({ [`${PATH}.projects.${id}`]: _del });
}

/** GM: change a project's Difficulty. */
export async function setProjectDC(actor, id, dc) {
  if (!game.user.isGM) throw new Error(L("MBF.GM.OnlyGM"));
  const value = Math.max(1, Math.min(40, Math.trunc(Number(dc)) || 0));
  if (!craftingState(actor).projects[id] || !value) return;
  await actor.update({ [`${PATH}.projects.${id}.dc`]: value });
}

/** GM: allow (or take back) the long-rest roll by hand. kind: "project" (Finesse) or "study" (Knowledge). */
export async function setRollReady(actor, ready, kind = "project") {
  if (!game.user.isGM) throw new Error(L("MBF.GM.OnlyGM"));
  const field = kind === "study" ? "studyReady" : "rollReady";
  const before = craftingState(actor)[field];
  await actor.update({ [`${PATH}.${field}`]: Boolean(ready) });
  // The player hears of it, as after a rest in the rest window.
  if (ready && !before) await (kind === "study" ? readyChat([], [actor]) : readyChat([actor], []));
}

/** GM: give a character a blueprint (it lands in the inventory) or take it away. */
export async function setBlueprint(actor, key, has) {
  if (!game.user.isGM) throw new Error(L("MBF.GM.OnlyGM"));
  const r = recipe(key);
  if (!r) throw new Error(L("MBF.Crafting.UnknownRecipe"));
  if (!has) return removeBlueprint(actor, key);
  if (blueprintKeys(actor).has(key)) return;
  await addBlueprint(actor, key);
  await chat(actor, F("MBF.Overview.BlueprintChat", { actor: esc(actor.name), item: esc(r.name) }));
}

const finesseRoll = (actor, dc, title) => traitRoll(actor, "finesse", dc, title);

/** Daggerheart's own action roll with a trait (dialog with Experiences, Hope and Fear as usual). */
async function traitRoll(actor, trait, dc, title) {
  const config = await actor.rollTrait(trait, { title, roll: { type: "trait", trait, difficulty: dc } });
  const roll = config?.evaluated;
  if (!roll) return null; // dialog closed
  // Like Daggerheart's own trait roll on the sheet: pay the costs (Hope for Experiences), then
  // apply Hope / Fear / Stress from the result.
  const costs = config.costs?.filter(c => c.enabled).map(c => ({ ...c, value: -c.value })) ?? [];
  if (config.resourceUpdates) {
    config.resourceUpdates.addResources(costs);
    await config.resourceUpdates.updateResources();
  }
  const isCritical = Boolean(roll.isCritical);
  return {
    total: roll.total,
    isCritical,
    withHope: Boolean(roll.withHope),
    success: isCritical || roll.total >= dc
  };
}

function needRoll(actor) {
  if (!craftingState(actor).rollReady) throw new Error(L("MBF.Crafting.NoRoll"));
}

export async function rollProject(actor, id) {
  requireOwner(actor);
  needRoll(actor);
  const project = craftingState(actor).projects[id];
  const r = recipe(project?.key);
  if (!r) throw new Error(L("MBF.Crafting.UnknownRecipe"));
  if (project.done) throw new Error(L("MBF.Crafting.AlreadyDone"));

  const result = await finesseRoll(actor, project.dc, F("MBF.Crafting.RollTitle", { item: r.name }));
  if (!result) return null;
  const outcome = outcomeOf(result);
  const progress = nextProgress(project.progress, project.start, outcome);
  const label = L(`MBF.Crafting.Outcome.${outcome}`);

  const last = { outcome, step: stepText(outcome) };
  if (progress <= 0) {
    // The ticket stays on the bench with a "Done" stamp until the player takes it off.
    await actor.update({
      [`${PATH}.rollReady`]: false,
      [`${PATH}.projects.${id}.progress`]: 0,
      [`${PATH}.projects.${id}.done`]: true,
      [`${PATH}.projects.${id}.last`]: last
    });
    await addProduct(actor, r.key, 1);
    await chat(actor, F("MBF.Crafting.FinishedChat", { actor: esc(actor.name), item: esc(r.name), outcome: esc(label) }), { kind: "install", key: r.key });
  } else {
    await actor.update({
      [`${PATH}.rollReady`]: false,
      [`${PATH}.projects.${id}.progress`]: progress,
      [`${PATH}.projects.${id}.last`]: last
    });
    await chat(actor, F("MBF.Crafting.ProgressChat", {
      actor: esc(actor.name), item: esc(r.name), outcome: esc(label), left: progress, start: project.start
    }));
  }
  return { outcome, progress };
}

/* -------------------------------------------- */
/*  Consumables                                 */
/* -------------------------------------------- */

export async function buildConsumables(actor, key, max) {
  requireOwner(actor);
  needRoll(actor);
  const r = recipe(key);
  if (r?.type !== "consumable") throw new Error(L("MBF.Crafting.UnknownRecipe"));
  const have = scrapCounts(actor);
  const problem = startProblem(r, { tier: actorTier(actor), blueprints: blueprintKeys(actor), have });
  if (problem) throw new Error(L(problem));
  const laidOut = Math.max(1, Math.min(Math.trunc(Number(max)) || 1, piecesAffordable(r, have)));

  const result = await finesseRoll(actor, r.roll.dc ?? STAGES.consumable.dc, F("MBF.Crafting.RollTitle", { item: r.name }));
  if (!result) return null;
  const outcome = outcomeOf(result);
  const { made, flawed } = consumableResult(outcome, actorTier(actor), laidOut);

  await removeScrap(actor, partsFor(r, made));
  await actor.update({ [`${PATH}.rollReady`]: false });
  if (made - flawed > 0) await addProduct(actor, key, made - flawed);
  if (flawed > 0) await addProduct(actor, key, flawed, { flawed: true });
  await chat(actor, F(flawed ? "MBF.Crafting.ConsumablesFlawedChat" : "MBF.Crafting.ConsumablesChat", {
    actor: esc(actor.name), count: made, item: esc(r.name), outcome: esc(L(`MBF.Crafting.Outcome.${outcome}`))
  }));
  return { outcome, made, flawed };
}

/* -------------------------------------------- */
/*  Taking apart and studying                   */
/* -------------------------------------------- */

/** Recipe key of an inventory item that can be taken apart (augment, device, armor part). */
export function disassemblyKey(item) {
  const key = augmentKeyOf(item) ?? craftedKeyOf(item);
  return key && canDisassemble(recipe(key)) ? key : null;
}

async function takeOne(item) {
  if (augmentKeyOf(item)) return takeAugmentItem(item);
  const left = (item.system.quantity ?? 1) - 1;
  return left > 0 ? item.update({ "system.quantity": left }) : item.delete();
}

/** Take a piece apart: all its parts come back. */
export async function disassemble(actor, item) {
  requireOwner(actor);
  const key = disassemblyKey(item);
  if (!key || item.parent !== actor) throw new Error(L("MBF.Crafting.CannotDisassemble"));
  const r = recipe(key);
  await takeOne(item);
  await addScrap(actor, countsOf(r.parts));
  await chat(actor, F("MBF.Crafting.DisassembledChat", { actor: esc(actor.name), item: esc(r.name), parts: esc(partsText(r.parts)) }));
}

const isComponent = key => scrapItem(key)?.kind === "component";

/**
 * Study a piece for its blueprint (a downtime move at a long rest): Knowledge against Difficulty + 5.
 * The piece is taken apart. On Fear one Component breaks – the GM picks it on the chat card,
 * and the other Components come back then.
 */
export async function studyPiece(actor, item) {
  requireOwner(actor);
  if (!craftingState(actor).studyReady) throw new Error(L("MBF.Crafting.NoStudy"));
  const key = disassemblyKey(item);
  const r = recipe(key);
  if (!r || !canStudy(r) || item.parent !== actor) throw new Error(L("MBF.Crafting.CannotStudy"));
  if (blueprintKeys(actor).has(key)) throw new Error(L("MBF.Crafting.AlreadyKnown"));

  const dc = studyDC(r);
  const result = await traitRoll(actor, "knowledge", dc, F("MBF.Crafting.StudyTitle", { item: r.name }));
  if (!result) return null;
  const outcome = outcomeOf(result);
  const { learn, breaks } = studyResult(outcome);

  await actor.update({ [`${PATH}.studyReady`]: false });
  await takeOne(item);
  if (learn) await addBlueprint(actor, key);
  const { now, components } = splitForBreak(r.parts, isComponent);
  const back = breaks ? now : r.parts;
  if (back.length) await addScrap(actor, countsOf(back));

  const text = F(`MBF.Crafting.Study.${learn ? "learned" : "failed"}`, {
    actor: esc(actor.name), item: esc(r.name), outcome: esc(L(`MBF.Crafting.Outcome.${outcome}`))
  });
  if (!breaks || !components.length) return chat(actor, text);

  // One Component breaks: the GM picks it on this card.
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="mbf-crafting-chat"><i class="fa-solid fa-screwdriver-wrench"></i> ${text} ${L("MBF.Crafting.Study.breaks")}</div>`,
    flags: { [MODULE_ID]: { breakPart: { actorUuid: actor.uuid, components, done: null } } }
  });
  return { outcome, learn, breaks };
}

/**
 * Work out a custom design (the same long-rest move as studying, "Study a Blueprint"):
 * Knowledge against the Difficulty of its stage, without the +5 – there is no piece to study
 * (vault, "Etwas Neues entwerfen"). Success: the blueprint is in the inventory. Nothing breaks.
 */
export async function designRecipe(actor, key) {
  requireOwner(actor);
  if (!craftingState(actor).studyReady) throw new Error(L("MBF.Crafting.NoStudy"));
  const r = recipe(key);
  if (!r?.custom) throw new Error(L("MBF.Crafting.UnknownRecipe"));
  if (r.designer !== actor.id) throw new Error(L("MBF.Custom.NotDesigner"));
  if (blueprintKeys(actor).has(key)) throw new Error(L("MBF.Crafting.AlreadyKnown"));

  const dc = designDC(r);
  const result = await traitRoll(actor, "knowledge", dc, F("MBF.Custom.DesignTitle", { item: r.name }));
  if (!result) return null;
  const outcome = outcomeOf(result);
  await actor.update({ [`${PATH}.studyReady`]: false });
  if (result.success) await addBlueprint(actor, key);
  await chat(actor, F(`MBF.Custom.Design.${result.success ? "learned" : "failed"}`, {
    actor: esc(actor.name), item: esc(r.name), outcome: esc(L(`MBF.Crafting.Outcome.${outcome}`))
  }));
  return { outcome, learn: result.success };
}

/** The GM's buttons on a "one Component breaks" card. */
export function renderBreakCard(message, html) {
  const data = message.getFlag(MODULE_ID, "breakPart");
  if (!data) return;
  const content = html.querySelector(".message-content");
  if (!content || content.querySelector(".mbf-break")) return;
  const box = document.createElement("div");
  box.className = "mbf-ui mbf-break";
  if (data.done) {
    box.innerHTML = `<em>${esc(F("MBF.Crafting.Study.broken", { part: scrapItem(data.done)?.name ?? data.done }))}</em>`;
  } else if (game.user.isGM) {
    for (const part of data.components) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "mb-btn is-small";
      button.innerHTML = `<i class="fa-solid fa-burst"></i> ${esc(scrapItem(part.key)?.name ?? part.key)}`;
      button.addEventListener("click", async event => {
        event.preventDefault();
        await breakComponent(message, part.key);
      });
      box.append(button);
    }
  } else {
    box.innerHTML = `<em>${esc(L("MBF.Crafting.Study.gmPicks"))}</em>`;
  }
  content.append(box);
}

async function breakComponent(message, key) {
  const data = message.getFlag(MODULE_ID, "breakPart");
  if (!game.user.isGM || !data || data.done) return;
  const actor = await fromUuid(data.actorUuid);
  if (!actor) return;
  // Mark first, so a second click does nothing.
  await message.setFlag(MODULE_ID, "breakPart", { ...data, done: key });
  const rest = data.components.map(p => ({ key: p.key, count: p.key === key ? p.count - 1 : p.count })).filter(p => p.count > 0);
  if (rest.length) await addScrap(actor, countsOf(rest));
}

/* -------------------------------------------- */
/*  Long rest: "Work on a Project"              */
/* -------------------------------------------- */

const WORK_ON_A_PROJECT = "workOnAProject";

/**
 * Daggerheart's rest window (applications.dialogs.Downtime) resets its move selection inside its
 * "takeDowntime" action, and the chat card it posts loses the move list. So the action itself is
 * wrapped: when the chosen moves include "Work on a Project", one crafting roll becomes ready.
 * Runs at setup, before any rest window is opened.
 */
export function registerDowntimeWatch() {
  const Downtime = game.system?.api?.applications?.dialogs?.Downtime;
  const actions = Downtime?.DEFAULT_OPTIONS?.actions;
  if (typeof actions?.takeDowntime !== "function") {
    console.warn(`${MODULE_ID} | Daggerheart's rest window was not found – the GM allows crafting rolls by hand.`);
    return;
  }
  const original = actions.takeDowntime;
  actions.takeDowntime = async function (...args) {
    const moves = this.moveData?.longRest?.moves ?? {};
    const project = Number(moves[WORK_ON_A_PROJECT]?.selected) > 0;
    const study = Number(moves[DH_STUDY_MOVE]?.selected) > 0;
    const actor = this.actor;
    const longRest = this.shortRest === false;
    const result = await original.apply(this, args);
    // Other parts of Ferrond (the Rustling's Fear Die) follow every long rest.
    if (longRest && actor?.type === "character" && actor.isOwner) Hooks.callAll(LONG_REST_HOOK, [actor]);
    if ((project || study) && actor?.isOwner && actor.type === "character") {
      try {
        const update = {};
        if (project) update[`${PATH}.rollReady`] = true;
        if (study) update[`${PATH}.studyReady`] = true;
        await actor.update(update);
        await readyChat(project ? [actor] : [], study ? [actor] : []);
      } catch (err) {
        console.warn(`${MODULE_ID} | Could not mark the crafting roll as ready`, err);
      }
    }
    return result;
  };
}

/* -------------------------------------------- */
/*  Long rest via "Daggerheart: Quick Actions"  */
/* -------------------------------------------- */

const QA = "daggerheart-quickactions";

/**
 * Quick Actions has its own downtime window. When the GM applies a rest, Quick Actions posts its rest
 * card in the chat, then sends the signal "downtimeUIClosed", and only after that clears its state and
 * the players' choices. Ferrond listens to both (on the client of the GM who applies the rest) and
 * counts each rest once, so the choices are always read while they still exist.
 * Its simple rest window (sidebar "Rest": Short Rest / Long Rest) only rolls Fear and posts the same
 * card, with no list of who rested: then the whole party took the long rest (no crafting moves).
 */
export function registerQuickActionsWatch() {
  if (!game.modules.get(QA)?.active) return;
  const log = (...args) => console.log(`${MODULE_ID} | Quick Actions:`, ...args);
  let lastRest = null;

  const grant = source => {
    let state;
    try {
      state = game.settings.get(QA, "downtimeUIState");
    } catch (err) {
      log(`${source}: cannot read downtimeUIState`, err);
      return;
    }
    if (!state?.actors) return log(`${source}: no downtime state (already cleared?)`);
    if (state.restType !== "long") return log(`${source}: ${state.restType ?? "unknown"} rest – crafting only at a long rest`);
    const stamp = state.timestamp ?? JSON.stringify(state.actors);
    if (lastRest === stamp) return;
    lastRest = stamp;

    const choicesOf = actorId => game.users.find(u => !u.isGM && u.character?.id === actorId)?.getFlag(QA, "downtimeChoices");
    const actorsFor = move => quickActionMoveActors(state, choicesOf, move)
      .map(id => game.actors.get(id))
      .filter(a => a?.type === "character");
    const projects = actorsFor(QA_MOVES.project);
    const studies = actorsFor(QA_MOVES.study);
    // Everyone in the rest: other parts of Ferrond (the Rustling's Fear Die) follow every long rest.
    const resting = Object.entries(state.actors)
      .filter(([, gm]) => gm?.included)
      .map(([id]) => game.actors.get(id))
      .filter(a => a?.type === "character");
    if (resting.length) Hooks.callAll(LONG_REST_HOOK, resting);
    log(`${source}: long rest – Work on a Project:`, projects.map(a => a.name), "Study a Blueprint:", studies.map(a => a.name),
      { state, choices: Object.keys(state.actors).map(id => [id, choicesOf(id)]) });
    if (!projects.length && !studies.length) return;
    (async () => {
      for (const actor of new Set([...projects, ...studies])) {
        const update = {};
        if (projects.includes(actor)) update[`${PATH}.rollReady`] = true;
        if (studies.includes(actor)) update[`${PATH}.studyReady`] = true;
        await actor.update(update);
      }
      await readyChat(projects, studies);
    })().catch(err => console.warn(`${MODULE_ID} | Could not mark crafting rolls as ready`, err));
  };

  // 1. The rest card Quick Actions posts (before it clears anything).
  Hooks.on("createChatMessage", (message, options, userId) => {
    if (userId !== game.user.id || !game.user.isGM) return;
    const content = message.content ?? "";
    const longTitle = game.i18n.localize("DAGGERHEART.APPLICATIONS.Downtime.longRest.title");
    const fearLine = game.i18n.localize("DH_QUICKACTIONS.REST.gmEarnsFear");
    if (!content.includes(longTitle) || !content.includes(fearLine)) return;
    if (hasDowntimeState()) grant("rest card");
    else partyLongRest();
  });

  /** The downtime window is in use (it lists the actors) – otherwise the card came from the simple rest window. */
  function hasDowntimeState() {
    try {
      const actors = game.settings.get(QA, "downtimeUIState")?.actors;
      return Boolean(actors && Object.keys(actors).length);
    } catch {
      return false;
    }
  }

  /** The simple rest window: the whole party rests. Only follow-ups of a long rest, no crafting moves. */
  function partyLongRest() {
    const party = game.actors.filter(a => a.type === "character" && a.hasPlayerOwner);
    log("simple rest window: long rest for the party", party.map(a => a.name));
    if (party.length) Hooks.callAll(LONG_REST_HOOK, party);
  }

  // 2. The close signal (still before the state is cleared). userId is the last hook argument.
  const onSetting = (setting, ...rest) => {
    if (setting?.key !== `${QA}.downtimeUIClosed` || rest.at(-1) !== game.user.id) return;
    grant("close signal");
  };
  Hooks.on("updateSetting", onSetting);
  Hooks.on("createSetting", onSetting);
  log("watching its downtime window for Work on a Project.");
}

/* -------------------------------------------- */
/*  The move "Study a Blueprint"                */
/* -------------------------------------------- */

const STUDY_SETTING = "studyMove";

export function registerStudyMoveSetting() {
  game.settings.register(MODULE_ID, STUDY_SETTING, {
    name: "MBF.Settings.StudyMove.Name",
    hint: "MBF.Settings.StudyMove.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => applyStudyMove()
  });
}

/**
 * Adds (or removes) the long-rest move "Study a Blueprint": in Daggerheart's Homebrew rest moves
 * and in the custom moves of "Daggerheart: Quick Actions". Only Ferrond's own entry is touched.
 */
export async function applyStudyMove() {
  if (!game.user.isActiveGM) return;
  const on = game.settings.get(MODULE_ID, STUDY_SETTING);

  const id = CONFIG.DH?.id ?? "daggerheart";
  const key = CONFIG.DH?.SETTINGS?.gameSettings?.Homebrew ?? "Homebrew";
  if (game.settings.settings.has(`${id}.${key}`)) {
    const homebrew = game.settings.get(id, key);
    const data = typeof homebrew?.toObject === "function" ? homebrew.toObject() : foundry.utils.deepClone(homebrew);
    const moves = data?.restMoves?.longRest?.moves;
    if (moves && on && !moves[DH_STUDY_MOVE]) {
      moves[DH_STUDY_MOVE] = {
        name: STUDY_MOVE_LABEL,
        icon: "fa-solid fa-scroll",
        img: `modules/${MODULE_ID}/assets/icons/crafting/bauplan.webp`,
        description: `<p>${L("MBF.Crafting.StudyMoveText")}</p>`,
        actions: {},
        effects: []
      };
      await game.settings.set(id, key, data);
    } else if (moves && !on && moves[DH_STUDY_MOVE]) {
      delete moves[DH_STUDY_MOVE];
      await game.settings.set(id, key, data);
    }
  }

  if (game.modules.get(QA)?.active && game.settings.settings.has(`${QA}.downtimeCustomMoves`)) {
    const list = foundry.utils.deepClone(game.settings.get(QA, "downtimeCustomMoves") ?? []);
    const has = list.some(m => m?.label === STUDY_MOVE_LABEL);
    if (on && !has) await game.settings.set(QA, "downtimeCustomMoves", [...list, { label: STUDY_MOVE_LABEL, restType: "long" }]);
    else if (!on && has) await game.settings.set(QA, "downtimeCustomMoves", list.filter(m => m?.label !== STUDY_MOVE_LABEL));
  }
}
