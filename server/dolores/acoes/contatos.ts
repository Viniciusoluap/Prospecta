// EPIC-025 E13 (decisão do dono de 03/12/2026: "Troca só com o seu pode") — trocar o telefone de um cadastro pelo número que se
// identificou com nome completo + CPF. Só o SISTEMA propõe (server/dolores/contatos-novos.ts, depois da conferência por código): o
// modelo nunca recebe esta função como ferramenta (`soDoSistema`) e o `preparar` recusa sempre. Executa com o "pode" do dono (nível
// "registro", shared/dolores/confirmacao.ts); recusa → conversa com a equipe.
import { z } from "zod";
import { RecusaAcao, type ContextoAcao, type Preparo, type ResultadoAcao } from "./comum.js";

export const entradaTrocarTelefone = z.object({}).strict();
export const entradaTrocaAprovada = z.object({
  estadoId: z.number().int().positive(), leadId: z.number().int().positive(),
  finalNovo: z.string().regex(/^\d{4}$/), finalAtual: z.string().regex(/^\d{1,4}$/),
}).strict();

export async function prepararTrocarTelefone(): Promise<Preparo> {
  throw new RecusaAcao("A troca de telefone de cliente só é proposta pelo sistema, depois de conferir nome completo e CPF; nada foi posto na fila.");
}

export async function executarTrocaAprovadaAcao(args: z.infer<typeof entradaTrocaAprovada>, ctx: ContextoAcao): Promise<ResultadoAcao> {
  const { executarTrocaAprovada } = await import("../contatos-novos.js");
  return executarTrocaAprovada(args, ctx);
}

export async function aoRecusarTroca(argumentos: unknown): Promise<void> {
  const { recusarTroca } = await import("../contatos-novos.js");
  await recusarTroca(argumentos);
}
