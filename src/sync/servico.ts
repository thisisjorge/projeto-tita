import { generateId } from '../domain/common/id.js';
import { IndexedDBTitaDatabase } from '../repositories/indexeddb/tita-database.js';
import type { MetadataRecord } from '../repositories/interfaces/database.interface.js';
import { CHAVE_REGISTRO, bancoAtivo, lerRegistro, salvarRegistro } from './aparelho.js';
import { ErroDaConta, criarApi, type Api } from './api.js';
import { Armazem } from './armazem.js';
import { LOJAS, aoGravar } from './banco.js';
import {
  CHAVE_PLANO,
  calcularConstancia,
  calendarioLocal,
  comDias,
  diasDasRotinas,
  lerPlano,
  planoDaPessoa,
  type Constancia,
  type DiaDaSemana,
  type RotinaComDia,
} from './constancia.js';
import {
  derivarChave,
  normalizarUsuario,
  problemaNaSenha,
  problemaNoUsuario,
} from './credencial.js';
import { CHAVE_MARCA, Motor, lerTudo, type Marca } from './motor.js';
import type { Aparelho, Colecao, Conta, Convite, PessoaDoGrupo } from './tipos.js';

export interface EstadoDaConta {
  /** 'sessao-caiu': os dados continuam no aparelho, mas é preciso digitar a senha de novo. */
  readonly situacao: 'sem-conta' | 'conectada' | 'sessao-caiu';
  readonly conta: Conta | null;
  readonly sincronizacao: 'parada' | 'sincronizando' | 'em-dia' | 'sem-rede' | 'erro';
  /** Registros esperando envio. */
  readonly pendentes: number;
  /** Registros que o servidor não aceita. Continuam no aparelho. */
  readonly recusados: number;
  readonly ultimaVez: number | null;
  /** Aumenta quando chega novidade de outro aparelho. Use para recarregar a tela. */
  readonly versaoDados: number;
}

/** O que fazer com o que foi registrado neste aparelho sem conta. */
export type DadosDoAparelho = 'juntar' | 'deixar';

export interface Dependencias {
  readonly api?: Api;
  readonly fabrica?: IDBFactory;
  readonly agora?: () => number;
  /** O banco em uso mudou, e as telas abertas ainda mostram o anterior. */
  readonly aoTrocarBanco?: () => void;
}

const MINUTO = 60_000;

export class ServicoDeContas {
  private readonly api: Api;
  private readonly agora: () => number;
  private readonly fabrica: IDBFactory;
  private readonly aoTrocarBanco: () => void;
  private readonly ouvintes = new Set<(estado: EstadoDaConta) => void>();
  private readonly bancoAberto = bancoAtivo();
  private estadoAtual: EstadoDaConta;
  private emCurso: Promise<void> | null = null;
  private repetir = false;
  private espera: ReturnType<typeof setTimeout> | undefined;
  private falhas = 0;
  private contaConferida = false;

  constructor(dependencias: Dependencias = {}) {
    this.api = dependencias.api ?? criarApi();
    this.agora = dependencias.agora ?? Date.now;
    this.fabrica = dependencias.fabrica ?? globalThis.indexedDB;
    this.aoTrocarBanco = dependencias.aoTrocarBanco ?? (() => window.location.assign('/app'));
    this.estadoAtual = {
      ...this.doRegistro(),
      sincronizacao: 'parada',
      pendentes: 0,
      recusados: 0,
      ultimaVez: null,
      versaoDados: 0,
    };
  }

  // Estado

  estado = (): EstadoDaConta => this.estadoAtual;

  assinar = (ouvinte: (estado: EstadoDaConta) => void): (() => void) => {
    this.ouvintes.add(ouvinte);
    return () => void this.ouvintes.delete(ouvinte);
  };

  private doRegistro(): Pick<EstadoDaConta, 'situacao' | 'conta'> {
    const { conta, sessaoCaiu } = lerRegistro();
    return { conta, situacao: !conta ? 'sem-conta' : sessaoCaiu ? 'sessao-caiu' : 'conectada' };
  }

  private mudar(mudanca: Partial<EstadoDaConta>): void {
    this.estadoAtual = { ...this.estadoAtual, ...this.doRegistro(), ...mudanca };
    this.ouvintes.forEach((ouvinte) => ouvinte(this.estadoAtual));
  }

  private contaAtual(): Conta {
    const { conta } = lerRegistro();
    if (!conta) throw new ErroDaConta('sem-conta', 'Entre na sua conta primeiro.');
    return conta;
  }

  // Ligar e desligar

  /** Liga a sincronização automática. Chame uma vez, ao abrir o app. */
  iniciar(): () => void {
    const aoVoltarRede = () => this.agendar(0);
    const aoMudarVisibilidade = () => {
      if (document.visibilityState === 'hidden') void this.sincronizar({ soSeMudou: true });
      else if (this.agora() - (this.estadoAtual.ultimaVez ?? 0) > MINUTO / 2) this.agendar(0);
    };
    const aoMudarRegistro = ({ key }: StorageEvent) => {
      if (key !== CHAVE_REGISTRO) return;
      if (bancoAtivo() !== this.bancoAberto) this.aoTrocarBanco();
      else this.mudar({});
    };
    const parar = aoGravar(() => this.agendar(3_000, true));
    const relogio = setInterval(() => {
      if (document.visibilityState === 'visible') this.agendar(0);
    }, 5 * MINUTO);
    window.addEventListener('online', aoVoltarRede);
    window.addEventListener('storage', aoMudarRegistro);
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    this.agendar(0);
    return () => {
      parar();
      clearInterval(relogio);
      clearTimeout(this.espera);
      window.removeEventListener('online', aoVoltarRede);
      window.removeEventListener('storage', aoMudarRegistro);
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
    };
  }

  private agendar(atraso: number, soSeMudou = false): void {
    clearTimeout(this.espera);
    this.espera = setTimeout(() => void this.sincronizar({ soSeMudou }), atraso);
  }

  // Sincronização

  /** Nunca rejeita: o resultado aparece no estado. Pedidos simultâneos viram um só. */
  sincronizar = async (opcoes: { soSeMudou?: boolean } = {}): Promise<EstadoDaConta> => {
    if (this.emCurso) {
      this.repetir = true;
      await this.emCurso;
      return this.estadoAtual;
    }
    this.emCurso = this.rodar(opcoes);
    try {
      await this.emCurso;
      while (this.repetir) {
        this.repetir = false;
        this.emCurso = this.rodar({ soSeMudou: true });
        await this.emCurso;
      }
    } finally {
      this.emCurso = null;
    }
    return this.estadoAtual;
  };

  private async rodar(opcoes: { soSeMudou?: boolean }): Promise<void> {
    await this.avisarSaidaPendente();
    const { conta, sessaoCaiu } = lerRegistro();
    if (!conta || sessaoCaiu) return;
    // Uma aba por vez. A outra vê o resultado no mesmo IndexedDB.
    const travas = globalThis.navigator?.locks as LockManager | undefined;
    if (travas) {
      await travas.request(`tita-sync-${conta.id}`, () => this.rodarCiclo(conta, opcoes));
    } else {
      await this.rodarCiclo(conta, opcoes);
    }
  }

  private async rodarCiclo(conta: Conta, opcoes: { soSeMudou?: boolean }): Promise<void> {
    let armazem: Armazem | null = null;
    const db = this.abrir(bancoAtivo({ ...lerRegistro(), conta }));
    this.mudar({ sincronizacao: 'sincronizando' });
    try {
      armazem = await Armazem.abrir(conta.id, this.fabrica);
      const motor = new Motor(conta.id, db, armazem, this.api, this.agora);
      let resultado = await motor.ciclo(opcoes);
      let { recebidos } = resultado;
      if (await this.registrarPlano(db)) {
        resultado = await motor.ciclo({ soSeMudou: true });
        recebidos += resultado.recebidos;
      }
      if (!this.contaConferida) {
        // Uma vez por abertura: nome, grupo e compartilhamento podem ter mudado em outro aparelho.
        const recente = await this.api.conta(conta.id);
        if (lerRegistro().conta?.id === conta.id) salvarRegistro({ conta: recente });
        this.contaConferida = true;
      }
      this.falhas = 0;
      this.mudar({
        sincronizacao: 'em-dia',
        pendentes: resultado.pendentes,
        recusados: resultado.recusados,
        ultimaVez: await armazem.estado<number>('ultimaVez'),
        versaoDados: this.estadoAtual.versaoDados + (recebidos > 0 ? 1 : 0),
      });
      if (resultado.pendentes) this.agendar(5_000);
    } catch (erro) {
      const pendentes = (await armazem?.fila().catch(() => null))?.length;
      this.tratarFalha(erro, conta, pendentes ?? this.estadoAtual.pendentes);
    } finally {
      armazem?.fechar();
      db.close();
    }
  }

  private tratarFalha(erro: unknown, conta: Conta, pendentes: number): void {
    const codigo = erro instanceof ErroDaConta ? erro.codigo : 'interno';
    if (codigo === 'sem-sessao' || codigo === 'outra-conta') {
      this.marcarSessaoCaida(conta);
      this.mudar({ sincronizacao: 'parada', pendentes });
      return;
    }
    if (!(erro instanceof ErroDaConta)) console.warn('[sync]', erro);
    this.mudar({ sincronizacao: codigo === 'sem-rede' ? 'sem-rede' : 'erro', pendentes });
    this.falhas += 1;
    this.agendar(Math.min(5 * MINUTO, 5_000 * 2 ** Math.min(this.falhas, 6)));
  }

  private marcarSessaoCaida(conta: Conta): void {
    if (lerRegistro().conta?.id === conta.id) salvarRegistro({ sessaoCaiu: true });
  }

  /** Chamada comum ao servidor: sessão caída muda o estado e o erro segue para a tela. */
  private async comSessao<T>(acao: (conta: Conta) => Promise<T>): Promise<T> {
    const conta = this.contaAtual();
    try {
      return await acao(conta);
    } catch (erro) {
      if (erro instanceof ErroDaConta && ['sem-sessao', 'outra-conta'].includes(erro.codigo)) {
        this.marcarSessaoCaida(conta);
        this.mudar({});
      }
      throw erro;
    }
  }

  private abrir(nome: string): IndexedDBTitaDatabase {
    return new IndexedDBTitaDatabase({ dbName: nome, idbFactory: this.fabrica });
  }

  private async comBanco<T>(
    nome: string,
    acao: (db: IndexedDBTitaDatabase) => Promise<T>,
  ): Promise<T> {
    const db = this.abrir(nome);
    try {
      return await acao(db);
    } finally {
      db.close();
    }
  }

  // Entrar e sair

  /** Quantos registros existem no uso sem conta, para perguntar se é para juntar. */
  dadosSemConta = (): Promise<Record<Colecao, number>> =>
    this.comBanco(lerRegistro().semConta, async (db) => {
      const total = { treinos: 0, rotinas: 0, programas: 0, exercicios: 0, medidas: 0, ajustes: 0 };
      for (const { colecao } of (await lerTudo(db)).values()) total[colecao] += 1;
      return total;
    });

  verConvite = (codigo: string): Promise<Convite> => this.api.verConvite(codigo);

  aceitarConvite = async (dados: {
    codigo: string;
    /** Ignorado na recuperação, que mantém o usuário que a pessoa já tinha. */
    usuario: string;
    senha: string;
    /** Mostrar a constância para o grupo. */
    compartilhar?: boolean;
    dadosDoAparelho?: DadosDoAparelho;
  }): Promise<Conta> => {
    const convite = await this.api.verConvite(dados.codigo);
    const usuario = normalizarUsuario(convite.usuario ?? dados.usuario);
    const problema = problemaNoUsuario(usuario) ?? problemaNaSenha(dados.senha, usuario);
    if (problema) throw new ErroDaConta('formato', problema);
    const conta = await this.api.aceitarConvite({
      codigo: dados.codigo,
      usuario,
      chave: await derivarChave(usuario, dados.senha),
      ...(dados.compartilhar === undefined ? {} : { compartilhar: dados.compartilhar }),
      aparelho: nomeDoAparelho(),
    });
    await this.assumir(conta, dados.dadosDoAparelho);
    return conta;
  };

  entrar = async (dados: {
    usuario: string;
    senha: string;
    dadosDoAparelho?: DadosDoAparelho;
  }): Promise<Conta> => {
    const usuario = normalizarUsuario(dados.usuario);
    const conta = await this.api.entrar({
      usuario,
      chave: await derivarChave(usuario, dados.senha),
      aparelho: nomeDoAparelho(),
    });
    await this.assumir(conta, dados.dadosDoAparelho);
    return conta;
  };

  /**
   * Coloca o aparelho na conta. Na primeira vez, o que foi registrado sem conta passa a ser dela.
   * Se ela já tem banco aqui, volta para ele, e o uso sem conta fica separado.
   */
  private async assumir(conta: Conta, escolha?: DadosDoAparelho): Promise<void> {
    const { bancos, semConta } = lerRegistro();
    const existente = bancos[conta.id];
    const novoNome = () => `tita-db-${generateId()}`;
    let banco = existente;
    let restante = semConta;
    if (existente) {
      if (escolha === 'juntar') await this.juntarSemConta(semConta, existente);
    } else {
      const marca = await this.comBanco(semConta, (db) =>
        db.transaction(['metadata'], 'readonly', (tx) =>
          tx.getStore<{ value: Marca }>('metadata').get(CHAVE_MARCA),
        ),
      );
      const dono = marca?.value.conta;
      const deOutraPessoa = dono !== undefined && dono !== conta.id;
      const usarEste = !deOutraPessoa && escolha !== 'deixar';
      banco = usarEste ? semConta : novoNome();
      if (usarEste || deOutraPessoa) restante = novoNome();
    }
    salvarRegistro({
      conta,
      sessaoCaiu: false,
      sairPendente: false,
      bancos: { ...bancos, [conta.id]: banco! },
      semConta: restante,
    });
    this.mudar({ pendentes: 0, recusados: 0, ultimaVez: null });
    this.falhas = 0;
    if (banco !== this.bancoAberto) this.aoTrocarBanco();
    else this.agendar(0);
  }

  /** Copia o que a conta ainda não tem e esvazia o uso sem conta. Repetir não duplica. */
  private async juntarSemConta(origem: string, destino: string): Promise<void> {
    await this.comBanco(origem, async (de) => {
      const registros = [...(await lerTudo(de)).values()];
      const lojas = Object.values(LOJAS);
      await this.comBanco(destino, (para) =>
        para.transaction(lojas, 'readwrite', async (tx) => {
          for (const { colecao, id, registro } of registros) {
            const loja = tx.getStore(LOJAS[colecao]);
            if (!(await loja.get(id))) await loja.put(registro);
          }
        }),
      );
      await de.transaction(lojas, 'readwrite', async (tx) => {
        for (const { colecao, id } of registros) await tx.getStore(LOJAS[colecao]).delete(id);
      });
    });
  }

  /**
   * Sai deste aparelho, ou de todos. Os dados ficam guardados aqui para quando a pessoa voltar, a
   * não ser com `apagarDoAparelho`, que só apaga depois de enviar tudo.
   */
  sair = async ({ todos = false, apagarDoAparelho = false } = {}): Promise<void> => {
    const conta = this.contaAtual();
    const depois = await this.sincronizar();
    if (apagarDoAparelho && (depois.sincronizacao !== 'em-dia' || depois.pendentes)) {
      throw new ErroDaConta(
        'pendente',
        'Ainda há dados que não foram para a sua conta. Conecte à internet antes de apagar daqui.',
      );
    }
    let sairPendente = false;
    try {
      await this.api.sair({ todos });
    } catch (erro) {
      const codigo = erro instanceof ErroDaConta ? erro.codigo : 'interno';
      if (todos && codigo !== 'sem-sessao') throw erro;
      sairPendente = codigo !== 'sem-sessao';
    }
    const registro = lerRegistro();
    const banco = registro.bancos[conta.id];
    const bancos = { ...registro.bancos };
    if (apagarDoAparelho) delete bancos[conta.id];
    salvarRegistro({ conta: null, sessaoCaiu: false, sairPendente, bancos });
    if (apagarDoAparelho && banco) {
      await Armazem.apagar(conta.id, this.fabrica);
      await new Promise<void>((resolve) => {
        const pedido = this.fabrica.deleteDatabase(banco);
        pedido.onsuccess = pedido.onerror = () => resolve();
      });
    }
    this.mudar({ sincronizacao: 'parada', pendentes: 0, recusados: 0, ultimaVez: null });
    this.aoTrocarBanco();
  };

  private async avisarSaidaPendente(): Promise<void> {
    if (!lerRegistro().sairPendente) return;
    try {
      await this.api.sair({});
    } catch (erro) {
      if (!(erro instanceof ErroDaConta) || erro.codigo !== 'sem-sessao') return;
    }
    salvarRegistro({ sairPendente: false });
  }

  aparelhos = (): Promise<Aparelho[]> => this.comSessao(({ id }) => this.api.aparelhos(id));

  desconectarAparelho = async (aparelho: string): Promise<void> => {
    const { saiuDaqui } = await this.comSessao(() => this.api.sair({ aparelho }));
    if (saiuDaqui) await this.sair();
  };

  trocarSenha = (atual: string, nova: string): Promise<void> =>
    this.comSessao(async ({ id, usuario }) => {
      const problema = problemaNaSenha(nova, usuario);
      if (problema) throw new ErroDaConta('formato', problema);
      await this.api.trocarSenha(id, {
        atual: await derivarChave(usuario, atual),
        nova: await derivarChave(usuario, nova),
      });
    });

  // Constância

  /** Funciona sem conta e sem internet: sai do que está no aparelho. */
  minhaConstancia = (semanas = 12): Promise<Constancia> =>
    this.comBanco(bancoAtivo(), async (db) => {
      const { conta } = lerRegistro();
      // Num aparelho recém-conectado, espera as rotinas chegarem antes de gravar um plano.
      if (!conta) await this.registrarPlano(db);
      const { treinos, rotinas, plano } = await this.lerParaConstancia(db);
      return calcularConstancia(
        treinos,
        planoDaPessoa(plano, rotinas, fusoDoAparelho()),
        new Date(this.agora()),
        semanas,
      );
    });

  private lerParaConstancia(db: IndexedDBTitaDatabase) {
    return db.transaction(['workoutSnapshots', 'routines', 'metadata'], 'readonly', async (tx) => {
      const snapshots = await tx
        .getStore<{ startedAt: string; title: string; activeDurationMs: number }>(
          'workoutSnapshots',
        )
        .getAll();
      return {
        treinos: snapshots.map(({ startedAt, title, activeDurationMs }) => ({
          inicio: startedAt,
          titulo: title,
          duracaoMs: activeDurationMs,
        })),
        rotinas: await tx.getStore<RotinaComDia>('routines').getAll(),
        plano: (await tx.getStore<MetadataRecord>('metadata').get(CHAVE_PLANO))?.value,
      };
    });
  }

  /** Anota a mudança de dias das rotinas, para as semanas passadas não mudarem de resultado. */
  private async registrarPlano(db: IndexedDBTitaDatabase): Promise<boolean> {
    const { rotinas, plano } = await this.lerParaConstancia(db);
    const salvo = lerPlano(plano);
    const dias = diasDasRotinas(rotinas);
    if (salvo?.manual || (!salvo && !dias.length)) return false;
    return this.salvarPlano(db, dias, false);
  }

  private async salvarPlano(
    db: IndexedDBTitaDatabase,
    dias: readonly DiaDaSemana[],
    manual: boolean,
  ): Promise<boolean> {
    return db.transaction(['metadata'], 'readwrite', async (tx) => {
      const loja = tx.getStore<MetadataRecord>('metadata');
      const salvo = lerPlano((await loja.get(CHAVE_PLANO))?.value);
      const fuso = salvo?.fuso ?? fusoDoAparelho();
      const agora = new Date(this.agora());
      const novo = comDias(salvo, dias, { hoje: calendarioLocal(fuso)(agora), fuso, manual });
      if (novo === salvo) return false;
      await loja.put({ key: CHAVE_PLANO, value: novo, updatedAt: agora.toISOString() });
      return true;
    });
  }

  /** Dias que a pessoa pretende treinar (0 é segunda). `null` volta a seguir as rotinas. */
  definirDias = async (dias: readonly DiaDaSemana[] | null): Promise<void> => {
    await this.comBanco(bancoAtivo(), async (db) => {
      const { rotinas } = await this.lerParaConstancia(db);
      await this.salvarPlano(db, dias ?? diasDasRotinas(rotinas), dias !== null);
    });
    this.agendar(0);
  };

  /** Sem internet, devolve a última resposta guardada. */
  constanciaDoGrupo = (): Promise<{ pessoas: PessoaDoGrupo[]; vistaEm: number }> =>
    this.comSessao(async ({ id }) => {
      const armazem = await Armazem.abrir(id, this.fabrica);
      try {
        const vista = { pessoas: await this.api.constanciaDoGrupo(id), vistaEm: this.agora() };
        await armazem.gravar({ estado: { grupo: vista } });
        return vista;
      } catch (erro) {
        const guardada = await armazem.estado<{ pessoas: PessoaDoGrupo[]; vistaEm: number }>(
          'grupo',
        );
        if (guardada && erro instanceof ErroDaConta && erro.codigo === 'sem-rede') return guardada;
        throw erro;
      } finally {
        armazem.fechar();
      }
    });

  compartilhar = async (ativo: boolean): Promise<Conta> => {
    const conta = await this.comSessao(({ id }) => this.api.compartilhar(id, ativo));
    salvarRegistro({ conta });
    this.mudar({});
    return conta;
  };
}

const fusoDoAparelho = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/** Só para a pessoa reconhecer o aparelho na lista, por exemplo "Chrome no Android". */
export function nomeDoAparelho(agente = globalThis.navigator?.userAgent ?? ''): string {
  const achar = (opcoes: [RegExp, string][]) => opcoes.find(([padrao]) => padrao.test(agente))?.[1];
  const navegador = achar([
    [/Edg/, 'Edge'],
    [/OPR/, 'Opera'],
    [/SamsungBrowser/, 'Samsung Internet'],
    [/Firefox|FxiOS/, 'Firefox'],
    [/Chrome|CriOS/, 'Chrome'],
    [/Safari/, 'Safari'],
  ]);
  const sistema = achar([
    [/iPhone/, 'iPhone'],
    [/iPad/, 'iPad'],
    [/Android/, 'Android'],
    [/Windows/, 'Windows'],
    [/Mac OS/, 'Mac'],
    [/Linux/, 'Linux'],
  ]);
  return [navegador ?? 'Navegador', sistema && `no ${sistema}`].filter(Boolean).join(' ');
}
