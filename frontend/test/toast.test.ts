import { afterEach, describe, expect, it, vi } from "vitest";
import { dismissToast, onToast, toast, TOAST_MS, type Toast } from "../src/lib/toast";

describe("aviso curto", () => {
  afterEach(() => {
    dismissToast();
    vi.useRealTimers();
  });

  it("um por vez: o novo substitui o anterior", () => {
    const seen: (Toast | null)[] = [];
    const stop = onToast((t) => seen.push(t));
    toast("Primeiro");
    const second = toast("Segundo", { label: "Corrigir", to: "/doses/1" });
    stop();
    expect(seen.at(-1)).toEqual(second);
    expect(seen.at(-1)?.action).toEqual({ label: "Corrigir", to: "/doses/1" });
  });

  it("some sozinho depois do tempo de leitura", () => {
    vi.useFakeTimers();
    let shown: Toast | null = null;
    const stop = onToast((t) => { shown = t; });
    toast("Dose registrada");
    vi.advanceTimersByTime(TOAST_MS - 1);
    expect(shown).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(shown).toBeNull();
    stop();
  });

  it("fechar um aviso antigo não apaga o mais novo", () => {
    let shown: Toast | null = null;
    const stop = onToast((t) => { shown = t; });
    const old = toast("Antigo");
    toast("Novo");
    dismissToast(old.id);
    expect((shown as Toast | null)?.message).toBe("Novo");
    stop();
  });
});
