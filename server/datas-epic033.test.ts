import { afterEach, describe, expect, it, vi } from "vitest";
import * as db from "./db.js";
import { appRouter } from "./routers.js";

// EPIC-033 S-3 — datas e horas nos pontos corrigidos. Rodar com TZ=UTC (como na Vercel).
const admin = () => appRouter.createCaller({ user: { id: 99, role: "admin", active: true }, req: {}, res: {} } as never);

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("B1 — tarefas: hora digitada é hora de Imperatriz", () => {
  it("editar com 14:00 grava 17:00Z (não 14:00Z, que a tela mostraria como 11:00)", async () => {
    vi.spyOn(db, "getTaskById").mockResolvedValue({ id: 7 } as never);
    const update = vi.spyOn(db, "updateTask").mockResolvedValue(undefined);
    await admin().tasks.update({ id: 7, dueAt: "2026-12-03T14:00" });
    expect((update.mock.calls[0][1] as { dueAt: Date }).dueAt.toISOString()).toBe("2026-12-03T17:00:00.000Z");
  });
  it("22:00 de 10/12 continua 10/12 (01:00Z de 11/12) e ISO com fuso é respeitado", async () => {
    vi.spyOn(db, "getTaskById").mockResolvedValue({ id: 7 } as never);
    const update = vi.spyOn(db, "updateTask").mockResolvedValue(undefined);
    await admin().tasks.update({ id: 7, dueAt: "2026-12-10T22:00" });
    await admin().tasks.update({ id: 7, dueAt: "2026-12-10T22:00:00.000Z" });
    await admin().tasks.update({ id: 7, dueAt: null });
    expect((update.mock.calls[0][1] as { dueAt: Date }).dueAt.toISOString()).toBe("2026-12-11T01:00:00.000Z");
    expect((update.mock.calls[1][1] as { dueAt: Date }).dueAt.toISOString()).toBe("2026-12-10T22:00:00.000Z");
    expect((update.mock.calls[2][1] as { dueAt: Date | null }).dueAt).toBeNull();
  });
  it("criar com texto sem fuso também usa Imperatriz; texto inválido é recusado", async () => {
    vi.spyOn(db, "getAssignableUserById").mockResolvedValue({ id: 12, name: "Responsável Teste" } as never);
    const create = vi.spyOn(db, "createTask").mockResolvedValue({ id: 4 } as never);
    await admin().tasks.create({ title: "Conferir contrato", assignedTo: 12, dueAt: "2026-12-03T14:00" });
    expect((create.mock.calls[0][0] as { dueAt: Date }).dueAt.toISOString()).toBe("2026-12-03T17:00:00.000Z");
    vi.spyOn(db, "getTaskById").mockResolvedValue({ id: 7 } as never);
    const update = vi.spyOn(db, "updateTask").mockResolvedValue(undefined);
    await expect(admin().tasks.update({ id: 7, dueAt: "amanhã" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(update).not.toHaveBeenCalled();
  });
});

describe("B3 — BPO: vencimento é data só dia", async () => {
  const { filtrarLancamentosLote } = await import("@shared/financeiro/bpo-lote");
  const { situacaoDoLancamento } = await import("@shared/financeiro/bpo-asaas");
  const NOITE = new Date("2026-12-11T00:30:00Z"); // 21h30 de 10/12 em Imperatriz
  const MANHA = new Date("2026-12-10T11:00:00Z"); // 08h de 10/12
  const lanc = (vencimento: string, extra: Record<string, unknown> = {}) => ({
    id: 1, tipo: "honorario", descricao: "Teste", valor: "100.00", competencia: "2026-12", pago: false,
    valorRecebido: "0", clienteId: 1, clienteNome: "Cliente Fictício", categoriaOperacional: null, vinculoOperacionalId: null,
    centroCustos: null, vencimento, ...extra,
  });

  it("no próprio dia do vencimento continua em Pendentes (manual 00:00Z e Conta Azul 12:00Z)", () => {
    for (const agora of [MANHA, NOITE]) {
      for (const v of ["2026-12-10T00:00:00.000Z", "2026-12-10T12:00:00.000Z"]) {
        expect(filtrarLancamentosLote([lanc(v)] as never[], { status: "vencidas" }, agora)).toHaveLength(0);
        expect(filtrarLancamentosLote([lanc(v)] as never[], { status: "pendentes" }, agora)).toHaveLength(1);
        expect(situacaoDoLancamento({ pago: false, vencimento: new Date(v) }, agora)).toBe("aberto");
      }
    }
  });
  it("no dia seguinte vira Vencida", () => {
    const amanha = new Date("2026-12-11T11:00:00Z");
    expect(filtrarLancamentosLote([lanc("2026-12-10T12:00:00.000Z")] as never[], { status: "vencidas" }, amanha)).toHaveLength(1);
    expect(situacaoDoLancamento({ pago: false, vencimento: "2026-12-10" }, amanha)).toBe("vencido");
    expect(situacaoDoLancamento({ pago: true, vencimento: "2026-12-01" }, amanha)).toBe("pago");
  });

  it("criar lançamento grava o vencimento ao meio-dia UTC (não meia-noite) e recusa data inválida", async () => {
    let gravado: Record<string, unknown> | null = null;
    const cadeia = {
      values: (v: Record<string, unknown>) => { gravado = v; return cadeia; },
      onConflictDoNothing: () => cadeia,
      returning: async () => [{ id: 1, ...gravado }],
    };
    vi.spyOn(db, "getDb").mockReturnValue({ insert: () => cadeia } as never);
    const base = { requestKey: "11111111-1111-4111-8111-111111111111", tipo: "despesa" as const, descricao: "Tarifa", valor: 10,
      competencia: "2026-12", categoriaOperacional: "tarifas_bancarias", clienteNomeLivre: "Fornecedor Fictício" };
    await admin().bpo.lancamentos.create({ ...base, vencimento: "2026-12-10" });
    expect((gravado!.vencimento as Date).toISOString()).toBe("2026-12-10T12:00:00.000Z");
    await expect(admin().bpo.lancamentos.create({ ...base, vencimento: "10/12/2026" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("B7 — 'hoje' depois das 21h e foto no PDF", async () => {
  const { dataBR, dataInstanteBR } = await import("@shared/relatorio-obra");
  const { hojeIso, dadosPlsPadrao } = await import("@shared/medicao-caixa");
  const { hojeImperatriz } = await import("@shared/datas");
  it("foto tirada às 22h de 10/12 sai com 10/12 (o PDF e o Excel usam a mesma função)", () => {
    const foto = "2026-12-11T01:00:00.000Z";
    expect(dataInstanteBR(foto)).toBe("10/12/2026");
    expect(dataInstanteBR(null)).toBe("Não informado");
    expect(dataBR("2026-12-10T00:00:00.000Z")).toBe("10/12/2026"); // data só dia continua em UTC
  });
  it("campos que vêm com hoje: às 21h30 continua o mesmo dia (PLS e formulários)", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-11T00:30:00Z") });
    expect(hojeImperatriz()).toBe("2026-12-10");
    expect(hojeIso()).toBe("2026-12-10");
    expect(dadosPlsPadrao().dataLevantamento).toBe("2026-12-10");
  });
});

describe("suspeito S1 — início do mês dos relatórios em Imperatriz", async () => {
  const { monthsAgo, buildComissoesExportNovas, montarDreMensal } = await import("./relatorios-router.js");
  it("1º do mês à 00:00 de Imperatriz (03:00Z), também às 21h30 do último dia do mês", () => {
    expect(monthsAgo(0, new Date("2026-12-10T12:00:00Z")).toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(monthsAgo(11, new Date("2026-12-10T12:00:00Z")).toISOString()).toBe("2026-01-01T03:00:00.000Z");
    // 21h30 de 30/11 em Imperatriz = 00h30Z de 01/12: ainda é novembro
    expect(monthsAgo(0, new Date("2026-12-01T00:30:00Z")).toISOString()).toBe("2026-11-01T03:00:00.000Z");
  });
  it("comissão paga às 22h de 30/11 entra em 30/11 (não 01/12) e no DRE de novembro", () => {
    const pagaNoite = new Date("2026-12-01T01:00:00Z");
    const [linha] = buildComissoesExportNovas([{ brokerName: "Corretor Fictício", beneficiary: "corretor", property: "Lote 1", amount: "100", status: "paga", dueDate: pagaNoite, paidAt: pagaNoite }]);
    expect(linha.data).toBe("2026-11-30");
  });
  it("Codex #360: transação paga é data só dia — 01/11 (meia-noite ou meio-dia UTC) cai em novembro no DRE", () => {
    expect(montarDreMensal([{ competency: null, paidAt: new Date("2026-11-01T00:00:00Z"), type: "income", amount: "100" }])[0].mes).toBe("2026-11");
    expect(montarDreMensal([{ competency: null, paidAt: new Date("2026-11-30T12:00:00Z"), type: "income", amount: "100" }])[0].mes).toBe("2026-11");
  });
});

describe("QA I-1/N-8 — período dos Relatórios", async () => {
  const { periodoDoRelatorio } = await import("./relatorios-router.js");
  const { limiteDoPeriodo } = await import("@shared/datas");
  const OITO_DA_MANHA = new Date("2026-12-10T11:00:00Z");
  it("padrão vai até o fim de hoje em Imperatriz: o quitado hoje (12:00Z) entra às 08h", () => {
    const p = periodoDoRelatorio({}, OITO_DA_MANHA);
    expect(p.to.toISOString()).toBe("2026-12-11T02:59:59.999Z");
    expect(new Date("2026-12-10T12:00:00Z") <= p.to).toBe(true);
    expect(p.from.toISOString()).toBe("2026-01-01T03:00:00.000Z");
    expect(p.periodo).toEqual({ de: "2026-01-01", ate: "2026-12-10" });
  });
  it("dia escolhido na tela vale inteiro, inclusive o último", () => {
    const p = periodoDoRelatorio({ from: "2026-11-01", to: "2026-11-30" }, OITO_DA_MANHA);
    expect(p.from.toISOString()).toBe("2026-11-01T03:00:00.000Z");
    expect(p.to.toISOString()).toBe("2026-12-01T02:59:59.999Z");
    expect(new Date("2026-11-30T12:00:00Z") <= p.to).toBe(true);
    expect(p.periodo).toEqual({ de: "2026-11-01", ate: "2026-11-30" });
  });
  it("instante ISO é respeitado; texto inválido lança erro (o router devolve BAD_REQUEST)", () => {
    expect(limiteDoPeriodo("2026-11-30T15:00:00.000Z", "fim", OITO_DA_MANHA).instante.toISOString()).toBe("2026-11-30T15:00:00.000Z");
    expect(() => periodoDoRelatorio({ to: "30/11/2026" }, OITO_DA_MANHA)).toThrow();
  });
});

describe("QA N-5 — data inválida de avaliação é recusada", () => {
  it("update com vistoria/prazo inválidos → BAD_REQUEST, sem gravar", async () => {
    vi.spyOn(db, "getAvaliacaoById").mockResolvedValue({ id: 1, leadId: null } as never);
    const update = vi.spyOn(db, "updateAvaliacao").mockResolvedValue(undefined as never);
    await expect(admin().avaliacoes.update({ id: 1, prazoEntrega: "30/11/2026" } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(admin().avaliacoes.update({ id: 1, dataVistoria: "lixo" } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(update).not.toHaveBeenCalled();
    await admin().avaliacoes.update({ id: 1, prazoEntrega: "2026-11-30" } as never);
    expect((update.mock.calls[0][1] as { prazoEntrega: Date }).prazoEntrega.toISOString()).toBe("2026-11-30T12:00:00.000Z");
  });
});

describe("EPIC-033 S-3 — Codex #360: faixaDosDiasSemFuso", () => {
  it("instantes de Imperatriz viram o dia UTC inteiro de cada ponta", async () => {
    const { faixaDosDiasSemFuso, inicioDoDiaImperatriz, fimDoDiaImperatriz } = await import("../shared/datas.js");
    const f = faixaDosDiasSemFuso(inicioDoDiaImperatriz("2026-11-01"), fimDoDiaImperatriz("2026-11-30"));
    expect(f.de.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(f.ate.toISOString()).toBe("2026-11-30T23:59:59.999Z");
  });
});
