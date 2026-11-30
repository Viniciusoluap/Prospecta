import { PDF } from "@libpdf/core";
import { assinarPdf, conferirValidade, type CertificadoSalvo, type MontarCadeia, type PosicaoAssinatura } from "./certificados-digitais";
import { pontoNaCaixa, type RotacaoPagina } from "./marca-assinatura";
import { geometriaDaPagina } from "./pdf-pagina";

/**
 * Assinador do Jurídico (30/11/2026, EPIC-032 S-1): assina qualquer PDF escolhido no aparelho com um certificado A1 já
 * guardado NESTE navegador. Tudo acontece aqui: o PDF, a senha e a chave privada não sobem para o servidor. A única
 * consulta ao servidor é a mesma do contrato (`juridico.montarCadeia`), que recebe só o certificado PÚBLICO.
 *
 * Coordenadas "na tela" estão em pontos (1/72 pol.), com origem no canto superior esquerdo da página COMO ELA APARECE no
 * leitor (já girada pelo /Rotate). A conversão para o espaço do PDF fica em `caixaParaPosicao`.
 */

export const MAX_PDF_ASSINADOR = 20 * 1024 * 1024;
/** Tamanho da marca na escala 1 (pt), e os limites do redimensionamento. */
export const MARCA_ASSINADOR = { w: 260, h: 70 } as const;
export const ESCALA_ASSINADOR = { min: 0.6, max: 1.6 } as const;
/** Menor marca aceita pela assinatura (a mesma regra de `assinarPdf`). */
const MENOR = { w: 50, h: 25 } as const;

export type CaixaPdf = { x: number; y: number; width: number; height: number };
export type PaginaPdf = {
  indice: number; caixa: CaixaPdf; rotacao: RotacaoPagina;
  /** Tamanho da página como aparece no leitor (pt). */
  largura: number; altura: number;
};
/** Marca na página como aparece na tela (pt, origem no canto superior esquerdo). */
export type CaixaNaTela = { x: number; y: number; w: number; h: number };
export type Atalho = "primeira" | "segunda" | "ultima";

const limitar = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export function validarArquivoPdf(arquivo: { name: string; type: string; size: number }): string | null {
  const pareceSerPdf = arquivo.type === "application/pdf" || (!arquivo.type || arquivo.type === "application/octet-stream") && /\.pdf$/i.test(arquivo.name);
  if (!pareceSerPdf) return "Escolha um arquivo PDF (.pdf).";
  if (!arquivo.size) return "O arquivo está vazio.";
  if (arquivo.size > MAX_PDF_ASSINADOR) return `O PDF tem mais de ${MAX_PDF_ASSINADOR / 1024 / 1024} MB. Reduza o arquivo antes de assinar.`;
  return null;
}

export function dimensoesNaTela(caixa: CaixaPdf, rotacao: RotacaoPagina) {
  return rotacao === 90 || rotacao === 270 ? { largura: caixa.height, altura: caixa.width } : { largura: caixa.width, altura: caixa.height };
}

/** Abre o PDF como a assinatura vai abrir e devolve a geometria de cada página. Recusa PDF protegido, corrompido ou vazio. */
export async function lerPdfParaAssinar(bytes: Uint8Array): Promise<PaginaPdf[]> {
  const inicio = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  if (!inicio.includes("%PDF-")) throw new Error("Este arquivo não é um PDF válido.");
  let pdf: PDF;
  try { pdf = await PDF.load(bytes); }
  catch { throw new Error("Não foi possível abrir este PDF: o arquivo parece corrompido."); }
  if (pdf.isEncrypted) throw new Error("Este PDF está protegido por senha ou criptografado. Salve uma cópia sem proteção e tente de novo.");
  const paginas = pdf.getPages();
  if (!paginas.length) throw new Error("Não foi possível abrir este PDF: o arquivo parece corrompido ou não tem páginas.");
  return paginas.map((page, indice) => {
    const { caixa, rotacao } = geometriaDaPagina(pdf, page);
    return { indice, caixa, rotacao, ...dimensoesNaTela(caixa, rotacao) };
  });
}

export function paginaDoAtalho(atalho: Atalho, total: number): number {
  if (!Number.isInteger(total) || total < 1) throw new Error("PDF sem páginas.");
  if (atalho === "primeira") return 0;
  if (atalho === "segunda") return Math.min(1, total - 1);
  return total - 1;
}

/** Nome do download: nome original + "-assinado.pdf" (sem repetir o sufixo quando o arquivo já foi assinado aqui). */
export function nomeAssinado(original: string): string {
  const semCaminho = original.split(/[\\/]/).pop() || "";
  let base = semCaminho.replace(/\.pdf$/i, "").split("").filter(ch => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) !== 127 && !/[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/.test(ch) && !'<>:"|?*'.includes(ch)).join("").replace(/\s+/g, " ").trim().slice(0, 150);
  base = base.replace(/-assinado$/i, "");
  return `${base || "documento"}-assinado.pdf`;
}

export function situacaoCertificado(c: Pick<CertificadoSalvo, "inicio" | "vencimento">, agora = new Date()): { usavel: boolean; texto: string } {
  try { conferirValidade(c, agora); return { usavel: true, texto: "Dentro da validade" }; }
  catch (e) { return { usavel: false, texto: e instanceof Error ? e.message : "Certificado fora da validade." }; }
}

/**
 * Marca da senha salva de um certificado: muda quando a senha é guardada de novo (iv novo) e vira "" quando é esquecida.
 * A tela só refaz a leitura da senha quando esta marca muda, para não apagar o que a pessoa digitou ao trocar de aba.
 */
export function marcaDaSenhaSalva(c: Pick<CertificadoSalvo, "id" | "senhaSalva"> | undefined): string {
  return c?.senhaSalva ? `${c.id}:${Array.from(c.senhaSalva.iv).join(",")}` : "";
}

export const MSG_CERTIFICADO_REMOVIDO = "Este certificado foi removido deste navegador. Escolha outro.";
export const MSG_SENHA_ESQUECIDA = "A senha salva deste certificado foi apagada neste navegador. Digite a senha para continuar.";

/**
 * Seleção depois de reler a lista (aba voltou a ficar visível, ou antes de assinar). Mantém o certificado escolhido se ele
 * ainda existe; se foi removido em outra aba, a seleção fica vazia e a tela avisa (`removido`). Sem seleção anterior
 * (primeira leitura), escolhe o padrão utilizável, ou o primeiro utilizável.
 */
export function selecaoAposAtualizar(rows: CertificadoSalvo[], atual: string, agora = new Date()): { id: string; removido: boolean } {
  if (atual) return rows.some(c => c.id === atual) ? { id: atual, removido: false } : { id: "", removido: true };
  const usaveis = rows.filter(c => situacaoCertificado(c, agora).usavel);
  return { id: usaveis.find(c => c.padrao)?.id || usaveis[0]?.id || "", removido: false };
}

export type ConferenciaAntesDeAssinar =
  | { ok: true; cert: CertificadoSalvo; usarSenhaSalva: boolean }
  | { ok: false; motivo: "removido" | "indisponivel" | "senha"; mensagem: string };

/**
 * Conferência feita IMEDIATAMENTE antes de assinar, sobre o registro RELIDO do armazenamento do navegador (nunca o objeto da
 * memória da tela, que pode estar velho se outra aba removeu, trocou ou esqueceu a senha do certificado):
 * - certificado não existe mais → recusa (`removido`);
 * - existe → usa o registro relido e reconfere a validade agora (vencido depois de carregado → recusa);
 * - a senha da memória só vale se a pessoa a digitou nesta tela, ou se a senha salva continua existindo (nesse caso a tela
 *   relê a senha salva do registro novo — `usarSenhaSalva`); senha salva esquecida em outra aba → pede de novo.
 */
export function conferirAntesDeAssinar(relidos: CertificadoSalvo[], id: string, senhaDigitadaAqui: boolean, agora = new Date()): ConferenciaAntesDeAssinar {
  const cert = id ? relidos.find(c => c.id === id) : undefined;
  if (!cert) return { ok: false, motivo: "removido", mensagem: MSG_CERTIFICADO_REMOVIDO };
  const situacao = situacaoCertificado(cert, agora);
  if (!situacao.usavel) return { ok: false, motivo: "indisponivel", mensagem: situacao.texto };
  if (senhaDigitadaAqui) return { ok: true, cert, usarSenhaSalva: false };
  if (!cert.senhaSalva) return { ok: false, motivo: "senha", mensagem: MSG_SENHA_ESQUECIDA };
  return { ok: true, cert, usarSenhaSalva: true };
}

/** Maior escala com a qual a marca cabe na página; `null` se nem a menor marca aceita cabe. */
function escalaMaxima(pagina: Pick<PaginaPdf, "largura" | "altura">) {
  const cabe = Math.min(ESCALA_ASSINADOR.max, pagina.largura / MARCA_ASSINADOR.w, pagina.altura / MARCA_ASSINADOR.h);
  return cabe * MARCA_ASSINADOR.w >= MENOR.w && cabe * MARCA_ASSINADOR.h >= MENOR.h ? cabe : null;
}

export function limitarEscala(escala: number, pagina: Pick<PaginaPdf, "largura" | "altura">): number {
  const max = escalaMaxima(pagina);
  if (max === null) throw new Error("Esta página é pequena demais para receber a assinatura.");
  const min = Math.min(ESCALA_ASSINADOR.min, max);
  return limitar(Number.isFinite(escala) ? escala : 1, min, max);
}

export const escalaDaCaixaNaTela = (c: CaixaNaTela) => c.w / MARCA_ASSINADOR.w;

/** Põe o canto superior esquerdo da marca em (x, y), sem deixá-la sair da página. */
export function posicionarCaixa(c: CaixaNaTela, x: number, y: number, pagina: Pick<PaginaPdf, "largura" | "altura">): CaixaNaTela {
  return { ...c, x: limitar(x, 0, Math.max(0, pagina.largura - c.w)), y: limitar(y, 0, Math.max(0, pagina.altura - c.h)) };
}

/** Centraliza a marca no ponto tocado. */
export const centralizarEm = (c: CaixaNaTela, cx: number, cy: number, pagina: Pick<PaginaPdf, "largura" | "altura">) =>
  posicionarCaixa(c, cx - c.w / 2, cy - c.h / 2, pagina);

/** Redimensiona preservando o centro e dentro dos limites. */
export function redimensionar(c: CaixaNaTela, escala: number, pagina: Pick<PaginaPdf, "largura" | "altura">): CaixaNaTela {
  const e = limitarEscala(escala, pagina);
  const w = MARCA_ASSINADOR.w * e, h = MARCA_ASSINADOR.h * e;
  return centralizarEm({ x: c.x, y: c.y, w, h }, c.x + c.w / 2, c.y + c.h / 2, pagina);
}

/** Marca inicial: escala 1 (ou a que couber), no canto inferior direito, com margem de 36 pt (meia polegada). */
export function caixaInicial(pagina: Pick<PaginaPdf, "largura" | "altura">): CaixaNaTela {
  const e = limitarEscala(1, pagina);
  const w = MARCA_ASSINADOR.w * e, h = MARCA_ASSINADOR.h * e;
  return posicionarCaixa({ x: 0, y: 0, w, h }, pagina.largura - w - 36, pagina.altura - h - 36, pagina);
}

/** Mantém a mesma posição relativa ao trocar de página (tamanhos diferentes) e garante que a marca cabe nela. */
export function levarParaPagina(c: CaixaNaTela, de: Pick<PaginaPdf, "largura" | "altura">, para: Pick<PaginaPdf, "largura" | "altura">): CaixaNaTela {
  const r = redimensionar({ ...c, x: 0, y: 0 }, escalaDaCaixaNaTela(c), para);
  const cx = ((c.x + c.w / 2) / de.largura) * para.largura, cy = ((c.y + c.h / 2) / de.altura) * para.altura;
  return centralizarEm(r, cx, cy, para);
}

/** Converte a marca posicionada na tela para o retângulo no espaço do PDF que `assinarPdf` desenha. */
export function caixaParaPosicao(pagina: PaginaPdf, c: CaixaNaTela): PosicaoAssinatura {
  const { caixa, rotacao } = pagina;
  const pagNoPdf = { x: caixa.x, y: caixa.y, largura: caixa.width, altura: caixa.height };
  const a = pontoNaCaixa(rotacao, pagNoPdf, c.x, c.y), b = pontoNaCaixa(rotacao, pagNoPdf, c.x + c.w, c.y + c.h);
  return {
    pagina: pagina.indice, girarComPagina: true,
    x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), largura: Math.abs(b.x - a.x), altura: Math.abs(b.y - a.y),
  };
}

/**
 * Assina o PDF no navegador com a mesma rotina do contrato (`assinarPdf`: PAdES B-B, SHA-256, atualização incremental —
 * as assinaturas anteriores continuam válidas) e a mesma marca visível.
 */
export async function assinarNoAssinador(bytes: Uint8Array, salvo: CertificadoSalvo, senha: string, indice: number, caixa: CaixaNaTela, montarCadeia?: MontarCadeia) {
  const paginas = await lerPdfParaAssinar(bytes);
  const pagina = paginas[indice];
  if (!pagina) throw new Error("Escolha uma página do PDF para a assinatura.");
  const ajustada = posicionarCaixa(caixa, caixa.x, caixa.y, pagina);
  return assinarPdf(bytes, salvo, senha, caixaParaPosicao(pagina, ajustada), montarCadeia);
}
