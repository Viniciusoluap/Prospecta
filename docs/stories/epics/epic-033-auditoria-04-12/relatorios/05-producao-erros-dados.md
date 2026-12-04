# Varredura 05 — Produção: erros, crons, schema e integridade de dados

Data: 04/12/2026. Escopo: só leitura. Banco Neon `plain-cake-26372935`, branch `br-steep-leaf-anxdjv1p`, apenas SELECT. Vercel: projeto `site-prospecta` (`prj_hVT5OCL8S5GbJ5L0GArH9aDxbFHR`, time `team_0ACtTLoM4VLMrijmyLUPafHy`), apenas ferramentas de leitura. Nenhum dado pessoal neste relatório: só contagens e ids.

## Resumo

- **Deployments**: os 15 últimos de produção estão READY (o mais recente é `dpl_FgyE9nJbDA2D5yXdVzv8X8qpePXV`, commit c3548f6, PR #356). Nenhum deployment em ERROR desde 26/11.
- **Erros de runtime (7 dias)**: só dois grupos, os dois em `POST /api/dolores/whatsapp`, ambos na classificação de documentos de grupo da Dolores:
  - `falha na chamada ao modelo 400`: 19 ocorrências;
  - `contagem prévia de tokens falhou 400`: 12 ocorrências.
  - Ocorreram de 01/12 a 03/12. A classificação **nunca funcionou em produção**: nenhuma mensagem tem `classificado_em` e há 195 documentos/imagens em `a_classificar` desde 22/11.
- **Medições (`obra_medicoes`)**: **confirmado que a tabela NÃO existe em produção.**
  - O código usa SQL cru em `server/routers.ts:1931-2075` (router `obraMedicoes`).
  - Ela só é criada em `drizzle/_archive_pre_baseline/0014_obra_medicoes.sql`. O baseline `0000` e as migrações atuais não a criam.
  - Em produção existe só a antiga `obra_measurements`, com 0 linhas.
  - Efeito: `obraMedicoes.list` engole o erro (`catch { return [] }`) e mostra a lista vazia. "Registrar Medição" (create/update) dá erro 500.
  - Nos logs da Vercel de 7 dias não há nenhuma ocorrência de `obraMedicoes`. Ninguém usou a tela nesse período, ou o erro do tRPC não foi impresso no log. A falha é certa no primeiro uso.
- **Regularização**: as 6 tabelas existem (`regularizacoes` 33 linhas, `regularizacao_itens_financeiros` 527, `regularizacao_recebimentos` 176, `regularizacao_recebimentos_historico` 214, `regularizacao_documents` 0, `regularizacao_etapas` 0). Sem órfãos.
- **Migrações**:
  - A tabela de controle `drizzle.__drizzle_migrations` tem 41 linhas e parou em 13/10/2026.
  - O `drizzle/meta/_journal.json` tem 61 entradas; a pasta `drizzle/` tem 162 arquivos `.sql` (até `0176`).
  - Ou seja, **a lista registrada não bate com a pasta**: as migrações são aplicadas à mão (MCP/SQL), sem registro.
  - Conferi pelo efeito:
    - todas as tabelas criadas em `drizzle/*.sql` e `drizzle/manual/*.sql` existem;
    - todas as colunas dos 26 `drizzle/schema*.ts` (199 tabelas, 2.377 colunas) existem no banco;
    - uma amostra de 88 colunas de `ADD COLUMN` das migrações, com a última de cada migração recente até `0176`, está toda presente; o restante das 275 coincide com a lista completa de colunas lida do banco;
    - o tipo de `0173` (total_area double precision) está aplicado.
  - Única lacuna real: `obra_medicoes`, que nenhuma migração atual cria.
- **Crons**:
  - A Vercel não registra linhas de log para as rotas `/api/cron/*` (elas não escrevem saída), então confirmei pelo banco:
    - rondas e relatório diário da Dolores todos os dias às 10:00 UTC, de 28/11 a 03/12;
    - avisos proativos com envios em vários horários;
    - cobrança de colaboradores diária;
    - `lead-card-due` com claims em 27/11 e de 30/11 a 03/12 (28 e 29/11 caíram em sábado e domingo);
    - lembrete MCMV enviado por último em 13/11, conforme o ciclo de 30 dias;
    - Drive sync rodou em 03/12 11:01 UTC com `concluido=true` e 0 falhas.
  - Nenhum cron parado.

## Achados

| id | gravidade | área | evidência | arquivo provável | impacto para o usuário | sugestão (1 linha) |
|---|---|---|---|---|---|---|
| PRD-01 | **Alta (confirmado)** | Obras / Medições | Tabela `obra_medicoes` ausente em produção. Só existe `obra_measurements` (0 linhas). Nenhuma migração atual a cria; só `_archive_pre_baseline/0014`. | `server/routers.ts:1931-2075` (router `obraMedicoes`); `client` rota `/admin/obras/:id/medicoes` (App.tsx:203) | A lista de medições aparece vazia em silêncio e "Registrar Medição" dá erro 500. | Nova migração aditiva `CREATE TABLE IF NOT EXISTS obra_medicoes` (com base no 0014 arquivado) e tirar o `catch { return [] }` da list. |
| PRD-02 | **Alta (confirmado)** | Dolores / documentos de grupo | 31 erros 400 em 7 dias (19 na chamada ao modelo, 12 na contagem de tokens). `dolores_grupo_mensagens`: 0 classificadas desde sempre, 195 em `a_classificar` (191 há mais de 24h, desde 22/11), 19 em `erro` com "a IA não respondeu". `classificacao_ligada=true`. Modelo configurado para `dolores_documentos`: `claude-opus-5-5`. | `server/dolores/classificacao.ts:93-116` (clientePadrao/contadorPadrao), `:445` | Documentos e fotos enviados nos grupos nunca são classificados nem salvos no card do cliente. Fila crescendo. | Reproduzir a chamada com o modelo do painel e ler o corpo do 400 (logar `error.type/message` sem dados). Suspeitas: modelo/tool_choice forçado ou schema da ferramenta inválido. Depois reprocessar a fila. |
| PRD-03 | Média (confirmado) | Controle de migrações | `__drizzle_migrations`=41 (última de 13/10), journal=61, arquivos `.sql`=162. | `drizzle/`, `drizzle/meta/_journal.json` | Nenhum direto, mas não há como saber pelo banco o que foi aplicado. Foi assim que o PRD-01 passou despercebido. | Criar uma tabela/lista de controle (nome do arquivo + data) atualizada a cada migração manual, ou um script de conferência schema × banco no CI. |
| PRD-04 | Média (confirmado) | Maquete 3D | Maquete id 14 presa em `em_leitura` desde 20/11 21:14: leitura iniciada, IA confirmada, 4 passos, `concluidaEm=null`. | leitura em lote da maquete (`server/maquete-3d/*`, fluxo da leitura pela IA) | O cliente/admin vê "lendo o projeto" há 14 dias. | Zerar a leitura para refazer (já autorizado pelo dono para casos assim) e criar um tempo-limite que devolva a situação "falhou". |
| PRD-05 | Baixa (suspeito) | Maquete 3D | Maquete id 15 em `aguardando_autorizacao` desde 21/11. | — | Pedido parado esperando liberação. | Conferir com o dono se é pendência dele. |
| PRD-06 | Média (confirmado, operacional) | YCloud / campanhas | `ycloud_envios`: 88 falhas, 87 com `BALANCE_INSUFFICIENT` e 1 com 131026, todas da campanha de 23/11. Também há 89 `whatsapp_messages` com status `falhou` em 11/2026 ("Campanha (API oficial): falha na entrega"). | integração YCloud (`server/ycloud*`) | Campanha não entregue por falta de saldo na conta YCloud. | Avisar o dono (saldo). Avaliar uma checagem de saldo antes de disparar a campanha. |
| PRD-07 | Baixa (confirmado) | Dolores / avisos | `dolores_avisos_envios`: 3 `falhou` ("Dolores desconectada") em 25/11 e 27/11. | `server/dolores/avisos.ts` | Avisos daqueles horários não chegaram (a Evolution estava desconectada). Desde então estão normais. | Nada urgente. Se não existir, alertar o dono quando a conexão cair. |
| PRD-08 | Baixa (confirmado) | Tarefas | `tasks.assigned_to` guarda o NOME (varchar). 3 de 13 tarefas (ids 2, 3, 14; abertas, sem prazo) têm um nome que não bate com nenhum usuário. 6 tarefas vencidas e 3 sem prazo. | `drizzle/schema.ts:1095`; `server/dolores/cobrancas-automaticas.ts:146` | Essas 3 tarefas não entram na cobrança automática do colaborador nem nos filtros por responsável. | Corrigir o responsável dessas 3. A médio prazo, guardar o id do usuário. |
| PRD-09 | Baixa (confirmado) | Documentos do CRM | `lead_documents` ids 7 e 9 apontam para o lead 71, que não existe mais. Os dois já estão com `deleted_at` (24/10). | — | Nenhum (já excluídos). | Pode ficar. Limpar só com autorização. |
| PRD-10 | Info (confirmado) | Integridade geral | Órfãos = 0 em 30 vínculos conferidos (serviços, obras, financiamentos, regularização, BPO, movimentos, PCI, fotos, unidades, eventos, grupos, maquetes, projetos). Nenhuma data absurda (ano < 2000 ou > 2100) em leads, BPO, extrato, obras, movimentos, recebimentos, tarefas, visitas e regularizações. Nenhuma tarefa ou visita com hora 00:00. Fila de mensagens da Dolores sem pendentes antigos. Aprovações sem pendentes vencidas. Drive sem falhas de renomeação. | — | — | — |
| PRD-11 | Info | Tabelas sem uso no código Drizzle | 14 tabelas só existem no banco e são acessadas por SQL cru (`*_file_data`, `*_upload_*`, `lead_card_due_*`, `project_document_adoption_attempts`, `tax_profiles_historico`, etc.). Há colunas extras no banco que não estão no schema TS (`dolores_consumo.funcao`, `project_documents.drive_*`, `*.data` bytea). | `drizzle/schema*.ts` | Nenhum; é só risco de manutenção. | Opcional: declarar essas tabelas e colunas no schema TS. |

## O que não foi possível confirmar

- Cron por cron na Vercel: os logs não têm linhas das rotas `/api/cron/*`. A execução foi confirmada pelos efeitos no banco (PRD-10).
- A busca do texto `obra_medicoes` nos logs de 7 dias estourou o tempo. A busca por `obraMedicoes` não achou nada.
- A causa exata do 400 da classificação (PRD-02): o log só grava o status, não a mensagem da API.
