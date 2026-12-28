import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanNext, newestLines, nextId, openProjects, splitBench } from "../scripts/next-step-rules.mjs";

const craft = (...actors) => ({ kind: "project", actors });
const install = (key, actor) => ({ kind: "install", actors: [actor], key });

test("the flag of a chat line is cleaned", () => {
  assert.deepEqual(cleanNext(undefined), []);
  assert.deepEqual(cleanNext([null, { kind: "dance", actors: ["a"] }, { kind: "project" }]), []);
  assert.deepEqual(cleanNext([{ kind: "install", actors: ["a"], key: "kick", other: 1 }]), [install("kick", "a")]);
});

test("only the newest line of a character and kind has the buttons", () => {
  const newest = newestLines([
    { id: "rest1", next: [craft("mara", "oren")] },
    { id: "rustling", next: [{ kind: "rustling", actors: ["mara"] }] },
    { id: "plain" },
    { id: "progress", next: [craft("mara")] }
  ]);
  assert.equal(newest.get(nextId(craft(), "mara")), "progress");
  assert.equal(newest.get(nextId(craft(), "oren")), "rest1");
  assert.equal(newest.get(nextId({ kind: "rustling" }, "mara")), "rustling");
});

test("two finished pieces keep their own Install button", () => {
  const newest = newestLines([{ id: "one", next: [install("kick", "mara")] }, { id: "two", next: [install("force", "mara")] }]);
  assert.equal(newest.get(nextId(install("kick"), "mara")), "one");
  assert.equal(newest.get(nextId(install("force"), "mara")), "two");
});

test("a ready roll can go to every open project, nearly finished ones first", () => {
  const list = openProjects({
    a: { key: "x", progress: 3, start: 3, nr: 2 },
    b: { key: "y", progress: 0, start: 1, nr: 1, done: true },
    c: { key: "z", progress: 1, start: 3, nr: 4 },
    d: { key: "w", progress: 1, start: 2, nr: 3 }
  });
  assert.deepEqual(list.map(p => p.id), ["d", "c", "a"]);
  assert.deepEqual(openProjects(undefined), []);
});

test("one project lies on the bench: the chosen one, else the nearest to done", () => {
  const projects = {
    a: { key: "x", progress: 3, start: 3, nr: 2 },
    b: { key: "y", progress: 0, start: 1, nr: 1, done: true },
    c: { key: "z", progress: 1, start: 3, nr: 4 },
    d: { key: "w", progress: 0, start: 2, nr: 5, done: true }
  };
  const ids = list => list.map(p => p.id);
  let s = splitBench(projects);
  assert.equal(s.bench.id, "c");
  assert.deepEqual([ids(s.waiting), ids(s.finished)], [["a"], ["d", "b"]]);
  s = splitBench(projects, "a");
  assert.equal(s.bench.id, "a");
  assert.deepEqual(ids(s.waiting), ["c"]);
  // the chosen one got finished: the next one moves up
  assert.equal(splitBench(projects, "b").bench.id, "c");
  assert.deepEqual(splitBench(undefined), { bench: null, waiting: [], finished: [] });
});

test("a line for two moves keeps both, a later line takes over only its own", () => {
  const newest = newestLines([
    { id: "rest", next: [craft("mara"), { kind: "study", actors: ["mara"] }] },
    { id: "started", next: [craft("mara")] }
  ]);
  assert.equal(newest.get(nextId(craft(), "mara")), "started");
  assert.equal(newest.get(nextId({ kind: "study" }, "mara")), "rest");
});
