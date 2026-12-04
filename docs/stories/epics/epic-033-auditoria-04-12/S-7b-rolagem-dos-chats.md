# S-7b — Chats abrem na mensagem mais recente

**Status:** Done · **Epic:** EPIC-033 · **Origem:** teste em tela por perfil da S-7 (achado médio 2)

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
- 04/12/2026 @qa: portão PASS → Done.

## QA Results

**Portão: PASS** — @qa (Quinn), 04/12/2026, commit revisado 6a6c0d6d.

**Automáticos:** `server/s7b-rolagem-chat.test.ts` 7/7; `server/s4-chats.test.ts` 6/6 (sem regressão); `tsc --noEmit -p .` limpo.
O projeto não tem script de lint.

**Teste em navegador de verdade** (Chromium + Playwright, página mínima com React 19 em `StrictMode` usando os hooks reais
`useChatComAnteriores` + `useRolarChatAoFim`, conversa falsa de 250/150 mensagens, sem banco):
1. abre no fim (última mensagem visível), também com o duplo efeito do StrictMode;
2. mensagem nova com a pessoa no fim → acompanha; lendo o histórico → fica onde estava (AC2);
3. refetch com a mesma lista em array novo → não mexe;
4. envio lendo o histórico → vai ao fim (AC3);
5. "Carregar anteriores" no topo → a mesma mensagem continua visível (AC4), inclusive na última página (botão some);
6. com páginas anteriores juntadas: nova chegando lendo antigas → fica; no fim → acompanha;
7. troca de conversa (dados na hora e dados chegando 150 ms depois, com `recentes` recriado a cada render como na ficha do lead)
   → abre no fim da conversa nova; voltar → fim; desmontar/remontar a caixa (aba aberta depois) → fim (AC1);
8. sem erro no console. O `onScroll` disparado pela rolagem programática só regrava a mesma posição (sem efeito colateral).

**Revisão de código:** ref de função + `useLayoutEffect` corretos (reset por troca de chave ou de elemento; a compensação de
"Carregar anteriores" usa valores absolutos, então não briga com o scroll anchoring do Chromium); AC5 conferido (sem botão novo,
sem mudança no servidor).

**Observações (baixas, não bloqueiam):**
- Se o envio FALHAR, o `forcarFim` fica armado e a próxima mensagem recebida leva a caixa ao fim mesmo com a pessoa lendo o
  histórico. Efeito pequeno (uma rolagem); pode ser zerado no `onError` numa próxima mexida.
- Quando a janela recente anda (a mais antiga sai do topo), quem lê o histórico fica no lugar graças ao scroll anchoring do
  navegador; em navegador sem `overflow-anchor` (Safari antigo) o texto desce ~1 linha. Comportamento anterior à story.

**Pendente em produção:** abrir o chat do portal e o da ficha de um lead com mais de 100 mensagens.

- 04/12/2026 @dev: observação 1 do QA corrigida (envio que falha desliga o `forcarFim` com `cancelarFim`).
