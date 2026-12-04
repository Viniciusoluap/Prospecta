# S-5b — Termo de consentimento também nas rotas REST com sessão

**Status:** InReview · Epic: EPIC-033 · Branch de trabalho: `wip-s5b` (worktree local; sem push)
**Origem:** portão de QA da S-5 (CONCERNS, média): as rotas REST Express montadas em `api/index.ts` autenticavam pela
sessão mas não exigiam o termo. **Decisão do dono aplicada:** CLAUDE.md › "EPIC-033", item 8 (termo exigido no servidor
e ligado para quem já tem senha).

## Critérios de aceite
- [x] Uma trava só (`exigirTermoNasRotasRest`, `server/consentimento-rest.ts`) que reaproveita `exigirTermoNoServidor`
      do tRPC: mesmo cache, mesmo interruptor `CONSENTIMENTO_PEDIR_NO_LOGIN`, falha do banco recusa (500, nunca libera).
- [x] Montada ANTES das rotas REST de sessão na Vercel (`api/index.ts`) e no servidor local (`server/_core/index.ts`).
      Não havia helper comum de sessão (cada rota tem o seu `usuarioDaSessao`); por isso é um middleware que só age nos
      caminhos dessas rotas (`/obras/`, `/obra-foto/`, `/whatsapp/midia/`, `/projetos/`, `/usuarios/`, `/pci-modelos`,
      `/google-drive/`, `/incorporacao/`, sem diferença de maiúsculas) E só quando a requisição traz sessão válida.
- [x] Logado sem aceite → 403 `{ error: MENSAGEM_TERMO_PENDENTE, code: "FORBIDDEN" }` (a mesma mensagem e código do tRPC),
      sem dado pessoal.
- [x] Sem sessão (ou sessão inválida) → segue para a rota, que responde o mesmo 401 de antes.
- [x] Fora da trava: webhooks (Asaas, Pluggy, Evolution, YCloud, WhatsApp), crons, ponte e WhatsApp da Dolores, entrada
      da Central de Vendas (token próprio), tRPC (já travado no próprio tRPC, com as rotas livres `auth.me`/`logout`/termo)
      e rotas públicas.
- [x] Foto de imóvel (`/imovel-foto/:id`): a aprovada continua pública; a não aprovada só sai para quem aceitou o termo
      (verificação dentro da rota, no ramo que usa a sessão).

## Testes
- Automáticos (`TZ=UTC`): `server/consentimento-rest.test.ts` (Express real + rotas reais de fotos da obra e mídia do
  WhatsApp): sem aceite → 403; com aceite → segue; sem sessão / sessão inválida → 401 inalterado; webhooks, ponte,
  Dolores WhatsApp, Central de Vendas, tRPC e cron não afetados; interruptor desligado → conta antiga segue e quem retirou
  continua travado; falha do banco → 500; trava montada antes das rotas nos dois servidores.
- Regressão: `auditoria-seguranca-s5`, `consentimento`, `api-rotas-producao`, `imports-esm`, `obra-fotos`,
  `projeto-documentos`, `incorporacao-logotipo`, `geo-camadas-terreno*`, `central-vendas-logyca`, `projetos-*`,
  `pci-gerador*`, `portal-empreiteiro`, `whatsapp-noite`, `dolores/ponte`, `dolores/whatsapp`, `medicao-pci-edicao-db`,
  `pci-s09-db`. `central-vendas-entrada` tem 3 falhas que já existiam antes desta mudança (mesmo resultado sem ela; parte
  da entrada pelo WhatsApp, fora destas rotas).
- Pendente de validação em produção: abrir uma foto de obra logado com conta que ainda não aceitou (espera-se 403) e com
  conta que aceitou (espera-se a foto).

## File List
- `server/consentimento-rest.ts` (novo)
- `server/consentimento-rest.test.ts` (novo)
- `api/index.ts`
- `server/_core/index.ts`
- `server/routes/imovel-fotos.ts`
- `docs/stories/epics/epic-033-auditoria-04-12/S-5b-termo-nas-rotas-rest.md` (novo)
- `docs/stories/epics/epic-033-auditoria-04-12/EPIC.md`
