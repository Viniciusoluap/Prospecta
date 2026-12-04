import { afterEach, describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";
import type { Request } from "express";
import { COOKIE_NAME } from "../shared/const.js";
import {
  createSessionToken,
  getTokenFromRequest,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "./_core/auth-utils.js";
import { getSessionCookieOptions } from "./_core/cookies.js";

// EPIC-033 S-5 (A8): sem JWT_SECRET o segredo das sessões é aleatório por processo; o teste do token legado precisa saber qual é.
vi.hoisted(() => { process.env.JWT_SECRET ||= "segredo-so-de-teste-com-mais-de-32-caracteres"; });

function request(headers: Record<string, string> = {}, protocol = "http") {
  return { headers, protocol } as Request;
}

const originalNodeEnv = process.env.NODE_ENV;

afterEach(() => {
  process.env.NODE_ENV = originalNodeEnv;
});

describe("production session contract", () => {
  it("uses one canonical cookie name across login and session reading", () => {
    expect(SESSION_COOKIE_NAME).toBe(COOKIE_NAME);
    expect(getTokenFromRequest(request({ cookie: `${COOKIE_NAME}=signed-token` }))).toBe("signed-token");
  });

  it("uses a Safari-compatible same-origin cookie policy in production", () => {
    process.env.NODE_ENV = "production";

    expect(getSessionCookieOptions(request())).toEqual({
      httpOnly: true,
      path: "/",
      sameSite: "lax",
      secure: true,
    });
  });

  it("recognizes TLS terminated by a trusted proxy", () => {
    process.env.NODE_ENV = "test";

    expect(getSessionCookieOptions(request({ "x-forwarded-proto": "https" }))).toMatchObject({
      sameSite: "lax",
      secure: true,
    });
  });

  it("keeps local HTTP development usable", () => {
    process.env.NODE_ENV = "development";

    expect(getSessionCookieOptions(request())).toMatchObject({
      sameSite: "lax",
      secure: false,
    });
  });
});

describe("session revocation via sessionVersion", () => {
  it("round-trips sessionVersion through create/verify", async () => {
    const token = await createSessionToken(42, "Fulano", 7);
    const payload = await verifySessionToken(token);
    expect(payload).toEqual({ userId: 42, name: "Fulano", sessionVersion: 7 });
  });

  it("normalizes a pre-existing token without the sessionVersion claim to 0", async () => {
    // Simula um token emitido antes desta mudanca (sem o claim sessionVersion) -
    // nao deve quebrar, deve ser tratado como versao 0.
    const legacyToken = jwt.sign({ userId: 1, name: "Legado" }, process.env.JWT_SECRET!);
    const payload = await verifySessionToken(legacyToken);
    expect(payload).toEqual({ userId: 1, name: "Legado", sessionVersion: 0 });
  });
});
