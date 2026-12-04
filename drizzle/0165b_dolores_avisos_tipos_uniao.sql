-- 04/12/2026 — EPIC-033 S-6 (achado do revisor no PR #365): ordem 0164 × 0165 num banco recriado.
-- A 0165 (nota_fiscal) devia rodar ANTES da 0164 (limite_receita), mas pelo nome roda depois e regrava o CHECK sem
-- 'limite_receita'. Esta migração volta a gravar a lista COMPLETA (a mesma da 0164), logo depois da 0165.
-- Na produção o CHECK já é esta lista (conferido em 04/12): troca idêntica, nenhum dado muda.
-- Aditiva e IDEMPOTENTE: DROP CONSTRAINT IF EXISTS + ADD CONSTRAINT na mesma transação.

BEGIN;
ALTER TABLE "dolores_avisos_tipos" DROP CONSTRAINT IF EXISTS "dolores_avisos_tipos_tipo_check";
ALTER TABLE "dolores_avisos_tipos" ADD CONSTRAINT "dolores_avisos_tipos_tipo_check"
  CHECK ("tipo" IN ('obra_atrasada', 'tarefa_vencida', 'documento_pendente', 'nota_obra', 'regularizacao_parada', 'grupo_aguardando', 'integracao', 'gasto', 'nota_fiscal', 'limite_receita'));
COMMIT;
