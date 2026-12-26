import React, { useEffect, useState } from 'react';
import { dadosSemConta } from '../../sync/index.js';
import { plural } from '../year/format.js';

export interface LocalData {
  readonly treinos: number;
  readonly rotinas: number;
}

/** Treinos e rotinas registrados neste aparelho sem conta, ou `null` se não há nada. */
export function useLocalData(): LocalData | null {
  const [data, setData] = useState<LocalData | null>(null);
  useEffect(() => {
    let live = true;
    dadosSemConta()
      .then(({ treinos, rotinas }) => {
        if (live && treinos + rotinas > 0) setData({ treinos, rotinas });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return data;
}

export function LocalDataChoice({
  data,
  join,
  onChange,
}: {
  data: LocalData;
  join: boolean;
  onChange: (join: boolean) => void;
}) {
  const parts = [
    data.treinos > 0 && plural(data.treinos, 'treino', 'treinos'),
    data.rotinas > 0 && plural(data.rotinas, 'rotina', 'rotinas'),
  ].filter(Boolean);
  return (
    <label className="tita-check">
      <input
        type="checkbox"
        checked={join}
        onChange={(event) => onChange(event.target.checked)}
        data-testid="join-local-data"
      />
      <span>
        Levar para a conta o que já está aqui
        <small>
          {parts.join(' e ')} neste aparelho. Desmarque se forem de outra pessoa: ficam guardados à
          parte.
        </small>
      </span>
    </label>
  );
}
