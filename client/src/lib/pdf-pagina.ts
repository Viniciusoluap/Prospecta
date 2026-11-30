import { PdfArray, PdfDict, PdfNumber, PdfRef, type PDF } from "@libpdf/core";
import type { RotacaoPagina } from "./marca-assinatura";

/**
 * Geometria da página como os leitores (pdf.js, Adobe) a mostram. A @libpdf/core 0.5.3 tem dois limites aqui:
 * `getCropBox()` devolve x2/y2 no lugar de largura/altura quando a caixa não começa em 0,0, e nem ela nem `rotation`
 * olham os valores HERDADOS da árvore de páginas (/MediaBox, /CropBox, /Rotate e /Resources podem estar só no nó /Pages).
 */

type PdfPage = ReturnType<PDF["getPage"]> & object;
type Valor = ReturnType<PdfDict["get"]>;
export type CaixaPagina = { x: number; y: number; width: number; height: number };
const HERDAVEIS = ["Resources", "MediaBox", "CropBox", "Rotate"] as const;
const CARTA = { x: 0, y: 0, width: 612, height: 792 };

const resolver = (pdf: PDF, v: Valor) => v instanceof PdfRef ? pdf.getObject(v) ?? undefined : v;

/** Valor da própria página ou herdado de um /Pages acima (até 32 níveis, contra laço). */
function herdado(pdf: PDF, page: PdfPage, nome: string): Valor {
  let atual: unknown = page.dict;
  for (let i = 0; i < 32 && atual instanceof PdfDict; i++) {
    const v = atual.get(nome);
    if (v !== undefined && v !== null) return v;
    atual = resolver(pdf, atual.get("Parent"));
  }
  return undefined;
}

function caixa(pdf: PDF, v: Valor): CaixaPagina | null {
  const arr = resolver(pdf, v);
  if (!(arr instanceof PdfArray) || arr.length < 4) return null;
  const n = [0, 1, 2, 3].map(i => { const x = resolver(pdf, arr.at(i)); return x instanceof PdfNumber ? x.value : NaN; });
  if (!n.every(Number.isFinite)) return null;
  const [x1, x2] = [Math.min(n[0], n[2]), Math.max(n[0], n[2])], [y1, y2] = [Math.min(n[1], n[3]), Math.max(n[1], n[3])];
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

/** Área visível (CropBox ∩ MediaBox, como o pdf.js) e rotação (/Rotate múltiplo de 90, senão 0). */
export function geometriaDaPagina(pdf: PDF, page: PdfPage): { caixa: CaixaPagina; rotacao: RotacaoPagina } {
  const media = caixa(pdf, herdado(pdf, page, "MediaBox")) ?? CARTA;
  const corte = caixa(pdf, herdado(pdf, page, "CropBox"));
  let visivel = media;
  if (corte) {
    const x1 = Math.max(media.x, corte.x), y1 = Math.max(media.y, corte.y);
    const x2 = Math.min(media.x + media.width, corte.x + corte.width), y2 = Math.min(media.y + media.height, corte.y + corte.height);
    if (x2 > x1 && y2 > y1) visivel = { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
  }
  const r = resolver(pdf, herdado(pdf, page, "Rotate"));
  const graus = r instanceof PdfNumber && Number.isInteger(r.value) && r.value % 90 === 0 ? ((r.value % 360) + 360) % 360 : 0;
  return { caixa: visivel, rotacao: graus as RotacaoPagina };
}

/**
 * Copia para a própria página o que ela herda (/Resources, caixas e /Rotate), sem mudar o que o leitor mostra. Sem isso,
 * ao desenhar a marca a biblioteca criaria um /Resources vazio na página e o texto original perderia as fontes.
 */
export function materializarHerdados(pdf: PDF, page: PdfPage) {
  for (const nome of HERDAVEIS) {
    if (page.dict.get(nome) !== undefined) continue;
    const v = herdado(pdf, page, nome);
    if (v !== undefined) page.dict.set(nome, v);
  }
}
