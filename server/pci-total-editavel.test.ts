// EPIC-030 S-4 — totais editáveis do "Resumo dos custos" (pedido do dono em 30/11/2026).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AvaliadorBiff8 } from "./caixa/biff8-formulas.js";
import { PlanilhaBiff8, posicaoDoEndereco } from "./caixa/biff8-planilha.js";
import { gerarPlanilhaPci } from "./caixa/pci-gerador.js";
import { gerarPdfFielPci } from "./caixa/pci-pdf-fiel.js";
import {
  ABA_PROPOSTA_PCI, calcularTotaisPci, diferencaProducaoImovelPci, editarTotalPci, formularioPciVazio, normalizarFormularioPci,
  pendenciasPci, percentualBdiPci, reescalarServicosPci, valorExibidoComoPlanilhaPci, type FormularioPci, type ResultadoTotalEditavelPci,
} from "../shared/pci-gerador.js";

const MODELO = new Uint8Array(readFileSync(new URL("./caixa/__fixtures__/pci-modelo-anonimo.xls", import.meta.url)));

/** O caso do print: imóvel 291.000, terreno 120.000, BDI 18%, serviços somando 144.920,09 (faltam −4,84 para a base 144.915,25). */
function casoDoPrint(): FormularioPci {
  const f = formularioPciVazio();
  f.campos.valorImovel = 291000;
  f.campos.valorTerreno = 120000;
  f.campos.bdi = 18;
  f.campos.areaCoberta = 54.45;
  f.campos.areaTerreno = 200;
  f.custos = [4492.52, 10144.41, 18115.01, 11594.08, 6521.67, null, 7246.01, 13043.34, 9999.49, 1449.2, 5796.81, 5362.08, 12318.21, 1608.61,
    5507.97, 5362.08, 5362.08, 6086.75, 434.76];
  f.adicionais = f.adicionais.map((a, i) => (i === 0 ? { descricao: "Muro", valor: 10001.1 } : i === 1 ? { descricao: "Calçada", valor: 4473.91 } : a));
  return f;
}
const cent = (v: number) => Math.round(v * 100);
const somaItens = (f: FormularioPci) => [...f.custos, ...f.adicionais.map((a) => a.valor)].reduce<number>((s, v) => s + cent(v ?? 0), 0);
const ok = (r: ResultadoTotalEditavelPci) => {
  if (!r.ok) throw new Error(r.erro);
  return r;
};

describe("caso do print", () => {
  const f = casoDoPrint();
  it("o formulário de partida é o da tela (144.920,09 / 171.005,71 / 291.005,71)", () => {
    const t = calcularTotaisPci(f);
    expect(valorExibidoComoPlanilhaPci(t.totalServicos)).toBe(144920.09);
    expect(valorExibidoComoPlanilhaPci(t.totalComBdi)).toBe(171005.71);
    expect(valorExibidoComoPlanilhaPci(t.custoProducao)).toBe(291005.71);
    expect(diferencaProducaoImovelPci(f)).toBe(5.71);
  });

  it("produção = 291.000,00 → serviços 144.915,25, com BDI 171.000,00, produção 291.000,00; incidências mantidas", () => {
    const r = ok(editarTotalPci(f, "producao", 291000));
    expect(r.aviso).toBeNull();
    const t = calcularTotaisPci(r.formulario);
    expect(somaItens(r.formulario)).toBe(14491525);
    expect(valorExibidoComoPlanilhaPci(t.totalServicos)).toBe(144915.25);
    expect(valorExibidoComoPlanilhaPci(t.totalComBdi)).toBe(171000);
    expect(valorExibidoComoPlanilhaPci(t.custoProducao)).toBe(291000);
    const antes = calcularTotaisPci(f).incidencias;
    t.incidencias.forEach((v, i) => expect(Math.abs(v - antes[i])).toBeLessThanOrEqual(0.01));
    // terreno e valor do imóvel não mudam; vazio continua vazio
    expect(r.formulario.campos.valorTerreno).toBe(120000);
    expect(r.formulario.campos.valorImovel).toBe(291000);
    expect(r.formulario.custos[5]).toBeNull();
    expect(diferencaProducaoImovelPci(r.formulario)).toBe(0);
    // nenhum valor com fração de centavo nem negativo
    for (const v of [...r.formulario.custos, ...r.formulario.adicionais.map((a) => a.valor)]) if (v !== null) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(Math.abs(v * 100 - Math.round(v * 100))).toBeLessThan(1e-6);
    }
  });

  it("o resíduo dos centavos vai para o maior item (item 3)", () => {
    const r = ok(reescalarServicosPci(f, 14491525));
    const k = 14491525 / 14492009;
    const semResiduo = [...f.custos, ...f.adicionais.map((a) => a.valor)].map((v) => (v === null ? null : Math.round(cent(v) * k)));
    const novos = [...r.formulario.custos, ...r.formulario.adicionais.map((a) => a.valor)].map((v) => (v === null ? null : cent(v)));
    const diferentes = novos.map((v, i) => (v !== semResiduo[i] ? i : -1)).filter((i) => i >= 0);
    expect(diferentes.every((i) => i === 2)).toBe(true);
  });

  it("serviços com BDI = 171.000,00 → mesmo resultado, terreno igual", () => {
    const r = ok(editarTotalPci(f, "servicosComBdi", 171000));
    const t = calcularTotaisPci(r.formulario);
    expect(somaItens(r.formulario)).toBe(14491525);
    expect(valorExibidoComoPlanilhaPci(t.totalComBdi)).toBe(171000);
    expect(r.formulario.campos.valorTerreno).toBe(120000);
  });

  it("serviços = 150.000,00 → soma exata e incidências mantidas", () => {
    const r = ok(editarTotalPci(f, "servicos", 150000));
    const t = calcularTotaisPci(r.formulario);
    expect(somaItens(r.formulario)).toBe(15000000);
    expect(valorExibidoComoPlanilhaPci(t.totalComBdi)).toBe(177000);
    const antes = calcularTotaisPci(f).incidencias;
    t.incidencias.forEach((v, i) => expect(Math.abs(v - antes[i])).toBeLessThanOrEqual(0.01));
  });

  it("terreno = 125.000,00 → muda só o terreno; produção acompanha", () => {
    const r = ok(editarTotalPci(f, "terreno", 125000));
    expect(r.formulario.campos.valorTerreno).toBe(125000);
    expect(r.formulario.custos).toEqual(f.custos);
    expect(r.formulario.adicionais).toEqual(f.adicionais);
    expect(valorExibidoComoPlanilhaPci(calcularTotaisPci(r.formulario).custoProducao)).toBe(296005.71);
  });

  it("valor que o BDI não alcança ao centavo: usa o mais próximo e avisa", () => {
    // 171.000,01: com 18% os passos são de 0,0118 — 144.915,26 dá 171.000,0068 (mostra 171.000,01).
    const exato = ok(editarTotalPci(f, "servicosComBdi", 171000.01));
    expect(exato.aviso).toBeNull();
    expect(valorExibidoComoPlanilhaPci(calcularTotaisPci(exato.formulario).totalComBdi)).toBe(171000.01);
    // procurar um alvo sem valor exato e conferir que o aviso diz o valor que ficou
    let achou = false;
    for (let c = 17100002; c < 17100200 && !achou; c++) {
      const r = ok(editarTotalPci(f, "servicosComBdi", c / 100));
      if (!r.aviso) continue;
      achou = true;
      const mostrado = valorExibidoComoPlanilhaPci(calcularTotaisPci(r.formulario).totalComBdi);
      expect(Math.abs(cent(mostrado) - c)).toBe(1);
      expect(r.aviso).toContain(mostrado.toLocaleString("pt-BR", { minimumFractionDigits: 2 }));
    }
    expect(achou).toBe(true);
  });

  it("ida e volta: 291.000 e de novo 291.005,71 → os mesmos itens (±1 centavo)", () => {
    const ida = ok(editarTotalPci(f, "producao", 291000)).formulario;
    const volta = ok(editarTotalPci(ida, "producao", 291005.71)).formulario;
    expect(valorExibidoComoPlanilhaPci(calcularTotaisPci(volta).custoProducao)).toBe(291005.71);
    volta.custos.forEach((v, i) => expect(Math.abs(cent(v ?? 0) - cent(f.custos[i] ?? 0))).toBeLessThanOrEqual(1));
    volta.adicionais.forEach((a, i) => expect(Math.abs(cent(a.valor ?? 0) - cent(f.adicionais[i].valor ?? 0))).toBeLessThanOrEqual(1));
  });

  it("o rascunho salvo reabre igual", () => {
    const r = ok(editarTotalPci(f, "producao", 291000)).formulario;
    const reaberto = normalizarFormularioPci(JSON.parse(JSON.stringify(r)));
    expect(reaberto.custos).toEqual(r.custos);
    expect(reaberto.adicionais).toEqual(r.adicionais);
    expect(calcularTotaisPci(reaberto).custoProducao).toBe(calcularTotaisPci(r).custoProducao);
  });
});

describe("erros: nada muda", () => {
  const f = casoDoPrint();
  it.each([
    ["producao", null, "Digite um valor"],
    ["producao", Number.NaN, "Digite um valor"],
    ["servicos", -1, "negativo"],
    ["terreno", -5, "negativo"],
    ["producao", 100000, "maior que o valor do terreno"],
    ["producao", 120000, "maior que o valor do terreno"],
    ["servicos", 0, "maior que zero"],
    ["servicosComBdi", 0, "maior que zero"],
  ] as const)("%s = %s", (qual, valor, trecho) => {
    const r = editarTotalPci(f, qual, valor);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toContain(trecho);
  });

  it("sem serviços preenchidos não há como reescalar (sem divisão por zero)", () => {
    const vazio = formularioPciVazio();
    vazio.campos.valorTerreno = 120000;
    vazio.campos.bdi = 18;
    for (const qual of ["producao", "servicosComBdi", "servicos"] as const) {
      const r = editarTotalPci(vazio, qual, 291000);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.erro).toContain("Preencha antes os custos");
    }
    // o terreno continua editável
    expect(editarTotalPci(vazio, "terreno", 1000).ok).toBe(true);
  });
});

describe("planilha e PDF gerados mostram o valor digitado", () => {
  it("produção 291.000,00 no .xls (fórmulas recalculadas) e no PDF", () => {
    const f = ok(editarTotalPci(casoDoPrint(), "producao", 291000)).formulario;
    const xls = gerarPlanilhaPci(MODELO, "xls", f).bytes;
    const p = PlanilhaBiff8.abrir(xls);
    const aba = p.aba(ABA_PROPOSTA_PCI);
    const av = new AvaliadorBiff8(p);
    const celula = (end: string) => {
      const { linha, coluna } = posicaoDoEndereco(end);
      const v = av.valorCelula(aba, linha, coluna);
      return valorExibidoComoPlanilhaPci(Number(v));
    };
    expect(celula("AP149")).toBe(120000);
    expect(celula("AP150")).toBe(144915.25);
    expect(celula("AP151")).toBe(171000);
    expect(celula("AP152")).toBe(291000);
    const pdf = gerarPdfFielPci(xls, { comprimir: false });
    const texto = (end: string) => pdf.textos.filter((t) => t.celula === end).map((t) => t.texto).join(" ");
    expect(texto("AP149")).toContain("120.000,00");
    expect(texto("AP150")).toContain("144.915,25");
  });

  // PENDENTE (server/caixa, fora deste escopo): 144.915,25 × 1,18 = 170.999,995 exatos — empate de meio centavo. O Excel e o LibreOffice
  // mostram 171.000,00 (arredondam com 15 algarismos), mas `formatarValorXls` (server/caixa/formato-numero-xls.ts) usa `toFixed` direto
  // sobre o double 170999.99499999998 e o PDF sai 170.999,99 / 290.999,99. Correção sugerida: `Number(x.toPrecision(15))` antes do toFixed.
  // Corrigido em `fixarComoExcel` (server/caixa/formato-numero-xls.ts): arredonda com 15 dígitos significativos, como o Excel.
  it("PDF: empate de meio centavo sai como no Excel (171.000,00 / 291.000,00)", () => {
    const f = ok(editarTotalPci(casoDoPrint(), "producao", 291000)).formulario;
    const pdf = gerarPdfFielPci(gerarPlanilhaPci(MODELO, "xls", f).bytes, { comprimir: false });
    const texto = (end: string) => pdf.textos.filter((t) => t.celula === end).map((t) => t.texto).join(" ");
    expect(texto("AP151")).toContain("171.000,00");
    expect(texto("AP152")).toContain("291.000,00");
  });

  it("serviços 150.000,00 (sem empate de meio centavo) sai igual na planilha e no PDF", () => {
    const f = ok(editarTotalPci(casoDoPrint(), "servicos", 150000)).formulario;
    const xls = gerarPlanilhaPci(MODELO, "xls", f).bytes;
    const pdf = gerarPdfFielPci(xls, { comprimir: false });
    const texto = (end: string) => pdf.textos.filter((t) => t.celula === end).map((t) => t.texto).join(" ");
    expect(texto("AP150")).toContain("150.000,00");
    expect(texto("AP151")).toContain("177.000,00");
    expect(texto("AP152")).toContain("297.000,00");
  });
});

describe("portão de QA (PR #349): resíduo e totais de poucos centavos", () => {
  it("o resíduo do arredondamento nunca vai para item que era 0 ou vazio", () => {
    const f = formularioPciVazio();
    f.custos = [0, 0.01, 0.01, 0.01, ...Array(15).fill(null)];
    const r = ok(reescalarServicosPci(f, 1)); // 1 centavo: todos arredondam para 0 e o resíduo vai para um item que tinha valor
    expect(r.formulario.custos[0]).toBe(0);
    expect(r.formulario.custos[1]).toBe(0.01);
    expect(somaItens(r.formulario)).toBe(1);
  });
  it("total de poucos centavos que não fecha sem item negativo é recusado com a mensagem certa", () => {
    const f = formularioPciVazio();
    f.custos = Array(19).fill(100);
    const msgs = [1, 2, 3, 4, 5, 6, 7, 8, 10].map((c) => reescalarServicosPci(f, c)).filter((r) => !r.ok).map((r) => (r as { erro: string }).erro);
    expect(msgs.length).toBeGreaterThan(0);
    for (const m of msgs) expect(m).toBe("Valor pequeno demais para distribuir entre os itens: digite um total maior.");
    // quando fecha, nenhum item fica negativo e a soma bate
    for (const c of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const r = reescalarServicosPci(f, c);
      if (r.ok) {
        expect(somaItens(r.formulario)).toBe(c);
        expect(r.formulario.custos.every((v) => v === null || v >= 0)).toBe(true);
      }
    }
  });
});

describe("Codex #349: BDI com mais de duas casas (PCI importada)", () => {
  it.each([18.125, 17.333, 22.5075])("BDI %s%%: o total mostrado é o digitado, ou o mais próximo COM aviso — nunca outro valor em silêncio", (bdi) => {
    const f = { ...casoDoPrint(), campos: { ...casoDoPrint().campos, bdi } } as FormularioPci;
    for (const [qual, alvo] of [["servicosComBdi", 171000], ["producao", 291000], ["servicosComBdi", 98765.43]] as const) {
      const r = editarTotalPci(f, qual, alvo);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      const t = calcularTotaisPci(r.formulario);
      const mostrado = valorExibidoComoPlanilhaPci(qual === "producao" ? t.custoProducao : t.totalComBdi);
      if (r.aviso === null) expect(mostrado).toBe(alvo);
      else expect(Math.abs(mostrado - alvo)).toBeLessThanOrEqual(0.02);
    }
  });
});

describe("Codex #349: terreno com fração de centavo (PCI importada)", () => {
  it("produção digitada = produção mostrada, ou aviso — com o terreno como está guardado", () => {
    const f = { ...casoDoPrint(), campos: { ...casoDoPrint().campos, valorTerreno: 120000.004 } } as FormularioPci;
    for (const alvo of [291000.04, 291000, 250000.37]) {
      const r = editarTotalPci(f, "producao", alvo);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      const mostrado = valorExibidoComoPlanilhaPci(calcularTotaisPci(r.formulario).custoProducao);
      if (r.aviso === null) expect(mostrado).toBe(alvo);
      else expect(Math.abs(mostrado - alvo)).toBeLessThanOrEqual(0.02);
    }
  });
});

describe("BDI mostrado como está guardado (aviso e pendência, 30/11/2026)", () => {
  it.each([
    [18.125, "18,125"], [18, "18,00"], [18.5, "18,50"], [149.9999, "149,9999"], [18.125000000001, "18,125"], [17.3333333, "17,3333333"], [18.0000001, "18,0000001"], [0.1 + 0.2, "0,30"], [18.125000000000004, "18,125"],
    [0, "0,00"], [22.5075, "22,5075"], [1234.5, "1.234,50"],
  ])("%s → %s", (v, esperado) => {
    expect(percentualBdiPci(v)).toBe(esperado);
  });

  it("o aviso do total que não fecha mostra 18,125% (e não 18,13%)", () => {
    const f = { ...casoDoPrint(), campos: { ...casoDoPrint().campos, bdi: 18.125 } } as FormularioPci;
    let avisos = 0;
    for (let alvo = 171000; alvo < 171000.5 && avisos < 1; alvo = Math.round((alvo + 0.01) * 100) / 100) {
      const r = editarTotalPci(f, "servicosComBdi", alvo);
      if (!r.ok || !r.aviso) continue;
      avisos++;
      expect(r.aviso).toContain("Com o BDI de 18,125%,");
      expect(r.aviso).not.toContain("18,13%");
    }
    expect(avisos).toBe(1);
  });

  it("a pendência de BDI acima do limite não mostra 18,001% como 18,00%", () => {
    const f = casoDoPrint();
    f.campos.executor = "Construtora";
    f.campos.bdi = 18.001;
    f.campos.justificativaIncidencias = null;
    const p = pendenciasPci(f).find((x) => x.startsWith("BDI de"));
    expect(p).toContain("BDI de 18,001% ultrapassa o limite de referência (18%)");
  });
});
