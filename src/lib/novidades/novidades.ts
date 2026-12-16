import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { arquivoTokens } from "../bling/tokens";
import { disponibilidade, type Produto } from "../catalogo";
import type { Conta } from "../play/contas";
import type { PecaNovidade } from "../play/emails";

/**
 * E-mail de novidades: modelos novos da loja para quem aceitou receber
 * novidades (16/12/2026, pedido do Alexandre).
 *
 * Não sai sozinho, de propósito: e-mail para a base inteira não tem volta. A
 * área de controle (/admin/novidades) mostra as peças ainda não anunciadas, o
 * Alexandre marca quais entram, manda um teste para a caixa da loja e só então
 * dispara. Cada envio vira uma "campanha" que guarda para quem já foi: se cair
 * no meio, clicar de novo continua de onde parou, sem mandar duas vezes.
 *
 * Quem recebe: a mesma regra do aniversário — conta com e-mail confirmado,
 * que aceitou novidades e não se descadastrou (sem conta por usuário nem demo).
 */

export type Campanha = {
  id: string;
  criadaEm: string;
  /** IDs do Bling das peças anunciadas. */
  produtos: number[];
  /** IDs das contas que já receberam. */
  enviadosPara: string[];
  falhas: number;
  concluidaEm?: string;
};

export type EstadoNovidades = {
  /** Peças já anunciadas (ou marcadas como antigas): não aparecem mais como novas. */
  anunciados: number[];
  campanhas: Campanha[];
};

export const MAXIMO_DE_PECAS = 6;

export function arquivoNovidades(): string {
  return process.env.NOVIDADES_ARQUIVO ?? join(dirname(arquivoTokens()), "novidades.json");
}

export async function lerEstado(): Promise<EstadoNovidades> {
  try {
    const d = JSON.parse(await readFile(arquivoNovidades(), "utf8")) as Partial<EstadoNovidades>;
    return { anunciados: Array.isArray(d.anunciados) ? d.anunciados : [], campanhas: Array.isArray(d.campanhas) ? d.campanhas : [] };
  } catch {
    return { anunciados: [], campanhas: [] };
  }
}

export async function salvarEstado(e: EstadoNovidades): Promise<void> {
  const destino = arquivoNovidades();
  await mkdir(dirname(destino), { recursive: true });
  const temporario = `${destino}.${process.pid}.tmp`;
  await writeFile(temporario, JSON.stringify(e, null, 2), "utf8");
  await rename(temporario, destino);
}

/** Quem pode receber o e-mail de novidades. */
export const recebeNovidades = (c: Conta) =>
  Boolean(c.confirmadoEm && c.novidades && !c.descadastradoEm && !c.usuario && !c.demo);

/**
 * Peças da vitrine que ainda não foram anunciadas, da mais nova para a mais
 * antiga (o ID do Bling cresce com o cadastro). Só entra peça à venda: com ID,
 * visível e disponível (ou "em breve", que também é novidade).
 */
export function pecasNaoAnunciadas(produtos: Produto[], estado: EstadoNovidades): Produto[] {
  const ja = new Set(estado.anunciados);
  return produtos
    .filter((p) => p.idBling && !p.oculto && !ja.has(p.idBling) && (p.emBreve || disponibilidade(p).disponivel))
    .sort((a, b) => (b.idBling ?? 0) - (a.idBling ?? 0));
}

/** Campanha começada e não terminada (para continuar sem repetir ninguém). */
export function campanhaAberta(estado: EstadoNovidades): Campanha | null {
  return estado.campanhas.find((c) => !c.concluidaEm) ?? null;
}

/** Da peça do catálogo para o cartão do e-mail (endereços absolutos: o e-mail abre fora do site). */
export function pecaParaEmail(p: Produto, base: string, preco: string, foto?: string): PecaNovidade {
  const descricao = p.descricao?.replace(/\s+/g, " ").trim();
  return {
    nome: p.nome,
    preco,
    link: `${base}/loja/${p.categoria}/${p.slug}`,
    ...(foto ? { foto: `${base}${foto}` } : {}),
    ...(descricao ? { descricao: descricao.length > 160 ? `${descricao.slice(0, 157).trimEnd()}…` : descricao } : {}),
  };
}
