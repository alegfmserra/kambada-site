import { describe, expect, it } from "vitest";
import { ehEdicaoLimitada } from "./edicaoLimitada";

describe("selo de edição limitada", () => {
  it("reconhece o nome com Edição Limitada, com ou sem acento e caixa", () => {
    expect(ehEdicaoLimitada("Ecobag de Natal Kambada, Edição Limitada")).toBe(true);
    expect(ehEdicaoLimitada("Ecobag de Natal EDICAO LIMITADA")).toBe(true);
    expect(ehEdicaoLimitada("ecobag natal edição  limitada")).toBe(true);
  });
  it("não marca peça comum", () => {
    expect(ehEdicaoLimitada("Ecobag Carcará")).toBe(false);
    expect(ehEdicaoLimitada("Matraca Kambada Play")).toBe(false);
  });
});
