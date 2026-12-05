-- EPIC-034 C-1 — revisão do PR #373 (P1): o pedido de troca de e-mail guarda a versão da sessão de quem pediu. Se as
-- sessões caírem depois (senha redefinida pelo admin, conta desativada, termo aceito), o link deixa de valer — quem
-- pediu a troca com uma sessão roubada não consegue confirmá-la depois da recuperação da conta.
-- Somente aditiva e idempotente (coluna nova, sem valor padrão). Pedido sem a versão (NULL) nunca confirma.
-- Reversão: ALTER TABLE "troca_email_pendente" DROP COLUMN "session_version".

ALTER TABLE "troca_email_pendente" ADD COLUMN IF NOT EXISTS "session_version" integer;
