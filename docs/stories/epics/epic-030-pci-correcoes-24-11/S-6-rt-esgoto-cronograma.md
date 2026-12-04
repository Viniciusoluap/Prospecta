# EPIC-030 S-6 — Nome completo do engenheiro, linhas que a macro esconde e cronograma com pré-executado

**Status:** InReview (ramo local `fix-pci-rt-esgoto-cronograma` em `/home/user/Prospecta-pci-dez`, sobre a main `c3548f62`; sem push;
falta portão de QA, PR, migração 0178 no Neon e conferência do dono)

## Pedido (dono, 04/12/2026, com prints da PCI de uma cliente)

"ele não tá puxando o nome completo do engenheiro que está cadastrado, ele não puxou algumas informações conforme o segundo print e ele
se atrapalhou nas informações conforme o terceiro print [...] ele tem que atingir um total de 100 por cento no final e ele não tá
atingindo na última medição 100 por cento por conta de um pré executado, precisa ser ajustado".

## Critérios de aceite

1. [x] **Nome completo (RTP G47 / RTE G50).** Perfil de Engenheiro ganha o campo **Nome completo** (`engineer_profiles.full_name`,
   migração aditiva `drizzle/0178_engineer_profile_full_name.sql`), no formulário que já existe em Configurações › Usuários (sem botão
   novo). A PCI usa o nome completo quando preenchido (perfil ativo, mesma regra do CPF/CREA); vazio, usa `users.name` e o aviso do gerador
   lista "nome completo" ("no nome do RTP/RTE foi usado o nome de login"); o relatório de "Dados automáticos" diz o mesmo na fonte do
   nome. Acesso inalterado (só quem a lista do gerador oferece; CPF/nome lidos no mesmo ponto). A medição lê o RTE da PCI (G50): a PCI
   gerada de novo já leva o nome completo para a assinatura da medição.
2. [x] **Linhas que a macro esconde.** O VBA do modelo (`Mod_Fabrícia`, chamado por `Planilha2.Worksheet_Change`) mostra/oculta:
   Espec_DATec 76–78 (sistema Inovador), Espec_outros 79 (Outros), fabricante 82–83 e Alerta_EPS 91 (EPS = Sim), cihar 90 (fôrmas = EPS),
   Alerta_Inov 92 (fôrmas permanecem = Sim), **Trat_esgoto 109–112 (esgoto ≠ "Rede de Esgoto")**, Just_Prazo 162–163 (Z161 ≠ "") e a aba
   "Selo Casa Azul - Unid.Isolada" (Selo = Sim). O iPad não roda macro: o .xls agora sai com o bit "oculta" do ROW como a macro deixaria
   (`LINHAS_DA_MACRO_PCI`, `aplicarVisibilidadeDaMacroPci`, `PastaBiff8.definirLinhaOculta/definirAbaOculta`); o PDF (desenhado da
   planilha) omite as ocultas. Fórmulas, valores e cache intactos (validarXls limpo). Achado do mesmo tipo, no sentido inverso: DATec,
   fabricante e justificativa de prazo ficavam OCULTOS no .xls mesmo preenchidos — corrigido junto. Campo que a macro mostra e ficou
   vazio vira pendência.
3. [x] **Cronograma com pré-executado.** Não havia sugestão automática no sistema (o 8 → 25, 42, 59, 76, 93, 100 foi digitado, com o
   restante dividido como se não houvesse pré-executado). Agora: `sugerirCronogramaPci` (P > 0: 100 − P em N partes iguais, 2 casas,
   última = 100,00; P = 0: curva normal da CAIXA da faixa, proporcional ao prazo; sem valor do imóvel: partes iguais). Entra pelo botão
   existente "Dados automáticos" (e na abertura sem rascunho) depois das outras fontes — cronograma digitado e diferente vira conflito
   com confirmação; prazo/pré-executado/valor alterados refazem o cronograma só se ele estava vazio ou era a sugestão. Aviso novo na
   etapa final quando o último avanço é menor que metade da média (mostra a distribuição certa). Última etapa ≠ 100 continua bloqueando a
   geração com mensagem clara.

## Verificações (relatadas, sem mudança)

- Terreno 60.000 (AR73, "Valor proposto do terreno") × 120.000 no resumo (AP149): no modelo AP149 é a fórmula `=AR73` e AP152 =
  AP149 + AB142. Com o gerador atual (cache recalculado e PDF recalculado), os dois dão o mesmo valor (testado no modelo anonimizado e no
  modelo oficial). A divergência só aparece com resultado de fórmula antigo no arquivo (cache de um estado anterior). Custo de produção ≠
  valor do imóvel é dado digitado (serviços c/ BDI 171.005,71; com terreno 60.000 dá 231.005,71, R$ 1.005,71 acima de 230.000).
- "ATENÇÃO" (Z161) = `SE(prazo > BD158 [etapa em que a curva LENTA chega a 100%] ou prazo < BH158 [curva RÁPIDA] ou prazo > 24)`; a
  faixa da curva vem de AK74. Com 230.000 (faixa 1: lenta 13, rápida 5), prazo 6 não dispara — recalculado, Z161 = "". Só dispara com
  AK74 > 264.000 (faixa 2: rápida chega a 100% em 8 meses) ou com cache antigo.

## File List

- `drizzle/0178_engineer_profile_full_name.sql` (novo), `drizzle/schema.ts`
- `shared/engenheiro.ts`, `server/usuario-documentos.ts`, `server/pci-gerador.ts`, `client/src/components/admin/PerfilEngenheiroPanel.tsx`
- `shared/pci-gerador.ts`, `server/caixa/pci-gerador.ts`, `server/caixa/biff8.ts`, `client/src/components/obra/GeradorPciAba.tsx`
- `server/pci-s6-rt-esgoto-cronograma.test.ts` (novo), `server/pci-s09-db.test.ts`

## Change Log

- 04/12/2026 — @dev (Dex): implementação dos 3 itens + testes; migração 0178 escrita (NÃO aplicada).

## QA Results

**04/12/2026 — @qa (Quinn), portão sobre `a0784601` + `17ea17d7`: CONCERNS → PASS depois da correção abaixo.**

- **ALTO (corrigido no portão):** `ajustarCronogramaPci` olhava só as etapas do prazo ANTERIOR. Apagar o prazo e digitar de novo
  (prazo vazio = 0 etapas → corte vazio, tratado como "cronograma vazio") trocava o cronograma digitado à mão pela sugestão e o
  encurtava (ex.: 6 etapas digitadas → `[100]` com prazo 1 → sugestão de 12), sem confirmação. Agora vale o cronograma inteiro:
  só refaz se tudo estiver vazio ou se ele for exatamente a sugestão anterior (com as etapas seguintes vazias). Teste novo em
  `server/pci-s6-rt-esgoto-cronograma.test.ts`.
- **Verificado sem achado:** nome completo só sai por `dadosEngenheiroParaPci` (mesma regra/perfil ativo do CPF/CREA) e pelo
  `perfil` (mesmo `acessar` do CPF); `z.string().max(255)` + `validarPerfilEngenheiro` (controle e `<>` recusados); nada novo em log.
  Bit ROW: só o byte 12 (0x20) muda, tamanho igual; linha sem ROW devolve false e vira aviso. Cronograma: N=1, P=0, P=0,01,
  P=33,33, P=99,99 e P=100 testados — sem avanço negativo, última etapa exatamente 100; limite por etapa continua como aviso.
- **BAIXO (registro):** pendência nova "campo que a macro mostra e ficou vazio" também aparece com o esgoto ainda não escolhido
  (a macro mostra as linhas nesse caso — coerente, só mais avisos). O PDF simples (`gerarPdfPci`) ainda mostra campo oculto que
  tem valor; o PDF fiel segue as linhas ocultas.
- Testes: `tsc` limpo; `server/pci-*.test.ts` + `server/caixa/*` = 16 arquivos / 262 testes passando.
