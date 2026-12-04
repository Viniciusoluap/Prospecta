/**
 * EPIC-033 S-3 — conversor ÚNICO de datas e horas do Prospecta.
 *
 * Dois tipos de valor, que nunca se misturam:
 *
 * 1. **Data só dia** (vencimento, prazo, início de obra, vistoria…): não tem fuso. Padrão de GRAVAÇÃO: meio-dia UTC
 *    (`AAAA-MM-DDT12:00:00Z`), como já faziam o Conta Azul e a criação de lançamento do BPO. Padrão de LEITURA: o dia em
 *    UTC (`toISOString().slice(0, 10)`). Assim os valores antigos também são lidos certo: meia-noite UTC (telas que
 *    gravavam `new Date("AAAA-MM-DD")`), meio-dia UTC e meio-dia de Imperatriz (15:00Z, Nova Obra) caem todos no mesmo dia.
 *    E o meio-dia UTC continua no mesmo dia mesmo se alguma tela antiga ainda formatar no fuso do navegador (09:00 em
 *    Imperatriz). Texto já no formato `AAAA-MM-DD` (coluna `date` em modo string) é mantido como está.
 *
 * 2. **Instante** (hora de tarefa, foto, criação): é um momento real. Mostrado e digitado no fuso de Imperatriz
 *    (America/Araguaina = UTC−3, sem horário de verão). O servidor roda em UTC, então nada aqui depende do fuso do processo.
 *    Se o horário de verão voltar, esta conta (TRES_HORAS) e `relogioBrasilia` em `shared/dolores/operacao.ts` mudam juntas.
 */

export const FUSO_IMPERATRIZ = "America/Araguaina";
export const DESLOCAMENTO_IMPERATRIZ = "-03:00";
const TRES_HORAS = 3 * 60 * 60_000;
const UM_DIA = 24 * 60 * 60_000;
const RE_DIA = /^\d{4}-\d{2}-\d{2}$/;
const RE_CAMPO_DATA_HORA = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

type Entrada = Date | string | number | null | undefined;

function instante(v: Entrada): Date | null {
  if (v === null || v === undefined || v === "") return null;
  // Texto só no formato ISO (AAAA-MM-DD…): "10/12/2026" seria lido como 12 de outubro pelo JavaScript.
  if (typeof v === "string" && !/^\d{4}-\d{2}-\d{2}/.test(v.trim())) return null;
  const d = v instanceof Date ? v : new Date(typeof v === "string" ? v.trim() : v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function diaValido(dia: string): boolean {
  if (!RE_DIA.test(dia)) return false;
  const d = new Date(`${dia}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === dia;
}

function diaParaBR(dia: string): string {
  const [a, m, d] = dia.split("-");
  return `${d}/${m}/${a}`;
}

// ───────────────────────────── Data só dia ─────────────────────────────

/** Dia (AAAA-MM-DD) de um campo "só dia" gravado no banco. Lê em UTC; texto AAAA-MM-DD é mantido. Inválido → null. */
export function diaSemFuso(v: Entrada): string | null {
  if (typeof v === "string" && RE_DIA.test(v)) return diaValido(v) ? v : null;
  const d = instante(v);
  return d ? d.toISOString().slice(0, 10) : null;
}

/**
 * Valor para GRAVAR um campo "só dia" vindo de `<input type="date">` (AAAA-MM-DD): meio-dia UTC.
 * Vazio → null. Aceita também Date/ISO (o dia é lido com `diaSemFuso`). Dia inválido → null.
 */
export function dataSemFusoParaGravar(v: Entrada): Date | null {
  const dia = diaSemFuso(v);
  return dia ? new Date(`${dia}T12:00:00Z`) : null;
}

/** Valor para `<input type="date">` a partir do que veio do banco. Vazio/inválido → "". */
export function campoDataSemFuso(v: Entrada): string {
  return diaSemFuso(v) ?? "";
}

/** "dd/mm/aaaa" de um campo "só dia". Vazio/inválido → `vazio` (padrão ""). */
export function formatarDiaSemFuso(v: Entrada, vazio = ""): string {
  const dia = diaSemFuso(v);
  return dia ? diaParaBR(dia) : vazio;
}

// ─────────────────────────── Instante em Imperatriz ───────────────────────────

/** Dia civil (AAAA-MM-DD) em Imperatriz de um instante. Texto AAAA-MM-DD é mantido. Inválido → null. */
export function diaImperatriz(v: Entrada): string | null {
  if (typeof v === "string" && RE_DIA.test(v)) return diaValido(v) ? v : null;
  const d = instante(v);
  return d ? new Date(d.getTime() - TRES_HORAS).toISOString().slice(0, 10) : null;
}

/** "Hoje" (AAAA-MM-DD) em Imperatriz. Use para preencher campos de data e para comparar vencimentos. */
export function hojeImperatriz(agora: Date = new Date()): string {
  return new Date(agora.getTime() - TRES_HORAS).toISOString().slice(0, 10);
}

/** Primeiro instante do dia `dia` (AAAA-MM-DD) em Imperatriz (00:00 local = 03:00Z). */
export function inicioDoDiaImperatriz(dia: string): Date {
  if (!diaValido(dia)) throw new Error("Dia inválido");
  return new Date(`${dia}T00:00:00${DESLOCAMENTO_IMPERATRIZ}`);
}

/** Último instante do dia `dia` (AAAA-MM-DD) em Imperatriz (23:59:59.999 local). */
export function fimDoDiaImperatriz(dia: string): Date {
  return new Date(inicioDoDiaImperatriz(dia).getTime() + UM_DIA - 1);
}

/** Primeiro instante do mês (ano, mês 1–12) em Imperatriz. Aceita mês fora de 1–12 (rola o ano, como `Date.UTC`). */
export function inicioDoMesImperatriz(ano: number, mes: number): Date {
  return new Date(Date.UTC(ano, mes - 1, 1) + TRES_HORAS);
}

/** Primeiro instante do ano em Imperatriz. */
export function inicioDoAnoImperatriz(ano: number): Date {
  return inicioDoMesImperatriz(ano, 1);
}

/** Ano e mês (1–12) correntes em Imperatriz. */
export function anoMesImperatriz(agora: Date = new Date()): { ano: number; mes: number } {
  const dia = hojeImperatriz(agora);
  return { ano: Number(dia.slice(0, 4)), mes: Number(dia.slice(5, 7)) };
}

/**
 * Limites de um período de relatório (EPIC-033 S-3, QA I-1/N-8). "AAAA-MM-DD" vale o dia INTEIRO de Imperatriz
 * (início 00:00, fim 23:59:59.999 inclusivo); vazio → `padrao`; outro texto ISO/Date → o próprio instante.
 * `dia` é o dia civil (AAAA-MM-DD) do limite, para os filtros por dia.
 */
export function limiteDoPeriodo(
  v: string | Date | null | undefined,
  lado: "inicio" | "fim",
  padrao: Date,
): { instante: Date; dia: string } {
  if (typeof v === "string" && RE_DIA.test(v.trim()) && diaValido(v.trim())) {
    const dia = v.trim();
    return { instante: lado === "inicio" ? inicioDoDiaImperatriz(dia) : fimDoDiaImperatriz(dia), dia };
  }
  const d = v === null || v === undefined || v === "" ? padrao : instante(v);
  if (!d) throw new Error("Data do período inválida");
  return { instante: d, dia: diaImperatriz(d)! };
}

/** Fim padrão de período: o último instante de HOJE em Imperatriz (pago hoje ao meio-dia UTC entra já de manhã). */
export function fimDeHojeImperatriz(agora: Date = new Date()): Date {
  return fimDoDiaImperatriz(hojeImperatriz(agora));
}

/**
 * EPIC-033 S-3 (revisão do Codex no #360): faixa para filtrar colunas de DATA SÓ DIA guardadas como timestamp
 * (pagamento de `financial_transactions.paid_at`, `bpo_lancamentos.pago_em`). O período chega como instantes de Imperatriz;
 * aqui vira o dia de Imperatriz de cada ponta, e a coluna é comparada no dia UTC (00:00Z..23:59:59.999Z) — assim o valor
 * gravado à meia-noite UTC (legado) e ao meio-dia UTC (novo) caem no mesmo dia, sem puxar o dia seguinte nem perder o 1º.
 */
export function faixaDosDiasSemFuso(de: Date, ate: Date): { de: Date; ate: Date } {
  const d1 = diaImperatriz(de);
  const d2 = diaImperatriz(ate);
  if (!d1 || !d2) throw new Error("Período inválido");
  return { de: new Date(`${d1}T00:00:00.000Z`), ate: new Date(`${d2}T23:59:59.999Z`) };
}

/** Soma `n` dias corridos a um dia AAAA-MM-DD (n pode ser negativo). */
export function somarDias(dia: string, n: number): string {
  if (!diaValido(dia)) throw new Error("Dia inválido");
  return new Date(Date.parse(`${dia}T12:00:00Z`) + n * UM_DIA).toISOString().slice(0, 10);
}

/**
 * Vencimento "daqui a `n` dias" (AAAA-MM-DD, formato do `dueDate` do Asaas) contado do dia de HOJE em Imperatriz.
 * EPIC-033 S-7c (N-4 / NOVO-6): a conta em UTC jogava o vencimento um dia além depois das 21h.
 */
export function vencimentoEmDiasImperatriz(n: number, agora: Date = new Date()): string {
  return somarDias(hojeImperatriz(agora), n);
}

/** Valor para `<input type="datetime-local">` com o instante no relógio de Imperatriz ("AAAA-MM-DDTHH:mm"). */
export function campoDataHoraImperatriz(v: Entrada): string {
  const d = instante(v);
  return d ? new Date(d.getTime() - TRES_HORAS).toISOString().slice(0, 16) : "";
}

/**
 * Instante (UTC) de um texto de `<input type="datetime-local">` ("AAAA-MM-DDTHH:mm[:ss]"), lido como hora de Imperatriz.
 * Texto que já traz fuso (`Z` ou `±hh:mm`) é respeitado. Vazio → null; inválido → lança erro (não grava hora errada).
 */
export function instanteDeCampoDataHora(v: string | Date | null | undefined): Date | null {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) throw new Error("Data e hora inválidas");
    return v;
  }
  const s = v.trim();
  const m = RE_CAMPO_DATA_HORA.exec(s);
  if (m) {
    if (!diaValido(m[1]) || Number(m[2]) > 23 || Number(m[3]) > 59 || Number(m[4] ?? 0) > 59)
      throw new Error("Data e hora inválidas");
    return new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4] ?? "00"}${DESLOCAMENTO_IMPERATRIZ}`);
  }
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return d;
  }
  throw new Error("Data e hora inválidas");
}

/** "dd/mm/aaaa" do dia em Imperatriz de um instante. Vazio/inválido → `vazio`. */
export function formatarDiaImperatriz(v: Entrada, vazio = ""): string {
  const dia = diaImperatriz(v);
  return dia ? diaParaBR(dia) : vazio;
}

/** "dd/mm/aaaa HH:mm" de um instante no relógio de Imperatriz. Vazio/inválido → `vazio`. */
export function formatarDataHoraImperatriz(v: Entrada, vazio = ""): string {
  const d = instante(v);
  if (!d) return vazio;
  const s = new Date(d.getTime() - TRES_HORAS).toISOString();
  return `${diaParaBR(s.slice(0, 10))} ${s.slice(11, 16)}`;
}

// ─────────────────────────── Vencimento ───────────────────────────

/**
 * Um prazo "só dia" está vencido quando o dia dele é ANTERIOR a hoje em Imperatriz: no próprio dia ainda não venceu.
 * Sem prazo → false.
 */
export function prazoVencido(prazo: Entrada, agora: Date = new Date()): boolean {
  const dia = diaSemFuso(prazo);
  return dia !== null && dia < hojeImperatriz(agora);
}

// ─────────────────────── Campo no fuso do NAVEGADOR ───────────────────────

/**
 * Valor para `<input type="datetime-local">` no fuso do NAVEGADOR (antigo `localDate` de OperationalUI). Use só quando o
 * envio também é lido no navegador com `new Date(campo)` (Agenda, Comissões). Para telas novas, prefira o par
 * `campoDataHoraImperatriz` / `instanteDeCampoDataHora`, que não depende do fuso do aparelho.
 */
export function campoDataHoraLocal(value: Date | string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
