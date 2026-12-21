/**
 * Selo de desconto nas fotos da vitrine (pedido do Alexandre, 20/12/2026): durante a
 * campanha "2027 de Kambada", cada peça mostra o desconto da sua faixa ("−40%").
 * Fora da janela, ou com o cupom pausado, não há selo.
 */

import { campanha2027NoAr, KAMBADA_2027 } from "../campanhas/kambada2027";
import { hojeEmSaoLuis, listarCuponsComCampanha } from "./cupons";
import { lerFaixas, percentualDaPeca } from "./faixas";

/** ID do produto-pai no Bling → desconto (% inteiro) com o cupom da campanha. Vazio fora da campanha. */
export async function selosDeDesconto(agora = new Date()): Promise<Map<number, number>> {
  const selos = new Map<number, number>();
  try {
    if (!campanha2027NoAr(hojeEmSaoLuis(agora))) return selos;
    const cupom = (await listarCuponsComCampanha()).find((c) => c.codigo === KAMBADA_2027.codigo);
    if (!cupom?.ativo) return selos;
    const tabela = await lerFaixas();
    for (const id of Object.keys(tabela.produtos)) {
      const pct = percentualDaPeca(tabela, Number(id));
      if (pct > 0) selos.set(Number(id), pct);
    }
  } catch {
    // Selo é enfeite: falha de leitura não derruba a vitrine.
  }
  return selos;
}
