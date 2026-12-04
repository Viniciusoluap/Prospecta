import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import jwt from "jsonwebtoken";
import type { Request } from "express";
import { COOKIE_NAME } from "../../shared/const.js";

const JWT_SECRET = process.env.JWT_SECRET ?? "change-me-in-production";

/*
 * Senhas (auditoria 04/12, SEG-03): formato forte com scrypt. O formato antigo (sal:HMAC-SHA256) continua aceito
 * só para conferir o login; quem entra com a senha certa tem a senha regravada no formato novo (`precisaRegravarSenha`).
 */
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
// 32 bytes: o formato completo cabe na coluna users.passwordHash (varchar 128) sem mudar o banco.
const SCRYPT_TAMANHO = 32;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, SCRYPT_TAMANHO, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

function iguais(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    if (stored.startsWith("scrypt$")) {
      const [, n, r, p, saltHex, hashHex] = stored.split("$");
      const N = Number(n), R = Number(r), P = Number(p);
      if (!saltHex || !hashHex || !Number.isInteger(N) || !Number.isInteger(R) || !Number.isInteger(P)) return false;
      if (N > 1 << 20 || R > 32 || P > 16) return false;
      const esperado = Buffer.from(hashHex, "hex");
      const calculado = scryptSync(password, Buffer.from(saltHex, "hex"), esperado.length, { N, r: R, p: P, maxmem: 256 * N * R + 1024 * 1024 });
      return iguais(calculado, esperado);
    }
    const [salt, storedHash] = stored.split(":");
    if (!salt || !storedHash) return false;
    const hash = createHmac("sha256", salt).update(password).digest();
    return iguais(hash, Buffer.from(storedHash, "hex"));
  } catch {
    return false;
  }
}

/** Senha ainda no formato antigo (ou com custo menor que o atual): regravar depois de um login certo. */
export function precisaRegravarSenha(stored: string): boolean {
  if (!stored.startsWith("scrypt$")) return true;
  const [, n, r, p] = stored.split("$");
  return Number(n) < SCRYPT_N || Number(r) < SCRYPT_R || Number(p) < SCRYPT_P;
}

export async function createSessionToken(
  userId: number,
  name: string | null,
  sessionVersion: number,
): Promise<string> {
  return jwt.sign({ userId, name: name ?? "", sessionVersion }, JWT_SECRET, { expiresIn: "30d" });
}

export async function verifySessionToken(
  token: string,
): Promise<{ userId: number; name: string; sessionVersion: number } | null> {
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { userId: number; name: string; sessionVersion?: number };
    return { userId: payload.userId, name: payload.name, sessionVersion: payload.sessionVersion ?? 0 };
  } catch {
    return null;
  }
}

export function getTokenFromRequest(req: Request): string | null {
  const rawCookie = req.headers.cookie;
  if (rawCookie) {
    for (const part of rawCookie.split(";")) {
      const [key, ...rest] = part.trim().split("=");
      if (key.trim() === COOKIE_NAME) {
        return decodeURIComponent(rest.join("="));
      }
    }
  }
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) {
    return auth.slice(7);
  }
  return null;
}

export const SESSION_COOKIE_NAME = COOKIE_NAME;
