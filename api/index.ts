import { tratarLogin } from "../server/_core/login-seguro.js";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { eq } from "drizzle-orm";

import { users } from "../drizzle/schema.js";
import { handleAsaasWebhook } from "../server/asaas-webhook.js";
import { handlePluggyWebhook } from "../server/pluggy-webhook.js";
import { handleEvolutionWebhook } from "../server/whatsapp-evolution-webhook.js";
import {
  createSessionToken,
  hashPassword,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "../server/_core/auth-utils.js";
import { getSessionCookieOptions } from "../server/_core/cookies.js";
import { createContext } from "../server/_core/context.js";
import { getDb, getUserByEmail } from "../server/db.js";
import { appRouter } from "../server/routers.js";
import obraFotosRouter from "../server/routes/obra-fotos.js";
// Pedido de 25/10 (noite): mídia das conversas do WhatsApp guardada no banco.
import whatsappMidiaRouter from "../server/whatsapp-midia.js";
import obraMedicaoCaixaRouter from "../server/routes/obra-medicao-caixa.js";
import projetoDocumentosRouter from "../server/routes/projeto-documentos.js";
import { handleWhatsappWebhook } from "../server/whatsapp-webhook.js";
// EPIC-027 C7: aviso de situação de entrega da YCloud (API oficial) — corpo BRUTO para a assinatura.
import { tratarWebhookYcloud } from "../server/ycloud/webhook.js";
import imovelFotosRouter from "../server/routes/imovel-fotos.js";
// Lote 2, correção 04: documentos do usuário (perfil Engenheiro) guardados no banco.
import usuarioDocumentosRouter from "../server/usuario-documentos.js";
import pciGeradorRotas from "../server/pci-gerador.js";
import googleDriveRotas from "../server/routes/google-drive.js";
import camadasTerrenoRotas from "../server/routes/camadas-terreno.js";
import incorporacaoLogoRotas from "../server/routes/incorporacao-logo.js";
import { checkAndSendReminder } from "../server/mcmv-rules-reminder.js";
import { ensureLeadCardDeadlineSchema } from "../server/lead-card-deadline-schema.js";
import { sendLeadCardDueDigests } from "../server/lead-card-due-digest.js";
import { sincronizarTodasContas } from "../server/bancos.js";
import { organizarDriveNoCron } from "../server/drive-organizacao.js";
import centralVendasRotas from "../server/central-vendas/rotas.js";
// EPIC-025 (16/11): ponte da Dolores (agente do Claude Console), só leitura na etapa 1, token próprio.
import doloresPonteRotas from "../server/dolores/ponte.js";
import doloresWhatsappRotas from "../server/dolores/whatsapp.js";
import { executarRotinaCentralVendas } from "../server/central-vendas/rotina.js";
// EPIC-025 E6 (17/11): rondas e relatório diário da Dolores (cron próprio, CRON_SECRET em tempo constante).
import { cronAutorizado, tratarCronAvisos, tratarCronDolores } from "../server/dolores/rondas.js";
// EPIC-027 C7.2 (21/11): modelo padrão da API oficial (YCloud) enviado para aprovação pelo próprio servidor, uma vez, nos crons.
import { garantirModeloPadraoNoCron } from "../server/ycloud/modelos.js";
import { CAMINHOS_CRON_AVISOS, CAMINHOS_CRON_DOLORES } from "../shared/dolores/operacao.js";
import { erroParaLog } from "../server/dolores/erro-seguro.js";
import { revalidarPendentes } from "../server/juridico-revalidacao.js";
// EPIC-029 S-2: varredura de rascunhos de nota fiscal dentro dos crons que já existem.
import { gerarRascunhosNoCron } from "../server/fiscal/gerador.js";
// EPIC-029 S-5: captura das NFS-e recebidas pelo ADN no mesmo cron diário (sem cron novo). DESLIGADA: sem o cliente mTLS da S-4.
import { capturarRecebidasNoCron } from "../server/fiscal/distribuicao.js";
// EPIC-031 S-2 (26/11): nomes antigos dos arquivos de Projetos trocados no Drive pelo nome padrão, um lote por execução no cron da tarde.
import { renomearNomesDriveNoCron } from "../server/projetos-nome-drive.js";
import { filaDeDocumentosNoCron } from "../server/dolores/fila-documentos-cron.js";

const app = express();
// Pedido de 24/10: webhook do WhatsApp publicado na Vercel. Precisa do corpo bruto (assinatura),
// por isso ficam antes do express.json() — igual ao servidor local (server/_core/index.ts).
app.post("/api/whatsapp/webhook", express.raw({ type: "application/json" }), handleWhatsappWebhook);
app.post("/api/ycloud/webhook", express.raw({ type: "application/json", limit: "1mb" }), tratarWebhookYcloud);
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));
app.use("/api", async (_req, res, next) => {
  try { await ensureLeadCardDeadlineSchema(); next(); }
  catch (error) { console.error("[lead-card-deadline-schema]", error); res.status(503).json({ error: "CRM temporariamente indisponível" }); }
});

// ── Health ────────────────────────────────────
app.get("/api/health", async (_req, res) => {
  try {
    const db = getDb();
    await db.execute("SELECT 1" as any);
    return res.json({ ok: true, db: "connected" });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message ?? String(err) });
  }
});

// ── Auth ──────────────────────────────────────
// Login com limite de tentativas e senha regravada no formato forte (auditoria 04/12, SEG-03).
app.post("/api/auth/login", (req, res) => { void tratarLogin(req, res); });

app.post("/api/auth/logout", async (req, res) => {
  try {
    res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions(req));
  } catch {
    // ignore
  }
  return res.json({ ok: true });
});

// ── Admin setup (create/reset admin user) ─────
app.post("/api/auth/setup-admin", async (req, res) => {
  try {
    const setupToken = process.env.ADMIN_SETUP_TOKEN;
    if (!setupToken) {
      return res.status(403).json({ error: "Setup não configurado" });
    }
    const { token, email, password, name } = req.body as {
      token?: string; email?: string; password?: string; name?: string;
    };
    if (token !== setupToken) {
      return res.status(403).json({ error: "Token inválido" });
    }
    if (!email || !password) {
      return res.status(400).json({ error: "Email e senha são obrigatórios" });
    }
    const db = getDb();
    const passwordHash = hashPassword(password);
    const existing = await db.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1);

    if (existing.length > 0) {
      await db.update(users)
        .set({ passwordHash, role: "admin", name: name ?? existing[0].name })
        .where(eq(users.email, email.toLowerCase()));
      return res.json({ ok: true, action: "updated", email });
    } else {
      await db.insert(users).values({
        email: email.toLowerCase(),
        name: name ?? "Admin",
        passwordHash,
        role: "admin",
        openId: `admin_${Date.now()}`,
      });
      return res.json({ ok: true, action: "created", email });
    }
  } catch (err: any) {
    console.error("[auth/setup-admin]", err);
    return res.status(500).json({ error: "Erro interno", detail: err?.message });
  }
});

// ── Cron: lembrete de 30 dias p/ revisar as regras do MCMV ─
// Vercel não roda um processo persistente (server/_core/index.ts), então o
// setInterval de startMcmvRulesReminder() nunca dispara em produção aqui.
// Esta rota é chamada periodicamente pelo Vercel Cron (ver vercel.json).
app.get("/api/cron/mcmv-reminder", async (req, res) => {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: "Não autorizado" });
  }
  try {
    await checkAndSendReminder();
    return res.json({ ok: true });
  } catch (err: any) {
    console.error("[cron/mcmv-reminder]", err);
    return res.status(500).json({ error: "Erro interno", detail: err?.message });
  }
});

app.get("/api/cron/lead-card-due", async (req, res) => {
  const inicio = Date.now();
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: "Não autorizado" });
  try {
    const avisos = await sendLeadCardDueDigests();
    // Pedido de 25/10: sincronização diária das contas bancárias (Asaas/Pluggy) no mesmo cron diário.
    const bancos = await sincronizarTodasContas().catch(e => {
      console.error("[cron/bancos]", e instanceof Error ? e.message : e);
      return { erro: true };
    });
    // Pedido de 29/10: "Organizar Drive" no fim do mesmo cron diário (sem cron novo), com o tempo
    // que sobra (no máximo 45 s); a próxima execução continua de onde parou.
    const drive = await organizarDriveNoCron(inicio).catch(e => {
      console.error("[cron/organizar-drive]", e instanceof Error ? e.message : "falha");
      return { erro: true };
    });
    // Central de Vendas (12/11): lembretes, sequências, SLA e fila no mesmo cron diário (sem cron novo).
    const centralVendas = await executarRotinaCentralVendas({ limiteMs: 10_000 }).catch(e => {
      console.error("[cron/central-vendas]", e instanceof Error ? e.message : "falha");
      return { erro: true };
    });
    // EPIC-027 C7.2: modelo padrão da API oficial, DEPOIS de tudo e só com o tempo que sobra (no máximo 10 s, abortando as
    // chamadas à YCloud). Uma vez; no máximo 1 tentativa por dia e 3 no total; nunca lança nem muda a resposta deste cron.
    // EPIC-029 S-2: rascunhos de nota fiscal no mesmo cron diário (sem cron novo). Só com o gerador LIGADO na aba;
    // idempotente; nunca lança nem muda a resposta deste cron.
    // QA S-2 (M5): com prazo — no máximo 15 s e sempre deixando ~10 s para o modelo padrão abaixo; com menos de 5 s, pula.
    const fiscal = await gerarRascunhosNoCron(getDb, Math.min(15_000, 45_000 - (Date.now() - inicio)));
    // EPIC-029 S-5: NFS-e recebidas (ADN, por NSU), no máximo 10 s e sempre deixando ~10 s para o modelo padrão abaixo.
    // Sem o cliente da S-4 registrado (hoje), volta na hora sem banco nem rede; nunca lança nem muda a resposta deste cron.
    const fiscalRecebidas = await capturarRecebidasNoCron(getDb, Math.min(10_000, 45_000 - (Date.now() - inicio)));
    await garantirModeloPadraoNoCron(Math.min(10_000, 55_000 - (Date.now() - inicio)));
    // Jurídico (22/11): retentativa das conferências de assinatura pendentes por falha de rede, com o tempo que sobra
    // (no máximo 10 s). Nunca lança nem muda a resposta deste cron; timeout nunca vira válido.
    const juridico = await revalidarPendentes(Math.min(10_000, 57_000 - (Date.now() - inicio)));
    return res.json({ ok: true, ...avisos, bancos, drive, centralVendas, fiscal, fiscalRecebidas, juridico });
  }
  catch (error) { console.error("[cron/lead-card-due]", error); return res.status(500).json({ error: "Falha ao processar avisos" }); }
});

/** EPIC-033 S-6a: a fila dos documentos usa o tempo do cron até aqui (a função tem 60 s; ficam 6 s de margem). */
const PRAZO_FILA_DOCUMENTOS_MS = 54_000;

// ── Cron: rondas e relatório diário da Dolores (EPIC-025 E6) ─
// Só GET da Vercel com "Authorization: Bearer <CRON_SECRET>" (sem segredo configurado, recusa sempre). Query e corpo são
// ignorados: a janela, o alvo e o destino (só o número do dono) vêm do servidor. Tudo desligado por padrão; cabe em 45 s.
// EPIC-026 C4: o cron chama de hora em hora das 07h às 14h de Brasília (uma entrada diária por hora no vercel.json); os
// caminhos são fixos (CAMINHOS_CRON_DOLORES) e o fim do caminho é ignorado: a hora vem do relógio do servidor.
app.get([...CAMINHOS_CRON_DOLORES], async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const inicio = Date.now();
  let saida: { status: number; body: Record<string, unknown> };
  try {
    saida = await tratarCronDolores(req);
  } catch (err) {
    console.error("[cron/dolores]", erroParaLog(err));
    saida = { status: 500, body: { error: "Falha na rotina da Dolores" } };
  }
  // EPIC-027 C7.2: de hora em hora (07h–14h de Brasília), só com o segredo do cron e DEPOIS da Dolores, com o tempo que sobra
  // (no máximo 10 s, abortando as chamadas): o modelo padrão sai na primeira hora em que a integração está pronta. Nunca lança
  // nem muda a resposta (nem o erro) da Dolores.
  if (cronAutorizado(req.headers.authorization)) {
    // EPIC-029 S-2: rascunhos de nota fiscal também de hora em hora, nos crons que já existem (sem cron novo). Só com o
    // gerador ligado; idempotente; nunca lança nem muda a resposta (nem o erro) da Dolores.
    await gerarRascunhosNoCron(getDb, Math.min(15_000, 45_000 - (Date.now() - inicio)));
    await garantirModeloPadraoNoCron(Math.min(10_000, 55_000 - (Date.now() - inicio)));
    // EPIC-033 S-6a: por ÚLTIMO, com o que sobra até 54 s, a fila dos documentos dos grupos (classificação e notas de obra) anda
    // sozinha, pelas mesmas travas do botão e do webhook. Sem tempo (cada documento precisa de 30–38 s livres), fica para a próxima.
    // Nunca lança nem muda o status (nem o erro) da Dolores; só contagens vão na resposta.
    const filaDocumentos = await filaDeDocumentosNoCron(inicio + PRAZO_FILA_DOCUMENTOS_MS);
    if (saida.status === 200) saida = { ...saida, body: { ...saida.body, filaDocumentos } };
  }
  return res.status(saida.status).json(saida.body);
});

// ── Cron: avisos automáticos da Dolores à tarde (EPIC-027 C5-E4) ─
// 15h a 19h de Brasília (uma entrada diária por hora no vercel.json); de 07h a 14h os avisos rodam dentro da rotina acima. Mesmo
// segredo do cron; query, corpo e o fim do caminho são ignorados. Desligados por padrão (Integrações › Dolores — operação contínua).
app.get([...CAMINHOS_CRON_AVISOS], async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const inicio = Date.now();
  try {
    const saida = await tratarCronAvisos(req);
    // EPIC-031 S-2: DEPOIS dos avisos, só com o segredo do cron e com o tempo que sobra (no máximo 30 s, nunca além de 50 s do total): até 25 arquivos de
    // Projetos têm o NOME trocado no Drive pelo nome padrão (autorização do dono em 26/11). Sem pendência, só lê o banco.
    // Nunca lança nem muda o status da resposta; o resumo (só contagens) vai junto. Só escreve com
    // PROJETOS_NOME_DRIVE_ESCREVER=1 (sem ela, só confere: contagens, sem exemplos). Total do cron até 50 s.
    const nomesDrive = await renomearNomesDriveNoCron(cronAutorizado(req.headers.authorization), Math.min(30_000, 50_000 - (Date.now() - inicio)));
    // EPIC-033 S-6a: por último, a fila dos documentos dos grupos com o que sobra até 54 s (mesmas travas; nunca lança).
    const filaDocumentos = cronAutorizado(req.headers.authorization) ? await filaDeDocumentosNoCron(inicio + PRAZO_FILA_DOCUMENTOS_MS) : undefined;
    return res.status(saida.status).json(saida.status === 200 ? { ...saida.body, nomesDrive, filaDocumentos } : saida.body);
  } catch (err) {
    console.error("[cron/dolores-avisos]", erroParaLog(err));
    return res.status(500).json({ error: "Falha nos avisos da Dolores" });
  }
});

// ── All other routes (tRPC, uploads, webhooks) ─
app.use("/api", async (req, res, next) => {
  try {
    const router = express.Router();
    router.use(obraFotosRouter);
    router.use(whatsappMidiaRouter);
    router.use(obraMedicaoCaixaRouter);
    // Pedido de 24/10: envio de arquivos de Projetos (e da revisão) só existia no servidor local.
    router.use(projetoDocumentosRouter);
    router.use(imovelFotosRouter);
    router.use(usuarioDocumentosRouter);
    router.use(pciGeradorRotas);
    router.use(googleDriveRotas);
    // Pedido de 11/11: camadas do mapa do terreno (APP, vegetação, servidão, UCs…) no servidor.
    router.use(camadasTerrenoRotas);
    router.use(incorporacaoLogoRotas); // EPIC-024 S-02: logotipo do empreendimento
    // Central de Vendas (12/11): entrada de leads do site e da Logyca (token próprio).
    router.use(centralVendasRotas);
    // EPIC-025 (16/11): ponte da Dolores (Bearer DOLORES_PONTE_TOKEN).
    router.use(doloresPonteRotas);
    // EPIC-025 E2 (16/11): aviso da Evolution só da instância da Dolores (segredo próprio).
    router.use(doloresWhatsappRotas);
    router.post("/asaas/webhook", handleAsaasWebhook);
    router.post("/pluggy/webhook", handlePluggyWebhook);
    router.post("/whatsapp/evolution-webhook", handleEvolutionWebhook);
    router.use("/trpc", createExpressMiddleware({ router: appRouter, createContext }));
    router(req, res, next);
  } catch (err: any) {
    console.error("[api] router load error:", err);
    res.status(500).json({ error: "Erro interno", detail: err?.message });
  }
});

export default app;
