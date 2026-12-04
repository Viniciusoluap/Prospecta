// EPIC-033 S-4 (C5): FGTS e Interesse do lead viraram colunas de verdade (migração 0179). NULL = "não informado".
export const LEAD_INTERESSES = ["house", "lot", "financing", "construction"] as const;
export type LeadInteresse = (typeof LEAD_INTERESSES)[number];

export const LEAD_INTERESSE_ROTULO: Record<LeadInteresse, string> = {
  house: "Casa",
  lot: "Lote",
  financing: "Financiamento",
  construction: "Obra",
};

export function leadInteresseRotulo(interesse: string | null | undefined): string {
  return interesse && interesse in LEAD_INTERESSE_ROTULO ? LEAD_INTERESSE_ROTULO[interesse as LeadInteresse] : "Não informado";
}

/**
 * Rótulo do FGTS na ficha. Sem a resposta gravada, usa o que já existia no cadastro só para LER (saldo do FGTS informado);
 * nada é gravado a partir disso.
 */
export function leadFgtsRotulo(lead: { fgts?: boolean | null; fgtsAmount?: string | number | null }): string {
  if (lead.fgts === true) return "Sim";
  if (lead.fgts === false) return "Não";
  return Number(lead.fgtsAmount ?? 0) > 0 ? "Sim (saldo informado)" : "Não informado";
}
