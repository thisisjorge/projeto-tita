/** O pedaço da API do D1 que usamos. Evita depender de @cloudflare/workers-types. */
export interface Comando {
  bind(...valores: (string | number | null)[]): Comando;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

export interface BancoD1 {
  prepare(sql: string): Comando;
  /** Roda tudo numa transação: um erro desfaz o lote inteiro. */
  batch<T>(comandos: Comando[]): Promise<{ results: T[] }[]>;
}

export interface Ambiente {
  readonly DB?: BancoD1;
}

export interface Contexto {
  readonly pedido: Request;
  readonly db: BancoD1;
  readonly agora: number;
}

export interface Sessao {
  readonly id: string;
  readonly tokenHash: string;
  readonly contaId: string;
  readonly usuario: string;
}
