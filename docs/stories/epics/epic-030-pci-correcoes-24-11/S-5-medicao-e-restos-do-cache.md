# EPIC-030 S-5 — Medição/PLS com o cache recalculado e o resto das pendências do .xls

**Status:** InReview (ramo local `fix-medicao-cache` em `/home/user/Prospecta-pci-xls`, sem push; falta portão de QA, PR e conferência do dono)

## Pedido (dono, 30/11/2026)

Resolver "de forma definitiva" o que ficou de fora da S-3: (1) a medição (PLS, Repactuação, Alteração) sem o recálculo geral;
(2) as 6 fórmulas da PCI sem recálculo no modelo real; (3) VLOOKUP/HLOOKUP com `#REF!` onde o Excel grava `#N/D`;
(4) as ressalvas baixas do gerador de imagens e do validador.

## 1) Medição — cada célula gravada só em cache

Análise feita no modelo OFICIAL (a PCI de produção, só leitura, fora do repositório) e no modelo anonimizado do teste.

| Célula (PLS) | Fórmula do modelo oficial | Por que não reproduzia | O que foi feito |
|---|---|---|---|
| Y85:Y104, Y105, Y108 | `IF(S=0;0;V*S*100/100)`, `SUM(Y85:AA104)`, `Y105-Y106` | Reproduz (V e Y106 são gravados). Diferença só na 6ª casa porque S vem da Proposta recalculada | Recálculo geral grava o cache |
| AL79 (início) | `DATE(YEAR(AL78);MONTH(AL78);DAY(AL78)+30)` | Sem a data do Editar Obra, reproduz (AL78 gravado). Com ela, o início real não é contratação + 30 | Sem Editar Obra: fórmula + recálculo. Com Editar Obra: continua o valor sobre a fórmula (ver "Fórmula trocada por valor") |
| AL80 (término) | `IF(AL79="";"";EDATE(AL79;AV83))`, `AV83 = IF(CronoRepro="Sim";AV82;AV78)` | Reproduz (AV78/AV82/AN82 gravados). Com o término do Editar Obra igual ao calculado, segue o valor (H6) | Igual ao AL79 |
| U110 / U111 / AS168 | `BN98` / `BN100` / `BN99` (XLOOKUP sobre BL, BB e BF) | Reproduz: conferido em 12 cenários no modelo oficial (abaixo) | Recálculo geral; o PDF passou a mostrar AS168 como a planilha (em branco fora das etapas 2 a 30, "0" de 31 a 38: BF só existe até a etapa 30 e a busca vai até BC133) |
| AO95:AO167 (Acumul. Adotado) | `IF(AND(AF="";AJ="");AO anterior;IF(OR(AJ="";AJ=0);AF;AJ))` | Reproduzia até a última medição; depois dela a fórmula SEGUE o último valor até a etapa 72 e nós deixávamos o cache velho (0) | Não é mais gravado em cache; vem do recálculo. O PDF passou a repetir o adotado nas linhas seguintes, como a planilha (o gráfico do PDF já fazia isso) |
| AT95:AT167 (Mês referência) | `IF($AC="";"";$BK)`, `BK = EDATE(AL79;BC)`; `AC96:AC124` param em AV83, `AC125:AC167` em AV82 (`PosRepro`) | Gravávamos o mês também DEPOIS do prazo (etapa atual > prazo, ou cronograma mais longo); a fórmula dá vazio ali, por desenho do modelo (etapa sem número). Acima da etapa 29 só numera com etapas repactuadas | Não é mais gravado em cache. A entrada que falta para a fórmula dar o mês além do prazo seria uma repactuação (AN82/AV82) — inventá-la mudaria o documento; então o PDF passou a seguir a planilha: etapa e mês só até `ultimaEtapaNumerada` (AV83 até 29; acima, AV82) |
| AF / AJ | (entradas) | — | Continuam gravados, com 2 casas; o cálculo do PDF usa os mesmos valores arredondados (a planilha calcula AO/BL com eles) |

Repactuação: O, S (entradas) e AT (`IF(S="";"";S)`, "% proposto" — campo de digitação com valor padrão; gravar por cima é o que o usuário
faz no Excel) — sem cache só de leitura; o recálculo geral cobre J/AO (EDATE) e o resto. Alteração: X, AI, AB117:AB120 reproduzem com os
custos, BDI e adicionais gravados (conferido).

**Fórmula trocada por valor (já existia, decisão H6 do dono — "início e término previsto vêm do Editar Obra"):** `PLS!AL79` e
`PLS!AL80` quando a obra tem as datas cadastradas. Justificativa célula a célula: AL79 = contratação + 30 dias por fórmula; o início real
da obra é outro e não existe entrada que faça a fórmula dar essa data sem falsear a data de contratação (AL78). AL80 = EDATE(AL79; prazo):
só é trocado quando o término do Editar Obra é o que vale (sem repactuação). Nenhuma outra fórmula do modelo foi trocada.

**Modelo anonimizado do teste:** é uma PCI salva pelo LibreOffice; as 362 fórmulas com EDATE/XLOOKUP das abas PLS (79), Repactuação (276),
Calculos_Cronograma (3) e Alteração (4) viraram `NA()` (o resto é idêntico ao oficial, conferido fórmula a fórmula). Por isso, no teste,
AT/BK/BN98… dão `#N/D` — que é o que o Excel mostraria nesse arquivo. Os testes do repositório conferem cache = recálculo e as colunas que
existem no anonimizado (AC, AO, AF, AJ); o mês, a situação (U110/U111) e AS168 foram conferidos no modelo oficial, fora do repositório.

### Conferência no modelo oficial (PCI de produção, fora do repositório; só endereços e contagens)

12 cenários (PLS normal; com datas do Editar Obra; com repactuação 9; etapa atual depois do prazo; prazo 48 sem e com repactuação 40;
etapas 0, 1, 36 e 41; aferido 0; Repactuação; Alteração): em todos, `validarXls` = 0, 0 fórmulas não calculadas, 0 fórmulas com cache ≠
recalculado, e o cálculo do PDF = planilha recalculada em AO/AC/AT das 73 linhas, U110, U111, AS168, BL89, AL80 e BN95. Tamanho ≈ 1,9 MB.

## 2) Fórmulas sem recálculo

- `MAX(C38:C0)` (Proposta!D36, Selo!D36, PLS!D51, Repactuação!D33, Alteração!D33): nome definido "C0" sem fórmula → `#NAME?`, e o erro segue
  para quem usa (operador de intervalo e operações já repassam o erro). Igual ao cache do Excel no modelo oficial nas 5.
- `Calculos_Cronograma!D7 = IFERROR(CONCATENATE(TEXT(H5;"dd/mm/aa");" a ";TEXT(H6;"dd/mm/aa"));0)`: TEXT com data/hora como o Excel em
  português (`textoDeDataPtBr` em `formato-numero-xls.ts`): d, dd, ddd, dddd, m, mm, mmm, mmmm, mmmmm; a/aa (2 dígitos) e aaa/aaaa (4), também
  y/yy/yyyy; h, hh; m/mm de minuto depois de hora ou antes de segundo; s, ss; AM/PM e A/P; separadores; texto entre aspas e `\x`; nomes em
  português; sistema 1900 com o serial 0 ("00/01/1900") e o 29/02/1900. Igual ao cache do Excel no modelo oficial ("00/01/00 a 00/01/00").
  Texto que não é número sai como está; data negativa → `#VALUE!`; formato numérico que não seja de zeros continua fora (depende dos
  separadores do idioma) — nenhum no modelo.
- O formatador do PDF fiel ganhou o mesmo calendário de 1900 (antes o serial 0 saía 30/12/1899) e o segundo que arredonda para o dia seguinte.

| Fórmulas não calculadas | Antes | Depois |
|---|---|---|
| PCI — modelo anonimizado | 1 (D7) | 0 |
| PCI — modelo oficial | 6 (5 × C0 + D7) | 0 |
| Medição — anonimizado (PLS/Repact./Alteração) | sem recálculo: 1.381 / 1.409 / 1.403 fórmulas com cache ≠ recalculado | 0 / 0 / 0, nenhuma de fora |
| Medição — oficial (cenário sem data de contratação) | sem recálculo: 431 / 444 / 458 diferentes, 6 não calculadas | 0 / 0 / 0, nenhuma de fora |

## 3) VLOOKUP/HLOOKUP

O Excel procura o valor primeiro: sem correspondência → `#N/D`, mesmo com a coluna/linha além da tabela; com correspondência e índice além
→ `#REF!`; índice < 1 → `#VALUE!` (antes da busca). Vale para a exata e a aproximada e para tabela de uma coluna. Conferido com o cache do
Excel no modelo oficial: `PLS!BG89`, `BI89`, `Repactuação_Prazo!BS65:BS73` (#N/D) e `BS74:BS75` (#REF!).

## 4) Ressalvas antigas do gerador

- (a) `trocarImagensSemUso`: cada PNG 1×1 ganha uid próprio (FBSE e BLIP iguais entre si, diferentes entre entradas).
- (b) A tabela de propriedades padrão do grupo de desenhos (0xF00B/0xF121/0xF122 dentro do MSODRAWINGGROUP) entra na lista de imagens em
  uso: imagem apontada ali não é trocada; se o grupo não fecha certinho, nada é trocado.
- (c) `biff8-validador.ts` junta MSODRAWING + CONTINUE (cada pedaço do desenho) como o gerador; o OBJ/TXO é conferido depois do último CONTINUE.
- Achado no caminho: `usar.map(montarBlip)` passaria o índice como uid quando `montarBlip` ganhou o 2º parâmetro — trocado por `map((f) => montarBlip(f))`.

## Testes

- Novo `server/caixa/medicao-e-restos-do-cache.test.ts` (14): medição dos 3 tipos com cache = recálculo, 0 de fora, validador 0, < 5.120 KB;
  PDF = planilha (AO/AC/AT nas 73 linhas); etapa depois do prazo; TEXT de data (serial 0/59/60/61, nomes, a/aa/aaaa, hora, AM/PM, A/P,
  arredondamento, nulos); VLOOKUP/HLOOKUP (exata, aproximada, uma coluna, índice < 1); nome vazio = #NAME?.
- `pci-xls-estrutura.test.ts` (+3): uid único; propriedade padrão do grupo protege a imagem; validador com CONTINUE (os 3 falham no código anterior).
- Ajustes (o comportamento antigo era o defeito):
  - `pls-fiel-pci.test.ts`: `curva[4].adotado` era `null` → agora 29,35 (a fórmula AO segue o último valor); `AT96`/`AT101` eram conferidos
    no cache gravado só por nós → agora AO/AC/AT conferidos pela fórmula e o mês pelo PDF (no anonimizado a coluna BK é `NA()`); "PDF com 48
    etapas" passa a usar repactuação de 48 (sem ela a planilha para na etapa 29) e confere que a etapa 30 fica em branco.
  - `caixa-medicao.test.ts`: `Proposta!X121` deixa de ser comparado com `toBe` ao cache antigo (6,99999622399988 → recalculado
    6,9999962239998785, diferença na 15ª casa); continua fórmula.
  - `pci-xls-valores-em-cache.test.ts`: lista de não calculadas `[D7]` → `[]`; o log passa a ser conferido com um relatório sintético.
- Rodados: `server/caixa/` (4 arquivos), `server/pci-*` e `server/medicao*` (15), `server/pls-fiel-pci.test.ts`, `server/caixa-medicao.test.ts`
  — 21 arquivos, 266 testes passando; `npx tsc --noEmit` limpo.

## Não dá para garantir sem

- Excel real: que o .xls abre sem "reparo" e mostra os mesmos valores (ele recalcula; o cache agora é igual ao recálculo do nosso avaliador,
  conferido com os caches que o Excel gravou no modelo oficial onde eles existem).
- iPad (app Arquivos): conferir uma PLS gerada de novo — curva, adotado, mês de referência e situação.
- CAIXA: se o sistema dela lê o cache ou recalcula (com o arquivo coerente, as duas leituras dão o mesmo).
- O TEXT segue o Excel em português; um Excel em outro idioma interpretaria "aa" de outro jeito (o modelo é da CAIXA, em português).

## File List

- `server/caixa/medicao-xls.ts`, `server/caixa/medicao-pdf.ts`
- `server/caixa/biff8-formulas.ts`, `server/caixa/formato-numero-xls.ts`
- `server/caixa/biff8-imagens.ts`, `server/caixa/biff8-validador.ts`
- `server/caixa/medicao-e-restos-do-cache.test.ts` (novo), `server/caixa/pci-xls-estrutura.test.ts`, `server/caixa/pci-xls-valores-em-cache.test.ts`
- `server/pls-fiel-pci.test.ts`, `server/caixa-medicao.test.ts`

## Change Log

- 30/11/2026 — @dev (Dex): implementado (commits `6a35539`, `e84df40`); Draft → InReview.
