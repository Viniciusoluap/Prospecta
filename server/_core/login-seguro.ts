/**
 * Login com limite de tentativas e regravação da senha no formato forte (auditoria 04/12, SEG-03).
 * Usado pelo servidor da Vercel (api/index.ts) e pelo servidor local (server/_core/index.ts).
 *
 * O limite fica no banco (tabela auth_login_tentativas, migração 0177), porque na Vercel cada chamada pode cair numa
 * instância diferente. As chaves são o e-mail e o IP passados por SHA-256: nenhum dado pessoal fica gravado em claro.
 */
import { createHash } from "crypto";
import type { Request, Response } from "express";
import { eq, sql } from "drizzle-orm";
import { getDb, getUserByEmail } from "../db.js";
import { users } from "../../drizzle/schema.js";
import { createSessionToken, hashPassword, precisaRegravarSenha, verifyPassword } from "./auth-utils.js";
import { getSessionCookieOptions } from "./cookies.js";
import { COOKIE_NAME } from "../../shared/const.js";

export const LIMITE_FALHAS_POR_EMAIL = 5;
export const LIMITE_FALHAS_POR_IP = 30;
export const JANELA_MINUTOS = 15;
export const BLOQUEIO_MINUTOS = 15;

type Chave = { chave: string; limite: number };

function resumo(valor: string): string {
  return createHash("sha256").update(valor).digest("hex");
}

/** IP de quem chama: na Vercel o primeiro endereço do x-forwarded-for é o do cliente. */
export function ipDaRequisicao(req: Request): string {
  const encaminhado = req.headers["x-forwarded-for"];
  const primeiro = (Array.isArray(encaminhado) ? encaminhado[0] : encaminhado)?.split(",")[0]?.trim();
  return primeiro || req.socket?.remoteAddress || "desconhecido";
}

export function chavesDoLogin(email: string, ip: string): Chave[] {
  return [
    { chave: `email:${resumo(email)}`, limite: LIMITE_FALHAS_POR_EMAIL },
    { chave: `ip:${resumo(ip)}`, limite: LIMITE_FALHAS_POR_IP },
  ];
}

export interface ArmazemTentativas {
  /** Minutos que faltam do bloqueio mais longo entre as chaves (0 = liberado). */
  minutosBloqueado(chaves: Chave[]): Promise<number>;
  registrarFalha(chaves: Chave[]): Promise<void>;
  limpar(chave: string): Promise<void>;
}

export const armazemNoBanco: ArmazemTentativas = {
  async minutosBloqueado(chaves) {
    const db = getDb();
    const lista = chaves.map(c => c.chave);
    const resultado = await db.execute(sql`
      SELECT ceil(extract(epoch FROM (max(bloqueado_ate) - now())) / 60)::int AS minutos
      FROM auth_login_tentativas
      WHERE chave IN (${sql.join(lista.map(c => sql`${c}`), sql`, `)}) AND bloqueado_ate > now()`);
    const linha = (resultado as unknown as { rows?: Array<{ minutos: number | null }> }).rows?.[0];
    return Math.max(0, Number(linha?.minutos ?? 0));
  },
  async registrarFalha(chaves) {
    const db = getDb();
    for (const { chave, limite } of chaves) {
      await db.execute(sql`
        INSERT INTO auth_login_tentativas AS t (chave, falhas, primeira_falha, bloqueado_ate)
        VALUES (${chave}, 1, now(), NULL)
        ON CONFLICT (chave) DO UPDATE SET
          falhas = CASE WHEN t.primeira_falha < now() - make_interval(mins => ${JANELA_MINUTOS}) THEN 1 ELSE t.falhas + 1 END,
          primeira_falha = CASE WHEN t.primeira_falha < now() - make_interval(mins => ${JANELA_MINUTOS}) THEN now() ELSE t.primeira_falha END,
          bloqueado_ate = CASE
            WHEN t.primeira_falha >= now() - make_interval(mins => ${JANELA_MINUTOS}) AND t.falhas + 1 >= ${limite}
              THEN now() + make_interval(mins => ${BLOQUEIO_MINUTOS})
            ELSE t.bloqueado_ate END`);
    }
  },
  async limpar(chave) {
    await getDb().execute(sql`DELETE FROM auth_login_tentativas WHERE chave = ${chave}`);
  },
};

type UsuarioLogin = NonNullable<Awaited<ReturnType<typeof getUserByEmail>>>;

export interface DependenciasLogin {
  buscarUsuario(email: string): Promise<UsuarioLogin | undefined | null>;
  regravarSenha(userId: number, passwordHash: string): Promise<void>;
  armazem: ArmazemTentativas;
}

const dependenciasPadrao: DependenciasLogin = {
  buscarUsuario: getUserByEmail,
  async regravarSenha(userId, passwordHash) {
    await getDb().update(users).set({ passwordHash }).where(eq(users.id, userId));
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

    const minutos = await semDerrubar(() => deps.armazem.minutosBloqueado(chaves), 0);
    if (minutos > 0) {
      return res.status(429).json({
        error: `Muitas tentativas de login. Tente de novo em ${minutos} minuto${minutos === 1 ? "" : "s"}.`,
      });
    }

    const user = await deps.buscarUsuario(emailNormalizado);
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      await semDerrubar(() => deps.armazem.registrarFalha(chaves), undefined);
      return res.status(401).json({ error: "Email ou senha incorretos" });
    }
    if (user.active === false) {
      return res.status(403).json({ error: "Usuário desativado. Procure o administrador." });
    }

    await semDerrubar(() => deps.armazem.limpar(chaves[0].chave), undefined);
    if (precisaRegravarSenha(user.passwordHash)) {
      await semDerrubar(() => deps.regravarSenha(user.id, hashPassword(password)), undefined);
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
