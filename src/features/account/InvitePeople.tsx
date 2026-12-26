import { useEffect, useState } from 'react';
import {
  cancelarConvite,
  convidar,
  convites,
  linkDoConvite,
  refazerConvite,
  type ConviteEnviado,
  type ConviteNovo,
} from '../../sync/index.js';
import { Button, Field, StatusBanner } from '../../ui/components/index.js';
import { messageOf } from './use-account.js';

const STATUS: Record<ConviteEnviado['situacao'], string> = {
  esperando: 'Ainda não entrou',
  vencido: 'O link venceu',
  entrou: 'Já entrou',
};

export function InvitePeople({ grupo }: { grupo: string | null }) {
  const [people, setPeople] = useState<readonly ConviteEnviado[]>([]);
  const [nome, setNome] = useState('');
  const [comTreino, setComTreino] = useState(true);
  const [noGrupo, setNoGrupo] = useState(false);
  const [created, setCreated] = useState<ConviteNovo | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const run = async (action: () => Promise<ConviteNovo | null>) => {
    setBusy(true);
    setProblem('');
    try {
      setCreated(await action());
      setPeople(await convites());
      return true;
    } catch (reason) {
      setProblem(messageOf(reason));
      return false;
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    let gone = false;
    convites()
      .then((list) => !gone && setPeople(list))
      .catch((reason: unknown) => !gone && setProblem(messageOf(reason)));
    return () => {
      gone = true;
    };
  }, []);

  return (
    <div className="tita-account__invite">
      {problem && <StatusBanner type="error" message={problem} onDismiss={() => setProblem('')} />}
      {created && <InviteLink key={created.codigo} invite={created} />}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => convidar({ nome, comTreino, noGrupo })).then((ok) => ok && setNome(''));
        }}
      >
        <Field
          label="Nome da pessoa"
          autoComplete="off"
          maxLength={40}
          required
          value={nome}
          onChange={(event) => setNome(event.target.value)}
        />
        <label className="tita-check">
          <input
            type="checkbox"
            checked={comTreino}
            onChange={(event) => setComTreino(event.target.checked)}
          />
          <span>
            Mandar o meu treino junto
            <small>Vão as rotinas com as observações. Suas cargas e seu histórico não vão.</small>
          </span>
        </label>
        {grupo && (
          <label className="tita-check">
            <input
              type="checkbox"
              checked={noGrupo}
              onChange={(event) => setNoGrupo(event.target.checked)}
            />
            <span>
              Colocar no grupo {grupo}
              <small>Todo mundo do grupo vê os dias de treino um do outro.</small>
            </span>
          </label>
        )}
        <Button
          type="submit"
          variant="secondary"
          disabled={busy || !nome.trim()}
          data-testid="create-invite"
        >
          Criar convite
        </Button>
      </form>
      {people.length > 0 && (
        <ul className="tita-account__devices" data-testid="invited-people">
          {people.map(({ id, nome: person, situacao }) => (
            <li key={id}>
              <span>
                {person}
                <small>{STATUS[situacao]}</small>
              </span>
              {situacao !== 'entrou' && (
                <span className="tita-account__actions">
                  <Button
                    variant="secondary"
                    disabled={busy}
                    aria-label={`Novo link para ${person}`}
                    onClick={() => void run(() => refazerConvite(id))}
                  >
                    Novo link
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={busy}
                    aria-label={`Cancelar convite de ${person}`}
                    onClick={() =>
                      void run(async () => {
                        await cancelarConvite(id);
                        return created?.id === id ? null : created;
                      })
                    }
                  >
                    Cancelar
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function InviteLink({ invite }: { invite: ConviteNovo }) {
  const link = linkDoConvite(invite.codigo);
  const [copied, setCopied] = useState(false);
  const until = new Date(invite.expiraEm).toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'long',
  });
  return (
    <div className="tita-account__link" role="status" data-testid="invite-link">
      <strong>Convite de {invite.nome}</strong>
      <p>
        Mande só para {invite.nome}. O link funciona uma vez, até {until}, e não aparece de novo
        depois que você sair daqui.
      </p>
      <Field
        label="Link do convite"
        readOnly
        value={link}
        onFocus={(event) => event.target.select()}
      />
      <div className="tita-account__actions">
        <Button
          onClick={() =>
            void navigator.clipboard.writeText(link).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          {copied ? 'Copiado' : 'Copiar link'}
        </Button>
        {'share' in navigator && (
          <Button
            variant="secondary"
            onClick={() =>
              void navigator
                .share({ title: 'Titã', text: `${invite.nome}, sua conta no Titã:`, url: link })
                .catch(() => undefined)
            }
          >
            Compartilhar
          </Button>
        )}
      </div>
    </div>
  );
}
