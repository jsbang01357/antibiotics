import { answers, cover, drugs, germs, perks } from "./data.js";

export const step = 1 / 60;
export const lanes = 3;
export const maxHearts = 5;
export const lockTime = 9;
export const stunTime = 1.6; // A wrong drug keeps the hands busy this long.
const shiftLength = 15; // Patients per hand in endless mode.

/** Small seeded generator, so tests and simulations repeat exactly. */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rand) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** mastery: correct uses per drug from earlier runs. */
export const masteryLevel = (uses = 0) =>
  1 + [5, 15, 40, 80].filter((need) => uses >= need).length;

export function createGame(stage, { seed = 1, mastery = {} } = {}) {
  const state = {
    stage,
    rand: random(seed),
    mastery: { ...mastery },
    time: 0,
    hand: [...stage.hand],
    germList: [...stage.germs],
    bag: [],
    field: [],
    nextId: 1,
    spawnIn: 0.8,
    spawned: 0,
    cured: 0,
    hearts: maxHearts,
    gauge: 0,
    ready: {}, // drug id -> time when it can fire again
    locked: {}, // drug id -> time when resistance fades
    perks: {},
    stunned: 0, // time when the doctor can prescribe again
    combo: 0,
    maxCombo: 0,
    score: 0,
    shots: 0,
    goodShots: 0,
    exactShots: 0,
    mistakes: {}, // germ id -> count
    pendingPerk: null,
    finished: null, // "win" | "lose"
    events: [],
  };
  if (stage.endless) dealShift(state);
  return state;
}

/** Endless mode: pick germs first, then a hand that can answer all of them. */
function dealShift(state) {
  state.germList = shuffle(Object.keys(germs), state.rand).slice(0, 7);
  for (const g of state.field)
    if (!state.germList.includes(g.germ)) state.germList.push(g.germ);
  const all = Object.keys(drugs);
  const hand = new Set();
  for (const id of state.germList) {
    const options = answers(id, all).slice(0, 3);
    if (!options.some((drug) => hand.has(drug)))
      hand.add(options[Math.floor(state.rand() * options.length)]);
  }
  for (const id of shuffle(all, state.rand)) {
    if (hand.size >= 8) break;
    hand.add(id);
  }
  state.hand = all.filter((id) => hand.has(id));
  state.bag = [];
  state.events.push({ type: "deal" });
}

// Endless mode keeps speeding up past its listed end point.
const progress = (state) =>
  state.stage.endless
    ? state.spawned / 80
    : Math.min(1, state.spawned / state.stage.goal);
const between = ([from, to], t) => Math.max(to * 0.45, from + (to - from) * t);

function spawn(state) {
  const { stage, rand } = state;
  const open = [...Array(lanes).keys()].filter(
    (lane) => !state.field.some((g) => g.lane === lane && g.y < 0.46),
  );
  if (!open.length) return false;
  if (!state.bag.length) {
    // New germs join one at a time, each with a short solo introduction.
    const known = stage.endless
      ? state.germList
      : state.germList.slice(0, 2 + Math.floor(state.spawned / 2));
    state.bag = shuffle(known, rand);
  }
  const germ = state.bag.pop();
  const cases = germs[germ].cases;
  const entry = {
    id: state.nextId++,
    germ,
    lane: open[Math.floor(rand() * open.length)],
    y: 0,
    hp: 2,
    speed: 1 / between(stage.travel, progress(state)),
    boost: 1,
    hidden: rand() < stage.hidden && state.spawned > 4,
    illness: cases[Math.floor(rand() * cases.length)],
    look: Math.floor(rand() * 1e6),
  };
  state.field.push(entry);
  state.spawned++;
  state.events.push({ type: "spawn", entry });
  return true;
}

export const front = (state) =>
  state.field.reduce((a, b) => (a && a.y >= b.y ? a : b), null);

export function cooldown(state, id) {
  const base = 0.7 + drugs[id].cost * 0.085;
  const level = masteryLevel(state.mastery[id]);
  return base * (1 - 0.06 * (level - 1)) * 0.75 ** (state.perks.dose || 0);
}

export const canFire = (state, id) =>
  !state.finished &&
  !state.pendingPerk &&
  state.stunned <= state.time &&
  state.hand.includes(id) &&
  (state.ready[id] || 0) <= state.time &&
  (state.locked[id] || 0) <= state.time;

function note(state, germ) {
  state.mistakes[germ] = (state.mistakes[germ] || 0) + 1;
}

/** One press hits every germ on screen that the drug covers. */
export function fire(state, id) {
  if (!canFire(state, id) || !state.field.length) return null;
  const target = front(state);
  const kills = [],
    hurts = [],
    angry = [];
  for (const entry of state.field) {
    const power = cover(id, entry.germ);
    entry.hp -= power;
    if (entry.hp <= 0) kills.push(entry);
    else if (power) hurts.push(entry);
    else if (germs[entry.germ].volatile && id !== "rest") angry.push(entry);
  }
  for (const entry of hurts) entry.y = Math.max(0, entry.y - 0.16);
  for (const entry of angry) {
    entry.boost = Math.min(2.6, entry.boost * 1.6);
    note(state, entry.germ);
  }
  state.field = state.field.filter((entry) => !kills.includes(entry));
  state.ready[id] = state.time + cooldown(state, id);
  state.shots++;

  const miss = !kills.length && !hurts.length;
  // Exact: no narrower drug in the hand kills the same germs.
  const best = kills.length
    ? state.hand
        .filter((d) => kills.every((k) => cover(d, k.germ) === 2))
        .sort((a, b) => drugs[a].cost - drugs[b].cost)[0]
    : null;
  const exact = best === id;
  let points = 0;
  if (miss) {
    state.combo = 0;
    state.stunned = state.time + stunTime;
    if (!angry.includes(target)) {
      target.boost = Math.min(2.6, target.boost * 1.35);
      note(state, target.germ);
    }
  } else if (kills.length) {
    state.goodShots++;
    state.mastery[id] = (state.mastery[id] || 0) + 1;
    if (exact) {
      state.exactShots++;
      state.combo++;
      state.maxCombo = Math.max(state.maxCombo, state.combo);
    }
    points = Math.round(
      (100 * kills.length + 60 * (kills.length - 1) + (exact ? 50 : 0)) *
        (1 + Math.min(state.combo, 10) * 0.1),
    );
    state.score += points;
    state.cured += kills.length;
  }

  const factor = miss ? 1.8 : exact ? 0.45 : 1.6;
  state.gauge += drugs[id].cost * factor * 0.7 ** (state.perks.steward || 0);
  let resisted = false;
  if (state.gauge >= 100) {
    resisted = true;
    state.gauge = 40;
    state.combo = 0;
    state.locked[id] = state.time + lockTime;
    state.hearts--;
  }
  const result = {
    type: "fire",
    drug: id,
    target,
    kills,
    hurts,
    angry,
    miss,
    exact,
    best,
    points,
    resisted,
  };
  state.events.push(result);

  const { stage } = state;
  if (!stage.endless && state.cured >= stage.goal) state.finished = "win";
  else if (state.hearts <= 0) state.finished = "lose";
  else if (stage.endless) {
    const shift = Math.floor(state.cured / shiftLength);
    if (shift > (state.shift || 0)) {
      state.shift = shift;
      dealShift(state);
      offerPerk(state);
    }
  } else if (state.cured < stage.goal) {
    const due = [1 / 3, 2 / 3].filter((p) => state.cured >= stage.goal * p);
    if (due.length > (state.shift || 0)) {
      state.shift = due.length;
      offerPerk(state);
    }
  }
  return result;
}

function offerPerk(state) {
  const useful = perks.filter(
    (perk) =>
      (perk.id !== "culture" || !state.perks.culture) &&
      (perk.id !== "gown" || state.hearts < maxHearts),
  );
  state.pendingPerk = shuffle(useful, state.rand).slice(0, 3);
}

export function choosePerk(state, id) {
  if (!state.pendingPerk?.some((perk) => perk.id === id)) return;
  state.perks[id] = (state.perks[id] || 0) + 1;
  if (id === "gown") state.hearts = Math.min(maxHearts, state.hearts + 2);
  state.pendingPerk = null;
}

export function tick(state) {
  if (state.finished || state.pendingPerk) return;
  state.time += step;
  state.gauge = Math.max(0, state.gauge - 0.8 * step);
  const slow = 0.88 ** (state.perks.wash || 0);
  for (const entry of state.field)
    entry.y += entry.speed * entry.boost * slow * step;
  for (const entry of state.field.filter((g) => g.y >= 1)) {
    state.field.splice(state.field.indexOf(entry), 1);
    state.hearts--;
    state.combo = 0;
    note(state, entry.germ);
    state.events.push({ type: "hurt", entry });
  }
  if (state.hearts <= 0) {
    state.finished = "lose";
    return;
  }
  state.spawnIn -= step;
  // Never leave the room empty for long.
  if (!state.field.length) state.spawnIn = Math.min(state.spawnIn, 0.5);
  if (state.spawnIn <= 0 && spawn(state))
    state.spawnIn = between(state.stage.gap, progress(state));
}

export const accuracy = (state) =>
  state.shots ? state.goodShots / state.shots : 0;

/** Share of cures done with the narrowest drug that fits. */
export const precision = (state) =>
  state.goodShots ? state.exactShots / state.goodShots : 0;

/** One star each for surviving, for keeping 3 hearts, and for narrow drugs. */
export function stars(state) {
  if (state.finished !== "win") return 0;
  return 1 + (state.hearts >= 3) + (precision(state) >= 0.7);
}
