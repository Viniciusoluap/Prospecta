// EPIC-031 S-3 — arquivo ADOTADO pela rotina do Drive continua funcionando na tela: apagar e substituir (enviar nova versão)
// pela rota de documentos. Banco real em memória (PGlite) com as migrações 0175 e 0176; Google Drive simulado.
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { getTableColumns, type Table } from "drizzle-orm";
import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const iniciarUpload = vi.hoisted(() => vi.fn());
const enviarParte = vi.hoisted(() => vi.fn());
vi.mock("./drive-documents.js", () => ({
  iniciarUploadProjetoDrive: iniciarUpload,
  enviarParteProjetoDrive: enviarParte,
  comPrazoNoDrive: vi.fn(), driveConfigured: vi.fn(), lerArquivoNoDrive: vi.fn(), trocarNomeNoDrive: vi.fn(),
}));
vi.mock("./_core/secret-vault.js", () => ({ encryptSecret: (v: string) => v, decryptSecret: (v: string) => v }));
vi.mock("./_core/auth-utils.js", () => ({
  getTokenFromRequest: (req: { headers: Record<string, string> }) => req.headers["x-teste-token"] || null,
  verifySessionToken: async (token: string) => (token === "ok" ? { userId: 1, sessionVersion: 1 } : null),
}));

import * as db from "./db.js";
import rotas from "./routes/projeto-documentos.js";
import { operationalProjects, projectDocuments, projectRevisionRequests } from "../drizzle/schema";
import { renomearDocumentosProjetoNoDrive, type DependenciasNomesDrive } from "./projetos-nome-drive";

let pg: PGlite;
const ddl = (nome: string, tabela: Table) => `CREATE TABLE ${nome} (${Object.values(getTableColumns(tabela))
  .map(c => `"${c.name}" ${c.name === "id" ? "serial PRIMARY KEY" : c.getSQLType()}${c.hasDefault && c.name.endsWith("_at") ? " DEFAULT now()" : ""}`).join(", ")});`;
const ID_A = "1AdotarArquivoDaListaAAAAAAAAAAAA";
const url = (id: string) => `https://drive.google.com/file/d/${id}/view`;
const antigo = { name: "PLANTA ANTIGA final (2).pdf", itemId: "projeto_eletrico", kind: "pdf", version: 1, url: url(ID_A), driveFileId: ID_A };

beforeEach(async () => {
  pg = new PGlite();
  await pg.exec(ddl("operational_projects", operationalProjects));
  await pg.exec(ddl("project_documents", projectDocuments));
  await pg.exec(ddl("project_revision_requests", projectRevisionRequests));
  await pg.exec(readFileSync(new URL("../drizzle/0175_projeto_documentos_nome_drive.sql", import.meta.url), "utf8"));
  await pg.exec(readFileSync(new URL("../drizzle/0176_projeto_documentos_adotados_da_lista.sql", import.meta.url), "utf8"));
  await pg.exec(`CREATE UNIQUE INDEX project_documents_project_item_kind_version_uq ON project_documents (project_id, item_id, kind, version)`);
  const checklist = JSON.stringify([{ id: "projeto_eletrico", type: "projeto_eletrico", text: "Projeto Elétrico", done: false }]);
  await pg.query(`INSERT INTO operational_projects (id, name, types, status, client_name, client_phone, engineer, value, paid_value, description, checklist, files, updated_at, created_at)
    VALUES (9, 'Residência', '["projeto_eletrico"]', 'em_elaboracao', 'Joana Prado Lima', '', 'Eng', 0, 0, '', $1, $2, now(), now())`, [checklist, JSON.stringify([antigo])]);
  vi.spyOn(db, "getDb").mockReturnValue(drizzle(pg) as never);
  vi.spyOn(db, "getUserById").mockImplementation(async (id: number) => ({ id, role: "admin", active: true, sessionVersion: 1, permissions: null, name: "Admin" }) as never);
  iniciarUpload.mockResolvedValue("https://www.googleapis.com/upload/sessao-simulada");
  // adota (e renomeia) o arquivo antigo
  const nomes: Record<string, string> = { [ID_A]: "PLANTA NO DRIVE.pdf" };
  const drive: DependenciasNomesDrive = {
    configurado: async () => true, agora: () => 0,
    ler: async id => ({ nome: nomes[id], lixeira: false, podeRenomear: true, tamanho: 999, mime: "application/pdf" }),
    trocar: async (id, nome) => { nomes[id] = nome; },
  };
  const r = await renomearDocumentosProjetoNoDrive({ conferir: false }, drive);
  expect(r).toMatchObject({ adotados: 1, renomeados: 1 });
});
afterEach(async () => { vi.restoreAllMocks(); await pg.close(); });

async function comServidor(teste: (base: string) => Promise<void>) {
  const app = express();
  app.use(express.json({ limit: "5mb" }));
  app.use("/api", rotas);
  const server = app.listen(0);
  try { await teste(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/projetos/9/documentos`); }
  finally { server.close(); }
}
const post = (base: string, body: unknown) => fetch(base, { method: "POST", headers: { "Content-Type": "application/json", "x-teste-token": "ok" }, body: JSON.stringify(body) });
const adotado = async () => (await pg.query<{ id: number; status: string; version: number; canonical_name: string }>("SELECT id, status, version, canonical_name FROM project_documents WHERE adopted_from_list_at IS NOT NULL")).rows[0];
const files = async () => JSON.parse((await pg.query<{ files: string }>("SELECT files FROM operational_projects WHERE id = 9")).rows[0].files);
const checklist = async () => JSON.parse((await pg.query<{ checklist: string }>("SELECT checklist FROM operational_projects WHERE id = 9")).rows[0].checklist);

describe("arquivo adotado pela rotina, na rota de documentos", () => {
  it("apagar: a linha vira 'deleted' e o item sai da lista", async () => {
    const a = await adotado();
    expect((await files())[0].documentId).toBe(a.id);
    await comServidor(async base => {
      const r = await post(base, { action: "delete", documentId: a.id });
      expect(r.status).toBe(200);
    });
    expect((await adotado()).status).toBe("deleted");
    expect(await files()).toEqual([]);
    expect((await checklist())[0]).toMatchObject({ pdfDone: false, editableDone: false });
  });

  it("substituir (enviar nova versão no mesmo item): versão seguinte, nome único, o adotado fica intocado na lista", async () => {
    const a = await adotado();
    const antes = (await files())[0];
    await comServidor(async base => {
      const r = await post(base, { action: "start", itemId: "projeto_eletrico", name: "planta nova.pdf", size: 10, kind: "pdf", mime: "application/pdf" });
      expect(r.status).toBe(200);
      const { session } = await r.json() as { session: string };
      const reservado = JSON.parse(session) as { version: number; canonicalName: string; documentId: number };
      expect(reservado.version).toBe(a.version + 1);
      expect(reservado.canonicalName.toLowerCase()).not.toBe(a.canonical_name.toLowerCase());
      enviarParte.mockResolvedValue({ offset: 10, driveFileId: "1ArquivoNovoEnviadoPelaTelaNNNNNNN" });
      const fim = await post(base, { session, offset: 0, chunk: Buffer.alloc(10).toString("base64") });
      expect(fim.status).toBe(200);
      const lista = await files();
      expect(lista).toHaveLength(2);
      expect(lista[0]).toEqual(antes);
      expect(lista[1]).toMatchObject({ documentId: reservado.documentId, name: reservado.canonicalName, version: a.version + 1 });
    });
    expect(await adotado()).toMatchObject({ id: a.id, status: "substituted", canonical_name: a.canonical_name });
    expect((await checklist())[0]).toMatchObject({ pdfDone: true });
  });
});
