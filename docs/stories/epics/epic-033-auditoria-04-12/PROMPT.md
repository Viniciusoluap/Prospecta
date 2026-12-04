# PROMPT — Correção de tudo o que a auditoria de 03–04/12/2026 encontrou (EPIC-033)

Use o AIOX (@pm cria o epic, @sm as stories, @dev implementa, @qa faz o portão, @devops publica) para corrigir todos os achados abaixo no Prospecta. Repositório `Viniciusoluap/Prospecta`, a partir da `main` atual (a auditoria foi feita em c3548f62).

## Autorização e decisões do dono (04/12/2026) — não perguntar de novo
Registre esta seção no CLAUDE.md como regra ("EPIC-033 — correções da auditoria de 04/12/2026") antes de começar.

1. **Ritmo contínuo**: não parar entre etapas. Já autorizado a cada etapa: migrações ADITIVAS no Neon de produção, merge do PR na `main` e conferência da publicação na Vercel. Obrigatório antes de cada merge: portão de QA (@qa) aprovado, e a revisão automática do GitHub (Codex) "Completed", com os comentários lidos e os achados reais corrigidos.
2. **Admin › E-mails**: só o admin. O link `/definir-senha/<token>` deixa de ficar gravado no histórico de e-mails (mascarar no log).
3. **Senhas**: troca para hash forte (scrypt ou argon2) sem ninguém perceber: ao fazer login com o hash antigo correto, regravar no formato novo. Login com limite de tentativas por e-mail e por IP.
4. **Lead**: criar as colunas de FGTS e Interesse (migração aditiva) e fazer a tela salvar e mostrar de verdade.
5. **Empreiteiro**: não vê investidores nem dado algum de outros empreiteiros; só a própria obra.
6. **Criar obra**: só admin e colaborador com o módulo Obras.
7. **Colaborador**: Painel gerencial só para admin ou colaborador com módulo próprio (criar o módulo); nome/WhatsApp dos corretores só para o admin.
8. **Termo de consentimento**: exigido também no servidor (não só no navegador), inclusive para contas criadas pelo admin no portal do cliente; e **LIGAR agora** o aceite para quem já tem senha, no próximo login (o dono decidiu ligar mesmo com o texto ainda provisório do jurídico). Registro de quem/quando/versão, caixa desmarcada, link para o termo completo.

**Continua exigindo o dono** (perguntar antes): apagar ou alterar dados existentes (inclusive corrigir datas/horas já gravadas erradas), remover tabela/coluna, credenciais e chaves, serviço pago novo, mensagem a cliente/terceiro, e qualquer decisão de regra de negócio que não esteja acima. Se surgir uma dúvida assim, perguntar com AskUserQuestion e seguir com o resto enquanto espera.

Handoff a cada etapa em `HANDOFF-04-12-AUDITORIA.md` (regra permanente do projeto). Use o `graphify query` antes de grep/leitura e repasse isso aos subagentes.

## Etapa 0 — terminar a auditoria (só leitura) e criar o epic
- Duas frentes ficaram incompletas; rode antes de corrigir e inclua os achados no epic:
  (a) **testes automáticos**: `pnpm check`, `pnpm test` (em partes: server/, shared/, client/, api/), `vite build`, `pnpm audit --prod`;
  (b) produção — JÁ FEITA em 04/12 (resultado no Pacote E e em C1); não precisa repetir.
- Conferir na Vercel, **sem ler valores**, se `JWT_SECRET` e `ADMIN_SETUP_TOKEN` estão definidas em produção (só a existência).
- Criar `docs/stories/epics/epic-033-auditoria-04-12/EPIC.md` com os achados abaixo e uma story por pacote.

## Pacote A — Segurança (primeiro; nada vai para a main reprovado no QA)
- **A1 (crítico)** XSS armazenado sem login: `budgetRequests.create` (server/routers.ts ~1053) põe `name`, `projectType`, `city` sem escapar em `budgetConfirmationTemplate` (server/_core/email-smtp.ts ~147-152); o HTML vai para `email_logs` e Admin › E-mails mostra com `dangerouslySetInnerHTML` (client/src/pages/AdminEmails.tsx ~216). Corrigir: escapar todo dado de usuário em TODOS os templates de e-mail; mostrar o corpo em `<iframe sandbox>` sem scripts (ou sanitizado); adicionar CSP e frame-ancestors (A9).
- **A2 (alto)** `emails.getAll/getRecent/getById` com `requireModule(ctx, [])` (routers.ts ~1263-1290) e `allowStaffHome` (client/src/App.tsx ~223): passar para só admin; mascarar o token de senha no `email_logs` (novos registros; mascarar os antigos é ALTERAR DADO → perguntar ao dono).
- **A3 (alto)** login sem limite (api/index.ts ~79-106) e hash HMAC-SHA256 simples (server/_core/auth-utils.ts ~8-22): ver decisão 3.
- **A4** `auth.me` devolve a linha inteira do usuário com `passwordHash` e `tokenPrimeiroAcesso` (routers.ts ~241): devolver só os campos necessários.
- **A5** empreiteiro: `obraFinanceiro.listarInvestidores` e `listarEmpreiteiros` (server/obra-financeiro-router.ts ~271/312, obra-acesso.ts ~53): decisão 5.
- **A6** `imoveis.getById/getBySlug` públicos sem filtrar `publicadoSite`: sem login, só imóvel publicado.
- **A7** formulários públicos sem freio enviando e-mail pelo SMTP da empresa: limite por IP e por destinatário; termo no servidor (decisão 8).
- **A8** se `JWT_SECRET` faltar vale "change-me-in-production": falhar ao iniciar em produção sem a variável; `/api/auth/setup-admin`: comparação em tempo constante, limite de tentativas e não promover e-mail existente sem confirmação.
- **A9** webhook da Meta e cron `mcmv-reminder` recusam quando falta o segredo; tirar mensagem de erro do banco de `/api/health` e de `detail`; CSP; criar obra (decisão 6); painel gerencial e WhatsApp dos corretores (decisão 7).
- Testes automáticos de permissão para cada item (perfil admin, colaborador sem/com módulo, corretor, empreiteiro, anônimo).

## Pacote B — Datas e horas (uma solução central)
Causa principal: data sem hora gravada como `new Date("AAAA-MM-DD")` (meia-noite UTC) e exibida no fuso local (UTC-3), e hora local tratada como UTC. Criar em `shared/` um único conversor/formatador para "data só dia" e "data e hora local de Imperatriz (America/Araguaina)", reaproveitando o `localDate()` de client/src/pages/admin/OperationalUI.tsx, e usá-lo em todos os pontos:
- **B1** Tarefas: card sem a hora (client/src/pages/admin/AdminTarefas.tsx ~68-70); edição abre em UTC (+3 h) (~120) e salvar grava 3 h a menos (~278; server/routers.ts ~1872/1895-1897).
- **B2** Editar obra grava meia-noite UTC (client/src/pages/AdminEditarObra.tsx ~159-162) → datas um dia antes; criação grava ao meio-dia.
- **B3** BPO: vencimento e "pago em" um dia antes (client/src/pages/admin/AdminBpo.tsx ~791/794; a linha ~726 já usa UTC); edição de lançamento importado (server/bpo-router.ts ~388/443); filtro "Vencidas" e "Excluir tudo" contam o próprio dia (shared/financeiro/bpo-lote.ts ~108); selo "vencido" com hoje em UTC (shared/financeiro/bpo-asaas.ts ~28), inclusive na leitura financeira da Dolores.
- **B4** Laudo de avaliação: vistoria e prazo um dia antes (client/src/components/avaliacoes/LaudoAvaliacao.tsx ~65-67; server/routers.ts ~2369/2446).
- **B5** Contabilidade: obrigação "vence" na véspera e vencida no dia (TaxAccountingPanel.tsx ~459/703; server/tax-router.ts ~205).
- **B6** Dolores cobra o avaliador no próprio dia do prazo, "atrasado desde" a véspera (server/dolores/cobrancas-automaticas.ts ~116-117/172-175) — usar a mesma conta dos serviços do CRM.
- **B7** campos "hoje" mostram amanhã depois das 21h (AdminBpo.tsx ~816/971 e outros: movimento de obra, regularização, negociação de terreno); foto após 21h com o dia seguinte no PDF.
- Suspeitos a confirmar e corrigir se reais: início de mês/ano em UTC nos relatórios, data do extrato bancário, levantamento da PLS, lembrete MCMV às 05h.
- Datas já gravadas erradas: só levantar quantas são; corrigir dado existente → perguntar ao dono.
- Testes rodando com `TZ=UTC` no servidor e fuso America/Fortaleza no navegador (Playwright), incluindo horário após 21h.

## Pacote C — Telas que perdem ou escondem informação
- **C1 (confirmado em produção)** a tabela `obra_medicoes` NÃO existe no Neon (só a antiga `obra_measurements`, vazia). O router `obraMedicoes` (server/routers.ts ~1931-2075) usa a tabela criada só em `drizzle/_archive_pre_baseline/0014_obra_medicoes.sql`: a lista aparece vazia porque o erro é engolido (`catch { return [] }`) e "Registrar Medição" dá 500. Corrigir: migração aditiva `CREATE TABLE IF NOT EXISTS obra_medicoes` (base no 0014) e tirar o catch silencioso.
- **C2** Chat do portal do cliente e painel do lead: ordem crescente com limite 100 (server/portal-router.ts ~550-555/593-599) → mensagens novas somem. Buscar as mais recentes (desc + limite) e inverter, com "carregar anteriores".
- **C3** Chat do Jurídico: mesmo defeito, limite 500 somando todos os clientes (server/juridico-router.ts ~254-256).
- **C4** Central WhatsApp: lista de conversas das últimas 2.000 mensagens e histórico das últimas 3.000 da conexão inteira (server/whatsapp-router.ts ~619/674) → agrupar no SQL por conversa e paginar o histórico por conversa.
- **C5** Lead: FGTS e Interesse (client/src/pages/admin/AdminLeadDetail.tsx ~101/110/447/452) — decisão 4.
- **C6** Apagar campo não apaga: campo vazio vira `undefined` em lead (VGV), imóvel (descrição, quartos, endereço), obra (datas), avaliação (datas), incorporação (UF) → mandar `null` como já faz o portal do corretor.
- **C7** Botão "Solicitar Orçamento Grátis" do simulador vai para 404 (client/src/pages/SimuladorFinanciamento.tsx ~439) → `/projetos-orcamentos`.
- **C8** Lead inexistente fica "Carregando..." para sempre (AdminLeadDetail.tsx ~149); "Tipo de projeto" da Nova Obra ignorado na edição; linha do tempo do lead com autor fixo "vinicius" (server/routers.ts ~1511/1720) → usuário logado (histórico antigo fica como está, salvo ordem do dono).
- **C9** Funções do servidor sem botão: editar movimento do financeiro da obra; mudar situação do cliente do BPO; marcar como lido no chat do Jurídico; corrigir vínculo e SLA da tarefa. Regularização mostra campos sem onde preencher. Envio do chat do portal e meta do painel falham sem aviso. Itens visuais: botão "Editar" quase invisível em Templates, link dentro de link, rótulos sem ligação com o campo, página de laudos sem saída, percentual em dois formatos na incorporação. **Botão novo só se nenhum existente servir** (regra do dono de 22/11).
- Suspeitos: salvar Financiamento pode desfazer vínculo com corretor que mudou de papel; Perfil sem e-mail não salva e troca de e-mail de login sem verificação; editar template padrão cria cópia (confirmar com o dono se é intencional antes de mudar).

## Pacote D — Base técnica
- **D1** 8 migrações falham num banco limpo (faltam as tabelas de regularização) e o índice do drizzle lista só 61 de 162 arquivos: deixar o banco recriável só com o repositório, SEM reaplicar nada na produção que mude dado (só correção do repositório e, se preciso, migrações aditivas idempotentes).
- Procedimentos tRPC realmente mortos: listar no epic; remover código só depois de confirmar que nada usa.
- Achados da Etapa 0 (testes, build, audit, produção).

## Pacote E — Achados da produção (leitura de 04/12)
- **E1 (alto)** Classificação de documentos de grupo da Dolores nunca funcionou: 31 respostas HTTP 400 em `/api/dolores/whatsapp` de 01 a 03/12 (19 na chamada ao modelo, 12 na contagem de tokens); 195 documentos/imagens em `a_classificar` desde 22/11 e 19 em `erro`; modelo configurado `claude-opus-5-5` (server/dolores/classificacao.ts ~93-116 e ~445). Registrar tipo e mensagem do erro da API (sem dado pessoal), achar a causa, corrigir e testar. **Reprocessar a fila gasta créditos da Anthropic: perguntar ao dono antes**, mostrando a quantidade e a estimativa de custo.
- **E2 (médio)** `__drizzle_migrations` parou em 13/10 (41 linhas; journal com 61; pasta com 162 .sql até 0176) — migrações aplicadas à mão sem registro. Pelo efeito está tudo aplicado, exceto `obra_medicoes`. Criar uma conferência automática do schema contra o banco (script/teste) e alinhar o controle (junto com D1).
- **E3 (médio)** Maquete id 14 presa em "lendo o projeto" desde 20/11 e id 15 aguardando autorização desde 21/11: corrigir a causa do travamento; zerar a leitura da 14 é ALTERAR DADO → perguntar ao dono.
- **E4 (operacional — tarefa do dono)** Campanha de 23/11 pela YCloud: 88 envios falharam, 87 por saldo insuficiente. Avisar o dono em passo a passo com links (regra de 20/11) para recarregar o saldo; o sistema deve mostrar esse motivo de falha de forma clara na tela da campanha.
- **E5 (baixo)** 3 tarefas (ids 2, 3, 14) com responsável gravado por nome que não bate com usuário algum → ficam fora da cobrança automática; preferir vínculo por id e avisar na tela quando o nome não casar (corrigir as 3 = alterar dado → perguntar). 2 documentos excluídos (ids 7 e 9) apontam para o lead 71 inexistente (só registrar). "Dolores desconectada" em 25 e 27/11 (3 avisos): conferir se há reenvio.
- Saudável (não mexer): últimos 15 deploys ok; crons rodando; regularização com as 6 tabelas e sem órfãos; nenhuma data absurda; nenhuma tarefa/visita sem hora.

## Ordem e entrega
A1–A4 → C1 e E1 → B → C2–C5 → restante de A → E2–E5 → C6–C9 → D. Uma story por pacote (ou por grupo de itens), PR por etapa, portão de QA com teste verificável (unitário + Playwright quando for tela), merge, migração, conferência da Vercel e handoff. No fim, reexecutar a mesma varredura (segurança, datas, contrato tela–servidor, teste em tela por perfil) e entregar ao dono uma tabela item a item: corrigido / dependendo dele / não reproduzido, com o motivo.
