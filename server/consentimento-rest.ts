// EPIC-033 S-5b (portão de QA da S-5, decisão 8 do dono): o termo de consentimento exigido no servidor vale também nas
// rotas REST (Express) que autenticam pela sessão — fotos e PCI de obra, mídia do WhatsApp, documentos de projeto e de
// usuário, modelos de PCI, Google Drive, camadas/mapa-base e logotipo da Incorporação. A regra é a MESMA do tRPC
// (`exigirTermoNoServidor`: mesmo cache, mesmo interruptor CONSENTIMENTO_PEDIR_NO_LOGIN, falha do banco recusa).
//
// Só age quando (1) o caminho é de uma dessas rotas E (2) a requisição traz uma sessão válida (o mesmo teste que as rotas
// fazem: token → JWT → usuário ativo → sessionVersion). Sem sessão, segue adiante e a própria rota responde o 401 de
// sempre. Nunca toca em webhooks (Asaas, Pluggy, Evolution, YCloud, WhatsApp), crons, ponte e WhatsApp da Dolores
// (Bearer/segredo próprio), entrada da Central de Vendas (token próprio), tRPC (já travado no próprio tRPC) nem rotas
// públicas. A foto de imóvel (/imovel-foto) é pública quando aprovada: lá a trava fica dentro da rota, só no ramo que
// usa a sessão (ver server/routes/imovel-fotos.ts).
import type { NextFunction, Request, Response } from "express";
import { TRPCError } from "@trpc/server";
import { getTokenFromRequest, verifySessionToken } from "./_core/auth-utils.js";
import { getUserById } from "./db.js";
import { sessaoAindaValida } from "../shared/session.js";
import { exigirTermoNoServidor, MENSAGEM_FALHA_AO_VERIFICAR, MENSAGEM_TERMO_PENDENTE } from "./consentimento.js";

/**
 * Caminhos (já sem o "/api") das rotas REST de sessão. Prefixos largos de propósito: rota nova com sessão nesses grupos
 * já nasce travada. Sem diferença de maiúsculas, como o roteamento do Express.
 */
export const PREFIXOS_REST_COM_SESSAO: readonly RegExp[] = [
  /^\/obras\//i, // fotos, PCI, medições (arquivo e Drive), PCI geradas
  /^\/obra-foto\//i,
  /^\/whatsapp\/midia\//i,
  /^\/projetos\//i,
  /^\/usuarios\//i,
  /^\/pci-modelos(\/|$)/i,
  /^\/google-drive\//i,
  /^\/incorporacao\//i, // camadas do terreno, mapa-base, logotipo
];

export function caminhoRestComSessao(caminho: string): boolean {
  return PREFIXOS_REST_COM_SESSAO.some(p => p.test(caminho));
}

export type ResultadoDoTermoRest = { ok: true } | { ok: false; status: 403 | 500; corpo: { error: string; code: string } };

/** Mesma verificação do tRPC, traduzida para HTTP: 403 (termo pendente) ou 500 (não deu para conferir — nunca libera). */
export async function termoDaRotaRest(
  usuario: { id: number; createdAt: Date | string | null },
  rotulo: string,
  exigir: typeof exigirTermoNoServidor = exigirTermoNoServidor,
): Promise<ResultadoDoTermoRest> {
  try {
    await exigir(usuario, rotulo);
    return { ok: true };
  } catch (erro) {
    if (erro instanceof TRPCError && erro.code === "FORBIDDEN") {
      return { ok: false, status: 403, corpo: { error: MENSAGEM_TERMO_PENDENTE, code: "FORBIDDEN" } };
    }
    return { ok: false, status: 500, corpo: { error: MENSAGEM_FALHA_AO_VERIFICAR, code: "INTERNAL_SERVER_ERROR" } };
  }
}

/** Usuário da sessão, com o mesmo teste das rotas REST (ativo e sessionVersion em dia); null = sem sessão válida. */
async function usuarioDaSessaoRest(req: Request) {
  const token = getTokenFromRequest(req);
  if (!token) return null;
  const payload = await verifySessionToken(token);
  if (!payload) return null;
  const usuario = await getUserById(payload.userId);
  if (!usuario || !usuario.active || !sessaoAindaValida(usuario, payload.sessionVersion)) return null;
  return usuario;
}

/** Middleware montado em "/api" ANTES das rotas REST de sessão (api/index.ts e server/_core/index.ts). */
export async function exigirTermoNasRotasRest(req: Request, res: Response, next: NextFunction) {
  if (!caminhoRestComSessao(req.path)) return next();
  let usuario: Awaited<ReturnType<typeof usuarioDaSessaoRest>>;
  try {
    usuario = await usuarioDaSessaoRest(req);
  } catch (erro) {
    console.error("[consentimento-rest] falha ao ler a sessão:", erro instanceof Error ? erro.message : "erro");
    return res.status(500).json({ error: MENSAGEM_FALHA_AO_VERIFICAR, code: "INTERNAL_SERVER_ERROR" });
  }
  if (!usuario) return next(); // sem sessão: a rota responde o 401 de sempre
  const r = await termoDaRotaRest(usuario, `rest:${req.method} ${req.path}`);
  if (!r.ok) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(r.status).json(r.corpo);
  }
  return next();
}
