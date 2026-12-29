import {
  answers,
  banned,
  cover,
  drugs,
  germs,
  perks,
  preferred,
  septic,
} from "./data.js";

export const step = 1 / 60;
export const lanes = 3;
export const maxHearts = 5;
export const lockTime = 9;
export const stunTime = 1.6; // A wrong drug keeps the hands busy this long.
export const cultureTime = 4; // Sepsis germs stay unnamed this long.
export const knownAfter = 3;
const shiftLength = 15; // Patients per hand in endless mode.

/** Small seeded generator, so tests and simulations repeat exactly. */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, rand) {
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

export function createGame(stage, { seed = 1, mastery = {}, known = {} } = {}) {
  const state = {
    stage,
    rand: random(seed),
    mastery: { ...mastery },
    known, // germ id -> how surely this player treats it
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
    escaped: 0,
    exactShots: 0,
    mistakes: {}, // germ id -> count
    caseMistakes: {}, // exact germ and host pairs in this round only
    hostMistakes: {}, // host id -> count
    cures: {}, // germ id -> count
    sure: {}, // germ id -> cures with a preferred drug
    sepsisDone: 0,
    pendingPerk: null,
    finished: null, // "win" | "lose"
    events: [],
  };
  if (stage.endless) dealShift(state);
  return state;
}

/** Up to eight drugs that together answer every germ in the list. */
function handFor(germList, rand) {
  const all = Object.keys(drugs);
  const hand = new Set();
  for (const id of germList) {
    const options = preferred(id, all);
    if (!options.some((drug) => hand.has(drug)))
      hand.add(options[Math.floor(rand() * options.length)]);
  }
  for (const id of shuffle(all, rand)) {
    if (hand.size >= 8) break;
    hand.add(id);
  }
  return all.filter((id) => hand.has(id));
}

export const reviewNeeds = 3; // Fewer weak germs than this is not a review.

/** A short stage made of the germs this player gets wrong most. */
export function reviewStage(weak, seed = 1) {
  const list = Object.keys(germs)
    .filter((id) => weak[id] > 0)
    .sort((a, b) => weak[b] - weak[a])
    .slice(0, 7);
  return {
    title: "오답 복습",
    review: true,
    germs: list,
    hand: handFor(list, random(seed)),
    goal: 20,
    travel: [13, 10],
    gap: [2.8, 1.9],
    hidden: 0,
  };
}

/** Right prescriptions build confidence in a germ; mistakes shake it. */
export function updateKnown(known, state) {
  const next = {};
  for (const id of Object.keys(germs)) {
    const value =
      (Number(known[id]) || 0) +
      (state.sure[id] || 0) -
      2 * (state.mistakes[id] || 0);
    if (value > 0) next[id] = Math.min(9, value);
  }
  return next;
}

/** Mistakes raise a germ's weight; cures wear it down again. */
export function updateWeak(weak, state) {
  const next = {};
  for (const id of Object.keys(germs)) {
    const value =
      (Number(weak[id]) || 0) +
      2 * (state.mistakes[id] || 0) -
      (state.cures[id] || 0);
    if (value > 0) next[id] = Math.min(12, value);
  }
  return next;
}

/** Endless mode: pick germs first, then a hand that can answer all of them. */
function dealShift(state) {
  state.germList = shuffle(Object.keys(germs), state.rand).slice(0, 7);
  for (const g of state.field)
    if (!state.germList.includes(g.germ)) state.germList.push(g.germ);
  state.hand = handFor(state.germList, state.rand);
  // A patient already in the room must stay treatable with the new drugs.
  for (const g of state.field)
    if (!answers(g.germ, state.hand, g.host).length) g.host = null;
  state.bag = [];
  state.events.push({ type: "deal" });
}

// Endless mode keeps speeding up past its listed end point.
const progress = (state) =>
  state.stage.endless
    ? state.spawned / 80
    : Math.min(1, state.spawned / state.stage.goal);
const between = ([from, to], t) => Math.max(to * 0.45, from + (to - from) * t);

/** A host only matters when it rules out a drug that would have worked. */
function pickHost(state, germ) {
  const { stage, rand } = state;
  if (!stage.hosts || state.spawned < 3 || rand() >= stage.hosts.rate)
    return null;
  const fits = stage.hosts.list.filter((host) => {
    const safe = answers(germ, state.hand, host).length;
    return (
      germs[germ].hosts.includes(host) &&
      safe > 0 &&
      safe < answers(germ, state.hand).length
    );
  });
  return fits.length ? fits[Math.floor(rand() * fits.length)] : null;
}

/** Sepsis comes once near the end of a stage, and once per endless shift. */
function sepsisDue(state) {
  const { stage, spawned, sepsisDone } = state;
  if (!stage.sepsis) return false;
  return stage.endless
    ? spawned >= 12 + sepsisDone * 18
    : !sepsisDone && spawned >= stage.goal - 6;
}

function spawnSepsis(state) {
  if (state.field.some((g) => g.y < 0.46)) return false;
  const { rand } = state;
  const list = shuffle(
    state.germList.filter((id) => septic.includes(id)),
    rand,
  ).slice(0, lanes);
  state.sepsisDone++;
  if (list.length < 2) return false; // This shift has no blood infections.
  const speed = 1 / (1.3 * between(state.stage.travel, progress(state)));
  const entries = list.map((germ, lane) => ({
    id: state.nextId++,
    germ,
    lane,
    y: 0,
    hp: 2,
    speed,
    boost: 1,
    host: null,
    hidden: true,
    revealAt: state.time + cultureTime,
    illness: "패혈증",
    look: Math.floor(rand() * 1e6),
  }));
  state.field.push(...entries);
  state.spawned += entries.length;
  state.events.push({ type: "sepsis", entries });
  return true;
}

function spawn(state) {
  if (sepsisDue(state)) return spawnSepsis(state);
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
    host: pickHost(state, germ),
    // Names fade once the player knows the germ, leaving the clinical clues.
    hidden:
      state.spawned > 4 &&
      rand() <
        Math.max(stage.hidden, state.known[germ] >= knownAfter ? 0.7 : 0),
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

function note(state, { germ, host }) {
  state.mistakes[germ] = (state.mistakes[germ] || 0) + 1;
  const id = host ? `${germ}:${host}` : germ;
  state.caseMistakes[id] = (state.caseMistakes[id] || 0) + 1;
}

/** One press hits every germ on screen that the drug covers. */
export function fire(state, id) {
  if (!canFire(state, id) || !state.field.length) return null;
  const target = front(state);
  const kills = [],
    hurts = [],
    angry = [],
    refused = [];
  // Before the culture is back, broad treatment is the right treatment.
  const waiting = (entry) => entry.revealAt > state.time;
  for (const entry of state.field) {
    let power = cover(id, entry.germ);
    if (power && banned(id, entry.host)) {
      refused.push(entry);
      power = 0;
    }
    entry.hp -= power;
    if (entry.hp <= 0) kills.push(entry);
    else if (power) hurts.push(entry);
    else if (germs[entry.germ].volatile && id !== "rest") angry.push(entry);
  }
  for (const entry of hurts) entry.y = Math.max(0, entry.y - 0.16);
  for (const entry of angry) {
    entry.boost = Math.min(2.6, entry.boost * 1.6);
    note(state, entry);
  }
  for (const entry of refused) {
    entry.boost = Math.min(2.6, entry.boost * 1.35);
    state.hostMistakes[entry.host] = (state.hostMistakes[entry.host] || 0) + 1;
    note(state, entry);
  }
  state.field = state.field.filter((entry) => !kills.includes(entry));
  const fits = (entry) =>
    preferred(entry.germ, state.hand, entry.host).includes(id);
  for (const entry of kills) {
    state.cures[entry.germ] = (state.cures[entry.germ] || 0) + 1;
    if (fits(entry)) state.sure[entry.germ] = (state.sure[entry.germ] || 0) + 1;
  }
  state.ready[id] = state.time + cooldown(state, id);
  state.shots++;

  const miss = !kills.length && !hurts.length;
  // Exact: the right drug for at least half of the patients it cured.
  const best = kills.length
    ? preferred(kills[0].germ, state.hand, kills[0].host)[0]
    : null;
  const empirical = kills.filter(waiting).length >= 2;
  const exact =
    !refused.length &&
    (empirical ||
      (kills.length > 0 && kills.filter(fits).length * 2 >= kills.length));
  let points = 0;
  if (miss) {
    state.combo = 0;
    state.stunned = state.time + stunTime;
    if (!angry.includes(target) && !refused.includes(target)) {
      target.boost = Math.min(2.6, target.boost * 1.35);
      note(state, target);
    }
  } else if (kills.length) {
    if (refused.length) state.combo = 0;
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

  const factor = miss ? 1.8 : exact ? 0.45 : 2;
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
    refused,
    empirical,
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
    state.escaped++;
    state.hearts--;
    state.combo = 0;
    note(state, entry);
    state.events.push({ type: "hurt", entry });
  }
  if (state.hearts <= 0) {
    state.finished = "lose";
    return;
  }
  const cultured = state.field.filter(
    (g) => g.hidden && g.revealAt <= state.time,
  );
  for (const entry of cultured) entry.hidden = false;
  if (cultured.length)
    state.events.push({ type: "culture", entries: cultured });
  state.spawnIn -= step;
  // Never leave the room empty for long.
  if (!state.field.length) state.spawnIn = Math.min(state.spawnIn, 0.5);
  if (state.spawnIn <= 0 && spawn(state))
    state.spawnIn = between(state.stage.gap, progress(state));
}

export const accuracy = (state) =>
  state.shots ? state.goodShots / state.shots : 0;

/** Share of cures done with a first-line drug. */
export const precision = (state) =>
  state.goodShots ? state.exactShots / state.goodShots : 0;

// Solve (exact + n) / (good + n) >= 7 / 10 without rounding the display.
export function exactNeeded({ goodShots, exactShots }) {
  return goodShots
    ? Math.max(0, Math.ceil((7 * goodShots - 10 * exactShots) / 3))
    : 1;
}

/** One star each for surviving, for keeping 3 hearts, and for first-line drugs. */
export function stars(state) {
  if (state.finished !== "win") return 0;
  return 1 + (state.hearts >= 3) + (exactNeeded(state) === 0);
}
