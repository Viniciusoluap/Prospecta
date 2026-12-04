# S-5 — Segurança restante (A5–A9)

**Status:** Done · Epic: EPIC-033 · Branch de trabalho: `wip-s5` (worktree local; sem push)
**Decisões do dono aplicadas:** CLAUDE.md › "EPIC-033", itens 5 (empreiteiro), 6 (criar obra), 7 (painel e corretores) e 8 (termo).
**Achados da auditoria:** `relatorios/04-seguranca-permissoes.md` — SEG-05 a SEG-17.

## Critérios de aceite

### A5 — Empreiteiro só a própria obra (SEG-06, decisão 5)
- [x] `obraFinanceiro.listarInvestidores` devolve lista vazia ao empreiteiro (sem documento, telefone ou e-mail de investidor).
- [x] `obraFinanceiro.listarEmpreiteiros` devolve ao empreiteiro só ele mesmo (nada de nome/e-mail de outros empreiteiros).
- [x] `obraFinanceiro.resumo` da obra dele: investidores sem nome e sem id real ("Investidor", id negativo); percentuais
      mantidos para a Base/Lucro do Empreiteiro continuarem certos. A tela do empreiteiro não mostra o bloco de investidores,
      só o total.
- [x] Admin e colaborador com Obras continuam vendo tudo; colaborador sem Obras, corretor, cliente e anônimo recusados.

### A6 — Imóveis públicos (SEG-05)
- [x] `imoveis.getById` / `getBySlug`: sem login (ou sem o módulo Imóveis) só imóvel com `publicadoSite = true` (mesmo
      critério de `imoveis.list`); o restante responde "não encontrado" (não confirma que o id existe).
- [x] Logado com o módulo Imóveis (admin, colaborador com o módulo) vê como antes.

### A7 — Formulários públicos e termo de consentimento (SEG-07, SEG-08, decisão 8)
- [x] `budgetRequests.create` e `leads.createPublic`: no máximo 5 envios por IP por hora (429 com frase clara).
- [x] E-mail de confirmação do orçamento: no máximo 2 por destinatário por dia (acima disso o pedido é gravado e a equipe
      avisada, mas o e-mail não sai). Aviso à equipe: no máximo 60 por hora.
- [x] `userId` mandado pelo público é ignorado; o orçamento fica com o id da sessão (ou sem dono).
- [x] Contador no banco reaproveitando a tabela `auth_login_tentativas` (0177, já aplicada) com chaves de prefixo próprio
      (`form-ip:`, `form-dest:`, `form-equipe`, `setup-ip:`, `setup-geral`, sempre SHA-256) e janela por chave.
      **Sem migração nova** (não colide com a numeração da S-4).
- [x] Termo exigido NO SERVIDOR: toda rota logada do tRPC (`protectedProcedure` e `adminProcedure`) recusa com FORBIDDEN
      ("Para continuar, leia e aceite o termo de consentimento.") quem precisa aceitar; livres só `auth.me`, `auth.logout`,
      `consentimento.minhaSituacao`, `consentimento.aceitar`, `consentimento.meuConsentimento`.
- [x] Vale para a conta criada pelo admin já com senha (`portal.admin.provisionAccess`, `/api/auth/setup-admin`).
- [x] "Pedir o aceite no próximo login" LIGADO por padrão no código (`pedirAceiteNoLogin`): quem já tem senha e não aceitou a
      versão vigente vê o termo no próximo acesso. Desligar só em emergência com `CONSENTIMENTO_PEDIR_NO_LOGIN=0`.
- [x] Aceite continua com caixa desmarcada, link para o termo completo, versão conferida e registro (quem, quando, versão,
      canal "login"). Depois do aceite a tela refaz todas as consultas.
- [x] Falha do banco ao conferir o termo recusa (nunca libera). Cache de 60 s só do "já aceitou", limpo no aceite e na retirada.

### A8 — JWT_SECRET e setup-admin (SEG-09, SEG-10)
- [x] Sem o texto fixo "change-me-in-production". Produção sem `JWT_SECRET` não sobe (Vercel: `VERCEL_ENV=production`;
      fora da Vercel: `NODE_ENV=production`). Pré-visualização/local/teste sem a variável: segredo aleatório do processo.
- [x] `/api/auth/setup-admin`: token conferido em tempo constante; 5 tentativas por IP e 20 no total por hora (429);
      e-mail existente só vira admin com `"confirmarPromocao": true` (senão 409), e nesse caso as sessões antigas caem
      (`sessionVersion + 1`); resposta sem e-mail nem detalhe de erro.

### A9 — Webhook, cron, erros, CSP, obra, painel e corretores (SEG-11 a SEG-17, decisões 6 e 7)
- [x] Webhook do WhatsApp Business/Meta (`/api/whatsapp/webhook`): sem `WHATSAPP_WEBHOOK_SECRET` recusa (401) e não aplica nada.
- [x] Cron `/api/cron/mcmv-reminder`: usa `cronAutorizado` (sem `CRON_SECRET` recusa sempre; tempo constante).
- [x] `/api/health` responde "Banco indisponível" (detalhe só no log); nenhuma resposta de `api/index.ts` leva `detail`.
- [x] Cabeçalhos em `vercel.json` (todas as rotas), em modo compatível:
      - aplicado: `Content-Security-Policy: frame-ancestors 'self'; base-uri 'self'` (`object-src 'none'` foi para o
        Report-Only no portão de QA: aplicado, bloqueava o leitor de PDF do Chrome nas prévias em `blob:`),
        `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`;
      - só observação (`Content-Security-Policy-Report-Only`, não bloqueia nada): `default-src 'self'`; scripts do próprio
        site + inline/eval + blob (three.js/maplibre) + vercel.live; estilos inline + Google Fonts; fontes Google Fonts/data;
        imagens e mídia de qualquer https/data/blob (Blob da Vercel, mapas, YouTube); conexões https/wss (mapas, Overpass,
        IBGE, ArcGIS, Mapbox); iframes do próprio site, blob/data, YouTube, Google Maps, vercel.live e Blob da Vercel;
        workers blob; `object-src 'none'`; `form-action 'self'`.
- [x] `construction.createProject`: só admin e colaborador com o módulo Obras (decisão 6).
- [x] Painel gerencial (`analytics.*` e a meta mensal): só admin ou colaborador com o módulo novo **"Painel gerencial"**
      (`painelGerencial`, marcado em Usuários e acesso). Rota `/admin/dashboard` com o mesmo módulo. Sem migração: as
      permissões são JSON; chave nova para não reativar a chave antiga "painel" gravada antes de 17/10.
- [x] `whatsapp.conexoesCorretores` (nome e WhatsApp dos corretores): só o admin (papel); a tela só pede para o admin.

### Testes
- [x] `server/auditoria-seguranca-s5.test.ts` (28 testes): por item, perfis admin, colaborador sem/com o módulo, corretor,
      empreiteiro, cliente e anônimo; PGlite para empreiteiro, termo (0127/0132) e contador (0177).

## Arquivos
server/obra-financeiro-router.ts, client/src/components/obra/FinanceiroObra.tsx, client/src/pages/AdminEditarObra.tsx,
server/routers.ts, server/_core/limite-publico.ts (novo), server/_core/login-seguro.ts, server/consentimento.ts,
server/_core/trpc.ts, client/src/components/consentimento/ConsentimentoNoLogin.tsx, server/_core/auth-utils.ts,
server/_core/setup-admin.ts (novo), api/index.ts, server/whatsapp-webhook.ts, vercel.json, shared/admin-permissions.ts,
client/src/App.tsx, server/whatsapp-router.ts, client/src/components/whatsapp/ConexaoWhatsApp.tsx,
server/auditoria-seguranca-s5.test.ts (novo), server/auth-session.test.ts, testes antigos ajustados (ver commits).

## Decisões de implementação (IDS)
- REUSE: tabela `auth_login_tentativas` e `armazemNoBanco` da S-1 (ADAPT: janela por chave); `ipDaRequisicao`;
  `cronAutorizado`; `erroParaLog`; `requireModule`/`podeUsarModulo`; regra do termo de `consentimento.ts`.
- CREATE: `limite-publico.ts` (freio dos formulários/setup) e `setup-admin.ts` (rota testável fora do `api/index.ts`).
- [AUTO-DECISION] Investidores no resumo do empreiteiro → anonimizados (não removidos), porque a Base e o Lucro dele dependem
  do percentual dos investidores; a tela dele esconde o bloco e mostra só o total.
- [AUTO-DECISION] Meta mensal do painel → mesma regra do painel (módulo próprio), não só admin; a decisão 7 fala do painel inteiro.
- [AUTO-DECISION] Fotos públicas de imóvel (`/api/imovel-foto/:id`) continuam pela regra de `reviewStatus` aprovado: os portais
  (agregador) podem usar foto de imóvel aprovado que não está no site. Pendência registrada abaixo.

## Riscos para o QA (o que pode afetar a produção)
1. **Termo ligado + exigido no servidor**: no próximo acesso, TODA conta sem o aceite da versão vigente (inclusive o admin e
   quem aceitou versão anterior) fica travada até aceitar no modal. Integrações que usam sessão de usuário (nenhuma hoje: Dolores,
   crons e webhooks não passam pelo tRPC logado) não são afetadas. Rotas REST com sessão (fotos, documentos, mídia) não têm a trava
   (pendência). Emergência: `CONSENTIMENTO_PEDIR_NO_LOGIN=0` volta a pedir só a conta nova e a quem retirou.
2. **JWT_SECRET**: se faltar na produção, o servidor não sobe (todas as rotas /api dão erro). Evidência pelo código de que a
   produção usa exatamente `JWT_SECRET`: o cofre das chaves (`secret-vault.ts`) decifra a chave da Anthropic e da YCloud com ela,
   e o aviso da Dolores (`/api/dolores/whatsapp`) responde 503 sem ela — e ambos funcionam em produção (auditoria de 04/12:
   chamadas ao modelo saindo). Mesmo assim, o dono deve conferir (passo a passo abaixo). Na Vercel o build roda
   `vitest server/auth-session.test.ts`, que importa `auth-utils.ts`: sem a variável no ambiente de produção, o build falha
   antes de publicar (melhor que publicar quebrado).
3. **CSP**: o que bloqueia de fato é só `frame-ancestors 'self'` (o site não pode ser embutido em outro domínio, inclusive a
   maquete pública) e `base-uri 'self'`. A política completa está em Report-Only: conferir o console do
   navegador em produção (site, painel, maquete, mapas, e-mails) antes de passar a aplicá-la.
4. **Webhook da Meta**: se `WHATSAPP_WEBHOOK_SECRET` não estiver na Vercel, avisos de entrega/leitura nesse endereço passam a ser
   recusados (a Central usa a Evolution em `/api/whatsapp/evolution-webhook`, que não muda).
5. **Painel gerencial**: colaborador que hoje abre `/admin/dashboard` perde o acesso até o admin marcar o módulo novo.
6. **Formulários**: 5 envios por IP por hora — redes compartilhadas (mesmo IP) podem bater o limite em campanha.

## O que depende do dono
**Conferir que `JWT_SECRET` existe na produção (sem ler o valor):**
1. Abra https://vercel.com/viniciusoluaps-projects/site-prospecta/settings/environment-variables
2. No campo de busca da lista ("Search…"), digite `JWT_SECRET`.
3. Confira que aparece uma linha `JWT_SECRET` com o ambiente **Production** marcado. Não precisa clicar em "Reveal".
4. Faça o mesmo com `CRON_SECRET` (os crons já dependem dele) e `WHATSAPP_WEBHOOK_SECRET`.
5. Resultado esperado: `JWT_SECRET` e `CRON_SECRET` existem em Production. Se `WHATSAPP_WEBHOOK_SECRET` não existir, nada a
   fazer agora (o endereço apenas recusa avisos sem assinatura). Se `JWT_SECRET` NÃO existir, não publique esta etapa e avise.

**Liberar o Painel gerencial a um colaborador (se quiser):**
1. Abra https://prospectaconstrucoes.com/admin/configuracoes
2. Na lista de usuários, clique no colaborador.
3. Em "Módulos liberados", marque **Painel gerencial** e clique em **Salvar**.
4. Resultado: ele volta a abrir `/admin/dashboard`.

## Pendências (fora desta story)
- Trava do termo nas rotas REST com sessão (fotos de obra, documentos, mídia do WhatsApp) — hoje só o tRPC.
- `/api/imovel-foto/:id`: foto de imóvel aprovado e não publicado no site continua pública (portais).
- Aplicar a CSP completa (sair do Report-Only) depois de conferir o console em produção.
- Demais pontos onde colaborador vê nome de corretor (CRM, obra) não entram na decisão 7 como escrita; confirmar com o dono se valem.

## Testes
- (a) Automáticos: `TZ=UTC npx vitest run server/auditoria-seguranca-s5.test.ts` (28/28) e regressão (ver relatório do @dev).
- (b) Manuais: nenhum em navegador nesta etapa.
- (c) Pendentes em produção: login de conta antiga mostra o termo e só libera depois do aceite; formulário do site com 6 envios
  seguidos; `/api/health`; cabeçalhos em `curl -I https://prospectaconstrucoes.com/`; painel por colaborador sem o módulo.

## QA Results

**Portão de QA — @qa (Quinn), 04/12/2026 — Decisão: CONCERNS (aprovado para publicar) → Done**

Revisado o diff `origin/main...HEAD` (commit 2130f4a4) item por item contra SEG-05 a SEG-17 e as decisões 5–8 do dono. Nada
ficou pela metade depois do reinício: os 26 arquivos batem com a lista da story; o commit "wip" só trouxe story, EPIC e testes.

**Corrigido no portão (commit do QA):**
1. ALTO — `vercel.json`: `object-src 'none'` APLICADO vale para a página do painel e é herdado pelos PDFs em `blob:` (prévia
   da proposta do terreno em iframe e "Abrir em nova aba"); o leitor de PDF do Chrome é um plugin e seria recusado
   ("Refused to load plugin data … object-src 'none'"). Também chegaria às respostas de PDF de `/api` mostradas em iframe na
   Central. Saiu do cabeçalho aplicado e ficou só no Report-Only (o aplicado agora é `frame-ancestors 'self'; base-uri 'self'`
   + `X-Frame-Options: SAMEORIGIN`). Teste em `auditoria-seguranca-s5.test.ts` trava isso.
2. ALTO (testes vermelhos) — `server/admin-permissions.test.ts` não acompanhou o módulo novo nem a decisão 7 (2 falhas).
   Expectativas atualizadas: lista com `painelGerencial`; colaborador sem o módulo NÃO abre `analytics.*`, com o módulo abre.
3. BAIXO — `auth-utils.ts`: o `JWT_SECRET` era usado com `trim()`, diferente de antes e de `ENV.cookieSecret`; se o valor da
   Vercel tiver espaço/quebra no fim, todas as sessões cairiam. Agora o valor é usado como está (o `trim` só decide se existe).

**Conferido (sem defeito):**
- Termo no servidor: `requireUser` e `adminProcedure` chamam `exigirTermoNoServidor`; livres só `auth.me`, `auth.logout`
  (os dois são públicos de qualquer forma), `consentimento.minhaSituacao/aceitar/meuConsentimento`. O aceite e o "Sair" do
  modal funcionam (rota livre + `/api/auth/logout` Express). Falha de banco → INTERNAL (não libera); cache só do "já aceitou",
  limpo no aceite e nas duas retiradas. Modal montado em todas as áreas logadas (admin, portal, corretor, empreiteiro). Nenhum
  `createCaller` em produção. Atalho de teste só com `VITEST` + `PROSPECTA_TESTE_TERMO_ACEITO=1` (vitest.config).
- JWT: produção (Vercel `VERCEL_ENV=production`; fora, `NODE_ENV=production`) sem a variável lança no carregamento; preview e
  local usam segredo aleatório só quando a variável falta (na Vercel ela existe nos três ambientes). Nenhum outro ponto usa o
  texto fixo antigo.
- Webhook `/api/whatsapp/webhook`: porte do Santa Fé (PR #308 já dizia "avaliar se deve ir para produção"). A Evolution usa
  `/api/whatsapp/evolution-webhook` (`URL_WEBHOOK_EVOLUTION`) e a YCloud `/api/ycloud/webhook`; nada do sistema registra esse
  endereço. Recusar tudo sem o segredo não afeta função ativa.
- Formulários/setup: chaves `form-ip:`/`form-dest:`/`setup-ip:` são SHA-256 (sem dado pessoal), `form-equipe`/`setup-geral`
  fixas; IP por `ipDaRequisicao` (só `VERCEL` ou `TRUST_PROXY=1` confiam em cabeçalho); sem migração nova; `userId` do público
  ignorado. Setup: token em tempo constante, 409 sem `confirmarPromocao`, `sessionVersion + 1` na promoção, resposta sem e-mail.
- Empreiteiro: `listarInvestidores` vazio, `listarEmpreiteiros` só ele, `resumo` com investidores anônimos (percentuais e lucro
  mantidos → Base/Lucro do Empreiteiro iguais); ele não alcança `salvarInvestidores`/`salvarValores` (`PROCEDIMENTOS_DO_EMPREITEIRO`).
- Imóveis: `getById`/`getBySlug` devolvem não publicado só a quem tem o módulo; as telas que usam são `/admin/imoveis/*`
  (módulo Imóveis) e a pública por slug.
- Criar obra (`requireModule obras`), painel (`painelGerencial` em `analytics.*`, rota `/admin/dashboard`; o módulo aparece nos
  checkboxes de Usuários e acesso, que listam `ADMIN_MODULES`) e `conexoesCorretores` só admin (servidor + tela).

**Preocupações registradas (não bloqueiam):**
- MÉDIO — Rotas REST com sessão (`api/index.ts`: fotos de obra, mídia do WhatsApp, documentos de usuário/projeto, PCI, logotipo,
  central de vendas) não exigem o termo; quem não aceitou e já sabe um endereço ainda lê/envia por elas. Já está nas pendências;
  recomendo uma story curta com um middleware Express único. A ponte da Dolores e os webhooks não usam sessão (não precisam).
- BAIXO — O contador `setup-geral` (20/h) conta antes do token: alguém de fora pode deixar a rota de emergência ocupada por até
  1 hora. Aceitável para rota que só existe com `ADMIN_SETUP_TOKEN`.
- NOTA — `frame-ancestors 'self'` impede embutir a maquete pública em site de terceiro; não há uso disso no código nem nas stories.

**Testes do portão:** `npx tsc --noEmit -p .` OK. Com `TZ=UTC`: auditoria-seguranca-s5 + consentimento + auth-session +
admin-permissions + perfis-acesso + rbac + rbac-legacy-migration + obra-financeiro-router + imoveis-obra-reconciliacao +
whatsapp-* (16 arquivos, 195 testes; 2 falhas do admin-permissions corrigidas, depois 43/43 nos três arquivos tocados);
portal-empreiteiro + auditoria-seguranca-s1 (26/26); admin-workflows, api-rotas-producao, imports-esm, relatorios,
tests/construction, integracoes-*, ycloud/, fiscal (307/308 — a falha é tempo limite de 5 s ao importar o schema; com tempo
maior 7/7, também falha sem as mudanças); 25 suítes da Dolores que citam as rotas tocadas (492/493 — a falha é a anterior
`e8-respostas-e-custo` "preços por modelo e cotação", mês fixo 2026-11, fora do escopo). A suíte inteira não fechou em
28 min nesta máquina (memória); os arquivos tocados e os que citam as rotas mudadas foram rodados.

**Para o dono depois de publicar (passo a passo na seção "O que depende do dono"):** conferir o console do navegador na
prévia de PDF da proposta e na Central (Report-Only só avisa); colaboradores que usavam o Painel gerencial precisam do módulo
marcado; no próximo acesso todos (inclusive o admin) aceitam o termo uma vez.
