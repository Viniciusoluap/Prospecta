/**
 * EPIC-033 S-4 — C5 (FGTS e Interesse como colunas reais, migração 0179), C6 (campo apagado na tela grava NULL) e C8 (autor
 * da linha do tempo do lead = usuário logado). PGlite com tabelas geradas do schema; dados sintéticos.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

// As funções de db.ts chamam o getDb interno: o driver da produção (neon-http) é trocado pelo PGlite do teste (mesmo padrão
// de server/dolores/notas-obra.test.ts).
const atual = vi.hoisted(() => ({ db: null as any }));
vi.mock("drizzle-orm/neon-http", async orig => ({
  ...(await orig<any>()),
  drizzle: () => new Proxy({}, { get: (_t, k) => { const v = atual.db[k]; return typeof v === "function" ? v.bind(atual.db) : v; }, set: () => true }),
}));
process.env.DATABASE_URL = process.env.DATABASE_URL || "postgresql://u:p@127.0.0.1:1/teste";

import { appRouter, autorDaAtividade } from "./routers.js";
import { criarBancoS4 } from "./__fixtures__/s4-banco.js";
import { leadFgtsRotulo, leadInteresseRotulo } from "../shared/lead-fgts-interesse.js";
import { montarDadosCrmObra } from "../shared/obra-crm.js";

vi.mock("./lead-services-router.js", async importOriginal => ({
  ...(await importOriginal<typeof import("./lead-services-router.js")>()),
  linkRecordToLead: vi.fn().mockResolvedValue("linked"),
}));

afterEach(() => vi.restoreAllMocks());

const MIGRACAO_0179 = readFileSync(new URL("../drizzle/0179_leads_fgts_interesse.sql", import.meta.url), "utf8");
const admin = { id: 7, role: "admin", active: true, permissions: null, name: "Pessoa Logada" };
const caller = (user: Record<string, unknown> = admin) =>
  appRouter.createCaller({ user, req: { headers: {} }, res: { clearCookie: vi.fn() } } as never);
const TABELAS = ["users", "leads", "leadServices", "leadActivities", "leadDocuments", "leadFollowUps", "financiamentos", "constructionProjects", "brokerProfiles", "imoveis", "avaliacoes"];

async function banco() {
  const { pg, db: banco } = await criarBancoS4(TABELAS);
  // O driver de produção (neon-http) tem batch; no PGlite, as consultas rodam em sequência.
  atual.db = Object.assign(Object.create(Object.getPrototypeOf(banco)), banco, { batch: async (qs: Promise<unknown>[]) => { const r = []; for (const q of qs) r.push(await q); return r; } });
  await pg.exec(MIGRACAO_0179); // idempotente sobre as colunas que o schema já criou
  await pg.exec(`INSERT INTO leads (id, name, phone, simulation_value, approved_value, fgts_amount) VALUES (1, 'Lead Teste', '0', 150000, 120000, 5000); SELECT setval('leads_id_seq', 100);`);
  await pg.exec(`INSERT INTO financiamentos (lead_id, cliente_nome, cliente_tel, valor_imovel, valor_financiado) VALUES (1, 'Lead Teste', '0', 150000, 120000)`);
  return pg;
}
const um = async (pg: Awaited<ReturnType<typeof banco>>, sql: string) => (await pg.query<Record<string, unknown>>(sql)).rows[0];

describe("C5: migração 0179 (aditiva e idempotente)", () => {
  it("cria fgts e interest sem mexer nas linhas existentes, aceita só os valores da tela e roda duas vezes", async () => {
    const { pg } = await criarBancoS4(["users", "leads"]);
    await pg.exec(`ALTER TABLE leads DROP COLUMN fgts; ALTER TABLE leads DROP COLUMN interest;`);
    await pg.exec(`INSERT INTO leads (id, name, phone) VALUES (1, 'Antes da migração', '0')`);
    await pg.exec(MIGRACAO_0179);
    await pg.exec(MIGRACAO_0179);
    expect(await um(pg, "SELECT fgts, interest, name FROM leads WHERE id = 1")).toEqual({ fgts: null, interest: null, name: "Antes da migração" });
    await pg.exec(`UPDATE leads SET fgts = true, interest = 'lot' WHERE id = 1`);
    await expect(pg.exec(`UPDATE leads SET interest = 'outro' WHERE id = 1`)).rejects.toThrow();
    // Consulta de contagem (só leitura) registrada na story para a produção:
    expect(await um(pg, "SELECT count(*) FILTER (WHERE fgts IS NULL)::int AS sem_fgts, count(*) FILTER (WHERE interest IS NULL)::int AS sem_interesse FROM leads"))
      .toEqual({ sem_fgts: 0, sem_interesse: 0 });
    await pg.close();
  }, 60_000);

  it("rótulos: gravado vence; sem resposta, o saldo do FGTS só é LIDO como pista", () => {
    expect(leadFgtsRotulo({ fgts: true })).toBe("Sim");
    expect(leadFgtsRotulo({ fgts: false, fgtsAmount: "5000" })).toBe("Não");
    expect(leadFgtsRotulo({ fgts: null, fgtsAmount: "5000.00" })).toBe("Sim (saldo informado)");
    expect(leadFgtsRotulo({ fgts: null, fgtsAmount: null })).toBe("Não informado");
    expect(leadInteresseRotulo("lot")).toBe("Lote");
    expect(leadInteresseRotulo(null)).toBe("Não informado");
  });
});

describe("C5 + C6: edição do lead", () => {
  it("FGTS e Interesse gravam e voltam; null apaga", async () => {
    const pg = await banco();
    const c = caller();
    await c.leads.update({ id: 1, fgts: true, interest: "construction" });
    expect(await um(pg, "SELECT fgts, interest FROM leads WHERE id = 1")).toEqual({ fgts: true, interest: "construction" });
    expect(await c.leads.getById({ id: 1 })).toMatchObject({ fgts: true, interest: "construction" });
    await c.leads.update({ id: 1, fgts: null, interest: null });
    expect(await um(pg, "SELECT fgts, interest FROM leads WHERE id = 1")).toEqual({ fgts: null, interest: null });
    await expect(c.leads.update({ id: 1, interest: "outro" as never })).rejects.toThrow();
    await pg.close();
  }, 60_000);

  it("VGV e valor aprovado apagados gravam NULL no lead, sem zerar o financiamento (NOT NULL)", async () => {
    const pg = await banco();
    await caller().leads.update({ id: 1, simulationValue: null, approvedValue: null });
    expect(await um(pg, "SELECT simulation_value, approved_value FROM leads WHERE id = 1")).toEqual({ simulation_value: null, approved_value: null });
    expect(await um(pg, "SELECT valor_imovel::float AS v, valor_financiado::float AS f FROM financiamentos WHERE lead_id = 1")).toEqual({ v: 150000, f: 120000 });
    // sem mandar o campo, nada muda
    await pg.exec("UPDATE leads SET simulation_value = 99 WHERE id = 1");
    await caller().leads.update({ id: 1, name: "Lead Teste" });
    expect(Number((await um(pg, "SELECT simulation_value FROM leads WHERE id = 1")).simulation_value)).toBe(99);
    await pg.close();
  }, 60_000);
});

describe("C6: imóvel, obra e avaliação", () => {
  it("imóvel: descrição, quartos, área, endereço, bairro e UF apagados gravam NULL", async () => {
    const pg = await banco();
    await pg.exec(`INSERT INTO imoveis (id, slug, titulo, descricao, tipo, preco, quartos, banheiros, vagas, area_m2, endereco, bairro, cidade, estado)
      VALUES (1, 'imovel-teste', 'Imóvel Teste', 'texto', 'casa', 100000, 3, 2, 1, 80, 'Rua Fictícia, 1', 'Bairro Fictício', 'Imperatriz', 'MA')`);
    await caller().imoveis.update({ id: 1, descricao: null, quartos: null, banheiros: null, vagas: null, areaM2: null, endereco: null, bairro: null, estado: null });
    expect(await um(pg, "SELECT descricao, quartos, banheiros, vagas, area_m2, endereco, bairro, estado, titulo FROM imoveis WHERE id = 1")).toEqual({
      descricao: null, quartos: null, banheiros: null, vagas: null, area_m2: null, endereco: null, bairro: null, estado: null, titulo: "Imóvel Teste",
    });
    await pg.close();
  }, 60_000);

  it("obra (DH-10): datas e área apagadas gravam NULL; sem mandar, ficam", async () => {
    const pg = await banco();
    await pg.exec(`INSERT INTO construction_projects (id, title, status, progress, total_area, start_date, estimated_end_date, actual_end_date)
      VALUES (1, 'Obra Teste', 'planning', 0, 70, '2026-12-01 12:00', '2027-06-01 12:00', '2027-07-01 12:00')`);
    await caller().construction.updateProject({ projectId: 1, title: "Obra Teste" });
    expect(await um(pg, "SELECT start_date IS NOT NULL AS tem FROM construction_projects WHERE id = 1")).toEqual({ tem: true });
    await caller().construction.updateProject({ projectId: 1, totalArea: null, startDate: null, estimatedEndDate: null, actualEndDate: null });
    expect(await um(pg, "SELECT total_area, start_date, estimated_end_date, actual_end_date FROM construction_projects WHERE id = 1"))
      .toEqual({ total_area: null, start_date: null, estimated_end_date: null, actual_end_date: null });
    await pg.close();
  }, 60_000);

  it("avaliação: vistoria e prazo apagados gravam NULL", async () => {
    const pg = await banco();
    await pg.exec(`INSERT INTO avaliacoes (id, numero, tipo, finalidade, cliente_nome, cliente_tel, endereco, bairro, cidade, estado, avaliador, data_vistoria, prazo_entrega)
      VALUES (1, 'AV-TESTE', 'residencial', 'venda', 'Cliente Fictício', '0', 'Rua Fictícia, 2', 'Bairro Fictício', 'Imperatriz', 'MA', 'Avaliador Fictício', '2026-12-10 12:00', '2026-12-20 12:00')`);
    await caller().avaliacoes.update({ id: 1, dataVistoria: null, prazoEntrega: null });
    expect(await um(pg, "SELECT data_vistoria, prazo_entrega FROM avaliacoes WHERE id = 1")).toEqual({ data_vistoria: null, prazo_entrega: null });
    await pg.close();
  }, 60_000);
});

describe("C8: autor da linha do tempo do lead", () => {
  it("criar lead e registrar atividade gravam o usuário logado, nunca o nome fixo; o enviado pela tela é ignorado", async () => {
    const pg = await banco();
    const c = caller();
    const criado = await c.leads.create({ name: "Lead Novo", phone: "0", sourceChannel: "teste" } as never);
    const id = (criado as { id?: number }).id ?? Number((await um(pg, "SELECT max(id) AS id FROM leads")).id);
    await c.leads.addActivity({ leadId: id, type: "note", description: "anotação", performedBy: "outra pessoa" });
    const autores = (await pg.query<{ performed_by: string }>(`SELECT performed_by FROM lead_activities WHERE lead_id = ${id} ORDER BY id`)).rows.map(r => r.performed_by);
    expect(autores).toEqual(["Pessoa Logada", "Pessoa Logada"]);
    expect(autorDaAtividade({ id: 3, name: "  " })).toBe("Usuário #3");
    await pg.close();
  }, 60_000);
});

describe("C8: \"Tipo de projeto\" da Nova Obra respeitado na edição", () => {
  it("o tipo digitado aparece ao lado da categoria do serviço do CRM; igual ou vazio não duplica", () => {
    const base = { leadName: "Cliente", brokerName: null, serviceType: "obra_cliente" };
    expect(montarDadosCrmObra({ ...base, projectTypeGravado: "Residencial" })).toMatchObject({ projectType: "Obra / reforma", tipoInformado: "Residencial" });
    expect(montarDadosCrmObra({ ...base, projectTypeGravado: "Obra / reforma" }).tipoInformado).toBeNull();
    expect(montarDadosCrmObra({ ...base, projectTypeGravado: "  " }).tipoInformado).toBeNull();
  });
});
