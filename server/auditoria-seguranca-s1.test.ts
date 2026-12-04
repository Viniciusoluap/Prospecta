/**
 * EPIC-033 S-1 — segurança crítica da auditoria de 04/12/2026 (SEG-01 a SEG-04).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import * as db from "./db.js";
import { appRouter } from "./routers.js";
import { budgetConfirmationTemplate, ocultarSegredosDoLog, primeiroAcessoTemplate } from "./_core/email-smtp.js";
import { emailTemplates } from "./_core/email.js";
import { hashPassword, precisaRegravarSenha, verifyPassword } from "./_core/auth-utils.js";
import { createHmac } from "crypto";
import { tratarLogin, type ArmazemTentativas, type DependenciasLogin } from "./_core/login-seguro.js";

afterEach(() => vi.restoreAllMocks());

const caller = (user: Record<string, unknown> | null) =>
  appRouter.createCaller({ user, req: { headers: {} }, res: { clearCookie: vi.fn() } } as never);

const ataque = `<img src=x onerror="fetch('/api/trpc')">`;

describe("SEG-01: dado de formulário público não vira HTML no e-mail", () => {
  it("escapa nome, tipo de projeto e cidade na confirmação de orçamento", () => {
    const { html } = budgetConfirmationTemplate({ name: ataque, email: "a@b.c", projectType: ataque, city: ataque } as never);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });

  it("escapa os templates antigos de email.ts", () => {
    expect(emailTemplates.budgetConfirmation(ataque, ataque, ataque).html).not.toContain("<img");
    expect(emailTemplates.budgetUpdate(ataque, ataque, ataque).html).not.toContain("<img");
  });
});

describe("SEG-02: histórico de e-mails só para o admin e sem o link de senha", () => {
  const registro = {
    id: 1,
    htmlContent: `<a href="https://site/definir-senha/abc123DEF">Definir</a> e https://site/definir-senha/xyz`,
  };

  it("oculta o token do link de definir senha", () => {
    expect(ocultarSegredosDoLog(registro.htmlContent)).toBe(
      `<a href="https://site/definir-senha/[oculto]">Definir</a> e https://site/definir-senha/[oculto]`,
    );
    const { html } = primeiroAcessoTemplate({ name: "Ana", link: "https://site/definir-senha/tok", novoUsuario: true });
    expect(ocultarSegredosDoLog(html)).not.toContain("/definir-senha/tok");
  });

  it("colaborador (com qualquer módulo) e corretor não leem o histórico", async () => {
    const lista = vi.spyOn(db, "getAllEmailLogs").mockResolvedValue([registro] as never);
    for (const user of [
      { id: 2, role: "colaborador", active: true, permissions: JSON.stringify(["obras", "crm", "whatsapp"]) },
      { id: 3, role: "corretor", active: true },
    ]) {
      await expect(caller(user).emails.getAll()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller(user).emails.getById({ id: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller(user).emails.getRecent({})).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(lista).not.toHaveBeenCalled();
  });

  it("admin lê, e os registros antigos chegam com o link oculto", async () => {
    vi.spyOn(db, "getAllEmailLogs").mockResolvedValue([registro] as never);
    vi.spyOn(db, "getEmailLogById").mockResolvedValue(registro as never);
    const admin = caller({ id: 1, role: "admin", active: true });
    const [lido] = await admin.emails.getAll();
    expect(lido.htmlContent).not.toContain("abc123DEF");
    expect((await admin.emails.getById({ id: 1 })).htmlContent).toContain("/definir-senha/[oculto]");
  });
});

describe("SEG-03: senha forte e limite de tentativas", () => {
  it("grava no formato scrypt que cabe na coluna (varchar 128) e confere", () => {
    const h = hashPassword("Senha#Forte1");
    expect(h.startsWith("scrypt$")).toBe(true);
    expect(h.length).toBeLessThanOrEqual(128);
    expect(verifyPassword("Senha#Forte1", h)).toBe(true);
    expect(verifyPassword("errada", h)).toBe(false);
    expect(precisaRegravarSenha(h)).toBe(false);
  });

  it("aceita o formato antigo só para conferir e pede regravação", () => {
    const salt = "a1b2c3";
    const antigo = `${salt}:${createHmac("sha256", salt).update("velha").digest("hex")}`;
    expect(verifyPassword("velha", antigo)).toBe(true);
    expect(verifyPassword("outra", antigo)).toBe(false);
    expect(precisaRegravarSenha(antigo)).toBe(true);
  });

  function armazemEmMemoria(): ArmazemTentativas & { falhas: Map<string, number> } {
    const falhas = new Map<string, number>();
    return {
      falhas,
      async minutosBloqueado(chaves) {
        return chaves.some(c => (falhas.get(c.chave) ?? 0) >= c.limite) ? 15 : 0;
      },
      async registrarFalha(chaves) {
        for (const c of chaves) falhas.set(c.chave, (falhas.get(c.chave) ?? 0) + 1);
      },
      async limpar(chave) {
        falhas.delete(chave);
      },
    };
  }

  function chamada(email: string, password: string, deps: DependenciasLogin) {
    const res: Record<string, any> = { statusCode: 200, body: undefined, cookie: vi.fn() };
    res.status = vi.fn((c: number) => { res.statusCode = c; return res; });
    res.json = vi.fn((b: unknown) => { res.body = b; return res; });
    const req = { body: { email, password }, headers: { "x-forwarded-for": "200.1.1.1" }, protocol: "https", get: () => "x" };
    return tratarLogin(req as never, res as never, deps).then(() => res);
  }

  it("bloqueia depois de 5 senhas erradas para o mesmo e-mail, mesmo acertando depois", async () => {
    const armazem = armazemEmMemoria();
    const user = { id: 7, name: "Ana", email: "ana@x.com", role: "admin", active: true, sessionVersion: 0, permissions: null, passwordHash: hashPassword("certa") };
    const deps: DependenciasLogin = { buscarUsuario: async () => user as never, regravarSenha: vi.fn(), armazem };
    for (let i = 0; i < 5; i++) expect((await chamada("ana@x.com", "errada", deps)).statusCode).toBe(401);
    const bloqueado = await chamada("ana@x.com", "certa", deps);
    expect(bloqueado.statusCode).toBe(429);
    expect(String(bloqueado.body.error)).toMatch(/Muitas tentativas/);
  });

  it("login certo com senha no formato antigo regrava no formato novo", async () => {
    const salt = "ff00";
    const user = {
      id: 8, name: "Bia", email: "bia@x.com", role: "colaborador", active: true, sessionVersion: 0, permissions: "[]",
      passwordHash: `${salt}:${createHmac("sha256", salt).update("velha").digest("hex")}`,
    };
    const regravarSenha = vi.fn();
    const res = await chamada("bia@x.com", "velha", { buscarUsuario: async () => user as never, regravarSenha, armazem: armazemEmMemoria() });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toHaveProperty("passwordHash");
    expect(regravarSenha).toHaveBeenCalledWith(8, expect.stringMatching(/^scrypt\$/));
  });

  it("usuário desativado não entra; e-mail inexistente responde igual à senha errada", async () => {
    const user = { id: 9, name: "C", email: "c@x.com", role: "colaborador", active: false, sessionVersion: 0, permissions: null, passwordHash: hashPassword("x") };
    const deps: DependenciasLogin = { buscarUsuario: async e => (e === "c@x.com" ? (user as never) : undefined), regravarSenha: vi.fn(), armazem: armazemEmMemoria() };
    expect((await chamada("c@x.com", "x", deps)).statusCode).toBe(403);
    const inexistente = await chamada("nao@x.com", "x", deps);
    expect(inexistente.statusCode).toBe(401);
    expect(inexistente.body.error).toBe("Email ou senha incorretos");
  });

  it("o limite nunca derruba o login quando a tabela falha", async () => {
    const quebrado: ArmazemTentativas = {
      minutosBloqueado: async () => { throw new Error("relation does not exist"); },
      registrarFalha: async () => { throw new Error("x"); },
      limpar: async () => { throw new Error("x"); },
    };
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = { id: 10, name: "D", email: "d@x.com", role: "admin", active: true, sessionVersion: 0, permissions: null, passwordHash: hashPassword("ok") };
    const res = await chamada("d@x.com", "ok", { buscarUsuario: async () => user as never, regravarSenha: vi.fn(), armazem: quebrado });
    expect(res.statusCode).toBe(200);
  });
});

describe("SEG-04: auth.me não manda segredo ao navegador", () => {
  it("tira o hash da senha e o token de primeiro acesso", async () => {
    const me = await caller({
      id: 1, role: "admin", active: true, name: "Admin",
      passwordHash: "scrypt$...", tokenPrimeiroAcesso: "tok", tokenPrimeiroAcessoExpiraEm: new Date(),
    }).auth.me();
    expect(me).toMatchObject({ id: 1, role: "admin", name: "Admin" });
    expect(me).not.toHaveProperty("passwordHash");
    expect(me).not.toHaveProperty("tokenPrimeiroAcesso");
    expect(me).not.toHaveProperty("tokenPrimeiroAcessoExpiraEm");
    expect(await caller(null).auth.me()).toBeNull();
  });
});
