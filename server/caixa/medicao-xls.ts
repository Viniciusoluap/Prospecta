/**
 * Preenche o .xls da CAIXA (a própria PCI enviada pelo cliente) com os dados
 * de uma medição: PLS, Repactuação de Prazo ou Alteração de Projeto.
 *
 * Pedido de 18/10. Só os campos de digitação do modelo são alterados; as
 * fórmulas continuam as originais (o Excel recalcula ao abrir). S-5 do EPIC-030
 * (30/11/2026): no fim, o resultado recalculado de TODAS as fórmulas de todas as
 * abas vira o cache (o iPad e a prévia do Google mostram o cache), como na PCI.
 * Exceções em que a fórmula do modelo é trocada por valor (decisão H6 do dono,
 * datas do Editar Obra): AL79/AL80 e o "% proposto" (AT) da Repactuação.
 */
import type { DadosAlteracao, DadosMedicaoCaixa, DadosPls, DadosRepactuacao, TipoMedicao } from "../../shared/medicao-caixa.js";
import { PastaBiff8 } from "./biff8.js";
import { gravarResultadosRecalculados, resumoParaLog, type RelatorioCache } from "./biff8-cache.js";
import { edateExcel } from "./biff8-formulas.js";
import { substituirFotos, trocarImagensSemUso, type FotoXls, type QuadroFoto } from "./biff8-imagens.js";
import { ABA_ALTERACAO, ABA_PLS, ABA_REPACTUACAO, isoParaSerial, type DadosPci } from "./pci.js";
import { curvasPadraoPci, situacaoCurvaPls, situacaoPropostoPls, valorCurvaPci, type CurvasPci, type SituacaoCurvaPls, type SituacaoPropostoPls } from "../../shared/pci-curvas.js";

export interface FotoMedicao extends FotoXls {
  legenda: string | null;
}

export interface MedicaoHistorica {
  /** Data do levantamento (ISO). */
  data: string;
  /** Mensurado acumulado (%). */
  progresso: number;
  /** H6: medição confirmada pelo banco (recebida) — vira o "Acumul. Aferido". */
  aferido?: boolean;
}

/** H6: datas do cadastro da obra (Editar Obra), em ISO. */
export interface DatasObra {
  inicio: string | null;
  termino: string | null;
}

export interface EntradaMedicaoCaixa {
  tipo: TipoMedicao;
  pci: DadosPci;
  /** Execução do Item (%) dos 20 serviços, na ordem da PCI. */
  execucoes: number[];
  /** Mensurado acumulado desta medição (%). */
  progresso: number;
  /** Medições anteriores (PLS), em ordem cronológica. */
  anteriores: MedicaoHistorica[];
  dados: DadosMedicaoCaixa;
  fotos: FotoMedicao[];
  /** H6: início e término previsto vêm do Editar Obra (reserva: contratação + 30 dias). */
  obra?: DatasObra;
}

// ----- datas no padrão do modelo -----

/** DAYS360 (método americano, padrão do Excel). */
export function dias360(inicioIso: string, fimIso: string): number {
  const [a1, m1, d1i] = inicioIso.split("-").map(Number);
  const [a2, m2, d2i] = fimIso.split("-").map(Number);
  const ultimoDia = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).getUTCDate();
  const fevUltimo = (a: number, m: number, d: number) => m === 2 && d === ultimoDia(a, 2);
  let d1 = d1i;
  let d2 = d2i;
  if (fevUltimo(a1, m1, d1) && fevUltimo(a2, m2, d2)) d2 = 30;
  if (fevUltimo(a1, m1, d1)) d1 = 30;
  if (d2 === 31 && d1 >= 30) d2 = 30;
  if (d1 === 31) d1 = 30;
  return (a2 - a1) * 360 + (m2 - m1) * 30 + (d2 - d1);
}

export function somarDias(iso: string, dias: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Mesmo dia N meses depois (ajustando fim de mês), como EDATE. */
export function somarMeses(iso: string, meses: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

/** Início da contagem do prazo: contratação + 30 dias (fórmula do modelo). */
export function inicioDaObra(dataContratacao: string | null): string | null {
  return dataContratacao ? somarDias(dataContratacao, 30) : null;
}

/** Etapa prevista na data da vistoria: INT(DAYS360(início; levantamento)/30). */
export function etapaDaData(inicio: string | null, data: string): number | null {
  if (!inicio) return null;
  const e = Math.floor(dias360(inicio, data) / 30);
  return e < 0 ? 0 : e;
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function localEData(municipio: string, iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  const minusculas = new Set(["de", "da", "do", "das", "dos", "e"]);
  const cidade = municipio
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((p, i) => (i > 0 && minusculas.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");
  return `${cidade ? cidade + " " : ""}${d} de ${MESES[m - 1]} de ${a}`;
}

/** Acumulado medido por etapa (última medição de cada etapa). */
export function acumuladoPorEtapa(inicio: string | null, medicoes: MedicaoHistorica[]): Map<number, number> {
  const mapa = new Map<number, number>();
  for (const m of [...medicoes].sort((x, y) => x.data.localeCompare(y.data))) {
    const e = etapaDaData(inicio, m.data);
    if (e !== null) mapa.set(e, m.progresso);
  }
  return mapa;
}

// ----- quadros de foto de cada modelo (linhas/colunas base zero) -----

const COLUNAS_FOTO: [number, number][] = [[6, 26], [28, 48]];
function quadros(linhas: [number, number][]): QuadroFoto[] {
  return linhas.flatMap(([l1, l2]) => COLUNAS_FOTO.map(([c1, c2]) => ({ coluna1: c1, linha1: l1, coluna2: c2, linha2: l2 })));
}
export const QUADROS: Record<TipoMedicao, { aba: string; quadros: QuadroFoto[] }> = {
  pls: { aba: ABA_PLS, quadros: quadros([[197, 210], [213, 226], [229, 242], [246, 259], [262, 275], [278, 291]]) },
  repactuacao: { aba: ABA_REPACTUACAO, quadros: quadros([[144, 157], [163, 176], [179, 192]]) },
  alteracao: { aba: ABA_ALTERACAO, quadros: quadros([[134, 147], [153, 166], [169, 182]]) },
};

const colunaLetra = (c: number) => {
  let s = "";
  let n = c + 1;
  while (n) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

/** Célula da legenda ("Descrever foto") logo abaixo de cada quadro. */
function celulaLegenda(q: QuadroFoto) {
  return `${colunaLetra(q.coluna1)}${q.linha2 + 2}`;
}

const simNao = (v: boolean, minusculo: boolean) => (v ? (minusculo ? "sim" : "Sim") : minusculo ? "não" : "Não");
const textoOuNulo = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

/** Resultados da PLS calculados aqui (mesmas fórmulas do modelo). */
export function calcularPls(e: EntradaMedicaoCaixa) {
  const inc = e.pci.incidencias;
  const execucaoObra = inc.map((i, k) => (i === 0 ? 0 : (i * (e.execucoes[k] ?? 0)) / 100));
  const acumulado = execucaoObra.reduce((s, v) => s + v, 0);
  const anterior = e.anteriores.length ? e.anteriores[e.anteriores.length - 1].progresso : 0;
  const contrato = dadosDoContrato(e);
  const inicio = inicioDaMedicao(e);
  const etapa = etapaDaData(inicio, e.dados.pls.dataLevantamento);
  const prazo = e.dados.pls.houveRepactuacao && e.dados.pls.etapasRepactuadas ? e.dados.pls.etapasRepactuadas : e.pci.prazoMeses;
  // Com repactuação informada na PLS, o término passa a ser início + etapas repactuadas.
  const repactuada = e.dados.pls.houveRepactuacao && !!e.dados.pls.etapasRepactuadas;
  // "Houve repactuação" sem as etapas: AV83 = AV82 vazio e a planilha dá término = início + 0; o PDF marca "pendente" (portão de
  // QA do PR #351) em vez de inventar o término com o prazo original.
  const semEtapas = e.dados.pls.houveRepactuacao && !e.dados.pls.etapasRepactuadas;
  const termino = (!repactuada ? e.obra?.termino : null) ?? (inicio && prazo && !semEtapas ? somarMeses(inicio, prazo) : null);
  return { execucaoObra, acumulado, anterior, executadoEtapa: acumulado - anterior, inicio, etapa, prazo, termino, ...contrato };
}

/** H6: nº do contrato, valor e contratação informados na PLS; a PCI é a reserva. */
export function dadosDoContrato(e: Pick<EntradaMedicaoCaixa, "pci" | "dados">) {
  const p = e.dados.pls;
  const contratoPci = e.pci.contrato && /[1-9]/.test(e.pci.contrato) ? e.pci.contrato : "";
  return {
    numeroContrato: p.numeroContrato?.trim() || contratoPci,
    valorImovel: p.valorImovel ?? e.pci.valorImovel ?? null,
    dataContratacao: p.dataContratacao ?? e.pci.dataContratacao ?? null,
  };
}

/** H6: início da obra do Editar Obra; sem ele, a fórmula do modelo (contratação + 30 dias). */
export function inicioDaMedicao(e: Pick<EntradaMedicaoCaixa, "pci" | "dados" | "obra">): string | null {
  return e.obra?.inicio ?? inicioDaObra(dadosDoContrato(e).dataContratacao);
}

/**
 * H6: curva de evolução etapa a etapa — "Acumul. PLS" (medições desta obra),
 * "Acumul. Aferido" (medições confirmadas pelo banco), "Acumul. Adotado"
 * (aferido quando houver, senão o PLS, mantido até a próxima medição) e o
 * "Mês referência" (início + n meses).
 */
export function curvaDeEvolucao(inicio: string | null, medicoes: MedicaoHistorica[], etapas: number, ultimaComMes: number = etapas) {
  // S-5 do EPIC-030: os valores ficam com 2 casas, como são gravados em AF/AJ (a planilha calcula AO/BL com eles).
  const duas = (v: number | undefined) => (v === undefined ? null : Number(v.toFixed(2)));
  const pls = acumuladoPorEtapa(inicio, medicoes);
  const aferido = acumuladoPorEtapa(inicio, medicoes.filter((m) => m.aferido));
  const linhas: { etapa: number; numerada: boolean; pls: number | null; aferido: number | null; adotado: number; mes: string | null }[] = [];
  let adotado = 0;
  for (let k = 0; k <= etapas; k++) {
    const vPls = duas(pls.get(k));
    const vAf = duas(aferido.get(k));
    // AO95 = IF(OR(AJ="";AJ=0);AF;AJ); AO96… = IF(AND(AF="";AJ="");AO anterior;IF(OR(AJ="";AJ=0);AF;AJ)).
    // Na planilha o adotado segue até a última linha (etapa 72), mesmo depois da última medição.
    if (k === 0 || vPls !== null || vAf !== null) adotado = vAf !== null && vAf !== 0 ? vAf : vPls ?? 0;
    const numerada = k <= ultimaComMes;
    linhas.push({ etapa: k, numerada, pls: vPls, aferido: vAf, adotado, mes: inicio && numerada ? somarMeses(inicio, k) : null });
  }
  return linhas;
}

/**
 * S-5 do EPIC-030: última etapa numerada da curva da PLS (coluna AC, e com ela o "Mês referência" AT = IF(AC="";"";BK)).
 * Fórmulas do modelo: AC95 = 0; AC96:AC124 (etapas 1 a 29) seguem enquanto etapa <= AV83 (= AV82 com repactuação, senão AV78);
 * AC125 (etapa 30) e AC126:AC167 (31 a 72, nome PosRepro = AV82) só seguem com as etapas repactuadas (AV82; vazio vale 0).
 */
export function ultimaEtapaNumerada(e: Pick<EntradaMedicaoCaixa, "pci" | "dados">): number {
  const p = e.dados.pls;
  const av82 = p.houveRepactuacao ? p.etapasRepactuadas ?? 0 : 0;
  const av83 = p.houveRepactuacao ? av82 : e.pci.prazoMeses ?? 0;
  let ultima = 0;
  for (let k = 1; k <= 72; k++) {
    if (k > (k <= 29 ? av83 : av82)) break;
    ultima = k;
  }
  return ultima;
}

/** Execução do item (PLS!V85:V104): a lista do modelo só aceita 0% a 100% em passos de 5%. */
export function execucaoPlsValida(v: number): boolean {
  return Number.isFinite(v) && v >= 0 && v <= 100 && Math.abs(v / 5 - Math.round(v / 5)) < 1e-9;
}

export interface SituacaoPls {
  /** Etapa da vistoria: INT(DAYS360(início; levantamento)/30) (Calculos_Cronograma!D6). */
  etapa: number | null;
  /** Fim do contrato (BL89): início + etapas repactuadas, ou contratação + 24 meses. */
  fimContrato: string | null;
  prazoExtrapolado: boolean;
  /** Curvas padrão recalculadas pela faixa do valor do imóvel (AQ77). */
  curvas: CurvasPci | null;
  adotado: number | null;
  acumuladoPls: number | null;
  proposto: number | null;
  /** U110 — Situação da obra - Cronog./Curva de Referência. */
  situacaoCurva: SituacaoCurvaPls;
  /** U111 — Situação da obra - Cronograma Proposto. */
  situacaoProposto: SituacaoPropostoPls;
  /**
   * AS168 = BN99 = XLOOKUP(etapa; BC97:BC133; BF97:BF133; "") — adotado abaixo da curva lenta na etapa da vistoria e nas duas
   * anteriores. A fórmula BF só existe nas etapas 0 a 30 (BF95:BF125). `null` fora das etapas 2 a 30 (a planilha não responde).
   */
  atraso3Etapas: boolean | null;
  /** O que a planilha mostra em AS168: "Sim"/"Não" (etapas 2 a 30), "0" (31 a 38: BF vazio) ou "" (outras). */
  atraso3Texto: string;
  /** Dados obrigatórios ausentes: o PDF mostra "pendente: <campo>" (nunca inventa datas). */
  pendencias: string[];
  avisos: string[];
}

/**
 * Lote 03, correção 08: situação da obra recalculada no servidor com as fórmulas
 * da PLS (U110 = BN98, U111 = BN100, BL89, AS168), sem confiar no cache das
 * fórmulas da PCI. "Acumul. Aferido" = medições anteriores confirmadas como
 * recebidas pela CAIXA (receivedAt/recebidaEm); "Acumul. PLS" = executado declarado.
 */
export function situacaoDaPls(e: EntradaMedicaoCaixa): SituacaoPls {
  const r = calcularPls(e);
  const p = e.dados.pls;
  const pendencias: string[] = [];
  const avisos: string[] = [];
  if (!r.numeroContrato) pendencias.push("Nº do contrato");
  if (!r.dataContratacao) pendencias.push("Data de contratação");
  if (!r.inicio) pendencias.push("Data de início da obra");
  if (r.valorImovel === null || r.valorImovel <= 0) pendencias.push("Valor do imóvel");
  if (!e.pci.prazoMeses) pendencias.push("Nº de etapas original (prazo da PCI)");
  if (!p.alvaraVigencia) pendencias.push("Vigência do alvará");
  const repactuada = p.houveRepactuacao && !!p.etapasRepactuadas;
  if (p.houveRepactuacao && !p.etapasRepactuadas) pendencias.push("Etapas repactuadas");
  const fimContrato = repactuada ? (r.inicio ? somarMeses(r.inicio, p.etapasRepactuadas!) : null) : r.dataContratacao ? somarMeses(r.dataContratacao, 24) : null;
  // BN98/BN100: IF(AL81 > BL89; "PRAZO EXTRAPOLADO"; …), BL89 = IF(CronoRepro="sim"; EDATE(AL79; AV82); EDATE(AL78; 24)).
  // Regra do dono (Lote 03, correção 08): dado faltando nunca vira situação inventada. Sem a data de contratação, ou com
  // "houve repactuação" sem as etapas, a situação do PDF fica VAZIA (nem "NORMAL" nem "PRAZO EXTRAPOLADO") e a pendência fica
  // listada. A planilha, pelas fórmulas do modelo da CAIXA, compara com datas de 1900 e mostra "PRAZO EXTRAPOLADO": diferença
  // mantida de propósito até decisão do dono (S-5 do EPIC-030).
  const dadosFaltando = !r.dataContratacao || (p.houveRepactuacao && !p.etapasRepactuadas);
  const al79 = r.inicio ? isoParaSerial(r.inicio) : 30;
  const bl89 = p.houveRepactuacao ? edateExcel(al79, p.etapasRepactuadas ?? 0) : edateExcel(r.dataContratacao ? isoParaSerial(r.dataContratacao) : 0, 24);
  const prazoExtrapolado = !dadosFaltando && typeof bl89 === "number" && isoParaSerial(p.dataLevantamento) > bl89;
  const curvas = curvasPadraoPci(r.valorImovel);
  const etapas = Math.min(72, Math.max(r.prazo ?? 0, e.pci.cronogramaProposto.length - 1, r.etapa ?? 0));
  const curva = r.etapa === null ? [] : curvaDeEvolucao(r.inicio, [...e.anteriores, { data: p.dataLevantamento, progresso: r.acumulado }], etapas, ultimaEtapaNumerada(e));
  const linha = r.etapa === null ? undefined : curva[r.etapa];
  const adotado = linha?.adotado ?? null;
  const acumuladoPls = linha ? linha.pls ?? 0 : null;
  const proposto = r.etapa !== null && r.etapa < e.pci.cronogramaProposto.length ? e.pci.cronogramaProposto[r.etapa] : null;
  const situacaoCurva = dadosFaltando ? "" : situacaoCurvaPls({ etapa: r.etapa, adotado, curvas, prazoExtrapolado });
  const situacaoProposto = dadosFaltando ? "" : situacaoPropostoPls({ etapa: r.etapa, acumuladoPls, proposto, prazoExtrapolado });
  let atraso3Etapas: boolean | null = null;
  if (r.etapa !== null && r.etapa >= 2 && r.etapa <= 30) {
    atraso3Etapas = !!curvas && [r.etapa, r.etapa - 1, r.etapa - 2].every((k) => (curva[k]?.adotado ?? 0) < valorCurvaPci(curvas.lenta, k));
  }
  const atraso3Texto = atraso3Etapas !== null ? (atraso3Etapas ? "Sim" : "Não") : r.etapa !== null && r.etapa >= 31 && r.etapa <= 38 ? "0" : "";
  if (!e.anteriores.some((m) => m.aferido)) avisos.push("Acumul. Aferido em branco: nenhuma medição anterior foi confirmada como recebida pela CAIXA.");
  e.execucoes.forEach((v, k) => {
    if (v && !execucaoPlsValida(v)) avisos.push(`Execução do item ${k + 1}: ${String(v).replace(".", ",")}% não segue a lista da CAIXA (0% a 100% em passos de 5%).`);
  });
  return { etapa: r.etapa, fimContrato, prazoExtrapolado, curvas, adotado, acumuladoPls, proposto, situacaoCurva, situacaoProposto, atraso3Etapas, atraso3Texto, pendencias, avisos };
}

function preencherPls(pasta: PastaBiff8, e: EntradaMedicaoCaixa) {
  const p: DadosPls = e.dados.pls;
  const r = calcularPls(e);
  // Execução do Item (fração) e Execução na Obra em cache.
  e.execucoes.forEach((v, k) => {
    pasta.escrever(ABA_PLS, `V${85 + k}`, v > 0 ? v / 100 : null);
    pasta.gravarResultado(ABA_PLS, `Y${85 + k}`, r.execucaoObra[k]);
  });
  pasta.gravarResultado(ABA_PLS, "Y105", r.acumulado);
  pasta.escrever(ABA_PLS, "Y106", r.anterior);
  pasta.gravarResultado(ABA_PLS, "Y108", r.executadoEtapa);

  pasta.escrever(ABA_PLS, "AL81", isoParaSerial(p.dataLevantamento));
  pasta.escrever(ABA_PLS, "AN82", simNao(p.houveRepactuacao, true));
  pasta.escrever(ABA_PLS, "AV82", p.houveRepactuacao ? p.etapasRepactuadas : null);
  pasta.escrever(ABA_PLS, "AU84", simNao(p.condicoesContratadas, true));
  pasta.escrever(ABA_PLS, "AS85", simNao(p.placaAfixada, true));
  pasta.escrever(ABA_PLS, "AS88", simNao(p.projetoCumprido, true));
  pasta.escrever(ABA_PLS, "AS89", simNao(p.prevencaoDanos, true));
  pasta.escrever(ABA_PLS, "AI87", p.alvaraEmissao ? isoParaSerial(p.alvaraEmissao) : null);
  pasta.escrever(ABA_PLS, "AS87", p.alvaraVigencia ? isoParaSerial(p.alvaraVigencia) : null);
  pasta.escrever(ABA_PLS, "AS170", simNao(p.seloCasaAzul, false));
  pasta.escrever(ABA_PLS, "G113", textoOuNulo(p.observacoes));
  pasta.escrever(ABA_PLS, "H301", localEData(e.pci.identificacao.municipio, p.dataLevantamento));

  // H6: dados do contrato (perguntados 1x por obra) e datas do Editar Obra.
  // Sem contrato válido, limpa o "0.00000000000-0" do modelo (o PDF também fica em branco).
  pasta.escrever(ABA_PLS, "S51", r.numeroContrato || null);
  if (r.valorImovel !== null) pasta.escrever(ABA_PLS, "AQ77", r.valorImovel);
  // Lote 03, correção 08: nº de etapas original (AV78) = prazo da PCI. Sem ele, AV83 = 0 e a curva perde as etapas.
  if (e.pci.prazoMeses) pasta.escrever(ABA_PLS, "AV78", e.pci.prazoMeses);
  const sit = situacaoDaPls(e);
  gravarSeFormula(pasta, "U110", sit.situacaoCurva);
  gravarSeFormula(pasta, "U111", sit.situacaoProposto);
  if (r.dataContratacao) pasta.escrever(ABA_PLS, "AL78", isoParaSerial(r.dataContratacao));
  if (r.inicio && e.obra?.inicio) escreverSobreFormula(pasta, "AL79", isoParaSerial(r.inicio));
  else if (r.inicio) pasta.gravarResultado(ABA_PLS, "AL79", isoParaSerial(r.inicio));
  if (r.termino && e.obra?.termino && r.termino === e.obra.termino) escreverSobreFormula(pasta, "AL80", isoParaSerial(r.termino));
  else if (r.termino) gravarSeFormula(pasta, "AL80", isoParaSerial(r.termino));

  // Curva de evolução: PLS, aferido (confirmado pelo banco) e mês de referência.
  if (r.etapa !== null) {
    // Mesmo limite do PDF: prazo (ou cronograma da PCI), sempre até a etapa atual.
    const etapas = Math.min(72, Math.max(r.prazo ?? 0, e.pci.cronogramaProposto.length - 1, r.etapa));
    const curva = curvaDeEvolucao(r.inicio, [...e.anteriores, { data: p.dataLevantamento, progresso: r.acumulado }], etapas);
    // Só as entradas (AF = Acumul. PLS, AJ = Acumul. Aferido). O adotado (AO) e o mês de referência (AT) são fórmulas do
    // modelo e vêm do recálculo geral no fim (S-5 do EPIC-030): antes eram gravados só em cache e o AT passava do prazo.
    // As 73 linhas (etapas 0 a 72) ficam exatamente com o histórico informado: etapa sem medição fica EM BRANCO (achado do Codex
    // no PR #351). AF/AJ que já vinham no arquivo enviado (PLS antiga, modelo preenchido) contaminavam o adotado: a fórmula AO
    // só repete o valor anterior com AF e AJ vazios — um 0 deixado ali vira adotado 0, enquanto o PDF repetia a medição anterior.
    for (let etapa = 0; etapa <= 72; etapa++) {
      const l = curva[etapa];
      const linha = 95 + etapa;
      pasta.escrever(ABA_PLS, `AF${linha}`, l?.pls ?? null);
      if (l?.aferido != null) escreverSobreFormula(pasta, `AJ${linha}`, l.aferido);
      else if (!pasta.ehFormula(ABA_PLS, `AJ${linha}`)) pasta.escrever(ABA_PLS, `AJ${linha}`, null);
    }
  }
}

/** Grava o valor mesmo onde o modelo tem fórmula (quando o modelo permite). */
function escreverSobreFormula(pasta: PastaBiff8, celula: string, valor: number) {
  try {
    pasta.escrever(ABA_PLS, celula, valor, { sobreFormula: true });
  } catch {
    gravarSeFormula(pasta, celula, valor);
  }
}

/** Atualiza só o resultado em cache de uma fórmula (o Excel recalcula ao abrir). */
function gravarSeFormula(pasta: PastaBiff8, celula: string, valor: number | string) {
  try {
    if (pasta.ehFormula(ABA_PLS, celula)) pasta.gravarResultado(ABA_PLS, celula, valor);
  } catch {
    // célula fora do modelo: segue sem o cache
  }
}

function preencherRepactuacao(pasta: PastaBiff8, e: EntradaMedicaoCaixa, d: DadosRepactuacao) {
  const A = ABA_REPACTUACAO;
  const contratacao = dadosDoContrato(e).dataContratacao;
  if (contratacao) pasta.escrever(A, "L57", isoParaSerial(contratacao));
  pasta.escrever(A, "X57", d.prazoOriginal);
  pasta.escrever(A, "L59", isoParaSerial(d.dataRepactuacao));
  pasta.escrever(A, "X59", d.prazoProposto);
  const inicio = inicioDaMedicao(e);
  const real = acumuladoPorEtapa(inicio, [...e.anteriores, { data: e.dados.pls.dataLevantamento, progresso: calcularPls(e).acumulado }]);
  const etapaRepact = etapaDaData(inicio, d.dataRepactuacao) ?? 0;
  for (let etapa = 0; etapa <= 24; etapa++) {
    const linha = 63 + etapa;
    const previsto = d.previstoOriginal[etapa] ?? e.pci.cronogramaProposto[etapa] ?? null;
    pasta.escrever(A, `O${linha}`, previsto);
    pasta.escrever(A, `S${linha}`, real.has(etapa) && etapa <= etapaRepact ? Number(real.get(etapa)!.toFixed(2)) : null);
    const proposto = d.acumuladoProposto[etapa];
    if (proposto !== null && proposto !== undefined && etapa > etapaRepact) {
      try {
        pasta.escrever(A, `AT${linha}`, proposto, { sobreFormula: true });
      } catch {
        // fórmula compartilhada do modelo: fica a do modelo (repete o real)
      }
    }
  }
  pasta.escrever(A, "G138", textoOuNulo(d.motivo));
  pasta.escrever(A, "H200", localEData(e.pci.identificacao.municipio, d.dataRepactuacao));
}

function preencherAlteracao(pasta: PastaBiff8, e: EntradaMedicaoCaixa, d: DadosAlteracao) {
  const A = ABA_ALTERACAO;
  pasta.escrever(A, "G59", textoOuNulo(d.justificativa));
  pasta.escrever(A, "Q64", textoOuNulo(d.alteraEspecificacoes));
  pasta.escrever(A, "Q72", textoOuNulo(d.alteraArea));
  pasta.escrever(A, "U73", d.alteraArea === "Sim" ? d.novaAreaCoberta : null);
  pasta.escrever(A, "AB73", d.alteraArea === "Sim" ? d.novaAreaPermeavel : null);
  pasta.escrever(A, "AI73", d.alteraArea === "Sim" ? d.novaAreaAcessoria : null);
  pasta.escrever(A, "Q75", textoOuNulo(d.comodos));
  pasta.escrever(A, "AE75", textoOuNulo(d.comodosQuais));
  pasta.escrever(A, "Q79", textoOuNulo(d.servicos));
  pasta.escrever(A, "AE79", textoOuNulo(d.servicosQuais));
  pasta.escrever(A, "V81", textoOuNulo(d.alteraSistema));
  pasta.escrever(A, "P82", textoOuNulo(d.novoSistema));
  pasta.escrever(A, "Q84", textoOuNulo(d.especificacaoSistema));
  pasta.escrever(A, "P85", textoOuNulo(d.montagemParedes));
  pasta.escrever(A, "AB85", textoOuNulo(d.tipoFormas));
  pasta.escrever(A, "AU85", textoOuNulo(d.formasIncorporadas));
  pasta.escrever(A, "R86", textoOuNulo(d.paredesEstruturais));
  pasta.escrever(A, "AT88", d.docComplementar ? d.docComplementar.toLowerCase() : null);

  const adicionais = d.adicionais.slice(0, 4);
  adicionais.forEach((s, k) => {
    pasta.escrever(A, `I${127 + k}`, textoOuNulo(s.descricao));
    pasta.escrever(A, `Z${127 + k}`, s.custo);
  });
  for (let k = adicionais.length; k < 4; k++) {
    pasta.escrever(A, `I${127 + k}`, null);
    pasta.escrever(A, `Z${127 + k}`, null);
  }
  const totalAdicionais = adicionais.reduce((s, a) => s + (a.custo ?? 0), 0);
  const custos = [...d.custos.slice(0, 19).map((c) => c ?? 0), totalAdicionais];
  d.custos.slice(0, 19).forEach((c, k) => pasta.escrever(A, `AB${98 + k}`, c));
  pasta.escrever(A, "X119", d.bdi);
  pasta.escrever(A, "AN118", textoOuNulo(d.executor));

  const r = calcularAlteracao(d);
  custos.forEach((_, k) => {
    pasta.gravarResultado(A, `X${98 + k}`, r.incidencias[k]);
    pasta.gravarResultado(A, `AI${98 + k}`, r.acumulados[k]);
  });
  pasta.gravarResultado(A, "AB117", totalAdicionais);
  pasta.gravarResultado(A, "AB118", r.total);
  pasta.gravarResultado(A, "AB119", r.valorBdi);
  pasta.gravarResultado(A, "AB120", r.totalComBdi);
}

/** Incidências e totais da proposta de alteração (mesmas fórmulas do modelo). */
export function calcularAlteracao(d: DadosAlteracao) {
  const totalAdicionais = d.adicionais.slice(0, 4).reduce((s, a) => s + (a.custo ?? 0), 0);
  const custos = [...d.custos.slice(0, 19).map((c) => c ?? 0), totalAdicionais];
  const total = custos.reduce((s, c) => s + c, 0);
  const incidencias = custos.map((c) => (total > 0 ? (c / total) * 100 : 0));
  let soma = 0;
  const acumulados = incidencias.map((i) => (soma += i));
  const valorBdi = total * ((d.bdi ?? 0) / 100);
  return { custos, total, incidencias, acumulados, valorBdi, totalComBdi: total + valorBdi, totalAdicionais };
}

/** Gera o .xls final a partir do arquivo da PCI do cliente. */
export function gerarXlsMedicao(arquivoPci: Uint8Array, e: EntradaMedicaoCaixa): Uint8Array {
  return gerarXlsMedicaoComRelatorio(arquivoPci, e).bytes;
}

/** Igual a `gerarXlsMedicao`, com o relatório do recálculo das fórmulas (S-5 do EPIC-030). */
export function gerarXlsMedicaoComRelatorio(arquivoPci: Uint8Array, e: EntradaMedicaoCaixa): { bytes: Uint8Array; cache?: RelatorioCache } {
  const pasta = PastaBiff8.abrir(arquivoPci);
  preencherPls(pasta, e);
  if (e.tipo === "repactuacao" && e.dados.repactuacao) preencherRepactuacao(pasta, e, e.dados.repactuacao);
  if (e.tipo === "alteracao" && e.dados.alteracao) preencherAlteracao(pasta, e, e.dados.alteracao);

  const { aba, quadros: q } = QUADROS[e.tipo];
  const fotos = e.fotos.slice(0, q.length);
  substituirFotos(pasta, aba, q, fotos);
  q.forEach((quadro, k) => {
    const legenda = fotos[k] ? fotos[k].legenda?.trim() || "Descrever foto" : "Descrever foto";
    try {
      pasta.escrever(aba, celulaLegenda(quadro), legenda.slice(0, 250));
    } catch {
      // modelo sem a célula de legenda neste quadro: segue sem legenda
    }
  });
  trocarImagensSemUso(pasta); // S-2 do EPIC-030: imagem sem uso não pesa no anexo da CAIXA (limite de 5.120 KB)
  // S-5 do EPIC-030: por último, o cache de todas as fórmulas = recalculado. Se falhar, sai como antes (o Excel recalcula).
  let cache: RelatorioCache | undefined;
  try {
    cache = gravarResultadosRecalculados(pasta);
    const log = resumoParaLog("medicao.cache_formulas_parcial", cache);
    if (log) console.info(log);
  } catch (err) {
    console.warn(JSON.stringify({ evento: "medicao.cache_formulas_falhou", erro: err instanceof Error ? err.name : "desconhecido", motivo: err instanceof Error ? err.message.slice(0, 200) : "" }));
  }
  return { bytes: pasta.salvar(), cache };
}
