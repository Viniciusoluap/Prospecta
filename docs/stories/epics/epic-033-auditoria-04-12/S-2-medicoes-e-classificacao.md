# S-2 — Medições da obra e classificação de documentos da Dolores (EPIC-033)

**Status:** Done (PR #359, 04/12)
**Origem:** auditoria de 04/12 — C1 (PRD-01/TELA-05) e E1.

## Contexto
- C1: a tela `/admin/obras/:id/medicoes` mostrava lista vazia e "Registrar Medição" dava erro 500: a tabela `obra_medicoes`
  só existia numa migração MySQL arquivada; e a lista lia o formato de resposta do MySQL (sempre vazia) dentro de um
  `catch` que escondia o erro.
- E1: a classificação de documentos da Dolores recebia HTTP 400 (31 erros de 01 a 03/12; 195 documentos parados em
  `a_classificar`, 19 em `erro`). Causa: o pedido forçava a ferramenta (`tool_choice` "tool"), recusado pelo modelo
  escolhido para a função (Claude Opus 5.5), tanto na resposta quanto na contagem prévia de tokens.

## Critérios de aceite
- [x] AC1 — Migração aditiva `drizzle/0178_obra_medicoes.sql` (CREATE TABLE/INDEX IF NOT EXISTS, CHECKs de tipo/status),
      aplicada no Neon de produção (autorizado pela regra do EPIC-033).
- [x] AC2 — A lista de medições lê o formato `{ rows }` do Postgres, em ordem estável (`created_at, id`), e erro do banco
      não vira lista vazia em silêncio.
- [x] AC3 — A classificação usa `tool_choice` auto (uma chamada), com a ordem de usar a ferramenta na instrução; a resposta
      e a contagem prévia usam o MESMO corpo (`corpoDoPedido`).
- [x] AC4 — Resposta sem a ferramenta continua indo para "outro" com confiança 0 (nada inventado é gravado).
- [x] AC5 — Log de erro da API com status, tipo e mensagem curta (`resumoDoErroDaApi`), sem dado pessoal.
- [ ] AC6 — Reprocessar a fila parada: SÓ com autorização do dono (gasta créditos). Fora desta story até ele decidir.

## Testes
- `server/obra-medicoes-s2.test.ts` (PGlite com a migração 0178): fluxo criar → CEF pagou → repasse → empreiteiro → lista;
  tipo inválido barrado; tabela ausente gera erro; sem módulo Obras → FORBIDDEN.
- `server/dolores/classificacao-pedido-api.test.ts`: sem ferramenta forçada, mesmo corpo para resposta e contagem, log do erro.
- Suíte `server/dolores`.

## Arquivos
- `drizzle/0178_obra_medicoes.sql`, `server/routers.ts` (obraMedicoes.list, `linhasDoResultado`)
- `server/dolores/classificacao.ts` (`corpoDoPedido`, `resumoDoErroDaApi`)
- `server/obra-medicoes-s2.test.ts`, `server/dolores/classificacao-pedido-api.test.ts`

## Portão de QA (04/12)
**PASS** (relatório do @qa). Observações aplicadas: O2 (mensagem da API passa pelo filtro do registro antes do log) e
O3 (log da leitura de notas usa `resumoDoErroDaApi`). O1 conferido no Neon de produção (só leitura): `obra_medicoes` com
14 colunas, o índice e os 2 CHECKs. Ficam para story futura (já existiam): O4 — `confirmReceipt`/`payContractor` não
conferem a obra nem a ordem dos status; O5 — valores em centavos numa coluna `numeric(15,2)`.
