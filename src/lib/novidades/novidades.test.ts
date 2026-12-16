import { describe, expect, it } from "vitest";
import type { Produto } from "../catalogo";
import type { Conta } from "../play/contas";
import { campanhaAberta, pecaParaEmail, pecasNaoAnunciadas, recebeNovidades } from "./novidades";

const produto = (idBling: number, extra: Partial<Produto> = {}): Produto => ({
  slug: `peca-${idBling}`,
  nome: `Peça ${idBling}`,
  categoria: "camisas",
  preco: 89.9,
  variacoes: [],
  quantidade: 10,
  idBling,
  ...extra,
});

describe("novidades por e-mail", () => {
  it("lista só peças à venda e não anunciadas, da mais nova para a mais antiga", () => {
    const produtos = [
      produto(1),
      produto(3),
      produto(2),
      produto(4, { quantidade: 0 }), // esgotada
      produto(5, { quantidade: 0, emBreve: true }), // em breve também é novidade
      produto(6, { oculto: true }),
      produto(7, { idBling: undefined }),
    ];
    const ids = pecasNaoAnunciadas(produtos, { anunciados: [2], campanhas: [] }).map((p) => p.idBling);
    expect(ids).toEqual([5, 3, 1]);
  });

  it("só manda a quem confirmou o e-mail, aceitou novidades e não se descadastrou", () => {
    const base = { id: "a", nome: "Ana", email: "a@example.com", novidades: true, confirmadoEm: "2026-12-01T00:00:00Z" } as Conta;
    expect(recebeNovidades(base)).toBe(true);
    expect(recebeNovidades({ ...base, novidades: false })).toBe(false);
    expect(recebeNovidades({ ...base, confirmadoEm: undefined } as Conta)).toBe(false);
    expect(recebeNovidades({ ...base, descadastradoEm: "2026-12-02T00:00:00Z" } as Conta)).toBe(false);
  });

  it("acha a campanha parada no meio para continuar", () => {
    const feita = { id: "1", criadaEm: "x", produtos: [1], enviadosPara: [], falhas: 0, concluidaEm: "y" };
    const meio = { id: "2", criadaEm: "x", produtos: [1], enviadosPara: ["a"], falhas: 0 };
    expect(campanhaAberta({ anunciados: [], campanhas: [feita] })).toBeNull();
    expect(campanhaAberta({ anunciados: [], campanhas: [feita, meio] })?.id).toBe("2");
  });

  it("monta o cartão com endereços absolutos e descrição curta", () => {
    const p = produto(9, { slug: "camisa-x-9", descricao: "a ".repeat(200) });
    const c = pecaParaEmail(p, "https://somoskambada.com.br", "R$ 89,90", "/fotos/produtos/9.jpg");
    expect(c.link).toBe("https://somoskambada.com.br/loja/camisas/camisa-x-9");
    expect(c.foto).toBe("https://somoskambada.com.br/fotos/produtos/9.jpg");
    expect(c.descricao!.length).toBeLessThanOrEqual(160);
  });
});
