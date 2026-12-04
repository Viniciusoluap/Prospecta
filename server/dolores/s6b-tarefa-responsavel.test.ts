// EPIC-033 S-6b (E5) — responsável da tarefa por ID (tarefas novas), aviso na tela quando o nome não casa com usuário ativo, e o
// escalonamento do follow-up sem nome fixo no código. Rodar com TZ=UTC. Dados fictícios.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../db.js", async orig => ({ ...(await orig<typeof import("../db.js")>()), getDb: vi.fn() }));

import { eq } from "drizzle-orm";
import { tasks } from "../../drizzle/schema.js";
import * as dbm from "../db.js";
import { getDb } from "../db.js";
import { appRouter } from "../routers.js";
import { coletarItensPorColaborador } from "./cobrancas-automaticas.js";
import { criarTarefaDeEscalonamento, responsavelDoEscalonamento } from "../follow-up-scheduler.js";
import { responsavelSemUsuario } from "../../shared/tarefa-responsavel.js";
import { CENARIO, criarBanco } from "./testes-banco.js";

let banco: Awaited<ReturnType<typeof criarBanco>>;
beforeEach(async () => {
  banco = await criarBanco();
  vi.mocked(getDb).mockReturnValue(banco.db as never);
  await banco.pg.exec(CENARIO); // usuários: 1 = admin, 2 = colaboradora ativa
});
afterEach(() => vi.restoreAllMocks());

const tarefa = async (titulo: string, nome: string, userId: number | null) =>
  (await banco.pg.query<{ id: number }>(`INSERT INTO tasks (title, assigned_to, assigned_user_id, status, due_at) VALUES ($1, $2, $3, 'pending', '2026-12-01 12:00') RETURNING id`, [titulo, nome, userId])).rows[0].id;
const chavesDoColaborador = async (agora: Date) => (await coletarItensPorColaborador(agora)).flatMap(c => c.itens.map(i => `${c.colaborador.id}:${i.chave}`));

describe("E5 — cobrança automática usa o id do responsável quando ele existe", () => {
  it("nome antigo que não casa, mas com o id da colaboradora → cobrada dela; id de outra pessoa (admin) → ninguém; sem id e nome sem cadastro → ninguém", async () => {
    const renomeada = await tarefa("Ligar para o cliente A", "Nome Antigo Da Colaboradora", 2);
    const doAdmin = await tarefa("Conferir contrato B", "Bianca Souza", 1);
    const orfa = await tarefa("Revisar proposta C", "Fulano Sem Cadastro", null);
    const chaves = await chavesDoColaborador(new Date("2026-12-04T12:00:00Z"));
    expect(chaves).toContain(`2:tarefa:${renomeada}`);
    expect(chaves.some(c => c.endsWith(`tarefa:${doAdmin}`))).toBe(false);
    expect(chaves.some(c => c.endsWith(`tarefa:${orfa}`))).toBe(false);
  });
});

describe("E5 — aviso de responsável sem usuário ativo", () => {
  const ativos = [{ id: 1, name: "Vinícius Admin" }, { id: 2, name: "Bianca Souza" }];
  it("função pura: id ativo ou nome que casa com UM ativo → sem aviso; nome sem cadastro, vazio, ambíguo ou id inativo → aviso", () => {
    expect(responsavelSemUsuario({ assignedTo: "bianca  souza", assignedUserId: null }, ativos)).toBe(false);
    expect(responsavelSemUsuario({ assignedTo: "Outro nome", assignedUserId: 2 }, ativos)).toBe(false);
    expect(responsavelSemUsuario({ assignedTo: "Fulano Sem Cadastro" }, ativos)).toBe(true);
    expect(responsavelSemUsuario({ assignedTo: "Sem responsável" }, ativos)).toBe(true);
    expect(responsavelSemUsuario({ assignedTo: "" }, ativos)).toBe(true);
    expect(responsavelSemUsuario({ assignedTo: "Bianca Souza", assignedUserId: 99 }, ativos)).toBe(true);
    expect(responsavelSemUsuario({ assignedTo: "Bianca Souza" }, [...ativos, { id: 3, name: "Bianca Souza" }])).toBe(true);
  });

  it("tasks.list marca as tarefas; tasks.create e tasks.update gravam o id junto com o nome", async () => {
    // As funções de db.ts chamam o getDb interno (não o simulado): aqui elas recebem o banco em memória.
    const orig = { ativos: dbm.getActiveUserNames, porId: dbm.getAssignableUserById, criar: dbm.createTask };
    vi.spyOn(dbm, "getAllTasks").mockImplementation(async () => banco.db.select().from(tasks) as never);
    vi.spyOn(dbm, "getActiveUserNames").mockImplementation(() => orig.ativos(banco.db as never));
    vi.spyOn(dbm, "getAssignableUserById").mockImplementation(id => orig.porId(id, banco.db as never));
    vi.spyOn(dbm, "createTask").mockImplementation(d => orig.criar(d, banco.db as never));
    vi.spyOn(dbm, "getTaskById").mockImplementation(async id => (await banco.db.select().from(tasks).where(eq(tasks.id, id)))[0] as never);
    vi.spyOn(dbm, "updateTask").mockImplementation(async (id, d) => { await banco.db.update(tasks).set(d).where(eq(tasks.id, id)); });
    const caller = appRouter.createCaller({ user: { id: 1, role: "admin", active: true, permissions: null, name: "Admin" }, req: { headers: {} }, res: { clearCookie: vi.fn() } } as never);
    const boa = await tarefa("Tarefa boa", "Bianca Souza", null);
    const ruim = await tarefa("Tarefa órfã", "Fulano Sem Cadastro", null);
    const lista = await caller.tasks.list();
    expect(lista.find(t => t.id === boa)!.responsavelSemUsuario).toBe(false);
    expect(lista.find(t => t.id === ruim)!.responsavelSemUsuario).toBe(true);
    const criada = await caller.tasks.create({ title: "Nova tarefa", assignedTo: 2 });
    expect(criada).toMatchObject({ assignedTo: "Bianca Souza", assignedUserId: 2 });
    await caller.tasks.update({ id: ruim, assignedTo: 2 });
    const [r] = (await banco.pg.query<{ assigned_to: string; assigned_user_id: number }>(`SELECT assigned_to, assigned_user_id FROM tasks WHERE id = $1`, [ruim])).rows;
    expect(r).toEqual({ assigned_to: "Bianca Souza", assigned_user_id: 2 });
    expect((await caller.tasks.list()).find(t => t.id === ruim)!.responsavelSemUsuario).toBe(false);
  });
});

describe("Follow-up: escalonamento sem nome fixo no código", () => {
  it("vai para o administrador ativo cadastrado (por id), vinculado ao lead; sem admin ativo, nada é criado", async () => {
    expect(await responsavelDoEscalonamento()).toMatchObject({ id: 1 });
    expect(await criarTarefaDeEscalonamento(1, "Lead Fictício")).toBe(true);
    const [t] = (await banco.pg.query<Record<string, unknown>>(`SELECT assigned_to, assigned_user_id, related_type, related_id, priority FROM tasks WHERE title LIKE 'ESCALONAMENTO%'`)).rows;
    expect(t).toEqual({ assigned_to: "Vinícius Admin", assigned_user_id: 1, related_type: "lead", related_id: 1, priority: "critical" });
    await banco.pg.exec(`UPDATE users SET active = false WHERE role = 'admin'`);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await criarTarefaDeEscalonamento(1, "Lead Fictício")).toBe(false);
    expect((await banco.pg.query(`SELECT 1 FROM tasks WHERE title LIKE 'ESCALONAMENTO%'`)).rows).toHaveLength(1);
  });
});
