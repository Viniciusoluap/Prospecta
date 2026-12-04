-- EPIC-033 S-6 (E2) — tabela de controle das migrações aplicadas.
-- A `drizzle.__drizzle_migrations` parou em 13/10/2026 (as migrações passaram a ser aplicadas à mão, pelo SQL do Neon).
-- Daqui em diante cada arquivo de `drizzle/` aplicado é registrado aqui, na mesma transação da migração
-- (`npx tsx scripts/migrar.ts --sql <arquivo>` monta o bloco; `--aplicar` faz direto com DATABASE_URL).
-- modo: 'aplicada' = rodou por este processo; 'registrada' = já estava no banco e só foi anotada (conferida pelo
-- `scripts/conferir-schema.ts`). Aditiva e idempotente: só cria a tabela se ela não existir; não toca em dado nenhum.
CREATE TABLE IF NOT EXISTS "prospecta_migracoes" (
  "arquivo" varchar(200) PRIMARY KEY NOT NULL,
  "sha256" varchar(64) NOT NULL,
  "modo" varchar(20) NOT NULL DEFAULT 'aplicada',
  "aplicada_em" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "prospecta_migracoes_modo_chk" CHECK ("modo" IN ('aplicada', 'registrada'))
);
