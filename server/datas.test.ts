import { describe, expect, it } from "vitest";
import {
  anoMesImperatriz,
  campoDataHoraImperatriz,
  campoDataHoraLocal,
  campoDataSemFuso,
  dataSemFusoParaGravar,
  diaImperatriz,
  diaSemFuso,
  fimDoDiaImperatriz,
  formatarDataHoraImperatriz,
  formatarDiaImperatriz,
  formatarDiaSemFuso,
  hojeImperatriz,
  inicioDoAnoImperatriz,
  inicioDoDiaImperatriz,
  inicioDoMesImperatriz,
  instanteDeCampoDataHora,
  prazoVencido,
  somarDias,
} from "@shared/datas";

// EPIC-033 S-3. Rodar com TZ=UTC (servidor) e TZ=America/Fortaleza (navegador): o resultado tem de ser o mesmo.
// 21h30 de 10/12 em Imperatriz = 00h30 UTC de 11/12.
const NOITE = new Date("2026-12-11T00:30:00Z");
const MANHA = new Date("2026-12-10T11:00:00Z"); // 08:00 em Imperatriz

describe("data só dia", () => {
  it("lê no mesmo dia os três formatos já gravados (00:00Z, 12:00Z e 15:00Z)", () => {
    for (const iso of ["2026-12-10T00:00:00Z", "2026-12-10T12:00:00Z", "2026-12-10T15:00:00Z"]) {
      expect(diaSemFuso(new Date(iso))).toBe("2026-12-10");
      expect(diaSemFuso(iso)).toBe("2026-12-10");
      expect(formatarDiaSemFuso(iso)).toBe("10/12/2026");
    }
  });
  it("mantém texto AAAA-MM-DD e recusa dia impossível", () => {
    expect(diaSemFuso("2026-12-10")).toBe("2026-12-10");
    expect(diaSemFuso("2026-02-30")).toBeNull();
    expect(diaSemFuso("")).toBeNull();
    expect(diaSemFuso(null)).toBeNull();
    expect(diaSemFuso("lixo")).toBeNull();
    expect(diaSemFuso("10/12/2026")).toBeNull(); // não vira 12 de outubro
    expect(formatarDiaSemFuso(null, "—")).toBe("—");
  });
  it("grava ao meio-dia UTC, que continua no mesmo dia no fuso do navegador", () => {
    const d = dataSemFusoParaGravar("2026-12-10")!;
    expect(d.toISOString()).toBe("2026-12-10T12:00:00.000Z");
    expect(campoDataSemFuso(d)).toBe("2026-12-10");
    // exibição antiga, no fuso de Imperatriz: 09:00 do mesmo dia
    expect(d.toLocaleDateString("pt-BR", { timeZone: "America/Araguaina" })).toBe("10/12/2026");
    expect(dataSemFusoParaGravar("")).toBeNull();
    expect(dataSemFusoParaGravar("2026-13-01")).toBeNull();
    expect(campoDataSemFuso(null)).toBe("");
  });
  it("vencido só a partir do dia seguinte ao prazo, inclusive às 21h30", () => {
    expect(prazoVencido("2026-12-10", MANHA)).toBe(false);
    expect(prazoVencido(new Date("2026-12-10T00:00:00Z"), MANHA)).toBe(false);
    expect(prazoVencido(new Date("2026-12-10T12:00:00Z"), NOITE)).toBe(false); // ainda é dia 10 em Imperatriz
    expect(prazoVencido("2026-12-09", MANHA)).toBe(true);
    expect(prazoVencido("2026-12-10", new Date("2026-12-11T03:00:00Z"))).toBe(true); // 00:00 do dia 11
    expect(prazoVencido(null, MANHA)).toBe(false);
  });
});

describe("instante em Imperatriz", () => {
  it("hoje às 21h30 continua sendo hoje (não amanhã)", () => {
    expect(hojeImperatriz(NOITE)).toBe("2026-12-10");
    expect(NOITE.toISOString().slice(0, 10)).toBe("2026-12-11"); // o erro antigo
    expect(hojeImperatriz(MANHA)).toBe("2026-12-10");
    expect(diaImperatriz(NOITE)).toBe("2026-12-10");
    expect(diaImperatriz("2026-12-10")).toBe("2026-12-10");
    expect(diaImperatriz(null)).toBeNull();
  });
  it("início e fim do dia local", () => {
    expect(inicioDoDiaImperatriz("2026-12-10").toISOString()).toBe("2026-12-10T03:00:00.000Z");
    expect(fimDoDiaImperatriz("2026-12-10").toISOString()).toBe("2026-12-11T02:59:59.999Z");
    expect(() => inicioDoDiaImperatriz("10/12/2026")).toThrow();
  });
  it("início do mês e do ano local (virada de ano)", () => {
    expect(inicioDoMesImperatriz(2026, 12).toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(inicioDoMesImperatriz(2027, 0).toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(inicioDoAnoImperatriz(2027).toISOString()).toBe("2027-01-01T03:00:00.000Z");
    // 31/12 às 21h30 em Imperatriz ainda é dezembro
    expect(anoMesImperatriz(new Date("2027-01-01T00:30:00Z"))).toEqual({ ano: 2026, mes: 12 });
  });
  it("somar dias", () => {
    expect(somarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(somarDias("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("campo datetime-local ida e volta sem perder nem somar horas", () => {
    const gravado = new Date("2026-12-03T17:00:00Z"); // 14:00 em Imperatriz
    expect(campoDataHoraImperatriz(gravado)).toBe("2026-12-03T14:00");
    expect(instanteDeCampoDataHora("2026-12-03T14:00")!.toISOString()).toBe("2026-12-03T17:00:00.000Z");
    expect(instanteDeCampoDataHora(campoDataHoraImperatriz(gravado))!.getTime()).toBe(gravado.getTime());
    // 22:00 de 10/12 não vira 11/12 01:00
    expect(campoDataHoraImperatriz(new Date("2026-12-11T01:00:00Z"))).toBe("2026-12-10T22:00");
    expect(campoDataHoraImperatriz(null)).toBe("");
  });
  it("texto com fuso é respeitado; vazio vira null; lixo lança erro", () => {
    expect(instanteDeCampoDataHora("2026-12-03T17:00:00.000Z")!.toISOString()).toBe("2026-12-03T17:00:00.000Z");
    expect(instanteDeCampoDataHora("2026-12-03T14:00:00-03:00")!.toISOString()).toBe("2026-12-03T17:00:00.000Z");
    expect(instanteDeCampoDataHora("")).toBeNull();
    expect(instanteDeCampoDataHora(null)).toBeNull();
    expect(() => instanteDeCampoDataHora("2026-12-03T25:00")).toThrow();
    expect(() => instanteDeCampoDataHora("amanhã")).toThrow();
  });
  it("formata no relógio de Imperatriz", () => {
    expect(formatarDataHoraImperatriz(NOITE)).toBe("10/12/2026 21:30");
    expect(formatarDiaImperatriz(NOITE)).toBe("10/12/2026");
    expect(formatarDataHoraImperatriz(null, "—")).toBe("—");
  });
});

describe("campo no fuso do navegador (antigo localDate)", () => {
  it("ida e volta com new Date(campo) no mesmo fuso do processo", () => {
    const d = new Date("2026-12-03T17:00:00Z");
    expect(new Date(campoDataHoraLocal(d)).getTime()).toBe(d.getTime());
    expect(campoDataHoraLocal(null)).toBe("");
    expect(campoDataHoraLocal("lixo")).toBe("");
  });
});
