import {
  banned,
  drugs,
  endless,
  germs,
  hosts,
  preferred,
  stages,
} from "./data.js";
import { items, units } from "./cases.js";
import { createCourse } from "./course.js";
import { readDrill, remaining } from "./learn.js";
import { button, chip, germCard, h, heading, hostCard } from "./dom.js";
import {
  accuracy,
  choosePerk,
  cooldown,
  createGame,
  exactNeeded,
  fire,
  front,
  masteryLevel,
  maxHearts,
  precision,
  reviewNeeds,
  reviewStage,
  stars,
  step,
  tick,
  updateKnown,
  updateWeak,
} from "./game.js";
import { createScene } from "./art.js";
import { createSound } from "./music.js";

const el = (id) => document.getElementById(id);
const saveKey = "antibiotics:progress:v1";
const testKey = "antibiotics:test:v1";
// The arcade home reads only this summary, and shares the sound switch.
const recordKey = "jisong-arcade:record:antibiotics";
const soundKey = "jisong-arcade:sound:v1";
const still = matchMedia("(prefers-reduced-motion: reduce)");
const dialog = el("overlay");
const scene = createScene(el("board"));

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Storage is optional. */
  }
}

const saved = read(saveKey);
const object = (value) => (value && typeof value === "object" ? value : {});
const progress = {
  stages: { ...object(saved?.stages) },
  mastery: { ...object(saved?.mastery) },
  best: Number(saved?.best) || 0,
  weak: { ...object(saved?.weak) }, // germ id -> how much it needs practice
  recentCases: Array.isArray(saved?.recentCases)
    ? saved.recentCases.filter(
        (id) => typeof id === "string" && Object.hasOwn(items, id),
      )
    : [],
  known: { ...object(saved?.known) }, // germ id -> how surely it is treated
  course: {
    tests: { ...object(saved?.course?.tests) },
    drills: units.map((unit, i) => readDrill(saved?.course?.drills?.[i], unit)),
    learned: stages.map((_, i) => saved?.course?.learned?.[i] === true),
    memory: { ...object(saved?.course?.memory) },
    review: readDrill(saved?.course?.review, [], 20),
    seconds: Number(saved?.course?.seconds) || 0,
  },
};
let audioOn = read(soundKey) !== false;
let sound = null;
let state = null;
let stageIndex = 0;
let slowPractice = false;
let tourAt = null;
let roundSeed = 0;
let paused = true;
let working = false; // Counts study time everywhere but on the menu.
let last = 0;
let carry = 0;
let clock = 0;
const labels = new Map();
let buttons = new Map();

const starsOf = (i) => {
  const stars = Number(progress.stages[i]?.stars);
  return Number.isInteger(stars) && stars >= 0 && stars <= 3 ? stars : 0;
};
const totalStars = () => stages.reduce((sum, _, i) => sum + starsOf(i), 0);
const starText = (n) => "★".repeat(n) + "☆".repeat(3 - n);

function save() {
  write(saveKey, progress);
  summarize();
}

function summarize() {
  const cleared = stages.filter((_, i) => starsOf(i)).length;
  write(recordKey, {
    v: 1,
    milestone: cleared,
    text:
      `${cleared}/${stages.length}단계` +
      (progress.best ? ` · 밤샘 ${progress.best}명` : ""),
    action: "이어하기",
    score: [`★ ${totalStars()}/${stages.length * 3}`],
  });
}

if (totalStars()) summarize();

let onEscape = null;
function show(nodes, { escape = null, wide = false } = {}) {
  paused = true;
  onEscape = escape;
  el("content").replaceChildren(...nodes.filter((node) => node != null));
  dialog.classList.toggle("wide", wide);
  if (!dialog.open) dialog.showModal();
  dialog.querySelector(".primary")?.focus({ preventScroll: true });
  dialog.scrollTop = 0;
  const body = dialog.querySelector(".scroll");
  if (body) body.scrollTop = 0;
}
function resume() {
  dialog.close();
  paused = false;
  working = true;
  last = 0;
}
dialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  onEscape?.();
});

function wakeSound() {
  if (!audioOn) return;
  sound ??= createSound();
  sound.audio.resume();
}
const beep = (name, n) => audioOn && sound?.play(name, n);
function showSound() {
  el("sound").textContent = audioOn ? "소리 켜짐" : "소리 꺼짐";
  el("sound").setAttribute("aria-pressed", audioOn);
}

// ---------- Screens ----------

/** The open dialog covers the header, so the menu needs its own way out. */
function homeLink() {
  const node = h("a.home", "오락실 홈");
  node.href = "/";
  return node;
}

function menu() {
  working = false;
  slowPractice = false;
  state = null;
  scene.clear();
  clearLabels();
  el("hand").replaceChildren();
  buttons = new Map();
  hud();
  const list = h(
    "div.stages",
    ...stages.map((stage, i) =>
      button(
        [
          h("b", String(i + 1)),
          h(
            "span",
            h("strong", stage.title),
            h(
              "small",
              progress.course.drills[i]
                ? `익히기 · ${remaining(progress.course.drills[i])}개 남음`
                : stage.place,
            ),
          ),
          h("i", starText(starsOf(i))),
        ],
        () => briefing(i),
        "stage",
      ),
    ),
  );
  const night = button(
    [
      h("b", "∞"),
      h("span", h("strong", endless.title), h("small", endless.place)),
      h("i", progress.best ? `${progress.best}명` : ""),
    ],
    () => start(-1),
    "stage.night",
  );
  const weakCount = Object.keys(germs).filter((id) => progress.weak[id] > 0);
  const review = button(
    [
      h("b", "✎"),
      h(
        "span",
        h("strong", "오답 진료"),
        h(
          "small",
          weakCount.length >= reviewNeeds
            ? "자주 틀린 균만 모아 한 판"
            : `틀린 균이 ${reviewNeeds}종 모이면 열려요`,
        ),
      ),
      h("i", weakCount.length ? `${weakCount.length}종` : ""),
    ],
    reviewBriefing,
    "stage.review",
  );
  review.disabled = weakCount.length < reviewNeeds;
  show([
    h(
      "div.title",
      heading("항생제 키우기"),
      h("p", "증례로 익히고, 날아오는 세균을 1차 약으로 막으세요!"),
    ),
    course.card(),
    h(
      "div.scroll",
      course.retryCases(progress.recentCases, "지난 진료 "),
      list,
      night,
      review,
    ),
    h(
      "div.actions",
      homeLink(),
      button("세균과 약 도감", () => book(menu), "quiet"),
      button("복습 일정", course.schedule, "quiet"),
    ),
  ]);
}

let practice = null;
function reviewBriefing() {
  working = true;
  practice = reviewStage(progress.weak, (Math.random() * 2 ** 32) >>> 0);
  show(
    [
      h("div.title", heading("오답 진료"), h("p", "맞힐수록 목록에서 빠져요.")),
      h(
        "div.scroll",
        ...practice.germs.map((id) => germCard(id, practice.hand)),
      ),
      h(
        "div.actions",
        button("단계 목록", menu, "quiet"),
        button(
          `오답 진료 시작 · ${practice.goal}명`,
          () => start(-2),
          "primary",
        ),
      ),
    ],
    { escape: menu },
  );
}

function briefing(i) {
  working = true;
  const stage = stages[i];
  const seen = new Set(stages.slice(0, i).flatMap((s) => s.germs));
  const fresh = stage.germs.filter((id) => !seen.has(id));
  const learned = progress.course.learned[i];
  const draft = progress.course.drills[i];
  const met = new Set(stages.slice(0, i).flatMap((s) => s.hosts?.list ?? []));
  const guests = (stage.hosts?.list ?? []).filter((id) => !met.has(id));
  const firstSepsis = stage.sepsis && !stages.slice(0, i).some((s) => s.sepsis);
  show(
    [
      h("div.title", h("small", `${i + 1}단계`), heading(stage.title)),
      h(
        "div.scroll",
        button(
          "속도 반으로 연습 · 기록 제외",
          () => start(i, true),
          "quiet practice",
        ),
        h("h2", "새로 만나는 균"),
        ...fresh.map((id) => germCard(id, stage.hand)),
        guests.length ? h("h2", "약을 가려 써야 하는 환자") : null,
        ...guests.map(hostCard),
        firstSepsis
          ? h(
              "article.host",
              h("strong", "패혈증"),
              h(
                "p",
                "끝나갈 무렵 이름 모를 균 셋이 한꺼번에 와요. 배양 결과 전에는 여럿을 한 번에 잡는 광범위 약도 ‘딱 맞는 처방’이에요. 이름이 나오면 다시 좁게!",
              ),
            )
          : null,
        h("h2", "처방 요령"),
        h(
          "ul.rules",
          h("li", "약 하나가 화면에서 그 약이 듣는 균을 모두 맞혀요."),
          h("li", "맞힌 환자 절반 이상에게 1차 약이면 ‘딱 맞는 처방’이에요."),
          h(
            "li",
            "1차가 아닌 약과 넓은 약은 내성이 빨리 차요. 가득 차면 체력을 잃고 그 약이 잠겨요.",
          ),
          h("li", "헛방이면 잠깐 처방을 못 하고, 맨 앞 균이 빨라져요."),
          stage.hidden
            ? h(
                "li",
                "이름을 가린 균도 와요. 그람염색 색과 모양, 병명으로 맞혀 보세요.",
              )
            : null,
        ),
      ),
      h(
        "div.actions",
        button("목록", menu, "quiet"),
        button(
          draft
            ? `이어서 익히기 · ${remaining(draft)}개`
            : learned
              ? "다시 익히기"
              : `익히기 · ${units[i].length * 2}문제`,
          () => course.learn(i),
          learned ? "quiet" : "primary",
        ),
        button(
          learned ? `진료 시작 · ${stage.goal}명` : "진료 시작",
          () => start(i),
          learned ? "primary" : "quiet",
        ),
      ),
    ],
    { escape: menu },
  );
}

function book(back) {
  const body = h("div.scroll");
  const tabs = h("div.tabs");
  const pages = {
    세균: () => Object.keys(germs).map((id) => germCard(id)),
    약장: () =>
      Object.entries(drugs).map(([id, drug]) => {
        const uses = progress.mastery[id] || 0;
        const level = masteryLevel(uses);
        const need = [5, 15, 40, 80][level - 1];
        const hits = Object.keys(germs).filter((g) =>
          germs[g].works.includes(id),
        );
        const card = h(
          "article.drug",
          h("div.line", h("strong", drug.name), h("b", `Lv.${level}`)),
          h(
            "small",
            `${drug.group} · 내성 ${drug.cost} · ` +
              (need ? `다음 레벨까지 ${need - uses}번` : "최고 레벨"),
          ),
          h("p", hits.map((g) => germs[g].name).join(", ")),
        );
        card.style.setProperty("--drug", drug.color);
        return card;
      }),
    환자: () => Object.keys(hosts).map(hostCard),
  };
  const search = h("input.lookup");
  search.type = "search";
  search.placeholder = "세균·약·환자 검색";
  search.setAttribute("aria-label", search.placeholder);
  search.autocomplete = "off";
  const key = (text) => text.toLowerCase().replace(/[\s.\-/]/g, "");
  const stageGerms =
    state && stageIndex >= 0 ? new Set(state.stage.germs) : null;
  const stageDrugs = state && stageIndex >= 0 ? new Set(state.hand) : null;
  const stageHosts =
    state && stageIndex >= 0 ? new Set(state.stage.hosts?.list ?? []) : null;
  let stageOnly = false;
  const index = Object.entries(pages).map(([name, make]) => ({
    name,
    cards: make().map((node, idx) => {
      const id =
        name === "세균"
          ? Object.keys(germs)[idx]
          : name === "약장"
            ? Object.keys(drugs)[idx]
            : Object.keys(hosts)[idx];
      const inStage =
        name === "세균"
          ? !stageGerms || stageGerms.has(id)
          : name === "약장"
            ? !stageDrugs || stageDrugs.has(id)
            : !stageHosts || stageHosts.has(id);
      return { node, text: key(node.textContent), inStage };
    }),
  }));
  let current = "세균";
  function open(name) {
    current = name;
    const query = key(search.value);
    index.forEach(({ name: label, cards }, i) => {
      const matches = cards.filter(
        (card) => (!stageOnly || card.inStage) && card.text.includes(query),
      );
      const tab = tabs.children[i];
      tab.textContent =
        query || stageOnly ? `${label} ${matches.length}` : label;
      tab.setAttribute("aria-pressed", String(label === name));
      if (label === name) {
        body.replaceChildren(...matches.map((card) => card.node));
        if (!matches.length)
          body.append(h("p.note", "이 탭에 검색 결과가 없어요."));
      }
    });
    body.scrollTop = 0;
  }
  search.oninput = () => open(current);
  tabs.append(
    ...Object.keys(pages).map((name) => button(name, () => open(name))),
  );
  const filterBtn =
    stageGerms
      ? button(
          "이번 단계만",
          () => {
            stageOnly = !stageOnly;
            filterBtn.setAttribute("aria-pressed", String(stageOnly));
            open(current);
          },
          "quiet",
        )
      : null;
  if (filterBtn) filterBtn.setAttribute("aria-pressed", "false");
  open("세균");
  show(
    [
      heading("도감"),
      h("p.note", "진한 약이 1차예요. 맞게 쓴 횟수만큼 약이 자라요."),
      search,
      filterBtn ? h("div.line", tabs, filterBtn) : tabs,
      body,
      button("닫기", back, "primary"),
    ],
    { escape: back },
  );
}

function starProgress() {
  if (stageIndex < 0 || slowPractice) return null;
  const needed = exactNeeded(state);
  const remaining = state.stage.goal - state.cured;
  const hint = !needed
    ? "70% 달성 중"
    : needed > remaining
      ? "다음 판에 70% 도전"
      : `앞으로 ${needed}번 더 딱 맞히면 70% 이상`;
  return h(
    "div.star-progress",
    h(
      "strong",
      `완치 ${state.cured}/${state.stage.goal}명 · 체력 ${state.hearts}/${maxHearts}칸`,
    ),
    h(
      "span",
      `명중 ${state.goodShots}번 중 딱 맞는 처방 ${state.exactShots}번`,
    ),
    h("b", hint),
    tourAt !== null ? h("span", "오늘 한 바퀴 ✓") : null,
  );
}

function pause() {
  if (!state || paused) return;
  working = false;
  show(
    [
      heading(slowPractice ? "연습 잠깐 멈춤" : "잠깐 멈춤"),
      starProgress(),
      button("계속하기", resume, "primary"),
      button(
        "도감 보기",
        () => book(() => (dialog.close(), (paused = false), pause())),
        "quiet",
      ),
      button(
        "처음부터 다시",
        () =>
          start(stageIndex, slowPractice, slowPractice ? roundSeed : undefined),
        "quiet",
      ),
      button("그만두고 단계 목록", menu, "quiet"),
    ],
    { escape: resume },
  );
}

function perkScreen() {
  show([
    heading("하나를 고르세요"),
    h("p.note", "이번 진료가 끝날 때까지 이어져요."),
    ...state.pendingPerk.map((perk) =>
      button(
        [h("strong", perk.name), h("small", perk.text)],
        () => {
          choosePerk(state, perk.id);
          resume();
        },
        "perk",
      ),
    ),
  ]);
}

function finish() {
  const won = state.finished === "win";
  if (slowPractice) {
    const missed = Object.keys(state.mistakes).sort(
      (a, b) => state.mistakes[b] - state.mistakes[a],
    );
    working = false;
    beep(won ? "win" : "lose");
    show([
      heading("연습 끝"),
      h(
        "p.note",
        `완치 ${state.cured}/${state.stage.goal}명 · 1차 약 처방 ${Math.floor(precision(state) * 100 + 1e-9)}%\n별, 약 레벨과 오답 기록은 그대로예요.`,
      ),
      h(
        "div.scroll",
        ...Object.keys(state.hostMistakes).map(hostCard),
        ...missed.map((id) => germCard(id, state.hand)),
      ),
      button(
        "같은 판 다시 연습",
        () => start(stageIndex, true, roundSeed),
        "quiet",
      ),
      h(
        "div.actions",
        button("목록", menu, "quiet"),
        button("보통 속도로 도전", () => start(stageIndex), "primary"),
      ),
    ]);
    return;
  }
  const night = stageIndex === -1;
  const review = stageIndex === -2;
  const earned = stars(state);
  const before = night ? progress.best : starsOf(stageIndex);
  const grown = Object.keys(state.mastery).filter(
    (id) =>
      masteryLevel(state.mastery[id]) > masteryLevel(progress.mastery[id]),
  );
  progress.mastery = state.mastery;
  progress.weak = updateWeak(progress.weak, state);
  progress.known = updateKnown(progress.known, state);
  // Save only case identifiers from gameplay, never a test question or answer.
  progress.recentCases = Object.keys(state.caseMistakes)
    .filter((id) => Object.hasOwn(items, id))
    .sort((a, b) => state.caseMistakes[b] - state.caseMistakes[a]);
  if (night) progress.best = Math.max(progress.best, state.cured);
  else if (won && !review) {
    const old = progress.stages[stageIndex];
    progress.stages[stageIndex] = {
      stars: Math.max(before, earned),
      score: Math.max(Number(old?.score) || 0, state.score),
    };
  }
  save();
  beep(won ? "win" : "lose");

  const wrong = Object.entries(state.mistakes)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const wrongHosts = Object.keys(state.hostMistakes);
  const left = Object.keys(progress.weak).length;
  const percent = (n) => Math.round(n * 100) + "%";
  const targets = [
    state.hearts < 3 && "체력 3칸 남기기",
    exactNeeded(state) > 0 && "1차 약 처방 70% 채우기",
  ].filter(Boolean);
  const next = stageIndex + 1;
  const last = !night && !review && next === stages.length;
  show([
    h(
      "div.title",
      heading(
        won
          ? review
            ? "오답 진료 끝!"
            : "오늘 진료 끝!"
          : night
            ? `${state.cured}명을 지켰어요`
            : "의사도 쓰러졌어요…",
      ),
      won ? h("div.stars", starText(earned)) : null,
      night && state.cured > before ? h("p", "밤샘 최고 기록!") : null,
      review ? h("p.note", `남은 오답 ${left}종`) : null,
      won && targets.length
        ? h("p.note", "다음 별 목표 · " + targets.join(" · "))
        : null,
    ),
    h(
      "div.scroll",
      h(
        "dl",
        h("div", h("dt", "점수"), h("dd", state.score.toLocaleString("ko-KR"))),
        h("div", h("dt", "처방 명중률"), h("dd", percent(accuracy(state)))),
        h(
          "div",
          h("dt", "1차 약 처방"),
          h("dd", Math.floor(precision(state) * 100 + 1e-9) + "%"),
        ),
        h("div", h("dt", "최고 연속"), h("dd", String(state.maxCombo))),
      ),
      h(
        "p.note",
        `처방 ${state.shots}번 중 ${state.goodShots}번 명중 · 딱 맞는 처방 ${state.exactShots}번 · 놓친 균 ${state.escaped}마리`,
      ),
      tourAt !== null ? h("p.note", "딱 맞는 처방 3번 · 오늘 한 바퀴 ✓") : null,
      grown.length
        ? h("p.grown", "약이 자랐어요! ", ...grown.map((id) => chip(id)))
        : null,
      wrong.length || wrongHosts.length ? h("h2", "오답 노트") : null,
      !won && stageIndex >= 0
        ? button(
            "방금 판 느리게 연습 · 기록 제외",
            () => start(stageIndex, true, roundSeed),
            "quiet practice",
          )
        : null,
      course.retryCases(progress.recentCases),
      ...wrongHosts.map(hostCard),
      ...wrong.map(([id]) => germCard(id)),
    ),
    h(
      "div.actions",
      button("단계 목록", menu, "quiet"),
      review
        ? left >= reviewNeeds
          ? button("한 번 더", reviewBriefing, "primary")
          : null
        : won && next < stages.length
          ? button("다음 단계", () => briefing(next), "primary")
          : won && last && course.testOpen("post")
            ? button("확인 문제 풀기", () => course.test("post"), "primary")
            : button("다시 하기", () => start(stageIndex), "primary"),
    ),
  ]);
}

// ---------- Playing ----------

function start(i, slow = false, seed = (Math.random() * 2 ** 32) >>> 0) {
  wakeSound();
  working = true;
  slowPractice = slow;
  tourAt = null;
  roundSeed = seed;
  stageIndex = i;
  state = createGame(i === -1 ? endless : i === -2 ? practice : stages[i], {
    seed,
    mastery: progress.mastery,
    known: progress.known,
  });
  state.events.length = 0;
  scene.clear();
  clearLabels();
  dealHand();
  say(
    slowPractice
      ? "절반 속도 연습 · 별과 약 레벨은 그대로예요."
      : "균이 다가오면 듣는 약을 누르세요.",
  );
  carry = 0;
  resume();
}

function dealHand() {
  buttons = new Map(
    state.hand.map((id, i) => {
      const drug = drugs[id];
      const node = button(
        [
          h("strong", drug.name),
          h("small", drug.group),
          h("em", `Lv.${masteryLevel(state.mastery[id])}`),
          h("i"),
        ],
        null,
        "drug-key",
      );
      node.style.setProperty("--drug", drug.color);
      node.dataset.drug = id;
      node.dataset.key = i < 9 ? i + 1 : i === 9 ? 0 : "";
      // Pointer down feels faster than click; click still serves keyboards.
      node.onpointerdown = (event) => {
        if (event.button === 0) shoot(id);
      };
      node.onclick = (event) => {
        if (event.detail === 0) shoot(id);
      };
      return [id, node];
    }),
  );
  el("hand").replaceChildren(...buttons.values());
  el("hand").dataset.count = state.hand.length;
}

let sayUntil = 0;
function say(text, kind = "") {
  el("feedback").textContent = text;
  el("feedback").className = kind;
  sayUntil = clock + 3;
}

function shoot(id) {
  if (paused || !state) return;
  wakeSound();
  if (!fire(state, id)) return;
  handleEvents();
}

function handleEvents() {
  for (const event of state.events.splice(0)) {
    scene.react(event, clock);
    if (event.type === "deal") {
      dealHand();
      say("근무 교대! 약장이 바뀌었어요.", "warn");
    }
    if (event.type === "sepsis") {
      beep("resist");
      say("패혈증! 배양 결과 전이에요. 넓게 시작하세요.", "bad");
    }
    if (event.type === "culture")
      say("배양 결과가 나왔어요. 이제 좁게!", "warn");
    if (event.type === "hurt") {
      beep("hurt");
      const id = event.entry.germ;
      say(
        `${germs[id].name} → ${drugs[preferred(id, state.hand, event.entry.host)[0]]?.name ?? "?"}`,
        "bad",
      );
    }
    if (event.type === "fire") {
      explain(event);
      if (
        !outdated &&
        !slowPractice &&
        stageIndex >= 0 &&
        event.exact &&
        state.exactShots === 3
      ) {
        const key = "jisong-arcade:tour:v1:antibiotics";
        const today = Math.floor((Date.now() + 9 * 3600000) / 86400000);
        if (read(key) !== today) {
          write(key, today);
          if (read(key) === today) tourAt = state.time;
        }
      }
    }
  }
  if (state.finished) {
    paused = true;
    const done = state;
    setTimeout(() => !outdated && state === done && finish(), 650);
  } else if (state.pendingPerk) {
    paused = true;
    const at = state;
    setTimeout(() => !outdated && state === at && perkScreen(), 450);
  }
}

function explain(shot) {
  const name = germs[shot.target.germ].name;
  const drug = drugs[shot.drug].name;
  const safest = ({ germ, host }) =>
    drugs[preferred(germ, state.hand, host)[0]]?.name;
  const right = safest(shot.target);
  if (shot.resisted) {
    beep("resist");
    say(`${drug} 내성 발생! 체력 −1, 잠시 못 써요.`, "bad");
  } else if (shot.angry.length) {
    beep("miss");
    say("O157에 항생제는 금기! 독소가 터졌어요 → 수액", "bad");
  } else if (shot.refused.length) {
    beep("miss");
    const patient = shot.refused[0];
    say(
      `${hosts[patient.host].name}에게 ${drug}? 금기! → ${safest(patient)}`,
      "bad",
    );
  } else if (shot.miss) {
    beep("miss");
    say(`${name}에 ${drug}? 헛방! → ${right}`, "bad");
  } else if (!shot.kills.length) {
    beep("weak");
    say(`${name} · ${drug}: 조금만 들어요. 한 번 더!`, "warn");
  } else if (shot.empirical) {
    beep("exact", state.combo);
    say(
      `경험적 광범위 치료 성공! ${shot.kills.length}종 +${shot.points}`,
      "good",
    );
  } else if (shot.exact) {
    beep("exact", state.combo);
    say(
      shot.kills.length > 1
        ? `한 번에 ${shot.kills.length}명! +${shot.points}`
        : `딱 맞는 처방! ${germs[shot.kills[0].germ].name} · ${drug} +${shot.points}`,
      "good",
    );
  } else {
    beep("good");
    say(`들었지만 1차는 따로 있어요 → ${drugs[shot.best].name}`, "warn");
  }
}

function clearLabels() {
  labels.clear();
  el("labels").replaceChildren();
}

function drawLabels() {
  const target = front(state);
  const alive = new Set();
  for (const entry of state.field) {
    alive.add(entry.id);
    let node = labels.get(entry.id);
    if (node && node.classList.contains("hidden-name") && !entry.hidden) {
      node.remove(); // The culture is back: write the label again with a name.
      node = null;
    }
    if (!node) {
      const germ = germs[entry.germ];
      node = h(
        "div.label",
        h(
          "strong",
          !entry.hidden ? germ.name : entry.revealAt ? "배양 중…" : "이름 미상",
        ),
        h("small", entry.hidden ? germ.look : entry.illness),
        entry.hidden ? h("small", entry.illness) : null,
        entry.host ? h("em", hosts[entry.host].name) : null,
      );
      if (entry.hidden) node.classList.add("hidden-name");
      labels.set(entry.id, node);
      el("labels").append(node);
    }
    const [x, y] = scene.place(entry);
    node.style.left = Math.min(83, Math.max(17, x)) + "%";
    node.style.top = y + "%";
    if (entry.hidden && entry.revealAt) {
      const left = Math.max(1, Math.ceil(entry.revealAt - state.time));
      setText(node.querySelector("strong"), `배양 중… ${left}초`);
    }
    node.classList.toggle("damaged", entry.hp === 1);
    node.classList.toggle("front", entry === target);
    node.classList.toggle("danger", entry.y > 0.65);
  }
  for (const [id, node] of labels)
    if (!alive.has(id)) {
      node.remove();
      labels.delete(id);
    }
}

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function hud() {
  const hearts = state ? Math.max(0, state.hearts) : maxHearts;
  setText(el("hearts"), "♥".repeat(hearts) + "♡".repeat(maxHearts - hearts));
  el("hearts").setAttribute("aria-label", `체력 ${maxHearts}칸 중 ${hearts}칸`);
  const goal = state?.stage.endless ? "" : `/${state?.stage.goal ?? 0}`;
  setText(el("cured"), state ? `완치 ${state.cured}${goal}` : "항생제 키우기");
  // Keep the explanation of the shot visible, even on the smallest screens.
  const tourNow = tourAt !== null && state && state.time - tourAt < 3;
  const score = el("score");
  score.classList.toggle("toured", Boolean(tourNow));
  setText(
    score,
    tourNow
      ? "한 바퀴 ✓"
      : slowPractice
        ? "연습 ×0.5"
        : state
          ? state.score.toLocaleString("ko-KR")
          : "",
  );
  const gauge = state?.gauge ?? 0;
  el("gauge").querySelector("i").style.width = gauge + "%";
  el("gauge").classList.toggle("high", gauge > 65);
  el("combo").hidden = !state || state.combo < 2;
  if (state) setText(el("combo"), `${state.combo}연속`);
  el("stun").hidden = !state || state.stunned <= state.time;
  if (!state) return;
  const target = front(state);
  const hint =
    state.perks.culture && target && target.y > 0.5
      ? preferred(target.germ, state.hand, target.host)[0]
      : null;
  const hasVolatile = state.field.some((entry) => germs[entry.germ].volatile);
  for (const [id, node] of buttons) {
    const lock = (state.locked[id] || 0) - state.time;
    const wait = (state.ready[id] || 0) - state.time;
    const part = lock > 0 ? 1 : Math.max(0, wait / cooldown(state, id));
    const caution =
      (hasVolatile && id !== "rest") ||
      state.field.some((entry) => entry.host && banned(id, entry.host));
    node.style.setProperty("--wait", Math.min(1, part));
    node.classList.toggle("locked", lock > 0);
    node.classList.toggle("hint", id === hint);
    node.classList.toggle("caution", caution && lock <= 0);
    node.setAttribute("aria-disabled", lock > 0 || wait > 0);
    setText(
      node.querySelector("em"),
      lock > 0
        ? `내성 ${Math.ceil(lock)}`
        : `Lv.${masteryLevel(state.mastery[id])}`,
    );
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  clock += dt;
  if (
    working &&
    !slowPractice &&
    !document.hidden &&
    !progress.course.tests.post
  )
    progress.course.seconds += dt;
  if (state && !paused) {
    carry += slowPractice ? dt / 2 : dt;
    while (carry >= step && !paused) {
      tick(state);
      carry -= step;
      if (state.events.length || state.finished) handleEvents();
    }
    if (audioOn) sound?.music(state.hearts <= 2);
  }
  scene.draw(state, clock, dt, still.matches);
  if (state) {
    drawLabels();
    hud();
    if (clock > sayUntil && el("feedback").className)
      el("feedback").className = "";
  }
}

el("book").onclick = () => {
  if (state && !paused) book(resume);
};
el("pause").onclick = pause;
el("sound").onclick = () => {
  audioOn = !audioOn;
  write(soundKey, audioOn);
  showSound();
  wakeSound();
};
document.addEventListener("keydown", (event) => {
  if (paused || !state || event.repeat) return;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === "Escape" || event.key === "p") {
    event.preventDefault();
    return pause();
  }
  if (/^\d$/.test(event.key)) {
    const id = state.hand[(Number(event.key) + 9) % 10];
    if (id) shoot(id);
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
});

// An older tab must not submit its copy over another tab's answers.
let outdated = false;
window.addEventListener("storage", (event) => {
  if (event.key === soundKey && event.newValue === "false") {
    audioOn = false;
    showSound();
    void sound?.audio.suspend();
    return;
  }
  if (outdated || (event.key !== testKey && event.key !== saveKey)) return;
  outdated = true;
  working = false;
  show([
    heading("다른 탭에서 기록이 바뀌었어요"),
    h(
      "p.note",
      "이 탭은 잠시 멈췄어요. 저장된 기록을 불러오면 아직 저장하지 않은 이 판은 끝나요.",
    ),
    h(
      "div.actions",
      homeLink(),
      button("최신 기록 불러오기", () => location.reload(), "primary"),
    ),
  ]);
});

const course = createCourse({
  progress,
  draft: read(testKey),
  saveDraft: (draft) => {
    write(testKey, draft);
    if (draft) write(saveKey, progress);
  },
  save,
  show,
  menu,
  briefing,
  start,
  starsOf,
  work: () => (working = true),
  beep: (name) => {
    wakeSound();
    beep(name, 0);
  },
});

showSound();
menu();
requestAnimationFrame(frame);
