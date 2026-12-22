import { expect, test, type Page } from "@playwright/test";
import { newUser, run } from "./helpers";

/** Opacidade de {@code selector} a cada quadro, por {@code ms}, enquanto {@code act} roda na página. */
async function opacities(p: Page, selector: string, ms: number, act: () => Promise<void>): Promise<number[]> {
  await p.evaluate(([sel, dur]) => {
    const w = window as unknown as { frames_: number[] };
    w.frames_ = [];
    const t0 = performance.now();
    const tick = () => {
      const el = document.querySelector<HTMLElement>(sel);
      if (el) w.frames_.push(Number(getComputedStyle(el).opacity));
      if (performance.now() - t0 < dur) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [selector, ms] as const);
  await act();
  await p.waitForTimeout(ms + 100);
  return p.evaluate(() => (window as unknown as { frames_: number[] }).frames_);
}

// Animação interrompida continua de onde está (docs/identidade.md, Movimento):
// três toques seguidos na seta trocam três dias, mas a lista só parte do zero no
// primeiro; nos outros, segue de onde estava, sem piscar.
test("interromper: toques seguidos na seta não reiniciam a entrada do dia", async ({ browser }) => {
  const ana = await newUser(browser, `Ana INT ${run}`);
  const p = ana.page;
  await p.getByLabel("Nome da família").fill(`Família INT ${run}`);
  await p.getByRole("button", { name: "Criar família" }).click();
  await expect(p.getByRole("button", { name: "Próximo dia" })).toBeVisible();
  const seq = await opacities(p, ".swipe-area", 600, () => p.evaluate(async () => {
    const next = document.querySelector<HTMLButtonElement>("button[aria-label='Próximo dia']")!;
    for (let i = 0; i < 3; i++) {
      next.click();
      await new Promise((r) => setTimeout(r, 70));
    }
  }));
  // Depois de a primeira entrada começar a subir, a opacidade nunca volta a zero.
  const rising = seq.findIndex((o, i) => i > 0 && seq[i - 1] < 0.1 && o > 0.1);
  const restarts = seq.filter((o, i) => i > rising && seq[i - 1] > 0.3 && o < 0.1).length;
  expect(rising, seq.map((o) => o.toFixed(2)).join(" ")).toBeGreaterThan(0);
  expect(restarts, seq.map((o) => o.toFixed(2)).join(" ")).toBe(0);
  expect(seq.at(-1)).toBe(1);
  await ana.context.close();
});
