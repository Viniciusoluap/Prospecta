import nodemailer from "nodemailer";
import { eq } from "drizzle-orm";
import { getDb } from "../db.js";
import { emailLogs, InsertEmailLog } from "../../drizzle/schema.js";
import { ENV } from "./env.js";
import { descreverErroSmtp, falhaTemporariaSmtp } from "../../shared/email-erro.js";
import { IDENTIDADE_EMAIL, REMETENTE_EMAIL, rodapeEmail } from "../../shared/email-identidade.js";

type EmailData = {
  to: string;
  subject: string;
  html: string;
  attachments?: { filename: string; content: Buffer; contentType: string }[];
  recipientName?: string;
  templateType: InsertEmailLog["templateType"];
  metadata?: Record<string, unknown>;
};

type EmailDependencies = {
  db: ReturnType<typeof getDb>;
  transport: Pick<ReturnType<typeof nodemailer.createTransport>, "sendMail">;
  /** Pausa antes de repetir uma falha temporária; injetável nos testes. */
  esperar?: (ms: number) => Promise<void>;
};

const esperarPadrao = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function defaultDependencies(): EmailDependencies {
  if (!ENV.smtpHost || !ENV.smtpUser || !ENV.smtpPassword) {
    throw new Error("Configuração SMTP ausente");
  }
  return {
    db: getDb(),
    transport: nodemailer.createTransport({
      host: ENV.smtpHost,
      port: ENV.smtpPort,
      secure: ENV.smtpPort === 465,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      auth: { user: ENV.smtpUser, pass: ENV.smtpPassword },
    }),
  };
}

/** Envia email e registra o resultado. Dependências são injetáveis para testes locais. */
export async function sendEmail(
  data: EmailData,
  dependencies?: EmailDependencies
): Promise<boolean> {
  let deps: EmailDependencies;
  try {
    deps = dependencies ?? defaultDependencies();
  } catch {
    return false;
  }

  let emailId: number | undefined;
  let aceitoPeloSmtp = false;
  try {
    const emailLog: InsertEmailLog = {
      recipientEmail: data.to,
      recipientName: data.recipientName,
      subject: data.subject,
      templateType: data.templateType,
      htmlContent: ocultarSegredosDoLog(data.html),
      status: "pending",
      metadata: data.metadata ? JSON.stringify(data.metadata) : undefined,
    };
    const result = await deps.db.insert(emailLogs).values(emailLog).returning();
    emailId = result[0]?.id;
    if (!emailId) return false;

    const mensagem = {
      from: `"${REMETENTE_EMAIL}" <${ENV.smtpUser || "no-reply@prospecta.local"}>`,
      to: data.to,
      subject: data.subject,
      html: data.html,
      text: data.html.replace(/<[^>]*>/g, ""),
      attachments: data.attachments,
    };
    try {
      await deps.transport.sendMail(mensagem);
    } catch (erro) {
      // Recusa temporária do provedor (ex.: 27/10, aviso diário do CRM): repete uma vez.
      if (!falhaTemporariaSmtp(erro)) throw erro;
      await (deps.esperar ?? esperarPadrao)(3_000);
      await deps.transport.sendMail(mensagem);
    }
    aceitoPeloSmtp = true;
    await deps.db
      .update(emailLogs)
      .set({ status: "sent", sentAt: new Date() })
      .where(eq(emailLogs.id, emailId));
    return true;
  } catch (erro) {
    if (aceitoPeloSmtp) {
      console.error("[email] SMTP aceitou o envio; falha ao atualizar a auditoria.");
      return true;
    }
    const motivo = descreverErroSmtp(erro);
    console.error(`[email] envio falhou: ${motivo}`);
    if (emailId) {
      try {
        await deps.db
          .update(emailLogs)
          .set({ status: "failed", errorMessage: motivo })
          .where(eq(emailLogs.id, emailId));
      } catch {
        // O erro de auditoria não deve ocultar a falha original do envio.
      }
    }
    return false;
  }
}

/**
 * Template de email de confirmação de orçamento
 */
export function budgetConfirmationTemplate(data: {
  name: string;
  projectType?: string;
  city?: string;
}) {
  return {
    subject: `🏗️ Orçamento Recebido - ${IDENTIDADE_EMAIL}`,
    html: `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: linear-gradient(135deg, #1A2332 0%, #C9A961 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
          .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
          .button { display: inline-block; background: #C9A961; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; margin-top: 20px; }
          .footer { text-align: center; margin-top: 30px; color: #666; font-size: 14px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>✅ Orçamento Recebido!</h1>
          </div>
          <div class="content">
            <p>Olá <strong>${escapeHtml(data.name)}</strong>,</p>
            
            <p>Recebemos sua solicitação de orçamento e estamos muito felizes em poder ajudá-lo a realizar o sonho da casa própria!</p>
            
            ${data.projectType ? `<p><strong>Tipo de Projeto:</strong> ${escapeHtml(data.projectType)}</p>` : ""}
            ${data.city ? `<p><strong>Cidade:</strong> ${escapeHtml(data.city)}</p>` : ""}
            
            <p>Nossa equipe está analisando sua solicitação e em breve entraremos em contato com uma proposta personalizada.</p>
            
            <p><strong>Próximos passos:</strong></p>
            <ul>
              <li>Análise da sua solicitação (até 24h)</li>
              <li>Contato da nossa equipe via WhatsApp ou email</li>
              <li>Apresentação da proposta personalizada</li>
              <li>Visita técnica (se necessário)</li>
            </ul>
            
            <p>Enquanto isso, conheça mais sobre nossos projetos:</p>
            <a href="https://prospectaconstrucoes.com/projetos-orcamentos" class="button">Ver Projetos</a>
            
            <p style="margin-top: 30px;">
              <strong>Dúvidas?</strong><br>
              WhatsApp: (99) 98139-2210 | (94) 99304-4689<br>
              Email: atendimento@prospectaconstrucoes.com
            </p>
          </div>
          <div class="footer">
            <p>${rodapeEmail()}</p>
            <p>Construindo sonhos, transformando vidas</p>
          </div>
        </div>
      </body>
      </html>
    `,
  };
}

/**
 * Template de email de confirmação de pagamento
 */
export function paymentConfirmedTemplate(data: {
  name: string;
  amount: number;
  type: "bilhete" | "utef";
  quantity?: number;
}) {
  return {
    subject: `✅ Pagamento Confirmado - ${IDENTIDADE_EMAIL}`,
    html: `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: linear-gradient(135deg, #1A2332 0%, #C9A961 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
          .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
          .success-box { background: #d4edda; border: 2px solid #28a745; padding: 20px; border-radius: 8px; margin: 20px 0; text-align: center; }
          .button { display: inline-block; background: #C9A961; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; margin-top: 20px; }
          .footer { text-align: center; margin-top: 30px; color: #666; font-size: 14px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>🎉 Pagamento Confirmado!</h1>
          </div>
          <div class="content">
            <p>Olá <strong>${escapeHtml(data.name)}</strong>,</p>
            
            <div class="success-box">
              <h2 style="margin: 0; color: #28a745;">✅ Pagamento Aprovado</h2>
              <p style="font-size: 24px; margin: 10px 0;"><strong>${(data.amount / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</strong></p>
            </div>
            
            <p>Seu pagamento foi confirmado com sucesso!</p>
            
            ${
              data.type === "bilhete"
                ? `<p>Você recebeu <strong>${data.quantity} bilhete(s)</strong> para o sorteio. Boa sorte!</p>`
                : `<p>Você recebeu <strong>${data.quantity} UTEF(s)</strong> na sua carteira digital.</p>`
            }
            
            <p>Acesse sua conta para ver seus ${data.type === "bilhete" ? "bilhetes" : "UTEFs"}:</p>
            <a href="https://prospectaconstrucoes.com/meu-saldo" class="button">Acessar Minha Conta</a>
            
            <p style="margin-top: 30px;">
              <strong>Dúvidas?</strong><br>
              WhatsApp: (99) 98139-2210 | (94) 99304-4689<br>
              Email: atendimento@prospectaconstrucoes.com
            </p>
          </div>
          <div class="footer">
            <p>${rodapeEmail()}</p>
          </div>
        </div>
      </body>
      </html>
    `,
  };
}

/**
 * E-mail de notificação interna: avisa o admin que uma mensagem/solicitação chegou
 * pelo site (orçamento, formulário de contato). Enviado para ADMIN_NOTIFICATION_EMAIL,
 * nunca para o cliente.
 */
export const ADMIN_NOTIFICATION_EMAIL = "atendimento@prospectaconstrucoes.com";

/**
 * O histórico de e-mails (email_logs) nunca guarda o link de definir senha: quem lesse o log poderia criar a senha
 * de outra pessoa (auditoria 04/12, SEG-02). O e-mail enviado continua com o link completo.
 */
export function ocultarSegredosDoLog(html: string): string {
  // EPIC-034 C-1: o link de confirmar a troca do e-mail de login também é segredo.
  return html.replace(/(\/(?:definir-senha|confirmar-email)\/)[^"'\s<>&]+/g, "$1[oculto]");
}

/** Escapa HTML para evitar XSS ao interpolar texto de origem não confiável (formulários públicos) em templates de e-mail. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function adminNotificationTemplate(data: {
  titulo: string;
  linhas: { label: string; valor: string }[];
}) {
  const linhasHtml = data.linhas
    .map(
      (l) =>
        `<p style="margin: 4px 0;"><strong>${escapeHtml(l.label)}:</strong> ${
          l.valor ? escapeHtml(l.valor) : "Não informado"
        }</p>`
    )
    .join("");
  return {
    subject: `📩 ${escapeHtml(data.titulo)}`,
    html: `
      <!DOCTYPE html>
      <html>
      <head><meta charset="utf-8">
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: linear-gradient(135deg, #1A2332 0%, #C9A961 100%); color: white; padding: 24px; text-align: center; border-radius: 10px 10px 0 0; }
          .content { background: #f9f9f9; padding: 24px; border-radius: 0 0 10px 10px; }
          .footer { text-align: center; margin-top: 20px; color: #666; font-size: 13px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header"><h1 style="margin:0; font-size: 20px;">${escapeHtml(data.titulo)}</h1></div>
          <div class="content">${linhasHtml}</div>
          <div class="footer"><p>${rodapeEmail()}</p></div>
        </div>
      </body>
      </html>
    `,
  };
}

/** Envia a notificação acima para o e-mail do admin. Não lança se o envio falhar. */
export async function notifyAdminByEmail(data: {
  titulo: string;
  linhas: { label: string; valor: string }[];
}): Promise<boolean> {
  const template = adminNotificationTemplate(data);
  return sendEmail({
    to: ADMIN_NOTIFICATION_EMAIL,
    subject: template.subject,
    html: template.html,
    recipientName: "Prospecta",
    templateType: "admin_notification",
  });
}

/**
 * Template de email de primeiro acesso / redefinição de senha: o usuário define a
 * própria senha a partir do link — ela nunca passa pelo admin.
 */
export function primeiroAcessoTemplate(data: { name: string; link: string; novoUsuario: boolean }) {
  return {
    subject: data.novoUsuario
      ? "🔑 Bem-vindo(a) — defina sua senha de acesso"
      : "🔑 Redefinição de senha solicitada",
    html: `
      <!DOCTYPE html>
      <html>
      <head><meta charset="utf-8">
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: linear-gradient(135deg, #1A2332 0%, #C9A961 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
          .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
          .button { display: inline-block; background: #C9A961; color: #1A2332; font-weight: bold; padding: 14px 32px; text-decoration: none; border-radius: 5px; margin-top: 20px; }
          .footer { text-align: center; margin-top: 30px; color: #666; font-size: 13px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header"><h1>${data.novoUsuario ? "Bem-vindo(a)!" : "Redefinição de senha"}</h1></div>
          <div class="content">
            <p>Olá <strong>${escapeHtml(data.name)}</strong>,</p>
            <p>${data.novoUsuario
              ? `Sua conta no sistema da ${IDENTIDADE_EMAIL} foi criada. Para acessar, defina sua senha pelo link abaixo:`
              : "Foi solicitada a redefinição da sua senha de acesso. Defina a nova senha pelo link abaixo:"}</p>
            <p style="text-align: center;"><a href="${escapeHtml(data.link)}" class="button">Definir minha senha</a></p>
            <p style="font-size: 13px; color: #666;">Este link expira em 7 dias e só pode ser usado uma vez. Se você não pediu isso, ignore este email.</p>
          </div>
          <div class="footer"><p>${rodapeEmail()}</p></div>
        </div>
      </body>
      </html>
    `,
  };
}

const ESTILO_EMAIL_CONTA = `
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: linear-gradient(135deg, #1A2332 0%, #C9A961 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
          .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
          .button { display: inline-block; background: #C9A961; color: #1A2332; font-weight: bold; padding: 14px 32px; text-decoration: none; border-radius: 5px; margin-top: 20px; }
          .footer { text-align: center; margin-top: 30px; color: #666; font-size: 13px; }`;

/**
 * EPIC-034 C-1 (item 8): confirmação da troca do e-mail de LOGIN, enviada ao endereço NOVO. O e-mail da conta só muda
 * quando a pessoa abre o link. O link não fica no histórico (`ocultarSegredosDoLog`).
 */
export function trocaEmailConfirmacaoTemplate(data: { name: string; link: string; validadeHoras: number }) {
  return {
    subject: "Confirme seu novo e-mail de acesso",
    html: `
      <!DOCTYPE html>
      <html>
      <head><meta charset="utf-8">
        <style>${ESTILO_EMAIL_CONTA}
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header"><h1>Confirme seu novo e-mail</h1></div>
          <div class="content">
            <p>Olá <strong>${escapeHtml(data.name)}</strong>,</p>
            <p>Foi pedido que este endereço passe a ser o e-mail de acesso da sua conta no sistema da ${IDENTIDADE_EMAIL}.
              A troca só vale depois que você confirmar pelo link abaixo:</p>
            <p style="text-align: center;"><a href="${escapeHtml(data.link)}" class="button">Confirmar novo e-mail</a></p>
            <p style="font-size: 13px; color: #666;">Este link expira em ${data.validadeHoras} horas e só pode ser usado uma vez.
              Depois de confirmar, entre de novo com o e-mail novo. Se você não pediu isso, ignore este e-mail: nada muda.</p>
          </div>
          <div class="footer"><p>${rodapeEmail()}</p></div>
        </div>
      </body>
      </html>
    `,
  };
}

/** EPIC-034 C-1: aviso ao e-mail ANTIGO de que houve um pedido de troca (sem link; o endereço novo vai mascarado). */
export function trocaEmailAvisoTemplate(data: { name: string; emailNovoMascarado: string }) {
  return {
    subject: "Pedido de troca do seu e-mail de acesso",
    html: `
      <!DOCTYPE html>
      <html>
      <head><meta charset="utf-8">
        <style>${ESTILO_EMAIL_CONTA}
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header"><h1>Pedido de troca de e-mail</h1></div>
          <div class="content">
            <p>Olá <strong>${escapeHtml(data.name)}</strong>,</p>
            <p>Foi pedido, pela tela "Meu perfil", que o e-mail de acesso da sua conta passe a ser
              <strong>${escapeHtml(data.emailNovoMascarado)}</strong>. Enquanto o novo endereço não confirmar, o seu acesso
              continua com este e-mail.</p>
            <p style="font-size: 13px; color: #666;">Se não foi você, troque sua senha e avise a equipe da ${IDENTIDADE_EMAIL}.</p>
          </div>
          <div class="footer"><p>${rodapeEmail()}</p></div>
        </div>
      </body>
      </html>
    `,
  };
}

export async function sendBudgetUpdateEmail(data: {
  name: string;
  email: string;
  status: string;
  notes?: string;
  budgetId: number;
}): Promise<boolean> {
  return sendEmail({
    to: data.email,
    subject: `📋 Atualização do seu Orçamento - ${IDENTIDADE_EMAIL}`,
    html: `
      <!DOCTYPE html>
      <html>
      <head><meta charset="utf-8">
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: linear-gradient(135deg, #1A2332 0%, #C9A961 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
          .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
          .status-badge { display: inline-block; background: #C9A961; color: white; padding: 8px 20px; border-radius: 20px; font-weight: bold; font-size: 16px; }
          .footer { text-align: center; margin-top: 20px; color: #666; font-size: 13px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header"><h1>📋 Atualização do seu Orçamento</h1></div>
          <div class="content">
            <p>Olá <strong>${escapeHtml(data.name)}</strong>,</p>
            <p>Seu orçamento foi atualizado:</p>
            <p><span class="status-badge">${escapeHtml(data.status)}</span></p>
            ${data.notes ? `<p><strong>Observações:</strong><br>${escapeHtml(data.notes)}</p>` : ""}
            <p>Dúvidas? WhatsApp: (99) 98139-2210 | (94) 99304-4689</p>
          </div>
          <div class="footer"><p>${rodapeEmail()}</p></div>
        </div>
      </body>
      </html>
    `,
    recipientName: data.name,
    templateType: "budget_update",
    metadata: { budgetId: data.budgetId, status: data.status },
  });
}
