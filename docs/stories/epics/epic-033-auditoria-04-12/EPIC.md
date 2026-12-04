# EPIC-033 — Correções da auditoria de 03–04/12/2026

**Status:** InProgress · **Origem:** varredura somente leitura com o AIOX (segurança, datas, contrato tela–servidor–banco,
teste em tela e leitura da produção). Relatórios em `relatorios/`; prompt aprovado pelo dono em `PROMPT.md`.
**Autorização e decisões do dono:** CLAUDE.md, seção "EPIC-033 — correções da auditoria de 04/12/2026".
**Handoff:** `HANDOFF-04-12-AUDITORIA.md` (raiz).

## Stories (ordem de execução)
| Story | Itens | Status |
|---|---|---|
| S-1 Segurança crítica | A1 (XSS do e-mail), A2 (E-mails só admin + token mascarado), A3 (limite de login + hash forte), A4 (`auth.me` enxuto) | Done (#358) |
| S-2 Medições e classificação da Dolores | C1 (`obra_medicoes` ausente na produção), E1 (HTTP 400 na classificação) | Done (#359) |
| S-3 Datas e horas | B1–B7 + suspeitos (conversor único de data/hora de Imperatriz) | Done (#360) |
| S-4 Telas que perdem informação | C2–C5 (chats, Central WhatsApp, FGTS/Interesse), C6–C9 | Done (#362) |
| S-5 Segurança restante | A5–A9 (empreiteiro, imóveis, formulários públicos, termo, JWT/setup-admin, webhooks, CSP, criar obra, painel e corretores) | Done (QA CONCERNS, 04/12) |
| S-5b Termo nas rotas REST | Termo de consentimento também nas rotas REST (Express) com sessão — achado do portão de QA da S-5 | Done (QA PASS, 04/12) |
| S-6a Fila da classificação da Dolores (reprocessar, autorizado pelo dono em 04/12) | E1 (S-2 AC6): a fila anda sozinha nos crons da Dolores que já existem, com as mesmas travas | Done (QA PASS, 04/12) |
| S-6 Migrações e schema | E2, D1 (banco recriável só com o repositório, conferência automática do schema, controle `prospecta_migracoes`; lista de procedimentos tRPC sem uso) | Done (QA PASS, 04/12) |
| S-6b Achados da produção (E3–E5) | E3 (maquete presa em leitura), E4 (motivo da falha da campanha YCloud), E5 (responsável da tarefa por id + aviso; escalonamento sem nome fixo) | Done (QA PASS, 04/12) |
| S-7a Correções da revarredura | datas (Relatórios, Medições, Portal), valores BR nas Medições, avaliação apaga campos, logs sem dado pessoal, compras só cliente, limites dos formulários públicos, cron com tempo constante | Done (QA PASS, 04/12) |
| S-7b Chats abrem na mensagem mais recente | achado médio 2 do teste em tela (portal e ficha do lead) | Done (QA PASS, 04/12) |
| S-7c Achados baixos da revarredura | sino antes do termo, BPO na ficha, obra alheia, Agenda, filtro de obras, "excluído em", vencimento Asaas, prazo inválido | Done (QA PASS, 04/12) |
| S-7 Revarredura final | refazer as cinco frentes e entregar a tabela item a item | Em andamento (as cinco frentes refeitas; S-7b e S-7c corrigem o que achou; tabela final a seguir) |

Itens detalhados (arquivo:linha, reprodução, correção) estão no `PROMPT.md` e nos relatórios.

## O que depende do dono (perguntar antes)
- corrigir datas/horas já gravadas erradas; mascarar tokens nos e-mails antigos;
- reprocessar a fila da classificação (gasta créditos da Anthropic);
- zerar a leitura da maquete 14; corrigir as 3 tarefas com responsável sem usuário;
- comportamento de template padrão do WhatsApp; recarregar saldo da YCloud (tarefa dele).
