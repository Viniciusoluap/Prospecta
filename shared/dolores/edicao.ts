// EPIC-025 E14 (decisão do dono de 04/12/2026) — regras PURAS das edições da Dolores, das datas faladas e dos textos curtos.
// "A. Respostas curtas e naturais", "B. Executar de primeira" e "C. Editar o que já existe, com autorização".
//
// O que vale aqui (nunca pelo prompt): a LISTA PERMITIDA de campos por entidade (o servidor recusa qualquer outro, em
// server/dolores/edicoes.ts), a conferência de que um alvo foi NOMEADO pelo dono (nome que aparece nas palavras que ELE digitou) e a
// conta da data falada ("segunda-feira" = a próxima segunda no fuso de Imperatriz). Sem banco, sem rede.
import { FUSO } from "./formato.js";
import { normalizarNome } from "./grupos-tipo.js";

// ── C. Lista permitida (o que a tela de hoje edita, sem efeito colateral fora do próprio registro) ──

/**
 * Campos que a Dolores pode editar, por entidade. Levantados das telas de hoje (server/routers.ts):
 * - tarefa: `tasks.update` (título, responsável, situação, prioridade, prazo);
 * - cliente: `leads.update` — só os campos sem efeito colateral (nome, e-mail, temperatura, data de retorno, observações).
 *   Endereço/cidade (propagam para avaliações), etapa do funil (máquina do pipeline), valores (financiamento/VGV), CPF, telefone
 *   (troca própria da E13), responsável/corretor e consentimento LGPD ficam FORA;
 * - obra: `construction.updateProject` (título, previsão de término, situação com a mesma validação, observações);
 * - etapa: `construction.updateStage` (situação, início, fim, observações).
 * Senhas, chaves, tokens, permissões/papéis de usuário, integrações e interruptores da Dolores não estão em nenhuma entidade.
 */
export const CAMPOS_EDITAVEIS = {
  tarefa: ["titulo", "prazo", "responsavel", "situacao", "prioridade"],
  cliente: ["nome", "email", "temperatura", "retorno", "observacoes"],
  obra: ["titulo", "previsaoTermino", "situacao", "observacoes"],
  etapa: ["situacao", "inicio", "fim", "observacoes"],
} as const;
export type EntidadeEdicao = keyof typeof CAMPOS_EDITAVEIS;
export const ENTIDADES_EDICAO = Object.keys(CAMPOS_EDITAVEIS) as EntidadeEdicao[];

/** O campo está na lista permitida daquela entidade? (o servidor confere SEMPRE antes de gravar ou desfazer) */
export function campoPermitido(entidade: string, campo: string): boolean {
  const lista = (CAMPOS_EDITAVEIS as Record<string, readonly string[]>)[entidade];
  return !!lista && lista.includes(campo);
}

/** Rótulo de gente de cada campo (vai no resumo da confirmação e na linha do "Feito"). */
export const ROTULO_CAMPO: Readonly<Record<string, string>> = {
  titulo: "título", prazo: "prazo", responsavel: "responsável", situacao: "situação", prioridade: "prioridade",
  nome: "nome", email: "e-mail", temperatura: "temperatura", retorno: "data de retorno", observacoes: "observações",
  previsaoTermino: "previsão de término", inicio: "início", fim: "fim",
};

export const SITUACAO_TAREFA = { pendente: "pending", em_andamento: "in_progress", concluida: "done", cancelada: "cancelled" } as const;
export const ROTULO_SITUACAO_TAREFA: Readonly<Record<string, string>> = { pending: "pendente", in_progress: "em andamento", done: "concluída", cancelled: "cancelada" };
export const PRIORIDADE_TAREFA = { baixa: "low", media: "medium", alta: "high", critica: "critical" } as const;
export const ROTULO_PRIORIDADE: Readonly<Record<string, string>> = { low: "baixa", medium: "média", high: "alta", critical: "crítica" };
export const SITUACAO_ETAPA = { pendente: "pending", em_andamento: "in_progress", concluida: "completed" } as const;
export const ROTULO_SITUACAO_ETAPA: Readonly<Record<string, string>> = { pending: "pendente", in_progress: "em andamento", completed: "concluída" };
export const ROTULO_TEMPERATURA: Readonly<Record<string, string>> = { cold: "frio", warm: "morno", hot: "quente", closed: "negócio fechado" };

// ── Datas faladas ("segunda-feira" → a próxima segunda, em Imperatriz) ──

const DIAS_DA_SEMANA: ReadonlyArray<readonly string[]> = [
  ["domingo"], ["segunda", "segunda feira", "seg"], ["terca", "terca feira", "ter"], ["quarta", "quarta feira", "qua"],
  ["quinta", "quinta feira", "qui"], ["sexta", "sexta feira", "sex"], ["sabado", "sab"],
];
export const NOME_DO_DIA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"] as const;

/** Hoje (AAAA-MM-DD) no fuso de Imperatriz (America/Fortaleza). */
export function hojeEmImperatriz(agora: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}
const somarDias = (iso: string, dias: number) => {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
};
const diaDaSemana = (iso: string) => { const [a, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(a, m - 1, d)).getUTCDay(); };

/**
 * Data dita em palavras → AAAA-MM-DD (dia em Imperatriz), ou null quando o código não tem certeza. Aceita: AAAA-MM-DD, DD/MM,
 * DD/MM/AAAA, "hoje", "amanhã", "depois de amanhã" e o dia da semana ("segunda", "segunda-feira", "próxima segunda", "segunda que
 * vem") = o PRÓXIMO, nunca hoje (hoje é segunda → a da semana que vem). Qualquer outra coisa → null (o servidor recusa e pede a data).
 */
export function lerDataFalada(texto: string | null | undefined, agora: Date): string | null {
  const bruto = String(texto ?? "").trim();
  if (!bruto) return null;
  const hoje = hojeEmImperatriz(agora);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(bruto);
  const valida = (a: number, m: number, d: number) => {
    const dt = new Date(Date.UTC(a, m - 1, d));
    return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : null;
  };
  if (iso) return valida(+iso[1], +iso[2], +iso[3]);
  const br = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(bruto);
  if (br) {
    const anoHoje = +hoje.slice(0, 4);
    if (br[3]) return valida(br[3].length === 2 ? 2000 + +br[3] : +br[3], +br[2], +br[1]);
    // sem ano: este ano; se já passou, o ano que vem
    const neste = valida(anoHoje, +br[2], +br[1]);
    return neste && neste < hoje ? valida(anoHoje + 1, +br[2], +br[1]) : neste;
  }
  const n = normalizarNome(bruto).replace(/^(?:na|no|pra|para|ate|dia|a|o)\s+/, "").replace(/\s+(?:que vem|da semana que vem)$/, "").replace(/^(?:proxima|proximo)\s+/, "").trim();
  if (n === "hoje") return hoje;
  if (n === "amanha") return somarDias(hoje, 1);
  if (n === "depois de amanha") return somarDias(hoje, 2);
  const alvo = DIAS_DA_SEMANA.findIndex(nomes => nomes.includes(n));
  if (alvo < 0) return null;
  const falta = ((alvo - diaDaSemana(hoje)) + 7) % 7 || 7;
  return somarDias(hoje, falta);
}

/** "segunda (07/12)" — o dia da semana e DD/MM de uma data AAAA-MM-DD (texto do sistema para a confirmação). */
export function dataCurta(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "sem data";
  const d = iso.slice(0, 10);
  return `${NOME_DO_DIA[diaDaSemana(d)]} (${d.slice(8, 10)}/${d.slice(5, 7)})`;
}

// ── B. O alvo foi NOMEADO pelo dono? (por código, sobre as palavras que ELE digitou) ──

const PARTICULAS = new Set(["da", "de", "do", "das", "dos", "e"]);

/**
 * O nome (de cadastro) aparece nas palavras digitadas pelo dono? Normalizado (sem acento, minúsculas, pontuação vira espaço) e por
 * palavra inteira: o nome completo, o primeiro nome (3+ letras) ou os dois primeiros ("D'Anne" → "d anne", que ele digitou "D anne").
 * Nome vazio, curto demais ou só partícula → false (na dúvida, não é dele).
 */
export function nomeNasPalavrasDoDono(nome: string | null | undefined, textosDoDono: readonly string[]): boolean {
  return frasesDoNomeNasPalavras(nome, textosDoDono).length > 0;
}

/** Os tokens de um nome (normalizado, sem partículas). */
export const tokensDoNomeDeCadastro = (nome: string | null | undefined) => normalizarNome(nome).split(" ").filter(t => t && !PARTICULAS.has(t));

/** As formas pelas quais um nome de cadastro pode ser citado: o nome inteiro, o primeiro nome (3+ letras) e os dois primeiros. */
export function frasesDoNome(nome: string | null | undefined): string[] {
  const ts = tokensDoNomeDeCadastro(nome);
  if (!ts.length) return [];
  const frases = new Set<string>([ts.join(" ")]);
  if (ts[0].length >= 3) frases.add(ts[0]);
  if (ts.length >= 2) frases.add(`${ts[0]} ${ts[1]}`);
  return Array.from(frases).filter(f => f.replace(/\s/g, "").length >= 3);
}

/** Quais dessas formas aparecem (palavra inteira) nas palavras do dono. */
export function frasesDoNomeNasPalavras(nome: string | null | undefined, textosDoDono: readonly string[]): string[] {
  const doDono = ` ${textosDoDono.map(t => normalizarNome(t)).join(" | ")} `;
  return frasesDoNome(nome).filter(f => doDono.includes(` ${f} `));
}

/**
 * QA E14 (portão de 04/12): o nome citado pelo dono aponta SÓ este cadastro? Há uma forma citada que nenhum outro cadastro também
 * tem ("Jefferson" com dois Jeffersons no CRM → não; "Jefferson Alves" → sim). Sem forma citada → false.
 */
export function nomeCitadoSemEmpate(nome: string | null | undefined, outros: ReadonlyArray<string | null | undefined>, textosDoDono: readonly string[]): boolean {
  const citadas = frasesDoNomeNasPalavras(nome, textosDoDono);
  if (!citadas.length) return false;
  const dosOutros = new Set(outros.flatMap(o => frasesDoNome(o)));
  return citadas.some(f => !dosOutros.has(f));
}

/** O texto que o modelo passou (ex.: o responsável "Yann") está, palavra por palavra, nas palavras do dono? */
export function textoNasPalavrasDoDono(texto: string | null | undefined, textosDoDono: readonly string[]): boolean {
  const n = normalizarNome(texto);
  if (n.replace(/\s/g, "").length < 2) return false;
  return ` ${textosDoDono.map(t => normalizarNome(t)).join(" | ")} `.includes(` ${n} `);
}

// ── A. Textos curtos (pergunta e "Feito" agrupados) ──

type ItemTexto = { funcao: string; argumentos: unknown };
const args = (i: ItemTexto) => (i.argumentos && typeof i.argumentos === "object" ? i.argumentos : {}) as Record<string, unknown>;
const listaDeNomes = (nomes: readonly string[]) => (nomes.length <= 1 ? nomes.join("") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`);

/** Prazo do item de tarefa em gente: "prazo segunda (07/12)" / "sem prazo". */
export function prazoDoItem(prazo: unknown): string {
  if (typeof prazo !== "string" || !prazo) return "sem prazo";
  return `prazo ${dataCurta(prazo)}${prazo.includes("T") ? ` às ${prazo.slice(11, 16)}` : ""}`;
}

/**
 * Várias tarefas IGUAIS (mesmo título, responsável, prazo e prioridade, sem descrição), uma por cliente: a mesma proposta em UMA
 * linha, com tudo o que será gravado (título, responsável, prazo, prioridade se não for a média, e o nome de cada cliente).
 * Outra combinação → null (vale a lista de sempre).
 */
export function linhaDeTarefasIguais(itens: readonly ItemTexto[], modo: "pergunta" | "feito"): string | null {
  if (itens.length < 2 || itens.some(i => i.funcao !== "criar_tarefa")) return null;
  const a0 = args(itens[0]);
  const chave = (a: Record<string, unknown>) => JSON.stringify([a.titulo, a.responsavel, a.prazo ?? "", a.prioridade ?? "media", a.descricao ?? ""]);
  if (itens.some(i => chave(args(i)) !== chave(a0)) || a0.descricao) return null;
  const nomes = itens.map(i => String(args(i).vinculoNome ?? "").trim());
  if (nomes.some(n => !n) || new Set(nomes).size !== nomes.length) return null;
  const prio = a0.prioridade && a0.prioridade !== "media" ? `, prioridade ${String(a0.prioridade)}` : "";
  const quem = `${String(a0.responsavel)}`;
  return modo === "pergunta"
    ? `Crio "${String(a0.titulo)}" para ${quem} em ${itens.length} clientes (${listaDeNomes(nomes)}), ${prazoDoItem(a0.prazo)}${prio}?`
    : `${itens.length} tarefas "${String(a0.titulo)}" para ${quem} (${listaDeNomes(nomes)}), ${prazoDoItem(a0.prazo)}${prio}`;
}

/** Funções de edição da E14 (a pergunta delas já é uma linha curta montada pelo servidor). */
export const FUNCOES_DE_EDICAO = ["editar_tarefa", "editar_cliente", "editar_obra", "desfazer_alteracao"] as const;
export const ehEdicao = (funcao: string) => (FUNCOES_DE_EDICAO as readonly string[]).includes(funcao);

/**
 * Intenção de EDITAR na mensagem do dono, por código (verbos de mudança): só com ela o laço oferece as ferramentas de edição ao modelo
 * (menos texto no prefixo das outras mensagens). Reforço, não barreira: nada grava sem o "pode" dele.
 */
const VERBOS_DE_EDICAO = /\b(?:mud\w*|alter\w*|edit\w*|corrig\w*|corrij\w*|atualiz\w*|troc\w*|bot(?:a|e|ar|em)|po(?:e|nha|nham)|coloc\w*|coloqu\w*|adi(?:a|e|ar|em)|adiant\w*|pass(?:a|e|ar)|desfaz\w*|desfac\w*|desfiz\w*|volt(?:a|e|ar) atras|conclu\w*|finaliz\w*|cancel\w*|reabr\w*|prazo|prorrog\w*|renome\w*)\b/;
export function intencaoDeEdicao(texto: string | null | undefined): boolean {
  return VERBOS_DE_EDICAO.test(normalizarNome(texto));
}

/**
 * Datas que o DONO disse nas palavras dele (dia da semana, hoje/amanhã/depois de amanhã, DD/MM, DD/MM/AAAA, AAAA-MM-DD), já em
 * AAAA-MM-DD. A data que o modelo propõe só vale se estiver aqui — data tirada de texto lido nunca vira prazo.
 */
export function datasDitasPeloDono(textos: readonly string[], agora: Date): Set<string> {
  const achadas = new Set<string>();
  for (const t of textos) {
    const raw = String(t ?? "");
    for (const m of Array.from(raw.matchAll(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/(?:\d{4}|\d{2}))?)\b/g))) {
      const d = lerDataFalada(m[1], agora);
      if (d) achadas.add(d);
    }
    const ts = normalizarNome(raw).split(" ").filter(Boolean);
    for (let i = 0; i < ts.length; i++) {
      for (const n of [3, 2, 1]) {
        const frase = ts.slice(i, i + n).join(" ");
        if (n === 1 && ["seg", "ter", "qua", "qui", "sex", "sab"].includes(frase)) continue; // abreviação solta é ambígua ("sex", "qua")
        const d = lerDataFalada(frase, agora);
        // Codex (PR #372): a frase inteira é consumida ("depois de amanha" não conta também o "amanha" de dentro)
        if (d) { achadas.add(d); i += n - 1; break; }
      }
    }
  }
  return achadas;
}
