// EPIC-033 S-6b (E5) — o responsável de uma tarefa corresponde a um usuário ATIVO?
// A tarefa guarda o nome do responsável (texto) e, desde a migração 0181, também o id. Tarefa antiga (só nome) cujo nome não casa
// com nenhum usuário ativo não recebe a cobrança automática da Dolores (tarefa ligada a cliente vai ao responsável do cartão do CRM) e fica fora dos filtros por responsável: a tela avisa para corrigir.
// Mesma comparação de nome da cobrança (sem acento, minúsculas, espaços simples). Nada aqui altera dado.
import { nomeComparavel } from "./dolores/grupos.js";
import { responsavelDaTarefa } from "./dolores/regras.js";

export type UsuarioAtivo = { id: number; name: string | null };

/** true = a tela deve avisar que o responsável não é nenhum usuário ativo (nome sem cadastro, ambíguo, usuário inativo ou vazio). */
export function responsavelSemUsuario(t: { assignedTo: string | null; assignedUserId?: number | null }, ativos: readonly UsuarioAtivo[]): boolean {
  if (t.assignedUserId) return !ativos.some(u => u.id === t.assignedUserId);
  const k = nomeComparavel(responsavelDaTarefa(t.assignedTo));
  if (!k || k === "sem responsavel") return true;
  return ativos.filter(u => nomeComparavel(u.name) === k).length !== 1;
}
