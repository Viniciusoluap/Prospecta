// EPIC-033 S-6b (E3) — situação real de uma maquete "em_leitura" (função pura, sem banco).
// Produção: a maquete 14 ficou "Lendo o projeto" de 20/11 a 04/12 porque a leitura só anda com a página aberta.
import { describe, expect, it } from "vitest";
import { PRAZO_LEITURA_PARADA_MS, PRAZO_MAXIMO_LOTE_MS, leituraVazia, situacaoDaLeitura, type EstadoLeitura, type PassoLeitura } from "../shared/maquete-3d/regras.js";

const AGORA = Date.parse("2026-12-04T12:00:00Z");
const ha = (ms: number) => new Date(AGORA - ms).toISOString();
const estado = (...passos: Partial<PassoLeitura>[]): EstadoLeitura => ({
  ...leituraVazia(),
  passos: passos.map((p, i) => ({ chave: `p${i}`, tipo: "prancha", rotulo: `Passo ${i}`, estado: "pendente", ...p })) as PassoLeitura[],
});

describe("situacaoDaLeitura", () => {
  it("andando há pouco: lendo o projeto", () => {
    expect(situacaoDaLeitura(estado({ estado: "feito" }, {}), ha(60_000), AGORA)).toEqual({ codigo: "lendo", rotulo: "Lendo o projeto", aviso: null });
  });

  it("sem gravação há mais de 30 min (página fechada): leitura parada, com o botão a usar", () => {
    const s = situacaoDaLeitura(estado({ estado: "feito" }, {}), ha(PRAZO_LEITURA_PARADA_MS + 1), AGORA);
    expect(s).toMatchObject({ codigo: "parada", rotulo: "Leitura parada" });
    expect(s.aviso).toContain("Continuar leitura");
    expect(situacaoDaLeitura(estado({}), null, AGORA).codigo).toBe("parada");
  });

  it("passo com erro: parada com erro, mesmo recente", () => {
    const s = situacaoDaLeitura(estado({ estado: "feito" }, { estado: "erro", erro: "falhou" }), ha(1_000), AGORA);
    expect(s).toMatchObject({ codigo: "erro", rotulo: "Leitura parada (erro)" });
    expect(s.aviso).toContain("Tentar de novo este passo");
  });

  it("esperando a pessoa: chave da IA ou confirmação do custo", () => {
    expect(situacaoDaLeitura(estado({ tipo: "prancha_ia", estado: "aguardando", aguardando: "chave" }), ha(1_000), AGORA).rotulo).toBe("Aguardando a chave da IA");
    expect(situacaoDaLeitura(estado({ tipo: "prancha_ia", estado: "aguardando", aguardando: "confirmacao" }), ha(1_000), AGORA).rotulo).toBe("Aguardando confirmação da IA");
  });

  it("prancha na IA: lendo; sem ninguém olhando, pede para abrir; passado o prazo do lote, sem retorno", () => {
    const comLote = (enviadoEm: string) => estado({ tipo: "prancha_ia", estado: "executando", lote: { id: "msgbatch_1", pedido: "x", situacao: "em_andamento", enviadoEm } });
    expect(situacaoDaLeitura(comLote(ha(60_000)), ha(5_000), AGORA)).toEqual({ codigo: "na_ia", rotulo: "Lendo pela IA", aviso: null });
    expect(situacaoDaLeitura(comLote(ha(3 * 3600_000)), ha(3 * 3600_000), AGORA)).toMatchObject({ codigo: "na_ia", rotulo: "Na IA — abrir para conferir" });
    const vencido = situacaoDaLeitura(comLote(ha(PRAZO_MAXIMO_LOTE_MS + 1)), ha(5_000), AGORA);
    expect(vencido.codigo).toBe("sem_retorno");
    expect(vencido.aviso).toContain("sem cobrança");
  });

  it("nada de dado pessoal no texto: só o estado dos passos", () => {
    const s = situacaoDaLeitura(estado({ estado: "erro", erro: "Cliente Fulano CPF 123.456.789-00" }), ha(1_000), AGORA);
    expect(JSON.stringify(s)).not.toMatch(/Fulano|123\.456/);
  });
});
