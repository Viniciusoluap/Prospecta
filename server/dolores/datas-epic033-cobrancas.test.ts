// EPIC-033 S-3 (B6) — a cobrança automática do colaborador trata o prazo da avaliação como data só dia
// (a mesma conta dos serviços do CRM): no próprio dia do prazo não cobra; no dia seguinte, "atrasado desde" o dia certo.
// Rodar com TZ=UTC (como na Vercel). Dados fictícios.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../db.js", async orig => ({ ...(await orig<typeof import("../db.js")>()), getDb: vi.fn() }));

import { getDb } from "../db.js";
import { coletarItensPorColaborador } from "./cobrancas-automaticas.js";
import { CENARIO, criarBanco } from "./testes-banco.js";

let banco: Awaited<ReturnType<typeof criarBanco>>;

const avaliacao = (numero: string, tipo: string, prazo: string) => `INSERT INTO avaliacoes
  (numero, tipo, finalidade, status, cliente_nome, cliente_tel, endereco, bairro, cidade, estado, avaliador, prazo_entrega)
  VALUES ('${numero}', '${tipo}', 'venda', 'solicitada', 'Cliente Fictício', '99900000000', 'Rua X, 1', 'Centro', 'Imperatriz', 'MA', 'Bianca Souza', '${prazo}')`;

beforeEach(async () => {
  banco = await criarBanco();
  vi.mocked(getDb).mockReturnValue(banco.db as never);
  await banco.pg.exec(CENARIO);
});

const itensDeAvaliacao = async (agora: Date) =>
  (await coletarItensPorColaborador(agora)).flatMap(c => c.itens).filter(i => i.fonte === "avaliacao");

describe("B6 — prazo de entrega da avaliação", () => {
  it("prazo hoje (gravado à meia-noite UTC ou ao meio-dia UTC): não cobra no próprio dia, nem às 08h nem às 21h30", async () => {
    await banco.pg.exec(`${avaliacao("AV-T1", "Prazo hoje antigo", "2026-12-10 00:00")}; ${avaliacao("AV-T2", "Prazo hoje novo", "2026-12-10 12:00")}`);
    expect(await itensDeAvaliacao(new Date("2026-12-10T11:00:00Z"))).toHaveLength(0);
    expect(await itensDeAvaliacao(new Date("2026-12-11T00:30:00Z"))).toHaveLength(0);
  });
  it("no dia seguinte cobra, com 'desde' no dia do prazo (não na véspera) e 1 dia de atraso", async () => {
    await banco.pg.exec(avaliacao("AV-T3", "Prazo ontem", "2026-12-10 00:00"));
    const itens = await itensDeAvaliacao(new Date("2026-12-11T11:00:00Z"));
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({ desde: "2026-12-10", dias: 1 });
  });
});
