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

- S-1 PUBLICADA: PR #358 mesclado na `main` (78bc364d) depois de 3 rodadas do Codex (4 achados reais corrigidos, inclusive
  o IP do limite de login só de cabeçalho escrito por proxy confiável — `VERCEL` ou `TRUST_PROXY=1`); Vercel READY
  (dpl_6tEUaFGbTBVK4oucM6a8pKsEncAn), sem erro de execução nos 10 min seguintes.
- S-2 na branch de trabalho (recomeçada da `main`): 0178 + lista de medições + E1 + teste PGlite das medições + story
  `S-2-medicoes-e-classificacao.md`.

- S-2 PUBLICADA: QA PASS (observações O2/O3 aplicadas; O4/O5 já existiam, ficam para story futura); PR #359 com revisão
  do Codex "Completed" sem achados, prévia da Vercel READY; mesclado na `main` (36b096a0).

## Pendências
- Autorização do dono para reprocessar a fila da classificação da Dolores (195 `a_classificar`, 19 `erro`): gasta créditos.
- S-3 (datas e horas): PUBLICADA — PR #360 mesclado (809f4d81). QA CONCERNS → I-1 e N-1/N-3/N-5/N-8 corrigidos; Codex
  2 achados reais (pagamento é data só dia no filtro do DRE/receita realizada e no mês do DRE; transação financeira paga
  passa a gravar o dia ao meio-dia UTC) corrigidos; 3ª revisão "Completed" sem achados.
  Pendências registradas na story: N-2 (pago_em antigo entre 21h e 24h aparece no dia seguinte — corrigir dados é decisão
  do dono), N-4 (vencimento Asaas "amanhã" em UTC), N-6, N-7; DH-10 foi para a S-4; S4 (cron MCMV às 05h) é horário, não fuso.
  Dados gravados errados: consultas só leitura de contagem na story — corrigir depende do dono.
- S-3 na Vercel: READY (dpl_GfMbzAL9PE2AmSeYSokQ7EXKAcQn), sem erro de execução nas 2 h seguintes.
- S-4 PUBLICADA: PR #362 mesclado (f3ae3390). QA PASS; SLA editável (decisão do dono); 0179 aplicada no Neon antes do merge.
  Codex: 6 achados reais em 4 rodadas, todos corrigidos (página anterior de outra conversa descartada; "Sem SLA" gravado como
  null na criação; marcação de lido no Jurídico sem perder conversa, sem repetir e sem laço em erro; empreiteiro sem "Editar"
  no lançamento — permissão dele não foi ampliada); 5ª revisão sem achados; prévia da Vercel READY. Produção: conferir
  dpl_3ovxZ1BP6weFrFTw2W4WiWf92uqe.
- Fila da classificação da Dolores: o dono AUTORIZOU reprocessar (04/12). Estado: 210 `a_classificar` + 21 `erro` (tentativas 1),
  teto de 30/dia. Hoje só o botão da tela (3 por clique) e o webhook disparam a classificação; fazer o cron das rondas esvaziar
  a fila sozinho, dentro do teto e das travas (próxima etapa, junto da S-6).
- S-5 (A5–A9): implementada em `wip-s5` (main mesclada, 2130f4a4); portão de QA em andamento. `WHATSAPP_WEBHOOK_SECRET` não
  existe na Vercel: a rota Meta direta `/api/whatsapp/webhook` passará a recusar tudo (QA confere se é legado sem uso).
- S-6a (fila da Dolores pelos crons): @dev em `wip-s6a`.
- S-5 a S-7.

## Testes
- (a) automáticos: S-1 — 15 testes (o novo: insistir numa dupla e-mail+IP travada não bloqueia o e-mail em outro IP);
  E1 — 3 testes novos; tsc 0 erros nas duas branches. Antes: S-1 — 14 testes novos (inclui PGlite com tentativas em paralelo) + 111 existentes de login/e-mail/consentimento/rbac; tsc 0 erros  (b) manuais: —  S-3 — 4 arquivos de teste novos + regressão de 503 testes (QA), tsc 0 erros, TZ=UTC e TZ=America/Fortaleza  (c) pendentes em produção: datas de tarefas/obras/BPO na tela; login com limite e senha forte (conferir no próximo login real); medições na tela

## Próximo passo exato
- S-4: receber o relatório do @dev (`wip-s4`), portão de QA, merge na branch de trabalho, PR, Codex, merge, Vercel.
  A S-4 tem migração ADITIVA (colunas FGTS/Interesse do lead): aplicar no Neon antes/junto do merge.
