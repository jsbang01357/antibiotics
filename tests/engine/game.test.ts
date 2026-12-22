import { describe, expect, it } from "vitest";
// @ts-expect-error The game is plain JavaScript.
import {
  answers,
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

  it("locks the drug and costs a heart when resistance fills up", () => {
    const state = field(["esbl"], ["mero"]);
    state.gauge = 95;
    game.fire(state, "mero");
    expect(state.hearts).toBe(game.maxHearts - 1);
    expect(state.locked.mero).toBeGreaterThan(state.time);
  });
});

describe("balance", () => {
  it("rewards knowing the table over guessing or going broad", () => {
    for (const stage of stages)
      expect(survey(stage, "expert", 25).wins).toBe(100);
    const lastStage = stages.at(-1);
    expect(survey(lastStage, "student", 40).wins).toBeGreaterThan(60);
    expect(survey(lastStage, "broad", 40).wins).toBeLessThan(35);
    expect(survey(lastStage, "guess", 40).wins).toBeLessThan(5);
  });

  it("repeats exactly for one seed", () => {
    expect(play(stages[3], "student", 7).score).toBe(
      play(stages[3], "student", 7).score,
    );
  });
});
