# S-4 — Totais editáveis no "Resumo dos custos" do Gerador de PCI

**Status:** InReview (falta portão de QA e publicação)
**Epic:** EPIC-030 (correções do Gerador de PCI)

## Pedido do dono (30/11/2026)

Apontando, no print, a célula "Custo total de produção (terreno + serviços com BDI) — 291.005,71" da tabela "Resumo dos custos (como na
planilha)": "eu quero poder editar esse valor, esse campo em todas as opções, para quando eu quiser alterar o valor ele poder alterar esse
valor total e recalcular tudo automaticamente".

Tela do print: imóvel 291.000,00; terreno 120.000,00; BDI 18%; serviços 144.920,09; com BDI 171.005,71; produção 291.005,71; aviso "Base dos
percentuais: 144.915,25 … faltam −4,84".

## Interpretação (INTERPRETAÇÃO do orquestrador, não palavras do dono)

"Em todas as opções" = as quatro linhas do resumo. A coluna "Total (R$)" vira campo de moeda (mesmo componente da tabela de custos; nenhum
botão novo), que aplica ao sair do campo ou no Enter:

1. **Custo total de produção** = X → serviços com BDI = X − terreno → serviços = (X − terreno) ÷ (1 + BDI); itens 1–19 e adicionais
   (item 20) reescalados mantendo a incidência de cada um.
2. **Serviços com BDI** = Y → serviços = Y ÷ (1 + BDI), mesma reescala; terreno não muda.
3. **Serviços** = S → mesma reescala, exata ao centavo.
4. **Valor do terreno** = T → muda o mesmo campo de "Áreas e características"; serviços não mudam.

## Regras implementadas

- Conta igual à da planilha oficial (conferida no modelo): AB141 = AB140 × BDI ÷ 100, AB142 = AB140 + AB141, AP152 = AP149 + AB142, **sem
  arredondamento**; o Excel só arredonda na exibição. "Fechar ao centavo" = o valor que a planilha MOSTRA é o digitado. Contas em inteiros.
- Reescala: cada valor = custo × (novo total ÷ total atual), ao centavo; o **resíduo** vai inteiro para o **maior valor** (empate: o primeiro,
  itens 1..19 e depois adicionais). Vazio continua vazio; zero continua zero; nenhum item negativo.
- **Conflito com a planilha (seguida a planilha):** com BDI, a soma com BDI anda em passos de (1 + BDI) centavos (0,0118 com 18%). Alguns
  totais de produção/serviços com BDI não existem com itens em centavos. Nesse caso o sistema usa o valor mais próximo e avisa
  ("… ficou em R$ …, o valor mais próximo").
- Erros (nada muda): vazio/inválido, negativo, produção ≤ terreno, total de serviços zero, sem serviços preenchidos (sem divisão por zero).
- Valor do imóvel nunca muda. A frase "Base dos percentuais" mostra a diferença entre o custo de produção e o valor do imóvel, se houver.
- "Por m²" recalcula sozinho. As incidências da planilha (custo ÷ total de serviços) ficam iguais (±0,01). A coluna "Incidência (%)" da
  tela é sobre a base (valor do imóvel); se o total ficar diferente da base, ela soma ≠ 100% — é a mesma diferença que a frase mostra.
- Campo no iPad: `inputMode="decimal"`, vírgula decimal, aplica no blur/Enter (`enterKeyHint="done"`); recusado → volta ao valor atual.

## Testes

`server/pci-total-editavel.test.ts` (21): caso do print (produção 291.000,00 → serviços 144.915,25, com BDI 171.000,00), resíduo no
maior item, serviços com BDI, serviços, terreno, valor sem exato (aviso), ida e volta, rascunho reaberto, erros, .xls gerado com as
fórmulas recalculadas (AP149–AP152) e PDF.

**Pendente fora do escopo (server/caixa):** 144.915,25 × 1,18 = 170.999,995 (empate exato de meio centavo). Excel e LibreOffice
mostram 171.000,00, mas o PDF fiel (`formatarValorXls`, `toFixed` direto sobre o double) imprime 170.999,99 / 290.999,99. Correção
sugerida em `server/caixa/formato-numero-xls.ts`: `Number(x.toPrecision(15))` antes do `toFixed`. Registrado como `it.fails`.

## File List

- `shared/pci-gerador.ts` — `editarTotalPci`, `reescalarServicosPci`, `valorExibidoComoPlanilhaPci`, `diferencaProducaoImovelPci`,
  `TotalEditavelPci`
- `client/src/components/obra/GeradorPciAba.tsx` — `TotalEditavel`, resumo editável, frase da base
- `server/pci-total-editavel.test.ts`

## Change Log

- 30/11/2026 — @dev (Dex): o BDI dos textos da PCI passa a aparecer como está guardado (`percentualBdiPci` em `shared/pci-gerador.ts`:
  pt-BR, no mínimo 2 casas, até 6 casas, sem resíduo de ponto flutuante — 18,125 → "18,125"; 18 → "18,00"; 149,9999 → "149,9999").
  Alinhados os três lugares que arredondavam a 2 casas: o aviso de `editarTotalPci` ("Com o BDI de 18,125%…", antes "18,13%"), a
  pendência de BDI acima do limite em `pendenciasPci` (18,001% aparecia "18,00% ultrapassa o limite de 18%") e a linha "BDI (x%)" do
  resumo em `GeradorPciAba.tsx`. Os demais percentuais (etapas/curvas do cronograma) seguem em 2 casas, que é o formato da planilha.
  +12 testes em `server/pci-total-editavel.test.ts` (38/38); suítes PCI 190/190; tsc limpo; `vite build` ok.
