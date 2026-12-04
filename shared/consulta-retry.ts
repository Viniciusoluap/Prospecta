// EPIC-033 S-7c (NOVO-5): regra de "tentar de novo" das consultas do react-query.
// Acesso negado (FORBIDDEN) e registro inexistente (NOT_FOUND) não mudam numa segunda tentativa: repetir só atrasa a
// mensagem "não encontrada" (antes, 7 a 20 s em "Carregando..."). Os demais erros (rede, servidor) ainda tentam de novo.

const ERROS_SEM_NOVA_TENTATIVA: ReadonlySet<string> = new Set(["FORBIDDEN", "NOT_FOUND"]);

/** Máximo de novas tentativas para os demais erros (o padrão do react-query é 3). */
export const MAX_NOVAS_TENTATIVAS = 2;

/** Para a opção `retry` do useQuery: não repete acesso negado nem registro inexistente. */
export function repetirSalvoAcessoNegado(tentativas: number, erro: unknown): boolean {
  const codigo = (erro as { data?: { code?: unknown } | null } | null | undefined)?.data?.code;
  if (typeof codigo === "string" && ERROS_SEM_NOVA_TENTATIVA.has(codigo)) return false;
  return tentativas < MAX_NOVAS_TENTATIVAS;
}
