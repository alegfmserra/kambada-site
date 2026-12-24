import { afterEach, describe, expect, it, vi } from "vitest";
import { LINK_2027, campanha2027NoAr, maiorDesconto2027 } from "./kambada2027";

const responder = (corpo: unknown, status = 200) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(corpo), { status })));

describe("pop-up do cupom 2027 de Kambada", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("fica no ar de 23/12 a 03/01, inclusive nas pontas", () => {
    expect(["2026-12-22", "2026-12-23", "2027-01-03", "2027-01-04"].map(campanha2027NoAr)).toEqual([false, true, true, false]);
  });
  it("leva à loja com o marcador da campanha", () => {
    expect(LINK_2027).toContain("utm_campaign=2027-de-kambada");
  });
  it("anuncia o maior desconto que o servidor informa", async () => {
    responder({ ok: true, disponivel: true, percentual: 40 });
    expect(await maiorDesconto2027()).toBe(40);
  });
  it("não anuncia com cupom indisponível nem com falha do servidor", async () => {
    responder({ ok: true, disponivel: false, percentual: 0 });
    expect(await maiorDesconto2027()).toBe(0);
    responder({}, 500);
    expect(await maiorDesconto2027()).toBe(0);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("sem rede"))));
    expect(await maiorDesconto2027()).toBe(0);
  });
});
