import { useLayoutEffect, type RefObject } from "react";

/**
 * Indicador da opção marcada que desliza entre as opções (abas, chips,
 * seletores). Técnica de recorte: uma camada por cima, igual à fila mas toda
 * com o estilo "marcado", recortada (clip-path) na opção marcada. Ao mudar a
 * opção, só o recorte anima (styles.css, .active-clip): o texto de cada camada
 * tem sempre a sua cor, sem passar por cores intermediárias sem contraste.
 *
 * {@code selector} acha a opção marcada entre os filhos diretos do contêiner
 * (a camada fica fora dessa busca). O contêiner precisa ser posicionado.
 */
export function useActiveClip(container: RefObject<HTMLElement | null>, overlay: RefObject<HTMLElement | null>,
  selector: string, radius: string) {
  // A cada renderização (a opção marcada pode ter mudado) e quando o tamanho muda (fonte carregada, giro da tela).
  useLayoutEffect(() => {
    const box = container.current;
    const layer = overlay.current;
    if (!box || !layer) return;
    const place = () => {
      const active = box.querySelector<HTMLElement>(`:scope > ${selector}`);
      // Mede sem a camada: com a largura antiga ela entraria no scrollWidth e nunca encolheria
      // (ao girar de deitado para em pé, o destaque ficava largo e o texto saía do lugar).
      layer.style.width = "0px";
      const width = Math.max(box.scrollWidth, box.clientWidth);
      const height = box.clientHeight;
      layer.style.width = `${width}px`;
      if (!active) {
        layer.style.opacity = "0";
        return;
      }
      const top = active.offsetTop;
      const left = active.offsetLeft;
      const right = width - left - active.offsetWidth;
      const bottom = height - top - active.offsetHeight;
      const clip = `inset(${top}px ${right}px ${bottom}px ${left}px round ${radius})`;
      if (!layer.dataset.placed) {
        // Primeira posição (ao abrir a tela): sem animação.
        layer.style.transition = "none";
        layer.style.clipPath = clip;
        layer.style.opacity = "1";
        void layer.offsetWidth;
        layer.style.transition = "";
        layer.dataset.placed = "1";
      } else {
        layer.style.clipPath = clip;
        layer.style.opacity = "1";
      }
    };
    place();
    const resize = new ResizeObserver(() => place());
    resize.observe(box);
    return () => resize.disconnect();
  });
}
