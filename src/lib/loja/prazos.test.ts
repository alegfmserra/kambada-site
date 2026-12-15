import { describe, expect, it } from "vitest";
import { formatarPrazo, prazoDeProducao, textoDeProducao } from "./prazos";

describe("prazo de produção", () => {
  it("placa e mandala levam 4 a 10 dias; matraca, 3 a 7", () => {
    expect(prazoDeProducao({ nome: "Placa de Madeira Retangular" })).toEqual({ min: 4, max: 10 });
    expect(prazoDeProducao({ nome: "Mandala Modelos Diversos" })).toEqual({ min: 4, max: 10 });
    expect(prazoDeProducao({ nome: "Matraca Kambada Grande com Suporte" })).toEqual({ min: 3, max: 7 });
    expect(textoDeProducao({ nome: "Placa de Madeira Redonda" })).toContain("de 4 a 10 dias");
  });

  it("camisa estampada em DTF sob pedido fica pronta em 2 dias", () => {
    const texto = textoDeProducao({ nome: "Camisa Eco da Ilha" });
    expect(texto).toContain("DTF");
    expect(texto).toContain("pronta em 2 dias");
    expect(formatarPrazo({ min: 3, max: 7 })).toBe("3 a 7 dias");
    expect(formatarPrazo({ min: 1, max: 1 })).toBe("1 dia");
  });
});
