/**
 * EPIC-033 S-5 — segurança restante da auditoria de 04/12/2026 (A5–A9; SEG-05 a SEG-17).
 * Perfis testados em cada item: admin, colaborador sem/com o módulo, corretor, empreiteiro e anônimo.
 * Nenhum dado pessoal real: nomes e e-mails fictícios.
 */
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./_core/email-smtp.js", async orig => ({
  ...(await orig<typeof import("./_core/email-smtp.js")>()),
  sendEmail: vi.fn(async () => ({ success: true })),
  notifyAdminByEmail: vi.fn(async () => undefined),
}));
vi.mock("./_core/notification.js", () => ({ notifyOwner: vi.fn(async () => true) }));

import * as schema from "../drizzle/schema.js";
import * as db from "./db.js";
import * as consentimento from "./consentimento.js";
import * as emailSmtp from "./_core/email-smtp.js";
import { appRouter, imovelVisivel } from "./routers.js";
import { resumoParaEmpreiteiro } from "./obra-financeiro-router.js";
import { segredoDaSessao } from "./_core/auth-utils.js";
import { definirArmazemDoLimitePublico, LIMITE_CONFIRMACAO_POR_DESTINATARIO, LIMITE_FORMULARIO_POR_IP, MENSAGEM_MUITOS_ENVIOS } from "./_core/limite-publico.js";
import type { ArmazemTentativas } from "./_core/login-seguro.js";
import { tokenDoSetupConfere, tratarSetupAdmin, type DependenciasSetup } from "./_core/setup-admin.js";
import { handleWhatsappWebhook } from "./whatsapp-webhook.js";
import * as whatsappRouter from "./whatsapp-router.js";
import { VERSAO_DO_TERMO } from "../shared/termo-consentimento.js";
import { ADMIN_MODULES } from "../shared/admin-permissions.js";

type Perfil = Record<string, unknown> | null;
const ctx = (user: Perfil, ip = "200.1.1.1") =>
  ({ user, req: { headers: {}, socket: { remoteAddress: ip } }, res: { clearCookie: vi.fn() } }) as never;
const caller = (user: Perfil, ip?: string) => appRouter.createCaller(ctx(user, ip));

const ADMIN = { id: 1, role: "admin", active: true, permissions: null };
const colab = (mods: string[] = []) => ({ id: 2, role: "colaborador", active: true, permissions: JSON.stringify(mods) });
const CORRETOR = { id: 3, role: "corretor", active: true, permissions: null };
const EMPREITEIRO = { id: 4, role: "empreiteiro", active: true, permissions: null };
const CLIENTE = { id: 5, role: "cliente", active: true, permissions: null };

/** Fora do bloco do termo, o termo é dado como aceito (o próprio termo tem testes no fim, com banco real). */
function termoAceito() {
  return vi.spyOn(consentimento, "exigirTermoNoServidor").mockResolvedValue(undefined);
}

function armazemEmMemoria(): ArmazemTentativas {
  const n = new Map<string, number>();
  return {
    async reservar(chaves) {
      for (const c of chaves) {
        const v = (n.get(c.chave) ?? 0) + 1;
        n.set(c.chave, v);
        if (v > c.limite) return c.bloqueioMin ?? 15;
      }
      return 0;
    },
    async sucesso() {},
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  definirArmazemDoLimitePublico();
  consentimento.esquecerTermoEmCache();
});

// ── Banco em memória com as tabelas que os testes de permissão leem ─────────────────────────────
let ddl: string | null = null;
async function bancoEmMemoria() {
  if (!ddl) {
    const { generateDrizzleJson, generateMigration } = createRequire(import.meta.url)("drizzle-kit/api");
    const escolhidas: Record<string, unknown> = {};
    for (const [nome, valor] of Object.entries(schema)) {
      if (["users", "leads", "investidores", "whatsappConnections"].includes(nome) || nome.endsWith("Enum")) escolhidas[nome] = valor;
    }
    ddl = (await generateMigration(generateDrizzleJson({}), generateDrizzleJson(escolhidas)) as string[]).join(";\n");
  }
  const pg = new PGlite();
  await pg.exec(ddl);
  await pg.exec(readFileSync(new URL("../drizzle/0127_consentimentos.sql", import.meta.url), "utf8"));
  await pg.exec(readFileSync(new URL("../drizzle/0132_consentimentos_retirada.sql", import.meta.url), "utf8"));
  await pg.exec(readFileSync(new URL("../drizzle/0177_auth_login_tentativas.sql", import.meta.url), "utf8"));
  const banco = drizzle(pg);
  vi.spyOn(db, "getDb").mockReturnValue(banco as never);
  return { pg, banco };
}

describe("A5 (SEG-06): empreiteiro não vê investidores nem outros empreiteiros", () => {
  let pg: PGlite;
  beforeEach(async () => {
    ({ pg } = await bancoEmMemoria());
    termoAceito();
    await pg.exec(`INSERT INTO users (id, "openId", name, email, role, active) VALUES
      (4, 'o4', 'Empreiteiro Um', 'e1@exemplo.test', 'empreiteiro', true),
      (6, 'o6', 'Empreiteiro Dois', 'e2@exemplo.test', 'empreiteiro', true),
      (7, 'o7', 'Empreiteiro Tres', 'e3@exemplo.test', 'empreiteiro', true)`);
    await pg.exec(`INSERT INTO investidores (nome, documento, telefone, email) VALUES ('Investidor Ficticio', '00000000000', '0000', 'inv@exemplo.test')`);
  });
  afterEach(() => pg.close());

  it("empreiteiro: lista de investidores vazia e só ele mesmo na lista de empreiteiros", async () => {
    expect(await caller(EMPREITEIRO).obraFinanceiro.listarInvestidores()).toEqual([]);
    const lista = await caller(EMPREITEIRO).obraFinanceiro.listarEmpreiteiros();
    expect(lista.map(e => e.id)).toEqual([4]);
  });

  it("admin e colaborador com Obras continuam vendo tudo", async () => {
    for (const u of [ADMIN, colab(["obras"])]) {
      expect((await caller(u).obraFinanceiro.listarInvestidores()).length).toBe(1);
      expect((await caller(u).obraFinanceiro.listarEmpreiteiros()).map(e => e.id).sort()).toEqual([4, 6, 7]);
    }
  });

  it("colaborador sem Obras, corretor e cliente são recusados; anônimo também", async () => {
    for (const u of [colab(["crm"]), CORRETOR, CLIENTE, null]) {
      await expect(caller(u).obraFinanceiro.listarInvestidores()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller(u).obraFinanceiro.listarEmpreiteiros()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("no resumo da obra o empreiteiro recebe investidores sem nome nem id real (o total continua certo)", () => {
    const resumo = {
      investidores: [
        { investidorId: 31, nome: "Nome Real A", percentual: "10.000000", lucro: { ok: true, centavos: 100 } },
        { investidorId: 32, nome: "Nome Real B", percentual: "5.000000", lucro: { ok: true, centavos: 50 } },
      ],
      calculo: { investidores: [{ id: 31, percentual: 10, lucro: { ok: true, centavos: 100 } }, { id: 32, percentual: 5, lucro: { ok: true, centavos: 50 } }], lucroInvestidores: { ok: true, centavos: 150 } },
    } as never;
    const r = resumoParaEmpreiteiro(resumo) as any;
    expect(JSON.stringify(r)).not.toMatch(/Nome Real|\b31\b|\b32\b/);
    expect(r.investidores.map((i: any) => i.percentual)).toEqual(["10.000000", "5.000000"]);
    expect(r.calculo.lucroInvestidores).toEqual({ ok: true, centavos: 150 });
  });
});

describe("A6 (SEG-05): imóvel não publicado não é lido sem login", () => {
  const publicado = { id: 1, slug: "pub", publicadoSite: true };
  const daObra = { id: 2, slug: "obra-cliente", publicadoSite: false };

  it("regra: público só o publicado; quem tem Imóveis vê qualquer um", () => {
    expect(imovelVisivel(publicado as never, null)).toBe(publicado);
    expect(imovelVisivel(daObra as never, null)).toBeUndefined();
    expect(imovelVisivel(undefined, ADMIN)).toBeUndefined();
  });

  it("getById e getBySlug por perfil", async () => {
    vi.spyOn(db, "getImovelById").mockResolvedValue(daObra as never);
    vi.spyOn(db, "getImovelBySlug").mockResolvedValue(daObra as never);
    for (const u of [null, CORRETOR, EMPREITEIRO, CLIENTE, colab(["crm"])]) {
      expect(await caller(u).imoveis.getById({ id: 2 })).toBeUndefined();
      expect(await caller(u).imoveis.getBySlug({ slug: "obra-cliente" })).toBeUndefined();
    }
    for (const u of [ADMIN, colab(["imoveis"])]) {
      expect(await caller(u).imoveis.getById({ id: 2 })).toEqual(daObra);
      expect(await caller(u).imoveis.getBySlug({ slug: "obra-cliente" })).toEqual(daObra);
    }
    vi.spyOn(db, "getImovelById").mockResolvedValue(publicado as never);
    expect(await caller(null).imoveis.getById({ id: 1 })).toEqual(publicado);
  });
});

describe("A7 (SEG-07): formulários públicos com freio", () => {
  const pedido = { name: "Visitante", email: "alvo@exemplo.test", projectType: "Casa", city: "Cidade" };

  it("orçamento: limite por IP, confirmação no máximo 2 por destinatário e userId do público ignorado", async () => {
    definirArmazemDoLimitePublico(armazemEmMemoria());
    const criar = vi.spyOn(db, "createBudgetRequest").mockImplementation(async (d: any) => ({ id: 1, ...d }));
    const enviar = vi.mocked(emailSmtp.sendEmail);
    enviar.mockClear();
    for (let i = 0; i < LIMITE_FORMULARIO_POR_IP; i++) {
      await caller(null, `10.0.0.${i}`).budgetRequests.create({ ...pedido, userId: 999 });
    }
    expect(criar.mock.calls.every(([d]: any[]) => d.userId === undefined)).toBe(true);
    // a confirmação ao mesmo endereço saiu só 2 vezes, mesmo vindo de IPs diferentes
    expect(enviar).toHaveBeenCalledTimes(LIMITE_CONFIRMACAO_POR_DESTINATARIO);

    for (let i = 0; i < LIMITE_FORMULARIO_POR_IP; i++) await caller(null, "10.9.9.9").budgetRequests.create({ ...pedido, email: `x${i}@exemplo.test` });
    await expect(caller(null, "10.9.9.9").budgetRequests.create(pedido)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS", message: MENSAGEM_MUITOS_ENVIOS });
  });

  it("orçamento de quem está logado fica com o id da sessão", async () => {
    definirArmazemDoLimitePublico(armazemEmMemoria());
    termoAceito();
    const criar = vi.spyOn(db, "createBudgetRequest").mockImplementation(async (d: any) => ({ id: 1, ...d }));
    await caller(CLIENTE).budgetRequests.create({ ...pedido, userId: 999 });
    expect(criar.mock.calls[0][0]).toMatchObject({ userId: CLIENTE.id });
  });

  it("contato do site: limite por IP", async () => {
    definirArmazemDoLimitePublico(armazemEmMemoria());
    vi.spyOn(db, "createLead").mockResolvedValue({ id: 1 } as never);
    vi.spyOn(db, "addLeadActivity").mockResolvedValue(undefined as never);
    const contato = { name: "Visitante", phone: "00000000", sourceChannel: "site" };
    for (let i = 0; i < LIMITE_FORMULARIO_POR_IP; i++) await caller(null, "10.1.1.1").leads.createPublic(contato);
    await expect(caller(null, "10.1.1.1").leads.createPublic(contato)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(await caller(null, "10.1.1.2").leads.createPublic(contato)).toEqual({ success: true });
  });

  it("contador no banco real (PGlite, tabela 0177) respeita a janela própria de cada chave", async () => {
    const { pg } = await bancoEmMemoria();
    const { armazemNoBanco } = await import("./_core/login-seguro.js");
    const chave = { chave: "form-ip:teste", limite: 2, janelaMin: 60, bloqueioMin: 60 };
    expect(await armazemNoBanco.reservar([chave])).toBe(0);
    expect(await armazemNoBanco.reservar([chave])).toBe(0);
    expect(await armazemNoBanco.reservar([chave])).toBe(60);
    const linha = (await pg.query<any>(`SELECT bloqueado_ate > now() + interval '59 minutes' AS longo FROM auth_login_tentativas WHERE chave = 'form-ip:teste'`)).rows[0];
    expect(linha.longo).toBe(true);
    await pg.close();
  });
});

describe("A8 (SEG-09): sem JWT_SECRET a produção não sobe", () => {
  beforeEach(() => vi.spyOn(console, "warn").mockImplementation(() => {}));

  it("produção na Vercel ou fora dela sem a variável: erro", () => {
    expect(() => segredoDaSessao({ VERCEL: "1", VERCEL_ENV: "production" })).toThrow(/JWT_SECRET/);
    expect(() => segredoDaSessao({ NODE_ENV: "production" })).toThrow(/JWT_SECRET/);
    expect(() => segredoDaSessao({ NODE_ENV: "production", JWT_SECRET: "   " })).toThrow(/JWT_SECRET/);
  });

  it("com a variável usa ela; fora da produção, segredo aleatório (nunca o texto fixo antigo)", () => {
    expect(segredoDaSessao({ VERCEL: "1", VERCEL_ENV: "production", JWT_SECRET: "x".repeat(40) })).toBe("x".repeat(40));
    const a = segredoDaSessao({ VERCEL: "1", VERCEL_ENV: "preview" });
    const b = segredoDaSessao({ NODE_ENV: "development" });
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(64);
    expect([a, b]).not.toContain("change-me-in-production");
  });
});

describe("A8 (SEG-10): /api/auth/setup-admin", () => {
  function resposta() {
    const res: Record<string, any> = { statusCode: 200, body: undefined };
    res.status = vi.fn((c: number) => { res.statusCode = c; return res; });
    res.json = vi.fn((b: unknown) => { res.body = b; return res; });
    return res;
  }
  const deps = (extra: Partial<DependenciasSetup> = {}): DependenciasSetup => ({
    bloqueio: async () => 0,
    buscarPorEmail: async () => undefined,
    promover: vi.fn(async () => {}),
    criar: vi.fn(async () => {}),
    ...extra,
  });
  const ambiente = { ADMIN_SETUP_TOKEN: "token-de-setup-ficticio-longo" };
  const chamar = async (body: Record<string, unknown>, d = deps(), amb: NodeJS.ProcessEnv = ambiente) => {
    const res = resposta();
    await tratarSetupAdmin({ body, headers: {}, socket: { remoteAddress: "1.1.1.1" } } as never, res as never, d, amb);
    return res;
  };

  it("comparação do token em tempo constante e sem aceitar vazio", () => {
    expect(tokenDoSetupConfere("abc", "abc")).toBe(true);
    expect(tokenDoSetupConfere("abd", "abc")).toBe(false);
    expect(tokenDoSetupConfere("", "")).toBe(false);
    expect(tokenDoSetupConfere(123, "abc")).toBe(false);
  });

  it("sem token configurado: desligada; token errado: 403; muitas tentativas: 429", async () => {
    expect((await chamar({ token: "x" }, deps(), {})).statusCode).toBe(403);
    expect((await chamar({ token: "errado", email: "a@exemplo.test", password: "x" })).statusCode).toBe(403);
    const bloqueada = await chamar({ token: ambiente.ADMIN_SETUP_TOKEN, email: "a@exemplo.test", password: "x" }, deps({ bloqueio: async () => 60 }));
    expect(bloqueada.statusCode).toBe(429);
  });

  it("e-mail existente não vira admin sem confirmação; com confirmação, promove (e derruba as sessões)", async () => {
    const d = deps({ buscarPorEmail: async () => ({ id: 3, name: "Corretor" }) });
    const sem = await chamar({ token: ambiente.ADMIN_SETUP_TOKEN, email: "c@exemplo.test", password: "nova-senha-1" }, d);
    expect(sem.statusCode).toBe(409);
    expect(d.promover).not.toHaveBeenCalled();
    const com = await chamar({ token: ambiente.ADMIN_SETUP_TOKEN, email: "c@exemplo.test", password: "nova-senha-1", confirmarPromocao: true }, d);
    expect(com.body).toEqual({ ok: true, action: "updated" });
    expect(d.promover).toHaveBeenCalledWith(3, expect.stringMatching(/^scrypt\$/), "Corretor");
  });

  it("e-mail novo cria o admin; erro interno não devolve detalhe", async () => {
    const d = deps();
    expect((await chamar({ token: ambiente.ADMIN_SETUP_TOKEN, email: "Novo@Exemplo.test", password: "senha-1" }, d)).body).toEqual({ ok: true, action: "created" });
    expect(d.criar).toHaveBeenCalledWith(expect.objectContaining({ email: "novo@exemplo.test" }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const falha = await chamar({ token: ambiente.ADMIN_SETUP_TOKEN, email: "x@exemplo.test", password: "s" },
      deps({ buscarPorEmail: async () => { throw new Error('relation "users" host interno'); } }));
    expect(falha.statusCode).toBe(500);
    expect(falha.body).toEqual({ error: "Erro interno" });
  });
});

describe("A9: webhook da Meta, cron, /api/health e detalhes de erro", () => {
  function resposta() {
    const res: Record<string, any> = { statusCode: 200 };
    res.status = vi.fn((c: number) => { res.statusCode = c; return res; });
    res.json = vi.fn((b: unknown) => { res.body = b; return res; });
    return res;
  }
  const segredoOriginal = process.env.WHATSAPP_WEBHOOK_SECRET;
  afterEach(() => { if (segredoOriginal === undefined) delete process.env.WHATSAPP_WEBHOOK_SECRET; else process.env.WHATSAPP_WEBHOOK_SECRET = segredoOriginal; });

  it("webhook do WhatsApp Business (SEG-11): sem segredo recusa e não mexe em nada", async () => {
    delete process.env.WHATSAPP_WEBHOOK_SECRET;
    const aplicar = vi.spyOn(whatsappRouter, "aplicarStatusWebhook").mockResolvedValue(undefined as never);
    const res = resposta();
    await handleWhatsappWebhook({ body: { event: "messages.update", data: { key: { id: "m1" }, status: "READ" } }, headers: {} } as never, res as never);
    expect(res.statusCode).toBe(401);
    expect(aplicar).not.toHaveBeenCalled();
  });

  it("webhook com segredo: assinatura errada recusa; certa aplica", async () => {
    process.env.WHATSAPP_WEBHOOK_SECRET = "segredo-ficticio";
    const aplicar = vi.spyOn(whatsappRouter, "aplicarStatusWebhook").mockResolvedValue(undefined as never);
    const corpo = JSON.stringify({ event: "messages.update", data: { key: { id: "m1" }, status: "READ" } });
    const errada = resposta();
    await handleWhatsappWebhook({ body: Buffer.from(corpo), headers: { "x-hub-signature-256": "sha256=00" } } as never, errada as never);
    expect(errada.statusCode).toBe(401);
    const assinatura = createHmac("sha256", "segredo-ficticio").update(corpo).digest("hex");
    const certa = resposta();
    await handleWhatsappWebhook({ body: Buffer.from(corpo), headers: { "x-hub-signature-256": `sha256=${assinatura}` } } as never, certa as never);
    expect(certa.statusCode).toBe(200);
    expect(aplicar).toHaveBeenCalledWith("m1", "READ");
  });

  it("api/index.ts: mcmv-reminder usa o cron fechado, health e erros sem mensagem do banco, sem `detail`", () => {
    const fonte = readFileSync(new URL("../api/index.ts", import.meta.url), "utf8");
    const mcmv = fonte.slice(fonte.indexOf('"/api/cron/mcmv-reminder"'), fonte.indexOf('"/api/cron/lead-card-due"'));
    expect(mcmv).toMatch(/if \(!cronAutorizado\(req\.headers\.authorization\)\) return res\.status\(401\)/);
    expect(fonte).not.toMatch(/detail:/);
    expect(fonte).not.toMatch(/error: err\?\.message/);
    expect(fonte).toMatch(/tratarSetupAdmin/);
  });

  it("vercel.json: CSP completa APLICADA (EPIC-034 C-2), sem modo de observação", () => {
    const cfg = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
    const geral = cfg.headers.find((h: any) => h.source === "/(.*)");
    const valor = (k: string) => geral.headers.find((h: any) => h.key === k)?.value as string;
    // Uma única CSP, aplicada; a cópia "Report-Only" saiu.
    expect(geral.headers.filter((h: any) => h.key === "Content-Security-Policy")).toHaveLength(1);
    expect(geral.headers.some((h: any) => /Report-Only/i.test(h.key))).toBe(false);
    const csp = valor("Content-Security-Policy");
    const diretiva = (nome: string) => (csp.split(";").map(d => d.trim()).find(d => d.split(/\s+/)[0] === nome) ?? "").split(/\s+/).slice(1);
    expect(diretiva("default-src")).toEqual(["'self'"]);
    // Script: nada de inline nem eval (um XSS injetado não roda). Só WebAssembly (pdf.worker) por 'wasm-unsafe-eval'.
    expect(diretiva("script-src")).not.toContain("'unsafe-inline'");
    expect(diretiva("script-src")).not.toContain("'unsafe-eval'");
    expect(diretiva("script-src")).not.toContain("blob:");
    expect(diretiva("script-src")).toContain("'wasm-unsafe-eval'");
    // Portão de QA do C-2: lista exata (nada de https:, * ou outra origem entrando sem revisão).
    expect(diretiva("script-src")).toEqual(["'self'", "'wasm-unsafe-eval'", "https://vercel.live"]);
    // Conexões só para a lista conhecida (mapas, IBGE e a barra da prévia), nunca qualquer https:/wss:.
    expect(diretiva("connect-src")).not.toContain("https:");
    expect(diretiva("connect-src")).not.toContain("wss:");
    expect(diretiva("connect-src").every((o: string) => o === "'self'" || /^(https|wss):\/\/[a-z0-9.-]+$/.test(o))).toBe(true);
    expect(diretiva("connect-src")).toEqual(expect.arrayContaining(["'self'", "https://server.arcgisonline.com", "https://tile.openstreetmap.org", "https://servicodados.ibge.gov.br"]));
    // Pluggy abre o iframe connect.pluggy.ai (BPO › Bancos); YouTube e Google Maps nas páginas públicas.
    expect(diretiva("frame-src")).toEqual(expect.arrayContaining(["https://connect.pluggy.ai", "https://www.youtube.com", "https://www.google.com", "blob:"]));
    expect(diretiva("frame-src").some((o: string) => o === "https:" || o === "*" || o === "http:")).toBe(false);
    expect(diretiva("worker-src")).toEqual(["'self'", "blob:"]);
    // C-2: object-src 'none' aplicado. Conferido no Chromium: a prévia em PDF por blob: (iframe e nova aba) abre igual.
    expect(diretiva("object-src")).toEqual(["'none'"]);
    expect(diretiva("frame-ancestors")).toEqual(["'self'"]);
    expect(diretiva("base-uri")).toEqual(["'self'"]);
    expect(diretiva("form-action")).toEqual(["'self'"]);
    expect(valor("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(valor("X-Content-Type-Options")).toBe("nosniff");
    expect(valor("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(cfg.headers.some((h: any) => h.source === "/maquete/(.*)")).toBe(true);
  });

  it("main.tsx: o zod roda sem JIT (sem tentativa de eval bloqueada pela CSP) e isso vem antes de qualquer import", () => {
    const main = readFileSync(new URL("../client/src/main.tsx", import.meta.url), "utf8");
    const primeiroImport = main.split("\n").find(l => l.startsWith("import "));
    expect(primeiroImport).toBe('import "./lib/zod-sem-eval";');
    const modulo = readFileSync(new URL("../client/src/lib/zod-sem-eval.ts", import.meta.url), "utf8");
    expect(modulo).toMatch(/z\.config\(\{ jitless: true \}\)/);
  });
});

describe("A9 (SEG-15, decisão 6): criar obra só admin e colaborador com Obras", () => {
  it("por perfil", async () => {
    termoAceito();
    const criar = vi.spyOn(db, "createProject").mockImplementation(async (d: any) => ({ id: 9, ...d, address: null }));
    for (const u of [colab(["crm"]), CORRETOR, EMPREITEIRO, CLIENTE]) {
      await expect(caller(u).construction.createProject({ title: "Obra X" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expect(caller(null).construction.createProject({ title: "Obra X" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(criar).not.toHaveBeenCalled();
    for (const u of [ADMIN, colab(["obras"])]) expect(await caller(u).construction.createProject({ title: "Obra X" })).toMatchObject({ id: 9 });
  });
});

describe("A9 (SEG-17/16, decisão 7): Painel gerencial e conexões dos corretores", () => {
  it("o módulo próprio existe e aparece em Usuários e acesso", () => {
    expect(ADMIN_MODULES).toContain("painelGerencial");
  });

  it("Painel gerencial: admin e colaborador com o módulo; os demais não", async () => {
    termoAceito();
    vi.spyOn(db, "getManagementDashboardData").mockResolvedValue({ ok: true } as never);
    const meta = vi.spyOn(db, "saveDashboardSetting").mockResolvedValue(undefined as never);
    for (const u of [colab([...ADMIN_MODULES].filter(m => m !== "painelGerencial")), CORRETOR, EMPREITEIRO, CLIENTE]) {
      await expect(caller(u).analytics.getManagementDashboard()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller(u).analytics.saveMonthlyGoal({ value: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller(u).analytics.getStats()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expect(caller(null).analytics.getManagementDashboard()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(meta).not.toHaveBeenCalled();
    for (const u of [ADMIN, colab(["painelGerencial"])]) {
      expect(await caller(u).analytics.getManagementDashboard()).toEqual({ ok: true });
      expect(await caller(u).analytics.saveMonthlyGoal({ value: 10 })).toEqual({ success: true });
    }
  });

  it("conexões dos corretores (nome e WhatsApp): só o admin", async () => {
    termoAceito();
    const { pg } = await bancoEmMemoria();
    for (const u of [colab(["whatsapp"]), colab([...ADMIN_MODULES]), CORRETOR, EMPREITEIRO, CLIENTE]) {
      await expect(caller(u).whatsapp.conexoesCorretores()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expect(caller(null).whatsapp.conexoesCorretores()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(await caller(ADMIN).whatsapp.conexoesCorretores()).toEqual([]);
    await pg.close();
  });
});

describe("A7 (SEG-08, decisão 8): termo de consentimento exigido no servidor e ligado para quem já tem senha", () => {
  let pg: PGlite;
  const original = process.env.CONSENTIMENTO_PEDIR_NO_LOGIN;
  const atalhoDosTestes = process.env.PROSPECTA_TESTE_TERMO_ACEITO;
  beforeEach(async () => {
    delete process.env.CONSENTIMENTO_PEDIR_NO_LOGIN;
    delete process.env.PROSPECTA_TESTE_TERMO_ACEITO; // aqui o termo é conferido de verdade
    ({ pg } = await bancoEmMemoria());
    await pg.exec(`INSERT INTO users (id, "openId", name, email, role, active, "createdAt") VALUES
      (1, 'o1', 'Admin Antigo', 'adm@exemplo.test', 'admin', true, '2025-01-01'),
      (4, 'o4', 'Empreiteiro Antigo', 'emp@exemplo.test', 'empreiteiro', true, '2025-01-01')`);
    await pg.exec(`SELECT setval(pg_get_serial_sequence('users', 'id'), 100)`);
  });
  afterEach(async () => {
    if (original === undefined) delete process.env.CONSENTIMENTO_PEDIR_NO_LOGIN; else process.env.CONSENTIMENTO_PEDIR_NO_LOGIN = original;
    if (atalhoDosTestes !== undefined) process.env.PROSPECTA_TESTE_TERMO_ACEITO = atalhoDosTestes;
    await pg.close();
  });
  const usuario = async (id: number) => (await pg.query<any>(`SELECT * FROM users WHERE id = $1`, [id])).rows[0];
  const como = async (id: number) => {
    const u = await usuario(id);
    return appRouter.createCaller({ user: { ...u, createdAt: u.createdAt }, req: { headers: {} }, res: { clearCookie: vi.fn() } } as never);
  };

  it("vem LIGADO: conta antiga (já com senha) sem aceite é perguntada e as demais rotas são recusadas no servidor", async () => {
    expect(consentimento.pedirAceiteNoLogin({})).toBe(true);
    expect(consentimento.pedirAceiteNoLogin({ CONSENTIMENTO_PEDIR_NO_LOGIN: "0" })).toBe(false);
    const admin = await como(1);
    expect(await admin.consentimento.minhaSituacao()).toMatchObject({ pedir: true });
    await expect(admin.obraFinanceiro.listarEmpreiteiros()).rejects.toMatchObject({ code: "FORBIDDEN", message: consentimento.MENSAGEM_TERMO_PENDENTE });
    const emp = await como(4);
    await expect(emp.empreiteiro.minhasObras()).rejects.toMatchObject({ code: "FORBIDDEN", message: consentimento.MENSAGEM_TERMO_PENDENTE });
    // rotas livres: quem sou eu e o próprio termo
    expect(await admin.consentimento.meuConsentimento()).toMatchObject({ ativo: false });
  });

  it("depois do aceite (caixa marcada + versão vigente, registrado) as rotas voltam; a retirada trava de novo", async () => {
    const admin = await como(1);
    await expect(admin.consentimento.aceitar({ aceitouTermo: false, versaoDoTermo: VERSAO_DO_TERMO })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await admin.consentimento.aceitar({ aceitouTermo: true, versaoDoTermo: VERSAO_DO_TERMO })).toEqual({ ok: true, jaAceito: false });
    expect(await admin.obraFinanceiro.listarEmpreiteiros()).toEqual([expect.objectContaining({ id: 4 })]);
    const [registro] = (await pg.query<any>(`SELECT user_id, versao_termo, canal, tipo FROM consentimentos`)).rows;
    expect(registro).toMatchObject({ user_id: 1, versao_termo: VERSAO_DO_TERMO, canal: "login", tipo: "aceite" });
    await admin.consentimento.retirar({ confirmar: true });
    await expect(admin.obraFinanceiro.listarEmpreiteiros()).rejects.toMatchObject({ message: consentimento.MENSAGEM_TERMO_PENDENTE });
  });

  it("conta criada pelo admin no portal do cliente (já com senha) também é travada até aceitar", async () => {
    await pg.query(`INSERT INTO consentimentos (user_id, versao_termo, canal, com_senha) VALUES (1, $1, 'login', false)`, [VERSAO_DO_TERMO]);
    const [lead] = (await pg.query<any>(`INSERT INTO leads (name, phone) VALUES ('Cliente Ficticio', '0000') RETURNING id`)).rows;
    const r = await (await como(1)).portal.admin.provisionAccess({ leadId: lead.id, email: "cli@exemplo.test", password: "senha-do-admin-1" });
    const cliente = await como(r.id);
    expect(await cliente.consentimento.minhaSituacao()).toMatchObject({ pedir: true });
    await expect(cliente.consentimento.retirar({ confirmar: true })).rejects.toMatchObject({ message: consentimento.MENSAGEM_TERMO_PENDENTE });
  });

  it("o atalho dos testes só vale dentro do vitest e com a variável; sem ela o termo é conferido", async () => {
    expect(process.env.PROSPECTA_TESTE_TERMO_ACEITO).toBeUndefined();
    const fonte = readFileSync(new URL("./consentimento.ts", import.meta.url), "utf8");
    expect(fonte).toMatch(/if \(process\.env\.VITEST && process\.env\.PROSPECTA_TESTE_TERMO_ACEITO === "1"\) return;/);
  });

  it("falha do banco ao conferir o termo recusa (nunca libera)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(consentimento.exigirTermoNoServidor({ id: 1, createdAt: null }, "tasks.list", () => { throw new Error("sem banco"); }))
      .rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    await expect(consentimento.exigirTermoNoServidor({ id: 1, createdAt: null }, "auth.me", () => { throw new Error("sem banco"); })).resolves.toBeUndefined();
  });
});
