import { expect, test } from "@playwright/test";
import { activate, localTime, run, timezoneId, goToday } from "./helpers";

// Celular de 360 px com a fonte do sistema maior: o Chrome amplia a página e
// sobram cerca de 320 px. Nenhum botão pode vazar do cartão nem a tela rolar para o lado.
test("tela estreita: botões dentro dos cartões e sem rolagem lateral", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true, timezoneId, locale: "pt-BR" });
  const p = await context.newPage();
  await p.goto("/");
  await p.getByLabel("Seu nome").fill(`Ana TE ${run}`);
  await p.getByRole("button", { name: "Entrar" }).click();
  await p.getByLabel("Nome da família").fill(`Família TE ${run}`);
  await p.getByRole("button", { name: "Criar família" }).click();
  await p.getByRole("link", { name: "Família" }).click();
  await p.getByLabel("Nome", { exact: true }).fill("Terezinha");
  await p.getByRole("button", { name: "Adicionar pessoa" }).click();
  await expect(p.getByLabel("Nome", { exact: true })).toHaveValue("");

  await p.getByRole("link", { name: "Tratamentos" }).click();
  await p.getByRole("link", { name: "Novo tratamento" }).click();
  await p.getByRole("combobox", { name: "Pessoa" }).selectOption({ label: "Terezinha" });
  await p.getByLabel("Medicamento").fill("Vitamina D3 colecalciferol");
  await p.getByLabel("Dose conforme a prescrição").fill("10 gotas");
  await p.getByLabel("Horário 1", { exact: true }).fill(localTime(-20));
  await p.getByRole("button", { name: "Conferir" }).click();
  await p.getByRole("button", { name: "Salvar" }).click();
  await activate(p);
  await expect(p.getByText("Ativo", { exact: true })).toBeVisible();

  await goToday(p);
  await expect(p.locator(".next-dose").getByRole("button", { name: /Dada agora/ })).toBeVisible();
  const problems = await p.evaluate(() => {
    const out: string[] = [];
    const vw = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > vw) out.push(`rolagem lateral: ${document.documentElement.scrollWidth} > ${vw}`);
    for (const b of Array.from(document.querySelectorAll<HTMLElement>(".next-dose .btn, .dose-row .btn"))) {
      const card = b.closest<HTMLElement>(".next-dose, .dose-row")!.getBoundingClientRect();
      const r = b.getBoundingClientRect();
      if (r.right > card.right + 0.5 || r.left < card.left - 0.5 || b.scrollWidth > b.clientWidth + 1) out.push(`vaza: ${b.innerText}`);
    }
    return out;
  });
  expect(problems).toEqual([]);
  // A barra de abas fica presa ao rodapé, qualquer que seja a altura do conteúdo.
  const bar = await p.locator(".tabbar").evaluate((el) => ({
    position: getComputedStyle(el).position, gap: innerHeight - el.getBoundingClientRect().bottom,
  }));
  expect(bar.position).toBe("fixed");
  expect(bar.gap).toBeLessThan(40);
  // O destaque deslizante coincide ao pixel com a aba marcada (camada e fila com o mesmo espaçamento).
  for (const tab of ["Tratamentos", "Família", "Hoje"]) {
    await p.getByRole("link", { name: tab, exact: true }).click();
    await p.waitForTimeout(400);
    const offset = await p.evaluate(() => {
      const bar = document.querySelector(".tabbar")!;
      const tabs = Array.from(bar.querySelectorAll(":scope > .tab"));
      const i = tabs.findIndex((t) => t.classList.contains("active"));
      const real = tabs[i].getBoundingClientRect();
      const copy = bar.querySelectorAll(".tabbar-clip > .tab")[i].getBoundingClientRect();
      return Math.max(Math.abs(real.left - copy.left), Math.abs(real.top - copy.top), Math.abs(real.width - copy.width));
    });
    expect(offset, tab).toBeLessThan(1);
  }

  // No celular, a confirmação é uma folha de baixo: arrastar pouco a devolve ao lugar;
  // arrastar até mais de um terço da altura fecha sem registrar nada.
  await p.locator(".next-dose").getByRole("button", { name: /Dada agora/ }).click();
  const sheet = p.getByRole("dialog", { name: "Dada agora?" });
  await expect(sheet).toBeVisible();
  // Medir a folha só depois de ela terminar de subir.
  await sheet.evaluate((d) => Promise.all(d.getAnimations().map((a) => a.finished)));
  const grip = await sheet.locator(".sheet-grip").boundingBox();
  const height = (await sheet.boundingBox())!.height;
  const x = grip!.x + grip!.width / 2;
  const y = grip!.y + grip!.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x, y + 30, { steps: 5 });
  await p.waitForTimeout(150); // parou antes de soltar: não é arremesso
  await p.mouse.up();
  await expect(sheet).toBeVisible();
  await expect(sheet).not.toHaveAttribute("style", /translateY\(\d/);
  await sheet.evaluate((d) => Promise.all(d.getAnimations().map((a) => a.finished)));
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x, y + height / 2, { steps: 8 });
  await p.mouse.up();
  await expect(sheet).toHaveCount(0);
  await expect(p.locator(".next-dose").getByRole("button", { name: /Dada agora/ })).toBeVisible();
  await context.close();
});
