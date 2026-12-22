import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { dismissToast, onToast, type Toast } from "../lib/toast";

/** Tempo da saída (styles.css, --dur-exit). */
const EXIT_MS = 150;

/**
 * Mostra o aviso da vez acima da barra de navegação. A região fica sempre na
 * página para o leitor de tela anunciar cada aviso novo.
 */
export function Toaster() {
  const [shown, setShown] = useState<Toast | null>(null);
  const [leaving, setLeaving] = useState(false);
  const latest = useRef<number | null>(null);

  useEffect(() => onToast((next) => {
    if (next) {
      latest.current = next.id;
      setLeaving(false);
      setShown(next);
      return;
    }
    // Sai com a animação e só depois deixa a tela (se nenhum aviso novo chegou nesse meio-tempo).
    const id = latest.current;
    setLeaving(true);
    window.setTimeout(() => {
      if (latest.current !== id) return;
      latest.current = null;
      setShown(null);
      setLeaving(false);
    }, EXIT_MS);
  }), []);

  return (
    <div className="toaster" role="status" aria-live="polite">
      {shown && (
        <div key={shown.id} className={`toast ${leaving ? "toast-leaving" : ""}`}>
          <span className="toast-text">{shown.message}</span>
          {shown.action && (
            <Link className="btn btn-small" to={shown.action.to} onClick={() => dismissToast(shown.id)}>
              {shown.action.label}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
