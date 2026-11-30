/**
 * S-3 do EPIC-030 (queixa do dono em 30/11/2026): a PCI em .xls aberta no iPad (que NÃO recalcula) mostrava o resultado
 * velho das fórmulas do modelo (Valor do Terreno 70.000, Custo Total 127.118,64, c/ BDI 150.000, Produção 220.000), enquanto
 * o PDF (que recalcula) estava certo. Agora o gerador grava em cache o resultado recalculado de todas as fórmulas.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { formularioPciVazio, normalizarFormularioPci, type FormularioPci } from "../../shared/pci-gerador.js";
import { PastaBiff8, R } from "./biff8.js";
import { AvaliadorBiff8, serialParaData } from "./biff8-formulas.js";
import { chaveCelula, ErroXls, letrasDaColuna, PlanilhaBiff8, type ValorBruto } from "./biff8-planilha.js";
import { validarXls } from "./biff8-validador.js";
import { gerarPlanilhaPci } from "./pci-gerador.js";
import { gerarPdfFielPci } from "./pci-pdf-fiel.js";

const MODELO = new Uint8Array(readFileSync(new URL("./__fixtures__/pci-modelo-anonimo.xls", import.meta.url)));
const ABA = "Proposta_Constr_Individual";

/** Formulário sintético com os números do print do dono (sem dados reais). */
function formulario(): FormularioPci {
  const f = formularioPciVazio();
  Object.assign(f.campos, {
    proponenteNome: "MARIA DIGITADA", municipio: "IMPERATRIZ", uf: "MA", finalidade: " Constr.Terr.Próprio FGTS", destinacao: "Residencial",
    areaCoberta: 120, areaPermeavel: 100, areaAcessoria: 46.56, areaTerreno: 185.13, valorTerreno: 120000, valorImovel: 291000,
    padraoAcabamento: "Normal", executor: "Construtora", bdi: 18, prazoMeses: 6, preExecutado: 8, seloCasaAzul: "Não",
  });
  f.custos = [5000, 10000, 15000, 12000, 6000, 0, 8000, 7000, 9000, 1500, 5000, 4500, 10000, 1500, 5000, 5000, 5000, 5000, 420.09];
  f.adicionais[0] = { descricao: "MURO", valor: 30000 };
  f.cronograma = [25, 45, 65, 85, 95, 100];
  return normalizarFormularioPci(f);
}

const GERADA = gerarPlanilhaPci(MODELO, "xls", formulario());
const PCI = GERADA.bytes;

function igual(a: ValorBruto, b: ValorBruto): boolean {
  if (a instanceof ErroXls || b instanceof ErroXls) return String(a) === String(b);
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));
  return a === b;
}

/** Fórmulas cujo cache difere do valor recalculado, em todas as abas. */
function divergentes(xls: Uint8Array): string[] {
  const p = PlanilhaBiff8.abrir(xls);
  const av = new AvaliadorBiff8(p);
  const out: string[] = [];
  for (const aba of p.abas) {
    for (const cel of aba.celulas.values()) {
      if (!cel.formula) continue;
      const r = av.resultado(aba, cel.linha, cel.coluna);
      if (r.cache) continue; // não calculada: confere-se a lista à parte
      // o leitor devolve "" para fórmula de texto vazio; o avaliador, "" também; vazio numérico = 0
      if (!igual(cel.valor, r.valor)) out.push(`${aba.nome}!${letrasDaColuna(cel.coluna)}${cel.linha + 1}: cache=${String(cel.valor)} recalculado=${String(r.valor)}`);
    }
  }
  return out;
}

describe("S-3 — PCI .xls com o resultado das fórmulas em cache", () => {
  it("todas as fórmulas de todas as abas saem com o cache igual ao valor recalculado", () => {
    expect(divergentes(PCI)).toEqual([]);
    expect(GERADA.cache?.formulas).toBeGreaterThan(5000);
    // S-5 do EPIC-030: nenhuma fica de fora (o TEXT(H5;"dd/mm/aa") de Calculos_Cronograma!D7 agora é calculado como o Excel em português)
    expect(GERADA.cache?.naoCalculadas).toEqual([]);
    expect(GERADA.cache?.gravadas).toBe(GERADA.cache?.formulas);
    expect(PastaBiff8.abrir(PCI).ler("Calculos_Cronograma", "D7")).toMatch(/^\d\d\/\d\d\/\d\d a \d\d\/\d\d\/\d\d$/);
  });

  it("o modelo tinha o cache velho do exemplo (os números do print do iPad)", () => {
    const m = PastaBiff8.abrir(MODELO);
    expect(m.ler(ABA, "AP149")).toBe(70000);
    expect(m.ler(ABA, "AP150")).toBe(127118.64);
    expect(divergentes(MODELO).length).toBeGreaterThan(0); // o cache do modelo não corresponde nem às células dele
  });

  it("Resumo dos custos e unitários por m² batem com o formulário e com o PDF", () => {
    const p = PastaBiff8.abrir(PCI);
    const n = (e: string) => p.ler(ABA, e) as number;
    const servicos = 144920.09;
    expect(n("AB140")).toBeCloseTo(servicos, 6);
    expect(n("AB141")).toBeCloseTo(servicos * 0.18, 6);
    expect(n("AB142")).toBeCloseTo(servicos * 1.18, 6);
    expect(n("AP149")).toBe(120000);
    expect(n("AT149")).toBeCloseTo(120000 / 185.13, 6);
    expect(n("AP150")).toBeCloseTo(servicos, 6);
    expect(n("AT150")).toBeCloseTo(servicos / 166.56, 6);
    expect(n("AP151")).toBeCloseTo(servicos * 1.18, 6);
    expect(n("AT151")).toBeCloseTo((servicos * 1.18) / 166.56, 6);
    expect(n("AP152")).toBeCloseTo(120000 + servicos * 1.18, 6);
    expect(n("AT152")).toBeCloseTo((120000 + servicos * 1.18) / 166.56, 6);
    // o PDF (recalculado) mostra os mesmos valores
    const pdf = gerarPdfFielPci(PCI, { comprimir: false, hoje: new Date("2026-11-30T12:00:00Z") });
    for (const e of ["AP149", "AT149", "AP150", "AT150", "AP151", "AT151", "AP152", "AT152", "AB140", "AB141", "AB142"]) {
      expect(pdf.formulas.get(e) as number).toBeCloseTo(n(e), 9);
    }
  });

  it("cronograma: etapa 0, % acumulado, curvas de referência e alertas iguais ao recalculado (sem 'Supera o limite' velho)", () => {
    const p = PastaBiff8.abrir(PCI);
    const pl = PlanilhaBiff8.abrir(PCI);
    const av = new AvaliadorBiff8(pl);
    const aba = pl.aba(ABA);
    expect(p.ler(ABA, "AI165")).toBe(8); // etapa 0 = pré-executado
    for (let linha = 157; linha <= 182; linha++) {
      for (const col of ["Z", "AI", "AP", "AX", "BA", "BD", "BF", "BH", "BJ", "BN"]) {
        const c = aba.celulas.get(chaveCelula(linha - 1, colunaIndice(col)));
        if (!c?.formula) continue;
        const r = av.resultado(aba, linha - 1, colunaIndice(col));
        expect(igual(c.valor, r.valor), `${col}${linha}: ${String(c.valor)} x ${String(r.valor)}`).toBe(true);
      }
    }
    expect(p.ler(ABA, "Z161")).toBe("ATENÇÃO"); // prazo de 6 meses menor que a curva rápida (como no PDF)
    expect(p.ler(ABA, "AX161")).toBe("ok"); // pré-executado de 8% não passa de 70% (outra conferência)
    const alertas = [166, 167, 168, 169, 170, 171].map((l) => p.ler(ABA, `AX${l}`));
    expect(alertas).not.toContain("Supera o limite"); // com etapa 0 preenchida o modelo usa "Excede limite da etapa"
    expect(alertas.every((a) => a === "OK" || a === "Excede limite da etapa"), JSON.stringify(alertas)).toBe(true);
  });

  it("gerar de novo a partir da PCI já gerada continua com o cache certo", () => {
    const f = formulario();
    f.campos.valorTerreno = 95000;
    const de_novo = gerarPlanilhaPci(PCI, "xls", f);
    expect(divergentes(de_novo.bytes)).toEqual([]);
    expect(PastaBiff8.abrir(de_novo.bytes).ler(ABA, "AP149")).toBe(95000);
    expect(validarXls(de_novo.bytes)).toEqual([]);
  });

  it("estrutura válida e tamanho praticamente igual", () => {
    expect(validarXls(PCI)).toEqual([]);
    expect(PCI.length).toBeLessThan(5120 * 1024);
  });

  it("só o cache muda: registro a registro igual à geração sem o recálculo (fora resultado das FORMULA, STRING e posições)", async () => {
    vi.resetModules();
    vi.doMock("./biff8-cache.js", () => ({ gravarResultadosRecalculados: () => ({ formulas: 0, gravadas: 0, alteradas: 0, naoCalculadas: [] }) }));
    const { gerarPlanilhaPci: semRecalculo } = await import("./pci-gerador.js");
    vi.doUnmock("./biff8-cache.js");
    const antes = semRecalculo(MODELO, "xls", formulario()).bytes;
    expect(Math.abs(PCI.length - antes.length)).toBeLessThan(antes.length * 0.02); // STRING dos resultados de texto (o modelo anonimizado veio sem eles)
    // posições (BOUNDSHEET, INDEX, DBCELL, EXTSST) mudam com o tamanho dos STRING; o resto tem de ser idêntico
    const POSICOES = new Set<number>([R.BOUNDSHEET, R.INDEX, R.DBCELL, R.EXTSST]);
    const regs = (b: Uint8Array) => PastaBiff8.abrir(b).registros.filter((r) => r.tipo !== R.STRING);
    const a = regs(antes);
    const d = regs(PCI);
    expect(d.length).toBe(a.length);
    let formulasMudadas = 0;
    for (let k = 0; k < a.length; k++) {
      expect(d[k].tipo).toBe(a[k].tipo);
      if (POSICOES.has(a[k].tipo)) continue;
      if (a[k].tipo === R.FORMULA) {
        const x = Array.from(a[k].dados);
        const y = Array.from(d[k].dados);
        expect([...y.slice(0, 6), ...y.slice(14)]).toEqual([...x.slice(0, 6), ...x.slice(14)]);
        if (x.slice(6, 14).join() !== y.slice(6, 14).join()) formulasMudadas++;
        continue;
      }
      expect(Buffer.from(d[k].dados).equals(Buffer.from(a[k].dados)), `registro ${k} (0x${a[k].tipo.toString(16)})`).toBe(true);
    }
    expect(formulasMudadas).toBeGreaterThan(100);
  });

  it("avaliador: funções novas do modelo (OFFSET, DAYS360, LARGE, COUNTIF, TEXT '0000', datas de 1900)", () => {
    const pl = PlanilhaBiff8.abrir(PCI);
    const av = new AvaliadorBiff8(pl);
    const v = (aba: string, e: string) => {
      const m = /^([A-Z]+)(\d+)$/.exec(e)!;
      return av.resultado(pl.aba(aba), Number(m[2]) - 1, colunaIndice(m[1]));
    };
    expect(v(ABA, "BB36").valor).toBe("0000.0000.000000000.0000.00.00.00"); // TEXT(…;"0000")
    expect(v("PLS", "BO93").cache).toBe(false); // OFFSET
    expect(v("Calculos_Cronograma", "D6").cache).toBe(false); // DAYS360
    expect(v("Calculos_Cronograma", "D15").cache).toBe(false); // COUNTIF com critério "<"&número (vírgula decimal)
    expect(v("Calculos_Cronograma", "L6").valor).toBe(1900); // YEAR de célula vazia, como o Excel (o LibreOffice dá 1899)
    expect(serialParaData(46166).toISOString().slice(0, 10)).toBe("2026-05-24");
  });
});

function colunaIndice(letras: string): number {
  let c = 0;
  for (const ch of letras) c = c * 26 + (ch.charCodeAt(0) - 64);
  return c - 1;
}

describe("formatador: meio centavo como o Excel (15 dígitos significativos)", () => {
  it("arredonda pelo decimal, não pelo binário", async () => {
    const { formatarValorXls } = await import("./formato-numero-xls.js");
    const t = (v: number, f: string) => formatarValorXls(v, f).texto;
    expect(t(170999.995, "#,##0.00")).toBe("171.000,00");
    expect(t(144915.25 * 1.18, "#,##0.00")).toBe("171.000,00");
    expect(t(290999.995, "#,##0.00")).toBe("291.000,00");
    expect(t(1.005, "0.00")).toBe("1,01");
    expect(t(2.675, "0.00")).toBe("2,68");
    expect(t(-2.675, "#,##0.00")).toBe("-2,68");
    expect(t(-170999.995, "#,##0.00")).toBe("-171.000,00");
    expect(t(0.12345, "0.00%")).toBe("12,35%");
    expect(t(999.995, "#,##0")).toBe("1.000");
    expect(t(0.994, "0.00")).toBe("0,99");
    expect(t(12345678.5, "#,##0")).toBe("12.345.679");
  });
});

describe("portão de QA (PR #349): datas, DAYS360, EDATE, XLOOKUP e STRING órfão", () => {
  it("DATE desconta o 29/02/1900 fictício do Excel e continua igual nas datas normais", async () => {
    const { dataExcel, partesDaData } = await import("./biff8-formulas.js");
    expect(dataExcel(1900, 1, 30)).toBe(30);
    expect(dataExcel(1900, 2, 29)).toBe(60);
    expect(dataExcel(1900, 1, 0)).toBe(0);
    expect(dataExcel(0, 1, 1)).toBe(1);
    expect(dataExcel(1900, 3, 1)).toBe(61);
    expect(dataExcel(1900, 3, 0)).toBe(60);
    expect(dataExcel(2026, 5, 24)).toBe(46166);
    expect(dataExcel(2026, 14, 1)).toBe(dataExcel(2027, 2, 1));
    expect(String(dataExcel(1900, 1, -1))).toBe("#NUM!");
    // ida e volta com YEAR/MONTH/DAY em 0..70
    for (let s = 0; s <= 70; s++) {
      const [a, m, d] = partesDaData(s);
      expect(dataExcel(a, m, d)).toBe(s);
    }
  });

  it("PLS com a data de início vazia: AL79 = DATE(…+30) e AT95 saem 30, como o cache do Excel", async () => {
    const { gravarResultadosRecalculados } = await import("./biff8-cache.js");
    const p = PastaBiff8.abrir(PCI);
    p.escrever("PLS", "AL78", null); // data de contratação vazia, como no modelo oficial em branco
    gravarResultadosRecalculados(p);
    expect(p.ler("PLS", "AL79")).toBe(30);
    expect(p.ler("PLS", "AT95")).toBe(30);
  });

  it("DAYS360 americano como o Excel/LibreOffice; europeu inalterado", async () => {
    const { dias360 } = await import("./biff8-formulas.js");
    const d = (a: number, m: number, dia: number) => new Date(Date.UTC(a, m - 1, dia));
    expect(dias360(d(2026, 1, 31), d(2026, 2, 28), false)).toBe(28);
    expect(dias360(d(2026, 4, 1), d(2026, 4, 30), false)).toBe(29);
    expect(dias360(d(2026, 2, 27), d(2026, 2, 28), false)).toBe(1);
    expect(dias360(d(2024, 2, 29), d(2026, 2, 28), false)).toBe(718);
    expect(dias360(d(2026, 1, 30), d(2026, 3, 31), false)).toBe(60);
    expect(dias360(d(2026, 1, 15), d(2026, 3, 31), false)).toBe(76);
    expect(dias360(d(2026, 1, 15), d(2026, 3, 31), true)).toBe(75);
    expect(dias360(d(2026, 1, 31), d(2026, 2, 28), true)).toBe(28);
  });

  it("EDATE: fim de mês, meses negativos, fração truncada, erro e o início vazio (serial 0/30) como o cache do Excel", async () => {
    const { dataExcel, edateExcel } = await import("./biff8-formulas.js");
    expect(edateExcel(dataExcel(2026, 1, 31) as number, 1)).toBe(dataExcel(2026, 2, 28));
    expect(edateExcel(dataExcel(2024, 3, 31) as number, -1)).toBe(dataExcel(2024, 2, 29));
    expect(edateExcel(dataExcel(2026, 5, 15) as number, -14)).toBe(dataExcel(2025, 3, 15));
    expect(edateExcel(dataExcel(2026, 5, 15) as number, 2.9)).toBe(dataExcel(2026, 7, 15));
    expect(edateExcel(dataExcel(2026, 5, 15) as number + 0.75, 1)).toBe(dataExcel(2026, 6, 15));
    expect(String(edateExcel(-1, 1))).toBe("#NUM!");
    expect(String(edateExcel(10, -2))).toBe("#NUM!");
    // valores que o Excel gravou no modelo oficial com a data de início vazia
    expect(edateExcel(0, 24)).toBe(731);
    expect(edateExcel(30, 1)).toBe(59); // 28/02/1900, não o 29/02/1900 fictício (Repactuação_Prazo!J64 no cache do Excel)
    expect(edateExcel(31, 1)).toBe(59);
    expect(edateExcel(30, 2)).toBe(90);
    expect(edateExcel(30, 3)).toBe(121);
  });

  it("STRING órfão de PCI antiga (FORMULA, STRING, SHRFMLA, STRING) fica um só, no lugar certo", async () => {
    const { gravarResultadosRecalculados } = await import("./biff8-cache.js");
    const p = PastaBiff8.abrir(PCI);
    const k = p.registros.findIndex((r, i) => r.tipo === R.FORMULA && p.registros[i + 1]?.tipo === 0x04bc);
    expect(k).toBeGreaterThan(0);
    const str = () => ({ tipo: R.STRING, dados: Uint8Array.from([1, 0, 0, 0x58]) });
    p.registros.splice(k + 1, 0, str()); // órfão antes do SHRFMLA
    if (p.registros[k + 3]?.tipo !== R.STRING) p.registros.splice(k + 3, 0, str());
    gravarResultadosRecalculados(p);
    const tipos = p.registros.slice(k, k + 4).map((r) => r.tipo);
    expect(tipos[1]).toBe(0x04bc);
    expect(tipos.filter((t, i) => i <= 3 && t === R.STRING).length).toBeLessThanOrEqual(1);
    const salvo = p.salvar();
    expect(validarXls(salvo)).toEqual([]);
    expect(divergentes(salvo)).toEqual([]);
  });

  it("log do recálculo: só contagens, motivos e endereços", async () => {
    const { resumoParaLog } = await import("./biff8-cache.js");
    expect(resumoParaLog("pci.cache_formulas_parcial", GERADA.cache!)).toBeNull(); // S-5: nada fica de fora no modelo de teste
    const rel = { formulas: 10, gravadas: 9, alteradas: 3, naoCalculadas: [{ aba: "Calculos_Cronograma", celula: "D7", motivo: "TEXT com formato numérico que depende do idioma" }] };
    expect(JSON.parse(resumoParaLog("pci.cache_formulas_parcial", rel)!)).toEqual({
      evento: "pci.cache_formulas_parcial", formulas: 10, gravadas: 9, foraDoRecalculo: 1,
      motivos: { "TEXT com formato numérico que depende do idioma": 1 }, celulas: ["Calculos_Cronograma!D7"],
    });
    expect(resumoParaLog("x", { formulas: 1, gravadas: 1, alteradas: 0, naoCalculadas: [] })).toBeNull();
  });
});
