import { describe, expect, it } from "vitest";
import { INTERVALO_MINIMO_MS, QUEDA_PASSAGEIRA, atualizar, devePedirAviso } from "./falhasSeguidas";

const H = 3_600_000;

describe("alerta só após falhas seguidas", () => {
  it("a primeira falha não avisa; a segunda, seis horas depois, avisa", () => {
    const a = atualizar(undefined, true, 0);
    expect(a.falhas).toBe(1);
    expect(devePedirAviso(a)).toBe(false);
    const b = atualizar(a, true, 6 * H);
    expect(b.falhas).toBe(2);
    expect(devePedirAviso(b)).toBe(true);
  });
  it("uma checagem que passa zera a conta", () => {
    const a = atualizar(undefined, true, 0);
    const ok = atualizar(a, false, 6 * H);
    expect(ok.falhas).toBe(0);
    expect(devePedirAviso(atualizar(ok, true, 12 * H))).toBe(false);
  });
  it("rodadas coladas (timer interno e cron) contam como uma só", () => {
    const a = atualizar(undefined, true, 0);
    const colada = atualizar(a, true, INTERVALO_MINIMO_MS - 1);
    expect(colada.falhas).toBe(1);
    expect(devePedirAviso(colada)).toBe(false);
    expect(atualizar(a, true, INTERVALO_MINIMO_MS).falhas).toBe(2);
  });
  it("separa queda passageira de erro que pede ação na hora", () => {
    for (const t of ["Connection closed unexpectedly", "sem resposta do Melhor Envio em duas tentativas", "HTTP 503 do Melhor Envio", "connect ETIMEDOUT 1.2.3.4:465"]) expect(QUEDA_PASSAGEIRA.test(t)).toBe(true);
    for (const t of ["Invalid login: 535 Authentication failed", "HTTP 401 do Melhor Envio", "variáveis ausentes"]) expect(QUEDA_PASSAGEIRA.test(t)).toBe(false);
  });
});
