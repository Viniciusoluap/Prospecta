# S-5b — Termo de consentimento também nas rotas REST com sessão

**Status:** Done (QA PASS) · Epic: EPIC-033 · Branch de trabalho: `wip-s5b` (worktree local; sem push)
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

## QA Results

**Portão de QA (@qa, Quinn) — 04/12/2026 — commit revisado `4f758a4d` — Veredito: PASS**

Rotas sob os prefixos (todas exigem sessão; nenhuma é pública nem usa token próprio):
- `/obras/`: `POST /obras/:id/fotos`, `GET|POST /obras/:id/pci`, `GET /obras/medicoes/:id/arquivo.pdf`,
  `POST /obras/medicoes/:id/drive`, `GET /obras/:id/pci-geradas/:id/(planilha|pdf)`.
- `/obra-foto/:id`, `/whatsapp/midia/:id`, `POST /projetos/:id/documentos`, `GET /usuarios/:id/documentos/:doc`,
  `POST /pci-modelos`, `GET /pci-modelos/:id/arquivo`.
- `/google-drive/conectar` e `/google-drive/callback` (só admin pela sessão; o callback depende do cookie da sessão, então
  admin que aceitou passa normalmente).
- `/incorporacao/camadas-terreno`, `/incorporacao/mapa-base`, `/incorporacao/logo/:id[/original]`.
- Fora dos prefixos e corretamente fora da trava: webhooks (WhatsApp, YCloud, Asaas, Pluggy, Evolution), crons, health,
  login/logout/setup-admin, Central de Vendas (token), ponte e WhatsApp da Dolores (segredo próprio), tRPC (trava própria).
  Maquete pública e formulários públicos não são REST: não passam por esta trava. `/imovel-foto` tratada dentro da rota.
- Cobertura: todos os routers Express montados em `api/index.ts` e `server/_core/index.ts` foram conferidos; nenhum
  outro ponto REST lê a sessão (`getTokenFromRequest`/`verifySessionToken` só nesses arquivos).

Desvio de prefixo: teste exploratório com Express 4.21.2 real (mesma montagem de `api/index.ts`, 18 padrões de rota,
21 caminhos-base × 16 variantes × 4 prefixos = 1.344 requisições: maiúsculas, `//`, `%2F`, `%6F`, `/x/..`, `/./`, barra
final, `;`, `%00`, `/API`, `/api//`): 712 casaram alguma rota e em 0 delas a trava deixou de agir. O middleware usa o
mesmo `req.path` que o roteador usa para casar a rota.

Achados (nenhum bloqueante):
1. BAIXA (UX) — `server/consentimento-rest.ts:72-80`: em `/google-drive/conectar|callback` (navegação de página) quem
   não aceitou recebe JSON 403 em vez do redirecionamento para `/admin/integracoes`. Só afeta admin sem aceite, que já
   está travado em todo o tRPC; aceitável.
2. BAIXA (custo) — `server/consentimento-rest.ts:62-70`: uma leitura extra de usuário por requisição nesses caminhos
   (a rota lê de novo). O "já aceitou" fica em cache; dá para guardar o usuário em `res.locals` e reaproveitar nas rotas
   numa melhoria futura. Não exigido.
3. BAIXA (pré-existente) — `server/routes/obra-fotos.ts:130`: `Cache-Control: private, max-age=86400` deixa a foto no
   cache do navegador de quem depois retira o consentimento. Fora do escopo.

Sem sessão → segue para a rota (401 de sempre); token inválido → idem; falha do banco → 500 (nunca libera);
interruptor `CONSENTIMENTO_PEDIR_NO_LOGIN` igual ao tRPC (mesma função); resposta e log sem dado pessoal.

Testes (TZ=UTC):
- `npx tsc --noEmit -p .` → sem erros.
- `consentimento-rest`, `auditoria-seguranca-s5`, `consentimento`, `api-rotas-producao` → 4 arquivos, 83/83.
- `obra-fotos`, `projeto-documentos`, `pci-gerador`, `pci-gerador-db`, `imports-esm` → 5 arquivos, 31/31.
- `incorporacao-logotipo`, `geo-camadas-terreno`, `geo-camadas-terreno-resiliencia`, `google-drive-oauth`,
  `google-drive-oauth-prazo`, `portal-empreiteiro`, `central-vendas-logyca`, `central-vendas-entrada` → 95/98; as 3 falhas
  são de `central-vendas-entrada` ("mensagem de número novo no WhatsApp") e falham igual na `origin/main` (`0628cb85`):
  pré-existentes, fora desta story.
- Pendente em produção: foto de obra com conta sem aceite (403) e com aceite (foto).
