import { readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { atender } from '../../functions/api/_lib/aplicacao.js';
import type { BancoD1, Comando, Ia } from '../../functions/api/_lib/tipos.js';

// O nome só existe com o prefixo `node:`, e o Vite tenta resolver o import estático sem ele.
const { DatabaseSync: Sqlite } = process.getBuiltinModule('node:sqlite');

/** D1 de teste sobre o SQLite do Node, com a mesma migração que vai para a produção. */
function criarD1(sqlite: DatabaseSync): BancoD1 {
  const comando = (
    sql: string,
    valores: SQLInputValue[] = [],
  ): Comando & { rodar(): unknown[] } => {
    // O SQLite do Node não aceita `?1` repetido por posição; por nome, aceita.
    const nomeado = sql.replace(/\?(\d+)/g, '$p$1');
    const usados = new Set(nomeado.match(/\$p\d+/g));
    const parametros = Object.fromEntries(
      valores
        .map((valor, i) => [`$p${i + 1}`, valor] as const)
        .filter(([nome]) => usados.has(nome)),
    );
    const rodar = () => sqlite.prepare(nomeado).all(parametros);
    return {
      bind: (...novos) => comando(sql, novos),
      first: async <T>() => (rodar()[0] as T) ?? null,
      all: async <T>() => ({ results: rodar() as T[] }),
      run: async () => rodar(),
      rodar,
    };
  };
  return {
    prepare: (sql) => comando(sql),
    batch: async <T>(comandos: Comando[]) => {
      sqlite.exec('BEGIN');
      try {
        const saida = comandos.map((item) => ({
          results: (item as Comando & { rodar(): T[] }).rodar(),
        }));
        sqlite.exec('COMMIT');
        return saida;
      } catch (erro) {
        sqlite.exec('ROLLBACK');
        throw erro;
      }
    },
  };
}

export const ORIGEM = 'https://tita.test';

export function criarServidor(inicio = Date.parse('2026-06-10T15:00:00Z')) {
  const sqlite = new Sqlite(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  for (const arquivo of ['0001_contas', '0002_convidar', '0003_zoeira']) {
    sqlite.exec(readFileSync(`migracoes/${arquivo}.sql`, 'utf8'));
  }
  const db = criarD1(sqlite);
  const servidor = {
    sqlite,
    agora: inicio,
    online: true,
    pedidos: [] as string[],
    ia: undefined as Ia | undefined,
    chamar: (pedido: Request) => atender(pedido, { DB: db, AI: servidor.ia }, servidor.agora),

    convidar(nome: string, opcoes: { grupo?: string; tipo?: string; conta?: string } = {}) {
      const conta = opcoes.conta ?? `conta-${nome.toLowerCase()}`;
      const codigo = randomBytes(32).toString('base64url');
      if (opcoes.grupo) {
        sqlite.prepare('INSERT OR IGNORE INTO grupos VALUES (?, ?)').run(opcoes.grupo, 'Dupla');
      }
      sqlite
        .prepare('INSERT OR IGNORE INTO contas (id, nome, grupo_id, criada_em) VALUES (?, ?, ?, 0)')
        .run(conta, nome, opcoes.grupo ?? null);
      sqlite
        .prepare(
          'INSERT INTO convites (codigo_hash, conta_id, tipo, expira_em) VALUES (?, ?, ?, ?)',
        )
        .run(
          createHash('sha256').update(codigo).digest('hex'),
          conta,
          opcoes.tipo ?? 'entrada',
          servidor.agora + 86_400_000,
        );
      return codigo;
    },

    /** Um navegador: guarda o cookie e fala com o servidor como o `fetch` faria. */
    navegador(ip = '203.0.113.7') {
      const pote = { cookie: '' };
      const buscar = async (caminho: RequestInfo | URL, opcoes: RequestInit = {}) => {
        if (!servidor.online) throw new TypeError('Failed to fetch');
        const { signal: _signal, ...resto } = opcoes;
        const pedido = new Request(new URL(String(caminho), ORIGEM), resto);
        const cabecalhos = new Headers(pedido.headers);
        cabecalhos.set('CF-Connecting-IP', ip);
        if (pote.cookie) cabecalhos.set('Cookie', pote.cookie);
        if (pedido.method !== 'GET' && !cabecalhos.has('Origin')) cabecalhos.set('Origin', ORIGEM);
        servidor.pedidos.push(`${pedido.method} ${new URL(pedido.url).pathname}`);
        const corpo = pedido.method === 'GET' ? undefined : await pedido.text();
        // `Request` do Node descarta Cookie e Origin; este objeto tem o que o servidor usa.
        const resposta = await servidor.chamar({
          method: pedido.method,
          url: pedido.url,
          headers: cabecalhos,
          text: async () => corpo ?? '',
        } as unknown as Request);
        const novo = resposta.headers.get('Set-Cookie');
        if (novo) pote.cookie = novo.includes('Max-Age=0') ? '' : novo.split(';')[0]!;
        return resposta;
      };
      const pedir = async (caminho: string, corpo?: unknown, cabecalhos = {}) => {
        const resposta = await buscar(`/api/${caminho}`, {
          method: corpo === undefined ? 'GET' : 'POST',
          headers: { 'X-Tita': '1', 'Content-Type': 'application/json', ...cabecalhos },
          ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
        });
        return { status: resposta.status, resposta, corpo: await resposta.json() };
      };
      return { pote, buscar: buscar as typeof fetch, pedir };
    },
  };
  return servidor;
}

export type Servidor = ReturnType<typeof criarServidor>;

/** Chave no formato que o aparelho deriva da senha, sem pagar o custo da derivação. */
export const chave = (semente: string): string =>
  createHash('sha256').update(semente).digest('hex');

export function treino(id: string, inicio = '2026-06-08T22:00:00.000Z', extra = {}) {
  return {
    id,
    schemaVersion: 1,
    sourceWorkoutId: `wo-${id}`,
    title: 'Ombro',
    startedAt: inicio,
    completedAt: new Date(Date.parse(inicio) + 3_600_000).toISOString(),
    activeDurationMs: 3_600_000,
    totalDurationMs: 3_600_000,
    exercises: [
      {
        exerciseId: 'ex-1',
        exerciseName: 'Desenvolvimento',
        sets: [{ id: 's1', setNumber: 1, type: 'NORMAL', completed: true, weight: 87.5, reps: 8 }],
        totalVolumeKg: 700,
        totalReps: 8,
      },
    ],
    totalVolumeKg: 700,
    totalReps: 8,
    completedSetsCount: 1,
    notes: 'anotação íntima',
    revision: 1,
    ...extra,
  };
}

export function rotina(id: string, weekday: string, extra = {}) {
  return {
    id,
    schemaVersion: 1,
    createdAt: '2026-06-01T10:00:00.000Z',
    updatedAt: '2026-06-01T10:00:00.000Z',
    name: `Rotina ${id}`,
    weekday,
    exercises: [],
    ...extra,
  };
}
