import { describe, expect, it } from "vitest";
// @ts-expect-error The game is plain JavaScript.
import * as data from "../../src/data.js";
// @ts-expect-error The game is plain JavaScript.
import { grade, items, right, tested, units } from "../../src/cases.js";
// @ts-expect-error The game is plain JavaScript.
import * as learn from "../../src/learn.js";

const { drugs, germs, stages, preferred } = data;
const day = 24 * 60 * 60 * 1000;
const now = new Date("2026-12-24T10:00:00").getTime();

describe("first-line drugs", () => {
  it("offers a first-line answer for every introductory case in the small cabinet", () => {
    for (const id of units[0])
      expect(
        right(id).some((drug: string) => stages[0].hand.includes(drug)),
        id,
      ).toBe(true);
  });

  // Copied by hand from the study chapters, not from data.js.
  it.each([
    ["pyogenes", "penG amox"],
    ["mssa", "naf cefaz"],
    ["pneumo", "amox"],
    ["ecoli", "cipro ctx"],
    ["entero", "amox"],
    ["legio", "levo azi"],
    ["gono", "ctx"],
    ["chla", "doxy"],
    ["chla:pregnant", "azi"],
    ["syph", "penG"],
    ["syph:allergy", "doxy"],
    ["tsutsu", "doxy azi"],
    ["campy", "azi"],
    ["typhi", "cipro ctx azi"],
    ["stec", "rest"],
    ["cdiff", "vanc"],
    ["tetani", "metro"],
    ["mrsa", "vanc"],
    ["pseudo", "ptz cefep"],
    ["pcp", "tmp"],
    ["vre", "lzd"],
    ["listeria", "amox"],
    ["listeria:allergy", "tmp"],
    ["mening", "ctx"],
    ["ecoli:pregnant", "ctx"],
    ["myco:child", "azi"],
  ])("%s", (id, expected) => {
    expect([...right(id)].sort()).toEqual(expected.split(" ").sort());
  });

  it("always work on their germ and are in every stage's hand", () => {
    for (const [id, germ] of Object.entries<any>(germs))
      for (const drug of germ.first) expect(germ.works, id).toContain(drug);
    for (const stage of stages)
      for (const germ of stage.germs)
        expect(germs[germ].first, `${stage.title}: ${germ}`).toContain(
          preferred(germ, stage.hand)[0],
        );
  });

  it("tells first choice, alternative, forbidden and useless apart", () => {
    expect(grade("chla", "doxy")).toBe("first");
    expect(grade("chla", "azi")).toBe("other");
    expect(grade("chla:pregnant", "doxy")).toBe("banned");
    expect(grade("stec", "cipro")).toBe("banned");
    expect(grade("mrsa", "naf")).toBe("none");
  });
});

describe("cases", () => {
  it("cover every germ once and never repeat a sentence", () => {
    expect(units.flat().sort()).toEqual(Object.keys(items).sort());
    for (const id of Object.keys(germs)) expect(items[id]).toBeTruthy();
    const all = Object.values<any>(items).flatMap((item) => [
      ...item.learn,
      ...(item.test ?? []),
    ]);
    expect(new Set(all).size).toBe(all.length);
  });

  it("gives all three tests the same items with new cases", () => {
    const [pre, post, week] = learn.testNames.map((name: string) =>
      learn.createTest(name, 3),
    );
    const ids = (list: any[]) => list.map((q) => q.id).sort();
    expect(tested).toHaveLength(20);
    expect(ids(post)).toEqual(ids(pre));
    expect(ids(week)).toEqual(ids(pre));
    const texts = [...pre, ...post, ...week].map((q) => q.text);
    expect(new Set(texts).size).toBe(60);
  });

  it.each(learn.testNames)(
    "restores only valid answers in order for %s",
    (name: string) => {
      const list = learn.createTest(name, 22);
      const answers = list
        .slice(0, 3)
        .map(({ id }: { id: string }) => ({ id, drug: right(id)[0] }));
      const draft = { name, seed: 22, answers };
      const recovered = learn.readTest(draft);
      expect(learn.scoreTest(recovered.answers)).toBe(3);
      expect(recovered.answers[1].text).toBe(list[1].text);
      expect(learn.readTest({ ...draft, answers: [answers[1]] })).toBeNull();
      expect(
        learn.readTest({
          ...draft,
          answers: [{ ...answers[0], drug: "unknown" }],
        }),
      ).toBeNull();
      expect(learn.readTest({ ...draft, answers: [null] })).toBeNull();
      expect(learn.readTest(null)).toBeNull();
    },
  );

  it("does not name the first-line drug in the question", () => {
    for (const [id, item] of Object.entries<any>(items))
      for (const text of [...item.learn, ...(item.test ?? [])])
        for (const drug of right(id))
          expect(text, id).not.toMatch(new RegExp(drugs[drug].name, "i"));
  });
});

describe("drill", () => {
  it("단계별 익히기 순서, 오답과 추가 문제를 보존하고 깨진 대기열은 거른다", () => {
    const draft = learn.createDrill(units[0], units[1].slice(0, 2), 7);
    learn.answer(draft, "lzd");
    const copy = learn.readDrill(JSON.parse(JSON.stringify(draft)), units[0]);
    expect(copy).toEqual(draft);
    expect(learn.question(copy)).toEqual(learn.question(draft));
    const id = draft.queue[0];
    for (const broken of [
      { queue: null },
      { queue: [id, id] },
      { queue: ["__proto__"] },
      { queue: [] },
      { left: { ...draft.left, [id]: 0 } },
      { turn: 2 },
      { asked: { [id]: -3 } },
      { missed: { stale: true } },
      { missed: null },
    ]) {
      expect(learn.readDrill({ ...draft, ...broken }, units[0])).toBeNull();
    }
  });
  it("asks new items twice with different cases", () => {
    const drill = learn.createDrill(units[0], [], 1);
    const texts: string[] = [];
    while (learn.question(drill)) {
      const { id, text } = learn.question(drill);
      texts.push(text);
      learn.answer(drill, right(id)[0]);
    }
    expect(texts).toHaveLength(units[0].length * 2);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it("brings a missed item back after a few others", () => {
    const drill = learn.createDrill(units[3], [], 2);
    const { id } = learn.question(drill);
    expect(learn.answer(drill, "lzd")).toMatchObject({
      ok: false,
      done: false,
    });
    const later: string[] = [];
    for (let i = 0; i < 5; i++) {
      const q = learn.question(drill);
      later.push(q.id);
      learn.answer(drill, right(q.id)[0]);
    }
    expect(later.slice(0, 4)).not.toContain(id);
    expect(later[4]).toBe(id);
    expect(learn.remaining(drill)).toBeGreaterThan(0);
  });
});

describe("schedule", () => {
  it("손상된 복습 간격만 내일부터 다시 시작한다", () => {
    const broken = { mrsa: { level: "2" }, mssa: { level: 1, due: now } };
    const fixed = learn.remember(broken, "mrsa", true, now);
    expect(fixed.mrsa).toEqual(learn.remember({}, "mrsa", true, now).mrsa);
    expect(fixed.mssa).toEqual(broken.mssa);
  });
  it("같은 날짜는 한 줄로 합치고 이미 복습한 문제는 이어서 풀지 않는다", () => {
    const [a, b, c] = units[0];
    const memory = {
      [a]: { due: now - 1 },
      [b]: { due: now + day },
      [c]: { due: now + day + 1000 },
      unknown: { due: now + day },
    };
    const future = learn.reviewDays(memory, now);
    expect(future).toHaveLength(1);
    expect(new Set(future[0][1])).toEqual(new Set([b, c]));
    const review = learn.createDrill([], [a], 1);
    expect(learn.pendingReview({ memory, review }, now)).toEqual(review);
    memory[a].due = now + day;
    expect(learn.pendingReview({ memory, review }, now)).toBeNull();
  });
  it("waits 1, 7, 21 days and starts over after a miss", () => {
    let memory: any = learn.remember({}, "mrsa", true, now);
    const wait = () => Math.round((memory.mrsa.due - now) / day);
    expect(learn.dueItems(memory, now)).toEqual([]);
    // Due from midnight, so an evening learner can review the next morning.
    expect(
      learn.dueItems(memory, new Date("2026-12-25T00:01:00").getTime()),
    ).toEqual(["mrsa"]);
    memory = learn.remember(memory, "mrsa", true, now);
    expect(wait()).toBe(7 - 0);
    memory = learn.remember(memory, "mrsa", true, now);
    expect(wait()).toBe(21);
    memory = learn.remember(memory, "mrsa", false, now);
    expect(memory.mrsa.level).toBe(0);
  });

  it("walks through pre-test, units, test, and the test a week later", () => {
    const course: any = {
      tests: {},
      learned: stages.map(() => false),
      memory: {},
    };
    const stars: number[] = stages.map(() => 0);
    const next = (at = now) =>
      learn.nextStep(course, (i: number) => stars[i], stages.length, at);
    expect(next()).toEqual({ type: "test", name: "pre" });
    course.tests.pre = { at: now };
    expect(next()).toEqual({ type: "learn", unit: 0 });
    course.learned[0] = true;
    expect(next()).toEqual({ type: "play", unit: 0 });
    course.learned.fill(true);
    stars.fill(1);
    expect(next()).toEqual({ type: "test", name: "post" });
    course.tests.post = { at: now };
    expect(next().type).toBe("rest");
    // The later test comes before reviews, which would inflate its score.
    course.memory = learn.remember({}, "mrsa", true, now);
    expect(next(now + 2 * day).type).toBe("review");
    expect(next(now + 7 * day)).toEqual({ type: "test", name: "week" });
  });

  it("mixes earlier weak items into the next unit", () => {
    let memory: any = {};
    for (const id of units[0]) memory = learn.remember(memory, id, true, now);
    const mixed = learn.warmups(memory, { pneumo: 6 }, units[1]);
    expect(mixed[0]).toBe("pneumo");
    expect(mixed).toHaveLength(3);
  });
});
