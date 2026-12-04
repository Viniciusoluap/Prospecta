# HANDOFF — 04/12/2026 — Correções da auditoria (EPIC-033)

Epic: `docs/stories/epics/epic-033-auditoria-04-12/EPIC.md` · Prompt aprovado: `.../PROMPT.md` · Regra: CLAUDE.md (EPIC-033).
Branch de trabalho: `claude/lucid-hawking-yja7ww` (um PR por etapa; depois do merge, a branch recomeça da `main`).

## Concluído
- Etapa 0: auditoria somente leitura concluída (relatórios 02–06 em `relatorios/`); decisões do dono registradas no CLAUDE.md; epic criado.
  A frente "testes automáticos" (01) não terminou na auditoria; o `tsc` deu 0 erros (relatório 03).

- S-1 (A1–A4) implementada e corrigida após o portão de QA (story `S-1-seguranca-critica.md`); migração 0177 aplicada no Neon.
- S-2 em andamento na branch local `wip-s2` (só será enviada depois do merge da S-1): migração 0178 `obra_medicoes` JÁ APLICADA
  no Neon (CREATE TABLE; falta conferir o índice `idx_obra_medicoes_project_id`) e leitura da lista corrigida (formato `{rows}`).

## Pendências
- S-1: PR, revisão do Codex, merge, conferir Vercel.
- S-2 (falta E1, classificação da Dolores), S-3 a S-7.

## Testes
- (a) automáticos: S-1 — 14 testes novos (inclui PGlite com tentativas em paralelo) + 111 existentes de login/e-mail/consentimento/rbac; tsc 0 erros  (b) manuais: —  (c) pendentes em produção: —

## Próximo passo exato
- Abrir/acompanhar o PR da S-1; depois do merge, levar `wip-s2` para a branch de trabalho e terminar o E1.
