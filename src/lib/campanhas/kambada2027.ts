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

/** Destino do botão do pop-up (24/12/2026), com o marcador da campanha. */
export const LINK_2027 = "/loja?utm_source=popup&utm_medium=site&utm_campaign=2027-de-kambada";

/** O pop-up abre na 2ª página da visita, ou ao rolar 30% da página, ou depois de 8 s. */
export const GATILHO_2027 = { paginas: 2, rolagem: 0.3, esperaMs: 8_000 } as const;

/**
 * Maior desconto que o cupom dá hoje (% inteiro), pelas faixas do painel. 0 = não anunciar:
 * cupom pausado, esgotado, fora da data, sem peça com desconto, ou servidor sem resposta
 * (sem o número certo, o pop-up não promete nada e tenta de novo na página seguinte).
 */
export async function maiorDesconto2027(): Promise<number> {
  try {
    const r = await fetch("/api/cupom?campanha=2027", { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!r.ok) return 0;
    const d = (await r.json()) as { disponivel?: boolean; percentual?: number };
    return d.disponivel === true && typeof d.percentual === "number" ? d.percentual : 0;
  } catch {
    return 0;
  }
}
