-- Contas, sessões, convites e sincronização do Projeto Titã.
-- Datas em milissegundos desde 1970 (UTC). Senhas, convites e sessões entram só como hash.

CREATE TABLE grupos (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL
);

-- A conta nasce pelo script de convites, ainda sem usuário e sem senha.
CREATE TABLE contas (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  usuario TEXT UNIQUE,
  senha_sal TEXT,
  senha_prova TEXT,
  grupo_id TEXT REFERENCES grupos (id),
  compartilha INTEGER NOT NULL DEFAULT 1,
  -- Número da última mudança gravada. Serve de cursor para os aparelhos.
  seq INTEGER NOT NULL DEFAULT 0,
  criada_em INTEGER NOT NULL
);
CREATE INDEX contas_por_grupo ON contas (grupo_id);

CREATE TABLE convites (
  codigo_hash TEXT PRIMARY KEY,
  conta_id TEXT NOT NULL REFERENCES contas (id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('entrada', 'recuperacao')),
  expira_em INTEGER NOT NULL,
  usado_em INTEGER
);
CREATE INDEX convites_por_conta ON convites (conta_id);

CREATE TABLE sessoes (
  token_hash TEXT PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  conta_id TEXT NOT NULL REFERENCES contas (id) ON DELETE CASCADE,
  aparelho TEXT NOT NULL,
  criada_em INTEGER NOT NULL,
  usada_em INTEGER NOT NULL,
  expira_em INTEGER NOT NULL
);
CREATE INDEX sessoes_por_conta ON sessoes (conta_id);

CREATE TABLE tentativas (
  chave TEXT PRIMARY KEY,
  contagem INTEGER NOT NULL,
  janela_ate INTEGER NOT NULL
);

-- Um registro por item da pessoa. Item apagado fica como lápide (excluido = 1, dados NULL).
CREATE TABLE registros (
  conta_id TEXT NOT NULL REFERENCES contas (id) ON DELETE CASCADE,
  colecao TEXT NOT NULL,
  id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  excluido INTEGER NOT NULL DEFAULT 0,
  editado_em INTEGER NOT NULL,
  dados TEXT,
  PRIMARY KEY (conta_id, colecao, id)
);
CREATE INDEX registros_por_seq ON registros (conta_id, seq);
