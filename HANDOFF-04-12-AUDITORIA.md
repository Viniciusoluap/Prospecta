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
- S-5 PUBLICADA: PR #363 mesclado (0628cb85). QA CONCERNS não bloqueante (corrigidos no portão: object-src só em observação
  para não quebrar a prévia de PDF; JWT_SECRET sem trim; testes de permissão do painel). Codex sem achados; prévia READY;
  produção dpl_9mS5hPpQh7LVvWeNYbLC64tSdhcm READY, sem erro de execução. Efeitos para o dono: todos aceitam o termo no próximo
  acesso (emergência: `CONSENTIMENTO_PEDIR_NO_LOGIN=0`); colaborador perde o Painel gerencial até o admin marcar o módulo;
  `/api/whatsapp/webhook` (Meta direta, legado sem uso) passa a recusar tudo — nada a fazer.
- S-5b PUBLICADA: PR #364 mesclado (69e430c9). Termo exigido também nas rotas REST com sessão (middleware
  `exigirTermoNasRotasRest`); QA PASS (1.344 caminhos de desvio testados); Codex sem achados; produção READY, sem erro.
  Pendente em produção: abrir foto de obra com conta sem aceite (403) e com aceite (foto).
- S-6a (fila da Dolores pelos crons): implementada em `wip-s6a` (00971718, worktree scratchpad/wt-s6a); portão de QA em
  andamento. Fila na produção em 04/12: 211 `a_classificar` + 21 `erro`, 14 grupos, mais antigo 22/11 (todos dentro dos 30 dias
  de retenção; vencem a partir de 22/12). Vazão estimada 20–26/dia (manhã + tarde) → ~9–10 dias.
- S-6 PUBLICADA: PR #365 mesclado (b336d54c). Tabela de controle `prospecta_migracoes` (0180) criada na produção e as 170
  migrações existentes registradas sem rodar de novo (169 'registrada' + 0180 'aplicada'); `npm run db:conferir` / `db:migrar`;
  `db:push` desativado. Codex: 1 achado real (CHECK de `dolores_avisos_tipos` perdia `limite_receita` num banco recriado) →
  0165b; só registrada na produção (o CHECK de lá já é o certo).
- S-6b PUBLICADA: PR #366 mesclado (a17c9f66), produção dpl_5isQ9YzCndpmo2tw1YHEsmswgxzK READY. 0181 (`tasks.assigned_user_id`)
  aplicada antes do merge e registrada no controle. Codex: 2 achados reais corrigidos (aviso da tarefa sem responsável descreve
  o desvio para o cartão do CRM; lote da maquete vencido em 26 h NÃO devolve a reserva e pede confirmação nova).
  Ações do dono (tela, sem alterar dado por mim): maquete 14 "Ler de novo do zero"; maquete 15 Autorizar/Recusar; tarefas
  2, 3 e 14 → Editar → responsável; recarregar saldo da YCloud e refazer a campanha.
- S-6a: QA PASS (2 correções no portão: grupo recusado/aguardando não tem nota lida; `classificando` com reserva vencida volta
  à fila). Juntada na branch de trabalho; PR em seguida.
- 3 testes da Dolores falham também na `main` (fora do EPIC-033): `e8-respostas-e-custo` (mês fixo), `c5-e1-voz` e
  `correcoes-e3` (ação `trocar_telefone_cliente`, 26 ações vs 25) — corrigir à parte.
- S-6a PUBLICADA: PR #367 mesclado (a6170298), Codex sem achados. Fila na produção às 19:03Z (16:03 de Imperatriz):
  212 `a_classificar` + 21 `erro` — conferir a queda depois dos crons.
- S-7 (revarredura, só leitura, relatórios em scratchpad/s7/): segurança 17/19 corrigidos (2 informativos), datas 14/23
  corrigidos (3 médios novos), contrato 27/39 corrigidos (2 médios novos). Nada alto/crítico.
- S-7a PUBLICADA: PR #368 mesclado (883eb467).
- S-7 teste em tela por perfil feito (Postgres local + Playwright; relatório scratchpad/s7/tela.md): 15/15 TELA corrigidos;
  termo no login OK; 2 médios novos (máscara de dinheiro → decisão do dono; chat abria no topo → S-7b) e 4 baixos (→ S-7c).
- Fila da Dolores às 20:35Z: 208 `a_classificar`, 7 classificados, 5 para conferir, 23 `erro` (os 2 novos: a Evolution não
  entregou o arquivo, HTTP 400 — mensagens antigas que ela já não guarda). A fila anda sozinha nos crons.
- S-7b PUBLICADA: PR #369 mesclado (e5014e85), Codex sem achados, produção READY sem erro de execução.
- S-7c (8 achados baixos: sino antes do termo, BPO na ficha do lead, obra alheia sem repetir, segundos na Agenda, filtro de obras,
  "excluído em", vencimento Asaas por dia de Imperatriz, prazo inválido na tarefa): PUBLICADA — PR #370 mesclado (13c3402f),
  Codex sem achados.
- EPIC-033 CONCLUÍDO em 04/12. Tudo o que depende do dono está em `TABELA-FINAL.md` (coluna "Dono") e foi enviado a ele com o
  passo a passo.
- Tabela final item a item: `docs/stories/epics/epic-033-auditoria-04-12/TABELA-FINAL.md`.

## Testes
- (a) automáticos: S-1 — 15 testes (o novo: insistir numa dupla e-mail+IP travada não bloqueia o e-mail em outro IP);
  E1 — 3 testes novos; tsc 0 erros nas duas branches. Antes: S-1 — 14 testes novos (inclui PGlite com tentativas em paralelo) + 111 existentes de login/e-mail/consentimento/rbac; tsc 0 erros  (b) manuais: —  S-3 — 4 arquivos de teste novos + regressão de 503 testes (QA), tsc 0 erros, TZ=UTC e TZ=America/Fortaleza  (c) pendentes em produção: datas de tarefas/obras/BPO na tela; login com limite e senha forte (conferir no próximo login real); medições na tela

## Próximo passo exato
- Nada do EPIC-033 a implementar sem nova decisão do dono. Ao receber as respostas dele sobre os itens "Dono" da
  `TABELA-FINAL.md`, abrir story nova (ex.: máscara de dinheiro, CT-S1/CT-S2, template padrão, limpeza de código morto,
  correção de dados antigos) e seguir o ritmo de sempre (QA, PR, Codex, merge, Vercel).
- Fora do EPIC: 3 testes da Dolores que falham também na `main` (`e8-respostas-e-custo`, `c5-e1-voz`, `correcoes-e3`).
- Conferir de vez em quando a fila da Dolores (`SELECT situacao, count(*) FROM dolores_grupo_mensagens GROUP BY 1`): deve
  esvaziar em ~9–10 dias; o mais antigo vence a retenção em 22/12.
