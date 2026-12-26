-- Quem pode convidar pelo app, e quem convidou cada conta. Só acrescenta colunas.
ALTER TABLE contas ADD COLUMN pode_convidar INTEGER NOT NULL DEFAULT 0;
ALTER TABLE contas ADD COLUMN convidada_por TEXT REFERENCES contas (id) ON DELETE SET NULL;
CREATE INDEX contas_por_convite ON contas (convidada_por);
