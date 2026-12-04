/**
 * EPIC-033 S-7b — o chat do portal e o da ficha do lead abrem na mensagem mais recente (achado do teste em tela da S-7).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { novaRolagem, type Estado } from "../client/src/hooks/useRolarChatAoFim";

const vazio: Estado = { primeiroId: null, ultimoId: null, alturaAntes: 0, topoAntes: 0 };
const caixa = (scrollHeight: number, scrollTop = 0, clientHeight = 400) => ({ scrollHeight, scrollTop, clientHeight });

describe("S-7b — rolagem do chat", () => {
  it("primeira carga abre no fim da conversa", () => {
    expect(novaRolagem(vazio, 1, 100, caixa(5000))).toBe(4600);
  });

  it("conversa vazia não mexe", () => {
    expect(novaRolagem(vazio, null, null, caixa(0))).toBeNull();
  });

  it("mensagem nova com a pessoa no fim: acompanha", () => {
    const antes: Estado = { primeiroId: 1, ultimoId: 100, alturaAntes: 5000, topoAntes: 4600 };
    expect(novaRolagem(antes, 1, 101, caixa(5080, 4600))).toBe(4680);
  });

  it("mensagem nova com a pessoa lendo o histórico: não arranca dela", () => {
    const antes: Estado = { primeiroId: 1, ultimoId: 100, alturaAntes: 5000, topoAntes: 1000 };
    expect(novaRolagem(antes, 1, 101, caixa(5080, 1000))).toBeNull();
  });

  it("quem acabou de enviar vai até a própria mensagem, mesmo lendo o histórico", () => {
    const antes: Estado = { primeiroId: 1, ultimoId: 100, alturaAntes: 5000, topoAntes: 1000 };
    expect(novaRolagem(antes, 1, 101, caixa(5080, 1000), true)).toBe(4680);
  });

  it("'Carregar anteriores' mantém na tela a mesma mensagem (não pula para o fim nem para o topo)", () => {
    const antes: Estado = { primeiroId: 51, ultimoId: 150, alturaAntes: 5000, topoAntes: 0 };
    expect(novaRolagem(antes, 1, 150, caixa(9000, 0))).toBe(4000);
  });

  it("as duas telas usam a rolagem e o envio leva ao fim", () => {
    for (const p of ["client/src/pages/Portal.tsx", "client/src/components/admin/AdminPortalLeadPanel.tsx"]) {
      const tela = readFileSync(p, "utf8");
      expect(tela).toContain("useRolarChatAoFim(chat.mensagens");
      expect(tela).toMatch(/ref=\{rolagemChat\.ref\} onScroll=\{rolagemChat\.aoRolar\}/);
      expect(tela).toContain("rolagemChat.forcarFim()");
      expect(tela).toContain("rolagemChat.cancelarFim()");
    }
  });
});
