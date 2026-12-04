// Lote 03 (29/10/2026) — correções 01 a 04 da Central WhatsApp. Regras puras, usadas pelo servidor
// e pela tela (e testadas sem banco). Gêmeo de Grupo-Santa-Fe/web/src/lib/whatsapp/conversas.ts.

/**
 * Chave do telefone: DDD + 8 últimos dígitos (o WhatsApp às vezes omite o 9º dígito; o 55 é opcional).
 * Mesma normalização de `mesmoTelefone` (server/_core/evolution.ts), que passa a usar esta função.
 */
export function chaveTelefone(x: string | null | undefined): string {
  // EPIC-026 C2: conversa de número NÃO identificado (endereço "@lid" do WhatsApp) não tem telefone — nunca casa com telefone
  if (/@lid$/i.test((x ?? "").trim())) return "";
  let d = (x ?? "").replace(/\D/g, "");
  if (d.startsWith("55") && d.length >= 12) d = d.slice(2);
  return d.length >= 10 ? `${d.slice(0, 2)}${d.slice(-8)}` : d;
}

/**
 * EPIC-026 C2 (regra do dono de 20/11/2026: nenhuma mensagem some sem registro): a conversa direta cujo número o WhatsApp não
 * informou (só o endereço "<dígitos>@lid") entra na Central com esse identificador como chave — nunca um telefone inventado.
 * Devolve o identificador normalizado, ou null quando não é um "@lid".
 */
export function idSemNumero(x: string | null | undefined): string | null {
  const m = /^(\d{1,25})@lid$/i.exec((x ?? "").trim());
  return m ? `${m[1]}@lid` : null;
}
/** A conversa é de número não identificado ("@lid")? Não dá para responder, vincular nem criar lead por ela. */
export const ehConversaSemNumero = (x: string | null | undefined) => idSemNumero(x) !== null;
/** Chave da conversa: o "@lid" exato (conversa sem número) ou a chave do telefone (DDD + 8 finais). */
export function chaveDaConversa(x: string | null | undefined): string {
  return idSemNumero(x) ?? chaveTelefone(x);
}

/** EPIC-033 S-4 (C4): tamanho da página do histórico de uma conversa na Central (as mais recentes; "Carregar anteriores"). */
export const PAGINA_CONVERSA = 100;

export type OrigemVinculo = "manual" | "telefone" | "mensagem";

/**
 * Correção 02: lead da conversa. O vínculo manual (botão "Vincular lead") vale mais que a
 * inferência pelo telefone, que vale mais que o lead gravado nas mensagens antigas.
 */
export function resolverLeadConversa(p: { manual?: number | null; porTelefone?: number | null; gravado?: number | null }): { leadId: number | null; origem: OrigemVinculo | null } {
  if (p.manual) return { leadId: p.manual, origem: "manual" };
  if (p.porTelefone) return { leadId: p.porTelefone, origem: "telefone" };
  if (p.gravado) return { leadId: p.gravado, origem: "mensagem" };
  return { leadId: null, origem: null };
}

const semAcento = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export type LeadCandidato = { id: number; nome: string; telefone: string | null; cpf: string | null };

/**
 * Correção 02: candidatos para vincular — por nome (sem acento), telefone normalizado ou CPF (só dígitos).
 * Os leads com o mesmo telefone da conversa vêm primeiro e marcados (`mesmoTelefone`), para o usuário
 * escolher quando o número está em mais de um lead.
 */
export function candidatosVinculo(lista: LeadCandidato[], termo: string, numeroConversa?: string | null, limite = 30) {
  const t = semAcento(termo.trim());
  const dig = termo.replace(/\D/g, "");
  const chaveConversa = chaveTelefone(numeroConversa);
  const marcados = lista.map(l => ({ ...l, mesmoTelefone: Boolean(chaveConversa) && chaveTelefone(l.telefone) === chaveConversa }));
  const casa = (l: (typeof marcados)[number]) => {
    if (!t) return l.mesmoTelefone;
    if (semAcento(l.nome).includes(t)) return true;
    if (dig.length >= 8 && chaveTelefone(l.telefone) === chaveTelefone(dig)) return true;
    if (dig.length >= 4 && (l.telefone ?? "").replace(/\D/g, "").includes(dig)) return true;
    if (dig.length >= 3 && (l.cpf ?? "").replace(/\D/g, "").includes(dig)) return true;
    return false;
  };
  return marcados.filter(casa)
    .sort((a, b) => Number(b.mesmoTelefone) - Number(a.mesmoTelefone) || a.nome.localeCompare(b.nome, "pt-BR"))
    .slice(0, limite);
}

// ── Correção 01/03: seleção múltipla ──

/** Marca/desmarca um item. */
export function alternarItem<T>(sel: T[], item: T): T[] {
  return sel.includes(item) ? sel.filter(x => x !== item) : [...sel, item];
}

/** "Selecionar todos" age só sobre os itens visíveis (filtro da busca): se todos já estão marcados, desmarca. */
export function alternarTodosVisiveis<T>(sel: T[], visiveis: T[]): T[] {
  const todos = visiveis.length > 0 && visiveis.every(v => sel.includes(v));
  if (todos) return sel.filter(x => !visiveis.includes(x));
  return [...sel, ...visiveis.filter(v => !sel.includes(v))];
}

/** Remove da seleção o que deixou de existir (conversa apagada, lead excluído no CRM). Mantém a referência se nada mudou. */
export function podarSelecao<T>(sel: T[], existentes: T[]): T[] {
  const s = new Set(existentes);
  const r = sel.filter(x => s.has(x));
  return r.length === sel.length ? sel : r;
}

// ── Correção 04: indicadores do dashboard ──

export const STATUS_ENVIO_SUCESSO = ["enviada", "entregue", "lida"] as const;
export const PERIODOS_DASHBOARD = ["7", "30", "90", "tudo"] as const;
export type PeriodoDashboard = (typeof PERIODOS_DASHBOARD)[number];
export const PERIODO_PADRAO: PeriodoDashboard = "30";
export const ROTULO_PERIODO: Record<PeriodoDashboard, string> = {
  "7": "Últimos 7 dias", "30": "Últimos 30 dias", "90": "Últimos 90 dias", tudo: "Todo o período",
};

/** Início do período (null = sem limite). */
export function inicioPeriodo(p: PeriodoDashboard, agora = new Date()): Date | null {
  if (p === "tudo") return null;
  return new Date(agora.getTime() - Number(p) * 24 * 60 * 60 * 1000);
}

/** Taxa de leitura sobre as enviadas com sucesso (0 quando não houve envio). */
export function taxaLeitura(enviadas: number, lidas: number): number {
  return enviadas > 0 ? Math.round((lidas / enviadas) * 100) : 0;
}

/** Texto da confirmação da exclusão em lote. */
export function textoConfirmacaoExclusao(conversas: number, mensagens: number): string {
  const c = `${conversas} conversa${conversas === 1 ? "" : "s"}`;
  const m = `${mensagens} mensage${mensagens === 1 ? "m" : "ns"}`;
  return `Excluir ${c} (${m}) do sistema? As mensagens e arquivos saem só daqui: continuam no celular, porque o WhatsApp não permite apagar por aqui. Leads e documentos do CRM não são alterados.`;
}

// ── Pedido de 30/10: filtro por etapa do lead na aba "Enviar mensagem" ──

/** Valor do select que mostra todos os destinatários (sem filtro de etapa). */
export const ETAPA_TODAS = "todas";

export type DestinatarioEnvio = { id: number; name: string; phone: string; etapa: string | null };

/**
 * Etapa do lead para o filtro: a mesma do CRM (`leads.stage`). Lead com etapa antiga aguardando
 * classificação não entra em nenhuma etapa (como no quadro do CRM) e só aparece em "Todas as etapas".
 */
export function etapaParaFiltro(lead: { stage: string; stageClassificationPending?: boolean | null }): string | null {
  return lead.stageClassificationPending ? null : lead.stage;
}

/**
 * Destinatários visíveis: busca (nome ou telefone, como antes) combinada com a etapa do CRM.
 * `etapa` vazia ou "todas" não filtra; lead sem etapa classificada só aparece em "todas".
 */
export function filtrarDestinatarios<T extends DestinatarioEnvio>(lista: T[], busca: string, etapa: string): T[] {
  const termo = busca.toLowerCase();
  const porEtapa = Boolean(etapa) && etapa !== ETAPA_TODAS;
  return lista.filter((l) =>
    (!busca || l.name.toLowerCase().includes(termo) || l.phone.includes(busca)) &&
    (!porEtapa || l.etapa === etapa));
}

/** "Limpar" age só sobre os visíveis: tira da seleção o que está na lista filtrada e mantém o resto. */
export function limparVisiveis<T>(sel: T[], visiveis: T[]): T[] {
  const v = new Set(visiveis);
  return sel.filter((x) => !v.has(x));
}

/** Contagem para a tela: total selecionado, quantos estão visíveis e quantos ficaram fora do filtro. */
export function resumoSelecao<T>(sel: T[], visiveis: T[]): { total: number; visiveis: number; foraDoFiltro: number } {
  const v = new Set(visiveis);
  const noFiltro = sel.filter((x) => v.has(x)).length;
  return { total: sel.length, visiveis: noFiltro, foraDoFiltro: sel.length - noFiltro };
}

/**
 * Tamanho de cada requisição de envio em massa (teto de `whatsapp.enviar`). A tela divide a seleção
 * em lotes e manda um após o outro, para que "Selecionar todos" de uma etapa grande envie a todos.
 * O servidor continua mandando uma mensagem individual por destinatário (não é grupo).
 */
export const LOTE_ENVIO_WHATSAPP = 200;

export function lotesDeEnvio<T>(lista: T[], tamanho = LOTE_ENVIO_WHATSAPP): T[][] {
  const n = Math.max(1, Math.floor(tamanho));
  const lotes: T[][] = [];
  for (let i = 0; i < lista.length; i += n) lotes.push(lista.slice(i, i + n));
  return lotes;
}
