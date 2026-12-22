/**
 * Aviso curto depois de uma ação (ex.: "Dose registrada"). Um por vez: o
 * novo substitui o anterior, para a tela nunca acumular avisos.
 */
export interface Toast {
  id: number;
  message: string;
  /** Atalho opcional (ex.: "Corrigir" → tela da dose). */
  action?: { label: string; to: string };
}

/** Tempo na tela: o suficiente para ler e tocar no atalho. */
export const TOAST_MS = 5_000;

type Listener = (toast: Toast | null) => void;
const listeners = new Set<Listener>();
let current: Toast | null = null;
let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

function emit() {
  listeners.forEach((l) => l(current));
}

export function toast(message: string, action?: Toast["action"]): Toast {
  current = { id: ++seq, message, action };
  clearTimeout(timer);
  const id = current.id;
  timer = setTimeout(() => dismissToast(id), TOAST_MS);
  emit();
  return current;
}

/** Tira o aviso (só se ainda for o mesmo: um mais novo continua). */
export function dismissToast(id?: number) {
  if (!current || (id !== undefined && current.id !== id)) return;
  clearTimeout(timer);
  current = null;
  emit();
}

export function onToast(listener: Listener): () => void {
  listeners.add(listener);
  listener(current);
  return () => listeners.delete(listener);
}

/** Vibração curta de confirmação, onde o aparelho permite (Android). */
export function haptic() {
  try {
    navigator.vibrate?.(10);
  } catch {
    // sem suporte ou sem permissão: só o visual
  }
}
