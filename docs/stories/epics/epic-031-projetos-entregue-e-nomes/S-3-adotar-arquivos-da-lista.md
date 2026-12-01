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
      Drive inequívoco e sem linha em `project_documents` é ADOTADO: a rotina cria SÓ a linha, sob as MESMAS travas
      (`pg_advisory_xact_lock` do projeto + `FOR UPDATE` do projeto, `lock_timeout` 2 s, `statement_timeout` 3 s), conferindo
      tudo de novo lá dentro. **A adoção não muda nada do que a pessoa vê** (portão de QA de 30/11): o item da lista/entrega
      NÃO ganha `documentId` (a tela de Projetos mostraria "Excluir", e a exclusão recalcula o checklist só com `active`); o
      vínculo é o `drive_file_id` da linha, pelo qual o plano reconhece o arquivo. Na execução seguinte o arquivo segue o fluxo
      normal de renomeação da S-2 (que só troca o nome e congela `name`/`originalName`, como nos demais).
- [x] A linha criada: `project_id`; `revision_id` (só entrega); `item_id` = `itemId` da lista, `revisao-<id>` na entrega,
      `legado` sem item; `kind` = `kind`/`tipo` da lista se for `pdf`/`editable`, senão pela extensão; `original_name` =
      `originalName`/`nomeOriginal` da lista ou, sem ele, o `name`/`nome`; `canonical_name` = o nome que o arquivo TEM no Drive
      agora (lido no GET); `mime` e `size` lidos no Drive (`size` > 0 é exigido pelo CHECK do banco); `version` = a da lista
      (ou 1) — se o índice único (projeto, item, tipo, versão) já estiver ocupado, a seguinte livre; `drive_file_id`; `url` da
      lista; `uploaded_by_user_id` NULL (não foi ninguém); **`status = 'substituted'`** e **`adopted_from_list_at = now()`**.
      `substituted` de propósito: a linha não entra no cálculo do checklist (`reconcileProjectChecklist` usa só `active`) nem na
      lista de documentos da Maquete 3D — a adoção não muda nada do que a pessoa vê além do nome. A rotina da S-2 já trata
      `active` e `substituted` igual.
- [x] Id do Drive inequívoco: campo `driveFileId` e/ou link `https://drive.google.com/file/d/<id>`, no formato de id do Drive
      (20+ caracteres `[A-Za-z0-9_-]`). Link de outro site, documento nativo do Google (`docs.google.com/document|spreadsheets|
      presentation`, que não informa tamanho), link sem id, ou campo e link apontando para arquivos diferentes → nunca adota,
      já no plano (conta em `naoAdotaveis`, sem leitura no Drive).
- [x] Nunca adota o mesmo arquivo do Drive duas vezes: id já presente em QUALQUER registro (qualquer status, qualquer
      projeto) → não adota (`naoAdotaveis`). Arquivo que aparece duas vezes nas telas (no mesmo projeto ou em projetos
      diferentes) → ambíguo, não adota; as duas conferências são refeitas dentro da transação, sob a trava (a de outros projetos
      por `strpos` do id na lista e nas entregas: na dúvida, não adota). Item com `documentId` que não bate com registro nenhum → não adota. Item já gravado no
      padrão sem registro → não adota (não há o que renomear).
- [x] No primeiro contato LÊ o arquivo no Drive (GET de `name,trashed,size,mimeType,capabilities(canRename)`) e só cria o
      registro se existe, está fora da lixeira, pode ser renomeado e informa o tamanho. Senão não cria nada e registra a
      tentativa em `project_document_adoption_attempts` (só o código): lixeira, sem permissão, sem tamanho e 4xx (fora limite
      de taxa) contam para as 5 falhas que fazem a rotina desistir (`desistidos`); 5xx/tempo esgotado ficam registrados
      (`falhasTemporarias`) e somam numa sequência (`consecutive_temporary_failures`): ao chegar a 10 SEGUIDAS (dois dias de
      cron), a rotina desiste do arquivo; qualquer falha que conta (4xx, lixeira…) zera a sequência; limite de taxa para o lote. Erro inesperado do banco na transação da adoção: nada é criado, o
      código (`banco:<SQLSTATE>`) vai para a tentativa, conta falha e o lote segue. Quem falhou antes vai para o fim da fila.
- [x] Modo "só conferindo": nenhuma leitura no Drive e nenhuma escrita; conta `aAdotar` e `naoAdotaveis`.
- [x] Contagens do cron: `aAdotar` e `naoAdotaveis` no modo conferir; `aAdotar`, `adotados`, `naoAdotaveis` no modo de
      escrita (os adotados passam a contar em `pendentes`/`renomeados` a partir da execução seguinte). Sem nomes de cliente/arquivo na resposta e nos logs (log
      da adoção: só o id do projeto e o código).
- [x] Prazo (portão de QA de 30/11): a adoção é uma passagem própria e curta — 1 leitura (8 s) + 1 transação × 2 travas (4 s) =
      12 s (`ORCAMENTO_ADOCAO_MS`) — e cabe mesmo quando o cron tem menos de 24 s. Vaga garantida em toda execução: a fila é
      adoções que nunca falharam → registros que nunca falharam → e os dois grupos "que já falharam" (adoções e registros)
      ALTERNANDO quem vai na frente a cada execução (re-revisão de 01/12). Os dois giram: com os dois grupos presentes, o giro de
      cada um avança a cada duas execuções, para toda posição chegar a ser a primeira numa execução em que o grupo vai na frente. Um item que não cabe no tempo restante é pulado (não encerra o lote), então uma adoção de 12 s ainda roda
      onde uma renomeação de 24 s não cabe. Um registro preso em tempo esgotado não impede a adoção.
- [x] Envio e substituição pela tela (`server/routes/projeto-documentos.ts`) continuam funcionando com o adotado: enviar nova
      versão no mesmo item reserva a versão seguinte à do adotado e um nome diferente do nome dele no Drive; o adotado fica na
      lista, intocado. A tela continua sem "Excluir" para ele (como antes da adoção). Sem mudança de código na rota.
- [x] Sem a migração 0176 completa (tabela de tentativas, `adopted_from_list_at` e `consecutive_temporary_failures`) a adoção é
      pulada (`adocaoPulada: "sem_migracao_0176"`) e a renomeação da S-2 segue igual. Falha ao gravar uma tentativa nunca
      derruba o lote: só o código vai para o log (ressalva do portão de QA final, 01/12).
- [x] Todas as garantias da S-2 continuam: nunca dois arquivos do projeto com o mesmo nome no Drive (o adotado entra na mesma
      conferência de colisão), "antes" real guardado antes do PATCH, "Como desfazer", modo conferir sem escrita, logs só com códigos.

## Migração

`drizzle/0176_projeto_documentos_adotados_da_lista.sql` — ADITIVA, NÃO aplicada:
`project_documents.adopted_from_list_at timestamp` (nula) e a tabela `project_document_adoption_attempts (drive_file_id
varchar(200) PK, project_id integer NOT NULL FK → operational_projects ON DELETE CASCADE, failures integer NOT NULL DEFAULT 0,
consecutive_temporary_failures integer NOT NULL DEFAULT 0, last_error varchar(120), updated_at timestamp NOT NULL DEFAULT now())`. Fora do schema do Drizzle de propósito (como a 0175).

## Como desfazer

Na S-2, seção "Como desfazer" → "Registro ADOTADO pela rotina" (passos 5 a 7): passos 1–4 de sempre e, na mesma transação,
tirar a chave `documentId` do item e apagar SÓ a linha criada pela rotina (`adopted_from_list_at IS NOT NULL AND status <>
'deleted'`).

## Limites conhecidos

- O tamanho é o do Drive; arquivo nativo do Google (Docs/Planilhas) não informa tamanho → não é adotado (`sem_tamanho`, conta
  para a desistência). O banco exige `size > 0`.
- Sob a trava, só o próprio projeto fica travado: outro projeto que ganhe o mesmo arquivo DEPOIS da conferência entra na
  próxima execução como "duplicado" (o registro já existe e ele não é adotado). O mesmo arquivo nunca ganha duas linhas.
- O nome só é trocado no Drive na execução seguinte à adoção; com o cron dando menos de 24 s, a renomeação (de qualquer
  arquivo, adotado ou não) espera uma execução com mais tempo — limite que já existia na S-2.
- `version` da linha adotada pode ser maior que a da lista quando a da lista já estava ocupada no índice único; o nome da tela
  usa a versão da LISTA (não muda).
- Depois da adoção, o próximo envio para o mesmo item recebe a versão seguinte à do adotado (antes podia repetir o número de um
  arquivo antigo da lista; o nome continuava único pela conferência de nomes).

## Correções do portão de QA (30/11, sobre 0ffd398 — CONCERNS)

1. (MÉDIA) A adoção mudava a tela (`documentId` no item → botão "Excluir" e checklist recalculado): o item não é mais tocado; o
   vínculo é só o `drive_file_id` da linha. Teste com checklist marcado (done/pdfDone/editableDone).
2. (MÉDIA) A adoção podia nunca rodar (28 s, depois dos registros): passagem própria de 12 s, vaga garantida na fila, item que
   não cabe é pulado sem encerrar o lote. Testes com registro preso em 8 s e prazos de 30 s e 20 s.
3. (BAIXA) Documentos nativos do Google não adotáveis já no plano (sem leituras inúteis).
4. (BAIXA) Duplicado entre projetos conferido de novo dentro da transação.
5. (BAIXA) Erro inesperado na transação da adoção: código na tentativa, falha contada, lote segue.

## Correção da re-revisão do portão de QA (01/12, sobre 0aaa190 — MÉDIA)

Uma adoção presa em tempo esgotado/5xx (que não contava para a desistência) ficava no grupo 3 para sempre, gastando 8 s por
execução; como uma renomeação só começa se decorrido + 24 s ≤ 30 s, os registros que já tinham falhado (grupo 4) nunca
começavam; e as adoções com falha não giravam. Corrigido: (1) os grupos 3 e 4 alternam na frente por execução e as adoções com
falha giram; (2) 10 tempos esgotados/5xx seguidos numa adoção fazem a rotina desistir (coluna `consecutive_temporary_failures`
na tabela de tentativas, na 0176, ainda não aplicada). Os registros (S-2) continuam sem desistência por falha temporária: com a
alternância, um registro preso não impede ninguém (decisão: não mexer na regra revisada em 7 rodadas da S-2).

## Testes

- (a) Automáticos (depois da re-revisão de 01/12): tsc limpo; `projetos-nome-drive` 61/61 (em partes com `-t`: 22 + 9 + 30) —
  novos: com uma adoção presa, o registro com 503 anterior é renomeado na 2ª execução; com 3 adoções presas, a quarta é adotada
  na 3ª execução e o registro anda; desistência na 10ª temporária seguida (um 404 no meio zera a sequência). Rota e os outros 5
  arquivos: 29/29.
  Depois do portão de QA de 30/11: `npx tsc --noEmit` limpo; `server/projetos-nome-drive.test.ts` 58/58
  (rodado em partes com `-t` por falta de memória no ambiente), 19 da adoção — novos: registro preso + prazos 30 s/20 s,
  duplicado em outro projeto surgindo sob a trava, erro inesperado na transação, checklist marcado intocado, nativos do Google.
  Antes (55/55: 39 anteriores + 16 da adoção: conferir
  sem escrita; adotar e renomear lista e entrega com tela igual e idempotência; id já registrado em outro projeto com status
  `deleted`/`active`/`failed`; duplicado na tela e em outro projeto, link de fora do Drive e id/link contraditórios; lixeira,
  sem permissão e sem tamanho com desistência depois de 5; 404 conta e 503 não; PATCH 503 depois da adoção e PATCH aplicado com
  o banco falhando, com o desfazer exato nos dois; desfazer depois de passagem completa; colisão com outro registro + versão
  livre no índice único; lista mudou no meio; sem a 0176). `server/projetos-nome-drive-rota.test.ts` 2/2 (adotado sem
  `documentId` e checklist marcado intocado; substituir um adotado pela rota). `projetos-entregue-e-nome-padrao`, `projeto-documentos`, `projeto-revisao`, `api-rotas-producao`,
  `imports-esm`: 27/27.
  Mudança em teste existente: a conferência do cron passou a devolver também `aAdotar` e `naoAdotaveis` (3 casos do `it.each`).
- (b) Manuais: nenhum (sem Drive nem banco reais).
- (c) Pendentes em produção: aplicar a 0176; conferir no cron `aAdotar` (esperado ~10 pelos números de 26/11, mais as entregas
  sem registro, se houver) e `naoAdotaveis`; com a escrita ligada, `adotados` e `renomeados`. O comportamento real do Google
  (`size`/`mimeType` em Drive compartilhado, `canRename`) só se verifica lá.

## File List

- `drizzle/0176_projeto_documentos_adotados_da_lista.sql` (novo, não aplicada).
- `server/projetos-nome-drive.ts` — adoção (`idDriveInequivoco`, `adotarUm`, `travar`, fila com vaga para a adoção), contagens novas.
- `server/drive-documents.ts` — `lerArquivoNoDrive` lê também `size` e `mimeType`.
- `server/projetos-nome-drive.test.ts` — 0176 no banco de teste, Drive simulado com tamanho, 16 testes novos.
- `server/projetos-nome-drive-rota.test.ts` (novo) — tela intocada pela adoção; substituir um adotado pela rota.
- `docs/stories/epics/epic-031-projetos-entregue-e-nomes/S-2-renomear-no-drive.md` — "Como desfazer" dos adotados e a colisão
  permanente com o passo para destravar.

## Change Log

- 30/11/2026 — @dev (Dex): implementado (Draft → InProgress → InReview). Falta portão de QA e revisão do Codex.
- 01/12/2026 — @dev (Dex): 5 achados do portão de QA (CONCERNS) corrigidos; volta para o QA.
- 01/12/2026 — @dev (Dex): achado MÉDIO da re-revisão (fila em 4 níveis) corrigido; volta para o QA.
- 01/12/2026 — @dev (Dex): portão de QA final PASS (`a1b857e..3744a1e`); ressalva baixa fechada (conferência da coluna nova e gravação de tentativa que nunca derruba o lote). `projetos-nome-drive` 63/63 (em partes), rota + 5 arquivos 29/29.
