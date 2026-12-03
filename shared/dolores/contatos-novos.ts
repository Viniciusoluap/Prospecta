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

/** Sequência no formato de CPF: 000.000.000-00, 00000000000, 000 000 000 00 (sem dígito colado antes ou depois). */
const FORMA_CPF = /(?<!\d)\d{3}[.\s]?\d{3}[.\s]?\d{3}[-.\s]?\d{2}(?!\d)/g;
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

/** Nome completo do cadastro (2+ palavras) aparece, palavra por palavra, no texto (já normalizado) do contato? */
export function nomeConfere(nomeDoCadastro: string | null | undefined, textosDoContato: readonly string[]): boolean {
  const nome = normalizarNome(nomeDoCadastro);
  if (nome.split(" ").filter(Boolean).length < 2) return false;
  return textosDoContato.some(t => ` ${normalizarNome(t)} `.includes(` ${nome} `));
}

/** Tentativas erradas de identificação antes de parar (janela de 24 h) — decisão do dono. */
export const MAX_TENTATIVAS_IDENTIDADE = 3;
export const JANELA_TENTATIVAS_MS = 24 * 60 * 60_000;

// ── Frases fixas (código, sem IA). Nenhuma diz QUAL dado estava errado nem revela nada do cadastro. ──
export const FRASE_NAO_LOCALIZEI = "Não localizei um cadastro com esses dados. Confira o nome completo (como está no contrato) e o CPF e me mande de novo, por favor. Se preferir, a equipe também acompanha por aqui.";
export const FRASE_NAO_LOCALIZEI_FINAL = "Não consegui localizar o seu cadastro com esses dados. Vou passar para a equipe, que continua o atendimento por aqui.";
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

/** O que ainda falta colher. */
export const camposQueFaltam = (d: DadosDoContato) => CAMPOS_DO_CONTATO.filter(c => !d[c]);

/** Resumo do contato novo para o dono (texto montado pelo sistema, sem IA). */
export function resumoDoContatoNovo(d: DadosDoContato, p: { numero: string; leadId: number | null; motivo: string | null; campanha: string | null }): string {
  const nd = "não informou";
  return [
    "Contato novo pelo WhatsApp da empresa (atendido pela Dolores):",
    `Nome: ${d.nome ?? nd}`,
    `Procura: ${d.interesse ? ROTULO_INTERESSE[d.interesse] : nd}`,
    `Cidade/bairro: ${d.cidade ?? nd}`,
    `Renda: ${d.renda ?? nd}`,
    `FGTS: ${d.fgts ? ROTULO_FGTS[d.fgts] : nd}`,
    `Número: ${p.numero}`,
    ...(p.campanha ? [`Recebeu a campanha: ${p.campanha}`] : []),
    p.leadId ? `Lead criado no CRM (#${p.leadId}).` : "Sem lead no CRM (faltou o nome completo).",
    ...(p.motivo ? [`Motivo da passagem: ${p.motivo}`] : []),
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
