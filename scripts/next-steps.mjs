/**
 * Next steps in the chat: a line that says something is due also has the button for it.
 * The buttons are drawn from the character's state (nothing due – no button) and follow it live.
 *
 * Who sees them: whoever owns the character. The GM only while no player of that character is
 * online – the roll belongs to the player.
 */
import { MODULE_ID } from "./data.mjs";
import { esc } from "./gm.mjs";
import { canAdvance } from "./rustling-rules.mjs";
import { rustlingState, isRustling, fearDieDue, rollFearDie, advanceStage, RUSTLING_HOOK } from "./rustling.mjs";
import { craftingState, rollProject, designRecipe, disassemblyKey } from "./crafting.mjs";
import { recipe, canStudy } from "./crafting-rules.mjs";
import { blueprintKeys, craftedKeyOf } from "./crafted-items.mjs";
import { customEntries, customKey, designDC } from "./custom-store.mjs";
import { CUSTOM_HOOK } from "./custom-crafting.mjs";
import { augmentKeyOf } from "./augments.mjs";
import { isIkonis, slotCount, installedKeys, canTakeAnother } from "./ikonis.mjs";
import { installedPart } from "./armor-parts.mjs";
import { openWorkbench } from "./workbench.mjs";
import { run } from "./rustling-window.mjs";
import { cleanNext, nextId, newestLines, openProjects } from "./next-step-rules.mjs";

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);
/** More open projects than this: the workbench shows them all. */
const MAX_PROJECTS = 3;

/* -------------------------------------------- */
/*  What is due                                 */
/* -------------------------------------------- */

const workbench = (actor, view, minor) => ({
  icon: "fa-screwdriver-wrench", label: L("MBF.Overview.OpenWorkbench"), minor, act: () => openWorkbench(actor, view)
});

/** Each step: { icon, label, detail?, minor?, act }. */
const STEPS = {
  rustling(actor) {
    if (!isRustling(actor)) return [];
    const s = rustlingState(actor);
    if (canAdvance(s)) return [{ icon: "fa-angles-up", label: F("MBF.Rustling.AdvanceTo", { n: s.stage + 1 }), act: () => advanceStage(actor) }];
    if (fearDieDue(actor)) return [{ icon: "fa-dice-d12", label: L("MBF.Rustling.RollFearDie"), act: () => rollFearDie(actor) }];
    return [];
  },

  project(actor) {
    const state = craftingState(actor);
    if (!state.rollReady) return [];
    const projects = openProjects(state.projects).filter(p => recipe(p.key));
    const steps = projects.slice(0, MAX_PROJECTS).map(p => ({
      icon: "fa-dice-d12", label: L("MBF.UI.RollFinesse"), act: () => rollProject(actor, p.id),
      detail: `${recipe(p.key).name} · ${F("MBF.UI.Ticked", { done: p.start - p.progress, start: p.start })}`
    }));
    // The roll can also start something new or go into consumables.
    return [...steps, workbench(actor, projects.length ? "overview" : "build", projects.length > 0)];
  },

  study(actor) {
    if (!craftingState(actor).studyReady) return [];
    const known = blueprintKeys(actor);
    const steps = [];
    for (const e of Object.values(customEntries())) {
      const key = customKey(e.id);
      const r = e.actorId === actor.id && e.status === "approved" && !known.has(key) ? recipe(key) : null;
      if (r) steps.push({ icon: "fa-dice-d12", label: L("MBF.Next.RollKnowledge"), detail: `${r.name} · ${L("MBF.Crafting.Difficulty")} ${designDC(r)}`, act: () => designRecipe(actor, key) });
    }
    const hasPiece = actor.items.some(i => {
      const key = disassemblyKey(i);
      return key && canStudy(recipe(key)) && !known.has(key);
    });
    if (hasPiece) steps.push({ icon: "fa-scroll", label: L("MBF.Next.StudyPiece"), act: () => openWorkbench(actor, "takeApart") });
    return steps.length ? steps : [workbench(actor, "design", false)];
  },

  install(actor, key) {
    const r = recipe(key);
    const step = view => [{ icon: "fa-wrench", label: L("MBF.UI.Install"), detail: r.name, act: () => openWorkbench(actor, view) }];
    if (r?.type === "augment") {
      const fits = actor.items.some(i => augmentKeyOf(i) === key)
        && actor.items.some(w => w.type === "weapon" && isIkonis(w) && installedKeys(w).length < slotCount(w) && canTakeAnother(w, key));
      return fits ? step("ikonis") : [];
    }
    if (r?.type === "armorPart") {
      const fits = actor.items.some(i => i.type === "loot" && craftedKeyOf(i) === key)
        && actor.items.some(a => a.type === "armor" && !installedPart(a));
      return fits ? step("armor") : [];
    }
    return [];
  }
};

/* -------------------------------------------- */
/*  Drawing them                                */
/* -------------------------------------------- */

function mayAct(actor) {
  if (!actor?.isOwner || actor.type !== "character") return false;
  return !game.user.isGM || !game.users.some(u => u.active && !u.isGM && actor.testUserPermission(u, "OWNER"));
}

let cache = { size: -1, last: null, newest: new Map() };

function newest() {
  const last = game.messages.contents.at(-1)?.id ?? null;
  if (cache.size !== game.messages.size || cache.last !== last) {
    const lines = game.messages.contents.map(m => ({ id: m.id, next: m.getFlag(MODULE_ID, "next") }));
    cache = { size: game.messages.size, last, newest: newestLines(lines) };
  }
  return cache.newest;
}

/** A button in a chat line, in the kit's look. */
function chatButton({ icon, label, detail, minor }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `mb-btn${minor ? " is-ghost is-small" : ""}`;
  button.innerHTML = `${icon ? `<i class="fa-solid ${icon}"></i>` : ""}<span>${esc(label)}${detail ? `<small>${esc(detail)}</small>` : ""}</span>`;
  return button;
}

function fill(box) {
  if (box.dataset.busy) return; // a roll dialog is open
  const message = game.messages.get(box.dataset.message);
  const latest = newest();
  const buttons = [];
  const seen = new Set();
  for (const n of cleanNext(message?.getFlag(MODULE_ID, "next"))) {
    const actors = n.actors.filter(id => latest.get(nextId(n, id)) === message.id).map(id => game.actors.get(id)).filter(mayAct);
    for (const actor of actors) {
      for (const step of STEPS[n.kind](actor, n.key)) {
        // One line for several characters: say whose roll it is, and only the rolls – no extra ways to the workbench.
        const several = n.actors.length > 1;
        if (several && step.minor) continue;
        const detail = several ? [actor.name, step.detail].filter(Boolean).join(" · ") : step.detail;
        const same = `${actor.id} ${step.label} ${step.detail ?? ""}`;
        if (seen.has(same)) continue;
        seen.add(same);
        const button = chatButton({ ...step, detail });
        button.addEventListener("click", async event => {
          event.preventDefault();
          box.dataset.busy = "1";
          box.querySelectorAll("button").forEach(b => (b.disabled = true));
          await run(step.act);
          delete box.dataset.busy;
          fill(box); // done: the state decides what is left; dialog closed: the buttons are back
        });
        buttons.push(button);
      }
    }
  }
  box.replaceChildren(...buttons);
  box.hidden = !buttons.length;
}

/** renderChatMessageHTML: the place for the buttons at the end of the line. */
export function renderNextSteps(message, html) {
  const next = cleanNext(message.getFlag(MODULE_ID, "next"));
  const content = html.querySelector(".message-content");
  if (!next.length || !content || content.querySelector(".mbf-next")) return;
  const box = document.createElement("div");
  box.className = `mbf-ui mbf-next${next.some(n => n.kind === "rustling") ? " mbf-rustling" : ""}`;
  box.dataset.message = message.id;
  content.append(box);
  fill(box);
}

/** The buttons follow the characters, the chat and who is online. */
export function registerNextSteps() {
  const refresh = foundry.utils.debounce(() => document.querySelectorAll(".mbf-next[data-message]").forEach(fill), 50);
  const hooks = [
    "updateActor", "createItem", "updateItem", "deleteItem", "createChatMessage", "deleteChatMessage", "userConnected",
    RUSTLING_HOOK, CUSTOM_HOOK
  ];
  for (const hook of hooks) Hooks.on(hook, () => refresh());
}
