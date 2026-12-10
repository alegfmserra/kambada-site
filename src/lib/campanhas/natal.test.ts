import { describe, expect, it } from "vitest";
import { NATAL, natalNoAr } from "./natal";

describe("pop-up da ecobag de Natal", () => {
  it("fica no ar de 10 a 24/12, inclusive nas pontas", () => {
    expect(natalNoAr("2026-12-09")).toBe(false);
    expect(natalNoAr("2026-12-10")).toBe(true);
    expect(natalNoAr("2026-12-24")).toBe(true);
    expect(natalNoAr("2026-12-25")).toBe(false);
  });
  it("leva à página da peça com o marcador da campanha", () => {
    expect(NATAL.href).toContain(String(NATAL.idBling));
    expect(NATAL.href).toContain("utm_campaign=ecobag-natal-2026");
    expect(NATAL.foto).toContain(String(NATAL.idBling));
  });
});
