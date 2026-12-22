# Identidade visual

Verde-cuidado, tinta e névoa: um app calmo, legível à noite e de um toque só
nas ações frequentes. Os valores ficam em `frontend/src/styles.css` (`:root`,
com versão escura em `prefers-color-scheme: dark`).

## Marca

- Ícone (`frontend/public/icon.svg`): cápsula em contorno branco com um
  "certo" âmbar, sobre quadrado arredondado verde. O mesmo desenho é usado no
  topo do app (`Mark` em `components/Icon.tsx`).
- PNGs do manifesto (192, 512, maskable 512 com área segura de 80% e
  apple-touch 180) são gerados a partir do SVG.
- `theme_color` `#0e2a33` (tinta) e `background_color` `#f3f6f5` (névoa).

## Cores

| Papel | Claro | Escuro |
|---|---|---|
| Fundo (névoa) | `#F3F6F5` | `#0B1A1F` |
| Superfície | `#FFFFFF` | `#13262C` |
| Texto / tinta | `#0E2A33` | `#E6EEEC` |
| Principal (verde-cuidado) | `#12695A` | `#7FD3BC` |
| Destaque (menta) | `#7FD3BC` | `#7FD3BC` |
| Pendente / prevista (âmbar) | `#7A5000` sobre `#FDF0D2` | `#F7CF7A` sobre `#3A2F12` |
| Atrasada (terracota) | `#8A2F06` sobre `#FBE3D6` | `#FFAB80` sobre `#3D2216` |
| Dada (verde) | `#0B4A3F` sobre `#DDF1EA` | `#8EE0C8` sobre `#173A33` |
| Conferir (índigo) | `#352B99` sobre `#E6E3FA` | `#B9B0FF` sobre `#262147` |

Todas as combinações de texto passam no contraste AA (4,5:1), verificado
pelo axe nos dois temas (`e2e/qualidade.spec.ts`).

## Tipografia

Plus Jakarta Sans (variável), servida pelo próprio app
(`@fontsource-variable/plus-jakarta-sans`), porque a CSP só aceita fontes do
mesmo endereço (`font-src 'self'`). Títulos em 800, botões em 700.

## Telas (como nos quadros do design)

- **Sem barra escura no topo.** Cada tela abre com título grande e uma linha
  de apoio; telas internas (dose, tratamento, formulários) têm o botão
  redondo de voltar e o título ao centro. O selo "N aguardando envio" flutua
  no topo só quando há registro pendente ou recusado.
- **Hoje:** cabeçalho escuro com avatar, saudação ("Boa tarde, Ana"), sino
  (leva às notificações), "Hoje" com a data por extenso, selo de
  sincronização e anel "X/Y dadas". O cartão **Próxima dose** se sobrepõe ao
  cabeçalho. A lista mostra cada dose numa linha: horário, medicamento,
  pessoa · dose e situação; "Dada no horário" quando o horário já chegou.
- **Dose:** círculo menta grande com o ícone do medicamento, nome, pessoa,
  selo do horário e da situação; depois a dose e a via em linhas com
  divisória, o registro e as ações.
- **Família:** título com o nome da família; cada pessoa com **avatar** (a
  inicial num círculo colorido), resumo do dia e anel das doses de hoje;
  responsáveis com avatar e papel; configurações abaixo.
- **Saúde:** pessoa, botões "+ Aferição" e "+ Sintoma", sintomas em
  andamento com ícone, e cada gráfico com o **último valor em destaque**.
- **Tratamentos e Histórico:** cartões com ícone do medicamento (ou avatar
  da pessoa), detalhe e situação.
- **Entrar:** a marca grande sobre fundo tinta, com "O cuidado da família,
  dose a dose".

## Componentes

- **Avatar** (`components/Avatar.tsx`): inicial em tinta sobre uma de seis
  cores claras, escolhida pelo id (a mesma pessoa tem sempre a mesma cor).
  É decorativo: o nome aparece ao lado.
- **Ícone em ladrilho:** quadrado arredondado menta com o ícone de traço
  (medicamento, sintoma).
- **Cartões** sem borda, com sombra suave e raio 22px.
- **Barra de abas** flutuante em pílula escura, só com ícones (cada um com
  nome acessível); a aba atual fica num círculo branco.
- **Situação sempre com ícone e texto**, nunca só cor: relógio (prevista ou
  pendente), alerta (atrasada), certo (dada), lista (conferir), × (não dada) e
  setas (aguardando envio, com borda tracejada).
- Botões e campos com no mínimo 48px de altura; a ação principal da dose tem
  60px.
- **Tema escuro:** o item selecionado (filtros) fica em menta, porque a tinta
  quase some no fundo escuro.

## Movimento

O app é aberto várias vezes ao dia, muitas vezes com pressa: o movimento só
confirma o que a pessoa fez, nunca atrasa nem enfeita.

- **Toque:** botões, chips e abas encolhem de leve ao toque (`scale(0.97)`;
  cartões e doses, `0.985`), em 150 ms. Só o encolhimento anima: cores mudam
  na hora (transição de cor faz a troca de tema passar por cores sem
  contraste). Sem o retângulo padrão do navegador.
  Hover só com mouse (`hover: hover`), para não "grudar" no celular.
- **Tempos e curva:** 150–250 ms, saída mais rápida que a entrada, sempre
  `ease-out` forte (`--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`). Nunca
  `linear` nem `ease-in` na entrada. Só `transform` e `opacity`.
- **Confirmação de dose:** o diálogo entra crescendo de 0,96 (200 ms) e sai em
  150 ms; no celular (até 600 px) é um painel de baixo, que sobe da borda
  (300 ms, `--ease-drawer`) e desce ao fechar. Ao confirmar, um aviso curto no rodapé diz o que aconteceu ("Dose de
  Gabriel registrada às 08:00 · Corrigir", ou "guardada neste aparelho" sem
  conexão), por 5 s, com vibração curta onde o aparelho permite.
- **Mudança de estado:** o selo da dose e o anel do dia animam só quando mudam
  com a tela aberta, nunca ao abrir. Ao completar o dia, o anel pulsa uma vez.
- **Arraste na tela Hoje:** enquanto o dedo está na tela, a lista é o dedo
  (1:1, sem curva). Ao soltar, troca de dia se passou de 60 px ou se o gesto
  terminou rápido na mesma direção (velocidade dos últimos 100 ms); senão volta
  ao lugar como uma mola (250 ms). O dia novo entra pelo lado do gesto (200 ms),
  também pelas setas. A troca acontece na hora: arrastes seguidos contam cada um.
- **Folha arrastável:** no celular, a confirmação de dose tem uma alça e desce
  com o dedo (pela alça ou pelo título); o fundo clareia junto. Para cima, ela
  resiste (20% do movimento). Fecha se desceu mais de um terço ou se foi
  arremessada para baixo, saindo na velocidade do dedo; senão volta rápido.
- **Interromper:** toda animação continua de onde está. Um toque durante a
  volta da lista ou da folha "pega" o elemento onde ele está
  (`lib/gesture.ts`, `hold`); toques seguidos nas setas não fazem o dia novo
  piscar do zero; o aviso fechado no meio da entrada sai de onde está
  (transições CSS, nunca `@keyframes`, em tudo que pode ser interrompido).
- **Opção marcada desliza** (250 ms) na barra de navegação, nos filtros em
  chips e no seletor Dia/Semana/Mês. Técnica de recorte: uma camada igual à
  fila, toda no estilo "marcado", recortada (`clip-path`) na opção marcada; só
  o recorte anima, e o texto nunca passa por cores sem contraste
  (`hooks/useActiveClip.ts`).
- **Sem animação** na troca de telas e em ações repetidas (digitar, rolar).
- **Curvas:** `--ease-out` para o que entra e sai (nunca `ease-in` em
  interface); `--ease-in-out` para o indicador que desliza entre opções (movimento
  dentro da tela); `--ease-drawer` para a folha presa à borda (300 ms).
- **Reduzir movimento:** com a preferência do sistema ligada, nada se desloca,
  cresce ou pulsa; o que aparece e some (diálogo, aviso, dia novo) faz só um
  fade curto. Arrastar continua seguindo o dedo (quem move é a pessoa).

## Celular (parecer app instalado)

- Barra de status na cor do topo do app em cada tema (`theme-color` por
  `prefers-color-scheme`); conteúdo fora do recorte da câmera
  (`viewport-fit=cover` e `env(safe-area-inset-*)`).
- Sem o realce cinza ao tocar; clique na hora (`touch-action: manipulation`);
  segurar o dedo num botão não seleciona o texto nem abre menu.
- Campos com teclado certo (`inputMode` numérico ou decimal) e fonte de 16 px
  (o iPhone não amplia a tela ao focar). O zoom nunca é bloqueado.
- O teclado do Android encolhe a tela (`interactive-widget=resizes-content`).
- Sem "voltar" nem elástico na horizontal (`overscroll-behavior-x: none`): o
  deslizar lateral é do app. Na vertical, o navegador continua.

## Formatos de tela

O app se ajusta ao espaço disponível (largura, altura e orientação), nunca ao
tipo de aparelho:

| Espaço | Navegação | Tela Hoje | Listas |
| --- | --- | --- | --- |
| Celular em pé, dobrável | barra flutuante embaixo | uma coluna | uma coluna |
| Largura a partir de 768 px (tablet em pé) | barra na lateral esquerda | uma coluna | uma coluna |
| A partir de 1024 px, ou deitado e baixo com 760 px (tablet deitado, computador, celular deitado) | lateral | duas colunas quando o conteúdo tem 46 rem ou mais (ver abaixo) | grade de cartões |
| Deitado com até 600 px de altura | lateral | topo compacto | — |
| Deitado com até 440 px de altura | lateral | sem a saudação; o sino vai para o lado do anel | — |

- Na lateral, a navegação não ocupa altura nem cobre conteúdo; respeita o
  recorte da câmera do celular deitado (`env(safe-area-inset-left)`).
- Formulários e detalhes continuam numa coluna de até 720 px (leitura
  confortável); só as listas (`.page-wide`) usam até 1180 px.
- Com altura de sobra, o resumo do dia acompanha a rolagem das doses.
- **Hoje em duas colunas só quando as duas cabem.** A regra mede o espaço do
  conteúdo (container query, sem a barra lateral) em rem: resumo com 18 rem e
  lista com pelo menos 26 rem. Com a fonte do sistema maior, a tela volta a
  ter uma coluna em vez de espremer a lista.
- **A dose se reorganiza pela largura da lista, não da tela.** Com a lista
  abaixo de 22 rem, a dose vira duas linhas: horário e situação em cima, o
  nome do remédio embaixo com a largura toda. Antes, a situação ("Não
  administrada") ao lado deixava o nome numa coluna de sílabas.
- **Celular deitado:** a confirmação "Dada no horário" abre no centro (o
  painel de baixo, da largura toda, é só em pé); o cabeçalho da dose põe o
  ícone ao lado do nome; os botões de atalho mantêm o rótulo numa linha e,
  sem lugar, um desce para baixo do outro; o selo da fila e o aviso respeitam
  o recorte da câmera dos dois lados; em tela muito baixa (até 340 px,
  comum com a fonte ou o zoom do sistema ampliados) a barra lateral encolhe
  para caber, e nunca some.
- Conferido pelo e2e `formatos.spec.ts` em 11 formatos, de 320×568 a
  1440×900, dois deles com a fonte 30% maior; em todos, o nome do remédio
  tem pelo menos 140 px de largura, no Dia e na Semana.

## Estabilidade (nada pula ao carregar)

- A barra de abas fica sempre presa ao rodapé.
- Faixas de chips têm a altura de uma fila desde o início; as pessoas chegam
  depois sem empurrar a tela.
- Na Família, enquanto as pessoas carregam, um cartão vazio do mesmo tamanho
  guarda o lugar do formulário "Nova pessoa".
- Medição: página por página, em rede lenta (Slow 4G), sem cache, a 390 e
  1440 px, com a Layout Instability API do navegador.
