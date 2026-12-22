import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
// @ts-expect-error The game is plain JavaScript.
import { answers, germs, stages } from "../../src/data.js";

const shots = process.env.SHOTS;
const snap = (page: Page, name: string) =>
  shots ? page.screenshot({ path: `${shots}/${name}.png` }) : null;

/** Reads the front label like a player would, then presses the right button. */
async function playStage(page: Page, index: number, name = "") {
  const hand = stages[index].hand;
  const table: Record<string, string> = {};
  for (const id of stages[index].germs)
    for (const key of [germs[id].name, ...germs[id].cases])
      table[key] = answers(id, hand)[0];
  for (let i = 0; i < 1500; i++) {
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
      const words = [...front.children].map((n) => n.textContent!);
      const drug = words.map((w) => table[w]).find(Boolean)!;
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

test("1단계를 깨면 별과 요약이 남고 2단계가 열린다", async ({ page }) => {
  await page.goto("/antibiotics");
  await page.clock.runFor(300);
  await snap(page, "1-menu");
  await expect(page.getByRole("button", { name: /비뇨의학과/ })).toBeDisabled();
  await page.getByRole("button", { name: /동네 의원/ }).click();
  await snap(page, "2-brief");
  await page.getByRole("button", { name: /진료 시작/ }).click();
  await playStage(page, 0, "3-stage1");
  await expect(
    page.getByRole("heading", { name: "오늘 진료 끝!" }),
  ).toBeVisible();
  await snap(page, "4-result");
  const record = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("jisong-arcade:record:antibiotics")!),
  );
  expect(record).toMatchObject({ v: 1, action: "이어하기" });
  await page.reload();
  await page.clock.runFor(300);
  await expect(page.getByRole("button", { name: /비뇨의학과/ })).toBeEnabled();
});

test("마지막 단계까지 약 10개로 완주한다", async ({ page }) => {
  await page.goto("/antibiotics?all");
  await page.clock.runFor(300);
  await page.getByRole("button", { name: /감염내과 당직/ }).click();
  await page.getByRole("button", { name: /진료 시작/ }).click();
  await playStage(page, 6, "5-stage7");
  await expect(
    page.getByRole("heading", { name: "오늘 진료 끝!" }),
  ).toBeVisible();
});

test("가만히 있으면 지고 오답 노트가 나온다", async ({ page }) => {
  await page.goto("/antibiotics?all");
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
});

for (const [width, height] of [
  [320, 568],
  [390, 664],
  [1280, 800],
])
  test(`${width}×${height}에서 넘치지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/antibiotics?all");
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
