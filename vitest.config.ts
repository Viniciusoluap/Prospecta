import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client/src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
    },
  },
  root: path.resolve(import.meta.dirname),
  test: {
    environment: "node",
    include: ["server/**/*.test.ts", "server/**/*.spec.ts"],
    // EPIC-033 S-5: o termo de consentimento é exigido no servidor em toda rota logada. As suítes que não montam a tabela
    // do termo rodam com ele dado como aceito; os testes do termo (consentimento*.test.ts, auditoria-seguranca-s5) apagam.
    env: { PROSPECTA_TESTE_TERMO_ACEITO: "1" },
  },
});
