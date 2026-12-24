import { NextResponse } from "next/server";
import { buscarCatalogo } from "@/lib/bling/produtos";
import { lerPedidoDoCliente, validarCarrinho } from "@/lib/carrinho/validar";
import { BLACK } from "@/lib/campanhas/black";
import { KAMBADA_2027 } from "@/lib/campanhas/kambada2027";
import { normalizarCodigo, validarCupom } from "@/lib/cupons/cupons";
import { selosDeDesconto } from "@/lib/cupons/selos";
import { emReais } from "@/lib/loja/dinheiro";

export const dynamic = "force-dynamic";

/**
 * Confere um cupom para o carrinho — só leitura; nada é reservado aqui.
 * O checkout confere de novo na hora de pagar (o limite pode ter acabado
 * no meio do caminho).
 *
 * Limite simples contra quem tenta adivinhar códigos: 20 tentativas por IP a
 * cada 10 minutos.
 */
const tentativas = new Map<string, { inicio: number; vezes: number }>();
function dentroDoLimite(ip: string): boolean {
  const agora = Date.now();
  const t = tentativas.get(ip);
  if (!t || agora - t.inicio > 10 * 60 * 1000) {
    tentativas.set(ip, { inicio: agora, vezes: 1 });
    if (tentativas.size > 5000) tentativas.delete(tentativas.keys().next().value as string);
    return true;
  }
  t.vezes += 1;
  return t.vezes <= 20;
}

/**
 * GET ?campanha=black -> o cupom da Black Kambada ainda pode ser usado? (18/11/2026)
 * GET ?campanha=2027 -> idem para o 2027 de Kambada, com o maior desconto das faixas (24/12/2026).
 * Só responde pelos códigos que a própria loja anuncia na faixa e no pop-up: não
 * serve para testar outros códigos. Sem dado de ninguém na resposta.
 */
export async function GET(requisicao: Request) {
  const campanha = new URL(requisicao.url).searchParams.get("campanha");
  if (campanha === "2027") {
    // A peça com o maior selo passa pela mesma validação do checkout (pausa, datas e limite de usos).
    const maior = [...(await selosDeDesconto())].sort((a, b) => b[1] - a[1])[0];
    const r = maior ? await validarCupom(KAMBADA_2027.codigo, [{ p: 100, q: 1, produto: maior[0] }]).catch(() => null) : null;
    const disponivel = r?.ok === true;
    return NextResponse.json({ ok: true, disponivel, percentual: disponivel ? maior[1] : 0 }, { headers: { "Cache-Control": "no-store" } });
  }
  if (campanha !== "black") {
    return NextResponse.json({ ok: false }, { status: 404 });
  }
  // Uma peça de R$ 1 só para a conta do desconto dar positivo: o que interessa é validade e limite de usos.
  const r = await validarCupom(BLACK.codigo, [{ p: 100, q: 1 }]).catch(() => null);
  // Falha de leitura não esconde a promoção: quem decide de verdade é o checkout.
  return NextResponse.json({ ok: true, disponivel: r ? r.ok : true }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(requisicao: Request) {
  const ip = (requisicao.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "sem-ip";
  if (!dentroDoLimite(ip)) {
    return NextResponse.json({ ok: false, mensagem: "Muitas tentativas. Espere alguns minutos." }, { status: 429 });
  }

  let corpo: Record<string, unknown>;
  try {
    corpo = (await requisicao.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, mensagem: "Requisição inválida." }, { status: 400 });
  }
  const codigo = normalizarCodigo(String(corpo.codigo ?? ""));
  const pedido = lerPedidoDoCliente(corpo.itens);
  if (!codigo || !pedido) return NextResponse.json({ ok: false, mensagem: "Informe o cupom." }, { status: 422 });

  const validacao = validarCarrinho(pedido, await buscarCatalogo());
  const itens = validacao.itens.map((i) => ({ p: i.precoUnitario, q: i.quantidade, produto: i.idProduto }));
  const r = await validarCupom(codigo, itens);
  if (!r.ok) return NextResponse.json({ ok: false, mensagem: r.mensagem });

  return NextResponse.json({
    ok: true,
    codigo: r.cupom.codigo,
    percentual: Math.max(...r.percentuais),
    porFaixa: r.cupom.porFaixa === true,
    desconto: emReais(r.descontoCentavos),
    // Desconto de cada peça (pelo ID da variação), para o resumo do checkout.
    itens: validacao.itens.map((i, k) => ({ idBling: i.idBling, percentual: r.percentuais[k] ?? 0 })),
  });
}
