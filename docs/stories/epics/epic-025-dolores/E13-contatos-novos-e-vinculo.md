# E13 — Contatos novos e vínculo do telefone por nome completo + CPF

**Status:** InReview · **Epic:** EPIC-025 (Dolores) · **Data:** 03/12/2026

## Contexto

Pela regra de 20/11 (E9), quem escreve para o número da empresa é roteado por código: cliente cadastrado (telefone de UM lead) →
a Dolores responde sobre o caso dele; número desconhecido → só a saudação fixa da campanha ativa; o resto → Central. Dois casos
reais ficaram sem resposta: uma cliente cujo lead no CRM não tinha telefone escreveu e ninguém respondeu; um número novo escreveu
"Bom dia" e ninguém respondeu.

## Pedido do dono (03/12/2026)

> "A reação que eu queria que ela tivesse é que ela identificasse o cliente por exemplo a Karine, confirmasse os dados da Karine
> como nome completo e após confirmar vinculava o telefone dela [e] o cliente continua com o atendimento. Em relação a contatos
> novos ela deveria atender também normalmente, não diretamente pra campanha, mas atender de forma bem humanizada e [se]
> identificar que é um cliente da campanha manda as informações da campanha; não segue o atendimento até direcionar para mim
> depois que ler todas as informações necessárias ou resolver algo que ela consiga resolver."

## Decisões do dono (não perguntar de novo)

1. Identidade de quem diz já ser cliente: **nome completo + CPF**, conferidos POR CÓDIGO com o CRM (`leads.name`, `leads.cpf`,
   só leads não excluídos). Só vincula se bater com exatamente UM lead. Depois de 3 tentativas erradas do mesmo número (janela
   de 24 h), para de tentar e avisa o dono.
2. ~~Se o lead já tem OUTRO telefone: troca pelo novo.~~ **Substituída em 03/12/2026 pelo dono, depois do portão de segurança:
   "Troca só com o seu pode".** Lead que já tem outro telefone: nada muda na hora; o contato recebe "Vou confirmar com a equipe e já
   retorno por aqui." (nenhum dado do caso) e o dono recebe a proposta (texto do sistema, o do contato nunca entra) pelo mecanismo de
   propostas que já existe; só o "pode" ESCRITO por ele troca (o anterior vai a `dolores_vinculos_telefone`, nota no lead, frase fixa
   de vínculo ao contato). Recusa → conversa com a equipe; sem resposta → vence (15 min) e nada muda. Lead SEM telefone continua
   automático (com aviso ao dono e a resposta no mesmo turno).
3. Contato novo: colher **nome completo, o que procura, cidade/bairro, faixa de renda e se tem FGTS**; criar o lead no CRM com o
   telefone do número (origem "WhatsApp (Dolores)"); depois passar ao dono com um resumo no WhatsApp dele.
4. Gasto: **junto com a fatia de clientes (10%)**, sem linha nova de porcentagem; teto próprio por número por dia (spam).

## Critérios de aceite

- [x] Interruptor próprio `novos_ligado` em `whatsapp_atendimento_config`, DESLIGADO por padrão (migração aditiva 0177), com
      tetos `novos_teto_numero_dia` (15) e `novos_teto_global_dia` (150). Desligado → comportamento de hoje (só a saudação).
- [x] Identidade por CÓDIGO, antes de qualquer IA: CPF lido do texto (DV válido, ou formato de CPF quando a mensagem fala em
      "CPF"); leads não excluídos com o mesmo CPF (só dígitos); o nome completo do lead precisa estar no que a pessoa escreveu
      (nesta mensagem ou nas últimas da conversa, sem acento/maiúsculas/espaços duplos). Exatamente UM → vincula.
- [x] Vínculo: telefone gravado no lead (troca o anterior), registro em `dolores_vinculos_telefone` com o anterior, nota no
      histórico do lead, auditoria (números mascarados), aviso ao dono ("Vinculei o número … ao cadastro de …; telefone anterior …;
      registro de vínculo #N"). Daí em diante o número é "cliente" e segue `tratarAtendimento`; se a mesma mensagem tinha uma
      pergunta ("…? "), ela já é respondida no mesmo turno.
- [x] Não bateu (CPF inexistente, nome errado, CPF inválido, 2 cadastros, lead excluído): frase neutra fixa, sem dizer qual dado
      errou e sem revelar nada do cadastro. 3ª tentativa errada em 24 h: frase final, conversa ASSUMIDA pela equipe, aviso ao dono;
      novas tentativas na janela não são conferidas (nem se a conversa for devolvida).
- [x] CPF fora de log, erro, auditoria, `dolores_atendimentos.pergunta`, estado do contato e Central (vira "[CPF informado]"); o
      modelo nunca recebe o CPF (a conferência é antes da IA e a mensagem com CPF não vai ao modelo).
- [x] Contato novo: a Dolores conversa (curta, natural, PT-BR) pelo laço fechado de sempre, com SÓ três ferramentas:
      `anotar_dados_do_contato` (campos do próprio contato, zod estrito), `enviar_campanha` (texto e mídias FIXOS da campanha ativa,
      pela saudação de sempre: uma vez por número por campanha) e `passar_para_equipe(motivo)`. Com os cinco dados, o CÓDIGO passa
      para a equipe: cria o lead (se houver nome completo e o número ainda não for de cadastro nenhum), manda o resumo ao dono e deixa
      a conversa ASSUMIDA (calada até a equipe devolver na Central).
- [x] Saída ao contato novo por filtro próprio (sem valores, sequência de dígitos, links, promessas, prazos, aprovação); texto
      recusado → frase fixa "A equipe já vai te responder por aqui."
- [x] Respeita: silêncio depois de resposta da equipe, conversa assumida, pausa geral, tetos (por número/dia e total/dia), teto de
      gasto da fatia de clientes (`reservarAtendimento`), modelo da função "dolores_cliente". IA bloqueada → saudação de sempre.
      Falha ao registrar o consumo → `novos_ligado` desliga sozinho (falha fechada).
- [x] Gasto gravado com `parada` "cliente_novo…" → `funcaoDaChamada` conta em "clientes", a mesma fatia que `reservarAtendimento`
      confere (revisão do Codex, P1).
- [x] Resumo ao dono que não saiu na passagem (`resumo_enviado` não verdadeiro, `situacao = 'passado'`) é reenviado pelo cron
      `/api/cron/dolores` (de hora em hora, 07h–14h), montado pelo código só com o que está gravado (sem CPF; número do lead criado ou
      mascarado), com vaga atômica de 10 min e teto de 4 tentativas no total — nunca em dobro (revisão do Codex, P2).
- [x] Troca de telefone só com o "pode" do dono (decisão de 03/12): função `trocar_telefone_cliente` (fila, nível "registro"), SÓ do
      sistema — nunca oferecida ao modelo (`soDoSistema`) e o `preparar` recusa sempre; na execução confere de novo o lead (ativo, mesmo
      telefone de quando perguntou) e que o número novo continua sem cadastro. Enquanto a proposta espera, a Dolores fica calada na
      conversa do contato. Recusa (`aoRecusar`) → conversa assumida.
- [x] Revisão do Codex (PR #357, 2ª): toda conferência "este número já é de algum cadastro?" usa o número no formato do WhatsApp
      (`numeroDoWhatsapp`, com o 55) — na execução da troca, no vínculo automático (reconfere antes de gravar) e na criação do lead.
- [x] Portão de segurança (2ª passada): a troca só executa com a decisão pelo WhatsApp do dono (admin pela fila da tela → recusa,
      nada muda; recusar pela tela vale); o telefone "de quando perguntou" é conferido de novo DENTRO da transação (FOR UPDATE); a troca
      nunca entra no "pode todos" (`FORA_DO_TODOS` em `server/dolores/pendencia.ts`); no máximo 1 proposta de troca por cadastro por dia.
- [x] Portão de segurança (03/12): (2) todo aviso ao dono desta função grava na memória dele só uma linha FIXA (`textoNaMemoria`);
      campos colhidos passam por trava (uma linha, curtos, sem ":" e sem palavras de ordem) e o motivo da passagem é de lista
      fechada; (3) lead só com nome completo + 2 dos outros 4 dados, teto de 30 leads e 60 resumos por dia (aviso ao dono uma vez);
      (4) sem a 0177, só "contatos novos" cai no padrão desligado (as colunas novas são lidas à parte); (5) o nome vale só na mensagem
      do CPF ou na imediatamente anterior, e só se for o nome do cadastro (palavra vizinha que não é de contexto = nome a mais → não
      confere); (6) teto global de contatos novos atingido → aviso ao dono uma vez por dia; extra: CPF com separadores quaisquer
      entre os grupos (espaço, barra, ponto, hífen) é detectado e mascarado; telefone continua fora.
- [x] Mensagem de grupo e do número do dono não entram neste atendimento; mensagem do contato nunca é comando; ferramenta fora do
      conjunto ou argumento extra → recusada e auditada.
- [x] Tela (Integrações › Dolores › "Atendimento pelo WhatsApp da empresa"): linha "Atender contatos novos" com Ligar/Desligar
      (confirmação ao ligar) e os dois tetos no formulário de números que já existe. Só admin.

## Limites (o que NÃO faz)

- Não lê nada do CRM para o contato novo (nenhuma consulta de outro cadastro); antes do vínculo, nenhuma informação de caso.
- Não fala de valores, prazos, aprovação; não agenda; não executa nada além de criar o lead do próprio contato e o vínculo conferido.
- Lead sem CPF no CRM não é vinculado por aqui (vai para a equipe).
- As respostas são a mensagens recebidas, como no atendimento a cliente: sem janela de horário. [AUTO-DECISION] "respeitar horário"
  → sem trava de horário nas respostas (o caso real foi justamente ninguém responder); o horário comercial continua só nas
  mensagens proativas (E10).
- [AUTO-DECISION] `conferir_identidade` não é ferramenta da IA: a conferência roda por código ANTES da IA, para o CPF nunca ir ao
  modelo (a IA só pede "nome completo e CPF").
- [AUTO-DECISION] Com o interruptor ligado, o CPF que um número desconhecido digita fica mascarado também na Central (inclusive na
  transcrição de áudio) — "nunca no histórico gravado".

## Como desfazer um vínculo

O aviso ao dono traz o número do registro (`#N`). No banco (Neon, SQL editor), trocando N:

```sql
UPDATE leads SET phone = coalesce(v.telefone_anterior, ''), updated_at = now()
  FROM dolores_vinculos_telefone v WHERE v.id = N AND leads.id = v.lead_id AND v.desfeito_em IS NULL;
UPDATE dolores_vinculos_telefone SET desfeito_em = now() WHERE id = N;
```

Depois, na Central, "Assumir (humano)" na conversa daquele número, se for o caso.

## Migração

`drizzle/0177_dolores_contatos_novos.sql` — só aditiva e idempotente (3 colunas em `whatsapp_atendimento_config`; tabelas
`dolores_contatos_novos` — com `resumo_tentativas`/`resumo_tentado_em` — e `dolores_vinculos_telefone`). **Aplicar antes (ou junto) da publicação**: sem as colunas novas, a
leitura da configuração cai no padrão desligado (todo o atendimento pelo número da empresa fica desligado até migrar).

## File List

- `drizzle/0177_dolores_contatos_novos.sql` (novo)
- `drizzle/schema-whatsapp-atendimento.ts` (colunas novas + duas tabelas)
- `shared/dolores/contatos-novos.ts` (novo — regras puras: CPF, nome, frases, filtro de saída, resumo)
- `server/dolores/contatos-novos.ts` (novo — `tratarContatoNovo`, identidade, vínculo, ferramentas, passagem para a equipe)
- `server/dolores/whatsapp.ts` (roteamento do desconhecido com o interruptor; CPF mascarado na Central; pendente "novo"; reenvio dos avisos de contato novo no fim do aviso)
- `server/dolores/roteamento.ts` (padrão da configuração; tipo de envio "resposta_contato")
- `server/dolores/acoes/contatos.ts` (novo — função `trocar_telefone_cliente`, só do sistema)
- `server/dolores/acoes/registro.ts`, `server/dolores/acoes/comum.ts`, `server/dolores/aprovacoes.ts` (`aoRecusar`), `server/dolores/pendencia.ts` (`FORA_DO_TODOS`), `server/dolores/ponte.ts` (`soDoSistema` fora das ferramentas), `server/dolores/permissoes.ts`, `shared/dolores/confirmacao.ts` (nível "registro")
- `server/dolores/rondas.ts` (cron reenvia os resumos de contato novo pendentes)
- `server/dolores/atendimento-router.ts` (interruptor e tetos na `salvarConfig`)
- `client/src/components/admin/AtendimentoEmpresaCard.tsx` (linha "Atender contatos novos" e os dois tetos)
- `server/dolores/testes-banco.ts` (aplica a 0177 nos testes)
- `server/dolores/modo-conversa.ts` (Assumir/Devolver da Central aceita contato novo sob `novos_ligado`)
- `server/dolores/e13-contatos-novos.test.ts` (novo — 52 testes)

## Change Log

- 03/12/2026 — implementação (@dev), testes automáticos verdes; aguarda portão de QA/segurança (@qa).
- 03/12/2026 — revisão do Codex (PR #357): P1 gasto de contato novo na fatia de clientes (`parada` "cliente_novo"); P2 reenvio do resumo ao dono pelo cron `/api/cron/dolores` (teto 4, vaga de 10 min). 3 testes novos.
- 03/12/2026 — portão de segurança (FAIL → correções): achado 1 com a decisão nova do dono ("Troca só com o seu pode"); achados 2 a 6 e CPF com separadores. 9 testes novos.
- 03/12/2026 — revisão do Codex (número no formato do WhatsApp na reconferência) e 2ª passada do portão (só pelo WhatsApp, FOR UPDATE, fora do "pode todos", 1 proposta/cadastro/dia). 4 testes novos.
- 04/12/2026 — revisão do Codex (PR #357, 2 achados P2). (1) Avisos automáticos ao dono desta função (resumo, tetos, vínculo, identificação esgotada, reenvio) passam pela trava única `podeEnviarAvisoAgora` (pendencia.ts): com proposta do dono aberta e confirmável o aviso ESPERA sem gastar vaga nem tentativa e sai depois (fim do próximo aviso do WhatsApp ou cron, `reenviarResumosPendentes`, que agora cobre também identificação esgotada e vínculo com `aviso_enviado` nulo; tetos tentam de novo na próxima vez que barram). Só a pergunta da própria proposta de troca passa. (2) Renda com validador próprio (`rendaColhidaSegura`): aceita "R$ 3.000,00", "3 mil", "salários mínimos", faixas; mantém as travas (palavras de ordem, ":", quebra de linha, tamanho 60, 9+ dígitos, valor acima de 999.999). Também coberto por teste o ramo "o número passou a ser de um cadastro durante a identificação" (LOW da conferência final). 4 testes novos.
- 04/12/2026 — revisão do Codex (PR #357, 3ª rodada, 2 achados P2). (1) `enviarAvisoDoEstado` reivindica a tentativa (espera de 10 min e teto de tentativas) ANTES de gastar a vaga do teto diário de resumos; com o teto do dia cheio, a tentativa é devolvida. Antes, cada aviso do WhatsApp gastava uma vaga para o mesmo resumo que ainda estava na espera, e um resumo com falha podia esgotar os 60 do dia. Identificação esgotada e vínculo não usam teto diário (a vaga atômica já era a primeira coisa gasta): sem o problema, coberto por teste. (2) Central: `conferir` (`server/dolores/modo-conversa.ts`) aceita contato novo (número de nenhum cadastro) com `novos_ligado`, e a equipe pode devolver à Dolores a conversa passada sem dados para lead, sem criar cadastro no CRM. Continua só para admin e colaborador com o módulo WhatsApp; com o interruptor de contatos novos desligado, recusa e nada é ligado; a conversa do dono continua fora. 5 testes novos.
- 04/12/2026 — portão de segurança sobre `b11bf56a`: PASS. Um achado médio, corrigido em `878530c8`: o resumo que com certeza não saiu devolve também a vaga do teto diário de resumos.
- 04/12/2026 — revisão do Codex (PR #357, P2) + **decisão (b) do dono: "um resumo novo a cada nova passagem do contato à equipe"**. Quando a Central devolve a conversa à Dolores e o contato é passado à equipe de novo, a passagem zera o estado de entrega do resumo (`resumo_enviado`, `resumo_tentativas`, `resumo_tentado_em`). O resumo sai de novo, com os dados atuais e o lead criado. A devolução real é provada pelo modo "dolores" gravado pelo "Devolver" depois da passagem anterior (`houveDevolucaoDesdeAPassagem`). Passagem repetida sem devolução não zera nada, e uma passagem gera no máximo um resumo. As travas continuam: teto diário, proposta aberta, espera de 10 min e teto de 4 tentativas. 3 testes novos.
- 04/12/2026 — revisão do Codex (PR #357, 2 achados P2, mensagens no MESMO aviso `messages.upsert`). (1) `historicoDaConversa` (`server/dolores/contatos-novos.ts`): `tratarTerceiro` grava todas as mensagens do lote na Central antes dos tratamentos; o histórico agora só conta as mensagens de ENTRADA gravadas antes da linha atual da Central (`centralId` vindo da fila, ou achado pelo id externo; sem a linha, nenhuma entrada conta — falha fechada). As respostas já enviadas continuam. Antes, com nome, CPF e pergunta no mesmo lote, a "mensagem anterior" do CPF era a pergunta e a identificação falhava (tentativa gasta). (2) `tratarPendente` (`server/dolores/whatsapp.ts`): item "novo" (e áudio de desconhecido) identifica o remetente DE NOVO por código (`identificarRemetente` + `decidirRota`) antes de tratar: número que acabou de ser vinculado a UM cliente vai a `tratarAtendimento` (com `clienteLigado`, tetos e silêncio da equipe); continua desconhecido → contato novo; vários cadastros, usuário, cadastro sem lead ou falha ao ler → só a equipe, nada automático. 6 testes novos pelo webhook (4 falham no código anterior).
