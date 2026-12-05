import { and, desc, eq, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { financiamentos, imoveis, leadDocuments, leadServices, leads, users, whatsappConnections, whatsappConversationLinks, whatsappEvolutionSettings, whatsappMessages, whatsappMidias, whatsappTemplates } from "../drizzle/schema.js";
import { documentosPendentes, listaPorExtenso, mesclarValores, preencherTemplate, primeiroNome, textoDocumentos } from "../shared/whatsapp/variaveis.js";
import { rotulo } from "../shared/rotulos.js";
import { mascararNumero } from "../shared/dolores/whatsapp.js";
import {
  LOTE_ENVIO_WHATSAPP, PAGINA_CONVERSA, PERIODOS_DASHBOARD, PERIODO_PADRAO, STATUS_ENVIO_SUCESSO, candidatosVinculo, etapaParaFiltro, chaveDaConversa, chaveTelefone, ehConversaSemNumero, idSemNumero, inicioPeriodo, resolverLeadConversa, taxaLeitura,
} from "../shared/whatsapp/conversas.js";
import { LEAD_SERVICE_TYPES } from "../shared/lead-services.js";
import { VARIAVEIS_TEMPLATE_PERMITIDAS, WHATSAPP_TEMPLATES } from "../shared/whatsapp/templates.js";
import { converterTemplateParaModelo, podeAdministrarIntegracaoOficial } from "../shared/whatsapp/ycloud.js";
import { enviarWhatsappBusiness, normalizarStatusWebhook } from "./_core/whatsapp-business.js";
import { decryptSecret, encryptSecret, segredoEmTextoPuro } from "./_core/secret-vault.js";
import {
  enviarTextoEvolutionConfirmado, estadoInstancia, gerarQrCode, mesmoTelefone, normalizarUrlEvolution, numeroConectado, registrarWebhookEvolution, removerInstancia,
  type EvolutionConfig,
} from "./_core/evolution.js";
import { podeUsarModulo, requireModule } from "./_core/rbac.js";
import { adminProcedure, protectedProcedure, router } from "./_core/trpc.js";
import { getDb } from "./db.js";
import { lixeiraDoArquivo } from "./drive-organizacao.js";
import { URL_WEBHOOK_EVOLUTION, segredoWebhookEvolution } from "./whatsapp-evolution-webhook.js";
import { baixarEGuardarMidia } from "./whatsapp-midia.js";
import {
  MENSAGEM_NUMERO_RESERVADO, conexaoDaEmpresa, ehNumeroReservado, numerosReservadosDoPapel, usaConexaoDaEmpresa, type NumerosReservados,
} from "./whatsapp-conexao-empresa.js";
import { canalDeDisparo, reservarEnvioManualDaEmpresa } from "./whatsapp-canais.js";

async function registrarEnvioManual(valores: typeof whatsappMessages.$inferInsert) {
  const db = getDb();
  if (valores.externalId) {
    const [eco] = await db.select({ id: whatsappMessages.id }).from(whatsappMessages)
      .where(and(eq(whatsappMessages.connectionId, valores.connectionId), eq(whatsappMessages.externalId, valores.externalId))).limit(1);
    if (eco) return;
  }
  await db.insert(whatsappMessages).values(valores);
}

/** Dono da conexão: o colaborador usa (e configura) a conexão da empresa, que é a do admin. */
async function donoDaConexao(userId: number, role: string): Promise<number | null> {
  if (role !== "colaborador") return userId;
  const [admin] = await getDb().select({ id: users.id }).from(users).where(eq(users.role, "admin")).orderBy(users.id).limit(1);
  return admin?.id ?? null;
}

/**
 * EPIC-025 E9 (regra do dono de 20/11/2026, "uma conexão só"): admin e colaborador operam a Central pela conexão da EMPRESA, feita
 * só em Configurações › Integrações (server/whatsapp-conexao-empresa.ts — resolvida por código ao ler, sem gravar a linha do admin).
 * O corretor continua com a própria conexão, como antes.
 */
export async function conexaoParaPapel(userId: number, role: string) {
  if (usaConexaoDaEmpresa(role)) return conexaoDaEmpresa();
  const dono = await donoDaConexao(userId, role);
  if (!dono) return null;
  const [conn] = await getDb().select().from(whatsappConnections).where(eq(whatsappConnections.userId, dono)).limit(1);
  return conn ?? null;
}

/**
 * QA-SEG E9 achado 1: pela conexão da EMPRESA (admin e colaborador), o número do dono e o próprio número da empresa ficam fora da
 * Central — não se escreve a eles, não se lista nem se abre a conversa (inclusive histórico já gravado). QA-SEG C2 achado 1: para
 * quem não é ADMIN (por papel), também a conversa de número não identificado ("@lid"). Falha ao ler a configuração → lança.
 */
async function reservadosDoPapel(role: string): Promise<NumerosReservados | null> {
  try { return await numerosReservadosDoPapel(role); }
  catch { throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Não consegui conferir o número do dono na configuração do WhatsApp da empresa; nada foi feito." }); }
}
const reservado = (r: NumerosReservados | null, numero: string | null | undefined) => !!r && ehNumeroReservado(numero, r);
async function recusarNumeroReservado(role: string, numero: string) {
  if (reservado(await reservadosDoPapel(role), numero)) throw new TRPCError({ code: "FORBIDDEN", message: MENSAGEM_NUMERO_RESERVADO });
}

/** A equipe escreveu pelo número da empresa (Central): a Dolores fica calada nesta conversa por algumas horas (nunca lança). */
async function silenciarPelaEquipe(numero: string) {
  try {
    const { lerConfigAtendimento, silenciarConversa } = await import("./dolores/roteamento.js");
    await silenciarConversa(numero.replace(/\D/g, ""), (await lerConfigAtendimento()).silencioHoras);
  } catch { /* o silêncio é proteção extra; a mensagem já saiu */ }
}

/** A conexão da empresa não se conecta, desconecta nem troca pela Central: só em Integrações (admin). */
const SO_EM_INTEGRACOES = "A conexão do WhatsApp da empresa (Dolores e Central) é feita só em Configurações › Integrações, pelo administrador.";
function recusarConexaoDaEmpresa(role: string) {
  if (usaConexaoDaEmpresa(role)) throw new TRPCError({ code: "FORBIDDEN", message: SO_EM_INTEGRACOES });
}

/** Servidor da Evolution (QR code): o salvo pela tela tem precedência; variáveis de ambiente são o reserva. */
export async function configEvolution(): Promise<(EvolutionConfig & { fonte: "banco" | "env" }) | null> {
  const db = getDb();
  const [s] = await db.select().from(whatsappEvolutionSettings).where(eq(whatsappEvolutionSettings.id, 1)).limit(1);
  if (s) {
    const apiKey = decryptSecret(s.apiKeyEncrypted);
    if (segredoEmTextoPuro(s.apiKeyEncrypted)) {
      await db.update(whatsappEvolutionSettings).set({ apiKeyEncrypted: encryptSecret(apiKey) }).where(eq(whatsappEvolutionSettings.id, 1));
    }
    return { url: normalizarUrlEvolution(s.url), apiKey, fonte: "banco" };
  }
  const url = process.env.EVOLUTION_API_URL, apiKey = process.env.EVOLUTION_API_KEY;
  return url && apiKey ? { url: normalizarUrlEvolution(url), apiKey, fonte: "env" } : null;
}

async function exigirEvolution(): Promise<EvolutionConfig> {
  const c = await configEvolution();
  if (!c) throw new TRPCError({ code: "BAD_REQUEST", message: "Servidor do WhatsApp não configurado: informe o endereço e a chave em Configurações › Integrações." });
  return c;
}

const erroEvolution = (e: unknown) =>
  e instanceof TRPCError ? e : new TRPCError({ code: "BAD_REQUEST", message: e instanceof Error ? e.message : "Falha na Evolution." });

const BANCOS: Record<string, string> = { caixa: "Caixa", bb: "Banco do Brasil", bradesco: "Bradesco", itau: "Itaú", santander: "Santander" };

/**
 * Pedido de 25/10: valores das variáveis dos templates para cada lead ({{nome}}, {{servico}}, {{corretor}},
 * {{imovel}}, {{banco}}, {{endereco}}, {{documentos}}); {{horario}} e o que faltar vêm de `extras` (preenchidos na tela).
 */
async function valoresDosLeads(ids: number[], remetente: string | null) {
  const db = getDb();
  if (!ids.length) return new Map<number, Record<string, string>>();
  const [rows, servs, fins, docs] = await Promise.all([
    db.select({ id: leads.id, nome: leads.name, endereco: leads.address, corretor: users.name, conjuge: leads.hasSpouse, composicao: leads.incomeComposition })
      .from(leads).leftJoin(users, eq(users.id, leads.brokerId)).where(and(inArray(leads.id, ids), isNull(leads.deletedAt))),
    db.select({ leadId: leadServices.leadId, tipo: leadServices.serviceType, titulo: leadServices.title })
      .from(leadServices).where(inArray(leadServices.leadId, ids)),
    db.select({ leadId: financiamentos.leadId, imovel: financiamentos.imovel, banco: financiamentos.banco, bancoOutro: financiamentos.bancoOutro })
      .from(financiamentos).where(inArray(financiamentos.leadId, ids)).orderBy(desc(financiamentos.id)),
    documentosDosLeads(ids),
  ]);
  const out = new Map<number, Record<string, string>>();
  for (const r of rows) {
    const fin = fins.find(f => f.leadId === r.id);
    // Pedido de 25/10 (noite): {{documentos}} = pendentes do checklist do lead, por extenso.
    const pendentes = documentosPendentes(docs.filter(d => d.leadId === r.id), Boolean(r.conjuge || r.composicao));
    out.set(r.id, {
      nome: primeiroNome(r.nome),
      servico: listaPorExtenso(servs.filter(sv => sv.leadId === r.id).map(sv => rotulo(sv.tipo))),
      corretor: r.corretor ?? remetente ?? "",
      imovel: fin?.imovel ?? "",
      banco: fin?.bancoOutro || (fin?.banco ? (BANCOS[fin.banco] ?? rotulo(fin.banco)) : ""),
      endereco: r.endereco ?? "",
      documentos: textoDocumentos(pendentes),
    });
  }
  return out;
}

/** Documentos (não excluídos) dos leads, com a indicação de arquivo já recebido. */
async function documentosDosLeads(ids: number[]) {
  const rows = await getDb().select({ leadId: leadDocuments.leadId, type: leadDocuments.type, status: leadDocuments.status, driveFileId: leadDocuments.driveFileId, storage: leadDocuments.storage })
    .from(leadDocuments).where(and(inArray(leadDocuments.leadId, ids), isNull(leadDocuments.deletedAt)));
  return rows.map(d => ({ leadId: d.leadId, type: d.type, status: d.status, temArquivo: Boolean(d.driveFileId) || d.storage === "banco" }));
}

type UsuarioConversa = { id: number; role: string; permissions?: string | null; active?: boolean | null };

/** Corretor não mexe em conversa de lead de outro corretor (mesma regra do Santa Fé). */
async function exigirLeadDoCorretor(user: UsuarioConversa, leadId: number | null | undefined) {
  if (user.role !== "corretor" || !leadId) return;
  const [l] = await getDb().select({ brokerId: leads.brokerId }).from(leads).where(eq(leads.id, leadId)).limit(1);
  if (l && l.brokerId !== user.id) throw new TRPCError({ code: "FORBIDDEN", message: "Conversa de outro corretor." });
}

/** EPIC-026 C2: a mensagem da tela para a conversa de número não identificado. */
export const MENSAGEM_SEM_NUMERO = "Não dá para responder por aqui: número não identificado. O WhatsApp não informou o número desta conversa; responda pelo celular da empresa.";
/** Conversa de número não identificado ("@lid"): não se responde, não se vincula nem se cria lead por ela (os dígitos não são telefone). */
function recusarSemNumero(numero: string) {
  if (ehConversaSemNumero(numero) || /@/.test(numero)) throw new TRPCError({ code: "BAD_REQUEST", message: MENSAGEM_SEM_NUMERO });
}

/** Lote 03, correção 02: vínculos manuais (botão "Vincular lead") da conexão, por chave do telefone. */
async function vinculosDaConexao(connectionId: number): Promise<Map<string, number>> {
  const rows = await getDb().select({ phoneKey: whatsappConversationLinks.phoneKey, leadId: whatsappConversationLinks.leadId })
    .from(whatsappConversationLinks).where(eq(whatsappConversationLinks.connectionId, connectionId));
  return new Map(rows.map(r => [r.phoneKey, r.leadId]));
}

/** Lead do vínculo manual da conversa (tem prioridade sobre a inferência pelo telefone). */
async function vinculoManual(connectionId: number, numero: string): Promise<number | null> {
  // QA-SEG C2 achado 5: conversa de número não identificado não tem vínculo (a chave dela seria "" e casaria com vínculo vazio)
  const chave = chaveTelefone(numero);
  if (!chave || ehConversaSemNumero(numero) || /@/.test(numero)) return null;
  const [v] = await getDb().select({ leadId: whatsappConversationLinks.leadId }).from(whatsappConversationLinks)
    .where(and(eq(whatsappConversationLinks.connectionId, connectionId), eq(whatsappConversationLinks.phoneKey, chave))).limit(1);
  return v?.leadId ?? null;
}

/**
 * EPIC-033 S-4 (C4): resumo de TODAS as mensagens da conexão, agrupado no banco por número gravado (sem o teto antigo de
 * 2.000/3.000 mensagens): a última mensagem, quando, quantas recebidas não lidas, o último lead gravado e o último nome
 * público (de mensagem recebida), com o momento de cada um para juntar as variantes do mesmo telefone sem perder a ordem.
 */
async function resumoPorNumero(connectionId: number) {
  const m = whatsappMessages;
  const ordem = sql`${m.createdAt} DESC, ${m.id} DESC`;
  return getDb().select({
    destinatario: m.destinatario,
    ultimaId: sql<number>`(array_agg(${m.id} ORDER BY ${ordem}))[1]`.mapWith(Number),
    quando: sql<Date>`max(${m.createdAt})`.mapWith(m.createdAt),
    naoLidas: sql<number>`count(*) FILTER (WHERE ${m.direcao} = 'entrada' AND NOT ${m.lida})`.mapWith(Number),
    leadId: sql<number | null>`(array_agg(${m.leadId} ORDER BY ${ordem}) FILTER (WHERE ${m.leadId} IS NOT NULL))[1]`,
    leadEm: sql<Date | null>`max(${m.createdAt}) FILTER (WHERE ${m.leadId} IS NOT NULL)`.mapWith(m.createdAt),
    nomePublico: sql<string | null>`(array_agg(${m.nomeDestinatario} ORDER BY ${ordem}) FILTER (WHERE ${m.direcao} = 'entrada' AND ${m.nomeDestinatario} IS NOT NULL))[1]`,
    nomePublicoEm: sql<Date | null>`max(${m.createdAt}) FILTER (WHERE ${m.direcao} = 'entrada' AND ${m.nomeDestinatario} IS NOT NULL)`.mapWith(m.createdAt),
  }).from(m).where(eq(m.connectionId, connectionId)).groupBy(m.destinatario);
}

/**
 * EPIC-033 S-4 (C4): os números gravados que pertencem à conversa (mesma chave de `mesmoTelefone`), já sem os reservados —
 * o histórico é buscado no banco só deles, e não mais filtrado em memória dentro das últimas 3.000 mensagens da conexão.
 */
async function numerosDaConversa(connectionId: number, numero: string, reservados: NumerosReservados | null): Promise<string[]> {
  const gravados = await getDb().selectDistinct({ destinatario: whatsappMessages.destinatario }).from(whatsappMessages)
    .where(eq(whatsappMessages.connectionId, connectionId));
  return gravados.map(g => g.destinatario).filter(d => mesmoTelefone(d, numero) && !reservado(reservados, d));
}

/** Quem pode mexer nas conversas: corretor (as próprias) ou quem tem o módulo WhatsApp. */
function exigirAcessoConversas(ctx: { user: UsuarioConversa }) {
  if (ctx.user.role !== "corretor") requireModule(ctx, "whatsapp");
}

/**
 * Lote 03, correção 01: o que a exclusão em lote vai apagar — só mensagens (e mídias, por cascata) da
 * conexão, das conversas escolhidas. O corretor só exclui conversas dos próprios leads ou sem lead
 * (mesma resolução da lista: vínculo manual > telefone > lead gravado); se alguma for de outro, nada é apagado.
 */
async function planoExclusaoConversas(user: UsuarioConversa, connectionId: number, numeros: string[], reservados: NumerosReservados | null = null) {
  const db = getDb();
  // EPIC-026 C2: a conversa de número não identificado tem como chave o próprio "@lid" (nunca casa com telefone)
  const chaves = new Set(numeros
    .map(n => /^tentativa:[1-9]\d*$/.test(n) ? n : chaveDaConversa(n))
    .filter(c => c.length >= 10 || ehConversaSemNumero(c)));
  const todas = await db.select({ id: whatsappMessages.id, destinatario: whatsappMessages.destinatario, leadId: whatsappMessages.leadId })
    .from(whatsappMessages).where(eq(whatsappMessages.connectionId, connectionId));
  const porChave = new Map<string, { ids: number[]; gravado: number | null }>();
  for (const m of todas) {
    const k = chaveDaConversa(m.destinatario) || `tentativa:${m.id}`;
    if (!chaves.has(k) || reservado(reservados, m.destinatario)) continue;
    const g = porChave.get(k) ?? { ids: [], gravado: null };
    g.ids.push(m.id);
    if (!g.gravado && m.leadId) g.gravado = m.leadId;
    porChave.set(k, g);
  }
  if (user.role === "corretor" && porChave.size) {
    const [vinculos, contatos] = await Promise.all([
      vinculosDaConexao(connectionId),
      db.select({ id: leads.id, telefone: leads.phone, brokerId: leads.brokerId }).from(leads).where(isNull(leads.deletedAt)),
    ]);
    for (const [k, g] of Array.from(porChave.entries())) {
      const manual = vinculos.get(k);
      const { leadId } = resolverLeadConversa({
        manual: manual && contatos.some(l => l.id === manual) ? manual : null,
        porTelefone: contatos.find(l => chaveTelefone(l.telefone) === k)?.id,
        gravado: g.gravado,
      });
      await exigirLeadDoCorretor(user, leadId);
    }
  }
  const ids = Array.from(porChave.values()).flatMap(g => g.ids);
  return { conversas: porChave.size, mensagens: ids.length, ids };
}

/**
 * Pedido de 25/10 (noite): mensagem acessível ao usuário (rota da mídia e "baixar de novo"):
 * da conexão dele e de conversa que ele pode abrir (mesma regra de mensagensConversa). Sem acesso = null.
 */
export async function acessoMensagemWhatsapp(user: UsuarioConversa, messageId: number) {
  if (user.role !== "corretor" && !podeUsarModulo(user, "whatsapp")) return null;
  const conn = await conexaoParaPapel(user.id, user.role);
  if (!conn) return null;
  const db = getDb();
  const [msg] = await db.select().from(whatsappMessages).where(and(eq(whatsappMessages.id, messageId), eq(whatsappMessages.connectionId, conn.id))).limit(1);
  if (!msg) return null;
  // QA-SEG E9 achado 1: conversa do dono/da empresa nunca é aberta pela conexão da empresa (nem a mídia)
  // QA-SEG C2 achado 1: nem a mídia da conversa de número não identificado para quem não é admin
  {
    const r = await numerosReservadosDoPapel(user.role).catch(() => null);
    if (!r || ehNumeroReservado(msg.destinatario, r)) return null;
  }
  if (user.role === "corretor") {
    let leadId = (await vinculoManual(conn.id, msg.destinatario)) ?? msg.leadId;
    if (!leadId) {
      const todas = await db.select({ destinatario: whatsappMessages.destinatario, leadId: whatsappMessages.leadId }).from(whatsappMessages).where(eq(whatsappMessages.connectionId, conn.id));
      leadId = todas.find(m => m.leadId && mesmoTelefone(m.destinatario, msg.destinatario))?.leadId ?? null;
    }
    try { await exigirLeadDoCorretor(user, leadId); } catch { return null; }
  }
  return { ...msg, instancia: conn.provider === "evolution" ? conn.instancia : null };
}

const extrasSchema = z.record(z.string(), z.string().max(500)).optional();
// Pedido de 25/10 (noite): valores escolhidos só para um destinatário (ex.: documentos marcados).
const extrasPorLeadSchema = z.record(z.string(), z.record(z.string(), z.string().max(1000))).optional();
const templateSchema = z.object({
  id: z.number().int().positive().optional(),
  nome: z.string().trim().min(2).max(120),
  categoria: z.string().trim().min(2).max(80),
  conteudo: z.string().trim().min(2).max(4096),
  /** EPIC-027 C7.2: "Usar também em campanha pela API oficial" (só admin) — envia para aprovação da Meta com esta categoria. */
  apiOficial: z.object({ categoria: z.enum(["MARKETING", "UTILITY"]) }).strict().optional(),
  /**
   * EPIC-034 C-1 (item 10, decisão do dono em 05/12): editar um template PADRÃO que ainda não está no banco (lista
   * vinda do código) grava o próprio padrão, pelo slug — não cria cópia "personalizado-…".
   */
  slugPadrao: z.string().refine(s => WHATSAPP_TEMPLATES.some(t => t.id === s), "Template padrão desconhecido.").optional(),
});
const variaveisPermitidas = new Set<string>(VARIAVEIS_TEMPLATE_PERMITIDAS);
function validarConteudoTemplate(conteudo: string) {
  const invalidas = Array.from(conteudo.matchAll(/\{\{\s*([a-zA-Z_]+)\s*\}\}/g)).map((m) => m[1].toLowerCase()).filter((v) => !variaveisPermitidas.has(v));
  if (invalidas.length) throw new TRPCError({ code: "BAD_REQUEST", message: `Variáveis inválidas: ${Array.from(new Set(invalidas)).map(v => `{{${v}}}`).join(", ")}.` });
}

export const whatsappRouter = router({
  templates: adminProcedure.query(async () => {
    const rows = await getDb().select().from(whatsappTemplates).where(eq(whatsappTemplates.ativo, true)).orderBy(whatsappTemplates.categoria, whatsappTemplates.nome);
    const doBanco = rows.map(t => ({ id: String(t.id), name: t.nome, category: t.categoria, body: t.conteudo }));
    // Central de Vendas (12/11): os textos automáticos (slug cv-*) não escondem os templates padrão da tela.
    return rows.some(t => !t.slug.startsWith("cv-")) ? doBanco : [...WHATSAPP_TEMPLATES, ...doBanco];
  }),

  salvarTemplate: protectedProcedure.input(templateSchema).mutation(async ({ ctx, input }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Somente o administrador pode alterar templates." });
    validarConteudoTemplate(input.conteudo);
    // EPIC-027 C7.2: antes de salvar, confere se o texto pode virar modelo da API oficial (nada é salvo pela metade)
    if (input.apiOficial) {
      if (!podeAdministrarIntegracaoOficial({ perfil: ctx.user.role, ativo: ctx.user.active ?? true })) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Só o administrador envia modelos para a API oficial." });
      }
      const conv = converterTemplateParaModelo({ conteudo: input.conteudo, nomeModelo: "verificacao", categoria: input.apiOficial.categoria });
      if (!conv.ok) throw new TRPCError({ code: "BAD_REQUEST", message: `Para usar na API oficial, ajuste o texto: ${conv.problemas.join(" ")}` });
    }
    const dados = { nome: input.nome, categoria: input.categoria, conteudo: input.conteudo, atualizadoPorId: ctx.user.id, updatedAt: new Date() };
    let id: number;
    if (input.id) {
      const [r] = await getDb().update(whatsappTemplates).set(dados).where(eq(whatsappTemplates.id, input.id)).returning();
      if (!r) throw new TRPCError({ code: "NOT_FOUND", message: "Template não encontrado." });
      id = r.id;
    } else if (input.slugPadrao) {
      // EPIC-034 C-1 (item 10): o padrão editado é gravado no próprio slug (upsert), e os outros padrões da lista são
      // gravados como estão (sem sobrescrever o que já existir) — senão sumiriam da tela, que só mostra a lista do
      // código enquanto o banco não tem template algum.
      const db = getDb();
      const outros = WHATSAPP_TEMPLATES.filter(t => t.id !== input.slugPadrao)
        .map(t => ({ slug: t.id, nome: t.name, categoria: t.category, conteudo: t.body, criadoPorId: ctx.user.id }));
      if (outros.length) await db.insert(whatsappTemplates).values(outros).onConflictDoNothing({ target: whatsappTemplates.slug });
      const [r] = await db.insert(whatsappTemplates).values({ slug: input.slugPadrao, ...dados, criadoPorId: ctx.user.id })
        .onConflictDoUpdate({ target: whatsappTemplates.slug, set: { ...dados, ativo: true } }).returning();
      id = r.id;
    } else {
      const slug = `personalizado-${Date.now()}-${ctx.user.id}`;
      const [r] = await getDb().insert(whatsappTemplates).values({ slug, ...dados, criadoPorId: ctx.user.id }).returning();
      id = r.id;
    }
    if (!input.apiOficial) return { id, apiOficial: null };
    const { enviarTemplateParaAprovacao } = await import("./ycloud/modelos.js");
    const apiOficial = await enviarTemplateParaAprovacao({ templateId: id, nomeTemplate: input.nome, conteudo: input.conteudo, categoria: input.apiOficial.categoria, autor: { id: ctx.user.id, papel: ctx.user.role } })
      .catch(() => ({ ok: false, nome: null, status: null, repetido: false, motivo: "O template foi salvo na Central, mas não consegui falar com a YCloud agora. Salve de novo em instantes." }));
    return { id, apiOficial };
  }),

  servicosDisponiveis: adminProcedure.query(() => LEAD_SERVICE_TYPES.map(value => ({ value, label: rotulo(value) }))),
  /** Prévia por destinatário: mensagem final e variáveis que ainda faltam. */
  previaEnvio: adminProcedure
    .input(z.object({ mensagem: z.string().max(4096), ids: z.array(z.number()).max(200), extras: extrasSchema, extrasPorLead: extrasPorLeadSchema }))
    .query(async ({ ctx, input }) => {
      const valores = await valoresDosLeads(input.ids, ctx.user.name ?? null);
      // Lote 03, correção 03: lead excluído no CRM some da prévia (valoresDosLeads só traz os ativos).
      return input.ids.filter(id => valores.has(id)).map(id => {
        const porLead = input.extrasPorLead?.[String(id)];
        // `semCampoGeral`: o que falta só com cadastro + escolhas por lead — define os campos da tela,
        // que assim não somem enquanto a pessoa digita.
        const semCampoGeral = preencherTemplate(input.mensagem, mesclarValores(valores.get(id), undefined, porLead)).faltando;
        return { id, ...preencherTemplate(input.mensagem, mesclarValores(valores.get(id), input.extras, porLead)), semCampoGeral };
      });
    }),

  /** Pedido de 25/10 (noite): {{imovel}} pode ser um imóvel cadastrado (busca por título/endereço). */
  imoveisParaEnvio: adminProcedure.query(async () =>
    getDb().select({ id: imoveis.id, titulo: imoveis.titulo, endereco: imoveis.endereco, bairro: imoveis.bairro, cidade: imoveis.cidade })
      .from(imoveis).orderBy(imoveis.titulo).limit(1000)),

  /** Pedido de 25/10 (noite): checklist de documentos de cada lead, com os pendentes marcados. */
  documentosParaEnvio: adminProcedure.input(z.object({ ids: z.array(z.number().int().positive()).max(200) })).query(async ({ ctx, input }) => {
    if (!input.ids.length) return [];
    const db = getDb();
    const q = db.select({ id: leads.id, conjuge: leads.hasSpouse, composicao: leads.incomeComposition }).from(leads);
    const lista = await q.where(and(inArray(leads.id, input.ids), isNull(leads.deletedAt), ctx.user.role === "corretor" ? eq(leads.brokerId, ctx.user.id) : undefined));
    const docs = lista.length ? await documentosDosLeads(lista.map(l => l.id)) : [];
    return lista.map(l => ({ id: l.id, pendentes: documentosPendentes(docs.filter(d => d.leadId === l.id), Boolean(l.conjuge || l.composicao)) }));
  }),

  /** E9 (item 7): o canal do disparo e o aviso de disparo em massa bloqueado pelo número principal (a tela mostra). */
  canalDisparo: adminProcedure.query(({ ctx }) => canalDeDisparo({ daEmpresa: usaConexaoDaEmpresa(ctx.user.role) })),

  minhaConexao: adminProcedure.query(async ({ ctx }) => {
    const conn = await conexaoParaPapel(ctx.user.id, ctx.user.role);
    if (!conn) return null;
    return { id: conn.id, numero: conn.numero, status: conn.status, provider: conn.provider, daEmpresa: usaConexaoDaEmpresa(ctx.user.role) };
  }),

  // ── Pedido de 25/10: conexão por QR code (Evolution API) ──
  evolutionStatus: adminProcedure.query(async () => {
    const [s] = await getDb().select({ url: whatsappEvolutionSettings.url }).from(whatsappEvolutionSettings).limit(1);
    return { configurado: Boolean(s) || Boolean(process.env.EVOLUTION_API_URL && process.env.EVOLUTION_API_KEY), url: s?.url ?? null };
  }),

  // LOTE B (25/10): endereço e chave da Evolution são salvos só em Configurações › Integrações (integracoes.salvarEvolution).

  /** Gera (ou renova) o QR code da conexão do usuário — a da empresa para admin/colaborador. */
  conectarQr: protectedProcedure.mutation(async ({ ctx }) => {
    if (ctx.user.role !== "corretor") requireModule(ctx, "whatsapp");
    recusarConexaoDaEmpresa(ctx.user.role);
    const dono = await donoDaConexao(ctx.user.id, ctx.user.role);
    if (!dono) throw new TRPCError({ code: "BAD_REQUEST", message: "Nenhum administrador para guardar a conexão da empresa" });
    const c = await exigirEvolution();
    const instancia = `prospecta-u${dono}`;
    try {
      const r = await gerarQrCode(c, instancia);
      const status = r.estado === "open" ? "conectado" : "aguardando_qr";
      const numero = r.estado === "open" ? await numeroConectado(c, instancia).catch(() => null) : null;
      const db = getDb();
      const [existing] = await db.select({ id: whatsappConnections.id }).from(whatsappConnections).where(eq(whatsappConnections.userId, dono)).limit(1);
      const dados = { provider: "evolution", instancia, status, tokenEncrypted: null, phoneNumberId: null, ...(numero ? { numero } : {}), updatedAt: new Date() };
      if (existing) await db.update(whatsappConnections).set(dados).where(eq(whatsappConnections.id, existing.id));
      else await db.insert(whatsappConnections).values({ userId: dono, ...dados });
      return { qrCode: r.qrCode, status };
    } catch (e) { throw erroEvolution(e); }
  }),

  /** Consultado a cada poucos segundos enquanto o QR está na tela. */
  statusQr: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "corretor") requireModule(ctx, "whatsapp");
    // E9: a da empresa só é lida (a situação vem de Integrações); nada é gravado nem consultado na Evolution por aqui
    if (usaConexaoDaEmpresa(ctx.user.role)) { const e = await conexaoDaEmpresa(); return { status: e?.status ?? "desconectado", numero: e?.numero ?? null }; }
    const conn = await conexaoParaPapel(ctx.user.id, ctx.user.role);
    if (!conn || conn.provider !== "evolution" || !conn.instancia) return { status: conn?.status ?? "desconectado", numero: conn?.numero ?? null };
    const c = await configEvolution();
    if (!c) return { status: conn.status, numero: conn.numero };
    const estado = await estadoInstancia(c, conn.instancia).catch(() => null);
    if (!estado) return { status: conn.status, numero: conn.numero };
    const status = estado === "open" ? "conectado" : estado === "connecting" ? "aguardando_qr" : "desconectado";
    let numero = conn.numero;
    if (status !== conn.status || (status === "conectado" && !numero)) {
      if (status === "conectado") {
        numero = (await numeroConectado(c, conn.instancia).catch(() => null)) ?? numero;
        await registrarWebhookEvolution(c, conn.instancia, URL_WEBHOOK_EVOLUTION(), segredoWebhookEvolution()).catch(() => undefined);
      }
      await getDb().update(whatsappConnections).set({ status, numero, updatedAt: new Date() }).where(eq(whatsappConnections.id, conn.id));
    }
    return { status, numero };
  }),

  // EPIC-033 S-5 (A9/SEG-16, decisão 7 do dono): nome e WhatsApp dos corretores só para o admin (papel), nunca para o
  // colaborador, mesmo com o módulo WhatsApp.
  conexoesCorretores: protectedProcedure.query(async ({ ctx }) => {
    requireModule(ctx, "whatsapp");
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só o administrador vê as conexões dos corretores." });
    const db = getDb();
    const corretores = await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.role, "corretor"));
    if (corretores.length === 0) return [];
    const conns = await db.select().from(whatsappConnections).where(inArray(whatsappConnections.userId, corretores.map((c) => c.id)));
    return corretores.map((c) => {
      const conn = conns.find((x) => x.userId === c.id);
      return { userId: c.id, nome: c.name ?? "(sem nome)", numero: conn?.numero ?? null, status: conn?.status ?? "desconectado" };
    });
  }),

  // Item 06: corretor só vê os próprios leads. Lote 03, correção 03: só leads ativos do CRM
  // (não excluídos — mesmo critério da lista do CRM e do envio). Pedido de 30/10: cada lead leva a etapa
  // do CRM para o filtro da aba Enviar; lista completa, sem paginação ("Selecionar todos" pega a etapa inteira).
  leadsParaEnvio: adminProcedure.query(async ({ ctx }) =>
    (await getDb().select({ id: leads.id, name: leads.name, phone: leads.phone, stage: leads.stage, stageClassificationPending: leads.stageClassificationPending }).from(leads)
      .where(and(isNull(leads.deletedAt), ctx.user.role === "corretor" ? eq(leads.brokerId, ctx.user.id) : undefined))
      .orderBy(desc(leads.createdAt)))
      .map(({ stage, stageClassificationPending, ...l }) => ({ ...l, etapa: etapaParaFiltro({ stage, stageClassificationPending }) }))),

  /**
   * Lote 03, correção 04: indicadores do dashboard contados no banco (não sobre o histórico de 100).
   * Enviadas = saída com status enviada/entregue/lida (falhas fora); lidas e falhas no mesmo período.
   * Mesmo escopo do histórico: admin/colaborador veem tudo; os demais, a própria conexão.
   */
  resumoEnvios: adminProcedure
    .input(z.object({ periodo: z.enum(PERIODOS_DASHBOARD).default(PERIODO_PADRAO) }).optional())
    .query(async ({ ctx, input }) => {
      const periodo = input?.periodo ?? PERIODO_PADRAO;
      const desde = inicioPeriodo(periodo);
      const vazio = { periodo, desde: desde?.toISOString() ?? null, enviadas: 0, lidas: 0, falhas: 0, taxaLeitura: 0 };
      let escopo;
      if (ctx.user.role !== "admin" && ctx.user.role !== "colaborador") {
        const conn = await conexaoParaPapel(ctx.user.id, ctx.user.role);
        if (!conn) return vazio;
        escopo = eq(whatsappMessages.connectionId, conn.id);
      }
      const sucesso = sql.join(STATUS_ENVIO_SUCESSO.map(st => sql`${st}`), sql`, `);
      const [r] = await getDb().select({
        enviadas: sql<number>`count(*) filter (where ${whatsappMessages.status} in (${sucesso}))`.mapWith(Number),
        lidas: sql<number>`count(*) filter (where ${whatsappMessages.status} = 'lida')`.mapWith(Number),
        falhas: sql<number>`count(*) filter (where ${whatsappMessages.status} = 'falhou')`.mapWith(Number),
      }).from(whatsappMessages)
        .where(and(eq(whatsappMessages.direcao, "saida"), escopo, desde ? gte(whatsappMessages.createdAt, desde) : undefined));
      const enviadas = Number(r?.enviadas ?? 0), lidas = Number(r?.lidas ?? 0);
      return { ...vazio, enviadas, lidas, falhas: Number(r?.falhas ?? 0), taxaLeitura: taxaLeitura(enviadas, lidas) };
    }),

  historico: adminProcedure.query(async ({ ctx }) => {
    const db = getDb();
    if (ctx.user.role === "admin" || ctx.user.role === "colaborador") {
      // QA-SEG E9 achado 1: o que a conexão da empresa mandou ao dono/à própria empresa não aparece (falha ao conferir → nada)
      const r = await numerosReservadosDoPapel(ctx.user.role).catch(() => null);
      const empresa = await conexaoDaEmpresa().catch(() => null);
      if (!r || !empresa) return [];
      const rows = await db.select().from(whatsappMessages).where(eq(whatsappMessages.direcao, "saida")).orderBy(desc(whatsappMessages.createdAt)).limit(300);
      return rows.filter(m => !(m.connectionId === empresa.id && ehNumeroReservado(m.destinatario, r))).slice(0, 100);
    }
    const conn = await conexaoParaPapel(ctx.user.id, ctx.user.role);
    if (!conn) return [];
    return db.select().from(whatsappMessages).where(and(eq(whatsappMessages.connectionId, conn.id), eq(whatsappMessages.direcao, "saida"))).orderBy(desc(whatsappMessages.createdAt)).limit(100);
  }),

  salvarConexao: protectedProcedure
    .input(z.object({ token: z.string().min(1), phoneNumberId: z.string().min(1), numero: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "corretor") requireModule(ctx, "whatsapp");
      recusarConexaoDaEmpresa(ctx.user.role);
      const dono = await donoDaConexao(ctx.user.id, ctx.user.role);
      if (!dono) throw new TRPCError({ code: "BAD_REQUEST", message: "Nenhum administrador para guardar a conexão da empresa" });
      const db = getDb();
      const tokenEncrypted = encryptSecret(input.token);
      const [existing] = await db.select({ id: whatsappConnections.id }).from(whatsappConnections).where(eq(whatsappConnections.userId, dono)).limit(1);
      if (existing) {
        await db.update(whatsappConnections)
          .set({ provider: "business", tokenEncrypted, phoneNumberId: input.phoneNumberId, numero: input.numero, status: "conectado", updatedAt: new Date() })
          .where(eq(whatsappConnections.id, existing.id));
      } else {
        await db.insert(whatsappConnections).values({
          userId: dono, provider: "business", tokenEncrypted,
          phoneNumberId: input.phoneNumberId, numero: input.numero, status: "conectado",
        });
      }
      return { success: true };
    }),

  desconectar: protectedProcedure.mutation(async ({ ctx }) => {
    if (ctx.user.role !== "corretor") requireModule(ctx, "whatsapp");
    recusarConexaoDaEmpresa(ctx.user.role);
    const dono = await donoDaConexao(ctx.user.id, ctx.user.role);
    if (!dono) return { success: true };
    const [conn] = await getDb().select().from(whatsappConnections).where(eq(whatsappConnections.userId, dono)).limit(1);
    if (conn?.provider === "evolution" && conn.instancia) {
      const c = await configEvolution();
      if (c) await removerInstancia(c, conn.instancia);
    }
    await getDb().delete(whatsappConnections).where(eq(whatsappConnections.userId, dono));
    return { success: true };
  }),

  enviar: adminProcedure
    .input(z.object({
      mensagem: z.string().trim().min(1).max(4096),
      destinatarios: z.array(z.object({ id: z.number(), nome: z.string(), telefone: z.string() })).min(1).max(LOTE_ENVIO_WHATSAPP),
      extras: extrasSchema,
      extrasPorLead: extrasPorLeadSchema,
    }))
    .mutation(async ({ ctx, input }) => {
      const db = getDb();
      const conn = await conexaoParaPapel(ctx.user.id, ctx.user.role);
      if (!conn || conn.status !== "conectado") {
        return { success: false, error: "Nenhuma conexão WhatsApp ativa", enviadas: 0, falhas: 0 };
      }
      // E9 (item 7): o canal do disparo é escolhido num ponto só. Pelo número principal da empresa, sem disparo em massa até a
      // coexistência com a API oficial (fase separada): uma mensagem por vez.
      const canal = canalDeDisparo({ daEmpresa: usaConexaoDaEmpresa(ctx.user.role) });
      if (input.destinatarios.length > canal.maxDestinatarios) {
        return { success: false, error: canal.aviso ?? "Disparo em massa bloqueado neste canal.", enviadas: 0, falhas: 0 };
      }
      const porQr = conn.provider === "evolution";
      const evolution = porQr ? await configEvolution() : null;
      if (porQr && (!evolution || !conn.instancia)) {
        return { success: false, error: "Servidor da Evolution (QR code) não configurado", enviadas: 0, falhas: 0 };
      }
      if (!porQr && (!conn.tokenEncrypted || !conn.phoneNumberId)) {
        return { success: false, error: "Credenciais da Business API não configuradas", enviadas: 0, falhas: 0 };
      }
      const enviarUm = async (telefone: string, texto: string) => {
        if (porQr) return enviarTextoEvolutionConfirmado(evolution!, conn.instancia!, telefone, texto);
        const externalId = await enviarWhatsappBusiness(decryptSecret(conn.tokenEncrypted!), conn.phoneNumberId!, telefone, texto);
        return { aceito: !!externalId, externalId };
      };
      // Item 06 + revisão do Codex (PR #111): nome e telefone vêm sempre do
      // cadastro do lead, nunca do corpo da requisição (como no Santa Fé); o
      // corretor só envia para os próprios leads.
      const ids = Array.from(new Set(input.destinatarios.map((d) => d.id)));
      const ehCorretor = ctx.user.role === "corretor";
      const cadastrados = await db.select({ id: leads.id, nome: leads.name, telefone: leads.phone }).from(leads)
        .where(and(inArray(leads.id, ids), isNull(leads.deletedAt), ehCorretor ? eq(leads.brokerId, ctx.user.id) : undefined));
      if (ehCorretor && cadastrados.length !== ids.length) return { success: false, error: "Destinatário fora dos seus leads", enviadas: 0, falhas: 0 };
      if (cadastrados.some(d => !/^\d{8,15}$/.test((d.telefone ?? "").replace(/\D/g, "")))) {
        return { success: false, error: "Cadastre um telefone válido no CRM antes de enviar.", enviadas: 0, falhas: 0 };
      }
      const destinatarios = cadastrados;
      if (destinatarios.length === 0) return { success: false, error: "Nenhum destinatário válido (lead inexistente ou não pertence a você)", enviadas: 0, falhas: 0 };
      // QA-SEG E9 achado 1: pela conexão da empresa, nada sai para o número do dono nem para o da própria empresa (o telefone do lead
      // pode ser o do dono); conferido no servidor, antes de qualquer envio
      const reservados = await reservadosDoPapel(ctx.user.role);
      if (destinatarios.some(d => reservado(reservados, d.telefone))) return { success: false, error: MENSAGEM_NUMERO_RESERVADO, enviadas: 0, falhas: 0 };

      let enviadas = 0;
      let falhas = 0;
      let numeroConversa: string | null = null;
      let historicoPendente = false;
      // Pedido de 25/10: cada destinatário recebe o template já preenchido; nada sai com {{…}}.
      const valores = await valoresDosLeads(destinatarios.map(d => d.id), ctx.user.name ?? null);
      const textos = new Map(destinatarios.map(d => [d.id, preencherTemplate(input.mensagem, mesclarValores(valores.get(d.id), input.extras, input.extrasPorLead?.[String(d.id)]))]));
      const pendentes = destinatarios.filter(d => textos.get(d.id)!.faltando.length);
      if (pendentes.length) {
        const nomes = Array.from(new Set(pendentes.flatMap(d => textos.get(d.id)!.faltando))).map(n => `{{${n}}}`).join(", ");
        return { success: false, error: `Preencha ${nomes} antes de enviar (${pendentes.length} destinatário(s) sem esse dado).`, enviadas: 0, falhas: 0 };
      }
      const daEmpresa = usaConexaoDaEmpresa(ctx.user.role);
      for (const dest of destinatarios) {
        const texto = textos.get(dest.id)!.texto;
        // QA-SEG E9 achado 5: ritmo do número da empresa (por minuto e por dia), no servidor, antes de cada envio
        if (daEmpresa) {
          const teto = await reservarEnvioManualDaEmpresa();
          if (teto) return enviadas || falhas ? { success: true, enviadas, falhas, error: teto } : { success: false, error: teto, enviadas, falhas };
        }
        const numero = (dest.telefone ?? "").replace(/\D/g, "");
        let resultado = { aceito: false, externalId: null as string | null };
        if (/^\d{8,15}$/.test(numero)) {
          resultado = await enviarUm(numero, texto).catch(() => resultado);
        }
        if (resultado.aceito) {
          enviadas++;
          numeroConversa = numero;
        } else falhas++;

        await registrarEnvioManual({
          connectionId: conn.id, leadId: dest.id, destinatario: numero.slice(0, 30), nomeDestinatario: dest.nome,
          mensagem: texto, externalId: resultado.externalId, status: resultado.aceito ? "enviada" : "falhou",
        }).catch(() => { if (resultado.aceito) historicoPendente = true; });
        if (resultado.aceito && daEmpresa) await silenciarPelaEquipe(numero);
      }
      return { success: true, enviadas, falhas, numeroConversa, historicoPendente };
    }),

  // ── Pedido de 25/10: Conversas (receber e responder) ──
  /** Garante que a Evolution avise o sistema das mensagens (idempotente). */
  ativarAvisos: protectedProcedure.mutation(async ({ ctx }) => {
    if (ctx.user.role !== "corretor") requireModule(ctx, "whatsapp");
    // E9: a instância da empresa tem UM aviso (o da Dolores, que reparte tudo); registrar o da Central nela o substituiria
    if (usaConexaoDaEmpresa(ctx.user.role)) return { ok: false, mensagem: "O recebimento do WhatsApp da empresa é reativado em Configurações › Integrações (\"Reativar recebimento\")." };
    const conn = await conexaoParaPapel(ctx.user.id, ctx.user.role);
    if (!conn || conn.provider !== "evolution" || !conn.instancia) return { ok: false, mensagem: "Conversas funcionam com a conexão por QR code." };
    const c = await exigirEvolution();
    try { await registrarWebhookEvolution(c, conn.instancia, URL_WEBHOOK_EVOLUTION(), segredoWebhookEvolution()); }
    catch (e) { throw erroEvolution(e); }
    return { ok: true, mensagem: "Recebimento de mensagens ativo." };
  }),

  conversas: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "corretor") requireModule(ctx, "whatsapp");
    const conn = await conexaoParaPapel(ctx.user.id, ctx.user.role);
    if (!conn) return [];
    // QA-SEG E9 achado 1: pela conexão da empresa, a conversa do dono e a do próprio número nunca entram (inclusive o histórico)
    const r = await reservadosDoPapel(ctx.user.role).catch(() => undefined);
    if (r === undefined) return [];
    // EPIC-033 S-4 (C4): antes a lista saía das últimas 2.000 mensagens da conexão (conversas antigas sumiam). Agora o banco
    // resume TODAS por número gravado; o filtro de números reservados continua por número, como antes, e as variantes do mesmo
    // telefone (com/sem 9º dígito ou 55) viram uma conversa só, pela mesma chave de antes.
    const porNumero = (await resumoPorNumero(conn.id)).filter(l => !reservado(r, l.destinatario));
    const grupos: { registroId: number; numero: string; semNumero: boolean; provavel?: string | null; nome: string | null; leadId: number | null; vinculo: "manual" | "telefone" | "mensagem" | null; ultima: string; quando: Date; naoLidas: number }[] = [];
    const publicos = new Map<(typeof grupos)[number], { nome: string; em: number } | null>();
    const leadsGravados = new Map<(typeof grupos)[number], { leadId: number; em: number } | null>();
    const porChave = new Map<string, (typeof grupos)[number]>();
    // Do número com a mensagem mais nova para o mais antigo: o primeiro de cada chave dá o número e a última mensagem da conversa.
    for (const l of porNumero.sort((a, b) => b.quando.getTime() - a.quando.getTime() || b.ultimaId - a.ultimaId)) {
      const chave = chaveDaConversa(l.destinatario) || `numero:${l.destinatario}`;
      let g = porChave.get(chave);
      // EPIC-026 C2: conversa de número não identificado — a chave é o "@lid" (nunca um telefone tirado dos dígitos dele)
      const lid = idSemNumero(l.destinatario);
      if (!g) {
        g = { registroId: l.ultimaId, numero: lid ?? l.destinatario.replace(/\D/g, ""), semNumero: !!lid, nome: null, leadId: null, vinculo: null, ultima: "", quando: l.quando, naoLidas: 0 };
        porChave.set(chave, g);
        grupos.push(g);
      }
      g.naoLidas += l.naoLidas;
      const pub = publicos.get(g);
      if (l.nomePublico && l.nomePublicoEm && (!pub || l.nomePublicoEm.getTime() > pub.em)) publicos.set(g, { nome: l.nomePublico, em: l.nomePublicoEm.getTime() });
      const gravado = leadsGravados.get(g);
      if (l.leadId && l.leadEm && (!gravado || l.leadEm.getTime() > gravado.em)) leadsGravados.set(g, { leadId: l.leadId, em: l.leadEm.getTime() });
    }
    if (grupos.length) {
      const textos = new Map((await getDb().select({ id: whatsappMessages.id, mensagem: whatsappMessages.mensagem }).from(whatsappMessages)
        .where(inArray(whatsappMessages.id, grupos.map(g => g.registroId)))).map(m => [m.id, m.mensagem]));
      for (const g of grupos) { g.ultima = textos.get(g.registroId) ?? ""; g.leadId = leadsGravados.get(g)?.leadId ?? null; }
    }
    const [contatos, vinculos] = await Promise.all([
      getDb().select({ id: leads.id, nome: leads.name, telefone: leads.phone }).from(leads).where(isNull(leads.deletedAt)),
      vinculosDaConexao(conn.id),
    ]);
    for (const g of grupos) {
      // Lote 03, correção 02: o vínculo manual (lead ativo) vence a inferência pelo telefone.
      // QA-SEG C2 achado 5: sem número, sem busca de vínculo (chaveTelefone("…@lid") = "")
      const manual = g.semNumero ? undefined : vinculos.get(chaveTelefone(g.numero));
      const r = resolverLeadConversa({
        manual: manual && contatos.some(l => l.id === manual) ? manual : null,
        porTelefone: contatos.find(l => mesmoTelefone(l.telefone, g.numero))?.id,
        gravado: g.leadId,
      });
      const lead = r.leadId ? contatos.find(l => l.id === r.leadId) : undefined;
      const publico = publicos.get(g)?.nome;
      g.nome = lead?.nome ?? publico ?? null;
      g.leadId = r.leadId;
      g.vinculo = r.origem;
    }
    // QA-SEG C2 achado 2: o número que só a consulta à Evolution informou aparece ao ADMIN como "provável", mascarado
    const semNumero = grupos.filter(g => g.semNumero);
    if (ctx.user.role === "admin" && semNumero.length && conn.instancia) {
      const { numerosProvaveisDosLids } = await import("./dolores/roteamento.js");
      const provaveis = await numerosProvaveisDosLids(conn.instancia, semNumero.map(g => g.numero));
      for (const g of semNumero) { const n = provaveis.get(g.numero); g.provavel = n ? mascararNumero(n) : null; }
    }
    // Corretor vê só conversas dos próprios leads ou sem lead.
    if (ctx.user.role === "corretor") {
      const meus = new Set((await getDb().select({ id: leads.id }).from(leads).where(eq(leads.brokerId, ctx.user.id))).map(l => l.id));
      return grupos.filter(g => !g.leadId || meus.has(g.leadId));
    }
    return grupos;
  }),

  // EPIC-033 S-4 (C4): histórico paginado por conversa — as mais recentes (em ordem de leitura) ou, com "antesDe", a página
  // anterior à mensagem de id X. Continua devolvendo uma lista; a tela entende "pode haver anteriores" quando vem cheia.
  mensagensConversa: protectedProcedure.input(z.object({
    numero: z.string().min(8).max(40),
    antesDe: z.number().int().positive().optional(),
    limite: z.number().int().min(1).max(200).optional(),
  })).query(async ({ ctx, input }) => {
    if (ctx.user.role !== "corretor") requireModule(ctx, "whatsapp");
    const conn = await conexaoParaPapel(ctx.user.id, ctx.user.role);
    if (!conn) return [];
    // QA-SEG E9 achado 1: a conversa do dono/da empresa não abre (nem marca como lida) pela conexão da empresa
    const r = await reservadosDoPapel(ctx.user.role).catch(() => undefined);
    if (r === undefined || reservado(r, input.numero)) return [];
    const db = getDb();
    const numeros = await numerosDaConversa(conn.id, input.numero, r);
    if (!numeros.length) {
      await exigirLeadDoCorretor(ctx.user, await vinculoManual(conn.id, input.numero));
      return [];
    }
    const daConversa = and(eq(whatsappMessages.connectionId, conn.id), inArray(whatsappMessages.destinatario, numeros));
    // Corretor não abre conversa de lead de outro corretor (mesma regra do Santa Fé): o lead gravado mais antigo, como antes.
    const [gravado] = await db.select({ leadId: whatsappMessages.leadId }).from(whatsappMessages)
      .where(and(daConversa, isNotNull(whatsappMessages.leadId))).orderBy(whatsappMessages.createdAt, whatsappMessages.id).limit(1);
    await exigirLeadDoCorretor(ctx.user, (await vinculoManual(conn.id, input.numero)) ?? gravado?.leadId);
    const limite = input.limite ?? PAGINA_CONVERSA;
    const anterior = input.antesDe
      ? sql`(${whatsappMessages.createdAt}, ${whatsappMessages.id}) < (SELECT c.created_at, c.id FROM whatsapp_messages c WHERE c.id = ${input.antesDe})`
      : undefined;
    const da = (await db.select().from(whatsappMessages).where(and(daConversa, anterior))
      .orderBy(desc(whatsappMessages.createdAt), desc(whatsappMessages.id)).limit(limite)).reverse();
    // Abrir a conversa marca como lidas TODAS as recebidas dela (não só as da janela carregada).
    if (!input.antesDe) {
      await db.update(whatsappMessages).set({ lida: true })
        .where(and(daConversa, eq(whatsappMessages.direcao, "entrada"), eq(whatsappMessages.lida, false)));
    }
    // Pedido de 25/10 (noite): mídia guardada no banco é servida por /api/whatsapp/midia/:id.
    const comMidia = da.filter(m => m.midiaTipo).map(m => m.id);
    const baixadas = new Set(comMidia.length
      ? (await db.select({ messageId: whatsappMidias.messageId }).from(whatsappMidias).where(inArray(whatsappMidias.messageId, comMidia))).map(x => x.messageId)
      : []);
    return da.map(m => ({
      id: m.id, direcao: m.direcao, mensagem: m.mensagem, status: m.status, quando: m.createdAt, automatica: m.automatica ?? false,
      midia: m.midiaTipo ? { tipo: m.midiaTipo, mime: m.midiaMime, nome: m.midiaNome, tamanho: m.midiaTamanho, baixada: baixadas.has(m.id) } : null,
    }));
  }),

  /**
   * Pedido de 25/10 (noite): excluir conversa — apaga do sistema todas as mensagens daquele número
   * (DDD + 8 últimos dígitos) da conexão; não apaga no celular. Mesma regra de acesso da conversa.
   */
  excluirConversa: protectedProcedure.input(z.object({ numero: z.string().min(8).max(40) })).mutation(async ({ ctx, input }) => {
    if (ctx.user.role !== "corretor") requireModule(ctx, "whatsapp");
    await recusarNumeroReservado(ctx.user.role, input.numero);
    const conn = await conexaoParaPapel(ctx.user.id, ctx.user.role);
    if (!conn) throw new TRPCError({ code: "BAD_REQUEST", message: "WhatsApp não está conectado." });
    const db = getDb();
    const todas = await db.select({ id: whatsappMessages.id, destinatario: whatsappMessages.destinatario, leadId: whatsappMessages.leadId })
      .from(whatsappMessages).where(eq(whatsappMessages.connectionId, conn.id));
    const da = todas.filter(m => mesmoTelefone(m.destinatario, input.numero));
    await exigirLeadDoCorretor(ctx.user, (await vinculoManual(conn.id, input.numero)) ?? da.find(m => m.leadId)?.leadId);
    if (!da.length) return { apagadas: 0 };
    const naDrive = await db.select({ driveFileId: whatsappMidias.driveFileId }).from(whatsappMidias)
      .where(inArray(whatsappMidias.messageId, da.map(m => m.id)));
    // whatsapp_midias sai junto (ON DELETE CASCADE).
    await db.delete(whatsappMessages).where(and(eq(whatsappMessages.connectionId, conn.id), inArray(whatsappMessages.id, da.map(m => m.id))));
    // Pedido de 29/10: as cópias das mídias no Drive vão para a lixeira depois.
    for (const m of naDrive) await lixeiraDoArquivo(m.driveFileId);
    return { apagadas: da.length };
  }),

  /** Lote 03, correção 01: prévia da exclusão em lote (quantas conversas e mensagens). */
  previaExclusaoConversas: protectedProcedure.input(z.object({ numeros: z.array(z.string().min(8).max(40)).min(1).max(500) })).query(async ({ ctx, input }) => {
    exigirAcessoConversas(ctx);
    const conn = await conexaoParaPapel(ctx.user.id, ctx.user.role);
    if (!conn) return { conversas: 0, mensagens: 0 };
    const r = await reservadosDoPapel(ctx.user.role);
    const p = await planoExclusaoConversas(ctx.user, conn.id, input.numeros, r);
    return { conversas: p.conversas, mensagens: p.mensagens };
  }),

  /**
   * Lote 03, correção 01: exclusão em lote — numa transação, apaga só as mensagens (e mídias, por cascata;
   * as cópias no Drive vão para a lixeira depois)
   * das conversas escolhidas, nesta conexão. Não apaga no celular (a integração não permite), não toca em
   * leads, documentos nem vínculos. Auditoria: log estruturado sem dados pessoais (quem, quantas, quando).
   */
  excluirConversas: protectedProcedure.input(z.object({ numeros: z.array(z.string().min(8).max(40)).min(1).max(500) })).mutation(async ({ ctx, input }) => {
    exigirAcessoConversas(ctx);
    const conn = await conexaoParaPapel(ctx.user.id, ctx.user.role);
    if (!conn) throw new TRPCError({ code: "BAD_REQUEST", message: "WhatsApp não está conectado." });
    const r = await reservadosDoPapel(ctx.user.role);
    const p = await planoExclusaoConversas(ctx.user, conn.id, input.numeros, r);
    if (!p.ids.length) return { conversas: 0, apagadas: 0 };
    // Revisão do PR #180 (P2): como em excluirConversa, as cópias das mídias no Drive são coletadas antes
    // (whatsapp_midias sai por cascata) e vão para a lixeira depois da transação (falha → drive_trash_queue).
    const naDrive = await getDb().transaction(async tx => {
      const ids: (string | null)[] = [];
      for (let i = 0; i < p.ids.length; i += 1000) {
        const lote = p.ids.slice(i, i + 1000);
        ids.push(...(await tx.select({ driveFileId: whatsappMidias.driveFileId }).from(whatsappMidias)
          .where(and(inArray(whatsappMidias.messageId, lote), isNotNull(whatsappMidias.driveFileId)))).map(m => m.driveFileId));
        await tx.delete(whatsappMessages).where(and(eq(whatsappMessages.connectionId, conn.id), inArray(whatsappMessages.id, lote)));
      }
      return ids;
    });
    for (const driveFileId of Array.from(new Set(naDrive))) await lixeiraDoArquivo(driveFileId);
    console.info(JSON.stringify({ evento: "whatsapp.conversas_excluidas", usuarioId: ctx.user.id, papel: ctx.user.role, conexaoId: conn.id, conversas: p.conversas, mensagens: p.mensagens, em: new Date().toISOString() }));
    return { conversas: p.conversas, apagadas: p.mensagens };
  }),

  /**
   * Lote 03, correção 02: candidatos para vincular a conversa — leads ativos (corretor: os próprios), por
   * nome, telefone normalizado ou CPF. Sem termo, traz os que têm o mesmo telefone da conversa.
   */
  buscarLeadsParaVincular: protectedProcedure.input(z.object({ numero: z.string().min(8).max(40), termo: z.string().max(100).default("") })).query(async ({ ctx, input }) => {
    exigirAcessoConversas(ctx);
    recusarSemNumero(input.numero);
    const lista = await getDb().select({ id: leads.id, nome: leads.name, telefone: leads.phone, cpf: leads.cpf }).from(leads)
      .where(and(isNull(leads.deletedAt), ctx.user.role === "corretor" ? eq(leads.brokerId, ctx.user.id) : undefined));
    return candidatosVinculo(lista, input.termo, input.numero);
  }),

  /** Lote 03, correção 02: vincula (ou troca) o lead da conversa. Não altera o cadastro do lead. */
  vincularLead: protectedProcedure.input(z.object({ numero: z.string().min(8).max(40), leadId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    exigirAcessoConversas(ctx);
    recusarSemNumero(input.numero);
    await recusarNumeroReservado(ctx.user.role, input.numero);
    const conn = await conexaoParaPapel(ctx.user.id, ctx.user.role);
    if (!conn) throw new TRPCError({ code: "BAD_REQUEST", message: "WhatsApp não está conectado." });
    const phoneKey = chaveTelefone(input.numero);
    if (phoneKey.length < 10) throw new TRPCError({ code: "BAD_REQUEST", message: "Número da conversa inválido." });
    const db = getDb();
    const [lead] = await db.select({ id: leads.id, brokerId: leads.brokerId }).from(leads).where(and(eq(leads.id, input.leadId), isNull(leads.deletedAt))).limit(1);
    if (!lead) throw new TRPCError({ code: "NOT_FOUND", message: "Lead não encontrado ou excluído do CRM." });
    if (ctx.user.role === "corretor" && lead.brokerId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "Esse lead é de outro corretor." });
    const msgs = await db.select({ id: whatsappMessages.id, destinatario: whatsappMessages.destinatario, leadId: whatsappMessages.leadId })
      .from(whatsappMessages).where(eq(whatsappMessages.connectionId, conn.id));
    const da = msgs.filter(m => chaveTelefone(m.destinatario) === phoneKey);
    // Corretor não "toma" conversa já vinculada a lead de outro corretor.
    await exigirLeadDoCorretor(ctx.user, (await vinculoManual(conn.id, input.numero)) ?? da.find(m => m.leadId)?.leadId);
    await db.transaction(async tx => {
      await tx.insert(whatsappConversationLinks).values({ connectionId: conn.id, phoneKey, leadId: lead.id, linkedBy: ctx.user.id })
        .onConflictDoUpdate({ target: [whatsappConversationLinks.connectionId, whatsappConversationLinks.phoneKey], set: { leadId: lead.id, linkedBy: ctx.user.id, linkedAt: new Date() } });
      if (da.length) await tx.update(whatsappMessages).set({ leadId: lead.id }).where(inArray(whatsappMessages.id, da.map(m => m.id)));
    });
    return { leadId: lead.id };
  }),

  /** Lote 03, correção 02: desfaz o vínculo manual; a conversa volta a ser identificada pelo telefone. */
  desvincularLead: protectedProcedure.input(z.object({ numero: z.string().min(8).max(40) })).mutation(async ({ ctx, input }) => {
    exigirAcessoConversas(ctx);
    await recusarNumeroReservado(ctx.user.role, input.numero);
    const conn = await conexaoParaPapel(ctx.user.id, ctx.user.role);
    if (!conn) throw new TRPCError({ code: "BAD_REQUEST", message: "WhatsApp não está conectado." });
    const phoneKey = chaveTelefone(input.numero);
    const manual = await vinculoManual(conn.id, input.numero);
    if (!manual) return { ok: true };
    await exigirLeadDoCorretor(ctx.user, manual);
    const db = getDb();
    const msgs = await db.select({ id: whatsappMessages.id, destinatario: whatsappMessages.destinatario, leadId: whatsappMessages.leadId })
      .from(whatsappMessages).where(eq(whatsappMessages.connectionId, conn.id));
    const ids = msgs.filter(m => chaveTelefone(m.destinatario) === phoneKey && m.leadId === manual).map(m => m.id);
    await db.transaction(async tx => {
      await tx.delete(whatsappConversationLinks).where(and(eq(whatsappConversationLinks.connectionId, conn.id), eq(whatsappConversationLinks.phoneKey, phoneKey)));
      if (ids.length) await tx.update(whatsappMessages).set({ leadId: null }).where(inArray(whatsappMessages.id, ids));
    });
    return { ok: true };
  }),

  /** Pedido de 25/10 (noite): tenta de novo baixar a mídia da Evolution (falhou ou chegou antes do servidor). */
  baixarMidiaDeNovo: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const msg = await acessoMensagemWhatsapp(ctx.user, input.id);
    if (!msg || !msg.midiaTipo) throw new TRPCError({ code: "NOT_FOUND", message: "Mensagem sem arquivo." });
    if (!msg.instancia || !msg.externalId) throw new TRPCError({ code: "BAD_REQUEST", message: "Só dá para baixar de novo pela conexão por QR code." });
    const r = await baixarEGuardarMidia(msg.id, msg.instancia, msg.externalId, msg.midiaTamanho);
    if (!r.ok) throw new TRPCError({ code: "BAD_REQUEST", message: r.motivo ?? "Não consegui baixar o arquivo." });
    return { ok: true };
  }),

  /** Contato novo da conversa vira lead (nome do WhatsApp + telefone) e as mensagens passam a apontar para ele. */
  // Lote 03, correção 02: antes de criar, avisa se já há lead ativo com o mesmo telefone (evita duplicado);
  // a tela oferece "Vincular lead" e só cria com `forcar`. O lead criado já fica vinculado à conversa.
  criarLeadDaConversa: protectedProcedure.input(z.object({ numero: z.string().min(8).max(40), nome: z.string().trim().max(255).optional(), forcar: z.boolean().optional() })).mutation(async ({ ctx, input }) => {
    if (ctx.user.role !== "corretor") requireModule(ctx, "whatsapp");
    recusarSemNumero(input.numero);
    await recusarNumeroReservado(ctx.user.role, input.numero);
    const conn = await conexaoParaPapel(ctx.user.id, ctx.user.role);
    if (!conn) throw new TRPCError({ code: "BAD_REQUEST", message: "WhatsApp não está conectado." });
    const db = getDb();
    if (!input.forcar) {
      const ativos = await db.select({ id: leads.id, phone: leads.phone }).from(leads).where(isNull(leads.deletedAt));
      const iguais = ativos.filter(l => mesmoTelefone(l.phone, input.numero)).length;
      if (iguais) throw new TRPCError({ code: "CONFLICT", message: `Já existe ${iguais === 1 ? "um lead" : `${iguais} leads`} com este telefone no CRM. Use "Vincular lead" para não duplicar.` });
    }
    const d = input.numero.replace(/\D/g, "").replace(/^55/, "");
    const [lead] = await db.insert(leads).values({
      name: input.nome || `WhatsApp ${d}`, phone: d,
      ...(ctx.user.role === "corretor" ? { brokerId: ctx.user.id } : {}),
    }).returning({ id: leads.id });
    const msgs = await db.select({ id: whatsappMessages.id, destinatario: whatsappMessages.destinatario }).from(whatsappMessages).where(eq(whatsappMessages.connectionId, conn.id));
    const ids = msgs.filter(m => mesmoTelefone(m.destinatario, input.numero)).map(m => m.id);
    if (ids.length) await db.update(whatsappMessages).set({ leadId: lead.id }).where(inArray(whatsappMessages.id, ids));
    const phoneKey = chaveTelefone(input.numero);
    if (phoneKey.length >= 10) {
      await db.insert(whatsappConversationLinks).values({ connectionId: conn.id, phoneKey, leadId: lead.id, linkedBy: ctx.user.id })
        .onConflictDoUpdate({ target: [whatsappConversationLinks.connectionId, whatsappConversationLinks.phoneKey], set: { leadId: lead.id, linkedBy: ctx.user.id, linkedAt: new Date() } });
    }
    return { leadId: lead.id };
  }),

  /**
   * EPIC-026 C6: quem atende a conversa (Dolores, equipe pelo silêncio automático ou assumida) e se o botão aparece. Corretor,
   * conversa reservada ou sem número → { mostrar: false }. Papel conferido no servidor (server/dolores/modo-conversa.ts).
   */
  atendimentoDaConversa: protectedProcedure.input(z.object({ numero: z.string().min(8).max(40) })).query(async ({ ctx, input }) => {
    const { atendimentoDaConversa } = await import("./dolores/modo-conversa.js");
    return atendimentoDaConversa(ctx.user, input.numero);
  }),

  /** EPIC-026 C6: "Assumir (humano)" / "Devolver para a Dolores". Nunca chama a IA nem envia mensagem. Só admin e colaborador. */
  mudarAtendimentoDaConversa: protectedProcedure.input(z.object({ numero: z.string().min(8).max(40), acao: z.enum(["assumir", "devolver"]) }).strict())
    .mutation(async ({ ctx, input }) => {
      const { mudarAtendimentoDaConversa } = await import("./dolores/modo-conversa.js");
      return mudarAtendimentoDaConversa(ctx.user, input.numero, input.acao);
    }),

  responder: protectedProcedure.input(z.object({ numero: z.string().min(8).max(40), texto: z.string().trim().min(1).max(4096) })).mutation(async ({ ctx, input }) => {
    if (ctx.user.role !== "corretor") requireModule(ctx, "whatsapp");
    // EPIC-026 C2: conversa de número não identificado ("@lid") não tem para onde responder pela Evolution (o envio exige número)
    recusarSemNumero(input.numero);
    const conn = await conexaoParaPapel(ctx.user.id, ctx.user.role);
    if (!conn || conn.status !== "conectado") throw new TRPCError({ code: "BAD_REQUEST", message: "WhatsApp não está conectado." });
    // QA-SEG E9 achado 1: pela conexão da empresa ninguém escreve ao dono (seria se passar pela Dolores) nem ao próprio número
    await recusarNumeroReservado(ctx.user.role, input.numero);
    // QA-SEG E9 achado 5: ritmo do número da empresa (por minuto e por dia), no servidor
    if (usaConexaoDaEmpresa(ctx.user.role)) {
      const teto = await reservarEnvioManualDaEmpresa();
      if (teto) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: teto });
    }
    const db = getDb();
    const todos = await db.select({ id: leads.id, nome: leads.name, phone: leads.phone, brokerId: leads.brokerId }).from(leads);
    const manual = await vinculoManual(conn.id, input.numero);
    const lead = (manual ? todos.find(l => l.id === manual) : undefined) ?? todos.find(l => mesmoTelefone(l.phone, input.numero));
    if (ctx.user.role === "corretor" && lead && lead.brokerId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "Conversa de outro corretor." });
    let resultado = { aceito: false, externalId: null as string | null };
    if (conn.provider === "evolution" && conn.instancia) {
      resultado = await enviarTextoEvolutionConfirmado(await exigirEvolution(), conn.instancia, input.numero, input.texto);
    } else if (conn.tokenEncrypted && conn.phoneNumberId) {
      const externalId = await enviarWhatsappBusiness(decryptSecret(conn.tokenEncrypted), conn.phoneNumberId, input.numero, input.texto);
      resultado = { aceito: !!externalId, externalId };
    }
    const historicoPendente = await registrarEnvioManual({
      connectionId: conn.id, leadId: lead?.id ?? null, destinatario: input.numero.replace(/\D/g, ""), nomeDestinatario: lead?.nome ?? null,
      mensagem: input.texto, externalId: resultado.externalId, status: resultado.aceito ? "enviada" : "falhou", direcao: "saida", lida: true,
    }).then(() => false, () => true);
    if (!resultado.aceito) throw new TRPCError({ code: "BAD_REQUEST", message: "O WhatsApp não confirmou o envio." });
    if (usaConexaoDaEmpresa(ctx.user.role)) await silenciarPelaEquipe(input.numero);
    return { ok: true, historicoPendente };
  }),
});

/** Aplica um evento de status recebido do webhook do WhatsApp Business a uma mensagem existente. */
export async function aplicarStatusWebhook(externalId: string, rawStatus: string | undefined): Promise<void> {
  const status = normalizarStatusWebhook(rawStatus);
  await getDb().update(whatsappMessages).set({ status, updatedAt: new Date() }).where(eq(whatsappMessages.externalId, externalId));
}
