-- EPIC-033 S-1 (auditoria 04/12, SEG-03): limite de tentativas de login.
-- Chave = "email:<sha256>" ou "ip:<sha256>" (nada em claro). Aditiva e idempotente.
CREATE TABLE IF NOT EXISTS auth_login_tentativas (
  chave text PRIMARY KEY,
  falhas integer NOT NULL DEFAULT 0,
  primeira_falha timestamptz NOT NULL DEFAULT now(),
  bloqueado_ate timestamptz
);
CREATE INDEX IF NOT EXISTS auth_login_tentativas_bloqueado_idx ON auth_login_tentativas (bloqueado_ate);
