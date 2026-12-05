// EPIC-034 C-1 (item 8, decisão do dono em 05/12/2026) — "Meu perfil" salva sem e-mail e a troca do e-mail de LOGIN
// exige confirmação pelo endereço NOVO.
//
//  - Campo de e-mail vazio no perfil: não mexe no e-mail de login (quem tem continua com ele).
//  - E-mail diferente do atual: grava um pedido pendente (só o hash SHA-256 do token, validade de 24 h), manda o link
//    ao endereço novo e um aviso (sem link) ao antigo. O e-mail da conta só muda ao abrir o link; aí as sessões
//    antigas caem (sessionVersion + 1) e a pessoa entra de novo com o e-mail novo.
//  - E-mail já usado por outra conta: recusado (no pedido e de novo na confirmação).
//  - O link nunca fica no histórico de e-mails (`ocultarSegredosDoLog` cobre "/confirmar-email/").
// A lógica recebe o banco e o envio por parâmetro (testável sem banco); `repositorioPadrao` é a implementação real.
import { createHash, randomBytes } from "crypto";
import { TRPCError } from "@trpc/server";
import { and, eq, gt, ne, sql } from "drizzle-orm";
import { trocaEmailPendente, users } from "../drizzle/schema.js";
import { getDb } from "./db.js";

export const VALIDADE_TROCA_EMAIL_MS = 24 * 60 * 60 * 1000;
/** Um pedido novo (para outro endereço) só depois de 1 minuto do anterior — evita usar o perfil para disparar e-mails. */
export const INTERVALO_MINIMO_PEDIDOS_MS = 60 * 1000;
const SITE_URL = "https://www.prospectaconstrucoes.com";

export const FRASE_EMAIL_EM_USO = "Este e-mail já é usado por outra conta.";
export const FRASE_LINK_INVALIDO = "Link de confirmação inválido ou expirado. Peça a troca de novo em Meu perfil.";

export function normalizarEmail(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}

export function hashDoToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** "joana@exemplo.com" → "jo***@exemplo.com" (aviso ao e-mail antigo sem expor o endereço novo inteiro). */
export function mascararEmail(email: string): string {
  const [local, dominio] = email.split("@");
  if (!dominio) return "***";
  return `${local.slice(0, Math.min(2, Math.max(1, local.length - 1)))}***@${dominio}`;
}

export type PedidoPendente = { emailNovo: string; expiraEm: Date; createdAt: Date };

export interface RepositorioTrocaEmail {
  emailEmUsoPorOutro(email: string, userId: number): Promise<boolean>;
  pedidoDoUsuario(userId: number): Promise<PedidoPendente | null>;
  /** Grava (ou substitui) o pedido do usuário. */
  gravarPedido(userId: number, emailNovo: string, tokenHash: string, expiraEm: Date, agora: Date): Promise<void>;
  apagarPedido(userId: number): Promise<void>;
  /** Apaga e devolve o pedido do hash, só se ainda estiver na validade (uso único). */
  tomarPedido(tokenHash: string, agora: Date): Promise<{ userId: number; emailNovo: string } | null>;
  /** Troca o e-mail e derruba as sessões antigas (sessionVersion + 1). */
  trocarEmail(userId: number, emailNovo: string): Promise<boolean>;
}

export type EnvioEmail = (dados: {
  to: string;
  subject: string;
  html: string;
  recipientName?: string;
  templateType: "troca_email";
}) => Promise<boolean>;

export type ResultadoPedido =
  | { situacao: "sem_mudanca" }
  | { situacao: "pendente" | "ja_pendente"; emailPendente: string; emailEnviado: boolean };

export async function pedirTrocaDeEmail(
  usuario: { id: number; name?: string | null; email?: string | null },
  emailDigitado: string | undefined,
  deps: { repo: RepositorioTrocaEmail; enviar: EnvioEmail },
  agora = new Date(),
): Promise<ResultadoPedido> {
  const novo = normalizarEmail(emailDigitado);
  // Vazio: o perfil salva sem e-mail e o e-mail de login (se houver) fica como está.
  if (!novo) return { situacao: "sem_mudanca" };
  const atual = normalizarEmail(usuario.email);
  if (novo === atual) {
    // Voltou ao e-mail atual: um pedido pendente deixa de valer.
    await deps.repo.apagarPedido(usuario.id);
    return { situacao: "sem_mudanca" };
  }
  if (await deps.repo.emailEmUsoPorOutro(novo, usuario.id)) {
    throw new TRPCError({ code: "CONFLICT", message: FRASE_EMAIL_EM_USO });
  }
  const anterior = await deps.repo.pedidoDoUsuario(usuario.id);
  if (anterior && anterior.emailNovo === novo && anterior.expiraEm > agora) {
    // Salvar o perfil de novo não reenvia o e-mail.
    return { situacao: "ja_pendente", emailPendente: novo, emailEnviado: true };
  }
  if (anterior && agora.getTime() - anterior.createdAt.getTime() < INTERVALO_MINIMO_PEDIDOS_MS) {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Aguarde um minuto antes de pedir outra troca de e-mail." });
  }

  const token = randomBytes(32).toString("hex");
  await deps.repo.gravarPedido(usuario.id, novo, hashDoToken(token), new Date(agora.getTime() + VALIDADE_TROCA_EMAIL_MS), agora);

  const { trocaEmailConfirmacaoTemplate, trocaEmailAvisoTemplate } = await import("./_core/email-smtp.js");
  const nome = usuario.name ?? "";
  const confirmacao = trocaEmailConfirmacaoTemplate({
    name: nome,
    link: `${SITE_URL}/confirmar-email/${token}`,
    validadeHoras: VALIDADE_TROCA_EMAIL_MS / 3_600_000,
  });
  const emailEnviado = await deps.enviar({ to: novo, subject: confirmacao.subject, html: confirmacao.html, recipientName: nome, templateType: "troca_email" });
  if (atual) {
    const aviso = trocaEmailAvisoTemplate({ name: nome, emailNovoMascarado: mascararEmail(novo) });
    await deps.enviar({ to: atual, subject: aviso.subject, html: aviso.html, recipientName: nome, templateType: "troca_email" }).catch(() => false);
  }
  return { situacao: "pendente", emailPendente: novo, emailEnviado };
}

export async function confirmarTrocaDeEmail(
  token: string,
  repo: RepositorioTrocaEmail,
  agora = new Date(),
): Promise<{ emailNovo: string }> {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new TRPCError({ code: "BAD_REQUEST", message: FRASE_LINK_INVALIDO });
  const pedido = await repo.tomarPedido(hashDoToken(token), agora);
  if (!pedido) throw new TRPCError({ code: "BAD_REQUEST", message: FRASE_LINK_INVALIDO });
  if (await repo.emailEmUsoPorOutro(pedido.emailNovo, pedido.userId)) {
    throw new TRPCError({ code: "CONFLICT", message: FRASE_EMAIL_EM_USO });
  }
  if (!(await repo.trocarEmail(pedido.userId, pedido.emailNovo))) throw new TRPCError({ code: "BAD_REQUEST", message: FRASE_LINK_INVALIDO });
  return { emailNovo: pedido.emailNovo };
}

export const repositorioPadrao: RepositorioTrocaEmail = {
  async emailEmUsoPorOutro(email, userId) {
    const [linha] = await getDb().select({ id: users.id }).from(users)
      .where(and(sql`lower(trim(${users.email})) = ${email}`, ne(users.id, userId))).limit(1);
    return Boolean(linha);
  },
  async pedidoDoUsuario(userId) {
    const [linha] = await getDb().select({ emailNovo: trocaEmailPendente.emailNovo, expiraEm: trocaEmailPendente.expiraEm, createdAt: trocaEmailPendente.createdAt })
      .from(trocaEmailPendente).where(eq(trocaEmailPendente.userId, userId)).limit(1);
    return linha ?? null;
  },
  async gravarPedido(userId, emailNovo, tokenHash, expiraEm, agora) {
    await getDb().insert(trocaEmailPendente).values({ userId, emailNovo, tokenHash, expiraEm, createdAt: agora })
      .onConflictDoUpdate({ target: trocaEmailPendente.userId, set: { emailNovo, tokenHash, expiraEm, createdAt: agora } });
  },
  async apagarPedido(userId) {
    await getDb().delete(trocaEmailPendente).where(eq(trocaEmailPendente.userId, userId));
  },
  async tomarPedido(tokenHash, agora) {
    const [linha] = await getDb().delete(trocaEmailPendente)
      .where(and(eq(trocaEmailPendente.tokenHash, tokenHash), gt(trocaEmailPendente.expiraEm, agora)))
      .returning({ userId: trocaEmailPendente.userId, emailNovo: trocaEmailPendente.emailNovo });
    return linha ?? null;
  },
  async trocarEmail(userId, emailNovo) {
    const linhas = await getDb().update(users)
      .set({ email: emailNovo, sessionVersion: sql`${users.sessionVersion} + 1`, updatedAt: new Date() })
      .where(eq(users.id, userId)).returning({ id: users.id });
    return linhas.length > 0;
  },
};
