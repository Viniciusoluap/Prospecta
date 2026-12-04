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
import { frasesDoNome, frasesDoNomeNasPalavras, nomeCitadoSemEmpate, nomeNasPalavrasDoDono, textoNasPalavrasDoDono, tokensDoNomeDeCadastro } from "../../shared/dolores/edicao.js";
import { palavrasDeConteudo } from "../../shared/dolores/memoria-longa.js";
import { getAssignableUsers } from "../db.js";
import { bancoDaLeitura, emTransacaoSomenteLeitura } from "./somente-leitura.js";
import { clientesPelasPalavras } from "./ordem-direta.js";

type Args = Record<string, unknown>;
const id = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);

async function nomeDoCliente(leadId: number): Promise<string | null> {
  const [l] = await bancoDaLeitura().select({ name: leads.name, deletedAt: leads.deletedAt }).from(leads).where(eq(leads.id, leadId)).limit(1);
  return l && !l.deletedAt ? l.name : null;
}
/** Teto de obras conferidas no empate (acima disso, na dúvida, o aviso fica). */
const MAX_OBRAS_CONFERIDAS = 5_000;
type Equipe = ReadonlyArray<{ name: string | null }>;

/**
 * QA E14 (portão de 04/12): o cliente foi NOMEADO pelo dono SEM EMPATE — a forma citada ("Jefferson", "Jefferson Alves", "D anne")
 * não serve também para outro cliente ativo nem para alguém da equipe (vocativo "Yann, …" nunca aponta o cliente "Yann Silva"). Com dois
 * Jeffersons no CRM e o dono dizendo só "Jefferson", o modelo pode ter escolhido pelo que LEU: o aviso fica. Mesmo critério de
 * empate da E11 (`provarCliente`): lista cortada pelo teto = ambíguo.
 */
async function clienteNomeado(leadId: number, textos: readonly string[], equipe: Equipe): Promise<boolean> {
  const nome = await nomeDoCliente(leadId);
  if (!nome || !nomeNasPalavrasDoDono(nome, textos)) return false;
  const ts = tokensDoNomeDeCadastro(nome);
  // toda forma citada contém o 1º token (ou, se ele é curto, o 2º): basta buscar os outros cadastros por ele
  const palavra = ts[0] && ts[0].length >= 3 ? ts[0] : ts[1];
  if (!palavra) return false;
  const { clientes, cortado } = await clientesPelasPalavras([palavra]);
  if (cortado) return false;
  const outros = [...clientes.filter(c => c.id !== leadId).map(c => c.nome), ...equipe.map(u => u.name)];
  return nomeCitadoSemEmpate(nome, outros, textos);
}

/**
 * QA E14 (portão de 04/12): a obra foi NOMEADA pelo dono? Título de obra costuma começar por palavra comum ("Casa Ana", "Obra
 * encerrada", "Reforma …"): o primeiro token sozinho NUNCA prova (o dono escrever "obra" ou "casa" não aponta obra nenhuma). Vale (a) o
 * título com ao menos duas palavras citadas e sem empate com outra obra, ou (b) o cliente da obra nomeado sem empate, quando ele tem
 * uma obra só.
 */
async function obraNomeada(obraId: number, textos: readonly string[], equipe: Equipe): Promise<boolean> {
  const [o] = await bancoDaLeitura().select({ title: constructionProjects.title, leadId: constructionProjects.leadId }).from(constructionProjects).where(eq(constructionProjects.id, obraId)).limit(1);
  if (!o) return false;
  const citadas = frasesDoNomeNasPalavras(o.title, textos).filter(f => f.includes(" "));
  if (citadas.length) {
    const todas = await bancoDaLeitura().select({ id: constructionProjects.id, title: constructionProjects.title }).from(constructionProjects).limit(MAX_OBRAS_CONFERIDAS + 1);
    if (todas.length <= MAX_OBRAS_CONFERIDAS) {
      const outras = todas.filter(x => x.id !== obraId).map(x => x.title);
      const dasOutras = new Set(outras.flatMap(t => frasesDoNome(t)));
      if (citadas.some(f => !dasOutras.has(f))) return true;
    }
  }
  if (o.leadId) {
    const doCliente = await bancoDaLeitura().select({ id: constructionProjects.id }).from(constructionProjects).where(eq(constructionProjects.leadId, o.leadId)).limit(2);
    if (doCliente.length === 1 && (await clienteNomeado(o.leadId, textos, equipe))) return true;
  }
  return false;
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
      const equipe = await getAssignableUsers(bancoDaLeitura());
      switch (funcao) {
        case "criar_tarefa": {
          if (!(await responsavelNomeado(a.responsavel, textos))) return false;
          if (!textoDoDonoOk(a.titulo, textos) || !textoDoDonoOk(a.descricao, textos)) return false;
          const v = a.vinculo as Args | undefined;
          if (!v) return true;
          const vid = id(v.id);
          if (!vid) return false;
          return v.tipo === "cliente" ? clienteNomeado(vid, textos, equipe) : v.tipo === "obra" ? obraNomeada(vid, textos, equipe) : false;
        }
        case "registrar_acompanhamento": {
          const lid = id(a.leadId);
          return !!lid && textoDoDonoOk(a.texto, textos) && (await clienteNomeado(lid, textos, equipe));
        }
        case "editar_tarefa": {
          const ids = Array.isArray(a.tarefaIds) ? a.tarefaIds.map(id).filter((x): x is number => x !== null) : [];
          if (!ids.length) return false;
          const linhas = await bancoDaLeitura().select({ id: tasks.id, title: tasks.title, relatedType: tasks.relatedType, relatedId: tasks.relatedId })
            .from(tasks).where(inArray(tasks.id, ids));
          if (linhas.length !== new Set(ids).size) return false;
          for (const t of linhas) {
            // a tarefa é "dele" quando ele nomeou o cliente/obra dela ou disse o título dela
            const ligado = t.relatedId && t.relatedType === "lead" ? await clienteNomeado(t.relatedId, textos, equipe)
              : t.relatedId && t.relatedType === "obra" ? await obraNomeada(t.relatedId, textos, equipe) : false;
            if (!ligado && !todoNasPalavrasDoDono(t.title, textos)) return false;
          }
          return true;
        }
        case "editar_cliente": {
          const lid = id(a.clienteId);
          return !!lid && (await clienteNomeado(lid, textos, equipe));
        }
        case "editar_obra": {
          const oid = id(a.obraId);
          return !!oid && (await obraNomeada(oid, textos, equipe));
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
