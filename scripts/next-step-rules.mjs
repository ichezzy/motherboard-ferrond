/**
 * Next steps in the chat – the pure part (no Foundry).
 *
 * A chat line that moves something along carries the flag
 *   next: [{ kind, actors: [<actor id>], key? }]
 *   kind "rustling" – the Rustling's next step (Advance, Fear Die)
 *   kind "project"  – a crafting roll that is ready (Finesse)
 *   kind "study"    – a study roll that is ready (Knowledge: a design or a piece)
 *   kind "install"  – a finished piece (key = its recipe) that can go into a weapon or an armor
 * The flag never says that something is due: that is read from the character when the line is drawn.
 */
export const NEXT_KINDS = ["rustling", "project", "study", "install"];

/** The flag as stored, cleaned. */
export function cleanNext(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(n => n && NEXT_KINDS.includes(n.kind) && Array.isArray(n.actors))
    .map(n => ({ kind: n.kind, actors: n.actors.map(String), ...(n.key ? { key: String(n.key) } : {}) }));
}

export const nextId = (n, actorId) => `${n.kind}:${n.key ?? ""}:${actorId}`;

/**
 * Only the newest line per character and kind shows its buttons, so an old card never wakes up again
 * at the next long rest. lines = [{ id, next }] in the order they were posted → Map(nextId → line id).
 */
export function newestLines(lines) {
  const newest = new Map();
  for (const line of lines) {
    for (const n of cleanNext(line.next)) for (const actorId of n.actors) newest.set(nextId(n, actorId), line.id);
  }
  return newest;
}

/**
 * The workbench's bench: one project to work on – the chosen one, else the nearest to done. The
 * other open ones wait, finished ones lie beside it (newest first).
 */
export function splitBench(projects, chosen) {
  const open = openProjects(projects);
  const bench = open.find(p => p.id === chosen) ?? open[0] ?? null;
  const finished = Object.entries(projects ?? {})
    .filter(([, p]) => p?.done)
    .map(([id, p]) => ({ id, ...p }))
    .sort((a, b) => (b.nr ?? 0) - (a.nr ?? 0));
  return { bench, waiting: open.filter(p => p !== bench), finished };
}

/** The projects a ready roll can go to: open ones, nearly finished first. */
export function openProjects(projects) {
  return Object.entries(projects ?? {})
    .filter(([, p]) => p && !p.done)
    .map(([id, p]) => ({ id, ...p }))
    .sort((a, b) => a.progress - b.progress || (a.nr ?? 0) - (b.nr ?? 0));
}
