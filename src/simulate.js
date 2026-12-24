// Bots play every stage. Run with `npm run simulate`.
import { answers, endless, preferred, stages } from "./data.js";
import {
  canFire,
  choosePerk,
  createGame,
  fire,
  front,
  stars,
  step,
  tick,
} from "./game.js";

/** First-line drug, or any other that works while that one reloads. */
const knows = (s, t) =>
  [
    ...preferred(t.germ, s.hand, t.host),
    ...answers(t.germ, s.hand, t.host),
  ].find((d) => canFire(s, d));

const bots = {
  // Knows the first-line drugs.
  expert: {
    wait: 1.3,
    pick: (s, t) => knows(s, t),
  },
  // Knows about three quarters of the table and thinks longer.
  student: {
    wait: 1.9,
    pick: (s, t, r) =>
      r() < 0.75 ? knows(s, t) : s.hand[Math.floor(r() * s.hand.length)],
  },
  // Always reaches for the broadest drug that works.
  broad: {
    wait: 1.3,
    pick: (s, t) =>
      answers(t.germ, s.hand, t.host)
        .reverse()
        .find((d) => canFire(s, d)),
  },
  // Presses anything.
  guess: {
    wait: 0.9,
    pick: (s, t, r) => s.hand[Math.floor(r() * s.hand.length)],
  },
};

export function play(stage, name, seed) {
  const bot = bots[name];
  const state = createGame(stage, { seed });
  let n = seed * 7919 + 1;
  const rand = () => (n = (n * 48271) % 2147483647) / 2147483647;
  let think = bot.wait;
  while (!state.finished && state.time < 900) {
    if (state.pendingPerk) choosePerk(state, state.pendingPerk[0].id);
    tick(state);
    state.events.length = 0;
    const target = front(state);
    think = target ? think - step : bot.wait;
    if (target && think <= 0) {
      const drug = bot.pick(state, target, rand);
      if (drug && fire(state, drug)) think = bot.wait;
    }
  }
  return state;
}

export function survey(stage, name, runs = 60) {
  const games = Array.from({ length: runs }, (_, i) =>
    play(stage, name, i + 1),
  );
  const mean = (f) => games.reduce((sum, g) => sum + f(g), 0) / runs;
  return {
    wins: Math.round(mean((g) => (g.finished === "win" ? 100 : 0))),
    seconds: Math.round(mean((g) => g.time)),
    hearts: +mean((g) => g.hearts).toFixed(1),
    stars: +mean(stars).toFixed(1),
    cured: Math.round(mean((g) => g.cured)),
  };
}

if (process.argv[1]?.endsWith("simulate.js")) {
  for (const name of Object.keys(bots)) {
    console.log("\n" + name);
    console.table(
      [...stages, endless].map((s) => ({ stage: s.title, ...survey(s, name) })),
    );
  }
}
