-- EPIC-033 S-6 (D1) — pré-requisito idempotente para banco limpo.
-- `regularizacoes` e `regularizacao_documents` já existiam no Neon de produção antes do baseline (origem: Manus) e
-- a 0007 só as registrou no snapshot, sem CREATE TABLE. Num banco vazio, a 0019 e as seguintes falhavam por falta
-- delas. Este arquivo as cria NO FORMATO DA ÉPOCA DA 0007 (drizzle/meta/0007_snapshot.json): as colunas acrescentadas
-- depois (lead_service_id, legacy_status, drive_file_id, uploaded_*...) continuam vindo das próprias migrações.
-- Na produção as duas tabelas já existem: `IF NOT EXISTS` faz deste arquivo um no-op (não muda dado nem estrutura).
CREATE TABLE IF NOT EXISTS "regularizacoes" (
  "id" serial PRIMARY KEY NOT NULL,
  "client_name" varchar(255) NOT NULL,
  "client_phone" varchar(30),
  "type" varchar(120) NOT NULL,
  "status" varchar(40) DEFAULT 'analysis' NOT NULL,
  "address" text NOT NULL,
  "registration" varchar(120),
  "registry_office" varchar(255),
  "responsible" varchar(120) NOT NULL,
  "lead_id" integer,
  "service_value" numeric(15, 2) DEFAULT '0' NOT NULL,
  "paid_value" numeric(15, 2) DEFAULT '0' NOT NULL,
  "expected_end_at" timestamp,
  "description" text DEFAULT '' NOT NULL,
  "notes" text,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "regularizacao_documents" (
  "id" serial PRIMARY KEY NOT NULL,
  "regularizacao_id" integer NOT NULL,
  "name" varchar(255) NOT NULL,
  "status" varchar(40) DEFAULT 'pending' NOT NULL,
  "observation" text DEFAULT '' NOT NULL,
  "file_url" text,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
