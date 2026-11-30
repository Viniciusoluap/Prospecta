# EPIC-031 S-3 — A rotina do Drive adota os arquivos da tela que não têm registro

**Status:** InReview (commits locais no ramo `fix-drive-fora-do-registro`, sobre a `main` `a1b857e`; sem push, PR nem
migração aplicada)

## Por quê

Pedido do dono (26/11/2026): "todos os arquivos enviados eles devem ser automaticamente renomeados para o nomenclatura padrão
e curta" e "Pode renomear os arquivos do Google Drive sim". Medido em produção (só contagens): a tela de Projetos mostra 17
arquivos em 3 projetos; a rotina da S-2 reconhece 7 (os que têm linha em `project_documents`) e nunca renomearia os outros 10,
que existem só no JSON `operational_projects.files` (todos com `url` do Drive e `driveFileId`). Um projeto inteiro (4
arquivos) estava 100% fora. As entregas de revisão (`project_revision_requests.deliveries`) sem registro também ficavam fora.

## Critérios de aceite

- [x] Arquivo mostrado na tela (lista do projeto OU entrega de revisão), ANTIGO (nome ainda calculado pela tela), com id do
      Drive inequívoco e sem linha em `project_documents` é ADOTADO: a rotina cria a linha e grava o `documentId` no item da
      lista/entrega na MESMA transação, sob as MESMAS travas (`pg_advisory_xact_lock` do projeto + `FOR UPDATE` do projeto,
      `lock_timeout` 2 s, `statement_timeout` 3 s). Depois o arquivo segue o fluxo normal de renomeação da S-2, na mesma
      passagem (a leitura no Drive feita para a adoção serve também à renomeação).
- [x] A linha criada: `project_id`; `revision_id` (só entrega); `item_id` = `itemId` da lista, `revisao-<id>` na entrega,
      `legado` sem item; `kind` = `kind`/`tipo` da lista se for `pdf`/`editable`, senão pela extensão; `original_name` =
      `originalName`/`nomeOriginal` da lista ou, sem ele, o `name`/`nome`; `canonical_name` = o nome que o arquivo TEM no Drive
      agora (lido no GET); `mime` e `size` lidos no Drive (`size` > 0 é exigido pelo CHECK do banco); `version` = a da lista
      (ou 1) — se o índice único (projeto, item, tipo, versão) já estiver ocupado, a seguinte livre; `drive_file_id`; `url` da
      lista; `uploaded_by_user_id` NULL (não foi ninguém); **`status = 'substituted'`** e **`adopted_from_list_at = now()`**.
      `substituted` de propósito: a linha não entra no cálculo do checklist (`reconcileProjectChecklist` usa só `active`) nem na
      lista de documentos da Maquete 3D — a adoção não muda nada do que a pessoa vê além do nome. A rotina da S-2 já trata
      `active` e `substituted` igual.
- [x] Id do Drive inequívoco: campo `driveFileId` e/ou link `https://drive.google.com/file/d/<id>` (ou `docs.google.com/<tipo>/d/<id>`),
      no formato de id do Drive (20+ caracteres `[A-Za-z0-9_-]`). Link de outro site, link sem id, ou campo e link apontando
      para arquivos diferentes → nunca adota.
- [x] Nunca adota o mesmo arquivo do Drive duas vezes: id já presente em QUALQUER registro (qualquer status, qualquer
      projeto) → não adota (`naoAdotaveis`). Arquivo que aparece duas vezes nas telas (no mesmo projeto ou em projetos
      diferentes) → ambíguo, não adota. Item com `documentId` que não bate com registro nenhum → não adota. Item já gravado no
      padrão sem registro → não adota (não há o que renomear).
- [x] No primeiro contato LÊ o arquivo no Drive (GET de `name,trashed,size,mimeType,capabilities(canRename)`) e só cria o
      registro se existe, está fora da lixeira, pode ser renomeado e informa o tamanho. Senão não cria nada e registra a
      tentativa em `project_document_adoption_attempts` (só o código): lixeira, sem permissão, sem tamanho e 4xx (fora limite
      de taxa) contam para as 5 falhas que fazem a rotina desistir (`desistidos`); 5xx/tempo esgotado ficam só registrados
      (`falhasTemporarias`); limite de taxa para o lote. Quem falhou antes vai para o fim da fila.
- [x] Modo "só conferindo": nenhuma leitura no Drive e nenhuma escrita; conta `aAdotar` e `naoAdotaveis`.
- [x] Contagens do cron: `aAdotar` e `naoAdotaveis` no modo conferir; `aAdotar`, `adotados`, `naoAdotaveis` no modo de
      escrita (os adotados renomeados contam também em `renomeados`). Sem nomes de cliente/arquivo na resposta e nos logs (log
      da adoção: só o id do projeto e o código).
- [x] Prazo: um arquivo a adotar só começa se couber o pior caso dele — 1 leitura (8 s) + 3 transações × 2 travas (12 s) + 1
      troca (8 s) = 28 s (`ORCAMENTO_ADOCAO_MS`), dentro dos 30 s do cron. Os que já têm registro vão antes na fila.
- [x] Envio, substituição e exclusão pela tela (`server/routes/projeto-documentos.ts`) continuam funcionando com o adotado:
      apagar marca `deleted` e tira o item da lista (o `documentId` agora existe no item); enviar nova versão no mesmo item
      reserva a versão seguinte à do adotado e um nome diferente do nome dele no Drive; o adotado fica na lista, intocado. Sem
      mudança de código na rota.
- [x] Sem a migração 0176 a adoção é pulada (`adocaoPulada: "sem_migracao_0176"`) e a renomeação da S-2 segue igual.
- [x] Todas as garantias da S-2 continuam: nunca dois arquivos do projeto com o mesmo nome no Drive (o adotado entra na mesma
      conferência de colisão), "antes" real guardado antes do PATCH, "Como desfazer", modo conferir sem escrita, logs só com códigos.

## Migração

`drizzle/0176_projeto_documentos_adotados_da_lista.sql` — ADITIVA, NÃO aplicada:
`project_documents.adopted_from_list_at timestamp` (nula) e a tabela `project_document_adoption_attempts (drive_file_id
varchar(200) PK, project_id integer NOT NULL FK → operational_projects ON DELETE CASCADE, failures integer NOT NULL DEFAULT 0,
last_error varchar(120), updated_at timestamp NOT NULL DEFAULT now())`. Fora do schema do Drizzle de propósito (como a 0175).

## Como desfazer

Na S-2, seção "Como desfazer" → "Registro ADOTADO pela rotina" (passos 5 a 7): passos 1–4 de sempre e, na mesma transação,
tirar a chave `documentId` do item e apagar SÓ a linha criada pela rotina (`adopted_from_list_at IS NOT NULL AND status <>
'deleted'`).

## Limites conhecidos

- O tamanho é o do Drive; arquivo nativo do Google (Docs/Planilhas) não informa tamanho → não é adotado (`sem_tamanho`, conta
  para a desistência). O banco exige `size > 0`.
- A checagem de "aparece duas vezes nas telas" entre projetos diferentes é feita na leitura inicial; sob a trava só se relê o
  próprio projeto. O registro (qualquer projeto) é conferido de novo sob a trava, então o mesmo arquivo nunca ganha duas linhas.
- `version` da linha adotada pode ser maior que a da lista quando a da lista já estava ocupada no índice único; o nome da tela
  usa a versão da LISTA (não muda).
- Depois da adoção, o próximo envio para o mesmo item recebe a versão seguinte à do adotado (antes podia repetir o número de um
  arquivo antigo da lista; o nome continuava único pela conferência de nomes).

## Testes

- (a) Automáticos: `npx tsc --noEmit` limpo; `server/projetos-nome-drive.test.ts` 55/55 (39 anteriores + 16 da adoção: conferir
  sem escrita; adotar e renomear lista e entrega com tela igual e idempotência; id já registrado em outro projeto com status
  `deleted`/`active`/`failed`; duplicado na tela e em outro projeto, link de fora do Drive e id/link contraditórios; lixeira,
  sem permissão e sem tamanho com desistência depois de 5; 404 conta e 503 não; PATCH 503 depois da adoção e PATCH aplicado com
  o banco falhando, com o desfazer exato nos dois; desfazer depois de passagem completa; colisão com outro registro + versão
  livre no índice único; lista mudou no meio; sem a 0176). `server/projetos-nome-drive-rota.test.ts` 2/2 (apagar e substituir
  um adotado pela rota). `projetos-entregue-e-nome-padrao`, `projeto-documentos`, `projeto-revisao`, `api-rotas-producao`,
  `imports-esm`: 27/27.
  Mudança em teste existente: a conferência do cron passou a devolver também `aAdotar` e `naoAdotaveis` (3 casos do `it.each`).
- (b) Manuais: nenhum (sem Drive nem banco reais).
- (c) Pendentes em produção: aplicar a 0176; conferir no cron `aAdotar` (esperado ~10 pelos números de 26/11, mais as entregas
  sem registro, se houver) e `naoAdotaveis`; com a escrita ligada, `adotados` e `renomeados`. O comportamento real do Google
  (`size`/`mimeType` em Drive compartilhado, `canRename`) só se verifica lá.

## File List

- `drizzle/0176_projeto_documentos_adotados_da_lista.sql` (novo, não aplicada).
- `server/projetos-nome-drive.ts` — adoção (`idDriveInequivoco`, `adotarUm`, `travar`, fila única), contagens novas.
- `server/drive-documents.ts` — `lerArquivoNoDrive` lê também `size` e `mimeType`.
- `server/projetos-nome-drive.test.ts` — 0176 no banco de teste, Drive simulado com tamanho, 16 testes novos.
- `server/projetos-nome-drive-rota.test.ts` (novo) — apagar/substituir um adotado pela rota.
- `docs/stories/epics/epic-031-projetos-entregue-e-nomes/S-2-renomear-no-drive.md` — "Como desfazer" dos adotados e a colisão
  permanente com o passo para destravar.

## Change Log

- 30/11/2026 — @dev (Dex): implementado (Draft → InProgress → InReview). Falta portão de QA e revisão do Codex.
