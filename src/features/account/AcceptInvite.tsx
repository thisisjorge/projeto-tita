import React, { useState } from 'react';
import { Button, Field, StatusBanner } from '../../ui/components/index.js';
import './account.css';

export interface InviteForm {
  readonly nome: string;
  readonly usuario: string;
  readonly senha: string;
}

export interface AcceptInviteProps {
  /** Nome sugerido por quem convidou. */
  readonly nome?: string;
  readonly grupo?: string | null;
  /** Rejeita com a mensagem que a pessoa deve ler. */
  readonly onAccept: (form: InviteForm) => Promise<void>;
}

export const MIN_PASSWORD = 10;

/** Quem recebeu o link escolhe como quer ser chamado, o usuário e a senha. */
export function AcceptInvite({ nome: suggested = '', grupo, onAccept }: AcceptInviteProps) {
  const [nome, setNome] = useState(suggested);
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!nome.trim() || !usuario.trim()) return setError('Preencha o nome e o usuário.');
    if (senha.length < MIN_PASSWORD)
      return setError(`A senha precisa de pelo menos ${MIN_PASSWORD} caracteres.`);
    setBusy(true);
    setError(null);
    try {
      await onAccept({ nome: nome.trim(), usuario: usuario.trim(), senha });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'O convite não foi aceito.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="tita-account tita-stack" onSubmit={(event) => void submit(event)} noValidate>
      <h1 className="tita-page-title">Criar sua conta</h1>
      <p>
        {grupo
          ? `Você e ${grupo} vão ver os dias de treino um do outro. As cargas não aparecem.`
          : 'Seus treinos ficam salvos na conta e iguais em outro aparelho.'}
      </p>
      {error && <StatusBanner type="error" message={error} />}
      <Field
        label="Seu nome"
        autoComplete="name"
        value={nome}
        onChange={(event) => setNome(event.target.value)}
      />
      <Field
        label="Usuário"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        value={usuario}
        onChange={(event) => setUsuario(event.target.value)}
      />
      <Field
        label={`Senha, com ${MIN_PASSWORD} caracteres ou mais`}
        type="password"
        autoComplete="new-password"
        value={senha}
        onChange={(event) => setSenha(event.target.value)}
      />
      <Button type="submit" size="lg" isLoading={busy}>
        Criar conta
      </Button>
    </form>
  );
}
