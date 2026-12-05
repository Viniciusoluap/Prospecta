// EPIC-025 E14 (decisão do dono de 04/12/2026, "C. Editar o que já existe, com autorização") — a GRAVAÇÃO das edições da Dolores
// e o "desfazer". Fica fora de acoes/ de propósito: lá nenhum arquivo faz `.update` (teste estático em acoes.test.ts); aqui o único
// `.update` é o desta lista permitida, sempre dentro da transação de escrita mínima de um item APROVADO pelo dono.
//
// Regras fixas (nunca pelo prompt):
// - só as entidades e os campos de shared/dolores/edicao.ts#CAMPOS_EDITAVEIS; qualquer outro é recusado aqui, antes de gravar;
// - cada campo gravado vira uma linha em dolores_edicoes com o valor ANTERIOR e o NOVO (o "desfazer" usa isso);
// - na execução, o valor de hoje tem de ser o mesmo que o dono viu na pergunta ("anterior"); se alguém mexeu depois, nada é gravado;
// - nada aqui apaga registro, mexe em usuário/permissão, credencial, integração, interruptor da Dolores ou financeiro.
import { and, desc, eq, gt, inArray, isNull, like, sql } from "drizzle-orm";
import { constructionProjects, constructionStages, imoveis, leads, tasks } from "../../drizzle/schema.js";
import { doloresEdicoes } from "../../drizzle/schema-dolores-edicoes.js";
import { campoPermitido, type EntidadeEdicao } from "../../shared/dolores/edicao.js";
import { LEAD_TEMPERATURAS } from "../../shared/lead-temperature.js";
import { OBRA_STATUS_TODOS, validarMudancaStatusObra } from "../../shared/obra-status.js";
import { getAssignableUserById } from "../db.js";
import { RecusaAcao } from "./acoes/comum.js";
import { bancoDaAcao } from "./escrita.js";
import { bancoDaLeitura } from "./somente-leitura.js";

/** Uma mudança de UM campo de UM registro, com o valor que o dono viu ("anterior") e o que vai ficar ("novo"). Valores em JSON. */
export type Mudanca = { entidade: EntidadeEdicao; registroId: number; campo: string; anterior: unknown; novo: unknown };

/** Até quando o "desfazer a última alteração" alcança (a última edição dos últimos 7 dias). */
export const JANELA_DO_DESFAZER_MS = 7 * 24 * 60 * 60_000;

const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);
const igual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const SIT_TAREFA = ["pending", "in_progress", "done", "cancelled"];
/**
 * Codex (PR #372): campo INTERNO que acompanha a situação da tarefa — a data de conclusão. Nunca vem do modelo nem da lista permitida:
 * é auditado sozinho quando a situação muda e só é regravado no DESFAZER (assim a data original de conclusão volta, em vez da hora do desfazer).
 */
export const CAMPO_INTERNO_CONCLUSAO = "concluidaEm";
const campoInterno = (m: Mudanca) => m.entidade === "tarefa" && m.campo === CAMPO_INTERNO_CONCLUSAO;
const PRIO_TAREFA = ["low", "medium", "high", "critical"];
const SIT_ETAPA = ["pending", "in_progress", "completed"];

/** Valores ATUAIS (no formato da auditoria) dos campos editáveis de um registro, ou null se ele não existe (ou foi excluído). */
export async function valoresAtuais(entidade: EntidadeEdicao, id: number, db = bancoDaLeitura(), travar = false): Promise<Record<string, unknown> | null> {
  // Codex (PR #372): na gravação, a linha é lida com FOR UPDATE — quem editar pela tela no meio espera a transação terminar, e a
  // conferência do valor anterior + a gravação ficam atômicas (sem sobrescrever em silêncio uma edição feita entre as duas).
  if (travar) {
    const tabela = { tarefa: tasks, cliente: leads, obra: constructionProjects, etapa: constructionStages }[entidade];
    if (tabela) await db.execute(sql`SELECT 1 FROM ${tabela} WHERE ${tabela.id} = ${id} FOR UPDATE`);
  }
  switch (entidade) {
    case "tarefa": {
      const [t] = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1);
      if (!t) return null;
      return { titulo: t.title, prazo: iso(t.dueAt), responsavel: { id: t.assignedUserId ?? null, nome: t.assignedTo }, situacao: t.status, prioridade: t.priority, concluidaEm: iso(t.completedAt) };
    }
    case "cliente": {
      const [l] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
      if (!l || l.deletedAt) return null;
      return { nome: l.name, email: l.email ?? null, temperatura: l.temperature, retorno: iso(l.followupDate), observacoes: l.notes ?? null };
    }
    case "obra": {
      const [o] = await db.select().from(constructionProjects).where(eq(constructionProjects.id, id)).limit(1);
      if (!o) return null;
      return { titulo: o.title, previsaoTermino: iso(o.estimatedEndDate), situacao: o.status, observacoes: o.notes ?? null };
    }
    case "etapa": {
      const [e] = await db.select().from(constructionStages).where(eq(constructionStages.id, id)).limit(1);
      if (!e) return null;
      return { situacao: e.status, inicio: iso(e.startDate), fim: iso(e.endDate), observacoes: e.notes ?? null, obraId: e.projectId };
    }
    default:
      return null;
  }
}

const data = (v: unknown, campo: string): Date | null => {
  if (v === null) return null;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw new RecusaAcao(`Data inválida para ${campo}. Nada foi mudado.`);
  return d;
};
const texto = (v: unknown, max: number, campo: string, vazioVira: "null" | "recusa"): string | null => {
  if (v === null || v === undefined || String(v).trim() === "") {
    if (vazioVira === "null") return null;
    throw new RecusaAcao(`O ${campo} não pode ficar vazio. Nada foi mudado.`);
  }
  const s = String(v);
  if (s.length > max) throw new RecusaAcao(`O ${campo} passa de ${max} caracteres. Nada foi mudado.`);
  return s;
};

/**
 * O que gravar na coluna, para um campo da lista permitida — com as MESMAS validações da tela. Campo fora da lista → recusa (nunca
 * grava). Devolve o pedaço do `set` daquela tabela.
 */
// Codex (PR #372): no DESFAZER o valor volta da auditoria (era o que estava gravado): o teto de 5.000 caracteres das observações vale só
// para o texto novo — observação antiga maior que isso (a tela não limita) volta inteira.
async function colunasDoCampo(m: Mudanca, atual: Record<string, unknown>, agora: Date, desfazendo = false): Promise<Record<string, unknown>> {
  if (desfazendo && campoInterno(m)) return { completedAt: data(m.novo, "a data de conclusão") };
  if (!campoPermitido(m.entidade, m.campo)) throw new RecusaAcao(`O campo "${m.campo}" não pode ser mudado por aqui. Nada foi mudado.`);
  const v = m.novo;
  switch (`${m.entidade}.${m.campo}`) {
    case "tarefa.titulo": {
      // Codex (PR #372): o sistema aceita título de até 255 (tasks.update e a coluna); no DESFAZER o título antigo volta inteiro.
      const t = texto(v, desfazendo ? 255 : 150, "título", "recusa")!; if (t.trim().length < 2) throw new RecusaAcao("Título curto demais. Nada foi mudado."); return { title: t }; }
    case "tarefa.prazo": return { dueAt: data(v, "o prazo") };
    case "tarefa.responsavel": {
      const r = (v ?? {}) as { id?: unknown; nome?: unknown };
      // Codex (PR #372): tarefa anterior à migração 0181 só tem o nome (id null). No DESFAZER (valor que veio da auditoria, nunca do
      // modelo) o responsável antigo volta como estava; em qualquer outra edição o responsável tem de ser um usuário ativo.
      if (desfazendo && (r.id === null || r.id === undefined)) {
        const nome = r.nome === null || r.nome === undefined ? "" : String(r.nome).trim().slice(0, 100);
        if (!nome) throw new RecusaAcao("Não sei quem era o responsável antes. Nada foi mudado.");
        return { assignedTo: nome, assignedUserId: null };
      }
      const id = Number(r.id);
      const u = Number.isSafeInteger(id) && id > 0 ? await getAssignableUserById(id, bancoDaAcao()) : undefined;
      if (!u) throw new RecusaAcao("Esse responsável não está mais ativo na equipe. Nada foi mudado.");
      return { assignedTo: u.name || `Usuário #${u.id}`, assignedUserId: u.id };
    }
    case "tarefa.situacao":
      if (!SIT_TAREFA.includes(String(v))) throw new RecusaAcao("Situação de tarefa inválida. Nada foi mudado.");
      return { status: v, completedAt: v === "done" ? agora : null };
    case "tarefa.prioridade":
      if (!PRIO_TAREFA.includes(String(v))) throw new RecusaAcao("Prioridade inválida. Nada foi mudado.");
      return { priority: v };
    case "cliente.nome": return { name: texto(v, 255, "nome", "recusa") };
    case "cliente.email": return { email: texto(v, 320, "e-mail", "null") };
    case "cliente.temperatura":
      if (!(LEAD_TEMPERATURAS as readonly string[]).includes(String(v))) throw new RecusaAcao("Temperatura inválida. Nada foi mudado.");
      return { temperature: v };
    case "cliente.retorno": return { followupDate: data(v, "a data de retorno") };
    case "cliente.observacoes": return { notes: texto(v, desfazendo ? Number.MAX_SAFE_INTEGER : 5000, "texto das observações", "null") };
    case "obra.titulo": return { title: texto(v, 255, "título", "recusa") };
    case "obra.previsaoTermino": return { estimatedEndDate: data(v, "a previsão de término") };
    case "obra.situacao": {
      const erro = (OBRA_STATUS_TODOS as readonly string[]).includes(String(v)) ? validarMudancaStatusObra(String(atual.situacao), String(v)) : "Situação de obra inválida.";
      if (erro) throw new RecusaAcao(`${erro} Nada foi mudado.`);
      return { status: v };
    }
    case "obra.observacoes": return { notes: texto(v, desfazendo ? Number.MAX_SAFE_INTEGER : 5000, "texto das observações", "null") };
    case "etapa.situacao":
      if (!SIT_ETAPA.includes(String(v))) throw new RecusaAcao("Situação de etapa inválida. Nada foi mudado.");
      return { status: v };
    case "etapa.inicio": return { startDate: data(v, "o início") };
    case "etapa.fim": return { endDate: data(v, "o fim") };
    case "etapa.observacoes": return { notes: texto(v, desfazendo ? Number.MAX_SAFE_INTEGER : 5000, "texto das observações", "null") };
    default:
      throw new RecusaAcao(`O campo "${m.campo}" não pode ser mudado por aqui. Nada foi mudado.`);
  }
}

async function gravarColunas(entidade: EntidadeEdicao, id: number, set: Record<string, unknown>, agora: Date) {
  const db = bancoDaAcao();
  switch (entidade) {
    case "tarefa": await db.update(tasks).set({ ...set, updatedAt: agora }).where(eq(tasks.id, id)); return;
    case "cliente": await db.update(leads).set({ ...set, updatedAt: agora }).where(and(eq(leads.id, id), isNull(leads.deletedAt))); return;
    case "obra": await db.update(constructionProjects).set(set).where(eq(constructionProjects.id, id)); return;
    case "etapa": await db.update(constructionStages).set({ ...set, updatedAt: agora }).where(eq(constructionStages.id, id)); return;
  }
}

/**
 * Codex (PR #372): a obra com imóvel gerado automaticamente ("Obra — <título>", slug obra-<id>-…) acompanha o novo título, como faz o
 * `construction.updateProject` (sincronizarImovelGeradoDaObra) — só o título, só quando o do imóvel ainda é o gerado a partir do título
 * anterior (nome mudado à mão no catálogo fica como está), dentro da mesma transação. O desfazer passa por aqui também.
 */
async function renomearImovelGerado(obraId: number, tituloAnterior: string, tituloNovo: string) {
  const db = bancoDaAcao();
  const [o] = await db.select({ imovelId: constructionProjects.imovelId }).from(constructionProjects).where(eq(constructionProjects.id, obraId)).limit(1);
  if (!o?.imovelId) return;
  await db.update(imoveis).set({ titulo: `Obra — ${tituloNovo}`.slice(0, 255), updatedAt: new Date() })
    .where(and(eq(imoveis.id, o.imovelId), like(imoveis.slug, `obra-${obraId}-%`), eq(imoveis.titulo, `Obra — ${tituloAnterior}`.slice(0, 255))));
}

/**
 * Aplica as mudanças de UM item aprovado (dentro da transação de escrita aberta por quem chama): confere a lista permitida, confere que
 * o valor de hoje é o que o dono viu, grava e registra cada campo em dolores_edicoes (lote = o item da fila). Tudo ou nada.
 */
export async function aplicarMudancas(mudancas: readonly Mudanca[], c: { lote: string; aprovacaoId: number | null; mensagemId: number | null; funcao: string; agora: Date; desfazendo?: boolean }): Promise<void> {
  if (!mudancas.length) throw new RecusaAcao("Não há o que mudar. Nada foi mudado.");
  const porRegistro = new Map<string, Mudanca[]>();
  for (const m of mudancas) {
    if (!(c.desfazendo === true && campoInterno(m)) && !campoPermitido(m.entidade, m.campo)) throw new RecusaAcao(`O campo "${m.campo}" não pode ser mudado por aqui. Nada foi mudado.`);
    const k = `${m.entidade}:${m.registroId}`;
    porRegistro.set(k, [...(porRegistro.get(k) ?? []), m]);
  }
  for (const lista of Array.from(porRegistro.values())) {
    const { entidade, registroId } = lista[0];
    const atual = await valoresAtuais(entidade, registroId, bancoDaAcao(), true);
    if (!atual) throw new RecusaAcao("Um dos registros não existe mais. Nada foi mudado.");
    let set: Record<string, unknown> = {};
    // o campo interno da conclusão vai por último: ele corrige a data que a situação acabou de pôr
    const ordem = [...lista.filter(m => !campoInterno(m)), ...lista.filter(campoInterno)];
    for (const m of ordem) {
      if (!igual(atual[m.campo], m.anterior)) throw new RecusaAcao("Alguém mudou esse registro depois da pergunta; nada foi mudado. Me peça de novo.");
      set = { ...set, ...(await colunasDoCampo(m, atual, c.agora, c.desfazendo === true)) };
    }
    // a situação mudou a data de conclusão: ela entra na auditoria (só para o desfazer devolver a data original)
    const auditar = [...ordem];
    if (entidade === "tarefa" && "completedAt" in set && !ordem.some(campoInterno)) {
      const novaConclusao = iso(set.completedAt as Date | null);
      if (!igual(atual[CAMPO_INTERNO_CONCLUSAO], novaConclusao)) {
        auditar.push({ entidade, registroId, campo: CAMPO_INTERNO_CONCLUSAO, anterior: atual[CAMPO_INTERNO_CONCLUSAO] ?? null, novo: novaConclusao });
      }
    }
    await gravarColunas(entidade, registroId, set, c.agora);
    if (entidade === "obra" && typeof set.title === "string" && atual.titulo !== set.title) await renomearImovelGerado(registroId, String(atual.titulo), set.title);
    await bancoDaAcao().insert(doloresEdicoes).values(auditar.map(m => ({
      lote: c.lote.slice(0, 40), aprovacaoId: c.aprovacaoId, mensagemId: c.mensagemId, funcao: c.funcao.slice(0, 40), entidade, registroId,
      campo: m.campo, valorAnterior: m.anterior ?? null, valorNovo: m.novo ?? null, criadoEm: c.agora,
    })));
  }
}

export type LinhaDaEdicao = { id: number; lote: string; funcao: string; entidade: EntidadeEdicao; registroId: number; campo: string; valorAnterior: unknown; valorNovo: unknown; criadoEm: Date };

/** As linhas da ÚLTIMA alteração ainda não desfeita (o lote mais recente dos últimos 7 dias), ou [] se não há. */
export async function ultimaAlteracao(agora: Date): Promise<LinhaDaEdicao[]> {
  const db = bancoDaLeitura();
  const [ultima] = await db.select({ lote: doloresEdicoes.lote }).from(doloresEdicoes)
    .where(and(isNull(doloresEdicoes.desfeitaEm), gt(doloresEdicoes.criadoEm, new Date(agora.getTime() - JANELA_DO_DESFAZER_MS))))
    .orderBy(desc(doloresEdicoes.id)).limit(1);
  if (!ultima) return [];
  return (await db.select().from(doloresEdicoes).where(and(eq(doloresEdicoes.lote, ultima.lote), isNull(doloresEdicoes.desfeitaEm))).orderBy(doloresEdicoes.id)) as LinhaDaEdicao[];
}

/**
 * Desfaz um lote: cada campo volta ao valor anterior — só se ainda estiver com o valor que a Dolores gravou (senão alguém mexeu depois
 * e nada é mudado). O desfazer também é auditado (lote novo, função desfazer_alteracao) e as linhas originais ficam marcadas.
 */
export async function desfazerLote(linhaIds: readonly number[], c: { lote: string; aprovacaoId: number | null; mensagemId: number | null; agora: Date }): Promise<number> {
  const linhas = (await bancoDaAcao().select().from(doloresEdicoes).where(and(inArray(doloresEdicoes.id, [...linhaIds]), isNull(doloresEdicoes.desfeitaEm)))) as LinhaDaEdicao[];
  if (linhas.length !== linhaIds.length) throw new RecusaAcao("Essa alteração já foi desfeita (ou não existe mais). Nada foi mudado.");
  await aplicarMudancas(linhas.map(l => ({ entidade: l.entidade, registroId: l.registroId, campo: l.campo, anterior: l.valorNovo, novo: l.valorAnterior })),
    { ...c, funcao: "desfazer_alteracao", desfazendo: true });
  await bancoDaAcao().update(doloresEdicoes).set({ desfeitaEm: c.agora, desfeitaPorAprovacaoId: c.aprovacaoId }).where(inArray(doloresEdicoes.id, linhas.map(l => l.id)));
  return linhas.length;
}
