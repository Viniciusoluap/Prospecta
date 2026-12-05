// EPIC-034 C-1 — decisões do dono em 05/12/2026: máscara de dinheiro (item 6), perfil sem e-mail e troca do e-mail
// de login confirmada pelo e-mail novo (item 8), template padrão do WhatsApp editado sem cópia (item 10) e lembrete
// MCMV às 08h de Imperatriz (item 12). Sem dado pessoal real: só nomes e endereços fictícios.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./db.js", async orig => ({ ...(await orig<typeof import("./db.js")>()), getDb: vi.fn(), updateUserProfile: vi.fn() }));
vi.mock("./_core/email-smtp.js", async orig => ({ ...(await orig<typeof import("./_core/email-smtp.js")>()), sendEmail: vi.fn(async () => true) }));

import * as schema from "../drizzle/schema.js";
import { eq } from "drizzle-orm";
import { getDb, updateUserProfile } from "./db.js";
import { ocultarSegredosDoLog, sendEmail, trocaEmailAvisoTemplate, trocaEmailConfirmacaoTemplate } from "./_core/email-smtp.js";
import { appRouter } from "./routers.js";
import {
  confirmarTrocaDeEmail,
  FRASE_EMAIL_EM_USO,
  FRASE_MUITAS_TROCAS,
  LIMITE_TROCA_POR_DESTINATARIO_DIA,
  LIMITE_TROCA_POR_HORA,
  hashDoToken,
  INTERVALO_MINIMO_PEDIDOS_MS,
  mascararEmail,
  pedirTrocaDeEmail,
  repositorioPadrao,
  VALIDADE_TROCA_EMAIL_MS,
  type EnvioEmail,
} from "./troca-email.js";
import { aplicarEdicao, finalizarTexto, type EstadoNumero, type OpcoesNumero } from "../shared/numero-mascara";
import { WHATSAPP_TEMPLATES } from "../shared/whatsapp/templates";

// ── Item 6: máscara de dinheiro ────────────────────────────────────────────────────────────────────────────────────

function digitar(teclas: string, opcoes: OpcoesNumero = {}, inicio: EstadoNumero = { texto: "", numero: null, cursor: 0 }): EstadoNumero {
  let estado = inicio;
  for (const tecla of teclas) {
    const novo = estado.texto.slice(0, estado.cursor) + tecla + estado.texto.slice(estado.cursor);
    estado = aplicarEdicao(estado.texto, novo, estado.cursor + 1, opcoes);
  }
  return estado;
}
const backspace = (e: EstadoNumero, opcoes: OpcoesNumero = {}) =>
  aplicarEdicao(e.texto, e.texto.slice(0, e.cursor - 1) + e.texto.slice(e.cursor), e.cursor - 1, opcoes);
const colar = (texto: string, opcoes: OpcoesNumero = {}) => aplicarEdicao("", texto, texto.length, opcoes);

describe("item 6 — o ponto digitado separa milhar; a vírgula é o centavo", () => {
  it('"45.000,00" digitado tecla a tecla dá 45.000,00 (antes dava 45,00)', () => {
    const e = digitar("45.000,00");
    expect(e).toEqual({ texto: "45.000,00", numero: 45000, cursor: 9 });
    expect(finalizarTexto(e.numero)).toBe("45.000,00");
  });

  it("cada passo da digitação mostra o que a pessoa vê", () => {
    expect(digitar("45.")).toEqual({ texto: "45.", numero: 45, cursor: 3 });
    expect(digitar("45.0")).toEqual({ texto: "45.0", numero: 45, cursor: 4 });
    expect(digitar("45.00")).toEqual({ texto: "45.00", numero: 45, cursor: 5 });
    expect(digitar("45.000")).toEqual({ texto: "45.000", numero: 45000, cursor: 6 });
    expect(digitar("45.000,")).toEqual({ texto: "45.000,", numero: 45000, cursor: 7 });
  });

  it("vários milhares digitados com ponto e com vírgula no fim", () => {
    expect(digitar("1.000.500").numero).toBe(1000500);
    expect(digitar("1.250.000,75")).toEqual({ texto: "1.250.000,75", numero: 1250000.75, cursor: 12 });
    expect(digitar("250000,5").texto).toBe("250.000,5");
  });

  it("colar continua certo", () => {
    expect(colar("45.000,00")).toMatchObject({ texto: "45.000,00", numero: 45000 });
    expect(colar("45000")).toMatchObject({ texto: "45.000", numero: 45000 });
    expect(colar("45000,5")).toMatchObject({ texto: "45.000,5", numero: 45000.5 });
    expect(colar("R$ 45.000,00")).toMatchObject({ numero: 45000 });
  });

  it("revisão #373: colar dígitos depois do ponto pendente mantém os zeros à esquerda", () => {
    expect(aplicarEdicao("45.", "45.000", 6, { casas: 2 })).toMatchObject({ numero: 45000 });
    expect(aplicarEdicao("45.", "45.01", 5, { casas: 2 }).numero).toBe(45.01);
  });

  it("teclado de celular só com ponto: 1–2 dígitos depois do ponto e nenhuma vírgula = centavos ao sair do campo", () => {
    const e = digitar("1500.25");
    expect(e.numero).toBe(1500.25);
    expect(finalizarTexto(e.numero)).toBe("1.500,25");
    expect(finalizarTexto(digitar("45.5").numero)).toBe("45,50");
    expect(finalizarTexto(digitar(".5").numero)).toBe("0,50");
  });

  it('com ponto pendente: "," só logo depois do ponto; segundo ponto é ignorado', () => {
    expect(digitar("45.,50")).toEqual({ texto: "45,50", numero: 45.5, cursor: 5 });
    expect(digitar("45.5,")).toEqual({ texto: "45.5", numero: 45.5, cursor: 4 });
    expect(digitar("45..")).toEqual({ texto: "45.", numero: 45, cursor: 3 });
    expect(digitar("45,5.")).toEqual({ texto: "45,5", numero: 45.5, cursor: 4 });
  });

  it("backspace no ponto pendente apaga só o ponto; nos dígitos depois dele, só o dígito", () => {
    expect(backspace(digitar("45."))).toEqual({ texto: "45", numero: 45, cursor: 2 });
    expect(backspace(digitar("45.0"))).toEqual({ texto: "45.", numero: 45, cursor: 3 });
    // o ponto de milhar posto pela máscara continua como antes (não vira decimal ao apagar)
    expect(backspace(digitar("1234"))).toEqual({ texto: "123", numero: 123, cursor: 3 });
    expect(backspace({ texto: "1.234", numero: 1234, cursor: 5 })).toEqual({ texto: "123", numero: 123, cursor: 3 });
  });

  it("campo sem casas decimais e percentuais não mudam", () => {
    expect(digitar("1.500", { casas: 0 })).toEqual({ texto: "1.500", numero: 1500, cursor: 5 });
    expect(digitar("2.345", { casas: 4, pontoDecimal: true })).toMatchObject({ texto: "2,345", numero: 2.345 });
  });
});

// ── Item 8: troca do e-mail de login ──────────────────────────────────────────────────────────────────────────────

const TABELAS = ["users", "leads", "trocaEmailPendente", "whatsappTemplates"];
async function criarBanco() {
  const { generateDrizzleJson, generateMigration } = createRequire(import.meta.url)("drizzle-kit/api");
  const escolhidas: Record<string, unknown> = {};
  for (const [nome, valor] of Object.entries(schema)) if (TABELAS.includes(nome) || nome.endsWith("Enum")) escolhidas[nome] = valor;
  const passos: string[] = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(escolhidas));
  const pg = new PGlite();
  await pg.exec(passos.join(";\n"));
  // Contador dos tetos (mesma tabela do login, migração 0177), para a troca de e-mail usar o contador real.
  await pg.exec(`ALTER TABLE troca_email_pendente ADD COLUMN IF NOT EXISTS session_version integer`);
  await pg.exec(`CREATE TABLE auth_login_tentativas (chave text PRIMARY KEY, falhas integer NOT NULL DEFAULT 0,
    primeira_falha timestamptz NOT NULL DEFAULT now(), bloqueado_ate timestamptz)`);
  return { pg, db: drizzle(pg) };
}

let banco: Awaited<ReturnType<typeof criarBanco>>;
const q = async <T = Record<string, unknown>>(s: string) => (await banco.pg.query<T>(s)).rows;

beforeEach(async () => {
  banco = await criarBanco();
  vi.mocked(getDb).mockReturnValue(banco.db as never);
  vi.mocked(updateUserProfile).mockImplementation(async (id, perfil) => {
    if (Object.keys(perfil).length) await banco.db.update(schema.users).set(perfil).where(eq(schema.users.id, id));
  });
  vi.mocked(sendEmail).mockClear();
  await banco.pg.exec(`
    INSERT INTO users (id, "openId", name, email, role, "sessionVersion") VALUES
      (1, 'u1', 'Pessoa Teste', 'antigo@exemplo.test', 'colaborador', 3),
      (2, 'u2', 'Outra Pessoa', 'ocupado@exemplo.test', 'corretor', 0),
      (3, 'u3', 'Sem Email', NULL, 'cliente', 0);
  `);
});
afterEach(async () => {
  await banco.pg.close();
});

const caller = (user: Record<string, unknown> | null) =>
  appRouter.createCaller({ user, req: { headers: {} }, res: { clearCookie: vi.fn() } } as never);
const usuario1 = { id: 1, role: "colaborador", active: true, name: "Pessoa Teste", email: "antigo@exemplo.test", permissions: "[]" };

function envioFalso() {
  const enviados: Parameters<EnvioEmail>[0][] = [];
  const enviar: EnvioEmail = async d => {
    enviados.push(d);
    return true;
  };
  return { enviados, enviar };
}
const tokenDoLink = (html: string) => /\/confirmar-email\/([a-f0-9]{64})/.exec(html)?.[1] ?? "";

describe("item 8 — perfil sem e-mail", () => {
  it("salva o perfil com e-mail vazio e não apaga o e-mail de login", async () => {
    await expect(caller(usuario1).user.updateProfile({ name: "Pessoa Nova", email: "" })).resolves.toEqual({ success: true, emailPendente: null, emailEnviado: null });
    expect(await q(`SELECT name, email, "sessionVersion" FROM users WHERE id = 1`)).toEqual([{ name: "Pessoa Nova", email: "antigo@exemplo.test", sessionVersion: 3 }]);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("e-mail inválido é recusado; o mesmo e-mail (outra caixa) não gera pedido", async () => {
    await expect(caller(usuario1).user.updateProfile({ email: "nao-e-email" })).rejects.toThrow(/E-mail inválido/);
    await expect(caller(usuario1).user.updateProfile({ email: " ANTIGO@exemplo.test " })).resolves.toMatchObject({ emailPendente: null });
    expect(await q(`SELECT * FROM troca_email_pendente`)).toEqual([]);
  });
});

describe("item 8 — trocar o e-mail de login exige confirmação pelo e-mail novo", () => {
  it("pedido: grava só o hash, manda o link ao novo e o aviso (sem link) ao antigo; o login continua o mesmo", async () => {
    const r = await caller(usuario1).user.updateProfile({ name: "Pessoa Teste", email: "Novo@Exemplo.test" });
    expect(r).toEqual({ success: true, emailPendente: "novo@exemplo.test", emailEnviado: true });
    expect(await q(`SELECT email, "sessionVersion" FROM users WHERE id = 1`)).toEqual([{ email: "antigo@exemplo.test", sessionVersion: 3 }]);

    const chamadas = vi.mocked(sendEmail).mock.calls.map(c => c[0]);
    expect(chamadas.map(c => [c.to, c.templateType])).toEqual([["novo@exemplo.test", "troca_email"], ["antigo@exemplo.test", "troca_email"]]);
    const token = tokenDoLink(chamadas[0].html);
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(chamadas[1].html).not.toContain("/confirmar-email/");
    expect(chamadas[1].html).toContain("no***@exemplo.test");

    const [pedido] = await q<{ email_novo: string; token_hash: string; expira_em: Date }>(`SELECT email_novo, token_hash, expira_em FROM troca_email_pendente WHERE user_id = 1`);
    expect(pedido.email_novo).toBe("novo@exemplo.test");
    expect(pedido.token_hash).toBe(hashDoToken(token));
    expect(pedido.token_hash).not.toBe(token);
    expect(await caller(usuario1).user.emailPendente()).toMatchObject({ email: "novo@exemplo.test" });

    // confirmar troca o e-mail e derruba as sessões antigas; o link é de uso único
    await expect(caller(null).user.confirmarTrocaEmail({ token })).resolves.toEqual({ success: true, email: "novo@exemplo.test" });
    expect(await q(`SELECT email, "sessionVersion" FROM users WHERE id = 1`)).toEqual([{ email: "novo@exemplo.test", sessionVersion: 4 }]);
    expect(await q(`SELECT * FROM troca_email_pendente`)).toEqual([]);
    await expect(caller(null).user.confirmarTrocaEmail({ token })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("recusa e-mail de outra conta (no pedido e na confirmação)", async () => {
    await expect(caller(usuario1).user.updateProfile({ email: "OCUPADO@exemplo.test" })).rejects.toMatchObject({ code: "CONFLICT", message: FRASE_EMAIL_EM_USO });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(await q(`SELECT * FROM troca_email_pendente`)).toEqual([]);

    await caller(usuario1).user.updateProfile({ email: "livre@exemplo.test" });
    const token = tokenDoLink(vi.mocked(sendEmail).mock.calls[0][0].html);
    await banco.pg.exec(`UPDATE users SET email = 'livre@exemplo.test' WHERE id = 2`);
    await expect(caller(null).user.confirmarTrocaEmail({ token })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await q(`SELECT email FROM users WHERE id = 1`)).toEqual([{ email: "antigo@exemplo.test" }]);
  });

  it("quem não tinha e-mail recebe só o link (não há e-mail antigo para avisar)", async () => {
    const r = await caller({ id: 3, role: "cliente", active: true, name: "Sem Email", email: null }).user.updateProfile({ email: "primeiro@exemplo.test" });
    expect(r.emailPendente).toBe("primeiro@exemplo.test");
    expect(vi.mocked(sendEmail).mock.calls.map(c => c[0].to)).toEqual(["primeiro@exemplo.test"]);
  });

  it("salvar de novo não reenvia; outro endereço logo em seguida espera 1 minuto; voltar ao atual cancela", async () => {
    const { enviados, enviar } = envioFalso();
    const deps = { repo: repositorioPadrao, enviar };
    const t0 = new Date("2026-12-05T12:00:00Z");
    await pedirTrocaDeEmail(usuario1, "novo@exemplo.test", deps, t0);
    expect(await pedirTrocaDeEmail(usuario1, "novo@exemplo.test", deps, new Date(t0.getTime() + 5_000))).toMatchObject({ situacao: "ja_pendente" });
    expect(enviados).toHaveLength(2);
    await expect(pedirTrocaDeEmail(usuario1, "outro@exemplo.test", deps, new Date(t0.getTime() + 5_000))).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    await pedirTrocaDeEmail(usuario1, "outro@exemplo.test", deps, new Date(t0.getTime() + INTERVALO_MINIMO_PEDIDOS_MS + 1));
    expect(await q(`SELECT email_novo FROM troca_email_pendente`)).toEqual([{ email_novo: "outro@exemplo.test" }]);
    // o link do primeiro pedido deixou de valer
    await expect(confirmarTrocaDeEmail(tokenDoLink(enviados[0].html), repositorioPadrao, t0)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await pedirTrocaDeEmail(usuario1, "antigo@exemplo.test", deps, t0);
    expect(await q(`SELECT * FROM troca_email_pendente`)).toEqual([]);
  });

  it("QA I-1: cancelar e pedir de novo não contorna o teto; a checagem de \"e-mail em uso\" também conta", async () => {
    const { enviados, enviar } = envioFalso();
    const deps = { repo: repositorioPadrao, enviar };
    let t = new Date("2026-12-05T12:00:00Z").getTime();
    // ciclo pede → cancela (volta ao atual) → pede outro endereço: só LIMITE_TROCA_POR_HORA pedidos passam
    for (let i = 0; i < LIMITE_TROCA_POR_HORA; i++) {
      await pedirTrocaDeEmail(usuario1, `alvo${i}@exemplo.test`, deps, new Date(t));
      await pedirTrocaDeEmail(usuario1, "antigo@exemplo.test", deps, new Date(t));
      t += 1_000;
    }
    await expect(pedirTrocaDeEmail(usuario1, "mais@exemplo.test", deps, new Date(t))).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS", message: FRASE_MUITAS_TROCAS });
    // a consulta de cadastro (CONFLICT) fica atrás do teto: não revela mais nada
    await expect(pedirTrocaDeEmail(usuario1, "ocupado@exemplo.test", deps, new Date(t))).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    const confirmacoes = enviados.filter(e => /confirmar-email/.test(e.html));
    expect(confirmacoes).toHaveLength(LIMITE_TROCA_POR_HORA);
  });

  it("QA I-1: o mesmo destinatário recebe no máximo LIMITE_TROCA_POR_DESTINATARIO_DIA confirmações por dia", async () => {
    const { enviar } = envioFalso();
    const deps = { repo: repositorioPadrao, enviar };
    const t0 = new Date("2026-12-05T12:00:00Z");
    const usuarios = [usuario1, { ...usuario1, id: 2, email: "ocupado@exemplo.test" }, { ...usuario1, id: 3, email: null }];
    await banco.pg.exec(`INSERT INTO users (id, "openId", name, email, role) VALUES (4, 'u4', 'Quarta', 'q@exemplo.test', 'cliente')`);
    usuarios.push({ ...usuario1, id: 4, email: "q@exemplo.test" });
    for (let i = 0; i < LIMITE_TROCA_POR_DESTINATARIO_DIA; i++) await pedirTrocaDeEmail(usuarios[i], "vitima@exemplo.test", deps, t0);
    await expect(pedirTrocaDeEmail(usuarios[3], "vitima@exemplo.test", deps, t0)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("QA I-2: envio que falha não deixa pedido pendente; salvar de novo tenta enviar outra vez", async () => {
    const enviados: string[] = [];
    let falhar = true;
    const enviar: EnvioEmail = async d => { enviados.push(d.to); return !falhar; };
    const t0 = new Date("2026-12-05T12:00:00Z");
    expect(await pedirTrocaDeEmail(usuario1, "novo@exemplo.test", { repo: repositorioPadrao, enviar }, t0)).toMatchObject({ situacao: "pendente", emailEnviado: false });
    expect(await q(`SELECT * FROM troca_email_pendente`)).toEqual([]);
    falhar = false;
    expect(await pedirTrocaDeEmail(usuario1, "novo@exemplo.test", { repo: repositorioPadrao, enviar }, new Date(t0.getTime() + 5_000))).toMatchObject({ situacao: "pendente", emailEnviado: true });
    expect(enviados.filter(e => e === "novo@exemplo.test")).toHaveLength(2);
    expect(await q(`SELECT email_novo FROM troca_email_pendente`)).toEqual([{ email_novo: "novo@exemplo.test" }]);
    // envio que lança exceção também não deixa pedido
    await pedirTrocaDeEmail(usuario1, "antigo@exemplo.test", { repo: repositorioPadrao, enviar }, t0);
    const lanca: EnvioEmail = async () => { throw new Error("smtp fora"); };
    await expect(pedirTrocaDeEmail(usuario1, "x@exemplo.test", { repo: repositorioPadrao, enviar: lanca }, new Date(t0.getTime() + 120_000))).resolves.toMatchObject({ emailEnviado: false });
    expect(await q(`SELECT * FROM troca_email_pendente`)).toEqual([]);
  });

  it("QA M-1/M-2: a troca invalida o link de definir senha e não deixa duas contas com o mesmo e-mail", async () => {
    await banco.pg.exec(`UPDATE users SET "tokenPrimeiroAcesso" = 'tok-antigo', "tokenPrimeiroAcessoExpiraEm" = now() + interval '1 day' WHERE id = 1`);
    const { enviados, enviar } = envioFalso();
    const t0 = new Date("2026-12-05T12:00:00Z");
    await pedirTrocaDeEmail(usuario1, "novo@exemplo.test", { repo: repositorioPadrao, enviar }, t0);
    await confirmarTrocaDeEmail(tokenDoLink(enviados[0].html), repositorioPadrao, t0);
    expect(await q(`SELECT email, "tokenPrimeiroAcesso", "tokenPrimeiroAcessoExpiraEm" FROM users WHERE id = 1`))
      .toEqual([{ email: "novo@exemplo.test", tokenPrimeiroAcesso: null, tokenPrimeiroAcessoExpiraEm: null }]);
    // outra conta já com o endereço: o UPDATE não troca (corrida entre duas confirmações)
    expect(await repositorioPadrao.trocarEmail(3, "novo@exemplo.test")).toBe(false);
    expect(await q(`SELECT email FROM users WHERE id = 3`)).toEqual([{ email: null }]);
  });

  it("revisão #373 (P1): sessões derrubadas depois do pedido (senha redefinida) invalidam o link", async () => {
    const { enviados, enviar } = envioFalso();
    const t0 = new Date("2026-12-05T12:00:00Z");
    await pedirTrocaDeEmail(usuario1, "novo@exemplo.test", { repo: repositorioPadrao, enviar }, t0);
    expect(await q(`SELECT session_version FROM troca_email_pendente`)).toEqual([{ session_version: 3 }]);
    await banco.pg.exec(`UPDATE users SET "sessionVersion" = "sessionVersion" + 1 WHERE id = 1`);
    await expect(confirmarTrocaDeEmail(tokenDoLink(enviados[0].html), repositorioPadrao, t0)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await q(`SELECT email FROM users WHERE id = 1`)).toEqual([{ email: "antigo@exemplo.test" }]);
  });

  it("link vencido (24 h) ou fora do formato não troca nada", async () => {
    const { enviados, enviar } = envioFalso();
    const t0 = new Date("2026-12-05T12:00:00Z");
    await pedirTrocaDeEmail(usuario1, "novo@exemplo.test", { repo: repositorioPadrao, enviar }, t0);
    const token = tokenDoLink(enviados[0].html);
    await expect(confirmarTrocaDeEmail(token, repositorioPadrao, new Date(t0.getTime() + VALIDADE_TROCA_EMAIL_MS + 1))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller(null).user.confirmarTrocaEmail({ token: "abc" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller(null).user.confirmarTrocaEmail({ token: token.toUpperCase() })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await q(`SELECT email FROM users WHERE id = 1`)).toEqual([{ email: "antigo@exemplo.test" }]);
  });

  it("o link nunca fica no histórico de e-mails e os textos são escapados", () => {
    const { html } = trocaEmailConfirmacaoTemplate({ name: `<img src=x onerror="x()">`, link: "https://site/confirmar-email/abc123", validadeHoras: 24 });
    expect(html).not.toContain("<img");
    expect(ocultarSegredosDoLog(html)).not.toContain("abc123");
    expect(ocultarSegredosDoLog(html)).toContain("/confirmar-email/[oculto]");
    expect(ocultarSegredosDoLog("https://site/definir-senha/tok")).toBe("https://site/definir-senha/[oculto]");
    expect(trocaEmailAvisoTemplate({ name: "<b>", emailNovoMascarado: "<i>" }).html).not.toMatch(/<b>|<i>/);
    expect(mascararEmail("ab@x.test")).toBe("a***@x.test");
    expect(mascararEmail("semarroba")).toBe("***");
  });

  it("a migração 0183 é aditiva e cria o que o schema declara", () => {
    const sql = readFileSync(new URL("../drizzle/0183_troca_email_pendente.sql", import.meta.url), "utf8");
    expect(sql).toMatch(/ADD VALUE IF NOT EXISTS 'troca_email'/);
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS "troca_email_pendente"/);
    const semComentarios = sql.split("\n").filter(l => !l.trim().startsWith("--")).join("\n");
    expect(semComentarios).not.toMatch(/\b(DROP|TRUNCATE|UPDATE|DELETE\s+FROM|ALTER\s+TABLE)\b/i);
  });
});

// ── Item 10: template padrão do WhatsApp ─────────────────────────────────────────────────────────────────────────

describe("item 10 — editar o template padrão grava o próprio padrão (sem cópia)", () => {
  const admin = () => caller({ id: 1, role: "admin", active: true, name: "Admin", permissions: "[]" });
  const padrao = WHATSAPP_TEMPLATES[0];

  it("banco sem templates: a lista vem do código; editar um padrão grava no slug dele e os outros continuam na tela", async () => {
    const antes = await admin().whatsapp.templates();
    expect(antes.map(t => t.id)).toEqual(WHATSAPP_TEMPLATES.map(t => t.id));
    await admin().whatsapp.salvarTemplate({ slugPadrao: padrao.id, nome: padrao.name, categoria: padrao.category, conteudo: "Olá, {{nome}}! Texto revisado." });
    const linhas = await q<{ slug: string; conteudo: string }>(`SELECT slug, conteudo FROM whatsapp_templates ORDER BY id`);
    expect(linhas.some(l => l.slug.startsWith("personalizado-"))).toBe(false);
    expect(linhas.map(l => l.slug).sort()).toEqual(WHATSAPP_TEMPLATES.map(t => t.id).sort());
    expect(linhas.find(l => l.slug === padrao.id)?.conteudo).toBe("Olá, {{nome}}! Texto revisado.");
    const depois = await admin().whatsapp.templates();
    expect(depois).toHaveLength(WHATSAPP_TEMPLATES.length);
    expect(depois.find(t => t.name === padrao.name)?.body).toBe("Olá, {{nome}}! Texto revisado.");
  });

  it("editar de novo atualiza a mesma linha; padrão já no banco não é sobrescrito pelos outros", async () => {
    const outro = WHATSAPP_TEMPLATES[1];
    await banco.pg.exec(`INSERT INTO whatsapp_templates (slug, nome, categoria, conteudo) VALUES ('${outro.id}', 'Meu texto', 'X', 'Já editado')`);
    await admin().whatsapp.salvarTemplate({ slugPadrao: padrao.id, nome: padrao.name, categoria: padrao.category, conteudo: "Versão 1 {{nome}}" });
    await admin().whatsapp.salvarTemplate({ slugPadrao: padrao.id, nome: padrao.name, categoria: padrao.category, conteudo: "Versão 2 {{nome}}" });
    expect(await q(`SELECT conteudo FROM whatsapp_templates WHERE slug = '${padrao.id}'`)).toEqual([{ conteudo: "Versão 2 {{nome}}" }]);
    expect(await q(`SELECT conteudo FROM whatsapp_templates WHERE slug = '${outro.id}'`)).toEqual([{ conteudo: "Já editado" }]);
    expect(await q(`SELECT count(*)::int AS n FROM whatsapp_templates`)).toEqual([{ n: WHATSAPP_TEMPLATES.length }]);
  });

  it("slug que não é de template padrão é recusado; template novo continua criando um personalizado", async () => {
    await expect(admin().whatsapp.salvarTemplate({ slugPadrao: "cv-reativacao", nome: "Xx", categoria: "Yy", conteudo: "Zz" })).rejects.toThrow(/padrão desconhecido/);
    await admin().whatsapp.salvarTemplate({ nome: "Novo texto", categoria: "Geral", conteudo: "Oi {{nome}}" });
    expect((await q<{ slug: string }>(`SELECT slug FROM whatsapp_templates`))[0].slug).toMatch(/^personalizado-/);
  });
});

// ── Item 12: lembrete MCMV às 08h de Imperatriz ──────────────────────────────────────────────────────────────────

describe("item 12 — lembrete MCMV às 08h de Imperatriz (UTC−3)", () => {
  it('vercel.json agenda "0 11 * * *"', () => {
    const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as { crons: { path: string; schedule: string }[] };
    expect(vercel.crons.find(c => c.path === "/api/cron/mcmv-reminder")?.schedule).toBe("0 11 * * *");
  });
});
