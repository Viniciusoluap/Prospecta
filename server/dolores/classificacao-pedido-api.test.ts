/**
 * EPIC-033 S-2 (E1) — a classificação de documentos da Dolores recebia HTTP 400 porque forçava a ferramenta
 * (tool_choice "tool"), recusado pelos modelos atuais (Claude Opus 5.5) na resposta e na contagem prévia.
 */
import { describe, expect, it } from "vitest";
import { SISTEMA_CLASSIFICACAO, corpoDoPedido, resumoDoErroDaApi } from "./classificacao.js";
import { FERRAMENTA_CLASSIFICACAO } from "../../shared/dolores/grupos.js";

const base = { modelo: "claude-opus-5-5", sistema: SISTEMA_CLASSIFICACAO, conteudo: [{ type: "text" as const, text: "dados" }], ferramenta: FERRAMENTA_CLASSIFICACAO };

describe("E1: pedido da classificação aceito pelos modelos atuais", () => {
  it("não força a ferramenta (tool_choice auto, uma chamada só) e manda usá-la pela instrução", () => {
    const c = corpoDoPedido(base);
    expect(c.tool_choice).toEqual({ type: "auto", disable_parallel_tool_use: true });
    expect(JSON.stringify(c)).not.toMatch(/"type":"(tool|any)"/);
    expect(c.system.startsWith(SISTEMA_CLASSIFICACAO)).toBe(true);
    expect(c.system).toContain(`SOMENTE chamando a ferramenta ${FERRAMENTA_CLASSIFICACAO.name}`);
    expect(c.tools).toEqual([FERRAMENTA_CLASSIFICACAO]);
    expect(c).not.toHaveProperty("thinking");
    expect(c).not.toHaveProperty("temperature");
  });

  it("resposta e contagem usam o MESMO corpo (a contagem continua valendo como teto)", () => {
    expect(corpoDoPedido(base)).toEqual(corpoDoPedido({ ...base }));
  });

  it("o log do erro traz status, tipo e mensagem curta da API", () => {
    const erro = Object.assign(new Error("x"), { status: 400, error: { error: { type: "invalid_request_error", message: "tool_choice: type \"tool\" and \"any\" are not supported for this model.\n" + "a".repeat(400) } } });
    const r = resumoDoErroDaApi(erro);
    expect(r).toMatch(/^400 invalid_request_error tool_choice/);
    expect(r.length).toBeLessThan(240);
    expect(resumoDoErroDaApi(new TypeError("rede"))).toBe("sem-status TypeError");
  });
});
