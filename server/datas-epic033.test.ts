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
