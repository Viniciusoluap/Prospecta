-- EPIC-034 C-1 (item 8, decisão do dono em 05/12/2026): trocar o e-mail de LOGIN em "Meu perfil" passa a exigir
-- confirmação pelo e-mail NOVO. O pedido fica pendente nesta tabela (só o hash SHA-256 do token, validade de 24 h);
-- o e-mail da conta só muda quando o link é aberto, e aí as sessões antigas caem (sessionVersion + 1).
-- 1) Tipo próprio em email_logs ('troca_email'). O valor novo não é usado nesta migração (ADD VALUE não pode ser
--    usado na mesma transação em que é criado).
-- 2) Tabela nova, um pedido por usuário.
-- Somente aditiva e idempotente: novo valor de enum (IF NOT EXISTS) e tabela nova (IF NOT EXISTS); nada existente
-- é alterado ou apagado.
-- Reversão: DROP TABLE "troca_email_pendente" (o valor do enum pode ficar; nenhum dado depende dele).

ALTER TYPE "email_template_type" ADD VALUE IF NOT EXISTS 'troca_email';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "troca_email_pendente" (
  "user_id" integer PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
  "email_novo" varchar(320) NOT NULL,
  "token_hash" varchar(64) NOT NULL UNIQUE,
  "expira_em" timestamp NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now()
);
