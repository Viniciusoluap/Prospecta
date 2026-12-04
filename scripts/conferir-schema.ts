// EPIC-033 S-6 (E2) — conferência automática do schema Drizzle contra um banco.
//
//   DATABASE_URL=... npx tsx scripts/conferir-schema.ts      → confere o banco indicado (só SELECT em information_schema
//                                                              e na tabela de controle; não altera nada)
//   npx tsx scripts/conferir-schema.ts --repositorio          → recria o banco num PGlite em memória só com as migrações
//                                                              do repositório e confere (prova do D1, sem banco externo)
//
// Saída: só nomes de tabela, coluna e arquivo. Código de saída 1 se faltar tabela/coluna do schema no banco ou se o
// journal não bater com a pasta drizzle/.
import { PGlite } from "@electric-sql/pglite";
import {
  aplicarPendentes,
  compararSchema,
  conferenciaOk,
  lerSchemaDoBanco,
  mapaDoSchemaDrizzle,
  problemasDoJournal,
  relatorioLegivel,
  situacao,
  type Executor,
} from "../server/schema-conferencia";
import { abrirExecutor } from "./executor-neon";

async function main() {
  const problemas = problemasDoJournal();
  console.log(`Journal × pasta drizzle/: ${problemas.length === 0 ? "OK" : "DIVERGENTE"}`);
  for (const p of problemas) console.log(`  - ${p}`);

  let ex: Executor;
  let fechar = async () => {};
  if (process.argv.includes("--repositorio")) {
    const pg = new PGlite();
    ex = {
      consultar: async <T extends Record<string, unknown>>(sql: string) => (await pg.query<T>(sql)).rows,
      executar: async (sql: string) => {
        await pg.exec(sql);
      },
    };
    const aplicadas = await aplicarPendentes(ex);
    console.log(`Banco limpo (PGlite): ${aplicadas.length} migrações aplicadas em ordem, sem erro.`);
    fechar = () => pg.close();
  } else {
    ({ ex, fechar } = await abrirExecutor());
  }

  try {
    const r = compararSchema(await mapaDoSchemaDrizzle(), await lerSchemaDoBanco(ex));
    console.log(relatorioLegivel(r));
    const s = await situacao(ex);
    console.log(`Controle de migrações: ${s.pendentes.length} não registradas, ${s.alteradas.length} alteradas depois de aplicadas, ${s.desconhecidas.length} registradas fora do journal.`);
    for (const a of s.alteradas) console.log(`  - alterada: ${a}`);
    for (const a of s.desconhecidas) console.log(`  - fora do journal: ${a}`);
    if (s.pendentes.length > 0 && s.pendentes.length <= 20) for (const a of s.pendentes) console.log(`  - não registrada: ${a}`);
    process.exitCode = conferenciaOk(r) && problemas.length === 0 ? 0 : 1;
  } finally {
    await fechar();
  }
}

main().catch((erro) => {
  console.error(erro instanceof Error ? erro.message : String(erro));
  process.exit(1);
});
