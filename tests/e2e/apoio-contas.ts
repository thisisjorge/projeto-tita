import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';

export const pasta = process.env.TITA_SYNC_PASTA;
export const SENHA = 'cavalo bateria grampo';

const data = '2026-01-05T10:00:00.000Z';
const base = { schemaVersion: 1, createdAt: data, updatedAt: data };
const DIAS = ['SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA'];

/** Backup inventado: cinco rotinas e o programa em uso, como sai de "Salvar backup". */
export const backupDeExemplo = JSON.stringify({
  records: {
    routines: DIAS.map((weekday, i) => ({
      ...base,
      id: `ficha-${i}`,
      name: `Ficha d'água ${i}`,
      weekday,
      programId: 'programa',
      groups: [],
      exercises: [
        {
          id: `item-${i}`,
          exerciseId: `00000000-0000-4000-8000-00000000000${i + 1}`,
          order: 1,
          sets: [1, 2].map((setNumber) => ({
            id: `serie-${i}-${setNumber}`,
            setNumber,
            type: 'NORMAL',
            reps: 10,
            completed: false,
          })),
        },
      ],
    })),
    programs: [
      {
        ...base,
        id: 'programa',
        name: 'Programa de exemplo',
        progressionStrategy: 'DOUBLE_PROGRESSION',
        durationWeeks: 4,
        daysPerWeek: 5,
        active: true,
        weeks: [{ weekNumber: 1, routineIds: DIAS.map((_, i) => `ficha-${i}`) }],
      },
    ],
  },
});

/** Cria as contas no D1 local com o mesmo script usado de verdade e devolve um link por pessoa. */
export function criarConvites(pessoas: readonly string[], quemConvida?: string): string[] {
  const saida = mkdtempSync(join(pasta!, 'convites-'));
  mkdirSync(saida, { recursive: true });
  const backup = process.env.TITA_TREINO ?? join(saida, 'treino.json');
  if (!process.env.TITA_TREINO) writeFileSync(backup, backupDeExemplo);
  const rodar = (...argumentos: string[]) => {
    const { status, stderr, stdout } = spawnSync(process.execPath, argumentos, {
      encoding: 'utf8',
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
      shell: false,
    });
    expect(status, stderr + stdout).toBe(0);
    return stdout;
  };
  const texto = rodar(
    'src/sync/ferramentas/criar-convites.mjs',
    ...['--saida', saida, '--url', `${process.env.TITA_BASE_URL}/app`, '--grupo', 'Dupla'],
    ...pessoas.flatMap((nome) => ['--pessoa', nome]),
    ...['--treino', backup],
  );
  expect(texto).not.toContain('convite=');
  const arquivo = (fim: string) =>
    join(
      saida,
      readdirSync(saida).find((n) => n.endsWith(fim))!,
    );
  if (quemConvida) {
    appendFileSync(
      arquivo('.sql'),
      `UPDATE contas SET pode_convidar = 1 WHERE nome = '${quemConvida}';\n`,
    );
  }
  rodar(
    process.env.WRANGLER!,
    ...['d1', 'execute', 'tita', '--local', '--yes', '-c', join(pasta!, 'wrangler.json')],
    ...['--persist-to', join(pasta!, 'estado'), '--file', arquivo('.sql')],
  );
  return [...readFileSync(arquivo('-links.txt'), 'utf8').matchAll(/https?:\S+/g)].map(([l]) => l);
}
