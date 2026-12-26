/**
 * Leva para o servidor o que mudou no aparelho e traz o que mudou nos outros.
 *
 * O IndexedDB do app continua sendo a fonte da tela. O motor compara cada registro com a última
 * versão combinada com o servidor (o espelho); a diferença vira fila. Por isso nenhuma tela precisa
 * avisar o que mudou, e uma queda no meio não perde nada: a próxima comparação acha a diferença.
 */
import { generateId } from '../domain/common/id.js';
import type {
  DatabaseTransaction,
  TitaDatabase,
} from '../repositories/interfaces/database.interface.js';
import type { Api } from './api.js';
import type { Alteracoes, Armazem, Espelho, NaFila } from './armazem.js';
import { LOJAS } from './banco.js';
import {
  CHAVE_FAVORITOS,
  ajusteSincroniza,
  impressao,
  jsonCanonico,
  motivoDaRecusa,
} from './formato.js';
import {
  COLECOES,
  LIMITES,
  type Colecao,
  type Mudanca,
  type RegistroRemoto,
  type RespostaSync,
} from './tipos.js';

type Registro = Record<string, unknown>;

/** Marca no banco do app dizendo de que conta ele é e com qual espelho ele combina. */
export const CHAVE_MARCA = 'sync:aparelho';
export interface Marca {
  readonly conta: string;
  readonly codigo: string;
}

export interface ResultadoDoCiclo {
  /** Registros do aparelho que mudaram por causa do servidor. */
  readonly recebidos: number;
  readonly pendentes: number;
  readonly recusados: number;
}

const chaveDe = (colecao: Colecao, id: string): string => `${colecao}|${id}`;
const idDe = (colecao: Colecao, registro: Registro): string =>
  String(colecao === 'ajustes' ? registro.key : registro.id);

const sincroniza = (colecao: Colecao, registro: Registro): boolean =>
  colecao === 'exercicios'
    ? registro.source === 'custom'
    : colecao === 'ajustes'
      ? ajusteSincroniza(String(registro.key))
      : true;

/** Registros da pessoa em todas as coleções, já como texto canônico. */
export async function lerTudo(
  db: TitaDatabase,
): Promise<Map<string, { colecao: Colecao; id: string; json: string; registro: Registro }>> {
  const tudo = new Map<
    string,
    { colecao: Colecao; id: string; json: string; registro: Registro }
  >();
  await db.transaction(Object.values(LOJAS), 'readonly', async (tx) => {
    for (const colecao of COLECOES) {
      for (const registro of await tx.getStore<Registro>(LOJAS[colecao]).getAll()) {
        if (!sincroniza(colecao, registro)) continue;
        const id = idDe(colecao, registro);
        tudo.set(chaveDe(colecao, id), { colecao, id, json: jsonCanonico(registro), registro });
      }
    }
  });
  return tudo;
}

export class Motor {
  constructor(
    private readonly contaId: string,
    private readonly db: TitaDatabase,
    private readonly armazem: Armazem,
    private readonly api: Pick<Api, 'sincronizar'>,
    private readonly agora: () => number = Date.now,
  ) {}

  /**
   * Se o banco do app não traz a marca que este espelho conhece, ele foi recriado ou substituído.
   * Comparar assim leria tudo como apagado, então recomeça juntando.
   */
  private async conferirMarca(): Promise<void> {
    const marca = await this.db.transaction(['metadata'], 'readonly', (tx) =>
      tx.getStore<{ value: Marca }>('metadata').get(CHAVE_MARCA),
    );
    const codigo = await this.armazem.estado<string>('marca');
    if (codigo && marca?.value.codigo === codigo && marca.value.conta === this.contaId) return;

    await this.armazem.recomecar();
    const nova: Marca = { conta: this.contaId, codigo: generateId('marca') };
    await this.db.transaction(['metadata'], 'readwrite', (tx) =>
      tx.getStore('metadata').put({
        key: CHAVE_MARCA,
        value: nova,
        updatedAt: new Date(this.agora()).toISOString(),
      }),
    );
    await this.armazem.gravar({ estado: { marca: nova.codigo } });
  }

  /** Compara o aparelho com o espelho e deixa a fila igual à diferença. */
  private async montarFila(espelhos: Map<string, Espelho>) {
    const local = await lerTudo(this.db);
    const anterior = new Map((await this.armazem.fila()).map((item) => [item.chave, item]));
    const fila = new Map<string, NaFila>();
    let recusados = 0;

    const incluir = (colecao: Colecao, id: string, marca: string | null, editadoEm: number) => {
      const chave = chaveDe(colecao, id);
      const espelho = espelhos.get(chave);
      if ((espelho?.impressao ?? null) === marca) return;
      if (marca !== null && espelho?.recusada === marca) {
        recusados += 1;
        return;
      }
      const antes = anterior.get(chave);
      fila.set(chave, {
        chave,
        colecao,
        id,
        base: espelho?.seq ?? 0,
        // A hora da exclusão é a primeira vez que ela foi notada, não a do envio.
        editadoEm: antes?.impressao === marca ? antes.editadoEm : editadoEm,
        impressao: marca,
      });
    };

    for (const { colecao, id, json, registro } of local.values()) {
      const conhecido = espelhos.has(chaveDe(colecao, id));
      const data = Date.parse(
        String(registro.updatedAt ?? (conhecido ? '' : (registro.completedAt ?? ''))),
      );
      incluir(colecao, id, impressao(json), Number.isNaN(data) ? this.agora() : Math.max(0, data));
    }
    for (const { chave } of espelhos.values()) {
      if (local.has(chave)) continue;
      const corte = chave.indexOf('|');
      incluir(chave.slice(0, corte) as Colecao, chave.slice(corte + 1), null, this.agora());
    }

    await this.armazem.gravar({
      fila: [...fila.values()],
      foraDaFila: [...anterior.keys()].filter((chave) => !fila.has(chave)),
    });
    return { local, fila, recusados };
  }

  async pendentes(): Promise<number> {
    return (await this.armazem.fila()).length;
  }

  /** `soSeMudou`: não fala com o servidor quando o aparelho não tem nada a enviar. */
  async ciclo({ soSeMudou = false } = {}): Promise<ResultadoDoCiclo> {
    await this.conferirMarca();
    const espelhos = await this.armazem.espelhos();
    let recebidos = 0;
    let novasRecusas = 0;
    let cursor = (await this.armazem.estado<number>('cursor')) ?? 0;
    const trocarComServidor = async (enviados: readonly NaFila[], mudancas: readonly Mudanca[]) => {
      const resposta = await this.api.sincronizar(this.contaId, { cursor, mudancas });
      recebidos += await this.aplicar(espelhos, enviados, resposta);
      novasRecusas += resposta.resultados.filter(({ tipo }) => tipo === 'recusada').length;
      cursor = resposta.cursor;
      await this.armazem.gravar({ estado: { cursor } });
      return resposta.mais;
    };

    let diferenca = await this.montarFila(espelhos);
    // Primeira vez neste aparelho: conhece o que a conta já tem antes de mandar o que há aqui.
    if (!(await this.armazem.estado<boolean>('conhecida'))) {
      while (await trocarComServidor([], []));
      await this.armazem.gravar({ estado: { conhecida: true } });
      diferenca = await this.montarFila(espelhos);
    }
    const { local, fila, recusados } = diferenca;
    if (soSeMudou && fila.size === 0) return { recebidos, pendentes: 0, recusados };
    const aEnviar = [...fila.values()];
    let mais = true;
    while (mais || aEnviar.length) {
      const lote: Mudanca[] = [];
      const enviados: NaFila[] = [];
      let bytes = 0;
      while (aEnviar.length && lote.length < LIMITES.mudancasPorLote) {
        const item = aEnviar[0]!;
        const dados = item.impressao === null ? null : local.get(item.chave)!.json;
        const tamanho = dados?.length ?? 0;
        if (tamanho > LIMITES.bytesPorRegistro) {
          aEnviar.shift();
          novasRecusas += 1;
          const espelho = this.comRecusa(espelhos, item);
          espelhos.set(item.chave, espelho);
          await this.armazem.gravar({ espelho: [espelho], foraDaFila: [item.chave] });
          continue;
        }
        if (lote.length && bytes + tamanho > LIMITES.bytesPorLote) break;
        bytes += tamanho;
        aEnviar.shift();
        enviados.push(item);
        const { colecao, id, base, editadoEm } = item;
        lote.push({ colecao, id, base, editadoEm, dados });
      }

      mais = await trocarComServidor(enviados, lote);
    }
    await this.armazem.gravar({ estado: { ultimaVez: this.agora() } });
    return { recebidos, pendentes: await this.pendentes(), recusados: recusados + novasRecusas };
  }

  private comRecusa(espelhos: Map<string, Espelho>, item: NaFila): Espelho {
    const atual = espelhos.get(item.chave);
    return {
      chave: item.chave,
      seq: atual?.seq ?? 0,
      impressao: atual?.impressao ?? null,
      recusada: item.impressao ?? undefined,
    };
  }

  /**
   * Grava no aparelho o que veio do servidor. Um registro só é trocado se ainda estiver como o
   * motor o viu; se a pessoa mexeu nele nesse meio tempo, a edição dela fica e segue para a fila.
   * Primeiro o banco do app, depois o espelho: cair entre os dois só faz reenviar conteúdo igual.
   */
  private async aplicar(
    espelhos: Map<string, Espelho>,
    enviados: readonly NaFila[],
    { resultados, novidades }: RespostaSync,
  ): Promise<number> {
    const espelho: Espelho[] = [];
    const foraDaFila: string[] = [];
    const trocas: { remoto: RegistroRemoto; esperada: string | null; enviada: boolean }[] = [];

    resultados.forEach((resultado, indice) => {
      const item = enviados[indice];
      if (!item) return;
      if (resultado.tipo === 'aceita') {
        espelho.push({ chave: item.chave, seq: resultado.seq, impressao: item.impressao });
        foraDaFila.push(item.chave);
      } else if (resultado.tipo === 'mantida') {
        trocas.push({ remoto: resultado.registro, esperada: item.impressao, enviada: true });
        foraDaFila.push(item.chave);
      } else if (resultado.tipo === 'recusada') {
        espelho.push(this.comRecusa(espelhos, item));
        foraDaFila.push(item.chave);
      }
    });
    const resolvidas = new Set(foraDaFila);
    for (const remoto of novidades) {
      const chave = chaveDe(remoto.colecao, remoto.id);
      const conhecido = espelhos.get(chave);
      if (resolvidas.has(chave) || (conhecido && conhecido.seq >= remoto.seq)) continue;
      trocas.push({ remoto, esperada: conhecido?.impressao ?? null, enviada: false });
    }

    const validas = trocas.filter(
      ({ remoto: { colecao, id, dados } }) =>
        COLECOES.includes(colecao) && (dados === null || !motivoDaRecusa(colecao, id, dados)),
    );
    let recebidos = 0;
    if (validas.length) {
      const lojas = [...new Set(validas.map(({ remoto }) => LOJAS[remoto.colecao]))];
      recebidos = await this.db.transaction(lojas, 'readwrite', async (tx) => {
        let trocados = 0;
        for (const troca of validas) {
          const { novo, trocou } = await this.trocar(tx, troca);
          if (novo) espelho.push(novo);
          if (trocou) trocados += 1;
        }
        return trocados;
      });
    }
    espelho.forEach((item) => espelhos.set(item.chave, item));
    const alteracoes: Alteracoes = { espelho, foraDaFila };
    await this.armazem.gravar(alteracoes);
    return recebidos;
  }

  private async trocar(
    tx: DatabaseTransaction,
    {
      remoto,
      esperada,
      enviada,
    }: { remoto: RegistroRemoto; esperada: string | null; enviada: boolean },
  ): Promise<{ novo: Espelho | null; trocou: boolean }> {
    const { colecao, id, seq, dados } = remoto;
    const loja = tx.getStore<Registro>(LOJAS[colecao]);
    const local = await loja.get(id);
    const marcaLocal = local ? impressao(jsonCanonico(local)) : null;
    const registro = dados === null ? null : (JSON.parse(dados) as Registro);
    const marcaRemota = registro ? impressao(jsonCanonico(registro)) : null;
    const novo: Espelho = { chave: chaveDe(colecao, id), seq, impressao: marcaRemota };
    if (marcaLocal === marcaRemota) return { novo, trocou: false };
    // Mudou aqui e lá. Quem decide é o servidor, quando a edição daqui chegar com a base antiga.
    if (marcaLocal !== esperada) {
      if (esperada !== null || !registro || !local || id !== CHAVE_FAVORITOS) {
        return { novo: enviada ? novo : null, trocou: false };
      }
      // Primeiro encontro dos dois: os favoritos se somam, e a união vai para o servidor depois.
      const juntos = new Set([...(registro.value as string[]), ...(local.value as string[])]);
      await loja.put({
        ...registro,
        value: [...juntos],
        updatedAt: new Date(this.agora()).toISOString(),
      });
      return { novo, trocou: true };
    }

    if (registro) await loja.put(registro);
    else await loja.delete(id);
    return { novo, trocou: true };
  }
}
