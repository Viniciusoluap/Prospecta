/**
 * Login com limite de tentativas e regravação da senha no formato forte (auditoria 04/12, SEG-03).
 * Usado pelo servidor da Vercel (api/index.ts) e pelo servidor local (server/_core/index.ts).
 *
 * O limite fica no banco (tabela auth_login_tentativas, migração 0177), porque na Vercel cada chamada pode cair numa
 * instância diferente. As chaves são o e-mail e o IP passados por SHA-256: nenhum dado pessoal fica gravado em claro.
 */
import { createHash } from "crypto";
import type { Request, Response } from "express";
import { and, eq, sql } from "drizzle-orm";
import { getDb, getUserByEmail } from "../db.js";
import { users } from "../../drizzle/schema.js";
import { createSessionToken, hashPassword, precisaRegravarSenha, verifyPassword } from "./auth-utils.js";
import { getSessionCookieOptions } from "./cookies.js";
import { COOKIE_NAME } from "../../shared/const.js";

export const LIMITE_FALHAS_POR_EMAIL = 5;
export const LIMITE_FALHAS_POR_EMAIL_GLOBAL = 50;
export const LIMITE_FALHAS_POR_IP = 30;
export const JANELA_MINUTOS = 15;
export const BLOQUEIO_MINUTOS = 15;

/**
 * Uma chave do limite. `janelaMin`/`bloqueioMin` (EPIC-033 S-5) deixam a mesma tabela servir também aos formulários
 * públicos e ao setup do admin; sem eles valem os 15 minutos do login.
 */
export type Chave = { chave: string; limite: number; janelaMin?: number; bloqueioMin?: number };

export function resumo(valor: string): string {
  return createHash("sha256").update(valor).digest("hex");
}

/**
 * IP de quem chama. Revisão do PR #358: cabeçalho encaminhado só vale onde um proxy confiável o escreve.
 * - Vercel (`VERCEL` definido): x-vercel-forwarded-for / x-real-ip / x-forwarded-for são gravados pela própria Vercel.
 * - Servidor próprio atrás de proxy: só com `TRUST_PROXY=1` (e o proxy precisa sobrescrever o x-forwarded-for).
 * - Senão: o endereço do socket (o cliente não escolhe o próprio IP mandando cabeçalho).
 */
export function ipDaRequisicao(req: Request, ambiente: NodeJS.ProcessEnv = process.env): string {
  const cab = (nome: string) => {
    const v = req.headers[nome];
    return (Array.isArray(v) ? v[0] : v)?.split(",")[0]?.trim();
  };
  const socket = req.socket?.remoteAddress;
  if (ambiente.VERCEL) return cab("x-vercel-forwarded-for") || cab("x-real-ip") || cab("x-forwarded-for") || socket || "desconhecido";
  if (ambiente.TRUST_PROXY === "1") return cab("x-forwarded-for") || socket || "desconhecido";
  return socket || "desconhecido";
}

/**
 * Três contadores (QA da S-1): e-mail + IP trava cedo (5); o e-mail sozinho só trava com muitas tentativas de vários
 * lugares (50), para ninguém conseguir bloquear a conta do admin com 5 senhas erradas; e o IP sozinho (30).
 */
export function chavesDoLogin(email: string, ip: string): Chave[] {
  return [
    { chave: `email-ip:${resumo(`${email}|${ip}`)}`, limite: LIMITE_FALHAS_POR_EMAIL },
    { chave: `email:${resumo(email)}`, limite: LIMITE_FALHAS_POR_EMAIL_GLOBAL },
    { chave: `ip:${resumo(ip)}`, limite: LIMITE_FALHAS_POR_IP },
  ];
}

export interface ArmazemTentativas {
  /**
   * Reserva uma tentativa ANTES de conferir a senha (atômico no banco: tentativas em paralelo não passam do limite).
   * Devolve os minutos de bloqueio (0 = pode tentar).
   */
  reservar(chaves: Chave[]): Promise<number>;
  /** Login certo: zera e-mail+IP e e-mail; devolve a tentativa reservada no contador do IP. */
  sucesso(chaves: Chave[]): Promise<void>;
}

export const armazemNoBanco: ArmazemTentativas = {
  async reservar(chaves) {
    const db = getDb();
    let minutos = 0;
    for (const { chave, limite, janelaMin = JANELA_MINUTOS, bloqueioMin = BLOQUEIO_MINUTOS } of chaves) {
      const resultado = await db.execute(sql`
        INSERT INTO auth_login_tentativas AS t (chave, falhas, primeira_falha, bloqueado_ate)
        VALUES (${chave}, 1, now(), NULL)
        ON CONFLICT (chave) DO UPDATE SET
          falhas = CASE WHEN t.bloqueado_ate > now() THEN t.falhas
                        WHEN t.primeira_falha < now() - make_interval(mins => ${janelaMin}) THEN 1
                        ELSE t.falhas + 1 END,
          primeira_falha = CASE WHEN t.bloqueado_ate > now() THEN t.primeira_falha
                                WHEN t.primeira_falha < now() - make_interval(mins => ${janelaMin}) THEN now()
                                ELSE t.primeira_falha END,
          bloqueado_ate = CASE WHEN t.bloqueado_ate > now() THEN t.bloqueado_ate ELSE NULL END
        RETURNING falhas, bloqueado_ate,
          CASE WHEN bloqueado_ate > now() THEN ceil(extract(epoch FROM (bloqueado_ate - now())) / 60)::int ELSE 0 END AS minutos`);
      const linha = (resultado as unknown as { rows?: Array<{ falhas: number; minutos: number }> }).rows?.[0];
      if (!linha) continue;
      // Revisão do PR #358: chave já bloqueada encerra aqui, sem reservar nas chaves mais largas (senão quem insiste numa
      // dupla e-mail+IP já travada enche o contador geral do e-mail e bloqueia a conta para todos os IPs).
      if (Number(linha.minutos) > 0) return Math.max(minutos, Number(linha.minutos));
      if (Number(linha.falhas) > limite) {
        await db.execute(sql`UPDATE auth_login_tentativas SET bloqueado_ate = now() + make_interval(mins => ${bloqueioMin})
          WHERE chave = ${chave} AND (bloqueado_ate IS NULL OR bloqueado_ate <= now())`);
        minutos = Math.max(minutos, bloqueioMin);
      }
    }
    return minutos;
  },
  async sucesso(chaves) {
    const db = getDb();
    for (const { chave } of chaves) {
      if (chave.startsWith("ip:")) {
        await db.execute(sql`UPDATE auth_login_tentativas SET falhas = greatest(falhas - 1, 0) WHERE chave = ${chave}`);
      } else {
        await db.execute(sql`DELETE FROM auth_login_tentativas WHERE chave = ${chave}`);
      }
    }
  },
};

/** Hash fictício: e-mail sem conta gasta o mesmo tempo que senha errada (não dá para descobrir contas pelo tempo). */
const HASH_FICTICIO = hashPassword("conta-inexistente-" + Math.random());

type UsuarioLogin = NonNullable<Awaited<ReturnType<typeof getUserByEmail>>>;

export interface DependenciasLogin {
  buscarUsuario(email: string): Promise<UsuarioLogin | undefined | null>;
  /** Só regrava se o hash guardado ainda é `hashAntigo` (uma troca de senha feita ao mesmo tempo não é desfeita). */
  regravarSenha(userId: number, passwordHash: string, hashAntigo: string): Promise<void>;
  armazem: ArmazemTentativas;
}

const dependenciasPadrao: DependenciasLogin = {
  buscarUsuario: getUserByEmail,
  async regravarSenha(userId, passwordHash, hashAntigo) {
    await getDb().update(users).set({ passwordHash }).where(and(eq(users.id, userId), eq(users.passwordHash, hashAntigo)));
  },
  armazem: armazemNoBanco,
};

/** O limite nunca derruba o login: se a tabela falhar, registra o erro e segue sem o limite. */
async function semDerrubar<T>(acao: () => Promise<T>, padrao: T): Promise<T> {
  try {
    return await acao();
  } catch (erro) {
    console.error("[auth/login] limite de tentativas indisponível:", erro instanceof Error ? erro.message : "erro");
    return padrao;
  }
}

export async function tratarLogin(req: Request, res: Response, deps: DependenciasLogin = dependenciasPadrao) {
  try {
    const { email, password } = (req.body ?? {}) as { email?: unknown; password?: unknown };
    if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
      return res.status(400).json({ error: "Email e senha são obrigatórios" });
    }
    const emailNormalizado = email.toLowerCase().trim();
    const chaves = chavesDoLogin(emailNormalizado, ipDaRequisicao(req));

    // Cada chamada conta como tentativa antes de conferir a senha; o login certo devolve a tentativa.
    const minutos = await semDerrubar(() => deps.armazem.reservar(chaves), 0);
    if (minutos > 0) {
      return res.status(429).json({
        error: `Muitas tentativas de login. Tente de novo em ${minutos} minuto${minutos === 1 ? "" : "s"}.`,
      });
    }

    const user = await deps.buscarUsuario(emailNormalizado);
    const senhaCerta = verifyPassword(password, user?.passwordHash || HASH_FICTICIO);
    if (!user || !user.passwordHash || !senhaCerta) {
      return res.status(401).json({ error: "Email ou senha incorretos" });
    }
    if (user.active === false) {
      return res.status(403).json({ error: "Usuário desativado. Procure o administrador." });
    }

    await semDerrubar(() => deps.armazem.sucesso(chaves), undefined);
    if (precisaRegravarSenha(user.passwordHash)) {
      await semDerrubar(() => deps.regravarSenha(user.id, hashPassword(password), user.passwordHash!), undefined);
    }

    // Item 02: login único — o perfil da conta decide o destino; nada a escolher.
    const token = await createSessionToken(user.id, user.name, user.sessionVersion);
    res.cookie(COOKIE_NAME, token, { ...getSessionCookieOptions(req), maxAge: 30 * 24 * 60 * 60 * 1000 });
    return res.json({ id: user.id, name: user.name, email: user.email, role: user.role, permissions: user.permissions });
  } catch (erro) {
    console.error("[auth/login]", erro instanceof Error ? erro.message : "erro");
    return res.status(500).json({ error: "Erro interno" });
  }
}
