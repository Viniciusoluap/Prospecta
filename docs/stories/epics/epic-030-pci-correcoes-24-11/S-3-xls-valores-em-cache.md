# EPIC-030 S-3 — PCI .xls mostra valores errados no iPad (resultado das fórmulas em cache)

**Status:** InReview (correção e testes prontos no ramo local `pci-xls-valores`; falta o portão de QA, a publicação e a conferência do dono no iPad)

## Pedido (dono, 30/11/2026)

"A PCI em PDF está correta, mas a PCI em XLS tá toda errada, ela não está puxando os valores conforme a em PDF puxou… valor do terreno,
valor da obra, desenvolvimento da obra, a curva da obra — confira tudo isso para que possa gerar o arquivo da forma correta, e verifique
também se encontra mais erros."

Print do iPad (app Arquivos, que NÃO recalcula): Valor do Terreno 70.000,00 (280,00/m²); Custo Total de Serviços 127.118,64 (2.661,61);
c/ BDI 150.000,00 (3.140,70); Produção 220.000,00 (4.606,37); "Supera o limite" na etapa 1. O PDF da mesma PCI: 120.000,00 / 144.920,09 /
171.005,71 / 291.005,71.

## Causa (confirmada)

O gerador gravava as células de digitação e só ~60 resultados "principais" em cache (`resultadosEmCache`). As demais fórmulas ficavam com o
resultado guardado no MODELO. O Excel recalcula ao abrir (o RECALCID do modelo é antigo) e mostra certo; quem lê o cache (Arquivos do iPad,
prévia do Google Planilhas, um leitor da CAIXA que não recalcule) mostra o valor velho. O PDF saía certo porque `pci-pdf-fiel.ts` recalcula.

Evidência:
- O modelo de teste (`__fixtures__/pci-modelo-anonimo.xls`) tem em cache exatamente os números do print: AP149 = 70.000, AP150 = 127.118,64,
  AP151 = 149.999,9952, AP152 = 219.999,9952 (lidos com o LibreOffice sem recalcular e com o nosso leitor).
- PCI gerada com um formulário de teste, antes da correção — fórmulas com cache diferente do recalculado, por aba: Proposta 224 de 490;
  Selo Casa Azul 35 de 92; PLS 371 de 993; Calculos_Cronograma 19 de 27; Repactuação 647 de 3.215; Alteração 134 de 370; Curvas_padrão 0 de 3
  (total 1.430 de 5.190). Na área impressa da Proposta: Resumo dos custos (AP149:AT152), % acumulado (AI131/AI132), "OK/Excede" (AX120:AX139),
  alerta do prazo (Z161, G162), curvas de referência e "Etapa que alcança 100%" (BD157:BJ182), alertas do cronograma (AX166:AX182).

## O que mudou

1. `server/caixa/biff8-cache.ts` (novo): `gravarResultadosRecalculados(pasta)` lê a pasta já preenchida, recalcula TODAS as fórmulas de TODAS as
   abas com o mesmo avaliador do PDF (`AvaliadorBiff8`) e grava o resultado em cache (número, texto com o STRING que segue, lógico, erro,
   texto vazio). O que o avaliador não calcula fica com o cache de antes e vai para a lista `naoCalculadas`.
2. `server/caixa/biff8.ts`: `gravarCachesDasFormulas` muda só os 8 bytes de resultado do FORMULA e o STRING que o segue (inclusive na
   célula-mãe de fórmula compartilhada/matricial, em que o STRING vem depois do SHRFMLA/ARRAY). Corrigidos também `ler` e
   `gravarResultado`, que procuravam o STRING logo depois do FORMULA nessas células-mãe (ex.: AX166 lia "" em vez de "OK").
3. `server/caixa/pci-gerador.ts`: `gerarXls` chama o recálculo por último (depois de células, foto, cor e limpeza de imagens). Se falhar,
   o arquivo sai como antes (o Excel recalcula). O relatório vai em `ResultadoGeracaoPci.cache`.
4. `server/caixa/biff8-formulas.ts` (avaliador): OFFSET, DAYS360 (método americano/europeu), LARGE, SMALL, COUNTIF com número fixo de
   argumentos, TEXT só com formato de zeros ("0000"), DAY/MONTH/YEAR de 0 a 60 como o Excel (1900 "bissexto"), número com vírgula
   decimal no critério do COUNTIF/SUMIF ("<"&29,35).

5. `server/caixa/formato-numero-xls.ts` (pedido extra do coordenador, 30/11): `fixarComoExcel` arredonda como o Excel — 15 dígitos
   significativos e meio para cima em DECIMAL. Antes, `toFixed` arredondava o binário: 144.915,25 × 1,18 = 170.999,995 saía 170.999,99
   no PDF (Excel/LibreOffice: 171.000,00); 1,005 → 1,00 (Excel 1,01). Vale para moeda, milhar, %, negativos e inteiros. O cache gravado
   continua com o número completo (o Excel também guarda o double inteiro; os 15 dígitos são só da exibição).

Nenhuma fórmula, formato, estilo, validação, macro ou desenho mudou (teste registro a registro). O RECALCID e o modo de cálculo do modelo
ficaram como estão: o Excel atual já recalcula ao abrir.

## Resultado

- **Fixture anônimo** (`__fixtures__/pci-modelo-anonimo.xls`): 5.189 de 5.190 fórmulas com o cache = valor recalculado; 1 fica com o
  cache: `Calculos_Cronograma!D7` (`TEXT(H5;"dd/mm/aa")` — o formato de data depende do idioma do Excel; aba auxiliar oculta).
- **Modelo REAL (planilha oficial com macros, medido numa PCI de produção — usada só para medir, fora do repositório):**
  - antes do portão de QA: 4.953 de 5.190 recalculadas; **237 fora** (EDATE 227, XLOOKUP 4, operador de intervalo 5, TEXT de data 1);
  - depois: **5.184 de 5.190**; 6 fora: `MAX(C38:C0)` em 5 abas (D36/D33/D51 — o nome definido "C0" está vazio no modelo; o Excel
    guarda #NAME?) e `Calculos_Cronograma!D7`;
  - na PCI de produção, 169 fórmulas tinham cache diferente do recalculado; regerada, 0.
  - As células que ficam de fora MANTÊM o cache do arquivo de origem (modelo ou PCI enviada). Com a versão anterior, isso valia para as 237
    acima — ex.: `Repactuação_Prazo!J64:J87` e `AO64:AO87` (EDATE), `PLS!U110`, `U111`, `AS168` (XLOOKUP via `BN`).
  - EDATE e XLOOKUP conferidos com o cache gravado pelo Excel no modelo oficial (ex.: `PLS!BL91` = 731, `BK97` = 90, `Repactuação!J65` = 90,
    `PLS!BN96:BN100`, `U110`, `U111`, `AS168` iguais). O LibreOffice diverge do Excel em EDATE com data vazia (1 dia) e não calcula XLOOKUP
    nesta versão — nesses pontos seguimos o Excel.
- Conferência independente com o LibreOffice (recalcular tudo): 5.213 de 5.219 iguais; as 6 diferenças são da aba oculta
  Calculos_Cronograma com a data da PLS vazia (YEAR/MONTH/DAY de célula vazia: o Excel dá 1900/1/0, o LibreOffice 1899/12/30) e o D7 acima.
  Também `Selo!AP36` com o nome vazio: o Excel compara 0 com "" como diferente (nosso valor), o LibreOffice como igual.
- Resumo dos custos do XLS = PDF = formulário (teste com os números do print: 120.000 / 144.920,09 / 171.005,71 / 291.005,71 e unitários).

## Outros pontos conferidos ("verifique também se encontra mais erros")

- (a) Textos soltos à direita da área de impressão no iPad: são do próprio modelo. Lista de origem das validações (BB95:BB108 "Conv:Alvenaria…",
  "Inovador…", "Outros…"), tabelas das curvas (BB158 "Etapa que alcança 100%", BD162 "Lento"…) ficam em colunas OCULTAS no modelo (AY:BN);
  o COLINFO do gerado é idêntico ao do modelo (largura, estilo, oculta). O visualizador do iPad ignora coluna oculta. As mensagens em AX
  (ex.: AX102 "Caso deseje, solicite análise… Selo Casa Azul", só quando AP102 = "Sim") e BP ("<== Preenchimento obrigatório") ficam em
  colunas visíveis fora da área de impressão, por desenho do modelo — o Excel também as mostra. Não é defeito nosso; o texto do Selo que
  aparecia era cache velho e agora segue a fórmula.
- (b) "ATENÇÃO" (Z161: prazo fora das curvas de referência) e "ok" (AX161: pré-executado até 70%) são conferências diferentes e podem valer
  juntas; o PDF está certo pelas fórmulas. No XLS, Z161, G162, "Tem Justificativa?" (G163/M163) e a coluna AX do cronograma estavam com o
  cache do modelo ("Supera o limite" vinha dele); agora seguem a fórmula.
- (c) Células de entrada: comparadas campo a campo (formulário completo de teste) — nenhuma diferença; ida e volta (`lerFormularioPci`) igual.

## Portão de QA do PR #349 (FAIL → corrigido em 30/11/2026)

1. (alta) `DATE` antes de 01/03/1900 sem descontar o 29/02/1900 fictício: DATE(1900;1;30) dava 31 (Excel 30). Agora `dataExcel` (30, 60, 0, 1
   nos casos do QA); com a data de contratação vazia, `PLS!AL79` e `AT95` voltam a 30 (como o cache do Excel).
2. (média) `DAYS360` americano agora igual ao Excel/LibreOffice: 31/01→28/02 = 28; 01/04→30/04 = 29; 27/02→28/02 = 1; 29/02/2024→28/02/2026 = 718.
   (A regra "fim no último dia de fevereiro" do NASD clássico NÃO é aplicada pelo Excel; os números do QA confirmam.)
3. (média) EDATE (`edateExcel`: fim de mês, meses negativos, fração truncada, #NUM!), XLOOKUP só na forma do modelo (exata, do primeiro ao
   último, vetores 1D do mesmo tamanho; outra forma fica com o cache) e operador de intervalo entre duas referências da mesma aba.
4. (baixa) STRING órfão (FORMULA, STRING, SHRFMLA, STRING) de PCI antiga: o órfão sai, fica no máximo um STRING no lugar certo.
5. (baixa) Log `pci.cache_formulas_parcial` (contagens, motivos e até 20 endereços; nunca valores) e `pci.cache_formulas_falhou`.
6. (baixa, S-4) `reescalarServicosPci`: o resíduo vai para o item que ERA o maior (nunca para item 0/vazio); total que não fecha sem item
   negativo → "Valor pequeno demais para distribuir entre os itens: digite um total maior."

## Fora desta story

- **Medição/PLS (`medicao-xls.ts`)**: NÃO recebeu o recálculo geral. Ela grava de propósito resultados só em cache (AL79 início, AO adotado,
  AT mês de referência, Y execução…) que as fórmulas do modelo não reproduzem (ex.: `AT96 = IF($AC96="";"";$BK96)` dá vazio). Recalcular
  apagaria esses valores para quem lê o cache; e, no Excel (que recalcula), esses valores já não aparecem hoje. A aba da Proposta herda o
  cache certo da PCI gerada. Precisa de story própria: decidir se a PLS deve escrever nas células de entrada em vez de só no cache.
- TEXT com formato de data/separador (depende do idioma do Excel do usuário).

## Testes

- `server/caixa/pci-xls-valores-em-cache.test.ts` (8): cache = recalculado em todas as abas; lista de não calculadas; modelo com o cache do
  print; Resumo dos custos e unitários = formulário = PDF; cronograma (etapa 0, curvas, AX, Z161) = recalculado; gerar de novo a partir da
  PCI gerada; `validarXls` = 0 e tamanho; registro a registro igual à geração sem recálculo (fora resultado do FORMULA, STRING e posições);
  funções novas do avaliador.
- Formatador: 170.999,995 → "171.000,00"; 290.999,995 → "291.000,00"; 1,005 → "1,01"; 2,675 → "2,68"; negativos; % ; inteiro.
- `pci-pdf-fiel.test.ts` ajustado: o .xls gerado agora traz AP149 certo; o PDF de um arquivo com cache velho continua recalculando.
- Rodados: `server/caixa/`, `server/pci-*`, `server/medicao*`, `server/pls-fiel-pci.test.ts`, `server/caixa-medicao.test.ts` — 19 arquivos,
  215 testes passando; `npx tsc --noEmit` limpo.

## Não dá para garantir sem

- Excel real: o valor ao abrir (ele recalcula; o cache só importa para quem não recalcula).
- iPad: conferir a PCI gerada de novo no app Arquivos (o que ele mostra é o cache gravado — agora o recalculado).
- Sistema da CAIXA: não sabemos se lê o cache ou recalcula; com o cache certo, as duas leituras dão o mesmo número.
- Modelo oficial com macros do dono: o teste usa o modelo anonimizado (que veio sem os STRING de texto); no oficial o arquivo deve crescer
  menos (~1% no anonimizado).

## File List

- `server/caixa/biff8-cache.ts` (novo)
- `server/caixa/biff8.ts`
- `server/caixa/biff8-formulas.ts`
- `server/caixa/pci-gerador.ts`
- `server/caixa/pci-xls-valores-em-cache.test.ts` (novo)
- `server/caixa/pci-pdf-fiel.test.ts`
- `server/caixa/formato-numero-xls.ts`

## Change Log

- 30/11/2026 — @dev (Dex): implementado; InProgress → InReview.
- 30/11/2026 — @qa: FAIL no PR #349 (DATE antes de 01/03/1900); InReview → InProgress.
- 30/11/2026 — @dev (Dex): 6 achados do portão corrigidos; InProgress → InReview.
