import { describe, expect, it } from "vitest";
import type { RegistroPedido } from "../pedidos/registro";
import { avaliarCupom, cupomDaCampanha2027, type Cupom } from "./cupons";
import {
  faixaDaLinha,
  montarCarga,
  PERCENTUAIS_PADRAO,
  percentualDaPeca,
  problemaDaFaixa,
  tetoEmPercentual,
  type TabelaFaixas,
} from "./faixas";

// Números de exemplo (não são os da loja: o teto real só existe no servidor).
const tabela: TabelaFaixas = {
  percentuais: { ...PERCENTUAIS_PADRAO },
  produtos: {
    "1": { faixa: "QUEIMA", teto: 50 },
    "2": { faixa: "LENTO", teto: 50 },
    "3": { faixa: "GIRANDO", teto: 50 },
    "4": { faixa: "FORA", teto: 50 },
    "5": { faixa: "QUEIMA", teto: 30 },
    "6": { faixa: "QUEIMA", teto: null },
  },
};

describe("faixas de desconto", () => {
  it("dá o percentual da faixa: 40, 20, 10, 0", () => {
    expect([1, 2, 3, 4].map((id) => percentualDaPeca(tabela, id))).toEqual([40, 20, 10, 0]);
  });
  it("produto fora da tabela ou sem ID não tem desconto", () => {
    expect(percentualDaPeca(tabela, 999)).toBe(0);
    expect(percentualDaPeca(tabela, undefined)).toBe(0);
  });
  it("nunca passa do teto; sem custo cadastrado vale o percentual da faixa", () => {
    expect(percentualDaPeca(tabela, 5)).toBe(30);
    expect(percentualDaPeca(tabela, 6)).toBe(40);
  });
  it("recusa faixa acima do teto; peça sem custo aceita qualquer faixa", () => {
    expect(problemaDaFaixa(tabela, "QUEIMA", 30)).toMatch(/teto de 30%/);
    expect(problemaDaFaixa(tabela, "LENTO", null)).toBeNull();
    expect(problemaDaFaixa(tabela, "QUEIMA", null)).toBeNull();
    expect(problemaDaFaixa(tabela, "FORA", null)).toBeNull();
    expect(problemaDaFaixa(tabela, "QUEIMA", 40)).toBeNull();
  });
  it("teto da planilha vira % inteiro arredondado para baixo", () => {
    expect(tetoEmPercentual(0.4495)).toBe(44);
    expect(tetoEmPercentual(0.4)).toBe(40);
    expect(tetoEmPercentual("")).toBeNull();
    expect(tetoEmPercentual(undefined)).toBeNull();
  });
  it("faixa da linha: decidido manda; senão a sugerida; Avaliar = FORA", () => {
    const p = PERCENTUAIS_PADRAO;
    expect(faixaDaLinha({ nome: "x", teto: 0.5, sugerida: "QUEIMA", decidido: 0.2 }, p)).toBe("LENTO");
    expect(faixaDaLinha({ nome: "x", teto: 0.5, sugerida: "QUEIMA", decidido: 0 }, p)).toBe("FORA");
    expect(faixaDaLinha({ nome: "x", teto: 0.5, sugerida: "GIRANDO", decidido: undefined }, p)).toBe("GIRANDO");
    expect(faixaDaLinha({ nome: "x", teto: 0.5, sugerida: "Avaliar (estoque subiu)", decidido: undefined }, p)).toBe("FORA");
    expect(faixaDaLinha({ nome: "x", teto: 0.5, sugerida: "Fora: lançamento recente", decidido: undefined }, p)).toBe("FORA");
  });
  it("carga casa pelo nome (sem acento/caixa) e rebaixa quem passa do teto", () => {
    const carga = montarCarga(
      [
        { nome: "Camisa Exemplo Antiga", teto: 0.54, sugerida: "QUEIMA", decidido: undefined },
        { nome: "Camisa Infantil Exemplo", teto: 0.3, sugerida: "QUEIMA", decidido: undefined },
        { nome: "Placa sem custo", teto: undefined, sugerida: "QUEIMA", decidido: undefined },
        { nome: "Peça que não está no site", teto: 0.5, sugerida: "LENTO", decidido: undefined },
      ],
      [
        { idBling: 10, nome: "Camisa exemplo  ANTIGA" },
        { idBling: 11, nome: "Camisa Infantil Exemplo" },
        { idBling: 12, nome: "Placa sem custo" },
        { idBling: 13, nome: "Lançamento Novo" },
      ],
      PERCENTUAIS_PADRAO,
    );
    expect(carga.produtos["10"]).toMatchObject({ faixa: "QUEIMA", teto: 54 });
    expect(carga.produtos["11"]).toMatchObject({ faixa: "FORA", teto: 30 });
    expect(carga.produtos["12"]).toMatchObject({ faixa: "QUEIMA", teto: null });
    expect(carga.semProdutoNoSite).toEqual(["Peça que não está no site"]);
    expect(carga.foraDaPlanilha).toEqual(["Lançamento Novo"]);
    expect(carga.rebaixados).toHaveLength(1);
  });
  it("planilha sem teto mantém o teto já gravado (e ainda rebaixa quem passa dele)", () => {
    const carga = montarCarga(
      [
        { nome: "A", teto: undefined, sugerida: undefined, decidido: 0.4 },
        { nome: "B", teto: undefined, sugerida: undefined, decidido: 0.4 },
        { nome: "C", teto: undefined, sugerida: undefined, decidido: 0.2 },
      ],
      [
        { idBling: 1, nome: "A" },
        { idBling: 2, nome: "B" },
        { idBling: 3, nome: "C" },
      ],
      PERCENTUAIS_PADRAO,
      { "1": 54, "2": 30 },
    );
    expect(carga.produtos["1"]).toMatchObject({ faixa: "QUEIMA", teto: 54 });
    expect(carga.produtos["2"]).toMatchObject({ faixa: "FORA", teto: 30 });
    expect(carga.produtos["3"]).toMatchObject({ faixa: "LENTO", teto: null });
  });
});

describe("cupom por faixa (2027 de Kambada)", () => {
  const registros: RegistroPedido[] = [];
  const dentro = new Date("2026-12-26T15:00:00Z");
  const cupom: Cupom = cupomDaCampanha2027();

  it("cada peça leva o percentual da sua faixa; FORA fica cheia", () => {
    const r = avaliarCupom(
      cupom,
      [
        { p: 89.9, q: 1, produto: 1 }, // QUEIMA 40% → 53,94
        { p: 89.9, q: 2, produto: 2 }, // LENTO 20% → 71,92 cada
        { p: 89.9, q: 1, produto: 4 }, // FORA
      ],
      registros,
      dentro,
      tabela,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.percentuais).toEqual([40, 20, 0]);
    expect(r.descontoCentavos).toBe(3596 + 2 * 1798);
  });

  it("carrinho só com peças FORA: recusa com mensagem clara", () => {
    const r = avaliarCupom(cupom, [{ p: 89.9, q: 1, produto: 4 }], registros, dentro, tabela);
    expect(r).toEqual({ ok: false, mensagem: expect.stringMatching(/não vale para estas peças/) });
  });

  it("vale de 23/12 a 03/01 no fuso de São Luís", () => {
    const item = [{ p: 100, q: 1, produto: 1 }];
    expect(avaliarCupom(cupom, item, registros, new Date("2026-12-23T02:00:00Z"), tabela).ok).toBe(false); // 22/12 23h
    expect(avaliarCupom(cupom, item, registros, new Date("2026-12-23T03:30:00Z"), tabela).ok).toBe(true);
    expect(avaliarCupom(cupom, item, registros, new Date("2027-01-04T02:00:00Z"), tabela).ok).toBe(true); // 03/01 23h
    expect(avaliarCupom(cupom, item, registros, new Date("2027-01-04T03:30:00Z"), tabela).ok).toBe(false);
  });

  it("cupom comum continua com um percentual só", () => {
    const comum: Cupom = { ...cupom, porFaixa: false, percentual: 5, validoDe: undefined, validoAte: undefined };
    const r = avaliarCupom(comum, [{ p: 100, q: 1, produto: 4 }, { p: 50, q: 1 }], registros, dentro, tabela);
    expect(r.ok && r.percentuais).toEqual([5, 5]);
  });
});

describe("leitura da planilha do Fred", () => {
  it("acha as colunas pelo título, mesmo com células vazias no meio", async () => {
    const ExcelJS = (await import("exceljs")).default;
    const livro = new ExcelJS.Workbook();
    const aba = livro.addWorksheet("Produtos");
    aba.addRow(["PRODUTOS DO SITE"]);
    aba.addRow([]);
    aba.addRow(["Categoria", "Produto", "Variações", "Desconto máx. sem prejuízo", "Faixa sugerida", "Desconto decidido"]);
    aba.addRow(["Camisas", "Camisa A", 4, 0.5414, "QUEIMA", null]);
    aba.addRow(["Camisas", "Camisa B", null, 0.4495, "Avaliar (estoque subiu)", 0.2]);
    aba.addRow([null, "TOTAL"]);
    const { lerPlanilhaDoFred } = await import("./faixas");
    const buffer = (await livro.xlsx.writeBuffer()) as ArrayBuffer;
    const linhas = await lerPlanilhaDoFred(buffer);
    expect(linhas).toEqual([
      { nome: "Camisa A", teto: 0.5414, sugerida: "QUEIMA", decidido: undefined },
      { nome: "Camisa B", teto: 0.4495, sugerida: "Avaliar (estoque subiu)", decidido: 0.2 },
    ]);
  });
});
