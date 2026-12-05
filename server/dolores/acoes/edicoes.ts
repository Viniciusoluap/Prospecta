// EPIC-025 E14 (decisão do dono de 04/12/2026, "C. Editar o que já existe, com autorização") — as ações de EDIÇÃO da Dolores:
// editar_tarefa (também em lote: "bota prazo pra segunda nas 4"), editar_cliente, editar_obra (obra ou etapa) e desfazer_alteracao.
// Todas de FILA, nível "registro": nada grava sem o "pode" do dono (texto escrito por ele, nunca áudio). O preparo confere tudo e monta
// UMA linha curta com o que muda (e como está hoje); aprovado, a gravação roda em server/dolores/edicoes.ts — com a lista permitida de
// campos, a conferência do valor de hoje e a auditoria (valor anterior e novo) para desfazer. Nada aqui apaga nem grava direto.
import { z } from "zod";
import { constructionProjects, constructionStages, leads, tasks } from "../../../drizzle/schema.js";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { lerPrazo, prefixoDaFila, textoDeDado, umaLinha } from "../../../shared/dolores/fila.js";
import { diaDoPrazo, diaFortaleza } from "../../../shared/dolores/formato.js";
import {
  PRIORIDADE_TAREFA, ROTULO_CAMPO, ROTULO_PRIORIDADE, ROTULO_SITUACAO_ETAPA, ROTULO_SITUACAO_TAREFA, ROTULO_TEMPERATURA, SITUACAO_ETAPA, SITUACAO_TAREFA,
  dataCurta, datasDitasPeloDono, lerDataFalada, nomeNasPalavrasDoDono, textoNasPalavrasDoDono, type EntidadeEdicao,
} from "../../../shared/dolores/edicao.js";
import { veioDasPalavrasDoDono } from "../../../shared/dolores/memoria-longa.js";
import { normalizarNome } from "../../../shared/dolores/grupos-tipo.js";
import { OBRA_STATUS_LABELS, OBRA_STATUS_TODOS, obraStatusLabel } from "../../../shared/obra-status.js";
import { emTransacaoDeEscrita } from "../escrita.js";
import { bancoDaLeitura, emTransacaoSomenteLeitura } from "../somente-leitura.js";
import { aplicarMudancas, CAMPO_INTERNO_CONCLUSAO, desfazerLote, ultimaAlteracao, valoresAtuais, type Mudanca } from "../edicoes.js";
import { RecusaAcao, conferirMostrado, registrarAutoria, resumoDaFila, textoDoDono, type ContextoAcao, type Preparo, type ResultadoAcao } from "./comum.js";
import { alvoDoPedido, resolverResponsavel } from "./tarefas.js";

export const FRASE_EDICAO_SO_DO_DONO = "Mudança em registro só por pedido seu, digitado nesta conversa (sem texto colado, anexo ou encaminhada). Nada foi mudado.";
const FRASE_NAO_E_DO_DONO = "Esse texto não saiu das suas palavras; me diga exatamente como deve ficar. Nada foi mudado.";
const FRASE_SO_PELO_WHATSAPP = "Edição feita pela Dolores só se confirma pelo WhatsApp do dono. Nada foi mudado.";
const ID = z.number().int().positive().max(2_147_483_647);

const textosDoDono = (ctx: ContextoAcao): string[] => {
  const t = ctx.pedidoDeEdicao?.textos?.filter(x => typeof x === "string" && x.trim()) ?? [];
  if (!t.length) throw new RecusaAcao(FRASE_EDICAO_SO_DO_DONO);
  return t;
};
const soPeloWhatsapp = (ctx: ContextoAcao) => { if (ctx.via !== "whatsapp") throw new RecusaAcao(FRASE_SO_PELO_WHATSAPP); };
const lerJunto = <T>(fn: () => Promise<T>) => emTransacaoSomenteLeitura(fn).catch(e => { if (e instanceof RecusaAcao) throw e; throw new RecusaAcao("Não consegui ler o sistema agora. Nada foi mudado."); });
const aspas = (s: string) => `"${s}"`;
const lista = (nomes: readonly string[]) => (nomes.length <= 1 ? nomes.join("") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`);

/** Valor em gente, para a pergunta e o "Feito" (texto do SISTEMA; texto de cadastro passa por textoDeDado). */
export function valorEmGente(entidade: EntidadeEdicao, campo: string, v: unknown, inteiro = false): string {
  // Codex (PR #372): previsão da obra e início/fim da etapa são "só dia" (gravados à meia-noite UTC nos cadastros antigos): lidos em UTC,
  // como em leitura/obras.ts; prazo da tarefa e retorno do cliente são instantes, lidos no fuso de Imperatriz.
  if (["previsaoTermino", "inicio", "fim"].includes(campo)) return v ? dataCurta(diaDoPrazo(String(v)) ?? "") : "sem data";
  if (["prazo", "retorno"].includes(campo)) return v ? dataCurta(diaFortaleza(String(v))) : campo === "prazo" ? "sem prazo" : "sem data";
  if (campo === "responsavel") return textoDeDado(String((v as { nome?: unknown } | null)?.nome ?? "ninguém"), 80);
  if (campo === "situacao") {
    if (entidade === "tarefa") return ROTULO_SITUACAO_TAREFA[String(v)] ?? String(v);
    if (entidade === "etapa") return ROTULO_SITUACAO_ETAPA[String(v)] ?? String(v);
    return obraStatusLabel(String(v)).toLowerCase();
  }
  if (campo === "prioridade") return ROTULO_PRIORIDADE[String(v)] ?? String(v);
  if (campo === "temperatura") return ROTULO_TEMPERATURA[String(v)] ?? String(v);
  // Codex (PR #372): o valor NOVO vai inteiro na pergunta (o texto gravado tem de estar no que o dono leu); o de hoje pode ir cortado
  return v === null || v === undefined || v === "" ? "(vazio)" : aspas(textoDeDado(String(v), inteiro ? 5000 : 200));
}

/** Prazo novo: a data tem de estar nas palavras do dono ("segunda" = a próxima segunda em Imperatriz); vale às 18:00. */
function dataDoDono(bruto: string, textos: readonly string[], agora: Date, nome: string, prazo = true): Date {
  const dia = lerDataFalada(bruto, agora);
  if (!dia) throw new RecusaAcao(`Não entendi a data "${textoDeDado(bruto, 40)}". Diga como "segunda", "amanhã" ou 07/12. Nada foi mudado.`);
  if (!datasDitasPeloDono(textos, agora).has(dia)) throw new RecusaAcao(`Essa data (${dataCurta(dia)}) não está nas suas palavras; me diga ${nome}. Nada foi mudado.`);
  if (!prazo) return new Date(`${dia}T12:00:00-03:00`);
  const p = lerPrazo(dia, agora);
  if (!p.ok) throw new RecusaAcao(`Prazo inválido: ${p.motivo}. Nada foi mudado.`);
  return p.data;
}

/** Texto livre novo (título, nome, observações): inteiro, das palavras dele, sem link/segredo/invisível. */
export function textoNovo(bruto: string, textos: readonly string[], max: number): string {
  const t = umaLinha(textoDoDono(bruto), max + 1);
  if (t.length > max) throw new RecusaAcao(`O texto passa de ${max} caracteres. Encurte. Nada foi mudado.`);
  // Codex (PR #372): valor curto ("Ana", "ART") que está INTEIRO, palavra por palavra, no que o dono digitou vale; o resto segue a regra da memória
  if (!textoNasPalavrasDoDono(t, textos) && !veioDasPalavrasDoDono(t, textos.join("\n"))) throw new RecusaAcao(FRASE_NAO_E_DO_DONO);
  return t;
}

type Linha = { campo: string; novo: unknown };
/**
 * Monta o item da fila de UMA edição: as mudanças campo a campo (com o valor de hoje como "anterior"), a linha curta da pergunta e a
 * do "Feito". Campo que já está como ele pediu sai da conta; nada a mudar → recusa.
 */
async function itemDaEdicao(p: {
  funcao: string; entidade: EntidadeEdicao; alvos: Array<{ id: number; rotulo: string }>; linhas: Linha[]; ctx: ContextoAcao;
  alvoTexto: string; feitoAlvo: string; trechos?: string[];
}): Promise<Preparo> {
  const mudancas: Mudanca[] = [];
  const antesPorCampo = new Map<string, unknown[]>();
  for (const a of p.alvos) {
    const atual = await lerJunto(() => valoresAtuais(p.entidade, a.id));
    if (!atual) throw new RecusaAcao("Não achei um dos registros (ou ele foi excluído). Nada foi mudado.");
    for (const l of p.linhas) {
      const anterior = atual[l.campo] ?? null;
      const mesmo = l.campo === "responsavel"
        ? (anterior as { id?: unknown } | null)?.id === (l.novo as { id?: unknown }).id
        : JSON.stringify(anterior) === JSON.stringify(l.novo ?? null);
      if (mesmo) continue;
      mudancas.push({ entidade: p.entidade, registroId: a.id, campo: l.campo, anterior, novo: l.novo ?? null });
      antesPorCampo.set(l.campo, [...(antesPorCampo.get(l.campo) ?? []), anterior]);
    }
  }
  if (!mudancas.length) throw new RecusaAcao("Já está assim; não há o que mudar. Nada foi mudado.");
  const campos = p.linhas.filter(l => antesPorCampo.has(l.campo));
  const partes = campos.map(l => `${ROTULO_CAMPO[l.campo] ?? l.campo} para ${valorEmGente(p.entidade, l.campo, l.novo, true)}`);
  const hoje = campos.map(l => {
    const vs = antesPorCampo.get(l.campo)!.map(v => valorEmGente(p.entidade, l.campo, v));
    return new Set(vs).size === 1 ? vs[0] : "varia";
  });
  const resumo = resumoDaFila(`${prefixoDaFila(p.ctx.motivoContaminacao)}Mudo ${partes.join(" e ")} ${p.alvoTexto} (hoje: ${hoje.join("; ")})`, p.trechos ?? []);
  const feito = textoDeDado(`${p.feitoAlvo} com ${campos.map(l => `${ROTULO_CAMPO[l.campo] ?? l.campo} ${valorEmGente(p.entidade, l.campo, l.novo)}`).join(" e ")}`, 300);
  const argumentos = { funcao: p.funcao, mudancas, feito, trechos: p.trechos ?? [] };
  return { itens: [{ alvo: alvoDoPedido(`edicao:${p.entidade}`, [mudancas.map(m => [m.registroId, m.campo, m.novo])]), resumo, argumentos }], recusados: [] };
}

// ── editar_tarefa ──

export const entradaEditarTarefa = z.object({
  tarefaIds: z.array(ID).min(1).max(10).describe("As tarefas a mudar (ids das consultas ou das que você acabou de criar). Várias de uma vez = um pedido só."),
  prazo: z.string().trim().min(2).max(40).optional().describe("Novo prazo como o dono disse: \"segunda\", \"amanhã\", \"07/12\" ou AAAA-MM-DD."),
  semPrazo: z.literal(true).optional().describe("Tirar o prazo."),
  responsavel: z.string().trim().min(2).max(100).optional().describe("Novo responsável (nome como o dono disse)."),
  situacao: z.enum(["pendente", "em_andamento", "concluida", "cancelada"]).optional(),
  prioridade: z.enum(["baixa", "media", "alta", "critica"]).optional(),
  titulo: z.string().trim().min(3).max(150).optional().describe("Novo título, com as palavras do dono (uma tarefa por vez)."),
}).strict();

export async function prepararEditarTarefa(args: z.infer<typeof entradaEditarTarefa>, ctx: ContextoAcao): Promise<Preparo> {
  const textos = textosDoDono(ctx);
  const ids = Array.from(new Set(args.tarefaIds));
  if (args.titulo && ids.length > 1) throw new RecusaAcao("Título se muda uma tarefa por vez. Nada foi mudado.");
  if (args.prazo && args.semPrazo) throw new RecusaAcao("Diga um prazo novo OU tirar o prazo, não os dois. Nada foi mudado.");
  const linhas: Linha[] = [];
  const trechos: string[] = [];
  if (args.titulo !== undefined) { const t = textoNovo(args.titulo, textos, 150); linhas.push({ campo: "titulo", novo: t }); trechos.push(aspas(t)); }
  if (args.prazo !== undefined) linhas.push({ campo: "prazo", novo: dataDoDono(args.prazo, textos, ctx.agora, "o prazo").toISOString() });
  if (args.semPrazo) linhas.push({ campo: "prazo", novo: null });
  if (args.responsavel !== undefined) {
    const u = await lerJunto(() => resolverResponsavel(args.responsavel!, bancoDaLeitura()));
    if (!nomeNasPalavrasDoDono(u.name, textos) && !textoNasPalavrasDoDono(args.responsavel, textos)) throw new RecusaAcao("Esse responsável não está nas suas palavras; me diga quem. Nada foi mudado.");
    linhas.push({ campo: "responsavel", novo: { id: u.id, nome: u.name || `Usuário #${u.id}` } });
  }
  if (args.situacao) linhas.push({ campo: "situacao", novo: SITUACAO_TAREFA[args.situacao] });
  if (args.prioridade) linhas.push({ campo: "prioridade", novo: PRIORIDADE_TAREFA[args.prioridade] });
  if (!linhas.length) throw new RecusaAcao("Diga o que muda na tarefa (prazo, responsável, situação, prioridade ou título). Nada foi mudado.");
  const ts = await lerJunto(async () => {
    const db = bancoDaLeitura();
    const rows = await db.select({ id: tasks.id, titulo: tasks.title, tipo: tasks.relatedType, rel: tasks.relatedId }).from(tasks).where(inArray(tasks.id, ids));
    const leadIds = rows.filter(r => r.tipo === "lead" && r.rel).map(r => r.rel!);
    const nomes = leadIds.length ? await db.select({ id: leads.id, nome: leads.name }).from(leads).where(inArray(leads.id, leadIds)) : [];
    return rows.map(r => ({ ...r, cliente: r.tipo === "lead" ? nomes.find(n => n.id === r.rel)?.nome ?? null : null }));
  });
  if (ts.length !== ids.length) throw new RecusaAcao("Não achei uma das tarefas. Nada foi mudado.");
  const ordem = ids.map(id => ts.find(t => t.id === id)!);
  const tit = (s: string) => aspas(textoDeDado(s, 90));
  const nomeCli = (s: string | null) => (s ? textoDeDado(s, 60) : "sem cliente");
  const mesmoTitulo = new Set(ordem.map(t => t.titulo.toLowerCase())).size === 1;
  const alvoTexto = ordem.length === 1
    ? `da tarefa ${tit(ordem[0].titulo)}${ordem[0].cliente ? ` (${nomeCli(ordem[0].cliente)})` : ""}`
    : mesmoTitulo ? `das ${ordem.length} tarefas ${tit(ordem[0].titulo)} (${lista(ordem.map(t => nomeCli(t.cliente)))})`
      : `de ${ordem.length} tarefas (${ordem.map(t => `${tit(t.titulo)}${t.cliente ? ` — ${nomeCli(t.cliente)}` : ""}`).join("; ")})`;
  const feitoAlvo = ordem.length === 1 ? `tarefa ${tit(ordem[0].titulo)}` : `${ordem.length} tarefas`;
  return itemDaEdicao({ funcao: "editar_tarefa", entidade: "tarefa", alvos: ordem.map(t => ({ id: t.id, rotulo: t.titulo })), linhas, ctx, alvoTexto, feitoAlvo, trechos });
}

// ── editar_cliente ──

const TEMPERATURA = { frio: "cold", morno: "warm", quente: "hot", fechado: "closed" } as const;
export const entradaEditarCliente = z.object({
  clienteId: ID.describe("O cliente do CRM (id da consulta)."),
  nome: z.string().trim().min(3).max(255).optional(),
  email: z.string().trim().max(320).optional().describe("Novo e-mail (vazio = apagar)."),
  temperatura: z.enum(["frio", "morno", "quente", "fechado"]).optional(),
  retorno: z.string().trim().min(2).max(40).optional().describe("Data de retorno como o dono disse (\"segunda\", \"07/12\")."),
  observacoes: z.string().trim().max(2000).optional().describe("Novo texto das observações do cadastro, com as palavras do dono."),
}).strict();

export async function prepararEditarCliente(args: z.infer<typeof entradaEditarCliente>, ctx: ContextoAcao): Promise<Preparo> {
  const textos = textosDoDono(ctx);
  const linhas: Linha[] = [];
  const trechos: string[] = [];
  if (args.nome !== undefined) { const t = textoNovo(args.nome, textos, 255); linhas.push({ campo: "nome", novo: t }); trechos.push(aspas(t)); }
  if (args.email !== undefined) {
    const e = args.email.trim();
    if (e && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || !textos.some(t => t.toLowerCase().includes(e.toLowerCase())))) throw new RecusaAcao("Esse e-mail não é válido ou não está nas suas palavras; me diga o e-mail exato. Nada foi mudado.");
    linhas.push({ campo: "email", novo: e || null });
    if (e) trechos.push(aspas(e));
  }
  if (args.temperatura) linhas.push({ campo: "temperatura", novo: TEMPERATURA[args.temperatura] });
  if (args.retorno !== undefined) linhas.push({ campo: "retorno", novo: dataDoDono(args.retorno, textos, ctx.agora, "a data de retorno", false).toISOString() });
  if (args.observacoes !== undefined) {
    const o = args.observacoes.trim() ? textoNovo(args.observacoes, textos, 2000) : null;
    linhas.push({ campo: "observacoes", novo: o });
    if (o) trechos.push(aspas(o));
  }
  if (!linhas.length) throw new RecusaAcao("Diga o que muda no cadastro (nome, e-mail, temperatura, data de retorno ou observações). Nada foi mudado.");
  const [lead] = await lerJunto(() => bancoDaLeitura().select({ id: leads.id, nome: leads.name }).from(leads).where(and(eq(leads.id, args.clienteId), isNull(leads.deletedAt))).limit(1));
  if (!lead) throw new RecusaAcao("Não achei esse cliente no CRM (ou ele foi excluído). Nada foi mudado.");
  const nome = textoDeDado(lead.nome, 80);
  return itemDaEdicao({ funcao: "editar_cliente", entidade: "cliente", alvos: [{ id: lead.id, rotulo: lead.nome }], linhas, ctx,
    alvoTexto: `no cadastro de ${nome}`, feitoAlvo: `cadastro de ${nome}`, trechos });
}

// ── editar_obra (obra ou etapa) ──

export const entradaEditarObra = z.object({
  obraId: ID.describe("A obra (id da consulta)."),
  etapaId: ID.optional().describe("Só para mudar uma ETAPA da obra (id da etapa)."),
  titulo: z.string().trim().min(3).max(255).optional().describe("Novo nome da obra (não vale para etapa)."),
  previsaoTermino: z.string().trim().min(2).max(40).optional().describe("Nova previsão de término da obra, como o dono disse."),
  situacao: z.string().trim().min(2).max(40).optional().describe("Nova situação da obra (ex.: Alvará, Em Andamento, Pausada) ou da etapa (pendente, em_andamento, concluida)."),
  inicio: z.string().trim().min(2).max(40).optional().describe("Início da etapa, como o dono disse."),
  fim: z.string().trim().min(2).max(40).optional().describe("Fim da etapa, como o dono disse."),
  observacoes: z.string().trim().max(2000).optional().describe("Novo texto das observações, com as palavras do dono."),
}).strict();

function situacaoDaObra(s: string): string {
  const n = normalizarNome(s);
  const achada = (OBRA_STATUS_TODOS as readonly string[]).find(k => normalizarNome(k) === n || normalizarNome(OBRA_STATUS_LABELS[k as keyof typeof OBRA_STATUS_LABELS]) === n);
  if (!achada) throw new RecusaAcao(`Situação de obra "${textoDeDado(s, 40)}" não existe. Opções: ${OBRA_STATUS_TODOS.map(obraStatusLabel).join(", ")}. Nada foi mudado.`);
  return achada;
}

export async function prepararEditarObra(args: z.infer<typeof entradaEditarObra>, ctx: ContextoAcao): Promise<Preparo> {
  const textos = textosDoDono(ctx);
  const [obra] = await lerJunto(() => bancoDaLeitura().select({ id: constructionProjects.id, titulo: constructionProjects.title }).from(constructionProjects).where(eq(constructionProjects.id, args.obraId)).limit(1));
  if (!obra) throw new RecusaAcao("Não achei essa obra. Nada foi mudado.");
  const nomeObra = textoDeDado(obra.titulo, 80);
  const linhas: Linha[] = [];
  const trechos: string[] = [];
  const obs = () => { if (args.observacoes === undefined) return; const o = args.observacoes.trim() ? textoNovo(args.observacoes, textos, 2000) : null; linhas.push({ campo: "observacoes", novo: o }); if (o) trechos.push(aspas(o)); };
  if (args.etapaId !== undefined) {
    if (args.titulo !== undefined || args.previsaoTermino !== undefined) throw new RecusaAcao("Na etapa dá para mudar situação, início, fim e observações. Nada foi mudado.");
    const [etapa] = await lerJunto(() => bancoDaLeitura().select({ id: constructionStages.id, obra: constructionStages.projectId, nome: constructionStages.name }).from(constructionStages).where(eq(constructionStages.id, args.etapaId!)).limit(1));
    if (!etapa || etapa.obra !== obra.id) throw new RecusaAcao("Essa etapa não é dessa obra. Nada foi mudado.");
    if (args.situacao !== undefined) {
      const k = normalizarNome(args.situacao).replace(/ /g, "_") as keyof typeof SITUACAO_ETAPA;
      if (!(k in SITUACAO_ETAPA)) throw new RecusaAcao("Situação de etapa: pendente, em andamento ou concluída. Nada foi mudado.");
      linhas.push({ campo: "situacao", novo: SITUACAO_ETAPA[k] });
    }
    if (args.inicio !== undefined) linhas.push({ campo: "inicio", novo: dataDoDono(args.inicio, textos, ctx.agora, "o início", false).toISOString() });
    if (args.fim !== undefined) linhas.push({ campo: "fim", novo: dataDoDono(args.fim, textos, ctx.agora, "o fim", false).toISOString() });
    obs();
    if (!linhas.length) throw new RecusaAcao("Diga o que muda na etapa. Nada foi mudado.");
    const nomeEtapa = textoDeDado(etapa.nome, 60);
    return itemDaEdicao({ funcao: "editar_obra", entidade: "etapa", alvos: [{ id: etapa.id, rotulo: etapa.nome }], linhas, ctx,
      alvoTexto: `da etapa ${aspas(nomeEtapa)} da obra ${nomeObra}`, feitoAlvo: `etapa ${aspas(nomeEtapa)} da obra ${nomeObra}`, trechos });
  }
  if (args.inicio !== undefined || args.fim !== undefined) throw new RecusaAcao("Início e fim são da etapa: diga qual etapa. Nada foi mudado.");
  if (args.titulo !== undefined) { const t = textoNovo(args.titulo, textos, 255); linhas.push({ campo: "titulo", novo: t }); trechos.push(aspas(t)); }
  if (args.previsaoTermino !== undefined) linhas.push({ campo: "previsaoTermino", novo: dataDoDono(args.previsaoTermino, textos, ctx.agora, "a previsão", false).toISOString() });
  if (args.situacao !== undefined) linhas.push({ campo: "situacao", novo: situacaoDaObra(args.situacao) });
  obs();
  if (!linhas.length) throw new RecusaAcao("Diga o que muda na obra (nome, previsão de término, situação ou observações). Nada foi mudado.");
  return itemDaEdicao({ funcao: "editar_obra", entidade: "obra", alvos: [{ id: obra.id, rotulo: obra.titulo }], linhas, ctx,
    alvoTexto: `da obra ${nomeObra}`, feitoAlvo: `obra ${nomeObra}`, trechos });
}

// ── execução de uma edição aprovada (as três acima) ──

const MUDANCA = z.object({
  entidade: z.enum(["tarefa", "cliente", "obra", "etapa"]), registroId: ID, campo: z.string().min(2).max(40), anterior: z.unknown(), novo: z.unknown(),
}).strict();
export const entradaEdicaoAprovada = z.object({
  funcao: z.enum(["editar_tarefa", "editar_cliente", "editar_obra"]),
  mudancas: z.array(MUDANCA).min(1).max(60),
  feito: z.string().min(3).max(300),
  trechos: z.array(z.string().max(2100)).max(10),
}).strict();

const TABELA: Readonly<Record<EntidadeEdicao, string>> = { tarefa: "tasks", cliente: "leads", obra: "construction_projects", etapa: "construction_stages" };

export async function executarEdicaoAprovada(args: z.infer<typeof entradaEdicaoAprovada>, ctx: ContextoAcao): Promise<ResultadoAcao> {
  soPeloWhatsapp(ctx);
  conferirMostrado(ctx, args.trechos);
  const mudancas = args.mudancas as Mudanca[];
  await emTransacaoDeEscrita(async () => {
    await aplicarMudancas(mudancas, { lote: `fila:${ctx.aprovacaoId ?? ctx.pedidoId ?? "?"}`, aprovacaoId: ctx.aprovacaoId, mensagemId: ctx.mensagemId, funcao: args.funcao, agora: ctx.agora });
    for (const k of Array.from(new Set(mudancas.map(m => `${m.entidade}:${m.registroId}`)))) {
      const [entidade, id] = k.split(":") as [EntidadeEdicao, string];
      await registrarAutoria(ctx, { tabela: TABELA[entidade], registroId: Number(id), funcao: args.funcao, descricao: `edição: ${mudancas.filter(m => `${m.entidade}:${m.registroId}` === k).map(m => m.campo).join(", ")}` });
    }
  });
  return { dados: { alterados: new Set(mudancas.map(m => `${m.entidade}:${m.registroId}`)).size }, resumo: { editados: mudancas.length }, feitos: [args.feito] };
}

// ── desfazer_alteracao ──

export const entradaDesfazer = z.object({}).strict();
export const entradaDesfazerAprovado = z.object({ linhaIds: z.array(ID).min(1).max(60), feito: z.string().min(3).max(300) }).strict();

const ENTIDADE_EM_GENTE: Readonly<Record<EntidadeEdicao, [string, string]>> = {
  tarefa: ["tarefa", "tarefas"], cliente: ["cadastro", "cadastros"], obra: ["obra", "obras"], etapa: ["etapa", "etapas"],
};

export async function prepararDesfazer(_args: z.infer<typeof entradaDesfazer>, ctx: ContextoAcao): Promise<Preparo> {
  textosDoDono(ctx);
  const linhas = await lerJunto(() => ultimaAlteracao(ctx.agora));
  if (!linhas.length) throw new RecusaAcao("Não achei alteração minha recente para desfazer. Nada foi mudado.");
  const porCampo = new Map<string, typeof linhas>();
  // a data de conclusão é interna (acompanha a situação): volta junto, sem aparecer na pergunta
  for (const l of linhas.filter(x => !(x.entidade === "tarefa" && x.campo === CAMPO_INTERNO_CONCLUSAO))) porCampo.set(`${l.entidade}:${l.campo}`, [...(porCampo.get(`${l.entidade}:${l.campo}`) ?? []), l]);
  const partes = Array.from(porCampo.values()).map(ls => {
    const { entidade, campo } = ls[0];
    const n = new Set(ls.map(l => l.registroId)).size;
    const voltas = Array.from(new Set(ls.map(l => valorEmGente(entidade, campo, l.valorAnterior))));
    const quem = `${n} ${ENTIDADE_EM_GENTE[entidade][n === 1 ? 0 : 1]}`;
    return `${ROTULO_CAMPO[campo] ?? campo} de ${quem} volta para ${voltas.length === 1 ? voltas[0] : "o que era"}`;
  });
  const resumo = resumoDaFila(`${prefixoDaFila(ctx.motivoContaminacao)}Desfaço a última alteração: ${partes.join("; ")}`);
  const feito = textoDeDado(`desfiz a última alteração (${partes.join("; ")})`, 300);
  return { itens: [{ alvo: `desfazer:${linhas[0].lote}`.slice(0, 80), resumo, argumentos: { linhaIds: linhas.map(l => l.id), feito } }], recusados: [] };
}

export async function executarDesfazerAprovado(args: z.infer<typeof entradaDesfazerAprovado>, ctx: ContextoAcao): Promise<ResultadoAcao> {
  soPeloWhatsapp(ctx);
  const n = await emTransacaoDeEscrita(() => desfazerLote(args.linhaIds, { lote: `fila:${ctx.aprovacaoId ?? ctx.pedidoId ?? "?"}`, aprovacaoId: ctx.aprovacaoId, mensagemId: ctx.mensagemId, agora: ctx.agora }));
  return { dados: { desfeitos: n }, resumo: { desfeitos: n }, feitos: [args.feito] };
}
