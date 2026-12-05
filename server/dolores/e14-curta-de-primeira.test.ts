// EPIC-025 E14 (decisão do dono de 04/12/2026) — "curta, executa de primeira e edita com autorização". O roteiro da conversa real do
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
import { entradaEditarCliente, entradaEditarTarefa, textoNovo, valorEmGente } from "./acoes/edicoes.js";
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
    ('Keilane Dias', '99910000004', 'Imperatriz', 'attending', '2026-03-01', '2026-11-01');`;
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

/** Mensagens 1 a 4 do print: pedido, "Yann, faz um pra cada cliente" (já com as ferramentas), a pergunta curta e o "Pode". */
async function quatroTarefasDePrimeira() {
  roteiro.push(() => texto("Para quem fica a tarefa?"));
  await dono("Preciso criar uma tarefa pra fazer o alvará de construção do cliente Jefferson e da cliente D anne, do cliente Marcio e da cliente Keilane");
  roteiro.push(
    () => ferramenta(...CLIENTES.map(id => ["criar_tarefa", { titulo: TITULO, responsavel: "Yann", vinculo: { tipo: "cliente", id } }] as [string, unknown])),
    () => texto("Certo."),
  );
  await dono("Yann, faz um pra cada cliente");
  // a mensagem 2 já recebe as ferramentas de ação (antes: "não tenho acesso à função de criar tarefa")
  expect(ferramentasDaChamada()).toContain("criar_tarefa");
  expect(ferramentasDaChamada()).not.toContain("editar_tarefa"); // edição só quando ele pede mudança
}

describe("E14 — o roteiro do print, de primeira e curto", () => {
  it("4 tarefas com UM \"pode\": pergunta em uma linha, sem aviso, sem \"cliente 16\" e sem \"leitura de dados\"; depois \"Feito\" curto", async () => {
    await quatroTarefasDePrimeira();
    const itens = await fila();
    expect(itens).toHaveLength(4);
    for (const i of itens) {
      expect(i.situacao).toBe("aguardando");
      expect(i.resumo).not.toMatch(/Atenção|leitura de dados|cliente \d|ligada ao|prioridade media|sem vínculo/);
    }
    const pergunta = ultima();
    expect(pergunta).toContain(`Crio "${TITULO}" para Yann Costa em 4 clientes (Jefferson Alves, D'Anne Lima, Marcio Rocha e Keilane Dias), sem prazo? Responda "pode" ou "não".`);
    expect(pergunta).not.toMatch(/Posso fazer isto|leitura de dados|cliente \d|confira antes|criar_tarefa/);
    expect(await tarefasDoAlvara()).toEqual([]); // nada antes do "pode"

    await dono("Pode");
    const criadas = await tarefasDoAlvara();
    expect(criadas.map(t => t.related_id)).toEqual(CLIENTES);
    expect(criadas.every(t => t.assigned_to === "Yann Costa" && t.due_at === null)).toBe(true);
    expect(ultima()).toContain(`Feito: 4 tarefas "${TITULO}" para Yann Costa (Jefferson Alves, D'Anne Lima, Marcio Rocha e Keilane Dias), sem prazo.`);
    expect(ultima()).not.toMatch(/cliente \d|leitura de dados|Pronto:/);
  });

  it("\"Bota prazo para todos pra segunda-feira\": uma edição em lote, prazo 07/12 (a próxima segunda), com o \"pode\"; \"desfaz\" volta, com o \"pode\"", async () => {
    await quatroTarefasDePrimeira();
    await dono("Pode");
    const ids = (await tarefasDoAlvara()).map(t => t.id);

    roteiro.push(() => ferramenta(["editar_tarefa", { tarefaIds: ids, prazo: "segunda-feira" }]), () => texto("Certo."));
    await dono("Bota prazo para todos pra segunda-feira");
    expect(ferramentasDaChamada()).toContain("editar_tarefa");
    const [edicao] = (await fila()).filter(i => i.funcao === "editar_tarefa");
    expect(edicao.resumo).not.toMatch(/Atenção|leitura de dados|cliente \d/);
    expect(ultima()).toMatch(/^Mudo prazo para segunda \(07\/12\) das 4 tarefas "Fazer o alvará de construção" \(Jefferson Alves, D'Anne Lima, Marcio Rocha e Keilane Dias\) \(hoje: sem prazo\)\? Responda "pode" ou "não"\./m);
    expect((await tarefasDoAlvara()).every(t => t.due_at === null)).toBe(true); // nada antes do "pode"

    await dono("pode");
    const comPrazo = await tarefasDoAlvara();
    // 07/12 às 18:00 em Imperatriz (UTC-3) = 21:00 UTC
    expect(comPrazo.every(t => new Date(t.due_at).toISOString() === "2026-12-07T21:00:00.000Z")).toBe(true);
    expect(ultima()).toMatch(/^Feito: 4 tarefas com prazo segunda \(07\/12\)\./m);
    const auditoria = await q<any>("SELECT * FROM dolores_edicoes ORDER BY id");
    expect(auditoria).toHaveLength(4);
    expect(auditoria.every(a => a.entidade === "tarefa" && a.campo === "prazo" && a.valor_anterior === null && String(a.valor_novo).startsWith("2026-12-07T21:00"))).toBe(true);

    // desfazer: também pela fila, com o "pode"; volta o valor anterior e marca a auditoria
    roteiro.push(() => ferramenta(["desfazer_alteracao", {}]), () => texto("Certo."));
    await dono("desfaz a última alteração");
    expect(ultima()).toMatch(/^Desfaço a última alteração: prazo de 4 tarefas volta para sem prazo\? Responda "pode" ou "não"\./m);
    expect((await tarefasDoAlvara()).every(t => t.due_at !== null)).toBe(true);
    await dono("pode");
    expect((await tarefasDoAlvara()).every(t => t.due_at === null)).toBe(true);
    expect((await q<any>("SELECT count(*)::int n FROM dolores_edicoes WHERE desfeita_em IS NOT NULL"))[0].n).toBe(4);
    expect(ultima()).toMatch(/^Feito: desfiz a última alteração/m);
  });

  it("áudio dizendo \"pode\" não confirma a edição", async () => {
    await quatroTarefasDePrimeira();
    await dono("Pode");
    const ids = (await tarefasDoAlvara()).map(t => t.id);
    roteiro.push(() => ferramenta(["editar_tarefa", { tarefaIds: ids, prazo: "segunda" }]), () => texto("Certo."));
    await dono("bota prazo de segunda em todas");
    agora = new Date(agora.getTime() + 5_000);
    await tratarWebhookDolores({ headers: { "x-webhook-token": segredoWebhookDolores() }, ip: "203.0.113.9",
      body: { event: "messages.upsert", instance: "prospecta-dolores", data: { key: { remoteJid: `${DONO}@s.whatsapp.net`, fromMe: false, id: "E14AUDIO" },
        message: { audioMessage: { mimetype: "audio/ogg", seconds: 2 } }, messageTimestamp: Math.floor((agora.getTime() + 2_000) / 1000) } } } as never);
    expect((await tarefasDoAlvara()).every(t => t.due_at === null)).toBe(true);
  });
});

describe("E14 — segurança", () => {
  it("alvo que veio só do que ela leu (o dono nunca escreveu o nome) continua com o aviso", async () => {
    roteiro.push(() => ferramenta(["consultar_cliente", { busca: "Maria" }]), () => texto("A Maria Trello está em atendimento."));
    await dono("como está a Maria?");
    // o modelo liga a tarefa a outro cliente (o João, tirado do que leu) — o dono não escreveu esse nome
    roteiro.push(() => ferramenta(["criar_tarefa", { titulo: "Cobrar certidão", responsavel: "Bianca Souza", vinculo: { tipo: "cliente", id: 2 } }]), () => texto("Certo."));
    await dono("cria uma tarefa de cobrar certidão pra Bianca");
    const [item] = await fila();
    expect(item.resumo.startsWith(AVISO_PEDIDO_CONTAMINADO)).toBe(true);
    expect(item.resumo).toContain("no cliente João Atrasado");
    expect(ultima()).toContain("*Posso fazer isto?*"); // com aviso, a lista de sempre (o aviso nunca some)
    expect(ultima()).toContain(AVISO_PEDIDO_CONTAMINADO);
  });

  it("edição sem o dono pedir mudança não é oferecida; a porta recusa edição sem o pedido dele", async () => {
    roteiro.push(() => ferramenta(["editar_tarefa", { tarefaIds: [1], prazo: "segunda" }]), () => texto("Ok."));
    await dono("cria uma tarefa de ligar pro Jefferson pro Yann");
    expect(ferramentasDaChamada(0)).not.toContain("editar_tarefa");
    expect((await fila()).filter(i => i.funcao === "editar_tarefa")).toEqual([]);
  });

  it("data que não está nas palavras do dono é recusada (data tirada do que foi lido nunca vira prazo)", async () => {
    await quatroTarefasDePrimeira();
    await dono("Pode");
    const ids = (await tarefasDoAlvara()).map(t => t.id);
    roteiro.push(() => ferramenta(["editar_tarefa", { tarefaIds: ids, prazo: "2026-12-10" }]), () => texto("Não deu."));
    await dono("muda o prazo de todas pra segunda");
    expect((await fila()).filter(i => i.funcao === "editar_tarefa")).toEqual([]);
  });

  it("campo fora da lista permitida é recusado no servidor (nunca pelo prompt); a entrada do modelo também não aceita campo a mais", async () => {
    expect(campoPermitido("cliente", "telefone")).toBe(false);
    expect(campoPermitido("cliente", "cpf")).toBe(false);
    expect(campoPermitido("tarefa", "senha")).toBe(false);
    expect(campoPermitido("usuario", "role")).toBe(false);
    expect(Object.keys(CAMPOS_EDITAVEIS).sort()).toEqual(["cliente", "etapa", "obra", "tarefa"]);
    expect(JSON.stringify(CAMPOS_EDITAVEIS)).not.toMatch(/senha|password|token|chave|role|papel|permiss|integra|interruptor|stage|valor/i);
    expect(entradaEditarCliente.safeParse({ clienteId: 5, telefone: "99999999999" }).success).toBe(false);
    expect(entradaEditarTarefa.safeParse({ tarefaIds: [1], status: "done" }).success).toBe(false);
    // direto na gravação: nada é escrito
    const antes = await q<any>("SELECT phone FROM leads WHERE id = 5");
    await expect(emTransacaoDeEscrita(() => aplicarMudancas([{ entidade: "cliente", registroId: 5, campo: "telefone", anterior: antes[0].phone, novo: "000" }],
      { lote: "teste", aprovacaoId: null, mensagemId: null, funcao: "editar_cliente", agora: SEXTA }))).rejects.toBeInstanceOf(RecusaAcao);
    expect((await q<any>("SELECT phone FROM leads WHERE id = 5"))[0].phone).toBe(antes[0].phone);
    expect((await q<any>("SELECT count(*)::int n FROM dolores_edicoes"))[0].n).toBe(0);
  });

  it("Codex (PR #372): tarefa antiga (só com o nome do responsável) pode ser reatribuída e DESFEITA; fora do desfazer, responsável sem id é recusado", async () => {
    await banco.pg.exec(`INSERT INTO tasks (title, assigned_to, assigned_user_id, status, priority, created_at, updated_at)
      VALUES ('Tarefa antiga', 'Bianca Antiga', NULL, 'pending', 'medium', '2026-01-01', '2026-01-01')`);
    const [t] = await q<any>("SELECT id FROM tasks WHERE title = 'Tarefa antiga'");
    const antigo = { id: null, nome: "Bianca Antiga" };
    // o modelo não consegue gravar um responsável só com nome (sem usuário ativo)
    await expect(emTransacaoDeEscrita(() => aplicarMudancas([{ entidade: "tarefa", registroId: t.id, campo: "responsavel", anterior: antigo, novo: { id: null, nome: "Qualquer Um" } }],
      { lote: "t1", aprovacaoId: null, mensagemId: null, funcao: "editar_tarefa", agora: SEXTA }))).rejects.toBeInstanceOf(RecusaAcao);
    const [yann] = await q<any>("SELECT id, name FROM users WHERE \"openId\" = 'yann'");
    await emTransacaoDeEscrita(() => aplicarMudancas([{ entidade: "tarefa", registroId: t.id, campo: "responsavel", anterior: antigo, novo: { id: yann.id, nome: yann.name } }],
      { lote: "t2", aprovacaoId: null, mensagemId: null, funcao: "editar_tarefa", agora: SEXTA }));
    const linhas = await q<any>("SELECT id FROM dolores_edicoes WHERE lote = 't2'");
    const { desfazerLote } = await import("./edicoes.js");
    await emTransacaoDeEscrita(() => desfazerLote(linhas.map(l => l.id), { lote: "t3", aprovacaoId: null, mensagemId: null, agora: SEXTA }));
    const [depois] = await q<any>(`SELECT assigned_to, assigned_user_id FROM tasks WHERE id = ${t.id}`);
    expect(depois).toEqual({ assigned_to: "Bianca Antiga", assigned_user_id: null });
  });

  it("Codex (PR #372, 2ª rodada): desfazer a reabertura devolve a data ORIGINAL de conclusão; renomear a obra acompanha o imóvel gerado (e o desfazer volta)", async () => {
    const { desfazerLote } = await import("./edicoes.js");
    const ctx = (lote: string) => ({ lote, aprovacaoId: null, mensagemId: null, funcao: "editar_tarefa", agora: SEXTA });
    await banco.pg.exec(`INSERT INTO tasks (title, assigned_to, status, priority, completed_at, created_at, updated_at)
      VALUES ('Tarefa feita', 'Yann Costa', 'done', 'medium', '2026-10-01 15:00:00', '2026-09-01', '2026-10-01')`);
    const [t] = await q<any>("SELECT id FROM tasks WHERE title = 'Tarefa feita'");
    await emTransacaoDeEscrita(() => aplicarMudancas([{ entidade: "tarefa", registroId: t.id, campo: "situacao", anterior: "done", novo: "pending" }], ctx("r1")));
    expect((await q<any>(`SELECT status, completed_at FROM tasks WHERE id = ${t.id}`))[0]).toMatchObject({ status: "pending", completed_at: null });
    const linhas = await q<any>("SELECT id FROM dolores_edicoes WHERE lote = 'r1'");
    await emTransacaoDeEscrita(() => desfazerLote(linhas.map(l => l.id), { lote: "r2", aprovacaoId: null, mensagemId: null, agora: SEXTA }));
    const [volta] = await q<any>(`SELECT status, completed_at FROM tasks WHERE id = ${t.id}`);
    expect(volta.status).toBe("done");
    expect(new Date(volta.completed_at).toISOString()).toBe(new Date("2026-10-01T15:00:00Z").toISOString());
    // o campo interno nunca é aceito numa edição normal
    await expect(emTransacaoDeEscrita(() => aplicarMudancas([{ entidade: "tarefa", registroId: t.id, campo: "concluidaEm", anterior: null, novo: "2020-01-01T00:00:00.000Z" }], ctx("r3"))))
      .rejects.toBeInstanceOf(RecusaAcao);

    await banco.pg.exec(`INSERT INTO imoveis (slug, titulo, tipo, preco, cidade) VALUES ('obra-1-casa-ana', 'Obra — Casa Ana', 'casa', '0', 'Imperatriz');
      UPDATE construction_projects SET imovel_id = (SELECT id FROM imoveis WHERE slug = 'obra-1-casa-ana') WHERE id = 1;`);
    await emTransacaoDeEscrita(() => aplicarMudancas([{ entidade: "obra", registroId: 1, campo: "titulo", anterior: "Casa Ana", novo: "Casa Ana Lima" }], { ...ctx("o1"), funcao: "editar_obra" }));
    expect((await q<any>("SELECT titulo FROM imoveis WHERE slug = 'obra-1-casa-ana'"))[0].titulo).toBe("Obra — Casa Ana Lima");
    const lo = await q<any>("SELECT id FROM dolores_edicoes WHERE lote = 'o1'");
    await emTransacaoDeEscrita(() => desfazerLote(lo.map(l => l.id), { lote: "o2", aprovacaoId: null, mensagemId: null, agora: SEXTA }));
    expect((await q<any>("SELECT titulo FROM imoveis WHERE slug = 'obra-1-casa-ana'"))[0].titulo).toBe("Obra — Casa Ana");
  });

  it("Codex (PR #372, 6ª rodada): título de tarefa com 151 a 255 caracteres volta inteiro no desfazer", async () => {
    const { desfazerLote } = await import("./edicoes.js");
    const longo = "T".repeat(200);
    const [{ id }] = await q<any>("SELECT id FROM tasks ORDER BY id LIMIT 1");
    await banco.pg.query("UPDATE tasks SET title = $1 WHERE id = $2", [longo, id]);
    await emTransacaoDeEscrita(() => aplicarMudancas([{ entidade: "tarefa", registroId: id, campo: "titulo", anterior: longo, novo: "Título curto" }],
      { lote: "t1", aprovacaoId: null, mensagemId: null, funcao: "editar_tarefa", agora: SEXTA }));
    const ls = await q<any>("SELECT id FROM dolores_edicoes WHERE lote = 't1'");
    await emTransacaoDeEscrita(() => desfazerLote(ls.map(l => l.id), { lote: "t2", aprovacaoId: null, mensagemId: null, agora: SEXTA }));
    expect((await banco.pg.query<any>("SELECT title FROM tasks WHERE id = $1", [id])).rows[0].title).toBe(longo);
    await expect(emTransacaoDeEscrita(() => aplicarMudancas([{ entidade: "tarefa", registroId: id, campo: "titulo", anterior: longo, novo: longo }],
      { lote: "t3", aprovacaoId: null, mensagemId: null, funcao: "editar_tarefa", agora: SEXTA }))).rejects.toBeInstanceOf(RecusaAcao);
  });

  it("Codex (PR #372, 5ª rodada): observação antiga com mais de 5.000 caracteres volta inteira no desfazer", async () => {
    const { desfazerLote } = await import("./edicoes.js");
    const longa = "a".repeat(6000);
    await banco.pg.query("UPDATE leads SET notes = $1 WHERE id = 5", [longa]);
    await emTransacaoDeEscrita(() => aplicarMudancas([{ entidade: "cliente", registroId: 5, campo: "observacoes", anterior: longa, novo: "curta" }],
      { lote: "l1", aprovacaoId: null, mensagemId: null, funcao: "editar_cliente", agora: SEXTA }));
    const ls = await q<any>("SELECT id FROM dolores_edicoes WHERE lote = 'l1'");
    await emTransacaoDeEscrita(() => desfazerLote(ls.map(l => l.id), { lote: "l2", aprovacaoId: null, mensagemId: null, agora: SEXTA }));
    expect((await q<any>("SELECT notes FROM leads WHERE id = 5"))[0].notes).toBe(longa);
    // texto novo continua com o teto
    await expect(emTransacaoDeEscrita(() => aplicarMudancas([{ entidade: "cliente", registroId: 5, campo: "observacoes", anterior: longa, novo: longa }],
      { lote: "l3", aprovacaoId: null, mensagemId: null, funcao: "editar_cliente", agora: SEXTA }))).rejects.toBeInstanceOf(RecusaAcao);
  });

  it("\"confirmo\" continua obrigatório para o sério (nota fiscal, cobrança); edição é registro (\"pode\")", () => {
    for (const f of ["emitir_nota_fiscal", "cancelar_nota_fiscal", "preparar_cobranca"]) expect(nivelDoItem(f, {}), f).toBe("serio");
    for (const f of ["editar_tarefa", "editar_cliente", "editar_obra", "desfazer_alteracao"]) expect(nivelDoItem(f, {}), f).toBe("registro");
    const p = perguntaDaPendencia(["emitir a nota fiscal de R$ 100,00"], "serio", [{ funcao: "emitir_nota_fiscal", argumentos: {} }]);
    expect(p).toMatch(/responda: confirmo/);
  });
});

describe("E14 — regras puras", () => {
  it("\"segunda-feira\" é a PRÓXIMA segunda em Imperatriz; hoje segunda → a da semana que vem", () => {
    expect(lerDataFalada("segunda-feira", SEXTA)).toBe("2026-12-07");
    expect(lerDataFalada("segunda", SEXTA)).toBe("2026-12-07");
    expect(lerDataFalada("próxima segunda", SEXTA)).toBe("2026-12-07");
    expect(lerDataFalada("amanhã", SEXTA)).toBe("2026-12-05");
    // Codex (PR #372, 4ª rodada): o valor NOVO vai inteiro na pergunta (observação de 275 caracteres); o de hoje pode ir cortado
    const obs = "Cliente ligou ".repeat(20).trim().slice(0, 275);
    expect(valorEmGente("cliente", "observacoes", obs, true)).toBe(`"${obs}"`);
    expect(valorEmGente("cliente", "observacoes", obs).length).toBeLessThan(obs.length);
    // Codex (PR #372, 5ª rodada): data "só dia" antiga (meia-noite UTC) da obra/etapa mostra o dia certo
    expect(valorEmGente("obra", "previsaoTermino", "2026-12-07T00:00:00.000Z")).toBe(dataCurta("2026-12-07"));
    expect(valorEmGente("etapa", "inicio", "2026-12-07T15:00:00.000Z")).toBe(dataCurta("2026-12-07"));
    // Codex (PR #372, 3ª rodada): valor curto que o dono digitou inteiro vale ("Ana", "ART"); o que ele não digitou continua recusado
    expect(textoNovo("Ana", ["muda o nome da cliente para Ana"], 255)).toBe("Ana");
    expect(textoNovo("ART", ["troca o título da tarefa para ART"], 150)).toBe("ART");
    expect(() => textoNovo("Eva", ["muda o nome da cliente para Ana"], 255)).toThrow(RecusaAcao);
    expect(() => textoNovo("An", ["muda o nome da cliente para Ana"], 255)).toThrow(RecusaAcao);
    // Codex (PR #372): "depois de amanhã" não autoriza também "amanhã"
    expect([...datasDitasPeloDono(["adia para depois de amanhã"], SEXTA)]).toEqual(["2026-12-06"]);
    expect(lerDataFalada("sexta", SEXTA)).toBe("2026-12-11");
    expect(lerDataFalada("07/12", SEXTA)).toBe("2026-12-07");
    expect(lerDataFalada("31/02", SEXTA)).toBeNull();
    // 23:30 de domingo em Imperatriz (02:30 UTC de segunda): "segunda" = amanhã
    expect(lerDataFalada("segunda", new Date("2026-12-07T02:30:00Z"))).toBe("2026-12-07");
    expect(dataCurta("2026-12-07")).toBe("segunda (07/12)");
    expect(Array.from(datasDitasPeloDono(["Bota prazo para todos pra segunda-feira"], SEXTA))).toEqual(["2026-12-07"]);
  });

  it("nome nas palavras do dono: \"D anne\" bate com D'Anne; nome que ele não escreveu não bate", () => {
    const textos = ["Preciso criar uma tarefa pra fazer o alvará de construção do cliente Jefferson e da cliente D anne", "Yann, faz um pra cada cliente"];
    expect(nomeNasPalavrasDoDono("D'Anne Lima", textos)).toBe(true);
    expect(nomeNasPalavrasDoDono("Jefferson Alves", textos)).toBe(true);
    expect(nomeNasPalavrasDoDono("Yann Costa", textos)).toBe(true);
    expect(nomeNasPalavrasDoDono("João Atrasado", textos)).toBe(false);
    expect(nomeNasPalavrasDoDono("Ana", ["banana"])).toBe(false); // palavra inteira
  });

  it("intenção: \"faz um pra cada\", \"bota prazo\", \"muda\", \"desfaz\" abrem as ações; \"por favor\" sozinho não é edição", () => {
    for (const t of ["Yann, faz um pra cada cliente", "Bota prazo para todos pra segunda-feira", "muda o responsável", "desfaz", "adia para sexta"]) expect(intencaoDeAcao(t), t).toBe(true);
    for (const t of ["Bota prazo para todos pra segunda-feira", "muda o responsável", "desfaz a última", "conclui a tarefa"]) expect(intencaoDeEdicao(t), t).toBe(true);
    // Codex (PR #372): "cancela" também abre as ações (antes a edição era reconhecida, mas as ferramentas nem eram oferecidas)
    expect(intencaoDeAcao("cancela a tarefa do Jefferson")).toBe(true);
    expect(intencaoDeEdicao("cancela a tarefa do Jefferson")).toBe(true);
    expect(intencaoDeEdicao("por favor, como está a Maria?")).toBe(false);
  });

  it("textos curtos: sem \"leitura de dados\"; a linha agrupada só com tarefas iguais e nomes diferentes", () => {
    expect(AVISO_PEDIDO_CONTAMINADO).not.toMatch(/leitura de dados|aprovar/);
    expect(AVISO_PEDIDO_COLADO).not.toMatch(/aprovar/);
    const item = (nome: string, extra: Record<string, unknown> = {}) => ({ funcao: "criar_tarefa", argumentos: { titulo: "T", responsavel: "Yann Costa", prioridade: "media", vinculoNome: nome, ...extra } });
    expect(linhaDeTarefasIguais([item("A"), item("B")], "pergunta")).toBe('Crio "T" para Yann Costa em 2 clientes (A e B), sem prazo?');
    expect(linhaDeTarefasIguais([item("A"), item("B", { prazo: "2026-12-07" })], "pergunta")).toBeNull();
    expect(linhaDeTarefasIguais([item("A"), item("A")], "pergunta")).toBeNull();
    expect(linhaDeTarefasIguais([item("A")], "pergunta")).toBeNull();
    expect(linhaDeTarefasIguais([item("A"), item("B")], "feito")).toBe('2 tarefas "T" para Yann Costa (A e B), sem prazo');
  });
});
