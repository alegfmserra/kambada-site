/**
 * Selo "Edição limitada" (pedido do Alexandre, 10/12/2026, ecobag de Natal): vale para a peça
 * cujo nome no Bling traz "Edição Limitada". O nome é a fonte, então o selo some ou aparece
 * sozinho conforme o cadastro, sem lista de IDs no código.
 */
export function ehEdicaoLimitada(nome: string): boolean {
  return /edi[cç][aã]o\s+limitada/i.test(nome.normalize("NFC"));
}

export const ROTULO_EDICAO_LIMITADA = "Edição limitada";
