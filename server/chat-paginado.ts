// EPIC-033 S-4 (C2/C3): chats que "perdiam" mensagens novas. As consultas pegavam as N PRIMEIRAS mensagens (ordem crescente
// + limite), então, passada a N-ésima, o que chegava depois não aparecia. Agora a página é sempre a das N MAIS RECENTES
// (ordem decrescente + limite) devolvida em ordem de leitura (crescente), com um cursor para "carregar anteriores".
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { portalChatMessages, type PortalChatMessage } from "../drizzle/schema.js";
import { getDb } from "./db.js";

/** Tamanho padrão da página do chat (o mesmo número que antes era o teto da conversa inteira). */
export const PAGINA_CHAT = 100;

/** Entrada comum: `antesDe` é o id da mensagem mais antiga já carregada na tela ("carregar anteriores"). */
export const entradaPaginaChat = z.object({
  antesDe: z.number().int().positive().optional(),
  limite: z.number().int().min(1).max(200).optional(),
});
export type EntradaPaginaChat = z.infer<typeof entradaPaginaChat>;

export type PaginaChat<T> = { mensagens: T[]; temAnteriores: boolean };

/**
 * Recebe as linhas em ordem DECRESCENTE (a consulta pede `limite + 1` para saber se há mais) e devolve a página em ordem de
 * leitura (crescente) e se existem mensagens anteriores a ela.
 */
export function paginaDoChat<T>(linhasDecrescentes: T[], limite: number): PaginaChat<T> {
  const temAnteriores = linhasDecrescentes.length > limite;
  return { mensagens: linhasDecrescentes.slice(0, limite).reverse(), temAnteriores };
}

/**
 * Condição "mensagem anterior à de id X" no chat do portal: compara (created_at, id) com a da mensagem do cursor, lida no
 * próprio banco (sem passar a data pelo JavaScript, que perderia os microssegundos). Cursor de outro cliente: o filtro por
 * lead da consulta principal continua valendo, então nunca traz mensagem alheia.
 */
function anteriorA(antesDe: number): SQL {
  return sql`(${portalChatMessages.createdAt}, ${portalChatMessages.id}) < (SELECT c.created_at, c.id FROM portal_chat_messages c WHERE c.id = ${antesDe})`;
}

/** Página de mensagens do chat do portal de UM cliente (lead): as mais recentes, ou as anteriores ao cursor. */
export async function paginaChatDoPortal(leadId: number, entrada: EntradaPaginaChat = {}): Promise<PaginaChat<PortalChatMessage>> {
  const limite = entrada.limite ?? PAGINA_CHAT;
  const linhas = await getDb()
    .select()
    .from(portalChatMessages)
    .where(and(eq(portalChatMessages.leadId, leadId), entrada.antesDe ? anteriorA(entrada.antesDe) : undefined))
    .orderBy(desc(portalChatMessages.createdAt), desc(portalChatMessages.id))
    .limit(limite + 1);
  return paginaDoChat(linhas, limite);
}
