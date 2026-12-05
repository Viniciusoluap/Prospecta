# EPIC-034 — Pendências da auditoria decididas pelo dono em 05/12/2026

**Status:** InProgress · **Origem:** `docs/stories/epics/epic-033-auditoria-04-12/TABELA-FINAL.md` (coluna "Dono").
**Decisões:** CLAUDE.md, seção "EPIC-034". **Handoff:** `HANDOFF-05-12-PENDENCIAS.md`.

| Story | Itens | Status |
|---|---|---|
| D-1 Dados | 1 (tarefas → dono, FEITO 05/12), 2 (maquete 14 do zero), 3 (autorizar maquete 15), 4 (mascarar tokens antigos), 5 (datas gravadas erradas), 13 (documentos 7 e 9) | Done (05/12, com backup; ver HANDOFF) |
| C-1 Código | 6 (máscara de dinheiro), 8 (perfil sem e-mail + confirmação do e-mail de login), 10 (template padrão), 12 (MCMV às 08h) | Done (PR #373) |
| C-2 Segurança | 14 (CSP aplicada), 15 (chave do mapa sem troca) | InReview (QA PASS; 15 sem ação: chave fora do pacote) |
| Y-1 Campanha | 9 (refazer quando o saldo da YCloud voltar) | Aguardando o saldo (dono) |
| Depois | 16 (proposta de segundo fator → avisar o dono), 17 (testes da Dolores → relatório ao dono antes de executar) | Pendente |

## Registro
- 05/12: tarefas 2, 3 e 14 → `assigned_user_id = 1` (antes: texto "vinicius", "vinicius", "Sem responsável").
