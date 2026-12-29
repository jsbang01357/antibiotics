import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
// @ts-expect-error The game is plain JavaScript.
import { germs, hosts, preferred, stages } from "../../src/data.js";
// @ts-expect-error The game is plain JavaScript.
import { items, right } from "../../src/cases.js";

const shots = process.env.SHOTS;
const snap = (page: Page, name: string) =>
  shots ? page.screenshot({ path: `${shots}/${name}.png` }) : null;

/** Reads the front label like a player would, then presses the right button. */
async function playStage(
  page: Page,
  index: number,
  name = "",
  until = async () => false,
) {
  const { hand } = stages[index];
  const table: Record<string, string> = {};
  for (const id of stages[index].germs)
    for (const [host, tag] of [
      [null, ""],
      ...Object.entries<any>(hosts).map(([k, v]) => [k, v.name]),
    ])
      for (const key of [germs[id].name, germs[id].look, ...germs[id].cases])
        table[key + "|" + tag] = preferred(id, hand, host)[0];
  for (let i = 0; i < 1500; i++) {
    if (await until()) return;
    const status = await page.evaluate((table) => {
      const dialog = document.querySelector<HTMLDialogElement>("#overlay")!;
      if (dialog.open) {
        const perk = dialog.querySelector<HTMLElement>(".perk");
        if (!perk) return "over";
        perk.click();
        return "perk";
      }
      const front = document.querySelector(".label.front");
      if (!front || !document.querySelector("#stun")!.hasAttribute("hidden"))
        return "";
      const tag = front.querySelector("em")?.textContent ?? "";
      const words = [...front.children].map((n) => n.textContent!);
      const drug = words.map((w) => table[w + "|" + tag]).find(Boolean)!;
      const key = document.querySelector<HTMLElement>(`[data-drug="${drug}"]`)!;
      if (key.getAttribute("aria-disabled") === "true") return "";
      key.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
      );
      return "fire";
    }, table);
    if (status === "over") return;
    await page.clock.runFor(i % 2 ? 500 : 900);
    if (name && i === 24) await snap(page, name);
  }
  throw new Error("stage did not end");
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  (page as any).errors = errors;
  await page.clock.install({ time: new Date("2026-12-22T01:00:00Z") });
  await page.setViewportSize({ width: 390, height: 844 });
});
test.afterEach(({ page }) => expect((page as any).errors).toEqual([]));

test("배포 직후 첫 파일이 404이면 새로 불러오고 성공 시 재시도 횟수를 지운다", async ({
  page,
}) => {
  await page.route(
    "**/antibiotics/assets/antibiotics-*.js",
    (route) => route.fulfill({ status: 404, body: "not ready" }),
    { times: 1 },
  );
  await page.goto("/antibiotics");
  const notice = page.getByRole("dialog", { name: "불러오기 안내" });
  await expect(notice).toContainText("새 버전");
  await expect(notice).toBeHidden({ timeout: 12000 });
  await expect(page.locator(".stage").first()).toBeVisible({ timeout: 12000 });
  await page.waitForLoadState();
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("jisong-arcade:retry:" + location.pathname),
    ),
  ).toBeNull();
});

test("처음부터 모든 단계가 열려 있고, 다시 와도 기록이 이어진다", async ({
  page,
}) => {
  await page.goto("/antibiotics");
  await page.clock.runFor(300);
  await snap(page, "1-menu");
  await expect(page.locator(".stage:not(.review):disabled")).toHaveCount(0);
  await expect(page.locator(".stage")).toHaveCount(9);
  await page.getByRole("button", { name: /동네 의원/ }).click();
  await snap(page, "2-brief");
  await page.getByRole("button", { name: /진료 시작/ }).click();
  await playStage(page, 0, "3-stage1");
  expect(
    await page.evaluate(() =>
      localStorage.getItem("jisong-arcade:tour:v1:antibiotics"),
    ),
  ).toBe(
    await page.evaluate(() =>
      String(Math.floor((Date.now() + 32400000) / 86400000)),
    ),
  );
  await expect(
    page.getByRole("heading", { name: "오늘 진료 끝!" }),
  ).toBeVisible();
  await snap(page, "4-result");
  await expect(page.getByText(/오늘 한 바퀴/)).toBeVisible();
  const record = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("jisong-arcade:record:antibiotics")!),
  );
  expect(record).toMatchObject({ v: 1, action: "이어하기", milestone: 1 });
  await page.reload();
  await page.clock.runFor(300);
  await expect(
    page.getByRole("button", { name: /동네 의원.*★/ }),
  ).toBeVisible();
  await page.getByRole("link", { name: "오락실 홈" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("일시정지에서 다음 별까지 남은 횟수와 명중 수를 가로로도 확인한다", async ({
  page,
}) => {
  await page.goto("/antibiotics");
  await page.getByRole("button", { name: /동네 의원/ }).click();
  await page.getByRole("button", { name: /진료 시작/ }).click();
  const pause = page.getByRole("button", { name: "일시정지" });
  await pause.click();
  await expect(page.locator(".star-progress")).toContainText("1번 더");
  await page.getByText("계속하기").click();
  await playStage(
    page,
    0,
    "",
    async () => await page.locator("#combo").isVisible(),
  );
  await pause.click();
  await expect(page.locator(".star-progress")).toContainText("70% 달성 중");
  await page.setViewportSize({ width: 568, height: 320 });
  for (const button of await page.getByRole("dialog").getByRole("button").all())
    await expect(button).toBeInViewport({ ratio: 1 });
  await snap(page, "star-check");
  await page.getByText("계속하기").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 568 });
  await playStage(
    page,
    0,
    "",
    async () => await page.locator("#score.toured").isVisible(),
  );
  await expect(page.locator("#score")).toHaveText("한 바퀴 ✓");
  await expect(page.locator("#feedback")).toContainText("딱 맞는 처방");
  await snap(page, "tour-shot");
  await pause.click();
  await expect(page.locator(".star-progress")).toContainText("오늘 한 바퀴");
  await page.getByText("계속하기").click();
  await page.clock.runFor(3500);
  await expect(page.locator("#score")).toHaveText(/^[\d,]+$/);
});

test("절반 속도 연습은 같은 판을 반복해도 저장과 보상을 바꾸지 않는다", async ({
  page,
}) => {
  await page.clock.pauseAt(new Date("2026-12-22T01:01:00Z"));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/antibiotics");
  await page.clock.runFor(300);
  const records = () =>
    page.evaluate(() =>
      ["antibiotics:progress:v1", "jisong-arcade:record:antibiotics"].map(
        (key) => localStorage.getItem(key),
      ),
    );
  const before = await records();
  await page.getByRole("button", { name: /동네 의원/ }).click();
  await page.getByRole("button", { name: /속도 반으로 연습/ }).click();
  await page.clock.runFor(700);
  await expect(page.locator(".label.front")).toHaveCount(0);
  await page.clock.runFor(2200);
  const first = await page.locator(".label.front").innerText();
  await expect(page.locator("#score")).toHaveText("연습 ×0.5");
  await snap(page, "slow-practice");
  await page.getByRole("button", { name: "일시정지" }).click();
  await page.getByRole("button", { name: "처음부터 다시" }).click();
  await page.clock.runFor(2900);
  expect(await page.locator(".label.front").innerText()).toBe(first);
  await playStage(page, 0);
  await expect(page.getByRole("heading", { name: "연습 끝" })).toBeVisible();
  expect(
    await page.evaluate(() =>
      localStorage.getItem("jisong-arcade:tour:v1:antibiotics"),
    ),
  ).toBeNull();
  expect(await records()).toEqual(before);
  await page.getByText("같은 판 다시 연습").click();
  await page.clock.runFor(2900);
  expect(await page.locator(".label.front").innerText()).toBe(first);
  await page.clock.runFor(180000);
  await expect(page.getByRole("heading", { name: "연습 끝" })).toBeVisible();
  expect(await records()).toEqual(before);
  await page.getByText("보통 속도로 도전").click();
  await page.clock.runFor(700);
  await expect(page.locator("#score")).toHaveText("0");
  await expect(page.locator(".label.front")).toBeVisible();
});

test("마지막 단계까지 약 10개로 완주한다", async ({ page }) => {
  await page.goto("/antibiotics");
  await page.clock.runFor(300);
  await page.getByRole("button", { name: /감염내과 당직/ }).click();
  await page.getByRole("button", { name: /진료 시작/ }).click();
  await page.setViewportSize({ width: 568, height: 320 });
  await expect(page.locator("#hand button")).toHaveCount(10);
  for (const control of await page.locator("#hand button,#arena,#pause").all())
    await expect(control).toBeInViewport({ ratio: 0.99 });
  await snap(page, "antibiotics-wide");
  await page.setViewportSize({ width: 390, height: 844 });
  await playStage(page, 6, "5-stage7");
  await expect(
    page.getByRole("heading", { name: "오늘 진료 끝!" }),
  ).toBeVisible();
});

test("가만히 있으면 지고 오답 노트가 나온다", async ({ page }) => {
  await page.goto("/antibiotics");
  await page.clock.runFor(300);
  await page.getByRole("button", { name: /중환자실/ }).click();
  await page.getByRole("button", { name: /진료 시작/ }).click();
  await page.clock.runFor(9000);
  await snap(page, "6-icu");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "잠깐 멈춤" })).toBeVisible();
  await page.getByRole("button", { name: "계속하기" }).click();
  await page.clock.runFor(60000);
  await expect(page.getByText("오답 노트")).toBeVisible();
  await snap(page, "7-lose");
  await page.getByRole("button", { name: /오답 \d+개 연습하기/ }).click();
  await expect(page.getByRole("heading", { name: "오답 연습" })).toBeVisible();
  await expect(page.locator("[data-pick]")).toHaveCount(20);
  const last = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("antibiotics:progress:v1")!),
  );
  expect(last.recentCases.length).toBeGreaterThan(0);
  await page.reload();
  await page
    .getByRole("button", {
      name: `지난 진료 오답 ${last.recentCases.length}개 연습하기`,
    })
    .click();
  await expect(page.getByRole("heading", { name: "오답 연습" })).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("antibiotics:progress:v1")!).course
          .memory,
    ),
  ).toEqual(last.course.memory);
});

test("도감에서 띄어쓰기와 대소문자에 관계없이 검색하고 탭을 바꾼다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/antibiotics");
  await page.getByRole("button", { name: "세균과 약 도감" }).click();
  const search = page.getByRole("searchbox");
  await search.fill("M rSa");
  await expect(
    page.locator("article.germ strong").filter({ hasText: /^MRSA$/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: /약장 \d+/ }).click();
  await expect(search).toHaveValue("M rSa");
  await expect(page.locator("article.drug").first()).toContainText("MRSA");
  await snap(page, "book-search");
  await search.fill("검색결과없음");
  await expect(page.getByText("이 탭에 검색 결과가 없어요.")).toBeVisible();
  await search.fill("");
  await expect(page.locator("article.drug")).toHaveCount(20);
  await page.getByRole("button", { name: "닫기" }).click();
  await expect(
    page.getByRole("heading", { name: "항생제 키우기" }),
  ).toBeVisible();
});

const answerOf = Object.fromEntries(
  Object.entries<any>(items).flatMap(([id, item]) =>
    [...item.learn, ...(item.test ?? [])].map((text) => [text, right(id)[0]]),
  ),
);

/** Answers the case on screen; `drug` overrides the right answer. */
async function answerCase(page: Page, drug?: string) {
  const text = await page.locator(".case").textContent();
  await page.locator(`[data-pick="${drug ?? answerOf[text!]}"]`).click();
}

test("시험을 중단해도 문제 순서와 답을 유지하고 제출 뒤에는 점수만 남긴다", async ({
  page,
}) => {
  await page.goto("/antibiotics");
  await page.getByRole("button", { name: "사전 문제 20개" }).click();
  await page.getByRole("button", { name: "시작", exact: true }).click();
  for (let i = 0; i < 7; i++) await answerCase(page);
  const eighth = await page.locator(".case").innerText();
  await page.keyboard.press("Escape");
  const resume = page.getByRole("button", { name: "사전 문제 이어서 · 8/20" });
  await expect(resume).toBeVisible();
  await page.reload();
  await snap(page, "test-resume");
  await resume.click();
  await expect(page.locator(".case")).toHaveText(eighth);
  await expect(page.locator(".count")).toHaveText("8/20");
  for (let i = 7; i < 20; i++) await answerCase(page);
  await expect(page.locator(".stars")).toHaveText("20/20");
  await expect(page.locator("#content")).not.toContainText("null");
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem("antibiotics:test:v1")!),
    ),
  ).toBeNull();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "1단계 익히기" }),
  ).toBeVisible();
});

test("다른 탭이 답을 저장하면 이전 탭에서 덮어쓰지 않고 이어 푼다", async ({
  page,
}) => {
  const other = await page.context().newPage();
  for (const tab of [page, other]) {
    await tab.goto("/antibiotics");
    await tab.getByRole("button", { name: "사전 문제 20개" }).click();
    await tab.getByRole("button", { name: "시작", exact: true }).click();
  }
  await answerCase(other);
  const next = await other.locator(".case").innerText();
  await expect(page.locator("[data-pick]")).toHaveCount(0);
  await page.getByRole("button", { name: "최신 기록 불러오기" }).click();
  await page.getByRole("button", { name: "사전 문제 이어서 · 2/20" }).click();
  await expect(page.locator(".case")).toHaveText(next);
  await other.close();
});

test("별이 잘못 저장된 단계가 있어도 다른 단계의 별은 남는다", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "antibiotics:progress:v1",
      JSON.stringify({ stages: [{ stars: 4 }, { stars: 2 }] }),
    ),
  );
  await page.goto("/antibiotics");
  await expect(page.locator(".stage").nth(0)).toContainText("☆☆☆");
  await expect(page.locator(".stage").nth(1)).toContainText("★★☆");
});

test("익히기 중 틀린 뒤 목록과 새로고침을 거쳐도 순서와 오답을 잃지 않는다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/antibiotics");
  await page.clock.runFor(300);
  await page.locator(".stage").first().click();
  await page.getByRole("button", { name: /익히기 · 6문제/ }).click();
  await page.getByRole("button", { name: "전체 보기" }).click();
  await answerCase(page, "lzd");
  await page.getByRole("button", { name: "다음" }).click();
  await answerCase(page);
  await page.getByRole("button", { name: "다음" }).click();
  const text = await page.locator(".case").innerText();
  const saved = () =>
    page.evaluate(
      () => JSON.parse(localStorage.getItem("antibiotics:progress:v1")!).course,
    );
  const before = await saved();
  expect(Object.keys(before.drills[0].missed)).toHaveLength(1);
  await page.getByRole("button", { name: "목록으로" }).click();
  await page.reload();
  await page.clock.runFor(300);
  await expect(page.locator(".stage").first()).toContainText("5개 남음");
  await page.locator(".stage").first().click();
  await snap(page, "resume-lesson");
  await page.getByRole("button", { name: "이어서 익히기 · 5개" }).click();
  await expect(page.locator("[data-pick]")).toHaveCount(20);
  await expect(page.locator(".case")).toHaveText(text);
  expect(await saved()).toEqual(before);
  for (let i = 0; i < 5; i++) {
    await answerCase(page);
    await page.getByRole("button", { name: "다음" }).click();
  }
  await expect(page.getByRole("heading", { name: "익히기 끝!" })).toBeVisible();
  await expect(page.getByText("한 번 더 보고 가요")).toBeVisible();
  expect((await saved()).drills[0]).toBeNull();
  expect((await saved()).learned[0]).toBe(true);
});

test("복습 일정의 미리 풀기는 저장하지 않고 오늘 틀린 문제는 새로고침해도 다시 묻는다", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/antibiotics");
  await page.evaluate(() => {
    const now = Date.now();
    localStorage.setItem(
      "antibiotics:progress:v1",
      JSON.stringify({
        course: {
          learned: [true],
          memory: {
            pyogenes: { level: 2, due: now - 5000 },
            mssa: { level: 1, due: now + 86400000 },
          },
        },
      }),
    );
  });
  const course = () =>
    page.evaluate(
      () => JSON.parse(localStorage.getItem("antibiotics:progress:v1")!).course,
    );
  await page.reload();
  await page.clock.runFor(300);
  const before = await course();
  await page.getByRole("button", { name: "복습 일정" }).click();
  await expect(page.locator(".schedule")).toHaveCount(1);
  await snap(page, "calendar");
  await page.getByRole("button", { name: "미리 풀기" }).click();
  await answerCase(page);
  await page.getByRole("button", { name: "다음" }).click();
  await expect(
    page.getByRole("heading", { name: "미리 풀기 끝!" }),
  ).toBeVisible();
  expect(await course()).toEqual(before);
  await page.getByRole("button", { name: "목록으로" }).click();
  await page.getByRole("button", { name: "오늘 복습 1개" }).click();
  await answerCase(page, "lzd");
  await page.reload();
  await page.clock.runFor(300);
  await page.getByRole("button", { name: "복습 이어서 · 남은 2개" }).click();
  for (let i = 0; i < 2; i++) {
    await answerCase(page);
    await page.getByRole("button", { name: "다음" }).click();
  }
  await expect(page.getByText("1개 중 0개를 바로 맞혔어요.")).toBeVisible();
  expect((await course()).memory.pyogenes.level).toBe(0);
  expect((await course()).review).toBeNull();
  await expect(
    page.getByRole("button", { name: "이번 오답 1개 연습하기" }),
  ).toBeVisible();
});

test("사전 문제부터 일주일 뒤 확인까지 코스가 이어진다", async ({ page }) => {
  await page.goto("/antibiotics");
  await page.clock.runFor(300);
  await page.getByRole("button", { name: "사전 문제 20개" }).click();
  await page.getByRole("button", { name: "시작", exact: true }).click();
  await expect(page.locator("[data-pick]")).toHaveCount(20);
  await snap(page, "12-test");
  for (let i = 0; i < 20; i++)
    await answerCase(page, i < 15 ? "rest" : undefined);
  await expect(page.locator(".strip b").first()).toHaveText(/\/20$/);
  await expect(page.getByText("틀린 증례")).toHaveCount(0);
  await expect(page.locator(".retry-cases")).toHaveCount(0);
  await expect(page.locator("#content")).not.toContainText("null");
  await snap(page, "13-pre-done");
  await page.getByRole("button", { name: "1단계 시작" }).click();
  await snap(page, "14-brief");
  await page.getByRole("button", { name: /익히기 · 6문제/ }).click();
  await expect(page.locator("[data-pick]")).toHaveCount(3);
  const firstCase = await page.locator(".case").innerText();
  await snap(page, "first-drill");
  await page.getByRole("button", { name: "전체 보기" }).click();
  await expect(page.locator("[data-pick]")).toHaveCount(20);
  await page.getByRole("button", { name: "기본 3개만" }).click();
  await expect(page.locator("[data-pick]")).toHaveCount(3);
  await expect(page.locator(".case")).toHaveText(firstCase);
  await page.getByRole("button", { name: "전체 보기" }).click();
  await answerCase(page, "lzd");
  await expect(page.locator(".verdict")).toBeVisible();
  await snap(page, "15-wrong");
  await page.getByRole("button", { name: "다음" }).click();
  await expect(page.locator("[data-pick]")).toHaveCount(20);
  for (let i = 0; i < 12; i++) {
    if (await page.getByRole("heading", { name: "익히기 끝!" }).count()) break;
    await answerCase(page);
    await expect(page.locator(".verdict.good")).toBeVisible();
    if (!i) await snap(page, "16-right");
    await page.getByRole("button", { name: "다음" }).click();
  }
  await expect(page.getByRole("heading", { name: "익히기 끝!" })).toBeVisible();
  await snap(page, "17-learned");

  // Jump to the end of the course, then to the following days.
  await page.evaluate(() => {
    const key = "antibiotics:progress:v1";
    const save = JSON.parse(localStorage.getItem(key)!);
    save.course.learned = save.course.learned.map(() => true);
    for (let i = 0; i < 7; i++) save.stages[i] = { stars: 1, score: 1 };
    localStorage.setItem(key, JSON.stringify(save));
  });
  await page.reload();
  await page.clock.runFor(300);
  await page.getByRole("button", { name: "확인 문제 20개" }).click();
  await page.getByRole("button", { name: "시작", exact: true }).click();
  for (let i = 0; i < 20; i++)
    await answerCase(page, i < 2 ? "lzd" : undefined);
  await expect(page.locator(".stars")).toHaveText(/1[89]\/20/);
  await expect(page.getByText("틀린 증례")).toBeVisible();
  await snap(page, "18-post");
  const savedCourse = () =>
    page.evaluate(() => localStorage.getItem("antibiotics:progress:v1"));
  const original = await savedCourse();
  const wrong = await page.locator("article").count();
  await page.getByRole("button", { name: `오답 ${wrong}개 연습하기` }).click();
  for (let i = 0; i < wrong; i++) {
    await answerCase(page);
    await page.getByRole("button", { name: "다음" }).click();
  }
  await expect(page.getByText("오답 연습 끝!")).toBeVisible();
  expect(await savedCourse()).toBe(original);
  await snap(page, "retry-done");
  await page.clock.fastForward("24:00:00");
  await page.reload();
  await page.clock.runFor(300);
  await page.getByRole("button", { name: "오늘 복습 3개" }).click();
  await expect(page.locator("[data-pick]")).toHaveCount(20);
  for (let i = 0; i < 3; i++) {
    await answerCase(page);
    await page.getByRole("button", { name: "다음" }).click();
  }
  await expect(page.getByText("3개 중 3개를 바로 맞혔어요.")).toBeVisible();
  await page.clock.fastForward(150 * 60 * 60 * 1000);
  await page.reload();
  await page.clock.runFor(300);
  await snap(page, "19-week-menu");
  await page.getByRole("button", { name: "일주일 뒤 확인 20개" }).click();
  await page.getByRole("button", { name: "시작", exact: true }).click();
  for (let i = 0; i < 20; i++) await answerCase(page);
  await expect(page.locator(".stars")).toHaveText("20/20");
  await expect(page.locator(".retry-cases")).toHaveCount(0);
});

test("틀린 균을 모아 복습하고 금기 환자를 안내한다", async ({ page }) => {
  await page.goto("/antibiotics");
  await page.evaluate(() =>
    localStorage.setItem(
      "antibiotics:progress:v1",
      JSON.stringify({ weak: { mrsa: 4, vre: 2, pcp: 2 } }),
    ),
  );
  await page.reload();
  await page.clock.runFor(300);
  await page.getByRole("button", { name: /호흡기 외래/ }).click();
  await page.getByText("소아", { exact: true }).scrollIntoViewIfNeeded();
  await snap(page, "9-hosts");
  await page.getByRole("button", { name: "목록", exact: true }).click();
  await page.getByRole("button", { name: /오답 진료.*3종/ }).click();
  await expect(page.getByText("VRE", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /오답 진료 시작/ }).click();
  await page.clock.runFor(4000);
  await expect(page.locator(".label").first()).toBeVisible();
});

test("패혈증은 배양 결과가 나오면 이름을 보여준다", async ({ page }) => {
  await page.goto("/antibiotics");
  await page.clock.runFor(300);
  await page.getByRole("button", { name: /중환자실/ }).click();
  await page.getByRole("button", { name: /진료 시작/ }).click();
  await playStage(page, 5, "", async () => {
    if (!(await page.getByText("배양 중…").count())) return false;
    await page.clock.runFor(900);
    await snap(page, "10-sepsis");
    return true;
  });
  await page.clock.runFor(4200);
  await expect(page.getByText("배양 중…")).toHaveCount(0);
  await expect(
    page.locator(".label", { hasText: "패혈증" }).first(),
  ).toBeVisible();
  await snap(page, "11-culture");
});

for (const [width, height] of [
  [320, 568],
  [390, 664],
  [1280, 800],
])
  test(`${width}×${height}에서 넘치지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/antibiotics");
    await page.clock.runFor(300);
    await page.getByRole("button", { name: /감염내과 당직/ }).click();
    await page.getByRole("button", { name: /진료 시작/ }).click();
    await page.clock.runFor(7000);
    await snap(page, `8-${width}`);
    const over = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth - innerWidth,
      tall: document.documentElement.scrollHeight - innerHeight,
      keys: [...document.querySelectorAll<HTMLElement>(".drug-key")]
        .filter((k) => k.scrollWidth > k.clientWidth + 1)
        .map((k) => k.textContent),
    }));
    expect(over).toEqual({ page: 0, tall: 0, keys: [] });
  });
