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
