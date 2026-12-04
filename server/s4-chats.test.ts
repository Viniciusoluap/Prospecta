/**
 * EPIC-033 S-4 (C2/C3) — chats do portal do cliente, do painel do lead e do Jurídico: as mensagens novas não podem sumir
 * depois da 100ª/500ª; a página é a das mais recentes, em ordem de leitura, com "carregar anteriores" por cursor.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import * as db from "./db.js";
import { appRouter } from "./routers.js";
import { criarBancoS4 } from "./__fixtures__/s4-banco.js";
import { paginaDoChat } from "./chat-paginado.js";

afterEach(() => vi.restoreAllMocks());

const caller = (user: Record<string, unknown>) =>
  appRouter.createCaller({ user, req: { headers: {} }, res: { clearCookie: vi.fn() } } as never);
const admin = { id: 1, role: "admin", active: true, permissions: null, name: "Admin Teste" };
const cliente = (leadId: number) => ({ id: 50 + leadId, role: "cliente", active: true, permissions: null, leadId });

async function bancoComChat() {
  const { pg, db: banco } = await criarBancoS4(["users", "leads", "portalChatMessages"]);
  vi.spyOn(db, "getDb").mockReturnValue(banco as never);
  await pg.exec(`INSERT INTO leads (id, name, phone) VALUES (1, 'Cliente A', '0'), (2, 'Cliente B', '0'), (3, 'Cliente C', '0')`);
  // 250 mensagens do cliente 1 (minuto a minuto), 3 do cliente 2 e nenhuma do 3.
  await pg.exec(`INSERT INTO portal_chat_messages (lead_id, sender, text, read, created_at)
    SELECT 1, CASE WHEN n % 2 = 0 THEN 'cliente' ELSE 'corretor' END, 'm' || n, n <= 240, TIMESTAMP '2026-12-01 10:00' + n * INTERVAL '1 minute'
    FROM generate_series(1, 250) n`);
  await pg.exec(`INSERT INTO portal_chat_messages (lead_id, sender, text, read, created_at) VALUES
    (2, 'cliente', 'b1', true, '2026-12-02 10:00'), (2, 'corretor', 'b2', true, '2026-12-02 10:01'), (2, 'cliente', 'b3', false, '2026-12-02 10:02')`);
  return pg;
}

describe("paginaDoChat", () => {
  it("devolve em ordem de leitura e avisa quando há anteriores", () => {
    expect(paginaDoChat([5, 4, 3], 2)).toEqual({ mensagens: [4, 5], temAnteriores: true });
    expect(paginaDoChat([5, 4], 2)).toEqual({ mensagens: [4, 5], temAnteriores: false });
    expect(paginaDoChat([], 2)).toEqual({ mensagens: [], temAnteriores: false });
  });
});

describe("C2: chat do portal do cliente e painel do lead", () => {
  it("o cliente vê as 100 MAIS RECENTES (inclusive a que acabou de mandar) e carrega as anteriores pelo cursor", async () => {
    const pg = await bancoComChat();
    const c = caller(cliente(1));
    await c.portal.sendMessage({ text: "nova depois da 250" });
    const pagina = await c.portal.messages();
    expect(pagina.mensagens).toHaveLength(100);
    expect(pagina.mensagens.at(-1)!.text).toBe("nova depois da 250");
    expect(pagina.mensagens[0].text).toBe("m152");
    expect(pagina.temAnteriores).toBe(true);

    const anterior = await c.portal.messages({ antesDe: pagina.mensagens[0].id });
    expect(anterior.mensagens.map(m => m.text)).toEqual(Array.from({ length: 100 }, (_, i) => `m${52 + i}`));
    expect(anterior.temAnteriores).toBe(true);
    const primeira = await c.portal.messages({ antesDe: anterior.mensagens[0].id });
    expect(primeira.mensagens.map(m => m.text)).toEqual(Array.from({ length: 51 }, (_, i) => `m${1 + i}`));
    expect(primeira.temAnteriores).toBe(false);
    await pg.close();
  }, 30_000);

  it("o cursor de mensagem de outro cliente nunca traz mensagem alheia", async () => {
    const pg = await bancoComChat();
    const deOutro = (await caller(cliente(1)).portal.messages()).mensagens[0].id;
    const r = await caller(cliente(2)).portal.messages({ antesDe: deOutro });
    expect(r.mensagens.every(m => m.leadId === 2)).toBe(true);
    await pg.close();
  }, 30_000);

  it("painel do lead (admin): página recente e anteriores por portal.admin.messages", async () => {
    const pg = await bancoComChat();
    const c = caller(admin);
    await c.portal.admin.sendMessage({ leadId: 1, text: "resposta da equipe" });
    const pagina = await c.portal.admin.messages({ leadId: 1 });
    expect(pagina.mensagens.at(-1)!.text).toBe("resposta da equipe");
    expect(pagina.temAnteriores).toBe(true);
    const anterior = await c.portal.admin.messages({ leadId: 1, antesDe: pagina.mensagens[0].id, limite: 10 });
    expect(anterior.mensagens).toHaveLength(10);
    expect(anterior.mensagens.at(-1)!.id).toBeLessThan(pagina.mensagens[0].id);
    await pg.close();
  }, 30_000);
});

describe("C3: chat do Jurídico", () => {
  it("lista uma linha por cliente com a última mensagem e as não lidas, mais recente primeiro", async () => {
    const pg = await bancoComChat();
    const c = caller(admin);
    const lista = await c.juridico.chats();
    expect(lista.map(l => l.leadId)).toEqual([2, 1]);
    expect(lista[0]).toMatchObject({ leadName: "Cliente B", naoLidas: 1 });
    expect(lista[0].ultima.text).toBe("b3");
    expect(lista[1].ultima.text).toBe("m250");
    expect(lista[1].naoLidas).toBe(5); // m242, m244, m246, m248, m250 (do cliente, não lidas)

    // Mensagem nova do cliente 1 depois de 250 aparece (antes o teto de 500 somava todos os clientes)
    await caller(cliente(1)).portal.sendMessage({ text: "chegou agora" });
    const depois = await c.juridico.chats();
    expect(depois[0]).toMatchObject({ leadId: 1, naoLidas: 6 });
    expect(depois[0].ultima.text).toBe("chegou agora");
    const historico = await c.juridico.chatMessages({ leadId: 1 });
    expect(historico.mensagens.at(-1)!.text).toBe("chegou agora");
    expect(historico.temAnteriores).toBe(true);

    // C9: abrir a conversa marca como lida (o contador zera)
    await c.juridico.markChatRead({ leadId: 1 });
    expect((await c.juridico.chats()).find(l => l.leadId === 1)!.naoLidas).toBe(0);
    await pg.close();
  }, 30_000);

  it("sem o módulo Jurídico, nada é lido", async () => {
    const pg = await bancoComChat();
    const colab = caller({ id: 9, role: "colaborador", active: true, permissions: JSON.stringify(["crm"]) });
    await expect(colab.juridico.chats()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(colab.juridico.chatMessages({ leadId: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await pg.close();
  }, 30_000);
});
