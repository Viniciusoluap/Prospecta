/**
 * EPIC-033 S-4 (C9) — vínculo da tarefa corrigível na edição (antes só apagando e criando de novo). Mesma validação da criação.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import * as db from "./db.js";
import { appRouter } from "./routers.js";

afterEach(() => vi.restoreAllMocks());

const admin = { id: 1, role: "admin", active: true, permissions: null, name: "Admin Teste" };
const caller = () => appRouter.createCaller({ user: admin, req: { headers: {} }, res: { clearCookie: vi.fn() } } as never);

function preparar() {
  vi.spyOn(db, "getTaskById").mockResolvedValue({ id: 5, relatedType: "lead", relatedId: 10 } as never);
  vi.spyOn(db, "getAssignableLeadById").mockImplementation(async (id: number) => (id === 11 ? ({ id: 11 } as never) : undefined));
  vi.spyOn(db, "getProjectById").mockImplementation(async (id: number) => (id === 3 ? ({ id: 3 } as never) : undefined));
  return vi.spyOn(db, "updateTask").mockResolvedValue(undefined as never);
}

describe("C9: vínculo da tarefa na edição", () => {
  it("troca para outro lead, para uma obra ou para tarefa avulsa", async () => {
    const update = preparar();
    await caller().tasks.update({ id: 5, relatedType: "lead", relatedId: 11 });
    expect(update.mock.calls.at(-1)![1]).toMatchObject({ relatedType: "lead", relatedId: 11 });
    await caller().tasks.update({ id: 5, relatedType: "obra", relatedId: 3 });
    expect(update.mock.calls.at(-1)![1]).toMatchObject({ relatedType: "obra", relatedId: 3 });
    await caller().tasks.update({ id: 5, relatedType: null, relatedId: null });
    expect(update.mock.calls.at(-1)![1]).toMatchObject({ relatedType: null, relatedId: null });
  });

  it("sem mandar o vínculo, ele não muda; vínculo incompleto ou inexistente é recusado", async () => {
    const update = preparar();
    await caller().tasks.update({ id: 5, title: "Ligar de novo" });
    expect(update.mock.calls.at(-1)![1]).not.toHaveProperty("relatedType");
    await expect(caller().tasks.update({ id: 5, relatedType: "lead" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().tasks.update({ id: 5, relatedType: "lead", relatedId: 99 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller().tasks.update({ id: 5, relatedType: "obra", relatedId: 99 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(update).toHaveBeenCalledTimes(1);
  });
});
