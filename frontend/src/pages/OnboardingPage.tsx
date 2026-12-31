import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { api, errorMessage } from "../api/client";
import type { FamilyView } from "../api/types";
import { Mark } from "../components/Icon";
import { Notice } from "../components/Layout";
import { useOnline } from "../hooks/useOnline";
import { useSession } from "../session";

/** Primeira família: criar uma nova ou entrar com o código de convite. */
export function OnboardingPage() {
  const online = useOnline();
  const session = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [name, setName] = useState("");
  const [code, setCode] = useState(params.get("codigo") ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError(null);
    try {
      const familyId = await action();
      session.selectFamily(familyId);
      await session.refresh();
      navigate("/", { replace: true });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const create = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => (await api<FamilyView>("/families", { method: "POST", body: { name: name.trim() } })).id);
  };
  const join = (e: FormEvent) => {
    e.preventDefault();
    void run(async () =>
      (await api<{ familyId: string }>("/invitations/accept", { method: "POST", body: { code: code.trim() } })).familyId);
  };

  return (
    <div className="auth-shell">
      <div className="page narrow auth">
        <div className="brand brand-small">
          <Mark className="brand-mark" />
          <h1>Olá, {session.me?.displayName}</h1>
          <p className="brand-tagline">Crie a família ou entre com um convite.</p>
        </div>
        <div className="auth-main">
        {session.families.length === 0 && session.user?.email && (
          <p className="account muted">
            Você entrou como <strong>{session.user.email}</strong>. Sua família já usa o app? Saia da conta e entre com o
            mesmo e-mail de antes, ou peça um convite.
          </p>
        )}
        {!online && <Notice tone="warn">Sem conexão. Entrar numa família ou criar uma precisa de internet: o convite é conferido pelo servidor, e a família precisa existir lá para os outros responsáveis entrarem.</Notice>}
        {error && <Notice tone="error">{error}</Notice>}

        <section className="card">
          <h2>Recebi um convite</h2>
          <form onSubmit={join} className="stack">
            <label>
              Código do convite
              <input value={code} onChange={(e) => setCode(e.target.value)} required autoComplete="off"
                  autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            </label>
            <button className="btn btn-primary" disabled={busy || !online || !code.trim()}>Entrar na família</button>
          </form>
        </section>

        <section className="card">
          <h2>Começar uma família</h2>
          <p className="muted">Você será o administrador e poderá convidar os outros responsáveis.</p>
          <form onSubmit={create} className="stack">
            <label>
              Nome da família
              <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Ex.: Família Costa" />
            </label>
            <button className="btn" disabled={busy || !online || !name.trim()}>Criar família</button>
          </form>
        </section>

        {session.families.length > 0 && (
          <button className="link" onClick={() => navigate("/")}>Voltar</button>
        )}
        <button className="link" onClick={() => void session.signOut()}>Sair da conta</button>
        </div>
      </div>
    </div>
  );
}
