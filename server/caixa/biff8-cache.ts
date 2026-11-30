/**
 * S-3 do EPIC-030 (queixa do dono em 30/11/2026: "a PCI em PDF está correta, mas a PCI em XLS tá toda errada").
 *
 * O gerador grava as células de digitação, mas as fórmulas guardavam o resultado do MODELO (cache velho): o Excel
 * recalcula ao abrir e mostra certo; o app Arquivos do iPad, a prévia do Google Planilhas e qualquer leitor que use o
 * cache mostram o valor velho (Valor do Terreno 70.000, Custo Total 127.118,64…). O PDF saía certo porque recalcula.
 *
 * Aqui o arquivo já preenchido é lido de novo, TODAS as fórmulas de TODAS as abas são recalculadas pelo mesmo avaliador
 * do PDF (`AvaliadorBiff8`) e o resultado vira o cache de cada registro FORMULA. Fórmula, formato, estilo, validação,
 * macro e desenho não mudam. O que o avaliador não sabe calcular fica com o cache de antes e vai para `naoCalculadas`
 * (o Excel continua recalculando ao abrir: o RECALCID do modelo é mais antigo que o do Excel atual).
 */
import { PastaBiff8, type ResultadoEmCache } from "./biff8.js";
import { AvaliadorBiff8 } from "./biff8-formulas.js";
import { ErroXls, letrasDaColuna, PlanilhaBiff8, type ValorBruto } from "./biff8-planilha.js";

const CODIGO_ERRO: Record<string, number> = { "#NULL!": 0x00, "#DIV/0!": 0x07, "#VALUE!": 0x0f, "#REF!": 0x17, "#NAME?": 0x1d, "#NUM!": 0x24, "#N/A": 0x2a };
/** Texto maior que isso não cabe num STRING sem CONTINUE: fica o cache antigo. */
const MAX_TEXTO_CACHE = 4000;

export interface RelatorioCache {
  /** Fórmulas encontradas em todas as abas. */
  formulas: number;
  /** Fórmulas com o resultado recalculado gravado. */
  gravadas: number;
  /** Quantas dessas mudaram de valor em relação ao cache anterior. */
  alteradas: number;
  /** Fórmulas que ficaram com o cache anterior: aba, endereço e motivo. */
  naoCalculadas: { aba: string; celula: string; motivo: string }[];
}

export function valorParaCache(v: ValorBruto): ResultadoEmCache | undefined {
  if (v instanceof ErroXls) {
    const codigo = CODIGO_ERRO[v.codigo];
    return codigo === undefined ? undefined : { tipo: "erro", codigo };
  }
  if (v === null) return { tipo: "numero", valor: 0 };
  if (typeof v === "number") return Number.isFinite(v) ? { tipo: "numero", valor: v } : { tipo: "erro", codigo: 0x24 };
  if (typeof v === "boolean") return { tipo: "logico", valor: v };
  return v.length > MAX_TEXTO_CACHE ? undefined : { tipo: "texto", valor: v };
}

/**
 * Recalcula todas as fórmulas da pasta e grava o resultado em cache. Chamar por último, depois de todas as escritas
 * (células, fotos, cores). `hoje` fixa TODAY/NOW (o modelo atual não usa; fica para não depender do relógio).
 */
export function gravarResultadosRecalculados(pasta: PastaBiff8, opcoes: { hoje?: Date } = {}): RelatorioCache {
  const leitura = PlanilhaBiff8.abrir(pasta.salvar());
  const av = new AvaliadorBiff8(leitura);
  if (opcoes.hoje) av.hoje = opcoes.hoje;
  const naoCalculadas: RelatorioCache["naoCalculadas"] = [];
  let formulas = 0;
  const { gravadas, alteradas } = pasta.gravarCachesDasFormulas((indiceAba, linha, coluna) => {
    const aba = leitura.abas[indiceAba];
    if (!aba) return undefined;
    formulas++;
    const r = av.resultado(aba, linha, coluna);
    const celula = `${letrasDaColuna(coluna)}${linha + 1}`;
    if (r.cache) {
      naoCalculadas.push({ aba: aba.nome, celula, motivo: r.motivo ?? "não calculada" });
      return undefined;
    }
    const cache = valorParaCache(r.valor);
    if (!cache) naoCalculadas.push({ aba: aba.nome, celula, motivo: "resultado sem representação no cache" });
    return cache;
  });
  naoCalculadas.reverse();
  return { formulas, gravadas, alteradas, naoCalculadas };
}

/**
 * Linha de log do recálculo (S-3 do EPIC-030, portão de QA): só contagens, motivos (nome da função/elemento) e endereços —
 * nunca valores nem dados do cliente. Devolve `null` quando todas as fórmulas foram recalculadas.
 */
export function resumoParaLog(evento: string, rel: RelatorioCache): string | null {
  if (!rel.naoCalculadas.length) return null;
  const motivos: Record<string, number> = {};
  for (const n of rel.naoCalculadas) motivos[n.motivo] = (motivos[n.motivo] ?? 0) + 1;
  return JSON.stringify({
    evento,
    formulas: rel.formulas,
    gravadas: rel.gravadas,
    foraDoRecalculo: rel.naoCalculadas.length,
    motivos,
    celulas: rel.naoCalculadas.slice(0, 20).map((n) => `${n.aba}!${n.celula}`),
  });
}
