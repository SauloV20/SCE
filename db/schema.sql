-- Schema do banco de dados da Central de Chamados
-- Executado automaticamente pelo servidor na inicialização (idempotente).

-- ---------- Usuários (login individual) ----------
CREATE TABLE IF NOT EXISTS usuarios (
  id            SERIAL PRIMARY KEY,
  nome          TEXT NOT NULL,
  usuario       TEXT NOT NULL UNIQUE,
  senha_hash    TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'tecnico' CHECK (role IN ('admin','tecnico')),
  ativo         BOOLEAN NOT NULL DEFAULT true,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Chamados ----------
CREATE TABLE IF NOT EXISTS tickets (
  id            SERIAL PRIMARY KEY,
  titulo        TEXT NOT NULL,
  solicitante   TEXT NOT NULL,
  setor         TEXT DEFAULT '',
  categoria     TEXT NOT NULL DEFAULT 'Outro',
  prioridade    TEXT NOT NULL DEFAULT 'Média',
  descricao     TEXT DEFAULT '',
  tecnico       TEXT DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'Aberto',
  resolucao     TEXT DEFAULT '',
  finalizado_em TIMESTAMPTZ,
  finalizado_por TEXT DEFAULT '',
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Migração idempotente para bancos já existentes (versão anterior do sistema).
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS resolucao TEXT DEFAULT '';
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS finalizado_em TIMESTAMPTZ;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS finalizado_por TEXT DEFAULT '';

CREATE TABLE IF NOT EXISTS comentarios (
  id         SERIAL PRIMARY KEY,
  ticket_id  INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  autor      TEXT DEFAULT 'Equipe TI',
  texto      TEXT NOT NULL,
  data       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_comentarios_ticket_id ON comentarios(ticket_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_finalizado_em ON tickets(finalizado_em);
