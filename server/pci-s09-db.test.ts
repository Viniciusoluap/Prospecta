// EPIC-024 S-09 (PGlite): CPF só de quem a lista oferece (e registrado), "Dados automáticos" com fonte e escolha de
// pessoa, modelos de preenchimento versionados, sem dados pessoais e com dono, permissões.
// Migrações 0087/0096/0088/0098/0118 aplicadas duas vezes (idempotentes).
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as banco from "./db.js";

vi.mock("./obra-localizacao.js", () => ({ obterLocalizacaoObra: vi.fn(async (id: number) => (id === 20 ? { coords: { lat: -5.5, lng: -47.5 }, pontoPci: null } : null)) }));

import { pciGeradorRouter } from "./pci-gerador.js";
import { router } from "./_core/trpc.js";
import { aplicarEscolhasPci, compararPreenchimentoPci, confirmarMesmaPessoaPci, definirCampoPci, normalizarFormularioPci, sugestoesDoModeloPci, type FormularioPci } from "../shared/pci-gerador.js";

// Montado com o nome real ("pciGerador.*"): a checagem de módulo do colaborador usa o caminho completo.
const app = router({ pciGerador: pciGeradorRouter });
const chamador = (c: never) => app.createCaller(c).pciGerador;

const pg = new PGlite();
const migracao = (n: string) => readFileSync(new URL(`../drizzle/${n}`, import.meta.url), "utf8");
const CPF_RAFAEL = "529.982.247-25";
const CPF_ANA = "111.444.777-35";
const CPF_INATIVO = "222.333.444-05";
const CPF_CLIENTE_1 = "123.456.789-09";

beforeAll(async () => {
  await pg.exec(`
    CREATE TABLE users (id integer primary key, name text, email varchar, phone varchar, role text, active boolean, permissions text DEFAULT '[]');
    INSERT INTO users VALUES (1, 'Admin', 'admin@x.y', null, 'admin', true, '[]'),
      (7, 'Rafael Claudino', 'rafael@x.y', null, 'colaborador', true, '["projetos"]'),
      (8, 'Eng. Ana', 'ana@x.y', '(86) 3222-1111', 'colaborador', true, '[]'),
      (9, 'Eng. Desativado', 'des@x.y', '(99) 3000-0000', 'colaborador', true, '[]'),
      (20, 'Colab Obras', 'co@x.y', null, 'colaborador', true, '["obras"]'),
      (21, 'Colab Sem Obras', 'cs@x.y', null, 'colaborador', true, '["crm"]'),
      (22, 'Corretor', 'cor@x.y', null, 'corretor', true, '[]'),
      (23, 'Outro Colab Obras', 'oc@x.y', null, 'colaborador', true, '["obras"]'),
      (24, 'Usuário Inativo', 'ui@x.y', null, 'colaborador', false, '[]'),
      (25, 'Cliente Portal', 'cp@x.y', null, 'cliente', true, '[]'),
      (26, 'Bruno Lima', 'bruno@x.y', null, 'colaborador', true, '[]');
    CREATE TABLE leads (id integer primary key, name varchar, cpf varchar, email varchar, phone varchar, address text, neighborhood varchar, simulation_value numeric);
    INSERT INTO leads VALUES (5, 'Cliente Um', '${CPF_CLIENTE_1}', 'um@x.y', '(99) 98888-7777', 'Rua do Lead', 'Bairro Um', 210000),
      (6, 'Cliente Dois', '987.654.321-00', 'dois@x.y', null, null, 'Bairro Dois', null);
    CREATE TABLE construction_projects (id integer primary key, title varchar, address text, city varchar, state varchar, total_area integer, vgv numeric, lead_id integer,
      lot_cost numeric, financed_amount numeric, start_date timestamp, estimated_end_date timestamp, lead_service_id integer);
    INSERT INTO construction_projects VALUES (20, 'Casa Lote 1', 'Rua Lote 1', 'Imperatriz', 'MA', 70, 200000, 5, 50000, 150000, '2026-01-10', '2026-07-05', 300),
      (21, 'Casa Lote 2', 'Rua Lote 2', 'Imperatriz', 'MA', 70, 190000, 6, 40000, null, null, null, null),
      (22, 'Casa Lote 3', 'Rua Lote 3', 'Imperatriz', 'MA', 70, 190000, null, null, null, null, null, 301);
    CREATE TABLE construction_pci (project_id integer primary key, data bytea);
    INSERT INTO construction_pci VALUES (21, '\\x00010203');
    CREATE TABLE operational_projects (id integer primary key, name varchar, engineer_user_id integer, lead_service_id integer, status varchar);
    INSERT INTO operational_projects VALUES (1, 'Projeto Casa Lote 1', 7, 300, 'execucao'), (2, 'Projeto Cancelado', 8, 301, 'cancelado');
  `);
  for (const n of ["0087_pci_gerador.sql", "0096_pci_lote3.sql", "0088_perfil_engenheiro.sql", "0098_engineer_profile_cpf.sql", "0118_pci_modelos_preenchimento.sql", "0174_obra_custo_terreno_pci.sql", "0178_engineer_profile_full_name.sql"]) {
    await pg.exec(migracao(n));
    await pg.exec(migracao(n));
  }
  await pg.exec("UPDATE construction_projects SET pci_lot_cost = 42500.25 WHERE id = 20");
  await pg.exec(`
    INSERT INTO engineer_profiles (user_id, active, cpf, phone, crea_number, crea_state) VALUES
      (7, true, '${CPF_RAFAEL}', '(99) 99111-2222', '1122334455', 'MA'),
      (8, true, '${CPF_ANA}', null, '998877', 'PI'),
      (9, false, '${CPF_INATIVO}', '(99) 98000-0000', '555', 'MA'),
      (24, true, '333.444.555-06', null, '777', 'MA'),
      (25, true, '444.555.666-07', null, '888', 'MA');
    INSERT INTO engineer_profiles (user_id, active, cpf, phone, crea_number, crea_state, full_name) VALUES
      (26, true, '935.411.347-80', '(99) 98111-0000', '4455', 'MA', 'Bruno Lima Carvalho dos Santos');
    UPDATE engineer_profiles SET full_name = 'Nome Completo Inativo' WHERE user_id = 9;
  `);
  vi.spyOn(banco, "getDb").mockReturnValue(drizzle(pg) as never);
});
afterAll(() => pg.close());

const ctx = (id: number, role: string, permissions = "[]") => ({ user: { id, role, active: true, name: `U${id}`, permissions }, req: {}, res: {} }) as never;
const admin = chamador(ctx(1, "admin"));
const colabObras = chamador(ctx(20, "colaborador", '["obras"]'));
const outroColab = chamador(ctx(23, "colaborador", '["obras"]'));

describe("A — CPF do engenheiro", () => {
  it("a lista de engenheiros nunca leva CPF", async () => {
    const d = await admin.obter({ projectId: 21 });
    const json = JSON.stringify(d.engenheiros);
    expect(d.engenheiros.map((e) => e.nome)).toEqual(expect.arrayContaining(["Rafael Claudino", "Eng. Ana"]));
    for (const cpf of [CPF_RAFAEL, CPF_ANA, CPF_INATIVO]) expect(json).not.toContain(cpf);
    expect(json).not.toMatch(/"cpf"/);
  });
  it("o engenheiro escolhido vem com CPF, CREA e telefone do perfil; a leitura é registrada só com ids", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      expect(await admin.engenheiro({ projectId: 20, userId: 7 })).toMatchObject({ id: "7", nome: "Rafael Claudino", cpf: CPF_RAFAEL, crea: "1122334455", creaUf: "MA", telefone: "(99) 99111-2222", perfilAtivo: true, nomeCompletoCadastrado: false });
      expect(await colabObras.engenheiro({ projectId: 20, userId: 8 })).toMatchObject({ cpf: CPF_ANA, telefone: "(86) 3222-1111" });
      const linhas = log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("pci.cpf_engenheiro_lido"));
      expect(linhas).toHaveLength(2);
      expect(JSON.parse(linhas[1])).toMatchObject({ usuarioId: 20, projectId: 20, engenheiroId: 8, origem: "selecao", comCpf: true });
      for (const l of linhas) { expect(l).not.toContain(CPF_ANA); expect(l).not.toContain(CPF_RAFAEL); expect(l).not.toMatch(/Ana|Rafael/); }
    } finally { log.mockRestore(); }
  });
  it("só quem a lista oferece: usuário inativo, cliente ou corretor → FORBIDDEN (mesmo com perfil de Engenheiro)", async () => {
    for (const userId of [24, 25, 22, 999]) await expect(colabObras.engenheiro({ projectId: 20, userId })).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Sugestões com um id arbitrário também não trazem o CPF.
    const s = await colabObras.sugestoesAutomaticas({ projectId: 21, rtpEngenheiroId: "25" });
    expect(JSON.stringify(s)).not.toContain("444.555.666-07");
    expect(s.ausencias.find((a) => a.chave === "rtpCpf")?.motivo).toMatch(/não está na lista de engenheiros/);
  });
  it("S-6: nome completo do perfil vai para RTP/RTE; sem ele, vai o nome de login e o aviso lista \"nome completo\"", async () => {
    const bruno = await admin.engenheiro({ projectId: 20, userId: 26 });
    expect(bruno).toMatchObject({ nome: "Bruno Lima Carvalho dos Santos", nomeCompletoCadastrado: true, avisos: [] });
    const rafael = await admin.engenheiro({ projectId: 20, userId: 7 });
    expect(rafael.nome).toBe("Rafael Claudino");
    expect(rafael.avisos).toEqual(["O perfil de Engenheiro de Rafael Claudino está sem nome completo: no nome do RTP/RTE foi usado o nome de login. Complete em Configurações › Usuários."]);
    // Perfil desativado: o nome completo do perfil também não é usado (mesma regra do CPF/CREA).
    expect((await admin.engenheiro({ projectId: 20, userId: 9 })).nome).toBe("Eng. Desativado");
    // "Dados automáticos": o RTE escolhido leva o nome completo; o RTP sem nome completo diz na fonte.
    const s = await admin.sugestoesAutomaticas({ projectId: 21, rtpEngenheiroId: "7", rteEngenheiroId: "26" });
    expect(s.sugestoes.find((x) => x.chave === "rteNome")?.valor).toBe("Bruno Lima Carvalho dos Santos");
    expect(s.sugestoes.find((x) => x.chave === "rtpNome")?.fonte).toMatch(/perfil sem nome completo: usado o nome de login/);
  });
  it("perfil desativado ou ausente: nada do perfil e aviso claro", async () => {
    const des = await admin.engenheiro({ projectId: 20, userId: 9 });
    expect(des).toMatchObject({ cpf: null, crea: null, perfilAtivo: false });
    expect(des.avisos[0]).toMatch(/está desativado/);
    expect((await admin.engenheiro({ projectId: 20, userId: 1 })).avisos[0]).toMatch(/não tem perfil de Engenheiro/);
    const s = await admin.sugestoesAutomaticas({ projectId: 21, rtpEngenheiroId: "9" });
    expect(s.ausencias.find((a) => a.chave === "rtpCpf")?.motivo).toMatch(/está desativado/);
  });
});

describe("B — Dados automáticos", () => {
  it("lê o custo da PCI e ignora o custo geral do terreno", async () => {
    const comCustoPci = await admin.sugestoesAutomaticas({ projectId: 20 });
    expect(comCustoPci.sugestoes.find(s => s.chave === "valorTerreno")).toMatchObject({ valor: 42500.25 });
    const semCustoPci = await admin.sugestoesAutomaticas({ projectId: 21 });
    expect(semCustoPci.ausencias.some(a => a.chave === "valorTerreno")).toBe(true);
  });
  it("abertura sem rascunho: RTP do projeto do mesmo serviço, com a fonte no relatório (como no botão)", async () => {
    const d = await admin.obter({ projectId: 20 });
    expect(d.origem).toBe("automatico");
    expect(d.formulario.campos).toMatchObject({ rtpNome: "Rafael Claudino", rtpCpf: CPF_RAFAEL, rtpRegistro: "1122334455", proponenteCpf: CPF_CLIENTE_1, latitude: `05° 30' 00" S` });
    expect(d.preenchimento?.preenchidos.find((p) => p.chave === "rtpCpf")?.fonte).toMatch(/Projeto Casa Lote 1.*mesmo serviço do CRM.*perfil de Rafael Claudino/);
    expect(d.preenchimento?.preenchidos.find((p) => p.chave === "proponenteCpf")?.fonte).toBe("Cliente do CRM (lead nº 5)");
    expect(d.preenchimento?.naoEncontrados.find((a) => a.chave === "rteCpf")?.motivo).toMatch(/Nenhum engenheiro de execução/);
  });
  it("projeto cancelado não vale como engenheiro da obra", async () => {
    const s = await admin.sugestoesAutomaticas({ projectId: 22 });
    expect(JSON.stringify(s)).not.toContain(CPF_ANA);
    expect(s.ausencias.find((a) => a.chave === "rtpNome")?.motivo).toMatch(/não tem serviço do CRM ligado a um projeto/);
  });
  it("RTE do rascunho; RTP digitado à mão ≠ engenheiro escolhido → escolha da pessoa inteira, sem mistura", async () => {
    let rascunho = normalizarFormularioPci({ rteEngenheiroId: "8", campos: { proponenteNome: "Cliente Um" } });
    rascunho = definirCampoPci(rascunho, "rtpNome", "Digitado à mão");
    await admin.salvarRascunho({ projectId: 20, formulario: rascunho });
    const s = await admin.sugestoesAutomaticas({ projectId: 20, rtpEngenheiroId: "7" });
    const r = compararPreenchimentoPci(rascunho, s.sugestoes, s.ausencias);
    expect(r.formulario.campos).toMatchObject({ rteNome: "Eng. Ana", rteCpf: CPF_ANA, rtpNome: "Digitado à mão", rtpCpf: null });
    const rtp = r.pessoas.find((p) => p.pessoa === "rtp")!;
    expect(rtp.opcoes[0]).toMatchObject({ valores: expect.objectContaining({ rtpNome: "Rafael Claudino", rtpCpf: CPF_RAFAEL }), fonte: expect.stringMatching(/escolhido nesta obra/) });
    const trocado = aplicarEscolhasPci(r.formulario, { pessoas: { rtp: rtp.opcoes[0] } });
    expect(trocado.campos).toMatchObject({ rtpNome: "Rafael Claudino", rtpCpf: CPF_RAFAEL });
    // Portão 2 (M1): o nome do rascunho igual ao do CRM não traz o CPF do CRM calado — escolha com a junção rotulada.
    expect(r.formulario.campos.proponenteCpf).toBeNull();
    expect(r.pessoas.find((p) => p.pessoa === "proponente")?.opcoes.map((o) => o.fonte)).toEqual(["Cliente do CRM (lead nº 5)", "o que está na tela + Cliente do CRM (lead nº 5) (nome igual nas duas fontes; confira se é a mesma pessoa)"]);
    // Mesmo profissional nos dois papéis.
    const mesmo = compararPreenchimentoPci(normalizarFormularioPci({}), (await admin.sugestoesAutomaticas({ projectId: 20, rtpEngenheiroId: "7", rteEngenheiroId: "7" })).sugestoes);
    expect([mesmo.formulario.campos.rtpCpf, mesmo.formulario.campos.rteCpf]).toEqual([CPF_RAFAEL, CPF_RAFAEL]);
  });
  it("gerar recusa nome e CPF de fontes diferentes (guarda no servidor)", async () => {
    let f = compararPreenchimentoPci(normalizarFormularioPci({}), (await admin.sugestoesAutomaticas({ projectId: 20, rtpEngenheiroId: "7" })).sugestoes).formulario;
    expect(f.campos.rtpCpf).toBe(CPF_RAFAEL);
    f = definirCampoPci(f, "rtpNome", "Outra pessoa");
    await expect(admin.gerar({ projectId: 20, formulario: f })).rejects.toThrow(/nome e o CPF vieram de fontes diferentes/);
  });
  it("portão 2, L3 — procedência forjada no navegador: o servidor confere com a fonte e recusa a mistura", async () => {
    // Nome digitado e CPF do Rafael, os dois marcados pelo navegador como "engenheiro:7".
    const forjado = normalizarFormularioPci({ rtpEngenheiroId: "7", campos: { rtpNome: "Outra pessoa", rtpCpf: CPF_RAFAEL }, procedencia: { rtpEngenheiroId: "engenheiro:7", rtpNome: "engenheiro:7", rtpCpf: "engenheiro:7" } });
    const log = vi.spyOn(console, "info");
    await expect(admin.gerar({ projectId: 20, formulario: forjado })).rejects.toThrow(/RT pelo projeto \(RTP\): o nome e o CPF vieram de fontes diferentes/);
    const linha = log.mock.calls.map((c) => String(c[0])).find((l) => l.includes("pci.procedencia_rebaixada"))!;
    expect(JSON.parse(linha)).toMatchObject({ usuarioId: 1, projectId: 20, campos: ["rtpNome"] });
    expect(linha).not.toContain(CPF_RAFAEL);
    log.mockRestore();
  });
  it("portão 2, L4 — confirmação gravada com quem e quando no rascunho, log só com ids, sem registrar de novo", async () => {
    const f = confirmarMesmaPessoaPci(normalizarFormularioPci({ campos: { proponenteNome: "Pessoa Antiga", proponenteCpf: CPF_CLIENTE_1 } }), "proponente");
    const log = vi.spyOn(console, "info");
    await colabObras.salvarRascunho({ projectId: 22, formulario: f });
    const gravado = (await pg.query<{ form_data: FormularioPci }>("SELECT form_data FROM pci_generator_drafts WHERE project_id = 22")).rows[0].form_data;
    expect(gravado.confirmacoes?.proponente).toMatchObject({ por: 20, marca: expect.stringMatching(/^[0-9a-f]{8}$/) });
    const linhas = log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("pci.pessoa_confirmada"));
    expect(linhas).toHaveLength(1);
    expect(JSON.parse(linhas[0])).toMatchObject({ evento: "pci.pessoa_confirmada", usuarioId: 20, projectId: 22, pessoa: "proponente" });
    expect(linhas[0]).not.toMatch(/Pessoa Antiga|123\.456/);
    // Outro usuário salva o mesmo nome/CPF já confirmado: o registro original fica.
    await outroColab.salvarRascunho({ projectId: 22, formulario: normalizarFormularioPci(gravado) });
    expect(log.mock.calls.filter((c) => String(c[0]).includes("pci.pessoa_confirmada"))).toHaveLength(1);
    const depois = (await pg.query<{ form_data: FormularioPci }>("SELECT form_data FROM pci_generator_drafts WHERE project_id = 22")).rows[0].form_data;
    expect(depois.confirmacoes?.proponente?.por).toBe(20);
    log.mockRestore();
    await pg.query("DELETE FROM pci_generator_drafts WHERE project_id = 22");
  });
  it("PCI vinculada ilegível deixa de ser engolida: vira motivo", async () => {
    const s = await admin.sugestoesAutomaticas({ projectId: 21 });
    expect(s.ausencias.find((a) => a.chave === "custos")?.motivo).toMatch(/PCI vinculada não pôde ser lida/);
    expect(s.ausencias.find((a) => a.chave === "latitude")?.motivo).toMatch(/localização exata/);
  });
});

describe("C — modelos de preenchimento", () => {
  const formObra20 = () => normalizarFormularioPci({
    campos: { proponenteNome: "Cliente Um", proponenteCpf: CPF_CLIENTE_1, rtpNome: "Rafael Claudino", rtpCpf: CPF_RAFAEL, endereco: "Rua Lote 1", bairro: "Bairro Um",
      matricula: "4321", latitude: `05° 30' 00" S`, valorTerreno: 50000, valorImovel: 200000, areaCoberta: 70, divisaoInterna: "2 quartos, sala, cozinha", bdi: 18, prazoMeses: 6 },
    custos: [3000, 4000], cronograma: [10, 30, 50, 70, 90, 100], rtpEngenheiroId: "7", imagem: { tipo: "png", base64: "QUJD" },
  });

  it("salva só o técnico (o JSON gravado não tem CPF, nome nem endereço da obra de origem); a obra de origem só o admin vê", async () => {
    const r = await colabObras.salvarModeloPreenchimento({ projectId: 20, nome: "Casa padrão 70 m²", formulario: formObra20() });
    expect(r).toMatchObject({ nome: "Casa padrão 70 m²", versao: 1 });
    const gravado = JSON.stringify((await pg.query<{ form_data: unknown }>("SELECT form_data FROM pci_modelos_preenchimento WHERE id = $1", [r.id])).rows[0].form_data);
    for (const proibido of [CPF_CLIENTE_1, CPF_RAFAEL, "Cliente Um", "Rafael", "Rua Lote 1", "Bairro Um", "4321", "05°", "50000", "200000", "QUJD", "EngenheiroId"]) expect(gravado).not.toContain(proibido);
    expect(gravado).toContain("2 quartos, sala, cozinha");
    const lista = await colabObras.modelosPreenchimento();
    expect(lista).toEqual([expect.objectContaining({ nome: "Casa padrão 70 m²", versao: 1, obraOrigem: null, obraOrigemId: null, autor: "Colab Obras", resumo: expect.stringMatching(/campo\(s\) técnico\(s\), custos, cronograma/) })]);
    expect(JSON.stringify(await colabObras.modeloPreenchimento({ id: r.id }))).not.toContain("Casa Lote 1");
    expect((await admin.modelosPreenchimento())[0]).toMatchObject({ obraOrigem: "Casa Lote 1" });
    await expect(admin.salvarModeloPreenchimento({ projectId: 20, nome: "casa PADRÃO 70 m²", formulario: formObra20() })).rejects.toThrow(/Já existe o modelo/);
    await expect(admin.salvarModeloPreenchimento({ projectId: 20, nome: "Vazio", formulario: normalizarFormularioPci({ campos: { proponenteCpf: CPF_CLIENTE_1 } }) })).rejects.toThrow(/Não há dados técnicos/);
  });

  it("texto livre com CPF, e-mail ou telefone: recusa e diz o campo (nada é apagado em silêncio)", async () => {
    const f = formObra20();
    f.campos.justificativaPrazoTexto = "Cliente José da Silva CPF 529.982.247-25 mora na Rua X 10";
    f.adicionais[0] = { descricao: "Muro — falar com jose@x.com", valor: 10 };
    await expect(admin.salvarModeloPreenchimento({ projectId: 20, nome: "Com dado pessoal", formulario: f, observacao: "tel (99) 98888-7777" }))
      .rejects.toThrow(/Observação do modelo \(telefone: "tel \(99\) 9••••-••77"\); Justificativa técnica do prazo \(CPF: "…da Silva CPF 529\.•••\.•••-25"\); Serviço adicional 1 \(e-mail: "…— falar com jos•@•\.•om"\)/);
    await expect(admin.salvarModeloPreenchimento({ projectId: 20, nome: "Casa 52998224725", formulario: formObra20() })).rejects.toThrow(/Nome do modelo \(CPF: "Casa 529••••••25"\)/);
    // Portão 2 (L5): CNPJ de fornecedor não bloqueia — salva com aviso.
    const comCnpj = formObra20();
    comCnpj.campos.justificativaPrazoTexto = "Esquadrias do fornecedor ACME, CNPJ 11.222.333/0001-81, conforme orçamento";
    const salvo = await admin.salvarModeloPreenchimento({ projectId: 20, nome: "Com CNPJ de fornecedor", formulario: comCnpj });
    expect(salvo.avisos.join(" ")).toMatch(/Justificativa técnica do prazo: CNPJ "…ACME, CNPJ 11\.2••\.•••\/••••-81" ficou no modelo \(dado de empresa/);
    await admin.excluirModeloPreenchimento({ id: salvo.id, confirmar: true });
    expect((await pg.query("SELECT id FROM pci_modelos_preenchimento WHERE nome ILIKE '%dado pessoal%' OR nome LIKE 'Casa 5%'")).rows).toHaveLength(0);
  });

  it("aplicar em outra obra: técnico entra, dados pessoais da obra 21 ficam", async () => {
    const [m] = await admin.modelosPreenchimento();
    const modelo = await colabObras.modeloPreenchimento({ id: m.id });
    expect(JSON.stringify(modelo)).not.toContain(CPF_CLIENTE_1);
    const obra21 = normalizarFormularioPci({ campos: { proponenteNome: "Cliente Dois", proponenteCpf: "987.654.321-00", endereco: "Rua Lote 2", valorTerreno: 40000 } });
    const r = compararPreenchimentoPci(obra21, sugestoesDoModeloPci(modelo.dados, `Modelo "${modelo.nome}" v${modelo.versao}`));
    expect(r.formulario.campos).toMatchObject({ proponenteNome: "Cliente Dois", proponenteCpf: "987.654.321-00", endereco: "Rua Lote 2", valorTerreno: 40000, areaCoberta: 70, bdi: 18, prazoMeses: 6, rtpCpf: null });
    expect(r.formulario.custos.slice(0, 2)).toEqual([3000, 4000]);
    expect(r.formulario.cronograma).toEqual([10, 30, 50, 70, 90, 100]);
    expect([r.conflitos, r.pessoas]).toEqual([[], []]);
  });

  it("nova versão guarda a anterior; histórico; não salva sobre versão antiga; não toma o nome de outro modelo", async () => {
    const [v1] = await admin.modelosPreenchimento();
    const f = formObra20();
    f.campos.bdi = 15;
    const v2 = await outroColab.salvarModeloPreenchimento({ projectId: 20, nome: v1.nome, formulario: f, novaVersaoDe: v1.id });
    expect(v2).toMatchObject({ versao: 2, nome: "Casa padrão 70 m²" });
    expect((await admin.modelosPreenchimento()).map((m) => [m.id, m.versao])).toEqual([[v2.id, 2]]);
    expect((await admin.historicoModeloPreenchimento({ id: v2.id })).map((h) => h.versao)).toEqual([2, 1]);
    expect((await admin.modeloPreenchimento({ id: v1.id })).dados.campos.bdi).toBe(18);
    expect((await admin.modeloPreenchimento({ id: v2.id })).dados.campos.bdi).toBe(15);
    await expect(admin.salvarModeloPreenchimento({ projectId: 20, nome: "x", formulario: f, novaVersaoDe: v1.id })).rejects.toThrow(/versão mais nova/);
    const outro = await admin.salvarModeloPreenchimento({ projectId: 20, nome: "Sobrado 120 m²", formulario: f });
    await expect(admin.salvarModeloPreenchimento({ projectId: 20, nome: "CASA PADRÃO 70 m²", formulario: f, novaVersaoDe: outro.id })).rejects.toThrow(/Já existe o modelo/);
    await admin.excluirModeloPreenchimento({ id: outro.id, confirmar: true });
  });

  it("portão 2, L6 — nome único no banco (índice parcial da versão atual): corrida de dois salvamentos dá a mensagem amigável", async () => {
    const f = formObra20();
    const [a, b] = await Promise.allSettled([
      admin.salvarModeloPreenchimento({ projectId: 20, nome: "Corrida 90 m²", formulario: f }),
      colabObras.salvarModeloPreenchimento({ projectId: 20, nome: "CORRIDA 90 m²", formulario: f }),
    ]);
    const status = [a.status, b.status].sort();
    expect(status).toEqual(["fulfilled", "rejected"]);
    const erro = (a.status === "rejected" ? a : b) as PromiseRejectedResult;
    expect(String(erro.reason?.message)).toMatch(/Já existe o modelo/);
    expect((await pg.query("SELECT id FROM pci_modelos_preenchimento WHERE lower(nome) = lower('Corrida 90 m²') AND deleted_at IS NULL")).rows).toHaveLength(1);
    // O índice em si: gravação direta com o mesmo nome é recusada; nova versão (mesmo nome) passa; excluído libera o nome.
    await expect(pg.query("INSERT INTO pci_modelos_preenchimento (nome, form_data) VALUES ('corrida 90 M²', '{}'::jsonb)")).rejects.toThrow(/pci_modelos_preenchimento_nome_atual_uidx/);
    const ok = (a.status === "fulfilled" ? a : b) as PromiseFulfilledResult<{ id: number }>;
    const v2 = await admin.salvarModeloPreenchimento({ projectId: 20, nome: "Corrida 90 m²", formulario: f, novaVersaoDe: ok.value.id });
    expect(v2.versao).toBe(2);
    expect((await pg.query<{ substituido: boolean }>("SELECT substituido FROM pci_modelos_preenchimento WHERE id = $1", [ok.value.id])).rows[0].substituido).toBe(true);
    // Salvar de novo sobre a v1 (já substituída) não grava nada.
    await expect(admin.salvarModeloPreenchimento({ projectId: 20, nome: "Corrida 90 m²", formulario: f, novaVersaoDe: ok.value.id })).rejects.toThrow(/versão mais nova/);
    await admin.excluirModeloPreenchimento({ id: v2.id, confirmar: true });
    const de_novo = await admin.salvarModeloPreenchimento({ projectId: 20, nome: "Corrida 90 m²", formulario: f });
    expect(de_novo.versao).toBe(1);
    await admin.excluirModeloPreenchimento({ id: de_novo.id, confirmar: true });
  });
  it("exclusão lógica: só o admin ou o AUTOR ORIGINAL — quem só acrescentou versão não apaga", async () => {
    const [m] = await admin.modelosPreenchimento(); // v2 foi salva pelo "outroColab" (23); a v1 pelo "colabObras" (20)
    await expect(outroColab.excluirModeloPreenchimento({ id: m.id, confirmar: true })).rejects.toThrow(/Só o administrador ou quem criou o modelo/);
    expect(await colabObras.excluirModeloPreenchimento({ id: m.id, confirmar: true })).toMatchObject({ versoes: 2 });
    expect(await admin.modelosPreenchimento()).toEqual([]);
    expect((await pg.query("SELECT id FROM pci_modelos_preenchimento WHERE deleted_at IS NOT NULL")).rows).toHaveLength(7); // + o modelo com CNPJ (L5) e os 3 da corrida (L6)
  });
});

describe("permissões", () => {
  const procedimentos = (c: ReturnType<typeof chamador>) => [
    c.engenheiro({ projectId: 20, userId: 7 }),
    c.sugestoesAutomaticas({ projectId: 20 }),
    c.modelosPreenchimento(),
    c.salvarModeloPreenchimento({ projectId: 20, nome: "X", formulario: {} }),
  ];
  it("corretor, cliente e colaborador sem Obras não usam; colaborador com Obras usa", async () => {
    for (const c of [ctx(21, "colaborador", '["crm"]'), ctx(22, "corretor"), ctx(30, "cliente"), ctx(31, "empreiteiro")]) {
      for (const p of procedimentos(chamador(c))) await expect(p).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expect(colabObras.modelosPreenchimento()).resolves.toBeDefined();
  });
});
