# HANDOFF — 16/11/2026 — EPIC-024 (10 correções) e EPIC-025 (Dolores)

Regra de execução: `CLAUDE.md`, seção "EPIC-024 … e EPIC-025 (Dolores)". O dono foi dormir em 16/11 mandando não
parar: tudo autorizado (migração aditiva, merge e publicação a cada etapa). Grupo Santa Fé em espera.
Método: AIOX — @architect auditou, @dev implementa cada story em worktree próprio, @qa faz o portão; o que o QA
reprova volta ao @dev (ciclo de até 5 rodadas). Nada é publicado sem portão de QA resolvido.

## Como publicar uma etapa (o ramo de trabalho tem coisa inacabada — não publicar ele inteiro)
1. `git worktree add -B claude/<etapa> .claude/worktrees/publicacao origin/main`
2. trazer só os commits/arquivos da etapa (cherry-pick do ramo do agente, ou `git checkout <ramo> -- <arquivos>`)
3. `npx tsc --noEmit`, suítes da área, `npx vite build` **e o comando do build da Vercel:**
   `npx vitest run server/auth-session.test.ts server/imports-esm.test.ts` (importação relativa em `shared/` sem `.js`
   derruba a publicação — aconteceu no PR #235, corrigido no #236). Depois de abrir o PR, ESPERAR o status "Vercel"
   da prévia ficar verde antes de mesclar.
4. aplicar ANTES no Neon as migrações aditivas da etapa (projeto `plain-cake-26372935`)
5. push do ramo, PR rascunho → pronto → merge (squash, `expectedHeadSha` com 40 caracteres) → conferir a Vercel
6. realinhar `claude/motor-maquetes-3d-hwqvkz` com `git reset --soft origin/main` + commit do que sobrou

## Estado em 16/11, ~08:30 UTC

### Publicado
- PR #232 — validação com dados reais (CRM no iPad, vaga 18,75 m², área verde e rua da divisa no 3D, Overpass).
- PR #233 — **APP com o contorno real no Estudo de Massa (S-I)** + achados do QA do #232. Migração `0117` aplicada.
  ImperaCity (estudo 6): contorno da APP gravado direto no banco (calculado só com o rio do OpenStreetMap,
  122.055 m²; ao abrir o mapa do Terreno o sistema regrava com ANA + OSM). Os cenários salvos de antes aparecem com o
  aviso "gerados sem o contorno — gere de novo".

### Banco de produção (feito com autorização expressa do dono)
- Backup completo: ramificação Neon `backup-2026-11-16-antes-das-10-correcoes` (`br-odd-wind-aniucvpr`), conferida.
- Nove ramificações antigas de teste apagadas (o limite de 10 impedia o backup).
- BPO: todos os lançamentos arquivados apagados em definitivo — 1.528 do Conta Azul, 879 do legado e 132 do Asaas.
  Cópias em `bpo_lancamentos_backup_conta_azul_20261116` e `bpo_lancamentos_backup_legado_asaas_20261116` (NÃO
  apagar). `bpo_lancamentos` está com 0 linhas; o histórico (2.539) foi preservado.
- Migrações aplicadas: `0117` (coluna `app_geometry_json`). **Ainda não aplicadas:** `0118` (PCI), `0119` (logos),
  `0120` (enum do e-mail da proposta), `0122` (expurgo do BPO) — aplicar cada uma antes de publicar a etapa dela.

### Em andamento (ramos locais dos agentes, em `.claude/worktrees/agent-*`)
| Story | Ramo local | Situação |
|---|---|---|
| S-H leitor de PDF (EPIC-023) | `validacao-16-11` (= `claude/motor-maquetes-3d-hwqvkz`) | QA reprovou 2 vezes; 3ª rodada do @dev em curso. Achados da 2ª rodada: corte virando pavimento, regra de hachura apagando parede, teto de 150 mil candidatos cortando prancha grande sem aviso, mescla/ordem de pavimentos |
| S-10 Anthropic + S-01 Conta Azul | `epic024-s10-s01` | QA: S-10 CONCERNS, S-01 FAIL (limpeza definitiva não era só do admin); @dev corrigindo |
| S-09 PCI | `epic024-s09` | implementado (81 testes); no portão de QA |
| S-07, S-08, S-02, S-06 Incorporação | `epic024-incorporacao` | @dev em curso |
| S-04 muro do condomínio | `epic024-s04` | @dev em curso |
| S-03 PDF-imagem pela IA, S-05 importar planta | — | começam quando o leitor (S-H) passar no QA e a S-10 estiver publicada |
| EPIC-025 Dolores | — | depois do EPIC-024 |

### Decisões e fatos que o próximo agente precisa saber
- O PDF que o dono não conseguia ler (maquete 8) passou pelo iLovePDF: é uma única imagem JPEG, sem linhas. Decisão
  do dono: quando o leitor próprio não garantir a qualidade, ler pela IA. A chave é digitada por ele no painel da S-10
  (`configuracaoAnthropicPainel()` é a porta de entrada; nenhuma outra função usa essa chave).
- `adminProcedure` neste código só confere o MÓDULO, não o papel de admin; teste feito com `createCaller` de
  sub-router perde o prefixo do caminho e dá falso positivo. Testar permissão sempre pelo `appRouter`.
- Publicar código que lê coluna/tabela nova só depois da migração: `getIncorporationStudyById` faz `select()` de
  todas as colunas.

## Atualização — 16/11, ~11:30 UTC
- **Publicado:** PR #234 — painel Anthropic (S-10, só cadastro) e Conta Azul (S-01). Migração `0122` aplicada.
  Vercel READY; nenhum erro de execução em produção nas últimas 12 h.
- **O ambiente reiniciou várias vezes entre 08:00 e 11:20 UTC** e matou agentes no meio. Nada se perdeu: os ramos
  locais foram copiados para o GitHub como `claude/wip-epic024-incorporacao`, `claude/wip-epic024-s04`,
  `claude/wip-epic024-s09`, `claude/wip-epic024-s10-s01`. Agente morto não pode ser retomado: lançar outro com
  o resumo do que faltava. Os QAs agora gravam `RELATORIO.md` em `scratchpad/qa-*` enquanto trabalham.
- **Leitor de PDF (S-H):** 3ª rodada de QA = FAIL com dois bloqueios pequenos (H1: "PISO" no título fazia o
  pavimento sumir; H2: edícula na mesma prancha empilhada como 2º andar sem aviso). 4ª rodada do @dev em curso
  neste worktree (commit parcial `e7f9826`).
- **S-09 PCI:** os 9 achados do QA corrigidos (commits `815bf24`, `a46a637`, `48b0546`, `1173158` em `epic024-s09`,
  94 testes); 2ª revisão de QA em curso. Falta aplicar `0118` antes de publicar.
- **S-07/S-08/S-02/S-06 (Incorporação):** implementados em `epic024-incorporacao` (`cb18563`, `7a70417`, `38db454`,
  `946a19c`); QA em curso. Migrações `0119` e `0120` por aplicar. Atenção ao mesclar: `uploadKml` mudou na `main`
  (limpa o contorno da APP).
- **S-04 muro:** implementado em `epic024-s04` (`37e471d`, `80e17f3`, `28bd890`, `821a253`; 135 testes); QA em curso.
- **EPIC-025 Dolores, etapa 1:** @dev em curso (ramo `epic025-dolores-etapa1`, migração reservada `0123`).
- **Falta lançar:** S-03 (PDF-imagem pela IA, via `configuracaoAnthropicPainel()`) e S-05 (importar planta na
  revisão) — depois que o leitor passar no QA, porque mexem nos mesmos arquivos.

## Atualização — 16/11, ~11:50 UTC
- **Publicado:** PR #235 (Incorporação: S-07 filtros, S-08 KML/KMZ, S-02 logotipo, S-06 proposta) + PR #236
  (correção das importações que derrubaram a publicação do #235). Migrações `0119` e `0120` aplicadas.
- **QA do PCI (2ª) e do muro:** CONCERNS nos dois; @dev corrigindo em `epic024-s09` e `epic024-s04`
  (relatórios em `scratchpad/qa-s09b/RELATORIO.md` e `scratchpad/qa-s04/RELATORIO.md`).
- **Leitor (S-H):** 4ª rodada do @dev concluída (`b647d3a`, `7cdad02`; 142 testes); 4ª revisão de QA em curso
  (`scratchpad/qa-leitor4/RELATORIO.md`).

## Atualização — 16/11, ~13:45 UTC
- **Publicado desde a última nota:** PR #237 (S-09 PCI, migração `0118`), PR #238 (leitor de PDF da Maquete, S-H),
  PR #239 (S-04 muro do condomínio), PR #240 (**Dolores etapa 1 — leitura**, migração `0123` aplicada antes).
  Produção do #239 READY; a do #240 (`3142f6b`) estava em construção ao escrever — conferir.
- **EPIC-024, situação por correção:** 01, 02, 04, 06, 07, 08, 09, 10 publicadas. **03 (PDF-imagem pela IA) e 05
  (importar planta na revisão)** implementadas em `epic024-s03-s05` (cópia no GitHub: `claude/wip-epic024-s03-s05`,
  commits `0a02cc4`, `ff70a37`, `630bd5b`, `d92e99c`, `f40a306`, `fa3596f`, `0cb5e4e`, `a00c6ea`; 2.130 testes
  segundo o @dev). Portão de QA em curso (`scratchpad/qa-s03-s05/RELATORIO.md`). **Migração `0121` ainda NÃO
  aplicada** — aplicar antes de publicar.
- **EPIC-025 Dolores:** etapa 1 no ar, mas a ponte fica desligada (503) até o dono cadastrar `DOLORES_PONTE_TOKEN`
  na Vercel (`docs/dolores/como-ligar.md`). Etapa 2 (WhatsApp) com o @dev no ramo `epic025-dolores-etapa2`
  (cópia: `claude/wip-epic025-dolores-etapa2`; migração reservada `0124`; progresso em
  `scratchpad/dolores-e2/PROGRESSO.md`). A IA da Dolores nasce desligada: chave do painel + interruptor próprio.
- **Depende só do dono:** chave da Anthropic no painel de Integrações (libera a 03 e a Dolores); provedor de
  imagem para "Gerar com IA" do logotipo; token da ponte na Vercel; número/QR code da Dolores e inclusão nos
  grupos; categorias de mensagem a cliente; abrir o mapa do Terreno dos estudos com APP.

## Testes
- (a) Automáticos — PR #233: 54 arquivos, 642 testes; `tsc` limpo; `vite build` ok.
- (b) Manuais — aba Estudo de Massa real em navegador de teste (computador e iPad) com o ImperaCity e o contorno
  real: gera em ~8 s, faixa verde "APP com o contorno real (121.472,02 m²)", nota de acesso atravessando a APP.
- (c) Pendentes em produção — abrir o mapa do Terreno dos estudos com APP para o sistema guardar o contorno
  completo (ANA + OSM); reimportar o backup do Conta Azul depois de publicada a S-01.

## Próximo passo exato
Ver a seção 'Próximo passo exato (atual)' no fim do arquivo.

## Atualização — 16/11, S-03 e S-05 (ramo `epic024-s03-s05`, base `claude/motor-maquetes-3d-hwqvkz`)
- **S-03 (leitura híbrida):** modo `hibrido` (padrão só com chave), IA só nas pranchas que são imagem ou que o leitor
  próprio lê de forma insuficiente (`motivoParaIA`); chave do painel primeiro (`resolverCredencialIA` em
  `server/maquete-3d/base.ts`, único arquivo autorizado pelo teste de isolamento), depois `ANTHROPIC_API_KEY`; sem
  chave o passo fica "aguardando" e retoma dele; confirmação do custo uma vez por maquete (admin); teto por maquete
  (padrão 8); motor/modelo/tokens por passo. Só a página vai para a IA (JPEG extraído do PDF sem biblioteca nova,
  `server/maquete-3d/pdf-pagina.ts`). Story `S-03-pdf-imagem.md`.
- **S-05 (importar planta):** candidata separada do modelo, comparação lado a lado, aplicar na construção padrão ou
  num pavimento (trava de versão; publicada sai do ar), histórico `maquete_3d_revisoes` com restauração. Story
  `S-05-importar-planta-revisao.md`. **Migração `0121` por aplicar no Neon antes de publicar** (sem ela, salvar a
  planta falha ao gravar a revisão).
- Testes (a) automáticos: `server/maquete-3d*` + integrações Anthropic verdes; `tsc` e `vite build` ok; guarda de
  build ok. (b) manuais: nenhum. (c) produção: chave real no painel; PDF real da maquete 8; 0121 no Neon.
- Próximo passo: QA do ramo; aplicar 0121; publicar; com a chave cadastrada, rodar a maquete 8 em "Continuar leitura".

## Atualização — 16/11, correções do portão de QA de S-03/S-05 (ramo `epic024-s03-s05`, cópia em `claude/wip-epic024-s03-s05`)
- **Concluído:** os 10 achados do QA (relatório do Quinn) corrigidos, cada um com teste de regressão em
  `server/maquete-3d-qa-s03-s05.test.ts` (20 testes). Tabela achado → correção → teste nas stories S-03 e S-05.
  Principais: confirmação da IA por execução, com número de pranchas, expirando ao usá-las; teto por maquete no total
  (coluna nova `ia_pranchas_lidas`), passar dele só com "Autorizar além do teto" do admin; reserva da chamada paga
  antes de chamar a IA (UPDATE condicional) e toda gravação de passo condicional; motor "IA em tudo" com a mesma
  confirmação; PDF achado pela identidade (fonte + id), nunca pela posição; imagem só vai à IA se cobrir ≥ 60 % da
  página; IA sem planta mantém o leitor próprio; resposta da IA validada com zod e geometria absurda filtrada (com
  pendência); planta anterior guardada ANTES de qualquer substituição (falhou → nada muda); "ler de novo" bloqueado
  com importação aberta.
- **Migração 0121 mudou (ainda NÃO aplicada em banco nenhum):** ganhou
  `ALTER TABLE "maquetes_3d" ADD COLUMN IF NOT EXISTS "ia_pranchas_lidas" integer NOT NULL DEFAULT 0;` (aditiva e
  idempotente). Tem de ser aplicada no Neon ANTES de publicar o código (sem ela, listar/detalhe/link público quebram).
- **Testes:** (a) automáticos — `npx tsc --noEmit` OK; 8 suítes da Maquete + auth-session + imports-esm: 10 arquivos,
  200 testes verdes; `npx vite build` OK. (b) manuais: não feitos (sem navegador). (c) produção: chave real, PDF real
  da maquete 8, aplicar a 0121.
- **Próximo passo exato:** @qa refaz o portão de S-03/S-05 neste ramo; depois aplicar a 0121 no Neon e publicar.

## Atualização — 16/11, correções da 2ª rodada de QA de S-03/S-05 (ramo `epic024-s03-s05`, cópia em `claude/wip-epic024-s03-s05`)
- **Concluído:** N1–N7 do relatório da 2ª rodada (CONCERNS), um commit por achado: N2 `c9ffaa1`, N3 `860bc75`,
  N1 `6b159b6`, N4 `c5cfff5`, N5 `87c4183`, N6 `a9293b2`, N7 `e38d837`. Tabela achado → correção → teste na S-03
  (e o que vale para a importação na S-05). Principais arquivos: `server/maquete-3d/execucao-ia.ts`, `base.ts`,
  `resposta-ia.ts`, `leitura.ts`, `importacao.ts`, `router.ts`; tela `AdminMaquete3D.tsx`, `ImportarPlanta.tsx`,
  `rotulos-leitura.ts` (novo).
- **Testes (a) automáticos:** `npx tsc --noEmit` OK; `npx vitest run server/maquete-3d*.test.ts server/integracoes-anthropic.test.ts
  server/auth-session.test.ts server/imports-esm.test.ts` = 11 arquivos, 228 testes, todos passando (31 em
  `maquete-3d-qa-s03-s05.test.ts`, 11 deles da rodada 2); `npx vite build` OK. **(b) manuais:** não feitos (sem
  navegador nesta sessão). **(c) produção:** a 0121 continua tendo de ser aplicada no Neon ANTES de publicar (não mudou);
  leitura real com a chave do dono.
- **Pendências:** nada da 2ª rodada em aberto. Nenhuma migração nova (a `0121` não foi alterada).
- **Próximo passo exato:** @qa faz a 3ª revisão de S-03/S-05 neste ramo; aprovado, aplicar a 0121 no Neon e publicar.

## Atualização — 16/11, ~17:30 UTC
- **Publicado:** PR #242 — **S-03 (PDF-imagem lido pela IA) e S-05 (importar planta na revisão)**, unidas ao muro
  (S-04). Migração `0121` aplicada antes (12 maquetes conferidas intactas). Produção `11ebb96` READY.
  QA: 1ª rodada FAIL (10 achados), 2ª CONCERNS (7), 3ª **PASS** (3 ajustes pequenos aplicados). Relatórios em
  `scratchpad/qa-s03-s05*/RELATORIO.md`.
- **EPIC-024: as 10 correções estão publicadas.** Falta só o que depende do dono (chave da Anthropic para testar a
  leitura real do PDF da maquete 8; provedor de imagem para o logotipo por IA).
- **Dolores etapa 2 (WhatsApp):** QA deu FAIL (bloqueio: a conferência do número do dono ignorava o código do país —
  +995/+998 com o mesmo final passavam como o dono). @dev corrigindo os 9 achados em `epic025-dolores-etapa2`
  (cópia `claude/wip-epic025-dolores-etapa2`; relatório `scratchpad/qa-dolores-e2/RELATORIO.md`; progresso em
  `scratchpad/qa-dolores-e2/CORRECOES.md`). Migração `0124` ainda NÃO aplicada.
- **Para o dono confirmar:** na etapa 2 o "cérebro" roda no servidor com a chave do painel (a API não executa
  ferramenta própria sozinha), e não no agente do Console como dizia o prompt mestre. A IA nasce desligada.
- **Limite de uso:** às ~14:30 UTC o limite de 5 horas derrubou dois agentes sem commit; relançados às 16:45.
  Agentes agora fazem commit e push a cada achado.

## Próximo passo exato (atual)
1. Dolores etapa 2: receber o @dev → 2ª rodada de QA → aplicar `0124` → publicar pela receita. 2. Etapas 3 a 6 da
Dolores, uma por PR, cada uma com portão de QA. 3. Relatório final ao dono (classificação de cada correção e o que
depende só dele).

## Atualização — 16/11, ~23:10 UTC
- **Publicado:** PR #243 — **Dolores etapa 2 (WhatsApp)**. Migração `0124` aplicada antes. Produção `3a9575b` READY.
  QA: oito rodadas (relatórios em `scratchpad/qa-dolores-e2*/RELATORIO.md` e `…-r2` a `…-r8`); a última deu
  CONCERNS sem bloqueio e os achados foram corrigidos antes da mescla (conferidos à mão os casos de link).
- **Decisões do dono na noite de 16/11 (estão no `CLAUDE.md`):** segurança é prioridade; **dados pessoais liberados
  para a Dolores no WhatsApp ("opção B")** atrás de `DOLORES_MASCARAR_DADOS_PESSOAIS` (ponte HTTP mascarada por
  padrão, interruptor próprio `DOLORES_PONTE_DADOS_PESSOAIS`); **modelo da IA por função** (S-11). A chave da
  Anthropic foi cadastrada por ele (modelo preferencial `claude-haiku-5-5`).
- **Estado em produção:** IA da Dolores DESLIGADA, WhatsApp desconectado, limites em 0, ponte fechada (sem token).
- **S-11 (modelo por função):** QA PASS (2ª rodada, `scratchpad/qa-s11-r2`); @dev fazendo 4 ajustes menores no
  worktree `s11` (ramo `epic024-s11-modelo-por-funcao`, cópia `claude/wip-epic024-s11`). Base antiga = ramo de
  publicação da E2 em `756d941`; **falta unir com a `main` atual** e publicar. Sem migração.
- **Dolores etapa 3 (Ações):** QA PASS (3ª rodada, `scratchpad/qa-dolores-e3-r3`); @dev unindo a E2 final
  (worktree `dolores-e3`, ramo `epic025-dolores-etapa3`, cópia `claude/wip-epic025-dolores-etapa3`). Falta: trazer
  as últimas correções da E2 (`ff1477d..150b8f0` do ramo `epic025-dolores-etapa2`), aplicar a `0125` e publicar.
- **Ambiente:** pouca memória — rodar vitest com `--maxWorkers=2 --minWorkers=1`.

## Próximo passo exato (23:10 UTC)
1. S-11: receber o @dev, unir com a `main`, publicar. 2. E3: receber o @dev, unir com a `main` (que já tem a E2),
aplicar `0125`, publicar. 3. Dolores etapas 4, 5 e 6 (grupos de clientes, notas de obra, operação contínua), uma por
PR, cada uma com portão de QA. 4. Relatório final ao dono.

## Depende só do dono (não trava o trabalho)
- Testar a leitura do PDF da maquete 8 pela IA (Maquete 3D → "Ler de novo do zero" → confirmar); de preferência
  com um modelo mais capaz que o Haiku para a função de leitura de plantas.
- Para ligar a Dolores: conectar o número dela pelo QR code, cadastrar o número dele e os limites mensais em
  Integrações › Dolores, e ligar o interruptor — **só depois** de a etapa 3 estar publicada.
- Conferir que `PUBLIC_SITE_URL` existe na Vercel (sem ela, links do próprio sistema saem das respostas da Dolores).
- Confirmar a diferença em relação ao prompt mestre: o laço da Dolores roda no servidor, não no agente do Console.
- Conferir com o jurídico se o termo de consentimento dos clientes cobre o envio de dados à Anthropic (opção B).
- Provedor de imagem para "Gerar com IA" do logotipo (correção 02).

## Atualização — 17/11, ~00:15 UTC
- **Publicado:** PR #244 — **S-11 modelo da IA por função** (produção `6862f03`; sem migração; QA PASS na 2ª rodada).
  PR #245 — **Dolores etapa 3 (Ações com fila de aprovação)** (produção `8e7c21d` READY; migração `0125` aplicada
  antes: `dolores_aprovacoes`, `dolores_autoria`, `dolores_fila_config`, fila vazia, validade 48 h). QA: 1ª FAIL,
  2ª CONCERNS, 3ª PASS; conferência final sobre a `main` CONCERNS sem bloqueio, achados 1–3 corrigidos no próprio PR
  (`server/dolores/correcoes-e3-final.test.ts`). Relatórios em `scratchpad/qa-dolores-e3*/RELATORIO.md`.
- **Estado em produção:** etapas 1, 2 e 3 da Dolores no ar e DESLIGADAS (IA desligada, WhatsApp desconectado,
  limites 0, ponte sem token). O dono pode ligar quando quiser pelo passo a passo de `docs/dolores/como-ligar.md`.
- **Em curso — Dolores etapa 4 (Grupos de clientes):** @dev no worktree `dolores-e4`, ramo
  `epic025-dolores-etapa4` (cópia `claude/wip-epic025-dolores-etapa4`), base `25ccea2` + falta unir `f8232ca`/`main`.
  Migração reservada `0126` (NÃO aplicada). O ambiente reiniciou às ~23:50 UTC e matou o primeiro agente com trabalho
  sem commit (não se perdeu: os arquivos ficaram no worktree); o agente novo faz commit e push a cada parte.
- **Faltam:** etapa 4 (QA, `0126`, publicar), etapa 5 (notas de obra) e etapa 6 (operação contínua).

## Próximo passo exato (17/11, 00:15 UTC)
1. Receber o @dev da etapa 4 → portão de QA (segurança) → corrigir → aplicar `0126` → publicar pela receita
   (ramo novo a partir da `main`, aplicar o diff da etapa, tsc, vitest com `--maxWorkers=2 --minWorkers=1`, vite build,
   guarda da Vercel, prévia READY, mesclar, conferir produção). 2. Etapa 5 e etapa 6, do mesmo jeito. 3. Relatório final.

## Decisões pendentes do dono (não travam)
1. Com a opção B, o texto que ele manda a Dolores gravar (tarefa/acompanhamento) fica com CPF/telefone em claro na
   fila e no registro — confirmar ou pedir para mascarar. 2. Confirmar que o laço da Dolores roda no servidor (e não no
   agente do Console). 3. Ponte HTTP mascarada por padrão — confirmar ou liberar (`DOLORES_PONTE_DADOS_PESSOAIS`).

## Atualização — 17/11, ~02:10 UTC
- **Publicado:** PR #246 — **S-12 termo de consentimento no primeiro acesso** (produção `2b7f064` READY; migração
  `0127` aplicada antes: tabela `consentimentos`, 0 aceites, 11 usuários intactos). QA: 1ª CONCERNS, 2ª PASS
  (`scratchpad/qa-s12*/RELATORIO.md`). Texto provisório até o jurídico (pendências só na janela do admin).
  Desligado por decisão pendente do dono: `CONSENTIMENTO_PEDIR_NO_LOGIN` (pedir a quem já tem senha).
- **O dono confirmou em 17/11** as três decisões pendentes da Dolores (ver `CLAUDE.md`) e mandou "continuar sem parar
  até concluir tudo".
- **Dolores etapa 4 (Grupos de clientes):** 1ª rodada de QA FAIL (gatilho da `0126` quebrava exclusões do CRM; PDF
  comprimido furava o teto de páginas); 8 achados corrigidos (`3901fef`…`e3e99af`, HEAD `a386300`, cópia
  `claude/wip-epic025-dolores-etapa4`); 2ª rodada em curso (`scratchpad/qa-dolores-e4-r2/RELATORIO.md`).
  `0126` NÃO aplicada.
- **Dolores etapa 5 (Notas de obra):** @dev em curso no worktree `dolores-e5`, ramo `epic025-dolores-etapa5` (cópia
  `claude/wip-epic025-dolores-etapa5`), migração reservada `0128`. Base = etapa 4 + `main`.
- **Falta:** publicar a etapa 4; QA e publicação da etapa 5; etapa 6 (operação contínua: eventos, rondas, relatório
  diário, tela com pausa e gasto); relatório final.

## Próximo passo exato (17/11, 02:10 UTC)
1. E4: receber o QA r2 → corrigir o que for importante → `0126` → publicar pela receita. 2. E5: receber o @dev → QA →
`0128` → publicar. 3. E6: lançar o @dev em cima da E5, QA, migração `0129`, publicar. 4. Relatório final ao dono com
a classificação de cada item e o que depende só dele.

## Atualização — 17/11, ~10:10 UTC

### Concluído e publicado
- **Dolores etapa 4 (grupos de clientes)** — PR #248, squash `44715cb` na `main`, produção READY. Arquivos principais:
  `shared/dolores/grupos.ts`, `server/dolores/{grupos,classificacao,documentos-cliente,grupos-router}.ts`,
  `server/dolores/acoes/grupos.ts`, `server/dolores/leitura/grupos.ts`, `DoloresGruposCard.tsx`.
- **Banco de produção (Neon):** aplicadas a `0126_dolores_grupos.sql` (tabelas `dolores_grupos`, `dolores_grupo_mensagens`,
  `dolores_grupos_contagem`, `dolores_grupos_config`, `dolores_grupos_consumo_mes`) e a `0130_dolores_fila_guarda.sql`
  (a guarda da fila aceita a exclusão do usuário que decidiu). Aplicadas até aqui: 0117–0127 e 0130. **Faltam 0128 e 0129.**
- Regra do dono gravada no `CLAUDE.md`: nos grupos a Dolores só responde quando é marcada.

### Em andamento (ramos locais, cópia no GitHub)
- **E4b — resposta no grupo quando marcada:** worktree `dolores-e4b`, cópia `claude/wip-epic025-dolores-etapa4b`, migração `0129`.
  @dev unindo a etapa 4 final; depois QA de segurança.
- **E5 — notas de obra:** worktree `dolores-e5`, cópia `claude/wip-epic025-dolores-etapa5` (HEAD `db6f862`), migração `0128`.
  Em QA de segurança.
- **E6 — operação contínua:** não começou.

### Testes
- (a) automáticos: etapa 4 no ramo de publicação — `tsc` limpo, 48 arquivos / 671 testes, `vite build` ok; prévia da Vercel READY.
- (b) manuais: nenhum (a Dolores está desligada em produção).
- (c) pendentes de validação em produção pelo dono: conectar o número, cadastrar um grupo real, conferir o formato da marcação.

## Próximo passo exato (17/11, 10:10 UTC)
1. Receber o QA da E5; devolver ao @dev o que bloquear; aplicar a `0128`; publicar pela receita do topo.
2. Receber a E4b unida; QA de segurança; aplicar a `0129`; publicar.
3. E6 em cima da `main` com E4b e E5; QA; migração; publicar.
4. Relatório final ao dono.

## Atualização — 17/11, ~11:40 UTC

### Concluído e publicado
- **Dolores etapa 5 (notas de obra)** — PR #250, squash `3b197bc`, produção READY. Migração `0128` aplicada no Neon.
  QA de segurança: CONCERNS sem bloqueio; os 5 achados corrigidos antes de publicar (duplicidade sem limite de 100,
  gatilho mais estrito, vínculo perdido religável só com nova aprovação, reconferência do fornecedor, grupo desativado).
- **Dolores etapa 4b (resposta no grupo só quando marcada)** — PR #251, squash `6e4b517`, produção READY. Migração `0129`
  aplicada. QA de segurança: CONCERNS sem bloqueio; os 5 achados corrigidos (sem etapa comercial nem aprovado/reprovado,
  texto ditado barrado, frase fixa verdadeira, rajada não cala o grupo, vaga liberada em erro).
- **Banco de produção:** aplicadas 0117–0130. Próxima: `0131` (etapa 6).
- `.claude/settings.json`: idioma em português (pedido do dono).

### Em andamento
- **E6 — operação contínua:** worktree `dolores-e6`, ramo `epic025-dolores-etapa6` (criado da main `3b197bc`), cópia em
  `claude/wip-epic025-dolores-etapa6`, migração `0131`. @dev construindo; depois QA de segurança.

### Testes
- (a) automáticos: E5 no ramo de publicação — 38 arquivos / 642 testes; E4b — 31 arquivos / 559 testes; `tsc` e `vite build` ok; prévias READY.
- (b) manuais: nenhum (tudo desligado em produção).
- (c) pendentes do dono em produção: conectar o número da Dolores, cadastrar grupo real, marcar a Dolores num grupo de teste
  (formato real da menção/@lid), enviar uma nota real num grupo de obra.

## Próximo passo exato (17/11, 11:40 UTC)
1. Receber a E6 do @dev; unir a `origin/main` (tem a 4b); QA de segurança; corrigir; aplicar a `0131`; publicar pela receita do topo
   (`git diff origin/main...<HEAD>` com três pontos).
2. Marcar a etapa 6 no EPIC; ROADMAP (paridade com o Santa Fé só anotada); relatório final ao dono.

## Atualização — 17/11, ~14:20 UTC — EPIC-025 COMPLETO NA MAIN

### Concluído e publicado
- **Dolores etapa 6 (operação contínua)** — PR #252, squash `f33393f`. Migração `0131` aplicada no Neon
  (`dolores_operacao_config`, `dolores_rondas`, `dolores_relatorios`, `dolores_relatorio_reenvios`, `dolores_eventos`).
  Arquivos principais: `shared/dolores/operacao.ts`, `server/dolores/{operacao,rondas,operacao-router}.ts`,
  `server/dolores/leitura/relatorio.ts`, `DoloresOperacaoCard.tsx`, rota `/api/cron/dolores` (cron `0 10 * * *`).
  QA de segurança: CONCERNS sem bloqueio; os 5 achados baixos corrigidos com teste de regressão.
- A pausa geral agora cala também a resposta nos grupos (`podeFalarNoGrupo`).
- Testes das notas de obra deixaram de depender da data do calendário.
- **Todas as etapas do EPIC-025 (1, 2, 3, 4, 4b, 5, 6) estão na `main`. Banco de produção: 0117–0131 aplicadas.**
- **Tudo da Dolores está DESLIGADO em produção** até o dono ligar.

### Testes
- (a) automáticos: ramo de publicação da E6 — `tsc` limpo, 35 arquivos / 624 testes, `vite build` ok; prévia READY.
- (b) manuais: nenhum.
- (c) pendentes de validação em produção, só o dono consegue fazer:
  1. Integrações › Anthropic: escolher o modelo de cada função (conversa, plantas da maquete, documentos dos grupos,
     notas de obra, resposta nos grupos).
  2. Maquete 3D: reler o PDF da maquete 8 com um modelo mais forte.
  3. Dolores: conectar o número (QR code), cadastrar o número do dono e os limites, ligar a IA; mandar "relatório".
  4. Grupos: incluir o número da Dolores num grupo real, cadastrar o grupo, marcar a Dolores (formato real da menção/@lid),
     enviar um documento e, em grupo de obra, uma nota.
  5. Vercel: conferir que existem `PUBLIC_SITE_URL` e `CRON_SECRET` (sem o segredo o cron da Dolores recusa sempre).
  6. Operação: informar o preço por milhão de tokens na tela para o gasto aparecer em R$; ligar rondas e relatório.

### Pendências (não travam)
- Decisões do dono em aberto: pedir o aceite do termo a quem já tem senha (`CONSENTIMENTO_PEDIR_NO_LOGIN`, desligado);
  criar lançamento/pagamento a partir da nota (hoje a nota só aponta); revisão do termo pelo jurídico (5 marcadores) e
  consentimento dos clientes do CRM sem login; provedor de imagem para a IA de logos.
- Ganchos prontos, não ligados: evento de pagamento do banco no momento da sincronização (`server/bancos.ts`);
  organizador do Drive ainda não conhece a pasta "Notas fiscais".
- Paridade com o Grupo Santa Fé: em espera por ordem do dono; lista no ROADMAP.

## Próximo passo exato
Nada pendente de código. Acompanhar a validação do dono em produção (lista (c) acima) e corrigir o que ele apontar.

## Atualização — 20/11, ~01:50 UTC

### Concluído e publicado
- **Etapa 8 — respostas longas e custo real** — PR #258 (`c5c05ff`), migração `0134` aplicada. Resposta cortada nunca é
  descartada (até 3 mensagens, quadros do sistema na primeira); `plano_de_atrasos` divide atrasos por dia por código;
  custo por modelo e por tipo de token (caso real: 3 perguntas no Haiku 5.5 = US$ 0,0088).
- **Etapa 7 — grupos automáticos, por tipo** — PR #259 (`b58e4b3`), migração `0133` aplicada. Só vale grupo em que o
  número do dono adicionou a Dolores (prova positiva pelo evento de add); sem prova → aguardando o dono; recusado/
  aguardando só é aceito por comando dele no WhatsApp. Duas rodadas de QA de segurança (FAIL → CONCERNS, reforços feitos).
- Banco de produção: 0117–0134 aplicadas.

### Em andamento
- **Etapa 9 — conexão única, roteamento, saudação de campanha, Dolores atende cliente cadastrado, aviso de ligação,
  transcrição de áudio (Cloudflare), dois canais preparados** — autorizada pelo dono ("Autorizo os itens 1 a 7").
  Worktree `dolores-e9`, ramo `epic025-dolores-etapa9b`, cópia `claude/wip-epic025-dolores-etapa9b`, migração `0135`.
  Regra no CLAUDE.md desse ramo. (O ramo antigo `claude/wip-epic025-dolores-etapa9` ficou obsoleto.)
- Coexistência (WhatsApp Web + API oficial no mesmo número): fase separada, depois de confirmar Brasil/grupos/requisitos.

### Pendente do dono
- Em Integrações › Dolores: clicar "Reativar recebimento" (eventos de grupo); aceitar os grupos atuais pelo comando.
- Corrigir os limites mensais (estão 24.000.000/120.000.000; para R$ 500: 15.000.000 de entrada e 1.000.000 de saída).
- Preencher preços por modelo (Haiku 5.5: 0,10/0,50; Opus 5.5: 4/20 US$/milhão) e cotação do dólar na tela da operação.
- Depois da etapa 9: criar conta na Cloudflare e cadastrar a chave.

### Testes
- (a) automáticos: E8 37 arquivos/666 testes; E7 40 arquivos/722 testes; tsc e vite build ok; prévias READY.
- (b) manuais: nenhum.
- (c) produção, pelo dono: comando "relatório" e o pedido de divisão de atrasos; adicionar a Dolores num grupo novo.

## Próximo passo exato (20/11, 01:50 UTC)
Receber a etapa 9 do @dev → QA de segurança → corrigir → aplicar 0135 → publicar.

## Atualização — 20/11, ~10:50 UTC

### Concluído e publicado
- **Etapa 9 — WhatsApp com conexão única, atendimento e campanhas** — PR #261 (`7ae8fd2`), migração `0135` aplicada
  (com `lock_timeout`; tabelas pequenas). Autorizada pelo dono ("Autorizo os itens 1 a 7"); regra no CLAUDE.md
  ("WhatsApp — uma conexão só, atendimento e campanhas"). Conexão da empresa em Integrações (instância já conectada,
  sem novo QR); roteamento por código (dono → Dolores; lead → Central e Dolores se ligado; vários cadastros/usuário →
  Central; desconhecido → Central + saudação; grupo → Dolores); saudação de campanha; Dolores atende cliente cadastrado
  (desligado); ligação recusada com aviso e áudio transcrito pela Cloudflare (transcrição desligada; avisos ligados com
  teto); disparo em massa pelo número principal bloqueado (10/min, 200/dia). Duas rodadas de QA (FAIL → CONCERNS).
- Banco de produção: 0117–0135 aplicadas.

### Pendente do dono (produção)
1. Integrações › WhatsApp da empresa: "Reativar recebimento" (assina ligação e eventos de grupo).
2. "Remover a conexão antiga da Central" (instância antiga da linha do admin; só limpa com confirmação da Evolution).
3. Cloudflare: criar token com o modelo "Workers AI" e copiar o Account ID; cadastrar no cartão de transcrição.
   (O dono pediu que eu cadastrasse; não é possível: a conexão da Cloudflare desta sessão não cria tokens, e chaves são
   digitadas por ele.)
4. Ligar quando quiser: "Dolores responde clientes", "transcrição"; criar a primeira campanha em Templates.
5. Limites mensais da Dolores (15.000.000 / 1.000.000) e preços por modelo + cotação, se ainda não corrigidos.

### Pendências técnicas (não travam)
- Limpeza periódica de `whatsapp_roteamento_vistos` e dos contadores por minuto.
- Conferir em produção o formato real da resposta do Whisper da Cloudflare (host bloqueado no ambiente de testes).
- Dados antigos da instância antiga em `user_notifications` / Central de Vendas / mídias: contar pelo número do dono
  (só leitura) antes de qualquer limpeza — limpeza exige confirmação do dono.
- Coexistência (WhatsApp Web + API oficial): fase separada.

### Testes
- (a) automáticos: E9 no ramo de publicação — 50 arquivos / 843 testes; tsc e vite build ok; prévia READY.
- (b) manuais: nenhum.
- (c) produção, pelo dono: ligar para o número (deve recusar e mandar aviso); mandar mensagem de um número
  desconhecido com campanha ativa; cliente cadastrado perguntando do andamento com o interruptor ligado.

## Próximo passo exato (20/11, 10:50 UTC)
Nada pendente de código no EPIC-025. Acompanhar a validação do dono em produção e corrigir o que ele apontar.

## Atualização — 20/11, ~19:15 UTC — EPIC-026 (correções de 20/11)

Epic novo: `docs/stories/epics/epic-026-correcoes-20-11/EPIC.md`. Ordem: C2 → C4/C5 → C3 → C1A → C1B.

### Concluído e publicado (produção READY conferida na Vercel)
- **C4 + C5 — PR #263** (squash `89efee7`): hora do relatório diário de 07:00 a 14:00 (10 crons diários no
  `vercel.json`, uma rotina só, um reenvio por dia se o envio falhar), preços sugeridos por modelo e limite mensal
  mostrado em reais. Sem migração. Arquivos: `shared/dolores/{operacao,precos-padrao}.ts`, `server/dolores/rondas.ts`,
  `DoloresCard.tsx`, `DoloresOperacaoCard.tsx`.
- **C2 — PR #264** (squash `356afeb`): leitura tolerante do aviso da Evolution (nome do evento, `{messages}`, sufixo de
  aparelho, `@lid`), contagem de tudo o que chega e quadro "Recebimento nas últimas 24 h" no cartão "WhatsApp da
  empresa". Migração **0136** (`whatsapp_recebimento_contagem`, `whatsapp_lid_numeros`) aplicada no Neon antes do
  deploy. Arquivos: `server/whatsapp-recebimento.ts`, `server/dolores/{whatsapp,roteamento}.ts`,
  `server/whatsapp-evolution-webhook.ts`, `server/whatsapp-conexao-empresa.ts`, `ConversasWhatsApp.tsx`.

### Em andamento
- **C3** (saudação da campanha com imagem e áudio): @dev no worktree `epic026-c3` (wip em `claude/wip-epic026-c3`,
  migração prevista `0137_saudacao_midia.sql`, ainda NÃO aplicada). Depois: portão de QA de segurança → aplicar 0137 →
  publicar.

### Pendente do dono
1. Repetir o teste: mandar mensagem de outro número e enviar o print do quadro "Recebimento nas últimas 24 h"
   (Integrações › WhatsApp da empresa). "Central/não identificado: 1" = resolvido; "Ignoradas" = o motivo diz o ajuste;
   "Chegaram: 0" = a Evolution não entregou (olhar a Evolution na Railway).
2. YCloud (C1B): conta criada no plano gratuito. Ele é administrador dos portfólios "Grupo Eficaz" (o da campanha —
   usar este) e "Vinicius VFX". Falta o print de Contas › Contas do WhatsApp do Grupo Eficaz. **Só vincular a
   coexistência depois do teste do item 1** (passo a passo já enviado).

### Testes
- (a) Automáticos: #263 — tsc limpo, 47 arquivos / 832 testes, build ok. #264 (já com a #263 junto) — tsc limpo,
  51 arquivos / 890 testes (`server/dolores`, `server/whatsapp`, guarda da Anthropic), build ok.
- (b) Manuais: nenhum nesta etapa.
- (c) Pendentes em produção: teste do outro número (C2); conferir amanhã que o relatório sai uma vez na hora escolhida.

## Próximo passo exato (20/11, 19:15 UTC)
Receber o agente da C3 → QA de segurança → aplicar 0137 no Neon → publicar pela receita de sempre. Depois C1A (campos
da API oficial no cartão, com aviso sobre grupos) e C1B (integração YCloud: chave digitada pelo dono em Integrações;
disparo de campanha pela YCloud; recebimento continua pela Evolution). Ler o resultado do teste do dono antes de
liberar a vinculação.

## Atualização — 20/11, ~20:55 UTC — EPIC-026: C6 e C3 publicadas; YCloud pausada

### Concluído e publicado
- **C6 — PR #266** (squash `80050d9`, produção READY): botão "Assumir (humano)" / "Devolver para a Dolores" na conversa
  da Central (número da empresa). Tabela `whatsapp_atendimento_modo` (migração **0138**, aplicada antes do deploy).
  Arquivos: `shared/dolores/modo-conversa.ts`, `server/dolores/modo-conversa.ts`, `server/dolores/roteamento.ts`,
  `server/whatsapp-router.ts`, `ConversasWhatsApp.tsx`. QA de segurança: CONCERNS sem importante; M1, M2, B1–B3 corrigidos.
- **C3 — PR #267** (squash `adb41c7`): saudação da campanha com imagem e áudio. Migração **0137** aplicada antes do
  deploy (`whatsapp_campanha_midias` + 4 colunas em `whatsapp_saudacoes`). Arquivos: `shared/whatsapp/saudacao-midia.ts`,
  `server/dolores/saudacao-midia.ts`, `server/dolores/roteamento.ts`, `server/_core/evolution.ts`,
  `CampanhasEAvisos.tsx`. QA de segurança em 3 rodadas (CONCERNS, CONCERNS, PASS); tudo fechado com teste.
- C2 confirmada em produção pelo dono (quadro "Recebimento": Central 1, Ignoradas 0; conversa apareceu).

### YCloud (C1B) — pausada, depende do dono
- Dono é admin dos portfólios "Grupo Eficaz" (verificação comercial REVOGADA; razão social "EFFICAZ…") e "Vinicius VFX".
  O número pessoal dele (final 8139-2210) já tem conta na Meta; o da empresa (final 9100-2210) não tinha.
- Tentou a coexistência 3× pelo iPad (método "Entrar com o app WhatsApp Business", por QR): a janela da Meta chega ao
  "Finish", mas a página da YCloud fica carregando e a conta não aparece na lista. No celular fica "YCloud — termine a
  configuração". Tradução automática do Chrome quebrava o formulário (erro ao escolher o país); sem tradução chega ao fim,
  mas o retorno para a YCloud se perde no iPad. **Refazer em computador.** Antes: desconectar a YCloud no celular
  (Configurações › Conta › Plataforma comercial) e esperar 15 min (erro #2655094).
- **Cada tentativa DERRUBA a conexão da Evolution** (aparelhos conectados): religar pelo QR em Integrações › WhatsApp da
  empresa e tocar em "Reativar recebimento". Em 20/11 ficou fora 16:54–17:06 e de novo desde 17:13 (BRT) — conferir.
- Pesquisa da API: `docs.ycloud.com` liberado no ambiente. Fatos: `X-API-Key`, base `https://api.ycloud.com/v2`,
  `POST /whatsapp/messages` (fila, template aprovado), `GET /whatsapp/phoneNumbers`, `GET /whatsapp/templates`,
  webhooks com `YCloud-Signature` (segredo `whsec_…`, corpo bruto, deduplicar por `id`), coexistência a 5 msg/s, grupos
  não passam pela API. Não assinar `whatsapp.inbound_message.received` (duplicaria com a Evolution).

### Pendências
- C1A/C1B: integração no Prospecta (chave digitada pelo dono em Integrações; disparo de campanha por template pela
  YCloud; conferência do número; webhook de status com assinatura). Só faz sentido depois da vinculação concluída.
- Teste em produção da C3: áudio chega como mensagem de voz? tempo de imagem grande.
- Baixos registrados: teto de upload em partes por usuário (`server/document-upload-chunks.ts`, pré-existente);
  `whatsapp_messages.external_id` sem índice único.

### Testes
- (a) Automáticos: #266 — tsc limpo, 53 arquivos / 919 testes, build ok. #267 (com a C6 junto) — tsc limpo,
  55 arquivos / 979 testes, build ok.
- (b) Manuais: dono testou a C2 em produção (ok).
- (c) Pendentes em produção: botão Assumir/Devolver na conversa real; saudação com mídia; relatório na hora escolhida.

## Próximo passo exato (20/11, 20:55 UTC)
1. Dono: desconectar a YCloud no celular e religar o Prospecta pelo QR (está desconectado). 2. Conferir produção READY
do `adb41c7`. 3. Quando houver computador: refazer a vinculação YCloud, religar o Prospecta e só então construir C1A/C1B.

---

## Atualização de 21/11/2026 ~14:00 UTC — EPIC-027 (correções de 20/11 à noite)

**Autorização do dono (21/11):** "Tudo autorizado pode fazer a migração e na sequência fazer a produção de todos e todas as
correções definidas até aqui que não pare até concluir tudo" — registrada no `CLAUDE.md` (#274), junto com as respostas dele.

### Concluído e em produção
| Frente | PR | Migração no Neon |
|---|---|---|
| C1 leitura da maquete em segundo plano (lotes) | #269 | — |
| C7 YCloud (API oficial, coexistência) | #270 | `0141` aplicada |
| C3/C4/C6 Dolores responde quando marcada, categorias, só o admin classifica | #272 (`6b16f00`) | `0139` e `0144` aplicadas (0144 logo após a publicação) |
| C2 grupos do WhatsApp na Central (módulo WhatsApp; corretor não vê) | #275 (`e43a047`) | `0142` aplicada antes do merge |
| Regras e respostas do dono | #271, #273, #274 | — |

### Em andamento (código pronto, fechando achados do portão de QA)
- **C5-E1 voz e memória** (worktree `epic027-c5`, espelho `claude/wip-epic027-c5`): QA r4 = CONCERNS só de custo (cache não acerta
  com a janela cheia; cota conta cache lido como cheio). @dev corrigindo (janela em blocos, peso do cache, piso da reserva).
  Migração `0143_dolores_conversa.sql` NÃO aplicada.
- **C7.1 colaborador opera campanha** (worktree `epic027-y2`, espelho `claude/wip-epic027-y2`): QA = CONCERNS baixos (prévia
  mostra tier/tetos/número mascarado ao colaborador; colaborador continua campanha pausada pelo admin). @dev corrigindo e ligando
  `ehEcoDeCampanhaOficial` no roteamento. Sem migração prevista.
- **C8 logotipo por IA** (worktree `epic027-logo`, espelho `claude/wip-epic027-logo`): QA = CONCERNS (aninhamento profundo estoura
  a pilha da limpeza de SVG; escapes de CSS; bomba de `<use>`). @dev corrigindo. Sem migração.

### Pendente (ainda não começado)
- C5 etapas seguintes: E2 resolver ("pode"/"confirmo"), E3 registrar a partir do grupo (só o dono), E5 gasto por função
  (55/20/10/10/5), E4 proatividade (07–20h seg–sáb, 6/dia), memória de longo prazo com tela. Próximo número de migração livre: 0145.
- Paridade Santa Fé (ROADMAP): C2 e C7/C7.1 da Central; C8 logotipo.

### Testes
- (a) Automáticos: #272 — 62 arquivos / 1.126 testes; #275 — 65 arquivos / 1.168 testes + r3 do QA (54); `tsc` e `vite build` limpos;
  portões de QA: C3/C4/C6 PASS (5 rodadas), C2 PASS (3 rodadas).
- (b) Manuais: nenhum nesta data.
- (c) Pendentes de validação em produção pelo dono: marcar a Dolores num grupo aceito; aba Grupos da Central (ver, escrever,
  Assumir/Devolver) com admin e com colaborador que tem WhatsApp; leitura real de planta da maquete pela IA; chave da YCloud e
  primeiro envio; saudação em áudio; relatório diário.

### Próximo passo exato
Receber os três @dev, reenviar ao @qa só o commit novo de cada um, e publicar na ordem C5-E1 (aplicar 0143 antes do merge) →
C7.1 → C8, cada uma com `tsc`, vitest (`--maxWorkers=2 --minWorkers=1`), `vite build`, prévia READY e produção READY. Depois,
abrir as stories das etapas E2–E5 e memória de longo prazo a partir de `C5-PLANO-dolores-jarvis.md`.

---

## PLANO B — "Agente Claude" (alternativa guardada a pedido do dono em 21/11/2026)

Palavras do dono: "eu quero que você salve no Handoff o agente Claude para um plano alternativo caso eu não goste do resultado
da Dolores, para que ele já fique salvo e a gente saiba o que fazer se eu te falar sobre ele".

**Quando usar:** só se o dono testar a Dolores atual (depois das etapas do plano de 21/11) e disser que não gostou, citando o
"agente Claude" / "plano B". Até lá NÃO construir nada disto. Antes de começar, apresentar a estrutura e esperar o "autorizo".

**O que é:** hoje a Dolores roda dentro do servidor do Prospecta (laço próprio em `server/dolores/cerebro.ts`, chave do painel,
travas no código — decisão do dono de 17/11). O plano B troca o LUGAR onde ela pensa: um agente hospedado pela Anthropic
(Claude Agent SDK / Managed Agents), que conversa com liberdade e usa o Prospecta por ferramentas.

**O que se ganha:** conversa e raciocínio mais soltos, tarefas abertas (ler arquivos, pesquisar, encadear muitos passos),
memória em arquivos do próprio agente. **O que se perde ou precisa ser refeito:** as travas hoje garantidas no servidor
(só o número do dono comanda; escopo por tipo de grupo; cliente só vê o próprio caso; teto de gasto; fila de aprovação;
auditoria) teriam de ser expostas como FERRAMENTAS do Prospecta — o agente nunca fala direto com o banco; gasto menos
previsível; os dados passam por mais um lugar (entra no termo de consentimento / jurídico).

**Como fazer, sem jogar fora o que existe (ordem):**
1. Adaptador de runtime: isolar em `server/dolores/` a interface "recebe mensagem do dono → devolve resposta + pedidos de
   ferramenta", para o laço atual e o agente hospedado serem trocáveis por um interruptor (desligado por padrão).
2. Ferramentas: reaproveitar o registro atual (`server/dolores/funcoes.ts`, `acoes/registro.ts`, `leitura/*`) atrás da ponte
   HTTP (`/api/dolores/ponte`, hoje só leitura, token próprio, dados pessoais mascarados por padrão). Escrita só pelas ações
   já listadas, com "pode"/"confirmo" reconhecidos por código no servidor — nunca decididos pelo agente.
3. WhatsApp: continua pela conexão única (Evolution); o servidor entrega ao agente só as mensagens do número do dono. Grupos e
   clientes continuam no laço atual, com o escopo travado no servidor (o plano B vale só para a conversa do dono).
4. Custo: mesma contabilidade (`dolores_consumo`), teto de R$ 1.621/mês, bloqueio em 100% e alerta em 80%.
5. Portão de QA de segurança completo antes de ligar; teste lado a lado (mesmas perguntas nos dois) para o dono comparar.
6. Depende do dono: créditos e criação do agente no Claude Console (chave digitada por ele no painel; nunca em chat).

**Alternativa ainda mais leve, a testar antes do plano B:** trocar só o MODELO da função "conversa da Dolores" em
Integrações › Anthropic (ex.: de Haiku para um modelo maior) — muda muito a naturalidade sem mexer em arquitetura.

**Não confundir com:** OpenClaw (assistente pessoal genérico; avaliar só se o dono pedir, e só pela ponte de leitura).

## Atualização de 21/11/2026 ~17:30 UTC

### Em produção hoje (além do registrado acima)
| Frente | PR | Migração |
|---|---|---|
| C8 logotipo por IA (chave do painel, SVG) | #277 | — |
| C7.1 colaborador opera campanha YCloud | #278 | — |
| C5-E1 Dolores: voz natural e memória (100 msgs / 6 h; cota pelo peso do cache) | #279 | `0143` aplicada |

YCloud em produção (conferido no banco): chave salva, número confere (VFX Capital, CONNECTED), avisos ativos, disparos LIGADOS,
teto 200/dia; falta só modelo aprovado pela Meta.

### Em andamento
- **C7.2 modelos da YCloud pelo sistema** — PR #280 (branch `claude/epic027-c72`), testes 213/213 e build ok; aguardando o
  portão de QA. Sem migração. Depois de publicar: conferir se `novidades_prospecta` foi criado sozinho (cron 07–14h BRT).
- **C5-E2 "pode / confirmo"** — worktree `epic027-c5e2` (@dev); migração `0145` se houver; depois QA e publicar.
- **EPIC-028 maquete fiel à planta + editor** — branch `feat/maquete-3d-editor` (no GitHub). Etapa 0 (plano) e Etapa 1 (JSON
  `data/plantas/lote4-qd18.json` + validações, 31 testes) prontas; Etapa 2 (gerador web + screenshots) com o @dev. Custo zero
  (Higgsfield 10 créditos, intocados). O dono mandou seguir as etapas sem parar; PUBLICAÇÃO da maquete em produção ainda
  depende da resposta dele (o prompt dela diz PR sem merge e migração só em branch do Neon). PDF da planta fica fora do repo.
  Pendências do dono: telhado 20% × 25% e platibanda 1,15 × 1,60; altura do balcão (1,10 estimada); folha fixa da P2.

### Plano novo da Dolores (apresentado em 21/11; AGUARDANDO o "aprovo" do dono — não pôr na fila antes)
1 pode/confirmo (em construção) · 2 anotar a partir do grupo · 3 gasto por função + alerta 80% · 4 memória de longo prazo
com tela · 5 ler o CARAXES (Obsidian no Drive) como base de conhecimento, só leitura (falta ele dizer a pasta) · 6 proatividade
· 7 análise de regularização com roteiro REURB · 8 tarefa demorada sem travar · 9 "criadora de mesas" (ele quer) · 10 mesa
comercial/maquete · 11 três achados baixos da YCloud + `ycloud-qa-c71-r2.test.ts`. Fora: Kapso/n8n, agente hospedado (plano B
acima), escritório 3D, MCP de escrita, vídeo por IA.

### Regra do dono reforçada em 21/11
Ele não quer mais tarefa manual: o que o sistema puder fazer com o que já tem (chaves guardadas no servidor), o sistema faz.
Botão novo só se nenhum existente servir.

### Próximo passo exato
Receber o QA da C7.2 → publicar #280; receber a E2 da Dolores → QA → `0145` → publicar; receber a Etapa 2 da maquete → conferir
os screenshots → Etapa 3 (editor + tabelas em branch do Neon). Perguntas abertas ao dono: aprovar o plano da Dolores; pasta do
CARAXES; se a maquete pode ser publicada a cada etapa.

---

## Atualização de 22/11/2026 ~03:40 UTC — EPIC-027 e EPIC-028

### Em produção (desde a atualização anterior)
| Frente | PR | Migração no Neon |
|---|---|---|
| C7.2 modelos da YCloud enviados pelo sistema (formulário de templates + modelo padrão automático) | #280 | — |
| C5-E2 Dolores "pode" / "confirmo" | #285 | `0145` aplicada |
| C7.3 ajustes da campanha pelo colaborador (filtro, eco exato, pausa do admin) | #287, #290 | — |
| C2 grupos na Central — 3 defeitos da revisão automática | #289 | — |
| EPIC-028 maquete nova: etapas 1–2 (#283), editor (#288), página por lote + decisões do dono (#292), painel de lotes (#293) | #283 #288 #292 #293 | `0146` e `0147` aplicadas |
Detalhe da maquete: `HANDOFF-21-11-MAQUETE-EDITOR.md`.

### Em andamento
- **Pacote Dolores integrado** (worktree `epic027-c5int`, HEAD `527336e`, espelho a criar): E3 registrar a partir do grupo
  (sem migração) + E5 gasto por função e alerta 80% (`0148`) + memória de longo prazo (`0149`) + 6 correções da revisão
  automática das etapas 1 e 2 (segredo em rótulo de grupo indo ao modelo; último pedido vale; validade real da proposta;
  `ligadoPorPadrao` na leitura; memória guarda só o texto entregue; elegibilidade antes do LIMIT). Suíte ~1.317 testes verdes
  em duas partes. Em portão de QA de segurança. `0148` e `0149` NÃO aplicadas.
- **Proatividade (E4)** — worktree `epic027-c5pro` (`0150`); **criadora de mesas** — `epic027-c5mesas` (`0151`); **mesa
  comercial/maquete** — `epic027-c5com` (sem migração). As três nascem do `epic027-c5int`.

### Pendente (não começado)
- Análise de regularização com roteiro de REURB (usar o conteúdo da skill A.68 do dono); tarefa demorada sem travar a conversa.
- YCloud: histórico de tentativas do modelo padrão por conta ao voltar para uma conta anterior (baixo).
- Conferir depois das 07h BRT se `novidades_prospecta` foi criado (`dashboard_settings` com chave `ycloud.%`).
- CARAXES: fora até planejar com o dono. Segundo prompt do dono: ainda não enviado.

### Testes
- (a) Automáticos: cada PR com `tsc`, vitest dos módulos afetados e `vite build`; portões de QA: C5-E2 (2 rodadas, PASS),
  C7.2 (CONCERNS corrigido), C7.3 (segurança OK), maquete E3 (CONCERNS corrigido) e E4 (PASS).
- (b) Manuais: nenhum.
- (c) Pendentes de validação em produção pelo dono: Dolores marcada em grupo; aba Grupos da Central; "pode"/"confirmo" pelo
  WhatsApp; memória da conversa; logotipo por IA; envio de template à Meta pelo formulário; maquete (editar, publicar, gerar
  link do lote e abrir no celular); leitura real de planta pela IA (EPIC-027 C1).

### Próximo passo exato
Receber o QA do pacote integrado → corrigir achados → aplicar `0148` e `0149` → branch a partir da `main` com
`git -C ../epic027-c5int diff origin/main...HEAD` → PR → esperar o Codex concluir → merge → conferir a Vercel. Depois integrar
proatividade, criadora de mesas e mesa comercial sobre a `main`, com QA, e publicar.

## Atualização de 22/11/2026 ~16:30 UTC — EPIC-027 (Dolores) e EPIC-029 (Módulo Fiscal)

### Em produção (desde a atualização anterior)
- #295 (872f671): Dolores anota pelo grupo (E3), gasto por função com alerta 80%/100% (E5) e memória de longo prazo. Migrações 0148/0149.
- #296 (a3fc88a): análise de REURB, só na conversa direta do dono (aviso fixo do jurídico preservado no corte e no filtro de voz).
- #299 (757ae3d): EPIC-029 S-1 — CNPJ e CEP preenchem sozinhos (Brasil API + ViaCEP, cache 30 dias, CPF de MEI removido). Migração 0152.

### Em andamento
- #298 (branch `claude/epic027-c5-pacote2`): avisos proativos (entram DESLIGADOS), criadora de mesas, mesa comercial da maquete,
  tarefa demorada. Migrações 0150, 0151, 0153 JÁ aplicadas no Neon. Falta: corrigir os 2 achados do revisor (retomada da tarefa sem
  depender de aviso da Evolution; reserva gravada do aviso proativo) → testes → push → Codex → merge → conferir produção e os 15 crons.
- EPIC-029 S-2 (rascunhos de nota na aba Contabilidade), worktree `epic029-s2` (a partir de `epic029-s1` + `epic029-fiscal-plano`):
  em construção. Plano/diagnóstico/pesquisa na branch `claude/wip-epic029-plano` (entra com a S-2).

### Testes
- (a) automáticos: suíte server/dolores 79 arquivos / 1.451 testes verdes no pacote do #298 (antes das 2 correções); S-1: 73 testes + QA.
- (b) manuais: consulta real à Brasil API/ViaCEP conferida (CNPJ público, CEP).
- (c) pendentes em produção: Dolores no WhatsApp (anotar pelo grupo, memória, REURB); CNPJ/CEP nas telas.

### Próximo passo exato
Receber as correções do #298, rodar os testes afetados, push na `claude/epic027-c5-pacote2`, esperar o Codex "completed", mesclar e
conferir produção. Depois: QA da S-2 → migração (0154+) → PR → publicar; seguir S-3 (Dolores no fluxo fiscal, conversa natural).

## Atualização de 22/11/2026 ~17:55 UTC — EPIC-029 (Módulo Fiscal) e regime tributário

### Concluído (desde a atualização das 16:30)
- #298 (1524c18): pacote final da Dolores no ar (avisos proativos desligados, mesas, mesa comercial, tarefa demorada). Migrações 0150, 0151, 0153 e 0160 aplicadas.
- #302 (53a2344): EPIC-029 S-2 — rascunhos de NFS-e na aba Contabilidade (emitir bloqueado). Migração 0154 aplicada.
- #303 (215aef4): REGIME-TRIBUTARIO.md (Receita + Drive: Prospecta 41.865.900 no Simples; VFX Capital 58.121.993 com exclusão do Simples em 30/11/2026; Efficaz 04.578.232 fora do Simples desde 31/12/2024).
- Decisão do dono: "vamos trabalhar então tudo no Simples Nacional" (registrada no CLAUDE.md). Perfil tributário da Prospecta 41.865.900 cadastrado no Neon como Simples desde 07/05/2021 (tax_profiles id 1 + histórico); padrão da tela = Simples (#305).

### Em andamento
- S-3 Dolores no fluxo fiscal (worktree epic029-s3), S-4 base da emissão — cofre A1 reaproveitando o certificado do Jurídico, DPS, assinatura, mTLS, tudo desligado (epic029-s4), S-5 notas recebidas (epic029-s5), S-6 contas bancárias por empresa + apelido + aviso de teto do Simples (epic029-s6). Migrações reservadas: 0161 (S-3), 0162 (S-4), 0163 (S-5), 0164 (S-6).
- #304: PESQUISA.md oficial da NFS-e Nacional (assinatura irmã de infDPS; base Sefin; calculadora pública).

### Testes
- (a) automáticos: S-2 173 testes depois do merge; #305 só `tsc` (mudança de valor padrão do formulário).
- (b) manuais: consulta à Receita (Brasil API) das 3 empresas; leitura de contratos sociais e cartões CNPJ no Drive; conferência no Neon de que o perfil foi gravado.
- (c) pendentes em produção: aba Contabilidade mostrando o perfil Simples; alíquota estimada (precisa do extrato PGDAS-D).

### Pendências do dono / contador
- Alíquota estimada da Prospecta (extrato PGDAS-D); VFX Capital — tratar a exclusão antes de 30/11/2026 ou nova opção em janeiro; Efficaz — nova opção em janeiro (até 29/01/2027); inscrição municipal e códigos de serviço/alíquotas para a S-4.

### Próximo passo exato
Mesclar #304 e #305; receber S-3/S-4/S-5/S-6 dos agentes → portão de QA de cada uma → migração → PR → revisor → merge → produção.

## Atualização de 22/11/2026 ~22:15 UTC — EPIC-029 S-3, S-4, S-5 e S-6

**Concluído e publicado (produção READY):**
- #313 (52fb63a): S-4 — cofre do A1 (reaproveita o certificado do Jurídico), DPS v1.01, assinatura XMLDSig e cliente mTLS da Sefin. Emissão continua BLOQUEADA. Migração 0162 aplicada.
- #314 (0729c8b): S-3 — Dolores no fluxo fiscal (aviso `nota_fiscal` silenciado por padrão, prévia em PDF só ao dono, conversa natural). Migração renumerada para **0165** (a main já tinha 0161 do Jurídico) e aplicada: CHECK de `dolores_avisos_tipos` = 8 tipos + `nota_fiscal`.
- Codex ficou SEM COTA de revisão em 22/11: cada PR passa por revisão independente de um agente @qa no lugar dele (S-4 e S-3 aprovadas, só achados baixos).

**Em andamento:**
- #315 S-5 (NFS-e recebidas pelo ADN, captura desligada): migração 0163 JÁ aplicada no Neon (0 linhas alteradas); falta revisão independente → merge → conferir produção.
- S-6 (contas por empresa, apelido, limites de receita): portão de QA deu FAIL (A9 número da conta indo para a Dolores; A1 receita excluída por coincidência de valor) + médios A2–A8. @dev corrigindo na worktree `epic029-s6`. A 0164 NÃO foi aplicada; ela tem de levar a lista completa (8 + `nota_fiscal` + `limite_receita`) e ser aplicada DEPOIS da 0165.

**Pendências leves (sem bloqueio), da revisão da S-3:** prévia PDF sai antes de marcar a mensagem como respondida (banco lento pode gerar "mande de novo" indevido); `tomador.cidade` fora do filtro do PDF; retomada de tarefa demorada não manda prévia. Da S-4: certificado sem cadeia ICP é aceito (só avisa); NOT_FOUND vira erro genérico em testarConexao; xNome do tomador sem corte.

**Testes:** (a) automáticos — S-4 182 + 103; S-3 233 + 137; S-5 265 + 255; tsc e vite build limpos em todas. (b) manuais — nenhum. (c) pendentes em produção — PDF chegando como documento no WhatsApp real; emissão real depende do contador (alíquota PGDAS-D, códigos).

**Próximo passo exato:** esperar a revisão do #315 → merge → produção READY; receber as correções da S-6 → nova revisão de QA → aplicar 0164 → PR → merge.

## Atualização de 23/11/2026 ~09:40 UTC — S-3b (Dolores: conta do sistema + prévia fiscal), PR #320

**Concluído (PR #320, ramo `claude/epic029-s3b-dolores`):**
- Conta do sistema da Dolores: causa do "não consegui ler a minha configuração" desde 21/11 (a tela de Usuários mostrava o perfil `user` como "Cliente" e salvar trocava o perfil → trava da ponte). Agora: "Conta do sistema — não editável" (só ativar/desativar e **Restaurar conta padrão**, só admin), servidor recusa editar/resetar senha/apagar, motivo `conta_alterada` com frase clara em todas as portas, log curto sem dados.
  Dado de produção já restaurado por SQL em 23/11 (users id 28: role `user`, permissions `[]`).
- Prévia fiscal em PDF (pendências da revisão da S-3): mensagem marcada como respondida antes do envio; filtro de saída em todos os campos impressos (isenção por caminho); retomada de tarefa demorada não promete PDF; memória só com o número do rascunho.
**Testes:** (a) automáticos — s3*, conta-alterada, s3b-qa, ponte, c5-integracao2*, leitura-somente, operacao*, admin-permissions: todos verdes (64/64 nos centrais após o merge da main; rodada completa 185 + 208); (b) manual — dono confirmou a Dolores respondendo após a restauração (23/11 23:50 UTC); (c) pendente em produção — PDF da prévia chegando como documento no WhatsApp real.
**Pendências:** nenhuma desta etapa.
**Próximo passo exato:** merge do #320 após prévia da Vercel; seguir com #321 (S-8), S-6 (4º portão), S-7 (correções do portão) e E10 (correções do portão) — estado completo na atualização de 23/11 00:45 UTC no ramo `claude/dolores-cobrancas` (vai para a main com a E10).

## Atualização de 23/11/2026 ~12:00 UTC — EPIC-029 (Módulo Fiscal) concluído em código; E10 ligada

**Publicado (main + produção):** #318 S-5b (notas recebidas: cancelamento, outra origem), #319 Jurídico (cadeia ICP com intermediárias
embarcadas + "Conferir novamente"), #320 S-3b (conta do sistema da Dolores travada + prévia fiscal), #321 S-8 (alíquota do Simples),
#322 E10 (Dolores cobra colaborador e pede documentos — **LIGADA** em 23/11 ~11:04 UTC, por autorização do dono), #323 S-6 (contas por
empresa, multi-regime, limites, apuração da receita), #324 S-7 (envio, cancelamento, DANFSe, XSD, alíquotas oficiais — este PR).
**Neon:** aplicadas 0164, 0165, 0166, 0167, 0168, 0169, 0170, 0171 (todas aditivas). Emissor fiscal id 1 (Prospecta) com certificado A1
ligado pelo dono; ambiente "desligado"; `emissao_liberada` = false.

**Testes:** (a) automáticos — por frente nos PRs (fiscal 470+, Dolores 174+, E10 320, Jurídico 143); (b) manual — dono confirmou a Dolores
respondendo (23/11) e ligou o certificado; (c) pendente em produção — "Conferir novamente" no contrato Maylanne; primeira emissão em
PRODUÇÃO RESTRITA (homologação) com o A1; validador XSD carregando na Vercel (falha fechada se não); primeiras cobranças da E10.

**Pendências / próximos passos:**
1. Emissão de teste em produção restrita: admin liga o ambiente "producao_restrita" do emissor e depois "Liberar emissão desta empresa"
   (rota `emissores.liberarEmissao`, frase "LIBERAR EMISSÃO"; ver a seção "liberação da emissão" no fim), "Buscar alíquotas oficiais" para Imperatriz/Canaã/Parauapebas,
   série da DPS (padrão "1"), e emitir um rascunho de teste; conferir nomes dos campos JSON da Sefin (só confirmáveis com o A1).
2. Folha de 12 meses + início de atividade em "Folha e início (Simples)" (sem a folha, Fator R usa o Anexo V).
3. Contador: conferir regra do sublimite (ano-calendário) e casas do pAliq; CNO das obras (7.02/7.05 ainda recusadas).
4. Paridade Santa Fé: correção da cadeia ICP do Jurídico (verificar se o Santa Fé tem o mesmo defeito). Módulo fiscal: o dono faz depois.

## Atualização de 23/11/2026 ~12:35 UTC — incidente da publicação da S-7 e correção do validador XSD

**Incidente:** a publicação de produção do #324 (S-7) deu ERROR na Vercel ("invalid deployment package … symlinked directories"):
o `includeFiles` do `vercel.json` apontava para `node_modules/.pnpm/xmllint-wasm…` (link simbólico do pnpm). O site ficou na versão
anterior (S-6) até o hotfix.
**Concluído:**
- #325 (f849f57) mesclado: tirou o xmllint-wasm do `includeFiles`. Produção READY (dpl_B5NCrz4kReH5DzQXxArV5BZMtytk) — S-7 no ar.
- #326 (ramo `claude/epic029-xmllint-embarcado`): validador XSD embarcado em `shared/fiscal/xsd/vendor/xmllint-wasm/` (5.3.0, SHA-256
  conferidos no carregamento; falha fechado), `server/fiscal/leiaute.ts` carrega dessa cópia; teste `server/fiscal/leiaute-vendor.test.ts`.
**Testes:** (a) automáticos — 96/96 nos testes fiscais afetados, tsc e vite build limpos; (b) manuais — nenhum; (c) pendente em
produção — validador carregando na Vercel (só se vê na primeira emissão em produção restrita).
**Próximo passo exato:** revisão do Codex + prévia READY do #326 → merge → produção READY; depois a pendência 1 da seção anterior
(decidir com o dono como liberar a emissão de teste).

## Atualização de 23/11/2026 — EPIC-029 S-7: liberação da emissão por empresa (ramo `claude/epic029-liberar-emissao`, só local)

**Concluído (commits locais f5551da + correções do portão de QA):** `EMISSAO_DISPONIVEL = true` (autorizado pelo dono); rota
`fiscal.emissores.liberarEmissao` (admin, `.strict()`; ligar exige "LIBERAR EMISSÃO" e, com o ambiente em produção, também
"EMITIR EM PRODUÇÃO"; frases conferidas no servidor com NFC + trim + igualdade exata; desligar sem frase; recusa ligar com nota
"Emitindo"); **qualquer troca de ambiente desliga a liberação**; antes de cada POST à Sefin (emissão, retomada, cancelamento) a
liberação é relida; histórico imutável `fiscal_emissores_historico` (migração **0172**, aditiva, NÃO aplicada no Neon ainda);
tela em Dados fiscais do perfil ("Liberar emissão desta empresa", "Desligar emissão", últimas mudanças). Nada sai enquanto a empresa
não for liberada e o ambiente não for de emissão (servidor, Dolores e gatilho da 0167).
**Testes:** (a) automáticos — fiscal + Dolores s3* + tsc + vite build (números no relatório do PR); (b) manuais — nenhum;
(c) pendente em produção — aplicar a 0172 no Neon, publicar, e a primeira liberação/emissão em produção restrita.
**Próximo passo exato:** PR do ramo → portão de QA → aplicar `drizzle/0172_fiscal_emissores_historico.sql` no Neon → merge →
conferir Vercel READY → pendência 1 acima (ambiente "producao_restrita" + liberar + emitir um rascunho de teste).

## Atualização de 23/11/2026 ~15:40 UTC — Jurídico: "Assinatura inválida" em contrato de várias páginas (ramo `claude/juridico-vinculo-origem`)

**Defeito (produção, contrato da Maylanne, documentos 10 e 11):** depois da correção da cadeia ICP (#319) a conferência passou a dizer
"O PDF assinado não corresponde ao documento de origem". Causa: o jsPDF usa UM dicionário de recursos para todas as páginas; a marca
visível da assinatura acrescenta a fonte nesse dicionário e todas as páginas "mudavam". Os testes só tinham contrato de 1 página.
**Correção (`server/juridico-workflow.ts` `mesmoConteudo`, `server/juridico-marca-conferencia.ts`):** só a página da marca muda de conteúdo;
as demais só podem ganhar a Helvetica da marca, sem uso. **Portão de QA: 6 revisões**, todas as brechas fechadas no mesmo PR:
referência adormecida à fonte nova (conteúdo, XObject, padrão, Type3, aparência; `#xx`), `/Filter` indireto (decodificação estrita),
preditor fora de imagem, imagem só pulada quando chamada por `Do`, carimbo de assinatura VISÍVEL (vai para conferência humana),
catálogo inteiro igual (XFA, JavaScript, `/AcroForm` só ganha campos), dicionário da página e nós `/Pages` iguais (`/CropBox`, `/Rotate`, `/AA`).
**Testes:** (a) automáticos — `server/juridico-vinculo-multipagina.test.ts` 26/26; `server/juridico*` + `server/portal*` 177/177; tsc limpo;
(b) manuais — nenhum; (c) pendente em produção — dono clicar "Conferir novamente" no contrato da Maylanne (deve virar "Assinatura válida").
**Mudança de comportamento:** retorno do cliente assinado com carimbo visível (gov.br, Adobe) não conclui sozinho; o responsável confere.
**Dívidas:** seção "Dívida de segurança registrada — Jurídico" no ROADMAP. Paridade Santa Fé: a validação automática do Jurídico foi
cancelada lá por decisão do dono (22/11), nada a portar.
**Em andamento em paralelo:** ramo `claude/epic029-liberar-emissao` (commit local f5551da, worktree `epic029-liberar`): botão "Liberar emissão
desta empresa" + `EMISSAO_DISPONIVEL = true`; no portão de QA; sem push ainda.
**Próximo passo exato:** PR do Jurídico → Codex + prévia → merge → produção READY; receber o portão do "liberar emissão" → corrigir → PR.

**23/11 ~14:50 UTC:** migração `0172_fiscal_emissores_historico` APLICADA no Neon de produção (aditiva; 3 gatilhos, 0 linhas; emissor 1 segue
desligado/não liberada). #330 (Jurídico, várias páginas) mesclado (340adb2), produção READY — falta o dono clicar "Conferir novamente".

## Atualização de 23/11/2026 ~15:55 UTC — fechamento do dia: #330 e #331 publicados

**Publicado (main + produção READY):**
- #330 (340adb2) Jurídico — vínculo com a origem em contrato de várias páginas + endurecimento da conferência (6 revisões do portão + 1 achado do Codex).
- #331 (c0a8fd3) Fiscal — `EMISSAO_DISPONIVEL = true`; rota/botão "Liberar emissão desta empresa" (frase `LIBERAR EMISSÃO`; em produção também
  `EMITIR EM PRODUÇÃO`); trocar o ambiente desliga a liberação; releitura do emissor antes de cada POST à Sefin; histórico imutável
  `fiscal_emissores_historico` (migração 0172 aplicada no Neon); Dolores: emitir/cancelar nota exigem "confirmo CÓDIGO" (achado do Codex).
**Estado em produção (conferido 15:54 UTC):** emissor 1 (Prospecta) ambiente `desligado`, `emissao_liberada` = false, histórico com 0 linhas. Nada sai.
**Testes:** (a) automáticos — Jurídico+portal 179/179; fiscal + s3 547/547; ligados ao "confirmo" (s3-fiscal*, c5-e2*, acoes*, correcoes-e3*, c5-mesas,
s7-qa) 279/279; tsc e vite build limpos. A suíte INTEIRA `server/dolores` não cabe em 30 min neste ambiente (não foi concluída).
(b) manuais — nenhum. (c) pendentes em produção — "Conferir novamente" no contrato da Maylanne; primeira emissão em produção restrita.
**Ressalva:** as correções M1/M2/B1–B4 do portão do #331 não voltaram para uma 2ª rodada do @qa (foram revistas pelo Codex).
**Pendências do dono:** `PENDENCIAS-DO-DONO-23-11.md` (raiz). **Dívidas de segurança do Jurídico:** ROADMAP.
**Próximo passo exato:** dono faz o passo 3 do arquivo de pendências (ambiente "Produção restrita (teste)" → "Liberar emissão desta empresa" →
"Buscar alíquotas oficiais" → emitir um rascunho); a sessão acompanha a resposta da Sefin (nomes dos campos JSON só confirmáveis com o A1).

## 24/11/2026 — Área da obra com decimais + sino de notificações (#334, publicado) e situação da E11

**Concluído (#334, squash `9fea3d9`, produção READY):** `construction_projects.total_area` de `integer` para `double precision`
(migração `drizzle/0173_obra_area_total_decimal.sql`, aplicada no Neon antes do merge; 21 obras com área conferidas, nenhum valor mudou);
`client/src/pages/AdminEditarObra.tsx` deixou de usar `parseInt`; `Obras.tsx`/`ObraDetalhes.tsx` mostram a área em pt-BR;
`client/src/components/Navbar.tsx`: o título "Notificações" e "Ver todas as notificações" abrem `/notificacoes` mesmo sem novas.
**Testes:** (a) automáticos — `tsc` limpo, `vite build` ok, `pci-gerador-db` + `pci-s09-db` 23/23; Codex sem achados; (b) manuais — nenhum;
(c) pendentes em produção — o dono digitar 166,56 em Editar obra e clicar em "Notificações" no sino.
**Paridade:** portar as duas correções no Grupo Santa Fé (ROADMAP).

**E11 da Dolores (conversa direta) — NÃO publicada.** Ramo `claude/dolores-e11-conversa-direta` (GitHub em `7303ab2`, sem PR). O portão
@qa reprovou 4 rodadas (achados e correções na story `docs/stories/epics/epic-025-dolores/E11-conversa-direta.md`). Em andamento: correção
da 4ª rodada (função e texto decididos pelo CÓDIGO a partir da mensagem do dono; a chamada do modelo só dispara) — trabalho sem commit na
worktree `dolores-e11`. **Próximo passo exato:** concluir essa correção, `tsc` + testes por arquivo, push, 5ª rodada do @qa sobre o commit
novo; só com PASS abrir PR, Codex, prévia, merge e conferir produção.
**Pendências do dono:** trocar o modelo de "Dolores — conversa pelo WhatsApp" para Sonnet (hoje vale o preferencial, Haiku); decidir se grupo
vinculado nasce com resposta ligada ("mantém"/"desligada") e se a troca de cliente de um grupo segue com confirmação ("mantém"/"direto").

## 24/11/2026 — PARADA a pedido do dono: plano para continuar em outra sessão

O dono mandou parar tudo em 24/11 e deixar o plano aqui. Nada está rodando. **Em produção nada da E11 foi publicado.**

### 1. E11 da Dolores (conversa direta) — EM ABERTO, não publicada
- **Ramo:** `claude/dolores-e11-conversa-direta` (no GitHub, **sem PR**). Story: `docs/stories/epics/epic-025-dolores/E11-conversa-direta.md`
  (tem os achados e as correções dos portões 1 a 4). Regra do dono: seção "Dolores — conversa direta" no `CLAUDE.md` (está só no ramo).
- **Último commit íntegro:** `69d455b` (`tsc` limpo, `e11-conversa-direta.test.ts` 81/81, 88 arquivos de `server/dolores` 1.661/1.661 em lotes).
- **Commit por cima, PELA METADE:** `7ac4ba6` (`wip`) — começo da correção da 5ª rodada em `shared/dolores/ordem-direta.ts`,
  `server/dolores/ordem-direta.ts` e `server/dolores/acoes/tarefas.ts`. `tsc` passa, mas os **testes NÃO foram rodados** e a troca do
  tokenizador estava no meio. Quem continuar: revisar `git diff 69d455b..7ac4ba6` e terminar, ou descartar com um commit de reversão
  (`git revert 7ac4ba6`, nunca reset/force) e refazer.
- **Desenho que ficou (não mudar):** no caminho direto, FUNÇÃO, TEXTO e ALVOS são decididos pelo CÓDIGO a partir da mensagem do dono; a
  chamada do modelo só dispara e tem de coincidir. Porta de caracteres por lista permitida; NFC ≠ NFKC bloqueia; com ":" grava-se o ditado
  inteiro; sem ":" grava-se a mensagem até o fim depois da moldura; alvos por `unicoComPonto`; troca de grupo nunca direta; ao modelo volta
  só a contagem. Na dúvida, cai no "pode".
- **5ª rodada do @qa (sobre `69d455b`): FAIL.** Achados a corrigir (todos reproduzidos pelo webhook):
  - **I-1** `textoPelaMoldura` (`shared/dolores/ordem-direta.ts` ~481): vírgula sem espaço cola palavras e a moldura engole conteúdo —
    `lembra,sem desconto para a Emily` grava "desconto para a Emily"; `Oi,anota só se a Emily assinar o contrato` grava "se a Emily
    assinar o contrato". Correção: tokenização ÚNICA da mensagem crua com o mesmo limite de palavra do `normalizarNome`, guardando posições;
    conferir que a moldura retirada é exatamente os tokens consumidos; token restritivo (sem, só, não, nem, nunca, jamais, exceto, salvo,
    apenas, somente, se, caso, quando, depois, antes) nunca é moldura.
  - **I-2** título de tarefa sem ":" acima de 150 caracteres é cortado em silêncio (`server/dolores/ordem-direta.ts` ~191,
    `acoes/tarefas.ts` ~72/114) e perde o final ("só depois que eu confirmar"). Correção: acima do limite da função (tarefa 150,
    anotação 1.000, memória 300) → confirmação, nunca corte.
  - **I-3** verbos de duplo sentido (liga, marca, coloca, define, troca, junta — `shared/dolores/ordem-direta.ts` ~454) decidem
    `classificar_grupo` sem a palavra "grupo": `liga pra Emily amanhã e pergunta do RG` vinculou o grupo. Correção: função de grupo exige
    "grupo" (ou o código do grupo) logo depois do verbo.
  - **I-4** `provarMemoria` (`server/dolores/ordem-direta.ts` ~149): esquecer/corrigir escolhe a lembrança por palavra comum ("dia",
    "prefere"). Correção: exigir cobertura das palavras de conteúdo nos dois sentidos, ou nome próprio único; senão perguntar.
  - **B-1** data que é conteúdo virando prazo ("parcela 3/4", "fez dia 10"): prazo direto só com marcador (até, para, prazo, vence, hoje,
    amanhã). **B-2** renomear o teste de `c5-e1-qa.test.ts` ~87. **Usabilidade:** "está" e "mesmo" bloqueiam como dêitico.
  - Testes pedidos: regressão de cada frase acima + teste puro de propriedade: `normalizar(moldura) + normalizar(texto gravado)`
    reconstrói `normalizar(mensagem)` e nenhum token restritivo fica na moldura.
- **Próximo passo exato:** (1) na worktree `dolores-e11` (ou clone do ramo), terminar/descartar `7ac4ba6` e corrigir I-1 a I-4, B-1, B-2;
  (2) `npx tsc --noEmit` + testes POR ARQUIVO com `--maxWorkers=2 --minWorkers=1` (a pasta inteira passa de 30 min; rodar em lotes);
  (3) push; (4) 6ª rodada do @qa em worktree só leitura, adversarial, pelo webhook; (5) só com PASS: `git merge origin/main`, PR não
  rascunho, Codex + prévia READY, merge squash, produção READY, HANDOFF. Sem migração nesta story.
- **Não muda sem o dono:** `responderLigado: true` ao vincular grupo do dono (decisão pendente dele) e a confirmação na troca de cliente.

### 2. Publicado nesta sessão (nada a fazer)
- #326 validador XSD, #330 Jurídico várias páginas, #331 liberar emissão, #332 docs, #334 área da obra com decimais + sino de
  notificações (migração 0173 aplicada), #335 docs. Produção READY em todos.

### 3. Pendências do dono (passo a passo em `PENDENCIAS-DO-DONO-23-11.md`)
- Trocar o modelo de **Dolores — conversa pelo WhatsApp** para Sonnet em Configurações › Integrações › Anthropic (hoje vale o preferencial,
  `claude-haiku-5-5`; a recomendação do painel muda para "intermediário ou mais capaz" quando a E11 for publicada).
- "Conferir novamente" no contrato da Maylanne; folha de 12 meses do Simples; primeira nota de teste (o botão "Liberar emissão" JÁ está
  publicado — o arquivo de pendências ainda diz para esperar; a sessão confere a resposta da Receita depois); contador; jurídico.
- Conferir em produção o #334: digitar 166,56 em Editar obra e clicar em "Notificações" no sino.
- Decisões de uma palavra: termo para quem já tem senha ("liga"/"deixa"); carimbo visível no contrato ("passa"/"deixa"); grupo vinculado
  nasce com resposta ligada ("mantém"/"desligada"); troca de cliente de grupo com confirmação ("mantém"/"direto").

### 4. Outras pendências técnicas
- Correções M1/M2/B1–B4 do portão do #331 não voltaram a uma 2ª rodada do @qa (só Codex).
- Dívidas de segurança do Jurídico e portes para o Grupo Santa Fé: `docs/stories/epics/ROADMAP.md`.
- #334 não foi testado no navegador (só `tsc`, build e testes ligados à área).

## 26/11/2026 — E11 da Dolores (conversa direta) PUBLICADA

- **PR #341 mesclado na `main`** (squash `c2f8668`), ramo `claude/dolores-e11-conversa-direta` (head `51608ee`, já com a `main` do dia). Sem migração.
- **O que entrou (Opção A, regra do CLAUDE.md, item 8):** executa direto, sem "pode", só (a) tarefa e anotação ditadas com ":"; (b) ordem de grupo
  com UM alvo, e em vincular/classificar só quando o cliente é o que o nome do grupo aponta; (c) silenciar aviso. Confirmação pelo nome
  ("pode a nota da Emily", "pode todos") por código. Tudo o mais continua pedindo "pode"; ação séria continua pedindo "confirmo".
- **Arquivos principais:** `shared/dolores/ordem-direta.ts`, `server/dolores/ordem-direta.ts`, `server/dolores/pendencia.ts`,
  `server/dolores/grupos-decisao.ts`, `server/dolores/acoes/grupos-config.ts`, `server/dolores/whatsapp.ts`,
  `server/dolores/e11-conversa-direta.test.ts` (164 testes), story `docs/stories/epics/epic-025-dolores/E11-conversa-direta.md`.
- **Revisões:** 13 portões de segurança na story + portão FINAL de 26/11 sobre `51608ee`: **PASS**, nenhuma brecha reproduzida (60 frases e 9
  cenários pelo webhook, dados sintéticos). Codex: 12 passadas com achados, todos corrigidos com teste "Codex #341"; 13ª e 14ª sem achados.
- **Testes:** (a) automáticos — `npx tsc --noEmit` limpo; bateria completa do servidor (88 arquivos) passou em `3bdcb35`; e11 164/164 em `51608ee`;
  portão final 10 suítes, 335 testes. (b) manuais — nenhum (não há como falar com a Dolores daqui). (c) pendente em produção — o dono usar no
  WhatsApp: "anota na <cliente>: <texto>", "cria uma tarefa para <pessoa>: <texto>", "vincula o grupo da <cliente>", "pode o da <cliente>".
- **Observações do portão final (não são brecha; não feitas):** `grupos-decisao.ts:235` — trocar `!enviadaEm ||` por `!!enviadaEm &&` (defesa em
  profundidade; hoje inalcançável); "pode só o da Emily" e "pode o da Emily, por favor" pedem um "pode" a mais (atrito, seguro).
- **Próximo passo exato:** conferir a produção da Vercel READY para `c2f8668`; ouvir do dono como ficou a conversa; se ele achar que ainda pede
  "pode" demais, tratar os dois atritos acima em PR próprio, com portão de QA.

## 01/12/2026 — E11: confirmação pelo nome aceita cortesia e "só o da …" (NÃO publicada)
- **Ramo local** `fix-dolores-confirmacao` (worktree `/home/user/Prospecta-e11`, base `a1b857e`), commit `e252aa6` + este handoff. Sem push.
- **O que mudou:** `shared/dolores/ordem-direta.ts` (`lerConfirmacaoNomeadaSemCortesia`: tira cortesia de lista fechada só nas pontas e UMA
  restrição só/somente/apenas logo antes do alvo; o resto passa pelas travas de antes); `server/dolores/whatsapp.ts` (leitura comum
  primeiro, a sem cortesia só se a comum não confirmou); `server/dolores/pendencia.ts` (palavra retirada que está na identidade de
  qualquer item mostrado → não confirma). Story E11: seção "Usabilidade (30/11/2026)" + Change Log. CLAUDE.md não foi alterado.
- **Testes (a) automáticos:** e11-conversa-direta 173/173 (9 novos), c5-e2-qa 25, c5-e2-qa-r2 8, c5-e2-resolve 29, c3-categorias-grupos 9,
  epic027-d-qa 23, grupos-qa-seg-e7-r2 8, grupos-automaticos 31, e12-buscar-vinculo 7, integracoes-anthropic 31 — tudo verde; `tsc` limpo.
  **(b) manuais:** nenhum. **(c) produção:** pendente.
- **Próximo passo:** portão de QA/segurança (@qa) sobre `e252aa6`; depois PR, esperar a revisão do Codex terminar e publicar.
- **01/12 — portão de segurança da cortesia: CONCERNS (3 LOW).** LOW 1 (restrição só com "pode"/"confirmo") e LOW 2 (interrogação e
  quebra de linha Unicode nas duas leituras) corrigidos em commit novo; LOW 3 ("só" escolhe o item inteiro) registrado na story.
  Testes: tsc limpo; e11 175/175, c5-e2-qa 25, c5-e2-qa-r2 8, c5-e2-resolve 29, grupos-qa-seg-e7 17, -r2 8, grupos-automaticos 31,
  integracoes-anthropic 31. Próximo passo: nova passada do portão sobre esse commit; depois PR e publicação.
- **01/12 — re-revisão do portão da cortesia: PASS com 1 LOW, fechado.** `QUEBRA_OU_PERGUNTA` (lista de bloqueio) trocada por lista
  permitida `respostaCurtaPermitida` (texto cru; letras latinas, acento, dígitos, espaço, `.,;:!'"()-`) nas três leituras de resposta curta,
  inclusive `lerNomeDeCliente`. Emoji/NBSP/tab/’/"/" na resposta curta agora vão ao "pode" (lado seguro). Testes: tsc limpo; e11 177/177,
  c5-e2-qa 25, c5-e2-qa-r2 8, c5-e2-resolve 29, grupos-qa-seg-e7 17, -r2 8, grupos-automaticos 31, e12-buscar-vinculo 7, integracoes-anthropic 31.
  Próximo passo: PR (sem push até ordem do coordenador), esperar a revisão do Codex terminar e publicar.
- **01/12 — ajuste de usabilidade sobre 05814fb:** emoji afirmativo (conjunto fechado: 👍 com tom, 👌 ✅ ✔ 🙏 🙂 😊 😉), NBSP/U+202F e aspas
  tipográficas tratados antes da lista permitida nas confirmações; nome de cliente com emoji recusa. Testes: tsc limpo; e11 178/178, c5-e2-qa 25,
  c5-e2-qa-r2 8, c5-e2-resolve 29, grupos-qa-seg-e7 17, -r2 8, grupos-automaticos 31, e12-buscar-vinculo 7, integracoes-anthropic 31.

### 01/12 — portão final de segurança da cortesia (PR #352)

- Portão de segurança (QA): PASS em `a1b857e..e862b0a`, com uma ressalva LOW fechada em seguida no ramo de trabalho: a marca combinante só vale logo depois de uma letra e só os acentos do português (`RESPOSTA_CURTA_PERMITIDA` em `shared/dolores/ordem-direta.ts`); "pode" tachado com U+0336 e marca solta recusam nas três leituras. Teste no `e11-conversa-direta.test.ts` (178/178), `tsc` limpo.
- Codex: "Completed" sem achados em `f156016`; nova passada pedida no commit desta correção.
- (c) pendente em produção: o dono testar no WhatsApp "pode só o da Emily", "pode o da Emily, por favor" e "pode o da Emily 👍".

## 03/12/2026 — E13: contatos novos e vínculo por nome completo + CPF (NÃO publicada)
- **Ramo local** `feat-dolores-contatos-novos` (worktree `/home/user/Prospecta-contatos`, base `c3548f6`). Sem push. Story:
  `docs/stories/epics/epic-025-dolores/E13-contatos-novos-e-vinculo.md`.
- **O que mudou:** número desconhecido, com o interruptor novo `novos_ligado` (desligado por padrão), passa a ser atendido pela Dolores
  (`server/dolores/contatos-novos.ts`, `tratarContatoNovo`): quem diz ser cliente é conferido POR CÓDIGO (nome completo + CPF contra
  `leads`, só não excluídos, exatamente um) e o telefone é vinculado/trocado (anterior guardado em `dolores_vinculos_telefone`, aviso ao
  dono); 3 erros em 24 h → para, conversa assumida e aviso ao dono. Contato novo: conversa curta com 3 ferramentas fechadas (anotar dados
  do próprio contato, enviar a campanha ativa pela saudação de sempre, passar para a equipe); com os 5 dados o código cria o lead
  ("WhatsApp (Dolores)"), manda o resumo ao dono e deixa a conversa assumida. CPF nunca vai ao modelo, log, auditoria, pergunta gravada
  nem Central ("[CPF informado]"). Gasto na fatia de clientes (`reservarAtendimento`, modelo "dolores_cliente") + tetos próprios.
  Tela: linha "Atender contatos novos" e dois tetos no cartão de atendimento da empresa.
- **Migração:** `drizzle/0177_dolores_contatos_novos.sql` (aditiva, idempotente). **NÃO aplicada em banco real.** Aplicar antes/junto
  da publicação: sem ela, `lerConfigAtendimento` cai no padrão desligado (todo o atendimento pelo número da empresa fica desligado).
- **Testes (a) automáticos:** e13-contatos-novos 22/22, e9-conexao-unica 38, e9-qa-seg 5, e9-qa-seg-r2 9, e9-qa-seg-correcoes 17,
  c2-recebimento 18, c3-saudacao-midia 25, e11-conversa-direta 178, c5-e5-gasto-por-funcao 23, integracoes-anthropic 31; `tsc` limpo. **(b) manuais:** nenhum.
  **(c) produção:** pendente — com o interruptor ligado, conferir no WhatsApp: "Bom dia" de número novo; cliente sem telefone que manda
  nome completo + CPF; contato novo da campanha.
- **Próximo passo:** portão de QA/segurança (@qa) sobre o commit da E13; depois PR, esperar a revisão do Codex terminar, aplicar a 0177
  no Neon e publicar; ligar o interruptor só depois do portão.
- **03/12 — revisão do Codex no PR #357 (2 achados, corrigidos em commit novo):** P1 — o consumo da conversa com contato novo ia para
  "documentos_e_notas" (`parada` "contato_novo"); agora "cliente_novo" → conta em "clientes", a fatia que a reserva confere. P2 — resumo
  ao dono que falhava na passagem nunca era reenviado; agora o cron `/api/cron/dolores` (`reenviarResumosPendentes` em
  `server/dolores/contatos-novos.ts`, chamado em `server/dolores/rondas.ts`) reenvia, com vaga atômica de 10 min e teto de 4 tentativas
  (colunas `resumo_tentativas`/`resumo_tentado_em` acrescentadas à 0177, ainda não aplicada). Testes no commit. Próximo passo: o
  portão de segurança (que rodava sobre `f1661ef`) precisa olhar também este commit.
- **03/12 — portão de segurança da E13: FAIL → corrigido em commit novo.** Achado 1 (HIGH) com a decisão do dono "Troca só com o seu
  pode": lead com outro telefone → proposta ao dono pela fila/pendência que já existe (`trocar_telefone_cliente`, só do sistema, nunca
  ferramenta do modelo); só o "pode" escrito dele troca; recusa → conversa com a equipe; contato calado enquanto espera. Achados 2–6:
  memória do dono só com linha fixa, campos colhidos com trava e motivo de lista fechada; lead só com nome + 2 dados e tetos diários
  (30 leads, 60 resumos); configuração tolera a falta da 0177; nome só na mensagem do CPF ou na anterior, sem nome a mais; aviso do teto
  global 1×/dia; CPF com separadores quaisquer detectado. A 0177 ganhou as colunas `troca_*` (continua não aplicada). Próximo passo: nova
  passada do portão de segurança sobre este commit.
  Testes (a) automáticos: tsc limpo; e13 34/34, e9-qa-seg 5, -r2 9, -correcoes 17, c2-qa-seguranca 19, c3-qa-seguranca 35, c6-qa-seguranca 13,
  e8-qa-seguranca 16, grupos-qa-seg-e7 17, -r2 8, marcacao-qa-seg 6, epic027-c2-qa-seguranca 14, e10-qa 34, c5-e2-qa 25, c5-e2-qa-r2 8,
  c5-e2-resolve 29 e acoes 24 (listas fechadas atualizadas com `trocar_telefone_cliente`), c5-e3-grupo-registro 18, e11 178, leitura-somente 4,
  e9-conexao-unica 38, c3-saudacao-midia 25, c2-recebimento 18, c5-e5 23, operacao 23, c4-horario-relatorio 16, integracoes-anthropic 31.
  (c) produção: o "pode" do dono para a troca no WhatsApp real.
- **03/12 — revisão do Codex (número sem o 55 na reconferência da troca) + 2ª passada do portão (FAIL por 2 MEDIUM) → corrigido em commit
  novo:** `numeroDoWhatsapp` em toda conferência "número já é de cadastro?" (execução da troca, vínculo automático reconfere antes de
  gravar, criação do lead); troca só executa pela decisão no WhatsApp do dono (fila da tela recusa); telefone "de quando perguntou"
  reconferido sob FOR UPDATE; troca fora do "pode todos" (`FORA_DO_TODOS`); 1 proposta de troca por cadastro por dia.
  Testes: tsc limpo; e13 38/38, acoes 24, c5-e2-resolve 29, e11 178, c5-e2-qa 25, c5-e2-qa-r2 8, c5-e3-grupo-registro 18, fila-router 2.
  Próximo passo: 3ª passada do portão de segurança sobre este commit.
- **04/12 — revisão do Codex no PR #357 (2 achados P2, corrigidos em commit novo, sem push):** (1) avisos automáticos de contato novo
  (resumo, tetos, vínculo, identificação esgotada, reenvio pelo cron) agora conferem `podeEnviarAvisoAgora` (pendencia.ts) em `avisarDono`
  (`server/dolores/contatos-novos.ts`): com proposta do dono aberta, o aviso espera (não chama `marcarForaDeOrdem`) e sai depois — no fim
  do próximo aviso do WhatsApp (`server/dolores/whatsapp.ts`) ou no cron, por `reenviarResumosPendentes` (passou a cobrir identificação
  esgotada e vínculo com `aviso_enviado` nulo; a troca aprovada nasce com `aviso_enviado` verdadeiro). Só a pergunta da proposta de troca
  passa. (2) renda: `rendaColhidaSegura` (`shared/dolores/contatos-novos.ts`) aceita notação de dinheiro e mantém as travas; `MAX_RENDA` 60.
  Também: teste do ramo `novo-vinculo-numero-ja-cadastrado` (LOW da conferência final de segurança).
  Testes (a): e13 42/42, c5-e4-proatividade 28/28, c5-e5-gasto-por-funcao 23/23, c5-e2-resolve 29/29, e11-conversa-direta 178/178; tsc limpo. (b) manuais: nenhum. (c) produção: proposta aberta +
  contato novo passado → o "pode" executa e o resumo chega em seguida.
  Próximo passo: 3ª passada do portão de segurança sobre os dois últimos commits; nova passada do Codex no PR #357.
- **04/12 — revisão do Codex no PR #357, 3ª rodada (2 achados P2, corrigidos em commit novo, sem push):** (1) teto diário de resumos
  gasto à toa: `enviarAvisoDoEstado` (`server/dolores/contatos-novos.ts`) agora reivindica a tentativa (espera de 10 min e teto de 4)
  antes da vaga `contato-resumo:<dia>`. Com o teto do dia cheio, devolve a tentativa e o resumo sai no dia seguinte. Identificação
  esgotada e vínculo não usam o teto diário, então não tinham o problema (há teste). (2) Devolver da Central para contato novo:
  `conferir` (`server/dolores/modo-conversa.ts`) aceita número de nenhum cadastro quando `novos_ligado` está ligado. A tela já mostra os
  botões quando `elegivel` vem verdadeiro, então `ConversasWhatsApp.tsx` não mudou. Só admin e colaborador com o módulo WhatsApp podem
  usar. Com o interruptor desligado, recusa (mesmo motivo "não é de cliente cadastrado") e nada é ligado. A conversa do dono continua
  fora (`mostrar: false`).
  Testes (a): e13 47/47 (5 novos; 3 deles falham no código anterior), c5-e2-resolve 29, c6-assumir-devolver, c6-qa-seguranca e
  e9-qa-seg: 110/110 nos 5 arquivos; tsc limpo. O projeto não tem script `lint`. (b) manuais: nenhum. (c) produção: contato novo passado
  sem lead → "Devolver" na Central → a próxima mensagem dele é respondida pela Dolores.
  Pendência observada (fora do escopo dos achados; RESOLVIDA em 04/12 pela decisão (b), abaixo): depois de devolvida, se a Dolores passar o contato de novo e criar o lead nessa 2ª
  passagem, o resumo não sai outra vez (`resumo_enviado` já é verdadeiro desde a 1ª). Avaliar com o dono se a 2ª passagem deve mandar
  um resumo novo.
  Próximo passo: nova passada do Codex no PR #357 e do portão de segurança sobre este commit; depois push (@devops), aplicar a 0177 e publicar.
- **04/12 — portão de segurança sobre `b11bf56a`: PASS.** Um achado médio, corrigido em `878530c8`: resumo de contato novo que com
  certeza não saiu (adiado no meio, pausa geral, conexão caída, sem tempo) devolve também a vaga do teto diário `contato-resumo:<dia>`
  (atômico, nunca abaixo de zero), além da tentativa. Antes, com a Dolores pausada ou desconectada, cada aviso do WhatsApp gastava uma vaga
  para o mesmo resumo e esgotava o teto.
- **04/12 — decisão (b) do dono: "um resumo novo a cada nova passagem do contato à equipe".** Resolve a pendência acima e o achado P2
  do Codex no PR #357 (`server/dolores/contatos-novos.ts`, passagem à equipe). Antes, depois de a Central devolver a conversa, a 2ª
  passagem mantinha `resumo_enviado`/`resumo_tentativas`/`resumo_tentado_em` da 1ª, e `enviarAvisoDoEstado` pulava o resumo (ou
  recusava com as tentativas esgotadas): o dono nunca recebia os dados novos nem a referência do lead criado.
  Correção (commit novo, sem push): `houveDevolucaoDesdeAPassagem` confere, ANTES de assumir a conversa de novo, se havia passagem
  anterior (`passado`/`bloqueado`) e a conversa está com modo "dolores" desde ela (`alterado_em >= passado_em`). Só o "Devolver" da
  Central grava "dolores". Se sim, a passagem zera o estado de entrega do resumo, que sai de novo com os dados atuais e o lead novo.
  Passagem repetida sem devolução no meio não zera nada. Uma mesma passagem gera no máximo um resumo, e mensagens seguidas não geram
  outro. As travas continuam iguais: teto diário de resumos, espera por proposta aberta (`podeEnviarAvisoAgora`), espera de 10 min e
  teto de 4 tentativas.
  Testes (a): e13 com 3 novos (passagem → devolução → passagem com lead: sai o 2º resumo com o lead; sem devolução: não sai; tentativas
  esgotadas → devolução → nova passagem: sai). Os 2 casos positivos falham no código anterior. Bateria: e13, c6-assumir-devolver, c6-qa-seguranca, e9-qa-seg e c5-e2-resolve, 115/115 nos 5 arquivos; tsc limpo.
  (b) manuais: nenhum. (c) produção: contato passado sem dados → "Devolver" na Central → ele manda os dados → o dono recebe o 2º resumo
  com "CRM #<lead>".
  Próximo passo: nova passada do Codex no PR #357 e do portão de segurança sobre este commit; depois push (@devops), aplicar a 0177 e publicar.
- **04/12 — revisão do Codex no PR #357 (2 achados P2, mensagens no mesmo lote do `messages.upsert`; commit novo, sem push):**
  (1) histórico do contato novo (`historicoDaConversa`, `server/dolores/contatos-novos.ts`): `tratarTerceiro` grava as mensagens do lote
  na Central antes de tratá-las; o histórico excluía só o id externo atual e via as que chegaram DEPOIS (a pergunta virava a "mensagem
  anterior" do CPF, o nome não conferia e a tentativa era gasta). Agora só contam as entradas gravadas antes da linha atual da Central
  (`centralId` passado pela fila em `tratarPendente`, ou achado pelo id externo; sem a linha, nenhuma entrada conta). Respostas já enviadas
  continuam no histórico. (2) reclassificação na fila (`tratarPendente`, `server/dolores/whatsapp.ts`): item "novo" e áudio de
  desconhecido chamam `identificarRemetente` + `decidirRota` de novo antes de tratar. Vinculado a UM cliente no mesmo lote →
  `tratarAtendimento` (todas as travas: `clienteLigado`, tetos, silêncio/assumida); continua desconhecido → contato novo; qualquer outra
  categoria (vários cadastros, usuário, cadastro sem lead, falha) → equipe, nada automático; dono → nada. Nunca promove além do código.
  Testes (a): e13 com 6 novos pelo webhook (lote nome+CPF+pergunta vincula sem tentativa falha; resposta anterior do lote continua no
  histórico; identificação+pergunta → atendimento de cliente com `andamento_do_cliente`; `cliente_ligado` desligado → silêncio; conversa
  assumida → nada sai; identificação que não confere → a pergunta segue contato novo). 4 falham no código anterior. Bateria: e13 + c6-assumir-devolver + c6-qa-seguranca + e9-qa-seg +
  c5-e2-resolve 121/121; whatsapp, whatsapp-qa, whatsapp-regras, e9-conexao-unica, e9-qa-seg-r2, e9-qa-seg-correcoes, c2-recebimento,
  c2-qa-seguranca, roteamento-eco-campanha, e10-qa, e10-cobrancas, epic027-c2-qa-seguranca 269/269; tsc limpo. (b) manuais: nenhum. (c) produção: cliente manda nome, CPF e pergunta em sequência rápida → vínculo e
  resposta do atendimento de cliente.
  Próximo passo: nova passada do Codex no PR #357 e do portão de segurança sobre este commit; depois push (@devops), aplicar a 0177 e publicar.

## 04/12/2026 — E14: Dolores curta, de primeira e edita com autorização

Ramo `feat-dolores-e14-direta` (worktree `/home/user/Prospecta-e14`), commits locais, sem push. Story:
`docs/stories/epics/epic-025-dolores/E14-curta-de-primeira-e-edita.md`. Decisão do dono de 04/12 (A, B e C autorizados), a partir do print
"faz um pra cada cliente" → "não tenho acesso"; "Cria" → 4 itens com "Pedido surgido durante a leitura de dados … cliente 16";
"Bota prazo … segunda-feira" → "não tenho como editar".

- **Concluído:**
  - **A (curta):** prompt com 2–3 linhas e "nunca diga que não tem acesso"; resumo da tarefa com o NOME do cliente (sem "cliente N", sem
    "prioridade media"/"sem vínculo"); várias tarefas iguais = UMA linha ("Crio "…" para Yann Costa em 4 clientes (…), sem prazo? Responda
    "pode" ou "não"."); "Feito: …" no lugar de "Pronto: …", agrupado; avisos sem "leitura de dados".
  - **B (de primeira):** novos verbos de ação ("faz", "bota", "muda", "adia", "desfaz", "conclui"…); continuação (mensagem anterior
    digitada pelo dono pedia ação → ferramentas continuam); `server/dolores/alvos-do-dono.ts`: alvo nomeado nas palavras digitadas pelo
    dono → fila SEM aviso, com um "pode". Alvo só do que foi lido → aviso continua.
  - **C (editar):** `editar_tarefa` (lote), `editar_cliente`, `editar_obra` (obra e etapa) e `desfazer_alteracao`, todas de fila/registro;
    lista permitida em `shared/dolores/edicao.ts` + gravação em `server/dolores/edicoes.ts` (fora de `acoes/` por causa do teste estático),
    auditoria em `dolores_edicoes` (anterior/novo), conferência do valor de hoje antes de gravar; datas faladas ("segunda-feira" = próxima
    segunda em Imperatriz), só se ditas pelo dono.
  - Migração **`drizzle/0182_dolores_edicoes.sql`** (aditiva). **NÃO aplicada em banco nenhum.**
  - `RESERVA_MINIMA_ENTRADA` 22.000 → 24.000 (pior prefixo medido 22.302; as ferramentas de edição só vão ao modelo com pedido de mudança).
- **Fora (pendências):** apagar; editar entrada do histórico (`lead_activities`); endereço/etapa/valores/CPF/telefone/responsável/LGPD do
  lead. O exemplo do dono dizia "segunda (08/12)"; a próxima segunda depois de sexta 04/12 é 07/12 (o sistema calcula).
- **Testes (a) automáticos:** `e14-curta-de-primeira` 12/12 (roteiro do print pelo webhook, prazo em lote 07/12 18:00, desfazer, áudio não
  confirma, alvo lido mantém aviso, campo fora da lista recusado, "confirmo" no sério). Baterias: e11-conversa-direta, c5-e2-resolve,
  c5-e2-qa, acoes, e9-qa-seg, e13-contatos-novos 320/320; correcoes-e3, correcoes-e3-r2, correcoes-e3-whatsapp, c5-e1-memoria,
  c5-memoria-longa, c5-mesas 136/136 (após ajustar o texto novo); c5-mesa-comercial, c5-e3-grupo-registro, correcoes-e3-r2-whatsapp,
  s6-reserva, c5-e1-qa-r4 88/88; s3-fiscal, e8-qa-seguranca, c5-integracao-qa 78/78; acoes-whatsapp, e9-qa-seg-r2, c5-e4-proatividade,
  c5-tarefa-demorada 270/270; `npx tsc --noEmit` limpo. Testes antigos ajustados só ao texto novo (aviso, "Feito:", resumo da tarefa,
  mapa de níveis/contaminação com as funções novas — o mapa de `correcoes-e3` já estava sem `trocar_telefone_cliente` na main).
  (b) manuais: nenhum. (c) produção: repetir o roteiro do print no WhatsApp do dono depois de aplicar a 0182.
- **Portão de QA/segurança (04/12): CONCERNS, sem achado importante aberto.** Corrigidos com teste (`270ba060`, `e14-qa-seg` 5/5):
  nome digitado que bate com mais de um cadastro (ou vocativo da equipe) não tira mais o aviso; obra só conta como nomeada com 2+ palavras
  do título sem empate (ou cliente único da obra); continuação só para mensagem curta (até 12 palavras) e sem interrogação.
  Codex do PR #372 (`ca586b80`): desfazer o responsável antigo sem id, "cancela" abre as ações, linha travada (FOR UPDATE) na gravação.
  Pendente do DONO (médio): `dolores_edicoes` guarda em claro e-mail/observações anterior e novo (para desfazer). Médios/baixos sem
  bloquear: palavras do dono valem pela janela inteira; valores fechados não conferidos contra as palavras; desfazer um desfazer refaz.
- **05/12 — rodadas do Codex no PR #372:** concluídas e limpas no `85cdbba` ("Didn't find any major issues"). Corrigidos com teste:
  conclusão da tarefa volta no desfazer (campo interno `concluidaEm`); responsável sem id só no desfazer; título da obra renomeia o imóvel
  gerado (`obra-<id>-%`); valor novo inteiro na pergunta; "cancela" abre as ações; datas só-dia (previsão/início/fim) mostradas em UTC;
  no desfazer, observações sem o teto de 5.000 e título de tarefa até 255; rótulos de voz das funções novas; texto do sistema < 6.500.
  Migração **0182 APLICADA no Neon** (4 índices, tabela vazia).
- **Falha que já existe na main (não é da E14):** `e8-respostas-e-custo.test.ts` ("admin: salva preço…") usa o mês fixo 2026-11 e quebra
  em dezembro. Corrigir o teste para usar o mês corrente.
- **Próximo passo:** mesclar o PR #372 (squash), conferir a publicação na Vercel e repetir o roteiro do print no WhatsApp do dono.
