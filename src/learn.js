import { grade, items, tested } from "./cases.js";
import { drugs } from "./data.js";
import { random, shuffle } from "./game.js";

const day = 24 * 60 * 60 * 1000;
const waits = [1, 7, 21, 60]; // Days until the next review.
const gap = 4; // A missed case returns after about this many others.
export const retestDays = 7;

const midnight = (now, days) => {
  const date = new Date(now);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + days,
  ).getTime();
};

/** A drill asks each item until it was answered right `need` times. */
export function createDrill(fresh, review = [], seed = 1) {
  const rand = random(seed);
  return {
    queue: [...shuffle(fresh, rand), ...shuffle(review, rand)],
    left: Object.fromEntries([
      ...fresh.map((id) => [id, 2]),
      ...review.map((id) => [id, 1]),
    ]),
    asked: {},
    missed: {}, // Items that were wrong at least once.
    total: fresh.length * 2 + review.length,
    full: false,
    turn: Math.floor(rand() * 2),
  };
}

/** Reject just this unit if its cases changed or its saved queue is damaged. */
export function readDrill(value, fresh, maxReview = 4) {
  if (
    !value ||
    !Array.isArray(value.queue) ||
    !value.queue.length ||
    ![0, 1].includes(value.turn)
  )
    return null;
  const { queue, left, asked, missed, turn } = value;
  if (
    ![left, asked, missed].every(
      (map) => map && typeof map === "object" && !Array.isArray(map),
    )
  )
    return null;
  const ids = Object.keys(left);
  const pending = new Set(queue);
  if (
    pending.size !== queue.length ||
    ids.length > fresh.length + maxReview ||
    !fresh.every((id) => Object.hasOwn(left, id)) ||
    !queue.every((id) => typeof id === "string" && Object.hasOwn(left, id)) ||
    !ids.every(
      (id) =>
        Object.hasOwn(items, id) &&
        [0, 1, 2].includes(left[id]) &&
        pending.has(id) === left[id] > 0 &&
        (left[id] > 0 || asked[id] > 0),
    ) ||
    !Object.entries(asked).every(
      ([id, n]) =>
        Object.hasOwn(left, id) &&
        Number.isSafeInteger(n) &&
        n >= 1 &&
        n < 1000000,
    ) ||
    !Object.keys(missed).every(
      (id) => Object.hasOwn(asked, id) && missed[id] === true,
    )
  )
    return null;
  return {
    queue,
    left,
    asked,
    missed,
    total: fresh.length + ids.length,
    turn,
    full: value.full === true,
  };
}

export function question(drill) {
  const id = drill.queue[0];
  if (!id) return null;
  const cases = items[id].learn;
  return {
    id,
    text: cases[(drill.turn + (drill.asked[id] || 0)) % cases.length],
  };
}

/** Grades the front case. `done` tells that this item is finished. */
export function answer(drill, drug) {
  const id = drill.queue.shift();
  const result = grade(id, drug);
  drill.asked[id] = (drill.asked[id] || 0) + 1;
  if (result === "first") drill.left[id]--;
  else {
    drill.missed[id] = true;
    // Seeing the answer is not knowing it: ask again, twice for weak items.
    drill.left[id] = Math.min(2, drill.left[id] + 1);
  }
  const done = drill.left[id] <= 0;
  if (!done) drill.queue.splice(gap, 0, id);
  return { id, result, done, ok: !drill.missed[id] };
}

export const remaining = (drill) =>
  drill.queue.reduce((sum, id) => sum + drill.left[id], 0);

/** Moves an item to its next review day, or back to tomorrow if it was missed. */
export function remember(memory, id, ok, now) {
  const old = memory[id];
  const level =
    ok &&
    Number.isInteger(old?.level) &&
    old.level >= 0 &&
    old.level < waits.length
      ? Math.min(waits.length - 1, old.level + 1)
      : 0;
  return { ...memory, [id]: { level, due: midnight(now, waits[level]) } };
}

export const dueItems = (memory, now) =>
  Object.keys(items)
    .filter((id) => Number.isFinite(memory[id]?.due) && memory[id].due <= now)
    .sort((a, b) => memory[a].due - memory[b].due);

/** Fold overdue work into today's pile. Use local calendar dates, just like remember(). */
export function reviewDays(memory, now) {
  const days = new Map();
  for (const id of Object.keys(items)) {
    const due = memory[id]?.due;
    if (!Number.isFinite(due) || due <= now) continue;
    const date = midnight(due, 0);
    if (!Number.isFinite(date)) continue;
    if (!days.has(date)) days.set(date, []);
    days.get(date).push(id);
  }
  return [...days].sort(([a], [b]) => a - b);
}

export function pendingReview(course, now) {
  const draft = readDrill(course.review, [], 20);
  if (!draft) return null;
  const due = new Set(dueItems(course.memory, now));
  return draft.queue.every((id) => due.has(id)) ? draft : null;
}

/** Earlier items to mix into a new unit: the ones missed in play come first. */
export function warmups(memory, weak, skip, count = 4) {
  const score = (id) => weak[items[id].germ] || 0;
  return Object.keys(items)
    .filter((id) => memory[id] && !skip.includes(id))
    .sort((a, b) => score(b) - score(a) || memory[a].level - memory[b].level)
    .slice(0, count);
}

export const testNames = ["pre", "post", "week"];

/** Same twenty items in each test, new cases, new order. */
export function createTest(name, seed = 1) {
  const form = testNames.indexOf(name);
  return shuffle(tested, random(seed)).map((id) => ({
    id,
    text: items[id].test[form],
  }));
}

/** Resume only if the answers still match the same test and case order. */
export function readTest(draft) {
  if (!testNames.includes(draft?.name) || !Number.isSafeInteger(draft.seed))
    return null;
  const { answers, name, seed } = draft;
  if (
    !Array.isArray(answers) ||
    !answers.length ||
    answers.length >= tested.length
  )
    return null;
  const list = createTest(name, seed);
  if (
    !answers.every(
      (a, i) =>
        a?.id === list[i].id &&
        typeof a.drug === "string" &&
        Object.hasOwn(drugs, a.drug),
    )
  )
    return null;
  return {
    name,
    seed,
    answers: answers.map(({ drug }, i) => ({ ...list[i], drug })),
  };
}

/** Only a first-line drug scores. */
export const scoreTest = (answers) =>
  answers.filter(({ id, drug }) => grade(id, drug) === "first").length;

export const retestAt = (at) => midnight(at, retestDays);

/** The one thing the course offers next. */
export function nextStep(course, starsOf, stageCount, now) {
  const { tests, learned, memory } = course;
  if (tests.post && !tests.week && now >= retestAt(tests.post.at))
    return { type: "test", name: "week" };
  if (!tests.pre && !learned.some(Boolean))
    return { type: "test", name: "pre" };
  const due = dueItems(memory, now);
  if (due.length) return { type: "review", ids: due.slice(0, 20) };
  for (let i = 0; i < stageCount; i++) {
    if (!learned[i]) return { type: "learn", unit: i };
    if (!starsOf(i)) return { type: "play", unit: i };
  }
  if (!tests.post) return { type: "test", name: "post" };
  return { type: "rest", at: tests.week ? null : retestAt(tests.post.at) };
}
