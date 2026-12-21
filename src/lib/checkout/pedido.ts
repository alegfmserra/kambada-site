/**
 * O retrato do pedido que viaja DENTRO do pagamento do Mercado Pago.
 *
 * O site não tem banco de dados — de propósito, por ora. Então, entre o
 * cliente clicar em "Pagar" e o pagamento ser aprovado, o pedido precisa
 * morar em algum lugar. Mora no próprio pagamento: vai no campo `metadata`
 * da preferência, e o Mercado Pago o devolve dentro do pagamento. Quando a
 * aprovação chega, o site lê esse retrato e cria o pedido no Bling.
 *
 * Vai como texto JSON num campo só (`metadata.pedido`), e não como objeto:
 * o Mercado Pago converte chaves de metadata para snake_case, e um objeto
 * aninhado chegaria com nome de campo diferente do que foi enviado. Texto
 * atravessa intacto.
 */

import type { Atribuicao } from "../atribuicao/atribuicao";
import type { DadosCliente } from "./cliente";

export const VERSAO_RETRATO = 1;

export type RetratoPedido = {
  v: typeof VERSAO_RETRATO;
  /** Referência nossa, também em `external_reference` do pagamento. */
  ref: string;
  /**
   * `d`: desconto do cupom nesta peça, em % inteiro (cupom por faixa, 20/12/2026).
   * Retrato antigo sem `d` usa o percentual único do cupom.
   */
  itens: { id: number; q: number; p: number; n: string; d?: number }[];
  /** `retirada`: o cliente busca no ateliê — sem transporte, sem frete. */
  frete: { servico: string; valor: number; prazo: number; gratis: boolean; retirada?: boolean; local?: boolean };
  cliente: DadosCliente;
  /** Cupom aplicado no checkout (desconto em centavos, já conferido no servidor). */
  cupom?: { codigo: string; percentual: number; descontoCentavos: number; parceiro?: string; comissaoPercentual?: number };
  /** De onde veio a venda (utm/referência), só para medir conversão por canal. Sem dado pessoal. */
  atr?: Atribuicao;
  /** Cookies do Google Analytics da visita (client_id e sessão), para a compra confirmada pelo servidor cair na mesma origem. Sem dado pessoal. */
  ga?: { c: string; s?: string };
};

/** "KMB-20261008-7F3A9C" — legível no extrato do Mercado Pago e no Bling. */
export function novaReferencia(agora = new Date(), aleatorio = Math.random): string {
  const data = agora.toISOString().slice(0, 10).replace(/-/g, "");
  const sufixo = Math.floor(aleatorio() * 0xffffff)
    .toString(16)
    .toUpperCase()
    .padStart(6, "0");
  return `KMB-${data}-${sufixo}`;
}

/** Desconto (% inteiro) de uma peça do retrato: o dela, ou o único do cupom. */
export function descontoDaPeca(retrato: Pick<RetratoPedido, "cupom">, item: { d?: number }): number {
  if (!retrato.cupom) return 0;
  return typeof item.d === "number" ? item.d : retrato.cupom.percentual;
}

export function lerRetrato(bruto: unknown): RetratoPedido | null {
  if (typeof bruto !== "string") return null;
  try {
    const r = JSON.parse(bruto) as RetratoPedido;
    if (r?.v !== VERSAO_RETRATO || !Array.isArray(r.itens) || !r.cliente || !r.frete) return null;
    return r;
  } catch {
    return null;
  }
}
