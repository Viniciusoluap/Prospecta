// EPIC-034 C-2: a Content-Security-Policy aplicada (vercel.json) não tem 'unsafe-eval'. O zod 4 decide no momento em
// que cada z.object() é CRIADO se tenta compilar o validador com `new Function` — e essa tentativa gera uma violação
// de CSP (inofensiva, mas suja o console). Por isso este módulo precisa ser o PRIMEIRO import de main.tsx: os módulos
// do app criam esquemas ao serem carregados. A validação continua igual, só sem a compilação JIT.
import { z } from "zod";

z.config({ jitless: true });
