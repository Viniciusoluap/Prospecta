// EPIC-030 S-6 (relato do dono de 04/12/2026): nome completo do engenheiro, linhas que a macro esconde (esgoto e afins) e
// cronograma com obra pré-executada terminando em 100%. Formulários sintéticos, sem dado de cliente.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ABA_PROPOSTA_PCI,
  ABA_SELO_CASA_AZUL_PCI,
  ajustarCronogramaPci,
  analisarCronogramaPci,
  comCronogramaSugeridoPci,
  compararPreenchimentoPci,
  definirCampoPci,
  errosPci,
  ESGOTO_REDE_PCI,
  faltasPerfilEngenheiroPci,
  formularioPciVazio,
  LINHAS_DA_MACRO_PCI,
  normalizarFormularioPci,
  pendenciasPci,
  SISTEMA_INOVADOR_PCI,
  sugerirCronogramaPci,
  type FormularioPci,
} from "../shared/pci-gerador.js";
import { curvasPadraoPci, incrementoMaximoEtapaPci } from "../shared/pci-curvas.js";
import { validarPerfilEngenheiro } from "../shared/engenheiro.js";
import { PastaBiff8 } from "./caixa/biff8.js";
import { PlanilhaBiff8, chaveCelula, posicaoDoEndereco } from "./caixa/biff8-planilha.js";
import { validarXls } from "./caixa/biff8-validador.js";
import { gerarPlanilhaPci } from "./caixa/pci-gerador.js";
import { gerarPdfFielPci } from "./caixa/pci-pdf-fiel.js";

const MODELO = new Uint8Array(readFileSync(new URL("./caixa/__fixtures__/pci-modelo-anonimo.xls", import.meta.url)));

function form(campos: Record<string, unknown>, cronograma: (number | null)[] = []): FormularioPci {
  return normalizarFormularioPci({ campos, cronograma });
}

function abrir(bytes: Uint8Array) {
  const p = PlanilhaBiff8.abrir(bytes);
  return { p, aba: p.aba(ABA_PROPOSTA_PCI) };
}

const ocultas = (bytes: Uint8Array) => new Set([...abrir(bytes).aba.linhasOcultas].map((r) => r + 1));

describe("1 — nome completo do engenheiro", () => {
  it("o perfil valida e normaliza o nome completo; omitido preserva, vazio limpa", () => {
    const ok = validarPerfilEngenheiro({ nomeCompleto: "  Rafael   Claudino da  Silva " });
    expect(ok.ok && ok.dados.nomeCompleto).toBe("Rafael Claudino da Silva");
    const omitido = validarPerfilEngenheiro({});
    expect(omitido.ok && Object.hasOwn(omitido.dados, "nomeCompleto")).toBe(false);
    for (const v of ["", "   ", null]) {
      const r = validarPerfilEngenheiro({ nomeCompleto: v });
      expect(r.ok && r.dados.nomeCompleto).toBe(null);
    }
    expect(validarPerfilEngenheiro({ nomeCompleto: 123 }).ok).toBe(false);
    expect(validarPerfilEngenheiro({ nomeCompleto: "Nome <script>" }).ok).toBe(false);
  });
  it("o aviso do gerador lista \"nome completo\" só quando o perfil ativo não tem", () => {
    const base = { nome: "Rafael Claudino", email: "r@x.y", telefone: "(99) 99111-2222", crea: "1", creaUf: "MA", cpf: "529.982.247-25" };
    expect(faltasPerfilEngenheiroPci({ ...base, nomeCompletoCadastrado: false })).toEqual(["nome completo"]);
    expect(faltasPerfilEngenheiroPci({ ...base, nomeCompletoCadastrado: true })).toEqual([]);
    expect(faltasPerfilEngenheiroPci(base)).toEqual([]);
  });
});

describe("2 — linhas que a macro mostra/oculta saem como a macro deixaria", () => {
  const BASE = { prazoMeses: 6, preExecutado: 8, valorImovel: 230000, valorTerreno: 60000 };

  it("os grupos seguem os nomes definidos e o VBA do modelo (Mod_Fabrícia)", () => {
    expect(LINHAS_DA_MACRO_PCI.map((g) => `${g.nome}:${g.de}-${g.ate}`)).toEqual([
      "Espec_DATec:76-78", "Espec_outros:79-79", "fabricante:82-83", "cihar:90-90", "Alerta_EPS:91-91", "Alerta_Inov:92-92", "Trat_esgoto:109-112", "Just_Prazo:162-163",
    ]);
  });

  it("Rede de Esgoto: linhas 109–112 ocultas no .xls e fora do PDF; fórmulas continuam calculadas; arquivo válido", () => {
    const r = gerarPlanilhaPci(MODELO, "xls", form({ ...BASE, esgoto: ESGOTO_REDE_PCI }));
    expect(validarXls(r.bytes)).toEqual([]);
    const o = ocultas(r.bytes);
    for (const l of [109, 110, 111, 112]) expect(o.has(l)).toBe(true);
    // As fórmulas não viraram valor: o resumo continua sendo fórmula e com o resultado recalculado.
    const { aba } = abrir(r.bytes);
    const ap149 = aba.celulas.get(chaveCelula(148, posicaoDoEndereco("AP149").coluna))!;
    expect(ap149.formula).toBeTruthy();
    expect(ap149.valor).toBe(60000);
    const pdf = gerarPdfFielPci(r.bytes, { comprimir: false, hoje: new Date("2026-12-04T12:00:00Z") });
    const linhas = new Set(pdf.textos.filter((t) => /^[A-Z]+\d+$/.test(t.celula)).map((t) => posicaoDoEndereco(t.celula).linha + 1));
    for (const l of [109, 110, 111, 112]) expect(linhas.has(l)).toBe(false);
    expect(pdf.textos.some((t) => /NBR 17076/.test(t.texto))).toBe(false);
  });

  it("sem rede: linhas visíveis com os valores do formulário; vazias viram pendência", () => {
    const f = form({ ...BASE, esgoto: "Fossa e Filtro", esgotoDistancias: "Sim", esgotoContaminacao: "Sim", esgotoDescricao: "FOSSA SÉPTICA E FILTRO ANAERÓBIO" });
    const r = gerarPlanilhaPci(MODELO, "xls", f);
    expect(validarXls(r.bytes)).toEqual([]);
    const o = ocultas(r.bytes);
    for (const l of [109, 110, 111, 112]) expect(o.has(l)).toBe(false);
    const pdf = gerarPdfFielPci(r.bytes, { comprimir: false, hoje: new Date("2026-12-04T12:00:00Z") });
    expect(pdf.textos.some((t) => t.celula === "G112" && /FOSSA/.test(t.texto))).toBe(true);
    expect(pendenciasPci(f).some((p) => /esgoto/i.test(p))).toBe(false);
    const vazio = form({ ...BASE, esgoto: "Fossa e Filtro" });
    expect(pendenciasPci(vazio).filter((p) => /AR109|AR110|G112/.test(p))).toHaveLength(3);
    expect(pendenciasPci(form({ ...BASE, esgoto: ESGOTO_REDE_PCI })).some((p) => /AR109|AR110|G112/.test(p))).toBe(false);
  });

  it("mesmo tipo: DATec, fabricante/alerta de EPS, fôrmas, justificativa de prazo e a aba do Selo Casa Azul", () => {
    const mostra = form({ ...BASE, esgoto: ESGOTO_REDE_PCI, sistemaConstrutivo: SISTEMA_INOVADOR_PCI, usoEps: "Sim", tipoFormas: "EPS", formasPermanecem: "Sim", seloCasaAzul: "Sim", prazoMeses: 3, preExecutado: 0 });
    const r1 = gerarPlanilhaPci(MODELO, "xls", mostra);
    expect(validarXls(r1.bytes)).toEqual([]);
    const o1 = ocultas(r1.bytes);
    for (const l of [76, 77, 78, 82, 83, 90, 91, 92, 162, 163]) expect(o1.has(l)).toBe(false);
    expect(o1.has(79)).toBe(true); // "Outros" não escolhido
    expect(hsState(r1.bytes)).toBe(0);
    expect(PastaBiff8.abrir(r1.bytes).abas.some((a) => a.nome === ABA_SELO_CASA_AZUL_PCI)).toBe(true);

    const esconde = form({ ...BASE, esgoto: ESGOTO_REDE_PCI, sistemaConstrutivo: "Conv:Alvenaria estrutural", usoEps: "Não", tipoFormas: "Madeira", formasPermanecem: "Não", seloCasaAzul: "Não" });
    const r2 = gerarPlanilhaPci(MODELO, "xls", esconde);
    const o2 = ocultas(r2.bytes);
    for (const l of [76, 77, 78, 79, 82, 83, 90, 91, 92, 109, 110, 111, 112, 162, 163]) expect(o2.has(l)).toBe(true);
    // Linhas que nenhuma macro controla ficam como no modelo.
    const modelo = new Set([...PlanilhaBiff8.abrir(MODELO).aba(ABA_PROPOSTA_PCI).linhasOcultas].map((r) => r + 1));
    const controladas = new Set(LINHAS_DA_MACRO_PCI.flatMap((g) => Array.from({ length: g.ate - g.de + 1 }, (_, i) => g.de + i)));
    for (const l of new Set([...modelo, ...o2])) if (!controladas.has(l)) expect(o2.has(l)).toBe(modelo.has(l));
  });

  it("aba do Selo Casa Azul: visível só com \"Sim\" (estado da aba no BOUNDSHEET)", () => {
    const sim = gerarPlanilhaPci(MODELO, "xls", form({ ...BASE, seloCasaAzul: "Sim" })).bytes;
    const nao = gerarPlanilhaPci(MODELO, "xls", form({ ...BASE, seloCasaAzul: "Não" })).bytes;
    expect(hsState(sim)).toBe(0);
    expect(hsState(nao)).toBe(1);
    expect(validarXls(sim)).toEqual([]);
  });
});

/** Estado (0 visível, 1 oculta, 2 muito oculta) da aba do Selo no fluxo Workbook. */
function hsState(bytes: Uint8Array): number {
  const p = PastaBiff8.abrir(bytes);
  const reg = p.registros.find((r) => r.tipo === 0x0085 && new TextDecoder("latin1").decode(r.dados.slice(8)).replace(/\0/g, "").includes("Selo Casa Azul"));
  return reg!.dados[4] & 0x03;
}

describe("3 — cronograma com obra pré-executada termina em 100% com o restante distribuído", () => {
  const casos: [number, number][] = [[0, 1], [0, 6], [0, 24], [8, 1], [8, 6], [8, 24], [50, 1], [50, 6], [50, 24]];
  it.each(casos)("P=%d, N=%d: crescente, ≥ P, 2 casas e última = 100,00", (p, n) => {
    for (const valor of [230000, null]) {
      const s = sugerirCronogramaPci(n, p, valor);
      expect(s).toHaveLength(n);
      expect(s[n - 1]).toBe(100);
      let ant = p;
      for (const v of s) {
        expect(v).toBeGreaterThanOrEqual(ant);
        expect(Math.round(v * 100) / 100).toBe(v);
        ant = v;
      }
      const f = form({ prazoMeses: n, preExecutado: p, valorImovel: valor }, s);
      expect(errosPci(f, { paraGerar: true })).toEqual([]);
    }
  });

  it("caso do dono: prazo 6 e pré-executado 8 → 23,33 · 38,67 · 54 · 69,33 · 84,67 · 100 (15,33 por etapa, dentro do limite de 23 p.p.)", () => {
    expect(sugerirCronogramaPci(6, 8, 230000)).toEqual([23.33, 38.67, 54, 69.33, 84.67, 100]);
    const a = analisarCronogramaPci(form({ prazoMeses: 6, preExecutado: 8, valorImovel: 230000 }, [23.33, 38.67, 54, 69.33, 84.67, 100]));
    expect(a.avisos).toEqual([]);
    expect(Math.max(...(a.incrementais as number[]))).toBeLessThanOrEqual(incrementoMaximoEtapaPci(230000)!);
  });

  it("P=50, N=24: restante igual (2,08 por etapa); P=0 com valor do imóvel segue a curva normal no prazo dela", () => {
    const s = sugerirCronogramaPci(24, 50, 230000);
    expect(s[0]).toBe(52.08);
    expect(s[23]).toBe(100);
    const normal = curvasPadraoPci(230000)!.normal; // faixa 1: chega a 100 na etapa 7
    expect(sugerirCronogramaPci(7, 0, 230000)).toEqual(normal.slice(1, 8));
    // Sem pré-executado e sem valor do imóvel: partes iguais.
    expect(sugerirCronogramaPci(4, 0, null)).toEqual([25, 50, 75, 100]);
    // P=0, N=6 (faixa 1): dentro das curvas lenta e rápida, sem aviso.
    const seis = sugerirCronogramaPci(6, 0, 230000);
    expect(analisarCronogramaPci(form({ prazoMeses: 6, preExecutado: 0, valorImovel: 230000 }, seis)).avisos).toEqual([]);
  });

  it("o cronograma do print (8 → 25, 42, 59, 76, 93, 100) gera aviso claro com a distribuição certa; manual sem 100 bloqueia", () => {
    const f = form({ prazoMeses: 6, preExecutado: 8, valorImovel: 230000 }, [25, 42, 59, 76, 93, 100]);
    const a = analisarCronogramaPci(f);
    const aviso = a.avisos.find((x) => x.etapa === 6)?.mensagem ?? "";
    expect(aviso).toMatch(/pré-executado \(8,00%\) não foi descontado/);
    expect(aviso).toContain("23,33% · 38,67% · 54,00% · 69,33% · 84,67% · 100,00%");
    expect(pendenciasPci(f).some((p) => /não foi descontado/.test(p))).toBe(true);
    const semCem = form({ prazoMeses: 6, preExecutado: 8, valorImovel: 230000 }, [23.33, 38.67, 54, 69.33, 84.67, 93]);
    expect(errosPci(semCem, { paraGerar: true }).join(" ")).toMatch(/Etapa 6 \(última do prazo\): o acumulado deve terminar em 100,00% \(está 93,00%\)/);
    expect(pendenciasPci(semCem).some((p) => /terminar em 100,00%/.test(p))).toBe(true);
  });

  it("\"Dados automáticos\": cronograma vazio é preenchido; digitado diferente vira conflito (troca só com confirmação); PCI vinculada vence", () => {
    const vazio = form({ prazoMeses: 6, preExecutado: 8, valorImovel: 230000 });
    const s1 = comCronogramaSugeridoPci(vazio, [], [{ chave: "cronograma", rotulo: "Cronograma", motivo: "x" }]);
    expect(s1.ausencias).toEqual([]);
    const r1 = compararPreenchimentoPci(vazio, s1.sugestoes, s1.ausencias);
    expect(r1.formulario.cronograma).toEqual([23.33, 38.67, 54, 69.33, 84.67, 100]);
    expect(r1.preenchidos.find((p) => p.chave === "cronograma")?.fonte).toMatch(/pré-executado 8,00% \+ o restante \(92,00%\) em 6 etapa/);

    const digitado = form({ prazoMeses: 6, preExecutado: 8, valorImovel: 230000 }, [25, 42, 59, 76, 93, 100]);
    const r2 = compararPreenchimentoPci(digitado, comCronogramaSugeridoPci(digitado, []).sugestoes);
    expect(r2.formulario.cronograma).toEqual([25, 42, 59, 76, 93, 100]);
    expect(r2.conflitos.find((c) => c.chave === "cronograma")?.valor).toEqual([23.33, 38.67, 54, 69.33, 84.67, 100]);

    const daPci = [{ chave: "cronograma", valor: [20, 40, 60, 80, 90, 100], fonte: "PCI vinculada à obra", origem: "pci" }];
    const r3 = compararPreenchimentoPci(vazio, comCronogramaSugeridoPci(vazio, daPci).sugestoes);
    expect(r3.formulario.cronograma).toEqual([20, 40, 60, 80, 90, 100]);

    // Prazo/pré-executado vindos das fontes (formulário vazio, como na abertura).
    const s4 = comCronogramaSugeridoPci(formularioPciVazio(), [{ chave: "prazoMeses", valor: 4, fonte: "obra" }]);
    expect(s4.sugestoes.at(-1)?.valor).toEqual([25, 50, 75, 100]);
    expect(comCronogramaSugeridoPci(formularioPciVazio(), []).sugestoes).toEqual([]);
  });

  it("mudar prazo/pré-executado refaz o cronograma vazio ou sugerido; nunca o digitado", () => {
    let f = form({ prazoMeses: 6, valorImovel: 230000 });
    f = ajustarCronogramaPci(f, definirCampoPci(f, "preExecutado", 8));
    expect(f.cronograma).toEqual([23.33, 38.67, 54, 69.33, 84.67, 100]);
    f = ajustarCronogramaPci(f, definirCampoPci(f, "preExecutado", 50));
    expect(f.cronograma.at(-1)).toBe(100);
    expect(f.cronograma[0]).toBeCloseTo(58.33, 2);
    const digitado = form({ prazoMeses: 6, preExecutado: 8, valorImovel: 230000 }, [25, 42, 59, 76, 93, 100]);
    expect(ajustarCronogramaPci(digitado, definirCampoPci(digitado, "preExecutado", 10)).cronograma).toEqual([25, 42, 59, 76, 93, 100]);
    // Outro campo qualquer não mexe no cronograma.
    const outro = form({ prazoMeses: 6, preExecutado: 8 });
    expect(ajustarCronogramaPci(outro, definirCampoPci(outro, "bairro", "CENTRO")).cronograma).toEqual([]);
  });

  it("portão de QA: apagar o prazo e digitar de novo não troca o cronograma digitado (nem o encurta)", () => {
    let f = form({ prazoMeses: 6, preExecutado: 8 }, [25, 42, 59, 76, 93, 100]);
    for (const v of [null, 1, 12] as const) f = ajustarCronogramaPci(f, definirCampoPci(f, "prazoMeses", v));
    expect(f.cronograma).toEqual([25, 42, 59, 76, 93, 100]);
    // Sugestão com prazo maior e etapas além do prazo vazias continua sendo refeita.
    let s = form({ prazoMeses: 4 });
    s = ajustarCronogramaPci(s, definirCampoPci(s, "preExecutado", 20));
    expect(s.cronograma).toEqual([40, 60, 80, 100]);
    s = ajustarCronogramaPci(s, definirCampoPci(s, "prazoMeses", 5));
    expect(s.cronograma).toEqual([36, 52, 68, 84, 100]);
  });
});
