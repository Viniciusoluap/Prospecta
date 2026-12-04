# S-7c — Achados baixos da revarredura final (EPIC-033)

**Status:** InReview
**Origem:** revarredura S-7 de 04/12 (relatórios `scratchpad/s7/tela.md` — NOVO-3 a NOVO-6 — e `scratchpad/s7/datas.md` —
NOVO-4 a NOVO-6, N-4 e N-6), na `main` 883eb467.

## Contexto
A S-7a corrigiu os achados médios da revarredura e deixou registrados os de severidade baixa. Esta story corrige esses
baixos: ruído de consultas recusadas na tela, demora para mostrar "Obra não encontrada", formato de data e quatro contas de
data feitas em UTC. Nenhuma regra de negócio muda, nenhum botão novo, nenhum dado existente é alterado.

## Critérios de aceite
- [x] **Tela NOVO-3:** antes do aceite do termo de consentimento o sino de notificações não consulta
      `notifications.getUnreadCount/getUnread` (que o servidor recusa com 403). Usa a mesma `consentimento.minhaSituacao`
      do modal (cache compartilhado); só consulta com `pedir === false`. O aceite refaz as consultas e libera o sino.
- [x] **Tela NOVO-4:** a ficha do lead só chama `bpo.clientes.resumoPorLead` para admin ou colaborador com o módulo BPO
      (regra comum `podeAcessarModulo` de `shared/perfis-acesso.ts`). Sem o módulo o quadro do BPO não aparece, como antes.
- [x] **Tela NOVO-5:** a consulta da obra (`construction.getProjectDetails`) não repete em FORBIDDEN/NOT_FOUND —
      "Obra não encontrada" aparece logo. Outros erros repetem até 2 vezes (`shared/consulta-retry.ts`).
- [x] **Tela NOVO-6:** `/admin/agenda`, coluna "Quando" (tarefas e visitas) em "10/12/2026 14:30", no relógio de
      Imperatriz, sem segundos (`formatarDataHoraImperatriz`).
- [x] **Datas NOVO-4:** filtro "criado de/até" da lista de obras usa o dia de Imperatriz de `criadoEm` (obra criada às 22h
      de 10/12 é de 10/12). Início/fim continuam "só dia", sem fuso.
- [x] **Datas NOVO-5:** a nota "Processo de aprovação excluído na Incorporação em …" usa o dia de Imperatriz
      (`formatarDiaImperatriz`).
- [x] **Datas NOVO-6 e N-4:** vencimento das cobranças do Asaas a partir do dia de hoje em Imperatriz, no mesmo formato
      AAAA-MM-DD enviado ao `dueDate`: maquete +3 dias; `tickets.purchase` e `utef.purchase` +1 dia (helper
      `vencimentoEmDiasImperatriz` em `shared/datas.ts`).
- [x] **Datas N-6:** ao criar tarefa, prazo inválido (`instanteDeCampoDataHora` lança) vira aviso
      "Prazo inválido. Confira a data e a hora." em vez de erro solto no clique.

## Decisões (IDS)
- REUSE `consentimento.minhaSituacao` (mesma consulta do modal), `podeAcessarModulo`, `formatarDataHoraImperatriz`,
  `diaImperatriz`, `formatarDiaImperatriz`, `hojeImperatriz` + `somarDias`.
- CREATE `shared/consulta-retry.ts` (`repetirSalvoAcessoNegado`): não havia helper de `retry` no projeto (a ficha do lead
  tem uma regra parecida em linha, só para NOT_FOUND, mantida como está para não ampliar o escopo).
- ADAPT `shared/datas.ts`: `vencimentoEmDiasImperatriz(n, agora)` para as três cobranças usarem a mesma conta.

## Testes
- `server/s7c-achados-baixos.test.ts` (novo, 8 casos; passa em TZ=UTC e TZ=America/Fortaleza).
- Regressão (um arquivo por vez, TZ=UTC): `obras-filtro` 9/9 (também em Fortaleza), `projeto-incorporacao-sync` 10/10,
  `datas` 12/12, `datas-epic033` 16/16, `maquete-3d` 26/26, `maquete-3d-lote` 18/18, `maquete-3d-lote-qa` 15/15,
  `maquete-3d-lote-publico` 14/14, `s7-revarredura` 9/9, `asaas-integration` 10/10, `integracoes-anthropic` 31/31,
  `operacional` 49/49, `sarah-responsavel-legado` 2/2, `s4-c9-tarefa-vinculo` 5/5, `consentimento` 45/45.
- `npx tsc --noEmit -p .`: 0 erros. (O projeto não tem script `lint`; `check` = `tsc --noEmit`.)
- Manual pendente (QA/produção): conta sem aceite sem 403 no console; colaborador sem BPO na ficha do lead sem erro;
  obra alheia mostra "Obra não encontrada" logo.

## File List
- client/src/components/Navbar.tsx
- client/src/pages/admin/AdminLeadDetail.tsx
- client/src/pages/ObraDetalhes.tsx
- client/src/pages/admin/AdminAgenda.tsx
- client/src/pages/admin/AdminTarefas.tsx
- shared/consulta-retry.ts (novo)
- shared/datas.ts
- shared/obras-filtro.ts
- shared/incorporacao/projeto-sincronizacao.ts
- server/maquete-3d/base.ts
- server/routers.ts
- server/s7c-achados-baixos.test.ts (novo)

## Change Log
- 04/12: criada a partir dos achados baixos da revarredura S-7 e implementada (@dev). Aguardando portão @qa.
