-- 03/12/2026 — EPIC-025 E13: a Dolores atende contatos novos e vincula o telefone de quem já é cliente (nome completo + CPF
-- conferidos por código). Story: docs/stories/epics/epic-025-dolores/E13-contatos-novos-e-vinculo.md.
--
-- "whatsapp_atendimento_config": interruptor próprio "novos_ligado" (DESLIGADO por padrão) e os tetos de respostas a contatos
--   novos por número/dia e no total/dia (o gasto entra na fatia "clientes", decisão 4 do dono).
-- "dolores_contatos_novos": um por número (resumo HMAC): o que foi colhido (nome, interesse, cidade/bairro, renda, FGTS), as
--   tentativas erradas de identificação (janela de 24 h) e a passagem para a equipe. O CPF NUNCA é gravado.
--   Troca de telefone de lead que já tem OUTRO número: só com o "pode" do dono (decisão de 03/12) — "troca_*" guarda a proposta.
-- "dolores_vinculos_telefone": cada vínculo/troca de telefone feito pela Dolores, com o telefone ANTERIOR (para desfazer).
--
-- Somente ADITIVA e IDEMPOTENTE (ADD COLUMN IF NOT EXISTS, CREATE ... IF NOT EXISTS). Nenhum dado existente é alterado.
-- Reversão: DROP das duas tabelas e das três colunas (sem elas, o número desconhecido volta a receber só a saudação).

ALTER TABLE "whatsapp_atendimento_config" ADD COLUMN IF NOT EXISTS "novos_ligado" boolean NOT NULL DEFAULT false;
ALTER TABLE "whatsapp_atendimento_config" ADD COLUMN IF NOT EXISTS "novos_teto_numero_dia" integer NOT NULL DEFAULT 15;
ALTER TABLE "whatsapp_atendimento_config" ADD COLUMN IF NOT EXISTS "novos_teto_global_dia" integer NOT NULL DEFAULT 150;

CREATE TABLE IF NOT EXISTS "dolores_contatos_novos" (
  "id" serial PRIMARY KEY,
  "chave_numero" varchar(32) NOT NULL,
  "remetente" varchar(30),
  "situacao" varchar(12) NOT NULL DEFAULT 'conversando' CHECK ("situacao" IN ('conversando', 'vinculado', 'passado', 'bloqueado')),
  "nome" varchar(160),
  "interesse" varchar(20),
  "cidade" varchar(120),
  "renda" varchar(60),
  "fgts" varchar(10),
  "lead_id" integer REFERENCES "leads"("id") ON DELETE SET NULL,
  "tentativas" smallint NOT NULL DEFAULT 0,
  "tentativas_desde" timestamp with time zone,
  "campanha_id" integer,
  "motivo_passagem" varchar(200),
  "passado_em" timestamp with time zone,
  "resumo_enviado" boolean,
  "resumo_tentativas" smallint NOT NULL DEFAULT 0,
  "resumo_tentado_em" timestamp with time zone,
  "troca_lead_id" integer REFERENCES "leads"("id") ON DELETE SET NULL,
  "troca_numero" varchar(20),
  "troca_telefone_atual" varchar(20),
  "troca_aprovacao_id" integer,
  "criado_em" timestamp with time zone NOT NULL DEFAULT now(),
  "atualizado_em" timestamp with time zone NOT NULL DEFAULT now()
);
-- resumo ao dono que não saiu na passagem: o cron /api/cron/dolores reenvia (teto de tentativas, vaga de 10 min)
CREATE INDEX IF NOT EXISTS "dolores_contatos_novos_resumo_pendente_idx" ON "dolores_contatos_novos" ("id") WHERE "situacao" = 'passado' AND "resumo_enviado" IS NOT TRUE;
CREATE UNIQUE INDEX IF NOT EXISTS "dolores_contatos_novos_numero_uidx" ON "dolores_contatos_novos" ("chave_numero");

CREATE TABLE IF NOT EXISTS "dolores_vinculos_telefone" (
  "id" serial PRIMARY KEY,
  "lead_id" integer NOT NULL REFERENCES "leads"("id") ON DELETE CASCADE,
  "chave_numero" varchar(32) NOT NULL,
  "telefone_anterior" varchar(20),
  "telefone_novo" varchar(20) NOT NULL,
  "origem" varchar(24) NOT NULL DEFAULT 'dolores_contato_novo',
  "aviso_enviado" boolean,
  "criado_em" timestamp with time zone NOT NULL DEFAULT now(),
  "desfeito_em" timestamp with time zone,
  "desfeito_por" integer REFERENCES "users"("id") ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS "dolores_vinculos_telefone_lead_idx" ON "dolores_vinculos_telefone" ("lead_id");
