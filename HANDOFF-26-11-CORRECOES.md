# HANDOFF — correções de 26/11/2026 (Prospecta)

## Publicado
- **PR #340** (squash `b41fb71`, produção `dpl_jUq9ZVLAh7iYe1XHAepwSNbutihk` READY em 26/11):
  - **E12 — grupo: escolher cliente/obra pelo nome**: rota `dolores.grupos.buscarVinculo` (só admin; id + nome; até 20; sem excluídos; sem
    acento), componente `client/src/components/admin/BuscaClienteOuObra.tsx` em `DoloresGruposCard.tsx` e `whatsapp/GruposWhatsApp.tsx`.
  - **EPIC-031 S-1 — Projetos**: projeto entregue sai da lista (`shared/projetos-lista.ts`); nome padrão curto dos arquivos
    `<Item>-<Primeiro-Ultimo>-<n>.<ext>`, único e estável no projeto (`shared/projeto-documentos.ts`); envio novo gravado no Drive com esse
    nome; revisões como `Rev<N>-…`; o clique continua abrindo no Drive. Sem migração. Portão de QA: CONCERNS (corrigidos); Codex sem achados.

## Neste PR (#344) — PCI: planilha rejeitada pela CAIXA [EPIC-030 S-2]
Ramo `claude/inspiring-feynman-e8rqmc`, commit `495ee1d` (origem: `3d61d9a` no ramo local `pci-xls-caixa`, pasta `/home/user/Prospecta-pci-xls`).
- **Sintoma:** o Excel abre a PCI "reparando ou removendo o conteúdo ilegível" e o sistema da CAIXA não anexa.
- **Inconsistências corrigidas (65 no arquivo de produção → 0):**
  1. INDEX (0x020B) e DBCELL (0x00D7) com ponteiros velhos — `serializarFluxo` em `server/caixa/biff8.ts` só refazia BOUNDSHEET/EXTSST; agora
     refaz INDEX/DBCELL a cada gravação.
  2. Id (spid) da foto fora do cluster de ids do desenho da aba, e id do OBJ derivado dele — `server/caixa/biff8-imagens.ts`.
  3. Trava no ajuste de cor do CF (`server/caixa/pci-gerador.ts`).
- Novo validador `server/caixa/biff8-validador.ts` e teste `server/caixa/pci-xls-estrutura.test.ts` (imita o modelo oficial com macros, que tem
  INDEX/DBCELL; o modelo anônimo dos testes não tinha — por isso nada acusava).
- Story: `docs/stories/epics/epic-030-pci-correcoes-24-11/S-2-planilha-rejeitada-pela-caixa.md`.

### Pendências da PCI
- **Não está provado que essas inconsistências eram a causa da recusa**: sem Excel real e sem o sistema da CAIXA aqui. O dono confirma.
- **Tamanho do arquivo (segundo suspeito):** produção com 5,47 MB (3,48 MB são um PNG sem uso que veio no modelo enviado); regerar a partir de
  uma PCI já gerada crescia 5,47 → 6,88 → 8,29 MB. Correção pronta e NÃO publicada: commit local `20cb79b` em `/home/user/Prospecta-pci-xls`
  (esvazia o BSE das fotos que o gerador substituiu; normaliza spid antigo; RSTRING no validador). Segurada de propósito: o "slot vazio" do BSE
  segue a especificação [MS-ODRAW] mas não tem exemplo gravado pelo Excel — só publicar depois de o dono testar a primeira correção, para não
  misturar duas mudanças estruturais num teste só.
- PCIs já salvas, geradas pelo código antigo, continuam com o id antigo da foto: gerar a PCI de novo depois de publicar.

### Testes da PCI
- (a) Automáticos: `npx tsc --noEmit` limpo; `server/caixa/pci-xls-estrutura.test.ts` 6/6; os 10 `server/pci-*.test.ts`, `server/caixa/*.test.ts`,
  os 4 `server/medicao*.test.ts`, `server/pls-fiel-pci.test.ts` e `server/caixa-medicao.test.ts` passando (200 testes no portão de QA).
- (b) Manuais: arquivo de produção usado como modelo e regerado — validador do dev (TS e Python) e validador independente do QA: 0
  inconsistências; comparação registro a registro: nenhum registro de célula, fórmula, SST ou CF muda; LibreOffice converte as 9 abas idênticas.
- (c) Pendentes em produção (só o dono): gerar a PCI de novo, abrir no Excel sem a mensagem de reparo e anexar no sistema da CAIXA.

## PCI — tamanho do arquivo (causa CONFIRMADA pela CAIXA em 26/11) [EPIC-030 S-2, parte 2]
- O #344 (INDEX/DBCELL e id da foto) foi publicado (squash `842b8d9`, produção READY). O dono gerou de novo e o sistema da CAIXA respondeu:
  "Operação não permitida. O tamanho máximo permitido para o arquivo é 5120 KB. Tamanho deste arquivo: 5342 KB."
- **O que pesava:** PNG de 3.484.635 bytes que nenhuma forma usa (veio no modelo enviado) + foto de localização (337 KB) + fotos antigas a cada regeração.
- **Correção (commits `20cb79b`, `99f4516` do ramo local `pci-xls-caixa`, neste PR):** `trocarImagensSemUso` em `server/caixa/biff8-imagens.ts` — imagem
  que nenhuma forma/propriedade referencia vira PNG 1×1 válido (posições e `pib` intactos; imagem em uso igual byte a byte); foto nova reduzida no
  cliente (JPEG, até 1.600 px, alvo 400 KB) e recusada no servidor acima de 1,5 MB; aviso na tela acima de 5.000 KB e tamanho no botão de baixar
  (`LIMITE_ANEXO_CAIXA_KB`, `AVISO_TAMANHO_PCI_KB` em `shared/pci-gerador.ts`); spid antigo da foto normalizado; RSTRING no validador.
- **Entrega imediata ao dono:** a planilha da Keilane regravada sem mudar dado nenhum — 1.911 KB (era 5.342 KB); 23.705 registros comparados, só o
  id da foto mudou; render das 15 páginas idêntico. Enviada na conversa em 26/11.
- **Testes:** (a) `npx tsc --noEmit` limpo; `server/caixa/pci-xls-estrutura.test.ts` 10/10 (3 gerações em cadeia não crescem e ficam < 5.000 KB; imagem
  sem uso deixa de pesar; em uso intacta; aviso acima do limite); suítes `pci-*`, `caixa/*`, `medicao*`, `pls-fiel-pci`, `caixa-medicao` passando.
  (b) arquivo de produção regerado com foto de ~1 MB: 2.563 KB nas 3 gerações, validador 0. (c) só o dono: anexar na CAIXA e abrir no Excel sem reparo.

- **Publicado em 26/11:** PR #345 mesclado na `main` (squash `cf2a848`), produção `dpl_9cVb3fnZw1qk12YvVzekqLycvSrM`. Sem migração.
  Codex: 1 achado P1 (desenho partido em MSODRAWING + CONTINUE fazia imagem em uso ser trocada) corrigido em `a0b722e` — a varredura junta o
  desenho de cada aba e, se o fluxo não fecha, não troca nada; 2ª passada sem achados. Portão de QA: PASS (12/12 no arquivo; 206/206 em 18 arquivos).
- **Ressalvas baixas do QA (não feitas):** (1) todas as imagens trocadas têm o mesmo uid — dar uid único por entrada; (2) a tabela de propriedades
  padrão do grupo de desenhos não é varrida por `referenciasDeImagens` (no modelo atual não tem imagem); (3) `biff8-validador.ts` não junta
  MSODRAWING + CONTINUE (só usado em testes); comentário "67 bytes" do PNG mínimo (são 70).

## Projetos — renomear os arquivos antigos no Google Drive [EPIC-031 S-2] — PUBLICADO em modo "só conferindo" (26/11)
- **PR #346 mesclado na `main`** (squash `8f6692f`). Autorizado pelo dono em 26/11 ("Pode renomear os arquivos do Google Drive sim").
- **Banco (Neon de produção, projeto SiteProspecta):** migração aditiva `drizzle/0175_projeto_documentos_nome_drive.sql` aplicada — 12 colunas novas
  em `project_documents` (conferido por contagem). Nada alterado nem apagado. O schema Drizzle não tem essas colunas, de propósito.
- **Arquivos:** `server/projetos-nome-drive.ts`, `server/projetos-nome-drive.test.ts` (37), `server/drive-documents.ts`, `api/index.ts` (cron dos
  avisos da tarde), story `docs/stories/epics/epic-031-projetos-entregue-e-nomes/S-2-renomear-no-drive.md` (com "Como desfazer").
- **Estado em produção:** sem `PROJETOS_NOME_DRIVE_ESCREVER=1` na Vercel a rotina NÃO chama o Drive e NÃO grava nada; devolve só contagens
  (`pendentes`, `semVinculoNaTela`, `desistidos`, `colisoes`) no campo `nomesDrive` da resposta do cron.
- **Revisões:** portão de QA em 5 rodadas (3 FAIL corrigidos, 1 CONCERNS, PASS final em `64e3a0a`). Codex: 3 passadas com 5 achados P2, todos
  corrigidos com teste (`5ed76a4`, `eaf2b5b`, `5531076`); 4ª passada sem achados.
- **ATENÇÃO antes de ligar a escrita:** as 3 correções do Codex (preservar o "antes" em 4xx/5xx/volta do alvo, coluna `drive_name_applied`, fila que
  gira) entraram DEPOIS do PASS do QA. Rodar um portão de QA sobre `64e3a0a..5531076` antes de cadastrar `PROJETOS_NOME_DRIVE_ESCREVER=1`.
- **Testes:** (a) automáticos — tsc limpo; `projetos-nome-drive` 37/37; `projetos-entregue-e-nome-padrao` 14/14; `projeto-documentos` 4/4;
  `api-rotas-producao` 2/2; `imports-esm` 2/2. (b) manuais — nenhum (sem Drive real). (c) pendentes em produção — contagens do cron da tarde;
  comportamento real do Google (PATCH cortado pelo tempo, `canRename` em Drive compartilhado, cotas).

- **Portão de QA sobre `64e3a0a..5531076` (26/11): FAIL para LIGAR A ESCRITA.** 34.992 sequências de até 4 passagens: o "Como desfazer" sempre
  devolve o nome real, mas (ALTA) dois arquivos do projeto podiam ficar com o mesmo nome no Drive — `colide` ignorava o nome posto por um PATCH
  nosso aplicado e não confirmado de outro registro; (MÉDIA) o giro por hora deixava posições do grupo com erro sem vez. Corrigido neste ramo:
  `nomesNoDrive` (canonical_name + `drive_name_target`/`drive_name_applied` com a marca) e giro por dia×5+hora. `projetos-nome-drive` 39/39.
  **A escrita continua DESLIGADA em produção; não ligar antes de novo PASS do QA sobre esta correção.**

- **PR #347 mesclado na `main`** (squash `b1082b8`, 26/11): colisão considera PATCH nosso não confirmado de outro registro; giro avança a cada
  execução. Codex sem achados. Portão de QA (7ª rodada, sobre `32493ba`): **CONCERNS — pode ligar a escrita**. 20.772 passagens com dois
  arquivos disputando nomes + 3.000 sequências aleatórias: nenhum nome duplicado, desfazer sempre devolve o nome real; giro cobre grupos de 1 a 30.
- **Limite conhecido (não bloqueia):** colisão PERMANENTE quando (a) um registro `deleted` ficou com marca/alvo de um PATCH antigo, ou (b) dois
  arquivos com PATCH aplicado e não confirmado trocam de nome entre si. Não duplica nem perde nome; aparece em `nomesDrive.colisoes` e
  `restante: true`. Destrava seguindo o "Como desfazer" da story no registro que segura o nome. (Ainda falta escrever isso na story.)

## Projetos — a rotina do Drive ADOTA os arquivos da tela sem registro [EPIC-031 S-3] — commits LOCAIS (30/11)
- **Ramo local** `fix-drive-fora-do-registro` (sobre `a1b857e`), sem push/PR. Story `docs/stories/epics/epic-031-projetos-entregue-e-nomes/S-3-adotar-arquivos-da-lista.md`.
- **Por quê:** a tela mostrava 17 arquivos em 3 projetos e a rotina só reconhecia 7 (os com linha em `project_documents`); os 10 que
  existem só no JSON nunca seriam renomeados. Agora a rotina cria a linha (status `substituted`, `adopted_from_list_at`) e grava o
  `documentId` no item, na mesma transação e sob as mesmas travas, e segue o fluxo normal de renomeação. Entregas de revisão também.
- **Migração nova (aditiva, NÃO aplicada):** `drizzle/0176_projeto_documentos_adotados_da_lista.sql` (coluna `adopted_from_list_at` +
  tabela `project_document_adoption_attempts`). Sem ela a adoção é pulada (`adocaoPulada`) e a S-2 segue igual.
- **Contagens novas no cron:** `aAdotar`, `naoAdotaveis` (conferir) e `adotados` (escrita). "Como desfazer" dos adotados e o passo para
  destravar colisão permanente escritos na S-2.
- **Testes:** (a) tsc limpo; `projetos-nome-drive` 55/55; `projetos-nome-drive-rota` 2/2; `projetos-entregue-e-nome-padrao`,
  `projeto-documentos`, `projeto-revisao`, `api-rotas-producao`, `imports-esm` 27/27. (b) manuais: nenhum. (c) produção: aplicar a 0176;
  ver `aAdotar` no cron (esperado ~10 + entregas sem registro); comportamento real do Google (`size`/`mimeType`, `canRename`).
- **Portão de QA sobre `0ffd398`: CONCERNS (5 achados), corrigidos em commit seguinte (01/12):** a adoção não grava mais `documentId` no item
  (a tela ganharia "Excluir" e a exclusão recalcularia o checklist) — o vínculo é só o `drive_file_id` da linha; adoção em passagem própria
  de 12 s com vaga garantida na fila (registro preso em tempo esgotado não a impede; cabe com 20 s); nativos do Google fora já no plano;
  duplicado entre projetos conferido sob a trava; erro inesperado na transação vira tentativa com código e o lote segue. Testes:
  `projetos-nome-drive` 58/58 (em partes com `-t`, por memória), `projetos-nome-drive-rota` 2/2, os outros 5 arquivos 27/27, tsc limpo.
- **Re-revisão do QA sobre `0aaa190`: 5 achados fechados + 1 MÉDIO novo (fila em 4 níveis), corrigido em commit seguinte (01/12):** grupos
  "que já falharam" (adoções e registros) alternam na frente por execução e as adoções com falha giram; 10 tempos esgotados/5xx seguidos
  numa adoção = desistência (coluna `consecutive_temporary_failures` na 0176, não aplicada). `projetos-nome-drive` 61/61 (em partes),
  rota + 5 arquivos 29/29, tsc limpo.
- **Portão de QA final: PASS em `a1b857e..3744a1e`**, com ressalva baixa fechada em commit seguinte: a conferência da 0176 inclui
  `consecutive_temporary_failures` (sem ela, adoção pulada) e a gravação de tentativa nunca derruba o lote. `projetos-nome-drive` 63/63.
- **Próximo passo:** push/PR (@devops); revisão do Codex; aplicar a 0176 no Neon; um dia conferindo; só então ligar a escrita (decisão do dono).
- (anterior) novo portão de QA (@qa) sobre o commit das correções; push/PR (@devops); revisão do Codex; aplicar a 0176 no Neon; um dia
  conferindo; só então ligar `PROJETOS_NOME_DRIVE_ESCREVER=1` (decisão do dono).

## Próximo passo exato
1. Conferir a produção da Vercel READY para `b1082b8`.
2. Depois de pelo menos uma execução do cron da tarde (18h–22h UTC) com contagens coerentes em `nomesDrive`, mandar ao dono o passo a passo
   para cadastrar `PROJETOS_NOME_DRIVE_ESCREVER=1` na Vercel (Settings › Environment Variables, Production) e fazer Redeploy. Ligar é decisão dele.
3. Com a escrita ligada: acompanhar `renomeados`, `falhas`, `colisoes` e `restante`; colisão que não some → "Como desfazer" no registro bloqueador.
4. Dono: confirmar a PCI no Excel (sem "reparo") e na CAIXA. PCI #345 e Dolores E11 #341 já estão em produção.
5. Ressalvas baixas em aberto: PCI (uid único, tabela do grupo, validador com CONTINUE), E11 (`grupos-decisao.ts:235`, "pode só o da …") e a
   nota do limite conhecido na story S-2 do Drive.
1. Conferir a produção da Vercel READY para `8f6692f` e, depois de uma execução do cron da tarde, as contagens em `nomesDrive`.
2. Portão de QA sobre `64e3a0a..5531076`; com PASS e um dia de contagens coerentes, passo a passo ao dono para cadastrar
   `PROJETOS_NOME_DRIVE_ESCREVER=1` na Vercel (Settings › Environment Variables) e redeploy.
3. Dono: confirmar a PCI no Excel (sem "reparo") e na CAIXA. PCI #345 e Dolores E11 #341 já estão em produção.
4. Ressalvas baixas em aberto: PCI (uid único, tabela do grupo, validador com CONTINUE) e E11 (`grupos-decisao.ts:235`, "pode só o da …").

## 30/11/2026 — PCI .xls com valores errados no iPad [EPIC-030 S-3]
Ramo LOCAL `pci-xls-valores` (pasta `/home/user/Prospecta-pci-xls`), sem push. Story: `docs/stories/epics/epic-030-pci-correcoes-24-11/S-3-xls-valores-em-cache.md`.
- **Causa:** as fórmulas do .xls guardavam o resultado do modelo (70.000 / 127.118,64 / 150.000 / 220.000); o iPad mostra o cache, o Excel
  e o PDF recalculam. 1.430 de 5.190 fórmulas divergiam.
- **Feito:** `server/caixa/biff8-cache.ts` grava o resultado recalculado de todas as fórmulas (5.189/5.190; fica `Calculos_Cronograma!D7`);
  avaliador com OFFSET/DAYS360/LARGE/SMALL/COUNTIF/TEXT "0000"/datas de 1900; leitura do STRING na célula-mãe de fórmula compartilhada;
  formatador arredonda o meio centavo como o Excel (171.000,00, não 170.999,99).
- **Testes (a) automáticos:** 19 arquivos / 215 testes (server/caixa, pci-*, medicao*, pls-fiel-pci, caixa-medicao) e `tsc` OK; conferência
  com o LibreOffice (recalcular tudo) 5.213/5.219 iguais (diferenças explicadas na story). **(b) manuais:** nenhum. **(c) produção:** abrir a
  PCI gerada de novo no iPad (app Arquivos) e conferir o Resumo dos custos e o cronograma; confirmar no Excel.
- **Pendente:** portão de QA, PR e publicação; medição/PLS fica sem o recálculo geral (ver "Fora desta story" na S-3).
- **Próximo passo:** @qa revisar o ramo `pci-xls-valores`; @devops abrir o PR.

### 30/11/2026 — portão de QA do PR #349 (FAIL) corrigido
Ramo `claude/inspiring-feynman-e8rqmc` (em `/home/user/Prospecta`), commit local sem push.
- DATE antes de 01/03/1900 (alta), DAYS360 americano, EDATE/XLOOKUP/operador de intervalo, STRING órfão, log do recálculo e resíduo do
  total editável — detalhes na S-3, seção "Portão de QA do PR #349".
- **Números corrigidos:** "5.189 de 5.190" vale só para o fixture anônimo. Modelo REAL: antes 4.953/5.190 (237 fora: EDATE 227, XLOOKUP 4,
  intervalo 5, TEXT 1); agora 5.184/5.190 (6 fora: `MAX(C38:C0)` com nome vazio em 5 abas e `Calculos_Cronograma!D7`). O que fica de fora
  mantém o cache do arquivo de origem.
- **Testes (a):** 20 arquivos / 244 testes (server/caixa, pci-*, medicao*, pls-fiel-pci, caixa-medicao) e `tsc` OK. **(c):** iPad/Excel como antes.
- **Próximo passo:** novo portão de QA no PR #349; @devops faz o push.


## 30/11/2026 — PCI: Excel com valores recalculados e totais editáveis — PUBLICADO (PR #349)
- **PR #349 mesclado na `main`** (squash `a1b857e`). Sem migração.
- **S-3 (queixa do dono: Excel errado no iPad).** Causa confirmada: fórmulas saíam com o resultado em cache do modelo. `server/caixa/biff8-cache.ts`
  (`gravarResultadosRecalculados`) recalcula e grava o cache de todas as fórmulas; avaliador ampliado (OFFSET, DAYS360, LARGE, SMALL, COUNTIF, TEXT,
  EDATE, XLOOKUP, operador de intervalo, datas de 1900 como o Excel); `fixarComoExcel` (15 dígitos). Modelo real: 5.184 de 5.190 recalculadas
  (antes 4.953); ficam de fora 5 `MAX(C38:C0)` (nome "C0" vazio no modelo) e 1 TEXT de data (aba oculta). Fixture: 5.189 de 5.190.
- **S-4 (pedido do dono: total editável).** Quatro totais do "Resumo dos custos" editáveis (`editarTotalPci` em `shared/pci-gerador.ts`,
  `TotalEditavel` em `GeradorPciAba.tsx`); o total é conferido pelo mesmo caminho da tela/planilha; sem valor exato → mais próximo COM aviso.
- **Revisões:** portão de QA em 3 rodadas (FAIL: DATE de 1900 na PLS; FAIL: EDATE em fev/1900 na Repactuação; final CONCERNS, libera).
  Codex: 4 achados P2 corrigidos; última passada sem achados.
- **Testes:** (a) automáticos — tsc limpo; 20 arquivos / 248 testes (`server/caixa/*`, `pci-*`, `medicao*`, `pls-fiel-pci`, `caixa-medicao`);
  QA: cache × LibreOffice em 6 PCIs + cache × o que o Excel gravou no modelo real; 20 mil casos aleatórios dos totais. (b) manuais — nenhum.
  (c) pendentes em produção — o dono gerar a PCI de novo e abrir o .xls no iPad (app Arquivos), no Excel e anexar na CAIXA.
- **Em aberto (baixa):** VLOOKUP/HLOOKUP com coluna além da largura e valor inexistente grava `#REF!` onde o Excel grava `#N/D` (só células
  ocultas: `PLS!BI89`, `Repactuação_Prazo!BS65:BS75`); aviso do total mostra o BDI arredondado a 2 casas; medição/PLS (`medicao-xls.ts`) não
  recebe o recálculo geral (story própria descrita na S-3); visualizador que não arredonde em 15 dígitos pode mostrar 290.999,99 num empate
  de meio centavo; ressalvas antigas da PCI (uid único das imagens trocadas, tabela de propriedades do grupo, validador com CONTINUE).
- **Próximo passo exato:** conferir a produção READY para `a1b857e`; ouvir do dono o resultado no iPad/Excel/CAIXA.

### 30/11/2026 — medição/PLS com o cache recalculado e o resto das pendências do .xls [EPIC-030 S-5]
Ramo LOCAL `fix-medicao-cache` (pasta `/home/user/Prospecta-pci-xls`, base `a1b857e`), sem push. Story:
`docs/stories/epics/epic-030-pci-correcoes-24-11/S-5-medicao-e-restos-do-cache.md`.
- **Commits:** `6a35539` (medição com recálculo geral; PDF da curva = fórmulas AO/AC/AT; AS168 como a planilha; nome vazio = #NAME?;
  TEXT de data em português; VLOOKUP/HLOOKUP procuram antes de conferir a coluna; datas de 1900 no formatador) e `e84df40` (uid próprio
  nas imagens trocadas; propriedades padrão do grupo de desenhos; validador com MSODRAWING + CONTINUE).
- **Números:** fórmulas não calculadas — PCI anonimizado 1 → 0, PCI oficial 6 → 0; medição sem recálculo (1.381–1.409 fórmulas com cache
  velho no anonimizado) → 0 divergentes e 0 de fora nos 3 tipos. No modelo oficial (fora do repositório), 12 cenários: validador 0, cache =
  recálculo e PDF = planilha (AO/AC/AT, U110, U111, AS168, BL89, AL80).
- **Fórmula trocada por valor:** só as que já eram (H6): PLS!AL79/AL80 com as datas do Editar Obra (justificativa na story).
- **Limite conhecido:** o modelo anonimizado do teste tem 362 fórmulas EDATE/XLOOKUP como `NA()` (salvo pelo LibreOffice); mês de referência,
  U110/U111 e AS168 só são conferíveis no modelo oficial.
- **Testes (a) automáticos:** 21 arquivos / 266 testes (server/caixa, pci-*, medicao*, pls-fiel-pci, caixa-medicao) e `tsc` OK.
  **(b) manuais:** conferência no modelo oficial por script (acima). **(c) produção:** abrir no Excel (sem reparo) e no iPad uma PLS gerada de
  novo; confirmar na CAIXA.
- **Próximo passo:** @qa revisar `a1b857e..e84df40`; @devops abrir o PR e publicar.

### 01/12/2026 — PR #351: achado do Codex (P2) e 2 LOW do portão de QA corrigidos [EPIC-030 S-5]
Mesmo ramo local `fix-medicao-cache`, commit novo sem push (ver story S-5, seção "Portão de QA e Codex do PR #351").
- **P2:** AF/AJ do arquivo enviado em etapa sem medição contaminavam o adotado (AO97 = 0 com o PDF em 10,1). Agora as 73 linhas de AF/AJ
  ficam exatamente com o histórico (vazio onde não há medição). **LOW 1:** sem contratação ou repactuação sem etapas, o PDF dá "PRAZO
  EXTRAPOLADO" como a planilha (muda o teste antigo do Lote 03 "situação vazia"; pendências continuam). **LOW 2:** `[h]:mm`, `[hh]`,
  Geral/letras fora de código ficam com o cache, TEXT com lógico devolve o texto.
- **Testes (a):** 21 arquivos / 273 testes por arquivo e `tsc` OK. **(b):** modelo oficial, 17 cenários (14 PDF = planilha; 3 com dados
  faltando só diferem nas datas "pendente"). **(c):** Excel/iPad/CAIXA como antes.
- **Próximo passo:** novo portão de QA no PR #351; @devops faz o push.

### 01/12/2026 — ajuste do ponto 2 (regra do dono do Lote 03 mantida) [EPIC-030 S-5]
- Sem data de contratação, ou com "houve repactuação" sem as etapas, a situação (U110/U111) do PDF volta a ficar VAZIA — e deixa de mostrar
  "NORMAL", que o QA viu nesses casos —; término "pendente" na repactuação sem etapas; pendências listadas. Teste do Lote 03 "situação
  vazia" restaurado. A planilha não muda (fórmulas intactas).
- **Diferenças mantidas de propósito (decisão do dono para alinhar):** com dados faltando, a planilha mostra "PRAZO EXTRAPOLADO" e datas de
  1900 pelas fórmulas do modelo da CAIXA; o PDF mostra vazio/"pendente".
- **Testes (a):** pci-lote3 (24), pls-fiel-pci (13), caixa-medicao (17), medicao-e-restos-do-cache (20) e `tsc` OK.

## 01/12 — PR #351 publicado (medição com o cache recalculado e restos do Excel) [EPIC-030 S-5]

- Mesclado na `main` em squash. Portão de QA: PASS no head `14550b4` (21 suítes, `tsc` limpo, 9 cenários no modelo oficial). Codex: "Completed" sem achados no mesmo head (o P2 de AF/AJ foi corrigido e a conversa resolvida).
- Sem migração.
- **Diferença mantida de propósito (decisão do dono pendente):** com dados faltando (sem data de contratação, ou repactuação sem etapas), a planilha mostra "PRAZO EXTRAPOLADO"/datas de 1900 pelas fórmulas do modelo da CAIXA; o PDF mostra situação vazia/"pendente" (Lote 03, "nunca inventa").
- **(c) pendente em produção:** abrir a PCI e a PLS no Excel real (sem "reparo"), no iPad e conferir na CAIXA.
- **Frentes ainda abertas (só nesta máquina, sem push):** Dolores — ramo local `fix-dolores-confirmacao` (`e252aa6`, `fc598b5`), em portão de segurança; Drive — ramo local `fix-drive-fora-do-registro` (`0ffd398`, `0aaa190` + correção da fila em andamento), migração 0176 aditiva ainda NÃO aplicada; `PROJETOS_NOME_DRIVE_ESCREVER` segue desligada.
- **Próximo passo:** levar a Dolores ao ramo de trabalho → PR → Codex → publicar; depois o Drive (aplicar a 0176 no Neon antes do deploy) e só então ligar a escrita.

## 01/12 (tarde) — Dolores #352 publicada; Drive em PR #353; migração 0176 aplicada

- **#352 (Dolores, cortesia e "só o da …")** mesclado na `main` (`abe386f`). Portão de segurança PASS; Codex "Completed" sem achados em `f5d50c8`. Detalhes em `HANDOFF-16-11-CORRECOES-E-DOLORES.md`.
- **#353 (Drive, adoção — S-3)** aberto: https://github.com/Viniciusoluap/Prospecta/pull/353. Portão de QA PASS (3 rodadas). Aguardando Codex.
- **Migração 0176 aplicada no Neon de produção** (`plain-cake-26372935`) em 01/12: coluna `project_documents.adopted_from_list_at` e tabela `project_document_adoption_attempts` (6 colunas, incl. `consecutive_temporary_failures`). Conferido: `project_documents` continua com 10 linhas. Só aditiva.
- `PROJETOS_NOME_DRIVE_ESCREVER` continua DESLIGADA.
- **Próximo passo exato:** Codex "Completed" no #353 → ler comentários → mesclar → conferir a Vercel → na próxima rodada do cron (18–22h UTC) conferir nos logs a contagem `aAdotar`/`naoAdotaveis` em modo só conferindo → ligar `PROJETOS_NOME_DRIVE_ESCREVER=1` na Vercel → acompanhar duas rodadas (adota na 1ª, renomeia na 2ª).

## 01/12 (18h UTC) — Drive #353 publicado e escrita LIGADA

- **#353 mesclado na `main`** (`ec40336`); produção READY. Codex "Completed" sem achados; portão de QA PASS.
- **Contagem antes de ligar** (consulta ao Neon, só números): 17 arquivos na tela em 3 projetos; 7 já registrados; **10 a adotar** (projeto 5: 5; projeto 7: 4; projeto 14: 1); nenhum sem id do Drive, nenhum nativo do Google.
- **`PROJETOS_NOME_DRIVE_ESCREVER=1` criada na Vercel (produção) em 01/12 ~18h05 UTC.** Passa a valer na publicação seguinte (este commit de handoff). Para desligar: apagar a variável (ou trocar por `0`) e publicar de novo.
- O resumo do cron (`nomesDrive`) vai só na resposta HTTP, não nos logs: acompanhar pelo banco (contagens): `project_documents` com `adopted_from_list_at` preenchido, `drive_name_applied`, e a tabela `project_document_adoption_attempts`.
- **Esperado:** 1ª rodada depois da publicação adota (até 10 linhas novas `substituted`); a rodada seguinte renomeia. Rodadas diárias às 18, 19, 20, 21 e 22h UTC.
- **(c) pendente em produção:** conferir as duas rodadas; o dono olhar os nomes na pasta do Drive.
- **Como desfazer:** `docs/stories/epics/epic-031-projetos-entregue-e-nomes/S-2-renomear-no-drive.md`, seção "Como desfazer".

## 03/12 — Drive: adoção e renomeação concluídas em produção (conferido no Neon, só contagens)

- **01/12 19h UTC:** 10 arquivos adotados (`adopted_from_list_at`); os registrados começaram a ser renomeados.
- **01/12 20h–21h UTC:** renomeação concluída. Hoje: 20 linhas em `project_documents`; **19 com `drive_renamed_at`** (8 `active`, 1 `substituted` antiga, 10 adotadas), todas com `drive_patch_attempted = true`, `drive_name_before` guardado (origem `drive`), 0 falhas, 0 erros; a única sem renomear é a linha `deleted`. `project_document_adoption_attempts` vazia (nenhuma tentativa falhou).
- **Atenção para quem conferir:** o indicador de sucesso é `drive_renamed_at`. `drive_name_applied` só é preenchida no caso especial em que o alvo muda depois de um PATCH — ficar nula é o normal.
- `PROJETOS_NOME_DRIVE_ESCREVER=1` segue ligada (arquivos antigos novos que aparecerem na lista serão adotados e renomeados nas rodadas seguintes).
- **(c) pendente:** o dono olhar os nomes nas pastas do Drive dos projetos 5, 7 e 14.
- **Frentes do pedido de 30/11 (7 itens): todas publicadas** — #350, #351, #352, #353 (+ #354 docs). Sem PR aberto.
- **Decisões do dono ainda abertas:** PDF da medição com dados faltando (vazio × "PRAZO EXTRAPOLADO"); "valor do imóvel" acompanhar o total de produção; "em todas as opções" inclui "Por m²".

## 04/12 — PCI: nome completo do engenheiro, linhas que a macro esconde, cronograma com pré-executado [EPIC-030 S-6] — commits LOCAIS

Story: `docs/stories/epics/epic-030-pci-correcoes-24-11/S-6-rt-esgoto-cronograma.md`. Ramo local `fix-pci-rt-esgoto-cronograma`
(worktree `/home/user/Prospecta-pci-dez`, sobre `c3548f62`), sem push.

- **Feito:** (1) campo "Nome completo" no perfil de Engenheiro (Configurações › Usuários) → RTP/RTE da PCI; vazio usa o nome de login e
  o aviso lista "nome completo". (2) .xls sai com as linhas que a macro do modelo controla ocultas/visíveis como a macro deixaria
  (esgoto 109–112, DATec, norma, fabricante/EPS, fôrmas, justificativa de prazo) e a aba do Selo Casa Azul só com "Sim"; o PDF omite as
  ocultas; campo mostrado e vazio vira pendência. (3) Cronograma sugerido (restante depois do pré-executado em partes iguais, última =
  100,00) pelo botão "Dados automáticos" e na abertura; aviso quando o pré-executado não foi descontado.
- **Migração (aditiva, NÃO aplicada):** `drizzle/0178_engineer_profile_full_name.sql` — `ALTER TABLE engineer_profiles ADD COLUMN IF NOT
  EXISTS full_name varchar(255);`. Aplicar no Neon ANTES do deploy (o código lê a coluna).
- **Testes (a) automáticos:** `server/pci-s6-rt-esgoto-cronograma.test.ts` (21), `server/pci-s09-db.test.ts` (20, com a 0178 no PGlite),
  suítes `server/pci-*`, `server/caixa/*`, `pls-fiel-pci`, `caixa-medicao`, `engenheiro` e `tsc --noEmit`. (b) manuais: nenhum.
  (c) produção: preencher o Nome completo do engenheiro e gerar de novo a PCI da cliente; abrir o .xls no iPad (linhas 109–112 somem com
  Rede de Esgoto); conferir o cronograma pelo "Dados automáticos".
- **Verificações relatadas:** terreno 60k × 120k e o "ATENÇÃO" do prazo não se reproduzem com o gerador atual (AP149 = `=AR73`; Z161 pelas
  curvas de AK74) — sinal de resultado de fórmula antigo no arquivo; detalhes na story.
- **Próximo passo exato:** portão de QA (@qa) → PR → aplicar 0178 no Neon → merge → conferir Vercel → dono preenche o nome completo.
