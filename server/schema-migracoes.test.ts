// EPIC-033 S-6 (D1, E2) — prova de que o banco é recriável só com o repositório: aplica TODAS as migrações de
// `drizzle/`, na ordem do journal, num PGlite vazio e confere o resultado contra o schema Drizzle.
// Só nomes de tabela/coluna; nenhum dado.
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import {
  aplicarPendentes,
  arquivosSqlDaPasta,
  blocoParaAplicarAMao,
  compararSchema,
  conferenciaOk,
  lerSchemaDoBanco,
  mapaDasLinhas,
  mapaDoSchemaDrizzle,
  migracoesEmOrdem,
  problemasDoJournal,
  registrarExistentes,
  relatorioLegivel,
  situacao,
  sqlDoRegistro,
  TABELA_CONTROLE,
  type Executor,
} from "./schema-conferencia";

function executorDe(pg: PGlite): Executor {
  return {
    consultar: async <T extends Record<string, unknown>>(sql: string) => (await pg.query<T>(sql)).rows,
    executar: async (sql: string) => {
      await pg.exec(sql);
    },
  };
}

describe("journal das migrações", () => {
  it("lista todo .sql da pasta drizzle/, na ordem dos nomes, com idx e when crescentes", () => {
    expect(problemasDoJournal()).toEqual([]);
    expect(migracoesEmOrdem().map((m) => m.arquivo)).toEqual(arquivosSqlDaPasta());
  });

  it("o pré-requisito da regularização vem antes da primeira migração que usa as tabelas", () => {
    const ordem = migracoesEmOrdem().map((m) => m.arquivo);
    expect(ordem.indexOf("0007b_regularizacao_tabelas_base.sql")).toBe(ordem.indexOf("0007_register_existing_regularizacao_tables.sql") + 1);
    expect(ordem.indexOf("0007b_regularizacao_tabelas_base.sql")).toBeLessThan(ordem.indexOf("0019_lead_services.sql"));
  });
});

describe("comparação de schema (unidade)", () => {
  it("separa o que falta no banco (erro) do que só existe no banco (informação)", () => {
    const esperado = mapaDasLinhas([
      { tabela: "a", coluna: "id" },
      { tabela: "a", coluna: "nome" },
      { tabela: "b", coluna: "id" },
    ]);
    const banco = mapaDasLinhas([
      { tabela: "a", coluna: "id" },
      { tabela: "a", coluna: "extra" },
      { tabela: "c", coluna: "id" },
      { tabela: TABELA_CONTROLE, coluna: "arquivo" },
    ]);
    const r = compararSchema(esperado, banco);
    expect(r).toEqual({ tabelasFaltando: ["b"], colunasFaltando: ["a.nome"], tabelasSoNoBanco: ["c"], colunasSoNoBanco: ["a.extra"] });
    expect(conferenciaOk(r)).toBe(false);
    expect(relatorioLegivel(r)).toContain("DIVERGENTE");
  });

  it("o registro recusa nome de arquivo ou hash fora do formato", () => {
    expect(() => sqlDoRegistro("x'; DROP TABLE y; --", "0".repeat(64), "aplicada")).toThrow();
    expect(() => sqlDoRegistro("0001_a.sql", "nao-e-hash", "aplicada")).toThrow();
  });

  it("o bloco manual de arquivo com transação própria não abre uma segunda transação", () => {
    const bloco = blocoParaAplicarAMao("0165_dolores_aviso_fiscal.sql");
    expect(bloco.match(/^\s*BEGIN\s*;/gim)?.length).toBe(1);
    expect(bloco).toContain(`INSERT INTO "${TABELA_CONTROLE}"`);
    expect(blocoParaAplicarAMao("0180_controle_migracoes.sql").startsWith("BEGIN;")).toBe(true);
  });
});

describe("banco limpo a partir do repositório (PGlite)", () => {
  let pg: PGlite;
  let ex: Executor;
  let aplicadas: string[] = [];

  beforeAll(async () => {
    pg = new PGlite();
    ex = executorDe(pg);
    aplicadas = await aplicarPendentes(ex);
  }, 240_000);

  it("aplica todas as migrações, em ordem, sem erro, e registra cada uma", async () => {
    expect(aplicadas).toEqual(migracoesEmOrdem().map((m) => m.arquivo));
    const s = await situacao(ex);
    expect(s).toEqual({ pendentes: [], alteradas: [], desconhecidas: [] });
  });

  it("todas as tabelas e colunas do schema Drizzle existem no banco recriado", async () => {
    const r = compararSchema(await mapaDoSchemaDrizzle(), await lerSchemaDoBanco(ex));
    expect(r.tabelasFaltando, relatorioLegivel(r)).toEqual([]);
    expect(r.colunasFaltando, relatorioLegivel(r)).toEqual([]);
  });

  it("o CHECK dos tipos de aviso aceita 'limite_receita' e 'nota_fiscal' (0165b corrige a ordem 0164 × 0165)", async () => {
    const r = await pg.query<{ def: string }>(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'dolores_avisos_tipos_tipo_check'`,
    );
    expect(r.rows[0]?.def).toContain("limite_receita");
    expect(r.rows[0]?.def).toContain("nota_fiscal");
  });

  it("rodar de novo não aplica nada", async () => {
    expect(await aplicarPendentes(ex)).toEqual([]);
  });

  it("registrar as existentes num banco já completo não duplica nada", async () => {
    const ultima = migracoesEmOrdem().at(-1)!.arquivo;
    expect(await registrarExistentes(ex, ultima)).toEqual([]);
  });
});

describe("trava de segurança da aplicação", () => {
  it("recusa aplicar num banco com tabelas e sem controle (caso da produção antes do registro)", async () => {
    const pg = new PGlite();
    await pg.exec(`CREATE TABLE "users" ("id" serial PRIMARY KEY)`);
    await expect(aplicarPendentes(executorDe(pg))).rejects.toThrow(/controle está vazio/);
    await pg.close();
  });

  it("recusa também quando só a 0180 foi registrada à mão (controle com uma linha) e não executa a 0000", async () => {
    const pg = new PGlite();
    await pg.exec(`CREATE TABLE "users" ("id" serial PRIMARY KEY)`);
    await pg.exec(blocoParaAplicarAMao("0180_controle_migracoes.sql"));
    await expect(aplicarPendentes(executorDe(pg))).rejects.toThrow(/controle está vazio/);
    await pg.close();
  });

  it("recusa aplicar em lote uma migração inserida antes de outra já registrada", async () => {
    const pg = new PGlite();
    const ex = executorDe(pg);
    await aplicarPendentes(ex);
    await pg.exec(`DELETE FROM "${TABELA_CONTROLE}" WHERE "arquivo" = '0007b_regularizacao_tabelas_base.sql'`);
    await expect(aplicarPendentes(ex)).rejects.toThrow(/0007b_regularizacao_tabelas_base\.sql/);
    await pg.close();
  }, 240_000);
});
