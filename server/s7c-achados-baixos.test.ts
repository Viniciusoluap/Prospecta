/**
 * EPIC-033 S-7c — achados de severidade baixa da revarredura final (04/12/2026). Sem dado pessoal real.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatarDataHoraImperatriz, vencimentoEmDiasImperatriz } from "../shared/datas.js";
import { FILTROS_OBRAS_VAZIOS, filtrarObras, type ObraFiltravel } from "../shared/obras-filtro.js";
import { notaProcessoExcluido } from "../shared/incorporacao/projeto-sincronizacao.js";
import { MAX_NOVAS_TENTATIVAS, repetirSalvoAcessoNegado } from "../shared/consulta-retry.js";

const ler = (p: string) => readFileSync(p, "utf8");

describe("S-7c — tela", () => {
  it("NOVO-3: o sino só busca notificações depois do aceite do termo", () => {
    const nav = ler("client/src/components/Navbar.tsx");
    const sino = nav.slice(nav.indexOf("function NotificationBell()"));
    expect(sino).toContain("trpc.consentimento.minhaSituacao.useQuery");
    expect(sino).toContain("const termoEmDia = situacaoDoTermo?.pedir === false;");
    const consultas = sino.match(/notifications\.getUnread(Count)?\.useQuery\([\s\S]*?\}\s*\)/g) ?? [];
    expect(consultas).toHaveLength(2);
    for (const c of consultas) expect(c).toContain("enabled: termoEmDia");
  });

  it("NOVO-4: a ficha do lead só consulta o BPO com o módulo (admin ou colaborador com bpo)", () => {
    const ficha = ler("client/src/pages/admin/AdminLeadDetail.tsx");
    expect(ficha).toMatch(/podeAcessarModulo\([\s\S]*?"bpo",?\s*\)/);
    expect(ficha).toContain("resumoPorLead.useQuery({ leadId }, { enabled: !!leadId && podeVerBpo, retry: false })");
  });

  it("NOVO-5: FORBIDDEN e NOT_FOUND não repetem; outros erros repetem até o limite", () => {
    expect(repetirSalvoAcessoNegado(0, { data: { code: "FORBIDDEN" } })).toBe(false);
    expect(repetirSalvoAcessoNegado(0, { data: { code: "NOT_FOUND" } })).toBe(false);
    expect(repetirSalvoAcessoNegado(0, { data: { code: "INTERNAL_SERVER_ERROR" } })).toBe(true);
    expect(repetirSalvoAcessoNegado(0, new Error("rede"))).toBe(true);
    expect(repetirSalvoAcessoNegado(0, null)).toBe(true);
    expect(repetirSalvoAcessoNegado(MAX_NOVAS_TENTATIVAS, new Error("rede"))).toBe(false);
    const tela = ler("client/src/pages/ObraDetalhes.tsx");
    expect(tela).toMatch(/getProjectDetails\.useQuery\([\s\S]*?retry: repetirSalvoAcessoNegado/);
  });

  it("NOVO-6: Agenda mostra \"dd/mm/aaaa HH:mm\" em Imperatriz, sem segundos", () => {
    expect(formatarDataHoraImperatriz("2026-12-10T17:30:45Z")).toBe("10/12/2026 14:30");
    const agenda = ler("client/src/pages/admin/AdminAgenda.tsx");
    expect(agenda).not.toMatch(/\bdateTime\(/);
    expect(agenda.match(/formatarDataHoraImperatriz\(/g)?.length).toBe(2);
  });

  it("N-6: prazo inválido ao criar tarefa vira aviso (toast), não erro no clique", () => {
    const tela = ler("client/src/pages/admin/AdminTarefas.tsx");
    expect(tela).toMatch(/try \{ dueAt = instanteDeCampoDataHora\(form\.dueAt\); \}\s*catch \{ toast\.error\([^)]*\); return; \}/);
    expect(tela).not.toContain("dueAt: instanteDeCampoDataHora(form.dueAt)");
  });
});

describe("S-7c — datas", () => {
  const obra = (id: number, criadoEm: string): ObraFiltravel =>
    ({ id, codigo: `#${id}`, nome: `Obra ${id}`, cliente: "Cliente Teste", status: "in_progress", responsaveis: [], criadoEm, inicio: "2026-12-11", fim: "2026-12-11" });
  const ids = (r: ObraFiltravel[]) => r.map(o => o.id);

  it("NOVO-4: filtro criado de/até usa o dia de Imperatriz; início/fim seguem sem fuso", () => {
    // 22h de 10/12 em Imperatriz = 01h de 11/12 UTC.
    const obras = [obra(1, "2026-12-11T01:00:00Z"), obra(2, "2026-12-11T12:00:00Z")];
    expect(ids(filtrarObras(obras, { ...FILTROS_OBRAS_VAZIOS, criadoDe: "2026-12-10", criadoAte: "2026-12-10" }))).toEqual([1]);
    expect(ids(filtrarObras(obras, { ...FILTROS_OBRAS_VAZIOS, criadoDe: "2026-12-11", criadoAte: "2026-12-11" }))).toEqual([2]);
    expect(ids(filtrarObras(obras, { ...FILTROS_OBRAS_VAZIOS, periodoDe: "2026-12-11", periodoAte: "2026-12-11" })).sort()).toEqual([1, 2]);
  });

  it("NOVO-5: \"excluído em\" usa o dia de Imperatriz", () => {
    expect(notaProcessoExcluido(null, new Date("2026-12-11T01:30:00Z"))).toContain("na Incorporação em 10/12/2026;");
    expect(notaProcessoExcluido("nota antiga", new Date("2026-12-10T15:00:00Z"))).toBe(
      "nota antiga\nProcesso de aprovação excluído na Incorporação em 10/12/2026; projeto arquivado como cancelado.",
    );
  });

  it("NOVO-6 / N-4: vencimento Asaas conta do dia de Imperatriz, em AAAA-MM-DD", () => {
    // 22h de 10/12 em Imperatriz: amanhã é 11/12 (antes saía 12/12) e +3 dias é 13/12 (antes 14/12).
    const noite = new Date("2026-12-11T01:00:00Z");
    expect(vencimentoEmDiasImperatriz(1, noite)).toBe("2026-12-11");
    expect(vencimentoEmDiasImperatriz(3, noite)).toBe("2026-12-13");
    expect(vencimentoEmDiasImperatriz(1, new Date("2026-12-31T15:00:00Z"))).toBe("2027-01-01");
    const base = ler("server/maquete-3d/base.ts");
    expect(base).toContain("const vencimento = vencimentoEmDiasImperatriz(3, agora());");
    const rotas = ler("server/routers.ts");
    expect(rotas.match(/const dueDateStr = vencimentoEmDiasImperatriz\(1\);/g)).toHaveLength(2);
    expect(rotas).not.toContain("new Date(Date.now() + 24 * 60 * 60 * 1000)");
  });
});
