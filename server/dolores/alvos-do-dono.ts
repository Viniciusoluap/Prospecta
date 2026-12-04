// EPIC-025 E14 (decisão do dono de 04/12/2026, "B. Executar de primeira") — o ALVO do pedido foi nomeado pelo dono?
//
// Antes, qualquer pedido feito depois de a Dolores ler algo (histórico, consulta) ia para a fila com o aviso de contaminação, mesmo
// quando o dono tinha DIGITADO o nome do cliente e do responsável ("tarefa do alvará pro Yann, do Jefferson e da D anne"): a leitura
// só achou o cadastro dos nomes que ELE disse. Regra nova: quando os alvos aparecem nas palavras que o dono digitou nesta conversa
// (normalizado, palavra inteira — shared/dolores/edicao.ts), o pedido vale como ordem dele: vai para a fila com UM "pode", curto,
// sem o aviso. Alvo que veio só do que ela leu (nome que o dono nunca escreveu) continua com o aviso.
//
// Tudo por CÓDIGO, sobre o cadastro lido aqui (somente leitura) e as palavras do dono montadas por cerebro.ts (mensagens dele digitadas,
// sem colagem, sem anexo, sem encaminhada). Nunca pelo modelo, nunca por texto lido. Isto só tira o AVISO: nada executa sem o "pode".
import { eq, inArray } from "drizzle-orm";
import { constructionProjects, leads, tasks } from "../../drizzle/schema.js";
import { nomeNasPalavrasDoDono, textoNasPalavrasDoDono } from "../../shared/dolores/edicao.js";
import { palavrasDeConteudo } from "../../shared/dolores/memoria-longa.js";
import { getAssignableUsers } from "../db.js";
import { bancoDaLeitura, emTransacaoSomenteLeitura } from "./somente-leitura.js";

type Args = Record<string, unknown>;
const id = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);

async function nomeDoCliente(leadId: number): Promise<string | null> {
  const [l] = await bancoDaLeitura().select({ name: leads.name, deletedAt: leads.deletedAt }).from(leads).where(eq(leads.id, leadId)).limit(1);
  return l && !l.deletedAt ? l.name : null;
}
async function tituloDaObra(obraId: number): Promise<string | null> {
  const [o] = await bancoDaLeitura().select({ title: constructionProjects.title }).from(constructionProjects).where(eq(constructionProjects.id, obraId)).limit(1);
  return o?.title ?? null;
}
/** O responsável que o modelo passou é alguém da equipe que o dono NOMEOU (nome do cadastro ou o próprio texto nas palavras dele). */
async function responsavelNomeado(nome: unknown, textos: readonly string[]): Promise<boolean> {
  if (typeof nome !== "string" || !nome.trim()) return false;
  if (!textoNasPalavrasDoDono(nome, textos)) {
    const todos = await getAssignableUsers(bancoDaLeitura());
    const n = nome.trim().toLowerCase();
    const u = todos.filter(x => x.name?.trim().toLowerCase() === n);
    if (u.length !== 1 || !nomeNasPalavrasDoDono(u[0].name, textos)) return false;
  }
  return true;
}
/**
 * O texto livre (título, descrição, anotação) saiu INTEIRO das palavras do dono: toda palavra de conteúdo dele (4+ letras) aparece no
 * que ele digitou. Mais estrito que a conferência de "veio das palavras dele" das lembranças (metade): aqui o que está em jogo é tirar
 * o aviso, então título inventado a partir do que foi lido ("Ligar para a Maria" depois de "cria aquela tarefa") mantém o aviso.
 */
function todoNasPalavrasDoDono(t: string, textos: readonly string[]): boolean {
  const conteudo = palavrasDeConteudo(t);
  if (!conteudo.length) return false;
  const doDono = new Set(textos.flatMap(palavrasDeConteudo));
  return conteudo.every(p => doDono.has(p));
}
const textoDoDonoOk = (t: unknown, textos: readonly string[]) => typeof t !== "string" || !t.trim() || todoNasPalavrasDoDono(t, textos);

/**
 * true = todos os alvos do pedido (cliente, obra, responsável, tarefas) e o texto livre saíram das palavras do dono. false = ao menos um
 * veio só do que foi lido (fica o aviso). Função fora da lista abaixo → false (o aviso de sempre).
 */
export async function alvosNomeadosPeloDono(funcao: string, args: unknown, textos: readonly string[]): Promise<boolean> {
  if (!textos.length || !args || typeof args !== "object") return false;
  const a = args as Args;
  try {
    return await emTransacaoSomenteLeitura(async () => {
      switch (funcao) {
        case "criar_tarefa": {
          if (!(await responsavelNomeado(a.responsavel, textos))) return false;
          if (!textoDoDonoOk(a.titulo, textos) || !textoDoDonoOk(a.descricao, textos)) return false;
          const v = a.vinculo as Args | undefined;
          if (!v) return true;
          const vid = id(v.id);
          if (!vid) return false;
          const nome = v.tipo === "cliente" ? await nomeDoCliente(vid) : v.tipo === "obra" ? await tituloDaObra(vid) : null;
          return nomeNasPalavrasDoDono(nome, textos);
        }
        case "registrar_acompanhamento": {
          const lid = id(a.leadId);
          return !!lid && textoDoDonoOk(a.texto, textos) && nomeNasPalavrasDoDono(await nomeDoCliente(lid), textos);
        }
        case "editar_tarefa": {
          const ids = Array.isArray(a.tarefaIds) ? a.tarefaIds.map(id).filter((x): x is number => x !== null) : [];
          if (!ids.length) return false;
          const linhas = await bancoDaLeitura().select({ id: tasks.id, title: tasks.title, relatedType: tasks.relatedType, relatedId: tasks.relatedId })
            .from(tasks).where(inArray(tasks.id, ids));
          if (linhas.length !== new Set(ids).size) return false;
          for (const t of linhas) {
            // a tarefa é "dele" quando ele nomeou o cliente/obra dela ou disse o título dela
            const ligado = t.relatedId && t.relatedType === "lead" ? await nomeDoCliente(t.relatedId)
              : t.relatedId && t.relatedType === "obra" ? await tituloDaObra(t.relatedId) : null;
            if (!nomeNasPalavrasDoDono(ligado, textos) && !todoNasPalavrasDoDono(t.title, textos)) return false;
          }
          return true;
        }
        case "editar_cliente": {
          const lid = id(a.clienteId);
          return !!lid && nomeNasPalavrasDoDono(await nomeDoCliente(lid), textos);
        }
        case "editar_obra": {
          const oid = id(a.obraId);
          return !!oid && nomeNasPalavrasDoDono(await tituloDaObra(oid), textos);
        }
        case "desfazer_alteracao":
          // o alvo é a última alteração feita pela própria Dolores, escolhida por código (nada vem da leitura)
          return true;
        default:
          return false;
      }
    });
  } catch {
    return false; // na dúvida, fica o aviso
  }
}
