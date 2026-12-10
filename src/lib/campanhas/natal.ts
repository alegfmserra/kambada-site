/**
 * Pop-up da Ecobag de Natal Kambada, edição limitada (pedido do Alexandre, 10/12/2026).
 * O texto é provisório: o Alexandre vai mandar o do Instagram, e o pop-up passa a usar o mesmo.
 * O fim da janela é só uma data de segurança: o pop-up também some sozinho quando a peça esgota
 * (GET /api/campanha/ecobag-natal).
 *
 * Arquivo público (vai ao navegador): nada de módulo de servidor aqui.
 */
export const NATAL = {
  nome: "Ecobag de Natal 2026",
  /** ID do produto-pai no Bling. */
  idBling: 16748690967,
  inicio: "2026-12-10",
  fim: "2026-12-24",
  titulo: "Ecobag de Natal Kambada",
  selo: "Edição limitada",
  texto: "A estampa “maranhense que só” em vinho, com a tag do nosso caranguejinho de gorro de Papai Noel. Quando acabar, acabou.",
  precos: "Mini R$ 40 · Grande R$ 55",
  botao: "Quero a minha",
  foto: "/fotos/produtos/16748690967.jpg",
  href: "/loja/ecobags/ecobag-de-natal-kambada-edicao-limitada-16748690967?utm_source=popup&utm_medium=site&utm_campaign=ecobag-natal-2026",
} as const;

export const natalNoAr = (hoje: string) => hoje >= NATAL.inicio && hoje <= NATAL.fim;

/** A peça ainda tem saldo? Sem resposta do servidor, vale a data (não esconde por falha de rede). */
export async function ecobagDeNatalDisponivel(): Promise<boolean> {
  try {
    const r = await fetch("/api/campanha/ecobag-natal", { cache: "no-store" });
    if (!r.ok) return true;
    const d = (await r.json()) as { disponivel?: boolean };
    return d.disponivel !== false;
  } catch {
    return true;
  }
}
