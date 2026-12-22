import { useEffect, useRef } from "react";
import type { DoseStatus } from "../api/types";
import { DOSE_STATUS } from "../lib/labels";
import { Icon, type IconName } from "./Icon";

const ICON: Partial<Record<string, IconName>> = {
  administered: "check",
  pending: "clock",
  scheduled: "clock",
  late: "alert",
  "review-required": "review",
  "not-administered": "x",
};

/** Situação da dose: sempre com texto e ícone, nunca só pela cor. */
export function StatusBadge({ status, late, queued }: { status: DoseStatus; late?: boolean; queued?: boolean }) {
  // Anima só quando a situação muda nesta tela (ex.: "Aguardando envio" → "Dada"), nunca ao abrir.
  const state = queued ? "queued" : `${status}:${late ? 1 : 0}`;
  const previous = useRef(state);
  const changed = previous.current !== state;
  useEffect(() => { previous.current = state; }, [state]);
  const enter = changed ? " badge-changed" : "";

  if (queued) return <span key={state} className={`badge badge-queued${enter}`}><Icon name="sync" />Aguardando envio</span>;
  const label = late && (status === "PENDING" || status === "SCHEDULED") ? "Atrasada" : DOSE_STATUS[status];
  const tone = late ? "late" : status.toLowerCase().replace("_", "-");
  const icon = ICON[tone];
  return <span key={state} className={`badge badge-${tone}${enter}`}>{icon && <Icon name={icon} />}{label}</span>;
}
