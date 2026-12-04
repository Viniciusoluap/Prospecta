// EPIC-033 S-4 (C4) — Central WhatsApp: a lista de conversas vem de TODAS as mensagens da conexão (agrupadas no banco) e o
// histórico é paginado por conversa. Os filtros de visibilidade continuam: conversa do dono/da empresa nunca aparece, e a de
// número não identificado ("@lid") só para o admin. PGlite; números sintéticos; nada sai para a rede.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./db.js", async orig => ({ ...(await orig<typeof import("./db.js")>()), getDb: vi.fn() }));

import { getDb } from "./db.js";
import { appRouter } from "./routers.js";
import { CENARIO, criarBanco } from "./dolores/testes-banco.js";

const DONO = "5599991234567";
const EMPRESA = "5599900001111";
const ANTIGO = "5599970000001";
const MOVIMENTADO = "5599970000002";
const COM_NOVE = "5599970000003";
const SEM_NOVE = "559970000003";
const LID = "123456789012345@lid";

let banco: Awaited<ReturnType<typeof criarBanco>>;
const q = async <T = any>(s: string) => (await banco.pg.query<T>(s)).rows;
const caller = (role: string, id: number, permissoes: readonly string[] = ["whatsapp"]) =>
  appRouter.createCaller({ user: { id, role, active: true, permissions: JSON.stringify(permissoes) }, req: {}, res: {} } as never);

let conexao: number;
beforeEach(async () => {
  banco = await criarBanco();
  vi.mocked(getDb).mockReturnValue(banco.db as never);
  await banco.pg.exec(CENARIO);
  await banco.pg.exec(`UPDATE dolores_whatsapp_config SET instancia = 'prospecta-dolores', status_conexao = 'conectado', numero_dono = '${DONO}',
    numero_dolores = '${EMPRESA}' WHERE id = 1;
    CREATE TABLE IF NOT EXISTS whatsapp_evolution_settings (id integer PRIMARY KEY, url text NOT NULL, api_key_encrypted text NOT NULL, updated_at timestamp DEFAULT now());`);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } })));
  await caller("admin", 1).whatsapp.minhaConexao();
  [{ id: conexao }] = await q<{ id: number }>("SELECT id FROM whatsapp_connections WHERE user_id = 1");
  await banco.pg.exec(`
    INSERT INTO whatsapp_messages (connection_id, destinatario, nome_destinatario, mensagem, status, direcao, lida, created_at) VALUES
      (${conexao}, '${ANTIGO}', 'Contato Antigo', 'mensagem antiga sem resposta', 'recebida', 'entrada', false, '2026-10-01 10:00'),
      (${conexao}, '${DONO}', NULL, 'conversa do dono com a Dolores', 'recebida', 'entrada', false, '2026-12-03 09:00'),
      (${conexao}, '559991234567', NULL, 'dono sem o nono dígito', 'recebida', 'entrada', false, '2026-12-03 09:01'),
      (${conexao}, '${LID}', 'Sem Número', 'número não identificado', 'recebida', 'entrada', false, '2026-12-03 09:02'),
      (${conexao}, '${SEM_NOVE}', 'Variante', 'primeira, sem o nono dígito', 'recebida', 'entrada', false, '2026-11-01 10:00'),
      (${conexao}, '${COM_NOVE}', NULL, 'resposta, com o nono dígito', 'enviada', 'saida', true, '2026-11-01 10:05');
    INSERT INTO whatsapp_messages (connection_id, destinatario, mensagem, status, direcao, lida, created_at)
      SELECT ${conexao}, '${MOVIMENTADO}', 'msg ' || n, CASE WHEN n % 2 = 0 THEN 'recebida' ELSE 'enviada' END,
        CASE WHEN n % 2 = 0 THEN 'entrada' ELSE 'saida' END, n % 2 = 1 OR n <= 2090, TIMESTAMP '2026-12-02 00:00' + n * INTERVAL '1 second'
      FROM generate_series(1, 2100) n;`);
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

const minhas = (lista: { numero: string }[]) => lista.filter(c => [ANTIGO, MOVIMENTADO, COM_NOVE, SEM_NOVE, LID].some(n => n.replace(/\D/g, "") === c.numero || n === c.numero));

describe("C4: lista de conversas sem o teto das últimas 2.000 mensagens", () => {
  it("a conversa antiga continua na lista (com a não lida), as variantes do mesmo telefone viram uma só e a ordem é a da última mensagem", async () => {
    const lista = minhas(await caller("admin", 1).whatsapp.conversas());
    expect(lista.map(c => c.numero)).toEqual([LID, MOVIMENTADO, COM_NOVE, ANTIGO]);
    const antigo = lista.find(c => c.numero === ANTIGO)!;
    expect(antigo).toMatchObject({ ultima: "mensagem antiga sem resposta", naoLidas: 1, nome: "Contato Antigo" });
    const movimentado = lista.find(c => c.numero === MOVIMENTADO)!;
    expect(movimentado).toMatchObject({ ultima: "msg 2100", naoLidas: 5 });
    const variante = lista.find(c => c.numero === COM_NOVE)!;
    expect(variante).toMatchObject({ ultima: "resposta, com o nono dígito", naoLidas: 1, nome: "Variante" });
  }, 60_000);

  it("a conversa do dono (inclusive sem o nono dígito) nunca aparece; o \"@lid\" só para o admin", async () => {
    const naoLidasDoDono = async () => (await q(`SELECT count(*)::int AS n FROM whatsapp_messages WHERE destinatario IN ('${DONO}', '559991234567') AND NOT lida`))[0].n;
    const antes = await naoLidasDoDono();
    for (const [papel, uid] of [["admin", 1], ["colaborador", 2]] as const) {
      const lista = await caller(papel, uid).whatsapp.conversas();
      expect(lista.some(c => c.ultima.includes("dono")), papel).toBe(false);
      expect(await caller(papel, uid).whatsapp.mensagensConversa({ numero: DONO })).toEqual([]);
      expect(await caller(papel, uid).whatsapp.mensagensConversa({ numero: "559991234567" })).toEqual([]);
      expect(lista.some(c => c.numero === LID), papel).toBe(papel === "admin");
    }
    expect(await caller("colaborador", 2).whatsapp.mensagensConversa({ numero: LID })).toEqual([]);
    // Ler a conversa do dono não a marca como lida
    expect(antes).toBeGreaterThanOrEqual(2);
    expect(await naoLidasDoDono()).toBe(antes);
  }, 60_000);

  it("sem o módulo WhatsApp, nada é lido", async () => {
    await expect(caller("colaborador", 2, ["crm"]).whatsapp.conversas()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("colaborador", 2, ["crm"]).whatsapp.mensagensConversa({ numero: ANTIGO })).rejects.toMatchObject({ code: "FORBIDDEN" });
  }, 60_000);
});

describe("C4: histórico paginado por conversa", () => {
  it("traz as 100 mais recentes em ordem de leitura, a página anterior pelo cursor e marca TODAS as recebidas como lidas", async () => {
    const c = caller("admin", 1);
    const pagina = await c.whatsapp.mensagensConversa({ numero: MOVIMENTADO });
    expect(pagina).toHaveLength(100);
    expect(pagina[0].mensagem).toBe("msg 2001");
    expect(pagina.at(-1)!.mensagem).toBe("msg 2100");
    const anterior = await c.whatsapp.mensagensConversa({ numero: MOVIMENTADO, antesDe: pagina[0].id });
    expect(anterior.map(m => m.mensagem)).toEqual(Array.from({ length: 100 }, (_, i) => `msg ${1901 + i}`));
    const primeira = await c.whatsapp.mensagensConversa({ numero: MOVIMENTADO, antesDe: (await q(`SELECT min(id)+3 AS id FROM whatsapp_messages WHERE destinatario = '${MOVIMENTADO}'`))[0].id });
    expect(primeira.map(m => m.mensagem)).toEqual(["msg 1", "msg 2", "msg 3"]);
    expect((await q(`SELECT count(*)::int AS n FROM whatsapp_messages WHERE destinatario = '${MOVIMENTADO}' AND NOT lida`))[0].n).toBe(0);
    expect(minhas(await c.whatsapp.conversas()).find(x => x.numero === MOVIMENTADO)!.naoLidas).toBe(0);
  }, 60_000);

  it("o histórico junta as variantes do mesmo telefone e a conversa antiga abre inteira", async () => {
    const c = caller("admin", 1);
    expect((await c.whatsapp.mensagensConversa({ numero: SEM_NOVE })).map(m => m.mensagem)).toEqual(["primeira, sem o nono dígito", "resposta, com o nono dígito"]);
    expect((await c.whatsapp.mensagensConversa({ numero: ANTIGO })).map(m => m.mensagem)).toEqual(["mensagem antiga sem resposta"]);
  }, 60_000);
});
