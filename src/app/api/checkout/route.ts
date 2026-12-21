import { NextResponse } from "next/server";
import { lerGaDoNavegador } from "@/lib/analytics/servidor";
import { lerAtribuicao } from "@/lib/atribuicao/atribuicao";
import { dentroDoLimite, ipDaRequisicao } from "@/lib/play/jogos/limite";
import { buscarCatalogo, saldoAoVivo } from "@/lib/bling/produtos";
import { indexarOpcoes, lerPedidoDoCliente, validarCarrinho } from "@/lib/carrinho/validar";
import { lerDadosCliente } from "@/lib/checkout/cliente";
import { novaReferencia, VERSAO_RETRATO, type RetratoPedido } from "@/lib/checkout/pedido";
import { cotarCarrinho } from "@/lib/frete/cotar";
import { freteConfigurado, nomeDaEntrega } from "@/lib/frete/melhorEnvio";
import { validarCupom } from "@/lib/cupons/cupons";
import { cidadeLocalDoCep, corridaGratis, ID_LOCAL } from "@/lib/frete/entregaLocal";
import { ID_RETIRADA, RETIRADA } from "@/lib/frete/retirada";
import { urlDoSite } from "@/lib/loja/urlDoSite";
import {
  criarPreferencia,
  ErroMercadoPago,
  mercadoPagoConfigurado,
} from "@/lib/mercadopago/cliente";

export const dynamic = "force-dynamic";

/**
 * Fecha o pedido e devolve o link de pagamento do Mercado Pago.
 *
 * Tudo que define o valor é refeito aqui, no servidor: preço (catálogo do
 * Bling), estoque, embalagem e frete (nova cotação). Do navegador vêm só os
 * IDs, as quantidades, os dados de entrega e o ID do serviço de frete
 * escolhido. Se o frete escolhido não existir mais na recotação, o pedido
 * volta para o cliente escolher de novo — nunca se cobra um valor que ele
 * não viu.
 */
export async function POST(requisicao: Request) {
  // Sem IP conhecido não há limite: senão todos os clientes dividiriam o mesmo balde.
  const ip = ipDaRequisicao(requisicao);
  if (ip !== "sem-ip" && !dentroDoLimite(ip, "checkout", 10, 10 * 60_000)) {
    return NextResponse.json({ erro: "Muitas tentativas seguidas. Espere alguns minutos e tente de novo." }, { status: 429 });
  }
  if (!mercadoPagoConfigurado()) {
    return NextResponse.json(
      {
        erro: "O pagamento online está sendo configurado. Finalize pelo WhatsApp.",
        motivo: "pagamento_nao_configurado",
      },
      { status: 503 },
    );
  }

  let corpo: Record<string, unknown>;
  try {
    corpo = (await requisicao.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ erro: "Requisição inválida." }, { status: 400 });
  }

  const pedido = lerPedidoDoCliente(corpo.itens);
  if (!pedido) return NextResponse.json({ erro: "Carrinho inválido." }, { status: 422 });

  const { dados: cliente, erros } = lerDadosCliente(corpo.cliente);
  if (Object.keys(erros).length) {
    return NextResponse.json({ erro: "Confira os dados.", campos: erros }, { status: 422 });
  }

  const freteId = Number(corpo.freteId);
  if (!Number.isSafeInteger(freteId)) {
    return NextResponse.json({ erro: "Escolha uma opção de frete." }, { status: 422 });
  }
  const retirada = freteId === ID_RETIRADA;
  const local = freteId === ID_LOCAL;
  if (!retirada && !local && !freteConfigurado()) {
    return NextResponse.json(
      { erro: "A entrega está sendo configurada. Escolha a retirada ou finalize pelo WhatsApp." },
      { status: 503 },
    );
  }

  const catalogo = await buscarCatalogo();
  const validacao = validarCarrinho(pedido, catalogo);
  if (validacao.problemas.length || validacao.itens.length === 0) {
    return NextResponse.json(
      { erro: "Alguns itens mudaram.", problemas: validacao.problemas },
      { status: 409 },
    );
  }

  // Saldo AO VIVO no Bling, item a item: o catálogo tem até 2 min de atraso e
  // dois clientes podiam levar a última peça. Peça por encomenda e de estoque livre não entram.
  // Se o Bling não responder, segue com o saldo do catálogo (não trava a venda).
  const indice = indexarOpcoes(catalogo);
  const semEstoque: string[] = [];
  for (const item of validacao.itens) {
    const produto = indice.get(item.idBling)?.produto;
    if (produto?.sobEncomenda || produto?.estoqueLivre) continue;
    const saldo = await saldoAoVivo(item.idBling);
    if (saldo !== null && saldo < item.quantidade) {
      semEstoque.push(saldo <= 0 ? `${item.nome}: acabou de esgotar.` : `${item.nome}: só ${saldo} em estoque agora.`);
    }
  }
  if (semEstoque.length) {
    return NextResponse.json(
      { erro: "O estoque mudou enquanto você comprava.", problemas: semEstoque, motivo: "estoque" },
      { status: 409 },
    );
  }

  // Cupom: conferido de novo AQUI (o limite pode ter acabado desde que o
  // cliente aplicou). Inválido agora → o cliente decide se segue sem ele.
  let cupomDoRetrato: RetratoPedido["cupom"];
  let descontoCentavos = 0;
  let percentuais: number[] = [];
  if (typeof corpo.cupom === "string" && corpo.cupom.trim()) {
    const c = await validarCupom(
      corpo.cupom,
      validacao.itens.map((i) => ({ p: i.precoUnitario, q: i.quantidade, produto: i.idProduto })),
    );
    if (!c.ok) {
      return NextResponse.json({ erro: c.mensagem, motivo: "cupom" }, { status: 409 });
    }
    descontoCentavos = c.descontoCentavos;
    percentuais = c.percentuais;
    cupomDoRetrato = {
      codigo: c.cupom.codigo,
      percentual: c.cupom.percentual,
      descontoCentavos,
      parceiro: c.cupom.parceiro,
      comissaoPercentual: c.cupom.comissaoPercentual,
    };
  }

  try {
    // Retirada: nada a cotar — frete zero, sem transporte.
    let freteDoRetrato: RetratoPedido["frete"];
    if (retirada) {
      freteDoRetrato = { servico: RETIRADA.nome, valor: 0, prazo: 0, gratis: false, retirada: true };
    } else if (local) {
      // Entrega por aplicativo na Grande São Luís: frete zero no pedido; a corrida é combinada no WhatsApp.
      const cidade = cidadeLocalDoCep(cliente.cep);
      if (!cidade) {
        return NextResponse.json(
          { erro: "A entrega por aplicativo não atende este CEP. Escolha outra opção.", motivo: "frete_mudou" },
          { status: 409 },
        );
      }
      freteDoRetrato = {
        servico: `Entrega em ${cidade} por aplicativo`,
        valor: 0,
        prazo: 0,
        gratis: corridaGratis(cidade, (validacao.subtotalCentavos - descontoCentavos) / 100),
        retirada: false,
        local: true,
      };
    } else {
      const opcoes = await cotarCarrinho(cliente.cep, validacao.itens, validacao.subtotalCentavos - descontoCentavos);
      const frete = opcoes.find((o) => o.id === freteId);
      if (!frete) {
        return NextResponse.json(
          { erro: "As opções de frete mudaram. Escolha de novo.", motivo: "frete_mudou" },
          { status: 409 },
        );
      }
      freteDoRetrato = {
        servico: nomeDaEntrega(frete.transportadora, frete.servico),
        valor: frete.precoCobrado,
        prazo: frete.prazoDias,
        gratis: frete.gratis,
      };
    }

    const atribuicao = lerAtribuicao(corpo.origem);
    const ga = lerGaDoNavegador(corpo.ga);
    const retrato: RetratoPedido = {
      v: VERSAO_RETRATO,
      ref: novaReferencia(),
      itens: validacao.itens.map((i, k) => ({
        id: i.idBling,
        q: i.quantidade,
        p: i.precoUnitario,
        n: i.rotulo && i.rotulo !== "Único" ? `${i.nome} (${i.rotulo})` : i.nome,
        // Desconto do cupom NESTA peça (% inteiro); só vai quando há cupom.
        ...(cupomDoRetrato ? { d: percentuais[k] ?? 0 } : {}),
      })),
      frete: freteDoRetrato,
      cliente,
      ...(cupomDoRetrato ? { cupom: cupomDoRetrato } : {}),
      ...(atribuicao ? { atr: atribuicao } : {}),
      ...(ga ? { ga } : {}),
    };

    const preferencia = await criarPreferencia(retrato, urlDoSite(requisicao));
    return NextResponse.json({ url: preferencia.init_point, ref: retrato.ref });
  } catch (erro) {
    const status = erro instanceof ErroMercadoPago ? erro.status : 0;
    console.error("[checkout] falhou:", status, erro instanceof Error ? erro.message : erro);
    return NextResponse.json(
      { erro: "Não conseguimos abrir o pagamento agora. Tente de novo ou fale no WhatsApp." },
      { status: 502 },
    );
  }
}
