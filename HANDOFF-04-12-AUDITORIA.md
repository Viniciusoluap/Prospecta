# HANDOFF — 04/12/2026 — Correções da auditoria (EPIC-033)

Epic: `docs/stories/epics/epic-033-auditoria-04-12/EPIC.md` · Prompt aprovado: `.../PROMPT.md` · Regra: CLAUDE.md (EPIC-033).
Branch de trabalho: `claude/lucid-hawking-yja7ww` (um PR por etapa; depois do merge, a branch recomeça da `main`).

## Concluído
- Etapa 0: auditoria somente leitura concluída (relatórios 02–06 em `relatorios/`); decisões do dono registradas no CLAUDE.md; epic criado.
  A frente "testes automáticos" (01) não terminou na auditoria; o `tsc` deu 0 erros (relatório 03).

- S-1 (A1–A4) implementada e corrigida após o portão de QA (story `S-1-seguranca-critica.md`); migração 0177 aplicada no Neon.
- S-2 em andamento na branch local `wip-s2` (só será enviada depois do merge da S-1): migração 0178 `obra_medicoes` JÁ APLICADA
  no Neon (CREATE TABLE + índice `idx_obra_medicoes_project_id`) e leitura da lista corrigida (formato `{rows}`).
- S-1: revisão do Codex no PR #358 ("Completed") trouxe 3 achados reais, corrigidos em 61fc55d6: `.env` carregado antes do
  login no servidor local; chave já bloqueada não reserva nas chaves mais largas; regravação da senha só se o hash não mudou.
- S-2 / E1 (classificação da Dolores, HTTP 400): CAUSA ENCONTRADA — o pedido forçava a ferramenta (`tool_choice` "tool"),
  que o Claude Opus 5.5 (modelo escolhido para essa função) recusa com 400, na resposta e na contagem prévia. Corrigido em
  `wip-s2` (commit 67c8e525): `tool_choice` auto com uma chamada, ordem na instrução, corpo único (`corpoDoPedido`) e log
  com status/tipo/mensagem da API (`resumoDoErroDaApi`). Teste `server/dolores/classificacao-pedido-api.test.ts`.

## Pendências
- S-1: aguardar a revisão do Codex do commit 61fc55d6 ficar "Completed", ler, mesclar, conferir a Vercel.
- S-2: levar `wip-s2` para a branch de trabalho, rodar a suíte da Dolores, portão de QA, PR, merge.
  Depois do merge: a fila parada (195 `a_classificar`, 19 `erro`) só é reprocessada COM AUTORIZAÇÃO DO DONO (gasta créditos).
- S-3 a S-7.

## Testes
- (a) automáticos: S-1 — 15 testes (o novo: insistir numa dupla e-mail+IP travada não bloqueia o e-mail em outro IP);
  E1 — 3 testes novos; tsc 0 erros nas duas branches. Antes: S-1 — 14 testes novos (inclui PGlite com tentativas em paralelo) + 111 existentes de login/e-mail/consentimento/rbac; tsc 0 erros  (b) manuais: —  (c) pendentes em produção: —

## Próximo passo exato
- Conferir a revisão do Codex do commit 61fc55d6 no PR #358; se "Completed" sem achado novo, mesclar e conferir a Vercel.
  Depois: recriar a branch de trabalho a partir da `main`, aplicar os commits de `wip-s2` (0178 + lista + E1), rodar
  `npx vitest run server/dolores` em partes, portão de QA e PR da S-2.
