// EPIC-031 S-2 — renomear no Drive os arquivos antigos de Projetos para o nome padrão (o mesmo da tela).
// Banco real em memória (PGlite) com a migração 0175; o Google Drive é simulado (nada externo é chamado).
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { getTableColumns, type Table } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as db from "./db.js";
import { operationalProjects, projectDocuments, projectRevisionRequests } from "../drizzle/schema";
import { ErroDrive } from "../shared/drive-erro";
import { PROJECT_TYPE_LABELS } from "../shared/operacional";
import { clienteCurtoArquivoProjeto, ehNomePadraoArquivoProjeto, nomePadraoArquivoProjeto, nomesPadraoArquivosProjeto, projectChecklist, type ProjectCheck } from "../shared/projeto-documentos";
import { MAX_TEMPORARIAS_ADOCAO, ORCAMENTO_ADOCAO_MS, ORCAMENTO_ARQUIVO_MS, renomearDocumentosProjetoNoDrive, renomearNomesDriveNoCron, type DependenciasNomesDrive } from "./projetos-nome-drive";

let pg: PGlite;
const ddl = (nome: string, tabela: Table) => `CREATE TABLE ${nome} (${Object.values(getTableColumns(tabela))
  .map(c => `"${c.name}" ${c.name === "id" ? "serial PRIMARY KEY" : c.getSQLType()}${c.hasDefault && c.name.endsWith("_at") ? " DEFAULT now()" : ""}`).join(", ")});`;
const url = (id: string) => `https://drive.google.com/file/d/${id}/view`;
const INS_DOC = `INSERT INTO project_documents (id, project_id, item_id, kind, original_name, canonical_name, mime, size, version, drive_file_id, status, created_at, updated_at) VALUES `;
const INS_PROJ = `INSERT INTO operational_projects (id, name, types, status, client_name, client_phone, engineer, value, paid_value, description, checklist, files, updated_at, created_at)
  VALUES ($1, 'Residência', $2, 'em_elaboracao', $3, '', 'Eng', 0, 0, '', $4, $5, now(), now())`;

async function montar(arquivosExtras = 0) {
  pg = new PGlite();
  await pg.exec(ddl("operational_projects", operationalProjects));
  await pg.exec(ddl("project_documents", projectDocuments));
  await pg.exec(ddl("project_revision_requests", projectRevisionRequests));
  await pg.exec(readFileSync(new URL("../drizzle/0175_projeto_documentos_nome_drive.sql", import.meta.url), "utf8"));
  await pg.exec(readFileSync(new URL("../drizzle/0176_projeto_documentos_adotados_da_lista.sql", import.meta.url), "utf8"));
  const checklist = JSON.stringify([{ id: "projeto_eletrico", type: "projeto_eletrico", text: "Projeto Elétrico", done: false }]);
  const files = [
    { name: "PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf", originalName: "PRANCHA FINAL (1) cópia.pdf", version: 2, documentId: 11, itemId: "projeto_eletrico", kind: "pdf", url: url("d11"), driveFileId: "d11" },
    // enviado pelo sistema, já gravado no padrão: nunca tocado
    { name: "Eletrico-Maylanne-Araujo-1.dwg", originalName: "planta.DWG", version: 1, documentId: 12, itemId: "projeto_eletrico", kind: "editable", url: url("d12"), driveFileId: "d12" },
    { name: "Documento antigo muito longo.PDF", url: url("d14") }, // antigo, sem documentId: vínculo pelo arquivo do Drive
    { name: "fora do registro.pdf", url: url("d99") }, // a tela mostra, mas o registro não reconhece
    ...Array.from({ length: arquivosExtras }, (_, i) => ({ name: `extra ${i}.pdf`, documentId: 100 + i, itemId: "x", kind: "pdf", version: i + 1, url: url(`e${i}`), driveFileId: `e${i}` })),
  ];
  await pg.query(INS_PROJ, [7, '["projeto_eletrico"]', "Maylanne 🌻 de Sousa Araújo", checklist, JSON.stringify(files)]);
  await pg.query(`${INS_DOC}
    (11, 7, 'projeto_eletrico', 'pdf', 'PRANCHA FINAL (1) cópia.pdf', 'PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf', 'application/pdf', 1, 2, 'd11', 'active', now(), now()),
    (12, 7, 'projeto_eletrico', 'editable', 'planta.DWG', 'Eletrico-Maylanne-Araujo-1.dwg', 'application/octet-stream', 1, 1, 'd12', 'active', now(), now()),
    (13, 7, 'projeto_eletrico', 'editable', 'apagado.dwg', 'apagado.dwg', 'application/octet-stream', 1, 9, 'd13', 'deleted', now(), now()),
    (14, 7, 'legado', 'pdf', 'Documento antigo muito longo.PDF', 'Documento antigo muito longo.PDF', 'application/pdf', 1, 1, 'd14', 'active', now(), now()),
    (15, 7, 'revisao-4', 'pdf', 'revisão nova.pdf', 'Revisao 4 longa.pdf', 'application/pdf', 1, 3, 'd15', 'active', now(), now()),
    (16, 7, 'projeto_eletrico', 'pdf', 'sumiu da tela.pdf', 'sumiu da tela.pdf', 'application/pdf', 1, 1, 'd16', 'substituted', now(), now())`);
  for (let i = 0; i < arquivosExtras; i++) {
    await pg.query(`${INS_DOC} (${100 + i}, 7, 'x', 'pdf', 'extra ${i}.pdf', 'extra ${i}.pdf', 'application/pdf', 1, ${i + 1}, 'e${i}', 'active', now(), now())`);
  }
  await pg.query(`INSERT INTO project_revision_requests (id, project_id, request_text, status, deliveries, created_at, updated_at)
    VALUES (4, 7, 'Ajustar', 'entregue', $1, now(), now())`, [JSON.stringify([{ nome: "Revisao 4 longa.pdf", nomeOriginal: "revisão nova.pdf", versao: 3, documentId: 15, driveFileId: "d15", tipo: "pdf", url: url("d15") }])]);
  vi.spyOn(db, "getDb").mockReturnValue(drizzle(pg) as never);
}
const linha = async (id: number) => (await pg.query<{ canonical_name: string; original_name: string; drive_renamed_at: Date | null; drive_rename_failures: number; drive_rename_error: string | null }>(
  "SELECT canonical_name, original_name, drive_renamed_at, drive_rename_failures, drive_rename_error FROM project_documents WHERE id = $1", [id])).rows[0];

/** O que a TELA mostra hoje para um projeto (mesmas chamadas de AdminProjetos.tsx e ProjetoRevisoes.tsx). */
async function nomesDaTela(projetoId: number): Promise<string[]> {
  const [p] = (await pg.query<{ client_name: string; types: string; checklist: string; files: string }>("SELECT client_name, types, checklist, files FROM operational_projects WHERE id = $1", [projetoId])).rows;
  const checklist = projectChecklist(JSON.parse(p.types), JSON.parse(p.checklist) as ProjectCheck[], PROJECT_TYPE_LABELS);
  const lista = nomesPadraoArquivosProjeto(JSON.parse(p.files), { clientName: p.client_name, checklist });
  const revs = (await pg.query<{ id: number; deliveries: string }>("SELECT id, deliveries FROM project_revision_requests WHERE project_id = $1", [projetoId])).rows;
  const ordem = new Map(revs.map(r => r.id).sort((a, b) => a - b).map((id, i) => [id, i + 1]));
  const entregas = revs.flatMap(r => (JSON.parse(r.deliveries) as { nome: string; nomeOriginal?: string; versao?: number; tipo?: string }[]).map(d =>
    d.nomeOriginal && ehNomePadraoArquivoProjeto(d.nome) ? d.nome : nomePadraoArquivoProjeto({ item: `Rev${ordem.get(r.id) ?? r.id}`, cliente: clienteCurtoArquivoProjeto(p.client_name), n: d.versao || 1, originalName: d.nomeOriginal || d.nome, mime: d.tipo === "pdf" ? "application/pdf" : "" })));
  return [...lista, ...entregas];
}

/**
 * Drive simulado: `nomes` = nome atual de cada arquivo no Drive (sem entrada: "antigo-<id>"). `leituras` = GETs;
 * `chamadas` = trocas de nome (PATCH) feitas; `prazos` = prazo recebido em cada chamada.
 */
type DriveSimulado = DependenciasNomesDrive & { leituras: string[]; chamadas: [string, string][]; prazos: number[]; nomes: Record<string, string> };
function driveSimulado(nomes: Record<string, string>, extra: Partial<DependenciasNomesDrive> = {}): DriveSimulado {
  const leituras: string[] = [];
  const chamadas: [string, string][] = [];
  const prazos: number[] = [];
  return {
    leituras, chamadas, prazos, nomes,
    configurado: async () => true,
    agora: () => 0,
    ler: vi.fn(async (fileId: string, prazoMs: number) => {
      leituras.push(fileId);
      prazos.push(prazoMs);
      return { nome: nomes[fileId] ?? `antigo-${fileId}`, lixeira: false, podeRenomear: true, tamanho: 1234, mime: "application/pdf" };
    }),
    trocar: vi.fn(async (fileId: string, nome: string, prazoMs: number) => {
      chamadas.push([fileId, nome]);
      prazos.push(prazoMs);
      nomes[fileId] = nome;
    }),
    ...extra,
  };
}
/** Troca do nome que falha (para um arquivo) e, nos outros, renomeia como o simulado. */
function trocaQueFalha(drive: DriveSimulado, falha: (id: string) => Error | undefined) {
  const original = drive.trocar;
  drive.trocar = vi.fn(async (id: string, nome: string, prazo: number) => {
    const e = falha(id);
    if (e) throw e;
    return original(id, nome, prazo);
  });
}
type Antes = { drive_file_id: string; drive_renamed_at: Date | null; drive_name_before: string | null; drive_name_before_origem: string | null; canonical_name_before: string | null; list_name_before: string | null; list_original_added: boolean | null; drive_name_target: string | null; drive_patch_attempted: boolean | null; list_name_target: string | null; drive_name_applied: string | null };
const COLUNAS_ANTES = `drive_file_id, drive_renamed_at, drive_name_before, drive_name_before_origem, canonical_name_before, list_name_before,
  list_original_added, drive_name_target, drive_patch_attempted, list_name_target, drive_name_applied`;
const antesDe = async (id: number) => (await pg.query<Antes>(`SELECT ${COLUNAS_ANTES} FROM project_documents WHERE id = $1`, [id])).rows[0];
const filesDo = async (projetoId: number) => JSON.parse((await pg.query<{ files: string }>("SELECT files FROM operational_projects WHERE id = $1", [projetoId])).rows[0].files);

/** Os passos do "Como desfazer" da story, para UM registro, seguidos à risca. */
async function desfazer(id: number, drive: DriveSimulado) {
  const [r] = (await pg.query<Antes & { project_id: number }>(`SELECT project_id, ${COLUNAS_ANTES} FROM project_documents WHERE id = $1`, [id])).rows;
  // 2. Drive: só com a marca de PATCH tentado e o "antes" lido no Drive; volta só se o nome atual é o alvo da rotina
  const noDrive = drive.nomes[r.drive_file_id];
  if (r.drive_patch_attempted && r.drive_name_before_origem === "drive" && (noDrive === r.drive_name_target || (r.drive_name_applied != null && noDrive === r.drive_name_applied))) {
    drive.nomes[r.drive_file_id] = r.drive_name_before!;
  }
  // 3. lista (ou entrega): só se o nome que está nela hoje é o que a rotina gravou nela (list_name_target)
  const volta = (el: Record<string, unknown>, nome: string, original: string) => {
    if (r.list_name_before == null || r.list_name_target == null || el[nome] !== r.list_name_target) return false;
    el[nome] = r.list_name_before;
    if (r.list_original_added) delete el[original];
    return true;
  };
  const files = await filesDo(r.project_id);
  const i = files.findIndex((f: { documentId?: number; driveFileId?: string; url?: string }) => f.documentId === id || f.driveFileId === r.drive_file_id || f.url === url(r.drive_file_id));
  if (i >= 0) {
    if (volta(files[i], "name", "originalName")) await pg.query("UPDATE operational_projects SET files = $1 WHERE id = $2", [JSON.stringify(files), r.project_id]);
  } else {
    for (const rev of (await pg.query<{ id: number; deliveries: string }>("SELECT id, deliveries FROM project_revision_requests WHERE project_id = $1", [r.project_id])).rows) {
      const entregas = JSON.parse(rev.deliveries);
      const j = entregas.findIndex((d: { documentId?: number; driveFileId?: string }) => d.documentId === id || d.driveFileId === r.drive_file_id);
      if (j >= 0 && volta(entregas[j], "nome", "nomeOriginal")) await pg.query("UPDATE project_revision_requests SET deliveries = $1 WHERE id = $2", [JSON.stringify(entregas), rev.id]);
    }
  }
  // 4. registro
  await pg.query(`UPDATE project_documents SET canonical_name = COALESCE(canonical_name_before, canonical_name), drive_renamed_at = NULL,
    drive_name_before = NULL, drive_name_before_origem = NULL, canonical_name_before = NULL, list_name_before = NULL,
    list_original_added = NULL, drive_name_target = NULL, drive_patch_attempted = NULL, list_name_target = NULL, drive_name_applied = NULL WHERE id = $1`, [id]);
}

describe("conferir (dry-run)", () => {
  beforeEach(() => montar());
  it("conta e mostra exemplos sem tocar no Drive nem no banco", async () => {
    const drive = driveSimulado({});
    const r = await renomearDocumentosProjetoNoDrive({ conferir: true }, drive);
    expect(r.pendentes).toBe(3);
    expect(r.exemplos).toEqual([
      { id: 11, antes: "PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf", depois: "Eletrico-Maylanne-Araujo-2.pdf" },
      { id: 14, antes: "Documento antigo muito longo.PDF", depois: "Doc-Maylanne-Araujo-1.pdf" },
      { id: 15, antes: "Revisao 4 longa.pdf", depois: "Rev1-Maylanne-Araujo-3.pdf" },
    ]);
    expect(r.semVinculoNaTela).toBe(1); // id 16: substituído que a tela não mostra
    expect(r.colisoes).toBe(0);
    expect(drive.chamadas).toEqual([]);
    expect((await linha(11)).canonical_name).toBe("PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf");
  });
});

describe("renomear", () => {
  beforeEach(() => montar());
  it("renomeia só os antigos, com o nome da tela; já gravado no padrão, apagado e sem registro nunca; original_name intacto", async () => {
    const tela = await nomesDaTela(7);
    const drive = driveSimulado({ d14: "Doc-Maylanne-Araujo-1.pdf" });
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(drive.leituras).toEqual(["d11", "d14", "d15"]);
    expect(drive.chamadas).toEqual([["d11", "Eletrico-Maylanne-Araujo-2.pdf"], ["d15", "Rev1-Maylanne-Araujo-3.pdf"]]); // d14 já estava
    expect(r).toMatchObject({ pendentes: 3, renomeados: 2, jaEstavam: 1, falhas: 0, colisoes: 0, restante: false });
    const a = await linha(11);
    expect(a.canonical_name).toBe("Eletrico-Maylanne-Araujo-2.pdf");
    expect(a.original_name).toBe("PRANCHA FINAL (1) cópia.pdf");
    expect(a.drive_renamed_at).not.toBeNull();
    expect((await linha(14)).drive_renamed_at).toBeNull(); // já estava certo no Drive: só gravado
    expect((await linha(13)).canonical_name).toBe("apagado.dwg");
    expect((await linha(16)).canonical_name).toBe("sumiu da tela.pdf");
    expect([...drive.leituras, ...drive.chamadas.map(([id]) => id)].some(id => ["d12", "d13", "d16", "d99"].includes(id))).toBe(false);
    expect(drive.prazos.every(p => p > 0 && p <= 8_000)).toBe(true);
    // (d) a tela mostra EXATAMENTE os mesmos nomes depois, e o Drive tem esses nomes
    expect(await nomesDaTela(7)).toEqual(tela);
    expect([drive.nomes.d11, drive.nomes.d14, drive.nomes.d15]).toEqual([tela[0], tela[2], tela[4]]);
  });
  it("grava o nome na lista do projeto e na entrega (com o original), para a tela não recalcular", async () => {
    await renomearDocumentosProjetoNoDrive({ conferir: false }, driveSimulado({}));
    const files = JSON.parse((await pg.query<{ files: string }>("SELECT files FROM operational_projects WHERE id = 7")).rows[0].files);
    expect(files[0]).toMatchObject({ name: "Eletrico-Maylanne-Araujo-2.pdf", originalName: "PRANCHA FINAL (1) cópia.pdf", documentId: 11, url: url("d11") });
    expect(files[2]).toMatchObject({ name: "Doc-Maylanne-Araujo-1.pdf", originalName: "Documento antigo muito longo.PDF", url: url("d14") });
    expect(files[3]).toEqual({ name: "fora do registro.pdf", url: url("d99") });
    const [entrega] = JSON.parse((await pg.query<{ deliveries: string }>("SELECT deliveries FROM project_revision_requests WHERE id = 4")).rows[0].deliveries);
    expect(entrega).toMatchObject({ nome: "Rev1-Maylanne-Araujo-3.pdf", nomeOriginal: "revisão nova.pdf", documentId: 15 });
  });
  it("estável: depois de renomeado, apagar outro arquivo do projeto não muda o nome", async () => {
    await renomearDocumentosProjetoNoDrive({ conferir: false }, driveSimulado({}));
    const p = (await pg.query<{ files: string }>("SELECT files FROM operational_projects WHERE id = 7")).rows[0];
    const semPrimeiro = JSON.parse(p.files).slice(1);
    await pg.query("UPDATE operational_projects SET files = $1 WHERE id = 7", [JSON.stringify(semPrimeiro)]);
    expect((await nomesDaTela(7)).slice(0, 2)).toEqual(["Eletrico-Maylanne-Araujo-1.dwg", "Doc-Maylanne-Araujo-1.pdf"]);
  });
  it("(e) idempotente: rodar de novo não chama o Drive nem muda nada", async () => {
    const drive = driveSimulado({});
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    const tela = await nomesDaTela(7);
    const antes = drive.chamadas.length + drive.leituras.length;
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(drive.chamadas.length + drive.leituras.length).toBe(antes);
    expect(r).toMatchObject({ pendentes: 0, renomeados: 0, restante: false });
    expect(await nomesDaTela(7)).toEqual(tela);
  });
  it("falha num arquivo não interrompe os outros e fica registrada (só o código); nada é gravado dele", async () => {
    const drive = driveSimulado({});
    trocaQueFalha(drive, id => (id === "d11" ? new ErroDrive("upload", 404, "notFound", "detalhe") : undefined));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r).toMatchObject({ renomeados: 2, falhas: 1, restante: true });
    expect(await linha(11)).toMatchObject({ canonical_name: "PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf", drive_rename_failures: 1, drive_rename_error: "upload:404:notFound" });
    const files = JSON.parse((await pg.query<{ files: string }>("SELECT files FROM operational_projects WHERE id = 7")).rows[0].files);
    expect(files[0].name).toBe("PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf");
    // depois do limite de falhas, a rotina desiste dele
    await pg.query("UPDATE project_documents SET drive_rename_failures = 5 WHERE id = 11");
    const depois = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(depois).toMatchObject({ pendentes: 0, desistidos: 1 });
  });
  it("lixeira e sem permissão: não toca e registra", async () => {
    const drive = driveSimulado({});
    drive.ler = vi.fn(async (id: string) => ({ nome: `antigo-${id}`, lixeira: id === "d11", podeRenomear: id !== "d14" }));
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(drive.chamadas.map(([id]) => id)).toEqual(["d15"]);
    expect(r).toMatchObject({ renomeados: 1, naoTocados: 2 });
    expect((await linha(11)).drive_rename_error).toBe("lixeira");
    expect((await linha(14)).drive_rename_error).toBe("sem_permissao");
  });
  it("limite de taxa do Google para o lote sem contar como falha do arquivo", async () => {
    const drive = driveSimulado({}, { trocar: vi.fn(async () => { throw new ErroDrive("upload", 403, "userRateLimitExceeded", undefined); }) });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(drive.trocar).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ falhas: 0, restante: true });
    expect((await linha(11)).drive_rename_failures).toBe(0);
  });
  it("5xx e tempo esgotado: registram o código, mas não contam para as 5 falhas", async () => {
    const tempo = Object.assign(new Error("tempo"), { name: "TimeoutError" });
    const drive = driveSimulado({});
    trocaQueFalha(drive, id => (id === "d11" ? new ErroDrive("upload", 503, "backendError", undefined) : id === "d14" ? tempo : undefined));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r).toMatchObject({ renomeados: 1, falhas: 0, falhasTemporarias: 2, restante: true });
    expect(await linha(11)).toMatchObject({ drive_rename_failures: 0, drive_rename_error: "upload:503:backendError" });
    expect(await linha(14)).toMatchObject({ drive_rename_failures: 0, drive_rename_error: "tempo_esgotado" });
    // 4xx de verdade (fora limite de taxa) conta
    const drive2 = driveSimulado({}, { trocar: vi.fn(async () => { throw new ErroDrive("upload", 403, "insufficientFilePermissions", undefined); }) });
    const r2 = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive2);
    expect(r2).toMatchObject({ falhas: 2, falhasTemporarias: 0 });
    expect((await linha(11)).drive_rename_failures).toBe(1);
  });
  it("nome já usado no Drive por outro arquivo do projeto: não renomeia (nunca dois iguais)", async () => {
    // o registro 16 (fora da tela) já tem no Drive o nome que a tela daria ao 11
    await pg.query("UPDATE project_documents SET canonical_name = 'Eletrico-Maylanne-Araujo-2.pdf' WHERE id = 16");
    const drive = driveSimulado({});
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r).toMatchObject({ colisoes: 1, renomeados: 2, restante: true });
    expect(drive.chamadas.some(([id]) => id === "d11")).toBe(false);
  });
  it.each(["deleted", "uploading"])("nome-alvo já é de um registro %s do projeto (o arquivo continua no Drive): não renomeia e conta colisão", async status => {
    await pg.query("UPDATE project_documents SET canonical_name = 'Eletrico-Maylanne-Araujo-2.pdf', status = $1 WHERE id = 13", [status]);
    const conferido = await renomearDocumentosProjetoNoDrive({ conferir: true }, driveSimulado({}));
    expect(conferido.colisoes).toBe(1);
    const drive = driveSimulado({});
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r).toMatchObject({ colisoes: 1, renomeados: 2, restante: true });
    expect(drive.chamadas.some(([id]) => id === "d11")).toBe(false);
    expect((await linha(11)).canonical_name).toBe("PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf");
  });
  it("Codex #346 (2ª passada): arquivo preso em colisão não ocupa sempre a frente do lote", async () => {
    await pg.query("UPDATE project_documents SET canonical_name = 'Eletrico-Maylanne-Araujo-2.pdf', status = 'deleted' WHERE id = 13");
    const drive = driveSimulado({});
    const r1 = await renomearDocumentosProjetoNoDrive({ conferir: false, limite: 1 }, drive);
    expect(r1).toMatchObject({ colisoes: 1, renomeados: 0 });
    expect(await linha(11)).toMatchObject({ drive_rename_failures: 0, drive_rename_error: "colisao" });
    const r2 = await renomearDocumentosProjetoNoDrive({ conferir: false, limite: 1 }, drive);
    expect(r2).toMatchObject({ colisoes: 0, renomeados: 1 });
  });
  it.each(["drive_name_target", "drive_name_applied"])("QA 26/11: o nome-alvo já pode estar no Drive por um PATCH nosso não confirmado de OUTRO registro (%s): colisão, não renomeia", async coluna => {
    // o canonical_name do 13 continua o antigo; só a marca diz que o arquivo dele pode estar com "-2" no Drive
    await pg.query(`UPDATE project_documents SET drive_patch_attempted = true, ${coluna} = 'Eletrico-Maylanne-Araujo-2.pdf' WHERE id = 13`);
    expect((await renomearDocumentosProjetoNoDrive({ conferir: true }, driveSimulado({}))).colisoes).toBe(1);
    const drive = driveSimulado({});
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r.colisoes).toBe(1);
    expect(drive.chamadas.some(([id]) => id === "d11")).toBe(false);
    // sem a marca, o mesmo valor não bloqueia (não há PATCH nosso)
    await pg.query(`UPDATE project_documents SET drive_patch_attempted = NULL, drive_rename_error = NULL WHERE id IN (11, 13)`);
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(drive.nomes.d11).toBe("Eletrico-Maylanne-Araujo-2.pdf");
  });
  it("guarda o nome anterior (Drive, registro e lista) e se o original foi acrescentado; rodar de novo não sobrescreve", async () => {
    const so = (x: Antes) => ({ drive_name_before: x.drive_name_before, drive_name_before_origem: x.drive_name_before_origem, canonical_name_before: x.canonical_name_before, list_name_before: x.list_name_before, list_original_added: x.list_original_added });
    // d14 já está com o nome novo no Drive e nada foi lido antes: o "antes" do Drive é o canonical_name (ESTIMADO)
    const drive = driveSimulado({ d11: "PRANCHA NO DRIVE.pdf", d14: "Doc-Maylanne-Araujo-1.pdf" });
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(so(await antesDe(11))).toEqual({ drive_name_before: "PRANCHA NO DRIVE.pdf", drive_name_before_origem: "drive", canonical_name_before: "PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf", list_name_before: "PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf", list_original_added: false });
    expect(so(await antesDe(14))).toEqual({ drive_name_before: "Documento antigo muito longo.PDF", drive_name_before_origem: "registro", canonical_name_before: "Documento antigo muito longo.PDF", list_name_before: "Documento antigo muito longo.PDF", list_original_added: true });
    expect((await antesDe(14)).drive_renamed_at).toBeNull();
    expect(so(await antesDe(15))).toEqual({ drive_name_before: "antigo-d15", drive_name_before_origem: "drive", canonical_name_before: "Revisao 4 longa.pdf", list_name_before: "Revisao 4 longa.pdf", list_original_added: false });
    // mesmo se o registro voltar a ser processado (lista desfeita à mão), o "antes" já guardado não muda
    const files = await filesDo(7);
    files[0] = { ...files[0], name: "outro nome.pdf", originalName: undefined };
    await pg.query("UPDATE operational_projects SET files = $1 WHERE id = 7", [JSON.stringify(files)]);
    drive.nomes.d11 = "renomeado de novo.pdf";
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(drive.chamadas.filter(([id]) => id === "d11").length).toBe(2);
    expect(so(await antesDe(11))).toMatchObject({ drive_name_before: "PRANCHA NO DRIVE.pdf", drive_name_before_origem: "drive", canonical_name_before: "PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf", list_name_before: "PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf" });
  });
  it("(a) banco falha DEPOIS do PATCH: o nome real antigo já estava confirmado; a passagem seguinte grava drive_renamed_at e o desfazer volta ao estado exato", async () => {
    vi.stubEnv("PROJETOS_NOME_DRIVE_ESCREVER", "1");
    const drive = driveSimulado({ d11: "PRANCHA NO DRIVE.pdf" });
    const filesAntes = await filesDo(7);
    // a gravação do nome novo no registro falha (depois de o Drive já ter sido renomeado)
    await pg.exec(`CREATE FUNCTION barra() RETURNS trigger AS $$ BEGIN
      IF NEW.canonical_name IS DISTINCT FROM OLD.canonical_name THEN RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'barrado'; END IF;
      RETURN NEW; END $$ LANGUAGE plpgsql;
      CREATE TRIGGER barra BEFORE UPDATE ON project_documents FOR EACH ROW EXECUTE FUNCTION barra();`);
    const logs: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { logs.push(a.map(x => (x instanceof Error ? `${x.message} ${String(x.cause)}` : String(x))).join(" ")); });
    expect(await renomearNomesDriveNoCron(true, 30_000, drive)).toEqual({ erro: true });
    expect(drive.nomes.d11).toBe("Eletrico-Maylanne-Araujo-2.pdf"); // o Google aplicou
    expect(await antesDe(11)).toMatchObject({ drive_name_before: "PRANCHA NO DRIVE.pdf", drive_name_before_origem: "drive", drive_renamed_at: null });
    expect((await linha(11)).canonical_name).toBe("PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf"); // a transação foi desfeita
    // LGPD: o log tem só o código, nunca a mensagem do Drizzle (que traz os parâmetros com nomes)
    expect(logs).toEqual(["[projetos/nome-drive] banco:40001"]);
    expect(logs.join(" ")).not.toMatch(/Maylanne|PRANCHA|Eletrico|Failed query/i);
    await pg.exec("DROP TRIGGER barra ON project_documents");
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r).toMatchObject({ renomeados: 3, jaEstavam: 0 });
    expect(await antesDe(11)).toMatchObject({ drive_name_before: "PRANCHA NO DRIVE.pdf", drive_name_before_origem: "drive" });
    expect((await antesDe(11)).drive_renamed_at).not.toBeNull();
    await desfazer(11, drive);
    expect(drive.nomes.d11).toBe("PRANCHA NO DRIVE.pdf");
    expect((await filesDo(7))[0]).toEqual(filesAntes[0]);
    expect((await linha(11)).canonical_name).toBe("PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf");
    vi.unstubAllEnvs();
  });
  it("(b) tempo esgotado depois de o Google aplicar o PATCH: a passagem seguinte não perde o nome antigo; o desfazer volta ao estado exato", async () => {
    const drive = driveSimulado({ d14: "nome antigo no drive.PDF" });
    const filesAntes = await filesDo(7);
    const original = drive.trocar;
    drive.trocar = vi.fn(async (id: string, nome: string, prazo: number) => {
      await original(id, nome, prazo);
      if (id === "d14") throw Object.assign(new Error("tempo"), { name: "TimeoutError" });
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r1 = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r1).toMatchObject({ falhasTemporarias: 1, renomeados: 2 });
    expect(drive.nomes.d14).toBe("Doc-Maylanne-Araujo-1.pdf");
    expect(await antesDe(14)).toMatchObject({ drive_name_before: "nome antigo no drive.PDF", drive_name_before_origem: "drive", drive_renamed_at: null, list_original_added: true });
    drive.trocar = original;
    const r2 = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r2).toMatchObject({ renomeados: 1, jaEstavam: 0, restante: false });
    expect(drive.chamadas.filter(([id]) => id === "d14").length).toBe(1); // já estava: sem novo PATCH
    expect(await antesDe(14)).toMatchObject({ drive_name_before: "nome antigo no drive.PDF", drive_name_before_origem: "drive" });
    expect((await antesDe(14)).drive_renamed_at).not.toBeNull();
    await desfazer(14, drive);
    expect(drive.nomes.d14).toBe("nome antigo no drive.PDF");
    expect((await filesDo(7))[2]).toEqual(filesAntes[2]); // originalName acrescentado pela rotina foi retirado
    expect((await linha(14)).canonical_name).toBe("Documento antigo muito longo.PDF");
    // e a entrega de revisão também volta exata
    const [entregaAntes] = [{ nome: "Revisao 4 longa.pdf", nomeOriginal: "revisão nova.pdf", versao: 3, documentId: 15, driveFileId: "d15", tipo: "pdf", url: url("d15") }];
    await desfazer(15, drive);
    expect(JSON.parse((await pg.query<{ deliveries: string }>("SELECT deliveries FROM project_revision_requests WHERE id = 4")).rows[0].deliveries)[0]).toEqual(entregaAntes);
    expect(drive.nomes.d15).toBe("antigo-d15");
  });
  it("desfazer no estado \"PATCH aplicado, banco não gravou\", ANTES da passagem seguinte: volta o Drive e não mexe no resto", async () => {
    const drive = driveSimulado({ d11: "PRANCHA NO DRIVE.pdf" });
    const filesAntes = await filesDo(7);
    await pg.exec(`CREATE FUNCTION barra() RETURNS trigger AS $$ BEGIN
      IF NEW.canonical_name IS DISTINCT FROM OLD.canonical_name THEN RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'barrado'; END IF;
      RETURN NEW; END $$ LANGUAGE plpgsql;
      CREATE TRIGGER barra BEFORE UPDATE ON project_documents FOR EACH ROW EXECUTE FUNCTION barra();`);
    await expect(renomearDocumentosProjetoNoDrive({ conferir: false }, drive)).rejects.toThrow();
    await pg.exec("DROP TRIGGER barra ON project_documents");
    expect(drive.nomes.d11).toBe("Eletrico-Maylanne-Araujo-2.pdf");
    expect(await antesDe(11)).toMatchObject({ drive_renamed_at: null, drive_name_before: "PRANCHA NO DRIVE.pdf", drive_name_target: "Eletrico-Maylanne-Araujo-2.pdf", drive_patch_attempted: true });
    // aqui o canonical_name ainda é o antigo: o passo 2 compara com o ALVO, e não com ele
    expect((await linha(11)).canonical_name).toBe("PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf");
    await desfazer(11, drive);
    expect(drive.nomes.d11).toBe("PRANCHA NO DRIVE.pdf");
    expect(await filesDo(7)).toEqual(filesAntes);
    expect((await linha(11)).canonical_name).toBe("PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf");
  });
  it.each([
    ["403 (recusado)", new ErroDrive("upload", 403, "insufficientFilePermissions", undefined)],
    ["503 (pode ter sido aplicado)", new ErroDrive("upload", 503, "backendError", undefined)],
  ])("PATCH falhou com %s e alguém renomeou à mão: a passagem seguinte guarda o nome lido AGORA, e o desfazer volta para ele", async (_, erro) => {
    const drive = driveSimulado({ d11: "X.pdf" });
    trocaQueFalha(drive, id => (id === "d11" ? erro : undefined));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    drive.nomes.d11 = "Y.pdf"; // renomeado à mão no Drive
    drive.trocar = vi.fn(async (id: string, nome: string) => { drive.chamadas.push([id, nome]); drive.nomes[id] = nome; });
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r.renomeados).toBe(1);
    expect(drive.nomes.d11).toBe("Eletrico-Maylanne-Araujo-2.pdf");
    expect(await antesDe(11)).toMatchObject({ drive_name_before: "Y.pdf", drive_name_before_origem: "drive", drive_patch_attempted: true });
    await desfazer(11, drive);
    expect(drive.nomes.d11).toBe("Y.pdf");
  });
  it("PATCH recusado (4xx) e depois renomeado À MÃO para o nome padrão: não é atribuído à rotina", async () => {
    const drive = driveSimulado({ d11: "X.pdf" });
    trocaQueFalha(drive, id => (id === "d11" ? new ErroDrive("upload", 404, "notFound", undefined) : undefined));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    // 4xx: nada foi aplicado — o "antes" do Drive, o alvo e a marca foram limpos
    expect(await antesDe(11)).toMatchObject({ drive_name_before: null, drive_name_before_origem: null, drive_name_target: null, drive_patch_attempted: null });
    drive.nomes.d11 = "Eletrico-Maylanne-Araujo-2.pdf"; // alguém pôs o nome padrão à mão
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r).toMatchObject({ renomeados: 0, jaEstavam: 1 });
    const a = await antesDe(11);
    expect(a).toMatchObject({ drive_renamed_at: null, drive_name_before: "PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf", drive_name_before_origem: "registro", drive_patch_attempted: null });
    // o desfazer não mexe no Drive (a rotina não o renomeou)
    await desfazer(11, drive);
    expect(drive.nomes.d11).toBe("Eletrico-Maylanne-Araujo-2.pdf");
  });
  it("PATCH aplicado mas não confirmado e depois o nome da tela muda: o \"antes\" real não é perdido", async () => {
    const drive = driveSimulado({ d11: "REAL.pdf" });
    const filesAntes = await filesDo(7);
    const original = drive.trocar;
    drive.trocar = vi.fn(async (id: string, nome: string, prazo: number) => {
      await original(id, nome, prazo);
      if (id === "d11") throw Object.assign(new Error("tempo"), { name: "TimeoutError" });
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(drive.nomes.d11).toBe("Eletrico-Maylanne-Araujo-2.pdf");
    expect(await antesDe(11)).toMatchObject({ drive_name_before: "REAL.pdf", drive_name_target: "Eletrico-Maylanne-Araujo-2.pdf", drive_patch_attempted: true });
    // o nome calculado muda (versão 3): o alvo passa a ser "-3"
    const files = await filesDo(7);
    files[0] = { ...files[0], version: 3 };
    await pg.query("UPDATE operational_projects SET files = $1 WHERE id = 7", [JSON.stringify(files)]);
    drive.trocar = original;
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(drive.nomes.d11).toBe("Eletrico-Maylanne-Araujo-3.pdf");
    expect(await antesDe(11)).toMatchObject({ drive_name_before: "REAL.pdf", drive_name_before_origem: "drive", drive_name_target: "Eletrico-Maylanne-Araujo-3.pdf" });
    await desfazer(11, drive);
    expect(drive.nomes.d11).toBe("REAL.pdf");
    expect((await filesDo(7))[0]).toEqual({ ...filesAntes[0], version: 3 });
  });
  it("Codex #346: PATCH para o alvo novo é RECUSADO (4xx) depois de um PATCH nosso aplicado — o \"antes\" real e a marca ficam", async () => {
    const drive = driveSimulado({ d11: "REAL.pdf" });
    const original = drive.trocar;
    drive.trocar = vi.fn(async (id: string, nome: string, prazo: number) => {
      await original(id, nome, prazo);
      if (id === "d11") throw Object.assign(new Error("tempo"), { name: "TimeoutError" });
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(drive.nomes.d11).toBe("Eletrico-Maylanne-Araujo-2.pdf");
    const files = await filesDo(7);
    files[0] = { ...files[0], version: 3 };
    await pg.query("UPDATE operational_projects SET files = $1 WHERE id = 7", [JSON.stringify(files)]);
    // o PATCH para "-3" é recusado: o arquivo continua com "-2", que fomos nós que pusemos
    drive.trocar = original;
    trocaQueFalha(drive, id => (id === "d11" ? new ErroDrive("upload", 403, "insufficientFilePermissions", undefined) : undefined));
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(drive.nomes.d11).toBe("Eletrico-Maylanne-Araujo-2.pdf");
    expect(await antesDe(11)).toMatchObject({ drive_name_before: "REAL.pdf", drive_name_before_origem: "drive", drive_patch_attempted: true, drive_name_target: "Eletrico-Maylanne-Araujo-2.pdf", drive_renamed_at: null });
    // o desfazer ainda volta o Drive para o nome real
    await desfazer(11, drive);
    expect(drive.nomes.d11).toBe("REAL.pdf");
  });
  it("Codex #346 (2ª passada): PATCH para o alvo novo dá 503 SEM ser aplicado — a passagem seguinte ainda reconhece o PATCH antigo e o \"antes\" real fica", async () => {
    const drive = driveSimulado({ d11: "REAL.pdf" });
    const original = drive.trocar;
    drive.trocar = vi.fn(async (id: string, nome: string, prazo: number) => {
      await original(id, nome, prazo);
      if (id === "d11") throw Object.assign(new Error("tempo"), { name: "TimeoutError" });
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive); // "-2" aplicado, sem confirmação
    const files = await filesDo(7);
    files[0] = { ...files[0], version: 3 };
    await pg.query("UPDATE operational_projects SET files = $1 WHERE id = 7", [JSON.stringify(files)]);
    drive.trocar = original;
    trocaQueFalha(drive, id => (id === "d11" ? new ErroDrive("upload", 503, "backendError", undefined) : undefined));
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive); // "-3" não aplicado (503)
    expect(drive.nomes.d11).toBe("Eletrico-Maylanne-Araujo-2.pdf");
    expect(await antesDe(11)).toMatchObject({ drive_name_before: "REAL.pdf", drive_name_target: "Eletrico-Maylanne-Araujo-3.pdf", drive_name_applied: "Eletrico-Maylanne-Araujo-2.pdf" });
    // desfazer NESTE estado volta para o nome real
    const copia = { ...drive.nomes };
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive); // de novo 503: o "antes" não vira o intermediário
    expect(await antesDe(11)).toMatchObject({ drive_name_before: "REAL.pdf", drive_name_before_origem: "drive", drive_name_applied: "Eletrico-Maylanne-Araujo-2.pdf" });
    expect(drive.nomes).toEqual(copia);
    drive.trocar = original;
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive); // agora passa
    expect(drive.nomes.d11).toBe("Eletrico-Maylanne-Araujo-3.pdf");
    expect(await antesDe(11)).toMatchObject({ drive_name_before: "REAL.pdf", drive_name_applied: null });
    await desfazer(11, drive);
    expect(drive.nomes.d11).toBe("REAL.pdf");
  });
  it("Codex #346 (3ª passada): o nome calculado VOLTA ao do PATCH aplicado — continua nosso, com o \"antes\" real", async () => {
    const drive = driveSimulado({ d11: "REAL.pdf" });
    const original = drive.trocar;
    drive.trocar = vi.fn(async (id: string, nome: string, prazo: number) => {
      await original(id, nome, prazo);
      if (id === "d11") throw Object.assign(new Error("tempo"), { name: "TimeoutError" });
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive); // "-2" aplicado, sem confirmação
    const filesV2 = await filesDo(7);
    await pg.query("UPDATE operational_projects SET files = $1 WHERE id = 7", [JSON.stringify(filesV2.map((f: object, i: number) => (i === 0 ? { ...f, version: 3 } : f)))]);
    drive.trocar = original;
    trocaQueFalha(drive, id => (id === "d11" ? new ErroDrive("upload", 503, "backendError", undefined) : undefined));
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive); // "-3" não aplicado (503)
    await pg.query("UPDATE operational_projects SET files = $1 WHERE id = 7", [JSON.stringify(filesV2)]); // volta para "-2"
    drive.trocar = original;
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r.renomeados).toBeGreaterThanOrEqual(1);
    expect(drive.chamadas.filter(([id]) => id === "d11").length).toBe(1); // nenhum PATCH novo: já estava com o nosso nome
    const a = await antesDe(11);
    expect(a).toMatchObject({ drive_name_before: "REAL.pdf", drive_name_before_origem: "drive", drive_patch_attempted: true });
    expect(a.drive_renamed_at).not.toBeNull();
    await desfazer(11, drive);
    expect(drive.nomes.d11).toBe("REAL.pdf");
  });
  it("Codex #346: arquivo que sempre esgota o tempo não fica sempre em primeiro — os outros são renomeados na execução seguinte", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const drive = driveSimulado({});
    const lerOriginal = drive.ler;
    drive.ler = vi.fn(async (id: string, prazo: number) => {
      if (id === "d11") throw Object.assign(new Error("tempo"), { name: "TimeoutError" });
      return lerOriginal(id, prazo);
    });
    const r1 = await renomearDocumentosProjetoNoDrive({ conferir: false, limite: 1 }, drive);
    expect(r1).toMatchObject({ falhasTemporarias: 1, renomeados: 0 });
    expect(await linha(11)).toMatchObject({ drive_rename_failures: 0 });
    const r2 = await renomearDocumentosProjetoNoDrive({ conferir: false, limite: 1 }, drive);
    expect(r2).toMatchObject({ falhasTemporarias: 0, renomeados: 1 }); // outro arquivo passou na frente
  });
  it("\"já estava\" sem marca: a lista congelada também volta no desfazer (list_name_target)", async () => {
    const drive = driveSimulado({ d14: "Doc-Maylanne-Araujo-1.pdf" }); // já estava com o nome padrão no Drive
    const filesAntes = await filesDo(7);
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(await antesDe(14)).toMatchObject({ drive_name_target: null, drive_patch_attempted: null, list_name_target: "Doc-Maylanne-Araujo-1.pdf", drive_renamed_at: null });
    expect((await filesDo(7))[2].name).toBe("Doc-Maylanne-Araujo-1.pdf");
    await desfazer(14, drive);
    expect((await filesDo(7))[2]).toEqual(filesAntes[2]);
    expect((await linha(14)).canonical_name).toBe("Documento antigo muito longo.PDF");
    expect(drive.nomes.d14).toBe("Doc-Maylanne-Araujo-1.pdf"); // a rotina não mexeu no Drive
  });
  it("statement_timeout (57014) depois do PATCH: falha temporária do arquivo e o lote segue", async () => {
    const banco = db.getDb();
    const real = banco.transaction.bind(banco);
    let n = 0;
    const lenta = Object.assign(new Error("Failed query"), { cause: Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" }) });
    vi.spyOn(banco, "transaction").mockImplementation(((fn: Parameters<typeof real>[0]) => (++n === 2 ? Promise.reject(lenta) : real(fn))) as typeof real);
    const logs: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(" ")); });
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, driveSimulado({}));
    expect(r).toMatchObject({ falhasTemporarias: 1, renomeados: 2, falhas: 0, restante: true });
    expect(await linha(11)).toMatchObject({ drive_rename_failures: 0, drive_rename_error: "banco:57014" });
    expect(logs.join(" ")).not.toMatch(/Maylanne|PRANCHA|Failed query/);
  });
  it("trava do projeto ocupada por mais de 2 s (lock_timeout): pula o projeto sem contar falha do arquivo", async () => {
    const banco = db.getDb();
    const ocupada = Object.assign(new Error("Failed query"), { cause: Object.assign(new Error("canceling statement due to lock timeout"), { code: "55P03" }) });
    const tx = vi.spyOn(banco, "transaction").mockRejectedValue(ocupada);
    const drive = driveSimulado({});
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(tx).toHaveBeenCalledTimes(1); // os outros arquivos do mesmo projeto ficam para a próxima
    expect(drive.leituras).toEqual(["d11"]);
    expect(r).toMatchObject({ ocupados: 1, falhas: 0, renomeados: 0, restante: true });
    expect((await linha(11)).drive_rename_failures).toBe(0);
    expect(drive.chamadas).toEqual([]);
    tx.mockRejectedValue(new Error("outro erro"));
    await expect(renomearDocumentosProjetoNoDrive({ conferir: false }, drive)).rejects.toThrow("outro erro");
  });
  it("Drive não configurado: não faz nada", async () => {
    const drive = driveSimulado({}, { configurado: async () => false });
    expect(await renomearDocumentosProjetoNoDrive({ conferir: false }, drive)).toMatchObject({ pulado: "drive_nao_configurado" });
    expect(drive.chamadas).toEqual([]);
  });
});

describe("itens com o mesmo nome curto e revisões Rev<N>", () => {
  beforeEach(async () => {
    await montar();
    const checklist = [{ id: "a", text: "Projeto Elétrico Bloco A", done: false }, { id: "b", text: "Projeto Elétrico Bloco B", done: false }];
    const files = [
      { name: "eletrico bloco A versao final.pdf", url: url("b1"), itemId: "a", kind: "pdf" },
      { name: "eletrico bloco B versao final.pdf", url: url("b2"), itemId: "b", kind: "pdf" },
    ];
    await pg.query(INS_PROJ, [8, "[]", "Ana Maria Lima", JSON.stringify(checklist), JSON.stringify(files)]);
    await pg.query(`${INS_DOC}
      (21, 8, 'a', 'pdf', 'a.pdf', 'eletrico bloco A versao final.pdf', 'application/pdf', 1, 1, 'b1', 'active', now(), now()),
      (22, 8, 'b', 'pdf', 'b.pdf', 'eletrico bloco B versao final.pdf', 'application/pdf', 1, 1, 'b2', 'active', now(), now()),
      (23, 8, 'revisao-30', 'pdf', 'r1.pdf', 'revisao trinta.pdf', 'application/pdf', 1, 1, 'r30', 'active', now(), now()),
      (24, 8, 'revisao-50', 'editable', 'r2.dwg', 'revisao cinquenta.dwg', 'application/octet-stream', 1, 1, 'r50', 'active', now(), now())`);
    await pg.query(`INSERT INTO project_revision_requests (id, project_id, request_text, status, deliveries, created_at, updated_at) VALUES
      (30, 8, 'x', 'entregue', $1, now(), now()), (50, 8, 'y', 'entregue', $2, now(), now())`, [
      JSON.stringify([{ nome: "revisao trinta.pdf", versao: 1, documentId: 23, driveFileId: "r30", tipo: "pdf" }]),
      JSON.stringify([{ nome: "revisao cinquenta.dwg", versao: 1, documentId: 24, driveFileId: "r50", tipo: "editable" }]),
    ]);
  });
  it("(b) nomes distintos no Drive e iguais aos da tela; (c) revisões Rev1 e Rev2 pela ordem no projeto", async () => {
    const tela = await nomesDaTela(8);
    expect(tela).toEqual(["Eletrico-BlocoA-Ana-Lima-1.pdf", "Eletrico-BlocoB-Ana-Lima-1.pdf", "Rev1-Ana-Lima-1.pdf", "Rev2-Ana-Lima-1.dwg"]);
    const drive = driveSimulado({});
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect([drive.nomes.b1, drive.nomes.b2, drive.nomes.r30, drive.nomes.r50]).toEqual(tela);
    expect(new Set(Object.values(drive.nomes)).size).toBe(Object.values(drive.nomes).length);
    expect(await nomesDaTela(8)).toEqual(tela);
  });
});

describe("lote e limite de tempo", () => {
  beforeEach(() => montar(30));
  it("no máximo 25 por chamada; o resto fica para a próxima; tela igual no fim", async () => {
    const tela = await nomesDaTela(7);
    const drive = driveSimulado({});
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false, limite: 25 }, drive);
    expect(drive.chamadas.length).toBe(25);
    expect(r).toMatchObject({ pendentes: 33, renomeados: 25, restante: true });
    expect(await nomesDaTela(7)).toEqual(tela); // no meio do caminho também
    const r2 = await renomearDocumentosProjetoNoDrive({ conferir: false, limite: 25 }, drive);
    expect(r2).toMatchObject({ pendentes: 8, renomeados: 8, restante: false });
    expect(await nomesDaTela(7)).toEqual(tela);
  });
  it("só começa um arquivo se ainda couber o pior caso inteiro (2 × 8 s do Drive + 4 × 2 s de trava = 24 s)", async () => {
    expect(ORCAMENTO_ARQUIVO_MS).toBe(24_000);
    let t = 0;
    const drive = driveSimulado({}, { agora: () => t });
    trocaQueFalha(drive, () => { t += 1_000; return undefined; });
    // começa em t = 0, 1, 2 e 3 s (3 + 24 = 27, ainda cabe); em t = 4 s já não cabe
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false, prazoMs: 27_000 }, drive);
    expect(r.renomeados).toBe(4);
    expect(r.restante).toBe(true);
    expect(drive.prazos).toEqual(Array(8).fill(8_000)); // leitura e troca de cada um
    // prazo menor que o pior caso de um arquivo: nem começa
    const r2 = await renomearDocumentosProjetoNoDrive({ conferir: false, prazoMs: 23_999 }, driveSimulado({}));
    expect(r2.renomeados).toBe(0);
    // pior caso no cron: até 30 s depois de no máximo 20 s dos avisos (total até 50 s < 60 s da Vercel)
  });
});

describe("no cron (permissão)", () => {
  beforeEach(async () => { await montar(); vi.stubEnv("PROJETOS_NOME_DRIVE_ESCREVER", "1"); });
  afterEach(() => { vi.unstubAllEnvs(); });
  it("sem o segredo do cron ou sem tempo, não faz nada", async () => {
    const drive = driveSimulado({});
    expect(await renomearNomesDriveNoCron(false, 15_000, drive)).toEqual({ pulado: true });
    expect(await renomearNomesDriveNoCron(true, 1_000, drive)).toEqual({ pulado: true });
    expect(drive.chamadas).toEqual([]);
  });
  it("com o segredo, um lote; sem as colunas da migração, nunca lança", async () => {
    const drive = driveSimulado({});
    expect(await renomearNomesDriveNoCron(true, 30_000, drive)).toMatchObject({ renomeados: 3 });
    await pg.exec("ALTER TABLE project_documents DROP COLUMN drive_rename_failures");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await renomearNomesDriveNoCron(true, 30_000, drive)).toEqual({ erro: true });
  });
  it.each([undefined, "0", "sim"])("sem PROJETOS_NOME_DRIVE_ESCREVER=1 (%s): só confere e devolve SÓ contagens, sem exemplos", async valor => {
    if (valor === undefined) vi.stubEnv("PROJETOS_NOME_DRIVE_ESCREVER", undefined as unknown as string); else vi.stubEnv("PROJETOS_NOME_DRIVE_ESCREVER", valor);
    await pg.query("UPDATE project_documents SET canonical_name = 'Eletrico-Maylanne-Araujo-2.pdf' WHERE id = 13");
    const drive = driveSimulado({});
    const r = await renomearNomesDriveNoCron(true, 30_000, drive);
    // "fora do registro.pdf" (d99) não tem id do Drive inequívoco (formato curto demais): nunca adotado
    expect(r).toEqual({ conferir: true, pendentes: 3, semVinculoNaTela: 1, desistidos: 0, colisoes: 1, aAdotar: 0, naoAdotaveis: 1 });
    expect(JSON.stringify(r)).not.toMatch(/Maylanne|exemplos/);
    expect(drive.chamadas).toEqual([]);
    expect((await linha(11)).canonical_name).toBe("PROJETO_TECNICO_MAYLANNE_ELETRICO_V02.pdf");
  });
});

// EPIC-031 S-3 — arquivos que a tela mostra e que não têm linha em project_documents (só no JSON): a rotina os ADOTA
// (cria só a linha; o item da lista não muda) e, na execução seguinte, os renomeia como os outros.
describe("adoção de arquivos da tela sem registro (S-3)", () => {
  const ID_A = "1AdotarArquivoDaListaAAAAAAAAAAAA";
  const ID_B = "1AdotarArquivoDaListaBBBBBBBBBBBB";
  const ID_C = "1AdotarEntregaDeRevisaoCCCCCCCCCC";
  const filesOriginais = [
    { name: "PLANTA ANTIGA final (2).pdf", itemId: "projeto_eletrico", kind: "pdf", version: 1, url: url(ID_A), driveFileId: ID_A },
    { name: "memorial descritivo.docx", url: url(ID_B) },
  ];
  const entregaOriginal = { nome: "revisão velha.pdf", versao: 1, driveFileId: ID_C, tipo: "pdf", url: url(ID_C) };
  const checklistMarcado = [{ id: "projeto_eletrico", type: "projeto_eletrico", text: "Projeto Elétrico", done: true, pdfDone: true, editableDone: true }];
  beforeEach(async () => {
    await montar();
    await pg.exec(`CREATE UNIQUE INDEX project_documents_project_item_kind_version_uq ON project_documents (project_id, item_id, kind, version)`);
    await pg.query(INS_PROJ, [9, '["projeto_eletrico"]', "Joana Prado Lima", JSON.stringify(checklistMarcado), JSON.stringify(filesOriginais)]);
    await pg.query(`INSERT INTO project_revision_requests (id, project_id, request_text, status, deliveries, created_at, updated_at)
      VALUES (40, 9, 'Ajustar', 'entregue', $1, now(), now())`, [JSON.stringify([entregaOriginal])]);
  });
  const adotados = async () => (await pg.query<{ id: number; project_id: number; revision_id: number | null; item_id: string; kind: string; original_name: string; canonical_name: string; mime: string; size: number; version: number; drive_file_id: string; status: string; uploaded_by_user_id: number | null; adopted_from_list_at: Date | null }>(
    "SELECT id, project_id, revision_id, item_id, kind, original_name, canonical_name, mime, size, version, drive_file_id, status, uploaded_by_user_id, adopted_from_list_at FROM project_documents WHERE adopted_from_list_at IS NOT NULL ORDER BY id")).rows;
  const entregasDe = async (revId: number) => JSON.parse((await pg.query<{ deliveries: string }>("SELECT deliveries FROM project_revision_requests WHERE id = $1", [revId])).rows[0].deliveries);
  const checklistDe = async (id: number) => JSON.parse((await pg.query<{ checklist: string }>("SELECT checklist FROM operational_projects WHERE id = $1", [id])).rows[0].checklist);
  const contar = async (tabela: string) => Number((await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${tabela}`)).rows[0].n);
  const semDocumentId = (l: { documentId?: unknown }[]) => l.every(x => !("documentId" in x));
  /** "Como desfazer" de um ADOTADO: os passos 2–4 de sempre e, depois, apagar só a linha criada pela rotina. */
  async function desfazerAdotado(id: number, drive: DriveSimulado) {
    const [r] = (await pg.query<{ drive_file_id: string }>("SELECT drive_file_id FROM project_documents WHERE id = $1 AND adopted_from_list_at IS NOT NULL", [id])).rows;
    expect(r).toBeDefined();
    await desfazer(id, drive);
    await pg.query("DELETE FROM project_documents WHERE id = $1 AND adopted_from_list_at IS NOT NULL AND status <> 'deleted'", [id]);
    await pg.query("DELETE FROM project_document_adoption_attempts WHERE drive_file_id = $1", [r.drive_file_id]);
  }
  const driveDaJoana = () => driveSimulado({ [ID_A]: "PLANTA NO DRIVE.pdf", [ID_B]: "memorial no drive.docx", [ID_C]: "rev no drive.pdf" });

  it("modo conferir: conta aAdotar e não escreve nada (nem no Drive, nem no banco)", async () => {
    const antes = { docs: await contar("project_documents"), files: await filesDo(9), entregas: await entregasDe(40) };
    const drive = driveSimulado({});
    const r = await renomearDocumentosProjetoNoDrive({ conferir: true }, drive);
    expect(r).toMatchObject({ aAdotar: 3, adotados: 0, naoAdotaveis: 1, restante: true }); // d99 do projeto 7: id curto demais
    expect(r.adocaoPulada).toBeUndefined();
    expect(drive.leituras).toEqual([]);
    expect(drive.chamadas).toEqual([]);
    expect(await contar("project_documents")).toBe(antes.docs);
    expect(await contar("project_document_adoption_attempts")).toBe(0);
    expect(await filesDo(9)).toEqual(antes.files);
    expect(await entregasDe(40)).toEqual(antes.entregas);
    const c = await renomearNomesDriveNoCron(true, 30_000, drive);
    expect(c).toEqual({ conferir: true, pendentes: 3, semVinculoNaTela: 1, desistidos: 0, colisoes: 0, aAdotar: 3, naoAdotaveis: 1 });
    expect(JSON.stringify(c)).not.toMatch(/Joana|PLANTA|memorial/);
  });

  it("adota (lista e entrega) sem mudar a tela; na execução seguinte renomeia com o nome da tela; checklist marcado intocado; idempotente", async () => {
    const tela = await nomesDaTela(9);
    const drive = driveDaJoana();
    drive.ler = vi.fn(async (id: string) => { drive.leituras.push(id); return { nome: drive.nomes[id] ?? `antigo-${id}`, lixeira: false, podeRenomear: true, tamanho: 4321, mime: id === ID_B ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf" }; });
    const r1 = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r1).toMatchObject({ aAdotar: 3, adotados: 3, renomeados: 3, restante: true }); // os 3 renomeados são do projeto 7
    expect(drive.leituras.filter(id => [ID_A, ID_B, ID_C].includes(id))).toEqual([ID_A, ID_B, ID_C]);
    expect(drive.chamadas.some(([id]) => [ID_A, ID_B, ID_C].includes(id))).toBe(false);
    // a adoção não muda NADA do que a pessoa vê: lista, entrega e checklist iguais (sem `documentId`, sem "Excluir")
    expect(await filesDo(9)).toEqual(filesOriginais);
    expect(await entregasDe(40)).toEqual([entregaOriginal]);
    expect(await checklistDe(9)).toEqual(checklistMarcado);
    const linhas = await adotados();
    expect(linhas.map(l => ({ ...l, id: undefined, adopted_from_list_at: undefined }))).toEqual([
      { id: undefined, project_id: 9, revision_id: null, item_id: "projeto_eletrico", kind: "pdf", original_name: "PLANTA ANTIGA final (2).pdf", canonical_name: "PLANTA NO DRIVE.pdf", mime: "application/pdf", size: 4321, version: 1, drive_file_id: ID_A, status: "substituted", uploaded_by_user_id: null, adopted_from_list_at: undefined },
      { id: undefined, project_id: 9, revision_id: null, item_id: "legado", kind: "editable", original_name: "memorial descritivo.docx", canonical_name: "memorial no drive.docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: 4321, version: 1, drive_file_id: ID_B, status: "substituted", uploaded_by_user_id: null, adopted_from_list_at: undefined },
      { id: undefined, project_id: 9, revision_id: 40, item_id: "revisao-40", kind: "pdf", original_name: "revisão velha.pdf", canonical_name: "rev no drive.pdf", mime: "application/pdf", size: 4321, version: 1, drive_file_id: ID_C, status: "substituted", uploaded_by_user_id: null, adopted_from_list_at: undefined },
    ]);
    expect(linhas.every(l => l.adopted_from_list_at)).toBe(true);
    // execução seguinte: fluxo normal de renomeação
    const r2 = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r2).toMatchObject({ aAdotar: 0, adotados: 0, pendentes: 3, renomeados: 3, restante: false });
    expect([drive.nomes[ID_A], drive.nomes[ID_B], drive.nomes[ID_C]]).toEqual(tela);
    expect(await nomesDaTela(9)).toEqual(tela);
    expect(await antesDe(linhas[0].id)).toMatchObject({ drive_name_before: "PLANTA NO DRIVE.pdf", drive_name_before_origem: "drive", drive_patch_attempted: true, list_original_added: true });
    const files = await filesDo(9);
    expect(files[0]).toEqual({ ...filesOriginais[0], name: tela[0], originalName: "PLANTA ANTIGA final (2).pdf" });
    expect(files[1]).toEqual({ ...filesOriginais[1], name: tela[1], originalName: "memorial descritivo.docx" });
    expect((await entregasDe(40))[0]).toEqual({ ...entregaOriginal, nome: tela[2], nomeOriginal: "revisão velha.pdf" });
    expect(semDocumentId([...files, ...(await entregasDe(40))])).toBe(true);
    expect(await checklistDe(9)).toEqual(checklistMarcado);
    const n = drive.leituras.length + drive.chamadas.length;
    const r3 = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r3).toMatchObject({ aAdotar: 0, adotados: 0, pendentes: 0, renomeados: 0, restante: false });
    expect(drive.leituras.length + drive.chamadas.length).toBe(n);
    expect(await adotados()).toHaveLength(3);
  });

  it("QA 30/11: um registro preso (tempo esgotado de 8 s em toda leitura) não impede a adoção — prazo de 30 s e de 20 s", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let t = 0;
    const drive = driveDaJoana();
    drive.agora = () => t;
    const lerOriginal = drive.ler;
    drive.ler = vi.fn(async (id: string, prazo: number) => {
      if (id === "d11") { t += 8_000; throw Object.assign(new Error("tempo"), { name: "TimeoutError" }); }
      return lerOriginal(id, prazo);
    });
    // d11 já falhou antes (fica no grupo dos que falharam) e outro registro limpo também é lento
    await pg.query("UPDATE project_documents SET drive_rename_error = 'tempo_esgotado' WHERE id = 11");
    const r1 = await renomearDocumentosProjetoNoDrive({ conferir: false, prazoMs: 30_000, limite: 2 }, drive);
    expect(r1.adotados).toBe(2); // vaga garantida: as adoções vêm antes dos registros
    const r2 = await renomearDocumentosProjetoNoDrive({ conferir: false, prazoMs: 30_000, limite: 2 }, drive);
    expect(r2.adotados).toBe(1);
    expect(await adotados()).toHaveLength(3);
    // execuções seguintes renomeiam os adotados mesmo com o d11 preso
    for (let i = 0; i < 4; i++) await renomearDocumentosProjetoNoDrive({ conferir: false, prazoMs: 30_000 }, drive);
    const tela = await nomesDaTela(9);
    expect([drive.nomes[ID_A], drive.nomes[ID_B], drive.nomes[ID_C]]).toEqual(tela);
    // prazo de 20 s (o cron dá min(30 s, 50 s − avisos)): renomeação (24 s) não cabe, a adoção (12 s) cabe
    await montar();
    await pg.query(INS_PROJ, [9, '["projeto_eletrico"]', "Joana Prado Lima", JSON.stringify(checklistMarcado), JSON.stringify(filesOriginais)]);
    await pg.query(`INSERT INTO project_revision_requests (id, project_id, request_text, status, deliveries, created_at, updated_at) VALUES (40, 9, 'x', 'entregue', $1, now(), now())`, [JSON.stringify([entregaOriginal])]);
    const r20 = await renomearDocumentosProjetoNoDrive({ conferir: false, prazoMs: 20_000 }, drive);
    expect(r20).toMatchObject({ adotados: 3, renomeados: 0, restante: true });
    expect(ORCAMENTO_ADOCAO_MS).toBe(12_000);
  });

  /** Execução do cron número `k` (uma por hora) com relógio controlado; leituras dos `presos` esgotam o tempo depois de 8 s. */
  function driveComPresos(presos: string[]) {
    const relogio = { t: 0 };
    const drive = driveSimulado({});
    drive.agora = () => relogio.t;
    const lerOriginal = drive.ler;
    drive.ler = vi.fn(async (id: string, prazo: number) => {
      if (presos.includes(id)) { drive.leituras.push(id); relogio.t += 8_000; throw Object.assign(new Error("tempo"), { name: "TimeoutError" }); }
      return lerOriginal(id, prazo);
    });
    const executar = (k: number) => { relogio.t = k * 3_600_000; return renomearDocumentosProjetoNoDrive({ conferir: false, prazoMs: 30_000 }, drive); };
    return { drive, executar };
  }
  const jaFalhou = (id: string, erro = "tempo_esgotado") => pg.query("INSERT INTO project_document_adoption_attempts (drive_file_id, project_id, failures, last_error) VALUES ($1, 9, 0, $2)", [id, erro]);

  it("re-revisão QA 01/12: com uma adoção presa em tempo esgotado, o registro que já falhou (503) é renomeado em poucas execuções", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await pg.query("UPDATE project_documents SET drive_rename_error = 'drive:503' WHERE id = 14");
    await jaFalhou(ID_A);
    const { drive, executar } = driveComPresos([ID_A]);
    for (let k = 0; k < 2; k++) await executar(k);
    expect(drive.nomes.d14).toBe("Doc-Maylanne-Araujo-1.pdf");
  });

  it("re-revisão QA 01/12: com 3 adoções presas, a quarta (que já tinha falhado) é adotada e o registro que já falhou anda", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ID_D = "1AdotarQuartaEntregaDDDDDDDDDDDDD";
    await pg.query("UPDATE project_revision_requests SET deliveries = $1 WHERE id = 40", [JSON.stringify([entregaOriginal, { nome: "quarta.pdf", versao: 2, driveFileId: ID_D, tipo: "pdf", url: url(ID_D) }])]);
    await pg.query("UPDATE project_documents SET drive_rename_error = 'drive:503' WHERE id = 14");
    for (const id of [ID_A, ID_B, ID_C]) await jaFalhou(id);
    await jaFalhou(ID_D, "leitura:503:backendError");
    const { drive, executar } = driveComPresos([ID_A, ID_B, ID_C]);
    for (let k = 0; k < 4; k++) await executar(k);
    expect((await adotados()).map(l => l.drive_file_id)).toEqual([ID_D]);
    expect(drive.nomes.d14).toBe("Doc-Maylanne-Araujo-1.pdf");
  });

  it(`re-revisão QA 01/12: adoção com tempo esgotado ${MAX_TEMPORARIAS_ADOCAO} vezes seguidas é desistida (e um 4xx no meio zera a sequência)`, async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { drive, executar } = driveComPresos([ID_A]);
    const tentativa = async () => (await pg.query<{ failures: number; consecutive_temporary_failures: number }>("SELECT failures, consecutive_temporary_failures FROM project_document_adoption_attempts WHERE drive_file_id = $1", [ID_A])).rows[0];
    for (let k = 0; k < 4; k++) await executar(k);
    expect(await tentativa()).toEqual({ failures: 0, consecutive_temporary_failures: 4 });
    // um 404 no meio conta falha e zera a sequência
    const preso = drive.ler;
    drive.ler = vi.fn(async (id: string, prazo: number) => { if (id === ID_A) throw new ErroDrive("leitura", 404, "notFound", undefined); return preso(id, prazo); });
    await executar(4);
    expect(await tentativa()).toEqual({ failures: 1, consecutive_temporary_failures: 0 });
    drive.ler = preso;
    for (let k = 5; k < 5 + MAX_TEMPORARIAS_ADOCAO - 1; k++) await executar(k);
    expect((await tentativa()).failures).toBe(1);
    await executar(5 + MAX_TEMPORARIAS_ADOCAO - 1); // a 10ª seguida
    expect(await tentativa()).toMatchObject({ failures: 5, consecutive_temporary_failures: MAX_TEMPORARIAS_ADOCAO });
    const leituras = drive.leituras.filter(id => id === ID_A).length;
    const r = await executar(20);
    expect(r).toMatchObject({ desistidos: 1 });
    expect(drive.leituras.filter(id => id === ID_A).length).toBe(leituras);
  });

  it.each(["deleted", "active", "failed"])("id do Drive já registrado (outro projeto, status %s): não adota e conta em naoAdotaveis", async status => {
    await pg.query(`${INS_DOC} (70, 7, 'x', 'pdf', 'outro.pdf', 'outro.pdf', 'application/pdf', 1, 50, '${ID_A}', '${status}', now(), now())`);
    const drive = driveSimulado({});
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r).toMatchObject({ aAdotar: 2, adotados: 2, naoAdotaveis: 2 });
    expect(drive.leituras).not.toContain(ID_A);
    expect((await adotados()).map(l => l.drive_file_id)).toEqual([ID_B, ID_C]);
  });

  it("duplicado na tela (no projeto ou em outro), link de fora do Drive, documento nativo do Google ou id e link diferentes: não adota nem lê", async () => {
    await pg.query("UPDATE operational_projects SET files = $1 WHERE id = 9", [JSON.stringify([
      ...filesOriginais,
      { name: "copia da planta.pdf", url: url(ID_A) }, // ID_A duas vezes na tela
      { name: "fora do drive.pdf", url: "https://exemplo.com/file/d/1ForaDoDriveXXXXXXXXXXXXXXXXXX/view" },
      { name: "contraditorio.pdf", driveFileId: "1ContraditorioYYYYYYYYYYYYYYYYY", url: url("1OutroArquivoZZZZZZZZZZZZZZZZZZZZ") },
      { name: "planilha.xlsx", url: "https://docs.google.com/spreadsheets/d/1NativoDoGooglePPPPPPPPPPPPPPPPP/edit" },
      { name: "texto", url: "https://docs.google.com/document/d/1NativoDoGoogleQQQQQQQQQQQQQQQQQ/edit" },
    ])]);
    await pg.query(INS_PROJ, [10, "[]", "Outro Cliente", "[]", JSON.stringify([{ name: "mesmo memorial.docx", url: url(ID_B) }])]);
    const drive = driveSimulado({});
    const conferido = await renomearDocumentosProjetoNoDrive({ conferir: true }, drive);
    expect(conferido).toMatchObject({ aAdotar: 1, naoAdotaveis: 1 + 2 + 2 + 1 + 1 + 2 }); // d99; ID_A ×2; ID_B ×2; fora; contraditório; 2 nativos
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r.adotados).toBe(1);
    expect((await adotados()).map(l => l.drive_file_id)).toEqual([ID_C]);
    expect(drive.leituras.filter(id => !["d11", "d14", "d15"].includes(id))).toEqual([ID_C]);
  });

  it("QA 30/11: o mesmo arquivo aparece na tela de OUTRO projeto entre a leitura e a gravação — conferido sob a trava, não adota", async () => {
    const drive = driveSimulado({});
    const lerOriginal = drive.ler;
    drive.ler = vi.fn(async (id: string, prazo: number) => {
      if (id === ID_C) await pg.query(INS_PROJ, [11, "[]", "Outro", "[]", JSON.stringify([{ name: "copia.pdf", driveFileId: ID_C }])]);
      return lerOriginal(id, prazo);
    });
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r).toMatchObject({ adotados: 2, naoAdotaveis: 2 });
    expect((await adotados()).map(l => l.drive_file_id)).toEqual([ID_A, ID_B]);
  });

  it("QA 30/11: erro inesperado na transação da adoção — registra só o código, conta falha e o lote segue", async () => {
    const logs: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(" ")); });
    await pg.exec(`CREATE FUNCTION barra_ins() RETURNS trigger AS $$ BEGIN
      IF NEW.drive_file_id = '${ID_A}' THEN RAISE EXCEPTION USING ERRCODE = '22000', MESSAGE = 'PLANTA Joana'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql;
      CREATE TRIGGER barra_ins BEFORE INSERT ON project_documents FOR EACH ROW EXECUTE FUNCTION barra_ins();`);
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, driveSimulado({}));
    expect(r).toMatchObject({ adotados: 2, falhas: 1 });
    expect((await pg.query("SELECT failures, last_error FROM project_document_adoption_attempts WHERE drive_file_id = $1", [ID_A])).rows[0]).toEqual({ failures: 1, last_error: "banco:22000" });
    expect(logs.join(" ")).not.toMatch(/Joana|PLANTA|Failed query/);
    expect((await adotados()).map(l => l.drive_file_id)).toEqual([ID_B, ID_C]);
  });

  it.each([
    ["lixeira", { lixeira: true, podeRenomear: true, tamanho: 1 }, "lixeira"],
    ["sem permissão", { lixeira: false, podeRenomear: false, tamanho: 1 }, "sem_permissao"],
    ["sem tamanho informado", { lixeira: false, podeRenomear: true, tamanho: null }, "sem_tamanho"],
  ])("%s: não adota, registra a tentativa e desiste depois de 5", async (_, estado, codigo) => {
    const drive = driveSimulado({});
    const lerOriginal = drive.ler;
    drive.ler = vi.fn(async (id: string, prazo: number) => (id === ID_A ? (drive.leituras.push(id), { nome: "x.pdf", ...estado }) : lerOriginal(id, prazo)));
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r).toMatchObject({ adotados: 2, naoTocados: 1 });
    expect((await adotados()).map(l => l.drive_file_id)).not.toContain(ID_A);
    expect((await pg.query("SELECT failures, last_error FROM project_document_adoption_attempts WHERE drive_file_id = $1", [ID_A])).rows[0]).toEqual({ failures: 1, last_error: codigo });
    expect((await filesDo(9))[0]).toEqual(filesOriginais[0]);
    for (let i = 0; i < 4; i++) await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(drive.leituras.filter(id => id === ID_A).length).toBe(5);
    const fim = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(fim).toMatchObject({ aAdotar: 0, desistidos: 1 });
    expect(drive.leituras.filter(id => id === ID_A).length).toBe(5); // não insiste para sempre
  });

  it("404 (4xx) na leitura conta para a desistência; 503 não conta; log só com códigos", async () => {
    const logs: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(" ")); });
    const drive = driveSimulado({});
    const lerOriginal = drive.ler;
    drive.ler = vi.fn(async (id: string, prazo: number) => {
      if (id === ID_A) throw new ErroDrive("leitura", 404, "notFound", "File not found: PLANTA");
      if (id === ID_B) throw new ErroDrive("leitura", 503, "backendError", undefined);
      return lerOriginal(id, prazo);
    });
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r).toMatchObject({ adotados: 1, falhas: 1, falhasTemporarias: 1 });
    const t = (await pg.query<{ drive_file_id: string; failures: number; last_error: string }>("SELECT drive_file_id, failures, last_error FROM project_document_adoption_attempts ORDER BY drive_file_id")).rows;
    expect(t).toEqual([{ drive_file_id: ID_A, failures: 1, last_error: "leitura:404:notFound" }, { drive_file_id: ID_B, failures: 0, last_error: "leitura:503:backendError" }]);
    expect(logs.join(" ")).not.toMatch(/Joana|PLANTA|memorial/);
  });

  it("falha no meio: linha criada e PATCH NÃO aplicado (503) — estado coerente, a passagem seguinte completa, e o desfazer volta tudo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const drive = driveSimulado({ [ID_A]: "PLANTA NO DRIVE.pdf" });
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive); // adota
    trocaQueFalha(drive, id => (id === ID_A ? new ErroDrive("upload", 503, "backendError", undefined) : undefined));
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive); // PATCH 503
    const [a] = (await adotados()).filter(l => l.drive_file_id === ID_A);
    expect(drive.nomes[ID_A]).toBe("PLANTA NO DRIVE.pdf");
    expect((await filesDo(9))[0]).toEqual(filesOriginais[0]); // nada foi congelado
    await desfazerAdotado(a.id, drive);
    expect(drive.nomes[ID_A]).toBe("PLANTA NO DRIVE.pdf");
    expect((await filesDo(9))[0]).toEqual(filesOriginais[0]);
    expect((await pg.query("SELECT id FROM project_documents WHERE id = $1", [a.id])).rows).toEqual([]);
    // sem desfazer, a rotina readota e completa
    drive.trocar = vi.fn(async (id: string, nome: string) => { drive.chamadas.push([id, nome]); drive.nomes[id] = nome; });
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    const tela = await nomesDaTela(9);
    expect(drive.nomes[ID_A]).toBe(tela[0]);
    expect((await filesDo(9))[0].name).toBe(tela[0]);
  });

  it("falha no meio: PATCH aplicado e banco falha — o \"antes\" real está guardado; o desfazer volta Drive, lista e registro (sem a linha)", async () => {
    const drive = driveDaJoana();
    await pg.exec(`CREATE FUNCTION barra() RETURNS trigger AS $$ BEGIN
      IF NEW.canonical_name IS DISTINCT FROM OLD.canonical_name AND NEW.adopted_from_list_at IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'barrado'; END IF;
      RETURN NEW; END $$ LANGUAGE plpgsql;
      CREATE TRIGGER barra BEFORE UPDATE ON project_documents FOR EACH ROW EXECUTE FUNCTION barra();`);
    const logs: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { logs.push(a.map(x => (x instanceof Error ? `${x.message} ${String(x.cause)}` : String(x))).join(" ")); });
    vi.stubEnv("PROJETOS_NOME_DRIVE_ESCREVER", "1");
    expect(await renomearNomesDriveNoCron(true, 30_000, drive)).toMatchObject({ adotados: 3 });
    expect(await renomearNomesDriveNoCron(true, 30_000, drive)).toEqual({ erro: true });
    vi.unstubAllEnvs();
    expect(logs).toEqual(["[projetos/nome-drive] banco:40001"]);
    await pg.exec("DROP TRIGGER barra ON project_documents");
    const [a] = await adotados();
    expect(drive.nomes[ID_A]).toBe((await nomesDaTela(9))[0]); // o Google aplicou
    expect(await antesDe(a.id)).toMatchObject({ drive_name_before: "PLANTA NO DRIVE.pdf", drive_name_before_origem: "drive", drive_patch_attempted: true, drive_renamed_at: null });
    expect((await filesDo(9))[0]).toEqual(filesOriginais[0]);
    await desfazerAdotado(a.id, drive);
    expect(drive.nomes[ID_A]).toBe("PLANTA NO DRIVE.pdf");
    expect(await filesDo(9)).toEqual(filesOriginais);
    expect((await adotados()).map(l => l.drive_file_id)).toEqual([ID_B, ID_C]);
  });

  it("desfazer de adotados depois de adotar e renomear: Drive, lista, entrega, checklist e registro voltam ao estado exato de antes", async () => {
    const drive = driveDaJoana();
    const antesDocs = (await pg.query<{ id: number }>("SELECT id FROM project_documents ORDER BY id")).rows;
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    for (const l of await adotados()) await desfazerAdotado(l.id, drive);
    expect([drive.nomes[ID_A], drive.nomes[ID_B], drive.nomes[ID_C]]).toEqual(["PLANTA NO DRIVE.pdf", "memorial no drive.docx", "rev no drive.pdf"]);
    expect(await filesDo(9)).toEqual(filesOriginais);
    expect(await entregasDe(40)).toEqual([entregaOriginal]);
    expect(await checklistDe(9)).toEqual(checklistMarcado);
    expect((await pg.query<{ id: number }>("SELECT id FROM project_documents ORDER BY id")).rows).toEqual(antesDocs);
    expect(await contar("project_document_adoption_attempts")).toBe(0);
  });

  it("adotado cujo nome da tela já é de outro arquivo do projeto: adota, não renomeia (colisão) e não duplica nome; versão livre no índice único", async () => {
    const tela = await nomesDaTela(9);
    await pg.query(`${INS_DOC} (90, 9, 'projeto_eletrico', 'pdf', 'x.pdf', '${tela[0]}', 'application/pdf', 1, 1, '1OutroRegistroDoProjeto9WWWWWWWWW', 'deleted', now(), now())`);
    const drive = driveSimulado({ [ID_A]: "PLANTA NO DRIVE.pdf" });
    expect(await renomearDocumentosProjetoNoDrive({ conferir: false }, drive)).toMatchObject({ adotados: 3 });
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r).toMatchObject({ colisoes: 1, restante: true });
    const [a] = (await adotados()).filter(l => l.drive_file_id === ID_A);
    expect(a.version).toBe(2); // a versão 1 desse item/tipo já existe
    expect(drive.nomes[ID_A]).toBe("PLANTA NO DRIVE.pdf");
    expect(drive.chamadas.some(([id]) => id === ID_A)).toBe(false);
    expect((await linha(a.id)).drive_rename_error).toBe("colisao");
    await desfazerAdotado(a.id, drive);
    expect((await filesDo(9))[0]).toEqual(filesOriginais[0]);
    expect(drive.nomes[ID_A]).toBe("PLANTA NO DRIVE.pdf");
  });

  it("lista mudou entre a leitura e a gravação: não adota (mudaram)", async () => {
    const drive = driveSimulado({});
    const lerOriginal = drive.ler;
    drive.ler = vi.fn(async (id: string, prazo: number) => {
      const r = await lerOriginal(id, prazo);
      if (id === ID_A) await pg.query("UPDATE operational_projects SET files = $1 WHERE id = 9", [JSON.stringify([{ ...filesOriginais[0], version: 7 }, filesOriginais[1]])]);
      return r;
    });
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r.mudaram).toBe(1);
    expect((await adotados()).map(l => l.drive_file_id)).not.toContain(ID_A);
  });

  it("QA final: tabela de tentativas sem a coluna consecutive_temporary_failures — adoção pulada, registrados renomeados, sem erro", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await pg.exec("ALTER TABLE project_document_adoption_attempts DROP COLUMN consecutive_temporary_failures");
    const drive = driveSimulado({});
    const lerOriginal = drive.ler;
    drive.ler = vi.fn(async (id: string, prazo: number) => { if (id === ID_A) throw Object.assign(new Error("tempo"), { name: "TimeoutError" }); return lerOriginal(id, prazo); });
    vi.stubEnv("PROJETOS_NOME_DRIVE_ESCREVER", "1");
    const r = await renomearNomesDriveNoCron(true, 30_000, drive);
    vi.unstubAllEnvs();
    expect(r).toMatchObject({ adocaoPulada: "sem_migracao_0176", aAdotar: 0, adotados: 0, renomeados: 3 });
    expect(drive.leituras).not.toContain(ID_A);
    expect(await adotados()).toEqual([]);
  });

  it("QA final: a gravação da tentativa falha — o lote segue e o log tem só o código", async () => {
    const logs: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(" ")); });
    await pg.exec(`CREATE FUNCTION barra_tent() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION USING ERRCODE = '22000', MESSAGE = 'PLANTA Joana'; END $$ LANGUAGE plpgsql;
      CREATE TRIGGER barra_tent BEFORE INSERT ON project_document_adoption_attempts FOR EACH ROW EXECUTE FUNCTION barra_tent();`);
    const drive = driveSimulado({});
    const lerOriginal = drive.ler;
    drive.ler = vi.fn(async (id: string, prazo: number) => { if (id === ID_A) throw Object.assign(new Error("tempo"), { name: "TimeoutError" }); return lerOriginal(id, prazo); });
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
    expect(r).toMatchObject({ adotados: 2, renomeados: 3, falhasTemporarias: 1 });
    expect(logs.some(l => l.includes("banco:22000"))).toBe(true);
    expect(logs.join(" ")).not.toMatch(/Joana|PLANTA|Failed query/);
  });

  it("sem a migração 0176: a adoção é pulada e a renomeação segue igual", async () => {
    await pg.exec("DROP TABLE project_document_adoption_attempts");
    const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, driveSimulado({}));
    expect(r).toMatchObject({ adocaoPulada: "sem_migracao_0176", aAdotar: 0, adotados: 0, renomeados: 3 });
    expect(await filesDo(9)).toEqual(filesOriginais);
  });
});
