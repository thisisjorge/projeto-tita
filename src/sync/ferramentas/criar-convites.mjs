/**
 * Cria contas com convite, ou um convite de recuperação para uma conta que já existe.
 *
 *   node src/sync/ferramentas/criar-convites.mjs --saida C:/fora/do/repo \
 *     --url https://exemplo.com/app --grupo "Dupla" --pessoa "Ana" --pessoa "Bia" [--treino t.json]
 *   node src/sync/ferramentas/criar-convites.mjs --saida C:/fora/do/repo \
 *     --url https://exemplo.com/app --recuperar ana
 *
 * Grava dois arquivos em --saida: o SQL com os hashes, para o D1, e os links, para entregar a cada
 * pessoa. O código só existe no arquivo de links. Nada disso aparece no terminal nem entra no repo.
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

function parar(mensagem) {
  console.error(mensagem);
  process.exit(1);
}

const { values: opcoes } = parseArgs({
  options: {
    saida: { type: 'string' },
    url: { type: 'string' },
    pessoa: { type: 'string', multiple: true, default: [] },
    grupo: { type: 'string' },
    recuperar: { type: 'string' },
    treino: { type: 'string' },
    dias: { type: 'string', default: '7' },
  },
});

const dias = Number(opcoes.dias);
if (!opcoes.saida || !opcoes.url) parar('Informe --saida e --url.');
if (!URL.canParse(opcoes.url)) parar('--url precisa ser um endereço completo.');
if (Boolean(opcoes.recuperar) === opcoes.pessoa.length > 0) {
  parar('Use --pessoa (uma ou mais) ou --recuperar.');
}
if (!Number.isInteger(dias) || dias < 1 || dias > 60) parar('--dias vai de 1 a 60.');
const saida = resolve(opcoes.saida);
const caminho = relative(repo, saida);
if (!caminho.startsWith('..') && !isAbsolute(caminho)) {
  parar('--saida precisa ficar fora do repositório: os links dão acesso às contas.');
}

const agora = Date.now();
const expira = agora + dias * 86_400_000;
const sql = (valor) =>
  valor === null
    ? 'NULL'
    : typeof valor === 'number'
      ? String(valor)
      : `'${String(valor).replaceAll("'", "''")}'`;
const inserir = (tabela, linha) =>
  `INSERT INTO ${tabela} (${Object.keys(linha).join(', ')}) VALUES (${Object.values(linha).map(sql).join(', ')});`;

const novoConvite = () => {
  const codigo = randomBytes(32).toString('base64url');
  const link = new URL(opcoes.url);
  link.hash = `convite=${codigo}`;
  return { hash: createHash('sha256').update(codigo).digest('hex'), link: link.href };
};

/** Rotinas, programas e exercícios próprios de um backup do app. Histórico e medidas ficam fora. */
function lerTreino(arquivo) {
  const { records } = JSON.parse(readFileSync(arquivo, 'utf8'));
  if (!records?.routines?.length) parar('--treino precisa ser um backup do app com rotinas.');
  return [
    ...records.routines.map((dados) => ['rotinas', dados]),
    ...(records.programs ?? []).map((dados) => ['programas', dados]),
    ...(records.exercises ?? [])
      .filter(({ source }) => source === 'custom')
      .map((dados) => ['exercicios', dados]),
  ].filter(([, dados]) => !dados.deletedAt);
}

const comandos = [];
const links = [];
if (opcoes.recuperar) {
  const { hash, link } = novoConvite();
  const usuario = opcoes.recuperar.trim().toLowerCase();
  const conta = `(SELECT id FROM contas WHERE usuario = ${sql(usuario)})`;
  comandos.push(
    `DELETE FROM convites WHERE conta_id = ${conta} AND usado_em IS NULL;`,
    // Sem a conta, conta_id fica NULL e o D1 recusa em vez de criar um convite solto.
    `INSERT INTO convites (codigo_hash, conta_id, tipo, expira_em) VALUES (${sql(hash)}, ${conta}, 'recuperacao', ${expira});`,
  );
  links.push(`${usuario} (nova senha): ${link}`);
} else {
  const treino = opcoes.treino ? lerTreino(opcoes.treino) : [];
  const grupo = opcoes.grupo ? randomBytes(12).toString('hex') : null;
  if (grupo) comandos.push(inserir('grupos', { id: grupo, nome: opcoes.grupo }));
  for (const nome of opcoes.pessoa) {
    const conta = randomBytes(12).toString('hex');
    const { hash, link } = novoConvite();
    comandos.push(
      inserir('contas', { id: conta, nome, grupo_id: grupo, seq: treino.length, criada_em: agora }),
      inserir('convites', {
        codigo_hash: hash,
        conta_id: conta,
        tipo: 'entrada',
        expira_em: expira,
      }),
      ...treino.map(([colecao, dados], indice) =>
        inserir('registros', {
          conta_id: conta,
          colecao,
          id: dados.id,
          seq: indice + 1,
          editado_em: agora,
          dados: JSON.stringify(dados),
        }),
      ),
    );
    links.push(`${nome}: ${link}`);
  }
}
const grande = comandos.find((comando) => Buffer.byteLength(comando) > 95_000);
if (grande) parar('Um item do treino passa do limite de 100 KB por comando do D1.');

mkdirSync(saida, { recursive: true });
const prefixo = join(saida, `convites-${new Date(agora).toISOString().replace(/[:.]/g, '-')}`);
const gravar = (arquivo, linhas) => {
  writeFileSync(arquivo, `${linhas.join('\n')}\n`, { mode: 0o600, flag: 'wx' });
  console.log(`Gravado: ${arquivo}`);
};
gravar(`${prefixo}.sql`, comandos);
gravar(`${prefixo}-links.txt`, [
  ...links,
  '',
  `Cada link funciona uma vez, até ${new Date(expira).toISOString()}.`,
  'Apague este arquivo depois de entregar.',
]);
