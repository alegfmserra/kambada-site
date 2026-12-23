/**
 * Faixas de desconto por produto (pedido do Alexandre, 20/12/2026, campanha "2027 de Kambada").
 *
 * A faixa NÃO é a categoria da vitrine: "Camisas" mistura camisa parada há anos com
 * lançamento. Cada produto-pai do Bling (vale para todas as cores e tamanhos) fica numa
 * faixa, e o cupom "por faixa" dá o percentual da faixa a cada peça do carrinho:
 *
 *   QUEIMA 40% · LENTO 20% · GIRANDO 10% · FORA 0%   (percentuais editáveis no painel)
 *
 * Regras:
 *  - produto sem faixa = FORA: peça nova nunca entra no desconto sem querer;
 *  - cada produto tem um TETO (o "desconto máx. sem prejuízo" da planilha do Fred); o
 *    desconto nunca passa dele. Produto sem teto conhecido (custo ainda não cadastrado)
 *    leva o percentual da faixa sem limite: era barrado em FORA, e o Alexandre tirou a
 *    trava em 23/12/2026 ("excluir essa barreira") — a decisão da faixa fica com ele;
 *  - a tabela fica num arquivo JSON na pasta persistente do servidor, ao lado dos
 *    cupons, e sobrevive aos deploys. O teto (margem) NÃO vai para o repositório,
 *    que é público: entra pela planilha carregada no painel.
 */

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import ExcelJS from "exceljs";
import { arquivoTokens } from "../bling/tokens";

export const FAIXAS = ["QUEIMA", "LENTO", "GIRANDO", "FORA"] as const;
export type Faixa = (typeof FAIXAS)[number];
export type FaixaComDesconto = Exclude<Faixa, "FORA">;

export type ProdutoNaFaixa = {
  faixa: Faixa;
  /** Desconto máximo sem prejuízo, em % inteiro (arredondado para baixo). null = custo não cadastrado: sem limite. */
  teto: number | null;
  /** Nome do produto quando a faixa foi gravada — só para leitura humana do arquivo. */
  nome?: string;
};

export type TabelaFaixas = {
  percentuais: Record<FaixaComDesconto, number>;
  /** Chave: ID do produto-pai no Bling, em texto. */
  produtos: Record<string, ProdutoNaFaixa>;
  atualizadoEm?: string;
  /** De onde veio a última carga (ex.: nome da planilha). */
  origem?: string;
};

export const PERCENTUAIS_PADRAO: Record<FaixaComDesconto, number> = { QUEIMA: 40, LENTO: 20, GIRANDO: 10 };

export const tabelaVazia = (): TabelaFaixas => ({ percentuais: { ...PERCENTUAIS_PADRAO }, produtos: {} });

export const ehFaixa = (v: unknown): v is Faixa => typeof v === "string" && (FAIXAS as readonly string[]).includes(v);

// ---------------------------------------------------------------------------
// Conta
// ---------------------------------------------------------------------------

/** Percentual da faixa, sem olhar o teto. */
export function percentualDaFaixa(tabela: TabelaFaixas, faixa: Faixa): number {
  return faixa === "FORA" ? 0 : tabela.percentuais[faixa] ?? 0;
}

/**
 * Desconto (% inteiro) de uma peça. Produto fora da tabela ou em FORA → 0. Com teto
 * conhecido, nunca passa dele; sem teto (custo não cadastrado), vale o da faixa.
 */
export function percentualDaPeca(tabela: TabelaFaixas, idProduto: number | undefined): number {
  if (!idProduto) return 0;
  const p = tabela.produtos[String(idProduto)];
  if (!p) return 0;
  const pct = percentualDaFaixa(tabela, p.faixa);
  return Math.max(0, p.teto === null || p.teto === undefined ? pct : Math.min(pct, p.teto));
}

/** Por que esta faixa não pode ser gravada neste produto (ou null, se pode). */
export function problemaDaFaixa(tabela: TabelaFaixas, faixa: Faixa, teto: number | null): string | null {
  if (faixa === "FORA" || teto === null) return null;
  const pct = percentualDaFaixa(tabela, faixa);
  if (pct > teto) return `${faixa} dá ${pct}%, acima do teto de ${teto}%`;
  return null;
}

/** Teto da planilha (fração, 0,5414) → % inteiro arredondado para baixo (54). */
export function tetoEmPercentual(fracao: unknown): number | null {
  const n = typeof fracao === "number" ? fracao : Number.NaN;
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n * 100 + 1e-9);
}

// ---------------------------------------------------------------------------
// Armazenamento
// ---------------------------------------------------------------------------

export function arquivoFaixas(): string {
  return process.env.FAIXAS_ARQUIVO ?? join(dirname(arquivoTokens()), "faixas-desconto.json");
}

export async function lerFaixas(): Promise<TabelaFaixas> {
  try {
    const dados = JSON.parse(await readFile(arquivoFaixas(), "utf8")) as Partial<TabelaFaixas>;
    return {
      percentuais: { ...PERCENTUAIS_PADRAO, ...(dados.percentuais ?? {}) },
      produtos: dados.produtos && typeof dados.produtos === "object" ? dados.produtos : {},
      atualizadoEm: dados.atualizadoEm,
      origem: dados.origem,
    };
  } catch {
    return tabelaVazia();
  }
}

export async function salvarFaixas(tabela: TabelaFaixas): Promise<void> {
  const destino = arquivoFaixas();
  await mkdir(dirname(destino), { recursive: true });
  const temporario = `${destino}.${process.pid}.tmp`;
  await writeFile(temporario, JSON.stringify({ ...tabela, atualizadoEm: new Date().toISOString() }, null, 2), "utf8");
  await rename(temporario, destino);
}

// ---------------------------------------------------------------------------
// Carga pela planilha do Fred (aba "Produtos")
// ---------------------------------------------------------------------------

export const normalizarNome = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Uma linha da planilha já lida: nome, teto (fração), faixa sugerida e desconto decidido (fração). */
export type LinhaPlanilha = { nome: string; teto: unknown; sugerida: unknown; decidido: unknown };

/**
 * Faixa de uma linha: o "Desconto decidido", quando preenchido e igual ao de uma faixa
 * (0 = FORA); senão a "Faixa sugerida" (QUEIMA/LENTO/GIRANDO); "Avaliar…", "Fora…" e
 * o resto = FORA.
 */
export function faixaDaLinha(linha: LinhaPlanilha, percentuais: Record<FaixaComDesconto, number>): Faixa {
  if (typeof linha.decidido === "number" && Number.isFinite(linha.decidido)) {
    const pct = Math.round(linha.decidido * 100);
    if (pct === 0) return "FORA";
    const achada = (Object.keys(percentuais) as FaixaComDesconto[]).find((f) => percentuais[f] === pct);
    if (achada) return achada;
  }
  const s = String(linha.sugerida ?? "").trim().toUpperCase();
  return ehFaixa(s) ? s : "FORA";
}

export type ResultadoCarga = {
  produtos: Record<string, ProdutoNaFaixa>;
  /** Linhas da planilha sem produto com o mesmo nome no site. */
  semProdutoNoSite: string[];
  /** Produtos do site que não estão na planilha (ficam em FORA). */
  foraDaPlanilha: string[];
  /** Faixa sugerida rebaixada para FORA porque passaria do teto. */
  rebaixados: string[];
};

export function montarCarga(
  linhas: LinhaPlanilha[],
  catalogo: { idBling?: number; nome: string }[],
  percentuais: Record<FaixaComDesconto, number>,
  /**
   * Tetos já gravados, por ID. Linha sem teto na planilha (coluna ausente ou célula
   * vazia) mantém o teto que já estava gravado: a planilha de decisão do Alexandre
   * (só "Desconto decidido") não apaga os tetos que vieram da planilha do Fred.
   */
  tetosAtuais: Record<string, number | null> = {},
): ResultadoCarga {
  const porNome = new Map<string, { idBling: number; nome: string }>();
  for (const p of catalogo) if (p.idBling) porNome.set(normalizarNome(p.nome), { idBling: p.idBling, nome: p.nome });

  const produtos: Record<string, ProdutoNaFaixa> = {};
  const semProdutoNoSite: string[] = [];
  const rebaixados: string[] = [];
  const tabela: TabelaFaixas = { percentuais, produtos };
  for (const l of linhas) {
    const achado = porNome.get(normalizarNome(l.nome));
    if (!achado) {
      semProdutoNoSite.push(l.nome);
      continue;
    }
    const teto =
      l.teto === undefined || l.teto === null || l.teto === ""
        ? (tetosAtuais[String(achado.idBling)] ?? null)
        : tetoEmPercentual(l.teto);
    let faixa = faixaDaLinha(l, percentuais);
    if (problemaDaFaixa(tabela, faixa, teto)) {
      rebaixados.push(`${achado.nome} (${faixa})`);
      faixa = "FORA";
    }
    produtos[String(achado.idBling)] = { faixa, teto, nome: achado.nome };
  }
  const foraDaPlanilha = catalogo
    .filter((p) => p.idBling && !produtos[String(p.idBling)])
    .map((p) => p.nome);
  return { produtos, semProdutoNoSite, foraDaPlanilha, rebaixados };
}

/** Lê a aba "Produtos" da planilha do Fred (.xlsx). Colunas pelo título, não pela posição. */
export async function lerPlanilhaDoFred(conteudo: ArrayBuffer): Promise<LinhaPlanilha[]> {
  const livro = new ExcelJS.Workbook();
  await livro.xlsx.load(conteudo);
  const aba = livro.getWorksheet("Produtos");
  if (!aba) throw new Error('A planilha não tem a aba "Produtos".');

  const valor = (v: unknown): unknown => {
    if (v && typeof v === "object") {
      const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[] };
      if ("result" in o) return o.result;
      if (o.richText) return o.richText.map((t) => t.text).join("");
      if ("text" in o) return o.text;
    }
    return v;
  };

  let colunas: Record<string, number> | null = null;
  const linhas: LinhaPlanilha[] = [];
  aba.eachRow((linha) => {
    // `values` é esparso (índice 0 vazio, células em branco): Array.from preenche os buracos.
    const celulas = Array.from(linha.values as unknown[], valor);
    if (!colunas) {
      const titulos = celulas.map((c) => normalizarNome(String(c ?? "")));
      const ix = (t: string) => titulos.findIndex((x) => x.startsWith(t));
      // Planilha do Fred (com "Faixa sugerida") ou a de decisão, só com "Produto" e "Desconto decidido".
      if (ix("produto") > 0 && (ix("faixa sugerida") > 0 || ix("desconto decidido") > 0)) {
        colunas = {
          nome: ix("produto"),
          teto: ix("desconto max"),
          sugerida: ix("faixa sugerida"),
          decidido: ix("desconto decidido"),
        };
      }
      return;
    }
    const nome = String(celulas[colunas.nome] ?? "").trim();
    if (!nome || normalizarNome(nome) === "total") return;
    linhas.push({
      nome,
      teto: colunas.teto > 0 ? celulas[colunas.teto] : undefined,
      sugerida: colunas.sugerida > 0 ? celulas[colunas.sugerida] : undefined,
      decidido: colunas.decidido > 0 ? celulas[colunas.decidido] : undefined,
    });
  });
  if (!colunas)
    throw new Error('Não achei as colunas "Produto" e "Desconto decidido" (ou "Faixa sugerida") na aba "Produtos".');
  return linhas;
}
