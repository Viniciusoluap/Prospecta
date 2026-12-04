import "dotenv/config";
import { tratarLogin } from "./login-seguro.js";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers.js";
import { createContext } from "./context.js";
import { serveStatic, setupVite } from "./vite.js";
import obraFotosRouter from "../routes/obra-fotos.js";
import { exigirTermoNasRotasRest } from "../consentimento-rest.js";
// Pedido de 25/10 (noite): mídia das conversas do WhatsApp guardada no banco.
import whatsappMidiaRouter from "../whatsapp-midia.js";
import projetoDocumentosRouter from "../routes/projeto-documentos.js";
import obraMedicaoCaixaRouter from "../routes/obra-medicao-caixa.js";
import imovelFotosRouter from "../routes/imovel-fotos.js";
// Lote 2, correção 04: documentos do usuário (perfil Engenheiro) guardados no banco.
import usuarioDocumentosRouter from "../usuario-documentos.js";
import pciGeradorRotas from "../pci-gerador.js";
import googleDriveRotas from "../routes/google-drive.js";
import camadasTerrenoRotas from "../routes/camadas-terreno.js";
import incorporacaoLogoRotas from "../routes/incorporacao-logo.js";
import { handleAsaasWebhook } from "../asaas-webhook.js";
import { handlePluggyWebhook } from "../pluggy-webhook.js";
import centralVendasRotas from "../central-vendas/rotas.js";
import doloresPonteRotas from "../dolores/ponte.js";
import doloresWhatsappRotas from "../dolores/whatsapp.js";
import { handleEvolutionWebhook } from "../whatsapp-evolution-webhook.js";
import { handleWhatsappWebhook } from "../whatsapp-webhook.js";
import { tratarWebhookYcloud } from "../ycloud/webhook.js";
import { startMcmvRulesReminder } from "../mcmv-rules-reminder.js";
import { getUserByEmail } from "../db.js";
import {
  hashPassword,
  verifyPassword,
  createSessionToken,
  SESSION_COOKIE_NAME,
} from "./auth-utils.js";
import { getSessionCookieOptions } from "./cookies.js";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) return port;
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);

  // WhatsApp Business webhook: same raw-body requirement, for HMAC verification
  app.post(
    "/api/whatsapp/webhook",
    express.raw({ type: "application/json" }),
    handleWhatsappWebhook
  );
  // EPIC-027 C7: aviso de entrega da YCloud — corpo bruto para a assinatura, antes do express.json()
  app.post("/api/ycloud/webhook", express.raw({ type: "application/json", limit: "1mb" }), tratarWebhookYcloud);

  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  // ── Auth routes ──────────────────────────────
  // Login com limite de tentativas e senha regravada no formato forte (auditoria 04/12, SEG-03).
  app.post("/api/auth/login", (req, res) => { void tratarLogin(req, res); });

  app.post("/api/auth/logout", (req, res) => {
    const cookieOpts = getSessionCookieOptions(req);
    res.clearCookie(SESSION_COOKIE_NAME, cookieOpts);
    return res.json({ ok: true });
  });

  // Upload de fotos
  // EPIC-033 S-5b: termo de consentimento também nas rotas REST com sessão (antes delas; webhooks e tokens próprios ficam fora).
  app.use("/api", exigirTermoNasRotasRest);
  app.use("/api", obraFotosRouter);
  app.use("/api", whatsappMidiaRouter);
  app.use("/api", obraMedicaoCaixaRouter);
  app.use("/api", projetoDocumentosRouter);
  app.use("/api", imovelFotosRouter);
  app.use("/api", usuarioDocumentosRouter);
  app.use("/api", pciGeradorRotas);
  app.use("/api", googleDriveRotas);
  app.use("/api", camadasTerrenoRotas);
  app.use("/api", incorporacaoLogoRotas); // EPIC-024 S-02
  // Central de Vendas (12/11): entrada de leads do site e da Logyca (token próprio).
  app.use("/api", centralVendasRotas);
  // EPIC-025 (16/11): ponte da Dolores (Bearer DOLORES_PONTE_TOKEN).
  app.use("/api", doloresPonteRotas);
  app.use("/api", doloresWhatsappRotas); // EPIC-025 E2: WhatsApp da Dolores
  // Asaas webhook
  app.post("/api/asaas/webhook", handleAsaasWebhook);
  app.post("/api/pluggy/webhook", handlePluggyWebhook);
  app.post("/api/whatsapp/evolution-webhook", handleEvolutionWebhook);

  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );

  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });

  startMcmvRulesReminder();
}

startServer().catch(console.error);
