import { readFile } from "node:fs/promises";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { choices, insetFor, insetIds } from "../src/content/insets.ts";
import { lessonId, stepNumbers, steps } from "../src/content/lesson.ts";

test.use({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });

test("offline taps reach every authored cause chain and neither advance nor replace the original diagram", async ({ page }) => {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on("request", r => requests.push(r.url()));
  page.on("pageerror", error => errors.push(error.message));
  await page.context().setOffline(true);
  await page.setContent(await readFile("dist/index.html", "utf8"));
  const covered = new Set();
  for (const step of stepNumbers) {
    for (const part of steps[step].visible) {
      await page.locator("button[data-part=" + part + "]").tap();
      const answer = await page.locator("#answer").textContent();
      const svg = (await page.locator("#diagram > svg").elementHandle())!;
      const before = await page.locator("#diagram").innerHTML();
      await page.locator("#inset-toggle").tap();
      for (const id of choices[part]) {
        await page.locator("[data-focus-id=" + id + "]").tap();
        const content = insetFor(id, "low");
        await expect(page.locator("#inset-note")).toHaveText(content.note);
        await expect(page.locator("#inset-chain svg")).toHaveCount(3);
        expect(await page.locator("#inset-chain li").allTextContents()).toEqual(content.nodes.map(node => node[1]));
        covered.add(id);
      }
      await page.locator("#inset-toggle").tap();
      await expect(page.locator("#inset-panel")).toBeHidden();
      expect(await page.locator("#answer").textContent()).toBe(answer);
      expect(await page.locator("#diagram").innerHTML()).toBe(before);
      expect(await svg.evaluate(el => el === document.querySelector("#diagram > svg"))).toBe(true);
      await expect(page.locator("#app")).toHaveAttribute("data-step", String(step));
      await svg.dispose();
    }
    if (step !== 4) await page.locator("#next").tap();
  }
  expect(covered).toEqual(new Set(insetIds));
  expect(errors).toEqual([]);
  expect(requests).toEqual([]);
});

for (const [width, height] of [[280, 480], [320, 238], [740, 306], [1280, 788]] as const) {
  test("causal details keep 44 px controls, manual copy, undo and back at " + width + "x" + height, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
    await page.goto("/");
    for (const target of ["#next", "button[data-part=sense]", "#inset-toggle", "[data-focus-id=discharge]"]) {
      await page.locator(target).tap();
    }
    await expect(page.locator("#inset-note")).toContainText("电压下降");
    const audit = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll<HTMLButtonElement>(".ask button")].map(b => b.getBoundingClientRect()).filter(r => r.width);
      const tooSmall = buttons.some(b => b.height < 43.95 || b.width < 43.95);
      const collision = buttons.some((b, i) => buttons.slice(i + 1).some(c =>
        b.right > c.left && b.left < c.right && b.top < c.bottom && b.bottom > c.top));
      return [document.documentElement.scrollWidth > innerWidth, tooSmall, collision];
    });
    expect(audit).toEqual([false, false, false]);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator("#inset-cue")).toBeInViewport();
    await expect(page.locator("#inset-cue")).toHaveText("补图 · 位线放电");
    await page.locator("#copy").tap();
    await expect(page.locator("#copy-status")).toContainText("长按");
    const prompt = await page.locator("#prompt").textContent();
    expect(prompt).toContain("读出电路");
    expect(prompt).toContain("位线放电");
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(prompt);
    await page.locator("#inset-undo").tap();
    await expect(page.locator("#prompt-panel")).toBeHidden();
    await expect(page.locator("#inset-note")).toContainText("低于判决基准");
    await page.locator("button[data-sample=high]").tap();
    await expect(page.locator("#inset-note")).toContainText("高于判决基准");
    await expect(page.locator("#inset-chain")).toContainText("判为 0");
    await page.locator("#next").tap();
    await page.reload();
    await page.locator("#previous").tap();
    await expect(page.locator("#app")).toHaveAttribute("data-selected", "sense");
    await expect(page.locator("[data-focus-id=decision]")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#inset-chain")).toContainText("判为 0");
    await page.locator("#inset-toggle").tap();
    await expect(page.locator("#inset-panel")).toBeHidden();
    await expect(page.locator("#inset-cue")).toBeHidden();
    await expect(page.locator(".instruction")).toBeVisible();
    await expect(page.locator("#answer")).toContainText("感测放大器");
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test("keyboard and WCAG smoke with expanded causal diagram, " + colorScheme, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/");
    await page.locator("#next").press("Enter");
    await page.locator("button[data-part=cell]").press("Space");
    await page.locator("#inset-toggle").press("Space");
    await expect(page.locator("#inset-toggle")).toHaveAttribute("aria-expanded", "true");
    await page.locator("[data-focus-id=threshold]").press("Enter");
    await expect(page.locator("[data-focus-id=threshold]")).toBeFocused();
    await expect(page.locator("#inset-note")).toContainText("读电压高于");
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(result.violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
    await page.locator("#inset-undo").press("Enter");
    await expect(page.locator("[data-focus-id=charge]")).toBeFocused();
    await page.locator("#inset-toggle").press("Space");
    await expect(page.locator("#inset-toggle")).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#play-status")).toHaveText("本步已停");
  });
}

test("old anonymous state upgrades on use and backgrounding cannot restart the lesson", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(lesson => {
    if (sessionStorage.getItem(lesson)) return;
    sessionStorage.setItem(lesson, JSON.stringify({ lesson, scene: {
      step: 2, part: "sense", sample: "low", frame: 250, revision: 7, topic: "analogy",
    }, trail: [] }));
  }, lessonId);
  await page.goto("/");
  await expect(page.locator("#answer")).toContainText("尺子");
  await page.locator("#inset-toggle").tap();
  await page.locator("#play").tap();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
  await expect(page.locator("#play-status")).toHaveText("已暂停");
  const saved = await page.evaluate(id => JSON.parse(sessionStorage.getItem(id)!), lessonId);
  expect(saved.version).toBe(2);
  expect(saved.scene).toMatchObject({ step: 2, part: "sense", topic: "analogy", inset: "decision" });
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await page.reload();
  await expect(page.locator("#inset-note")).toContainText("判决基准");
  expect(await page.evaluate(id => JSON.parse(sessionStorage.getItem(id)!), lessonId)).toEqual(saved);
});

test("storage denial still allows local teaching and undo, without treating reload as persisted", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "sessionStorage", {
    get: () => { throw new DOMException("disabled", "SecurityError"); },
  }));
  await page.goto("/");
  await page.locator("#next").tap();
  await page.locator("#inset-toggle").tap();
  await page.locator("[data-focus-id=threshold]").tap();
  await page.locator("#inset-undo").tap();
  await expect(page.locator("[data-focus-id=charge]")).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.locator("#app")).toHaveAttribute("data-step", "1");
});
