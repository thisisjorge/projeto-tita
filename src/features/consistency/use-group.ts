import { useEffect, useState } from 'react';
import { constanciaDoGrupo, type PessoaDoGrupo } from '../../sync/index.js';
import { useAccount } from '../account/use-account.js';

/** As outras pessoas do grupo. Vazio sem conta, sem grupo ou enquanto nada foi carregado. */
export function useGroup(): readonly PessoaDoGrupo[] {
  const { situacao, conta, ultimaVez } = useAccount();
  const [people, setPeople] = useState<readonly PessoaDoGrupo[]>([]);
  const connected = situacao === 'conectada' && Boolean(conta?.grupo);
  useEffect(() => {
    if (!connected) return setPeople([]);
    let live = true;
    // Sem rede volta a última resposta guardada. Sem nenhuma, a visão da dupla só não aparece.
    constanciaDoGrupo()
      .then(({ pessoas }) => live && setPeople(pessoas))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [connected, ultimaVez]);
  return people;
}
