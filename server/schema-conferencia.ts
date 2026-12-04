// EPIC-033 S-6 (E2, D1) — conferência do schema Drizzle contra um banco e ordem oficial das migrações.
// Só lida com NOMES de tabela, coluna e arquivo: nada aqui lê ou imprime dado de linha nenhuma.
// Usado por `scripts/conferir-schema.ts`, `scripts/migrar.ts` e pelo teste `server/schema-migracoes.test.ts`.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { is } from "drizzle-orm";
import { PgTable, getTableConfig } from "drizzle-orm/pg-core";

/** Tabela de controle das migrações aplicadas (criada pela `0180_controle_migracoes.sql`). */
export const TABELA_CONTROLE = "prospecta_migracoes";

/** tabela → conjunto de colunas. */
export type MapaSchema = Map<string, Set<string>>;

export type ResultadoConferencia = {
  /** Tabelas do schema Drizzle que não existem no banco (erro). */
  tabelasFaltando: string[];
  /** "tabela.coluna" do schema Drizzle que não existe no banco (erro). */
  colunasFaltando: string[];
  /** Tabelas que só existem no banco (informação: há tabelas acessadas só por SQL cru). */
  tabelasSoNoBanco: string[];
  /** "tabela.coluna" que só existe no banco (informação). */
  colunasSoNoBanco: string[];
};

export function raizDoRepositorio(): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
}

/** Arquivos `drizzle/schema*.ts` (todos, e não só os listados no drizzle.config.ts). */
export function arquivosDeSchema(raiz = raizDoRepositorio()): string[] {
  const pasta = path.join(raiz, "drizzle");
  return readdirSync(pasta)
    .filter((f) => /^schema.*\.ts$/.test(f))
    .sort()
    .map((f) => path.join(pasta, f));
}

/** Lê as tabelas e colunas declaradas nos módulos do schema Drizzle (só o schema `public`). */
export function mapaDosModulos(modulos: Record<string, unknown>[]): MapaSchema {
  const mapa: MapaSchema = new Map();
  for (const modulo of modulos) {
    for (const valor of Object.values(modulo)) {
      if (!is(valor, PgTable)) continue;
      const cfg = getTableConfig(valor);
      if (cfg.schema && cfg.schema !== "public") continue;
      const colunas = mapa.get(cfg.name) ?? new Set<string>();
      for (const c of cfg.columns) colunas.add(c.name);
      mapa.set(cfg.name, colunas);
    }
  }
  return mapa;
}

export async function mapaDoSchemaDrizzle(raiz = raizDoRepositorio()): Promise<MapaSchema> {
  const modulos: Record<string, unknown>[] = [];
  for (const arquivo of arquivosDeSchema(raiz)) modulos.push((await import(pathToFileURL(arquivo).href)) as Record<string, unknown>);
  return mapaDosModulos(modulos);
}

/** Consulta só nomes (tabela, coluna) das tabelas comuns do schema `public`. */
export const SQL_COLUNAS_DO_BANCO = `
  SELECT c.table_name AS tabela, c.column_name AS coluna
  FROM information_schema.columns c
  JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
  WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
  ORDER BY 1, 2`;

export function mapaDasLinhas(linhas: { tabela: string; coluna: string }[]): MapaSchema {
  const mapa: MapaSchema = new Map();
  for (const { tabela, coluna } of linhas) {
    const colunas = mapa.get(tabela) ?? new Set<string>();
    colunas.add(coluna);
    mapa.set(tabela, colunas);
  }
  return mapa;
}

export function compararSchema(esperado: MapaSchema, banco: MapaSchema, ignorarNoBanco: string[] = [TABELA_CONTROLE]): ResultadoConferencia {
  const r: ResultadoConferencia = { tabelasFaltando: [], colunasFaltando: [], tabelasSoNoBanco: [], colunasSoNoBanco: [] };
  esperado.forEach((colunas, tabela) => {
    const doBanco = banco.get(tabela);
    if (!doBanco) {
      r.tabelasFaltando.push(tabela);
      return;
    }
    colunas.forEach((c) => {
      if (!doBanco.has(c)) r.colunasFaltando.push(`${tabela}.${c}`);
    });
    doBanco.forEach((c) => {
      if (!colunas.has(c)) r.colunasSoNoBanco.push(`${tabela}.${c}`);
    });
  });
  banco.forEach((_colunas, tabela) => {
    if (!esperado.has(tabela) && !ignorarNoBanco.includes(tabela)) r.tabelasSoNoBanco.push(tabela);
  });
  for (const lista of Object.values(r)) lista.sort();
  return r;
}

export function conferenciaOk(r: ResultadoConferencia): boolean {
  return r.tabelasFaltando.length === 0 && r.colunasFaltando.length === 0;
}

export function relatorioLegivel(r: ResultadoConferencia): string {
  const linhas: string[] = [];
  const bloco = (titulo: string, itens: string[]) => {
    linhas.push(`${titulo}: ${itens.length}`);
    for (const i of itens) linhas.push(`  - ${i}`);
  };
  bloco("Tabelas do schema que faltam no banco (ERRO)", r.tabelasFaltando);
  bloco("Colunas do schema que faltam no banco (ERRO)", r.colunasFaltando);
  bloco("Tabelas só no banco (informação)", r.tabelasSoNoBanco);
  bloco("Colunas só no banco (informação)", r.colunasSoNoBanco);
  linhas.push(conferenciaOk(r) ? "Resultado: OK (nada do schema falta no banco)." : "Resultado: DIVERGENTE (há tabela/coluna do schema faltando no banco).");
  return linhas.join("\n");
}

// ---------- Ordem das migrações ----------

type EntradaJournal = { idx: number; version: string; when: number; tag: string; breakpoints: boolean };

export function lerJournal(raiz = raizDoRepositorio()): { entries: EntradaJournal[] } {
  return JSON.parse(readFileSync(path.join(raiz, "drizzle", "meta", "_journal.json"), "utf8"));
}

/** Arquivos `.sql` da pasta `drizzle/` (sem subpastas), em ordem alfabética. */
export function arquivosSqlDaPasta(raiz = raizDoRepositorio()): string[] {
  return readdirSync(path.join(raiz, "drizzle")).filter((f) => f.endsWith(".sql")).sort();
}

/**
 * Diferenças entre o journal e a pasta. O journal é a ordem oficial: todo `.sql` da pasta precisa estar nele, na mesma
 * ordem alfabética dos nomes, com `idx` sequencial e `when` crescente (o `drizzle-kit migrate` compara por `when`).
 */
export function problemasDoJournal(raiz = raizDoRepositorio()): string[] {
  const problemas: string[] = [];
  const entradas = lerJournal(raiz).entries;
  const doJournal = entradas.map((e) => `${e.tag}.sql`);
  const daPasta = arquivosSqlDaPasta(raiz);
  for (const f of daPasta) if (!doJournal.includes(f)) problemas.push(`arquivo fora do journal: ${f}`);
  for (const f of doJournal) if (!daPasta.includes(f)) problemas.push(`journal aponta arquivo inexistente: ${f}`);
  if (problemas.length === 0 && doJournal.join("|") !== daPasta.join("|")) problemas.push("a ordem do journal difere da ordem dos nomes dos arquivos");
  entradas.forEach((e, i) => {
    if (e.idx !== i) problemas.push(`idx fora de sequência em ${e.tag} (${e.idx}, esperado ${i})`);
    if (i > 0 && e.when <= entradas[i - 1].when) problemas.push(`when não cresce em ${e.tag}`);
  });
  return problemas;
}

/** Migrações na ordem oficial (a do journal), com o conteúdo e o sha256 de cada arquivo. */
export function migracoesEmOrdem(raiz = raizDoRepositorio()): { arquivo: string; sql: string; sha256: string }[] {
  return lerJournal(raiz).entries.map((e) => {
    const arquivo = `${e.tag}.sql`;
    const sql = readFileSync(path.join(raiz, "drizzle", arquivo), "utf8");
    return { arquivo, sql, sha256: createHash("sha256").update(sql).digest("hex") };
  });
}

/** SQL do registro de um arquivo na tabela de controle (idempotente). */
export function sqlDoRegistro(arquivo: string, sha256: string, modo: "aplicada" | "registrada"): string {
  if (!/^[0-9A-Za-z_.-]+$/.test(arquivo) || !/^[0-9a-f]{64}$/.test(sha256)) throw new Error("nome de arquivo ou hash inválido");
  return `INSERT INTO "${TABELA_CONTROLE}" ("arquivo", "sha256", "modo") VALUES ('${arquivo}', '${sha256}', '${modo}') ON CONFLICT ("arquivo") DO NOTHING;`;
}

// ---------- Aplicação controlada (scripts/migrar.ts) ----------

/** O mínimo de um cliente Postgres: PGlite no teste, Pool do Neon no script. */
export type Executor = {
  consultar<T extends Record<string, unknown>>(sql: string): Promise<T[]>;
  executar(sql: string): Promise<void>;
};

export const ARQUIVO_DO_CONTROLE = "0180_controle_migracoes.sql";

export async function lerSchemaDoBanco(ex: Executor): Promise<MapaSchema> {
  return mapaDasLinhas(await ex.consultar<{ tabela: string; coluna: string }>(SQL_COLUNAS_DO_BANCO));
}

async function existeTabela(ex: Executor, tabela: string): Promise<boolean> {
  const r = await ex.consultar<{ existe: boolean }>(`SELECT to_regclass('public.${tabela.replace(/[^a-z0-9_]/g, "")}') IS NOT NULL AS existe`);
  return r[0]?.existe === true;
}

/** Arquivos já registrados na tabela de controle (vazio se ela ainda não existe). */
export async function registradas(ex: Executor): Promise<Map<string, string>> {
  if (!(await existeTabela(ex, TABELA_CONTROLE))) return new Map();
  const linhas = await ex.consultar<{ arquivo: string; sha256: string }>(`SELECT "arquivo", "sha256" FROM "${TABELA_CONTROLE}"`);
  return new Map(linhas.map((l) => [l.arquivo, l.sha256]));
}

export type Situacao = {
  pendentes: string[];
  /** Registradas com hash diferente do arquivo atual (o arquivo foi editado depois de aplicado). */
  alteradas: string[];
  /** Registradas que não existem mais no journal. */
  desconhecidas: string[];
};

export async function situacao(ex: Executor, raiz = raizDoRepositorio()): Promise<Situacao> {
  const feitas = await registradas(ex);
  const todas = migracoesEmOrdem(raiz);
  const nomes = new Set(todas.map((m) => m.arquivo));
  return {
    pendentes: todas.filter((m) => !feitas.has(m.arquivo)).map((m) => m.arquivo),
    alteradas: todas.filter((m) => feitas.has(m.arquivo) && feitas.get(m.arquivo) !== m.sha256).map((m) => m.arquivo),
    desconhecidas: Array.from(feitas.keys()).filter((a) => !nomes.has(a)).sort(),
  };
}

/**
 * Aplica, em ordem, cada migração ainda não registrada: uma transação por arquivo, com o registro dentro dela.
 * Trava de segurança: num banco que já tem tabelas (ex.: produção) e controle vazio, recusa — primeiro conferir o
 * schema e registrar o que já está aplicado (`registrarExistentes`), senão rodaria de novo migrações antigas.
 */
export async function aplicarPendentes(ex: Executor, raiz = raizDoRepositorio()): Promise<string[]> {
  const feitas = await registradas(ex);
  const ordem = migracoesEmOrdem(raiz);
  // Trava pela PRIMEIRA migração e não pelo controle vazio: aplicar só a 0180 à mão (bloco do `--sql`) deixa o
  // controle com uma linha, e um teste de "vazio" deixaria o `--aplicar` reexecutar 0000…0179 num banco já pronto.
  if (!feitas.has(ordem[0].arquivo) && (await existeTabela(ex, "users"))) {
    throw new Error("banco já tem tabelas e o controle está vazio: rode a conferência e registre as migrações existentes antes de aplicar");
  }
  // Pendente antes de uma já registrada = arquivo inserido no meio da ordem: aplicar à mão, conferindo, e não em lote.
  const ultimaFeita = ordem.reduce((acc, m, i) => (feitas.has(m.arquivo) ? i : acc), -1);
  const buraco = ordem.slice(0, ultimaFeita + 1).filter((m) => !feitas.has(m.arquivo)).map((m) => m.arquivo);
  if (buraco.length > 0) {
    throw new Error(`há migrações pendentes antes da última registrada (${buraco.join(", ")}): confira e aplique à mão com --sql`);
  }
  const controle = readFileSync(path.join(raiz, "drizzle", ARQUIVO_DO_CONTROLE), "utf8");
  await ex.executar(controle);
  const aplicadas: string[] = [];
  for (const m of ordem) {
    if (feitas.has(m.arquivo)) continue;
    if (temTransacaoPropria(m.sql)) {
      // 0164 e 0165 já trazem BEGIN/COMMIT: roda o arquivo como está e registra logo depois (registro idempotente).
      await ex.executar(m.sql).catch((erro) => {
        throw new Error(`falhou em ${m.arquivo}: ${erro instanceof Error ? erro.message : String(erro)}`);
      });
      await ex.executar(sqlDoRegistro(m.arquivo, m.sha256, "aplicada"));
      aplicadas.push(m.arquivo);
      continue;
    }
    await ex.executar("BEGIN");
    try {
      await ex.executar(m.sql);
      await ex.executar(sqlDoRegistro(m.arquivo, m.sha256, "aplicada"));
      await ex.executar("COMMIT");
    } catch (erro) {
      await ex.executar("ROLLBACK").catch(() => undefined);
      throw new Error(`falhou em ${m.arquivo}: ${erro instanceof Error ? erro.message : String(erro)}`);
    }
    aplicadas.push(m.arquivo);
  }
  return aplicadas;
}

/**
 * Anota como "registrada" (sem executar) cada migração até `ate` (inclusive), para um banco cujo schema já foi
 * conferido. Só roda se a conferência não acusar tabela/coluna faltando.
 */
export async function registrarExistentes(ex: Executor, ate: string, raiz = raizDoRepositorio()): Promise<string[]> {
  const todas = migracoesEmOrdem(raiz);
  const fim = todas.findIndex((m) => m.arquivo === ate);
  if (fim < 0) throw new Error(`arquivo fora do journal: ${ate}`);
  if (!(await existeTabela(ex, TABELA_CONTROLE))) throw new Error(`a tabela ${TABELA_CONTROLE} não existe: aplique antes a ${ARQUIVO_DO_CONTROLE}`);
  const conferencia = compararSchema(await mapaDoSchemaDrizzle(raiz), await lerSchemaDoBanco(ex));
  if (!conferenciaOk(conferencia)) throw new Error("a conferência do schema acusou diferenças; corrija antes de registrar:\n" + relatorioLegivel(conferencia));
  const feitas = await registradas(ex);
  const novas = todas.slice(0, fim + 1).filter((m) => !feitas.has(m.arquivo));
  if (novas.length === 0) return [];
  await ex.executar(["BEGIN;", ...novas.map((m) => sqlDoRegistro(m.arquivo, m.sha256, "registrada")), "COMMIT;"].join("\n"));
  return novas.map((m) => m.arquivo);
}

/** O arquivo abre e fecha a própria transação (BEGIN; ... COMMIT; em linha própria). */
export function temTransacaoPropria(sql: string): boolean {
  return /^\s*BEGIN\s*;/im.test(sql) && /^\s*COMMIT\s*;/im.test(sql);
}

/** Bloco para colar no SQL do Neon: a migração e o registro dela na mesma transação. */
export function blocoParaAplicarAMao(arquivo: string, raiz = raizDoRepositorio()): string {
  const m = migracoesEmOrdem(raiz).find((x) => x.arquivo === arquivo);
  if (!m) throw new Error(`arquivo fora do journal: ${arquivo}`);
  const registro = sqlDoRegistro(m.arquivo, m.sha256, "aplicada");
  if (temTransacaoPropria(m.sql)) return [m.sql.trim(), registro].join("\n");
  return ["BEGIN;", m.sql.trim(), registro, "COMMIT;"].join("\n");
}
