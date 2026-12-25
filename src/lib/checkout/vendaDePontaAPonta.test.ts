/**
 * Dois pontos da venda que não tinham teste direto (25/12/2026):
 *  1. o frete MOSTRADO (/api/frete) usa o mesmo desconto do frete COBRADO (/api/checkout),
 *     inclusive com cupom por faixa — que depende do ID do produto-pai;
 *  2. só pagamento aprovado, com valor e referência certos, vira pedido no Bling.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RetratoPedido } from "./pedido";

const m = vi.hoisted(() => ({
  validarCupom: vi.fn(),
  cotarCarrinho: vi.fn(),
  criarPreferencia: vi.fn(),
  buscarPagamento: vi.fn(),
  registrarPedidoNoBling: vi.fn(),
  registrarEstorno: vi.fn(),
  lerRegistro: vi.fn(),
  executarPosVenda: vi.fn(),
}));

const ITEM = { idBling: 11, idProduto: 1, slug: "camisa", categoria: "camisas", nome: "Camisa", rotulo: "M", precoUnitario: 100, quantidade: 3, embalagem: {} };

vi.mock("@/lib/bling/produtos", () => ({ buscarCatalogo: async () => ({ produtos: [] }), saldoAoVivo: async () => 99 }));
vi.mock("@/lib/carrinho/validar", async (original) => ({
  ...(await original<object>()),
  validarCarrinho: () => ({ itens: [ITEM], problemas: [], subtotalCentavos: 30000 }),
}));
vi.mock("@/lib/cupons/cupons", async (original) => ({ ...(await original<object>()), validarCupom: m.validarCupom }));
vi.mock("@/lib/frete/cotar", () => ({ cotarCarrinho: m.cotarCarrinho }));
vi.mock("@/lib/frete/melhorEnvio", async (original) => ({ ...(await original<object>()), freteConfigurado: () => true }));
vi.mock("@/lib/mercadopago/cliente", async (original) => ({
  ...(await original<object>()),
  mercadoPagoConfigurado: () => true,
  criarPreferencia: m.criarPreferencia,
  buscarPagamento: m.buscarPagamento,
}));
vi.mock("../bling/pedidos", () => ({ registrarPedidoNoBling: m.registrarPedidoNoBling }));
vi.mock("../pedidos/registro", () => ({ lerRegistro: m.lerRegistro }));
vi.mock("./estorno", async (original) => ({ ...(await original<object>()), registrarEstorno: m.registrarEstorno }));
vi.mock("./posVenda", () => ({ executarPosVenda: m.executarPosVenda }));

const CLIENTE = {
  nome: "Cliente Teste", email: "cliente@example.com", telefone: "98900000000", cpf: "52998224725", cep: "01001000",
  logradouro: "Rua A", numero: "1", complemento: "", bairro: "Centro", cidade: "São Paulo", uf: "SP",
};

beforeEach(() => {
  vi.resetAllMocks();
  m.lerRegistro.mockResolvedValue(null);
  m.registrarPedidoNoBling.mockResolvedValue({ situacao: "criado", idPedido: 77 });
});

describe("cupom por faixa: frete mostrado = frete cobrado", () => {
  it("as duas rotas avaliam o cupom e o frete grátis com o mesmo valor", async () => {
    // Como a regra real: sem o ID do produto-pai não há faixa, e o cupom não dá desconto.
    m.validarCupom.mockImplementation(async (_c: string, itens: { produto?: number }[]) =>
      itens.every((i) => i.produto)
        ? { ok: true, cupom: { codigo: "FAIXA", percentual: 40, porFaixa: true }, descontoCentavos: 12000, percentuais: [40] }
        : { ok: false, mensagem: "não vale" },
    );
    m.cotarCarrinho.mockImplementation(async (_cep: string, _i: unknown, centavos: number) => [
      { id: 1, servico: "PAC", transportadora: "Correios", preco: 28, prazoDias: 8, gratis: centavos >= 25000, precoCobrado: centavos >= 25000 ? 0 : 28 },
    ]);
    m.criarPreferencia.mockResolvedValue({ id: "x", init_point: "https://exemplo" });

    const corpo = { cep: CLIENTE.cep, itens: [{ idBling: 11, quantidade: 3 }], cupom: "FAIXA", freteId: 1, cliente: CLIENTE };
    const req = (c: string) => new Request(`https://loja.example${c}`, { method: "POST", body: JSON.stringify(corpo) });
    const { POST: frete } = await import("@/app/api/frete/route");
    const { POST: checkout } = await import("@/app/api/checkout/route");

    const mostrado = (await (await frete(req("/api/frete"))).json()).opcoes[0].preco;
    expect((await checkout(req("/api/checkout"))).status).toBe(200);
    const cobrado = (m.criarPreferencia.mock.calls[0][0] as RetratoPedido).frete.valor;

    expect(cobrado).toBe(28); // R$ 300 − 40% = R$ 180: não chega aos R$ 250 do frete grátis
    expect(mostrado).toBe(cobrado);
  });
});

describe("situação do pagamento → pedido no Bling", () => {
  const retrato = {
    v: 1, ref: "KMB-20261225-ABC123", itens: [{ id: 11, q: 1, p: 89.9, n: "Camisa" }],
    frete: { servico: "PAC", valor: 28.23, prazo: 8, gratis: false }, cliente: CLIENTE,
  };
  const pagamento = async (mudanca: object = {}) => {
    const { VERSAO_RETRATO, novaReferencia } = await import("./pedido");
    const r = { ...retrato, v: VERSAO_RETRATO, ref: novaReferencia() };
    return { id: 1, status: "approved", external_reference: r.ref, transaction_amount: 118.13, metadata: { pedido: JSON.stringify(r) }, ...mudanca };
  };
  const processar = async (p: object) => {
    m.buscarPagamento.mockResolvedValue(p);
    const { processarPagamento } = await import("./processar");
    return processarPagamento("1", { posVendaAgora: true });
  };

  it("aprovado cria o pedido e dispara o pós-venda", async () => {
    expect(await processar(await pagamento())).toMatchObject({ ok: true, situacao: "criado", idPedido: 77 });
    expect(m.executarPosVenda).toHaveBeenCalledTimes(1);
  });

  it.each(["pending", "in_process", "authorized", "rejected", "cancelled"])("%s não cria pedido", async (status) => {
    expect(await processar(await pagamento({ status }))).toMatchObject({ ok: false, motivo: "nao_aprovado", status });
    expect(m.registrarPedidoNoBling).not.toHaveBeenCalled();
  });

  it.each(["refunded", "charged_back"])("%s de pedido existente registra o estorno, sem pedido novo", async (status) => {
    m.lerRegistro.mockResolvedValue({ ref: "existe" });
    expect(await processar(await pagamento({ status }))).toMatchObject({ ok: false, motivo: "estornado", status });
    expect(m.registrarEstorno).toHaveBeenCalledTimes(1);
    expect(m.registrarPedidoNoBling).not.toHaveBeenCalled();
  });

  it("valor ou referência errados não viram pedido", async () => {
    expect(await processar(await pagamento({ transaction_amount: 1 }))).toMatchObject({ ok: false, motivo: "valor_divergente" });
    expect(await processar(await pagamento({ external_reference: "outra" }))).toMatchObject({ ok: false, motivo: "referencia_divergente" });
    expect(m.registrarPedidoNoBling).not.toHaveBeenCalled();
  });
});
