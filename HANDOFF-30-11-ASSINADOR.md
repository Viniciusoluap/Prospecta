# HANDOFF 30/11 — Assinador do Jurídico (EPIC-032 S-1)

## Concluído
- Botão/aba "Assinador" no Jurídico: escolhe PDF do aparelho, certificado A1 salvo no navegador (senha salva não é pedida),
  posiciona/arrasta/redimensiona a marca em qualquer página (atalhos primeira/segunda/última) e baixa `<nome>-assinado.pdf`.
  Reassinatura incremental (a anterior continua válida). Story: `docs/stories/epics/epic-032-juridico-assinador/S-1-assinador.md`.
- Arquivos: `client/src/lib/assinador.ts`, `client/src/lib/pdf-pagina.ts`, `client/src/components/admin/AssinadorJuridico.tsx`,
  `client/src/lib/certificados-digitais.ts`, `client/src/lib/marca-assinatura.ts`, `client/src/pages/admin/AdminJuridico.tsx`,
  `server/juridico-assinador.test.ts`. Sem migração. Sem biblioteca nova.

## Testes
- (a) Automáticos: `server/juridico-assinador.test.ts` 24/24; todos os testes `server/juridico-*.test.ts` passando; `tsc --noEmit` limpo.
- (b) Manuais: nenhum.
- (c) Pendentes em produção: toque real no iPad, download no Safari, conferência no Adobe Reader e no VALIDAR/ITI com A1 real.

## Próximo passo
1. Portão de QA (@qa) na story S-1. 2. Push/PR/merge (@devops) — o commit está só local. 3. Teste do dono no iPad.


## Publicação (30/11/2026)
- **PR #348 mesclado na `main`** (squash `5faa97f`). Sem migração, sem biblioteca nova.
- Commits: `e7d9173` (Assinador), `0d8b65b` (Codex: prévia acompanha a largura ao girar o iPad; página pequena vira mensagem),
  `aa211d9` (ressalvas do QA: abre na última página em que a marca cabe; nome sem caracteres invisíveis; prévia sem XFA).
- **Portão de QA: PASS** (assinatura válida conferida com `pdfsig` e `openssl cms` em PDFs de 1 a 3.000 páginas, rotações, caixas deslocadas,
  A6–A0, AcroForm, xref em stream, PDF já assinado por terceiro + 3 assinaturas; posição medida no PDF renderizado, erro < 3 pt; nada além do
  certificado público vai ao servidor). **Codex:** 3 achados P2 corrigidos; última passada sem achados.
- **Testes:** (a) automáticos — tsc limpo, `vite build` ok, `server/juridico-assinador.test.ts` 24/24, 15 suítes do Jurídico (236 testes) no QA.
  (b) manuais — nenhum em aparelho real. (c) pendentes em produção — o dono: toque/arrasto e download no iPad (Safari); abrir o PDF assinado
  no Adobe Reader e no VALIDAR do ITI com um A1 real.
- **Fechado (30/11, ramo `fix-assinador-aviso`, commit local):** certificado removido/trocado/com senha esquecida em OUTRA aba — o Assinador
  relê o IndexedDB antes de assinar (`conferirAntesDeAssinar`) e ao voltar à aba (`visibilitychange`/`focus`). `server/juridico-assinador.test.ts`
  31/31; 14 suítes do Jurídico 212/212; tsc limpo; `vite build` ok. Não verificado: duas abas reais no iPad/computador.
- **Em aberto (baixa):** PDF linearizado e PDF certificado com DocMDP não testados.
- **Próximo passo exato:** portão de QA + push/PR do ramo `fix-assinador-aviso` (pelo orquestrador); depois ouvir do dono o teste no iPad e no validador.
