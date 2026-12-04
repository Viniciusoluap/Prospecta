# S-3 — Datas e horas: conversor único de Imperatriz (EPIC-033)

**Status:** Done (PR #360, 04/12)
**Origem:** auditoria de 03–04/12 — Pacote B do `PROMPT.md` (B1–B7) e varredura `relatorios/02-datas-horarios.md` (DH-01 a DH-11, DH-S1 a DH-S6).
**Branch de trabalho:** `wip-s3` (commits locais; push/PR com o @devops).

## Contexto
Duas causas: (1) data sem hora gravada como `new Date("AAAA-MM-DD")` (meia-noite UTC) e exibida no fuso do navegador
(UTC−3) → aparece um dia antes e vira "vencida" às 21h da véspera; (2) hora local tratada como UTC (o servidor roda em
UTC) e "hoje" calculado com `toISOString()` → depois das 21h de Imperatriz já é amanhã.

## Solução — `shared/datas.ts` (um só conversor)
Fuso de referência: Imperatriz, `America/Araguaina` (UTC−3 fixo, sem horário de verão; se voltar, mudar junto com
`relogioBrasilia`).
- **Data só dia** — grava ao **meio-dia UTC** (`dataSemFusoParaGravar`), lê o **dia em UTC** (`diaSemFuso`,
  `campoDataSemFuso`, `formatarDiaSemFuso`). Escolha documentada no arquivo: lê certo os três formatos já gravados
  (00:00Z, 12:00Z e 15:00Z da Nova Obra) e o meio-dia continua no mesmo dia mesmo em tela antiga que formate no fuso local.
  `prazoVencido` = dia do prazo < hoje de Imperatriz (no próprio dia não venceu).
- **Instante** — `hojeImperatriz`, `diaImperatriz`, `inicioDoDiaImperatriz`/`fimDoDiaImperatriz`,
  `inicioDoMesImperatriz`/`inicioDoAnoImperatriz`/`anoMesImperatriz`, `somarDias`, `campoDataHoraImperatriz` ↔
  `instanteDeCampoDataHora` (texto `datetime-local` lido como hora de Imperatriz; texto com `Z`/offset respeitado; inválido
  lança erro), `formatarDataHoraImperatriz`, `formatarDiaImperatriz`.
- O antigo `localDate()` de `OperationalUI.tsx` foi **movido** para `campoDataHoraLocal` (mesma conta, fuso do navegador)
  e `OperationalUI` só o reexporta como `localDate` — Agenda e Comissões continuam iguais.
- Texto que não está no formato ISO (ex.: "10/12/2026") é recusado: o JavaScript leria como 12 de outubro.

## Critérios de aceite
- [x] **B1 Tarefas** — card mostra data **e hora** (`formatarDataHoraImperatriz`); edição abre no relógio de Imperatriz
      (`campoDataHoraImperatriz`, sem +3 h); criar e salvar convertem o texto como hora de Imperatriz no cliente e no
      servidor (`horaDaTarefa` em `server/routers.ts`; texto inválido → BAD_REQUEST).
- [x] **B2 Editar obra** — salva início/término previsto/término real ao meio-dia UTC (Nova Obra também, mesmo padrão);
      lista, cards e detalhe da obra exibem com `formatarDiaSemFuso` (as obras já editadas, gravadas à meia-noite UTC,
      voltam a aparecer no dia certo).
- [x] **B3 BPO** — vencimento e "pago em" exibidos como data só dia (lista principal igual à aba do cliente); criar/editar
      lançamento gravam o vencimento ao meio-dia UTC (`vencimentoParaGravar`, inclusive o importado do Conta Azul que antes
      ia para 00:00Z ao editar); "Vencidas"/"Pendentes" e o "Excluir tudo" do servidor (`filtrarLancamentosLote`) e o selo
      `situacaoDoLancamento` (tela e leitura financeira da Dolores) usam `prazoVencido`; "quitar" e `marcarBpoLancamentoPago`
      gravam o recebimento/pago em no dia de Imperatriz (meio-dia UTC) em vez do instante (às 22h saía amanhã).
- [x] **B4 Laudo de avaliação** — vistoria e prazo gravados ao meio-dia UTC (criar e editar) e exibidos como data só dia no
      laudo; a "data de entrega" (instante) sai no dia de Imperatriz; a edição abre com `campoDataSemFuso`.
- [x] **B5 Contabilidade** — obrigação gravada ao meio-dia UTC (cliente e servidor), exibida como data só dia, "vencidas"
      com `prazoVencido` (no dia do vencimento ainda não está vencida).
- [x] **B6 Dolores** — cobrança automática do colaborador trata `prazoEntrega` da avaliação com `diaDoPrazo` e `dia >= hoje`
      → pula, exatamente como os serviços do CRM; "desde" = dia do prazo; dias de atraso contados por dia.
- [x] **B7 "Hoje" depois das 21h** — `hojeImperatriz()` no recebimento do BPO (2 botões), movimento de obra, recebimento de
      regularização e proposta da negociação de terreno; a data de levantamento de medição antiga usa o dia de Imperatriz.
      Foto no relatório: PDF e Excel usam a MESMA função `dataInstanteBR` (dia de Imperatriz); `dataBR` segue para data só dia.

## Suspeitos da varredura
| id | veredito | o que foi feito |
|---|---|---|
| DH-S1 início de mês/ano em UTC | **Real** | `monthsAgo` (Relatórios) e o padrão "desde 1º de janeiro" do `tax.overview` usam 00:00 de Imperatriz; export de comissões e DRE por `paidAt` usam o dia de Imperatriz (comissão tem hora: `datetime-local`/`new Date()`). |
| DH-S2 extrato bancário "hoje" em UTC | **Real** (baixo) | `server/bancos.ts`: `hoje`/`diasAtras` pelo dia de Imperatriz. |
| DH-S3 `hojeIso` da PLS | **Real** | `shared/medicao-caixa.ts` → `hojeImperatriz` (igual ao `dataIso` do servidor). |
| DH-S4 cron `mcmv-reminder` às 05h | **Não alterado** — é horário de envio (regra de negócio), não erro de fuso. Fica para o dono decidir se quer outro horário. |
| DH-S5 `follow-up-scheduler` | **Falso por ora** — não é chamado em lugar nenhum; corrigir antes de religar. |
| DH-S6 `AdminFinanceiro` | **Falso por ora** — página sem rota. |

## Fora desta story (registrado)
- DH-10 (apagar data da obra não apaga): é contrato tela–servidor (`z.date().optional()` → `.nullable()`), não fuso. Sugestão: Pacote C/S-4.
- `chaveData` de `shared/financeiro/relatorios-indicadores.ts` lê qualquer `Date` em UTC; serve a campos só dia e a
  instantes (ex.: `createdAt` de lead). Trocar exige classificar campo a campo; não alterado (risco baixo: só o que acontece
  entre 21h e 24h no último dia do período).
- `effectiveFrom` do perfil tributário/RET (data só dia gravada à meia-noite UTC) não foi alterado: é usado para escolher o
  perfil vigente e a tela não o exibe; mudar o horário gravado não muda o dia lido em UTC.
- `CertificadosJuridico.tsx` compara `vencimento` com `new Date()` (não citado no pacote; certificado tem hora).

## Testes
Automáticos (todos com `TZ=UTC`; os de lógica pura também com `TZ=America/Fortaleza`, mesmo resultado):
- `server/datas.test.ts` (12) — conversor: três formatos gravados, meio-dia UTC, 21h30 = 00h30Z, ida e volta do
  `datetime-local`, início/fim do dia, início do mês/ano e virada de ano, texto inválido.
- `server/datas-epic033.test.ts` (10) — B1 (router `tasks.update/create`: 14:00 → 17:00Z, 22:00 não vira dia seguinte,
  inválido → BAD_REQUEST), B3 (`filtrarLancamentosLote` e `situacaoDoLancamento` às 08h e 21h30; router
  `bpo.lancamentos.create` grava 12:00Z e recusa "10/12/2026"), B7 (`dataInstanteBR`, `hojeIso`/`dadosPlsPadrao` às
  21h30), S1 (`monthsAgo`, export de comissões e DRE às 22h do último dia do mês).
- `server/dolores/datas-epic033-cobrancas.test.ts` (2, PGlite) — B6: prazo hoje (00:00Z e 12:00Z) não cobra às 08h nem às
  21h30; no dia seguinte cobra com "desde" o dia do prazo e 1 dia.
- `server/fiscal/s6-contas-limites.test.ts` (+1, PGlite) — B5: grava 12:00Z; vencida só no dia seguinte (também a antiga 00:00Z).
- Regressão rodada e verde: bpo-lote3, bpo-conta-azul, bpo-a-classificar, bpo-0075-db, bpo-titular, bpo-restauracao,
  fiscal/s6-qa4, dolores/e10-cobrancas, dolores/e10-qa, relatorio-obra, relatorio-obra-xlsx, relatorios, relatorios-comissoes
  (fixture de comissão passou a usar instante às 15:00Z: o campo tem hora), relatorios-indicadores, medições/PLS (8 arquivos),
  bancos (6 arquivos). `npx tsc --noEmit -p .` sem erros.
- Manuais: nenhum (sem navegador nesta sessão). Pendente de validação em produção: abrir Tarefas, editar uma tarefa e
  conferir a hora; editar uma obra e conferir as datas; BPO às 21h30 com cobrança vencendo no dia.

## Dados já gravados errados (decisão do dono)
Nada foi alterado no banco. Com a leitura em UTC, as datas só dia gravadas à **meia-noite UTC** (obras editadas,
lançamentos manuais, obrigações, avaliações) **passam a aparecer no dia certo sem mexer no dado**. O que pode estar errado
de fato e só o dono decide corrigir:

```sql
-- 1) Tarefas editadas pela tela (o servidor gravou 3 h a menos). Não dá para separar com certeza: candidatas.
SELECT count(*) FROM tasks
 WHERE due_at IS NOT NULL AND updated_at > created_at + interval '1 minute';

-- 2) "Pago em" gravado como instante entre 21h e 24h de Imperatriz (00:00–02:59 UTC): aparece no dia seguinte.
SELECT count(*) FROM bpo_lancamentos
 WHERE pago_em IS NOT NULL AND pago_em::time > '00:00:00' AND pago_em::time < '03:00:00';

-- 3) Recebimentos lançados à noite com o "hoje" de amanhã (data do recebimento = dia seguinte ao do registro local).
SELECT count(*) FROM bpo_recebimentos
 WHERE recebido_em::date = ((created_at - interval '3 hours')::date + 1);
SELECT count(*) FROM obra_movimentos
 WHERE data::date = ((created_at - interval '3 hours')::date + 1);
SELECT count(*) FROM regularizacao_recebimentos
 WHERE data::date = ((created_at - interval '3 hours')::date + 1);

-- 4) Só para conferência (já aparecem certas com a correção; NÃO precisam de ajuste):
SELECT 'obras' AS onde, count(*) FROM construction_projects
 WHERE start_date::time = '00:00:00' OR estimated_end_date::time = '00:00:00' OR actual_end_date::time = '00:00:00'
UNION ALL SELECT 'bpo_vencimento', count(*) FROM bpo_lancamentos WHERE vencimento::time = '00:00:00'
UNION ALL SELECT 'obrigacoes', count(*) FROM tax_obligations WHERE due_date::time = '00:00:00'
UNION ALL SELECT 'avaliacoes', count(*) FROM avaliacoes
 WHERE data_vistoria::time = '00:00:00' OR prazo_entrega::time = '00:00:00';
```
As consultas 3 contam também lançamentos feitos de propósito com a data de amanhã: servem só de teto.

## Arquivos
- Novo: `shared/datas.ts`, `server/datas.test.ts`, `server/datas-epic033.test.ts`, `server/dolores/datas-epic033-cobrancas.test.ts`
- Servidor: `server/routers.ts` (tarefas, avaliações), `server/bpo-router.ts`, `server/db.ts` (`marcarBpoLancamentoPago`),
  `server/tax-router.ts`, `server/dolores/cobrancas-automaticas.ts`, `server/relatorios-router.ts`, `server/bancos.ts`
- Compartilhado: `shared/financeiro/bpo-lote.ts`, `shared/financeiro/bpo-asaas.ts`, `shared/medicao-caixa.ts`, `shared/relatorio-obra.ts`
- Cliente: `client/src/pages/admin/OperationalUI.tsx`, `AdminTarefas.tsx`, `AdminBpo.tsx`, `TaxAccountingPanel.tsx`,
  `AdminAvaliacaoEditar.tsx`, `client/src/pages/AdminEditarObra.tsx`, `NovaObra.tsx`, `ObraDetalhes.tsx`, `Obras.tsx`,
  `client/src/components/obra/ListaObras.tsx`, `FinanceiroObra.tsx`, `ProgressoObraAba.tsx`,
  `client/src/components/regularizacao/ProcessoRegularizacao.tsx`, `client/src/components/incorporacao/estudo/negociacao-terreno-tab.tsx`,
  `client/src/components/avaliacoes/LaudoAvaliacao.tsx`, `client/src/lib/relatorio-obra-pdf.ts`, `client/src/lib/relatorio-obra-xlsx.ts`
- Teste ajustado: `server/relatorios-comissoes.test.ts`, `server/fiscal/s6-contas-limites.test.ts` (+1 caso)

## Registro IDS
- REUSE/ADAPT: `localDate` movido (não duplicado); `diaDoPrazo` (Dolores) mantido e reutilizado no B6; padrão meio-dia UTC
  já usado pelo Conta Azul e por `lancamentos.receber`.
- CREATE: `shared/datas.ts` — havia cinco variações espalhadas (`diaFortaleza`, `relogioBrasilia`, `agendaDay`,
  `todayInImperatriz`, `dataBR`) sem cobrir gravação de data só dia nem `datetime-local`; o pacote pedia um conversor único.
  As funções antigas da Dolores/CRM não foram trocadas para não mexer em código já aprovado em portões anteriores.

## Portão de QA (04/12) — CONCERNS → achados tratados
Relatório do @qa (Quinn): typecheck limpo, 43 arquivos / 503 testes verdes; um achado *important* e oito *nits*.

| achado | tratamento |
|---|---|
| **I-1** (important) — `quitar`/`marcar pago` gravam o dia ao meio-dia UTC e os períodos padrão iam até `new Date()`: o pago hoje sumia dos relatórios entre 00:00 e 08:59 | **Corrigido.** `tax.overview` e `relatorios.overview` vão até `fimDeHojeImperatriz()` (23:59:59.999 de Imperatriz). `relatorios.overview` usa `periodoDoRelatorio` (função pura exportada). Testes: `s6-contas-limites` ("às 08h o pago hoje conta, o de amanhã não", PGlite, relógio falso) e `datas-epic033` (período padrão às 08h inclui 12:00Z). |
| **N-8** — dia final escolhido na tela de Relatórios ("AAAA-MM-DD" → 00:00Z) excluía o próprio dia | **Corrigido** sem mexer em `chaveData`: `limiteDoPeriodo` (`shared/datas.ts`) trata "AAAA-MM-DD" como o dia inteiro de Imperatriz (início 00:00, fim inclusivo); texto inválido → BAD_REQUEST. A resposta devolve `to` = fim do dia final (a tela lê os 10 primeiros caracteres). Teste em `datas-epic033`. |
| **N-1** — faltava o caso de comissão antiga às 00:00Z | **Feito:** `relatorios-comissoes.test.ts` espera a véspera (21h em Imperatriz, igual à tela de Comissões). |
| **N-3** — "desde" da sincronização incremental em UTC | **Corrigido:** `server/bancos.ts` usa `somarDias(diaImperatriz(ultimaSincronizacao), -10)`. |
| **N-5** — data inválida de avaliação virava `undefined` em silêncio | **Corrigido:** `dataDaAvaliacao` em `server/routers.ts` (create e update) → BAD_REQUEST. Teste em `datas-epic033` (inválida recusada sem gravar; válida → 12:00Z). |
| **N-2** — "pago em" legado entre 00:00–02:59Z passa a aparecer no dia seguinte na lista do BPO | **Pendência (dono):** dado já gravado; contagem na consulta 2 acima. Registrar no HANDOFF como efeito visível. |
| **N-4** — vencimento Asaas "amanhã" em UTC (`server/routers.ts` ~536/657) | **Pendência** — fora do escopo; outro pacote. |
| **N-6** — `instanteDeCampoDataHora` pode lançar no onClick de Tarefas sem toast | **Pendência** — não ocorre com `datetime-local` válido. |
| **N-7** — `instanteDeCampoDataHora` recusa "AAAA-MM-DDTHH:mm:ss.sss" sem fuso | **Pendência** — nenhum chamador envia esse formato. |

Testes após as correções: `npx tsc --noEmit -p .` sem erros. Com `TZ=UTC` e `TZ=America/Fortaleza`: datas, datas-epic033 (14),
relatorios, relatorios-comissoes (15), relatorios-indicadores, fiscal/s6-contas-limites (10) — todos verdes. Com `TZ=UTC`:
regressão de avaliações (vinculos-reais, avaliacao-endereco, rbac-legacy-migration, codex-review-round2), admin-workflows,
bancos (3), fiscal s6-qa/s6-qa4/simples-servidor, operational-consolidation, bpo-lote3, dolores/datas-epic033-cobrancas — 168/168.
