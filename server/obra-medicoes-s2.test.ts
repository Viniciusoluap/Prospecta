/**
 * EPIC-033 S-2 (C1) — medições da obra: a tabela obra_medicoes (migração 0178) e a lista que lia o formato do MySQL
 * (sempre vazia) e escondia erros num catch.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "fs";
import * as db from "./db.js";
import { appRouter } from "./routers.js";

afterEach(() => vi.restoreAllMocks());

const admin = { id: 1, role: "admin", active: true, permissions: null };
const caller = (user: Record<string, unknown>) =>
  appRouter.createCaller({ user, req: { headers: {} }, res: { clearCookie: vi.fn() } } as never);

async function bancoComMedicoes() {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const pg = new PGlite();
  await pg.exec(readFileSync(new URL("../drizzle/0178_obra_medicoes.sql", import.meta.url), "utf8"));
  vi.spyOn(db, "getDb").mockReturnValue(drizzle(pg) as never);
  return pg;
}

describe("C1: medições da obra no Postgres", () => {
  it("registrar, receber, repassar e pagar aparecem na lista, em ordem e só da obra pedida", async () => {
    const pg = await bancoComMedicoes();
    const c = caller(admin);
    await c.obraMedicoes.create({ projectId: 7, tipo: "pls", valorCef: 1000.5, notes: "primeira" });
    await c.obraMedicoes.create({ projectId: 7, tipo: "marco_30" });
    await c.obraMedicoes.create({ projectId: 8, tipo: "final" });
    const [a, b] = await c.obraMedicoes.list({ projectId: 7 });
    expect([a.tipo, b.tipo]).toEqual(["pls", "marco_30"]);
    expect(a.status).toBe("pending");
    expect(Number(a.valorCef)).toBe(1000.5);
    expect(a.notes).toBe("primeira");

    await c.obraMedicoes.confirmReceipt({ id: a.id, cefPaid: true });
    await c.obraMedicoes.confirmReceipt({ id: a.id, valorTransferido: 900 });
    await c.obraMedicoes.payContractor({ id: a.id, valorPagoEmpreiteiro: 800, empreiteiro: "Empreiteiro X" });
    const depois = (await c.obraMedicoes.list({ projectId: 7 }))[0];
    expect(depois.status).toBe("contractor_paid");
    expect((await c.obraMedicoes.list({ projectId: 8 })).length).toBe(1);
    expect(await c.obraMedicoes.list({ projectId: 99 })).toEqual([]);
    await pg.close();
  }, 30_000);

  it("tipo fora da lista é barrado pelo banco e erro do banco não vira lista vazia em silêncio", async () => {
    const pg = await bancoComMedicoes();
    await expect(pg.exec("INSERT INTO obra_medicoes (project_id, tipo) VALUES (1, 'invalido')")).rejects.toThrow();
    await pg.exec("DROP TABLE obra_medicoes");
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(caller(admin).obraMedicoes.list({ projectId: 7 })).rejects.toThrow();
    await pg.close();
  }, 30_000);

  it("sem o módulo Obras, nada é lido", async () => {
    const pg = await bancoComMedicoes();
    await expect(caller({ id: 3, role: "colaborador", active: true, permissions: "[]" }).obraMedicoes.list({ projectId: 7 }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await pg.close();
  });
});
