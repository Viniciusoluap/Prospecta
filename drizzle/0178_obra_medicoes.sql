-- EPIC-033 S-2 (auditoria 04/12, PRD-01/TELA-05): a tabela obra_medicoes, usada pela tela /admin/obras/:id/medicoes
-- (router obraMedicoes), só existia numa migração MySQL arquivada (_archive_pre_baseline/0014) e nunca foi criada no
-- Postgres de produção: a lista aparecia vazia e "Registrar Medição" dava erro 500. Aditiva e idempotente.
CREATE TABLE IF NOT EXISTS obra_medicoes (
  id serial PRIMARY KEY,
  project_id integer NOT NULL,
  tipo varchar(20) NOT NULL DEFAULT 'pls'
    CHECK (tipo IN ('pls','rae','marco_30','marco_85','final','repactuacao')),
  data_prevista timestamp,
  data_recebimento_cef timestamp,
  valor_cef numeric(15,2),
  data_transferencia timestamp,
  valor_transferido numeric(15,2),
  status varchar(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','cef_paid','received','contractor_paid')),
  empreiteiro varchar(255),
  valor_pago_empreiteiro numeric(15,2),
  notes text,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_obra_medicoes_project_id ON obra_medicoes (project_id);
