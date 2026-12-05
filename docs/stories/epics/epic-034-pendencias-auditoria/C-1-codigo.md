# C-1 — Código: máscara de dinheiro, perfil/e-mail de login, template padrão e lembrete MCMV (EPIC-034)

**Status:** InReview (falta o portão de QA; aplicar a migração `0183_troca_email_pendente.sql` no Neon ANTES do deploy) ·
**Executor:** @dev (Dex)
**Origem:** `docs/stories/epics/epic-033-auditoria-04-12/TABELA-FINAL.md` (coluna "Dono") — itens 6, 8, 10 e 12.
**Decisões do dono que valem aqui:** CLAUDE.md › EPIC-034 (05/12) itens 6, 8, 10 e 12; 22/11 item 3 ("botão novo só se
nenhum existente servir"); EPIC-033 item 2 (link de segredo nunca fica no histórico de e-mails).

## Problema

1. **Item 6 — máscara de dinheiro.** Pela regra de 27/10, um "." digitado no fim do campo virava vírgula (feita para o
   teclado numérico de celular que só tem "."). Efeito: quem digita "45.000,00" tecla a tecla fica com R$ 45,00.
2. **Item 8 — perfil.** "Meu perfil" não salvava sem e-mail (o servidor exigia e-mail válido) e trocava o e-mail de LOGIN
   direto, sem verificação.
3. **Item 10 — template padrão do WhatsApp.** Quando o banco ainda não tem templates, a Central › Templates mostra a lista
   padrão do código (ids de texto); "Editar" num deles salvava um template NOVO ("personalizado-…") — uma cópia — e os
   outros padrões sumiam da tela.
4. **Item 12 — lembrete MCMV.** O cron `0 8 * * *` (UTC) roda às 05h de Imperatriz.

## Critérios de aceite

### Item 6 — o ponto digitado separa milhar; a vírgula é o centavo
- [x] AC6.1 — "45.000,00" digitado tecla a tecla dá 45.000,00 (texto e número); ao sair do campo, "45.000,00".
- [x] AC6.2 — Colar "45.000,00", "45000", "45000,5", "R$ 45.000,00" continua certo.
- [x] AC6.3 — Teclado de celular só com ".": o "." digitado no fim fica no texto como **ponto pendente**. Ao completar 3
      dígitos depois dele, é milhar ("45.000" = 45000). Enquanto tiver 0–2 dígitos depois e nenhuma vírgula, o valor é
      lido como decimal ("1500.25" = 1.500,25; "45.5" = 45,50 ao sair do campo; ".5" = 0,50).
      `[AUTO-DECISION]` A regra antiga existia por causa desse teclado (comentário de 27/10 em `shared/numero-mascara.ts`);
      o ponto pendente atende os dois casos sem perguntar: o milhar fica certo e quem digita centavos com ponto, sem
      vírgula, não perde os centavos.
- [x] AC6.4 — Com ponto pendente, "," só é aceita logo depois do ponto ("45." + "," = "45,"); um segundo "." é ignorado;
      "." depois da vírgula continua ignorado; "." no meio do texto continua ignorado (o milhar é posto pela máscara).
- [x] AC6.5 — Backspace no ponto pendente apaga só o ponto; o comportamento antigo do ponto de milhar posto pela máscara
      não muda (apagar dígito nunca transforma milhar em decimal).
- [x] AC6.6 — Percentuais (`pontoDecimal`) e campos sem casas decimais não mudam. `CurrencyInput` e `NumeroInput`
      usam a mesma função (`aplicarEdicao`), então valem as duas telas sem mudar os componentes.

### Item 8 — perfil sem e-mail e troca do e-mail de login confirmada pelo e-mail novo
- [x] AC8.1 — `user.updateProfile` aceita e-mail vazio: o perfil salva e o e-mail de login (de quem tem) fica como está.
      A tela mostra "Email (opcional)".
- [x] AC8.2 — E-mail diferente do atual (comparação sem caixa e sem espaços): o servidor NUNCA grava direto; cria um pedido
      pendente em `troca_email_pendente` com o **hash SHA-256** do token (o token não é gravado), validade de **24 h**,
      um pedido por usuário (o novo substitui o anterior e o link anterior deixa de valer).
- [x] AC8.3 — Envia ao e-mail NOVO o link `/confirmar-email/<token>` (modelo novo `trocaEmailConfirmacaoTemplate`, com
      `escapeHtml`, pelo `sendEmail` existente, tipo `troca_email`) e ao e-mail ANTIGO um aviso sem link, com o endereço
      novo mascarado (`no***@dominio`).
- [x] AC8.4 — O link nunca fica no histórico de e-mails: `ocultarSegredosDoLog` cobre `/confirmar-email/` além de
      `/definir-senha/`.
- [x] AC8.5 — Só ao abrir o link (`user.confirmarTrocaEmail`, página `/confirmar-email/:token`, que confirma ao abrir —
      sem botão novo) o e-mail da conta muda e o `sessionVersion` sobe (as sessões antigas caem; a pessoa entra com o
      e-mail novo). O link é de uso único; vencido ou fora do formato não troca nada.
- [x] AC8.6 — E-mail já usado por outra conta é recusado no pedido (antes de salvar o resto do perfil) e de novo na
      confirmação.
- [x] AC8.7 — Salvar o perfil de novo com o mesmo e-mail pendente não reenvia; pedir outro endereço exige 1 minuto desde o
      anterior (o perfil não vira disparador de e-mails); voltar ao e-mail atual cancela o pedido.
- [x] AC8.8 — "Meu perfil" avisa "Aguardando confirmação de …" (`user.emailPendente`) e o toast explica que o acesso só muda
      depois da confirmação.
- [x] AC8.9 — Migração ADITIVA `drizzle/0183_troca_email_pendente.sql` (novo valor de enum `troca_email` + tabela nova,
      `IF NOT EXISTS`), registrada no journal; o teste do banco limpo (`schema-migracoes.test.ts`) confere contra o
      schema Drizzle. **Não aplicada em produção** (fica para o deploy; sem ela, salvar o perfil falha).

### Item 10 — editar o template padrão grava o próprio padrão
- [x] AC10.1 — "Editar" num template padrão vindo do código manda `slugPadrao`; o servidor grava no slug do próprio padrão
      (upsert), sem criar "personalizado-…". Editar de novo atualiza a mesma linha.
- [x] AC10.2 — Os outros padrões são gravados como estão (`ON CONFLICT DO NOTHING`, sem sobrescrever o que já existir),
      para não sumirem da tela.
- [x] AC10.3 — `slugPadrao` só aceita ids da lista padrão; "Novo template" continua criando um personalizado; template que
      já está no banco (id numérico) continua sendo editado no lugar.

### Item 12 — lembrete MCMV às 08h de Imperatriz
- [x] AC12.1 — `vercel.json`: `/api/cron/mcmv-reminder` em `0 11 * * *` (Imperatriz é UTC−3 o ano todo); comentário da rota
      em `api/index.ts` atualizado.

## Arquivos
- `shared/numero-mascara.ts` — ponto pendente (`temPontoPendente`, `mascararTexto(…, pontoPendente)`, `aplicarEdicao`,
  `posicionarCursor` com cursor no fim depois do ponto); cabeçalho com a regra de 05/12.
- `server/troca-email.ts` (novo) — pedido/confirmação da troca do e-mail de login, repositório Drizzle.
- `server/routers.ts` — `user.updateProfile` (e-mail opcional, vira pedido), `user.emailPendente`, `user.confirmarTrocaEmail`.
- `server/_core/email-smtp.ts` — `trocaEmailConfirmacaoTemplate`, `trocaEmailAvisoTemplate`, `ocultarSegredosDoLog`.
- `drizzle/schema.ts` — tabela `trocaEmailPendente`, valor `troca_email` no enum de e-mails.
- `drizzle/0183_troca_email_pendente.sql` (novo), `drizzle/meta/_journal.json`.
- `client/src/pages/Perfil.tsx` — "Email (opcional)", aviso de pendência e toast.
- `client/src/pages/ConfirmarEmail.tsx` (novo), `client/src/App.tsx` — rota `/confirmar-email/:token`.
- `server/whatsapp-router.ts`, `client/src/pages/admin/AdminWhatsApp.tsx` — `slugPadrao`.
- `vercel.json`, `api/index.ts` — horário do lembrete MCMV.
- Testes: `server/e34-c1.test.ts` (novo), `server/numero-mascara.test.ts` (caso "1500.25" na regra nova),
  `server/dolores/correcoes-e3-r2.test.ts` (formato novo da resposta do `updateProfile`).

## IDS (decisões)
- Máscara: ADAPT `shared/numero-mascara.ts` (única fonte do `NumeroInput`/`CurrencyInput`); `mascararDinheiro` de
  `client/src/lib/numero-input.ts` está sem uso nas telas e foi mantido (decisão 11 do dono: código sem uso fica).
- E-mail: REUSE `sendEmail`, `escapeHtml`, `ocultarSegredosDoLog`, estilo dos modelos de conta; CREATE `server/troca-email.ts`
  (nada parecido existia; o token do definir-senha fica em claro em `users`, então não serviu de molde para o hash).
- Template: ADAPT `salvarTemplate` com o mesmo upsert por slug já usado em `centralVendas` (textos `cv-*`).
- Página de confirmação: ADAPT do layout de `DefinirSenha.tsx`.

## Testes
- (a) Automáticos (TZ=UTC, um arquivo por vez): `server/e34-c1.test.ts` 21/21; `numero-mascara` 36/36;
  `numero-input` 19/19; `numero-input-componente` 5/5; `dolores/correcoes-e3-r2` 25/25; `schema-migracoes` 13/13;
  `auditoria-seguranca-s1` 18/18; `auditoria-seguranca-s5` 29/29; `central-vendas-painel` 6/6; `whatsapp-business` 8/8;
  `mcmv-rules-reminder` 4/4; `ycloud/*` (c72, qa-c72, c73, qa-c71, qa, ycloud) todos verdes; `dolores/s6a-fila-cron`,
  `dolores/c4-horario-relatorio`, `consulta-cadastral-qa`, `fiscal/s7-qa` verdes. `npx tsc --noEmit -p .` sem erros.
  (O repositório não tem script `lint`.)
- (b) Manuais: nenhum (sem navegador nesta sessão).
- (c) Pendentes em produção: aplicar a 0182; digitar "45.000,00" num campo de dinheiro no celular e no computador;
  trocar o e-mail em "Meu perfil" e abrir o link recebido; editar um template padrão na Central › Templates; conferir
  o próximo lembrete MCMV às 08h.

## Change Log
- 05/12/2026 — @dev (Dex): implementação dos itens 6, 8, 10 e 12; migração 0183 criada (não aplicada). Status → InReview.

## QA Results

**Portão 1 (05/12/2026): FAIL.**
- I-1: o limite de 1 minuto se contornava cancelando o pedido, e a checagem de "e-mail em uso" não tinha limite.
- I-2: um envio que falhava deixava o pedido gravado, e "salvar de novo" dizia que tinha enviado.
- Menores: M-1 a M-7.

**Correção (`server/troca-email.ts`).**
- I-1:
  - Teto por conta guardado fora do pedido (contador do login, `auth_login_tentativas`): 5 por hora e 10 por dia.
  - O teto vale antes da checagem de "e-mail em uso".
  - Teto por destinatário: 3 por dia.
- I-2: se o envio falha ou lança erro, o pedido é apagado e o retorno é `emailEnviado: false`.
- M-1: a troca zera o link de definir senha.
- M-2: a unicidade do e-mail é conferida dentro do próprio UPDATE.
- Testes novos em `server/e34-c1.test.ts`. Resultado: 25/25.

**Portão 2: PASS** (ressalvas R-1: a corrida de M-2 fica só reduzida — índice único depende do dono; R-2: teto por destinatário pode atrasar o dono real do endereço em 24 h).

**Revisão automática do PR #373 (corrigido):**
- P1: o pedido guarda a versão da sessão (migração 0184, aplicada); se as sessões caírem depois do pedido (senha redefinida, conta desativada), o link deixa de valer.
- P2: com troca pendente, o campo de e-mail do perfil mostra o endereço pedido; salvar outro campo não cancela a troca.
- P2: colar só dígitos depois do ponto pendente mantém os zeros ("45." + "000" = 45.000).

**Ficam como pendência registrada:**
- M-3: openId derivado do e-mail antigo.
- M-4: reautenticação para trocar o e-mail.
- M-5: o perfil não é salvo quando o teto bloqueia.
- M-6: colar "000" depois do ponto pendente, e "1.500.25" visual durante a digitação.
- M-7: duas abas ao mesmo tempo; o teto já limita.
