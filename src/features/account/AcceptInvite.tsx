import React, { useEffect, useState } from 'react';
import { TitaBrandMonogram } from '../../ui/components/icons.js';
import {
  aceitarConvite,
  problemaNaSenha,
  problemaNoUsuario,
  SENHA_MINIMA,
  verConvite,
  type Convite,
} from '../../sync/index.js';
import { Button, Field, LoadingFallback, StatusBanner } from '../../ui/components/index.js';
import { LocalDataChoice, useLocalData } from './LocalDataChoice.js';
import { messageOf } from './use-account.js';
import './account.css';

/** Palco ocre de um lado, formulário do outro. Cobre a navegação: aqui só existe uma coisa a fazer. */
function InviteStage({ children }: { children: React.ReactNode }) {
  return (
    <div className="tita-invite">
      <div className="tita-invite__stage">
        <p>
          <TitaBrandMonogram size={34} color="currentColor" />
          Titã
        </p>
        <img src="/entrada/agachamento.webp" alt="" width={1200} height={900} />
      </div>
      <div className="tita-invite__side">{children}</div>
    </div>
  );
}

/** Link de convite: a pessoa escolhe usuário e senha. Na recuperação, só a senha nova. */
export function AcceptInvite({ codigo, onClose }: { codigo: string; onClose: () => void }) {
  const [convite, setConvite] = useState<Convite | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setFailure(null);
    verConvite(codigo)
      .then((found) => live && setConvite(found))
      .catch((reason: unknown) => live && setFailure(messageOf(reason)));
    return () => {
      live = false;
    };
  }, [codigo, attempt]);

  if (failure)
    return (
      <InviteStage>
        <div className="tita-account tita-stack">
          <h1 className="tita-page-title">Convite</h1>
          <StatusBanner type="error" message={failure} testId="invite-error" />
          <div className="tita-account__actions">
            <Button onClick={() => setAttempt((current) => current + 1)}>Tentar de novo</Button>
            <Button variant="secondary" onClick={onClose}>
              Usar sem conta
            </Button>
          </div>
        </div>
      </InviteStage>
    );
  if (!convite) return <LoadingFallback message="Abrindo o convite..." />;
  return <InviteForm codigo={codigo} convite={convite} onClose={onClose} />;
}

function InviteForm({
  codigo,
  convite,
  onClose,
}: {
  codigo: string;
  convite: Convite;
  onClose: () => void;
}) {
  const recovery = convite.tipo === 'recuperacao';
  const [usuario, setUsuario] = useState(convite.usuario ?? '');
  const [senha, setSenha] = useState('');
  const [share, setShare] = useState(true);
  const [join, setJoin] = useState(true);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const local = useLocalData();
  const userProblem = recovery ? null : problemaNoUsuario(usuario);
  const passwordProblem = problemaNaSenha(senha, usuario);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (userProblem || passwordProblem) return;
    setBusy(true);
    setError(null);
    try {
      await aceitarConvite({
        codigo,
        usuario,
        senha,
        ...(convite.grupo && !recovery ? { compartilhar: share } : {}),
        ...(local && !recovery ? { dadosDoAparelho: join ? 'juntar' : 'deixar' } : {}),
      });
      onClose();
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };

  return (
    <InviteStage>
      <form
        className="tita-account tita-stack"
        onSubmit={(event) => void submit(event)}
        noValidate
        data-testid="invite-form"
      >
        <h1 className="tita-page-title">
          {recovery ? 'Escolha uma senha nova' : `Conta de ${convite.nome}`}
        </h1>
        <p>
          {recovery
            ? 'Os aparelhos conectados vão precisar entrar de novo com ela.'
            : 'Escolha como você vai entrar. Seus treinos ficam salvos na conta e iguais nos seus aparelhos.'}
        </p>
        {error && <StatusBanner type="error" message={error} testId="account-error" />}
        <Field
          label="Usuário"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={usuario}
          readOnly={recovery}
          errorMessage={(checked && userProblem) || undefined}
          onChange={(event) => setUsuario(event.target.value)}
        />
        <Field
          label={`Senha, com ${SENHA_MINIMA} caracteres ou mais`}
          type="password"
          autoComplete="new-password"
          value={senha}
          errorMessage={(checked && passwordProblem) || undefined}
          onChange={(event) => setSenha(event.target.value)}
        />
        {convite.grupo && !recovery && (
          <label className="tita-check">
            <input
              type="checkbox"
              checked={share}
              onChange={(event) => setShare(event.target.checked)}
              data-testid="invite-share"
            />
            <span>
              Mostrar meus dias para o grupo {convite.grupo}
              <small>
                O grupo vê os dias, o nome e a duração dos seus treinos. As cargas nunca aparecem.
                Dá para mudar em Ajustes.
              </small>
            </span>
          </label>
        )}
        {local && !recovery && <LocalDataChoice data={local} join={join} onChange={setJoin} />}
        <Button type="submit" size="lg" isLoading={busy} data-testid="accept-invite">
          {recovery ? 'Salvar senha e entrar' : 'Criar conta'}
        </Button>
        {!recovery && (
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Usar sem conta
          </Button>
        )}
      </form>
    </InviteStage>
  );
}
