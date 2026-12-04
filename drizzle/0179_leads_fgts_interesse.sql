-- EPIC-033 S-4 (C5, decisão 4 do dono em 04/12): "FGTS e Interesse viram colunas de verdade" no lead.
-- Antes a ficha do lead mostrava esses dois campos, mas o banco não tinha onde guardá-los (sempre "Não"/"Financiamento").
-- Aditiva e idempotente: só cria as colunas (NULL = "não informado") e a regra dos valores aceitos. Nenhum dado existente muda.
ALTER TABLE leads ADD COLUMN IF NOT EXISTS fgts boolean;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS interest varchar(20);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leads_interest_ck') THEN
    ALTER TABLE leads ADD CONSTRAINT leads_interest_ck
      CHECK (interest IS NULL OR interest IN ('house', 'lot', 'financing', 'construction'));
  END IF;
END $$;
