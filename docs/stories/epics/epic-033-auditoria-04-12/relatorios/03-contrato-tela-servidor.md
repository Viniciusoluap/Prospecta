# Varredura 03 — Quebras de contrato tela × servidor × banco (@architect / Aria)

Varredura somente leitura feita em 03/12/2026 sobre `main` (HEAD c3548f62). Nenhum arquivo do repositório foi alterado.

## Método

1. `tsc --noEmit` no projeto inteiro: **0 erros**. Por isso procedimento tRPC inexistente ou campo inexistente usado
   com tipagem forte já seria apontado pelo compilador. Os riscos que sobram ficam onde o tipo não protege: `as any`,
   chamada por texto (`mutarComProgresso("a.b")`), datas (string ↔ Date ↔ fuso), `limit` em consultas, e
   "campo vazio vira `undefined`".
2. Script que cruza colunas do Drizzle (`drizzle/schema*.ts`) com as 193 migrações SQL: todas as colunas e todos os
   valores de `pgEnum` aparecem em alguma migração (`regularizacoes` e `regularizacao_documents` são tabelas antigas,
   registradas sem DDL pela 0007, de propósito). CHECK do funil (`leads_stage_allowed_ck`) é um superconjunto das
   etapas oferecidas na tela. **Sem divergência de nome ou de enum.**
3. Lista dos 727 procedimentos do `appRouter`, gerada importando o roteador, cruzada com o uso no client (hooks,
   `utils`, cliente avulso `api.*` e chamadas por texto). Todas as 9 chamadas por texto (`mutarComProgresso`) apontam
   para procedimentos que existem e mandam campos que o servidor aceita.
4. Rotas: todos os links internos foram comparados com as `<Route>` do `App.tsx`.
5. Leitura dirigida dos formulários de edição dos módulos principais (CRM, tarefas/agenda, obras, financiamentos,
   regularização, avaliação, jurídico, imóveis, incorporação, BPO, portais, Central WhatsApp).

## Resumo

- **A família do bug do horário continua viva em outros lugares**: tarefas não mostram a hora que se digita, e a
  edição da tarefa mostra a hora em UTC (3 h a mais) e grava o que se corrige como UTC. Datas "só dia" gravadas como
  meia-noite UTC aparecem **um dia antes** no BPO (vencimento na lista principal), no **laudo de avaliação** (vistoria
  e prazo) e nas obras depois de uma edição.
- **Conversas que "somem"**: o chat do portal do cliente e o painel do lead param de mostrar mensagens novas depois
  da 100ª (ordem crescente + `limit 100`). No Jurídico o mesmo acontece depois da 500ª mensagem somando todos os clientes.
  Na Central WhatsApp, a lista de conversas e o histórico vêm das últimas 2.000/3.000 mensagens da conexão inteira.
- **Campos mostrados que não existem no banco**: "FGTS" e "Interesse" no detalhe do lead sempre mostram "Não" e
  "Financiamento", porque `leads.fgts` e `leads.interest` não existem. A edição manda esses dois valores e o servidor
  os descarta sem avisar.
- **Link quebrado no site público**: o botão "Solicitar Orçamento Grátis" do simulador leva a `/orcamentos`, que dá 404.
- **Apagar um campo não apaga** (lead: VGV; imóvel: descrição, quartos e endereço; obra: datas; avaliação: datas;
  incorporação: UF). A tela manda `undefined` e o servidor mantém o valor antigo, que volta depois de salvar.
- Funções que existem no servidor sem botão na tela: editar movimento do financeiro da obra, mudar a situação do
  cliente do BPO (o filtro "Situação" existe e nada a muda), marcar como lido o chat do jurídico.

## Achados CONFIRMADOS (caminho seguido no código)

| id | grav. | módulo/tela | arquivo:linha | o que o usuário vê | como reproduzir | correção sugerida (1 linha) |
|---|---|---|---|---|---|---|
| CT-01 | Alta | Tarefas (lista e edição) | `client/src/pages/admin/AdminTarefas.tsx:68-70, 120, 278`; `server/routers.ts:1897` | O campo pede data **e hora**, mas o card só mostra a data. Ao editar, a hora aparece 3 h adiantada (UTC). Se a pessoa "corrige" para a hora certa, o servidor (que roda em UTC) grava 3 h antes. | Criar uma tarefa para hoje às 12:00, abrir "Editar": aparece 15:00. Trocar para 12:00 e salvar: o horário passa a ser 09:00 no horário de Brasília (o filtro "vence hoje"/atrasada passa a usar esse horário). | Exibir com `toLocaleString` (dia e hora), iniciar o formulário com `localDate()` (OperationalUI) e mandar `new Date(form.dueAt)` também no update, como já faz o create. |
| CT-02 | Alta | BPO › lançamentos (lista principal) | `client/src/pages/admin/AdminBpo.tsx:791` (vs. `:726`, que usa `timeZone:"UTC"`); `server/bpo-router.ts:388, 443` | O vencimento aparece **um dia antes** do que foi digitado na lista de cobranças e despesas. Em outra parte da mesma tela a data aparece certa. | Criar um lançamento com vencimento 10/12: a linha mostra "vence 09/12/2026". | Usar `toLocaleDateString("pt-BR",{timeZone:"UTC"})` (ou um formatador único de "data só dia") em todas as exibições de `vencimento`. |
| CT-03 | Alta | Avaliação › laudo (documento entregue ao cliente) | `server/routers.ts:2369-2374, 2446-2451` (`new Date("AAAA-MM-DD")` = meia-noite UTC); `client/src/components/avaliacoes/LaudoAvaliacao.tsx:65-67, 112-113` | "Data da vistoria" e "Prazo de entrega" saem **um dia antes** no laudo impresso. | Editar a avaliação com vistoria em 10/12 e abrir "Laudo": aparece 09/12/2026. | Gravar ao meio-dia (`T12:00:00`, como no Jurídico e em NovaObra) ou formatar com `timeZone:"UTC"`. |
| CT-04 | Média | Obras › editar (admin e empreiteiro) | `client/src/pages/AdminEditarObra.tsx:159-161` (`new Date(startDate)`), em contraste com `NovaObra.tsx:53` (`T12:00:00`); exibição em `ListaObras.tsx:153`, `ObraDetalhes.tsx:282,290`, `Obras.tsx:174` | Depois de editar a obra, início e previsão de término aparecem **um dia antes** na lista e no detalhe (a criação grava certo e a edição estraga). | Abrir uma obra, salvar sem mudar nada: a data de início passa a mostrar o dia anterior. | Mandar `new Date(\`${data}T12:00:00\`)` na edição, igual à criação. |
| CT-05 | Alta | Portal do cliente › Chat; CRM › painel do portal do lead | `server/portal-router.ts:550-555` e `:593-599` (`orderBy(asc).limit(100)`); `client/src/pages/Portal.tsx:116` (sem `after`) | Quando a conversa passa de 100 mensagens, **as novas deixam de aparecer** para o cliente e para o admin no painel do lead. A mensagem é gravada e some da tela. | Lead com mais de 100 mensagens: enviar uma nova e ela não aparece. | Buscar as N mais recentes (`desc` + `limit`) e inverter no servidor, ou paginar com `after`. |
| CT-06 | Média-Alta | Jurídico › aba Chat | `server/juridico-router.ts:254-256` (`orderBy(asc).limit(500)` sem filtro por cliente) | Passadas 500 mensagens somando todos os clientes, as conversas novas e as mensagens novas **não aparecem** na aba Chat do Jurídico. | Base com mais de 500 mensagens no portal: o cliente envia e a mensagem não aparece no Jurídico. | Ordenar `desc` e limitar por cliente (ou listar só a última de cada cliente e abrir o histórico sob demanda). |
| CT-07 | Média | Central WhatsApp › Conversas | `server/whatsapp-router.ts:619` (lista com as últimas 2.000 mensagens da conexão) e `:674` (histórico dentro das últimas 3.000) | Com o número único da empresa (Dolores + atendimento + campanhas), conversas antigas **somem da lista**, o histórico de um cliente fica cortado e o contador de não lidas de conversas mais antigas é perdido. | Conexão com mais de 2.000 mensagens: um cliente que escreveu antes disso não aparece na lista. Ao abrir uma conversa antiga, ela vem vazia ou pela metade. | Agregar a lista por número no SQL (`DISTINCT ON`/`GROUP BY` destinatário) e buscar o histórico filtrando pelo número no banco, não em memória. |
| CT-08 | Média | CRM › detalhe do lead (FGTS / Interesse) | `client/src/pages/admin/AdminLeadDetail.tsx:101, 110, 447, 452`; `drizzle/schema.ts:890+` (a tabela `leads` não tem `fgts` nem `interest`); `server/routers.ts:1597, 1603-1605` (aceita os campos) | "FGTS" sempre mostra **Não** e "Interesse" sempre mostra **Financiamento**, qualquer que seja o caso. A edição reenvia esses valores, o servidor os aceita e o Drizzle os descarta sem avisar. | Abrir qualquer lead. | Tirar os dois campos da tela e do input zod, ou criar as colunas com migração aditiva se o dono quiser esses dados. Só usar `as any` com coluna que existe. |
| CT-09 | Média | Site público › Simulador | `client/src/pages/SimuladorFinanciamento.tsx:439` | O botão principal "Solicitar Orçamento Grátis" abre a página **404**. | Abrir `/simulador` e clicar no botão. | Apontar para `/projetos-orcamentos` (rota existente) ou `/contato`. |
| CT-10 | Média | Vários formulários de edição: "apagar não apaga" | Lead: `AdminLeadDetail.tsx:358-359` (VGV/aprovado vazio → `undefined`). Imóvel: `AdminImovelForm.tsx:276-288` (descrição, quartos, banheiros, vagas, área, endereço, bairro, UF). Obra: `AdminEditarObra.tsx:157-161` (área e datas). Avaliação: `AdminAvaliacaoEditar.tsx:99-100` e `routers.ts:2446-2451`. Incorporação: `AdminIncorporacaoDetail.tsx:106` (UF). | O usuário apaga o conteúdo do campo e salva com sucesso, mas o valor antigo **volta**. | Num imóvel com descrição, apagar a descrição e salvar: ao reabrir, a descrição continua lá. | Mandar `null` quando o campo foi esvaziado e aceitar `.nullable()` no zod/update (o portal do corretor já faz assim em `broker-portal-router.ts:233-243`). |
| CT-11 | Baixa-Média | Tarefas › edição (vínculo e SLA) | `server/routers.ts:1860-1872` (o update não tem `relatedType`, `relatedId` nem `slaHours`); `AdminTarefas.tsx:121-122, 273-275` | O vínculo (lead/obra) e o SLA ficam **escondidos e sem edição** depois de criada a tarefa. Errou o vínculo, só apagando e criando de novo. | Criar uma tarefa vinculada ao lead errado e tentar corrigir. | Decidir com o PO: ou permitir a troca (zod e update), ou mostrar o vínculo como texto fixo na edição. |
| CT-12 | Baixa-Média | BPO › Clientes (situação) | `server/bpo-router.ts:306-312` (`bpo.clientes.updateStatus` sem uso no client); filtro em `AdminBpo.tsx:160, 687` | O filtro "Situação do cliente" (ativo/pausado/encerrado) existe, mas **nenhum botão muda a situação**: todos os clientes ficam "ativo". | Tentar pausar ou encerrar um cliente do BPO. | Ligar um seletor de situação no cartão do cliente a `updateStatus`, ou tirar o filtro. |
| CT-13 | Baixa-Média | Obras › Financeiro da obra | `server/obra-financeiro-router.ts:370` (`editarMovimento` sem uso); `client/src/components/obra/FinanceiroObra.tsx` (só adiciona e exclui) | Um movimento lançado errado **não pode ser corrigido**, só excluído e lançado de novo (perde autor e data originais). | Lançar um movimento e procurar "Editar". | Ligar a edição ao procedimento que já existe, dentro do botão do próprio movimento (regra "sem botão novo" do dono). |
| CT-14 | Baixa | Regularização › Dados do processo | `client/src/pages/admin/AdminRegularizacoes.tsx:182-185` (tipo, responsável, imóvel e matrícula aparecem) e `:224-226` (o diálogo só edita cliente e telefone) | O detalhe mostra "Tipo / responsável", "Imóvel" e "Matrícula / cartório", geralmente com "—", e **não há onde preencher** esses campos (foram retirados da tela em 16/10). | Abrir um processo nascido do CRM. | Esconder os campos sem valor ou devolver a edição deles (decisão do PO, registrada em 16/10). |
| CT-15 | Baixa | Jurídico › chat (lido/não lido) | `server/juridico-router.ts:264` (`markChatRead` sem uso); o client não lê `read` | Não há indicador de mensagem nova do cliente no chat do Jurídico, e a coluna `read` nunca é atualizada. | — | Marcar como lido ao abrir a conversa e mostrar um contador por cliente. |
| CT-16 | Baixa | Portal do cliente › enviar mensagem; Painel › meta mensal | `client/src/pages/Portal.tsx:154-159`; `client/src/pages/AdminDashboard.tsx:154-156` | Se o envio falha, **nada aparece** (sem `onError`, e o handler global só faz `console.error`). O cliente acha que mandou. | Simular uma falha de rede e enviar. | Acrescentar `onError: e => toast.error(e.message)`. |
| CT-17 | Baixa | Datas "hoje" padrão | `client/src/components/obra/FinanceiroObra.tsx:244`; `components/regularizacao/ProcessoRegularizacao.tsx:284`; `components/incorporacao/estudo/negociacao-terreno-tab.tsx:57` | Depois das 21h (Brasília), o campo de data já vem preenchido com **amanhã**. | Abrir "novo movimento" às 22h. | Usar `localDate(new Date()).slice(0,10)`. |

## SUSPEITOS (precisam de confirmação em ambiente ou com o PO)

| id | grav. | módulo/tela | arquivo:linha | suspeita | como confirmar | correção sugerida (1 linha) |
|---|---|---|---|---|---|---|
| CT-S1 | Média | Financiamentos › editar vínculos | `AdminFinanciamentos.tsx:229-249, 812-900`; `server/financiamento-router.ts:57-63` (corretores só com `role = 'corretor'`) | Se o corretor vinculado mudou de papel (ou o imóvel foi apagado), o valor não está entre as opções do `Select`. O campo oculto vai vazio, `optionalId` vira `null` e salvar **desfaz o vínculo** sem avisar. | Financiamento com `corretorId` de um usuário que deixou de ser corretor: abrir "Editar dados e vínculos" e salvar. | Incluir o valor atual nas opções ou mandar só o que mudou. |
| CT-S2 | Média | Perfil (/perfil) | `client/src/pages/Perfil.tsx:105-147, 195`; `server/routers.ts:259-265` | Usuário sem e-mail (ou com UF por extenso) manda `email: ""`/`state` com mais de 2 letras, o zod recusa e **o perfil não salva**. A tela mostra só a mensagem técnica do zod. Também vale revisar a troca de e-mail de login sem verificação (segurança). | Usuário com `email` nulo tenta salvar o telefone. | Mandar só os campos preenchidos e alterados (`|| undefined`) e mostrar a mensagem em português. |
| CT-S3 | Baixa | Templates WhatsApp | `client/src/pages/admin/AdminWhatsApp.tsx:423` | Editar um template padrão (id não numérico) cria um **novo** template em vez de alterar o padrão. Pode ser intencional (o padrão não é apagado). | Editar "boas-vindas" e salvar: aparece uma segunda linha? | Confirmar com o PO e mostrar "Cópia personalizada" no rótulo. |
| CT-S4 | Baixa | Procedimentos sem uso | Lista em `procs.txt` (132 sem uso direto; a maioria é usada pelo cliente avulso da Incorporação em `compat/acoes.ts`, que foi conferido) | Exemplos de procedimento morto: `leads.updateDocument`, `leads.addDocument`, `leadServices.update/linkProcess/unlinkProcess`, `corretores.*`, `brokerCommissions.*`, `analytics.getStats`, `paymentSettings.*`, `portal.admin.createContract/createVisit/setSignatureStatus`, `juridico.addDocument`, `regularizacao.create`, `financiamentos.create`. É superfície de ataque sem dono. | `grep` de cada um no client. | Revisar e remover numa story de limpeza (depois do portão de QA de segurança). |

## O que foi verificado e está correto (para não reabrir)

- Agenda (`AdminAgenda.tsx`): usa `localDate()` com o fuso certo. O horário aparece e volta certo na edição.
- Jurídico (contrato): grava o vencimento com `T12:00:00`, então não muda de dia.
- Lead (edição): todos os campos do formulário existem no input zod. Prazo do card e etapa estão coerentes com o CHECK do banco.
- Projetos, Comissões e Agenda validam com o mesmo zod compartilhado (`shared/operacional.ts`) do servidor.
- Chamadas por texto (`mutarComProgresso`): os 9 procedimentos existem e os campos batem.
- Todas as rotas `/admin/*` linkadas no client existem no `App.tsx`.
- Schema × migrações: sem coluna ou valor de enum faltando.
