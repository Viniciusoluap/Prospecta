/**
 * EPIC-033 S-5b — termo de consentimento também nas rotas REST (Express) que autenticam pela sessão.
 * Monta um Express de verdade com a trava + rotas reais (fotos da obra, mídia do WhatsApp) e rotas de mentira nos caminhos
 * de webhook/ponte/Central de Vendas/cron, para provar que só as rotas de sessão são travadas.
 * Nenhum dado pessoal real: nomes e e-mails fictícios.
 */
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createRequire } from "node:module";
import express from "express";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "../drizzle/schema.js";
import * as db from "./db.js";
import { createSessionToken } from "./_core/auth-utils.js";
import { COOKIE_NAME } from "../shared/const.js";
import { esquecerTermoEmCache, MENSAGEM_FALHA_AO_VERIFICAR, MENSAGEM_TERMO_PENDENTE } from "./consentimento.js";
import { caminhoRestComSessao, exigirTermoNasRotasRest } from "./consentimento-rest.js";
import obraFotosRouter from "./routes/obra-fotos.js";
import whatsappMidiaRouter from "./whatsapp-midia.js";
import { VERSAO_DO_TERMO } from "../shared/termo-consentimento.js";

let ddl: string | null = null;
let pg: PGlite;
let servidor: Server;
let base = "";

const atalhoDosTestes = process.env.PROSPECTA_TESTE_TERMO_ACEITO;
const interruptor = process.env.CONSENTIMENTO_PEDIR_NO_LOGIN;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  // Fora do "/api" com sessão, igual a api/index.ts: crons ficam antes e nunca passam pela trava.
  app.get("/api/cron/lead-card-due", (_req, res) => res.json({ rota: "cron" }));
  const r = express.Router();
  r.use(exigirTermoNasRotasRest);
  r.use(obraFotosRouter);
  r.use(whatsappMidiaRouter);
  for (const caminho of ["/asaas/webhook", "/pluggy/webhook", "/whatsapp/evolution-webhook", "/dolores/ponte", "/dolores/whatsapp", "/central-vendas/entrada/site", "/trpc/auth.me"]) {
    r.post(caminho, (_req, res) => res.json({ rota: caminho }));
  }
  app.use("/api", r);
  await new Promise<void>(ok => { servidor = app.listen(0, "127.0.0.1", () => ok()); });
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});
afterAll(async () => { await new Promise(ok => servidor.close(ok)); });

beforeEach(async () => {
  delete process.env.PROSPECTA_TESTE_TERMO_ACEITO; // aqui o termo é conferido de verdade
  delete process.env.CONSENTIMENTO_PEDIR_NO_LOGIN; // padrão: LIGADO
  esquecerTermoEmCache();
  if (!ddl) {
    const { generateDrizzleJson, generateMigration } = createRequire(import.meta.url)("drizzle-kit/api");
    const escolhidas: Record<string, unknown> = {};
    for (const [nome, valor] of Object.entries(schema)) if (nome === "users" || nome === "leads" || nome.endsWith("Enum")) escolhidas[nome] = valor;
    ddl = (await generateMigration(generateDrizzleJson({}), generateDrizzleJson(escolhidas)) as string[]).join(";\n");
  }
  pg = new PGlite();
  await pg.exec(ddl);
  await pg.exec(readFileSync(new URL("../drizzle/0127_consentimentos.sql", import.meta.url), "utf8"));
  await pg.exec(readFileSync(new URL("../drizzle/0132_consentimentos_retirada.sql", import.meta.url), "utf8"));
  await pg.exec(`INSERT INTO users (id, "openId", name, email, role, active, "createdAt") VALUES
    (1, 'o1', 'Admin Ficticio', 'adm@exemplo.test', 'admin', true, '2025-01-01'),
    (2, 'o2', 'Colaborador Ficticio', 'col@exemplo.test', 'colaborador', true, '2025-01-01')`);
  const banco = drizzle(pg);
  vi.spyOn(db, "getDb").mockReturnValue(banco as never);
  vi.spyOn(db, "getUserById").mockImplementation(async id => (await pg.query<any>(`SELECT * FROM users WHERE id = $1`, [id])).rows[0] ?? null);
});
afterEach(async () => {
  vi.restoreAllMocks();
  if (atalhoDosTestes !== undefined) process.env.PROSPECTA_TESTE_TERMO_ACEITO = atalhoDosTestes;
  if (interruptor === undefined) delete process.env.CONSENTIMENTO_PEDIR_NO_LOGIN; else process.env.CONSENTIMENTO_PEDIR_NO_LOGIN = interruptor;
  await pg.close();
});

const cookie = async (id: number) => `${COOKIE_NAME}=${encodeURIComponent(await createSessionToken(id, "Ficticio", 0))}`;
const chamar = async (metodo: "GET" | "POST", caminho: string, id?: number) => {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (id !== undefined) headers.cookie = await cookie(id);
  const r = await fetch(`${base}${caminho}`, { method: metodo, headers, body: metodo === "POST" ? "{}" : undefined });
  return { status: r.status, corpo: await r.json().catch(() => null) };
};
const aceitar = (id: number) => pg.query(`INSERT INTO consentimentos (user_id, versao_termo, canal, com_senha) VALUES ($1, $2, 'login', false)`, [id, VERSAO_DO_TERMO]);

describe("EPIC-033 S-5b: termo de consentimento nas rotas REST com sessão", () => {
  it("logado sem aceite → 403 com a mesma mensagem do tRPC, sem dado pessoal", async () => {
    for (const [metodo, caminho] of [["GET", "/api/obra-foto/1"], ["POST", "/api/obras/1/fotos"], ["GET", "/api/whatsapp/midia/1"]] as const) {
      const r = await chamar(metodo, caminho, 2);
      expect(r.status).toBe(403);
      expect(r.corpo).toEqual({ error: MENSAGEM_TERMO_PENDENTE, code: "FORBIDDEN" });
    }
  });

  it("logado com aceite → segue para a rota (a rota decide: foto inexistente = 404)", async () => {
    await aceitar(1);
    const r = await chamar("GET", "/api/obra-foto/abc", 1);
    expect(r.status).toBe(404);
    expect(r.corpo).toEqual({ error: "Foto não encontrada" });
  });

  it("sem sessão (ou sessão inválida) → o mesmo 401 de antes, vindo da própria rota", async () => {
    expect(await chamar("GET", "/api/obra-foto/1")).toEqual({ status: 401, corpo: { error: "Não autorizado" } });
    expect(await chamar("POST", "/api/obras/1/fotos")).toEqual({ status: 401, corpo: { error: "Sessão expirada. Entre novamente." } });
    const r = await fetch(`${base}/api/obra-foto/1`, { headers: { cookie: `${COOKIE_NAME}=token-invalido` } });
    expect(r.status).toBe(401);
  });

  it("webhooks, ponte e WhatsApp da Dolores, Central de Vendas, tRPC e cron não passam pela trava", async () => {
    for (const caminho of ["/api/asaas/webhook", "/api/pluggy/webhook", "/api/whatsapp/evolution-webhook", "/api/dolores/ponte", "/api/dolores/whatsapp", "/api/central-vendas/entrada/site", "/api/trpc/auth.me"]) {
      const r = await chamar("POST", caminho, 2); // mesmo com o cookie de quem não aceitou
      expect(r).toEqual({ status: 200, corpo: { rota: caminho.slice(4) } });
    }
    expect(await chamar("GET", "/api/cron/lead-card-due", 2)).toEqual({ status: 200, corpo: { rota: "cron" } });
    expect(caminhoRestComSessao("/whatsapp/webhook")).toBe(false);
    expect(caminhoRestComSessao("/ycloud/webhook")).toBe(false);
    expect(caminhoRestComSessao("/imovel-foto/1")).toBe(false); // pública quando aprovada: trava dentro da rota
    expect(caminhoRestComSessao("/OBRAS/1/fotos")).toBe(true); // o Express não diferencia maiúsculas
  });

  it("interruptor desligado (CONSENTIMENTO_PEDIR_NO_LOGIN=0): conta antiga sem aceite segue; quem retirou continua travado", async () => {
    process.env.CONSENTIMENTO_PEDIR_NO_LOGIN = "0";
    expect((await chamar("GET", "/api/obra-foto/abc", 2)).status).toBe(404);
    await pg.query(`INSERT INTO consentimentos (user_id, versao_termo, canal, com_senha, tipo, registrado_por) VALUES (1, $1, 'conta', false, 'revogacao', 1)`, [VERSAO_DO_TERMO]);
    expect((await chamar("GET", "/api/obra-foto/abc", 1)).status).toBe(403);
  });

  it("falha do banco ao conferir o termo recusa (500), nunca libera", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(db, "getDb").mockImplementation(() => { throw new Error("sem banco"); });
    const r = await chamar("GET", "/api/obra-foto/abc", 1);
    expect(r).toEqual({ status: 500, corpo: { error: MENSAGEM_FALHA_AO_VERIFICAR, code: "INTERNAL_SERVER_ERROR" } });
  });

  it("a trava está montada ANTES das rotas REST de sessão na Vercel e no servidor local", () => {
    const vercel = readFileSync(new URL("../api/index.ts", import.meta.url), "utf8");
    expect(vercel.indexOf("router.use(exigirTermoNasRotasRest)")).toBeGreaterThan(0);
    expect(vercel.indexOf("router.use(exigirTermoNasRotasRest)")).toBeLessThan(vercel.indexOf("router.use(obraFotosRouter)"));
    const local = readFileSync(new URL("./_core/index.ts", import.meta.url), "utf8");
    expect(local.indexOf('app.use("/api", exigirTermoNasRotasRest)')).toBeGreaterThan(0);
    expect(local.indexOf('app.use("/api", exigirTermoNasRotasRest)')).toBeLessThan(local.indexOf('app.use("/api", obraFotosRouter)'));
    const imovel = readFileSync(new URL("./routes/imovel-fotos.ts", import.meta.url), "utf8");
    expect(imovel).toMatch(/termoDaRotaRest\(u, "rest:imovel-foto"\)/);
  });
});
