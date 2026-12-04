# S-7a — Correções da revarredura final (EPIC-033)

**Status:** Done
**Origem:** revarredura S-7 de 04/12 (relatórios em `scratchpad/s7/`: segurança, datas, contrato tela–servidor), na `main` a6170298.

## Contexto
A revarredura confirmou os achados originais como corrigidos ou dependentes do dono e trouxe achados novos. Esta story
corrige os de severidade média e os baixos de correção pequena e segura. Nada de dado existente é alterado.

## Critérios de aceite
- [x] **Datas NOVO-1 (média), Relatórios:** o período vai ao servidor como o texto do campo (AAAA-MM-DD), lido como o dia
      inteiro de Imperatriz. Antes, `new Date(v).toISOString()` levava o período para a véspera às 21h.
- [x] **Datas NOVO-2 / contrato N1 (média), Medições da obra:** data prevista gravada com `dataSemFusoParaGravar` (meio-dia
      UTC) e mostrada com `formatarDiaSemFuso` (as antigas, à meia-noite UTC, voltam ao dia certo sem alterar dado);
      recebimento e transferência (instantes) no dia de Imperatriz.
- [x] **Datas NOVO-3 (média), Portal do cliente:** "Previsão" da obra só com o dia (`formatarDiaSemFuso`), sem hora.
- [x] **Contrato N2 (média), Medições:** valores digitados no padrão brasileiro (`parseNumeroBR`): "45.000,00" grava
      R$ 45.000,00 (antes R$ 45,00); valor inválido avisa; o recebimento pede confirmação do valor lido. Sem botão novo.
- [x] **Contrato N3 (baixa), Avaliação:** área, quartos, banheiros, vagas, valor do serviço, CPF e e-mail apagados vão
      como `null` e o servidor apaga (zod `.nullable()`); com lead vinculado o CRM continua mandando nos dados do cliente.
- [x] **Segurança N2 (baixa):** os 22 logs que mandavam o objeto de erro cru passam por `erroParaLog` (sem consulta e
      parâmetros do banco, que podiam levar dado pessoal ao log). Teste impede a volta.
- [x] **Segurança N3 (baixa):** `/api/cron/lead-card-due` usa `cronAutorizado` (tempo constante), como os outros crons.
- [x] **Segurança N4 (baixa):** `tickets.purchase` e `utef.purchase` exigem conta de cliente (como o resto desses módulos),
      antes de criar cobrança no Asaas.
- [x] **Segurança N5 (baixa):** formulários públicos (`budgetRequests.create`, `leads.createPublic`) com tamanho máximo
      igual ao das colunas; mensagem/notas até 5.000 caracteres.

## Fora do escopo (registrado na tabela final)
- CSP de scripts só em observação (decisão da S-5); `report-uri` (N1 de segurança) depende de onde o dono quer receber.
- SEG-18 (Evolution) e SEG-19 (chave do proxy de mapas): informativos, decisão do dono.
- CT-S1 (Financiamento × corretor que mudou de papel), CT-S2 (perfil sem e-mail / troca de e-mail sem verificação),
  CT-S4 (remover procedimentos sem uso), O4/O5 das medições, código morto (`AdminFinanceiro.tsx`, `_core/email.ts`):
  precisam de decisão de regra ou de limpeza autorizada.
- Datas: pendências N-2/N-4/N-6/N-7 da S-3 e os achados baixos da revarredura (filtro "criado em" da lista de obras, nota
  de processo excluído na Incorporação, vencimento da cobrança da maquete).

## Testes
- `server/s7-revarredura.test.ts` (novo, 9 casos; TZ=UTC e TZ=America/Fortaleza).
- Regressão (um arquivo por vez, TZ=UTC): `datas-epic033` 16/16, `auditoria-seguranca-s5` 29/29, `s4-campos-e-autor` 9/9,
  `obra-medicoes-s2` 3/3, `relatorios` 5/5, `avaliacao-endereco` 10/10, `asaas-webhook` 18/18, `asaas-webhook-recovery`
  16/16, `consentimento` 45/45, `consentimento-rest` 7/7, `payment-settlement` 18/18. `tsc` 0 erros.

## File List
- client/src/pages/admin/AdminRelatorios.tsx, client/src/pages/admin/AdminObraMedicoes.tsx, client/src/pages/Portal.tsx,
  client/src/pages/admin/AdminAvaliacaoEditar.tsx
- server/routers.ts, api/index.ts
- server/asaas-webhook.ts, server/operacional-router.ts, server/follow-up-scheduler.ts, server/consentimento.ts,
  server/mcmv-rules-reminder.ts, server/_core/{oauth,notification,asaas,sdk,email}.ts,
  server/routes/{obra-medicao-caixa,incorporacao-logo,obra-fotos,camadas-terreno}.ts
- server/s7-revarredura.test.ts (novo)

## Change Log
- 04/12: criada a partir da revarredura S-7 e implementada (@dev).

## QA Results
**Portão @qa (Quinn) — 04/12/2026 — veredito: PASS**

Conferência adversarial de cada critério no diff `origin/main...HEAD`:
- **Relatórios:** o estado guarda "AAAA-MM-DD"; `isoToInputDate` continua coerente com o texto do campo e com o padrão
  devolvido pelo servidor (`data.from` = início do dia em Imperatriz em ISO; `data.to` com `-03:00`), então a fatia de 10
  caracteres mostra o dia certo. `periodoDoRelatorio` lê o dia inteiro de Imperatriz (teste em UTC e Fortaleza).
- **Medições:** `dataSemFusoParaGravar("")` dá `null` → `undefined` (campo opcional); `z.date()` recebe `Date`. O
  `CurrencyInput` entrega número (no máximo 2 casas) e a tela guarda `String(v)` ("45000.5"), que o `parseNumeroBR` lê como
  decimal (um ponto + 1–2 dígitos); o `prompt` do recebimento aceita "45.000,00" e "R$ 45.000,00", recusa ≤ 0 e pede
  confirmação. Instantes no dia de Imperatriz.
- **Portal:** previsão só com o dia.
- **Avaliação:** o formulário só aparece depois de carregar o registro, então `null` só sai de campo de fato vazio; colunas
  `decimal`/`integer` aceitam `null`; com lead vinculado `avaliacaoIdentityFields` sobrescreve CPF/e-mail (o CRM manda).
- **erroParaLog:** 22 pontos conferidos; `erro-seguro.ts` só importa `shared/dolores/*` e `dados-pessoais.ts` (sem ciclo
  com `_core`). `cronAutorizado` compara em tempo constante e recusa sem segredo. `requireRole(["cliente"])` nas compras é
  coerente com "meus bilhetes"/saldo (telas `/comprar-bilhete` e `/comprar-utef` são do cliente logado).
- **Formulários públicos:** limites iguais às colunas (`leads.phone`/`project_budget_requests.phone` = 20; cidade 100/255);
  o `errorFormatter` transforma o erro de validação em frase.

**Correção feita pelo QA (commit local):** as telas Contato, Cursos e Projetos/Orçamentos não tinham `maxLength`; um telefone
com mais de 20 caracteres ou uma mensagem longa só era recusado ao enviar. Incluído `maxLength={20}` nos telefones,
`maxLength={4500}` na mensagem do Contato (as notas somam o prefixo dos serviços, teto 5.000) e `maxLength={5000}` na
mensagem do orçamento.

**Observações (informativas, sem bloqueio):**
- Avaliação com lead cujo cadastro no CRM não tem CPF/e-mail: o `undefined` de `avaliacaoIdentityFields` prevalece sobre o
  `null` da tela e o valor antigo da avaliação fica (comportamento anterior; o campo está travado na tela nesse caso).
- "Valor do serviço" igual a 0 vira `null` (o `CurrencyInput` trata zero como vazio).

**Testes (um arquivo por vez):** `s7-revarredura` 9/9 em TZ=UTC e TZ=America/Fortaleza; regressão em UTC:
`auditoria-seguranca-s5` 29/29, `obra-medicoes-s2` 3/3, `relatorios` 5/5, `avaliacao-endereco` 10/10, `datas-epic033` 16/16,
`s4-campos-e-autor` 9/9, `vinculos-reais` 10/10, `rbac-legacy-migration` 12/12, `codex-review-round2` 2/2. `tsc --noEmit` sem erros.
