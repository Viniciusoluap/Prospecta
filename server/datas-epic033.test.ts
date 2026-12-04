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
    expect(montarDreMensal([{ competency: null, paidAt: pagaNoite, type: "income", amount: "100" }])[0].mes).toBe("2026-11");
  });
});
