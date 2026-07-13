-- Schema do banco de dados da Central de Chamados
-- Executado automaticamente pelo servidor na inicialização (idempotente).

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
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS comentarios (
  id         SERIAL PRIMARY KEY,
  ticket_id  INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  autor      TEXT DEFAULT 'Equipe TI',
  texto      TEXT NOT NULL,
  data       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_comentarios_ticket_id ON comentarios(ticket_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
