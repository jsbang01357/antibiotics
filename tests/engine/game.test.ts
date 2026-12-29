import { describe, expect, it } from "vitest";
// @ts-expect-error The game is plain JavaScript.
import {
  answers,
  hosts,
  cover,
  drugs,
  germs,
  stages,
  endless,
} from "../../src/data.js";
// @ts-expect-error The game is plain JavaScript.
import * as game from "../../src/game.js";
// @ts-expect-error The game is plain JavaScript.
import { play, survey } from "../../src/simulate.js";

/** A running game with exactly these germs on screen; the first is in front. */
function field(ids: string[], hand: string[]) {
  const state = game.createGame({ ...stages[0], hand, goal: 99 });
  state.spawnIn = 999;
  state.field = ids.map((germ, i) => ({
    id: i + 1,
    germ,
    lane: i % 3,
    y: 0.6 - i * 0.1,
    hp: 2,
    speed: 0.05,
    boost: 1,
  }));
  return state;
}

describe("spectrum table", () => {
  it("only names known drugs, never twice for one germ", () => {
    for (const [id, germ] of Object.entries<any>(germs)) {
      const all = [...germ.works, ...germ.weak];
      expect(new Set(all).size, id).toBe(all.length);
      for (const drug of all)
        expect(drugs[drug], `${id}: ${drug}`).toBeTruthy();
    }
  });

  // Facts stated in the study material. A failure here teaches something wrong.
  it.each([
    ["mssa", "naf cefaz", "penG amox"],
    ["mrsa", "vanc lzd", "naf cefaz ctx cefep ptz mero"],
    ["vre", "lzd", "vanc amox"],
    ["entero", "amox vanc", "cefaz ctx cefep mero"],
    ["listeria", "amox", "cefaz ctx cefep"],
    ["pseudo", "ptz cefep mero cipro levo gent", "ctx cefaz amc vanc"],
    ["esbl", "mero", "cefaz ctx cefep amc"],
    ["kleb", "ctx", "amox"],
    ["myco", "azi doxy levo", "penG amox ctx mero vanc"],
    ["legio", "azi levo", "amox ctx mero"],
    ["chla", "doxy azi", "ctx penG"],
    ["gono", "ctx", "doxy penG"],
    ["syph", "penG doxy", "vanc"],
    ["campy", "azi", "cipro ctx amox"],
    ["cdiff", "vanc metro", "clinda ctx cipro"],
    ["bfrag", "metro ptz mero", "ctx cefaz cipro"],
    ["oral", "clinda", "gent"],
    ["pcp", "tmp", "vanc mero"],
    ["cold", "rest", "amox azi"],
    ["stec", "rest", "cipro ctx azi"],
  ])("%s", (germ, works, fails) => {
    for (const drug of works.split(" "))
      expect(cover(drug, germ), drug).toBe(2);
    for (const drug of fails.split(" "))
      expect(cover(drug, germ), drug).toBe(0);
  });

  it("gives every stage a hand that answers every germ, with no dead drug", () => {
    for (const stage of stages) {
      for (const germ of stage.germs)
        expect(
          answers(germ, stage.hand).length,
          `${stage.title}: ${germ}`,
        ).toBeGreaterThan(0);
      for (const drug of stage.hand)
        expect(
          stage.germs.some((g: string) => cover(drug, g) === 2),
          `${stage.title}: ${drug}`,
        ).toBe(true);
    }
    const used = new Set(stages.flatMap((s: any) => s.germs));
    expect(used.size).toBe(Object.keys(germs).length);
  });

  it("always deals an answerable endless shift", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const state = game.createGame(endless, { seed });
      for (const germ of state.germList)
        expect(answers(germ, state.hand).length).toBeGreaterThan(0);
      expect(state.hand.length).toBeLessThanOrEqual(8);
    }
  });
});

describe("rules", () => {
  it("70% 별까지 남은 최소 횟수와 실제 별 판정이 일치한다", () => {
    for (let goodShots = 0; goodShots <= 60; goodShots++) {
      for (let exactShots = 0; exactShots <= goodShots; exactShots++) {
        const n = game.exactNeeded({ goodShots, exactShots });
        const ratio = (add: number) =>
          (exactShots + add) / (goodShots + add) || 0;
        expect(ratio(n)).toBeGreaterThanOrEqual(0.7);
        if (n > 0) expect(ratio(n - 1)).toBeLessThan(0.7);
        expect(
          game.stars({ goodShots, exactShots, finished: "win", hearts: 3 }),
        ).toBe(n === 0 ? 3 : 2);
      }
    }
  });
  it("hits every covered germ with one drug", () => {
    const shot = game.fire(
      field(["mssa", "ecoli", "mrsa"], ["cefaz", "vanc"]),
      "cefaz",
    );
    expect(shot.kills.map((k: any) => k.germ)).toEqual(["mssa", "ecoli"]);
    expect(shot.exact).toBe(true);
  });

  it("asks for the narrowest drug", () => {
    const state = field(["pyogenes"], ["penG", "ctx"]);
    const shot = game.fire(state, "ctx");
    expect([shot.exact, shot.best, state.combo]).toEqual([false, "penG", 0]);
  });

  it("stuns the doctor and speeds up the germ after a wrong drug", () => {
    const state = field(["mrsa"], ["cefaz", "vanc"]);
    expect(game.fire(state, "cefaz").miss).toBe(true);
    expect(state.field[0].boost).toBeGreaterThan(1);
    expect(game.canFire(state, "vanc")).toBe(false);
    for (let t = 0; t <= game.stunTime + 0.1; t += game.step) game.tick(state);
    expect(game.canFire(state, "vanc")).toBe(true);
  });

  it("needs two hits from a weak drug", () => {
    const state = field(["pneumo"], ["penG"]);
    expect(game.fire(state, "penG").kills).toHaveLength(0);
    state.ready = {};
    expect(game.fire(state, "penG").kills).toHaveLength(1);
  });

  it("makes O157 worse with any antibiotic", () => {
    const state = field(["stec", "typhi"], ["cipro", "rest"]);
    const shot = game.fire(state, "cipro");
    expect(shot.kills[0].germ).toBe("typhi");
    expect(state.field[0].boost).toBeGreaterThan(1);
    expect(game.fire(state, "rest").kills[0].germ).toBe("stec");
  });

  it("counts a germ crossing the line separately from shots and resistance", () => {
    const state = field(["mssa"], ["cefaz"]);
    state.field[0].y = 1;
    game.tick(state);
    game.tick(state);
    expect(state.escaped).toBe(1);
    expect(state.shots).toBe(0);
    expect(state.hearts).toBe(game.maxHearts - 1);
  });

  it("locks the drug and costs a heart when resistance fills up", () => {
    const state = field(["esbl"], ["mero"]);
    state.gauge = 95;
    game.fire(state, "mero");
    expect(state.hearts).toBe(game.maxHearts - 1);
    expect(state.locked.mero).toBeGreaterThan(state.time);
  });
});

describe("patients", () => {
  const patient = (germ: string, host: string, hand: string[]) => {
    const state = field([germ], hand);
    state.field[0].host = host;
    return state;
  };

  it.each([
    ["myco", "child", "doxy levo", "azi"],
    ["chla", "pregnant", "doxy levo", "azi"],
    ["tsutsu", "pregnant", "doxy", "azi"],
    ["syph", "allergy", "penG", "doxy"],
    ["entero", "allergy", "amox amc ptz", "vanc"],
  ])("%s in %s", (germ, host, no, yes) => {
    for (const drug of no.split(" ")) {
      const shot = game.fire(patient(germ, host, [drug, yes]), drug);
      expect(shot.refused).toHaveLength(1);
      expect(shot.miss).toBe(true);
    }
    const state = patient(germ, host, [yes, ...no.split(" ")]);
    expect(game.fire(state, yes).exact).toBe(true);
  });

  it("only sends patients who can be treated and whose host matters", () => {
    const seen = new Set();
    for (const stage of [...stages, endless])
      for (let seed = 1; seed <= 20; seed++) {
        const state = game.createGame(stage, { seed });
        for (let t = 0; t < 40 && !state.finished; t += game.step) {
          game.tick(state);
          for (const event of state.events.splice(0)) {
            const { germ, host } = event.entry ?? {};
            if (event.type !== "spawn" || !host) continue;
            seen.add(host);
            const safe = answers(germ, state.hand, host).length;
            expect(safe).toBeGreaterThan(0);
            expect(safe).toBeLessThan(answers(germ, state.hand).length);
          }
        }
      }
    expect([...seen].sort()).toEqual(Object.keys(hosts).sort());
  });
});

describe("sepsis", () => {
  const start = () => {
    const state = game.createGame(stages[5], { seed: 3 });
    state.spawned = stages[5].goal - 6;
    state.spawnIn = 0;
    game.tick(state);
    return state;
  };

  it("brings three unnamed germs, then the culture names them", () => {
    const state = start();
    expect(state.field).toHaveLength(3);
    expect(state.field.every((g: any) => g.hidden)).toBe(true);
    state.spawnIn = 999;
    for (let t = 0; t < game.cultureTime + 0.1; t += game.step)
      game.tick(state);
    expect(state.field.every((g: any) => !g.hidden)).toBe(true);
  });

  it("accepts a broad drug only before the culture is back", () => {
    const pair = (revealAt: number) => {
      const state = field(["mssa", "ecoli"], ["cefaz", "mero"]);
      for (const g of state.field) Object.assign(g, { hidden: true, revealAt });
      return game.fire(state, "mero");
    };
    expect(pair(5)).toMatchObject({ empirical: true, exact: true });
    expect(pair(0)).toMatchObject({
      empirical: false,
      exact: false,
      best: "cefaz",
    });
  });
});

describe("review", () => {
  it("collects mistakes, builds an answerable stage and lets go of learned germs", () => {
    const weak = game.updateWeak(
      { mrsa: 1, cold: 3 },
      { mistakes: { vre: 2, pcp: 1 }, cures: { mrsa: 4 } },
    );
    expect(weak).toEqual({ cold: 3, vre: 4, pcp: 2 });
    const stage = game.reviewStage(weak, 5);
    expect(stage.germs[0]).toBe("vre");
    for (const germ of stage.germs)
      expect(answers(germ, stage.hand).length).toBeGreaterThan(0);
  });
});

describe("balance", () => {
  it("rewards knowing the table over guessing or going broad", () => {
    for (const stage of stages)
      expect(survey(stage, "expert", 25).wins).toBe(100);
    const lastStage = stages.at(-1);
    expect(survey(lastStage, "student", 40).wins).toBeGreaterThan(60);
    // This bot knows what works but ignores the first choice: it may
    // survive, but far less often, and with few stars.
    const broad = survey(lastStage, "broad", 40);
    const student = survey(lastStage, "student", 40);
    expect(broad.wins).toBeLessThan(student.wins - 20);
    expect(broad.stars).toBeLessThan(student.stars / 1.5);
    expect(survey(lastStage, "guess", 40).wins).toBeLessThan(5);
  });

  it("repeats exactly for one seed", () => {
    expect(play(stages[3], "student", 7).score).toBe(
      play(stages[3], "student", 7).score,
    );
  });
});
