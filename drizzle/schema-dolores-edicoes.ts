// 04/12/2026 — EPIC-025 E14: auditoria das edições da Dolores (migração 0182_dolores_edicoes.sql). Tabela nova, em arquivo próprio:
// nenhuma tabela anterior foi alterada. Quem grava e lê é server/dolores/edicoes.ts (valor anterior e novo, para desfazer).
import { check, index, integer, jsonb, pgTable, serial, timestamp, varchar } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const ENTIDADES_EDITAVEIS = ["tarefa", "cliente", "obra", "etapa"] as const;
export type EntidadeEditavel = (typeof ENTIDADES_EDITAVEIS)[number];

export const doloresEdicoes = pgTable("dolores_edicoes", {
  id: serial("id").primaryKey(),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
  lote: varchar("lote", { length: 40 }).notNull(),
  aprovacaoId: integer("aprovacao_id"),
  mensagemId: integer("mensagem_id"),
  funcao: varchar("funcao", { length: 40 }).notNull(),
  entidade: varchar("entidade", { length: 20 }).$type<EntidadeEditavel>().notNull(),
  registroId: integer("registro_id").notNull(),
  campo: varchar("campo", { length: 40 }).notNull(),
  valorAnterior: jsonb("valor_anterior"),
  valorNovo: jsonb("valor_novo"),
  desfeitaEm: timestamp("desfeita_em", { withTimezone: true }),
  desfeitaPorAprovacaoId: integer("desfeita_por_aprovacao_id"),
}, t => [
  index("dolores_edicoes_lote_idx").on(t.lote),
  index("dolores_edicoes_criado_idx").on(t.criadoEm),
  index("dolores_edicoes_registro_idx").on(t.entidade, t.registroId),
  check("dolores_edicoes_entidade_chk", sql`${t.entidade} IN ('tarefa', 'cliente', 'obra', 'etapa')`),
]);
