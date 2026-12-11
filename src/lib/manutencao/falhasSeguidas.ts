/**
 * Alerta só depois de falhas seguidas (pedido do Alexandre, 10/12/2026).
 *
 * O "Connection closed unexpectedly" do SMTP (07 e 08/12) e o "Melhor Envio fora" (28/11, 09 e
 * 10/12) eram quedas passageiras que se resolviam sozinhas e acordavam o dono. Agora a rotina só
 * avisa quando a mesma checagem falha em DUAS rodadas seguidas (de 6 em 6 h, ou seja, mais de
 * 6 h fora do ar). Uma checagem que passa zera a conta. Rodadas coladas (o timer interno e o
 * cron externo) contam como uma só: precisa passar um intervalo mínimo entre as falhas.
 *
 * Os problemas que não se resolvem sozinhos (Bling desconectado, Mercado Pago inválido,
 * pedido com etapa falhada, preço fora da regra) continuam avisando na hora.
 */

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { arquivoTokens } from "../bling/tokens";

export type EstadoDaChecagem = { falhas: number; ultima: number };

/** Duas falhas só contam como seguidas se vierem com pelo menos este intervalo entre elas. */
export const INTERVALO_MINIMO_MS = 30 * 60 * 1000;

/** Quantas falhas seguidas pedem aviso. */
export const FALHAS_PARA_AVISAR = 2;

export function atualizar(anterior: EstadoDaChecagem | undefined, falhou: boolean, agora: number): EstadoDaChecagem {
  if (!falhou) return { falhas: 0, ultima: agora };
  const antes = anterior?.falhas ?? 0;
  if (anterior && antes > 0 && agora - anterior.ultima < INTERVALO_MINIMO_MS) return anterior;
  return { falhas: antes + 1, ultima: agora };
}

export const devePedirAviso = (estado: EstadoDaChecagem) => estado.falhas >= FALHAS_PARA_AVISAR;

function arquivo(): string {
  return join(dirname(arquivoTokens()), "falhas-seguidas.json");
}

async function ler(): Promise<Record<string, EstadoDaChecagem>> {
  try {
    return JSON.parse(await readFile(arquivo(), "utf8")) as Record<string, EstadoDaChecagem>;
  } catch {
    return {};
  }
}

/**
 * Decide se a checagem pede aviso agora. Falha que só pode ser passageira (queda de conexão, sem
 * resposta, HTTP 5xx) espera a segunda rodada seguida; qualquer outra falha (senha, token, HTTP 4xx)
 * avisa na hora, porque não se resolve sozinha. Checagem que passa zera a conta.
 */
export async function avisarSeFalhaSeguida(chave: string, ok: boolean, detalhe: string | undefined, passageira: RegExp): Promise<boolean> {
  if (ok) {
    await registrarEPedirAviso(chave, false);
    return false;
  }
  if (!passageira.test(detalhe ?? "")) return true;
  return registrarEPedirAviso(chave, true);
}

/** Texto das quedas de rede que costumam passar sozinhas, no SMTP e no Melhor Envio. */
export const QUEDA_PASSAGEIRA = /sem resposta|HTTP 5\d\d|closed unexpectedly|timed? ?out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|socket|greeting/i;

/**
 * Registra o resultado de uma checagem e diz se já é hora de avisar.
 * Falha ao gravar o arquivo não pode esconder um problema: nesse caso avisa na primeira falha.
 */
export async function registrarEPedirAviso(chave: string, falhou: boolean, agora = Date.now()): Promise<boolean> {
  try {
    const todos = await ler();
    const novo = atualizar(todos[chave], falhou, agora);
    todos[chave] = novo;
    const destino = arquivo();
    await mkdir(dirname(destino), { recursive: true });
    await writeFile(`${destino}.tmp`, JSON.stringify(todos), "utf8");
    await rename(`${destino}.tmp`, destino);
    return falhou && devePedirAviso(novo);
  } catch {
    return falhou;
  }
}
