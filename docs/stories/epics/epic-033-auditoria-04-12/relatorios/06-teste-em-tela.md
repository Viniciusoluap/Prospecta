# 06 — Teste em tela (varredura somente leitura) — @qa (Quinn)

Data: 03/12/2026. Ambiente local, isolado, com dados fictícios. Nenhum arquivo do repositório foi alterado, nada foi commitado, nenhuma mensagem foi enviada e nenhum serviço do dono foi acessado (Neon, Vercel, Evolution, YCloud, Asaas, Anthropic, SMTP real e Drive ficaram vazios; o servidor rodou sem proxy de saída).

Pasta de trabalho: `/tmp/claude-0/s/411099147404/scratchpad/varredura/tela/` (scripts, logs e capturas em `shots/`).

---

## 1. Como o ambiente foi montado

| Peça | Como ficou | Observação |
|---|---|---|
| Postgres 16 | `initdb` + `pg_ctl` na porta 55432, `timezone=UTC` | O diretório começou no scratchpad, mas o ambiente reverte as permissões de `/tmp/claude-0` (700) e o Postgres (usuário `postgres`) caiu no meio do teste. Os dados foram copiados para `/var/tmp/varredura-tela-pg/data` e o banco seguiu dali. |
| Migrações | os 162 `.sql` de `drizzle/`, aplicados em ordem com `psql -1` (um por arquivo) | O `_journal.json` só lista 61 migrações: `drizzle-kit migrate` aplicaria só essas. **8 migrações falham** num banco limpo (ver TELA-14). As tabelas que faltavam foram criadas a partir do schema Drizzle (`generateDrizzleJson` + `generateMigration`, em script no scratchpad). Depois disso as 8 migrações rodaram limpas e a comparação colunas × schema ficou zerada. |
| Driver Neon | proxy próprio em node (`proxy/proxy.cjs`, porta 4444): endpoint HTTP `/sql` no protocolo do `neon()` (consulta única e lote em transação) e túnel WebSocket→TCP para o `Pool` | Preload `preload.mjs` via `NODE_OPTIONS=--import` ajusta `neonConfig` (fetchEndpoint, wsProxy, useSecureWebSocket=false, pipelineConnect=false). O Docker não tinha daemon, por isso a imagem `local-neon-http-proxy` não foi usada. |
| Servidor | `tsx server/_core/index.ts` com `TZ=UTC`, `PORT=3100`, `JWT_SECRET` de teste e `NODE_ENV=development` (Vite em middleware) | Script `start-server.sh`. Na última fase o SMTP apontou para `127.0.0.1:2525`, onde não há servidor, só para o sistema gravar `email_logs` (o envio falha localmente e nada sai). |
| Usuários | inseridos no banco local: admin, colaborador (módulos crm, obras, agenda, whatsapp), corretor e empreiteiro; senha `Senha123!` (hash HMAC igual ao de `auth-utils.ts`) | Todos aceitaram o termo de consentimento pela própria tela, porque o modal aparece para conta nova, como manda a regra. |
| Navegador | Playwright Chromium, `timezoneId: 'America/Fortaleza'`, `locale: pt-BR`, deviceScaleFactor 1, 1366×768 e 820×1180 | Confirmações (`confirm()`) são aceitas pelo script. Para os testes de "hoje" à noite usei `page.clock` em 03/12 22:10 (Fortaleza). |

**O que não deu:** o Docker não tinha daemon. Os mapas usam blocos de mapa externos (bloqueados de propósito; geram só `ERR_TUNNEL_CONNECTION_FAILED` no console). A Maquete 3D, a leitura por IA, a Dolores, o Asaas, a Evolution e a YCloud não foram exercitados, porque dependem de serviços externos. O portal do cliente também ficou de fora (não criei conta de cliente).

---

## 2. Telas visitadas (admin, 1366×768 e 820×1180)

Status: OK = abriu sem erro no console, sem tRPC 4xx/5xx, sem "undefined/NaN/Invalid Date" e sem rolagem horizontal da página.

| Rota | Desktop | iPad | Nota |
|---|---|---|---|
| /admin, /admin/dashboard | OK | OK | |
| /admin/acesso | OK | OK | redireciona para /admin |
| /admin/agenda, /admin/tarefas, /admin/tarefas-agenda | OK | OK | fluxos abaixo |
| /admin/agregador | OK | OK | redireciona para /admin/imoveis |
| /admin/avaliacoes | OK | OK | |
| /admin/avaliacoes/laudos | aviso | aviso | sem parâmetro mostra só "Nenhuma avaliação selecionada.", sem botão de voltar (TELA-13) |
| /admin/bpo, /admin/contabilidade, /admin/financeiro | OK | OK | /admin/financeiro mostra a mesma tela da contabilidade |
| /admin/central-vendas, /admin/comissoes, /admin/configuracoes | OK | OK | |
| /admin/configuracoes-pagamento | OK | OK | redireciona para /admin/integracoes |
| /admin/corretores | OK | OK | redireciona para /admin/configuracoes (decisão de 15/11) |
| /admin/crm, /admin/crm/1 | OK | OK | |
| /admin/crm/999 (inexistente) | FALHA | FALHA | "Carregando..." para sempre (TELA-07) |
| /admin/emails | aviso | aviso | `<a>` dentro de `<a>` (erro de hidratação no console) |
| /admin/financiamentos, /admin/imoveis, /admin/imoveis/novo | OK | OK | |
| /admin/incorporacao, /admin/incorporacao/1 | OK | OK | |
| /admin/integracoes | OK | OK | |
| /admin/juridico | OK | OK | |
| /admin/mapa | aviso | aviso | só os blocos de mapa externos bloqueados (esperado no ambiente) |
| /admin/maquete-3d | OK | OK | só a lista |
| /admin/obras, /admin/obras/nova, /admin/obras/1, /admin/obras/editar/1 | OK | OK | |
| /admin/obras/1/medicoes | OK ao abrir | OK ao abrir | "Registrar Medição" dá 500 (TELA-05) |
| /admin/obras/999 | OK | OK | mostra "Obra não encontrada" depois das novas tentativas (~7 s) |
| /admin/orcamentos, /admin/projetos, /admin/regularizacoes, /admin/relatorios | OK | OK | |
| /admin/whatsapp (Conversas, Grupos, Templates, Minha conexão) | OK | OK | |
| /notificacoes, /perfil | OK | OK | |
| Páginas públicas: /, /login, /imoveis, /sobre, /servicos, /contato, /faq, /termo-de-consentimento, /politica-de-privacidade, /simulador, /mercado, /instalar-aplicativo | OK | OK | /faq e /politica-de-privacidade têm o mesmo `<a>` dentro de `<a>`; / e /sobre têm só recursos externos bloqueados |

Capturas: `shots/admin-desk-*.png` e `shots/admin-ipad-*.png`.

**Perfis (1366×768):** `shots/colaborador-desk-*.png`, `shots/corretor-desk-*.png` e `shots/empreiteiro-desk-*.png`.
- **Colaborador** (crm, obras, agenda, whatsapp): abre CRM, Central de Vendas, Obras, Agenda/Tarefas e WhatsApp (com a aba Grupos, como manda a regra de 21/11). Os demais módulos voltam para /admin. **Mas abre /admin/emails e lê todo o histórico de e-mails** (TELA-01).
- **Corretor:** só /corretor, Agenda (a "Minha Agenda" não mostra os compromissos do admin sem corretor) e Central WhatsApp sem a aba Grupos. Correto pela regra.
- **Empreiteiro:** só /empreiteiro, /perfil e /notificacoes. Correto.

---

## 3. Fluxos criar → lista → abrir → editar → salvar → recarregar

| Fluxo | Resultado |
|---|---|
| Agenda (compromisso pela Agenda): 10/12 14:30 | Lista, calendário ("1 ag."), edição (2026-12-10T14:30) e recarga corretos. Banco 17:30 UTC. Editado para 09:15: aparece 09:15. **OK, o conserto do horário do agendamento está valendo.** (`shots/fluxo-agenda-*.png`) |
| Agendamento de visita pela ficha do lead (Portal do Cliente): 11/12 15:45 | "Visitas agendadas" do lead, Agenda e formulário de edição mostram 15:45, inclusive depois de recarregar. OK. (`shots/fluxo-visitalead-*.png`) |
| Tarefas: prazo 03/12 23:30 | **FALHA:** a edição mostra 04/12 02:30, a lista mostra só a data, e salvar a edição desloca o horário em 3 h (TELA-02, TELA-03). (`shots/fluxo-tarefa-*.png`) |
| CRM, lead: todos os campos, vencimento e valores | Criar → ficha → Editar → salvar → recarregar: todos os campos voltam iguais. OK. Achados menores: TELA-09 (autor "vinicius") e TELA-12 (rótulos sem `for`). (`shots/fluxo-crm-*.png`, `shots/dump-lead1.png`) |
| Obra: título, cliente, endereço, tipo, área, datas | Datas e área OK. **O "Tipo de projeto" digitado é descartado na tela** (TELA-08). |
| Medição da obra (/admin/obras/1/medicoes) | **FALHA 500**: a tabela `obra_medicoes` não existe (TELA-05). |
| BPO, lançamento: vencimento 15/12/2026 | **A lista mostra "vence 14/12/2026"** (TELA-04); a edição mostra 15/12 (correto). Às 22:10, "Registrar recebimento" já sugere 04/12 (TELA-06). (`shots/fluxo-bpo-*.png`) |
| Incorporação: estudo e unidade avulsa Q01 L05 → vendida a Joana por R$ 180.000,90 | Salvou e voltou igual depois de recarregar. OK. Cuidado: o "Salvar unidade" de venda depende de `confirm()`; sem ele a edição fica pendente e só aparece um aviso no topo. (`shots/fluxo-unid-*.png`) |
| Central WhatsApp, template (sem enviar) | Criar, listar, editar e recarregar: nome, finalidade e conteúdo com acentos e "R$" voltam iguais; a caixa da API oficial vem desmarcada. OK. (`shots/fluxo-tpl-*.png`) |
| Usuários e acesso, novo usuário admin | Criado; o link de primeiro acesso fica gravado em `email_logs` e é legível pelo colaborador (TELA-01). |

---

## 4. Achados

| ID | Gravidade | Tela/rota | Perfil | Passos | O que aparece × esperado | Arquivo:linha provável | Captura |
|---|---|---|---|---|---|---|---|
| TELA-01 | **ALTA (segurança)** | /admin/emails (e as APIs `emails.getAll/getRecent/getById`) | colaborador com qualquer módulo | Admin cria um usuário (até um admin) em Usuários e acesso → colaborador só com "obras/crm" abre /admin/emails ou chama `/api/trpc/emails.getAll` | Mostra o histórico inteiro de e-mails, inclusive o HTML do "Bem-vindo(a) — defina sua senha" com o link `/definir-senha/<token>` (válido por 7 dias) do novo admin. Testado: a API devolveu o link. Quem tem o link define a senha da conta nova; um colaborador pode assim tomar uma conta de administrador. Esperado: só admin (os próprios comentários dizem "apenas admin") e nunca guardar o token em texto legível. | `server/routers.ts:1263-1266`, `:1269-1273`, `:1277-1280` (`requireModule(ctx, [])` libera qualquer colaborador); `client/src/App.tsx:223-226` (`allowStaffHome`); `server/configuracoes-router.ts:50-57` + `server/_core/email-smtp.ts:66` (HTML com o link vai para `email_logs`) | `shots/achado-colab-emails.png` |
| TELA-02 | **ALTA** (o mesmo tipo do bug que o dono acabou de corrigir) | /admin/tarefas → Editar tarefa | admin/colaborador | Nova Tarefa com prazo 03/12 23:30 → editar | O formulário mostra **2026-12-04T02:30** (UTC). Trocado para 10/12 14:30 e salvo, o banco grava 14:30 UTC e a Agenda passa a mostrar **11:30**. Salvar sem mexer mantém o valor, mas o usuário vê a hora errada. Esperado: 03/12 23:30 na edição e 14:30 na Agenda. | `client/src/pages/admin/AdminTarefas.tsx:120` (`toISOString().slice(0,16)`); `:278` (o update manda a string local crua `dueAt: form.dueAt`, enquanto o create na mesma linha usa `new Date(...)`); `server/routers.ts:1895` (`new Date(string)` no servidor com TZ=UTC) | `shots/fluxo-tarefa-3-edit.png`, `shots/fluxo-tarefa-4-agenda.png` |
| TELA-03 | MÉDIA | /admin/tarefas (cartão da tarefa) | admin/colaborador | Criar tarefa com hora | O cartão mostra "Prazo: 03/12/2026", sem a hora; a hora só aparece na Agenda. Esperado: data e hora. Mais: um prazo de 23:30 cai no dia seguinte se for lido em UTC. | `client/src/pages/admin/AdminTarefas.tsx:68-70` (`toLocaleDateString`), `:415-418` | `shots/fluxo-tarefa-2-lista.png` |
| TELA-04 | **ALTA** (dinheiro/vencimento) | /admin/bpo → Cobranças/Despesas | admin/colaborador BPO | Lançamento com vencimento 15/12/2026 | A lista mostra **"vence 14/12/2026"** (o banco guarda 15/12 00:00 UTC e a tela converte para Fortaleza). A edição mostra 15/12. "pago em" tem o mesmo problema. Outros pontos do BPO (`AClassificar`, `LoteLancamentos`) já usam `timeZone: "UTC"`. | `client/src/pages/admin/AdminBpo.tsx:791` e `:794` | `shots/fluxo-bpo-2-lista.png` |
| TELA-05 | **ALTA** (provável também em produção; conferir) | /admin/obras/:id/medicoes → Registrar Medição → Salvar | admin/colaborador obras | Data prevista, valor e observação → Salvar | tRPC 500: `relation "obra_medicoes" does not exist`. Nenhuma migração Postgres nem o schema Drizzle criam essa tabela; ela só existe em `drizzle/_archive_pre_baseline/0014_obra_medicoes.sql` (era MySQL). O botão "Medições" da edição da obra leva a essa tela. Se a produção também não tem a tabela, o registro de medição por essa tela está quebrado. | `server/routers.ts:1941`, `:1998`, `:2033`; `client/src/pages/AdminEditarObra.tsx:489` | log em `proxy.log` |
| TELA-06 | MÉDIA | BPO → Registrar recebimento (e outros "hoje") | admin/colaborador | Abrir às 22:10 de 03/12 (Fortaleza) | A data sugerida vem **04/12/2026** (amanhã). Entre 21h e 24h todo recebimento sai com a data do dia seguinte se ninguém corrigir. O mesmo padrão (`new Date().toISOString().slice(0,10)` como "hoje") existe em outros pontos não testados em tela. | `client/src/pages/admin/AdminBpo.tsx:816`, `:971`; mesmo padrão em `client/src/components/obra/FinanceiroObra.tsx:244`, `client/src/components/regularizacao/ProcessoRegularizacao.tsx:284`, `client/src/components/incorporacao/estudo/negociacao-terreno-tab.tsx:57` | `shots/fluxo-bpo-3-receber.png` |
| TELA-07 | MÉDIA | /admin/crm/:id de lead inexistente ou excluído | admin | Abrir /admin/crm/999 (ou um link antigo) | "Carregando..." para sempre (testado 15 s), sem mensagem nem botão de voltar. A obra inexistente mostra "Obra não encontrada". | `client/src/pages/admin/AdminLeadDetail.tsx:149-155` (`if (!lead)` sem tratar erro) | `shots/achado-404_admin_crm_999.png` |
| TELA-08 | MÉDIA | /admin/obras/nova → /admin/obras/editar/:id | admin | Nova Obra com "Tipo de projeto" = Residencial | O banco grava "Residencial", mas a edição mostra "Obra / reforma" (vem do serviço do CRM) e diz "Definido pelo serviço vinculado no CRM". O formulário de criação aceita um campo que a tela descarta. | `client/src/pages/NovaObra.tsx:78`; `client/src/pages/AdminEditarObra.tsx:311`; `shared/obra-crm.ts:30` | `shots/dump-obra-editar.png` |
| TELA-09 | MÉDIA | Ficha do lead → Timeline | admin | Criar lead como "Admin Teste" | A atividade "Lead criado no sistema" mostra autor **"— vinicius"**; o nome está fixo no código e não é quem criou. Também é o padrão de outros registros. | `server/routers.ts:1511`, `:1720`; `server/follow-up-scheduler.ts:90` | `shots/dump-lead1.png` |
| TELA-10 | BAIXA | Central WhatsApp → Templates (e Campanhas) | admin/corretor | Abrir a aba Templates | O botão "Editar" fica quase invisível (texto escuro em fundo escuro, `variant="outline"` sem cor de texto). | `client/src/pages/admin/AdminWhatsApp.tsx:423`; `client/src/components/whatsapp/CampanhasEAvisos.tsx:143` | `shots/zoom-editar-corretor.png`, `shots/dump-corretor-tpl.png` |
| TELA-11 | BAIXA | /admin/emails, /faq, /politica-de-privacidade | todos | Abrir | Erro de hidratação no console: `<a>` dentro de `<a>` (link do wouter envolvendo `<a>`). | componente do link "Voltar"/cabeçalho dessas páginas | console |
| TELA-12 | BAIXA | Novo Lead (CRM) e outros formulários | admin | Inspecionar | Os rótulos não estão ligados aos campos (sem `htmlFor`/`id`), e vários `<input>` não têm `type`. Leitor de tela e clique no rótulo não funcionam. | `client/src/pages/admin/AdminCRM.tsx` (formulário Novo Lead) | — |
| TELA-13 | BAIXA | /admin/avaliacoes/laudos sem parâmetro | admin | Abrir a rota direto | Página branca só com "Nenhuma avaliação selecionada.", sem cabeçalho nem voltar. | `client/src/pages/admin/AdminAvaliacoesLaudosLote.tsx` | `shots/admin-desk-_admin_avaliacoes_laudos.png` |
| TELA-14 | MÉDIA (infra) | Banco novo a partir do repositório | — | Aplicar `drizzle/*.sql` em ordem | 8 migrações falham: 0019, 0027, 0028, 0032, 0046, 0051, 0099 e 0135. Todas dependem de `regularizacoes`, `regularizacao_documents` e `regularizacao_recebimentos`, que nenhuma migração cria (`0007_register_existing_regularizacao_tables` só registra). O `meta/_journal.json` lista só 61 de 162 migrações. Não dá para recriar o banco (homologação, recuperação) só com o repositório. | `drizzle/0007_register_existing_regularizacao_tables.sql`; `drizzle/meta/_journal.json` | `tela/migracoes.log` |
| TELA-15 | BAIXA | Incorporação, cabeçalho do estudo | admin | Abrir o estudo | "7,00% concluído" no topo e "7% concluído" no quadro de progresso: formatos diferentes para o mesmo número. | `client/src/pages/admin/AdminIncorporacaoDetail.tsx` | `shots/dump-incorp-1.png` |

Conferidos e sem defeito: horário do agendamento (Agenda e ficha do lead), campos do lead, unidades da incorporação, templates, vencimento do contrato no Jurídico (grava ao meio-dia local) e datas da obra.

---

## 5. Encerramento
Servidor, proxy e Postgres foram parados ao final (ver resposta final). Dados locais ficaram em `/var/tmp/varredura-tela-pg` (só fictícios).
