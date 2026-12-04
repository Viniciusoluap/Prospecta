# S-7b — Chats abrem na mensagem mais recente

**Status:** InReview · **Epic:** EPIC-033 · **Origem:** teste em tela por perfil da S-7 (achado médio 2)

## Problema
No chat do portal do cliente (`Portal.tsx`) e no chat da ficha do lead (`AdminPortalLeadPanel.tsx`) a caixa abria no topo
(mensagem mais antiga) e não rolava ao enviar nem ao receber. Com a página de 100 mensagens da S-4, a mensagem nova ficava fora da vista.

## Critérios de aceite
- [x] AC1 Ao abrir o chat (inclusive ao trocar de lead ou abrir a aba depois de as mensagens chegarem), a caixa mostra a última mensagem.
- [x] AC2 Mensagem nova no fim: a caixa acompanha se a pessoa estava perto do fim; quem está lendo o histórico não é arrancado.
- [x] AC3 Quem envia vai até a própria mensagem.
- [x] AC4 "Carregar anteriores" mantém na tela a mesma mensagem que estava (não pula para o fim nem para o topo).
- [x] AC5 Sem botão novo, sem mudança no servidor.

## Fora do escopo
Máscara de dinheiro (achado médio 1): regra de 27/10, fica para decisão do dono na tabela final da S-7.

## Arquivos
- `client/src/hooks/useRolarChatAoFim.ts` (novo: `novaRolagem` + hook)
- `client/src/pages/Portal.tsx`, `client/src/components/admin/AdminPortalLeadPanel.tsx`
- `server/s7b-rolagem-chat.test.ts` (7 casos)

## Testes
- Automáticos: `server/s7b-rolagem-chat.test.ts` 7/7; `server/s4-chats.test.ts` sem regressão; `tsc --noEmit` limpo.
- Pendente em produção: abrir o chat do portal e o da ficha de um lead com muitas mensagens.

## Change Log
- 04/12/2026 @dev: Draft → InProgress → InReview.
