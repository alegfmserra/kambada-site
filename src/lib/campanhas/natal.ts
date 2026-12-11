/**
 * Pop-up da Ecobag de Natal Kambada, edição limitada (pedido do Alexandre, 10/12/2026).
 * O texto do pop-up é um trecho do texto do Instagram (10/12/2026); o texto inteiro está na descrição da peça no Bling.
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
  titulo: "Ecobag Natalina",
  selo: "Edição limitada",
  texto: "Cada quadrinho conta uma história do nosso Maranhão: o guará voltando pro ninho, o boi dançando debaixo das estrelas, o azulejo do casarão. Presenteie quem faz parte da tua história: Natal, pra gente, é voltar às raízes.",
  precos: "Mini R$ 40 · Grande R$ 55",
  botao: "Quero a minha",
  foto: "/fotos/produtos/16748690967.jpg",
  href: "/loja/ecobags/ecobag-natalina-kambada-edicao-limitada-16748690967?utm_source=popup&utm_medium=site&utm_campaign=ecobag-natal-2026",
} as const;

/**
 * Gatilho do pop-up (11/12/2026): mais cedo que o da Black, porque o Alexandre quer que ele aconteça.
 * Abre na 2ª página da visita, ou ao rolar 30% da página, ou 8 s depois de a pessoa chegar.
 */
export const GATILHO_NATAL = { paginas: 2, rolagem: 0.3, esperaMs: 8_000 } as const;

export const natalNoAr = (hoje: string) => hoje >= NATAL.inicio && hoje <= NATAL.fim;

/** A peça ainda tem saldo? Sem resposta do servidor, vale a data (não esconde por falha de rede). */
export async function ecobagDeNatalDisponivel(): Promise<boolean> {
  try {
    // Sem resposta em 2,5 s o pop-up abre do mesmo jeito: a conferência de saldo nunca pode impedi-lo (11/12/2026).
    const r = await fetch("/api/campanha/ecobag-natal", { cache: "no-store", signal: AbortSignal.timeout(2500) });
    if (!r.ok) return true;
    const d = (await r.json()) as { disponivel?: boolean };
    return d.disponivel !== false;
  } catch {
    return true;
  }
}
