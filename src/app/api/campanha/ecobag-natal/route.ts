import { NextResponse } from "next/server";
import { buscarCatalogo } from "@/lib/bling/produtos";
import { disponibilidade } from "@/lib/catalogo";
import { NATAL } from "@/lib/campanhas/natal";

export const dynamic = "force-dynamic";

/**
 * GET → a ecobag de Natal ainda tem saldo? Só leitura, sem dado de ninguém.
 * O pop-up da campanha pergunta isto antes de abrir, para não anunciar peça esgotada.
 * Sem achar a peça no catálogo, responde que está disponível (quem decide de verdade é o checkout).
 */
export async function GET() {
  try {
    // Catálogo lento não pode segurar o pop-up: passou de 2 s, responde que está disponível.
    const catalogo = await Promise.race([buscarCatalogo(), new Promise<null>((r) => setTimeout(() => r(null), 2000))]);
    if (!catalogo) return NextResponse.json({ ok: true, disponivel: true }, { headers: { "Cache-Control": "no-store" } });
    const peca = catalogo.produtos.find((p) => p.idBling === NATAL.idBling);
    const disponivel = peca ? disponibilidade(peca).disponivel : true;
    return NextResponse.json({ ok: true, disponivel }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: true, disponivel: true }, { headers: { "Cache-Control": "no-store" } });
  }
}
