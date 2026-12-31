import { expect, test } from "@playwright/test";
import { activate, localTime, newUser, run } from "./helpers";

// Qualquer tamanho e formato de tela: sem rolagem para o lado, e a navegação nunca cobre
// o que dá para tocar. Em tela larga ou baixa (celular deitado, tablet, computador), a
// navegação vai para a lateral e a tela Hoje fica em duas colunas quando há espaço.
// `font`: fonte do sistema maior (o Chrome do Android aumenta a fonte da página).
const SIZES: { name: string; width: number; height: number; rail: boolean; columns: boolean; font?: number }[] = [
  { name: "celular pequeno", width: 320, height: 568, rail: false, columns: false },
  { name: "celular", width: 390, height: 844, rail: false, columns: false },
  { name: "celular pequeno deitado", width: 568, height: 320, rail: true, columns: false },
  { name: "celular deitado", width: 844, height: 390, rail: true, columns: true },
  { name: "dobrável", width: 673, height: 841, rail: false, columns: false },
  { name: "tablet em pé", width: 800, height: 1280, rail: true, columns: false },
  { name: "tablet deitado", width: 1138, height: 570, rail: true, columns: true },
  { name: "computador", width: 1440, height: 900, rail: true, columns: true },
  // Com a fonte grande, as duas colunas espremeriam a lista: volta a ser uma coluna.
  { name: "celular deitado, fonte grande", width: 844, height: 390, rail: true, columns: false, font: 1.3 },
  { name: "celular, fonte grande", width: 360, height: 780, rail: false, columns: false, font: 1.3 },
  // Celular deitado com o zoom do Chrome ampliado: a altura informada cai abaixo de 260 px.
  // A barra lateral encolhe e continua inteira na tela (antes, sumia).
  { name: "celular deitado, zoom do sistema", width: 640, height: 250, rail: true, columns: false },
  // De volta em pé depois de deitado: o destaque de Dia/Semana/Mês acompanha a tela mais estreita.
  { name: "celular de volta em pé", width: 390, height: 844, rail: false, columns: false },
];

test("formatos de tela: sem rolagem lateral, navegação no lugar certo e nada coberto", async ({ browser }) => {
  const ana = await newUser(browser, `Ana FT ${run}`);
  const p = ana.page;
  await p.getByLabel("Nome da família").fill(`Família FT ${run}`);
  await p.getByRole("button", { name: "Criar família" }).click();
  await p.getByRole("link", { name: "Família" }).click();
  await p.getByLabel("Nome", { exact: true }).fill("Gabriel");
  await p.getByRole("button", { name: "Adicionar pessoa" }).click();
  await p.getByRole("link", { name: "Tratamentos" }).click();
  await p.getByRole("link", { name: "Novo tratamento" }).click();
  await p.getByRole("combobox", { name: "Pessoa" }).selectOption({ label: "Gabriel" });
  // Nome comprido: não pode virar uma coluna de sílabas quando a lista fica estreita.
  await p.getByLabel("Medicamento").fill("Losartana potássica 50 mg + hidroclorotiazida");
  await p.getByLabel("Dose conforme a prescrição").fill("5 ml");
  await p.getByLabel("Horário 1", { exact: true }).fill(localTime(-30));
  await p.getByRole("button", { name: "Conferir" }).click();
  await p.getByRole("button", { name: "Salvar" }).click();
  await activate(p);
  await expect(p.getByText("Ativo", { exact: true })).toBeVisible();
  await p.getByRole("link", { name: "Hoje", exact: true }).click();
  await expect(p.locator(".next-dose")).toBeVisible();
  await expect(p.locator(".today-list .dose-main strong").first()).toBeVisible();

  for (const s of SIZES) {
    await p.setViewportSize({ width: s.width, height: s.height });
    await p.evaluate((f) => { document.documentElement.style.fontSize = f ? `${f * 100}%` : ""; }, s.font);
    await p.waitForTimeout(300);
    const r = await p.evaluate(() => {
      const names = Array.from(document.querySelectorAll(".today-list .dose-main strong"))
        .map((el) => el.getBoundingClientRect().width);
      const nav = document.querySelector(".tabbar")!.getBoundingClientRect();
      const summary = document.querySelector(".today-summary")!.getBoundingClientRect();
      const list = document.querySelector(".today-list")!.getBoundingClientRect();
      const covered: string[] = [];
      for (const el of Array.from(document.querySelectorAll<HTMLElement>("main a, main button"))) {
        const b = el.getBoundingClientRect();
        if (b.width === 0 || b.bottom <= 0 || b.top >= innerHeight) continue;
        if (!(b.right <= nav.left || b.left >= nav.right || b.bottom <= nav.top || b.top >= nav.bottom)) {
          covered.push((el.innerText || el.getAttribute("aria-label") || "").trim());
        }
      }
      return {
        sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        rail: nav.height > nav.width,
        navVisible: nav.width > 0 && nav.top >= 0 && nav.bottom <= innerHeight && nav.left >= 0,
        columns: list.left >= summary.right,
        covered,
        narrowestName: names.length ? Math.min(...names) : -1,
        // Dia/Semana/Mês: a camada do destaque repete o seletor ao pixel (ela guardava a largura
        // de uma tela anterior mais larga e o texto destacado saía do lugar).
        switchOffset: (() => {
          const buttons = Array.from(document.querySelectorAll(".view-switch > button"));
          const labels = Array.from(document.querySelectorAll(".view-switch .segmented-clip > *"));
          return Math.max(...buttons.map((b, i) => Math.abs(b.getBoundingClientRect().left - labels[i].getBoundingClientRect().left)
            + Math.abs(b.getBoundingClientRect().right - labels[i].getBoundingClientRect().right)));
        })(),
      };
    });
    expect(r.sideways, `${s.name}: rolagem lateral`).toBe(false);
    expect(r.navVisible, `${s.name}: navegação inteira na tela`).toBe(true);
    expect(r.switchOffset, `${s.name}: destaque de Dia/Semana/Mês no lugar`).toBeLessThanOrEqual(1);
    expect(r.rail, `${s.name}: navegação na lateral`).toBe(s.rail);
    expect(r.columns, `${s.name}: Hoje em duas colunas`).toBe(s.columns);
    // O nome do remédio tem largura para ser lido (antes, ao lado da situação na coluna estreita, ficava com ~60 px; um nome de 140 px quebra em poucas linhas).
    expect(r.narrowestName, `${s.name}: largura do nome do remédio`).toBeGreaterThanOrEqual(140);
    // Com a barra de baixo, ela flutua sobre a rolagem (o fim da página tem espaço para ela);
    // na lateral, nada pode ficar embaixo.
    if (s.rail) expect(r.covered, `${s.name}: navegação cobre`).toEqual([]);

    // Deitado, o "Dada no horário" abre no centro (o painel de baixo, da largura toda, é só em pé).
    if (s.width > s.height) {
      await p.locator(".dose-quick button").first().click();
      const dialog = p.locator(".confirm-dialog[open]");
      await expect(dialog).toBeVisible();
      const d = await dialog.boundingBox();
      expect(d!.width, `${s.name}: diálogo no centro, não da largura toda`).toBeLessThan(s.width - 40);
      await p.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    }

    // Semana: a mesma regra para as doses de cada dia.
    await p.getByRole("radio", { name: "Semana" }).click();
    await expect(p.locator(".week-dose").first()).toBeVisible();
    const week = await p.evaluate(() =>
      Math.min(...Array.from(document.querySelectorAll(".week-dose .dose-main strong")).map((el) => el.getBoundingClientRect().width)));
    expect(week, `${s.name}: largura do nome do remédio na semana`).toBeGreaterThanOrEqual(140);
    await p.getByRole("radio", { name: "Dia" }).click();
    await expect(p.locator(".today-list .dose-main strong").first()).toBeVisible();
  }
  await ana.context.close();
});

test("entrar e entrar na família se ajustam à tela", async ({ browser }) => {
  const context = await browser.newContext({ locale: "pt-BR" });
  const p = await context.newPage();
  await p.goto("/");
  const check = async () => {
    for (const s of SIZES) {
      await p.setViewportSize({ width: s.width, height: s.height });
      await p.evaluate((f) => { document.documentElement.style.fontSize = f ? `${f * 100}%` : ""; }, s.font);
      const r = await p.evaluate(() => {
        const brand = document.querySelector(".auth .brand")!.getBoundingClientRect();
        const main = document.querySelector(".auth-main")!.getBoundingClientRect();
        return {
          sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          columns: main.left >= brand.right,
        };
      });
      // Duas colunas: tela deitada com pelo menos 35 rem de largura.
      const columns = s.width > s.height && s.width >= 35 * 16 * (s.font ?? 1);
      expect(r, s.name).toEqual({ sideways: false, columns });
    }
  };
  await expect(p.getByLabel("Seu nome")).toBeVisible();
  await check();
  await p.getByLabel("Seu nome").fill(`Ana acesso ${run}`);
  await p.getByRole("button", { name: "Entrar" }).click();
  await expect(p.getByLabel("Código do convite")).toBeVisible();
  await check();
  await context.close();
});
