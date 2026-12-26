import React, { useState } from 'react';
import { Button, Field, StatusBanner } from '../../ui/components/index.js';
import './account.css';

export type SyncState =
  | { readonly kind: 'ok'; readonly at: Date | null }
  | { readonly kind: 'pending'; readonly changes: number }
  | { readonly kind: 'syncing' }
  | { readonly kind: 'offline' }
  | { readonly kind: 'error'; readonly message: string };

export interface AccountInfo {
  readonly nome: string;
  readonly usuario: string;
  readonly compartilha: boolean;
  /** `null` para quem não está em nenhum grupo. */
  readonly grupo: string | null;
}

export interface AccountSectionProps {
  readonly account: AccountInfo | null;
  readonly sync: SyncState;
  /** Rejeita com a mensagem que a pessoa deve ler. */
  readonly onSignIn: (usuario: string, senha: string) => Promise<void>;
  readonly onSignOut: () => Promise<void>;
  readonly onShareChange: (compartilha: boolean) => Promise<void>;
  readonly onSyncNow: () => void;
}

export const syncText = (sync: SyncState): string => {
  switch (sync.kind) {
    case 'ok':
      return sync.at
        ? `Tudo salvo na conta às ${sync.at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`
        : 'Tudo salvo na conta.';
    case 'pending':
      return sync.changes === 1
        ? '1 mudança espera para subir.'
        : `${sync.changes} mudanças esperam para subir.`;
    case 'syncing':
      return 'Salvando na conta...';
    case 'offline':
      return 'Sem internet. O treino fica no aparelho e sobe depois.';
    case 'error':
      return sync.message;
  }
};

/** Conta em Ajustes. Sem rede aqui: quem usa entrega as ações prontas. */
export function AccountSection({
  account,
  sync,
  onSignIn,
  onSignOut,
  onShareChange,
  onSyncNow,
}: AccountSectionProps) {
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setSenha('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não deu certo. Tente de novo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="tita-account" aria-labelledby="account-title">
      <h2 id="account-title">Conta</h2>
      {error && <StatusBanner type="error" message={error} />}
      {account ? (
        <>
          <p>
            <strong>{account.nome}</strong> <span className="tita-muted">({account.usuario})</span>
          </p>
          <p role="status">{syncText(sync)}</p>
          {account.grupo && (
            <label className="tita-check">
              <input
                type="checkbox"
                checked={account.compartilha}
                disabled={busy}
                onChange={(event) => void run(() => onShareChange(event.target.checked))}
              />
              <span>
                Mostrar meus dias para {account.grupo}
                <small>Só os dias e o nome do treino. As cargas ficam com você.</small>
              </span>
            </label>
          )}
          <div className="tita-account__actions">
            <Button variant="secondary" onClick={onSyncNow} disabled={sync.kind === 'syncing'}>
              Sincronizar agora
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => void run(onSignOut)}>
              Sair da conta
            </Button>
          </div>
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => onSignIn(usuario.trim(), senha));
          }}
        >
          <p>O app funciona sem conta. Com ela, os treinos ficam iguais em outro aparelho.</p>
          <Field
            label="Usuário"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={usuario}
            onChange={(event) => setUsuario(event.target.value)}
          />
          <Field
            label="Senha"
            type="password"
            autoComplete="current-password"
            required
            value={senha}
            onChange={(event) => setSenha(event.target.value)}
          />
          <Button type="submit" isLoading={busy}>
            Entrar
          </Button>
        </form>
      )}
    </section>
  );
}
