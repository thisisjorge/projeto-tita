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

/** O pedaço do Workers AI que usamos. */
export interface Ia {
  run(modelo: string, entrada: unknown): Promise<unknown>;
}

export interface Ambiente {
  readonly DB?: BancoD1;
  readonly AI?: Ia;
}

export interface Contexto {
  readonly pedido: Request;
  readonly db: BancoD1;
  readonly ia?: Ia;
  readonly agora: number;
}

export interface Sessao {
  readonly id: string;
  readonly tokenHash: string;
  readonly contaId: string;
  readonly usuario: string;
}
