# S-6a — Fila da classificação da Dolores anda sozinha pelo cron (EPIC-033)

**Status:** Done (QA PASS, 04/12)
**Origem:** auditoria de 04/12 — E1 (S-2, AC6). O dono AUTORIZOU em 04/12 reprocessar a fila parada (gasta créditos).
**Regra do dono aplicada:** "sem tarefa manual quando o sistema pode fazer" — sem cron novo e sem botão novo.

## Contexto
Depois da correção E1 (S-2, HTTP 400), a produção ficou com 210 documentos `a_classificar` (tentativas 0) e 21 em `erro`
(tentativas 1) em grupos ativos sem obra; `dolores_grupos_config`: classificação ligada, teto 30/dia e 10/grupo/dia. A fila
só andava pelo webhook (mensagem nova) e pelo botão `dolores.grupos.classificarPendentes` (até 3 por clique) — o dono teria
de clicar dezenas de vezes. A leitura de notas de obra (`lerNotasPendentes`) tinha o mesmo problema (só webhook e tela).

## Critérios de aceite
- [x] AC1 — Os crons da Dolores que já existem (`/api/cron/dolores`, `/08`…`/14` e, à tarde, `/api/cron/dolores-avisos/15`…`/19`)
      andam a fila sozinhos a cada execução: `classificarPendentes` e `lerNotasPendentes`, canal `"cron"` na auditoria.
- [x] AC2 — Exatamente as mesmas travas do botão e do webhook (são as mesmas funções): classificação ligada, pausa por falha,
      interruptor da IA, chave, modelo da função, teto do dia e do grupo, limite/orçamento mensal com a folga dos comandos do
      dono, uma por vez. Nenhum teto foi mudado; nada é contornado.
- [x] AC3 — Prazo: roda DEPOIS de todo o trabalho que o cron já fazia, só com o que sobra até 54 s da execução (a função tem 60 s);
      cada documento só começa com 30 s livres (nota: 38 s). Nunca lança nem muda o status/erro do cron; o log não leva dado pessoal.
- [x] AC4 — Sem cron novo, sem botão novo, sem mensagem a ninguém.
- [x] AC5 — A fila não trava: documento fora da retenção (que nunca seria classificado — QA E4, achado 8) não ocupa mais a
      frente da seleção; grupo que já chegou no teto do dia (ou pausado por excesso) não é selecionado, e o teto de UM grupo
      não para os documentos dos outros grupos (o teto do dia de todos continua parando tudo). Vale também para o botão.
- [x] AC6 — Testes automáticos (abaixo).

## Decisões
- [AUTO-DECISION] Incluir também os 5 crons da tarde (`dolores-avisos`)? → sim (reason: são crons da Dolores que já existem;
  sem eles o cron da manhã sozinho fica em ~16/dia, abaixo do teto de 30 que o dono configurou; o tempo deles costuma sobrar).
- [AUTO-DECISION] Ordem entre classificação e notas → alternada pela hora UTC (par: classificação primeiro; ímpar: notas), para
  um acúmulo de uma fila não deixar a outra sem vez.
- [AUTO-DECISION] Vencidos (além da retenção) → só saem da SELEÇÃO; não são marcados nem apagados (alterar dado existente
  depende do dono).

## Vazão esperada (produção)
- Cada execução: em média ~2 documentos (1 a 3), conforme o tempo que o cron já gasta e a demora da Evolution e da IA.
- 13 execuções por dia (8 de manhã + 5 à tarde) → ~20–26/dia, limitado ao teto de 30/dia (e 10 por grupo).
- Fila de 231: cerca de 8 a 10 dias úteis do cron (mínimo de 8 dias pelo teto de 30/dia, que o webhook também consome);
  se a fila estiver concentrada em 1–2 grupos, o teto de 10/grupo/dia estica para ~12+ dias. Documentos com mais de
  `retencaoDias` (30) não são classificados (regra existente).

## Testes
- `server/dolores/s6a-fila-cron.test.ts` (PGlite, modelo/contagem/download falsos, 16 casos, 3 do portão de QA): classifica até o prazo e
  continua na próxima execução (canal cron, nada enviado); com menos de 30 s não começa nada; classificação desligada não
  roda; interruptor da IA desligado para no primeiro; teto do dia para (sem gastar tentativa e sem mudar o teto); teto do
  grupo pula o grupo e segue com os outros; limite mensal para sem IA; vencidos não travam a fila; falha no banco não lança;
  notas de obra (ordem por hora, prazo de 38 s, leitura desligada); ligação no `api/index.ts` depois do trabalho que já existia
  e sem cron novo no `vercel.json`.
- Suítes afetadas com `TZ=UTC` (04/12): `grupos`, `grupos-qa`, `grupos-qa-r2`, `grupos-qa-r3`, `notas-obra`, `qa-e5-provas`,
  `classificacao-pedido-api` e `s6a-fila-cron` — 8 arquivos, 143/143 passando. A suíte inteira de `server/dolores` (93 arquivos,
  ~2 h neste ambiente, com falta de memória) fica para o portão de QA/CI; a falha conhecida `e8-respostas-e-custo.test.ts`
  ("preços por modelo e cotação", mês fixo 2026-11) é anterior e fora do escopo.
- `npx tsc --noEmit -p .`: sem erros.
- Pendente de validação em produção: depois do merge, conferir na resposta do cron (`filaDocumentos`) e na contagem de
  `dolores_grupo_mensagens` que a fila diminui a cada hora.

## Arquivos
- `server/dolores/fila-documentos-cron.ts` (novo: `filaDeDocumentosNoCron`)
- `server/dolores/classificacao.ts` (canal `"cron"`, `filtroDaFila`, `tetoTotalDoDiaAtingido`, seleção de `classificarPendentes`)
- `server/dolores/notas-obra.ts` (seleção de `lerNotasPendentes`)
- `api/index.ts` (chamada no fim dos crons da Dolores, `PRAZO_FILA_DOCUMENTOS_MS`)
- `server/dolores/s6a-fila-cron.test.ts` (novo)

## Riscos
- Gasto de créditos: até 30 classificações/dia (o teto e o orçamento da classificação, 20% do limite, seguem valendo).
- Execução que já gastou mais de ~24 s no trabalho anterior não classifica nada naquela hora (fica para a próxima).
- O teto do dia é dividido com o webhook: dia com muitos documentos novos sobra menos para a fila antiga.

## QA Results

**Portão de QA (@qa, Quinn) — 04/12/2026 — commit revisado `00971718` (+ correções do QA no commit seguinte)**

**Veredito: PASS** (depois das 2 correções abaixo, feitas no próprio portão).

### Conferido
1. **Autenticação**: a fila só roda dentro de `if (cronAutorizado(...))` (manhã) e com `cronAutorizado(...) ? ... : undefined`
   (tarde); `tratarCronDolores`/`tratarCronAvisos` continuam devolvendo 401 sem o segredo. Status e corpo de erro não mudaram;
   `filaDocumentos` só entra no corpo quando o status é 200. Sem rota nova, sem cron novo (`vercel.json`: 15 crons, 60 s).
2. **Travas**: a fila chama as mesmas `classificarDocumentoDoGrupo` / `lerNotaDoGrupo` (classificação ligada, pausa por falha,
   retenção, credencial via `bloqueioAtual` com o modelo da função, teto do dia/grupo em transação, `reservarClassificacao` com
   `FOR UPDATE` = uma chamada de IA por vez, global, e orçamento mensal). `filtroDaFila` só restringe a seleção. Corrida cron ×
   webhook: a reivindicação é atômica (UPDATE condicional) e o teto é transacional — coberto por teste novo (duas execuções
   simultâneas: no máximo 1 chamada em andamento e teto não estoura).
3. **Prazo**: o documento só começa com ≥ 30 s (nota: 38 s) antes de 54 s; os prazos internos (download, contagem, modelo)
   descontam o restante com 3 s de folga, então termina por volta de 51 s; 6 s de margem até os 60 s da Vercel.
4. **Logs**: só `erroParaLog`, ids de grupo/mensagem e contagens; nada de telefone, nome, CPF ou texto.
5. **Regressão do botão e do webhook**: mesmas funções; o botão ganha a seleção nova (pula vencidos e grupos no teto), o que é
   o comportamento desejado.

### Achados
| # | Severidade | Onde | Achado | Situação |
|---|---|---|---|---|
| Q1 | MÉDIA (segurança) | `server/dolores/notas-obra.ts` (`lerNotasPendentes` e `lerNotaDoGrupo`) | A leitura de notas não conferia `situacao_confirmacao`: um grupo de OBRA recusado ou "aguardando o dono" tinha os documentos enviados à IA — e, com a S-6a, isso passaria a acontecer sozinho pelo cron (provado por teste: sem a correção, a nota do grupo recusado era lida). A classificação (etapa 4) já barrava pela regra `grupoLeDocumentos`. | **Corrigido**: `sqlGrupoLeDocumentos()` na seleção e `grupoLeDocumentos(m)` na leitura direta (webhook/tela também). |
| Q2 | MÉDIA (fila travada) | `server/dolores/classificacao.ts` (`filtroDaFila`) | Documento que ficou `classificando` (função cortada no meio, ex.: cron no limite de 60 s) nunca voltava à seleção, que só oferecia `a_classificar`/`erro`, embora as funções de baixo saibam retomá-lo depois que a marca vence (3 min). | **Corrigido**: a seleção oferece também `classificando` com `reserva_ate` vencida ou nula; o que está em andamento continua fora. |
| Q3 | BAIXA | `api/index.ts` | `inicio` é medido no começo do handler; a inicialização a frio não entra na conta dos 54 s. A margem de 6 s + 3 s internos cobre o caso normal; se um dia a Vercel cortar, o documento volta pela Q2 (gasta 1 das 3 tentativas). | Aceito (documentado). |
| Q4 | BAIXA | `server/dolores/fila-documentos-cron.ts` | Alternância por hora UTC: as horas pares/ímpares dos 13 crons dão 7×6, sem prejuízo prático. | Aceito. |

### Testes (TZ=UTC)
- `npx tsc --noEmit -p .`: sem erros.
- `server/dolores/s6a-fila-cron.test.ts`: 16/16 (13 do dev + 3 do QA: grupo recusado/aguardando, `classificando` vencido volta
  à fila, corrida de duas execuções).
- Suíte inteira de `server/dolores` (93 arquivos, em 12 lotes de 8, um processo por vez): **90 arquivos passando, 1.842 testes
  passando, 3 falhando — as 3 já falham na `main` (`b3cadbd7`), conferido no mesmo ambiente**: `e8-respostas-e-custo` ("preços por
  modelo e cotação", mês fixo 2026-11), `c5-e1-voz` (`trocar_telefone_cliente` sem rótulo de voz) e `correcoes-e3` ("achado 1",
  uma ação a mais na tabela de contaminação) — as duas últimas vêm da E13, fora da S-6a.
- Testes que importam/leem `api/index.ts` fora de `server/dolores` (`ycloud`, `ycloud-c72`, `imports-esm`, `fiscal/s7-qa`,
  `fiscal/leiaute-vendor`, `fiscal/notas-recebidas-qa`, `api-rotas-producao`): 7 arquivos, 141/141.
- Pendente em produção: conferir `filaDocumentos` na resposta do cron e a queda da contagem a cada hora.
