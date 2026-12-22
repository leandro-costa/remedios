import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useActiveClip } from "../hooks/useActiveClip";

/** Opção marcada entre os filhos diretos (a camada do indicador fica fora). */
const ACTIVE = ".chip-on, [aria-checked='true']";

/**
 * Fila de botões de filtro que rola para o lado. A opção marcada é trazida
 * para a área visível (ao abrir a tela e a cada mudança): com muitas pessoas,
 * a escolhida podia ficar escondida à direita e parecer que nada estava marcado.
 * O destaque da marcada desliza até a nova escolha (useActiveClip).
 */
export function ChipRow({ label, role = "group", children }: { label: string; role?: "group" | "radiogroup"; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  // Rótulos dos chips, para a camada do destaque ter exatamente as mesmas larguras.
  const [labels, setLabels] = useState<string[]>([]);
  useLayoutEffect(() => {
    const row = ref.current;
    if (!row) return;
    const now = [...row.children].filter((c) => c !== layer.current).map((c) => c.textContent ?? "");
    if (now.join("\u0000") !== labels.join("\u0000")) setLabels(now);
    const on = row.querySelector<HTMLElement>(`:scope > :is(${ACTIVE})`);
    if (!on) return;
    // Só a fila rola (scrollIntoView rolaria a página inteira).
    const left = on.offsetLeft;
    const right = left + on.offsetWidth;
    if (left < row.scrollLeft) row.scrollLeft = Math.max(0, left - 16);
    else if (right > row.scrollLeft + row.clientWidth) row.scrollLeft = right - row.clientWidth + 16;
  });
  useActiveClip(ref, layer, `:is(${ACTIVE})`, "999px");
  return (
    <div ref={ref} className="chips has-clip" role={role} aria-label={label}>
      {children}
      {/* Texto por CSS (data-label): a camada não duplica o texto da página. */}
      <div ref={layer} className="active-clip chips-clip" aria-hidden="true">
        {labels.map((text, i) => <span key={i} className="chip chip-on" data-label={text} />)}
      </div>
    </div>
  );
}
