-- EPIC-025 E14 (decisão do dono de 04/12/2026: "C. Editar o que já existe, com autorização") — auditoria das EDIÇÕES feitas pela
-- Dolores com o "pode" do dono (tarefa, cadastro do cliente, obra e etapa), com o valor ANTERIOR e o NOVO de cada campo, para
-- desfazer. Uma linha por campo alterado; `lote` junta as linhas de uma mesma aprovação (o "desfazer" volta o lote inteiro).
-- Aditiva e idempotente: só cria a tabela e os índices se não existirem. Nenhuma tabela nem dado existente muda.
CREATE TABLE IF NOT EXISTS "dolores_edicoes" (
  "id" serial PRIMARY KEY NOT NULL,
  "criado_em" timestamp with time zone NOT NULL DEFAULT now(),
  "lote" varchar(40) NOT NULL,
  "aprovacao_id" integer,
  "mensagem_id" integer,
  "funcao" varchar(40) NOT NULL,
  "entidade" varchar(20) NOT NULL,
  "registro_id" integer NOT NULL,
  "campo" varchar(40) NOT NULL,
  "valor_anterior" jsonb,
  "valor_novo" jsonb,
  "desfeita_em" timestamp with time zone,
  "desfeita_por_aprovacao_id" integer,
  CONSTRAINT "dolores_edicoes_entidade_chk" CHECK ("entidade" IN ('tarefa', 'cliente', 'obra', 'etapa'))
);
CREATE INDEX IF NOT EXISTS "dolores_edicoes_lote_idx" ON "dolores_edicoes" ("lote");
CREATE INDEX IF NOT EXISTS "dolores_edicoes_criado_idx" ON "dolores_edicoes" ("criado_em");
CREATE INDEX IF NOT EXISTS "dolores_edicoes_registro_idx" ON "dolores_edicoes" ("entidade", "registro_id");
