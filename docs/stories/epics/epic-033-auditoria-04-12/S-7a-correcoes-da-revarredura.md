# S-7a — Correções da revarredura final (EPIC-033)

**Status:** InReview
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
