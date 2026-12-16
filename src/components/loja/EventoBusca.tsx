"use client";

import { useEffect } from "react";
import { evento } from "@/lib/analytics/eventos";
import { termoParaMedicao } from "@/lib/loja/busca";
import { rastrear } from "@/lib/visitas/rastrear";

/**
 * Evento `search` do Google Analytics na página de resultados: o termo (sem
 * acento, e escondido se parecer e-mail ou telefone) e quantas peças vieram.
 * `resultados: 0` é a "busca sem resultado", a lista do que a loja não tem.
 * Vai também para a medição própria do site (painel → Performance), 16/12/2026.
 */
export default function EventoBusca({ termo, resultados }: { termo: string; resultados: number }) {
  useEffect(() => {
    if (!termo) return;
    const medido = termoParaMedicao(termo);
    evento("search", { search_term: medido, resultados });
    rastrear({ tipo: "busca", termo: medido, qtd: resultados });
  }, [termo, resultados]);
  return null;
}
