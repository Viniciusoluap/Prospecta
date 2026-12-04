# S-7c — Achados baixos da revarredura final (EPIC-033)

**Status:** Done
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

## QA Results
**Portão @qa (Quinn), 04/12/2026 — veredito: PASS (APPROVED).** Revisado o diff d221b370 (sobre origin/main 883eb467; HEAD
com o merge da origin/main 607dbf2b, que não toca nos arquivos desta story).

Conferências:
- **NOVO-3 (sino):** `minhaSituacao` é pública e responde `pedir: false` sem login; o sino só monta com `isAuthenticated`,
  então quem não precisa do termo consulta as notificações como antes. Mesma chave de cache do modal; o aceite chama
  `utils.invalidate()` e a retirada (Meu perfil) invalida `minhaSituacao` — o sino desliga e volta corretamente. O login faz
  `window.location.assign` (cache limpo), então não fica `pedir:false` de visitante preso no cache.
- **NOVO-4 (BPO na ficha):** a regra do cliente equivale à do servidor (`resumoPorLead` é `adminProcedure`; `canAccessAdminProcedure`:
  admin sempre; colaborador com `bpo`; corretor só `agenda/whatsapp` e `MODULOS_CORRETOR` não tem `bpo`; inativo nunca;
  `active` nulo vale como ativo nos dois lados).
- **NOVO-5 (retry):** testado também com `TRPCClientError` real (`data.code` FORBIDDEN/NOT_FOUND → não repete; INTERNAL → repete
  até 2), teste descartável, não versionado.
- **NOVO-6 e N-4 (Asaas):** `vencimentoEmDiasImperatriz` devolve AAAA-MM-DD (`somarDias` a partir de `hojeImperatriz`, meio-dia
  UTC, sem horário de verão). Perto da meia-noite: 23:59 de Imperatriz (02:59Z) → hoje = dia local; 00:00 (03:00Z) → dia seguinte;
  virada de ano coberta no teste.
- **Datas NOVO-4/NOVO-5:** `diaImperatriz` aceita instante ou "só dia" (texto AAAA-MM-DD passa sem fuso), nulo/inválido → null
  (filtro "criado" exclui como antes).
- **N-6:** `instanteDeCampoDataHora` lança em data/hora inválida; o clique mostra o toast e não chama a mutação.

Testes (um arquivo por vez): `s7c-achados-baixos` 8/8 em TZ=UTC e America/Fortaleza; em UTC e Fortaleza também
`obras-filtro` 9/9, `datas` 12/12, `datas-epic033` 16/16, `dolores/datas-epic033-cobrancas` 2/2, `maquete-3d-lote` 18/18,
`maquete-3d-lote-qa` 15/15, `maquete-3d-lote-publico` 14/14, `maquete-3d-lote-publico-qa` 7/7, `consentimento` 45/45,
`consentimento-rest` 7/7; em UTC `projeto-incorporacao-sync` 10/10, `maquete-3d` 26/26, `maquete-3d-hibrida` 12/12,
`maquete-3d-qa-s03-s05` 36/36, `maquete-3d-importacao` 8/8, `integracoes-anthropic` 31/31, `integracoes-modelo-por-funcao`
22/22, `agenda-render` 3/3, `bpo-0075-db` 12/12, `sarah-responsavel-legado` 2/2. `npx tsc --noEmit -p .`: 0 erros.

Observações (não bloqueiam):
- Se `minhaSituacao` falhar (rede/banco), o sino fica sem contagem até recarregar (`retry: false`, `staleTime: Infinity`) —
  mesma postura do modal; antes as notificações também falhariam.
- Obra alheia (FORBIDDEN) mostra "Não foi possível carregar esta obra." (texto já existente para qualquer erro), não o texto
  de permissão; só a demora mudou.
- Os testes de tela são por leitura do código-fonte (sem render).

[AUTO-DECISION] Conferir no navegador? → não (reason: as quatro mudanças de tela dependem de login e de dados — termo,
módulos, obra alheia — e não há banco disponível neste ambiente; fica na validação manual já listada em "Testes").

## Change Log
- 04/12: criada a partir dos achados baixos da revarredura S-7 e implementada (@dev). Aguardando portão @qa.
- 04/12: portão @qa (Quinn) — PASS; sem correções de código. Status → Done.
