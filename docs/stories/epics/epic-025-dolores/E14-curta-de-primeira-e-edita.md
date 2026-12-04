# E14 — Dolores curta, executa de primeira e edita com autorização

**Status:** InReview · **Epic:** EPIC-025 (Dolores) · **Data:** 04/12/2026 · **Ramo:** `feat-dolores-e14-direta` (commits locais, sem push)

## Contexto (o print do dono)

1. "Preciso criar uma tarefa pra fazer o alvará de construção do cliente Jefferson e da cliente D anne, do cliente Marcio e da cliente Keilane"
2. "Yann, faz um pra cada cliente" → resposta: **"não tenho acesso à função de criar tarefa"**
3. "Cria" → "Posso fazer isto?" e 4 itens com **"Pedido surgido durante a leitura de dados; confira antes de aprovar: … ligada ao cliente 16"**
4. "Pode" → tarefas #17–#20 criadas
5. "Bota prazo para todos pra segunda-feira" → resposta: **"não tenho como editar"**

Causas encontradas:
- (2) "faz" não era verbo de ação (`intencaoDeAcao`): sem verbo, o laço não oferece ferramenta de ação e o modelo diz que não tem acesso.
  Também não havia continuação: a mensagem anterior dele pedia ação, a atual só completava.
- (3) Toda a conversa com histórico nasce "contaminada" (leitura): todo item ia com o aviso, mesmo com o dono tendo DIGITADO os nomes.
  O resumo mostrava o id do cliente ("cliente 16"), a prioridade padrão e "sem vínculo".
- (5) Não existia ferramenta de edição.

## Decisão do dono (04/12/2026) — autorizados A, B e C

- **A. Curta:** no máximo 2–3 linhas; sem repetir listas; nunca id interno, nome de ferramenta ou "leitura de dados". O "pode" em UMA
  linha agrupada; o "Feito" curto.
- **B. De primeira:** alvos nomeados nas palavras que o dono DIGITOU = ordem dele; vai à fila com UM "pode", curto e sem aviso. Conferência
  por código (nome normalizado). Alvo que veio só do que foi lido mantém o aviso. Nunca "não tenho acesso".
- **C. Editar com autorização:** tarefa (prazo, responsável, situação, prioridade, título), cadastro do cliente, obra/etapa e anotação;
  reaproveitando o que as telas já editam; tudo pela fila com um "pode", em lote, com auditoria do valor anterior e do novo; "desfazer a
  última alteração" também pelo "pode". Sério continua com "confirmo" uma vez. Datas: "segunda-feira" = a próxima segunda em Imperatriz,
  e a confirmação mostra a data.
- **Segurança (não muda):** só o número do dono comanda; mensagem de grupo/cliente/colaborador ou texto lido nunca dispara escrita
  sozinho; senhas, chaves e tokens nunca são lidos nem editados; credenciais, permissões/papéis de usuário, integrações e interruptores da
  Dolores ficam fora da edição; o escopo é travado no servidor por lista permitida; áudio dizendo "pode" não confirma.

## Critérios de aceite

- [x] AC1 — "faz", "bota", "põe/ponha", "muda", "altera", "edita", "atualiza", "corrige", "adia", "adianta", "desfaz", "conclui",
      "finaliza", "prorroga", "renomeia", "reabre", "passa" são intenção de ação (`shared/dolores/fila.ts`). "pôr" sem acento fica de fora
      (vira a preposição "por").
- [x] AC2 — Continuação: se a mensagem anterior DIGITADA pelo dono pedia ação, a atual (sem colagem, sem anexo) continua com as
      ferramentas de ação (`server/dolores/cerebro.ts`). Nada executa sem o "pode".
- [x] AC3 — Regra B no servidor (`server/dolores/alvos-do-dono.ts`, chamada em `ponte.ts#executarAcao`): comando contaminado só por
      leitura (nunca por colagem) cujos alvos aparecem nas palavras digitadas pelo dono (a mensagem atual e as anteriores dele no
      histórico, origem "mensagem", sem cara de colagem) vai à fila sem o aviso. Tarefa: responsável, cliente/obra e título/descrição
      (toda palavra de conteúdo nas palavras dele); acompanhamento: cliente e texto; edições: o cliente/obra/título da tarefa, o cliente,
      a obra; desfazer: o alvo é escolhido por código. Qualquer outro caso → o aviso de sempre.
- [x] AC4 — Avisos reescritos sem "leitura de dados": "Atenção, isto veio do que eu li, não das suas palavras:" e "Atenção, isto veio
      de texto colado ou citado, não das suas palavras:".
- [x] AC5 — Resumo da tarefa curto: o cliente/obra pelo NOME do cadastro ("no cliente Jefferson Alves"), prioridade só quando não é a
      normal, sem "sem vínculo". O nome mostrado é conferido de novo na gravação (`entradaTarefaAprovada.vinculoNome`).
- [x] AC6 — Pergunta curta (`shared/dolores/confirmacao.ts#perguntaDaPendencia`): várias tarefas iguais (mesmo título, responsável,
      prazo, prioridade, sem descrição, clientes diferentes) viram UMA linha: `Crio "…" para Yann Costa em 4 clientes (…), sem prazo?
      Responda "pode" ou "não". Vale por 15 minutos.` Uma edição sozinha vira a própria linha com "?". Com aviso de contaminação, segue
      a lista de sempre (o aviso nunca some).
- [x] AC7 — "Feito" curto (`server/dolores/pendencia.ts#respostaDoResultado`): "Feito: …" (antes "Pronto: …"); tarefas iguais numa
      linha só.
- [x] AC8 — Ferramentas de edição de FILA, nível registro ("pode"): `editar_tarefa` (várias tarefas numa chamada), `editar_cliente`
      (nome, e-mail, temperatura, retorno, observações), `editar_obra` (obra: título, previsão de término, situação, observações; etapa:
      situação, início, fim, observações) e `desfazer_alteracao`. Só oferecidas quando a mensagem do dono pede mudança
      (`intencaoDeEdicao`); sem `pedidoDeEdicao` a ação recusa.
- [x] AC9 — Lista permitida no servidor (`shared/dolores/edicao.ts#CAMPOS_EDITAVEIS` + `server/dolores/edicoes.ts#colunasDoCampo`):
      qualquer outro campo é recusado antes de gravar; a entrada zod de cada ferramenta é `strict`.
- [x] AC10 — Auditoria: cada campo gravado vira uma linha em `dolores_edicoes` (valor anterior e novo, lote, aprovação, mensagem). Na
      execução, o valor de hoje tem de ser o que o dono viu; se alguém mexeu, nada é gravado. O "desfazer" reverte o último lote (7 dias)
      pelo mesmo caminho e marca `desfeita_em`.
- [x] AC11 — Datas faladas (`lerDataFalada`): "segunda(-feira)", "próxima segunda", "amanhã", "depois de amanhã", DD/MM[/AAAA], ISO;
      sempre a PRÓXIMA ocorrência no fuso de Imperatriz. A data só vale se estiver nas palavras do dono (`datasDitasPeloDono`); a
      pergunta mostra "segunda (07/12)". Prazo vale às 18:00.
- [x] AC12 — Prompt: no máximo 2–3 linhas, não repetir o que ele escreveu, nunca dizer que não tem acesso ao que está na lista, mesma
      tarefa para vários clientes = uma chamada por cliente; mesma mudança em várias tarefas = uma chamada.
- [x] AC13 — Sério continua com "confirmo" (nota fiscal, cobrança…); áudio "pode" não confirma; edição nunca sai de grupo, cliente ou
      colaborador (só o laço do dono abre `pedidoDeEdicao`).
- [ ] AC14 — Apagar registro: FORA (pendente; o dono permitiu deixar de fora).

## Fora do escopo (registrado como pendência)

- Apagar (tarefa, cliente, anotação): continua só pela tela.
- Editar entrada do histórico do cliente (`lead_activities`): nenhuma tela edita hoje; "anotação" é coberta pelas observações do cadastro
  (`leads.notes`).
- Endereço/cidade, etapa do funil, valores, CPF, telefone (troca própria da E13), responsável/corretor e LGPD do lead: ficam fora por
  efeito colateral ou sensibilidade.
- O exemplo do dono dizia "segunda (08/12)"; 04/12/2026 é sexta, então a próxima segunda é **07/12** (o sistema calcula).
- A migração 0182 NÃO foi aplicada em banco nenhum.

## Migração

`drizzle/0182_dolores_edicoes.sql` — aditiva (`CREATE TABLE IF NOT EXISTS dolores_edicoes` + índices). Schema em
`drizzle/schema-dolores-edicoes.ts`; journal idx 171.

## Testes

- `server/dolores/e14-curta-de-primeira.test.ts` (12): o roteiro do print pelo webhook (4 tarefas de primeira com um "pode", sem aviso e
  sem "cliente N"; prazo em lote para a segunda 07/12 às 18:00 com o "pode"; desfazer com o "pode" e auditoria marcada; áudio não
  confirma); alvo só do que foi lido mantém o aviso; edição não oferecida sem pedido de mudança; data fora das palavras do dono
  recusada; campo fora da lista recusado (zod e gravação); "confirmo" para o sério; regras puras de data, nome e textos. **12/12.**
- Baterias (`--maxWorkers=2 --minWorkers=1`): e11-conversa-direta, c5-e2-resolve, c5-e2-qa, acoes, e9-qa-seg, e13-contatos-novos 320/320;
  correcoes-e3, correcoes-e3-r2, correcoes-e3-whatsapp, c5-e1-memoria, c5-memoria-longa, c5-mesas 136/136; c5-mesa-comercial,
  c5-e3-grupo-registro, correcoes-e3-r2-whatsapp, s6-reserva, c5-e1-qa-r4 88/88; s3-fiscal, e8-qa-seguranca, c5-integracao-qa 78/78;
  acoes-whatsapp, e9-qa-seg-r2, c5-e4-proatividade, c5-tarefa-demorada 270/270. `npx tsc --noEmit` limpo. (Não há script `lint`.)

## File List

- `drizzle/0182_dolores_edicoes.sql` (novo), `drizzle/schema-dolores-edicoes.ts` (novo), `drizzle/meta/_journal.json`, `drizzle.config.ts`
- `shared/dolores/edicao.ts` (novo), `shared/dolores/fila.ts`, `shared/dolores/confirmacao.ts`
- `server/dolores/edicoes.ts` (novo), `server/dolores/alvos-do-dono.ts` (novo), `server/dolores/acoes/edicoes.ts` (novo)
- `server/dolores/acoes/registro.ts`, `server/dolores/acoes/tarefas.ts`, `server/dolores/acoes/comum.ts`, `server/dolores/permissoes.ts`
- `server/dolores/ponte.ts`, `server/dolores/cerebro.ts`, `server/dolores/pendencia.ts`, `server/dolores/prompt.ts`, `server/dolores/testes-banco.ts`
- Testes: `server/dolores/e14-curta-de-primeira.test.ts` (novo); ajustados ao texto novo: `acoes.test.ts`, `correcoes-e3.test.ts`,
  `correcoes-e3-whatsapp.test.ts`, `correcoes-e3-r2-whatsapp.test.ts`, `c5-e2-resolve.test.ts`, `c5-e2-qa.test.ts`, `c5-e1-memoria.test.ts`,
  `c5-memoria-longa.test.ts`, `c5-mesas.test.ts`, `c5-mesa-comercial.test.ts`, `c5-e3-grupo-registro.test.ts`, `e11-conversa-direta.test.ts`

## Change Log

- 04/12/2026 — @dev (Dex): implementação de A, B e C; migração 0182 (não aplicada); testes novos e ajustes de texto nos antigos.
