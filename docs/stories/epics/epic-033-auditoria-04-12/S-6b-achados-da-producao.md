# S-6b — Achados da produção (E3, E4, E5)

**Status:** Done (QA PASS) · Epic: EPIC-033 · Branch de trabalho: `wip-s6b` (worktree local; sem push)
**Origem:** `PROMPT.md` › Pacote E (leitura da produção de 04/12) e `relatorios/05-producao-erros-dados.md` (PRD-04 a PRD-08).
**Regra:** só código. Corrigir os registros presos ou errados (maquete 14, tarefas 2, 3 e 14) é ALTERAR DADO → depende do dono
(CLAUDE.md › EPIC-033, item 9).

## E3 — Maquete presa em "Lendo o projeto"

**Causa.** A leitura só anda enquanto a página da maquete está aberta: a tela chama "avançar" passo a passo. A prancha que vai
para a IA corre num lote na Anthropic, mas o resultado só é buscado quando alguém abre a maquete de novo — e a tela dizia "pode
fechar esta página: a leitura continua e a tela retoma quando você voltar". Enquanto ninguém volta, ou quando um passo termina
com erro (lote expirado, falha) ou esperando confirmação, o status gravado continua `em_leitura` e a lista mostra "Lendo o
projeto" para sempre. Não havia prazo para o lote nem diferença, na lista, entre "lendo agora" e "parada esperando alguém".
A maquete 15 (`aguardando_autorizacao`) não está presa por defeito: espera o botão "Autorizar" do administrador.

- [x] Situação real da leitura (`situacaoDaLeitura`, `shared/maquete-3d/regras.ts`): lendo, na IA, aguardando (chave ou
      confirmação), parada com erro, parada (30 min sem gravação = página fechada) e sem retorno da IA (lote com mais de 26 h).
      Vai na lista e na ficha (`leituraSituacao`), sem dado pessoal; o selo mostra "Leitura parada", "Leitura parada (erro)" etc.
- [x] Ficha da maquete mostra o aviso com o botão que já existe a usar ("Continuar leitura", "Tentar de novo este passo",
      "Continuar sem a IA", "Ler de novo do zero"). Nenhum botão novo.
- [x] Prazo máximo do lote (`PRAZO_MAXIMO_LOTE_MS` = 26 h; a Anthropic expira o lote em 24 h e não cobra o que não leu): ainda
      "em andamento" depois disso, o cancelamento é pedido (melhor esforço) e o passo vira erro "tente de novo". Ajuste do
      Codex no #366: o tempo não prova que nada foi cobrado, então a tentativa conta como usada (a reserva NÃO é devolvida)
      e tentar de novo pede confirmação nova de um administrador. Lote adotado continua com o prazo próprio de 2 h.
- [x] Textos "pode fechar esta página" corrigidos: o resultado é buscado quando a maquete for aberta de novo.
- [x] Cancelar/refazer: os botões existentes servem (cancelar leitura pela IA e "Ler de novo do zero" ficam liberados assim que o
      passo deixa de estar em curso); continuam do admin e do colaborador com o módulo.

## E4 — Campanha pela YCloud: motivo da falha claro

**Como era.** A falha assíncrona chega pelo aviso `whatsapp.message.updated` e grava `erro_codigo` (ex.: `BALANCE_INSUFFICIENT`)
e o texto cru da YCloud, em inglês; a tela agrupava pelo par código + texto.

- [x] `motivoDaFalha` (`server/ycloud/campanhas.ts`): códigos conhecidos viram texto fixo em português com o que fazer
      (`BALANCE_INSUFFICIENT` → "Saldo insuficiente na YCloud — recarregue o saldo e crie a campanha de novo (quem não recebeu
      entra outra vez)."; códigos da Meta 131026, 131042, 131047, 131048, 131049, 131056, 132000, 132001; códigos da YCloud
      pelo mapa já existente). Códigos próprios (OPTOUT, REPETIDO, cancelada em pausa) mantêm o texto gravado.
- [x] `detalheCampanha` agrupa pelo motivo explicado (textos diferentes do mesmo código = uma linha), sem dado pessoal; a lista de
      falhas mostra o mesmo texto. O colaborador continua passando por `motivoParaEquipe`.
- Recarregar o saldo é tarefa do dono (passo a passo no handoff). Envios falhos não contam na regra de 7 dias: uma campanha nova
  com o mesmo modelo alcança quem não recebeu.

## E5 — Tarefas com responsável sem usuário

- [x] Migração aditiva `drizzle/0181_tasks_assigned_user_id.sql`: `tasks.assigned_user_id` (NULL nas antigas). Criar e editar
      pela tela, e a tarefa ditada à Dolores, gravam o id junto com o nome.
- [x] Cobrança automática da Dolores (E10): com o id gravado, vale o id (renomear o usuário não tira a tarefa dele); sem id, a
      regra do nome de sempre.
- [x] Tela de tarefas avisa "Responsável sem usuário ativo — edite e escolha" quando o responsável não casa com nenhum usuário
      ativo (`responsavelSemUsuario`, `shared/tarefa-responsavel.ts`); a edição pré-seleciona pelo id.
- [x] `server/follow-up-scheduler.ts`: o escalonamento ia para o nome fixo "vinicius". Agora vai para o administrador ativo
      cadastrado mais antigo (por id, sem nome no código), vinculado ao lead. Corrigidos no mesmo trecho o INSERT com colunas
      que não existem (`due_date`, `lead_id`) e o `DATE_SUB` de MySQL. Observação: o agendador não é chamado em lugar nenhum
      (código parado).
- "Dolores desconectada" (25 e 27/11, 3 avisos): investigado. O envio foi recusado ANTES de sair (nada chegou), a vaga do dia foi
  gasta e os achados continuaram pendentes; depois da reconexão saíram uma vez só, agrupados. **Não há reenvio repetido.** Efeito
  colateral menor: cada recusa por desconexão ocupa uma das 6 vagas do dia. Não alterado (comportamento desenhado pelo portão
  de QA: "envio que falhou gasta a vaga").
- Documentos excluídos 7 e 9 apontando para o lead 71 inexistente: só registrado (dado; nada a corrigir no código).

## Testes
- Automáticos (`TZ=UTC`):
  - `server/maquete-3d-situacao-leitura.test.ts` (novo, 6): situação da leitura em cada estado, sem dado pessoal.
  - `server/maquete-3d-lote.test.ts` (+2): lote que não termina em 26 h → erro, cancelamento pedido, tentativa conta como usada,
    "Tentar de novo" pede confirmação nova (Codex #366); a lista mostra parada / na IA / sem retorno.
  - `server/ycloud/ycloud-c73.test.ts` (+2): saldo insuficiente com textos diferentes vira uma linha em português; 131026
    explicado; colaborador vê o mesmo texto; sem telefone nem nome no agrupamento.
  - `server/dolores/s6b-tarefa-responsavel.test.ts` (novo, 4): cobrança pelo id; aviso na lista; criar/editar gravam o id;
    escalonamento do follow-up vai para o admin ativo, e sem admin nada é criado.
  - Regressão: `maquete-3d`, `maquete-3d-lote-qa`, `ycloud-qa`, `ycloud-qa-c71`, `ycloud-c73`, `s4-c9-tarefa-vinculo`,
    `admin-workflows`, `dolores/e10-cobrancas`, `dolores/e10-qa`, `dolores/datas-epic033-cobrancas`, `dolores/e11-conversa-direta`.
  - `npx tsc --noEmit -p .` sem erro.
- Manuais: nenhum.
- Pendentes de validação em produção: aplicar a migração 0181 ANTES do deploy (o código lê `tasks.assigned_user_id`); abrir a
  lista da Maquete 3D e conferir que a 14 aparece como parada; abrir a campanha de 23/11 e conferir a linha "Saldo insuficiente".

## Dependem do dono (alterar dados — não feito)
- Maquete 14: zerar a leitura para refazer (ou abrir a ficha: se o passo está com erro/expirado, "Tentar de novo este passo").
- Maquete 15: autorizar ou recusar o pedido.
- Tarefas 2, 3 e 14: escolher o responsável (Editar) — grava nome e id.
- Saldo da YCloud: recarregar e criar a campanha de novo.

## File List
- `shared/maquete-3d/regras.ts`
- `server/maquete-3d/leitura.ts`
- `server/maquete-3d/router.ts`
- `server/maquete-3d/execucao-ia.ts`
- `client/src/pages/admin/AdminMaquete3D.tsx`
- `client/src/components/maquete-3d/AndamentoLeitura.tsx`
- `server/_core/ycloud.ts`
- `server/ycloud/campanhas.ts`
- `drizzle/0181_tasks_assigned_user_id.sql` (novo)
- `drizzle/schema.ts`
- `server/db.ts`
- `server/routers.ts`
- `server/dolores/acoes/tarefas.ts`
- `server/dolores/cobrancas-automaticas.ts`
- `shared/tarefa-responsavel.ts` (novo)
- `client/src/pages/admin/AdminTarefas.tsx`
- `server/follow-up-scheduler.ts`
- `server/maquete-3d-situacao-leitura.test.ts` (novo)
- `server/maquete-3d-lote.test.ts`
- `server/ycloud/ycloud-c73.test.ts`
- `server/dolores/s6b-tarefa-responsavel.test.ts` (novo)
- `docs/stories/epics/epic-033-auditoria-04-12/EPIC.md`

## QA Results

**Portão de QA (@qa, Quinn) — 04/12/2026 · Decisão: PASS com observações (CONCERNS baixos) → APPROVED**

Passo 0: a S-6 (`claude/lucid-hawking-yja7ww`) foi mesclada no `wip-s6b`; a migração foi renomeada para
`drizzle/0181_tasks_assigned_user_id.sql` e ganhou a entrada `idx 170` no `_journal.json` (when = último + 1). Conflito do
`EPIC.md` resolvido (S-6 Done; linha da S-6b). Comentários que citavam "0180" corrigidos para 0181.

**Testes (TZ=UTC):** `schema-migracoes` 13/13; `conferir-schema --repositorio` OK (nada do schema falta; controle 0/0/0);
`tsc --noEmit -p .` sem erro; novos (`maquete-3d-situacao-leitura`, `maquete-3d-lote`, `ycloud-c73`, `s6b-tarefa-responsavel`)
45/45; regressão `maquete-3d*` (19 arquivos) 404/404, `ycloud/*` 161/161, `admin-workflows` + `s4-c9-tarefa-vinculo` +
`dolores/e10-*` + `datas-epic033-cobrancas` + `e11-conversa-direta` 256/256.

**Conferido sem achado:** responsável só gravado por id vindo de `getAssignableUserById` (admin/colaborador ativo) na tela e na
Dolores; a edição troca nome e id juntos (nenhum caminho muda o nome sem o id); o aviso da lista é só um booleano (nenhum nome de
usuário novo vai à tela; `getActiveUserNames` fica no servidor). Cobrança E10: o id passa pela mesma trava `pôr` (só colaborador
ativo), itens agrupados por `chave` (sem duplicar), sem fallback para o card quando o id é de outra pessoa. Prazo de 26 h: maior
que as 24 h do lote da Anthropic (nenhum lote legítimo é encerrado antes da hora); lote adotado fica de fora (já tem o prazo de 2 h);
mesmo padrão dos demais encerramentos (`passo.lote = null` + `devolverReserva` + erro), cancelamento é "melhor esforço" e não
quebra se repetido. YCloud: "falha não conta" não reabre quem recebeu — `situacaoConvergente` mantém "entregue/lida" mesmo com
falha tardia, envio sem resposta vira "incerto" (conta), e cancelado em pausa do admin continua contando para a equipe.

**Observações (não bloqueiam):**
1. MÉDIO (operação): o código QUEBRA se a coluna faltar — `getAllTasks`/`getTaskById` (`server/db.ts:1175`, `:1189`) fazem
   `select()` com todas as colunas do schema e `createTask` (`:1183`) grava `assigned_user_id`; a cobrança E10 também a lê. Aplicar a
   0181 no Neon ANTES do merge/deploy (código antigo convive com a coluna nova; é aditiva).
2. BAIXO: `server/lead-services-router.ts:521` e `server/central-vendas/documentos.ts:134` ainda criam tarefa só com o nome (têm o id
   à mão). Caem na regra do nome — ninguém errado é cobrado; melhoria futura.
3. BAIXO: `server/maquete-3d/leitura.ts:562` devolve a confirmação mesmo se o cancelamento falhar. Só importa se a Anthropic não
   encerrar o lote em 24 h (contra a documentação); risco teórico de um pedido cobrado fora do teto.
4. BAIXO (cosmético): `shared/maquete-3d/regras.ts:214` usa `updatedAt` como última atividade; consultas "sem mudança" não gravam,
   então a lista pode dizer "Na IA — abrir para conferir" com alguém na página há mais de 30 min.

## Produção (04/12, sessão principal)
- 0181 aplicada no Neon ANTES do merge (coluna `tasks.assigned_user_id` + índice; 14 tarefas, nenhuma com id ainda). Registro em `prospecta_migracoes` logo depois do merge.

## Change Log
- 04/12: revisão do Codex no #366 — (1) aviso da tarefa sem responsável passa a descrever o desvio para o cartão do CRM; (2) lote vencido em 26 h não devolve mais a reserva (resolve também o achado BAIXO 3 do QA).
