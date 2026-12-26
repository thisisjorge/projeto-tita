import { describe, expect, it } from 'vitest';
import {
  calcularConstancia,
  comDias,
  diasDasRotinas,
  inicioDasRotinas,
  rotinasValendo,
  type PlanoDeDias,
} from '../../src/sync/constancia.js';

const SEG_A_SEX = [0, 1, 2, 3, 4];
const plano = (dias: number[], fuso = 'America/Sao_Paulo'): PlanoDeDias => ({
  fuso,
  manual: true,
  versoes: [{ desde: '0001-01-01', dias }],
});
/** Treino às 19h de Brasília. */
const em = (...datas: string[]) =>
  datas.map((data) => ({ inicio: `${data}T22:00:00Z`, titulo: 'Costas', duracaoMs: 3_600_000 }));
const agora = (data: string) => new Date(`${data}T23:00:00Z`);

describe('constância', () => {
  it('conta semana cumprida mesmo com treino fora do dia planejado', () => {
    // Semana de 1 a 7 de junho de 2026: faltou sexta, treinou sábado.
    const treinos = em('2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-06');
    const { semanas, sequencia, dias } = calcularConstancia(
      treinos,
      plano(SEG_A_SEX),
      agora('2026-06-08'),
    );
    expect(semanas[0]).toEqual({
      inicio: '2026-06-01',
      feitos: 5,
      planejados: 5,
      cumprida: true,
      emAndamento: false,
    });
    expect(sequencia).toBe(1);
    expect(dias[0]).toEqual({
      data: '2026-06-06',
      rotina: 'Costas',
      minutos: 60,
      planejado: false,
    });
    expect(dias[1]?.planejado).toBe(true);
  });

  it('não quebra com descanso nem com a semana em andamento', () => {
    const treinos = em('2026-05-25', '2026-05-27', '2026-06-01', '2026-06-03');
    const terca = calcularConstancia(treinos, plano([0, 2]), agora('2026-06-09'));
    expect(terca.semana).toMatchObject({ feitos: 0, planejados: 2, emAndamento: true });
    expect(terca.sequencia).toBe(2);
    const seguinte = calcularConstancia(treinos, plano([0, 2]), agora('2026-06-15'));
    expect(seguinte.sequencia).toBe(0);
    expect(seguinte.melhorSequencia).toBe(2);
  });

  it('conta dias, não treinos, e atravessa semana sem plano', () => {
    const dobrado = calcularConstancia(
      em('2026-06-01', '2026-06-01'),
      plano([0, 2]),
      agora('2026-06-08'),
    );
    expect(dobrado.semanas[0]).toMatchObject({ feitos: 1, cumprida: false });

    const comFerias: PlanoDeDias = {
      ...plano([0]),
      versoes: [
        { desde: '0001-01-01', dias: [0] },
        { desde: '2026-06-08', dias: [] },
        { desde: '2026-06-15', dias: [0] },
      ],
    };
    expect(
      calcularConstancia(em('2026-06-01', '2026-06-15'), comFerias, agora('2026-06-16')).sequencia,
    ).toBe(2);
  });

  it('cobra da primeira semana só os dias que restavam', () => {
    const { semanas } = calcularConstancia(
      em('2026-06-04', '2026-06-05'),
      plano(SEG_A_SEX),
      agora('2026-06-08'),
    );
    expect(semanas[0]).toMatchObject({ feitos: 2, planejados: 2, cumprida: true });
  });

  it('usa o fuso da pessoa', () => {
    // 01h UTC de segunda ainda é domingo em Brasília e já é segunda em Tóquio.
    const treinos = [{ inicio: '2026-06-08T01:00:00Z', titulo: 'Perna', duracaoMs: 0 }];
    const dia = (fuso: string) =>
      calcularConstancia(treinos, plano([0], fuso), agora('2026-06-10')).dias[0]?.data;
    expect(dia('America/Sao_Paulo')).toBe('2026-06-07');
    expect(dia('Asia/Tokyo')).toBe('2026-06-08');
  });

  it('atravessa a virada do ano sem partir a semana', () => {
    // 28 de dezembro de 2026 é segunda e 1º de janeiro de 2027 é sexta.
    const { semanas, sequencia } = calcularConstancia(
      em('2026-12-21', '2026-12-25', '2026-12-28', '2027-01-01', '2027-01-04', '2027-01-08'),
      plano([0, 4]),
      agora('2027-01-09'),
    );
    expect(semanas.map(({ inicio }) => inicio)).toEqual(['2026-12-21', '2026-12-28', '2027-01-04']);
    expect(sequencia).toBe(3);
  });

  it('ignora treino no futuro e data estragada, e funciona sem nenhum treino', () => {
    const vazio = calcularConstancia(
      [...em('2026-07-30'), { inicio: 'ontem', titulo: 'x', duracaoMs: 1 }],
      plano(SEG_A_SEX),
      agora('2026-06-10'),
    );
    expect(vazio).toMatchObject({ sequencia: 0, melhorSequencia: 0, dias: [] });
    expect(vazio.semanas).toHaveLength(1);
  });

  it('mudar os dias vale desta semana em diante', () => {
    const opcoes = { hoje: '2026-06-10', fuso: 'America/Sao_Paulo', manual: false };
    const antes = comDias(null, [0, 2], opcoes);
    expect(comDias(antes, [2, 0], opcoes)).toBe(antes);
    const depois = comDias(antes, SEG_A_SEX, opcoes);
    expect(depois.versoes).toEqual([
      { desde: '0001-01-01', dias: [0, 2] },
      { desde: '2026-06-08', dias: SEG_A_SEX },
    ]);
    const { semanas } = calcularConstancia(
      em('2026-06-01', '2026-06-03'),
      depois,
      agora('2026-06-10'),
    );
    expect(semanas.map(({ planejados }) => planejados)).toEqual([2, 5]);
  });

  it('tira os dias das rotinas, sem opcional nem arquivada', () => {
    expect(
      diasDasRotinas([
        { weekday: 'SEXTA' },
        { weekday: 'SEGUNDA' },
        { weekday: 'SEGUNDA' },
        { weekday: 'SÁBADO', optional: true },
        { weekday: 'QUARTA', deletedAt: '2026-01-01' },
        {},
      ]),
    ).toEqual([0, 4]);
  });

  it('só cobra os dias do programa em uso, a partir da semana em que ele entrou', () => {
    const rotina = (weekday: string, programId?: string) => ({
      weekday,
      programId,
      createdAt: '2026-06-10T12:00:00Z',
    });
    const rotinas = [rotina('SEGUNDA', 'a'), rotina('QUARTA', 'b'), rotina('SEXTA')];
    expect(rotinasValendo(rotinas, [{ id: 'b', active: true }])).toEqual([rotinas[1]]);
    expect(rotinasValendo(rotinas, [{ id: 'b', active: false }])).toEqual(rotinas);
    expect(rotinasValendo(rotinas, [{ id: 'vazio', active: true }])).toEqual(rotinas);
    expect(inicioDasRotinas(rotinas, 'America/Sao_Paulo')).toBe('2026-06-08');
  });
});
