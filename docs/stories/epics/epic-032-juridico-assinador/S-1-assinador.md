# EPIC-032 S-1 — Assinador de PDF no Jurídico

**Status:** InReview (commit local no ramo `claude/inspiring-feynman-e8rqmc`; sem push, PR nem migração)

## Pedido do dono (30/11/2026, tela "Jurídico")

> "crie um novo botão chamado assinador, nele eu quero que você desenvolva uma forma de eu assinar contratos ou qualquer PDF
> com certificado digital que está salvo no sistema e eu posso selecionar o arquivo, selecionar o certificado que eu desejo
> utilizar, ele não vai pedir senha novamente pois já foi digitado uma vez para ele ser salvo e eu posso editar e colocar
> assinatura no PDF aonde eu quiser na primeira na segunda ou na última página dentro do PDF".

## Critérios de aceite

- [x] Botão "Assinador" no grupo "Contratos / Atendimento / Certificados digitais" (mesmo estilo; único botão novo),
      visível para quem vê "Certificados digitais" (mesma tela, mesmo acesso de admin).
- [x] Uma tela só, em passos (1. Arquivo, 2. Certificado, 3. Onde vai a assinatura, 4. Assinar e baixar), alvos de toque
      grandes para iPad.
- [x] Arquivo: só PDF, até 20 MB; arquivo que não é PDF, corrompido, sem páginas ou protegido/criptografado → mensagem clara.
- [x] Certificado: lista os A1 salvos neste navegador (nome, CPF/CNPJ, validade); o "Padrão" vem selecionado; vencido ou
      ainda não válido aparece desabilitado e com aviso; sem certificado → atalho para "Certificados digitais".
- [x] Senha: se está salva neste aparelho, não pede. Se não está (ou a salva não abre o arquivo), pede uma vez e guarda
      cifrada neste aparelho (mesmo `guardarSenha` do contrato).
- [x] Posição: prévia da página (pdf.js, já girada como no leitor); atalhos Primeira / Segunda / Última página e escolha de
      qualquer página; a marca pode ser arrastada (dedo ou mouse) e redimensionada de 60% a 160% (− / barra / +); nunca sai
      da página; trocar de página mantém a posição relativa.
- [x] A posição da tela é a do PDF final, inclusive em página girada (/Rotate 90/180/270: a marca sai "de pé"), em tamanhos
      diferentes de página e com CropBox deslocada ou valores herdados da árvore de páginas.
- [x] "Assinar e baixar": baixa `<nome original>-assinado.pdf`. Dá para assinar de novo o mesmo arquivo em outra
      página/posição ou com outro certificado; a nova assinatura é atualização incremental e não invalida a anterior.
- [x] Mesma rotina e mesmo carimbo do contrato (`assinarPdf`: PAdES B-B, SHA-256, `layoutDaMarca`) e mesmos certificados.

## Privacidade e segurança

- Tudo acontece no navegador: o PDF, a senha e a chave privada não sobem para o servidor nem vão para log, erro ou auditoria.
- Única chamada ao servidor: `juridico.montarCadeia` (a mesma do contrato), que recebe só o certificado PÚBLICO e a cadeia
  pública do A1, para incluir os intermediários ICP-Brasil no CMS. Se falhar, assina sem eles (igual ao contrato).
- Sem biblioteca nova: `@libpdf/core` (assinatura), `pkijs` e `pdfjs-dist` (prévia) já estavam no projeto.

## Decisões

- [AUTO-DECISION] Tamanho da marca em pontos (260 × 70 pt na escala 1), não em fração da página como no contrato → mesma
  aparência em retrato, paisagem e A5 (reason: marca proporcional à página ficava achatada em paisagem e pequena demais em A5).
- [AUTO-DECISION] Página inicial = última, marca no canto inferior direito (reason: lugar mais comum de assinatura).
- [AUTO-DECISION] PDF criptografado (mesmo só com senha de proprietário) é recusado (reason: assinar arquivo cifrado exige
  cifrar a revisão nova; mensagem pede uma cópia sem proteção).
- A @libpdf/core 0.5.3 lê a CropBox como x2/y2 quando a caixa não começa em 0,0 e ignora valores herdados de /Pages.
  O Assinador usa `client/src/lib/pdf-pagina.ts` (CropBox ∩ MediaBox, herança, /Rotate) e, antes de desenhar, copia para a
  página os /Resources, caixas e /Rotate herdados (sem isso o texto original perdia as fontes). O fluxo do contrato não
  muda (`girarComPagina` ausente = mesmo código de antes).
- Sem migração de banco.

## Arquivos

- `client/src/lib/assinador.ts` (novo) — validações, geometria tela → PDF, limites da marca, atalhos, nome, `assinarNoAssinador`.
- `client/src/lib/pdf-pagina.ts` (novo) — geometria visível e herança da árvore de páginas.
- `client/src/components/admin/AssinadorJuridico.tsx` (novo) — a tela.
- `client/src/lib/certificados-digitais.ts` — `PosicaoAssinatura.girarComPagina` (opcional) em `assinarPdf`.
- `client/src/lib/marca-assinatura.ts` — `pontoNaCaixa` (ponto da marca no espaço do PDF por rotação).
- `client/src/pages/admin/AdminJuridico.tsx` — aba/botão "Assinador".
- `server/juridico-assinador.test.ts` (novo).

## Testes

- `npx vitest run server/juridico-assinador.test.ts` — 24 testes: conversão tela → PDF comparada com o pdf.js (0/90/180/270°,
  CropBox deslocada, tamanhos diferentes); limites e redimensionamento; atalhos; nome; validações; PDF corrompido/protegido;
  assinatura de ponta a ponta com certificados de TESTE gerados no teste (1, 2 e 7 páginas; primeira, segunda e última;
  ByteRange + CMS conferidos pelo OpenSSL; marca só na página escolhida e no lugar da tela); páginas giradas (texto de pé);
  página com MediaBox/Rotate/Resources herdados; segunda assinatura com outro certificado mantendo a primeira válida
  (OpenSSL + `conferirAssinaturas`); senha fora de log e de mensagem de erro.
- Testes existentes do Jurídico/certificados: todos passando. `npx tsc --noEmit` limpo.
- 30/11/2026 (pendência "outra aba"): +7 testes no mesmo arquivo (31 no total) — `conferirAntesDeAssinar` (removido → recusa;
  trocado → usa o registro relido; vencido depois de carregado → recusa; senha salva esquecida → pede de novo; senha digitada
  nesta tela → vale), `selecaoAposAtualizar`, `marcaDaSenhaSalva` e um caso de ponta a ponta no IndexedDB (fake-indexeddb):
  esquecer a senha, reimportar o mesmo A1 com outra senha (o objeto velho da memória não abre mais; o relido assina) e remover.
  14 suítes do Jurídico: 212/212.

## Não verificado

- Toque real no iPad e download no Safari do iPad; validação no Adobe Reader e no VALIDAR/ITI com certificado ICP real.
- Duas abas reais (iPad/Safari e computador): remover/esquecer a senha em "Certificados digitais" numa aba e assinar na outra.
  A regra está coberta por testes da função pura e do armazenamento; os eventos `visibilitychange`/`focus` da tela não têm teste
  de navegador.

## Change Log

- 30/11/2026 — @dev (Dex): story criada a partir do pedido do dono; InProgress → InReview após implementação e testes
  (aguarda portão de QA antes de publicar).
- 30/11/2026 — @dev (Dex): pendência "certificado removido em outra aba" fechada. Antes de assinar, o Assinador relê os
  certificados do navegador (`listarCertificados`) e decide por `conferirAntesDeAssinar` (`client/src/lib/assinador.ts`): removido
  → "Este certificado foi removido deste navegador. Escolha outro." e a lista é atualizada; existente → assina com o registro
  RELIDO e reconfere a validade; a senha da memória só vale se foi digitada nesta tela ou se a senha salva continua existindo (aí é
  relida do registro novo); senha esquecida em outra aba → pede de novo. A lista também é relida quando a aba volta a ficar visível
  ou ganha foco (`visibilitychange`/`focus`), mantendo a seleção se o certificado ainda existe; a senha só é relida quando muda a
  senha salva (`marcaDaSenhaSalva`), para não apagar o que foi digitado. Fluxo do contrato sem mudança; nada de senha/chave em
  log, erro ou servidor.
