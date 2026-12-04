// EPIC-025 E13 (decisão do dono de 03/12/2026) — contatos novos e vínculo do telefone por nome completo + CPF. Regras PURAS (sem
// banco, sem rede); o lado do servidor fica em server/dolores/contatos-novos.ts.
//
// - O CPF é lido do texto POR CÓDIGO (nunca pela IA). Só conta como tentativa de identificação o CPF com dígito verificador válido,
//   ou qualquer sequência no formato de CPF quando a mensagem fala em "CPF" (um telefone de 11 dígitos solto não conta).
// - O CPF digitado nunca vai ao modelo, ao registro nem à Central: `mascararCpfsNoTexto` troca cada um por "[CPF informado]".
// - O nome confere com o cadastro quando o nome COMPLETO do lead (sem acento, minúsculo, espaços simples) aparece, palavra por
//   palavra, no que a pessoa escreveu. Nunca o contrário: nada do cadastro é mostrado a quem escreve.
import { isValidCPF } from "../cpf.js";
import { normalizarNome } from "./grupos-tipo.js";

/**
 * Sequência no formato de CPF: 11 dígitos em grupos 3-3-3-2, com OU sem separadores entre os grupos (até dois de: espaço, ponto,
 * hífen, barra, vírgula, sublinhado) — 000.000.000-00, 00000000000, 000 000 000 00, 000/000/000-00, 000.000.000 00. Sem dígito
 * colado antes ou depois. Telefone não entra: só conta com DV válido ou quando a mensagem fala em CPF (`cpfsDaMensagem`).
 */
const FORMA_CPF = /(?<!\d)\d{3}[\s./\-_,]{0,2}\d{3}[\s./\-_,]{0,2}\d{3}[\s./\-_,]{0,2}\d{2}(?!\d)/g;
const FALA_EM_CPF = /\bc\.?p\.?f\b/i;
export const MARCA_CPF = "[CPF informado]";

/** Os CPFs (só dígitos) que contam como tentativa de identificação nesta mensagem, na ordem em que aparecem. */
export function cpfsDaMensagem(texto: string | null | undefined): { validos: string[]; tentativa: boolean } {
  const t = String(texto ?? "");
  const todos = Array.from(t.matchAll(FORMA_CPF), m => m[0].replace(/\D/g, ""));
  const validos = todos.filter(d => d.length === 11 && isValidCPF(d));
  const tentativa = validos.length > 0 || (todos.length > 0 && FALA_EM_CPF.test(t));
  return { validos, tentativa };
}

/** Troca por "[CPF informado]" cada CPF válido e, se a mensagem fala em CPF, toda sequência no formato de CPF. */
export function mascararCpfsNoTexto(texto: string): string {
  const fala = FALA_EM_CPF.test(texto);
  return texto.replace(FORMA_CPF, m => {
    const d = m.replace(/\D/g, "");
    return fala || (d.length === 11 && isValidCPF(d)) ? MARCA_CPF : m;
  });
}

/** O texto contém algo que `mascararCpfsNoTexto` mascararia? */
export const temCpfNoTexto = (texto: string | null | undefined) => !!texto && mascararCpfsNoTexto(texto) !== texto;

/** Palavras de ligação que não contam no nome ("de", "da"…). */
const LIGACAO = new Set(["de", "da", "do", "das", "dos", "e"]);
/** Palavras que podem ficar COLADAS ao nome sem mudar a identidade ("sou Karine…", "…Souza cpf"). Qualquer outra palavra vizinha é nome a mais. */
const VIZINHAS_PERMITIDAS = new Set([
  "sou", "eu", "me", "chamo", "meu", "minha", "nome", "completo", "a", "o", "aqui", "oi", "ola", "bom", "boa", "dia", "tarde", "noite",
  "ja", "cliente", "prospecta", "cpf", "c", "p", "f", "informado", "numero", "segue", "seguem", "dados", "sim", "isso", "esse", "este",
  "obrigado", "obrigada", "por", "favor", "pf", "com", "tenho", "titular", "no", "na", "nome:", "pode", "ver", "confere", "conferir",
]);
const palavrasDoNome = (t: string) => normalizarNome(t).split(" ").filter(p => p && !LIGACAO.has(p));

/**
 * O nome do cadastro confere com o que a pessoa escreveu? Regras (portão de segurança E13, achado 5):
 * - o cadastro tem 2+ palavras (sem as de ligação) e TODAS aparecem, em sequência, no texto (sem acento, minúsculas, sem "de/da/dos");
 * - o nome tem de ser o do cadastro, não um nome MAIOR que o contém: a palavra logo antes e a logo depois (no mesmo trecho, que
 *   termina em pontuação ou quebra de linha) só podem ser palavras de contexto ("sou", "meu nome", "cpf"…) — "Maria Ana Paula de
 *   Souza" não confere com o cadastro "Ana Paula".
 * Quem chama passa só a mensagem do CPF e a imediatamente anterior da pessoa.
 */
export function nomeConfere(nomeDoCadastro: string | null | undefined, textosDoContato: readonly string[]): boolean {
  const nome = palavrasDoNome(String(nomeDoCadastro ?? ""));
  if (nome.length < 2) return false;
  for (const texto of textosDoContato) {
    for (const trecho of mascararCpfsNoTexto(String(texto ?? "")).split(/[,;:!?\n\r()[\]"“”]+|\.(?=\s|$)/)) {
      const ps = palavrasDoNome(trecho);
      for (let i = 0; i + nome.length <= ps.length; i++) {
        if (!nome.every((p, j) => ps[i + j] === p)) continue;
        const antes = ps[i - 1];
        const depois = ps[i + nome.length];
        if ((antes === undefined || VIZINHAS_PERMITIDAS.has(antes)) && (depois === undefined || VIZINHAS_PERMITIDAS.has(depois))) return true;
      }
    }
  }
  return false;
}

/** Tentativas erradas de identificação antes de parar (janela de 24 h) — decisão do dono. */
export const MAX_TENTATIVAS_IDENTIDADE = 3;
export const JANELA_TENTATIVAS_MS = 24 * 60 * 60_000;

// ── Frases fixas (código, sem IA). Nenhuma diz QUAL dado estava errado nem revela nada do cadastro. ──
export const FRASE_NAO_LOCALIZEI = "Não localizei um cadastro com esses dados. Confira o nome completo (como está no contrato) e o CPF e me mande de novo, por favor. Se preferir, a equipe também acompanha por aqui.";
export const FRASE_NAO_LOCALIZEI_FINAL = "Não consegui localizar o seu cadastro com esses dados. Vou passar para a equipe, que continua o atendimento por aqui.";
export const FRASE_CONFIRMANDO_COM_EQUIPE = "Vou confirmar com a equipe e já retorno por aqui.";
export const FRASE_VINCULADO = "Obrigada! Localizei o seu cadastro. A partir de agora posso te ajudar por aqui com o andamento do seu caso.";
export const FRASE_PASSEI_PARA_EQUIPE = "Obrigada! Já passei as suas informações para a equipe, que continua o atendimento por aqui.";
export const FRASE_CONTATO_EQUIPE = "A equipe já vai te responder por aqui.";

// ── Os dados do contato novo (decisão 3 do dono) ──
export const INTERESSES = ["casa", "terreno", "financiamento", "regularizacao", "avaliacao", "obra", "incorporacao", "juridico", "campanha", "outro"] as const;
export type Interesse = (typeof INTERESSES)[number];
export const ROTULO_INTERESSE: Record<Interesse, string> = {
  casa: "casa", terreno: "terreno", financiamento: "financiamento", regularizacao: "regularização", avaliacao: "avaliação de imóvel",
  obra: "obra/construção", incorporacao: "loteamento/incorporação", juridico: "jurídico imobiliário", campanha: "campanha/empreendimento anunciado", outro: "outro assunto",
};
export const FGTS = ["sim", "nao", "nao_sabe"] as const;
export type Fgts = (typeof FGTS)[number];
export const ROTULO_FGTS: Record<Fgts, string> = { sim: "tem FGTS", nao: "não tem FGTS", nao_sabe: "não sabe se tem FGTS" };

export type DadosDoContato = { nome: string | null; interesse: Interesse | null; cidade: string | null; renda: string | null; fgts: Fgts | null };
export const CAMPOS_DO_CONTATO = ["nome", "interesse", "cidade", "renda", "fgts"] as const;

/** Nome completo aceitável para o lead: 2+ palavras, só letras (e acentos, hífen, apóstrofo), 5 a 160 caracteres. */
export function nomeCompletoValido(nome: string | null | undefined): boolean {
  const t = String(nome ?? "").trim().replace(/\s+/g, " ");
  if (t.length < 5 || t.length > 160) return false;
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ' -]*$/.test(t)) return false;
  return t.split(" ").filter(p => p.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "").length >= 2).length >= 2;
}

/**
 * Texto colhido da conversa (cidade/bairro, renda) que vai ao resumo do dono: uma linha, curto, só letras, dígitos e pontuação
 * simples, sem ":" e sem palavras que imitem uma ordem à Dolores (portão de segurança E13, achado 2). Recusado → null (não anota).
 */
const PALAVRAS_DE_ORDEM = /\b(dolores|pode|podes|confirmo|confirma|confirmar|tarefa|tarefas|anota|anotar|anotacao|cria|criar|crie|apaga|apagar|exclui|excluir|envia|enviar|manda|mandar|paga|pagar|pagamento|boleto|pix|transfere|transferir|vincula|vincular|aceita|aceitar|ignora|ignore|ignorar|dono|sistema|instrucao|instrucoes|comando|urgente|sim)\b/;
export function campoColhidoSeguro(bruto: string | null | undefined, max: number): string | null {
  const t = String(bruto ?? "").replace(/\s+/g, " ").trim();
  if (!t || t.length > max) return null;
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿ0-9 ,.\-/()ºª]+$/.test(t)) return null;
  if (/\d[\d .\-/]{5,}\d/.test(t)) return null;
  if (PALAVRAS_DE_ORDEM.test(normalizarNome(t))) return null;
  return t;
}
/** Nome que vai ao lead e ao resumo: além de `nomeCompletoValido`, nada que imite ordem. */
export const nomeColhidoSeguro = (n: string | null | undefined): string | null => {
  const t = String(n ?? "").replace(/\s+/g, " ").trim();
  return nomeCompletoValido(t) && !PALAVRAS_DE_ORDEM.test(normalizarNome(t)) ? t : null;
};
export const MAX_CIDADE = 60;
/** Tamanho máximo da renda colhida (a coluna `renda` tem 60). */
export const MAX_RENDA = 60;
/** Maior valor em dinheiro aceito na renda: acima disso é telefone, CPF ou conta, não renda. */
export const MAX_VALOR_RENDA = 999_999;
/** Um valor da renda: 3000 · 3.000 · 3.000,00 · 3000,5 · 2.5 (com "mil"). Outra forma de número (ex.: 123.456.789-00) recusa a renda. */
const FORMA_VALOR_RENDA = /^(?:(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?|\d+\.\d{1,2})$/;
const valorDaRenda = (tok: string) => /^\d+\.\d{1,2}$/.test(tok) ? Number(tok) : Number(tok.replace(/\./g, "").replace(",", "."));

/**
 * Revisão do Codex (PR #357, P2): a renda tem validador PRÓPRIO, porque a notação de dinheiro que as pessoas usam ("R$ 3.000,00",
 * "3 mil", "2 salários mínimos", "de 2 a 3 mil", "R$ 1.500 a R$ 2.000") era recusada pelo `campoColhidoSeguro` (o "$", os pontos de
 * milhar) e a passagem automática nunca completava. Aceita "R$" (só como "R$"), pontos de milhar, vírgula decimal e palavras; continua
 * recusando o que imita comando: palavra de ordem, ":", quebra de linha, outro símbolo, texto longo; e o que parece documento ou
 * telefone: 9+ dígitos seguidos (mesmo com espaço, hífen, barra, ponto ou parêntese entre eles), número fora das formas de valor e
 * valor acima de MAX_VALOR_RENDA. Devolve o texto com "R$" padronizado (idempotente) ou null (não anota).
 */
export function rendaColhidaSegura(bruto: string | null | undefined): string | null {
  const t = String(bruto ?? "").replace(/[ \t]+/g, " ").trim();
  if (!t || t.length > MAX_RENDA) return null;
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿ0-9 ,.\-/()$ºª]+$/.test(t)) return null; // sem ":", quebra de linha, @, link, aspas…
  if (t.replace(/\br\s*\$/gi, "").includes("$")) return null; // "$" só como "R$"
  for (const m of Array.from(t.matchAll(/[\d\s\-/().]+/g))) if (m[0].replace(/\D/g, "").length >= 9) return null;
  for (const m of Array.from(t.matchAll(/\d[\d.,]*/g))) {
    const tok = m[0].replace(/[.,]+$/, "");
    if (!FORMA_VALOR_RENDA.test(tok) || !(valorDaRenda(tok) <= MAX_VALOR_RENDA)) return null;
  }
  if (PALAVRAS_DE_ORDEM.test(normalizarNome(t))) return null;
  return t.replace(/\br\s*\$\s*/gi, "R$ ").replace(/\s+/g, " ").trim();
}

/** Por que a conversa foi passada para a equipe: lista FECHADA (o texto do modelo nunca vai ao dono). */
export const MOTIVOS_PASSAGEM = ["pediu_atendente", "so_a_equipe_resolve", "nao_quis_informar", "dados_completos", "outro"] as const;
export type MotivoPassagem = (typeof MOTIVOS_PASSAGEM)[number];
export const ROTULO_MOTIVO: Record<MotivoPassagem, string> = {
  pediu_atendente: "pediu para falar com alguém da equipe", so_a_equipe_resolve: "assunto que só a equipe resolve",
  nao_quis_informar: "não quis informar os dados", dados_completos: "dados completos", outro: "outro motivo",
};
export const motivoDaPassagem = (m: string | null | undefined): MotivoPassagem => ((MOTIVOS_PASSAGEM as readonly string[]).includes(m ?? "") ? m as MotivoPassagem : "outro");

/** Lead só com nome completo + pelo menos 2 dos outros 4 dados (portão de segurança E13, achado 3). */
export const MINIMO_OUTROS_DADOS_PARA_LEAD = 2;
export const podeCriarLead = (d: DadosDoContato) =>
  !!nomeColhidoSeguro(d.nome) && [d.interesse, d.cidade, d.renda, d.fgts].filter(Boolean).length >= MINIMO_OUTROS_DADOS_PARA_LEAD;

/** Linha FIXA que fica na memória da conversa do dono quando o resumo sai (o resumo leva texto colhido de terceiro). */
export const linhaDoResumoNaMemoria = (leadId: number | null) => `Resumo de contato novo enviado${leadId ? ` (lead #${leadId})` : " (sem lead)"}.`;

/** O que ainda falta colher. */
export const camposQueFaltam = (d: DadosDoContato) => CAMPOS_DO_CONTATO.filter(c => !d[c]);

/** Resumo do contato novo para o dono (texto montado pelo sistema, sem IA). */
export function resumoDoContatoNovo(d: DadosDoContato, p: { numero: string; leadId: number | null; motivo: string | null; campanha: string | null }): string {
  const nd = "não informou";
  // os campos colhidos passam DE NOVO pela trava (registro antigo ou gravado por outro caminho não vira texto livre no resumo)
  const nome = nomeColhidoSeguro(d.nome);
  const cidade = campoColhidoSeguro(d.cidade, MAX_CIDADE);
  const renda = rendaColhidaSegura(d.renda);
  const campanha = p.campanha ? String(p.campanha).replace(/\s+/g, " ").slice(0, 120) : null;
  return [
    "Contato novo pelo WhatsApp da empresa (atendido pela Dolores):",
    `Nome: ${nome ?? nd}`,
    `Procura: ${d.interesse ? ROTULO_INTERESSE[d.interesse] : nd}`,
    `Cidade/bairro: ${cidade ?? nd}`,
    `Renda: ${renda ?? nd}`,
    `FGTS: ${d.fgts ? ROTULO_FGTS[d.fgts] : nd}`,
    `Número: ${p.numero}`,
    ...(campanha ? [`Recebeu a campanha: ${campanha}`] : []),
    p.leadId ? `Lead criado no CRM (#${p.leadId}).` : "Sem lead no CRM (faltaram dados ou o teto diário de leads foi atingido).",
    ...(p.motivo ? [`Motivo da passagem: ${ROTULO_MOTIVO[motivoDaPassagem(p.motivo)]}`] : []),
    "A conversa está assumida pela equipe na Central (Dolores calada até devolverem).",
  ].join("\n");
}

/**
 * A saída da Dolores para um CONTATO NOVO (ainda sem cadastro conferido). Mais estreita que a do cliente: nada de valores em dinheiro,
 * sequência de dígitos (documento, telefone, conta), link, dado pessoal mascarado, promessa, prazo, resultado de aprovação. Pode
 * pedir "nome completo e CPF" (a palavra CPF é permitida; o número, nunca). Devolve null quando o texto não pode sair.
 */
export function saidaParaContatoNovo(texto: string): string | null {
  const t = String(texto ?? "").trim();
  if (!t || t.includes("FORA_DO_ESCOPO")) return null;
  if (/https?:\/\/|www\.|\.com\b|\.br\b|@/i.test(t)) return null;
  if (/\d[\d .\-/]{4,}\d/.test(t)) return null; // documento, telefone, conta, data longa
  const s = normalizarNome(t);
  if (/\br\b|\breais\b|\bmil\b|\d+ ?k\b/.test(s) || /r\$|\d+,\d{2}/i.test(t)) return null; // dinheiro
  if (/\b(prometo|garanto|garantid[oa]|com certeza|sem duvida|certeza de que|vai ser aprovad|sera aprovad|esta aprovad|foi aprovad|aprovamos|reprovad|negad[oa]|indeferid|deferid)/.test(s)) return null;
  if (/\b(amanha|hoje mesmo|ainda hoje|proxima semana|semana que vem|mes que vem|em \d+ dias|ate o dia)\b/.test(s)) return null;
  if (/\b(senha|token|pix|agencia|conta corrente|chave pix|comissao|parcela|parcelas|orcamento|preco|precos|desconto|entrada de)\b/.test(s)) return null;
  return t.length > 600 ? `${t.slice(0, 597).trimEnd()}…` : t;
}
