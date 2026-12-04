# S-6 — Migrações e schema: banco recriável só com o repositório e conferência automática (E2, D1)

**Status:** Done (QA PASS) · Epic: EPIC-033 · Branch de trabalho: `wip-s6` (worktree local; sem push)
**Origem:** `PROMPT.md`, Pacote D (D1) e Pacote E (E2); relatórios `06-teste-em-tela.md` (TELA-14) e
`05-producao-erros-dados.md` (PRD-03, PRD-11).
**Regra do dono aplicada:** CLAUDE.md › "EPIC-033", item 1 (só migração ADITIVA; nada que mude dado na produção).

## Problema
- **D1:** num banco vazio, 18 arquivos de `drizzle/` falhavam em cascata (os 8 do relatório — 0019, 0027, 0028, 0032,
  0046, 0051, 0099 e 0135 — e mais 10 que dependiam deles: 0020, 0023, 0025, 0026, 0031, 0033, 0053, 0065, 0137 e
  0177_dolores_contatos_novos). Causa única: `regularizacoes` e `regularizacao_documents` existiam na produção desde a
  época do Manus e a `0007_register_existing_regularizacao_tables` só as registrou no snapshot, sem `CREATE TABLE`. Sem
  elas a 0019 (que cria `lead_services`) falhava, e tudo o que usa `lead_services`, `regularizacao_recebimentos` (0046)
  ou `whatsapp_campanhas` (0135) falhava junto.
- **D1:** o `drizzle/meta/_journal.json` listava 61 entradas (até 0060) para 167 arquivos `.sql`.
- **E2:** `drizzle.__drizzle_migrations` parou em 13/10 (41 linhas): as migrações passaram a ser aplicadas à mão pelo SQL
  do Neon, sem registro. Não havia como saber, pelo banco, o que estava aplicado (foi assim que a `obra_medicoes` passou).

## Critérios de aceite
- [x] Banco recriável só com o repositório: todas as migrações de `drizzle/`, na ordem do journal, rodam sem erro num
      banco vazio (PGlite) — 169 arquivos, uma transação por arquivo.
- [x] Pré-requisito idempotente, sem editar migração antiga: `drizzle/0007b_regularizacao_tabelas_base.sql` cria as duas
      tabelas com `CREATE TABLE IF NOT EXISTS`, no formato da época da 0007 (`drizzle/meta/0007_snapshot.json`); as
      colunas acrescentadas depois continuam vindo das próprias migrações (0019, 0027, 0028, 0046...). Na produção é no-op.
- [x] Journal completo: lista todo `.sql` da pasta, na ordem dos nomes, `idx` sequencial e `when` crescente. As 61
      entradas antigas mantêm o `when` (só o `idx` de 0008–0060 andou uma casa por causa da 0007b).
- [x] Conferência automática do schema contra um banco: `scripts/conferir-schema.ts` lê TODOS os `drizzle/schema*.ts`
      (201 tabelas, 2.417 colunas; o `drizzle.config.ts` esquecia o `schema-dolores-cobrancas.ts`) e compara com o
      `information_schema` do banco de `DATABASE_URL`. Saída só com nomes de tabela/coluna/arquivo; código de saída 1 se
      faltar tabela/coluna do schema no banco ou se o journal não bater com a pasta.
- [x] Teste vitest (`server/schema-migracoes.test.ts`) que aplica todas as migrações num PGlite vazio, em ordem, e
      compara com o schema Drizzle — é a prova do D1. Também trava o journal (arquivo novo fora dele reprova o teste).
- [x] Controle alinhado: tabela `prospecta_migracoes` (migração aditiva `drizzle/0180_controle_migracoes.sql`) e
      `scripts/migrar.ts`, que aplica e registra cada arquivo na mesma transação, ou monta o bloco para colar no SQL do Neon.
- [x] Nada aplicado na produção por esta story (a 0180 e o registro inicial ficam para a sessão principal).
- [x] Lista de procedimentos tRPC sem uso (só listar; nada removido) — abaixo.

## Como fica o processo daqui em diante
1. **Migração nova:** arquivo `drizzle/NNNN_nome.sql` com número ainda não usado (já há dois `0177_` e dois `0178_`; não
   repetir) e entrada no fim do `_journal.json` (`idx` seguinte, `when` maior que o anterior, `breakpoints: true`).
   O teste `server/schema-migracoes.test.ts` reprova se faltar a entrada, se a ordem não bater ou se o banco limpo não
   ficar igual ao schema Drizzle.
2. **Aplicar na produção pelo SQL do Neon (como hoje):** `npx tsx scripts/migrar.ts --sql NNNN_nome.sql` imprime o bloco
   `BEGIN; <migração>; INSERT INTO prospecta_migracoes ...; COMMIT;` — colar e rodar. Arquivo que já traz o próprio
   `BEGIN/COMMIT` (0164, 0165) sai sem a transação de fora, com o registro logo depois.
3. **Ou com `DATABASE_URL`:** `npm run db:migrar` mostra a situação (não altera nada); `npm run db:migrar -- --aplicar`
   aplica as pendentes, uma transação por arquivo, e registra. Trava: banco com tabelas e controle vazio é recusado
   (evita rodar de novo, na produção, migração antiga não idempotente).
4. **Conferência antes de cada merge com migração:** `DATABASE_URL=<produção> npm run db:conferir` (só lê) deve dar
   "Resultado: OK" e "0 não registradas" depois da aplicação. `npm run db:conferir -- --repositorio` confere sem banco.
5. **`npm run db:push` desativado** (imprime o caminho certo e sai com erro). Com o journal completo, o
   `drizzle-kit migrate` compararia pelo `when` com a última linha da `__drizzle_migrations` (0040) e tentaria rodar de
   novo 0041–0180 na produção. A `__drizzle_migrations` fica como histórico; não usar mais.

### Registro inicial na produção (sessão principal; aditivo, não muda dado existente)
1. Aplicar a 0180 (cria só a tabela de controle, vazia):
   ```sql
   CREATE TABLE IF NOT EXISTS "prospecta_migracoes" (
     "arquivo" varchar(200) PRIMARY KEY NOT NULL,
     "sha256" varchar(64) NOT NULL,
     "modo" varchar(20) NOT NULL DEFAULT 'aplicada',
     "aplicada_em" timestamp with time zone NOT NULL DEFAULT now(),
     CONSTRAINT "prospecta_migracoes_modo_chk" CHECK ("modo" IN ('aplicada', 'registrada'))
   );
   ```
2. Rodar `DATABASE_URL=<produção> npm run db:conferir` e conferir "Resultado: OK" (a leitura de 04/12 já indicava que
   tudo está aplicado pelo efeito).
3. `DATABASE_URL=<produção> npm run db:migrar -- --registrar-existentes 0180_controle_migracoes.sql` — anota os 169
   arquivos como `registrada` (sem executar nada); recusa se a conferência acusar diferença. Sem `DATABASE_URL` local, o
   mesmo resultado sai de um `INSERT ... ON CONFLICT DO NOTHING` por arquivo (`sqlDoRegistro` em `server/schema-conferencia.ts`).
   Observação: a conferência olha tabelas e colunas; índices, gatilhos e valores de enum das migrações antigas não são
   comparados (a leitura de 04/12 conferiu por amostragem).

## Resultado da conferência no banco recriado (PGlite)
- Tabelas/colunas do schema faltando: **0 / 0**.
- Só no banco (informação, acessadas por SQL cru — mesmo achado do PRD-11): 16 tabelas (`auth_login_tentativas`,
  `bpo_transferencia_marcacoes`, `document_upload_chunks`, `financiamento_checklist_file_data`,
  `incorporation_registration_file_data`, `incorporation_upload_parts`, `lead_card_due_alerts`,
  `lead_card_due_digest_claims`, `lead_document_file_data`, `lead_document_preferences`, `obra_medicoes`,
  `pci_upload_chunks`, `portal_contract_document_validacoes`, `portal_contract_file_data`,
  `project_document_adoption_attempts`, `tax_profiles_historico`) e 27 colunas (ex.: `*.data` bytea,
  `project_documents.drive_*`, `dolores_consumo.funcao`).

## Procedimentos tRPC sem uso (só listados; nada removido)
Critério: 729 procedimentos lidos do `appRouter` em execução; "sem uso" = o caminho não aparece em `client/src`, `api/`,
`shared/` nem no `server/` fora de testes (inclusive por variável intermediária, como `rota = api.incorporacao.propostaTerreno`).
Uso em teste não conta. Conferir antes de remover: `system.health` pode ser chamado de fora (monitoramento) e alguns
são ferramentas de manutenção de uma vez só.
- system: `health`, `notifyOwner`
- paymentSettings: `validate`
- portal.admin: `createVisit`, `createContract`, `addDocument`, `setSignatureStatus`
- maquete3d: `itens.restaurarPadrao`, `itens.versoes`, `documentosDoPedido`
- juridico: `modelPdf`, `addDocument`
- comissoes: `legacy`
- tax: `profiles.historico`
- leadServices: `linkProcess`, `unlinkProcess`, `reconcileConclusoes`, `backfillFromTrello`
- fiscal.notas: `ver`, `eventos`
- pciGerador: `preencherAutomatico`
- draws: `performDraw`
- construction: `createProject`, `createStage`, `updateStage`, `deleteStage`
- analytics: `getStats`, `getBudgetRequestsByStatus`, `getProjectsByStatus`, `getRecentBudgetRequests`
- emails: `getRecent`
- leads: `addDocument`, `updateDocument`
- bancario: `contas.atualizarSaldo`, `transacoes.atualizarStatus`
- incorporacao: `documents.content`, `massStudies.principal`, `saveUrbanismo`

## Testes
- **(a) Automáticos** (`TZ=UTC`): `server/schema-migracoes.test.ts` — 10 testes, todos passam: journal = pasta; 0007b
  antes da 0019; comparação (unidade); registro recusa nome/hash fora do formato; bloco manual sem transação dupla;
  banco limpo com as 169 migrações em ordem e todas registradas; schema Drizzle inteiro presente; segunda execução não
  aplica nada; registro das existentes idempotente; trava recusa banco com tabelas e controle vazio.
  `npx tsx scripts/conferir-schema.ts --repositorio` → "Journal OK", 169 aplicadas, "Resultado: OK".
  Antes da 0007b o mesmo banco limpo tinha 18 falhas. `npx tsc --noEmit -p .` sem erro (e os scripts conferidos com um
  tsconfig temporário que os inclui).
- **(b) Manuais:** nenhum (sem tela).
- **(c) Pendentes de validação em produção:** aplicar a 0180, rodar `db:conferir` contra a produção (só leitura) e o
  registro inicial (passos acima).

## File List
- `drizzle/0007b_regularizacao_tabelas_base.sql` (novo)
- `drizzle/0180_controle_migracoes.sql` (novo)
- `drizzle/meta/_journal.json`
- `server/schema-conferencia.ts` (novo)
- `server/schema-migracoes.test.ts` (novo)
- `scripts/conferir-schema.ts` (novo)
- `scripts/migrar.ts` (novo)
- `scripts/executor-neon.ts` (novo)
- `package.json` (scripts `db:push` desativado, `db:migrar`, `db:conferir`)
- `docs/stories/epics/epic-033-auditoria-04-12/S-6-migracoes-e-schema.md` (novo)
- `docs/stories/epics/epic-033-auditoria-04-12/EPIC.md`

## Decisões (IDS)
- CREATE `server/schema-conferencia.ts`: não havia conferência geral do schema (os testes existentes usam
  `information_schema` só para colunas pontuais); fica em `server/` para entrar no `tsc` e no vitest.
- ADAPT do padrão PGlite dos testes (`server/dolores/testes-banco.ts`), mas aplicando as migrações reais em vez de gerar
  DDL do schema — é isso que prova o D1.
- [AUTO-DECISION] Editar a 0007 ou arquivo novo? → arquivo novo `0007b` (reason: não mexer no efeito nem no hash de
  migração já registrada na produção; a ordem alfabética e a do journal a põem logo depois da 0007).
- [AUTO-DECISION] Manter o `drizzle-kit migrate`? → não; `db:push` desativado (reason: com o journal completo ele tentaria
  reaplicar 0041–0180 na produção).
- [AUTO-DECISION] `when` das entradas novas → data do primeiro commit do arquivo, forçada a crescer (reason: só serve
  para ordem; não é data de aplicação).

## QA Results

**Portão de QA (@qa, Quinn) — 04/12/2026 — Veredito: PASS** (depois da correção abaixo, feita pelo próprio QA)

Conferido:
1. **Produção/build**: nada no `vercel.json` (`buildCommand`: 2 testes + `pnpm check` + `vite build`), no `build` do
   `package.json`, em `api/` ou em `server/_core` roda migração, lê o journal ou chama `db:push`/`drizzle-kit`
   (`server/schema-conferencia.ts` só é importado pelos scripts e pelo teste). Não há `postinstall`/`vercel-build` nem
   workflow do GitHub. `@electric-sql/pglite` já estava em devDependencies (lockfile intocado).
2. **0007b**: só `CREATE TABLE IF NOT EXISTS`, sem índice/FK/UNIQUE/CHECK nomeado → no-op onde as tabelas existem.
   Colunas, tipos, NOT NULL e defaults idênticos a `drizzle/meta/0007_snapshot.json` (17 + 8 colunas; snapshot sem
   índices nem constraints).
3. **Migrações antigas**: `git diff origin/main --name-status -- 'drizzle/*.sql'` → só `A 0007b…` e `A 0180…`.
   Journal: as 61 entradas antigas mantêm o `when`; 169 entradas = 169 `.sql`.
4. **migrar.ts**: uma transação por arquivo com o registro dentro; 0164/0165 rodam com BEGIN/COMMIT próprios e registro
   idempotente logo depois; `--registrar-existentes` exige a 0180 e a conferência OK; a saída e os erros trazem só
   nomes de arquivo/tabela/coluna e a mensagem do Postgres; a `DATABASE_URL` nunca é impressa.
5. **0180**: `CREATE TABLE IF NOT EXISTS` com CHECK inline → aditiva e idempotente (o próprio `--aplicar` a roda duas vezes).

Achado corrigido pelo QA (ALTA): a trava do `--aplicar` só recusava com o controle **vazio**. Aplicando a 0180 na
produção pelo bloco do `--sql` (que já registra a 0180), o controle fica com 1 linha e o `--aplicar` começava a
reexecutar a 0000 num banco pronto (provado no PGlite: "falhou em 0000_baseline…: relation users already exists"; só não
fez estrago porque a 0000 falha logo). Agora `aplicarPendentes` recusa se o banco tem tabelas e a PRIMEIRA migração não
está registrada, e também recusa pendente anterior à última registrada (arquivo inserido no meio: aplicar à mão).
Dois testes novos cobrem os dois casos.

Observação (BAIXA, sem bloqueio): `npx drizzle-kit migrate` direto (fora do `db:push`) continua perigoso na produção, como
já era antes desta story (compara pelo `when` com a `__drizzle_migrations` parada em 13/10). A story já orienta usar só
`db:migrar`/`db:conferir`.

Testes (automáticos): `npx tsc --noEmit -p .` → 0 erros; `TZ=UTC npx vitest run server/schema-migracoes.test.ts` →
12/12; `npx tsx scripts/conferir-schema.ts --repositorio` → journal OK, 169 migrações aplicadas sem erro, 0 tabelas e
0 colunas faltando (saída 0); testes do build da Vercel (`auth-session`, `imports-esm`) → 8/8; `vite build` → OK;
`npm run db:push` → só a mensagem de desativado, saída 1.
Pendente de validação em produção (sessão principal): comparar o `information_schema` do Neon com a lista esperada
(201 tabelas, 2417 colunas), aplicar a 0180 e só então `--registrar-existentes 0180_controle_migracoes.sql`.

## Produção (04/12, sessão principal)
- Conferência do schema contra a produção (só leitura, `information_schema`): as 201 tabelas e 2.417 colunas do schema Drizzle
  existem. Só na produção (informativo, acesso por SQL cru): colunas `data`/`conteudo`/`content` de arquivos, `reserva_*` de
  `dolores_avisos_envios`, `funcao` de `dolores_consumo`, `nome_remetente` de `dolores_grupo_mensagens` e 13 colunas de
  renomeação no Drive em `project_documents`.
- 0177_dolores_contatos_novos e 0178_engineer_profile_full_name conferidas como aplicadas.
- 0180 aplicada (tabela `prospecta_migracoes` vazia). O registro das existentes ("registrada") é feito logo depois do merge,
  para que o sha256 seja o dos arquivos finais da `main`.
