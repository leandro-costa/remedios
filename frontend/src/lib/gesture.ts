/** Curvas do movimento (styles.css): ease-out forte e a curva "de mola" das folhas do iOS. */
export const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
export const EASE_SPRING = "cubic-bezier(0.32, 0.72, 0, 1)";

export function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * "Pega" um elemento no meio de uma animação: fixa a posição e a opacidade em que ele está
 * agora e cancela o resto, para o dedo continuar dali (sem pular para o fim nem para o começo).
 */
export function hold(el: HTMLElement): { x: number; y: number; opacity: number } {
  const style = getComputedStyle(el);
  const m = style.transform && style.transform !== "none" ? new DOMMatrixReadOnly(style.transform) : null;
  const now = { x: m?.m41 ?? 0, y: m?.m42 ?? 0, opacity: Number(style.opacity) };
  el.getAnimations().forEach((a) => a.cancel());
  return now;
}

/**
 * Velocidade do dedo (px/ms) nos últimos ~100 ms do gesto, a que vale ao soltar:
 * a média do gesto inteiro esconde um movimento final rápido depois de um começo lento.
 */
export class Velocity {
  private points: { v: number; t: number }[] = [];
  add(v: number, t: number) {
    this.points.push({ v, t });
    while (this.points.length > 2 && t - this.points[0].t > 100) this.points.shift();
  }
  get(): number {
    const first = this.points[0];
    const last = this.points[this.points.length - 1];
    if (!first || !last) return 0;
    // Eventos no mesmo milissegundo: conta 1 ms (senão a divisão explode ou zera).
    return (last.v - first.v) / Math.max(1, last.t - first.t);
  }
}
