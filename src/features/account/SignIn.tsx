import React, { useState } from 'react';
import { entrar } from '../../sync/index.js';
import { Button, Field, StatusBanner } from '../../ui/components/index.js';
import { LocalDataChoice, useLocalData } from './LocalDataChoice.js';
import { messageOf } from './use-account.js';

export function SignIn({ expiredUser }: { expiredUser?: string }) {
  const [usuario, setUsuario] = useState(expiredUser ?? '');
  const [senha, setSenha] = useState('');
  const [join, setJoin] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const local = useLocalData();
  const askLocal = expiredUser ? null : local;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setError(null);
        entrar({
          usuario,
          senha,
          ...(askLocal ? { dadosDoAparelho: join ? 'juntar' : 'deixar' } : {}),
        })
          .catch((reason: unknown) => setError(messageOf(reason)))
          .finally(() => setBusy(false));
      }}
    >
      <p>
        {expiredUser
          ? 'A sessão terminou. Seus treinos continuam neste aparelho: entre de novo para voltar a sincronizar.'
          : 'O app funciona sem conta. Com ela, os treinos ficam iguais em todos os seus aparelhos. A conta é criada por convite.'}
      </p>
      {error && <StatusBanner type="error" message={error} testId="account-error" />}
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
      {askLocal && <LocalDataChoice data={askLocal} join={join} onChange={setJoin} />}
      <Button type="submit" isLoading={busy} data-testid="sign-in">
        Entrar
      </Button>
    </form>
  );
}
