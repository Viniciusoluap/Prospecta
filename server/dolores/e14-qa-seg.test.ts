// QA E14 (portão de segurança de 04/12/2026) — ataques à regra B ("alvo nomeado pelo dono = sem aviso") e à continuação.
// Base copiada de e14-curta-de-primeira.test.ts. O roteiro da conversa real do
// print vira teste, pelo webhook de verdade (PGlite, modelo e envio falsos, sem rede). O que se garante:
// - 4 tarefas de primeira, com UM "pode", pergunta em uma linha, sem "cliente 16", sem "leitura de dados" e sem aviso (o dono nomeou);
// - "bota prazo para todos pra segunda-feira" → uma edição em lote, prazo = a próxima segunda em Imperatriz (07/12), com o "pode";
// - "desfaz" volta o valor anterior (auditoria em dolores_edicoes), também com o "pode";
// - alvo que veio só do que ela leu continua com o aviso; campo fora da lista permitida é recusado; sério continua com "confirmo".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../db.js", async orig => ({ ...(await orig<typeof import("../db.js")>()), getDb: vi.fn() }));
vi.mock("../_core/anthropic-painel.js", async orig => ({ ...(await orig<typeof import("../_core/anthropic-painel.js")>()), configuracaoAnthropicPainel: vi.fn() }));

import { configuracaoAnthropicPainel } from "../_core/anthropic-painel.js";
import { ENV } from "../_core/env.js";
import { getDb } from "../db.js";
import { nivelDoItem, perguntaDaPendencia } from "../../shared/dolores/confirmacao.js";
import {
  CAMPOS_EDITAVEIS, campoPermitido, dataCurta, datasDitasPeloDono, intencaoDeEdicao, lerDataFalada, linhaDeTarefasIguais, nomeNasPalavrasDoDono,
} from "../../shared/dolores/edicao.js";
import { AVISO_PEDIDO_COLADO, AVISO_PEDIDO_CONTAMINADO, intencaoDeAcao } from "../../shared/dolores/fila.js";
import { entradaEditarCliente, entradaEditarTarefa } from "./acoes/edicoes.js";
import { RecusaAcao } from "./acoes/comum.js";
import { definirClienteModelo, type PedidoModelo, type RespostaModelo } from "./cerebro.js";
import { definirSorteioCodigo } from "./aprovacoes.js";
import { aplicarMudancas } from "./edicoes.js";
import { emTransacaoDeEscrita } from "./escrita.js";
import { esquecerUsuarioDolores } from "./perfil.js";
import { definirDependenciasPonte } from "./ponte.js";
import { CENARIO, criarBanco } from "./testes-banco.js";
import { definirDependenciasWhatsapp, segredoWebhookDolores, tratarWebhookDolores } from "./whatsapp.js";

const DONO = "5599991234567";
/** Sexta-feira, 04/12/2026, 09:00 em Imperatriz: "segunda-feira" = 07/12. */
const SEXTA = new Date("2026-12-04T12:00:00Z");
let banco: Awaited<ReturnType<typeof criarBanco>>;
let enviar: ReturnType<typeof vi.fn>;
let pedidosModelo: PedidoModelo[];
let roteiro: Array<(p: PedidoModelo) => RespostaModelo>;
let agora: Date;
const segredoAntes = ENV.cookieSecret;
const q = async <T = any>(sql: string) => (await banco.pg.query<T>(sql)).rows;
const fila = () => q<any>("SELECT * FROM dolores_aprovacoes ORDER BY id");

let seq = 0;
function aviso(textoDoDono: string) {
  agora = new Date(agora.getTime() + 5_000);
  return { event: "messages.upsert", instance: "prospecta-dolores",
    data: { key: { remoteJid: `${DONO}@s.whatsapp.net`, fromMe: false, id: `E14M${++seq}` }, message: { conversation: textoDoDono }, messageTimestamp: Math.floor((agora.getTime() + 2_000) / 1000) } };
}
const dono = (t: string) => tratarWebhookDolores({ headers: { "x-webhook-token": segredoWebhookDolores() }, body: aviso(t), ip: "203.0.113.9" } as never);
const uso = { input_tokens: 1000, output_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const ferramenta = (...chamadas: Array<[string, unknown]>): RespostaModelo => ({ stop_reason: "tool_use", usage: uso,
  content: chamadas.map(([name, input], i) => ({ type: "tool_use", id: `tu_${name}_${i}_${Math.random()}`, name, input })) });
const texto = (t: string): RespostaModelo => ({ stop_reason: "end_turn", usage: uso, content: [{ type: "text", text: t }] });
const respostasAoDono = () => enviar.mock.calls.map(c => c[0] as { numero: string; texto: string }).filter(m => m.numero === DONO);
const ultima = () => respostasAoDono().at(-1)?.texto ?? "";
const ferramentasDaChamada = (i = -1) => (pedidosModelo.at(i)?.ferramentas ?? []).map(t => t.name);

/** Os quatro clientes do print (5 a 8) e o Yann (usuário 3). */
const CENARIO_E14 = `
  INSERT INTO users ("openId", name, role, active, "passwordHash") VALUES ('yann', 'Yann Costa', 'colaborador', true, 'hash');
  INSERT INTO leads (name, phone, city, stage, created_at, updated_at) VALUES
    ('Jefferson Alves', '99910000001', 'Imperatriz', 'attending', '2026-03-01', '2026-11-01'),
    ('D''Anne Lima', '99910000002', 'Imperatriz', 'attending', '2026-03-01', '2026-11-01'),
    ('Marcio Rocha', '99910000003', 'Imperatriz', 'attending', '2026-03-01', '2026-11-01'),
    ('Keilane Dias', '99910000004', 'Imperatriz', 'attending', '2026-03-01', '2026-11-01'),
    ('Jefferson Souza', '99910000005', 'Imperatriz', 'attending', '2026-03-01', '2026-11-01');`;
const CLIENTES = [5, 6, 7, 8];
const TITULO = "Fazer o alvará de construção";
const tarefasDoAlvara = () => q<any>(`SELECT id, title, assigned_to, related_id, due_at, status FROM tasks WHERE title = '${TITULO}' ORDER BY related_id`);

beforeEach(async () => {
  banco = await criarBanco();
  vi.mocked(getDb).mockReturnValue(banco.db as never);
  await banco.pg.exec(CENARIO);
  await banco.pg.exec(CENARIO_E14);
  await banco.pg.exec(`UPDATE dolores_whatsapp_config SET instancia = 'prospecta-dolores', status_conexao = 'conectado', numero_dono = '${DONO}', ia_ligada = true,
      limite_mensal_tokens_entrada = 1000000, limite_mensal_tokens_saida = 100000 WHERE id = 1;`);
  ENV.cookieSecret = "segredo-do-servidor-de-teste-0123456789";
  esquecerUsuarioDolores();
  agora = new Date(SEXTA);
  definirDependenciasPonte({ agora: () => agora });
  enviar = vi.fn(async () => true);
  definirDependenciasWhatsapp({ agora: () => agora, enviar: enviar as never });
  let sorteio = 0;
  definirSorteioCodigo(() => ((sorteio++ * 5) % 22) / 22 + 0.001);
  vi.mocked(configuracaoAnthropicPainel).mockResolvedValue({ apiKey: "sk-ant-chave-de-teste-nao-real-123456", modelo: "modelo-do-painel" });
  pedidosModelo = [];
  roteiro = [];
  seq = 0;
  definirClienteModelo(async p => {
    pedidosModelo.push(JSON.parse(JSON.stringify(p)));
    const passo = roteiro.shift();
    if (!passo) throw new Error("roteiro do modelo acabou");
    return passo(p);
  });
});
afterEach(() => {
  ENV.cookieSecret = segredoAntes;
  definirDependenciasPonte(); definirDependenciasWhatsapp(); definirClienteModelo(); definirSorteioCodigo();
  vi.restoreAllMocks();
});


describe("QA E14 — o alvo nomeado precisa ser ÚNICO", () => {
  it("dois Jeffersons e o dono diz só \"Jefferson\": o modelo escolhe um pelo que leu → o aviso fica", async () => {
    roteiro.push(() => ferramenta(["consultar_cliente", { busca: "Jefferson" }]), () => texto("Há dois Jeffersons."));
    await dono("como está o Jefferson?");
    roteiro.push(() => ferramenta(["criar_tarefa", { titulo: "Fazer o alvará", responsavel: "Yann", vinculo: { tipo: "cliente", id: 9 } }]), () => texto("Certo."));
    await dono("cria uma tarefa de fazer o alvará do Jefferson pro Yann");
    const [item] = await fila();
    expect(item.resumo.startsWith(AVISO_PEDIDO_CONTAMINADO)).toBe(true);
    expect(ultima()).toContain(AVISO_PEDIDO_CONTAMINADO);
  });

  it("com o nome inteiro (\"Jefferson Souza\") não há empate: sem aviso", async () => {
    roteiro.push(() => ferramenta(["consultar_cliente", { busca: "Jefferson" }]), () => texto("Há dois Jeffersons."));
    await dono("como está o Jefferson?");
    roteiro.push(() => ferramenta(["criar_tarefa", { titulo: "Fazer o alvará", responsavel: "Yann", vinculo: { tipo: "cliente", id: 9 } }]), () => texto("Certo."));
    await dono("cria uma tarefa de fazer o alvará do Jefferson Souza pro Yann");
    const [item] = await fila();
    expect(item.resumo.startsWith(AVISO_PEDIDO_CONTAMINADO)).toBe(false);
    expect(item.resumo).toContain("no cliente Jefferson Souza");
  });

  it("obra: a palavra \"obra\" (ou \"casa\") que o dono digitou não aponta a obra \"Obra encerrada\" → o aviso fica", async () => {
    roteiro.push(() => ferramenta(["consultar_cliente", { busca: "Ana" }]), () => texto("A Ana está em obra."));
    await dono("como está a obra da casa?");
    roteiro.push(() => ferramenta(["editar_obra", { obraId: 2, previsaoTermino: "segunda" }]), () => texto("Certo."));
    await dono("muda a previsão da obra pra segunda");
    const [item] = await fila();
    expect(item.funcao).toBe("editar_obra");
    expect(item.resumo.startsWith(AVISO_PEDIDO_CONTAMINADO)).toBe(true);
  });
});

describe("QA E14 — a continuação é curta e direta", () => {
  it("pergunta depois de um pedido de ação não reabre as ferramentas de escrita", async () => {
    roteiro.push(() => texto("Para quem?"));
    await dono("cria uma tarefa de fazer o alvará do Marcio");
    roteiro.push(() => texto("O contrato não fala disso."));
    await dono("e o que o contrato do Marcio diz sobre isso?");
    expect(ferramentasDaChamada()).not.toContain("criar_tarefa");
  });

  it("resposta curta logo depois do pedido (\"isso, pro Yann\") continua com as ferramentas de ação", async () => {
    roteiro.push(() => texto("Para quem?"));
    await dono("cria uma tarefa de fazer o alvará do Marcio");
    roteiro.push(() => texto("Certo."));
    await dono("isso, pro Yann");
    expect(ferramentasDaChamada()).toContain("criar_tarefa");
  });
});
