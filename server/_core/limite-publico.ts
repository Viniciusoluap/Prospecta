/**
 * EPIC-033 S-5 (auditoria 04/12, SEG-07 e SEG-10): freio dos formulários públicos e da rota de setup do admin.
 *
 * Reaproveita a tabela e o contador atômico do login (auth_login_tentativas, migração 0177; ver login-seguro.ts), com
 * chaves de prefixo próprio e janelas próprias. As chaves são SHA-256 do IP / do e-mail: nada fica gravado em claro.
 *
 * - Formulário público (orçamento e contato do site): no máximo LIMITE_FORMULARIO_POR_IP envios por IP por hora; acima
 *   disso, recusa com "muitas tentativas".
 * - E-mail de confirmação ao visitante: no máximo LIMITE_CONFIRMACAO_POR_DESTINATARIO por endereço por dia. Acima disso
 *   o pedido é gravado e a equipe é avisada, mas o e-mail não sai (ninguém usa o SMTP da empresa para encher a caixa
 *   de uma vítima a partir de vários IPs).
 * - Aviso à equipe (destinatário fixo): no máximo LIMITE_AVISO_EQUIPE por hora; acima disso o registro fica só no
 *   sistema (CRM / Orçamentos).
 * - Setup do admin: LIMITE_SETUP_POR_IP tentativas por IP e LIMITE_SETUP_GERAL no total por hora.
 *
 * O freio nunca derruba o formulário: se a tabela falhar, registra no log e segue (mesma regra do login).
 */
import { TRPCError } from "@trpc/server";
import type { Request } from "express";
import { armazemNoBanco, ipDaRequisicao, resumo, type ArmazemTentativas, type Chave } from "./login-seguro.js";

export const LIMITE_FORMULARIO_POR_IP = 5;
export const LIMITE_CONFIRMACAO_POR_DESTINATARIO = 2;
export const LIMITE_AVISO_EQUIPE = 60;
export const LIMITE_SETUP_POR_IP = 5;
export const LIMITE_SETUP_GERAL = 20;

const HORA = 60;
const DIA = 24 * 60;

export const MENSAGEM_MUITOS_ENVIOS = "Muitos envios seguidos deste endereço. Tente de novo mais tarde ou fale conosco pelo WhatsApp.";

export const chaveFormularioPorIp = (ip: string): Chave =>
  ({ chave: `form-ip:${resumo(ip)}`, limite: LIMITE_FORMULARIO_POR_IP, janelaMin: HORA, bloqueioMin: HORA });
export const chaveConfirmacao = (email: string): Chave =>
  ({ chave: `form-dest:${resumo(email.trim().toLowerCase())}`, limite: LIMITE_CONFIRMACAO_POR_DESTINATARIO, janelaMin: DIA, bloqueioMin: DIA });
export const CHAVE_AVISO_EQUIPE: Chave = { chave: "form-equipe", limite: LIMITE_AVISO_EQUIPE, janelaMin: HORA, bloqueioMin: HORA };
export const chavesDoSetup = (ip: string): Chave[] => [
  { chave: `setup-ip:${resumo(ip)}`, limite: LIMITE_SETUP_POR_IP, janelaMin: HORA, bloqueioMin: HORA },
  { chave: "setup-geral", limite: LIMITE_SETUP_GERAL, janelaMin: HORA, bloqueioMin: HORA },
];

let armazem: ArmazemTentativas = armazemNoBanco;
/** Só para testes: troca o armazém do contador (sem argumento, volta ao banco). */
export function definirArmazemDoLimitePublico(a?: ArmazemTentativas) { armazem = a ?? armazemNoBanco; }

async function minutosBloqueado(chaves: Chave[]): Promise<number> {
  try {
    return await armazem.reservar(chaves);
  } catch (erro) {
    console.error("[limite-publico] contador indisponível:", erro instanceof Error ? erro.message : "erro");
    return 0;
  }
}

/** Formulário público: conta o envio pelo IP e recusa (429) acima do limite. */
export async function limitarFormularioPublico(req: Request | undefined): Promise<void> {
  const ip = req ? ipDaRequisicao(req) : "desconhecido";
  if ((await minutosBloqueado([chaveFormularioPorIp(ip)])) > 0) {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: MENSAGEM_MUITOS_ENVIOS });
  }
}

/** Pode mandar o e-mail de confirmação a este endereço agora? (conta o envio) */
export async function podeEnviarConfirmacao(email: string): Promise<boolean> {
  return (await minutosBloqueado([chaveConfirmacao(email)])) === 0;
}

/** Pode mandar mais um aviso de formulário à equipe nesta hora? (conta o envio) */
export async function podeAvisarEquipe(): Promise<boolean> {
  return (await minutosBloqueado([CHAVE_AVISO_EQUIPE])) === 0;
}

/** Setup do admin: minutos de bloqueio (0 = pode tentar). Conta toda tentativa, certa ou errada. */
export async function bloqueioDoSetup(req: Request): Promise<number> {
  return minutosBloqueado(chavesDoSetup(ipDaRequisicao(req)));
}
