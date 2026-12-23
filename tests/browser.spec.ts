import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { animationMs } from "../src/shared/board.ts";
import { steps, stepNumbers, type Step } from "../src/content/lesson.ts";

const check = async (page: Page, step: Step, part: string, sample = "low") => {
  const app = page.locator("#app");
  await expect(app).toHaveAttribute("data-step", String(step));
  await expect(app).toHaveAttribute("data-selected", part);
  await expect(app).toHaveAttribute("data-sample", sample);
  await expect(page.locator(".hotspot[aria-pressed=true]")).toHaveAttribute("data-part", part);
};

test("single HTML runs in an offline browser with no requests, accounts, or chat controls", async ({ page }) => {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", request => requests.push(request.url()));
  await page.context().setOffline(true);
  await page.setContent(await readFile("dist/index.html", "utf8"));
  await expect(page.locator("input,textarea,audio,video,iframe,[contenteditable]")).toHaveCount(0);
  await check(page, 1, "chip");
  await page.locator("#next").click();
  await page.locator("button[data-part=cell]").click();
  await page.getByRole("button", { name: "打个比方" }).click();
  await check(page, 2, "cell");
  await expect(page.locator("#answer")).toContainText("门闩");
  await page.locator("#copy").click();
  await expect(page.locator("#prompt")).toContainText("存储单元");
  await expect(page.locator("#copy-status")).toContainText("长按");
  await page.locator("#next").click();
  await page.locator("[data-sample=high]:is(button)").click();
  await page.locator("#next").click();
  await check(page, 4, "sense", "high");
  await expect(page.locator("#description")).toContainText("记为 0");
  await page.locator("button[data-sample=low]").click();
  await expect(page.locator("#description")).toContainText("记为 1");
  await page.locator("#next").click();
  await check(page, 1, "chip");
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

// Optional in environments where the system browser policy permits local files.
if (process.env.TEST_FILE_URL === "1") {
  test("opens the actual downloaded file while offline", async ({ page }) => {
    await page.context().setOffline(true);
    await page.goto(pathToFileURL("dist/index.html").href);
    await page.locator("#next").click();
    await check(page, 2, "cell");
  });
}

test("pause freezes graphics and timer, next is explicit, back and reload restore the frame", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  await page.clock.runFor(760);
  await page.locator("#play").click();
  await expect(page.locator("#play-status")).toHaveText("已暂停");
  const frame = () => page.evaluate(() => [
    document.getElementById("elapsed")!.style.transform,
    document.getElementById("diagram")!.innerHTML,
  ]);
  const frozen = await frame();
  await page.clock.fastForward(120000);
  expect(await frame()).toEqual(frozen);
  await page.locator("#next").click();
  await page.clock.fastForward(animationMs + 500);
  await check(page, 2, "cell");
  await expect(page.locator("#play-label")).toHaveText("重播");
  await page.locator("#previous").click();
  expect(await frame()).toEqual(frozen);
  await page.locator("button[data-part=controller]").click();
  await page.locator("#next").click();
  await page.locator("button[data-part=array]").click();
  await page.reload();
  await check(page, 2, "array");
  await page.locator("#previous").click();
  await check(page, 1, "controller");
  await expect(page.locator("#previous")).toBeDisabled();
  expect((await frame())[0]).toEqual(frozen[0]);
});

test("reduced motion, keyboard control, accessible guide and no automatic clipboard action", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.goto("/");
  await expect(page.locator("#play-status")).toHaveText("本步已停");
  await page.locator("#next").focus();
  await page.keyboard.press("Enter");
  await check(page, 2, "cell");
  await page.locator("#guide").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator("#model")).toContainText("16 个区间");
  await page.keyboard.press("Escape");
  await expect(page.locator("#guide")).toBeFocused();
  await expect(page.locator("#prompt-panel")).toBeHidden();
  await page.locator("button[data-part=sense]").focus();
  await page.keyboard.press("Space");
  await check(page, 2, "sense");
});

for (const [width, height] of [[280, 600], [320, 640], [360, 740], [390, 844], [412, 915], [740, 360], [768, 1024], [1440, 900]] as const) {
  test("touch " + width + "x" + height + " · all hotspots, no overflow and no overlap", async ({ browser, baseURL }) => {
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: width < 850, hasTouch: true, locale: "zh-CN",
      reducedMotion: "reduce", deviceScaleFactor: width < 500 ? 2 : 1,
    });
    try {
      await page.goto(baseURL!);
      await expect(page.locator("#app")).toHaveAttribute("aria-busy", "false");
      for (const step of stepNumbers) {
        const audit = await page.evaluate(() => {
          const boxes = [...document.querySelectorAll<HTMLButtonElement>(".hotspot")].map(el => el.getBoundingClientRect());
          const stage = document.querySelector("figure")!.getBoundingClientRect();
          return {
            overflow: document.documentElement.scrollWidth > window.innerWidth,
            clip: boxes.some(b => b.left < stage.left - 1 || b.right > stage.right + 1 || b.top < stage.top || b.bottom > stage.bottom),
            small: [...document.querySelectorAll("button")].some(el => {
              const box = el.getBoundingClientRect();
              return box.width > 0 && (box.width < 43.95 || box.height < 43.95);
            }),
            overlap: boxes.some((a, i) => boxes.slice(i+1).some(b => a.right > b.left && a.left < b.right && a.top < b.bottom && a.bottom > b.top)),
          };
        });
        expect(audit, "step " + step).toEqual({ overflow: false, clip: false, small: false, overlap: false });
        for (const part of steps[step].visible) {
          await page.locator("button[data-part=" + part + "]").tap();
          await check(page, step, part);
          await expect(page.locator("#answer")).toBeVisible();
          await expect(page.locator("body")).toHaveJSProperty("scrollWidth", width);
        }
        if (step === 2) {
          const box = (await page.locator("#diagram").boundingBox())!;
          await page.touchscreen.tap(box.x + box.width * 99 / 360, box.y + box.height * 103 / 232);
          await check(page, 2, "cell");
        }
        if (step < 4) await page.locator("#next").tap();
      }
      await page.locator("#previous").tap();
      await check(page, 3, "cell");
    } finally { await page.close(); }
  });
}

for (const colorScheme of ["dark", "light"] as const) {
  test("accessibility smoke · " + colorScheme, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 360, height: 760 });
    await page.goto("/");
    await page.locator("#next").click();
    await page.locator("button[data-part=sense]").click();
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(result.violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
  });
}

test("copy only writes on a tap and a delayed result cannot overwrite a newer selection", async ({ page }) => {
  // Stub the browser API. The test must not write to the operating system clipboard.
  await page.addInitScript(() => {
    const copied: string[] = [];
    const later: Array<() => void> = [];
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText(text: string) {
        copied.push(text);
        return new Promise<void>(done => later.push(done));
      },
    } });
    Object.assign(window, { copied, finishCopy: () => later.shift()?.() });
  });
  type CopyWindow = Window & { copied: string[]; finishCopy: () => void };
  await page.goto("/");
  await page.locator("#next").click();
  await page.locator("button[data-part=sense]").click();
  const writes = () => page.evaluate(() => (window as unknown as CopyWindow).copied);
  const finish = () => page.evaluate(() => (window as unknown as CopyWindow).finishCopy());
  expect(await writes()).toEqual([]);
  await page.locator("#copy").click();
  expect((await writes())[0]).toContain("读出电路");
  await page.locator("#select-prompt").click();
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe((await writes())[0]);
  expect(await writes()).toHaveLength(1);
  await page.locator("button[data-part=cell]").click();
  await finish();
  await expect(page.locator("#prompt-panel")).toBeHidden();
  await page.locator("#copy").click();
  await finish();
  await expect(page.locator("#copy-status")).toContainText("已复制");
  await expect(page.locator("#select-prompt")).toBeHidden();
  await expect(page.locator("#prompt")).toContainText("存储单元");
  const saved = await writes();
  expect(saved.length).toBe(2);
  expect(saved[1]).toBe(await page.locator("#prompt").textContent());
  expect(saved[1]).toContain("请只解释这一步");
  await check(page, 2, "cell");
});
