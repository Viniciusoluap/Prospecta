// EPIC-033 S-4: banco em memória (PGlite) com as tabelas pedidas, geradas do próprio drizzle/schema.ts (mesmo padrão de
// __fixtures__/central-vendas/banco.ts). Só dados sintéticos; nada aqui toca banco real.
import { createRequire } from "node:module";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "../../drizzle/schema.js";

const cache = new Map<string, string>();

async function ddlDas(tabelas: string[]): Promise<string> {
  const chave = tabelas.slice().sort().join(",");
  const pronto = cache.get(chave);
  if (pronto) return pronto;
  const { generateDrizzleJson, generateMigration } = createRequire(import.meta.url)("drizzle-kit/api");
  const escolhidas: Record<string, unknown> = {};
  for (const [nome, valor] of Object.entries(schema)) if (tabelas.includes(nome) || nome.endsWith("Enum")) escolhidas[nome] = valor;
  const ddl = ((await generateMigration(generateDrizzleJson({}), generateDrizzleJson(escolhidas))) as string[]).join(";\n");
  cache.set(chave, ddl);
  return ddl;
}

export async function criarBancoS4(tabelas: string[]) {
  const pg = new PGlite();
  await pg.exec(await ddlDas(tabelas));
  return { pg, db: drizzle(pg) };
}
