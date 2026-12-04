# S-4 — Telas que perdem ou escondem informação (EPIC-033)

**Status:** Done (portão de QA PASS em 04/12; falta só aplicar a 0179 no Neon antes do deploy — AC5.4) · **Executor:** @dev (Dex)
**Origem:** auditoria de 04/12 — Pacote C, itens C2–C9 (`PROMPT.md`); relatórios `03-contrato-tela-servidor.md` (CT-05 a CT-17)
e `06-teste-em-tela.md` (TELA-07 a TELA-15).
**Decisões do dono que valem aqui:** CLAUDE.md › EPIC-033 item 4 ("FGTS e Interesse viram colunas de verdade (migração
aditiva)"); 22/11 item 3 ("botão novo só se nenhum existente servir"); item 9 (alterar dado existente exige o dono).

## Critérios de aceite

### C2 — Chat do portal do cliente e painel do lead (CT-05)
- [x] AC2.1 — `portal.messages` devolve as N mais recentes (padrão 100), em ordem de leitura, e `temAnteriores`; a mensagem
      nova sempre aparece, mesmo depois da 100ª.
- [x] AC2.2 — "Carregar anteriores" por cursor (`antesDe` = id da mais antiga na tela; compara `(created_at, id)` no banco).
      Cursor de outro cliente nunca traz mensagem alheia (o filtro por lead continua).
- [x] AC2.3 — Painel do lead (admin): `portal.admin.overview` traz a página recente + `mensagensAnteriores`; as anteriores
      vêm por `portal.admin.messages`. Mesmo botão nas duas telas (hook `useChatComAnteriores`).

### C3 — Chat do Jurídico (CT-06, CT-15)
- [x] AC3.1 — `juridico.chats` agrupa no banco: uma linha por cliente (última mensagem e não lidas do cliente), mais recente
      primeiro — sem o teto de 500 mensagens somando todos os clientes.
- [x] AC3.2 — `juridico.chatMessages` pagina o histórico de UM cliente (mesmo cursor do C2).
- [x] AC3.3 — (C9) abrir a conversa chama `markChatRead`; a lista mostra o contador de não lidas por cliente.

### C4 — Central WhatsApp (CT-07)
- [x] AC4.1 — A lista de conversas usa TODAS as mensagens da conexão: o banco resume por número gravado (última mensagem,
      não lidas, último lead, último nome público); as variantes do mesmo telefone (com/sem 9º dígito, com/sem 55) viram
      uma conversa só, pela mesma chave de antes (`chaveDaConversa`).
- [x] AC4.2 — Filtros de visibilidade preservados: número do dono, da empresa e de usuários (para não admin) nunca aparecem,
      e o "@lid" só para o admin — o filtro continua por número gravado, exatamente como antes. Grupos não passam por aqui
      (continuam na aba Grupos, para quem tem o módulo WhatsApp). Conversa do dono não abre nem é marcada como lida.
- [x] AC4.3 — `whatsapp.mensagensConversa` busca no banco só os números da conversa, as 100 mais recentes (ou as anteriores
      ao cursor `antesDe`), e marca como lidas TODAS as recebidas da conversa ao abrir. Continua devolvendo lista (contrato
      dos testes de segurança mantido); a tela entende "há anteriores" quando a página vem cheia.

### C5 — Lead: FGTS e Interesse como colunas reais (CT-08)
- [x] AC5.1 — Migração ADITIVA `drizzle/0179_leads_fgts_interesse.sql`: `ADD COLUMN IF NOT EXISTS fgts boolean`,
      `interest varchar(20)` e CHECK `leads_interest_ck` (house/lot/financing/construction ou NULL), idempotente.
- [x] AC5.2 — Schema Drizzle, `leads.update` (aceita `fgts`/`interest` e `null`) e AdminLeadDetail (campos na própria tela
      "Editar"; ficha mostra "Não informado" quando vazio).
- [x] AC5.3 — Antes não havia onde esses valores fossem guardados (não existem em texto/observações/JSON). Único dado
      relacionado: `fgts_amount` (saldo). A ficha só LÊ esse saldo como pista ("Sim (saldo informado)") enquanto a resposta não
      for gravada; nenhum dado existente é migrado ou alterado.
- [ ] AC5.4 — Aplicar a 0179 no Neon de produção ANTES do deploy (o select de leads passa a listar as colunas novas).
      Consulta de conferência, só leitura, depois de aplicar:
      `SELECT count(*) AS total, count(*) FILTER (WHERE fgts IS NULL) AS sem_fgts, count(*) FILTER (WHERE interest IS NULL) AS sem_interesse, count(*) FILTER (WHERE fgts_amount > 0) AS com_saldo_fgts FROM leads;`

### C6 — Campo apagado grava vazio (CT-10, DH-10)
- [x] AC6.1 — Lead: VGV simulado e valor aprovado apagados vão como `null` e gravam NULL (só quando havia valor; vazio que já
      era vazio não manda nada). O financiamento (colunas NOT NULL) não é zerado; o VGV das obras acompanha o lead.
- [x] AC6.2 — Imóvel (edição): descrição, quartos, banheiros, vagas, área, endereço, bairro e UF apagados gravam NULL.
- [x] AC6.3 — Obra: início, previsão, término real e área apagados gravam NULL (DH-10). A conversão das datas não foi tocada
      (frente S-3).
- [x] AC6.4 — Avaliação: vistoria e prazo apagados gravam NULL (conversão das datas não tocada — S-3).
- [x] AC6.5 — Incorporação: a UF é NOT NULL no banco; apagada, a tela avisa "Informe a UF com duas letras" em vez de manter a
      antiga em silêncio. [AUTO-DECISION] tirar o NOT NULL seria mudar a estrutura (não é aditivo) → validação na tela.

### C7 — Simulador (CT-09)
- [x] AC7.1 — "Solicitar Orçamento Grátis" leva a `/projetos-orcamentos`.

### C8 — Lead inexistente, tipo de projeto e autor (TELA-07, TELA-08, TELA-09)
- [x] AC8.1 — `/admin/crm/:id` inexistente: "Lead não encontrado." com "Voltar ao CRM" (sem novas tentativas em NOT_FOUND).
- [x] AC8.2 — "Tipo de projeto" digitado na Nova Obra aparece na edição ("Informado no cadastro da obra. Categoria do serviço
      no CRM: …"). [AUTO-DECISION] a regra do Lote 1 (CRM é a fonte; a obra não edita o tipo) continua: o campo segue só
      leitura e a categoria do CRM continua em `projectType`; só deixou de descartar o que foi digitado (`tipoInformado`).
- [x] AC8.3 — Autor da linha do tempo do lead = usuário logado (nome; sem nome, "Usuário #id") em "Lead criado no sistema" e
      em "Registrar atividade"; o `performedBy` mandado pela tela é ignorado. Histórico antigo intacto.

### C9 — Funções sem botão e itens visuais
- [x] AC9.1 — Financeiro da obra: o botão de cada lançamento virou menu "Editar / Excluir" (sem botão novo); "Editar" usa o
      `editarMovimento` que já existia (valor de lançamento do BPO fica travado, como no servidor).
- [x] AC9.2 — BPO › Clientes: ao abrir o cartão do cliente, "Situação do cliente" (ativo/pausado/encerrado) usa
      `bpo.clientes.updateStatus`.
- [x] AC9.3 — Jurídico: marcar como lido ao abrir a conversa (ver AC3.3).
- [x] AC9.4 — Tarefa: o vínculo (lead/obra/avulsa) pode ser corrigido na própria tela "Editar" (`tasks.update` aceita
      `relatedType`/`relatedId` com a mesma validação da criação). [AUTO-DECISION] SLA: não há campo de SLA em nenhuma tela
      (nem na criação); na edição ele aparece só como informação. Torná-lo editável é decisão de produto (pendente do dono/PO).
- [x] AC9.5 — Regularização: tipo/responsável, imóvel e matrícula/cartório só aparecem quando têm valor (a edição deles saiu da
      tela em 16/10 por decisão registrada; nada foi reintroduzido).
- [x] AC9.6 — Envio do chat do portal e meta do Painel mostram o erro (toast).
- [x] AC9.7 — Visuais: "Editar" legível em Templates e Campanhas; link dentro de link removido em /admin/emails, /faq,
      /politica-de-privacidade (e no mesmo padrão em /regulamento e /termos-de-uso); rótulos do Novo Lead ligados aos campos
      (`htmlFor`/`id`, `type` nos inputs); página de laudos em lote com "Voltar para Avaliações" (também quando as avaliações
      não existem mais); percentual do estudo de incorporação num formato só ("7% concluído").

## Testes
**(a) Automáticos** (vitest, `TZ=UTC`, PGlite):
- `server/s4-chats.test.ts` — C2/C3: ordem e página recente, cursor, cursor de outro cliente, painel do lead, lista do Jurídico
  agrupada com não lidas, marcar como lido, sem módulo → FORBIDDEN.
- `server/s4-central-whatsapp.test.ts` — C4: conversa antiga além de 2.000 mensagens continua na lista, variantes do telefone
  juntas, ordem, dono (inclusive sem o 9º dígito) nunca aparece nem é marcado como lido, "@lid" só admin, sem módulo →
  FORBIDDEN, histórico paginado (100 + cursor) e marcação de lidas da conversa inteira.
- `server/s4-campos-e-autor.test.ts` — C5 (migração 0179 duas vezes sobre linhas existentes, CHECK, router), C6 (lead, imóvel,
  obra, avaliação gravam NULL; sem mandar, não muda; financiamento não zera), C8 (autor e tipo informado).
- `server/s4-c9-tarefa-vinculo.test.ts` — C9 vínculo da tarefa.
- Ajustados ao novo formato: `server/whatsapp-noite.test.ts` (banco falso com as consultas novas do histórico) e
  `server/lote1-crm-obras.test.ts` (campo `tipoInformado`).
- `npx tsc --noEmit -p .` sem erros.
- Regressão (`TZ=UTC`, 51 arquivos: os 4 novos + todos os testes que chamam portal, jurídico, WhatsApp/Central, leads, obras,
  imóveis, avaliação, incorporação, tarefas, BPO e financeiro da obra): 680 testes, 679 passam. A única falha
  (`server/dolores/e8-respostas-e-custo.test.ts`, "preços por modelo e cotação") NÃO é desta story: o teste grava consumo fixo
  no mês '2026-11' e a tela lê o mês corrente — quebra desde 01/12 (nenhum arquivo de `server/dolores` foi tocado).
  A suíte inteira (395 arquivos) não coube no limite de memória/tempo desta sessão: 115 arquivos rodaram sem falha antes de parar.

**(b) Manuais** — nenhum nesta etapa (sem ambiente de tela nesta sessão).

**(c) Pendentes de validação em produção** (depois de aplicar a 0179 e publicar):
- Portal do cliente e painel do lead com conversa > 100 mensagens: a nova aparece; "Carregar anteriores".
- Jurídico › Atendimento: contador some ao abrir; conversa longa pagina.
- Central WhatsApp: conversa antiga aparece na lista; histórico longo pagina; conversa do dono continua fora.
- Lead: FGTS/Interesse salvam e voltam; apagar VGV; lead inexistente.
- Imóvel/obra/avaliação: apagar campo e recarregar.
- Financeiro da obra (Editar), BPO (situação), tarefa (trocar vínculo), laudos em lote sem parâmetro.

## Riscos para o QA
- **Ordem de publicação**: a 0179 precisa estar no Neon antes do código (todo `select` de `leads` lista `fgts`/`interest`).
- `juridico.chats` mudou de formato (lista por cliente) e `portal.messages` passou a devolver `{ mensagens, temAnteriores }`
  — só as telas deste repositório usam; conferido por busca.
- Conflitos esperados com a S-3 (datas) nas mesmas linhas: `AdminEditarObra.tsx` (envio das datas), `routers.ts`
  (`avaliacoes.update` datas, `tasks.update`), `AdminTarefas.tsx` (chamada do update). Na fusão, manter a conversão da S-3 e
  o `null` desta story.
- `follow-up-scheduler.ts` ainda cria TAREFA com responsável fixo "vinicius" (não é linha do tempo; fica com o E5/S-6).

## O que depende do dono
- SLA da tarefa editável ou não (hoje não existe campo de SLA na tela).
- Se o "Tipo de projeto" digitado deve passar a ser a fonte (hoje é o serviço do CRM, regra do Lote 1).
- Nenhum dado existente foi alterado; FGTS/Interesse dos leads antigos começam como "não informado".

## Arquivos
- Servidor: `server/chat-paginado.ts` (novo), `server/portal-router.ts`, `server/juridico-router.ts`,
  `server/whatsapp-router.ts`, `server/routers.ts` (leads, imóveis, obra, avaliação, tarefas, `autorDaAtividade`).
- Banco: `drizzle/0179_leads_fgts_interesse.sql` (novo), `drizzle/schema.ts`.
- Compartilhado: `shared/lead-fgts-interesse.ts` (novo), `shared/obra-crm.ts`, `shared/whatsapp/conversas.ts` (`PAGINA_CONVERSA`).
- Tela: `client/src/hooks/useChatComAnteriores.ts` (novo), `client/src/pages/Portal.tsx`,
  `client/src/components/admin/AdminPortalLeadPanel.tsx`, `client/src/pages/admin/AdminJuridico.tsx`,
  `client/src/components/whatsapp/ConversasWhatsApp.tsx`, `client/src/pages/admin/AdminLeadDetail.tsx`,
  `client/src/pages/admin/AdminImovelForm.tsx`, `client/src/pages/AdminEditarObra.tsx`,
  `client/src/pages/admin/AdminAvaliacaoEditar.tsx`, `client/src/pages/admin/AdminIncorporacaoDetail.tsx`,
  `client/src/pages/SimuladorFinanciamento.tsx`, `client/src/components/obra/FinanceiroObra.tsx`,
  `client/src/pages/admin/AdminBpo.tsx`, `client/src/pages/admin/AdminTarefas.tsx`,
  `client/src/pages/admin/AdminRegularizacoes.tsx`, `client/src/pages/AdminDashboard.tsx`,
  `client/src/pages/admin/AdminWhatsApp.tsx`, `client/src/components/whatsapp/CampanhasEAvisos.tsx`,
  `client/src/pages/AdminEmails.tsx`, `client/src/pages/FAQ.tsx`, `client/src/pages/PoliticaDePrivacidade.tsx`,
  `client/src/pages/Regulamento.tsx`, `client/src/pages/TermosDeUso.tsx`, `client/src/pages/admin/AdminCRM.tsx`,
  `client/src/pages/admin/AdminAvaliacoesLaudosLote.tsx`, `client/src/components/incorporacao/estudo/incorporacao-detail.tsx`.
- Testes: `server/__fixtures__/s4-banco.ts` (novo), `server/s4-chats.test.ts`, `server/s4-central-whatsapp.test.ts`,
  `server/s4-campos-e-autor.test.ts`, `server/s4-c9-tarefa-vinculo.test.ts`, `server/whatsapp-noite.test.ts`,
  `server/lote1-crm-obras.test.ts`.

## Registro IDS
- REUSE: padrão de banco PGlite gerado do schema (`__fixtures__/central-vendas/banco.ts`, `dolores/testes-banco.ts`); troca do
  driver no teste (`dolores/notas-obra.test.ts`); `chaveDaConversa`/`mesmoTelefone`/`ehNumeroReservado` (C4);
  `editarMovimento` e `updateStatus` (já existiam no servidor); `CampoDecimal`, `DropdownMenu`, `rotulo`.
- ADAPT: `montarDadosCrmObra` (+`tipoInformado`); `tasks.update` (mesma validação de vínculo do `create`).
- CREATE: `server/chat-paginado.ts` e `useChatComAnteriores` (nenhuma paginação de chat existia; o "Carregar mais" do fiscal
  usa infinite query de lista, não serve para janela recente que se atualiza sozinha); `shared/lead-fgts-interesse.ts`.

## QA Results

**Portão:** PASS — @qa (Quinn), 04/12/2026, commit revisado `d537503e` (branch `wip-s4`, com a `main` + S-3 mesclada).

**Verificado no código (não só na documentação):**
- C2/C3 — `server/chat-paginado.ts`: página das N mais recentes, cursor `(created_at, id)` lido no banco; o filtro por lead continua
  na consulta principal (cursor de outro cliente não traz nada alheio — teste). `portal.messages` usa `clientLeadId(ctx)`; as rotas
  do painel e do Jurídico são `adminProcedure`. `juridico.chats` agrupado no banco com não lidas por cliente; `markChatRead` ao abrir.
- C4 — `conversas` resume TODAS as mensagens por número gravado; filtro de reservados (dono, empresa, usuários, "@lid" para não
  admin) continua por número; agrupamento pela mesma chave (`chaveDaConversa`, equivalente a `mesmoTelefone`). `mensagensConversa`:
  reservado → lista vazia sem marcar lida; números da conversa filtrados de reservados; checagem do corretor (lead gravado mais
  antigo, como antes) ANTES de ler/marcar; cursor só compara datas, resultado sempre restrito à conversa. Índice
  `whatsapp_messages_conversa_idx` cobre a consulta. Sem dado pessoal novo em log.
- Junção com a S-3: obra continua com `dataSemFusoParaGravar(...) ?? null`; avaliação com `dataDaAvaliacao` e `null` explícito;
  `tasks.update` com `horaDaTarefa` e `null`. Servidor aceita `null` (`nullable()`) e as colunas são anuláveis no schema.
- C5 — 0179 estritamente aditiva e idempotente (`ADD COLUMN IF NOT EXISTS`, CHECK só sobre `interest`, aceita NULL, criado dentro de
  `IF NOT EXISTS`); não colide com nenhuma 0179 da `main` (conferido também na `main` atual `b3cadbd7`).
- Contratos alterados: todos os consumidores no client atualizados (Portal, painel do lead, Jurídico, Central); nenhum uso fora de
  `client/` e `server/`.
- C6 — `null` só vai quando o campo é apagado na edição (lead só quando havia valor; imóvel só na edição; obra/avaliação mandam o
  formulário inteiro); sem mandar, nada muda (teste); financiamento NOT NULL não é zerado.

**Testes rodados pelo QA (`TZ=UTC`):** `npx tsc --noEmit -p .` sem erros. 25 arquivos / 307 testes, todos passando: os 4 `s4-*`,
`whatsapp-noite`, `lote1-crm-obras`, `datas-epic033`, `datas`, `juridico`, `whatsapp-lote3` e os de segurança da Central/Dolores
que chamam as rotas alteradas (`dolores/c2-qa-seguranca`, `c2-grupos-na-central`, `c2-recebimento`, `e9-conexao-unica`,
`e9-qa-seg*`, `e10-qa`), mais `avaliacao-endereco`, `vinculos-reais`, `admin-workflows`, `rbac-legacy-migration`,
`codex-review-round2`, `lead-lifecycle`, `tests/construction`. `server/dolores/e8-respostas-e-custo.test.ts` ("preços por modelo e
cotação") falha igual na `origin/main` (rodado num worktree da `main`): anterior e fora do escopo. Não há script de lint no projeto.

**Achados (nenhum HIGH/CRITICAL; nada corrigido pelo QA):**
1. MEDIUM (processo) — ordem de publicação: aplicar a 0179 no Neon ANTES do deploy (AC5.4), senão todo `select` de `leads` falha.
2. LOW — `server/routers.ts` (`tasks.update`, vínculo): `relatedId` sem `relatedType` zera o vínculo em silêncio; a tela nunca manda
   isso, mas o ideal é recusar (BAD_REQUEST).
3. LOW — `server/routers.ts:203-207`: `autorDaAtividade` entrou entre o comentário JSDoc de `linhasDoResultado` e a função.
4. LOW — `useChatComAnteriores` ordena por id e o cursor do servidor usa `(created_at, id)`; iguais na prática (id cresce com o tempo).
   Na Central, página com exatamente 100 mostra "Carregar anteriores" que volta vazia (inofensivo).
5. INFO — a `main` andou (`b3cadbd7`, #361): mesclar antes do PR; `git merge-tree` sem conflito.

**Pendente de validação em produção:** os itens da seção "(c)" acima.

## Ajuste depois do QA (04/12) — decisões do dono e achados LOW
- Respostas do dono às `[AUTO-DECISION]`: **SLA da tarefa editável** (feito: campo "SLA (horas)" no formulário, na criação e no
  "Editar"; servidor aceita 1–720 h inteiras ou `null` = sem SLA; sem mandar, não muda); tipo de projeto continua do CRM; UF da
  incorporação continua obrigatória.
- QA LOW 2 corrigido: `tasks.update` recusa `relatedId` sem `relatedType` (BAD_REQUEST) em vez de zerar o vínculo.
- QA LOW 3 corrigido: comentário de `linhasDoResultado` voltou para cima da função.
- Testes: `server/s4-c9-tarefa-vinculo.test.ts` 4/4 (2 novos do SLA + vínculo incompleto); `tsc` 0 erros.
