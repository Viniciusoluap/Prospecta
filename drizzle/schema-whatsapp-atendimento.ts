// 20/11/2026 — EPIC-025 (etapa 9): conexão única do WhatsApp, roteamento, saudação de campanha, atendimento a cliente cadastrado,
// avisos de ligação/áudio e transcrição (migração 0135_whatsapp_conexao_unica.sql). Tabelas novas, em arquivo próprio; a única
// mudança em tabela existente é a coluna nova `whatsapp_messages.automatica` (em schema.ts), com padrão false.
import { sql } from "drizzle-orm";
import { boolean, customType, index, integer, pgTable, primaryKey, real, serial, smallint, timestamp, uniqueIndex, varchar } from "drizzle-orm/pg-core";
import { leads, users } from "./schema.js";

export const AVISO_LIGACAO_PADRAO = "Olá! Sou a Dolores, da Prospecta. Não atendo ligações por aqui, mas pode me escrever que a gente responde.";
export const AVISO_AUDIO_PADRAO = "Olá! Não consegui ouvir o áudio. Pode escrever a sua mensagem, por favor?";

export const whatsappAtendimentoConfig = pgTable("whatsapp_atendimento_config", {
  id: integer("id").primaryKey().default(1),
  clienteLigado: boolean("cliente_ligado").default(false).notNull(),
  clienteTetoDia: integer("cliente_teto_dia").default(10).notNull(),
  clienteTetoGlobalDia: integer("cliente_teto_global_dia").default(100).notNull(),
  silencioHoras: integer("silencio_horas").default(6).notNull(),
  saudacaoTetoDia: integer("saudacao_teto_dia").default(50).notNull(),
  transcricaoLigada: boolean("transcricao_ligada").default(false).notNull(),
  transcricaoDuracaoMaxS: integer("transcricao_duracao_max_s").default(120).notNull(),
  transcricaoTetoNumeroDia: integer("transcricao_teto_numero_dia").default(10).notNull(),
  transcricaoTetoGlobalDia: integer("transcricao_teto_global_dia").default(100).notNull(),
  avisoIntervaloHoras: integer("aviso_intervalo_horas").default(3).notNull(),
  // QA-SEG E9 achado 3: interruptor dos avisos de ligação/áudio (ligado por pedido do dono) e teto global por dia
  avisosLigados: boolean("avisos_ligados").default(true).notNull(),
  avisoTetoGlobalDia: integer("aviso_teto_global_dia").default(50).notNull(),
  avisoLigacao: varchar("aviso_ligacao", { length: 500 }).default(AVISO_LIGACAO_PADRAO).notNull(),
  avisoAudio: varchar("aviso_audio", { length: 500 }).default(AVISO_AUDIO_PADRAO).notNull(),
  // EPIC-025 E13 (migração 0177): atender contatos novos (DESLIGADO por padrão) e os tetos próprios (spam)
  novosLigado: boolean("novos_ligado").default(false).notNull(),
  novosTetoNumeroDia: integer("novos_teto_numero_dia").default(15).notNull(),
  novosTetoGlobalDia: integer("novos_teto_global_dia").default(150).notNull(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).defaultNow().notNull(),
  atualizadoPor: integer("atualizado_por").references(() => users.id, { onDelete: "set null" }),
});
export type WhatsappAtendimentoConfig = typeof whatsappAtendimentoConfig.$inferSelect;

export const whatsappCampanhas = pgTable("whatsapp_campanhas", {
  id: serial("id").primaryKey(),
  nome: varchar("nome", { length: 120 }).notNull(),
  empreendimento: varchar("empreendimento", { length: 160 }),
  texto: varchar("texto", { length: 1000 }).notNull(),
  ativa: boolean("ativa").default(false).notNull(),
  criadoPor: integer("criado_por").references(() => users.id, { onDelete: "set null" }),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).defaultNow().notNull(),
  atualizadoPor: integer("atualizado_por").references(() => users.id, { onDelete: "set null" }),
}, t => [uniqueIndex("whatsapp_campanhas_uma_ativa").on(sql`(true)`).where(sql`${t.ativa}`)]);
export type WhatsappCampanha = typeof whatsappCampanhas.$inferSelect;

export const whatsappSaudacoes = pgTable("whatsapp_saudacoes", {
  id: serial("id").primaryKey(),
  campanhaId: integer("campanha_id").notNull().references(() => whatsappCampanhas.id, { onDelete: "cascade" }),
  chaveNumero: varchar("chave_numero", { length: 32 }).notNull(),
  remetente: varchar("remetente", { length: 30 }),
  situacao: varchar("situacao", { length: 12 }).$type<"enviando" | "enviada" | "erro">().default("enviando").notNull(),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
  enviadaEm: timestamp("enviada_em", { withTimezone: true }),
  // EPIC-026 C3 (migração 0137): o que de fato saiu (null = a campanha não tinha aquela parte)
  textoSaiu: boolean("texto_saiu"),
  imagemSaiu: boolean("imagem_saiu"),
  audioSaiu: boolean("audio_saiu"),
  // QA-SEG C3 achado 5: algum envio ficou sem confirmação (prazo estourado); nada foi repetido
  semConfirmacao: boolean("sem_confirmacao"),
}, t => [uniqueIndex("whatsapp_saudacoes_uma_por_numero").on(t.campanhaId, t.chaveNumero)]);

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

/**
 * EPIC-026 C3 (migração 0137): UMA imagem e UM áudio por campanha, bytes no banco (teto de 5 MB, CHECK no SQL). A coluna
 * "conteudo" só é lida no envio da saudação e na pré-visualização do administrador (server/dolores/saudacao-midia.ts).
 */
export const whatsappCampanhaMidias = pgTable("whatsapp_campanha_midias", {
  campanhaId: integer("campanha_id").notNull().references(() => whatsappCampanhas.id, { onDelete: "cascade" }),
  tipo: varchar("tipo", { length: 10 }).$type<"imagem" | "audio">().notNull(),
  mime: varchar("mime", { length: 20 }).notNull(),
  nome: varchar("nome", { length: 100 }).notNull(),
  tamanho: integer("tamanho").notNull(),
  duracaoS: real("duracao_s"),
  sha256: varchar("sha256", { length: 64 }).notNull(),
  conteudo: bytea("conteudo").notNull(),
  enviadoPor: integer("enviado_por").references(() => users.id, { onDelete: "set null" }),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.campanhaId, t.tipo] })]);

export const whatsappAvisosNumero = pgTable("whatsapp_avisos_numero", {
  chaveNumero: varchar("chave_numero", { length: 32 }).notNull(),
  tipo: varchar("tipo", { length: 10 }).$type<"ligacao" | "audio">().notNull(),
  ultimoEm: timestamp("ultimo_em", { withTimezone: true }).defaultNow().notNull(),
  total: integer("total").default(1).notNull(),
}, t => [primaryKey({ columns: [t.chaveNumero, t.tipo] })]);

export const whatsappSilencio = pgTable("whatsapp_silencio", {
  chaveNumero: varchar("chave_numero", { length: 32 }).primaryKey(),
  ate: timestamp("ate", { withTimezone: true }).notNull(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).defaultNow().notNull(),
});

export const whatsappRoteamentoVistos = pgTable("whatsapp_roteamento_vistos", {
  instancia: varchar("instancia", { length: 80 }).notNull(),
  externalId: varchar("external_id", { length: 160 }).notNull(),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.instancia, t.externalId] }), index("whatsapp_roteamento_vistos_criado_idx").on(t.criadoEm)]);

export const whatsappAtendimentoContagem = pgTable("whatsapp_atendimento_contagem", {
  chave: varchar("chave", { length: 80 }).primaryKey(),
  total: integer("total").default(0).notNull(),
  primeiraEm: timestamp("primeira_em", { withTimezone: true }).defaultNow().notNull(),
  ultimaEm: timestamp("ultima_em", { withTimezone: true }).defaultNow().notNull(),
});

export const SITUACOES_ATENDIMENTO = ["processando", "respondida", "fora_de_escopo", "silencio", "erro"] as const;
export type SituacaoAtendimento = (typeof SITUACOES_ATENDIMENTO)[number];

export const doloresAtendimentos = pgTable("dolores_atendimentos", {
  id: serial("id").primaryKey(),
  instancia: varchar("instancia", { length: 80 }).notNull(),
  externalId: varchar("external_id", { length: 160 }).notNull(),
  chaveNumero: varchar("chave_numero", { length: 32 }).notNull(),
  remetente: varchar("remetente", { length: 30 }),
  leadId: integer("lead_id").references(() => leads.id, { onDelete: "set null" }),
  origem: varchar("origem", { length: 8 }).$type<"texto" | "audio">().default("texto").notNull(),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
  enviadaEm: timestamp("enviada_em", { withTimezone: true }),
  pergunta: varchar("pergunta", { length: 500 }),
  situacao: varchar("situacao", { length: 16 }).$type<SituacaoAtendimento>().default("processando").notNull(),
  motivo: varchar("motivo", { length: 200 }),
  resposta: varchar("resposta", { length: 800 }),
  respondidaEm: timestamp("respondida_em", { withTimezone: true }),
  voltas: smallint("voltas").default(0).notNull(),
  tokensEntrada: integer("tokens_entrada").default(0).notNull(),
  tokensSaida: integer("tokens_saida").default(0).notNull(),
  reservaEntrada: integer("reserva_entrada").default(0).notNull(),
  reservaSaida: integer("reserva_saida").default(0).notNull(),
  reservaAte: timestamp("reserva_ate", { withTimezone: true }),
}, t => [
  uniqueIndex("dolores_atendimentos_externa_uidx").on(t.instancia, t.externalId),
  uniqueIndex("dolores_atendimentos_um_por_numero").on(t.chaveNumero).where(sql`${t.situacao} = 'processando'`),
  index("dolores_atendimentos_reserva_idx").on(t.reservaAte).where(sql`${t.reservaAte} IS NOT NULL`),
  index("dolores_atendimentos_criado_idx").on(t.criadoEm),
]);
export type DoloresAtendimento = typeof doloresAtendimentos.$inferSelect;

// ── EPIC-026 C2 (migração 0136_whatsapp_recebimento.sql): nenhuma mensagem some sem registro ──

/** Diagnóstico do recebimento, sem conteúdo: contador por hora (UTC) × evento × destino × motivo × forma do endereço. 7 dias. */
export const whatsappRecebimentoContagem = pgTable("whatsapp_recebimento_contagem", {
  hora: varchar("hora", { length: 13 }).notNull(),
  evento: varchar("evento", { length: 40 }).notNull(),
  destino: varchar("destino", { length: 24 }).notNull(),
  motivo: varchar("motivo", { length: 60 }).default("").notNull(),
  endereco: varchar("endereco", { length: 12 }).default("").notNull(),
  total: integer("total").default(0).notNull(),
  ultimaEm: timestamp("ultima_em", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.hora, t.evento, t.destino, t.motivo, t.endereco] })]);

// ── EPIC-026 C6 (migração 0138_atendimento_modo_conversa.sql): "Assumir (humano)" / "Devolver para a Dolores" ──

export const MODOS_ATENDIMENTO = ["humano", "dolores"] as const;
export type ModoAtendimento = (typeof MODOS_ATENDIMENTO)[number];

/** Quem atende a conversa (instância + resumo HMAC do número). "humano": calada sem prazo; "dolores": devolvida em `alteradoEm`. */
export const whatsappAtendimentoModo = pgTable("whatsapp_atendimento_modo", {
  id: serial("id").primaryKey(),
  instancia: varchar("instancia", { length: 80 }).notNull(),
  chaveNumero: varchar("chave_numero", { length: 32 }).notNull(),
  leadId: integer("lead_id").references(() => leads.id, { onDelete: "set null" }),
  modo: varchar("modo", { length: 8 }).$type<ModoAtendimento>().notNull(),
  alteradoEm: timestamp("alterado_em", { withTimezone: true }).defaultNow().notNull(),
  alteradoPor: integer("alterado_por").references(() => users.id, { onDelete: "set null" }),
}, t => [
  uniqueIndex("whatsapp_atendimento_modo_conversa_uidx").on(t.instancia, t.chaveNumero),
  index("whatsapp_atendimento_modo_chave_idx").on(t.chaveNumero),
]);
export type WhatsappAtendimentoModo = typeof whatsappAtendimentoModo.$inferSelect;

/** O número real de um endereço "@lid" (aprendido do aviso ou consultado na Evolution). Nunca serve para comando. */
export const whatsappLidNumeros = pgTable("whatsapp_lid_numeros", {
  instancia: varchar("instancia", { length: 80 }).notNull(),
  lid: varchar("lid", { length: 40 }).notNull(),
  numero: varchar("numero", { length: 20 }).notNull(),
  /** "aviso" (confirmado), "evolution" (provável) ou "nao_resolvido" (consulta sem resultado; número vazio; vale 10 min). */
  origem: varchar("origem", { length: 16 }).default("aviso").notNull(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.instancia, t.lid] })]);

// ── EPIC-025 E13 (migração 0177_dolores_contatos_novos.sql): contatos novos e vínculo do telefone por nome completo + CPF ──

export const SITUACOES_CONTATO_NOVO = ["conversando", "vinculado", "passado", "bloqueado"] as const;
export type SituacaoContatoNovo = (typeof SITUACOES_CONTATO_NOVO)[number];

/** Um por número (resumo HMAC). Guarda o que a Dolores colheu do contato novo e as tentativas de identificação (nunca o CPF). */
export const doloresContatosNovos = pgTable("dolores_contatos_novos", {
  id: serial("id").primaryKey(),
  chaveNumero: varchar("chave_numero", { length: 32 }).notNull(),
  remetente: varchar("remetente", { length: 30 }),
  situacao: varchar("situacao", { length: 12 }).$type<SituacaoContatoNovo>().default("conversando").notNull(),
  nome: varchar("nome", { length: 160 }),
  interesse: varchar("interesse", { length: 20 }),
  cidade: varchar("cidade", { length: 120 }),
  renda: varchar("renda", { length: 60 }),
  fgts: varchar("fgts", { length: 10 }),
  leadId: integer("lead_id").references(() => leads.id, { onDelete: "set null" }),
  tentativas: smallint("tentativas").default(0).notNull(),
  tentativasDesde: timestamp("tentativas_desde", { withTimezone: true }),
  campanhaId: integer("campanha_id"),
  motivoPassagem: varchar("motivo_passagem", { length: 200 }),
  passadoEm: timestamp("passado_em", { withTimezone: true }),
  resumoEnviado: boolean("resumo_enviado"),
  // tentativas do resumo ao dono (a da passagem + as do cron) e a hora da última (vaga de 10 min contra envio em dobro)
  resumoTentativas: smallint("resumo_tentativas").default(0).notNull(),
  resumoTentadoEm: timestamp("resumo_tentado_em", { withTimezone: true }),
  // troca de telefone esperando o "pode" do dono (decisão de 03/12): o número novo, o lead, o telefone dele na hora e o item da fila
  trocaLeadId: integer("troca_lead_id").references(() => leads.id, { onDelete: "set null" }),
  trocaNumero: varchar("troca_numero", { length: 20 }),
  trocaTelefoneAtual: varchar("troca_telefone_atual", { length: 20 }),
  trocaAprovacaoId: integer("troca_aprovacao_id"),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).defaultNow().notNull(),
}, t => [uniqueIndex("dolores_contatos_novos_numero_uidx").on(t.chaveNumero)]);
export type DoloresContatoNovo = typeof doloresContatosNovos.$inferSelect;

/**
 * Cada vínculo (ou troca) de telefone feito pela Dolores depois de conferir nome completo + CPF: o telefone ANTERIOR fica aqui para
 * desfazer (decisão 2 do dono). Só no banco — nunca em log, auditoria ou tela de terceiros.
 */
export const doloresVinculosTelefone = pgTable("dolores_vinculos_telefone", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  chaveNumero: varchar("chave_numero", { length: 32 }).notNull(),
  telefoneAnterior: varchar("telefone_anterior", { length: 20 }),
  telefoneNovo: varchar("telefone_novo", { length: 20 }).notNull(),
  origem: varchar("origem", { length: 24 }).default("dolores_contato_novo").notNull(),
  avisoEnviado: boolean("aviso_enviado"),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
  desfeitoEm: timestamp("desfeito_em", { withTimezone: true }),
  desfeitoPor: integer("desfeito_por").references(() => users.id, { onDelete: "set null" }),
}, t => [index("dolores_vinculos_telefone_lead_idx").on(t.leadId)]);
export type DoloresVinculoTelefone = typeof doloresVinculosTelefone.$inferSelect;
