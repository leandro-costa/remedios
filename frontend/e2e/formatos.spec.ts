import { expect, test } from "@playwright/test";
import { activate, localTime, newUser, run } from "./helpers";

// Qualquer tamanho e formato de tela: sem rolagem para o lado, e a navegação nunca cobre
// o que dá para tocar. Em tela larga ou baixa (celular deitado, tablet, computador), a
// navegação vai para a lateral e a tela Hoje fica em duas colunas quando há espaço.
const SIZES: { name: string; width: number; height: number; rail: boolean; columns: boolean }[] = [
  { name: "celular pequeno", width: 320, height: 568, rail: false, columns: false },
  { name: "celular", width: 390, height: 844, rail: false, columns: false },
  { name: "celular pequeno deitado", width: 568, height: 320, rail: true, columns: false },
  { name: "celular deitado", width: 844, height: 390, rail: true, columns: true },
  { name: "dobrável", width: 673, height: 841, rail: false, columns: false },
  { name: "tablet em pé", width: 800, height: 1280, rail: true, columns: false },
  { name: "tablet deitado", width: 1138, height: 570, rail: true, columns: true },
  { name: "computador", width: 1440, height: 900, rail: true, columns: true },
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
  await p.getByLabel("Medicamento").fill("Acetilcisteína");
  await p.getByLabel("Dose conforme a prescrição").fill("5 ml");
  await p.getByLabel("Horário 1", { exact: true }).fill(localTime(-30));
  await p.getByRole("button", { name: "Conferir" }).click();
  await p.getByRole("button", { name: "Salvar" }).click();
  await activate(p);
  await expect(p.getByText("Ativo", { exact: true })).toBeVisible();
  await p.getByRole("link", { name: "Hoje", exact: true }).click();
  await expect(p.locator(".next-dose")).toBeVisible();

  for (const s of SIZES) {
    await p.setViewportSize({ width: s.width, height: s.height });
    await p.waitForTimeout(300);
    const r = await p.evaluate(() => {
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
        columns: list.left >= summary.right,
        covered,
      };
    });
    expect(r.sideways, `${s.name}: rolagem lateral`).toBe(false);
    expect(r.rail, `${s.name}: navegação na lateral`).toBe(s.rail);
    expect(r.columns, `${s.name}: Hoje em duas colunas`).toBe(s.columns);
    // Com a barra de baixo, ela flutua sobre a rolagem (o fim da página tem espaço para ela);
    // na lateral, nada pode ficar embaixo.
    if (s.rail) expect(r.covered, `${s.name}: navegação cobre`).toEqual([]);
  }
  await ana.context.close();
});
