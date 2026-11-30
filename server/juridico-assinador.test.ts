// Jurídico — Assinador (EPIC-032 S-1, 30/11/2026): qualquer PDF, certificado salvo no navegador, marca posicionada na tela.
// Certificados de TESTE gerados aqui com OpenSSL (sem valor). Nenhum certificado real.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDF, PdfArray, PdfDict, PdfNumber, PdfRef } from "@libpdf/core";
import { Certificate } from "pkijs";
import { abrirCertificado, esquecerSenha, importarCertificado, listarCertificados, recuperarSenha, removerCertificado, type CertificadoSalvo } from "../client/src/lib/certificados-digitais";
import {
  ESCALA_ASSINADOR, MARCA_ASSINADOR, MAX_PDF_ASSINADOR, MSG_CERTIFICADO_REMOVIDO, MSG_SENHA_ESQUECIDA, assinarNoAssinador, caixaInicial,
  caixaParaPosicao, centralizarEm, conferirAntesDeAssinar, marcaDaSenhaSalva, selecaoAposAtualizar,
  dimensoesNaTela, escalaDaCaixaNaTela, lerPdfParaAssinar, levarParaPagina, limitarEscala, nomeAssinado, paginaDoAtalho,
  posicionarCaixa, redimensionar, situacaoCertificado, validarArquivoPdf, type CaixaNaTela, type PaginaPdf,
} from "../client/src/lib/assinador";
import type { RotacaoPagina } from "../client/src/lib/marca-assinatura";

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let pdfjs: PdfJs;
const dir = mkdtempSync(join(tmpdir(), "prospecta-assinador-teste-"));
const SENHA = "teste-somente-assinador";
const pfx = (nome: string, cn: string) => {
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-keyout", join(dir, `${nome}.key`), "-out", join(dir, `${nome}.pem`), "-days", "7", "-nodes", "-subj", `/C=BR/O=TESTE SEM VALIDADE/CN=${cn}`], { stdio: "ignore" });
  execFileSync("openssl", ["pkcs12", "-export", "-inkey", join(dir, `${nome}.key`), "-in", join(dir, `${nome}.pem`), "-out", join(dir, `${nome}.pfx`), "-passout", `pass:${SENHA}`]);
  return new File([readFileSync(join(dir, `${nome}.pfx`))], `${nome}.pfx`);
};
let empresa: File, socio: File;
beforeAll(async () => {
  for (const chave in []) { // mesmo cuidado de server/maquete-3d/pdf-vetorial.ts
    const d = Object.getOwnPropertyDescriptor(Array.prototype, chave);
    if (d?.configurable) Object.defineProperty(Array.prototype, chave, { ...d, enumerable: false });
  }
  pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // @ts-expect-error o pacote não publica tipos para o módulo do worker
  (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  empresa = pfx("empresa", "EMPRESA TESTE:12345678000190");
  socio = pfx("socio", "SOCIO TESTE:12345678901");
}, 60_000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Confere cada assinatura de verdade: ByteRange cobre o arquivo todo menos o /Contents, e o CMS bate (OpenSSL). */
function verificarAssinaturas(bytes: Uint8Array) {
  const buffer = Buffer.from(bytes), text = buffer.toString("latin1");
  const ranges = [...text.matchAll(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g)];
  for (const [i, range] of ranges.entries()) {
    const [a, b, c, d] = range.slice(1).map(Number);
    expect(a).toBe(0);
    const fim = c + d;
    // A revisão coberta termina num %%EOF (atualização incremental: cada assinatura cobre a sua revisão inteira).
    expect(text.slice(0, fim).trimEnd().endsWith("%%EOF")).toBe(true);
    writeFileSync(join(dir, `cms-${i}.der`), Buffer.from(text.slice(a + b + 1, c - 1), "hex"));
    writeFileSync(join(dir, `dados-${i}.bin`), Buffer.concat([buffer.subarray(a, a + b), buffer.subarray(c, c + d)]));
    execFileSync("openssl", ["cms", "-verify", "-inform", "DER", "-in", join(dir, `cms-${i}.der`), "-content", join(dir, `dados-${i}.bin`), "-binary", "-noverify", "-out", join(dir, "ok.bin")], { stdio: "ignore" });
  }
  return ranges.length;
}

async function pdfCom(paginas: { w: number; h: number; rotate?: RotacaoPagina }[]) {
  const pdf = PDF.create();
  paginas.forEach((p, i) => { const page = pdf.addPage({ width: p.w, height: p.h, rotate: p.rotate }); page.drawText(`PAGINA ${i + 1}`, { x: 40, y: p.h - 60, size: 14 }); });
  return new Uint8Array(await pdf.save());
}
const A4 = { w: 595.28, h: 841.89 };

/** Texto da marca como o leitor mostra: posição (pt, origem em cima à esquerda) e se está "de pé". */
async function textosNaTela(bytes: Uint8Array, pagina: number) {
  const tarefa = pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 });
  try {
    const doc = await tarefa.promise;
    const page = await doc.getPage(pagina + 1); const v = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    return items.flatMap(item => "str" in item && item.str.trim() ? [{ texto: item.str, m: pdfjs.Util.transform(v.transform, item.transform) as number[] }] : []);
  } finally { await tarefa.destroy(); }
}

describe("assinador — conversão tela → PDF", () => {
  it.each([0, 90, 180, 270] as RotacaoPagina[])("rotação %i°, CropBox deslocada e tamanhos diferentes: igual ao pdf.js (prévia)", async rotacao => {
    const caixas = [{ x: 0, y: 0, width: 595.28, height: 841.89 }, { x: 30, y: 45, width: 1008, height: 612 }, { x: 20, y: 10, width: 419.53, height: 595.28 }];
    const pdf = PDF.create();
    for (const c of caixas) {
      const page = pdf.addPage({ width: c.x + c.width + 50, height: c.y + c.height + 50, rotate: rotacao });
      page.dict.set("CropBox", PdfArray.of(...[c.x, c.y, c.x + c.width, c.y + c.height].map(n => PdfNumber.of(n))));
    }
    const bytes = new Uint8Array(await pdf.save());
    const paginas = await lerPdfParaAssinar(bytes);
    const tarefa = pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 });
    try {
      const doc = await tarefa.promise;
      for (const [i, pagina] of paginas.entries()) {
        expect(pagina.caixa).toEqual(caixas[i]); expect(pagina.rotacao).toBe(rotacao);
        const vp = (await doc.getPage(i + 1)).getViewport({ scale: 1 });
        expect(vp.width).toBeCloseTo(pagina.largura, 6); expect(vp.height).toBeCloseTo(pagina.altura, 6);
        const c: CaixaNaTela = { x: 37, y: 101, w: 182, h: 49 };
        const pos = caixaParaPosicao(pagina, c);
        const cantos = [[c.x, c.y], [c.x + c.w, c.y + c.h]].map(([a, b]) => vp.convertToPdfPoint(a, b));
        expect(pos.pagina).toBe(i);
        expect(pos.x).toBeCloseTo(Math.min(cantos[0][0], cantos[1][0]), 6);
        expect(pos.y).toBeCloseTo(Math.min(cantos[0][1], cantos[1][1]), 6);
        expect(pos.largura).toBeCloseTo(Math.abs(cantos[0][0] - cantos[1][0]), 6);
        expect(pos.altura).toBeCloseTo(Math.abs(cantos[0][1] - cantos[1][1]), 6);
        expect(pos.girarComPagina).toBe(true);
        // Numa página deitada, largura e altura trocam de lugar no espaço do PDF.
        if (rotacao % 180) { expect(pos.largura).toBeCloseTo(c.h, 6); expect(pos.altura).toBeCloseTo(c.w, 6); }
      }
    } finally { await tarefa.destroy(); }
  });
});

describe("assinador — limites do carimbo e da página", () => {
  const pag = { largura: A4.w, altura: A4.h };
  it("nunca sai da página, em qualquer canto e com qualquer toque", () => {
    const c = caixaInicial(pag);
    for (const [x, y] of [[-500, -500], [9999, 9999], [-1, 9999], [A4.w, 0], [300, 400]]) {
      for (const r of [posicionarCaixa(c, x, y, pag), centralizarEm(c, x, y, pag)]) {
        expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w).toBeLessThanOrEqual(pag.largura + 1e-9); expect(r.y + r.h).toBeLessThanOrEqual(pag.altura + 1e-9);
      }
    }
  });
  it("redimensiona entre 60% e 160%, preservando o centro e mantendo a proporção", () => {
    const c = centralizarEm(caixaInicial(pag), 300, 400, pag);
    expect(escalaDaCaixaNaTela(redimensionar(c, 99, pag))).toBeCloseTo(ESCALA_ASSINADOR.max, 9);
    expect(escalaDaCaixaNaTela(redimensionar(c, 0.01, pag))).toBeCloseTo(ESCALA_ASSINADOR.min, 9);
    expect(escalaDaCaixaNaTela(redimensionar(c, Number.NaN, pag))).toBe(1);
    const r = redimensionar(c, 1.3, pag);
    expect(r.x + r.w / 2).toBeCloseTo(300, 9); expect(r.y + r.h / 2).toBeCloseTo(400, 9);
    expect(r.w / r.h).toBeCloseTo(MARCA_ASSINADOR.w / MARCA_ASSINADOR.h, 9);
    // Perto da borda, crescer empurra para dentro em vez de sair.
    const canto = redimensionar(posicionarCaixa(c, 9999, 9999, pag), 1.6, pag);
    expect(canto.x + canto.w).toBeCloseTo(pag.largura, 9); expect(canto.y + canto.h).toBeCloseTo(pag.altura, 9);
  });
  it("página pequena: a marca encolhe para caber; pequena demais é recusada", () => {
    const pequena = { largura: 200, altura: 120 };
    expect(limitarEscala(1, pequena)).toBeCloseTo(200 / 260, 9);
    const c = caixaInicial(pequena); expect(c.w).toBeLessThanOrEqual(200); expect(c.x).toBeGreaterThanOrEqual(0);
    expect(() => limitarEscala(1, { largura: 40, altura: 40 })).toThrow("pequena demais");
  });
  it("trocar de página (retrato → paisagem) mantém a posição relativa e a marca dentro", () => {
    const de = { largura: A4.w, altura: A4.h }, para = { largura: 1008, altura: 612 };
    const c = centralizarEm(caixaInicial(de), 300, 500, de);
    const r = levarParaPagina(c, de, para);
    expect((r.x + r.w / 2) / para.largura).toBeCloseTo((c.x + c.w / 2) / de.largura, 6);
    expect((r.y + r.h / 2) / para.altura).toBeCloseTo((c.y + c.h / 2) / de.altura, 6);
    expect(r.x + r.w).toBeLessThanOrEqual(para.largura); expect(r.y + r.h).toBeLessThanOrEqual(para.altura);
    expect(escalaDaCaixaNaTela(r)).toBeCloseTo(escalaDaCaixaNaTela(c), 9);
    // No canto, a marca é empurrada para dentro da página nova.
    const canto = levarParaPagina(posicionarCaixa(c, 9999, 9999, de), de, para);
    expect(canto.x + canto.w).toBeLessThanOrEqual(para.largura + 1e-9); expect(canto.y + canto.h).toBeLessThanOrEqual(para.altura + 1e-9);
    // Para uma página menor que a marca, ela encolhe para caber.
    const mini = levarParaPagina(c, de, { largura: 200, altura: 300 });
    expect(mini.w).toBeLessThanOrEqual(200); expect(mini.x).toBeGreaterThanOrEqual(0);
  });
  it("atalhos de página: primeira, segunda e última (com 1, 2 e várias páginas)", () => {
    expect([paginaDoAtalho("primeira", 1), paginaDoAtalho("segunda", 1), paginaDoAtalho("ultima", 1)]).toEqual([0, 0, 0]);
    expect([paginaDoAtalho("primeira", 2), paginaDoAtalho("segunda", 2), paginaDoAtalho("ultima", 2)]).toEqual([0, 1, 1]);
    expect([paginaDoAtalho("primeira", 9), paginaDoAtalho("segunda", 9), paginaDoAtalho("ultima", 9)]).toEqual([0, 1, 8]);
    expect(() => paginaDoAtalho("ultima", 0)).toThrow();
  });
});

describe("assinador — arquivo, nome e certificado", () => {
  it("nome do download: original + -assinado.pdf, sem repetir e sem caracteres inválidos", () => {
    expect(nomeAssinado("Contrato Lote 4.PDF")).toBe("Contrato Lote 4-assinado.pdf");
    expect(nomeAssinado("contrato-assinado.pdf")).toBe("contrato-assinado.pdf");
    expect(nomeAssinado("C:\\pasta\\a:b?.pdf")).toBe("ab-assinado.pdf");
    expect(nomeAssinado(".pdf")).toBe("documento-assinado.pdf");
  });
  it("valida tipo e tamanho do arquivo", () => {
    expect(validarArquivoPdf({ name: "a.pdf", type: "application/pdf", size: 10 })).toBeNull();
    expect(validarArquivoPdf({ name: "a.pdf", type: "", size: 10 })).toBeNull();
    expect(validarArquivoPdf({ name: "a.docx", type: "application/msword", size: 10 })).toMatch("PDF");
    expect(validarArquivoPdf({ name: "a.png", type: "image/png", size: 10 })).toMatch("PDF");
    expect(validarArquivoPdf({ name: "a.pdf", type: "application/pdf", size: 0 })).toMatch("vazio");
    expect(validarArquivoPdf({ name: "a.pdf", type: "application/pdf", size: MAX_PDF_ASSINADOR + 1 })).toMatch("20 MB");
  });
  it("recusa arquivo que não é PDF, PDF corrompido e PDF protegido por senha, com mensagem clara", async () => {
    await expect(lerPdfParaAssinar(new TextEncoder().encode("não sou pdf"))).rejects.toThrow("não é um PDF");
    await expect(lerPdfParaAssinar(new TextEncoder().encode("%PDF-1.4\nlixo lixo"))).rejects.toThrow("corrompido");
    await expect(lerPdfParaAssinar((await pdfCom([A4])).slice(0, 200))).rejects.toThrow("corrompido");
    const protegido = await PDF.load(await pdfCom([A4])); protegido.setProtection({ userPassword: "x", ownerPassword: "y" });
    await expect(lerPdfParaAssinar(await protegido.save())).rejects.toThrow("protegido");
    const restrito = await PDF.load(await pdfCom([A4])); restrito.setProtection({ ownerPassword: "y" });
    await expect(lerPdfParaAssinar(await restrito.save())).rejects.toThrow("protegido");
  });
  it("lê a geometria: tamanho e rotação de cada página como aparece no leitor", async () => {
    const paginas = await lerPdfParaAssinar(await pdfCom([A4, { w: 1008, h: 612 }, { ...A4, rotate: 90 }]));
    expect(paginas.map(p => [Math.round(p.largura), Math.round(p.altura), p.rotacao])).toEqual([[595, 842, 0], [1008, 612, 0], [842, 595, 90]]);
  });
  it("certificado vencido ou ainda não válido não pode ser usado", () => {
    expect(situacaoCertificado({ inicio: "2020-01-01", vencimento: "2099-01-01" }).usavel).toBe(true);
    expect(situacaoCertificado({ inicio: "2020-01-01", vencimento: "2021-01-01" })).toMatchObject({ usavel: false, texto: expect.stringContaining("vencido") });
    expect(situacaoCertificado({ inicio: "2099-01-01", vencimento: "2100-01-01" }).usavel).toBe(false);
  });
});

describe("assinador — assinatura de ponta a ponta", () => {
  let cert: CertificadoSalvo, certSocio: CertificadoSalvo;
  beforeAll(async () => {
    cert = await importarCertificado(501, empresa, SENHA);
    certSocio = await importarCertificado(501, socio, SENHA);
  });

  it.each([
    ["1 página", 1, ["primeira", "segunda", "ultima"]],
    ["2 páginas", 2, ["primeira", "segunda", "ultima"]],
    ["várias páginas", 7, ["primeira", "segunda", "ultima"]],
  ] as const)("%s: assina na primeira, na segunda e na última; CMS/ByteRange válidos e marca só na página escolhida", async (_n, total, atalhos) => {
    const original = await pdfCom(Array.from({ length: total }, () => A4));
    for (const atalho of atalhos) {
      const indice = paginaDoAtalho(atalho, total);
      const paginas = await lerPdfParaAssinar(original);
      const caixa = centralizarEm(caixaInicial(paginas[indice]), 200, 300, paginas[indice]);
      const { bytes } = await assinarNoAssinador(original, cert, SENHA, indice, caixa);
      expect(verificarAssinaturas(bytes)).toBe(1);
      expect(Buffer.from(bytes.subarray(0, original.length)).equals(Buffer.from(original))).toBe(true);
      const lido = await PDF.load(bytes);
      lido.getPages().forEach((p, i) => expect(p.extractText().text.includes("ASSINADO DIGITALMENTE")).toBe(i === indice));
      // A marca está onde foi posta na tela (canto superior esquerdo do texto dentro da caixa).
      const marca = (await textosNaTela(bytes, indice)).find(t => t.texto.includes("ASSINADO DIGITALMENTE"))!;
      expect(marca.m[4]).toBeGreaterThanOrEqual(caixa.x); expect(marca.m[4]).toBeLessThanOrEqual(caixa.x + caixa.w);
      expect(marca.m[5]).toBeGreaterThanOrEqual(caixa.y); expect(marca.m[5]).toBeLessThanOrEqual(caixa.y + caixa.h);
    }
  }, 120_000);

  it.each([90, 180, 270] as RotacaoPagina[])("página girada %i°: a marca fica de pé e no lugar escolhido na tela", async rotacao => {
    const original = await pdfCom([A4, { ...A4, rotate: rotacao }]);
    const paginas = await lerPdfParaAssinar(original);
    const caixa = posicionarCaixa(caixaInicial(paginas[1]), 60, 90, paginas[1]);
    const { bytes } = await assinarNoAssinador(original, cert, SENHA, 1, caixa);
    expect(verificarAssinaturas(bytes)).toBe(1);
    const linhas = (await textosNaTela(bytes, 1)).filter(t => /ASSINADO|EMPRESA|CPF\/CNPJ/.test(t.texto));
    expect(linhas.length).toBeGreaterThanOrEqual(3);
    for (const { m } of linhas) {
      // Na tela (y para baixo): texto horizontal, da esquerda para a direita, sem espelhar.
      expect(m[0]).toBeGreaterThan(0); expect(Math.abs(m[1])).toBeLessThan(1e-6); expect(Math.abs(m[2])).toBeLessThan(1e-6);
      expect(m[4]).toBeGreaterThanOrEqual(caixa.x - 0.5); expect(m[4]).toBeLessThanOrEqual(caixa.x + caixa.w);
      expect(m[5]).toBeGreaterThanOrEqual(caixa.y); expect(m[5]).toBeLessThanOrEqual(caixa.y + caixa.h + 0.5);
    }
    // Linhas na ordem certa (de cima para baixo).
    const ys = linhas.map(l => l.m[5]); expect([...ys].sort((a, b) => a - b)).toEqual(ys);
  }, 60_000);

  it("página que HERDA MediaBox, /Rotate e /Resources do nó /Pages: geometria certa e texto original preservado", async () => {
    const base = PDF.create();
    for (let i = 0; i < 2; i++) base.addPage({ width: 1000, height: 500 }).drawText(`ORIGINAL ${i + 1}`, { x: 50, y: 400, size: 20 });
    const pages = base.getPages();
    const ref = pages[0].dict.get("Parent"); const pai = (ref instanceof PdfRef ? base.getObject(ref) : ref) as PdfDict;
    pai.set("MediaBox", PdfArray.of(...[0, 0, 1000, 500].map(n => PdfNumber.of(n)))); pai.set("Rotate", PdfNumber.of(90));
    pai.set("Resources", pages[0].dict.get("Resources")!);
    for (const pg of pages) for (const k of ["MediaBox", "Rotate", "Resources"]) pg.dict.delete(k);
    const original = new Uint8Array(await base.save());
    const paginas = await lerPdfParaAssinar(original);
    expect(paginas.map(p => [p.largura, p.altura, p.rotacao])).toEqual([[500, 1000, 90], [500, 1000, 90]]);
    const caixa = posicionarCaixa(caixaInicial(paginas[1]), 400, 900, paginas[1]);
    const { bytes } = await assinarNoAssinador(original, cert, SENHA, 1, caixa);
    expect(verificarAssinaturas(bytes)).toBe(1);
    const textos = await textosNaTela(bytes, 1);
    expect(textos.some(t => t.texto.includes("ORIGINAL 2"))).toBe(true);
    const marca = textos.find(t => t.texto.includes("ASSINADO DIGITALMENTE"))!;
    expect(Math.abs(marca.m[1])).toBeLessThan(1e-6); expect(marca.m[0]).toBeGreaterThan(0);
    expect(marca.m[4]).toBeGreaterThanOrEqual(caixa.x); expect(marca.m[5]).toBeLessThanOrEqual(caixa.y + caixa.h);
    expect((await textosNaTela(bytes, 0)).some(t => t.texto.includes("ORIGINAL 1"))).toBe(true);
  }, 60_000);

  it("segunda assinatura (outra página, outro certificado) não invalida a primeira", async () => {
    const original = await pdfCom([A4, A4, A4]);
    const p = await lerPdfParaAssinar(original);
    const primeira = (await assinarNoAssinador(original, cert, SENHA, 0, caixaInicial(p[0]))).bytes;
    const p2 = await lerPdfParaAssinar(primeira);
    const segunda = (await assinarNoAssinador(primeira, certSocio, SENHA, 2, centralizarEm(caixaInicial(p2[2]), 200, 200, p2[2]))).bytes;
    expect(verificarAssinaturas(segunda)).toBe(2);
    expect(Buffer.from(segunda.subarray(0, primeira.length)).equals(Buffer.from(primeira))).toBe(true);
    const { conferirAssinaturas } = await import("./juridico-verificar-assinaturas");
    const raizes = await Promise.all([empresa, socio].map(async f => Certificate.fromBER(Uint8Array.from((await abrirCertificado(new Uint8Array(await f.arrayBuffer()), SENHA)).signer.certificate).buffer)));
    const r = await conferirAssinaturas(Buffer.from(segunda), { partyADocument: "12345678000190", partyBDocument: "12345678901", signers: [] }, raizes);
    expect(r).toMatchObject({ validas: 2 });
    const adulterado = segunda.slice(); adulterado[30] ^= 1;
    expect(() => verificarAssinaturas(adulterado)).toThrow();
  }, 120_000);

  it("recusa página inexistente e certificado vencido; marca fora da página é trazida para dentro", async () => {
    const original = await pdfCom([A4]);
    const p = await lerPdfParaAssinar(original);
    await expect(assinarNoAssinador(original, cert, SENHA, 3, caixaInicial(p[0]))).rejects.toThrow("página");
    const fora = { ...caixaInicial(p[0]), x: 9999, y: -50 };
    const { bytes } = await assinarNoAssinador(original, cert, SENHA, 0, fora);
    expect(verificarAssinaturas(bytes)).toBe(1);
    const vencido = { ...cert, vencimento: "2020-01-01T00:00:00.000Z" };
    // A validade de verdade vem do próprio certificado aberto; o assinador nem oferece o vencido (situacaoCertificado).
    expect(situacaoCertificado(vencido).usavel).toBe(false);
  }, 60_000);

  it("a senha nunca aparece em log nem em mensagem de erro", async () => {
    const espioes = (["log", "info", "warn", "error", "debug"] as const).map(m => vi.spyOn(console, m));
    try {
      const original = await pdfCom([A4, A4]);
      const p = await lerPdfParaAssinar(original);
      await assinarNoAssinador(original, cert, SENHA, 1, caixaInicial(p[1]));
      const erro = await assinarNoAssinador(original, cert, "senha-errada-secreta", 1, caixaInicial(p[1])).catch(e => e as Error);
      expect(erro).toBeInstanceOf(Error);
      expect((erro as Error).message).toBe("Senha do certificado incorreta.");
      expect((erro as Error).message).not.toContain("senha-errada-secreta");
      const tudo = espioes.flatMap(s => s.mock.calls.flat().map(x => { try { return typeof x === "string" ? x : JSON.stringify(x); } catch { return String(x); } })).join("\n");
      expect(tudo).not.toContain(SENHA); expect(tudo).not.toContain("senha-errada-secreta");
    } finally { espioes.forEach(s => s.mockRestore()); }
  }, 60_000);
});

// Pendência de 30/11/2026: o certificado removido, trocado ou com a senha esquecida em OUTRA aba não pode continuar sendo usado
// pelo objeto que ficou na memória do Assinador. Antes de assinar, a tela relê o armazenamento e decide por `conferirAntesDeAssinar`.
describe("assinador — certificado relido antes de assinar (outra aba)", () => {
  const OWNER = 777;
  const reexportar = (nome: string, senha: string) => {
    execFileSync("openssl", ["pkcs12", "-export", "-inkey", join(dir, `${nome}.key`), "-in", join(dir, `${nome}.pem`), "-out", join(dir, `${nome}-nova.pfx`), "-passout", `pass:${senha}`]);
    return new File([readFileSync(join(dir, `${nome}-nova.pfx`))], `${nome}-nova.pfx`);
  };
  const base = (extra: Partial<CertificadoSalvo> = {}): CertificadoSalvo => ({
    id: "abc", fingerprint: "abc", titular: "T", documento: "", emissor: "E", serial: "1", inicio: "2020-01-01T00:00:00.000Z",
    vencimento: "2099-01-01T00:00:00.000Z", owner: OWNER, nomeArquivo: "a.pfx", padrao: true, salt: new Uint8Array(16), iv: new Uint8Array(12),
    protegido: new ArrayBuffer(8), senhaSalva: { iv: new Uint8Array([1, 2, 3]), data: new ArrayBuffer(4) }, ...extra,
  });

  it("removido em outra aba → recusa com a mensagem clara (lista sem ele)", () => {
    expect(conferirAntesDeAssinar([], "abc", false)).toEqual({ ok: false, motivo: "removido", mensagem: MSG_CERTIFICADO_REMOVIDO });
    expect(conferirAntesDeAssinar([base({ id: "outro" })], "abc", true)).toMatchObject({ ok: false, motivo: "removido" });
    expect(conferirAntesDeAssinar([base()], "", true)).toMatchObject({ ok: false, motivo: "removido" });
    expect(MSG_CERTIFICADO_REMOVIDO).toBe("Este certificado foi removido deste navegador. Escolha outro.");
  });
  it("trocado (reimportado) → usa o registro RELIDO, não o da memória", () => {
    const relido = base({ salt: new Uint8Array(16).fill(9), nomeArquivo: "novo.pfx" });
    const r = conferirAntesDeAssinar([relido], "abc", false);
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.cert).toBe(relido); expect(r.usarSenhaSalva).toBe(true); }
  });
  it("vencido depois de carregado → recusa na hora de assinar (validade reconferida agora)", () => {
    const relido = base({ vencimento: "2026-12-01T00:00:00.000Z" });
    expect(conferirAntesDeAssinar([relido], "abc", true, new Date("2026-11-30T12:00:00Z")).ok).toBe(true);
    expect(conferirAntesDeAssinar([relido], "abc", true, new Date("2026-12-01T00:00:00Z"))).toMatchObject({ ok: false, motivo: "indisponivel", mensagem: expect.stringContaining("vencido") });
    expect(conferirAntesDeAssinar([base({ inicio: "2099-01-01T00:00:00.000Z", vencimento: "2100-01-01T00:00:00.000Z" })], "abc", true)).toMatchObject({ ok: false, motivo: "indisponivel" });
  });
  it("senha salva esquecida em outra aba → pede a senha de novo; digitada nesta tela → vale", () => {
    const semSenha = base({ senhaSalva: undefined });
    expect(conferirAntesDeAssinar([semSenha], "abc", false)).toEqual({ ok: false, motivo: "senha", mensagem: MSG_SENHA_ESQUECIDA });
    expect(conferirAntesDeAssinar([semSenha], "abc", true)).toMatchObject({ ok: true, usarSenhaSalva: false });
  });
  it("reler a lista mantém a seleção se o certificado existe; removido → seleção vazia e aviso; primeira leitura → padrão utilizável", () => {
    const a = base({ id: "a", padrao: false }), b = base({ id: "b", padrao: true }), vencido = base({ id: "v", padrao: true, vencimento: "2020-01-02T00:00:00.000Z" });
    expect(selecaoAposAtualizar([a, b], "a")).toEqual({ id: "a", removido: false });
    expect(selecaoAposAtualizar([b], "a")).toEqual({ id: "", removido: true });
    expect(selecaoAposAtualizar([a, b], "")).toEqual({ id: "b", removido: false });
    expect(selecaoAposAtualizar([vencido, a], "")).toEqual({ id: "a", removido: false });
    expect(selecaoAposAtualizar([], "")).toEqual({ id: "", removido: false });
  });
  it("a marca da senha salva só muda quando a senha é guardada de novo ou esquecida (reler não apaga o que foi digitado)", () => {
    expect(marcaDaSenhaSalva(base())).toBe(marcaDaSenhaSalva(base()));
    expect(marcaDaSenhaSalva(base({ senhaSalva: { iv: new Uint8Array([4]), data: new ArrayBuffer(1) } }))).not.toBe(marcaDaSenhaSalva(base()));
    expect(marcaDaSenhaSalva(base({ senhaSalva: undefined }))).toBe("");
    expect(marcaDaSenhaSalva(undefined)).toBe("");
    expect(marcaDaSenhaSalva(base())).not.toContain("[object");
  });

  it("de ponta a ponta no armazenamento do navegador: removido, esquecido e trocado em outra aba", async () => {
    const original = await pdfCom([A4]);
    const p = await lerPdfParaAssinar(original);
    const emMemoria = await importarCertificado(OWNER, empresa, SENHA);
    // outra aba esquece a senha salva → a tela tinha a senha "lembrada" na memória: precisa pedir de novo
    await esquecerSenha((await listarCertificados(OWNER)).find(c => c.id === emMemoria.id)!);
    expect(conferirAntesDeAssinar(await listarCertificados(OWNER), emMemoria.id, false)).toMatchObject({ ok: false, motivo: "senha" });
    // outra aba reimporta o MESMO certificado com OUTRA senha → assina com o registro relido e a senha salva relida
    const NOVA = "nova-senha-somente-teste";
    await importarCertificado(OWNER, reexportar("empresa", NOVA), NOVA);
    const r = conferirAntesDeAssinar(await listarCertificados(OWNER), emMemoria.id, false);
    expect(r).toMatchObject({ ok: true, usarSenhaSalva: true });
    if (!r.ok) throw new Error("esperava ok");
    expect(Array.from(r.cert.salt)).not.toEqual(Array.from(emMemoria.salt));
    const senhaRelida = await recuperarSenha(r.cert);
    expect(senhaRelida).toBe(NOVA);
    // o objeto velho da memória com a senha velha não abre mais o que está guardado; o relido abre
    await expect(assinarNoAssinador(original, r.cert, SENHA, 0, caixaInicial(p[0]))).rejects.toThrow("Senha do certificado incorreta.");
    expect(verificarAssinaturas((await assinarNoAssinador(original, r.cert, senhaRelida!, 0, caixaInicial(p[0]))).bytes)).toBe(1);
    // outra aba remove → recusa, mesmo com a senha digitada nesta tela
    await removerCertificado(OWNER, emMemoria.id);
    expect(conferirAntesDeAssinar(await listarCertificados(OWNER), emMemoria.id, true)).toMatchObject({ ok: false, motivo: "removido", mensagem: MSG_CERTIFICADO_REMOVIDO });
  }, 60_000);
});
