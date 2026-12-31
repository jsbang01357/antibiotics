import { grade, items, right, units } from "./cases.js";
import { cover, drugs, germs, hosts, stages } from "./data.js";
import { answerCard, button, h, heading } from "./dom.js";
import {
  answer,
  createDrill,
  createTest,
  dueItems,
  nextStep,
  pendingReview,
  question,
  readTest,
  remaining,
  remember,
  reviewDays,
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
  let draft = readTest(app.draft);
  const step = () =>
    nextStep(progress.course, app.starsOf, stages.length, Date.now());
  const scoreOf = (name) =>
    tests[name] ? `${tests[name].score}/${tests[name].total}` : "–";

  const cabinet = (choose, choices = Object.keys(drugs)) =>
    h(
      "div.cabinet",
      ...choices.map((id) => {
        const drug = drugs[id];
        const node = button(drug.name, () => choose(id), "pick");
        node.style.setProperty("--drug", drug.color);
        node.dataset.pick = id;
        return node;
      }),
    );

  function ask(
    title,
    count,
    text,
    choose,
    { practice, testing = false, resumable = false } = {},
  ) {
    app.work();
    const quit = button(
      testing || resumable ? "목록으로" : "그만두기",
      menu,
      "quiet",
    );
    const choices = () =>
      practice && !practice.full ? stages[0].hand : undefined;
    const list = h("div.scroll", cabinet(choose, choices()));
    let actions = quit;
    if (practice) {
      const label = () =>
        practice.full ? `기본 ${stages[0].hand.length}개만` : "전체 보기";
      const toggle = button(
        label(),
        () => {
          practice.full = !practice.full;
          app.save();
          toggle.textContent = label();
          list.replaceChildren(cabinet(choose, choices()));
          list.scrollTop = 0;
        },
        "quiet",
      );
      actions = h("div.actions", toggle, quit);
    }
    show(
      [
        h("div.line", heading(title), h("b.count", count)),
        h("p.case", text),
        list,
        actions,
      ],
      { escape: menu, wide: true },
    );
  }

  function drillScreen(drill, title, finish, options = {}) {
    const { practice, unscored, unit } = options;
    const now = question(drill);
    if (!now) return finish(drill);
    const choose = (drug) => {
      const { id, result, done, ok } = answer(drill, drug);
      if (done && !unscored) {
        const { memory } = progress.course;
        progress.course.memory = remember(memory, id, ok, Date.now());
      }
      if (unit !== undefined) {
        const finished = !drill.queue.length;
        progress.course.drills[unit] = finished ? null : drill;
        if (finished) progress.course.learned[unit] = true;
      } else if (!unscored) {
        progress.course.review = drill.queue.length ? drill : null;
      }
      if (!unscored) app.save();
      app.beep(result === "first" ? "exact" : "miss");
      const [verdict, kind] = verdicts[result];
      const item = items[id];
      const why =
        result === "banned" && item.host
          ? hosts[item.host].tip
          : result === "other"
            ? cover(drug, item.germ) === 1
              ? "일부 균주·대체 약이라 두 번 맞혀야 하고 내성이 빨리 차요."
              : `듣긴 하지만 내성 부담(${drugs[drug].cost})이 크거나 1차 약이 따로 있어요.`
            : result === "none"
              ? `${drugs[drug].group} 계열은 이 균(${germs[item.germ].look})에 듣지 않아요.`
              : null;
      const advance = () => drillScreen(drill, title, finish, options);
      show(
        [
          h(
            "div.line",
            heading(title),
            h("b.count", `남은 ${remaining(drill)}`),
          ),
          h("p.case", now.text),
          h(`p.verdict.${kind}`, `${drugs[drug].name} — ${verdict}`),
          why ? h("p.note", why) : null,
          h("div.scroll", answerCard(item)),
          button("다음", advance, "primary"),
        ],
        { escape: menu, wide: true },
      );
    };
    // Other units can be mixed into a first-stage drill as warmups.
    ask(title, `남은 ${remaining(drill)}`, now.text, choose, {
      resumable: !unscored,
      practice: units[0].includes(now.id) ? practice : undefined,
    });
  }

  const missedCards = (ids) => ids.map((id) => answerCard(items[id]));

  function learn(unit) {
    const { memory, drills } = progress.course;
    if (!drills[unit]) {
      const extra = warmups(memory, progress.weak, units[unit]);
      drills[unit] = createDrill(units[unit], extra, seedNow());
      app.save();
    }
    const drill = drills[unit];
    const finish = () => {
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
    };
    drillScreen(drill, `${unit + 1}단계 익히기`, finish, {
      unit,
      practice: unit === 0 ? drill : undefined,
    });
  }

  function review(ids, practiceTitle = null) {
    const unscored = practiceTitle !== null;
    const draft = !unscored && pendingReview(progress.course, Date.now());
    const round = draft || createDrill([], ids, seedNow());
    const total = Object.keys(round.left).length;
    drillScreen(
      round,
      practiceTitle ?? "오늘 복습",
      (drill) => {
        const missed = Object.keys(drill.missed);
        app.beep("win");
        show(
          [
            h(
              "div.title",
              heading(unscored ? practiceTitle + " 끝!" : "복습 끝!"),
              h(
                "p",
                `${total}개 중 ${total - missed.length}개를 바로 맞혔어요.`,
              ),
              unscored
                ? h("p.note", "점수와 다음 복습 날짜는 그대로예요.")
                : null,
            ),
            h("div.scroll", ...missedCards(missed)),
            retryCases(missed, "이번 "),
            button("목록으로", menu, "primary"),
          ],
          { escape: menu },
        );
      },
      { unscored },
    );
  }

  function retryCases(ids, prefix = "") {
    const available = [...new Set(ids)].filter((id) =>
      Object.hasOwn(items, id),
    );
    if (!available.length) return null;
    return button(
      `${prefix}오답 ${available.length}개 연습하기`,
      () => review(available, "오답 연습"),
      "retry-cases",
    );
  }

  function test(name) {
    const pending = draft?.name === name ? draft : null;
    const seed = pending?.seed ?? seedNow();
    const list = createTest(name, seed);
    const answers = pending?.answers ?? [];
    const next = () => {
      const now = list[answers.length];
      if (!now) return testDone(name, answers);
      ask(
        titles[name],
        `${answers.length + 1}/${list.length}`,
        now.text,
        (drug) => {
          answers.push({ ...now, drug });
          if (answers.length < list.length) {
            draft = { name, seed, answers };
            app.saveDraft({
              name,
              seed,
              answers: answers.map(({ id, drug }) => ({ id, drug })),
            });
          }
          next();
        },
        { testing: true },
      );
    };
    if (pending) return next();
    show(
      [
        h("div.title", heading(titles[name])),
        h(
          "ul.rules",
          h("li", `증례 ${list.length}개에 가장 먼저 쓸 약을 하나씩 골라요.`),
          h("li", "시간 제한은 없고, 1차 약만 점수가 돼요."),
          h("li", "도중에 나가도 이 브라우저에서 다음 문제부터 이어갑니다."),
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
    draft = null;
    app.saveDraft(null);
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
              retryCases(wrong.map(({ id }) => id)),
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
    (name === "pre" ||
      (name === "post"
        ? progress.course.learned.every(Boolean)
        : Boolean(tests.post) && Date.now() >= retestAt(tests.post.at)));

  function todayLabel(ids) {
    const draft = pendingReview(progress.course, Date.now());
    return draft
      ? `복습 이어서 · 남은 ${remaining(draft)}개`
      : `오늘 복습 ${ids.length}개`;
  }

  function schedule() {
    const now = Date.now();
    const { memory } = progress.course;
    const due = dueItems(memory, now);
    const next = due.slice(0, 20);
    const days = reviewDays(memory, now);
    const total = days.reduce((sum, [, ids]) => sum + ids.length, due.length);
    show(
      [
        h(
          "div.title",
          heading("복습 일정"),
          h(
            "p",
            total
              ? `익힌 증례 ${total}개 · 오늘까지 ${due.length}개`
              : "단계에서 증례를 익히면 다음 복습 날짜가 생겨요.",
          ),
        ),
        next.length
          ? button(todayLabel(next), () => review(next), "primary")
          : null,
        due.length > 20 ? h("p.note", "한 번에 20개씩 풀어요.") : null,
        h(
          "div.scroll",
          ...days.map(([date, ids]) =>
            h(
              "article.schedule",
              h(
                "div.line",
                h("strong", dateText(date)),
                h("b", `${ids.length}개`),
              ),
              h(
                "p",
                [...new Set(ids.map((id) => germs[items[id].germ].name))].join(
                  " · ",
                ),
              ),
              button("미리 풀기", () => review(ids, "미리 풀기"), "quiet"),
            ),
          ),
        ),
        days.length
          ? h("p.note", "미리 풀어도 점수와 복습 날짜는 바뀌지 않아요.")
          : null,
        button("목록으로", menu, "quiet"),
      ],
      { escape: menu },
    );
  }

  /** The top of the menu: one button for whatever comes next. */
  function card() {
    const resume =
      draft &&
      testOpen(draft.name) &&
      (draft.name !== "pre" || !progress.course.learned.some(Boolean));
    const now = resume ? { type: "test", name: draft.name } : step();
    const learned = progress.course.learned.filter(Boolean).length;
    const [label, act] = {
      test: () => [
        resume
          ? `${titles[now.name]} 이어서 · ${draft.answers.length + 1}/20`
          : `${titles[now.name]} 20개`,
        () => test(now.name),
      ],
      review: () => [todayLabel(now.ids), () => review(now.ids)],
      learn: () =>
        progress.course.drills[now.unit]
          ? [
              `${now.unit + 1}단계 익히기 이어서 · 남은 ${remaining(progress.course.drills[now.unit])}개`,
              () => learn(now.unit),
            ]
          : [`${now.unit + 1}단계 익히기`, () => app.briefing(now.unit)],
      play: () => [`${now.unit + 1}단계 진료`, () => app.briefing(now.unit)],
      rest: () => [
        now.at ? `${dateText(now.at)}에 다시 확인해요` : "코스를 모두 마쳤어요",
        null,
      ],
    }[now.type]();
    const node = button(label, act, "primary");
    node.disabled = !act;
    const early = now.type === "play" && testOpen("post");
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

  return { card, learn, review, retryCases, test, testOpen, schedule };
}
