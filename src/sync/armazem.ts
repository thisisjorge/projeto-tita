/**
 * Memória da sincronização, num banco próprio por conta. Fica fora do banco do app para que um
 * backup restaurado não traga de volta um cursor antigo.
 */
import type { Colecao } from './tipos.js';

/** Como o registro estava na última vez em que aparelho e servidor concordaram. */
export interface Espelho {
  readonly chave: string;
  readonly seq: number;
  readonly impressao: string | null;
  /** Conteúdo que o servidor recusou. Não é reenviado até mudar. */
  readonly recusada?: string;
}

/** Mudança esperando envio. Sobrevive a fechar o app. O conteúdo é lido do banco na hora. */
export interface NaFila {
  readonly chave: string;
  readonly colecao: Colecao;
  readonly id: string;
  readonly base: number;
  readonly editadoEm: number;
  readonly impressao: string | null;
}

type Loja = 'espelho' | 'fila' | 'estado';

export interface Alteracoes {
  readonly espelho?: readonly Espelho[];
  readonly fila?: readonly NaFila[];
  readonly foraDaFila?: readonly string[];
  readonly estado?: Readonly<Record<string, unknown>>;
}

const nomeDo = (contaId: string): string => `tita-sync-${contaId}`;

const esperar = <T>(pedido: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });

export class Armazem {
  private constructor(private readonly db: IDBDatabase) {}

  static async abrir(contaId: string, fabrica: IDBFactory = indexedDB): Promise<Armazem> {
    const pedido = fabrica.open(nomeDo(contaId), 1);
    pedido.onupgradeneeded = () => {
      for (const loja of ['espelho', 'fila', 'estado'] satisfies Loja[]) {
        pedido.result.createObjectStore(loja, { keyPath: 'chave' });
      }
    };
    const db = await esperar(pedido);
    db.onversionchange = () => db.close();
    return new Armazem(db);
  }

  static async apagar(contaId: string, fabrica: IDBFactory = indexedDB): Promise<void> {
    await esperar(fabrica.deleteDatabase(nomeDo(contaId)));
  }

  fechar(): void {
    this.db.close();
  }

  private todos<T>(loja: Loja): Promise<T[]> {
    return esperar(this.db.transaction(loja).objectStore(loja).getAll() as IDBRequest<T[]>);
  }

  async espelhos(): Promise<Map<string, Espelho>> {
    return new Map((await this.todos<Espelho>('espelho')).map((item) => [item.chave, item]));
  }

  fila(): Promise<NaFila[]> {
    return this.todos<NaFila>('fila');
  }

  async estado<T>(chave: string): Promise<T | null> {
    const loja = this.db.transaction('estado').objectStore('estado');
    const linha = (await esperar(loja.get(chave))) as { valor: T } | undefined;
    return linha?.valor ?? null;
  }

  private gravarEm(lojas: Loja[], acao: (loja: (nome: Loja) => IDBObjectStore) => void) {
    return new Promise<void>((resolve, reject) => {
      const tx = this.db.transaction(lojas, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
      acao((nome) => tx.objectStore(nome));
    });
  }

  /** Tudo numa transação: o cursor só anda junto com o que ele representa. */
  gravar({ espelho = [], fila = [], foraDaFila = [], estado = {} }: Alteracoes): Promise<void> {
    return this.gravarEm(['espelho', 'fila', 'estado'], (loja) => {
      espelho.forEach((item) => loja('espelho').put(item));
      fila.forEach((item) => loja('fila').put(item));
      foraDaFila.forEach((chave) => loja('fila').delete(chave));
      Object.entries(estado).forEach(([chave, valor]) => loja('estado').put({ chave, valor }));
    });
  }

  /** Esquece o que sabia do servidor. A próxima sincronização junta tudo do zero. */
  recomecar(): Promise<void> {
    return this.gravarEm(['espelho', 'fila', 'estado'], (loja) => {
      loja('espelho').clear();
      loja('fila').clear();
      loja('estado').clear();
    });
  }
}
