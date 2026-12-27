import type { ResumoDoTreino } from '../../../src/sync/tipos.js';
import { Falha } from './http.js';
import { gastarTentativa } from './limites.js';
import type { Contexto, Sessao } from './tipos.js';

/** Roda na própria Cloudflare, sem chave, dentro da cota gratuita do dia. */
const MODELO = '@cf/google/gemma-4-26b-a4b-it';
const POR_DIA = 40;
const LETRAS = 300;

const TOM = `Você é o parceiro de treino mais zoeiro da academia. Tire sarro do treino que o seu amigo acabou de fazer. A piada da casa é que ele vai ficar FRANGO.

Como escrever:
- Português do Brasil falado, de conversa no zap. Duas frases curtas, até 200 letras ao todo.
- Escolha UM dado do treino e exagere em cima dele. O dado tem que estar na lista. Não invente número, exercício nem dia.
- A segunda frase termina na piada, com uma comparação boba e fácil de imaginar. Varie: nem toda piada precisa de padaria, avó ou sacola de mercado.
- Zoe só o treino e a preguiça. Nunca fale de corpo, gordura, dieta, doença, dor, família, religião, cor ou sexualidade.
- Sem palavrão, emoji, hashtag, aspas ou travessão. Sem elogio e sem conselho no fim.

Exemplos do tom, para não repetir:
Dado: Rosca direta, 8 kg x 12 -> Rosca direta com 8 kg, Leo? O cabo do meu carregador faz mais força que isso, e ele tá com mau contato.
Dado: treinou 1 de 5 dias -> Um dia de cinco, Leo. Até o frango do almoço passou mais tempo na academia que tu, e ele foi na marmita.
Dado: tempo 95 min, 9 séries -> Uma hora e meia pra fazer 9 séries. Tu foi treinar ou foi alugar o banco pra ver reels?

Responda só com a zoeira.`;

const texto = (valor: unknown, maximo: number): string =>
  typeof valor === 'string' ? valor.replace(/\s+/g, ' ').trim().slice(0, maximo) : '';
const numero = (valor: unknown): number =>
  typeof valor === 'number' && Number.isFinite(valor) && valor > 0 ? Math.round(valor) : 0;

/** O treino em poucas linhas. Só o que está aqui chega na IA. */
export function descrever(nome: string, corpo: Partial<Record<keyof ResumoDoTreino, unknown>>) {
  const exercicios = (Array.isArray(corpo.exercicios) ? corpo.exercicios : [])
    .slice(0, 12)
    .map((item: Record<string, unknown> | null) => {
      const partes = [texto(item?.nome, 80), texto(item?.series, 20), texto(item?.melhor, 40)];
      return partes[0] ? `${partes[0]}: ${partes[1]}, melhor série ${partes[2]}` : '';
    })
    .filter(Boolean);
  if (!exercicios.length) throw new Falha(400, 'formato', 'Este treino não tem séries feitas.');
  const semana = corpo.semana as { feitos?: unknown; planejados?: unknown } | null | undefined;
  const planejados = numero(semana?.planejados);
  const anterior = texto(corpo.anterior, LETRAS);
  return [
    `Nome: ${nome.split(' ')[0]}`,
    `Treino: ${texto(corpo.titulo, 80) || 'Treino'}`,
    numero(corpo.minutos) && `Tempo: ${numero(corpo.minutos)} min`,
    `Séries: ${numero(corpo.series)}`,
    numero(corpo.cargaKg) && `Carga somada: ${numero(corpo.cargaKg).toLocaleString('pt-BR')} kg`,
    ...exercicios,
    planejados &&
      `Treinou ${numero(semana?.feitos)} de ${planejados} dias planejados nesta semana, até agora`,
    anterior && `Você já fez esta piada, então use outro dado e outra comparação: ${anterior}`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** Tira o que o modelo às vezes põe em volta e corta no fim de uma frase. */
export function limpar(resposta: string): string {
  const limpo = resposta
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/[*_#"“”]/g, '')
    .replace(/\p{Extended_Pictographic}\uFE0F?/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (limpo.length <= LETRAS) return limpo;
  const corte = limpo.slice(0, LETRAS);
  const fim = Math.max(...['.', '!', '?'].map((sinal) => corte.lastIndexOf(sinal)));
  return fim > 0 ? corte.slice(0, fim + 1) : corte;
}

export async function zoar(
  contexto: Contexto,
  sessao: Sessao,
  corpo: Record<string, unknown>,
): Promise<string> {
  const conta = await contexto.db
    .prepare('SELECT nome, zoeira FROM contas WHERE id = ?1')
    .bind(sessao.contaId)
    .first<{ nome: string; zoeira: number }>();
  if (conta?.zoeira !== 1) throw new Falha(403, 'sem-permissao', 'Sua conta não tem a zoeira.');
  const pedido = descrever(conta.nome, corpo);
  const semIa = new Falha(503, 'sem-ia', 'A IA está descansando entre as séries. Tente de novo.');
  if (!contexto.ia) throw semIa;
  await gastarTentativa(contexto, [
    { chave: `zoeira|${sessao.contaId}`, maximo: POR_DIA, minutos: 24 * 60 },
  ]);
  const saida = (await contexto.ia
    .run(MODELO, {
      messages: [
        { role: 'system', content: TOM },
        { role: 'user', content: pedido },
      ],
      max_tokens: 200,
      temperature: 0.9,
      chat_template_kwargs: { enable_thinking: false },
    })
    .catch((erro: unknown) => {
      console.error('[zoeira]', erro instanceof Error ? erro.message : 'erro desconhecido');
      throw semIa;
    })) as {
    response?: string;
    choices?: { message?: { content?: string | null } }[];
  } | null;
  const zoeira = limpar(saida?.response ?? saida?.choices?.[0]?.message?.content ?? '');
  if (!zoeira) throw semIa;
  return zoeira;
}
