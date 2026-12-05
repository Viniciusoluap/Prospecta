import { sincronizarUnidadesCenario } from "./incorporacao-unidades-cenario.js";
import { referenciasAtendimento, vincularAtendimento } from "../shared/incorporacao/atendimento-clientes.js";
import { COOKIE_NAME } from "../shared/const.js";
import { dataSemFusoParaGravar, instanteDeCampoDataHora, vencimentoEmDiasImperatriz } from "../shared/datas.js";
import { MAX_VERTICES_CONTORNO_APP, limparLargurasConfirmadas } from "../shared/geo/camadas-terreno.js";
import { CAMPOS_LIMPOS_AO_TROCAR_TERRENO, contornoAoSalvarApp } from "./incorporacao-app-contorno.js";
import { getSessionCookieOptions } from "./_core/cookies.js";
import { systemRouter } from "./_core/systemRouter.js";
import {
  adminProcedure,
  publicProcedure,
  protectedProcedure,
  router,
} from "./_core/trpc.js";
import { z } from "zod";
import { sql } from "drizzle-orm";
import { notifyOwner } from "./_core/notification.js";
import {
  createAsaasPayment,
  getAsaasPixQrCode,
  createOrUpdateAsaasCustomer,
} from "./_core/asaas.js";
import { ENV } from "./_core/env.js";
import * as db from "./db.js";
import { responsavelSemUsuario } from "../shared/tarefa-responsavel.js";
import { TRPCError } from "@trpc/server";
import { validateCPF, cleanCPF } from "../shared/cpf.js";
import { OBRA_STATUS_TODOS, validarMudancaStatusObra } from "../shared/obra-status.js";
import { mensagemBloqueioExclusao } from "../shared/lead-exclusao-definitiva.js";
import { LEAD_TEMPERATURAS } from "../shared/lead-temperature.js";
import { LEAD_INTERESSES } from "../shared/lead-fgts-interesse.js";
import {
  getChecklistGroups,
  getEstadoGeralOptions,
  CHECKLIST_MAX_FOTOS,
} from "../shared/avaliacao-checklist.js";
import { gerarSugestaoValor } from "./_core/avaliacao-ia.js";
import { buscarComparaveis } from "./_core/avaliacao-comparaveis.js";
import { scrapeUrl } from "./_core/imovel-scraper.js";
import { paymentSettingsRouter } from "./payment-settings-router.js";
import { regularizacaoRouter } from "./regularizacao-router.js";
import { portalRouter } from "./portal-router.js";
import { whatsappRouter } from "./whatsapp-router.js";
import { whatsappGruposRouter } from "./whatsapp-grupos-central.js";
// Central de Vendas (12/11/2026).
import { centralVendasRouter } from "./central-vendas/router.js";
// Maquete 3D (EPIC-022, 14/11/2026) — exclusivo do Prospecta.
import { maquete3dRouter, maquetePublicaRouter } from "./maquete-3d/router.js";
import { portalMaqueteRouter } from "./maquete-3d/venda.js";
import { podeUsarModulo, requireModule, requireModuloDoDestino, requireRole } from "./_core/rbac.js";
import { podeVerDetalhesObra } from "./obra-acesso.js";
import { bancarioRouter, pluggySettingsRouter } from "./bancos-router.js";
import { parseKmlTerreno } from "./_core/geo/kml.js";
import { avisoDoKmz, entradaArquivoTerreno, kmlDoEnvio } from "./incorporacao-terreno-arquivo.js";
import { fetchElevationGrid } from "./_core/geo/elevacao.js";
import { pesquisarMercado } from "./_core/incorporacao/mercado-ia.js";
import { pesquisarDadosPublicos } from "../shared/incorporacao/dados-publicos.js";
import { pesquisarMercadoImobiliario } from "./_core/incorporacao/mercado-anuncios.js";
import { carregarChaveGemini, carregarChaveTavily } from "./_core/incorporacao/segredos-mercado.js";
import { excluirProposta, mesclarNegociacaoParaGravar, parseNegociacao } from "../shared/incorporacao/negociacao.js";
import { financiamentoRouter } from "./financiamento-router.js";
import { juridicoRouter } from "./juridico-router.js";
import {
  agendaRouter,
  corretoresRouter,
  comissoesRouter,
  projetosRouter,
  mapaRouter,
} from "./operacional-router.js";
import { configuracoesRouter, primeiroAcessoRouter } from "./configuracoes-router.js";
import { consentimentoRouter } from "./consentimento.js";
import { integracoesRouter } from "./integracoes-router.js";
// EPIC-027 C7: API oficial do WhatsApp (YCloud) — campanhas por modelo aprovado. Só admin por papel.
import { whatsappOficialRouter } from "./ycloud/router.js";
import { doloresRouter } from "./dolores/router.js";
import { googleDriveRouter } from "./google-drive-router.js";
import { relatoriosRouter } from "./relatorios-router.js";
import { taxRouter } from "./tax-router.js";
import {
  createLeadServiceWithAutomation,
  ensureLeadServicesSchema,
  leadServicesRouter,
  linkRecordToLead,
} from "./lead-services-router.js";
import { enderecoAoVincular, leadContact, leadFullAddress } from "../shared/lead-snapshot.js";
import { propagarEnderecoDoLeadParaAvaliacoes } from "./avaliacao-endereco.js";
import { leadServices } from "../drizzle/schema.js";
import {
  LEAD_SERVICE_MODULE,
  LEAD_SERVICE_TYPES,
} from "../shared/lead-services.js";
import {
  calculateUtefBonus,
  extractLotteryTargetNumber,
  pickWinningNumber,
} from "../shared/raffle.js";
import { brokerPortalRouter } from "./broker-portal-router.js";
import { geoRouter } from "./geo-router.js";
import { consultaCadastralRouter } from "./consulta-cadastral.js";
// EPIC-029 S-2: rascunhos de nota fiscal (dentro da aba Contabilidade do BPO; nada é emitido).
import { fiscalRouter } from "./fiscal/router.js";
import { empreiteiroRouter, obraFinanceiroRouter } from "./obra-financeiro-router.js";
import { obraProgressoRouter } from "./obra-progresso-router.js";
import { obraLocalizacaoRouter, sincronizarImovelGeradoDaObra, garantirImovelCatalogoObra } from "./obra-localizacao.js";
import { duplicarLead } from "./lead-duplicar.js";
import { LEAD_FINALIZED_STAGE, LEAD_PIPELINE_KEYS, leadAceitaVencimento } from "../shared/lead-pipeline.js";
import { documentChunksRouter } from "./document-upload-chunks.js";
import { incorporationLogoRouter } from "./incorporacao-logo-router.js";
import { incorporationProposalRouter } from "./incorporacao-proposta-router.js";
// Lote 2, correção 04: perfil Engenheiro e documentos do usuário.
import { engenheirosRouter } from "./usuario-documentos.js";
import { pciGeradorRouter, pciModelosRouter } from "./pci-gerador.js";
import { projetoIncorporacaoRouter, salvarAprovacaoProjetoSincronizado } from "./projeto-incorporacao-sync.js";
import { leadDocumentsRouter } from "./lead-documents-router.js";
import { incorporacaoDocumentsRouter } from "./incorporacao-documents-router.js";
import { incorporationDueDiligenceRouter } from "./incorporacao-due-diligence-router.js";
import { incorporationUnitsRouter } from "./incorporacao-unidades-router.js";
import { incorporationMassStudiesRouter } from "./incorporacao-estudos-massa-router.js";
import { prepararLotesAvulsosParaGravar } from "../shared/incorporacao/lotes-avulsos.js";
import { excluirDefinitivo } from "./exclusao-definitiva.js";
import { arquivosDoLeadNoDrive, atualizarPlanilhaOrcamentoNoDrive, lixeiraDoLead } from "./drive-organizacao.js";
import { bpoRouter } from "./bpo-router.js";
import { ocultarSegredosDoLog } from "./_core/email-smtp.js";

async function validateStudySchedule(dataJson: string, key: "medicoes" | "marcos") {
  if (dataJson.length > 150_000) throw new TRPCError({ code: "BAD_REQUEST", message: "Cronograma muito extenso" });
  let data: Record<string, unknown>;
  try { data = JSON.parse(dataJson); } catch { throw new TRPCError({ code: "BAD_REQUEST", message: "Cronograma inválido" }); }
  if (!data || typeof data !== "object" || !Array.isArray(data[key]) || data[key].length > 500)
    throw new TRPCError({ code: "BAD_REQUEST", message: "Itens do cronograma inválidos" });
  const items = data[key] as Record<string, unknown>[];
  if (key === "medicoes" && data.riscos != null && !Array.isArray(data.riscos))
    throw new TRPCError({ code: "BAD_REQUEST", message: "Riscos de execução inválidos" });
  const risks = key === "medicoes" && Array.isArray(data.riscos) ? data.riscos as Record<string, unknown>[] : [];
  if (risks.length > 100 || risks.some((r) => !r || typeof r.id !== "string" ||
      typeof r.descricao !== "string" || !r.descricao.trim() || r.descricao.length > 1000 ||
      typeof r.mitigacao !== "string" || r.mitigacao.length > 2000 ||
      !["baixo", "medio", "alto"].includes(String(r.impacto)) ||
      !["aberto", "mitigado"].includes(String(r.status))))
    throw new TRPCError({ code: "BAD_REQUEST", message: "Riscos de execução inválidos" });
  if (items.some((i) => !i || typeof i !== "object"))
    throw new TRPCError({ code: "BAD_REQUEST", message: "Itens do cronograma inválidos" });
  if ([...items, ...risks].some((i) => i.responsavelId != null &&
      (typeof i.responsavelId !== "number" || !Number.isSafeInteger(i.responsavelId))))
    throw new TRPCError({ code: "BAD_REQUEST", message: "Responsável inválido" });
  const ids = Array.from(new Set([...items, ...risks].map((item) => item.responsavelId).filter((v): v is number => typeof v === "number")));
  const staff = await db.getIncorporationStaff();
  if (ids.some((id) => !Number.isSafeInteger(id) || !staff.some((u) => u.active && u.id === id)))
    throw new TRPCError({ code: "BAD_REQUEST", message: "Responsável inválido ou inativo" });
}

// Helper para gerar número de bilhete único
function generateTicketNumber(): string {
  return `TKT${Date.now()}${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
}

/** Identificação do cliente na avaliação, sempre do lead vinculado (EPIC-017). O endereço não entra: ver abaixo. */
function avaliacaoIdentityFields(lead: Parameters<typeof leadContact>[0]) {
  const contact = leadContact(lead);
  return {
    clienteNome: contact.name,
    clienteCpf: contact.cpf ?? undefined,
    clienteTel: contact.phone,
    clienteEmail: contact.email ?? undefined,
  };
}

/** Campos de cliente da avaliação derivados do lead na CRIAÇÃO (EPIC-017): identificação e endereço. */
function avaliacaoClientFields(lead: Parameters<typeof leadContact>[0]) {
  const contact = leadContact(lead);
  return {
    clienteNome: contact.name,
    clienteCpf: contact.cpf ?? undefined,
    clienteTel: contact.phone,
    clienteEmail: contact.email ?? undefined,
    endereco: contact.address,
    bairro: contact.neighborhood,
    cidade: contact.city,
    estado: contact.state,
  };
}

/** Responsável e corretor do lead precisam ser usuários reais com o papel certo. */
async function assertLeadAssignment(input: { responsibleUserId?: number | null; brokerId?: number | null }) {
  const check = await db.validateLeadAssignment(input);
  if (!check.responsibleOk)
    throw new TRPCError({ code: "BAD_REQUEST", message: "Responsável inválido: selecione um colaborador ou administrador cadastrado" });
  if (!check.brokerOk)
    throw new TRPCError({ code: "BAD_REQUEST", message: "Corretor inválido: selecione um corretor cadastrado" });
}

/** H3: exclusão definitiva é exclusiva do administrador (equipe com módulo CRM não pode). */
function exigirAdministrador(user: { role?: string | null } | null | undefined) {
  if (user?.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só o administrador pode excluir um lead definitivamente." });
}

/** Histórico de e-mails: só o admin (auditoria 04/12, SEG-02). */
function exigirAdminDosEmails(ctx: { user: { role: string; active?: boolean | null } }) {
  if (ctx.user.role !== "admin" || ctx.user.active === false) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Somente o administrador vê o histórico de e-mails" });
  }
}

/** EPIC-033 S-4 (C8): autor de uma atividade do lead feita na tela = o usuário logado (nome; sem nome, o número dele). */
export function autorDaAtividade(user: { id: number; name?: string | null }): string {
  return user.name?.trim() || `Usuário #${user.id}`;
}

/** Linhas de um `db.execute` em qualquer formato (Neon devolve `{ rows }`; arrays valem como estão). */
function linhasDoResultado(resultado: unknown): any[] {
  if (Array.isArray(resultado)) return resultado;
  const rows = (resultado as { rows?: unknown } | null)?.rows;
  return Array.isArray(rows) ? rows : [];
}

function ocultarSegredosDoRegistro<T extends { htmlContent: string }>(email: T): T {
  return { ...email, htmlContent: ocultarSegredosDoLog(email.htmlContent) };
}

/** EPIC-033 S-3 (B1): hora de tarefa digitada sem fuso é hora de Imperatriz (o servidor roda em UTC). */
function horaDaTarefa(v: string | Date | null | undefined): Date | null {
  try {
    return instanteDeCampoDataHora(v);
  } catch {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Prazo da tarefa inválido" });
  }
}

/** EPIC-033 S-3 (QA N-5): vistoria/prazo da avaliação são data só dia; texto inválido é recusado (não some em silêncio). */
function dataDaAvaliacao(v: string): Date {
  const d = dataSemFusoParaGravar(v);
  if (!d) throw new TRPCError({ code: "BAD_REQUEST", message: "Data da avaliação inválida" });
  return d;
}

/**
 * EPIC-033 S-5 (A6): imóvel aberto ao público só quando publicado no site; quem tem o módulo Imóveis vê qualquer um
 * (como antes). Responde "não encontrado" (undefined) em vez de "proibido", para não confirmar que o id existe.
 */
export function imovelVisivel<T extends { publicadoSite: boolean }>(
  imovel: T | undefined,
  user: { role: string; permissions?: string | null; active?: boolean | null } | null | undefined,
): T | undefined {
  if (!imovel) return undefined;
  if (imovel.publicadoSite) return imovel;
  return user && podeUsarModulo(user, "imoveis") ? imovel : undefined;
}

export const appRouter = router({
  system: systemRouter,
  paymentSettings: paymentSettingsRouter,
  regularizacao: regularizacaoRouter,
  portal: portalRouter,
  whatsapp: whatsappRouter,
  // EPIC-027 C2: grupos do WhatsApp na Central — admin e colaborador com o módulo WhatsApp (papel e módulo conferidos no router; o corretor nunca)
  whatsappGrupos: whatsappGruposRouter,
  centralVendas: centralVendasRouter,
  maquete3d: maquete3dRouter,
  maquetePublica: maquetePublicaRouter,
  portalMaquete: portalMaqueteRouter,
  financiamentos: financiamentoRouter,
  juridico: juridicoRouter,
  agenda: agendaRouter,
  corretores: corretoresRouter,
  comissoes: comissoesRouter,
  projetos: projetosRouter,
  mapa: mapaRouter,
  configuracoes: configuracoesRouter,
  integracoes: integracoesRouter,
  whatsappOficial: whatsappOficialRouter,
  // EPIC-025 E2: WhatsApp da Dolores — só admin (fora do mapa de módulos e com checagem de papel)
  dolores: doloresRouter,
  googleDrive: googleDriveRouter,
  primeiroAcesso: primeiroAcessoRouter,
  // EPIC-024 S-12: termo de consentimento (consulta só do admin por papel; aceite no login desligado por padrão)
  consentimento: consentimentoRouter,
  relatorios: relatoriosRouter,
  tax: taxRouter,
  leadServices: leadServicesRouter,
  leadDocuments: leadDocumentsRouter,
  documentChunks: documentChunksRouter,
  engenheiros: engenheirosRouter,
  projetoIncorporacao: projetoIncorporacaoRouter,
  brokerPortal: brokerPortalRouter,
  geo: geoRouter,
  // EPIC-029 S-1: cadastro automático por CNPJ (admin/colaborador com BPO ou Obras) e CEP (qualquer conta ativa), com limite por usuário
  consultaCadastral: consultaCadastralRouter,
  fiscal: fiscalRouter,
  obraFinanceiro: obraFinanceiroRouter,
  obraProgresso: obraProgressoRouter,
  obraLocalizacao: obraLocalizacaoRouter,
  // Lote 2, correção 03: Gerador de PCI (Obras) e modelos oficiais (só admin).
  pciGerador: pciGeradorRouter,
  pciModelos: pciModelosRouter,
  empreiteiro: empreiteiroRouter,
  auth: router({
    // Auditoria 04/12 (SEG-04): o navegador nunca recebe o hash da senha nem o token de primeiro acesso.
    me: publicProcedure.query(opts => {
      if (!opts.ctx.user) return opts.ctx.user;
      const { passwordHash: _hash, tokenPrimeiroAcesso: _token, tokenPrimeiroAcessoExpiraEm: _expira, ...publico } = opts.ctx.user;
      // Coluna nova com nome de segredo também fica de fora (QA da S-1).
      for (const campo of Object.keys(publico)) {
        if (/hash|token|secret|senha|password/i.test(campo)) delete (publico as Record<string, unknown>)[campo];
      }
      return publico;
    }),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  // ========== USER (USUÁRIO) ==========
  user: router({
    updateProfile: protectedProcedure
      .input(
        z.object({
          // EPIC-025 (QA R2 N2): o nome aparece para outros (tarefas, Dolores) — até 100 caracteres, uma linha só
          name: z.string().max(100, "O nome pode ter no máximo 100 caracteres.")
            .refine(n => !/[\u0000-\u001f\u007f\u2028\u2029]/.test(n), "O nome deve ter uma linha só, sem caracteres de controle.").optional(),
          // EPIC-034 C-1: e-mail opcional no perfil (vazio não apaga o e-mail de login); trocar exige confirmação.
          email: z.string().trim().max(320)
            .refine(v => v === "" || z.string().email().safeParse(v).success, "E-mail inválido.").optional(),
          cpf: z.string().max(14).optional(),
          phone: z.string().max(20).optional(),
          address: z.string().optional(),
          city: z.string().max(100).optional(),
          state: z.string().max(2).optional(),
          zipCode: z.string().max(10).optional(),
          avatarUrl: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // Validar CPF se fornecido
        if (input.cpf && cleanCPF(input.cpf).length === 11) {
          const cpfValidation = validateCPF(input.cpf);
          if (!cpfValidation.valid) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: cpfValidation.message,
            });
          }
        }

        // EPIC-034 C-1: o e-mail de login nunca é gravado direto daqui — vira pedido confirmado pelo endereço novo
        // (recusa antes de salvar o resto se o e-mail já for de outra conta).
        const { email, ...perfil } = input;
        const { pedirTrocaDeEmail, repositorioPadrao } = await import("./troca-email.js");
        const { sendEmail } = await import("./_core/email-smtp.js");
        const troca = await pedirTrocaDeEmail(ctx.user, email, { repo: repositorioPadrao, enviar: sendEmail });
        await db.updateUserProfile(ctx.user.id, perfil);
        return troca.situacao === "sem_mudanca"
          ? { success: true as const, emailPendente: null, emailEnviado: null }
          : { success: true as const, emailPendente: troca.emailPendente, emailEnviado: troca.emailEnviado };
      }),

    // EPIC-034 C-1: troca de e-mail de login aguardando confirmação (para a tela "Meu perfil" avisar).
    emailPendente: protectedProcedure.query(async ({ ctx }) => {
      const { repositorioPadrao } = await import("./troca-email.js");
      const pedido = await repositorioPadrao.pedidoDoUsuario(ctx.user.id);
      return pedido && pedido.expiraEm > new Date() ? { email: pedido.emailNovo, expiraEm: pedido.expiraEm } : null;
    }),

    // EPIC-034 C-1: link enviado ao e-mail novo (/confirmar-email/:token). Público: quem abre o link prova que controla
    // o endereço novo; as sessões antigas caem e a pessoa entra de novo com o e-mail novo.
    confirmarTrocaEmail: publicProcedure
      .input(z.object({ token: z.string().max(128) }))
      .mutation(async ({ input }) => {
        const { confirmarTrocaDeEmail, repositorioPadrao } = await import("./troca-email.js");
        const { emailNovo } = await confirmarTrocaDeEmail(input.token, repositorioPadrao);
        return { success: true as const, email: emailNovo };
      }),

    // Upload de avatar
    uploadAvatar: protectedProcedure
      .input(
        z.object({
          imageBase64: z.string(),
          mimeType: z.string(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const { storagePut } = await import("./storage.js");

        // Converter base64 para buffer
        const base64Data = input.imageBase64.replace(
          /^data:image\/\w+;base64,/,
          ""
        );
        const buffer = Buffer.from(base64Data, "base64");

        // Gerar nome único para o arquivo
        const extension = input.mimeType.split("/")[1] || "png";
        const fileName = `avatars/${ctx.user.id}-${Date.now()}.${extension}`;

        // Upload para S3
        const { url } = await storagePut(fileName, buffer, input.mimeType);

        // Atualizar URL no perfil do usuário
        await db.updateUserProfile(ctx.user.id, { avatarUrl: url });

        return { success: true, avatarUrl: url };
      }),
  }),

  // ========== DRAWS (SORTEIOS) ==========
  draws: router({
    list: publicProcedure.query(async () => {
      return db.getActiveDraws();
    }),

    getById: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        const draw = await db.getDrawById(input.id);
        if (!draw) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Sorteio não encontrado",
          });
        }
        return draw;
      }),

    create: protectedProcedure
      .input(
        z.object({
          title: z.string(),
          description: z.string().optional(),
          prizeAmount: z.number(),
          ticketPrice: z.number(),
          targetAmount: z.number(),
          drawDate: z.date().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        // Admin ou colaborador com o Ecossistema de Sorteio liberado
        requireModule(ctx, "sorteios");
        return db.createDraw(input);
      }),

    performDraw: protectedProcedure
      .input(
        z.object({
          drawId: z.number(),
          lotteryResult: z.string(), // Resultado da Loteria Federal
        })
      )
      .mutation(async ({ input, ctx }) => {
        // Apenas admin pode realizar sorteio
        requireModule(ctx, "sorteios");

        const draw = await db.getDrawById(input.drawId);
        if (!draw) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Sorteio não encontrado",
          });
        }

        if (draw.status !== "closed") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Sorteio ainda não foi fechado",
          });
        }

        // Regra publica (client/src/pages/FAQ.tsx): "Os 5 ultimos digitos do 1o
        // premio determinam o numero vencedor. Se nao houver bilhete
        // correspondente, vence o bilhete com numeracao imediatamente anterior."
        // Numero vencedor e buscado entre os NUMEROS INDIVIDUAIS vendidos
        // (ticket_numbers), nunca por indice/modulo sobre a contagem de linhas -
        // isso garante chance proporcional real a quantity.
        const targetNumber = extractLotteryTargetNumber(input.lotteryResult);
        if (targetNumber === null) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Resultado da loteria deve conter ao menos 5 dígitos",
          });
        }

        const soldNumberRows = await db.getTicketNumbersByDrawId(input.drawId);
        if (soldNumberRows.length === 0) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Nenhum bilhete confirmado para sorteio",
          });
        }

        const winningNumber = pickWinningNumber(
          soldNumberRows.map(r => r.number),
          targetNumber
        );
        if (winningNumber === null) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Não foi possível determinar um número vencedor",
          });
        }

        const winningRow = soldNumberRows.find(
          r => r.number === winningNumber
        )!;
        const winnerTicket = await db.getTicketById(winningRow.ticketId);
        if (!winnerTicket) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Bilhete vencedor não encontrado",
          });
        }

        // Atualizar sorteio com ganhador
        await db.updateDraw(input.drawId, {
          status: "drawn",
          winnerUserId: winnerTicket.userId,
          lotteryResult: input.lotteryResult,
        });

        // Creditar UTEFs ao ganhador (credito atomico - nao le saldo antes de escrever)
        await db.incrementUtefBalanceAtomic(
          winnerTicket.userId,
          draw.prizeAmount
        );
        await db.createUtefTransaction({
          userId: winnerTicket.userId,
          amount: draw.prizeAmount,
          type: "prize",
          description: `Prêmio do sorteio: ${draw.title} (número vencedor: ${String(winningNumber).padStart(5, "0")})`,
          relatedId: input.drawId,
        });

        return {
          success: true,
          winnerId: winnerTicket.userId,
          winnerTicket: winnerTicket.ticketNumber,
          winningNumber,
        };
      }),
  }),

  // ========== TICKETS (BILHETES) ==========
  tickets: router({
    myTickets: protectedProcedure.query(async ({ ctx }) => {
      requireRole(ctx, ["cliente"]);
      return db.getTicketsByUserId(ctx.user.id);
    }),

    purchase: protectedProcedure
      .input(
        z.object({
          drawId: z.number(),
          quantity: z.number().min(1),
          paymentMethod: z
            .enum(["pix", "credit_card", "boleto"])
            .default("pix"),
        })
      )
      .mutation(async ({ input, ctx }) => {
        // EPIC-033 S-7 (revarredura, N4): como o resto dos bilhetes, só a conta de cliente compra (cria cobrança no Asaas).
        requireRole(ctx, ["cliente"]);
        const draw = await db.getDrawById(input.drawId);
        if (!draw) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Sorteio não encontrado",
          });
        }

        if (draw.status !== "active") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Sorteio não está ativo",
          });
        }

        const totalPaid = draw.ticketPrice * input.quantity;
        const ticketNumber = generateTicketNumber();

        // Criar ou buscar cliente no Asaas
        const asaasCustomer = await createOrUpdateAsaasCustomer({
          name: ctx.user.name || "Cliente",
          email: ctx.user.email || undefined,
          cpfCnpj: ctx.user.cpf || undefined,
          externalReference: `user_${ctx.user.id}`,
        });

        // Criar cobrança no Asaas
        // EPIC-033 S-7c (N-4): vence "amanhã" no calendário de Imperatriz (AAAA-MM-DD), não em UTC.
        const dueDateStr = vencimentoEmDiasImperatriz(1);

        const asaasPayment = await createAsaasPayment({
          customer: asaasCustomer.id!,
          billingType:
            input.paymentMethod === "pix"
              ? "PIX"
              : input.paymentMethod === "credit_card"
                ? "CREDIT_CARD"
                : "BOLETO",
          value: totalPaid / 100, // Converter centavos para reais
          dueDate: dueDateStr,
          description: `${input.quantity} bilhete(s) - ${draw.title}`,
          externalReference: `ticket_purchase_${input.drawId}_${ctx.user.id}_${ticketNumber}`,
        });

        // Se for PIX, buscar QR Code
        let pixQrCode: string | undefined;
        let pixCopyPaste: string | undefined;

        if (input.paymentMethod === "pix" && asaasPayment.id) {
          const pixData = await getAsaasPixQrCode(asaasPayment.id);
          pixQrCode = pixData.encodedImage;
          pixCopyPaste = pixData.payload;
        }

        const ticket = await db.createTicket({
          drawId: input.drawId,
          userId: ctx.user.id,
          ticketNumber,
          quantity: input.quantity,
          totalPaid,
          paymentStatus: "pending",
          paymentMethod: input.paymentMethod,
          pixQrCode,
          pixCopyPaste,
          paymentProviderId: asaasPayment.id,
          legacyCheckoutSessionId: null,
        });

        // Ledger de idempotencia: a liquidacao real (confirmar bilhete, atribuir
        // numeros) so acontece uma vez, no webhook, via payment-settlement.ts.
        await db.createPaymentOrder({
          providerPaymentId: asaasPayment.id!,
          purpose: "ticket_purchase",
          userId: ctx.user.id,
          drawId: input.drawId,
          ticketId: ticket.id,
          quantity: input.quantity,
          principalAmount: totalPaid,
          bonusAmount: 0,
        });

        return {
          ticket,
          asaasPaymentId: asaasPayment.id,
          invoiceUrl: asaasPayment.invoiceUrl,
          bankSlipUrl: asaasPayment.bankSlipUrl,
          pixQrCode,
          pixCopyPaste,
          totalPaid,
        };
      }),

    // Consulta o status real do bilhete (nunca o define) - a confirmacao so
    // acontece via webhook do Asaas (server/payment-settlement.ts). Substituiu um
    // endpoint anterior ("confirmPayment") que permitia qualquer usuario autenticado
    // marcar o proprio bilhete como pago sem pagamento real (botao "Já Paguei -
    // Confirmar Pagamento", explicitamente rotulado como simulação na interface, mas
    // publicado em produção sem nenhuma verificação de pagamento).
    getStatus: protectedProcedure
      .input(z.object({ ticketId: z.number() }))
      .query(async ({ input, ctx }) => {
        const ticket = await db.getTicketById(input.ticketId);
        if (!ticket || ticket.userId !== ctx.user.id) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Bilhete não encontrado",
          });
        }
        return { paymentStatus: ticket.paymentStatus };
      }),
  }),

  // ========== UTEF ==========
  utef: router({
    balance: protectedProcedure.query(async ({ ctx }) => {
      requireRole(ctx, ["cliente"]);
      const balance = await db.getUtefBalance(ctx.user.id);
      return balance?.balance || 0;
    }),

    transactions: protectedProcedure.query(async ({ ctx }) => {
      requireRole(ctx, ["cliente"]);
      return db.getUtefTransactionsByUserId(ctx.user.id);
    }),

    purchase: protectedProcedure
      .input(
        z.object({
          amount: z.number().min(1),
          paymentMethod: z
            .enum(["pix", "credit_card", "boleto"])
            .default("pix"),
        })
      )
      .mutation(async ({ input, ctx }) => {
        // EPIC-033 S-7 (revarredura, N4): como o saldo e o extrato, só a conta de cliente compra (cria cobrança no Asaas).
        requireRole(ctx, ["cliente"]);
        // 1 UTEF = R$ 1,00
        const totalPrice = input.amount;
        const txId = `UTEF${Date.now()}${Math.random().toString(36).substring(2, 9).toUpperCase()}`;

        // Criar ou buscar cliente no Asaas
        const asaasCustomer = await createOrUpdateAsaasCustomer({
          name: ctx.user.name || "Cliente",
          email: ctx.user.email || undefined,
          cpfCnpj: ctx.user.cpf || undefined,
          externalReference: `user_${ctx.user.id}`,
        });

        // Criar cobrança no Asaas
        // EPIC-033 S-7c (N-4): vence "amanhã" no calendário de Imperatriz (AAAA-MM-DD), não em UTC.
        const dueDateStr = vencimentoEmDiasImperatriz(1);

        const asaasPayment = await createAsaasPayment({
          customer: asaasCustomer.id!,
          billingType:
            input.paymentMethod === "pix"
              ? "PIX"
              : input.paymentMethod === "credit_card"
                ? "CREDIT_CARD"
                : "BOLETO",
          value: totalPrice, // Já em reais
          dueDate: dueDateStr,
          description: `Compra de ${input.amount} UTEFs`,
          externalReference: `utef_purchase_${ctx.user.id}_${txId}`,
        });

        // Se for PIX, buscar QR Code
        let pixQrCode: string | undefined;
        let pixCopyPaste: string | undefined;

        if (input.paymentMethod === "pix" && asaasPayment.id) {
          const pixData = await getAsaasPixQrCode(asaasPayment.id);
          pixQrCode = pixData.encodedImage;
          pixCopyPaste = pixData.payload;
        }

        await db.createPaymentOrder({
          providerPaymentId: asaasPayment.id!,
          purpose: "utef_purchase",
          userId: ctx.user.id,
          principalAmount: input.amount,
          bonusAmount: calculateUtefBonus(input.amount),
        });

        return {
          asaasPaymentId: asaasPayment.id,
          invoiceUrl: asaasPayment.invoiceUrl,
          bankSlipUrl: asaasPayment.bankSlipUrl,
          pixQrCode,
          pixCopyPaste,
          totalPrice,
          bonus: calculateUtefBonus(input.amount),
          totalUtef: input.amount + calculateUtefBonus(input.amount),
        };
      }),
  }),

  // ========== PRODUCTS (PRODUTOS) ==========
  products: router({
    list: publicProcedure
      .input(
        z.object({
          category: z.enum(["real_estate", "financial", "nautical"]).optional(),
        })
      )
      .query(async ({ input }) => {
        return db.getProducts(input.category);
      }),

    getById: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        const product = await db.getProductById(input.id);
        if (!product) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Produto não encontrado",
          });
        }
        return product;
      }),

    create: protectedProcedure
      .input(
        z.object({
          category: z.enum(["real_estate", "financial", "nautical"]),
          title: z.string(),
          description: z.string().optional(),
          priceUtef: z.number(),
          imageUrl: z.string().optional(),
          details: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        // Admin ou colaborador com o Ecossistema de Sorteio liberado
        requireModule(ctx, "sorteios");
        return db.createProduct(input);
      }),

    uploadImage: protectedProcedure
      .input(
        z.object({
          fileName: z.string().trim().min(1).max(255),
          mimeType: z.enum([
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/heic",
            "image/heif",
          ]),
          base64: z.string().min(1),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "sorteios");
        const base64Data = input.base64.replace(
          /^data:image\/[a-zA-Z0-9.+-]+;base64,/,
          ""
        );
        const buffer = Buffer.from(base64Data, "base64");
        if (!buffer.length || buffer.length > 10 * 1024 * 1024) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "A imagem deve ter no máximo 10 MB",
          });
        }
        const extensions: Record<string, string> = {
          "image/jpeg": "jpg",
          "image/png": "png",
          "image/webp": "webp",
          "image/heic": "heic",
          "image/heif": "heif",
        };
        const { storagePut } = await import("./storage.js");
        const { url } = await storagePut(
          `products/${ctx.user.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extensions[input.mimeType]}`,
          buffer,
          input.mimeType
        );
        return { url };
      }),

    convert: protectedProcedure
      .input(
        z.object({
          productId: z.number(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const product = await db.getProductById(input.productId);
        if (!product) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Produto não encontrado",
          });
        }

        // Debito atomico e condicional - evita gasto duplicado por duas conversoes
        // concorrentes lendo o mesmo saldo antes de qualquer escrita.
        const debited = await db.decrementUtefBalanceAtomic(
          ctx.user.id,
          product.priceUtef
        );
        if (!debited) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Saldo insuficiente de UTEF",
          });
        }

        await db.createUtefTransaction({
          userId: ctx.user.id,
          amount: -product.priceUtef,
          type: "conversion",
          description: `Conversão em: ${product.title}`,
          relatedId: product.id,
        });

        // Criar registro de conversão
        const conversion = await db.createProductConversion({
          userId: ctx.user.id,
          productId: product.id,
          utefAmount: product.priceUtef,
          status: "pending",
        });

        // Criar notificação
        await db.createNotification({
          userId: ctx.user.id,
          title: "Conversão Realizada",
          message: `Você converteu ${product.priceUtef} UTEFs em: ${product.title}`,
          type: "utef_update",
          relatedId: conversion.id,
          actionUrl: "/portal/conversoes",
        });

        return { success: true, conversion };
      }),

    myConversions: protectedProcedure.query(async ({ ctx }) => {
      requireRole(ctx, ["cliente"]);
      return db.getConversionsByUserId(ctx.user.id);
    }),
  }),

  // ========== CONSTRUCTION (OBRAS) ==========
  construction: router({
    // EPIC-017: inclui os dados cadastrais que migram do lead para a obra.
    leadOptions: adminProcedure.query(() => db.getLeadContactOptions()),
    createAdminProject: adminProcedure
      .input(z.object({
        title: z.string().trim().min(2).max(255),
        // EPIC-017: obra sempre nasce de um lead do CRM; nada de cadastro avulso.
        leadId: z.number().int().positive(),
        address: z.string().trim().optional(),
        projectType: z.string().trim().optional(),
        totalArea: z.number().positive().optional(),
        startDate: z.date().optional(),
        estimatedEndDate: z.date().optional(),
        notes: z.string().trim().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const lead = await db.getLeadById(input.leadId);
        if (!lead) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Lead não encontrado" });
        }
        if (input.startDate && input.estimatedEndDate && input.estimatedEndDate < input.startDate) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "O término previsto antecede o início" });
        }
        // Um cadastro administrativo pode ser iniciado sem conta de portal.
        // O vínculo CRM é feito pelo identificador existente, sem duplicar clientes;
        // endereço, cidade e UF migram do lead quando não informados para a obra.
        const project = await db.createProject({
          ...input,
          address: input.address || leadFullAddress(lead) || undefined,
          city: lead.city || undefined,
          state: lead.state || undefined,
          userId: null,
          status: "planning",
          progress: 0,
        });
        await linkRecordToLead("obras", input.leadId, project.id);
        if (project.address?.trim()) await garantirImovelCatalogoObra(project.id, ctx.user.id);
        return project;
      }),
    // Listar obras do usuário
    myProjects: protectedProcedure.query(async ({ ctx }) => {
      await ensureLeadServicesSchema();
      return db.getProjectsByUserId(ctx.user.id);
    }),

    // Listar TODAS as obras (admin ou colaborador com Obras)
    allProjects: protectedProcedure.query(async ({ ctx }) => {
      requireModule(ctx, "obras");
      await ensureLeadServicesSchema();
      return db.getAllProjects();
    }),

    // Obter detalhes completos de uma obra (com etapas e fotos)
    getProjectDetails: protectedProcedure
      .input(z.object({ projectId: z.number() }))
      .query(async ({ input, ctx }) => {
        const project = await db.getProjectWithDetails(input.projectId);
        if (!project) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Obra não encontrada",
          });
        }
        // Proprietário, admin ou (pedido de 15/10) o empreiteiro vinculado à obra.
        // Regra única, também usada pela galeria de Detalhes (Lote 02, correção 02).
        if (!podeVerDetalhesObra(ctx.user, project)) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Acesso negado" });
        }
        return project;
      }),

    // Criar nova obra
    createProject: protectedProcedure
      .input(
        z.object({
          title: z.string().min(1),
          address: z.string().optional(),
          projectType: z.string().optional(),
          totalArea: z.number().optional(),
          estimatedCost: z.number().optional(),
          startDate: z.date().optional(),
          estimatedEndDate: z.date().optional(),
          notes: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        // EPIC-033 S-5 (A9/SEG-15, decisão 6 do dono): criar obra só admin e colaborador com o módulo Obras.
        requireModule(ctx, "obras", "Só o administrador ou quem tem o módulo Obras cria obra.");
        const project = await db.createProject({
          ...input,
          userId: ctx.user.id,
          status: "planning",
          progress: 0,
        });
        if (project.address?.trim()) await garantirImovelCatalogoObra(project.id, ctx.user.id);
        return project;
      }),

    // Atualizar obra. Tipo de projeto, cliente e corretor são do CRM e não
    // são aceitos aqui (Lote 1 — itens 08, 09 e 24).
    updateProject: adminProcedure
      .input(
        z.object({
          projectId: z.number(),
          title: z.string().optional(),
          address: z.string().optional(),
          // EPIC-033 S-4 (C6, DH-10): null = apagado na tela (grava NULL); antes, apagar uma data da obra não apagava.
          totalArea: z.number().nullable().optional(),
          // Valores financeiros ficam em obraFinanceiro.salvarValores (Lote 2).
          cefBranch: z.string().max(255).nullable().optional(),
          // Datas e status
          startDate: z.date().nullable().optional(),
          estimatedEndDate: z.date().nullable().optional(),
          actualEndDate: z.date().nullable().optional(),
          status: z.enum(OBRA_STATUS_TODOS).optional(),
          // EPIC-020 Lote 4: progresso não é mais digitado (obraProgresso.salvar).
          notes: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const { projectId, ...updates } = input;
        const project = await db.getProjectById(projectId);
        if (!project) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Obra não encontrada",
          });
        }
        if (updates.status) {
          const erroStatus = validarMudancaStatusObra(project.status, updates.status);
          if (erroStatus) throw new TRPCError({ code: "BAD_REQUEST", message: erroStatus });
        }
        await db.updateProject(projectId, updates);
        if (updates.address?.trim() || project.address?.trim()) await garantirImovelCatalogoObra(projectId, ctx.user.id);
        if (project.imovelId && (updates.title !== undefined || updates.address !== undefined))
          await sincronizarImovelGeradoDaObra(projectId, project.title);
        return { success: true };
      }),

    // Item 01/03 + pedido A6: excluir obra definitivamente (só admin), junto com
    // movimentos financeiros, aportes, medições e comissões dela.
    deleteProject: adminProcedure
      .input(z.object({ projectId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        const { excluido } = await excluirDefinitivo("obra", input.projectId, ctx.user);
        if (!excluido) throw new TRPCError({ code: "NOT_FOUND", message: "Obra não encontrada" });
        return { success: true };
      }),

    // ========== ETAPAS ==========

    // Criar etapa
    createStage: protectedProcedure
      .input(
        z.object({
          projectId: z.number(),
          name: z.string().min(1),
          description: z.string().optional(),
          orderIndex: z.number(),
          estimatedCost: z.number().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const project = await db.getProjectById(input.projectId);
        if (!project) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Obra não encontrada",
          });
        }
        if (project.userId !== ctx.user.id && !podeUsarModulo(ctx.user, "obras")) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Acesso negado" });
        }
        const stage = await db.createStage(input);
        return stage;
      }),

    // Atualizar etapa
    updateStage: protectedProcedure
      .input(
        z.object({
          stageId: z.number(),
          name: z.string().optional(),
          description: z.string().optional(),
          status: z.enum(["pending", "in_progress", "completed"]).optional(),
          startDate: z.date().optional(),
          endDate: z.date().optional(),
          actualCost: z.number().optional(),
          notes: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const { stageId, ...updates } = input;
        const stage = await db.getStageById(stageId);
        if (!stage) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Etapa não encontrada",
          });
        }
        const project = await db.getProjectById(stage.projectId);
        if (
          !project ||
          (project.userId !== ctx.user.id && !podeUsarModulo(ctx.user, "obras"))
        ) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Acesso negado" });
        }
        await db.updateStage(stageId, updates);
        return { success: true };
      }),

    // Deletar etapa
    deleteStage: protectedProcedure
      .input(z.object({ stageId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const stage = await db.getStageById(input.stageId);
        if (!stage) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Etapa não encontrada",
          });
        }
        const project = await db.getProjectById(stage.projectId);
        if (
          !project ||
          (project.userId !== ctx.user.id && !podeUsarModulo(ctx.user, "obras"))
        ) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Acesso negado" });
        }
        await db.deleteStage(input.stageId);
        return { success: true };
      }),

    // ========== FOTOS ==========
    // EPIC-020 Lote 4: envio em /api/obras/:id/fotos (server/routes/obra-fotos.ts);
    // legenda, marcação para o relatório e exclusão em obraProgresso.*.
  }),

  // ========== PROJECT BUDGET REQUESTS (ORÇAMENTOS) ==========
  budgetRequests: router({
    // Criar solicitação de orçamento (pública)
    create: publicProcedure
      .input(
        z.object({
          userId: z.number().optional(),
          // EPIC-033 S-7 (revarredura, segurança N5): formulário público com tamanho máximo (o das colunas; mensagem 5.000).
          name: z.string().min(1).max(255),
          email: z.string().email().max(320),
          phone: z.string().max(20).optional(),
          city: z.string().max(255).optional(),
          projectType: z.string().max(100).optional(),
          hasLot: z.enum(["yes", "no", "not_sure"]).optional(),
          message: z.string().max(5000).optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        // EPIC-033 S-5 (A7/SEG-07): freio por IP; o `userId` enviado pelo público é ignorado (vale só a sessão).
        const { limitarFormularioPublico, podeAvisarEquipe, podeEnviarConfirmacao } = await import("./_core/limite-publico.js");
        await limitarFormularioPublico(ctx.req);
        const { userId: _ignorado, ...dados } = input;
        const request = await db.createBudgetRequest({
          ...dados,
          userId: ctx.user?.id,
          status: "pending",
        });

        // Notificar admin sobre novo orçamento (notificação interna da plataforma)
        await notifyOwner({
          title: "🏗️ Novo Orçamento Recebido",
          content: `Nome: ${input.name}\nEmail: ${input.email}\nTelefone: ${input.phone || "Não informado"}\nCidade: ${input.city || "Não informada"}\nTipo: ${input.projectType || "Não especificado"}\nPossui lote: ${input.hasLot === "yes" ? "Sim" : input.hasLot === "no" ? "Não" : "Não tem certeza"}\n\nMensagem: ${input.message || "Nenhuma mensagem adicional"}`,
        });

        const { sendEmail, budgetConfirmationTemplate, notifyAdminByEmail } =
          await import("./_core/email-smtp.js");

        // Notificar admin por e-mail também - a notificação interna acima não chega
        // na caixa de entrada, só o e-mail de verdade garante que a mensagem é vista.
        // S-5: com teto por hora (acima dele o pedido fica só em Orçamentos).
        if (await podeAvisarEquipe()) await notifyAdminByEmail({
          titulo: "Novo orçamento recebido pelo site",
          linhas: [
            { label: "Nome", valor: input.name },
            { label: "Email", valor: input.email },
            { label: "Telefone", valor: input.phone || "" },
            { label: "Cidade", valor: input.city || "" },
            { label: "Tipo de projeto", valor: input.projectType || "" },
            {
              label: "Possui lote",
              valor:
                input.hasLot === "yes"
                  ? "Sim"
                  : input.hasLot === "no"
                    ? "Não"
                    : input.hasLot === "not_sure"
                      ? "Não tem certeza"
                      : "",
            },
            { label: "Mensagem", valor: input.message || "" },
          ],
        });

        // Enviar email de confirmação para o cliente. S-5: no máximo 2 por endereço por dia (o SMTP da empresa
        // não serve para encher a caixa de terceiros); acima disso o pedido fica gravado e a equipe já foi avisada.
        const template = budgetConfirmationTemplate({
          name: input.name,
          projectType: input.projectType,
          city: input.city,
        });
        if (await podeEnviarConfirmacao(input.email)) await sendEmail({
          to: input.email,
          subject: template.subject,
          html: template.html,
          recipientName: input.name,
          templateType: "budget_confirmation",
          metadata: {
            projectType: input.projectType || "Projeto personalizado",
            city: input.city || "Não informada",
            budgetId: request.id,
          },
        });

        return request;
      }),

    // Listar TODOS os orçamentos (apenas admin)
    getAll: protectedProcedure.query(async ({ ctx }) => {
      requireModule(ctx, "projetos");
      return db.getAllBudgetRequests();
    }),

    // Obter orçamento por ID (apenas admin)
    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        requireModule(ctx, "projetos");
        const request = await db.getBudgetRequestById(input.id);
        if (!request) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Orçamento não encontrado",
          });
        }
        return request;
      }),

    // Atualizar orçamento (apenas admin)
    update: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          status: z
            .enum([
              "pending",
              "contacted",
              "in_negotiation",
              "converted",
              "cancelled",
            ])
            .optional(),
          adminNotes: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "projetos");
        const { id, ...updates } = input;

        // Buscar dados do orçamento antes de atualizar
        const request = await db.getBudgetRequestById(id);
        if (!request) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Orçamento não encontrado",
          });
        }

        await db.updateBudgetRequest(id, updates);

        // Enviar email de atualização se o status mudou
        if (input.status && input.status !== request.status) {
          const { sendBudgetUpdateEmail } = await import(
            "./_core/email-smtp.js"
          );
          const statusLabels: Record<string, string> = {
            pending: "Pendente",
            contacted: "Contatado",
            in_negotiation: "Em Negociação",
            converted: "Convertido",
            cancelled: "Cancelado",
          };

          await sendBudgetUpdateEmail({
            name: request.name,
            email: request.email,
            status: statusLabels[input.status] || input.status,
            notes: input.adminNotes,
            budgetId: id,
          });
        }

        return { success: true };
      }),

    // Deletar orçamento (apenas admin)
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "projetos");
        await db.deleteBudgetRequest(input.id);
        return { success: true };
      }),
  }),

  // Analytics Router
  // EPIC-033 S-5 (A9/SEG-17, decisão 7 do dono): Painel gerencial só para o admin ou o colaborador com o módulo próprio
  // "Painel gerencial" (marcado em Usuários e acesso). Antes era aberto a qualquer colaborador ativo.
  analytics: router({
    // Obter estatísticas gerais (apenas admin)
    getStats: protectedProcedure.query(async ({ ctx }) => {
      requireModule(ctx, "painelGerencial");
      return db.getAnalyticsStats();
    }),

    // Obter orçamentos por status (apenas admin)
    getBudgetRequestsByStatus: protectedProcedure.query(async ({ ctx }) => {
      requireModule(ctx, "painelGerencial");
      return db.getBudgetRequestsByStatus();
    }),

    // Obter obras por status (apenas admin)
    getProjectsByStatus: protectedProcedure.query(async ({ ctx }) => {
      requireModule(ctx, "painelGerencial");
      return db.getProjectsByStatus();
    }),

    // Obter orçamentos recentes (apenas admin)
    getRecentBudgetRequests: protectedProcedure
      .input(z.object({ limit: z.number().optional() }))
      .query(async ({ input, ctx }) => {
        requireModule(ctx, "painelGerencial");
        return db.getRecentBudgetRequests(input.limit);
      }),

    getManagementDashboard: protectedProcedure.query(async ({ ctx }) => {
      requireModule(ctx, "painelGerencial");
      return db.getManagementDashboardData();
    }),

    saveMonthlyGoal: protectedProcedure
      .input(z.object({ value: z.number().min(0).max(1_000_000_000) }))
      .mutation(async ({ ctx, input }) => {
        requireModule(ctx, "painelGerencial");
        await db.saveDashboardSetting(
          "monthly_sales_goal",
          String(input.value)
        );
        return { success: true };
      }),
  }),

  // Email Logs Router — só o admin (auditoria 04/12, SEG-02): o histórico mostra e-mails de outras pessoas.
  // O link de definir senha sai oculto também nos registros antigos (só na leitura; nada é alterado no banco).
  emails: router({
    getAll: protectedProcedure.query(async ({ ctx }) => {
      exigirAdminDosEmails(ctx);
      return (await db.getAllEmailLogs()).map(ocultarSegredosDoRegistro);
    }),

    getRecent: protectedProcedure
      .input(z.object({ limit: z.number().optional() }))
      .query(async ({ input, ctx }) => {
        exigirAdminDosEmails(ctx);
        return (await db.getRecentEmailLogs(input.limit)).map(ocultarSegredosDoRegistro);
      }),

    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        exigirAdminDosEmails(ctx);
        const email = await db.getEmailLogById(input.id);
        if (!email) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Email não encontrado",
          });
        }
        return ocultarSegredosDoRegistro(email);
      }),
  }),

  // Notificações In-App
  notifications: router({
    // Listar todas as notificações do usuário
    getAll: protectedProcedure.query(async ({ ctx }) => {
      return db.getUserNotifications(ctx.user.id);
    }),

    // Listar notificações não lidas
    getUnread: protectedProcedure.query(async ({ ctx }) => {
      return db.getUnreadNotifications(ctx.user.id);
    }),

    // Contar notificações não lidas
    getUnreadCount: protectedProcedure.query(async ({ ctx }) => {
      return db.getUnreadNotificationCount(ctx.user.id);
    }),

    // Marcar notificação como lida
    markAsRead: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        // Verificar se a notificação pertence ao usuário
        const notifications = await db.getUserNotifications(ctx.user.id);
        const notification = notifications.find(n => n.id === input.id);

        if (!notification) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Notificação não encontrada",
          });
        }

        await db.markNotificationAsRead(input.id);
        return { success: true };
      }),

    // Marcar todas as notificações como lidas
    markAllAsRead: protectedProcedure.mutation(async ({ ctx }) => {
      await db.markAllNotificationsAsRead(ctx.user.id);
      return { success: true };
    }),
  }),

  // ========== CRM — LEADS ==========
  leads: router({
    /** Lote 23/10, etapa 6: "Duplicar lead" — lead novo com dados e documentos, sem serviços. */
    duplicate: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "crm");
        return duplicarLead(input.id, { id: ctx.user.id, nome: ctx.user.name || `admin:${ctx.user.id}` });
      }),

    deletionContext: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        requireModule(ctx, "crm");
        const lead = await db.getLeadById(input.id);
        if (!lead) throw new TRPCError({ code: "NOT_FOUND" });
        return db.getLeadDeletionContext(input.id);
      }),

    softDelete: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "crm");
        const changed = await db.setLeadDeleted(input.id, ctx.user.id, true);
        if (!changed) throw new TRPCError({ code: "CONFLICT", message: "Lead inexistente ou já excluído" });
        return { success: true };
      }),

    restore: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "crm");
        const changed = await db.setLeadDeleted(input.id, ctx.user.id, false);
        if (!changed) throw new TRPCError({ code: "CONFLICT", message: "Lead inexistente ou ativo" });
        return { success: true };
      }),

    // Pedido de 23/10 (H3): exclusão definitiva só de lead arquivado, só admin,
    // e só sem vínculos (obra, financiamento, comissões via obra, documentos...).
    permanentDeletionContext: adminProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        exigirAdministrador(ctx.user);
        const lead = await db.getLeadById(input.id);
        if (!lead) throw new TRPCError({ code: "NOT_FOUND", message: "Lead não encontrado." });
        const vinculos = await db.getLeadVinculosExclusao(input.id);
        return { arquivado: lead.deletedAt !== null, vinculos, bloqueio: mensagemBloqueioExclusao(vinculos) };
      }),

    permanentDelete: adminProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        exigirAdministrador(ctx.user);
        const lead = await db.getLeadById(input.id);
        if (!lead) throw new TRPCError({ code: "NOT_FOUND", message: "Lead não encontrado." });
        if (lead.deletedAt === null) throw new TRPCError({ code: "BAD_REQUEST", message: "Só leads arquivados podem ser excluídos definitivamente. Arquive o lead primeiro." });
        const bloqueio = mensagemBloqueioExclusao(await db.getLeadVinculosExclusao(input.id));
        if (bloqueio) throw new TRPCError({ code: "CONFLICT", message: bloqueio });
        // Arquivos do lead no Drive lidos antes: depois da exclusão os vínculos somem.
        const arquivosNoDrive = await arquivosDoLeadNoDrive(input.id);
        if (!await db.excluirLeadArquivadoDefinitivamente(input.id)) {
          throw new TRPCError({ code: "CONFLICT", message: "O lead mudou enquanto era excluído (foi recuperado ou ganhou um vínculo). Atualize a lista e tente de novo." });
        }
        // Pedido de 29/10: a pasta Clientes/<Nome (nº id)> vai para a lixeira do Drive (30 dias).
        // Antes, documentos compartilhados com lead duplicado e mídias de WhatsApp saem da pasta;
        // se algo falhar, a pasta fica para o "Organizar Drive".
        await lixeiraDoLead(input.id, arquivosNoDrive);
        return { success: true };
      }),

    list: protectedProcedure
      .input(
        z
          .object({
            stage: z.string().optional(),
            responsible: z.string().optional(),
            temperature: z.string().optional(),
            city: z.string().optional(),
            includeDeleted: z.boolean().optional(),
          })
          .optional()
      )
      .query(async ({ input, ctx }) => {
        requireModule(ctx, "crm");
        return db.getAllLeads(input || {});
      }),

    /** Responsáveis e corretores reais (EPIC-017, stories 1.6 e 1.8). */
    assignmentOptions: protectedProcedure.query(async ({ ctx }) => {
      requireModule(ctx, "crm");
      return db.getLeadAssignmentOptions();
    }),

    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        requireModule(ctx, "crm");
        const lead = await db.getLeadById(input.id);
        if (!lead) throw new TRPCError({ code: "NOT_FOUND" });
        const [activities, documents, followUps] = await Promise.all([
          db.getLeadActivities(input.id),
          db.getLeadDocuments(input.id),
          db.getLeadFollowUps(input.id),
        ]);
        return { ...lead, activities, documents, followUps };
      }),

    create: protectedProcedure
      .input(
        z.object({
          name: z.string().min(2),
          phone: z.string().optional(),
          email: z.string().email().optional(),
          city: z.string().optional(),
          state: z.string().optional(),
          type: z
            .enum([
              "new_lead",
              "in_process",
              "broker",
              "employee",
              "supplier",
              "vip",
            ])
            .optional(),
          temperature: z.enum(LEAD_TEMPERATURAS).optional(),
          simulationValue: z.number().finite().min(0).max(9_999_999_999_999.99)
            .transform(value => value.toFixed(2)).optional(),
          negotiatedValue: z.number().finite().min(0).max(9_999_999_999_999.99).transform(v => v.toFixed(2)).nullable().optional(),
          cardDueDate: z.string().nullable().optional(),
          // Item 9 (18/10): o cadastro escolhe o estágio do funil (antes "Tipo de Lead").
          stage: z.enum(LEAD_PIPELINE_KEYS).optional(),
          // Renda/tipo de renda saíram do formulário (EPIC-017, story 1.6) e
          // seguem aceitos apenas por compatibilidade com integrações antigas.
          income: z.string().optional(),
          incomeType: z.enum(["formal", "informal", "irpf"]).optional(),
          fgtsAmount: z.string().optional(),
          pisFgts: z.string().optional(),
          hasSpouse: z.number().optional(),
          spouseName: z.string().optional(),
          sourceChannel: z.string().optional(),
          notes: z.string().optional(),
          cpf: z.string().trim().max(14).optional(),
          address: z.string().trim().max(500).optional(),
          neighborhood: z.string().trim().max(100).optional(),
          responsibleUserId: z.number().int().positive().nullable().optional(),
          brokerId: z.number().int().positive().nullable().optional(),
          services: z.array(z.enum(LEAD_SERVICE_TYPES)).max(20).optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "crm");
        if (leadAceitaVencimento(input.stage) && input.cardDueDate !== undefined) {
          const { validateCardDueDate } = await import("./lead-card-deadline-schema.js");
          try { validateCardDueDate(input.cardDueDate); }
          catch { throw new TRPCError({ code: "BAD_REQUEST", message: "Data de vencimento inválida" }); }
        }
        // Serviços marcados no cadastro criam registros nos módulos de destino.
        for (const serviceType of input.services ?? []) requireModuloDoDestino(ctx, LEAD_SERVICE_MODULE[serviceType]);
        await assertLeadAssignment(input);
        // Pedido de 25/10 (noite): o enum legado `responsible` ('sarah'…) não é mais preenchido;
        // o responsável é o usuário real (responsibleUserId).
        const { services = [], stage, ...leadInput } = input;
        const lead = await db.createLead({
          ...leadInput,
          cardDueDate: leadAceitaVencimento(stage) ? leadInput.cardDueDate : null,
          phone: input.phone ?? "",
          stage: "lead_new",
          temperature: input.temperature || "cold",
          type: input.type || "new_lead",
        } as any);
        await db.addLeadActivity({
          leadId: lead.id,
          type: "status_change",
          description: "Lead criado no sistema",
          // EPIC-033 S-4 (C8): autor = quem está logado (antes, nome fixo no código). O histórico antigo fica como está.
          performedBy: autorDaAtividade(ctx.user),
        });
        // Mesma rotina da mudança de etapa no funil (histórico e automações).
        if (stage && stage !== "lead_new") await db.updateLeadPipelineStage(lead.id, stage, ctx.user.id);
        for (const serviceType of services)
          await createLeadServiceWithAutomation({
            leadId: lead.id,
            serviceType,
          });
        return lead;
      }),

    createPublic: publicProcedure
      .input(
        z.object({
          // EPIC-033 S-7 (revarredura, segurança N5): formulário público com tamanho máximo (o das colunas; notas 5.000).
          name: z.string().min(2).max(255),
          phone: z.string().min(8).max(20),
          email: z.string().email().max(320).optional(),
          city: z.string().max(100).optional(),
          state: z.string().max(2).optional(),
          sourceChannel: z.string().max(100),
          notes: z.string().max(5000).optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        // EPIC-033 S-5 (A7/SEG-07): freio por IP antes de gravar e de avisar a equipe.
        const { limitarFormularioPublico, podeAvisarEquipe } = await import("./_core/limite-publico.js");
        await limitarFormularioPublico(ctx.req);
        // Pedido de 25/10 (noite): sem responsável legado ('sarah') por padrão.
        const lead = await db.createLead({
          name: input.name,
          phone: input.phone,
          email: input.email,
          city: input.city,
          state: input.state,
          notes: input.notes,
          sourceChannel: input.sourceChannel,
          stage: "lead_new",
          temperature: "cold",
          type: "new_lead",
        } as any);
        await db.addLeadActivity({
          leadId: lead.id,
          type: "status_change",
          description: "Lead criado via formulário público do site",
          performedBy: "site",
        });

        // Antes deste formulário não notificava ninguém - a mensagem só aparecia
        // no CRM se alguém entrasse pra conferir.
        const { notifyAdminByEmail } = await import("./_core/email-smtp.js");
        if (await podeAvisarEquipe()) await notifyAdminByEmail({
          titulo: "Nova mensagem recebida pelo site (Contato)",
          linhas: [
            { label: "Nome", valor: input.name },
            { label: "Telefone", valor: input.phone },
            { label: "Email", valor: input.email || "" },
            { label: "Cidade", valor: input.city || "" },
            { label: "Estado", valor: input.state || "" },
            { label: "Origem", valor: input.sourceChannel },
            { label: "Mensagem", valor: input.notes || "" },
          ],
        });

        return { success: true };
      }),

    update: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          name: z.string().optional(),
          phone: z.string().optional(),
          email: z.string().optional(),
          city: z.string().optional(),
          state: z.string().optional(),
          stage: z.enum(LEAD_PIPELINE_KEYS).optional(),
          temperature: z.enum(LEAD_TEMPERATURAS).optional(),
          cpfStatus: z.enum(["clean", "restricted", "unknown"]).optional(),
          // EPIC-033 S-4 (C6): null = o campo foi apagado na tela (grava NULL).
          simulationValue: z.union([z.string(), z.number()]).nullable().optional(),
          approvedValue: z.union([z.string(), z.number()]).nullable().optional(),
          negotiatedValue: z.number().finite().min(0).max(9_999_999_999_999.99).transform(v => v.toFixed(2)).nullable().optional(),
          contractType: z.enum(["obra", "financing", "both"]).optional(),
          rejectionReason: z.string().optional(),
          followupDate: z.string().optional(),
          cardDueDate: z.string().nullable().optional(),
          notes: z.string().optional(),
          adminNotes: z.string().optional(),
          income: z.union([z.string(), z.number()]).optional(),
          incomeType: z.enum(["formal", "informal", "irpf"]).optional(),
          fgtsAmount: z.string().optional(),
          pisFgts: z.string().optional(),
          // EPIC-033 S-4 (C5): colunas reais (migração 0179); null = não informado.
          fgts: z.boolean().nullable().optional(),
          hasSpouse: z.union([z.boolean(), z.number()]).optional(),
          spouseName: z.string().optional(),
          incomeComposition: z.union([z.boolean(), z.number()]).optional(),
          interest: z.enum(LEAD_INTERESSES).nullable().optional(),
          type: z.string().optional(),
          lgpdConsent: z.number().optional(),
          cpf: z.string().trim().max(14).optional(),
          address: z.string().trim().max(500).optional(),
          neighborhood: z.string().trim().max(100).optional(),
          responsibleUserId: z.number().int().positive().nullable().optional(),
          brokerId: z.number().int().positive().nullable().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "crm");
        const { id, stage, ...data } = input;
        await assertLeadAssignment(data);
        const lead = await db.getLeadById(id);
        if (!lead) throw new TRPCError({ code: "NOT_FOUND" });
        if (lead.deletedAt) throw new TRPCError({ code: "CONFLICT", message: "Recupere o lead antes de editá-lo" });
        const mudaEtapa = !!stage && (stage !== lead.stage || lead.stageClassificationPending);
        const aceitaVencimento = leadAceitaVencimento(stage ?? lead.stage);
        const vencimento = aceitaVencimento ? data.cardDueDate : null;
        if (vencimento !== undefined) {
          const { validateCardDueDate } = await import("./lead-card-deadline-schema.js");
          try { validateCardDueDate(vencimento); }
          catch { throw new TRPCError({ code: "BAD_REQUEST", message: "Data de vencimento inválida" }); }
        }
        // Convert number fields to string for decimal columns
        const dbData: any = {
          ...data,
          // A transição grava o prazo junto com o estágio. Edições isoladas
          // conferem o estágio no SQL para respeitar uma finalização concorrente.
          cardDueDate: mudaEtapa || vencimento === undefined ? undefined
            : sql`CASE WHEN stage = ${LEAD_FINALIZED_STAGE} THEN NULL ELSE ${vencimento}::date END`,
          income:
            data.income !== undefined ? data.income.toString() : undefined,
          simulationValue:
            data.simulationValue == null
              ? data.simulationValue
              : data.simulationValue.toString(),
          approvedValue:
            data.approvedValue == null
              ? data.approvedValue
              : data.approvedValue.toString(),
          hasSpouse:
            data.hasSpouse !== undefined ? (data.hasSpouse ? 1 : 0) : undefined,
          incomeComposition:
            data.incomeComposition !== undefined
              ? data.incomeComposition
                ? 1
                : 0
              : undefined,
          followupDate: data.followupDate
            ? new Date(data.followupDate)
            : undefined,
        };
        if (data.simulationValue !== undefined || data.approvedValue !== undefined) {
          const { getDb } = await import("./db.js");
          const { leads, financiamentos } = await import("../drizzle/schema.js");
          const { eq } = await import("drizzle-orm");
          const database = getDb();
          await database.batch([
            database.update(leads).set({ ...dbData, updatedAt: new Date() }).where(eq(leads.id, id)),
            // EPIC-033 S-4 (C6): o financiamento não aceita valor vazio (NOT NULL); apagar no lead não zera o financiamento.
            database.update(financiamentos).set({
              ...(dbData.simulationValue != null ? { valorImovel: dbData.simulationValue } : {}),
              ...(dbData.approvedValue != null ? { valorFinanciado: dbData.approvedValue } : {}),
              updatedAt: new Date(),
            }).where(eq(financiamentos.leadId, id)),
          ]);
        } else {
          await db.updateLead(id, dbData);
        }
        // Endereço do lead mudou (regra de 17/11): as avaliações vinculadas acompanham só onde ainda seguem o lead.
        if (data.address !== undefined || data.neighborhood !== undefined || data.city !== undefined || data.state !== undefined) {
          const antes = { address: lead.address, neighborhood: lead.neighborhood, city: lead.city, state: lead.state };
          await propagarEnderecoDoLeadParaAvaliacoes(id, antes, {
            address: data.address ?? lead.address, neighborhood: data.neighborhood ?? lead.neighborhood,
            city: data.city ?? lead.city, state: data.state ?? lead.state,
          });
        }
        // VGV das obras do cliente acompanha o VGV simulado.
        if (data.simulationValue !== undefined || data.approvedValue !== undefined) {
          const { sincronizarVgvDoLead } = await import("./obra-financeiro-router.js");
          await sincronizarVgvDoLead(id);
        }
        if (stage && mudaEtapa) {
          if (vencimento === undefined || !aceitaVencimento) await db.updateLeadPipelineStage(id, stage, ctx.user.id);
          else await db.updateLeadPipelineStage(id, stage, ctx.user.id, vencimento);
        }
        return { success: true };
      }),

    addActivity: protectedProcedure
      .input(
        z.object({
          leadId: z.number(),
          type: z.enum([
            "message",
            "call",
            "document",
            "status_change",
            "note",
            "handoff",
            "follow_up",
            "simulation",
            "caixa_register",
          ]),
          description: z.string(),
          performedBy: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "crm");
        // EPIC-033 S-4 (C8): o autor é sempre o usuário logado; o "performedBy" enviado pela tela não é mais aceito como autor.
        const { performedBy: _ignorado, ...atividade } = input;
        await db.addLeadActivity({
          ...atividade,
          performedBy: autorDaAtividade(ctx.user),
        });
        return { success: true };
      }),

    addDocument: protectedProcedure
      .input(
        z.object({
          leadId: z.number(),
          type: z.enum([
            "rg",
            "cnh",
            "address_proof",
            "income_proof_formal",
            "income_proof_irpf",
            "fgts",
            "spouse_docs",
            "pis",
            "other",
          ]),
          fileName: z.string().optional(),
          fileUrl: z.string().optional(),
          status: z.enum(["pending", "received", "approved", "rejected"]).optional(),
          notes: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "crm");
        if (input.fileName || input.fileUrl || (input.status && input.status !== "pending")) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Use o envio autenticado ao Google Drive para registrar arquivos" });
        }
        const lead = await db.getLeadById(input.leadId);
        if (!lead) throw new TRPCError({ code: "NOT_FOUND" });
        await db.addLeadDocument({
          leadId: input.leadId,
          type: input.type,
          notes: input.notes,
          status: "pending",
        });
        return { success: true };
      }),

    updateDocument: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          status: z
            .enum(["pending", "received", "approved", "rejected"])
            .optional(),
          notes: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "crm");
        const { id, ...data } = input;
        await db.updateLeadDocument(id, { ...data, reviewedAt: new Date() });
        return { success: true };
      }),

    stats: protectedProcedure.query(async ({ ctx }) => {
      requireModule(ctx, "crm");
      return db.getLeadStats();
    }),
  }),

  // ========== EMPREITEIROS ==========
  // ========== TAREFAS ==========
  tasks: router({
    list: protectedProcedure
      .input(
        z
          .object({
            assignedTo: z.string().optional(),
            status: z.string().optional(),
          })
          .optional()
      )
      .query(async ({ input, ctx }) => {
        requireModule(ctx, "agenda");
        const [rows, ativos] = await Promise.all([db.getAllTasks(input?.assignedTo), db.getActiveUserNames()]);
        // EPIC-033 S-6b (E5): avisa na tela quando o responsável não é nenhum usuário ativo (a cobrança automática não chega a essa pessoa; tarefa ligada a cliente vai para o responsável do cartão).
        const marcadas = rows.map(task => ({ ...task, responsavelSemUsuario: responsavelSemUsuario(task, ativos) }));
        return input?.status ? marcadas.filter(task => task.status === input.status) : marcadas;
      }),

    // Responsáveis selecionáveis: apenas administradores e colaboradores ativos,
    // carregados do banco — nunca uma lista fixa de nomes.
    assignableUsers: protectedProcedure.query(async ({ ctx }) => {
      requireModule(ctx, "agenda");
      return db.getAssignableUsers();
    }),

    // Leads elegíveis para vínculo: exclui excluídos (soft delete) e rejeitados.
    leadOptions: protectedProcedure.query(async ({ ctx }) => {
      requireModule(ctx, "agenda");
      return db.getAssignableLeadOptions();
    }),

    create: protectedProcedure
      .input(
        z.object({
          title: z.string().min(2),
          description: z.string().optional(),
          assignedTo: z.number().int().positive(),
          relatedType: z
            .enum(["lead", "obra", "budget", "financial", "general"])
            .optional(),
          relatedId: z.number().optional(),
          priority: z.enum(["low", "medium", "high", "critical"]).optional(),
          status: z.enum(["pending", "in_progress", "done", "cancelled"]).optional(),
          // "Sem SLA" na tela chega como null e fica gravado como null (sem cair no padrão de 24 h do banco).
          slaHours: z.number().int().min(1).max(720).nullable().optional(),
          dueAt: z.union([z.string(), z.date()]).optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "agenda");
        const assignee = await db.getAssignableUserById(input.assignedTo);
        if (!assignee) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Selecione um administrador ou colaborador ativo como responsável",
          });
        }
        if (input.relatedType !== "general" && Boolean(input.relatedType) !== Boolean(input.relatedId)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Selecione um vínculo completo" });
        }
        if (input.relatedType === "lead" && !(await db.getAssignableLeadById(input.relatedId!))) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Lead não encontrado" });
        }
        if (input.relatedType === "obra" && !(await db.getProjectById(input.relatedId!))) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Obra não encontrada" });
        }
        return db.createTask({
          ...input,
          assignedTo: assignee.name || `Usuário #${assignee.id}`,
          assignedUserId: assignee.id, // EPIC-033 S-6b (E5): o id vai junto com o nome
          dueAt: horaDaTarefa(input.dueAt) ?? undefined,
          priority: input.priority || "medium",
          status: input.status || "pending",
          completedAt: input.status === "done" ? new Date() : undefined,
        } as any);
      }),

    update: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          title: z.string().trim().min(2).max(255).optional(),
          description: z.string().optional(),
          assignedTo: z.number().int().positive().optional(),
          status: z
            .enum(["pending", "in_progress", "done", "cancelled"])
            .optional(),
          priority: z.enum(["low", "medium", "high", "critical"]).optional(),
          escalatedToVinicius: z.number().optional(),
          dueAt: z.string().nullable().optional(),
          // EPIC-033 S-4 — decisão do dono (04/12): o SLA da tarefa é editável; vazio = sem SLA.
          slaHours: z.number().int().min(1).max(720).nullable().optional(),
          // EPIC-033 S-4 (C9): corrigir o vínculo da tarefa (lead/obra) sem apagar e criar de novo; null = tarefa avulsa.
          relatedType: z.enum(["lead", "obra"]).nullable().optional(),
          relatedId: z.number().int().positive().nullable().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "agenda");
        const { id, assignedTo, relatedType, relatedId, ...data } = input;
        if (!(await db.getTaskById(id))) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Tarefa não encontrada" });
        }
        let vinculo: { relatedType: "lead" | "obra" | null; relatedId: number | null } | undefined;
        if (relatedType !== undefined || relatedId !== undefined) {
          if (Boolean(relatedType) !== Boolean(relatedId)) throw new TRPCError({ code: "BAD_REQUEST", message: "Selecione um vínculo completo" });
          if (relatedType === "lead" && !(await db.getAssignableLeadById(relatedId!))) throw new TRPCError({ code: "NOT_FOUND", message: "Lead não encontrado" });
          if (relatedType === "obra" && !(await db.getProjectById(relatedId!))) throw new TRPCError({ code: "NOT_FOUND", message: "Obra não encontrada" });
          vinculo = relatedType ? { relatedType, relatedId: relatedId! } : { relatedType: null, relatedId: null };
        }
        let resolvedAssignedTo: string | undefined;
        let resolvedAssignedUserId: number | undefined;
        if (assignedTo !== undefined) {
          const assignee = await db.getAssignableUserById(assignedTo);
          if (!assignee) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Selecione um administrador ou colaborador ativo como responsável",
            });
          }
          resolvedAssignedTo = assignee.name || `Usuário #${assignee.id}`;
          resolvedAssignedUserId = assignee.id;
        }
        await db.updateTask(id, {
          ...data,
          ...(resolvedAssignedTo !== undefined ? { assignedTo: resolvedAssignedTo, assignedUserId: resolvedAssignedUserId } : {}),
          ...(vinculo ?? {}),
          dueAt: data.dueAt === null ? null : data.dueAt ? horaDaTarefa(data.dueAt) : undefined,
          completedAt: data.status === "done" ? new Date() : data.status ? null : undefined,
        } as any);
        return { success: true };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        if (!(await db.getTaskById(input.id))) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Tarefa não encontrada" });
        }
        await db.deleteTask(input.id);
        return { success: true };
      }),
  }),

  // ========== CORRETORES ==========
  brokerCommissions: router({
    list: adminProcedure.query(() => []),
    // The legacy contract confused paid amounts with dates. Keep data readable,
    // but reject writes from stale clients rather than corrupting monetary fields.
    create: adminProcedure.mutation(() => {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Use o módulo Comissões atualizado",
      });
    }),
    update: adminProcedure.mutation(() => {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Histórico legado é somente leitura; use Comissões",
      });
    }),
  }),

  // ========== MEDIÇÕES DE OBRA ==========
  obraMedicoes: router({
    list: protectedProcedure
      .input(z.object({ projectId: z.number() }))
      .query(async ({ input, ctx }) => {
        requireModule(ctx, "obras");
        const db = await import("./db.js").then(m => m.getDb());
        if (!db) return [];
        const { sql } = await import("drizzle-orm");
        // EPIC-033 S-2: sem `catch` silencioso (escondia a tabela ausente) e com o formato de resposta do Postgres/Neon
        // ({ rows }); o código antigo lia o formato do MySQL e devolvia sempre lista vazia.
        {
          const rows = await db.execute(sql`
            SELECT * FROM obra_medicoes WHERE project_id = ${input.projectId} ORDER BY created_at ASC, id ASC
          `);
          const arr = linhasDoResultado(rows);
          return arr.map((r: any) => ({
            id: r.id,
            projectId: r.project_id,
            tipo: r.tipo || "pls",
            dataPrevista: r.data_prevista ? new Date(r.data_prevista) : null,
            dataRecebimentoCef: r.data_recebimento_cef
              ? new Date(r.data_recebimento_cef)
              : null,
            valorCef: r.valor_cef ? Number(r.valor_cef) : null,
            dataTransferencia: r.data_transferencia
              ? new Date(r.data_transferencia)
              : null,
            valorTransferido: r.valor_transferido
              ? Number(r.valor_transferido)
              : null,
            status: r.status || "pending",
            empreiteiro: r.empreiteiro || null,
            valorPagoEmpreiteiro: r.valor_pago_empreiteiro
              ? Number(r.valor_pago_empreiteiro)
              : null,
            notes: r.notes || null,
          }));
        }
      }),

    create: protectedProcedure
      .input(
        z.object({
          projectId: z.number(),
          tipo: z.enum([
            "pls",
            "rae",
            "marco_30",
            "marco_85",
            "final",
            "repactuacao",
          ]),
          dataPrevista: z.date().optional(),
          valorCef: z.number().optional(),
          notes: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "obras");
        const db = await import("./db.js").then(m => m.getDb());
        if (!db)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "DB unavailable",
          });
        const { sql } = await import("drizzle-orm");
        await db.execute(sql`
          INSERT INTO obra_medicoes (project_id, tipo, data_prevista, valor_cef, status, notes, created_at, updated_at)
          VALUES (
            ${input.projectId},
            ${input.tipo},
            ${input.dataPrevista ?? null},
            ${input.valorCef ?? null},
            'pending',
            ${input.notes ?? null},
            NOW(), NOW()
          )
        `);
        return { success: true };
      }),

    confirmReceipt: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          cefPaid: z.boolean().optional(),
          dataRecebimentoCef: z.date().optional(),
          valorTransferido: z.number().optional(),
          dataTransferencia: z.date().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "obras");
        const db = await import("./db.js").then(m => m.getDb());
        if (!db)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "DB unavailable",
          });
        const { sql } = await import("drizzle-orm");
        if (input.cefPaid) {
          await db.execute(sql`
            UPDATE obra_medicoes
            SET status = 'cef_paid', data_recebimento_cef = ${input.dataRecebimentoCef ?? new Date()}, updated_at = NOW()
            WHERE id = ${input.id}
          `);
        } else {
          await db.execute(sql`
            UPDATE obra_medicoes
            SET status = 'received',
                valor_transferido = ${input.valorTransferido ?? null},
                data_transferencia = ${input.dataTransferencia ?? new Date()},
                updated_at = NOW()
            WHERE id = ${input.id}
          `);
        }
        return { success: true };
      }),

    payContractor: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          valorPagoEmpreiteiro: z.number(),
          empreiteiro: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "obras");
        const db = await import("./db.js").then(m => m.getDb());
        if (!db)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "DB unavailable",
          });
        const { sql } = await import("drizzle-orm");
        await db.execute(sql`
          UPDATE obra_medicoes
          SET status = 'contractor_paid',
              valor_pago_empreiteiro = ${input.valorPagoEmpreiteiro},
              empreiteiro = ${input.empreiteiro ?? null},
              updated_at = NOW()
          WHERE id = ${input.id}
        `);
        return { success: true };
      }),
  }),

  // ========== TRANSAÇÕES FINANCEIRAS ==========
  financialTransactions: router({
    list: protectedProcedure
      .input(
        z
          .object({
            type: z.string().optional(),
            responsible: z.string().optional(),
          })
          .optional()
      )
      .query(async ({ ctx }) => {
        requireModule(ctx, "bpo");
        return db.getAllFinancialTransactions
          ? db.getAllFinancialTransactions()
          : [];
      }),

    create: protectedProcedure
      .input(
        z.object({
          type: z.enum([
            "income",
            "expense",
            "commission",
            "salary",
            "contractor_payment",
          ]),
          amount: z.number(),
          description: z.string(),
          category: z.string().optional(),
          responsible: z.string().optional(),
          paidAt: z.union([z.string(), z.date()]).optional(),
          referenceId: z.number().optional(),
          referenceType: z.string().optional(),
          notes: z.string().optional(),
          status: z.enum(["pending", "paid", "cancelled"]).optional(),
          dueDate: z.union([z.string(), z.date()]).optional(),
          paymentMethod: z.string().optional(),
          externalReference: z.string().optional(),
          competency: z.string().optional(),
          vendor: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "bpo");
        if (db.createFinancialTransaction) {
          return db.createFinancialTransaction({
            ...input,
            amount: input.amount.toString(),
            // EPIC-033 S-3 (Codex #360): pagamento e vencimento da transação são data só dia (meio-dia UTC).
            paidAt: input.paidAt ? dataSemFusoParaGravar(input.paidAt) ?? undefined : undefined,
            dueDate: input.dueDate ? dataSemFusoParaGravar(input.dueDate) ?? undefined : undefined,
          } as any);
        }
        return { success: true };
      }),

    updateStatus: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          status: z.enum(["pending", "paid", "cancelled"]),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "bpo");
        await db.updateFinancialTransactionStatus(input.id, input.status);
        return { success: true };
      }),
  }),

  // ========== BPO (terceirização contábil) ==========
  // Pedido de 25/10 (noite): clientes, lançamentos e DRE em server/bpo-router.ts.
  bpo: bpoRouter,

  // ========== Bancos (Pluggy/Meu Pluggy, Asaas e importação de extrato) ==========
  pluggySettings: pluggySettingsRouter,
  bancario: bancarioRouter,

  // ========== IMÓVEIS ==========
  imoveis: router({
    adicionarFoto: protectedProcedure
      .input(z.object({ id: z.number().int().positive(), foto: z.string().max(4_000_000), uploadKey: z.string().uuid() }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "imoveis");
        const { adicionarFotoImovel } = await import("./imovel-fotos.js");
        return { url: await adicionarFotoImovel(input.id, input.foto, input.uploadKey, ctx.user.id) };
      }),
    obrasSemImovel: adminProcedure.query(({ ctx }) => {
      requireModule(ctx, "imoveis");
      return db.getObrasSemImovelCatalogo();
    }),
    list: publicProcedure
      .input(
        z
          .object({
            status: z.string().optional(),
            tipo: z.string().optional(),
            cidade: z.string().optional(),
            adminView: z.boolean().optional(),
          })
          .optional()
      )
      .query(async ({ input, ctx }) => {
        const isAdmin = !!ctx.user && podeUsarModulo(ctx.user, "imoveis");
        return db.getAllImoveis({
          status: input?.status,
          tipo: input?.tipo,
          cidade: input?.cidade,
          publicadoOnly: !(input?.adminView && isAdmin),
        });
      }),

    // EPIC-033 S-5 (A6/SEG-05): sem login (ou sem o módulo Imóveis), só o imóvel publicado no site — o mesmo critério
    // de `imoveis.list`. Imóvel gerado da obra de um cliente (publicadoSite=false) não é lido pelo público.
    getById: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        return imovelVisivel(await db.getImovelById(input.id), ctx.user);
      }),

    getBySlug: publicProcedure
      .input(z.object({ slug: z.string() }))
      .query(async ({ input, ctx }) => {
        return imovelVisivel(await db.getImovelBySlug(input.slug), ctx.user);
      }),

    create: protectedProcedure
      .input(
        z.object({
          slug: z.string().min(1),
          titulo: z.string().min(2),
          descricao: z.string().optional(),
          tipo: z.string().min(1),
          status: z
            .enum(["disponivel", "reservado", "vendido", "alugado"])
            .optional(),
          preco: z.number(),
          quartos: z.number().optional(),
          banheiros: z.number().optional(),
          vagas: z.number().optional(),
          areaM2: z.number().optional(),
          endereco: z.string().optional(),
          bairro: z.string().optional(),
          cidade: z.string().min(1),
          estado: z.string().optional(),
          latitude: z.number().optional(),
          longitude: z.number().optional(),
          fotos: z.string().optional(),
          destaque: z.boolean().optional(),
          publicadoSite: z.boolean().optional(),
          reviewStatus: z.enum(["pending", "approved", "rejected"]).optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "imoveis");
        const criado = await db.createImovel({
          ...input,
          // Revisão do Codex (18/10): só imóvel aprovado fica publicado no site.
          ...(input.reviewStatus && input.reviewStatus !== "approved" ? { publicadoSite: false } : {}),
          fotos: "[]",
          preco: input.preco.toString(),
          areaM2: input.areaM2?.toString(),
          latitude: input.latitude?.toString(),
          longitude: input.longitude?.toString(),
        } as any);
        // Pedido de 15/10: fotos vão para o Google Drive (Imóveis/<Título (nº)>/01 - Fotos).
        const { aplicarFotosImovel, lerFotos } = await import("./imovel-fotos.js");
        const fotos = await aplicarFotosImovel(criado.id, lerFotos(input.fotos), ctx.user.id);
        return { ...criado, fotos: JSON.stringify(fotos) };
      }),

    update: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          titulo: z.string().optional(),
          // EPIC-033 S-4 (C6): nos campos opcionais, null = apagado na tela (grava NULL).
          descricao: z.string().nullable().optional(),
          tipo: z.string().optional(),
          status: z
            .enum(["disponivel", "reservado", "vendido", "alugado"])
            .optional(),
          preco: z.number().optional(),
          quartos: z.number().nullable().optional(),
          banheiros: z.number().nullable().optional(),
          vagas: z.number().nullable().optional(),
          areaM2: z.number().nullable().optional(),
          endereco: z.string().nullable().optional(),
          bairro: z.string().nullable().optional(),
          cidade: z.string().optional(),
          estado: z.string().nullable().optional(),
          latitude: z.number().optional(),
          longitude: z.number().optional(),
          fotos: z.string().optional(),
          destaque: z.boolean().optional(),
          publicadoSite: z.boolean().optional(),
          reviewStatus: z.enum(["pending", "approved", "rejected"]).optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "imoveis");
        const { id, fotos, ...data } = input;
        const anterior = await db.getImovelById(id);
        const revisao = data.reviewStatus ?? anterior?.reviewStatus;
        await db.updateImovel(id, {
          ...data,
          // Revisão do Codex (18/10): só imóvel aprovado fica publicado no site.
          ...(revisao && revisao !== "approved" ? { publicadoSite: false } : {}),
          // Item 8 (18/10): data da decisão de revisão (aviso de 3 dias ao corretor).
          ...(data.reviewStatus && anterior?.reviewStatus !== data.reviewStatus ? { reviewedAt: new Date() } : {}),
          preco: data.preco?.toString(),
          areaM2: data.areaM2 === null ? null : data.areaM2?.toString(),
          latitude: data.latitude?.toString(),
          longitude: data.longitude?.toString(),
        } as any);
        if (fotos !== undefined) {
          const { aplicarFotosImovel, lerFotos } = await import("./imovel-fotos.js");
          await aplicarFotosImovel(id, lerFotos(fotos), ctx.user.id);
        }
        return { success: true };
      }),

    // Item 8 (18/10): exclusão definitiva — o imóvel some da lista do admin e do site.
    delete: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "imoveis");
        const { excluirImovelDefinitivo } = await import("./imovel-exclusao.js");
        return excluirImovelDefinitivo(input.id);
      }),
  }),

  avaliacoes: router({
    leadOptions: adminProcedure.query(async () => {
      return db.getLeadOptions();
    }),

    /** Leads com os dados cadastrais que migram para a avaliação (EPIC-017, story 1.1). */
    leadContactOptions: adminProcedure.query(async () => db.getLeadContactOptions()),

    list: adminProcedure
      .input(
        z
          .object({
            status: z.string().optional(),
            tipo: z.string().optional(),
            cidade: z.string().optional(),
          })
          .optional()
      )
      .query(async ({ input }) => {
        return db.getAllAvaliacoes(input);
      }),

    getById: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        const avaliacao = await db.getAvaliacaoById(input.id);
        if (!avaliacao) throw new TRPCError({ code: "NOT_FOUND" });
        return avaliacao;
      }),

    create: adminProcedure
      .input(
        z.object({
          tipo: z.string(),
          finalidade: z.string(),
          // EPIC-017: cliente e endereço vêm do lead; não há cadastro manual.
          leadId: z.number().int().positive(),
          areaConstruida: z.number().optional(),
          areaTerreno: z.number().optional(),
          quartos: z.number().optional(),
          banheiros: z.number().optional(),
          vagas: z.number().optional(),
          metodologia: z.string().optional(),
          avaliador: z.string(),
          dataVistoria: z.string().optional(),
          prazoEntrega: z.string().optional(),
          observacoes: z.string().optional(),
          valorServico: z.number().optional(),
        })
      )
      .mutation(async ({ input }) => {
        const lead = await db.getLeadById(input.leadId);
        if (!lead || lead.deletedAt)
          throw new TRPCError({ code: "NOT_FOUND", message: "Lead não encontrado no CRM" });
        const avaliacao = await db.createAvaliacao({
          ...input,
          ...avaliacaoClientFields(lead),
          areaConstruida: input.areaConstruida?.toString(),
          areaTerreno: input.areaTerreno?.toString(),
          valorServico: input.valorServico?.toString(),
          dataVistoria: input.dataVistoria
            ? dataDaAvaliacao(input.dataVistoria)
            : undefined,
          prazoEntrega: input.prazoEntrega
            ? dataDaAvaliacao(input.prazoEntrega)
            : undefined,
        } as any);
        await linkRecordToLead("avaliacoes", lead.id, avaliacao.id);
        return avaliacao;
      }),

    update: adminProcedure
      .input(
        z.object({
          id: z.number(),
          tipo: z.string().optional(),
          finalidade: z.string().optional(),
          status: z
            .enum([
              "solicitada",
              "vistoria",
              "elaboracao",
              "revisao",
              "entregue",
              "cancelada",
            ])
            .optional(),
          clienteNome: z.string().optional(),
          clienteCpf: z.string().nullable().optional(),
          clienteTel: z.string().optional(),
          clienteEmail: z.string().nullable().optional(),
          endereco: z.string().optional(),
          bairro: z.string().optional(),
          cidade: z.string().optional(),
          estado: z.string().optional(),
          areaConstruida: z.number().nullable().optional(), // EPIC-033 S-7: null = apagado na tela
          areaTerreno: z.number().nullable().optional(),
          quartos: z.number().nullable().optional(),
          banheiros: z.number().nullable().optional(),
          vagas: z.number().nullable().optional(),
          caracteristicas: z.string().optional(),
          metodologia: z.string().optional(),
          valorEstimado: z.number().optional(),
          avaliador: z.string().optional(),
          // EPIC-033 S-4 (C6): null = data apagada na tela (grava NULL).
          dataVistoria: z.string().nullable().optional(),
          prazoEntrega: z.string().nullable().optional(),
          observacoes: z.string().optional(),
          laudo: z.string().optional(),
          documentos: z.string().optional(),
          sugestaoJson: z.string().optional(),
          valorServico: z.number().nullable().optional(),
          leadId: z.number().optional(),
        })
      )
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        if (data.status === "entregue") {
          (data as any).dataEntrega = new Date();
        }
        const current = await db.getAvaliacaoById(id);
        if (!current) throw new TRPCError({ code: "NOT_FOUND" });
        // EPIC-017: o lead vinculado é a identidade da avaliação e não muda depois
        // de criado — trocar deixaria o serviço do lead antigo apontando para cá.
        if (current.leadId != null && data.leadId != null && data.leadId !== current.leadId)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "O lead de uma avaliação vinculada não pode ser trocado. Crie uma nova avaliação para o outro cliente.",
          });
        // Com lead vinculado, os dados do cliente seguem o CRM (fonte única).
        const leadId = current.leadId ?? data.leadId ?? null;
        const lead = leadId ? await db.getLeadById(leadId) : undefined;
        if (data.leadId != null && current.leadId == null && (!lead || lead.deletedAt))
          throw new TRPCError({ code: "NOT_FOUND", message: "Lead não encontrado no CRM" });
        // Endereço (regra de 17/11): vem do lead ao criar ou ao vincular agora; depois disso o endereço salvo na
        // avaliação é o que a tela mandou — edição manual nunca é sobrescrita pelo lead ao salvar.
        const vinculandoAgora = !!lead && current.leadId == null && data.leadId != null;
        await db.updateAvaliacao(id, {
          ...data,
          ...(lead ? avaliacaoIdentityFields(lead) : {}),
          ...(lead && vinculandoAgora ? enderecoAoVincular(lead) : {}),
          areaConstruida: data.areaConstruida === null ? null : data.areaConstruida?.toString(),
          areaTerreno: data.areaTerreno === null ? null : data.areaTerreno?.toString(),
          valorEstimado: data.valorEstimado?.toString(),
          valorServico: data.valorServico === null ? null : data.valorServico?.toString(),
          dataVistoria: data.dataVistoria === null ? null : data.dataVistoria
            ? dataDaAvaliacao(data.dataVistoria)
            : undefined,
          prazoEntrega: data.prazoEntrega === null ? null : data.prazoEntrega
            ? dataDaAvaliacao(data.prazoEntrega)
            : undefined,
        } as any);
        // Avaliação antiga que acabou de ganhar o lead (ou ainda sem serviço):
        // entra nos "Serviços do cliente" como na criação. Os dados do cliente já
        // foram salvos acima; se o vínculo ficar ambíguo (lead com mais de uma
        // demanda de avaliação pendente), avisamos em vez de reportar sucesso total.
        if (lead && !lead.deletedAt && !current.leadServiceId) {
          const linkResult = await linkRecordToLead("avaliacoes", lead.id, id);
          if (linkResult === "ambiguous") {
            throw new TRPCError({
              code: "CONFLICT",
              message:
                "Dados do cliente salvos, mas o lead tem mais de uma demanda de avaliação pendente — resolva manualmente em Serviços do cliente antes de reabrir esta avaliação.",
            });
          }
        }
        return { success: true };
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "avaliacoes");
        // Item 03: remove também o serviço do CRM que só existia para ela.
        await excluirDefinitivo("avaliacao", input.id, ctx.user);
        return { success: true };
      }),

    getChecklistCatalog: protectedProcedure
      .input(z.object({ tipo: z.enum(["imovel", "terreno"]) }))
      .query(({ input }) => {
        return {
          groups: getChecklistGroups(input.tipo),
          estadoGeralOptions: getEstadoGeralOptions(input.tipo),
        };
      }),

    updateChecklist: adminProcedure
      .input(
        z.object({
          id: z.number(),
          tipoChecklist: z.enum(["imovel", "terreno"]),
          estadoGeral: z.string().optional().default(""),
          items: z.record(
            z.string(),
            z.object({
              ok: z.boolean().nullable(),
              nota: z.string(),
            })
          ),
          fotos: z.array(z.string()).max(CHECKLIST_MAX_FOTOS),
        })
      )
      .mutation(async ({ input }) => {
        const { id, ...checklist } = input;
        await db.updateAvaliacao(id, {
          caracteristicas: JSON.stringify(checklist),
        });
        return { success: true };
      }),

    comparaveis: adminProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        const avaliacao = await db.getAvaliacaoById(input.id);
        if (!avaliacao) throw new TRPCError({ code: "NOT_FOUND", message: "Avaliação não encontrada" });
        return buscarComparaveis(avaliacao);
      }),

    sugerirValor: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        const avaliacao = await db.getAvaliacaoById(input.id);
        if (!avaliacao) throw new TRPCError({ code: "NOT_FOUND" });

        const sugestao = await gerarSugestaoValor({
          endereco: avaliacao.endereco,
          bairro: avaliacao.bairro,
          cidade: avaliacao.cidade,
          estado: avaliacao.estado,
          tipo: avaliacao.tipo,
          areaConstruida: avaliacao.areaConstruida
            ? Number(avaliacao.areaConstruida)
            : null,
          areaTerreno: avaliacao.areaTerreno
            ? Number(avaliacao.areaTerreno)
            : null,
          quartos: avaliacao.quartos,
          banheiros: avaliacao.banheiros,
          caracteristicas: avaliacao.caracteristicas,
        });

        await db.updateAvaliacao(input.id, {
          sugestaoJson: JSON.stringify(sugestao),
        });
        return sugestao;
      }),
  }),

  agregador: router({
    listPublic: publicProcedure.query(async () => {
      const items = await db.getAllAgregadorImoveis({ status: "verificado" });
      return items.map(i => ({
        id: i.id,
        titulo: i.titulo,
        descricao: i.descricao,
        preco: i.preco,
        precoTexto: i.precoTexto,
        areaM2: i.areaM2,
        tipo: i.tipo,
        bairro: i.bairro,
        cidade: i.cidade,
        fonte: i.fonte,
        urlFonte: i.urlFonte,
        imagens: i.imagens,
        documentoTipo: i.documentoTipo,
        contatoTel: i.contatoTel,
      }));
    }),

    scrape: adminProcedure
      .input(z.object({ url: z.string() }))
      .mutation(async ({ input }) => {
        return scrapeUrl(input.url);
      }),

    list: adminProcedure
      .input(
        z
          .object({
            status: z.string().optional(),
            fonte: z.string().optional(),
          })
          .optional()
      )
      .query(async ({ input }) => {
        return db.getAllAgregadorImoveis(input);
      }),

    getById: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        const item = await db.getAgregadorImovelById(input.id);
        if (!item) throw new TRPCError({ code: "NOT_FOUND" });
        return item;
      }),

    create: adminProcedure
      .input(
        z.object({
          titulo: z.string(),
          descricao: z.string().optional(),
          preco: z.number().optional(),
          precoTexto: z.string().optional(),
          areaM2: z.number().optional(),
          tipo: z.string().optional(),
          bairro: z.string().optional(),
          cidade: z.string(),
          estado: z.string(),
          fonte: z.enum([
            "olx",
            "zapimoveis",
            "vivareal",
            "facebook",
            "instagram",
            "google",
            "direto",
            "outro",
          ]),
          urlFonte: z.string().optional(),
          imagens: z.array(z.string()).optional(),
          documentoTipo: z
            .enum([
              "nenhum",
              "escritura",
              "contrato_gaveta",
              "inventario",
              "heranca",
              "financiado",
              "loteamento",
              "posse",
              "outros",
            ])
            .optional(),
          documentoObs: z.string().optional(),
          contatoNome: z.string().optional(),
          contatoTel: z.string().optional(),
          notas: z.string().optional(),
        })
      )
      .mutation(async ({ input }) => {
        return db.createAgregadorImovel({
          ...input,
          preco: input.preco?.toString(),
          areaM2: input.areaM2?.toString(),
          imagens: JSON.stringify(input.imagens ?? []),
        } as any);
      }),

    updateStatus: adminProcedure
      .input(
        z.object({
          id: z.number(),
          status: z.enum(["pendente", "verificado", "arquivado"]),
        })
      )
      .mutation(async ({ input }) => {
        await db.updateAgregadorImovel(input.id, { status: input.status });
        return { success: true };
      }),

    importarParaCatalogo: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "imoveis");
        const imovel = await db.importarAgregadorParaCatalogo(input.id);
        if (!imovel) throw new TRPCError({ code: "NOT_FOUND" });
        return imovel;
      }),
  }),

  incorporacao: router({
    // Item 03: exclusão definitiva do estudo (paridade com o Santa Fé); recusada
    // se houver unidade vendida ou reservada.
    delete: adminProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        await excluirDefinitivo("estudo", input.id, ctx.user);
        return { success: true };
      }),
    documents: incorporacaoDocumentsRouter,
    dueDiligence: incorporationDueDiligenceRouter,
    units: incorporationUnitsRouter,
    massStudies: incorporationMassStudiesRouter,
    logo: incorporationLogoRouter, // EPIC-024 S-02
    propostaTerreno: incorporationProposalRouter, // EPIC-024 S-06
    staff: protectedProcedure.query(async ({ ctx }) => {
      requireModule(ctx, "incorporacao");
      return db.getIncorporationStaff();
    }),
    versions: protectedProcedure
      .input(z.object({ id: z.number().int() }))
      .query(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        return db.getIncorporationStudyVersions(input.id);
      }),
    versionSnapshot: protectedProcedure
      .input(z.object({ id: z.number().int(), revision: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        const version = await db.getIncorporationStudyVersion(input.id, input.revision);
        if (!version) throw new TRPCError({ code: "NOT_FOUND", message: "Versão não encontrada" });
        return version;
      }),
    list: protectedProcedure
      .input(
        z
          .object({
            status: z.enum(["in_study", "unfeasible", "in_progress", "completed"]).optional(),
          })
          .optional()
      )
      .query(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        return db.getAllIncorporationStudies(input);
      }),

    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        const estudo = await db.getIncorporationStudyById(input.id);
        if (!estudo) throw new TRPCError({ code: "NOT_FOUND" });
        return estudo;
      }),

    create: protectedProcedure
      .input(
        z.object({
          name: z.string().min(2),
          city: z.string().min(1),
          state: z.string().length(2).optional(),
          address: z.string().optional(),
          latitude: z.number().optional(),
          longitude: z.number().optional(),
          responsible: z.string().optional(),
          responsibleUserId: z.number().int().positive().nullable().optional(),
          incorporationType: z.enum(["desmembramento_simples", "vertical", "loteamento"]),
          propertyRef: z.string().optional(),
          propertyRegistration: z.string().max(500).nullable().optional(),
          carRegistration: z.string().max(500).nullable().optional(),
          officialZoning: z.string().max(500).nullable().optional(),
          zoningSource: z.string().max(500).nullable().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        const responsavel = await db.resolveIncorporationResponsible(input.responsibleUserId);
        return db.createIncorporationStudy({
          ...input,
          ...responsavel,
          latitude: input.latitude?.toString(),
          longitude: input.longitude?.toString(),
        } as any);
      }),

    update: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          name: z.string().optional(),
          city: z.string().optional(),
          state: z.string().length(2).optional(),
          address: z.string().optional(),
          latitude: z.number().optional(),
          longitude: z.number().optional(),
          responsible: z.string().optional(),
          responsibleUserId: z.number().int().positive().nullable().optional(),
          status: z.enum(["in_study", "unfeasible", "in_progress", "completed"]).optional(),
          incorporationType: z.enum(["desmembramento_simples", "vertical", "loteamento"]).optional(),
          propertyRef: z.string().optional(),
          propertyRegistration: z.string().max(500).nullable().optional(),
          carRegistration: z.string().max(500).nullable().optional(),
          officialZoning: z.string().max(500).nullable().optional(),
          zoningSource: z.string().max(500).nullable().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        const { id, ...data } = input;
        // Correção 08: responsável salvo por ID; o texto legado recebe o nome (exibição/estudos antigos).
        const responsavel = data.responsibleUserId === undefined ? {} : await db.resolveIncorporationResponsible(data.responsibleUserId);
        await db.updateIncorporationStudy(id, {
          ...data,
          ...responsavel,
          latitude: data.latitude?.toString(),
          longitude: data.longitude?.toString(),
        } as any);
        return { success: true };
      }),

    // Correção 06 (AD-03): "Este empreendimento não possui KML" + lotes avulsos.
    saveSemKml: protectedProcedure
      .input(z.object({ id: z.number().int().positive(), semKml: z.boolean() }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        const estudo = await db.getIncorporationStudyById(input.id);
        if (!estudo) throw new TRPCError({ code: "NOT_FOUND" });
        await db.updateIncorporationStudy(input.id, { semKml: input.semKml });
        return { success: true };
      }),

    saveLotesAvulsos: protectedProcedure
      .input(z.object({ id: z.number().int().positive(), dataJson: z.string().max(2_000_000) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        const estudo = await db.getIncorporationStudyById(input.id);
        if (!estudo) throw new TRPCError({ code: "NOT_FOUND" });
        const preparado = prepararLotesAvulsosParaGravar(input.dataJson);
        if (!preparado.ok) throw new TRPCError({ code: "BAD_REQUEST", message: preparado.erro });
        await db.updateIncorporationStudy(input.id, { looseLotsJson: preparado.json });
        await sincronizarUnidadesCenario(input.id, ctx.user.id);
        return { success: true };
      }),

    uploadKml: protectedProcedure
      .input(z.object({ id: z.number(), ...entradaArquivoTerreno }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        const estudo = await db.getIncorporationStudyById(input.id);
        if (!estudo) throw new TRPCError({ code: "NOT_FOUND" });
        const arquivo = await kmlDoEnvio(input, ctx.user.id); // S-08: KML ou KMZ, enviado em partes
        let terreno;
        try {
          terreno = parseKmlTerreno(arquivo.kml);
        } catch (e) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: e instanceof Error ? e.message : "KML inválido.",
          });
        }
        await db.updateIncorporationStudy(input.id, {
          geojson: JSON.stringify(terreno.feature),
          areaM2: terreno.areaM2.toString(),
          perimeterM: terreno.perimetroM.toString(),
          latitude: terreno.centro[1].toString(),
          longitude: terreno.centro[0].toString(),
          // S-I: o contorno da APP era do terreno anterior; a área fica até o mapa do Terreno recalcular a do novo
          ...CAMPOS_LIMPOS_AO_TROCAR_TERRENO,
        });
        return {
          geojson: JSON.stringify(terreno.feature),
          areaM2: terreno.areaM2,
          perimetroM: terreno.perimetroM,
          centroLat: terreno.centro[1],
          centroLng: terreno.centro[0],
          aviso: avisoDoKmz(arquivo),
        };
      }),

    fetchElevation: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          south: z.number(),
          north: z.number(),
          west: z.number(),
          east: z.number(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        const { id, ...bbox } = input;
        let grid;
        try {
          grid = await fetchElevationGrid(bbox);
        } catch (e) {
          throw new TRPCError({
            code: "BAD_GATEWAY",
            message:
              e instanceof Error ? e.message : "Falha ao obter elevação.",
          });
        }
        await db.updateIncorporationStudy(id, {
          elevationJson: JSON.stringify(grid),
        });
        return grid;
      }),

    saveApp: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          areaM2: z.number(),
          larguraM: z.number().nullable(),
          origem: z.string(),
          // S-I: contorno da APP no terreno (MultiPolygon, [lng, lat]); null limpa; ausente mantém (ver contornoAoSalvarApp)
          contorno: z.object({
            type: z.literal("MultiPolygon"),
            coordinates: z.array(z.array(z.array(z.array(z.number().finite()).min(2).max(3).refine((p) => Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90, "Coordenada fora de longitude/latitude.")).min(4)).min(1)).min(1).max(2000),
          }).nullable().optional()
            .refine((g) => !g || g.coordinates.reduce((s, poli) => s + poli.reduce((t, a) => t + a.length, 0), 0) <= MAX_VERTICES_CONTORNO_APP,
              { message: `Contorno da APP com vértices demais (máximo ${MAX_VERTICES_CONTORNO_APP}).` }),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        // área e contorno andam juntos (S-I): cliente antigo sem o campo mantém o contorno, salvo se a área mudou
        const anterior = input.contorno === undefined ? (await db.getIncorporationStudyById(input.id))?.appAreaM2 : null;
        const contorno = contornoAoSalvarApp(input, anterior == null ? null : Number(anterior));
        await db.updateIncorporationStudy(input.id, {
          appAreaM2: input.areaM2.toString(),
          appWidthM: input.larguraM?.toString(),
          appOrigin: input.origem,
          ...(contorno !== undefined ? { appGeometryJson: contorno } : {}),
        });
        return { success: true };
      }),

    /** 11/11: larguras de faixa (servidão/domínio) confirmadas pelo dono no mapa do terreno. */
    saveLargurasFaixa: protectedProcedure
      .input(z.object({ id: z.number(), larguras: z.record(z.string().max(200), z.number().positive().max(1000)) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, { terrainWidthsJson: JSON.stringify(limparLargurasConfirmadas(input.larguras)) });
        return { success: true };
      }),

    pesquisarMercado: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          municipio: z.string().min(1),
          estado: z.string().min(2),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        let resultado;
        try {
          resultado = await pesquisarMercado(input.municipio, input.estado);
        } catch (e) {
          throw new TRPCError({
            code: "BAD_GATEWAY",
            message:
              e instanceof Error ? e.message : "Falha na pesquisa de mercado.",
          });
        }
        await db.updateIncorporationStudy(input.id, {
          cityResearchJson: JSON.stringify(resultado.cidade),
          // `fontes`/`confiabilidade` são anexados ao mesmo JSON (coluna
          // flexível, sem migration nova) — antes do Lote 6 eram
          // descartados aqui e nunca chegavam a ser persistidos, apesar de
          // a IA sempre devolvê-los (ver PesquisaMercadoResult).
          marketStudyJson: JSON.stringify({
            ...resultado.mercado,
            fontes: resultado.fontes,
            confiabilidade: resultado.confiabilidade,
          }),
        });
        return resultado;
      }),

    // Correção 06 — motor 1: dados oficiais gratuitos (IBGE). Independente do motor 2.
    pesquisarDadosPublicos: protectedProcedure
      .input(z.object({ id: z.number(), municipio: z.string().min(1), estado: z.string().min(2).max(2) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        const resultado = await pesquisarDadosPublicos(input.municipio, input.estado);
        const atual = await db.getIncorporationStudyById(input.id);
        let anterior: Record<string, unknown> = {};
        try { anterior = atual?.cityResearchJson ? JSON.parse(atual.cityResearchJson) : {}; } catch { anterior = {}; }
        // grava em chave própria: a pesquisa anterior (e o que o relatório lê) é preservada
        await db.updateIncorporationStudy(input.id, { cityResearchJson: JSON.stringify({ ...anterior, dadosPublicos: resultado }) });
        return resultado;
      }),

    /** Grava o resultado do motor 1 consultado pelo NAVEGADOR (o IBGE recusa acesso de fora do Brasil). */
    salvarDadosPublicos: protectedProcedure
      .input(z.object({
        id: z.number(),
        dados: z.object({
          municipio: z.object({ id: z.number(), nome: z.string().max(200), uf: z.string().max(2) }).nullable(),
          indicadores: z.array(z.object({
            chave: z.string().max(60), indicador: z.string().max(300), valor: z.number().finite(), unidade: z.string().max(120),
            municipio: z.string().max(220), periodo: z.string().max(40), fonte: z.string().max(300),
            url: z.string().url().max(500).refine((u) => u.startsWith("https://servicodados.ibge.gov.br/"), "Fonte deve ser o IBGE."),
            consultadoEm: z.string().max(40), derivado: z.string().max(300).optional(),
            serie: z.array(z.object({ periodo: z.string().max(20), valor: z.number().finite() })).max(50).optional(),
          })).max(40),
          indisponiveis: z.array(z.object({ chave: z.string().max(60), indicador: z.string().max(200), motivo: z.string().max(500), url: z.string().max(500).optional() })).max(40),
          consultadoEm: z.string().max(40),
          fonteGeral: z.string().max(300),
        }),
      }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        const atual = await db.getIncorporationStudyById(input.id);
        let anterior: Record<string, unknown> = {};
        try { anterior = atual?.cityResearchJson ? JSON.parse(atual.cityResearchJson) : {}; } catch { anterior = {}; }
        await db.updateIncorporationStudy(input.id, { cityResearchJson: JSON.stringify({ ...anterior, dadosPublicos: { ...input.dados, origemConsulta: "navegador" } }) });
        return { success: true };
      }),

    // Correção 06 — motor 2: anúncios + análise. Falha aqui não afeta o motor 1.
    pesquisarMercadoImobiliario: protectedProcedure
      .input(z.object({
        id: z.number(), municipio: z.string().min(1), estado: z.string().min(2).max(2), bairro: z.string().max(120).optional(),
        tipologia: z.enum(["lote", "casa", "apartamento", "terreno", "outro"]),
        areaMinM2: z.number().positive().optional(), areaMaxM2: z.number().positive().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        // chave do Google: variável de ambiente ou banco (dashboard_settings, criptografada)
        await Promise.all([carregarChaveTavily(db), carregarChaveGemini(db)]);
        let r;
        try {
          r = await pesquisarMercadoImobiliario({ municipio: input.municipio, uf: input.estado, bairro: input.bairro || null, tipologia: input.tipologia, areaMinM2: input.areaMinM2, areaMaxM2: input.areaMaxM2 });
        } catch (e) {
          throw new TRPCError({ code: "BAD_GATEWAY", message: `Falha na pesquisa de anúncios: ${e instanceof Error ? e.message : String(e)}` });
        }
        if (r.status === "ok") {
          const atual = await db.getIncorporationStudyById(input.id);
          let anterior: Record<string, unknown> = {};
          try { anterior = atual?.marketStudyJson ? JSON.parse(atual.marketStudyJson) : {}; } catch { anterior = {}; }
          // NÃO altera precoM2Lote (preço definido pelo usuário): a análise fica em chave própria
          await db.updateIncorporationStudy(input.id, { marketStudyJson: JSON.stringify({ ...anterior, analiseAnuncios: r.analise }) });
        }
        return r;
      }),

    /** Aplica, com confirmação explícita do usuário, a mediana analisada como preço de referência do lote. */
    aplicarPrecoReferenciaMercado: protectedProcedure
      .input(z.object({ id: z.number(), precoM2Lote: z.number().positive() }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        const atual = await db.getIncorporationStudyById(input.id);
        let anterior: Record<string, unknown> = {};
        try { anterior = atual?.marketStudyJson ? JSON.parse(atual.marketStudyJson) : {}; } catch { anterior = {}; }
        await db.updateIncorporationStudy(input.id, { marketStudyJson: JSON.stringify({
          ...anterior, precoM2Lote: input.precoM2Lote,
          precoM2LoteOrigem: { tipo: "analise_anuncios_confirmada", anterior: anterior.precoM2Lote ?? null, por: ctx.user.id, em: new Date().toISOString() },
        }) });
        return { success: true };
      }),

    savePrecificacao: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, {
          comparablePricingJson: input.dataJson,
        });
        return { success: true };
      }),

    savePesquisaPrimaria: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, {
          primaryResearchJson: input.dataJson,
        });
        return { success: true };
      }),

    saveUrbanismo: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          parametrosJson: z.string().min(1),
          potencialJson: z.string().optional(),
          opiniao: z.string().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, {
          urbanParametersJson: input.parametrosJson,
          potentialJson: input.potencialJson,
          urbanisticOpinion: input.opiniao,
        });
        return { success: true };
      }),

    saveMassa: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          dataJson: z.string().min(1),
          selectedScenarioId: z.string().nullable(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, {
          massScenariosJson: input.dataJson,
          selectedScenarioId: input.selectedScenarioId,
        });
        await sincronizarUnidadesCenario(input.id, ctx.user.id);
        return { success: true };
      }),

    saveAreasBoard: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, {
          areasBoardJson: input.dataJson,
        });
        return { success: true };
      }),

    saveOrcamentoParametrizado: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, {
          parameterizedBudgetJson: input.dataJson,
        });
        // Pedido de 29/10: planilha importada também em Incorporação/<Estudo>/Orçamento no Drive.
        await atualizarPlanilhaOrcamentoNoDrive(input.id);
        return { success: true };
      }),

    saveNegociacaoTerreno: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        const recebido = parseNegociacao(input.dataJson);
        if (!recebido) throw new TRPCError({ code: "BAD_REQUEST", message: "Dados da negociação inválidos." });
        // Correção 08: o salvamento nunca apaga a auditoria de exclusões nem ressuscita proposta excluída.
        const atual = await db.getIncorporationStudyById(input.id);
        const mesclado = mesclarNegociacaoParaGravar(parseNegociacao(atual?.landNegotiationJson ?? null), recebido);
        await db.updateIncorporationStudy(input.id, {
          landNegotiationJson: JSON.stringify(mesclado),
        });
        return { success: true };
      }),

    excluirPropostaNegociacao: protectedProcedure
      .input(z.object({ id: z.number(), propostaId: z.string().min(1), confirmacaoReforcada: z.boolean().default(false) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        const atual = await db.getIncorporationStudyById(input.id);
        if (!atual) throw new TRPCError({ code: "NOT_FOUND", message: "Estudo não encontrado." });
        const dados = parseNegociacao(atual.landNegotiationJson ?? null);
        if (!dados) throw new TRPCError({ code: "NOT_FOUND", message: "Proposta não encontrada — salve a negociação antes de excluir." });
        const r = excluirProposta(dados, input.propostaId, { id: ctx.user.id ?? null, nome: ctx.user.name ?? null }, new Date().toISOString(), input.confirmacaoReforcada);
        if (!r.ok) throw new TRPCError({ code: "BAD_REQUEST", message: r.erro });
        await db.updateIncorporationStudy(input.id, { landNegotiationJson: JSON.stringify(r.dados) });
        return { success: true, exclusao: r.exclusao, historicoExclusoes: r.dados.historicoExclusoes ?? [] };
      }),

    saveBusinessPlan: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, {
          businessPlanJson: input.dataJson,
        });
        return { success: true };
      }),

    saveProjetistas: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, {
          designersJson: input.dataJson,
        });
        return { success: true };
      }),

    saveAprovacaoProjeto: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        // Correção 07: cada processo também é um registro em Projetos (upsert, sem duplicar).
        const { vinculos } = await salvarAprovacaoProjetoSincronizado(input.id, input.dataJson);
        return { success: true, vinculos };
      }),

    saveRegistroIncorporacao: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, {
          incorporationRegistrationJson: input.dataJson,
        });
        return { success: true };
      }),

    saveOrcamentoPreliminar: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, {
          preliminaryBudgetJson: input.dataJson,
        });
        return { success: true };
      }),

    savePlanejamentoLancamento: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await validateStudySchedule(input.dataJson, "marcos");
        await db.updateIncorporationStudy(input.id, {
          launchPlanJson: input.dataJson,
        });
        return { success: true };
      }),

    saveFornecedoresLancamento: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, {
          launchSuppliersJson: input.dataJson,
        });
        return { success: true };
      }),

    saveMaterialPublicitario: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, {
          marketingMaterialJson: input.dataJson,
        });
        return { success: true };
      }),

    saveMixProdutos: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, {
          productMixJson: input.dataJson,
        });
        return { success: true };
      }),

    saveLancamentoImobiliario: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        const estudo = await db.getIncorporationStudyById(input.id);
        if (!estudo) throw new TRPCError({ code: "NOT_FOUND" });
        if (estudo.incorporationType === "desmembramento_simples")
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Use Unidades à Venda para registrar vendas do desmembramento." });
        await db.updateIncorporationStudy(input.id, {
          realEstateLaunchJson: input.dataJson,
        });
        return { success: true };
      }),

    saveProjetosExecutivos: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, {
          executiveProjectsJson: input.dataJson,
        });
        return { success: true };
      }),

    saveOrcamentoObra: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, {
          workBudgetJson: input.dataJson,
        });
        return { success: true };
      }),

    saveCronogramaObra: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await validateStudySchedule(input.dataJson, "medicoes");
        await db.updateIncorporationStudy(input.id, {
          physicalFinancialScheduleJson: input.dataJson,
        });
        return { success: true };
      }),

    saveAtendimentoClientes: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        const refs = referenciasAtendimento(input.dataJson);
        if (refs.clientes.length) requireModule(ctx, "crm");
        const { incorporationUnits: unitsTable, leads: leadsTable } = await import("../drizzle/schema.js");
        const { and: andWhere, eq: eqWhere, isNull: nullWhere, inArray: inWhere } = await import("drizzle-orm");
        const banco = (await import("./db.js")).getDb();
        const [clientes, unidades] = await Promise.all([
          refs.clientes.length ? banco.select({ id: leadsTable.id, nome: leadsTable.name }).from(leadsTable).where(andWhere(inWhere(leadsTable.id, refs.clientes.map(Number)), nullWhere(leadsTable.deletedAt))) : Promise.resolve([]),
          refs.unidades.length ? banco.select({ id: unitsTable.id, codigo: unitsTable.code }).from(unitsTable).where(andWhere(eqWhere(unitsTable.studyId, input.id), inWhere(unitsTable.id, refs.unidades.map(Number)), nullWhere(unitsTable.deletedAt))) : Promise.resolve([]),
        ]);
        const json = vincularAtendimento(input.dataJson, clientes.map((c) => ({ ...c, id: String(c.id) })), unidades.map((u) => ({ ...u, id: String(u.id) })));
        await db.updateIncorporationStudy(input.id, {
          customerServiceJson: json,
        });
        return { success: true };
      }),

    saveViabilidade: protectedProcedure
      .input(z.object({ id: z.number(), dataJson: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        requireModule(ctx, "incorporacao");
        await db.updateIncorporationStudy(input.id, {
          lottingJson: input.dataJson,
        });
        return { success: true };
      }),
  }),
});

export type AppRouter = typeof appRouter;
