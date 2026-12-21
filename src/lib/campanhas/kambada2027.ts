/**
 * "2027 de Kambada" — queima de estoque de fim de ano (pedido do Alexandre, 20/12/2026).
 *
 * Um cupom só. O percentual de cada peça vem da FAIXA DE DESCONTO dela
 * (QUEIMA, LENTO, GIRANDO ou FORA), que o Alexandre edita em /admin/faixas.
 * O frete não tem desconto.
 *
 * Arquivo público (vai ao navegador): nada de módulo de servidor aqui.
 */
export const KAMBADA_2027 = {
  codigo: "2027DEKAMBADA",
  nome: "2027 de Kambada",
  /** Janela do cupom e do selo nas fotos, AAAA-MM-DD (inclusive), no fuso de São Luís. */
  inicio: "2026-12-23",
  fim: "2027-01-03",
} as const;

export const campanha2027NoAr = (hoje: string) => hoje >= KAMBADA_2027.inicio && hoje <= KAMBADA_2027.fim;
