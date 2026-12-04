// EPIC-033 S-6 (E2) — aplicação controlada das migrações de drizzle/ (substitui o `drizzle-kit migrate`, cujo controle
// `drizzle.__drizzle_migrations` parou em 13/10/2026). Ordem oficial: drizzle/meta/_journal.json.
//
//   npx tsx scripts/migrar.ts --sql 0181_x.sql           → imprime o bloco (migração + registro na mesma transação)
//                                                          para colar no SQL do Neon. Não conecta em banco nenhum.
//   DATABASE_URL=... npx tsx scripts/migrar.ts            → só mostra a situação (pendentes, alteradas). Não altera nada.
//   DATABASE_URL=... npx tsx scripts/migrar.ts --aplicar  → aplica as pendentes, uma transação por arquivo, e registra.
//                                                          Recusa banco com tabelas e controle vazio (produção antes
//                                                          do registro inicial).
//   DATABASE_URL=... npx tsx scripts/migrar.ts --registrar-existentes 0180_controle_migracoes.sql
//                                                        → anota como "registrada", sem executar, tudo até o arquivo
//                                                          indicado; só roda se a conferência do schema estiver OK.
import { blocoParaAplicarAMao, aplicarPendentes, registrarExistentes, situacao } from "../server/schema-conferencia";
import { abrirExecutor } from "./executor-neon";

function valorDe(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const arquivoSql = valorDe("--sql");
  if (arquivoSql) {
    console.log(blocoParaAplicarAMao(arquivoSql));
    return;
  }
  const { ex, fechar } = await abrirExecutor();
  try {
    const ate = valorDe("--registrar-existentes");
    if (ate) {
      const novas = await registrarExistentes(ex, ate);
      console.log(`Registradas sem executar: ${novas.length}.`);
      return;
    }
    if (process.argv.includes("--aplicar")) {
      const aplicadas = await aplicarPendentes(ex);
      console.log(`Aplicadas: ${aplicadas.length}.`);
      for (const a of aplicadas) console.log(`  - ${a}`);
      return;
    }
    const s = await situacao(ex);
    console.log(`Pendentes: ${s.pendentes.length}. Alteradas depois de aplicadas: ${s.alteradas.length}. Fora do journal: ${s.desconhecidas.length}.`);
    for (const a of s.pendentes) console.log(`  - pendente: ${a}`);
    for (const a of s.alteradas) console.log(`  - alterada: ${a}`);
    for (const a of s.desconhecidas) console.log(`  - fora do journal: ${a}`);
  } finally {
    await fechar();
  }
}

main().catch((erro) => {
  console.error(erro instanceof Error ? erro.message : String(erro));
  process.exit(1);
});
