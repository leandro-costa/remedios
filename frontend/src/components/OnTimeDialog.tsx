import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { OccurrenceView } from "../api/types";
import { formatTime } from "../lib/time";
import { EASE_OUT, EASE_SPRING, hold, reducedMotion, Velocity } from "../lib/gesture";
import { haptic, toast } from "../lib/toast";
import { useFamily, useSession } from "../session";
import { discard, pendingFor, submitReport } from "../sync/outbox";
import { Notice } from "./Layout";

/** "Dada no horário" só vale para dose em aberto cujo horário já chegou (a API recusa horário futuro). */
export function canRecordOnTime(o: OccurrenceView, queued: boolean): boolean {
  return (o.status === "PENDING" || o.status === "SCHEDULED") && !queued && new Date(o.scheduledAt) <= new Date();
}

/** Tempo da saída do diálogo (styles.css, --dur-exit). */
const EXIT_MS = 150;

/** No celular a confirmação é uma folha de baixo (styles.css): só ali ela se arrasta. */
const SHEET = "(max-width: 600px) and (orientation: portrait)";

/** O servidor aceita registrar até 6 h antes do horário previsto (dose de outro dia não). */
const MAX_ADVANCE_MS = 6 * 3_600_000;

/** "Dada agora": dose em aberto prevista até 6 h à frente. */
export function canRecordNow(o: OccurrenceView, queued: boolean): boolean {
  return (o.status === "PENDING" || o.status === "SCHEDULED") && !queued
    && new Date(o.scheduledAt).getTime() <= Date.now() + MAX_ADVANCE_MS;
}

/**
 * Confirmação de "Dada no horário" ou "Dada agora": registra a administração com o horário
 * previsto, depois de a pessoa conferir quem, o quê e quando. Funciona
 * offline (vai pela fila, como qualquer registro de dose).
 */
export function OnTimeDialog({ occurrence, who, now = false, onClose }: {
  occurrence: OccurrenceView; who: string; now?: boolean; onClose: () => void;
}) {
  const family = useFamily();
  const { deviceId } = useSession();
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  // "Agora" é o momento em que a pessoa tocou no botão.
  const [administeredAt] = useState(() => (now ? new Date().toISOString() : occurrence.scheduledAt));
  const at = formatTime(administeredAt);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  async function confirm() {
    if (!deviceId) {
      setError("Este aparelho ainda não foi registrado. Conecte-se à internet e abra o app de novo.");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await submitReport({
      familyId: family.id,
      occurrenceId: occurrence.id,
      kind: "ADMINISTER",
      deviceId,
      baseVersion: occurrence.version,
      administeredAt,
    });
    setBusy(false);
    if (result.state === "failed") {
      setError(result.error.message);
      // O erro já está na tela; não precisa ficar na fila de pendências.
      const items = await pendingFor(family.id);
      await Promise.all(items.filter((i) => i.occurrenceId === occurrence.id && i.state === "failed").map((i) => discard(i.id)));
      return;
    }
    // Offline, a dose aparece como "Aguardando envio" na lista; o aviso diz o que aconteceu.
    haptic();
    if (result.state === "synced") {
      toast(`Dose de ${who} registrada às ${at}.`, { label: "Corrigir", to: `/doses/${occurrence.id}` });
    } else {
      toast("Dose guardada neste aparelho: será enviada quando houver conexão.");
    }
    dismiss();
  }

  /** Fecha com a animação de saída (sem ela, na hora). */
  function dismiss() {
    if (closing) return;
    setClosing(true);
    window.setTimeout(() => ref.current?.close(), reducedMotion() ? 0 : EXIT_MS);
  }

  // Arrastar a folha para baixo (pela alça ou pelo título) fecha, como ela entrou.
  // O dedo move a folha 1:1 e o fundo clareia junto; para cima, ela resiste. Ao
  // soltar, fecha se desceu mais de um terço ou se foi arremessada para baixo;
  // senão volta rápido. Um toque durante a volta pega a folha onde ela está.
  const drag = useRef<{ y: number; base: number; dy: number; speed: Velocity } | null>(null);
  function place(dialog: HTMLDialogElement, dy: number) {
    dialog.style.transform = `translateY(${dy}px)`;
    dialog.style.setProperty("--sheet-shown", String(1 - Math.min(Math.max(dy, 0) / dialog.offsetHeight, 1)));
  }
  function onGrab(e: PointerEvent<HTMLElement>) {
    const dialog = ref.current;
    if (!dialog || closing || busy || e.button !== 0 || !matchMedia(SHEET).matches) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const caught = hold(dialog).y;
    dialog.style.transition = "none";
    dialog.dataset.dragging = "";
    place(dialog, caught);
    const speed = new Velocity();
    speed.add(e.clientY, e.timeStamp);
    drag.current = { y: e.clientY, base: caught, dy: caught, speed };
  }
  function onDrag(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    const dialog = ref.current;
    if (!d || !dialog) return;
    d.speed.add(e.clientY, e.timeStamp);
    const raw = d.base + e.clientY - d.y;
    // Acima do lugar não há para onde ir: resistência (20%) em vez de parar seco.
    d.dy = raw >= 0 ? raw : raw * 0.2;
    place(dialog, d.dy);
  }
  function onRelease() {
    const d = drag.current;
    const dialog = ref.current;
    drag.current = null;
    if (!d || !dialog) return;
    delete dialog.dataset.dragging;
    const velocity = d.speed.get();
    const close = d.dy > dialog.offsetHeight / 3 || (velocity > 0.5 && d.dy > 20);
    if (close) {
      setClosing(true);
      if (reducedMotion()) {
        dialog.close();
        return;
      }
      // Sai na velocidade em que o dedo soltou (no mínimo a saída normal).
      const rest = dialog.offsetHeight - d.dy;
      const ms = Math.round(Math.min(EXIT_MS * 1.5, Math.max(80, rest / Math.max(velocity, 1))));
      dialog.style.transition = `transform ${ms}ms ${EASE_OUT}`;
      place(dialog, dialog.offsetHeight);
      window.setTimeout(() => dialog.close(), ms);
      return;
    }
    // Volta: rápida, com a curva de mola; depois o CSS retoma (entrada e saída normais).
    dialog.style.transition = reducedMotion() ? "none" : `transform 250ms ${EASE_SPRING}`;
    place(dialog, 0);
    dialog.style.transform = "";
    dialog.style.removeProperty("--sheet-shown");
    const clear = () => { if (!drag.current) dialog.style.transition = ""; };
    if (reducedMotion()) clear(); else window.setTimeout(clear, 250);
  }
  const grip = { onPointerDown: onGrab, onPointerMove: onDrag, onPointerUp: onRelease, onPointerCancel: onRelease };

  return (
    <dialog ref={ref} className={`confirm-dialog ${closing ? "closing" : ""}`} aria-labelledby="on-time-title"
      onClose={onClose} onCancel={(e) => { e.preventDefault(); dismiss(); }}>
      <div className="sheet-grip" aria-hidden="true" {...grip} />
      <h2 id="on-time-title" {...grip}>{now ? "Dada agora?" : "Dada no horário?"}</h2>
      <p>
        Registrar que <strong>{who}</strong> recebeu <strong>{occurrence.treatment.name}</strong> (
        {occurrence.treatment.prescribedDose}) às <strong>{at}</strong>
        {now ? ` (prevista para ${formatTime(occurrence.scheduledAt)})` : ", no horário previsto"}?
      </p>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="stack">
        <button className="btn btn-primary btn-big" disabled={busy || closing} onClick={() => void confirm()}>
          Confirmar: dada às {at}
        </button>
        <button className="btn" disabled={busy || closing} onClick={dismiss}>Cancelar</button>
      </div>
      <p className="muted small">O registro fica com o seu nome. Se foi em outro horário, abra a dose.</p>
    </dialog>
  );
}
