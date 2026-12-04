// EPIC-033 S-6 — cliente mínimo (Pool do Neon por WebSocket) para os scripts de migração e conferência.
// Lê DATABASE_URL do ambiente; nunca imprime a URL nem dados de linha.
import { Pool, neonConfig } from "@neondatabase/serverless";
import type { Executor } from "../server/schema-conferencia";

export async function abrirExecutor(): Promise<{ ex: Executor; fechar: () => Promise<void> }> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL não definida.");
    process.exit(2);
  }
  neonConfig.webSocketConstructor = globalThis.WebSocket;
  const pool = new Pool({ connectionString: url, max: 1 });
  const cliente = await pool.connect();
  const ex: Executor = {
    consultar: async <T extends Record<string, unknown>>(sql: string) => (await cliente.query(sql)).rows as T[],
    executar: async (sql: string) => {
      await cliente.query(sql);
    },
  };
  return {
    ex,
    fechar: async () => {
      cliente.release();
      await pool.end();
    },
  };
}
