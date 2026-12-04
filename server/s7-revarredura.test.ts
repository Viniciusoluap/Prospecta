/**
 * EPIC-033 S-7a — correções da revarredura final (04/12/2026). Sem dado pessoal real.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("./_core/email-smtp.js", async orig => ({
  ...(await orig<typeof import("./_core/email-smtp.js")>()),
  sendEmail: vi.fn(async () => ({ success: true })),
  notifyAdminByEmail: vi.fn(async () => undefined),
}));
vi.mock("./_core/notification.js", () => ({ notifyOwner: vi.fn(async () => true) }));

import * as consentimento from "./consentimento.js";
import { appRouter } from "./routers.js";
import { periodoDoRelatorio } from "./relatorios-router.js";
import { dataSemFusoParaGravar, formatarDiaSemFuso } from "../shared/datas.js";
import { parseNumeroBR } from "../shared/numero-br.js";

const ctx = (user: Record<string, unknown> | null) =>
  ({ user, req: { headers: {}, socket: { remoteAddress: "200.9.9.9" } }, res: { clearCookie: vi.fn() } }) as never;
const caller = (user: Record<string, unknown> | null) => appRouter.createCaller(ctx(user));
const CORRETOR = { id: 3, role: "corretor", active: true, permissions: null };
const EMPREITEIRO = { id: 4, role: "empreiteiro", active: true, permissions: null };
const ler = (p: string) => readFileSync(p, "utf8");

describe("S-7a — datas (revarredura NOVO-1 a NOVO-3)", () => {
  it("Relatórios: a tela manda o texto do campo e o período é o dia inteiro de Imperatriz", () => {
    const tela = ler("client/src/pages/admin/AdminRelatorios.tsx");
    expect(tela).not.toContain("new Date(e.target.value).toISOString()");
    const p = periodoDoRelatorio({ from: "2026-12-10", to: "2026-12-10" });
    expect(p.periodo).toEqual({ de: "2026-12-10", ate: "2026-12-10" });
    expect(p.from.toISOString()).toBe("2026-12-10T03:00:00.000Z");
    expect(p.to.toISOString()).toBe("2026-12-11T02:59:59.999Z");
  });

  it("Medições: data prevista gravada ao meio-dia UTC e mostrada no mesmo dia (antigas à meia-noite UTC também)", () => {
    const tela = ler("client/src/pages/admin/AdminObraMedicoes.tsx");
    expect(tela).not.toMatch(/new Date\(newMed\.dataPrevista\)/);
    expect(tela).not.toContain("toLocaleDateString");
    expect(dataSemFusoParaGravar("2026-12-10")!.toISOString()).toBe("2026-12-10T12:00:00.000Z");
    expect(formatarDiaSemFuso(new Date("2026-12-10T00:00:00Z"))).toBe("10/12/2026");
    expect(formatarDiaSemFuso(new Date("2026-12-10T12:00:00Z"))).toBe("10/12/2026");
  });

  it("Portal: previsão da obra é só dia (sem hora e sem fuso do navegador)", () => {
    const tela = ler("client/src/pages/Portal.tsx");
    expect(tela).toContain("formatarDiaSemFuso(work.data.project.estimatedEndDate");
    expect(tela).not.toContain("date(work.data.project.estimatedEndDate)");
  });
});

describe("S-7a — valores e campos apagados (revarredura contrato N2 e N3)", () => {
  it("Medições: '45.000,00' vira R$ 45.000,00 (e não R$ 45,00)", () => {
    const tela = ler("client/src/pages/admin/AdminObraMedicoes.tsx");
    expect(tela).not.toMatch(/parseFloat\((transferValue|payAmount|newMed\.valorCef)\)/);
    expect(Math.round(parseNumeroBR("45.000,00") * 100)).toBe(4_500_000);
    expect(Math.round(parseNumeroBR("45000.5") * 100)).toBe(4_500_050);
  });

  it("Avaliação: área, quartos, valor, CPF e e-mail apagados vão como null e o servidor aceita", () => {
    const tela = ler("client/src/pages/admin/AdminAvaliacaoEditar.tsx");
    for (const campo of ["clienteCpf", "clienteEmail", "areaConstruida", "areaTerreno", "quartos", "banheiros", "vagas", "valorServico"]) {
      expect(tela).toMatch(new RegExp(`${campo}: [^\\n]*null,`));
    }
    const entrada = (appRouter._def.procedures as Record<string, { _def: { inputs: { parse: (v: unknown) => unknown }[] } }>)["avaliacoes.update"]._def.inputs[0];
    expect(() => entrada.parse({ id: 1, areaConstruida: null, quartos: null, valorServico: null, clienteCpf: null, clienteEmail: null })).not.toThrow();
  });
});

describe("S-7a — segurança (revarredura N2 a N5)", () => {
  it("N4: comprar bilhete ou UTEF exige conta de cliente (antes de qualquer cobrança no Asaas)", async () => {
    vi.spyOn(consentimento, "exigirTermoNoServidor").mockResolvedValue(undefined);
    for (const u of [CORRETOR, EMPREITEIRO]) {
      await expect(caller(u).tickets.purchase({ drawId: 1, quantity: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller(u).utef.purchase({ amount: 10 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("N5: formulários públicos recusam campo maior que a coluna, antes de gravar", async () => {
    const longo = "a".repeat(5001);
    await expect(caller(null).budgetRequests.create({ name: "Teste", email: "teste@exemplo.com", message: longo })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller(null).leads.createPublic({ name: "Teste", phone: "99999999", sourceChannel: "site_contato", notes: longo })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller(null).leads.createPublic({ name: "a".repeat(256), phone: "99999999", sourceChannel: "site_contato" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("N3: o cron lead-card-due usa o conferidor de tempo constante dos outros crons", () => {
    const api = ler("api/index.ts");
    const trecho = api.slice(api.indexOf('"/api/cron/lead-card-due"'), api.indexOf('"/api/cron/lead-card-due"') + 400);
    expect(trecho).toContain("cronAutorizado(req.headers.authorization)");
    expect(trecho).not.toContain("!== `Bearer");
  });

  it("N2: nenhum log do servidor manda o objeto de erro cru (vai por erroParaLog, sem consulta e parâmetros)", () => {
    const arquivos: string[] = [];
    const varrer = (dir: string) => {
      for (const nome of readdirSync(dir)) {
        const p = join(dir, nome);
        if (statSync(p).isDirectory()) { if (nome !== "node_modules") varrer(p); continue; }
        if (p.endsWith(".ts") && !p.endsWith(".test.ts") && !p.endsWith("seed-prospecta.ts")) arquivos.push(p);
      }
    };
    varrer("server"); varrer("api");
    const crus = arquivos.flatMap(p => ler(p).split("\n").map((l, i) => ({ p, i: i + 1, l }))
      .filter(({ l }) => /console\.(error|warn|log)\([^)\n]*, (e|err|error|erro)\);/.test(l)));
    expect(crus.map(c => `${c.p}:${c.i}`)).toEqual([]);
  });
});
