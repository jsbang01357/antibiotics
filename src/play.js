import { answers, drugs, endless, germs, stages } from "./data.js";
import {
  accuracy,
  choosePerk,
  cooldown,
  createGame,
  fire,
  front,
  masteryLevel,
  maxHearts,
  precision,
  stars,
  step,
  tick,
} from "./game.js";
import { createScene, germIcon } from "./art.js";
import { createSound } from "./music.js";

const el = (id) => document.getElementById(id);
const saveKey = "antibiotics:progress:v1";
// The arcade home reads only this summary, and shares the sound switch.
const recordKey = "jisong-arcade:record:antibiotics";
const soundKey = "jisong-arcade:sound:v1";
const still = matchMedia("(prefers-reduced-motion: reduce)");
const everything = new URLSearchParams(location.search).has("all");
const endlessAfter = 4; // Clear this many stages to open the endless shift.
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
};
let audioOn = read(soundKey) !== false;
let sound = null;
let state = null;
let stageIndex = 0;
let paused = true;
let last = 0;
let carry = 0;
let clock = 0;
const labels = new Map();
let buttons = new Map();

const starsOf = (i) => Number(progress.stages[i]?.stars) || 0;
const totalStars = () => stages.reduce((sum, _, i) => sum + starsOf(i), 0);
const unlocked = (i) => everything || i === 0 || starsOf(i - 1) > 0;
const endlessOpen = () => everything || starsOf(endlessAfter - 1) > 0;
const starText = (n) => "★".repeat(n) + "☆".repeat(3 - n);

function save() {
  write(saveKey, progress);
  const cleared = stages.filter((_, i) => starsOf(i)).length;
  write(recordKey, {
    v: 1,
    text:
      `${cleared}/${stages.length}단계` +
      (progress.best ? ` · 밤샘 ${progress.best}명` : ""),
    action: "이어하기",
    score: [`★ ${totalStars()}/${stages.length * 3}`],
  });
}

/** Tiny DOM helper: h("p.note", "text", child). */
function h(tag, ...children) {
  const [name, ...classes] = tag.split(".");
  const node = document.createElement(name);
  if (classes.length) node.className = classes.join(" ");
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}
function button(text, onclick, kind = "") {
  const node = h("button" + (kind && "." + kind), ...[text].flat());
  node.type = "button";
  node.onclick = onclick;
  return node;
}
const chip = (id) => {
  const node = h("span.chip", drugs[id].name);
  node.style.setProperty("--drug", drugs[id].color);
  return node;
};
const heading = (text) => {
  const node = h("h1", text);
  node.id = "heading";
  return node;
};

let onEscape = null;
function show(nodes, { escape = null, wide = false } = {}) {
  paused = true;
  onEscape = escape;
  el("content").replaceChildren(...nodes);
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

function menu() {
  state = null;
  scene.clear();
  clearLabels();
  el("hand").replaceChildren();
  buttons = new Map();
  hud();
  const list = h(
    "div.stages",
    ...stages.map((stage, i) => {
      const open = unlocked(i);
      const node = button(
        [
          h("b", String(i + 1)),
          h("span", h("strong", stage.title), h("small", stage.place)),
          h("i", open ? starText(starsOf(i)) : "잠김"),
        ],
        () => briefing(i),
        "stage",
      );
      node.disabled = !open;
      return node;
    }),
  );
  const night = button(
    [
      h("b", "∞"),
      h(
        "span",
        h("strong", endless.title),
        h(
          "small",
          endlessOpen() ? endless.place : `${endlessAfter}단계를 깨면 열려요`,
        ),
      ),
      h("i", progress.best ? `${progress.best}명` : ""),
    ],
    () => start(-1),
    "stage.night",
  );
  night.disabled = !endlessOpen();
  show([
    h(
      "div.title",
      heading("항생제 키우기"),
      h("p", "환자에게서 세균이 날아와요. 그 균에 듣는 약을 눌러 막으세요!"),
    ),
    h("div.scroll", list, night),
    button("세균과 약 도감", () => book(menu), "quiet"),
  ]);
}

function germCard(id, hand) {
  const germ = germs[id];
  const works = hand ? answers(id, hand) : germ.works;
  return h(
    "article.germ",
    germIcon(id),
    h(
      "div",
      h("strong", germ.name),
      h("small", `${germ.ko} · ${germ.look}`),
      h("p", germ.tip),
      h("div.chips", ...works.map(chip)),
    ),
  );
}

function briefing(i) {
  const stage = stages[i];
  const seen = new Set(stages.slice(0, i).flatMap((s) => s.germs));
  const fresh = stage.germs.filter((id) => !seen.has(id));
  show(
    [
      h("div.title", h("small", `${i + 1}단계`), heading(stage.title)),
      h(
        "div.scroll",
        h("h2", "새로 만나는 균"),
        ...fresh.map((id) => germCard(id, stage.hand)),
        h("h2", "처방 요령"),
        h(
          "ul.rules",
          h("li", "약 하나가 화면에서 그 약이 듣는 균을 모두 맞혀요."),
          h(
            "li",
            "넓은 약일수록 내성이 빨리 차요. 가득 차면 체력을 잃고 그 약이 잠겨요.",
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
        button("단계 목록", menu, "quiet"),
        button(`진료 시작 · ${stage.goal}명`, () => start(i), "primary"),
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
  };
  function open(name) {
    for (const tab of tabs.children)
      tab.setAttribute("aria-pressed", tab.textContent === name);
    body.replaceChildren(...pages[name]());
    body.scrollTop = 0;
  }
  tabs.append(
    ...Object.keys(pages).map((name) => button(name, () => open(name))),
  );
  open("세균");
  show(
    [
      heading("도감"),
      h("p.note", "맞게 쓴 횟수만큼 약이 자라서 준비가 빨라져요."),
      tabs,
      body,
      button("닫기", back, "primary"),
    ],
    { escape: back },
  );
}

function pause() {
  if (!state || paused) return;
  show(
    [
      heading("잠깐 멈춤"),
      button("계속하기", resume, "primary"),
      button(
        "도감 보기",
        () => book(() => (dialog.close(), (paused = false), pause())),
        "quiet",
      ),
      button("처음부터 다시", () => start(stageIndex), "quiet"),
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
  const night = stageIndex < 0;
  const earned = stars(state);
  const before = night ? progress.best : starsOf(stageIndex);
  const grown = Object.keys(state.mastery).filter(
    (id) =>
      masteryLevel(state.mastery[id]) > masteryLevel(progress.mastery[id]),
  );
  progress.mastery = state.mastery;
  if (night) progress.best = Math.max(progress.best, state.cured);
  else if (won) {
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
  const percent = (n) => Math.round(n * 100) + "%";
  const next = stageIndex + 1;
  show([
    h(
      "div.title",
      heading(
        won
          ? "오늘 진료 끝!"
          : night
            ? `${state.cured}명을 지켰어요`
            : "의사도 쓰러졌어요…",
      ),
      won ? h("div.stars", starText(earned)) : null,
      night && state.cured > before ? h("p", "밤샘 최고 기록!") : null,
      won && earned < 3
        ? h("p.note", "별: 완주 · 체력 3칸 이상 · 딱 맞는 처방 70% 이상")
        : null,
    ),
    h(
      "div.scroll",
      h(
        "dl",
        h("div", h("dt", "점수"), h("dd", state.score.toLocaleString("ko-KR"))),
        h("div", h("dt", "명중"), h("dd", percent(accuracy(state)))),
        h("div", h("dt", "딱 맞는 처방"), h("dd", percent(precision(state)))),
        h("div", h("dt", "최고 연속"), h("dd", String(state.maxCombo))),
      ),
      grown.length
        ? h("p.grown", "약이 자랐어요! ", ...grown.map((id) => chip(id)))
        : null,
      wrong.length ? h("h2", "오답 노트") : null,
      ...wrong.map(([id]) => germCard(id)),
    ),
    h(
      "div.actions",
      button("단계 목록", menu, "quiet"),
      won && next < stages.length
        ? button("다음 단계", () => briefing(next), "primary")
        : button("다시 하기", () => start(stageIndex), "primary"),
    ),
  ]);
}

// ---------- Playing ----------

function start(i) {
  wakeSound();
  stageIndex = i;
  state = createGame(i < 0 ? endless : stages[i], {
    seed: (Math.random() * 2 ** 32) >>> 0,
    mastery: progress.mastery,
  });
  state.events.length = 0;
  scene.clear();
  clearLabels();
  dealHand();
  say("균이 다가오면 듣는 약을 누르세요.");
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
    if (event.type === "hurt") {
      beep("hurt");
      const id = event.entry.germ;
      say(
        `${germs[id].name} → ${drugs[answers(id, state.hand)[0]]?.name ?? "?"}`,
        "bad",
      );
    }
    if (event.type === "fire") explain(event);
  }
  if (state.finished) {
    paused = true;
    const done = state;
    setTimeout(() => state === done && finish(), 650);
  } else if (state.pendingPerk) {
    paused = true;
    const at = state;
    setTimeout(() => state === at && perkScreen(), 450);
  }
}

function explain(shot) {
  const name = germs[shot.target.germ].name;
  const drug = drugs[shot.drug].name;
  const right = drugs[answers(shot.target.germ, state.hand)[0]]?.name;
  if (shot.resisted) {
    beep("resist");
    say(`${drug} 내성 발생! 체력 −1, 잠시 못 써요.`, "bad");
  } else if (shot.angry.length) {
    beep("miss");
    say("O157에 항생제는 금기! 독소가 터졌어요 → 수액", "bad");
  } else if (shot.miss) {
    beep("miss");
    say(`${name}에 ${drug}? 헛방! → ${right}`, "bad");
  } else if (!shot.kills.length) {
    beep("weak");
    say(`${name} · ${drug}: 조금만 들어요. 한 번 더!`, "warn");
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
    say(`들었지만 넓어요. 더 좁은 약: ${drugs[shot.best].name}`, "warn");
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
    if (!node) {
      const germ = germs[entry.germ];
      node = h(
        "div.label",
        h("strong", entry.hidden ? "이름 미상" : germ.name),
        h("small", entry.hidden ? germ.look : entry.illness),
        entry.hidden ? h("small", entry.illness) : null,
      );
      if (entry.hidden) node.classList.add("hidden-name");
      labels.set(entry.id, node);
      el("labels").append(node);
    }
    const [x, y] = scene.place(entry);
    node.style.left = Math.min(83, Math.max(17, x)) + "%";
    node.style.top = y + "%";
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
  setText(el("score"), state ? state.score.toLocaleString("ko-KR") : "");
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
      ? answers(target.germ, state.hand)[0]
      : null;
  for (const [id, node] of buttons) {
    const lock = (state.locked[id] || 0) - state.time;
    const wait = (state.ready[id] || 0) - state.time;
    const part = lock > 0 ? 1 : Math.max(0, wait / cooldown(state, id));
    node.style.setProperty("--wait", Math.min(1, part));
    node.classList.toggle("locked", lock > 0);
    node.classList.toggle("hint", id === hint);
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
  if (state && !paused) {
    carry += dt;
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

showSound();
menu();
requestAnimationFrame(frame);
