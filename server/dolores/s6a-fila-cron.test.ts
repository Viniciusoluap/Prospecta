// EPIC-033 S-6a — a fila dos documentos dos grupos anda sozinha nos crons da Dolores que já existem: classificação (etapa 4) e
// leitura de notas de obra (etapa 5), pelas MESMAS travas do botão e do webhook, só com o tempo que sobra do cron, sem enviar
// nada a ninguém. PGlite; o modelo, a contagem e o download são falsos (nada sai para a rede). Dados 100% sintéticos.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 60_000 });

vi.mock("../db.js", async orig => ({ ...(await orig<typeof import("../db.js")>()), getDb: vi.fn() }));
vi.mock("../_core/anthropic-painel.js", async orig => ({ ...(await orig<typeof import("../_core/anthropic-painel.js")>()), configuracaoAnthropicPainel: vi.fn() }));
vi.mock("../drive-documents.js", async orig => ({
  ...(await orig<typeof import("../drive-documents.js")>()),
  driveConfigured: vi.fn(async () => true),
  uploadArquivoNoCaminho: vi.fn(async () => "drive-nota-1"),
  uploadPrivateDocument: vi.fn(async () => "drive-novo-1"),
  comPrazoNoDrive: vi.fn((_ms: number, fn: () => Promise<unknown>) => fn()),
}));
vi.mock("@anthropic-ai/sdk", () => ({ default: class { constructor() { throw new Error("o SDK de verdade não é usado neste arquivo"); } } }));
const atual = vi.hoisted(() => ({ db: null as any }));
vi.mock("drizzle-orm/neon-http", async orig => ({
  ...(await orig<any>()),
  drizzle: () => new Proxy({}, { get: (_t, k) => { const v = atual.db[k]; return typeof v === "function" ? v.bind(atual.db) : v; }, set: () => true }),
}));
process.env.DATABASE_URL = process.env.DATABASE_URL || "postgresql://u:p@127.0.0.1:1/qa";

import { FERRAMENTA_CLASSIFICACAO } from "../../shared/dolores/grupos.js";
import { FERRAMENTA_NOTA, type SaidaNota } from "../../shared/dolores/notas.js";
import { configuracaoAnthropicPainel } from "../_core/anthropic-painel.js";
import { ENV } from "../_core/env.js";
import { getDb } from "../db.js";
import { definirClienteModelo } from "./cerebro.js";
import { definirDependenciasClassificacao, limparPausaPorFalhaNoConsumo, type PedidoClassificacao, type RespostaClassificacao } from "./classificacao.js";
import { filaDeDocumentosNoCron } from "./fila-documentos-cron.js";
import { esquecerUsuarioDolores } from "./perfil.js";
import { definirDependenciasPonte } from "./ponte.js";
import { AGORA as AGORA_DO_CENARIO, CENARIO, criarBanco } from "./testes-banco.js";
import { definirDependenciasWhatsapp } from "./whatsapp.js";

const AGORA = new Date(Math.max(Date.now(), AGORA_DO_CENARIO.getTime()));
const DONO = "5599991234567";
/** Hora par (UTC): a classificação vai primeiro; ímpar: as notas primeiro. */
const HORA_PAR = new Date("2026-12-04T12:00:00Z");
const HORA_IMPAR = new Date("2026-12-04T13:00:00Z");
/** Cada chamada ao modelo falso "leva" isto do relógio do cron. */
const PASSO_MS = 10_000;

let banco: Awaited<ReturnType<typeof criarBanco>>;
let pedidosIa: PedidoClassificacao[];
let enviar: ReturnType<typeof vi.fn>;
let baixar: ReturnType<typeof vi.fn>;
let t: number;
let ext = 0;
const relogio = () => t;
const segredoAntes = ENV.cookieSecret;
const q = async <T = any>(sql: string) => (await banco.pg.query<T>(sql)).rows;
const situacoes = async () => (await q<{ id: number; situacao: string; tentativas: number }>("SELECT id, situacao, tentativas FROM dolores_grupo_mensagens ORDER BY id"));

function pdf(): Buffer {
  const objs = [`<< /Type /Catalog /Pages 2 0 R >>`, `<< /Type /Pages /Kids [3 0 R] /Count 1 >>`, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>`];
  const texto = "BT /F1 12 Tf 72 720 Td (DOC) Tj ET";
  objs.push(`<< /Length ${texto.length} >>\nstream\n${texto}\nendstream`);
  let corpo = "%PDF-1.4\n";
  const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(Buffer.byteLength(corpo, "latin1")); corpo += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(corpo, "latin1");
  corpo += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  corpo += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(corpo, "latin1");
}
const conf = (v = 0.95) => ({ tipo: v, emitente: v, documento: v, numero: v, data: v, valor: v, descricao: v, itens: v, chave: v });
const saidaNota = (n: number): SaidaNota => ({
  eNota: true, tipo: "nfse", emitenteNome: "Empreiteiro Teste ME", emitenteDocumento: null, numero: String(100 + n), dataEmissao: "2026-11-15",
  valorTotalCentavos: 1_000 + n, descricao: "Serviço de teste", itens: [{ descricao: "Serviço", quantidade: 1, valorCentavos: 1_000 + n }],
  chaveAcesso: null, categoriaSugerida: "empreiteiro", etapaSugerida: "paredes",
  sinais: { ilegivel: false, possivelAdulteracao: false, temDadosBancarios: false }, confianca: conf(),
});
const resposta = (p: PedidoClassificacao, n: number): RespostaClassificacao => p.ferramenta.name === FERRAMENTA_NOTA.name
  ? { stop_reason: "tool_use", usage: { input_tokens: 3_000, output_tokens: 300 }, content: [{ type: "tool_use", name: FERRAMENTA_NOTA.name, input: saidaNota(n) }] }
  : { stop_reason: "tool_use", usage: { input_tokens: 1_500, output_tokens: 40 },
    content: [{ type: "tool_use", name: FERRAMENTA_CLASSIFICACAO.name, input: { tipo: "rg", confianca: 0.92, motivo: "documento de identidade com foto" } }] };

/** `n` documentos pendentes no grupo `grupoId` (criados `diasAtras` dias antes de agora). */
async function pendentes(grupoId: number, n: number, diasAtras = 0) {
  for (let i = 0; i < n; i++) {
    await banco.pg.exec(`INSERT INTO dolores_grupo_mensagens (grupo_id, instancia, external_id, criado_em, tipo, midia_mime, midia_nome, midia_tamanho, situacao)
      VALUES (${grupoId}, 'prospecta-dolores', 'S6A-${++ext}', now() - interval '${diasAtras} days', 'documento', 'application/pdf', 'doc-${i}.pdf', 2048, 'a_classificar')`);
  }
}

beforeEach(async () => {
  banco = await criarBanco();
  const comBatch = Object.assign(Object.create(Object.getPrototypeOf(banco.db)), banco.db, { batch: async (qs: any[]) => { const r = []; for (const x of qs) r.push(await x); return r; } });
  atual.db = comBatch;
  vi.mocked(getDb).mockReturnValue(comBatch as never);
  await banco.pg.exec(CENARIO);
  await banco.pg.exec(`
    UPDATE dolores_whatsapp_config SET instancia = 'prospecta-dolores', status_conexao = 'conectado', numero_dono = '${DONO}', ia_ligada = true,
      limite_mensal_tokens_entrada = 1000000, limite_mensal_tokens_saida = 100000 WHERE id = 1;
    INSERT INTO dolores_grupos (instancia, grupo_jid, nome, ativo) VALUES ('prospecta-dolores', '120363111111111111@g.us', 'Documentação — cliente A', true);
    INSERT INTO dolores_grupos (instancia, grupo_jid, nome, ativo) VALUES ('prospecta-dolores', '120363444444444444@g.us', 'Documentação — cliente B', true);
    INSERT INTO dolores_grupos (instancia, grupo_jid, nome, ativo, obra_id) VALUES ('prospecta-dolores', '120363222222222222@g.us', 'Obra de teste', true, 1);
    UPDATE dolores_grupos_config SET classificacao_ligada = true, teto_classificacoes_dia = 30, teto_classificacoes_grupo_dia = 10 WHERE id = 1;
    UPDATE obra_notas_config SET leitura_ligada = true WHERE id = 1;`);
  ENV.cookieSecret = "segredo-do-servidor-de-teste-0123456789";
  esquecerUsuarioDolores();
  definirDependenciasPonte({ agora: () => AGORA });
  enviar = vi.fn(async () => true);
  definirDependenciasWhatsapp({ agora: () => AGORA, enviar: enviar as never });
  vi.mocked(configuracaoAnthropicPainel).mockResolvedValue({ apiKey: "sk-ant-chave-de-teste-nao-real-123456", modelo: "modelo-do-painel" });
  definirClienteModelo((async () => { throw new Error("o modelo de conversa não pode ser chamado pela fila"); }) as never);
  pedidosIa = [];
  t = 1_000_000;
  baixar = vi.fn(async () => ({ base64: pdf().toString("base64") }));
  definirDependenciasClassificacao({
    cliente: async p => { pedidosIa.push(p); t += PASSO_MS; return resposta(p, pedidosIa.length); },
    baixar: baixar as never,
  });
});
afterEach(() => {
  ENV.cookieSecret = segredoAntes;
  definirDependenciasPonte(); definirDependenciasWhatsapp(); definirClienteModelo(); definirDependenciasClassificacao();
  limparPausaPorFalhaNoConsumo();
  vi.clearAllMocks();
});

describe("S-6a: a fila da classificação anda pelo cron", () => {
  it("classifica pendentes, um por vez, até onde o prazo deixa (canal cron, sem enviar nada), e o resto fica para a próxima", async () => {
    await pendentes(1, 5);
    const r = await filaDeDocumentosNoCron(t + 54_000, { relogio, agora: HORA_PAR });
    // 54 s livres, 10 s por documento, 30 s mínimos para começar: 3 classificados, os outros 2 ficam "a classificar"
    expect(r).toEqual({ situacao: "ok", classificacao: { classificado: 3, "sem-tempo": 2 } });
    expect(pedidosIa).toHaveLength(3);
    expect((await situacoes()).map(m => m.situacao)).toEqual(["classificado", "classificado", "classificado", "a_classificar", "a_classificar"]);
    const acoes = await q<{ canal: string; resultado: string }>("SELECT canal, resultado FROM dolores_acoes WHERE funcao = 'classificar_documento' ORDER BY id");
    expect(acoes).toEqual(Array(3).fill({ canal: "cron", resultado: "ok" }));
    expect(enviar).not.toHaveBeenCalled();
    // a próxima execução continua de onde parou
    t += 3_600_000;
    await filaDeDocumentosNoCron(t + 54_000, { relogio, agora: HORA_PAR });
    expect((await situacoes()).every(m => m.situacao === "classificado")).toBe(true);
    expect((await q("SELECT classificacoes FROM dolores_grupos_contagem WHERE grupo_id = 0"))[0].classificacoes).toBe(5);
  });

  it("não passa do prazo: com menos de 30 s livres não começa nada (nem lê a configuração da IA)", async () => {
    await pendentes(1, 2);
    const cred = vi.fn();
    expect(await filaDeDocumentosNoCron(t + 29_999, { relogio, agora: HORA_PAR, credencialDaClassificacao: cred, credencialDaNota: cred })).toEqual({ situacao: "sem-tempo" });
    expect(cred).not.toHaveBeenCalled();
    expect(baixar).not.toHaveBeenCalled();
    expect(pedidosIa).toEqual([]);
    expect((await situacoes()).map(m => m.situacao)).toEqual(["a_classificar", "a_classificar"]);
  });

  it("classificação desligada: não roda (sem chave, sem download, sem IA)", async () => {
    await pendentes(1, 2);
    await banco.pg.exec("UPDATE dolores_grupos_config SET classificacao_ligada = false");
    expect(await filaDeDocumentosNoCron(t + 54_000, { relogio, agora: HORA_PAR })).toEqual({ situacao: "desligada" });
    expect(baixar).not.toHaveBeenCalled();
    expect(pedidosIa).toEqual([]);
    expect((await situacoes()).map(m => m.situacao)).toEqual(["a_classificar", "a_classificar"]);
  });

  it("interruptor da IA desligado: a trava diz para parar no primeiro documento (nada é tentado de novo na mesma execução)", async () => {
    await pendentes(1, 3);
    await banco.pg.exec("UPDATE dolores_whatsapp_config SET ia_ligada = false");
    const r = await filaDeDocumentosNoCron(t + 54_000, { relogio, agora: HORA_PAR });
    expect(Object.keys(r.classificacao ?? {})).toHaveLength(1);
    expect(Object.keys(r.classificacao!)[0]).toMatch(/^classificacao-bloqueada:/);
    expect(baixar).not.toHaveBeenCalled();
    expect(pedidosIa).toEqual([]);
    expect((await situacoes()).map(m => m.tentativas)).toEqual([0, 0, 0]);
  });

  it("teto do dia de todos: para no teto (não muda o teto) e os demais ficam 'a classificar' sem gastar tentativa", async () => {
    await pendentes(1, 4);
    await banco.pg.exec("UPDATE dolores_grupos_config SET teto_classificacoes_dia = 2");
    const r = await filaDeDocumentosNoCron(t + 600_000, { relogio, agora: HORA_PAR });
    expect(r.classificacao).toEqual({ classificado: 2, "classificacao-teto": 1 });
    expect(pedidosIa).toHaveLength(2);
    expect((await situacoes()).map(m => [m.situacao, m.tentativas])).toEqual([["classificado", 1], ["classificado", 1], ["a_classificar", 0], ["a_classificar", 0]]);
    expect((await q("SELECT teto_classificacoes_dia FROM dolores_grupos_config"))[0].teto_classificacoes_dia).toBe(2);
  });

  it("teto do GRUPO: pula o grupo que chegou no teto e segue com os documentos dos outros grupos", async () => {
    await pendentes(1, 3);
    await pendentes(2, 2);
    await banco.pg.exec("UPDATE dolores_grupos_config SET teto_classificacoes_grupo_dia = 1");
    const r = await filaDeDocumentosNoCron(t + 600_000, { relogio, agora: HORA_PAR });
    // o 2º documento de cada grupo esbarra no teto do grupo (recusado, sem IA); o 3º do grupo 1 nem é tentado
    expect(r.classificacao).toEqual({ classificado: 2, "classificacao-teto": 2 });
    expect(pedidosIa).toHaveLength(2);
    const linhas = await q<{ grupo_id: number; situacao: string }>("SELECT grupo_id, situacao FROM dolores_grupo_mensagens ORDER BY id");
    expect(linhas.filter(l => l.situacao === "classificado").map(l => l.grupo_id)).toEqual([1, 2]);
    // na execução seguinte do mesmo dia, nenhum grupo tem vaga: nada é selecionado, nada é gasto
    pedidosIa = [];
    expect((await filaDeDocumentosNoCron(t + 600_000, { relogio, agora: HORA_PAR })).classificacao).toEqual({});
    expect(pedidosIa).toEqual([]);
  });

  it("limite mensal (com a folga dos comandos do dono): para sem chamar a IA", async () => {
    await pendentes(1, 2);
    await banco.pg.exec("UPDATE dolores_whatsapp_config SET limite_mensal_tokens_entrada = 10000, limite_mensal_tokens_saida = 1000");
    const r = await filaDeDocumentosNoCron(t + 54_000, { relogio, agora: HORA_PAR });
    expect(Object.keys(r.classificacao!)).toHaveLength(1);
    expect(Object.keys(r.classificacao!)[0]).toMatch(/^classificacao-(limite|bloqueada|orcamento)/);
    expect(pedidosIa).toEqual([]);
    expect((await situacoes()).map(m => [m.situacao, m.tentativas])).toEqual([["a_classificar", 0], ["a_classificar", 0]]);
  });

  it("documento fora da retenção não trava a fila: os vencidos da frente são pulados (e não são mexidos)", async () => {
    await pendentes(1, 10, 40); // 40 dias atrás (retenção padrão: 30)
    await pendentes(1, 1, 0);
    const r = await filaDeDocumentosNoCron(t + 54_000, { relogio, agora: HORA_PAR });
    expect(r.classificacao).toEqual({ classificado: 1 });
    const linhas = await situacoes();
    expect(linhas.slice(0, 10).every(m => m.situacao === "a_classificar" && m.tentativas === 0)).toBe(true);
    expect(linhas[10].situacao).toBe("classificado");
  });

  it("falha ao ler o banco: não lança (o cron segue) e o log não leva dado pessoal", async () => {
    await banco.pg.exec("DROP TABLE dolores_grupos_config CASCADE");
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await filaDeDocumentosNoCron(t + 54_000, { relogio, agora: HORA_PAR })).toEqual({ situacao: "erro" });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/\d{8,}/);
    log.mockRestore();
  });
});

describe("S-6a: notas de obra pela mesma rotina", () => {
  it("hora ímpar: notas primeiro; cada fila só começa com o prazo mínimo dela; o resto fica para a próxima", async () => {
    await pendentes(3, 1);
    await pendentes(1, 2);
    const r = await filaDeDocumentosNoCron(t + 54_000, { relogio, agora: HORA_IMPAR });
    // a nota leva 10 s (sobram 44 s ≥ 30): ainda classifica 1 documento (sobram 34 s ≥ 30) e mais 1 (sobram 24 s)
    expect(r.notas).toEqual({ "nota-lida": 1 });
    expect(r.classificacao).toEqual({ classificado: 2 });
    expect((await q("SELECT count(*)::int n FROM obra_notas"))[0].n).toBe(1);
    expect(enviar).not.toHaveBeenCalled();
    const canais = await q<{ canal: string }>("SELECT DISTINCT canal FROM dolores_acoes WHERE funcao IN ('ler_nota_obra', 'classificar_documento')");
    expect(canais).toEqual([{ canal: "cron" }]);
  });

  it("hora par: a classificação vai primeiro e a nota só começa com 38 s livres", async () => {
    await pendentes(3, 1);
    await pendentes(1, 1);
    const r = await filaDeDocumentosNoCron(t + 54_000, { relogio, agora: HORA_PAR });
    // classificou 1 (sobram 44 s ≥ 38): a nota também
    expect(r).toEqual({ situacao: "ok", classificacao: { classificado: 1 }, notas: { "nota-lida": 1 } });
    // com só 45 s: classificou 1 (sobram 35 s < 38) e a nota fica para a próxima, sem ser tocada
    await pendentes(3, 1); await pendentes(1, 1);
    pedidosIa = [];
    const r2 = await filaDeDocumentosNoCron(t + 45_000, { relogio, agora: HORA_PAR });
    expect(r2).toEqual({ situacao: "ok", classificacao: { classificado: 1 } });
  });

  it("leitura de notas desligada: a nota não é lida e a classificação segue", async () => {
    await pendentes(3, 1);
    await pendentes(1, 1);
    await banco.pg.exec("UPDATE obra_notas_config SET leitura_ligada = false");
    const r = await filaDeDocumentosNoCron(t + 54_000, { relogio, agora: HORA_IMPAR });
    expect(r.notas).toEqual({ "nota-desligada": 1 });
    expect(r.classificacao).toEqual({ classificado: 1 });
    expect(pedidosIa).toHaveLength(1);
  });
});

describe("QA S-6a: grupo recusado/aguardando e corrida com o webhook", () => {
  it("grupo de obra ou de cliente recusado/aguardando o dono: nada é lido nem classificado (nem pela seleção, nem pela leitura direta)", async () => {
    await pendentes(3, 1);
    await pendentes(1, 1);
    await banco.pg.exec("UPDATE dolores_grupos SET situacao_confirmacao = 'recusado' WHERE id = 3; UPDATE dolores_grupos SET situacao_confirmacao = 'aguardando_dono' WHERE id = 1");
    const r = await filaDeDocumentosNoCron(t + 54_000, { relogio, agora: HORA_IMPAR });
    expect(r).toEqual({ situacao: "ok", classificacao: {}, notas: {} });
    // a leitura direta (webhook/tela) também recusa o grupo de obra recusado
    const { lerNotaDoGrupo } = await import("./notas-obra.js");
    const { credencialDaLeituraDeNota } = await import("./whatsapp.js");
    expect(await lerNotaDoGrupo(1, { prazoFinal: t + 54_000, relogio, obterCredencial: credencialDaLeituraDeNota, canal: "whatsapp" })).toBe("nota-nada");
    expect(baixar).not.toHaveBeenCalled();
    expect(pedidosIa).toEqual([]);
    expect((await situacoes()).map(m => [m.situacao, m.tentativas])).toEqual([["a_classificar", 0], ["a_classificar", 0]]);
  });

  it("documento que ficou 'classificando' (função cortada no meio) volta à fila depois que a marca vence; o que está em andamento não", async () => {
    await pendentes(1, 2);
    await banco.pg.exec(`UPDATE dolores_grupo_mensagens SET situacao = 'classificando', tentativas = 1, reserva_ate = now() - interval '1 minute' WHERE id = 1;
      UPDATE dolores_grupo_mensagens SET situacao = 'classificando', tentativas = 1, reserva_ate = now() + interval '10 minutes' WHERE id = 2`);
    const r = await filaDeDocumentosNoCron(t + 54_000, { relogio, agora: HORA_PAR });
    expect(r.classificacao).toEqual({ classificado: 1 });
    expect((await situacoes()).map(m => [m.situacao, m.tentativas])).toEqual([["classificado", 2], ["classificando", 1]]);
  });

  it("duas execuções ao mesmo tempo (cron e webhook/tela): uma chamada à IA por vez e o teto do dia não estoura", async () => {
    await pendentes(1, 4);
    await pendentes(2, 4);
    await banco.pg.exec("UPDATE dolores_grupos_config SET teto_classificacoes_dia = 3");
    let emAndamento = 0; let maximo = 0;
    definirDependenciasClassificacao({
      cliente: async p => { emAndamento++; maximo = Math.max(maximo, emAndamento); await new Promise(r => setTimeout(r, 20)); emAndamento--; pedidosIa.push(p); return resposta(p, pedidosIa.length); },
      baixar: baixar as never,
    });
    const prazo = t + 600_000;
    await Promise.all([
      filaDeDocumentosNoCron(prazo, { relogio, agora: HORA_PAR }),
      filaDeDocumentosNoCron(prazo, { relogio, agora: HORA_PAR }),
    ]);
    expect(maximo).toBeLessThanOrEqual(1);
    expect(pedidosIa.length).toBeLessThanOrEqual(3);
    expect((await q("SELECT classificacoes FROM dolores_grupos_contagem WHERE grupo_id = 0"))[0].classificacoes).toBeLessThanOrEqual(3);
    // nada fica preso "em processamento"
    expect((await situacoes()).filter(m => m.situacao === "classificando")).toEqual([]);
  });
});

describe("S-6a: ligação no cron (sem cron novo, depois do trabalho que já existia)", () => {
  const api = readFileSync(new URL("../../api/index.ts", import.meta.url), "utf8");
  it("roda só com o segredo do cron, depois do modelo padrão (manhã) e do Drive (tarde), sem rota nova no vercel.json", () => {
    const manha = api.slice(api.indexOf("app.get([...CAMINHOS_CRON_DOLORES]"), api.indexOf("app.get([...CAMINHOS_CRON_AVISOS]"));
    expect(manha.indexOf("filaDeDocumentosNoCron(")).toBeGreaterThan(manha.indexOf("garantirModeloPadraoNoCron("));
    expect(manha.indexOf("filaDeDocumentosNoCron(")).toBeGreaterThan(manha.indexOf("if (cronAutorizado("));
    const tarde = api.slice(api.indexOf("app.get([...CAMINHOS_CRON_AVISOS]"));
    expect(tarde.indexOf("filaDeDocumentosNoCron(")).toBeGreaterThan(tarde.indexOf("renomearNomesDriveNoCron("));
    expect(tarde).toMatch(/cronAutorizado\(req\.headers\.authorization\) \? await filaDeDocumentosNoCron/);
    expect(api).toMatch(/PRAZO_FILA_DOCUMENTOS_MS = 54_000/);
    const vercel = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"));
    expect(vercel.crons).toHaveLength(15);
    expect(vercel.functions["api/index.ts"].maxDuration).toBe(60);
  });
});
