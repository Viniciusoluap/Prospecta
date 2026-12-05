# C-2 — Segurança: Content-Security-Policy aplicada de vez (item 14)

**Status:** Ready for Review · Epic: EPIC-034 · Branch de trabalho: `wip-c2` (worktree local; sem push)
**Decisão do dono aplicada:** "aplicar CSP de vez, depois de conferir site, painel, maquete, mapas e PDF".
**Investigação de origem:** política proposta e motivo de cada origem levantados em leitura do código, do build e das
páginas públicas (05/12/2026); resumida na tabela "Origens permitidas" abaixo.

## Critérios de aceite
- [x] `vercel.json`: uma única `Content-Security-Policy` aplicada a todas as rotas; a entrada antiga (só
      `frame-ancestors`/`base-uri`) e a `Content-Security-Policy-Report-Only` saíram. `X-Frame-Options: SAMEORIGIN`,
      `nosniff` e `Referrer-Policy` continuam. O bloco `/maquete/(.*)` só tem `X-Robots-Tag` (sem CSP própria) e herda a geral.
- [x] `script-src` sem `'unsafe-inline'`, sem `'unsafe-eval'` e sem `blob:`; só `'self'`, `'wasm-unsafe-eval'` (WebAssembly do
      pdf.worker) e `https://vercel.live` (barra das prévias). Um script injetado (inline, atributo `onclick`, `eval`,
      `new Function`, script externo) não roda.
- [x] `connect-src` sem curinga `https:`/`wss:`: só o próprio site, mapas (Esri/arcgis, Mapbox, OpenStreetMap), IBGE e a
      barra da prévia (vercel.live, pusher).
- [x] `frame-src` inclui `https://connect.pluggy.ai` (antes faltava; a conexão bancária quebraria) e `youtube-nocookie`.
- [x] `object-src 'none'`, `frame-ancestors 'self'`, `base-uri 'self'`, `form-action 'self'`, `worker-src 'self' blob:`.
- [x] O zod 4 roda sem JIT (`z.config({ jitless: true })`) num módulo que é o PRIMEIRO import de `main.tsx`: o zod decide
      no momento em que cada `z.object()` é criado, e os módulos do app criam esquemas ao carregar. Sem isso, toda página
      gerava uma violação `script-src eval` (inofensiva, mas sujava o console).
- [x] Verificação real no navegador com a política aplicada (abaixo): nenhuma violação nas páginas do app; as origens que o
      app usa passam e as estranhas são bloqueadas.
- [x] Teste automático que trava a política (`server/auditoria-seguranca-s5.test.ts`, teste que afirmava o modo de
      observação foi atualizado).

## Política final (vercel.json)

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://vercel.live; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://vercel.live; font-src 'self' data: https://fonts.gstatic.com https://vercel.live https://assets.vercel.com; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; connect-src 'self' https://server.arcgisonline.com https://api.mapbox.com https://tile.openstreetmap.org https://servicodados.ibge.gov.br https://vercel.live wss://ws-us3.pusher.com; frame-src 'self' blob: data: https://www.youtube.com https://www.youtube-nocookie.com https://www.google.com https://maps.google.com https://connect.pluggy.ai https://vercel.live https://*.public.blob.vercel-storage.com; worker-src 'self' blob:; child-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'
```

### Origens permitidas (resumo)
| Diretiva | Origem | Para quê |
|---|---|---|
| script | `'self'`, `'wasm-unsafe-eval'`, vercel.live | bundle do Vite; WebAssembly do pdf.worker; barra da prévia |
| style | `'self'`, `'unsafe-inline'`, fonts.googleapis.com | estilos inline do React/Radix/maplibre/Pluggy; Poppins |
| img / media | `'self'`, `data:`, `blob:`, `https:` | fotos de imóveis e avatares no armazenamento externo, capas do YouTube, Unsplash, mídia da Central |
| connect | arcgis, api.mapbox.com, tile.openstreetmap.org, servicodados.ibge.gov.br | mapas (Incorporação, Mapa operacional) e IBGE (Mercado) |
| frame | YouTube, Google Maps, connect.pluggy.ai, `blob:`, armazenamento Vercel Blob | vídeos da home, mapa do imóvel, conexão bancária, prévia de PDF |
| worker | `'self'`, `blob:` | pdf.worker, massa.worker, worker do maplibre (criado por blob) |

### Decisão sobre `object-src 'none'` (achado anterior do QA da S-5)
O QA da S-5 tinha deixado `object-src 'none'` só no Report-Only por receio de bloquear o leitor de PDF do Chrome na prévia
em `blob:` (o documento blob herda a CSP de quem o criou). Conferido agora no Chromium completo (com o leitor de PDF):
PDF gerado com jsPDF, aberto por `blob:` num iframe e em aba nova, **abre e desenha igual com e sem a CSP** (mesma estrutura
de quadros do leitor e mesmas capturas de tela). Por isso `object-src 'none'` fica aplicado. Safari/iPad não pôde ser
testado aqui: está na lista de conferência em produção (item 7).

## Verificação no navegador (Playwright Chromium, política APLICADA)
Build (`vite build` em pasta temporária fora do repositório) servido por um servidor Node local que manda exatamente os
cabeçalhos do `vercel.json` e faz o fallback SPA. Ouvinte de `securitypolicyviolation` em todas as páginas. Rodado com o
Chromium headless padrão e com o Chromium completo: mesmo resultado.

**Páginas (0 violações em todas, depois do ajuste do zod; antes havia 1 `script-src eval` do zod por página):**
- Públicas: `/` (3 iframes do YouTube, capas, Unsplash, Google Fonts), `/imoveis`, `/contato`, `/simulador`, `/servicos`,
  `/sobre`, `/login`, `/maquete-demo/lote4-qd18#planta`, `/maquete-demo/lote4-qd18#geral` (canvas 3D renderizado),
  `/maquete/<código inválido>`.
- Internas, com `auth.me` simulado (admin fictício "Admin Teste", admin@exemplo.test; demais consultas vazias/erro):
  `/admin/mapa` (mapa maplibre montado, worker por blob, pediu tiles a `server.arcgisonline.com` sem violação),
  `/admin/incorporacao`, `/admin/bpo`, `/admin/juridico`, `/admin/whatsapp`, `/admin/maquete-3d`, `/admin/emails`,
  `/admin/configuracoes`. `/admin/incorporacao/1` ficou em "Carregando..." (sem dados locais); o mapa da Incorporação usa o
  mesmo maplibre e as mesmas origens, cobertas pelos testes por origem abaixo.

**Por origem (`page.evaluate` numa página do app):**
- Permitidos, sem violação: fetch a arcgis, Mapbox, OSM, IBGE (respondeu), vercel.live, `/api` do próprio site; WebSocket
  `wss://ws-us3.pusher.com`; iframe de connect.pluggy.ai, YouTube, youtube-nocookie, Google Maps, `blob:` (PDF),
  `*.public.blob.vercel-storage.com`, `/api/whatsapp/midia`; imagens do YouTube, Unsplash, `data:`, `blob:`; worker por
  `blob:`, pdf.worker do build (módulo); WebAssembly na página e dentro de worker; **pdf.js do próprio build** (chunk + worker)
  leu e desenhou um PDF de teste gerado com jsPDF (1 página, texto extraído); `<style>` inline; CSS do Google Fonts.
- Bloqueados pela CSP (como deve): fetch a `https://exemplo-malicioso.test` e a `https://api.pluggy.ai` (o navegador só
  abre o iframe do Pluggy; a API é chamada pelo servidor); WebSocket para origem estranha; iframe de origem estranha; imagem
  `http:` sem TLS; script inline injetado (`script-src-elem`), atributo `onclick` (`script-src-attr`), `eval` e
  `new Function` (EvalError), script externo; `<object>`; `form` para fora (`form-action`); `<base>` externo (`base-uri`).
- `frame-ancestors`: outra origem local tentando embutir `/login` recebeu a página de erro do navegador (bloqueado).

## Testes
- (a) Automáticos:
  - `TZ=UTC npx vitest run server/auditoria-seguranca-s5.test.ts` — 30/30 (inclui o teste da CSP aplicada: uma única CSP,
    sem Report-Only, sem `'unsafe-inline'`/`'unsafe-eval'`/`blob:` em script-src, connect-src sem curinga e só origens
    explícitas, frame-src com connect.pluggy.ai, object-src `'none'`, frame-ancestors `'self'`; e o teste de que o primeiro
    import de `main.tsx` é o módulo do zod sem JIT).
  - `npx tsc --noEmit -p .` — sem erros. O projeto não tem script `lint`.
  - Playwright com a política aplicada (descrito acima; scripts de verificação ficaram fora do repositório).
- (b) Manuais: nenhum além da verificação automatizada no navegador.
- (c) Pendentes de validação em produção (com login real, DevTools › Console, procurar "Content Security Policy"):
  1. Incorporação › Estudo › Terreno e Estudo de Massa: satélite, botão Ruas (OSM), camadas e worker do maplibre.
  2. Admin › Mapa operacional com marcadores reais.
  3. Admin › Integrações › Mapbox: satélite do Mapbox com token salvo.
  4. Incorporação › Mercado: consulta ao IBGE.
  5. Jurídico › assinador / posicionar assinatura (PDF real, de preferência com imagem JPX para exercitar o wasm).
  6. Maquete 3D: editor com fundo em PDF e o link público `/maquete/<empreendimento>/<lote>` de um lote real.
  7. Incorporação › proposta de terreno › Prévia (iframe `blob:` com PDF) **também no iPad/Safari** (único navegador do
     receio do `object-src 'none'` que não deu para testar aqui) e geração de PDFs (obras, PCI, medições).
  8. BPO › Bancos › Conectar (Pluggy): o iframe connect.pluggy.ai abre e conclui.
  9. Central WhatsApp: imagem, áudio, vídeo e PDF recebidos. Observação: a rota de mídia já mandava a própria CSP
     `sandbox; default-src 'none'` antes desta mudança; se o PDF não aparecer no iframe, a causa é essa (anterior), não a nova política.
  10. Admin › E-mails (iframe `srcDoc` com sandbox): imagens externas do e-mail.
  11. Público com dados: `/imoveis/<slug>` (fotos e mapa do Google embutido) e a home (vídeos).
  12. Login do Google Drive (Admin › Integrações): volta certo.
  Se algo for bloqueado, o console mostra o domínio: acrescentá-lo à diretiva certa. Reverter em emergência: trocar o nome
  do cabeçalho para `Content-Security-Policy-Report-Only`.

## Registro de implementação (IDS)
- `vercel.json` — ADAPT (substituídas as duas entradas de CSP por uma).
- `client/src/lib/zod-sem-eval.ts` — CREATE: não havia ponto de configuração do zod no cliente; precisa ser um módulo
  separado para ser avaliado antes dos demais imports (ESM eleva os imports acima do corpo de `main.tsx`).
- `client/src/main.tsx` — ADAPT (primeiro import).
- `server/auditoria-seguranca-s5.test.ts` — ADAPT (teste da CSP de observação virou teste da CSP aplicada; não foi criado
  arquivo novo porque já havia teste afirmando a política antiga).

## File List
- `vercel.json`
- `client/src/lib/zod-sem-eval.ts` (novo)
- `client/src/main.tsx`
- `server/auditoria-seguranca-s5.test.ts`
- `docs/stories/epics/epic-034-pendencias-auditoria/C-2-seguranca.md` (novo)

## QA Results

**Portão (05/12/2026): PASS**, com achados menores. Já incorporados:
- O teste exige `script-src` exato e `frame-src` sem curinga.
- `isEvalSupported` do pdf.js: não existe mais no pdfjs-dist 6, então não foi aplicado. O efeito é só um aviso no console, sem quebra.
- Nota de reversão (abaixo).

Ficam registrados:
- `img-src https:` continua amplo, porque as fotos externas precisam dele.
- Fotos antigas com URL externa podem sumir do relatório de obra em PDF.
- Imagens `http:` sem TLS passam a ser bloqueadas.
- `vercel.live` e o Pusher também valem em produção. É o recomendado pela Vercel.

**Como reverter, se algo quebrar em produção:**
1. Mais rápido: Instant Rollback da Vercel para a publicação anterior.
2. Por código: renomear o cabeçalho para `Content-Security-Policy-Report-Only` e manter uma entrada aplicada só com
   `frame-ancestors 'self'; base-uri 'self'`.
