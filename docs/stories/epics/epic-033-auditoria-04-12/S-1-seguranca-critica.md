# S-1 — Segurança crítica (A1–A4)

**Status:** Done (PR #358, 04/12) · Epic: EPIC-033

## Critérios de aceite
- [x] A1 (SEG-01): templates de e-mail escapam todo dado de usuário; Admin › E-mails mostra o corpo em `<iframe sandbox>` sem scripts.
- [x] A2 (SEG-02): `emails.*` só para admin ativo (por papel); rota sem `allowStaffHome`; link `/definir-senha/<token>` oculto ao gravar e ao ler (registros antigos ficam ocultos só na leitura — nada alterado no banco).
- [x] A3 (SEG-03): senha em scrypt (cabe no varchar 128), regravada no próximo login certo; limite de tentativas atômico no banco (e-mail+IP 5, e-mail 50, IP 30; bloqueio de 15 min); e-mail sem conta gasta o mesmo tempo; login único para Vercel e local.
- [x] A4 (SEG-04): `auth.me` sem hash, token nem coluna com nome de segredo.

## Arquivos
server/_core/email-smtp.ts, server/_core/email.ts, client/src/pages/AdminEmails.tsx, client/src/App.tsx, server/routers.ts,
server/_core/auth-utils.ts, server/_core/login-seguro.ts (novo), api/index.ts, server/_core/index.ts,
drizzle/0177_auth_login_tentativas.sql (aplicada no Neon em 04/12), server/auditoria-seguranca-s1.test.ts (novo).

## QA
Portão 1: CONCERNS (corrida no limite, tempo revela conta, trava do admin por terceiros, IP, auth.me por lista negativa) — todos corrigidos.
