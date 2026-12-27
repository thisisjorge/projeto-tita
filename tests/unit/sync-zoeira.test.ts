import { beforeEach, describe, expect, it } from 'vitest';
import { limpar } from '../../functions/api/_lib/zoeira.js';
import type { ResumoDoTreino } from '../../src/sync/tipos.js';
import { chave, criarServidor, type Servidor } from '../helpers/sync-servidor.js';

const TREINO: ResumoDoTreino = {
  titulo: 'Peito e tríceps',
  minutos: 41,
  series: 13,
  cargaKg: 3120,
  exercicios: [{ nome: 'Supino reto', series: '4 séries', melhor: '40 kg × 8' }],
  semana: { feitos: 1, planejados: 5 },
};

let servidor: Servidor;
let pedidos: string[];
beforeEach(() => {
  servidor = criarServidor();
  pedidos = [];
  servidor.ia = {
    run: async (_modelo, entrada) => {
      pedidos.push((entrada as { messages: { content: string }[] }).messages[1]!.content);
      return { choices: [{ message: { content: ' "Vai ficar frango — de padaria." 🐔 ' } }] };
    },
  };
});

async function conta(nome: string, ligada: boolean) {
  const navegador = servidor.navegador();
  const usuario = nome.split(' ')[0]!.toLowerCase();
  const { corpo } = await navegador.pedir('convite/aceitar', {
    codigo: servidor.convidar(nome, { conta: usuario }),
    usuario,
    chave: chave(usuario),
  });
  if (ligada)
    servidor.sqlite.prepare('UPDATE contas SET zoeira = 1 WHERE id = ?').run(corpo.conta.id);
  return navegador;
}

describe('zoeira da IA', () => {
  it('só responde a quem tem isso ligado', async () => {
    const ana = await conta('Ana', false);
    expect((await ana.pedir('conta')).corpo.conta.zoeira).toBe(false);
    expect((await ana.pedir('zoeira', TREINO)).status).toBe(403);
    expect((await servidor.navegador().pedir('zoeira', TREINO)).status).toBe(401);
    expect(pedidos).toEqual([]);
  });

  it('manda só o resumo do treino e o primeiro nome', async () => {
    const bia = await conta('Bia Souza', true);
    expect((await bia.pedir('conta')).corpo.conta.zoeira).toBe(true);
    const { status, corpo } = await bia.pedir('zoeira', { ...TREINO, notas: 'Ombro doendo' });
    expect([status, corpo.zoeira]).toEqual([200, 'Vai ficar frango, de padaria.']);
    expect(pedidos[0]).toContain('Nome: Bia\n');
    expect(pedidos[0]).toContain('Supino reto: 4 séries, melhor série 40 kg × 8');
    expect(pedidos[0]).toContain('Treinou 1 de 5 dias');
    expect(pedidos[0]).not.toMatch(/Souza|doendo/);
  });

  it('avisa quando a IA falha ou não está ligada', async () => {
    const bia = await conta('Bia', true);
    servidor.ia = { run: () => Promise.reject(new Error('cota')) };
    expect((await bia.pedir('zoeira', TREINO)).corpo.erro).toBe('sem-ia');
    servidor.ia = undefined;
    expect((await bia.pedir('zoeira', TREINO)).status).toBe(503);
    expect((await bia.pedir('zoeira', { ...TREINO, exercicios: [] })).status).toBe(400);
  });

  it('para depois de quarenta no dia', async () => {
    const bia = await conta('Bia', true);
    for (let i = 0; i < 40; i++) expect((await bia.pedir('zoeira', TREINO)).status).toBe(200);
    expect((await bia.pedir('zoeira', TREINO)).status).toBe(429);
  });

  it('corta texto comprido no fim de uma frase', () => {
    const curto = limpar(`Primeira frase. ${'palavra '.repeat(60)}`);
    expect(curto).toBe('Primeira frase.');
  });
});
