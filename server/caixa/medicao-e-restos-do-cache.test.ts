/**
 * S-5 do EPIC-030 (30/11/2026, pedido do dono: resolver "de forma definitiva" as pendências do .xls).
 * 1) A medição (PLS, Repactuação, Alteração) passa a gravar em cache o resultado recalculado de TODAS as fórmulas, e o PDF
 *    mostra a curva de evolução como as fórmulas da planilha (adotado AO, etapa AC e mês de referência AT).
 * 2) Fórmulas que ficavam sem recálculo: nome definido vazio (#NAME?, como o Excel) e TEXT com formato de data em português.
 * 3) VLOOKUP/HLOOKUP: o Excel procura primeiro; sem correspondência dá #N/D mesmo com o índice além da tabela.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dadosAlteracaoPadrao, dadosPlsPadrao, dadosRepactuacaoPadrao } from "../../shared/medicao-caixa.js";
import { AvaliadorBiff8 } from "./biff8-formulas.js";
import { chaveCelula, ErroXls, letrasDaColuna, PlanilhaBiff8, type AbaXls, type CelulaXls, type ValorBruto } from "./biff8-planilha.js";
import { validarXls } from "./biff8-validador.js";
import { partesData1900, textoDeDataPtBr } from "./formato-numero-xls.js";
import { gerarPdfMedicao } from "./medicao-pdf.js";
import { calcularPls, curvaDeEvolucao, gerarXlsMedicaoComRelatorio, situacaoDaPls, ultimaEtapaNumerada, type EntradaMedicaoCaixa } from "./medicao-xls.js";
import { lerPci, type DadosPci } from "./pci.js";

const MODELO = new Uint8Array(readFileSync(new URL("./__fixtures__/pci-modelo-anonimo.xls", import.meta.url)));

function entrada(tipo: EntradaMedicaoCaixa["tipo"], pls: Record<string, unknown> = {}, pci: Partial<DadosPci> = {}): EntradaMedicaoCaixa {
  const base = lerPci(MODELO);
  const rep = { ...dadosRepactuacaoPadrao(), dataRepactuacao: "2026-08-25", prazoOriginal: 6, prazoProposto: 9, motivo: "Chuvas.", acumuladoProposto: [null, null, null, null, 40, 60, 80, 90, 100] };
  const custos = Array.from({ length: 19 }, (_, k) => (k < 6 ? 1000 * (k + 1) : null));
  return {
    tipo,
    pci: { ...base, ...pci },
    execucoes: [100, 100, 50, 50, 0, 0, 0, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    progresso: 29.35,
    anteriores: [{ data: "2026-06-25", progresso: 10.1, aferido: true }, { data: "2026-07-25", progresso: 20 }],
    dados: {
      pls: { ...dadosPlsPadrao(), dataLevantamento: "2026-08-25", dataContratacao: "2026-04-24", valorImovel: 220000, ...pls },
      repactuacao: tipo === "repactuacao" ? rep : null,
      alteracao: tipo === "alteracao" ? { ...dadosAlteracaoPadrao(), custos, bdi: 18, adicionais: [{ descricao: "Muro", custo: 300 }] } : null,
    },
    fotos: [],
  } as EntradaMedicaoCaixa;
}

function igual(a: ValorBruto, b: ValorBruto): boolean {
  if (a instanceof ErroXls || b instanceof ErroXls) return String(a) === String(b);
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));
  return a === b;
}

/** Fórmulas cujo cache difere do recalculado e as não calculadas, em todas as abas. */
function conferir(xls: Uint8Array) {
  const p = PlanilhaBiff8.abrir(xls);
  const av = new AvaliadorBiff8(p);
  const divergentes: string[] = [];
  const naoCalculadas: string[] = [];
  let formulas = 0;
  for (const aba of p.abas) {
    for (const cel of aba.celulas.values()) {
      if (!cel.formula) continue;
      formulas++;
      const r = av.resultado(aba, cel.linha, cel.coluna);
      const end = `${aba.nome}!${letrasDaColuna(cel.coluna)}${cel.linha + 1}`;
      if (r.cache) naoCalculadas.push(end);
      else if (!igual(cel.valor, r.valor)) divergentes.push(`${end}: cache=${String(cel.valor)} recalculado=${String(r.valor)}`);
    }
  }
  return { p, av, formulas, divergentes, naoCalculadas };
}

describe("S-5 (1) — medição .xls coerente: cache = recálculo em todas as fórmulas", () => {
  for (const tipo of ["pls", "repactuacao", "alteracao"] as const) {
    it(`${tipo}: todas as abas (PLS, Repactuação, Alteração e a Proposta herdada), sem fórmula de fora, validador limpo e < 5.120 KB`, () => {
      const { bytes, cache } = gerarXlsMedicaoComRelatorio(MODELO, entrada(tipo));
      const r = conferir(bytes);
      expect(r.formulas).toBeGreaterThan(5000);
      expect(r.divergentes).toEqual([]);
      expect(r.naoCalculadas).toEqual([]);
      expect(cache?.naoCalculadas).toEqual([]);
      expect(cache?.gravadas).toBe(cache?.formulas);
      expect(validarXls(bytes)).toEqual([]);
      expect(bytes.length).toBeLessThan(5120 * 1024);
    });
  }

  it("PDF = planilha na curva de evolução: Acumul. PLS/Aferido/Adotado, etapa numerada e situação da obra", () => {
    const e = entrada("pls");
    const { p, av } = conferir(gerarXlsMedicaoComRelatorio(MODELO, e).bytes);
    const aba = p.aba("PLS");
    const v = (end: string) => {
      const m = /^([A-Z]+)(\d+)$/.exec(end)!;
      let c = 0;
      for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64;
      return av.resultado(aba, Number(m[2]) - 1, c - 1).valor;
    };
    const sit = situacaoDaPls(e);
    const curva = curvaDeEvolucao("2026-05-24", [...e.anteriores, { data: e.dados.pls.dataLevantamento, progresso: 29.349997 }], 72, ultimaEtapaNumerada(e));
    for (const l of curva) {
      const linha = 95 + l.etapa;
      expect(v(`AO${linha}`), `AO${linha}`).toBeCloseTo(l.adotado, 9);
      // AC: etapa numerada só até o prazo (6 no modelo de teste)
      expect(v(`AC${linha}`), `AC${linha}`).toBe(l.numerada ? l.etapa : "");
      expect(v(`AT${linha}`) === "", `AT${linha}`).toBe(!l.numerada);
    }
    // U110/U111/AS168 (= BN98/BN100/BN99, XLOOKUP) vieram como NA() no modelo anonimizado; no modelo oficial a conferência
    // com situacaoDaPls foi feita fora do repositório (story S-5, "Conferência no modelo real").
    expect(sit.situacaoCurva).toBe("NORMAL");
    // o PDF mostra o adotado nas linhas depois da última medição (como a planilha) e não numera depois do prazo
    const pdf = Buffer.from(gerarPdfMedicao(MODELO, e)).toString("latin1");
    expect((pdf.match(/\(29,35\)/g) ?? []).length).toBeGreaterThan(5);
  });

  it("Codex #351: etapa sem medição no histórico não herda o AF do arquivo enviado (AO e PDF seguem a medição anterior)", () => {
    // o modelo anonimizado traz AF95:AF98 preenchidos (PLS antiga); a etapa 2 não tem medição no histórico
    const e = { ...entrada("pls"), anteriores: [{ data: "2026-06-25", progresso: 10.1 }] };
    const { p, av, divergentes, naoCalculadas } = conferir(gerarXlsMedicaoComRelatorio(MODELO, e).bytes);
    expect(divergentes).toEqual([]);
    expect(naoCalculadas).toEqual([]);
    const aba = p.aba("PLS");
    const v = (linha: number, coluna: number) => av.resultado(aba, linha - 1, coluna).valor;
    const AF = 31, AJ = 35, AO = 40;
    const curva = curvaDeEvolucao("2026-05-24", [...e.anteriores, { data: "2026-08-25", progresso: 29.349997 }], 72, ultimaEtapaNumerada(e));
    expect(curva[2]).toMatchObject({ pls: null, adotado: 10.1 });
    for (const l of curva) expect(v(95 + l.etapa, AO), `AO${95 + l.etapa}`).toBeCloseTo(l.adotado, 9);
    expect(v(97, AO)).toBe(10.1);
    expect(v(95, AF)).toBeNull(); // etapa 0 sem medição: AF95 em branco (o 0 do modelo sai)
    expect(aba.celulas.get(chaveCelula(96, AF))?.valor ?? null).toBeNull(); // AF97 limpo
    expect(v(96, AF)).toBe(10.1); // medição anterior do histórico continua
    expect(aba.celulas.get(chaveCelula(95, AJ))?.valor ?? null).toBeNull(); // sem aferido no histórico: AJ96 em branco
  });

  it("Codex #351 (QA): medição só na etapa 1 e atual na 9 — o 29,35 que sobrava em AF98 no arquivo não vira adotado", () => {
    const e = { ...entrada("pls", { dataLevantamento: "2027-02-25" }), anteriores: [{ data: "2026-06-25", progresso: 10.1 }] };
    const { p, av, divergentes } = conferir(gerarXlsMedicaoComRelatorio(MODELO, e).bytes);
    expect(divergentes).toEqual([]);
    const aba = p.aba("PLS");
    const AO = 40;
    for (let linha = 96; linha <= 103; linha++) expect(av.resultado(aba, linha - 1, AO).valor, `AO${linha}`).toBe(10.1);
    expect(av.resultado(aba, 103, AO).valor).toBeCloseTo(29.35, 9); // AO104 = etapa 9
  });

  it("QA #351 + regra do dono (Lote 03, correção 08): sem contratação, ou repactuação sem etapas, a situação do PDF fica vazia (nunca NORMAL)", () => {
    const base = entrada("pls");
    // com o início do Editar Obra a etapa existe e a curva daria "NORMAL": continua vazia, porque falta a contratação
    const sem = { ...base, obra: { inicio: "2026-05-04", termino: null }, pci: { ...base.pci, dataContratacao: null }, dados: { ...base.dados, pls: { ...base.dados.pls, dataContratacao: null } } };
    const s1 = situacaoDaPls(sem as EntradaMedicaoCaixa);
    expect(s1.etapa).not.toBeNull();
    expect([s1.situacaoCurva, s1.situacaoProposto, s1.prazoExtrapolado]).toEqual(["", "", false]);
    expect(s1.pendencias).toContain("Data de contratação");
    const e2 = entrada("pls", { houveRepactuacao: true, etapasRepactuadas: null });
    const s2 = situacaoDaPls(e2);
    expect([s2.situacaoCurva, s2.situacaoProposto, s2.prazoExtrapolado]).toEqual(["", "", false]);
    expect(s2.pendencias).toContain("Etapas repactuadas");
    expect(calcularPls(e2).termino).toBeNull(); // término "pendente" no PDF (não inventa início + prazo original)
    const pdf = Buffer.from(gerarPdfMedicao(MODELO, e2)).toString("latin1");
    expect(pdf).toContain("pendente");
    expect(pdf).not.toContain("PRAZO EXTRAPOLADO");
    expect(pdf).not.toMatch(/\(NORMAL\)/);
    expect(situacaoDaPls(entrada("pls")).situacaoCurva).toBe("NORMAL"); // com os dados, segue a curva
    expect(situacaoDaPls(entrada("pls", { houveRepactuacao: true, etapasRepactuadas: 9 })).situacaoCurva).toBe("NORMAL");
  });

  it("etapa atual depois do prazo: AF entra, mas a planilha (e o PDF) não dão mês de referência depois do prazo", () => {
    const e = entrada("pls", { dataLevantamento: "2027-02-25" });
    const { p, divergentes } = conferir(gerarXlsMedicaoComRelatorio(MODELO, e).bytes);
    expect(divergentes).toEqual([]);
    const pasta = p.aba("PLS");
    const cel = (end: string) => pasta.celulas.get(chaveCelula(Number(end.slice(2)) - 1, 45))?.valor; // coluna AT
    expect(cel("AT104")).toBe(""); // etapa 9 > prazo 6
    expect(curvaDeEvolucao("2026-05-24", [{ data: "2027-02-25", progresso: 30 }], 9, ultimaEtapaNumerada(e))[9]).toMatchObject({ pls: 30, numerada: false, mes: null });
  });
});

describe("S-5 (2) — TEXT com data como o Excel em português", () => {
  it("serial 0 e 60 do sistema 1900 (cache do Excel no modelo oficial: \"00/01/00 a 00/01/00\")", () => {
    expect(textoDeDataPtBr(0, "dd/mm/aa")).toBe("00/01/00");
    expect(textoDeDataPtBr(60, "dd/mm/aaaa")).toBe("29/02/1900");
    expect(textoDeDataPtBr(59, "dd/mm/aaaa")).toBe("28/02/1900");
    expect(textoDeDataPtBr(61, "dd/mm/aaaa")).toBe("01/03/1900");
    expect(textoDeDataPtBr(1, "dddd")).toBe("domingo");
    expect(textoDeDataPtBr(0, "dddd")).toBe("sábado");
    expect(partesData1900(46166)).toEqual({ ano: 2026, mes: 5, dia: 24, semana: 0 });
  });
  it("dia, mês, ano (a/aa/aaaa e y/yy/yyyy), nomes em português, separadores e texto entre aspas", () => {
    const s = 46166; // 24/05/2026, domingo
    expect(textoDeDataPtBr(s, "d/m/a")).toBe("24/5/26");
    expect(textoDeDataPtBr(s, "dd/mm/aaaa")).toBe("24/05/2026");
    expect(textoDeDataPtBr(s, "dd-mm-yy")).toBe("24-05-26");
    expect(textoDeDataPtBr(s, "yyyy.mm.dd")).toBe("2026.05.24");
    expect(textoDeDataPtBr(s, "ddd")).toBe("dom");
    expect(textoDeDataPtBr(s + 1, "dddd")).toBe("segunda-feira");
    expect(textoDeDataPtBr(s, "mmm")).toBe("mai");
    expect(textoDeDataPtBr(s, "mmmm")).toBe("maio");
    expect(textoDeDataPtBr(s, "mmmmm")).toBe("m");
    expect(textoDeDataPtBr(s - 82, "mmm/aa")).toBe("mar/26");
    expect(textoDeDataPtBr(s, 'dddd", "d "de" mmmm "de" aaaa')).toBe("domingo, 24 de maio de 2026");
    expect(textoDeDataPtBr(s, "dd\\/mm")).toBe("24/05");
  });
  it("hora, minuto (m depois de hora ou antes de segundo), segundo, AM/PM e A/P", () => {
    const s = 46166 + (13 * 3600 + 5 * 60 + 9) / 86400;
    expect(textoDeDataPtBr(s, "hh:mm:ss")).toBe("13:05:09");
    expect(textoDeDataPtBr(s, "h:m")).toBe("13:5");
    expect(textoDeDataPtBr(s, "mm:ss")).toBe("05:09");
    expect(textoDeDataPtBr(s, "hh:mm AM/PM")).toBe("01:05 PM");
    expect(textoDeDataPtBr(46166, "h AM/PM")).toBe("12 AM");
    expect(textoDeDataPtBr(s, "h a/p")).toBe("1 P");
    expect(textoDeDataPtBr(s, "dd/mm/aaaa hh:mm")).toBe("24/05/2026 13:05");
    expect(textoDeDataPtBr(46166 + 0.9999999, "dd/mm hh:mm:ss")).toBe("25/05 00:00:00"); // arredonda o segundo e vira o dia
  });
  it("QA #351: horas corridas [h]/[hh]/[mm]/[ss] e minuto depois delas", () => {
    expect(textoDeDataPtBr(1.5, "[h]:mm")).toBe("36:00");
    expect(textoDeDataPtBr(1.5, "[hh]:mm")).toBe("36:00");
    expect(textoDeDataPtBr(0.25, "[hh]:mm")).toBe("06:00");
    expect(textoDeDataPtBr(1.5, "[mm]:ss")).toBe("2160:00");
    expect(textoDeDataPtBr(0.0006944444, "[ss]")).toBe("60");
  });
  it("QA #351: Geral/General, letra que não é código de data e colchete de cor/idioma ficam com o cache (null)", () => {
    expect(textoDeDataPtBr(1, "Geral")).toBeNull();
    expect(textoDeDataPtBr(1, "General")).toBeNull();
    expect(textoDeDataPtBr(46166, "semana dd")).toBeNull();
    expect(textoDeDataPtBr(46166, "[$-416]dd/mm")).toBeNull();
    expect(textoDeDataPtBr(46166, '"semana" dd')).toBe("semana 24");
    expect(textoDeDataPtBr(46166, "\\s dd")).toBe("s 24");
  });
  it("formato que não é de data, ou serial negativo: o chamador decide (null)", () => {
    expect(textoDeDataPtBr(1, "#.##0,00")).toBeNull();
    expect(textoDeDataPtBr(1, "0000")).toBeNull();
    expect(textoDeDataPtBr(-1, "dd/mm/aa")).toBeNull();
    expect(textoDeDataPtBr(1, 'dd;"x"')).toBeNull();
  });
});

// ─── mini planilha em memória para o avaliador (tokens BIFF8 escritos à mão) ───

const ptgInt = (n: number) => [0x1e, n & 0xff, n >> 8];
const ptgBool = (b: boolean) => [0x1d, b ? 1 : 0];
const ptgStr = (s: string) => [0x17, s.length, 0, ...Array.from(s, (c) => c.charCodeAt(0))];
const ptgArea = (r1: number, r2: number, c1: number, c2: number) => [0x25, r1 & 0xff, r1 >> 8, r2 & 0xff, r2 >> 8, c1, 0, c2, 0];
const ptgNome = (i: number) => [0x23, i & 0xff, i >> 8, 0, 0];
const funcVar = (n: number, iftab: number) => [0x22, n, iftab & 0xff, iftab >> 8];
const PROCV = 102;
const PROCH = 101;
const MAX = 7;

function planilha(valores: Record<string, ValorBruto>, nomes: { nome: string; formula: number[] }[] = []) {
  const celulas = new Map<number, CelulaXls>();
  for (const [end, v] of Object.entries(valores)) {
    const m = /^([A-Z])(\d+)$/.exec(end)!;
    const linha = Number(m[2]) - 1;
    const coluna = m[1].charCodeAt(0) - 65;
    celulas.set(chaveCelula(linha, coluna), { linha, coluna, xf: 0, valor: v });
  }
  const aba = { nome: "T", indice: 0, celulas } as unknown as AbaXls;
  const pasta = { abas: [aba], nomes: nomes.map((n) => ({ nome: n.nome, escopo: 0, formula: Uint8Array.from(n.formula), interno: false })) } as unknown as PlanilhaBiff8;
  const av = new AvaliadorBiff8(pasta);
  let linha = 99; // uma célula nova por fórmula (o avaliador guarda o resultado de cada célula)
  const calc = (tokens: number[]) => {
    linha++;
    celulas.set(chaveCelula(linha, 0), { linha, coluna: 0, xf: 0, valor: null, formula: Uint8Array.from(tokens) });
    const r = av.resultado(aba, linha, 0);
    expect(r.cache, r.motivo).toBe(false);
    return String(r.valor);
  };
  return { calc };
}

describe("S-5 (3) — VLOOKUP/HLOOKUP: procura primeiro, confere a coluna depois", () => {
  // tabela A1:B3 = (1,"um") (2,"dois") (3,"três"); linha 10: 1 2 3 / linha 11: a b c
  const { calc } = planilha({ A1: 1, B1: "um", A2: 2, B2: "dois", A3: 3, B3: "tres", A10: 1, B10: 2, C10: 3, A11: "a", B11: "b", C11: "c", D1: 5 });
  const procv = (chave: number[], idx: number, exata: boolean | null, area = ptgArea(0, 2, 0, 1)) =>
    calc([...chave, ...area, ...ptgInt(idx), ...(exata === null ? [] : ptgBool(!exata)), ...funcVar(exata === null ? 3 : 4, PROCV)]);
  it("exata: sem correspondência e coluna além da tabela → #N/A (PLS!BI89 no cache do Excel); com correspondência → #REF!", () => {
    expect(procv(ptgInt(9), 5, true)).toBe("#N/A");
    expect(procv(ptgInt(2), 5, true)).toBe("#REF!");
    expect(procv(ptgInt(2), 2, true)).toBe("dois");
  });
  it("aproximada: chave menor que a primeira → #N/A; achou → #REF! fora da tabela; tabela de uma coluna", () => {
    expect(procv(ptgInt(0), 3, false)).toBe("#N/A");
    expect(procv(ptgInt(7), 3, false)).toBe("#REF!");
    expect(procv(ptgInt(7), 2, false)).toBe("tres");
    expect(procv(ptgInt(2), 1, null, ptgArea(0, 2, 0, 0))).toBe("2");
    expect(procv(ptgInt(2), 2, null, ptgArea(0, 2, 0, 0))).toBe("#REF!");
    expect(procv(ptgInt(9), 2, true, ptgArea(0, 2, 0, 0))).toBe("#N/A");
    expect(procv(ptgStr("x"), 2, true, ptgArea(0, 2, 0, 0))).toBe("#N/A");
  });
  it("índice < 1 → #VALUE!", () => {
    expect(procv(ptgInt(2), 0, true)).toBe("#VALUE!");
    expect(procv(ptgInt(9), 0, true)).toBe("#VALUE!");
  });
  it("HLOOKUP segue a mesma ordem", () => {
    const proch = (chave: number, idx: number) => calc([...ptgInt(chave), ...ptgArea(9, 10, 0, 2), ...ptgInt(idx), ...ptgBool(false), ...funcVar(4, PROCH)]);
    expect(proch(2, 2)).toBe("b");
    expect(proch(9, 3)).toBe("#N/A");
    expect(proch(2, 3)).toBe("#REF!");
  });
});

describe("QA #351 — TEXT com lógico devolve o texto, como o Excel", () => {
  it("TEXT(VERDADEIRO;\"0\") = \"VERDADEIRO\"; TEXT(\"abc\";\"dd/mm/aa\") = \"abc\"; TEXT(-1;\"dd/mm/aa\") = #VALUE!", () => {
    const { calc } = planilha({});
    const TEXTO = (v: number[], f: string) => calc([...v, ...ptgStr(f), 0x41, 48, 0]); // ptgFunc TEXT (iftab 48)
    expect(TEXTO(ptgBool(true), "0")).toBe("VERDADEIRO");
    expect(TEXTO(ptgBool(false), "dd/mm/aa")).toBe("FALSO");
    expect(TEXTO(ptgStr("abc"), "dd/mm/aa")).toBe("abc");
    expect(TEXTO([...ptgInt(1), 0x13], "dd/mm/aa")).toBe("#VALUE!"); // -1 (ptgUminus)
    expect(TEXTO(ptgInt(0), "dd/mm/aa")).toBe("00/01/00");
    expect(TEXTO(ptgInt(7), "0000")).toBe("0007");
  });
});

describe("S-5 (2) — nome definido vazio é #NAME?, como o Excel", () => {
  it("MAX(D1:C0) com C0 sem fórmula dá #NAME? (Proposta!D36, PLS!D51… no cache do Excel) e o erro passa adiante", () => {
    const { calc } = planilha({ D1: 5 }, [{ nome: "C0", formula: [] }]);
    const area = [0x24, 0, 0, 3, 0]; // ptgRef D1
    expect(calc([...area, ...ptgNome(1), 0x11, ...funcVar(1, MAX)])).toBe("#NAME?");
    expect(calc([...ptgNome(1), ...ptgInt(1), 0x03])).toBe("#NAME?"); // C0 + 1
  });
});
