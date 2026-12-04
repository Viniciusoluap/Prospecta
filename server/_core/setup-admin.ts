/**
 * EPIC-033 S-5 (A8, auditoria 04/12 SEG-10): rota de emergência POST /api/auth/setup-admin.
 *
 * - Sem ADMIN_SETUP_TOKEN no ambiente: desligada (403), como antes.
 * - Token conferido em tempo constante (SHA-256 dos dois lados + timingSafeEqual).
 * - Limite de tentativas no banco (5 por IP e 20 no total por hora; ver limite-publico.ts), contado ANTES de conferir.
 * - E-mail que já tem conta: NÃO é promovido a admin sem `confirmarPromocao: true` no corpo. Com a confirmação, a senha é
 *   trocada, o papel vira admin e as sessões antigas da conta caem (sessionVersion + 1).
 * - Erro interno responde frase fixa; o detalhe vai só para o log, sem dado pessoal.
 */
import { createHash, timingSafeEqual } from "crypto";
import type { Request, Response } from "express";
import { eq, sql } from "drizzle-orm";
import { users } from "../../drizzle/schema.js";
import { getDb } from "../db.js";
import { hashPassword } from "./auth-utils.js";
import { bloqueioDoSetup } from "./limite-publico.js";
import { erroParaLog } from "../dolores/erro-seguro.js";

export function tokenDoSetupConfere(recebido: unknown, esperado: string): boolean {
  if (typeof recebido !== "string" || !recebido || !esperado) return false;
  const a = createHash("sha256").update(recebido).digest();
  const b = createHash("sha256").update(esperado).digest();
  return timingSafeEqual(a, b);
}

export interface DependenciasSetup {
  bloqueio(req: Request): Promise<number>;
  buscarPorEmail(email: string): Promise<{ id: number; name: string | null } | undefined>;
  promover(id: number, passwordHash: string, name: string | null): Promise<void>;
  criar(dados: { email: string; name: string; passwordHash: string }): Promise<void>;
}

const dependenciasPadrao: DependenciasSetup = {
  bloqueio: bloqueioDoSetup,
  async buscarPorEmail(email) {
    const [u] = await getDb().select({ id: users.id, name: users.name }).from(users).where(eq(users.email, email)).limit(1);
    return u;
  },
  async promover(id, passwordHash, name) {
    await getDb().update(users)
      .set({ passwordHash, role: "admin", name, sessionVersion: sql`${users.sessionVersion} + 1`, updatedAt: new Date() })
      .where(eq(users.id, id));
  },
  async criar({ email, name, passwordHash }) {
    await getDb().insert(users).values({ email, name, passwordHash, role: "admin", openId: `admin_${Date.now()}` });
  },
};

export async function tratarSetupAdmin(req: Request, res: Response, deps: DependenciasSetup = dependenciasPadrao, ambiente: NodeJS.ProcessEnv = process.env) {
  try {
    const setupToken = ambiente.ADMIN_SETUP_TOKEN;
    if (!setupToken) return res.status(403).json({ error: "Setup não configurado" });

    const minutos = await deps.bloqueio(req);
    if (minutos > 0) return res.status(429).json({ error: `Muitas tentativas. Tente de novo em ${minutos} minutos.` });

    const { token, email, password, name, confirmarPromocao } = (req.body ?? {}) as {
      token?: unknown; email?: unknown; password?: unknown; name?: unknown; confirmarPromocao?: unknown;
    };
    if (!tokenDoSetupConfere(token, setupToken)) return res.status(403).json({ error: "Token inválido" });
    if (typeof email !== "string" || !email.trim() || typeof password !== "string" || !password) {
      return res.status(400).json({ error: "Email e senha são obrigatórios" });
    }
    const emailNormalizado = email.trim().toLowerCase();
    const nome = typeof name === "string" && name.trim() ? name.trim() : null;
    const existente = await deps.buscarPorEmail(emailNormalizado);

    if (existente) {
      if (confirmarPromocao !== true) {
        return res.status(409).json({
          error: "Este e-mail já tem conta. Para trocar a senha e torná-la administradora, envie de novo com \"confirmarPromocao\": true.",
        });
      }
      await deps.promover(existente.id, hashPassword(password), nome ?? existente.name);
      return res.json({ ok: true, action: "updated" });
    }
    await deps.criar({ email: emailNormalizado, name: nome ?? "Admin", passwordHash: hashPassword(password) });
    return res.json({ ok: true, action: "created" });
  } catch (erro) {
    console.error("[auth/setup-admin]", erroParaLog(erro));
    return res.status(500).json({ error: "Erro interno" });
  }
}
