import { grade, items, right, units } from "./cases.js";
import { drugs, germs, hosts, stages } from "./data.js";
import { answerCard, button, h, heading } from "./dom.js";
import {
  answer,
  createDrill,
  createTest,
  nextStep,
  question,
  remaining,
  remember,
  retestAt,
  scoreTest,
  testNames,
  warmups,
} from "./learn.js";

const labels = { pre: "사전", post: "직후", week: "일주일 뒤" };
const titles = { pre: "사전 문제", post: "확인 문제", week: "일주일 뒤 확인" };
const verdicts = {
  first: ["1차 약이에요!", "good"],
  other: ["듣기는 하지만 1차가 아니에요", "warn"],
  banned: ["이 환자에게는 금기예요", "bad"],
  none: ["이 균에는 듣지 않아요", "bad"],
};
const seedNow = () => (Math.random() * 2 ** 32) >>> 0;
const dateText = (time) =>
  new Date(time).toLocaleDateString("ko-KR", { month: "long", day: "numeric" });

/** Screens of the study course: learn, review and the three tests. */
export function createCourse(app) {
  const { progress, show, menu } = app;
  const { tests } = progress.course;
  const step = () =>
    nextStep(progress.course, app.starsOf, stages.length, Date.now());
  const scoreOf = (name) =>
    tests[name] ? `${tests[name].score}/${tests[name].total}` : "–";

  /** The whole cabinet every time, so a lucky guess is unlikely. */
  const cabinet = (choose) =>
    h(
      "div.cabinet",
      ...Object.entries(drugs).map(([id, drug]) => {
        const node = button(drug.name, () => choose(id), "pick");
        node.style.setProperty("--drug", drug.color);
        node.dataset.pick = id;
        return node;
      }),
    );

  function ask(title, count, text, choose) {
    app.work();
    show(
      [
        h("div.line", heading(title), h("b.count", count)),
        h("p.case", text),
        h("div.scroll", cabinet(choose)),
        button("그만두기", menu, "quiet"),
      ],
      { escape: menu, wide: true },
    );
  }

  function drillScreen(drill, title, finish) {
    const now = question(drill);
    if (!now) return finish(drill);
    ask(title, `남은 ${remaining(drill)}`, now.text, (drug) => {
      const { id, result, done, ok } = answer(drill, drug);
      if (done) {
        const { memory } = progress.course;
        progress.course.memory = remember(memory, id, ok, Date.now());
        app.save();
      }
      app.beep(result === "first" ? "exact" : "miss");
      const [verdict, kind] = verdicts[result];
      show(
        [
          h(
            "div.line",
            heading(title),
            h("b.count", `남은 ${remaining(drill)}`),
          ),
          h("p.case", now.text),
          h(`p.verdict.${kind}`, `${drugs[drug].name} — ${verdict}`),
          h("div.scroll", answerCard(items[id])),
          button("다음", () => drillScreen(drill, title, finish), "primary"),
        ],
        { escape: menu, wide: true },
      );
    });
  }

  const missedCards = (ids) => ids.map((id) => answerCard(items[id]));

  function learn(unit) {
    const { memory } = progress.course;
    const extra = warmups(memory, progress.weak, units[unit]);
    const drill = createDrill(units[unit], extra, seedNow());
    drillScreen(drill, `${unit + 1}단계 익히기`, () => {
      progress.course.learned[unit] = true;
      app.save();
      app.beep("win");
      const missed = Object.keys(drill.missed);
      show(
        [
          h(
            "div.title",
            heading("익히기 끝!"),
            h("p", "이제 날아오는 균에 바로 써 보세요."),
          ),
          h(
            "div.scroll",
            missed.length ? h("h2", "한 번 더 보고 가요") : null,
            ...missedCards(missed),
          ),
          h(
            "div.actions",
            button("목록", menu, "quiet"),
            button(
              `진료 시작 · ${stages[unit].goal}명`,
              () => app.start(unit),
              "primary",
            ),
          ),
        ],
        { escape: menu },
      );
    });
  }

  function review(ids) {
    drillScreen(createDrill([], ids, seedNow()), "오늘 복습", (drill) => {
      const missed = Object.keys(drill.missed);
      app.beep("win");
      show(
        [
          h(
            "div.title",
            heading("복습 끝!"),
            h(
              "p",
              `${ids.length}개 중 ${ids.length - missed.length}개를 바로 맞혔어요.`,
            ),
          ),
          h("div.scroll", ...missedCards(missed)),
          button("목록으로", menu, "primary"),
        ],
        { escape: menu },
      );
    });
  }

  function test(name) {
    const list = createTest(name, seedNow());
    const answers = [];
    const next = () => {
      const now = list[answers.length];
      if (!now) return testDone(name, answers);
      ask(
        titles[name],
        `${answers.length + 1}/${list.length}`,
        now.text,
        (drug) => {
          answers.push({ ...now, drug });
          next();
        },
      );
    };
    show(
      [
        h("div.title", heading(titles[name])),
        h(
          "ul.rules",
          h("li", `증례 ${list.length}개에 가장 먼저 쓸 약을 하나씩 골라요.`),
          h("li", "시간 제한은 없고, 1차 약만 점수가 돼요."),
          name === "pre"
            ? h("li", "몰라도 괜찮아요. 얼마나 늘었는지 비교하려고 풀어요.")
            : h("li", "앞에서 본 적 없는 새 증례예요."),
        ),
        h(
          "div.actions",
          name === "pre"
            ? button("건너뛰기", () => app.briefing(0), "quiet")
            : button("나중에", menu, "quiet"),
          button("시작", next, "primary"),
        ),
      ],
      { escape: menu },
    );
  }

  function testDone(name, answers) {
    const score = scoreTest(answers);
    tests[name] = { score, total: answers.length, at: Date.now() };
    app.save();
    app.beep("win");
    const wrong = answers.filter(({ id, drug }) => grade(id, drug) !== "first");
    const notes = {
      pre: "정답은 익히기에서 하나씩 알려 드릴게요.",
      post: `${dateText(retestAt(Date.now()))}에 새 증례로 한 번 더 확인해요. 그때 남아 있어야 진짜예요!`,
      week: "일주일 뒤에도 남은 점수예요.",
    };
    show(
      [
        h(
          "div.title",
          heading(titles[name]),
          h("div.stars", `${score}/${answers.length}`),
          h("p.note", notes[name]),
        ),
        strip(),
        // The first test keeps its answers back; the course teaches them.
        name === "pre" || !wrong.length
          ? null
          : h(
              "div.scroll",
              h("h2", "틀린 증례"),
              ...wrong.map(({ id, text, drug }) =>
                h(
                  "article",
                  h("p", text),
                  h("small", `고른 약: ${drugs[drug].name}`),
                  h(
                    "strong",
                    `${germs[items[id].germ].name}${items[id].host ? ` · ${hosts[items[id].host].name}` : ""} → ${right(
                      id,
                    )
                      .map((d) => drugs[d].name)
                      .join(" / ")}`,
                  ),
                ),
              ),
            ),
        h(
          "div.actions",
          button("목록", menu, "quiet"),
          name === "pre"
            ? button("1단계 시작", () => app.briefing(0), "primary")
            : copyButton(),
        ),
      ],
      { escape: menu },
    );
  }

  function copyButton() {
    const minutes = Math.max(1, Math.round(progress.course.seconds / 60));
    const text =
      "항생제 키우기 · " +
      testNames.map((name) => `${labels[name]} ${scoreOf(name)}`).join(" · ") +
      ` · 공부 ${minutes}분`;
    const node = button(
      "결과 복사",
      async () => {
        try {
          await navigator.clipboard.writeText(text);
          node.textContent = "복사했어요";
        } catch {
          node.textContent = text;
        }
      },
      "primary",
    );
    return node;
  }

  const strip = () =>
    h(
      "div.strip",
      ...testNames.map((name) =>
        h("div", h("small", labels[name]), h("b", scoreOf(name))),
      ),
    );

  const testOpen = (name) =>
    !tests[name] &&
    (app.everything ||
      name === "pre" ||
      (name === "post"
        ? progress.course.learned.every(Boolean)
        : Boolean(tests.post) && Date.now() >= retestAt(tests.post.at)));

  /** The top of the menu: one button for whatever comes next. */
  function card() {
    const now = step();
    const learned = progress.course.learned.filter(Boolean).length;
    const [label, act] = {
      test: () => [`${titles[now.name]} 20개`, () => test(now.name)],
      review: () => [`오늘 복습 ${now.ids.length}개`, () => review(now.ids)],
      learn: () => [`${now.unit + 1}단계 익히기`, () => app.briefing(now.unit)],
      play: () => [`${now.unit + 1}단계 진료`, () => app.briefing(now.unit)],
      rest: () => [
        now.at ? `${dateText(now.at)}에 다시 확인해요` : "코스를 모두 마쳤어요",
        null,
      ],
    }[now.type]();
    const node = button(label, act, "primary");
    node.disabled = !act;
    const early = now.type === "play" && testOpen("post") && !app.everything;
    return h(
      "section.course",
      h(
        "div.line",
        h("strong", "1시간 코스"),
        h("small", `익힌 단계 ${learned}/${stages.length}`),
      ),
      node,
      early ? button("확인 문제 먼저 풀기", () => test("post"), "quiet") : null,
      tests.pre || tests.post ? strip() : null,
    );
  }

  return { card, learn, review, test, testOpen };
}
