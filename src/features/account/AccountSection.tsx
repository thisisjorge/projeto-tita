import React, { useState } from 'react';
import {
  aparelhos,
  compartilharConstancia,
  desconectarAparelho,
  problemaNaSenha,
  sair,
  SENHA_MINIMA,
  sincronizar,
  trocarSenha,
  type Aparelho,
  type EstadoDaConta,
} from '../../sync/index.js';
import { Button, Dialog, Field, StatusBanner } from '../../ui/components/index.js';
import { plural } from '../year/format.js';
import { InvitePeople } from './InvitePeople.js';
import { SignIn } from './SignIn.js';
import { messageOf, useAccount } from './use-account.js';
import './account.css';

export function syncText({
  sincronizacao,
  pendentes,
  recusados,
  ultimaVez,
}: Pick<EstadoDaConta, 'sincronizacao' | 'pendentes' | 'recusados' | 'ultimaVez'>): string {
  const waiting =
    pendentes > 0
      ? ` ${plural(pendentes, 'mudança ainda não foi', 'mudanças ainda não foram')} para a conta.`
      : '';
  const refused =
    recusados > 0
      ? ` ${plural(recusados, 'mudança ficou', 'mudanças ficaram')} só neste aparelho.`
      : '';
  switch (sincronizacao) {
    case 'sincronizando':
      return 'Sincronizando...';
    case 'sem-rede':
      return `Sem internet. Os treinos ficam no aparelho e vão para a conta depois.${waiting}`;
    case 'erro':
      return `O servidor não respondeu. O app tenta de novo sozinho.${waiting}`;
    default: {
      if (waiting) return waiting.trim();
      const at = ultimaVez
        ? ` às ${new Date(ultimaVez).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
        : '';
      return `Tudo salvo na sua conta${at}.${refused}`;
    }
  }
}

export function AccountSection() {
  const state = useAccount();
  return (
    <section className="tita-account" aria-labelledby="account-title" data-testid="account">
      <h2 id="account-title">Conta</h2>
      {state.situacao === 'conectada' ? (
        <SignedIn state={state} />
      ) : (
        <SignIn
          key={state.situacao}
          expiredUser={state.situacao === 'sessao-caiu' ? state.conta?.usuario : undefined}
        />
      )}
    </section>
  );
}

function SignedIn({ state }: { state: EstadoDaConta }) {
  const conta = state.conta!;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [devices, setDevices] = useState<readonly Aparelho[] | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [erase, setErase] = useState(false);
  const run = async (action: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      if (success) setNotice({ ok: true, message: success });
      return true;
    } catch (reason) {
      setNotice({ ok: false, message: messageOf(reason) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <p>
        <strong>{conta.nome}</strong> <span className="tita-muted">({conta.usuario})</span>
      </p>
      <p role="status" data-testid="sync-status" data-state={state.sincronizacao}>
        {syncText(state)}
      </p>
      {notice && (
        <StatusBanner
          type={notice.ok ? 'success' : 'error'}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}
      {conta.grupo && (
        <label className="tita-check">
          <input
            type="checkbox"
            checked={conta.compartilha}
            disabled={busy}
            data-testid="share-consistency"
            onChange={(event) => {
              const next = event.target.checked;
              void run(() => compartilharConstancia(next));
            }}
          />
          <span>
            Mostrar meus dias para o grupo {conta.grupo}
            <small>Dias, nome e duração do treino. As cargas nunca aparecem.</small>
          </span>
        </label>
      )}
      <div className="tita-account__actions">
        <Button
          variant="secondary"
          onClick={() => void sincronizar()}
          disabled={state.sincronizacao === 'sincronizando'}
        >
          Sincronizar agora
        </Button>
        <Button variant="ghost" onClick={() => setLeaving(true)} data-testid="sign-out">
          Sair da conta
        </Button>
      </div>
      {conta.podeConvidar && (
        <details>
          <summary>Convidar pessoa</summary>
          <InvitePeople grupo={conta.grupo} />
        </details>
      )}
      <details
        onToggle={(event) => {
          if (event.currentTarget.open)
            aparelhos()
              .then(setDevices)
              .catch((reason: unknown) => setNotice({ ok: false, message: messageOf(reason) }));
        }}
      >
        <summary>Aparelhos conectados</summary>
        {devices && (
          <ul className="tita-account__devices" data-testid="devices">
            {devices.map(({ id, nome, usadoEm, atual }) => (
              <li key={id}>
                <span>
                  {nome}
                  <small>
                    {atual
                      ? 'Este aparelho'
                      : `Usado em ${new Date(usadoEm).toLocaleDateString('pt-BR')}`}
                  </small>
                </span>
                {!atual && (
                  <Button
                    variant="secondary"
                    disabled={busy}
                    aria-label={`Desconectar ${nome}`}
                    onClick={() =>
                      void run(async () => {
                        await desconectarAparelho(id);
                        setDevices(await aparelhos());
                      })
                    }
                  >
                    Desconectar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </details>
      <details>
        <summary>Trocar senha</summary>
        <ChangePassword usuario={conta.usuario} busy={busy} run={run} />
      </details>
      <Dialog
        isOpen={leaving}
        onClose={() => !busy && setLeaving(false)}
        title="Sair da conta?"
        description="Seus treinos ficam guardados neste aparelho e voltam quando você entrar de novo."
        footer={
          <>
            <Button variant="secondary" onClick={() => setLeaving(false)} disabled={busy}>
              Continuar na conta
            </Button>
            <Button
              variant={erase ? 'danger' : 'primary'}
              isLoading={busy}
              data-testid="confirm-sign-out"
              onClick={() =>
                void run(() => sair({ apagarDoAparelho: erase })).then(() => setLeaving(false))
              }
            >
              {erase ? 'Sair e apagar daqui' : 'Sair'}
            </Button>
          </>
        }
      >
        <label className="tita-check">
          <input
            type="checkbox"
            checked={erase}
            onChange={(event) => setErase(event.target.checked)}
          />
          <span>
            Apagar meus dados deste aparelho
            <small>Só depois que tudo estiver salvo na conta.</small>
          </span>
        </label>
      </Dialog>
    </>
  );
}

function ChangePassword({
  usuario,
  busy,
  run,
}: {
  usuario: string;
  busy: boolean;
  run: (action: () => Promise<unknown>, success?: string) => Promise<boolean>;
}) {
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const problem = nova ? (problemaNaSenha(nova, usuario) ?? undefined) : undefined;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void run(
          () => trocarSenha(atual, nova),
          'Senha trocada. Os outros aparelhos precisam entrar de novo.',
        ).then((ok) => {
          if (!ok) return;
          setAtual('');
          setNova('');
        });
      }}
    >
      <input type="text" autoComplete="username" value={usuario} readOnly hidden />
      <Field
        label="Senha atual"
        type="password"
        autoComplete="current-password"
        required
        value={atual}
        onChange={(event) => setAtual(event.target.value)}
      />
      <Field
        label={`Senha nova, com ${SENHA_MINIMA} caracteres ou mais`}
        type="password"
        autoComplete="new-password"
        required
        errorMessage={problem}
        value={nova}
        onChange={(event) => setNova(event.target.value)}
      />
      <Button type="submit" variant="secondary" disabled={busy || !atual || !nova || !!problem}>
        Trocar senha
      </Button>
    </form>
  );
}
