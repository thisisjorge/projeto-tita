# Contas, sincronização e constância

A conta é opcional. Sem ela o app segue como sempre: tudo no aparelho, sem rede. Com ela, os
registros da pessoa ficam iguais em todos os aparelhos, e quem está no mesmo grupo vê a constância
um do outro.

O servidor são Pages Functions em `/api/*`, na mesma origem do site, com um banco D1. O IndexedDB
continua sendo a fonte do que aparece na tela.

## Colocar no ar

### 1. Mudanças em arquivos que já existem

`src/services/db-provider.ts`: abrir o banco de quem está usando o aparelho.

```diff
-import { IndexedDBTitaDatabase } from '../repositories/indexeddb/tita-database.js';
+import type { IndexedDBTitaDatabase } from '../repositories/indexeddb/tita-database.js';
+import { criarBancoDoApp } from '../sync/banco.js';
@@
-    instance = new IndexedDBTitaDatabase();
+    instance = criarBancoDoApp();
```

`src/main.tsx`: ligar a sincronização, antes de `ReactDOM.createRoot`.

```diff
+import { iniciarSync } from './sync/index.js';
@@
 applyTheme(readTheme());
+iniciarSync();
```

`src/features/onboarding/OnboardingView.tsx`, em `handleMigrateLegacy`: hoje abre `tita-db` direto.
Sem a troca, a migração de uma pessoa pode cair no banco de outra.

```diff
-      const db = new IndexedDBTitaDatabase();
+      const db = getAppDatabase();
```

Nenhum outro arquivo do app deve criar `new IndexedDBTitaDatabase()`.

`tsconfig.json`: incluir `"functions/**/*"` em `include`. Os testes já puxam esses arquivos para o
typecheck; isto só garante que um arquivo novo sem teste também passe por ele.

`.gitignore`: acrescentar `.wrangler/`, que o `wrangler pages dev` cria.

Não mudam: `package.json` (nenhuma dependência nova), `sw.js` (já deixa `/api/` fora do cache),
`_headers` (as respostas da API trazem os próprios cabeçalhos) e configuração do wrangler (o projeto
não precisa de uma; o banco é ligado no painel).

Também revise textos do app, do README e do SECURITY.md que digam que os dados nunca saem do
aparelho. Agora isso vale para quem usa sem conta.

### 2. Banco

```bash
npx wrangler d1 create tita-contas
npx wrangler d1 execute tita-contas --remote --file migracoes/0001_contas.sql
```

### 3. Ligar no projeto Pages

1. Painel da Cloudflare, Workers & Pages, `projeto-tita-public`, Settings, Bindings, Add, D1
   database. Nome da variável: `DB`. Banco: `tita-contas`. Só em Production.
2. Em Settings, Runtime, deixe "Fail open". Se a cota diária de Functions acabar, o site continua
   abrindo e as contas apenas aparecem sem conexão.
3. O diretório de build já é `dist`. A pasta `functions/` é achada na raiz do repositório.
4. Faça um novo deploy: a ligação só vale para deploys feitos depois dela.

Sem a ligação, `/api/*` responde 503 e o app segue funcionando sem conta. É o que acontece nos
deploys de prévia, de propósito: prévia não deve mexer nos dados de verdade.

Conferência:

```bash
curl -s -H 'X-Tita: 1' https://tita.jorgetavares.dev/api/conta
```

O certo é `{"erro":"sem-sessao",...}`. HTML quer dizer que as Functions não subiram; `sem-banco`, que
falta a ligação ou o novo deploy.

### 4. Convites

Não existe cadastro aberto. O script cria as contas, ainda sem usuário e senha, e um link para cada
pessoa:

```bash
node src/sync/ferramentas/criar-convites.mjs \
  --saida C:/caminho/fora/do/repo \
  --url https://tita.jorgetavares.dev/app \
  --grupo "Nome do grupo" \
  --pessoa "Primeira" --pessoa "Segunda" \
  --treino C:/caminho/backup.json

npx wrangler d1 execute tita-contas --remote --file C:/caminho/fora/do/repo/convites-....sql
```

- O arquivo `.sql` só tem hashes. O arquivo `-links.txt` tem os códigos: entregue cada link para a
  pessoa certa e apague o arquivo. O script se recusa a gravar dentro do repositório.
- `--treino` é opcional. Recebe um backup exportado pelo app e coloca as mesmas rotinas, programas e
  exercícios próprios nas duas contas. Histórico e medidas do backup não vão. Se a pessoa já tem as
  mesmas rotinas no aparelho com outros identificadores, elas aparecem duas vezes; nesse caso, crie as
  contas sem `--treino`.
- `--dias` muda a validade, que é de 7 dias.
- Senha esquecida: `--recuperar usuario` no lugar de `--pessoa`. Os convites abertos daquela conta
  deixam de valer, e usar o novo derruba todas as sessões.

O código vai depois do `#`, então não aparece em registro de servidor nem em prévia de link.

## Usar nas telas

Tudo vem de `src/sync/index.ts`. As funções que falam com o servidor rejeitam com `ErroDaConta`: a
`message` serve para mostrar na tela e o `codigo` é estável. `sincronizar` nunca rejeita.

Estado, com `useSyncExternalStore`:

```tsx
const estado = useSyncExternalStore(assinarConta, estadoDaConta);

if (estado.situacao === 'sem-conta') return <Entrar />;
if (estado.situacao === 'sessao-caiu') return <Entrar usuario={estado.conta?.usuario} />;
return <p>{estado.pendentes ? `${estado.pendentes} para enviar` : 'Tudo salvo na sua conta'}</p>;
```

Quando `estado.versaoDados` aumenta, chegou algo de outro aparelho: use como dependência do efeito que
carrega a tela.

Convite, aberto em `/app#convite=...`:

```ts
const codigo = codigoDoConvite();
if (codigo) {
  const { nome, tipo, usuario, grupo } = await verConvite(codigo);
  // tipo 'recuperacao': mostre `usuario` e peça só a senha nova.
  // grupo: avise que as pessoas dele veem a constância umas das outras.
  await aceitarConvite({ codigo, usuario: digitado, senha, compartilhar: true });
}
```

Entrar e sair:

```ts
problemaNoUsuario(usuario); // frase para o campo, ou null
problemaNaSenha(senha, usuario);

const { treinos } = await dadosSemConta(); // já há algo aqui sem conta?
await entrar({ usuario, senha, dadosDoAparelho: 'juntar' }); // ou 'deixar'

await sair(); // os dados ficam guardados para quando a pessoa voltar
await sair({ apagarDoAparelho: true }); // só apaga depois de enviar tudo
await sair({ todos: true });
await trocarSenha(atual, nova); // desconecta os outros aparelhos

for (const { id, nome, usadoEm, atual } of await aparelhos()) {
  // desconectarAparelho(id)
}
```

Sem `dadosDoAparelho`, a primeira entrada de uma conta no aparelho junta e as seguintes deixam
separado. Quando o banco em uso muda, o app recarrega em `/app`. Derivar a chave da senha leva perto
de um segundo num celular: mostre que está trabalhando.

Constância:

```ts
const { semana, semanas, sequencia, melhorSequencia, dias } = await minhaConstancia(12);
// semana: { inicio, feitos, planejados, cumprida, emAndamento }
// dias: [{ data: '2026-06-08', rotina: 'Ombro', minutos: 60, planejado: true }]

const { pessoas, vistaEm } = await constanciaDoGrupo();
// [{ nome, compartilha, constancia }], com constancia null para quem desligou

await compartilharConstancia(false);
await definirDias([0, 1, 2, 3, 4]); // segunda a sexta; null volta a seguir as rotinas
```

`minhaConstancia` funciona sem conta e sem rede. No app nativo (Capacitor) não há servidor na mesma
origem, então entrar responde `sem-rede`: esconda as telas de conta lá.

## Senha

O plano gratuito dá 10 ms de CPU por requisição. A recomendação atual para PBKDF2-SHA256 é de 600 mil
rodadas, que passa muito disso (e há relatos de teto de 100 mil rodadas nos Workers publicados; o
runtime local aceitou 600 mil). Diminuir as rodadas até caber deixaria a senha fácil de quebrar se o
banco vazasse, e o argon2 não existe no `node:crypto` dos Workers.

Por isso o custo fica no aparelho, como fazem os gerenciadores de senha:

1. O navegador roda PBKDF2-SHA256 com 600 mil rodadas. O sal junta o nome do app e o usuário, então
   é único por pessoa e não exige perguntar nada ao servidor antes, o que revelaria quem existe.
2. Só a chave de 256 bits resultante é enviada, por HTTPS. A senha não sai do aparelho.
3. O servidor guarda um HMAC-SHA256 dessa chave com sal aleatório próprio e confere com
   `crypto.subtle.verify`, que compara em tempo constante.

Quem roubar o banco paga as 600 mil rodadas por palpite e não consegue entrar com o que achou lá. O
limite desse desenho: o servidor não vê a senha, então tamanho e qualidade só são cobrados no
aparelho, e quem chamar a API por fora pode escolher uma senha fraca para a própria conta.

## Tentativas e sessão

Limites guardados no D1 e contados antes de conferir a senha, para pedidos simultâneos não passarem
juntos:

| O quê | Limite |
| --- | --- |
| Mesmo usuário e mesmo endereço | 6 em 15 min |
| Mesmo endereço, qualquer usuário | 30 em 15 min |
| Mesmo usuário, qualquer endereço | 40 em 1 h |
| Convites por endereço | 30 em 15 min |

O endereço entra como hash, e em IPv6 vale a rede /64. O limite por usuário permite que alguém mal
intencionado atrase uma entrada nova por até uma hora; quem já está conectado não é afetado. Usuário
inexistente e senha errada dão a mesma resposta e o mesmo trabalho.

A sessão é um token aleatório de 256 bits no cookie `__Host-tita` (HttpOnly, Secure, SameSite=Strict),
com só o hash no banco. Vale um ano e cada dia de uso renova. Contra CSRF, além do SameSite, toda
chamada exige o cabeçalho `X-Tita`, e as que mudam dados exigem `Origin` igual ao do site.

## Rotas

Todas em JSON, com `Cache-Control: no-store`.

| Rota | Para quê |
| --- | --- |
| `POST /api/convite/ver` | nome, tipo e grupo de um convite aberto |
| `POST /api/convite/aceitar` | define usuário e senha e abre a sessão |
| `POST /api/entrar` | abre a sessão |
| `GET /api/conta` | dados da própria conta |
| `POST /api/sair` | encerra esta sessão, a de outro aparelho ou todas |
| `GET /api/aparelhos` | sessões abertas |
| `POST /api/senha` | troca a senha |
| `POST /api/sync` | envia mudanças e recebe novidades |
| `GET /api/constancia` | constância das outras pessoas do grupo |
| `POST /api/compartilhar` | liga ou desliga o compartilhamento |

Só as três com convite ou senha dispensam sessão. Nas outras, a conta vem sempre da sessão, nunca do
pedido.

Tabelas: `grupos`, `contas`, `convites`, `sessoes`, `tentativas` e `registros`.

## Sincronização

Vão para a conta: treinos concluídos, rotinas, programas, exercícios criados pela pessoa, medidas e
quatro ajustes (favoritos, campos avançados, plano do ano e dias planejados). Ficam no aparelho:
treino em andamento, cronômetro, cópias de segurança, dados do app antigo, catálogo e chaves de IA. A
lista de ajustes é fechada em `src/sync/formato.ts`; uma chave nova em `metadata` não sincroniza até
entrar nela.

O motor compara cada registro com a última versão combinada com o servidor, e a diferença vai para uma
fila no IndexedDB. Nenhuma tela precisa avisar o que mudou, e fechar o app no meio não perde nada. Ele
roda ao abrir, 3 segundos depois de uma gravação, ao voltar a rede, ao voltar para o app e a cada 5
minutos com ele aberto.

Conflito, quando dois aparelhos mudam o mesmo registro sem se ver:

- vale a edição mais recente, pela data do registro, com relógio adiantado cortado no servidor;
- treino concluído nunca é apagado por conflito: existir ganha de apagar, e entre duas correções vale
  a maior revisão;
- na primeira entrada, os favoritos dos dois lados se somam.

Apagar um treino de propósito continua apagando em todos os aparelhos.

Item apagado vira lápide no servidor. Registro que o servidor recusa fica no aparelho, conta em
`recusados` e não trava a fila. Se o banco do aparelho for recriado, ou substituído por um backup que
troque os ajustes, a sincronização recomeça juntando, em vez de entender que tudo foi apagado.

Cada conta tem o próprio banco IndexedDB no aparelho. O banco em uso leva uma marca com o dono, o app
manda a conta esperada em cada pedido e o servidor recusa se a sessão for de outra.

## Constância

A regra está em `src/sync/constancia.ts` e roda igual no aparelho e no servidor.

- A semana vai de segunda a domingo e compara dias com treino e dias planejados. Dois treinos no mesmo
  dia contam um. Treino em outro dia da mesma semana vale.
- A sequência é de semanas cumpridas. Dia de descanso não quebra, e semana sem nada planejado não
  soma nem quebra. A semana em andamento só entra depois de cumprida.
- Na primeira semana de todas, só contam os dias a partir do primeiro treino.
- Os dias planejados vêm dos dias das rotinas, sem as opcionais, ou do que a pessoa escolher. Mudança
  vale da segunda-feira daquela semana em diante, sem reescrever o passado.
- O dia é o do início do treino, no fuso guardado quando o plano foi criado.

O grupo vê data, nome da rotina, duração e se o dia era planejado. A consulta no servidor nem lê o
resto.

## Custo

Cabe no plano gratuito: 100 mil requisições de Functions por dia (somadas com os outros Workers da
conta), 5 milhões de linhas lidas e 100 mil gravadas por dia no D1, 500 MB por banco. Duas pessoas
usando todo dia ficam na casa de centenas de requisições e de linhas gravadas. Um treino de 8
exercícios ocupa uns 5 KB, então mil treinos dão perto de 5 MB. Cada lote leva no máximo 25 registros
ou 150 KB para caber nos 10 ms de CPU.

O D1 gratuito volta no tempo até 7 dias (`wrangler d1 time-travel`). Depois de voltar, os aparelhos
podem não notar o que mudou no intervalo até a conta passar do ponto em que estava.

## Testes

```bash
npx vitest run tests/unit/sync tests/integration/sync
npm i --no-save wrangler && node tests/e2e/sync-rodar.mjs
```

O segundo compila o app com as mudanças do item 1, sobe `wrangler pages dev` com um D1 local
descartável e usa navegadores separados. Precisa do Chrome. No `npm run test:e2e` comum, esse teste é
pulado.
