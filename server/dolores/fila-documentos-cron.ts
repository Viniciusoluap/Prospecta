// EPIC-033 S-6a — a fila dos documentos dos grupos (classificação da etapa 4 e leitura de notas de obra da etapa 5) anda
// sozinha nos crons da Dolores que já existem, sem cron novo e sem botão novo (regra do dono: "sem tarefa manual quando o
// sistema pode fazer"). Roda DEPOIS de todo o trabalho que o cron já fazia, só com o tempo que sobra, pelas MESMAS funções do
// botão da tela e do webhook (`classificarPendentes` / `lerNotasPendentes`): classificação ligada, pausa por falha, interruptor
// da IA, chave, modelo da função, teto do dia e do grupo, limite/orçamento mensal com a folga dos comandos do dono e uma por vez
// continuam conferidos lá, um documento por vez. Não envia nada a ninguém. Nunca lança; o log não leva dado pessoal.
import { MINIMO_PARA_CLASSIFICAR_MS, classificarPendentes, type CredencialClassificacao } from "./classificacao.js";
import { erroParaLog } from "./erro-seguro.js";
import { lerConfigGrupos } from "./grupos.js";
import { MINIMO_PARA_LER_NOTA_MS, lerNotasPendentes } from "./notas-obra.js";

/** Teto de itens olhados por execução (o prazo é quem limita de verdade: cada um precisa de 30–38 s livres para começar). */
export const MAXIMO_CLASSIFICACOES_CRON = 10;
export const MAXIMO_NOTAS_CRON = 5;

export type DepsFilaCron = {
  relogio?: () => number;
  agora?: Date;
  credencialDaClassificacao?: () => Promise<CredencialClassificacao>;
  credencialDaNota?: () => Promise<CredencialClassificacao>;
};

export type ResultadoFilaCron = { situacao: "ok" | "sem-tempo" | "desligada" | "erro"; classificacao?: Record<string, number>; notas?: Record<string, number> };

/**
 * Esvazia a fila com o que sobrar até `prazoFinal`. Ordem alternada pela hora (par: classificação primeiro; ímpar: notas
 * primeiro) para uma fila não deixar a outra sem vez enquanto houver acúmulo; cada uma só começa com o prazo mínimo dela.
 */
export async function filaDeDocumentosNoCron(prazoFinal: number, deps: DepsFilaCron = {}): Promise<ResultadoFilaCron> {
  const relogio = deps.relogio ?? Date.now;
  if (prazoFinal - relogio() < MINIMO_PARA_CLASSIFICAR_MS) return { situacao: "sem-tempo" };
  try {
    // atalho barato: com a classificação desligada nada anda (as funções de baixo conferem de novo, documento a documento)
    if (!(await lerConfigGrupos()).classificacaoLigada) return { situacao: "desligada" };
    let { credencialDaClassificacao, credencialDaNota } = deps;
    if (!credencialDaClassificacao || !credencialDaNota) {
      const w = await import("./whatsapp.js");
      credencialDaClassificacao ??= () => w.credencialDaClassificacao();
      credencialDaNota ??= w.credencialDaLeituraDeNota;
    }
    const classificar = async () => {
      if (prazoFinal - relogio() < MINIMO_PARA_CLASSIFICAR_MS) return undefined;
      return classificarPendentes({ maximo: MAXIMO_CLASSIFICACOES_CRON, prazoFinal, relogio, obterCredencial: credencialDaClassificacao!, canal: "cron" });
    };
    const lerNotas = async () => {
      if (prazoFinal - relogio() < MINIMO_PARA_LER_NOTA_MS) return undefined;
      return lerNotasPendentes({ maximo: MAXIMO_NOTAS_CRON, prazoFinal, relogio, obterCredencial: credencialDaNota!, canal: "cron" });
    };
    const notasPrimeiro = (deps.agora ?? new Date()).getUTCHours() % 2 === 1;
    let classificacao: Record<string, number> | undefined;
    let notas: Record<string, number> | undefined;
    if (notasPrimeiro) { notas = await lerNotas(); classificacao = await classificar(); }
    else { classificacao = await classificar(); notas = await lerNotas(); }
    return { situacao: "ok", ...(classificacao ? { classificacao } : {}), ...(notas ? { notas } : {}) };
  } catch (e) {
    console.error("[dolores/fila-documentos-cron] falha ao andar a fila dos documentos", erroParaLog(e));
    return { situacao: "erro" };
  }
}
