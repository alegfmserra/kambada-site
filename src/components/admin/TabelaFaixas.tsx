"use client";

import { useActionState, useMemo, useState } from "react";
import {
  carregarPlanilhaFaixas,
  salvarTabelaFaixas,
  type EstadoFaixas,
} from "@/app/admin/acoes";
import { formatarReais } from "@/lib/loja/dinheiro";

type Faixa = "QUEIMA" | "LENTO" | "GIRANDO" | "FORA";
const FAIXAS: Faixa[] = ["QUEIMA", "LENTO", "GIRANDO", "FORA"];

export type LinhaFaixa = {
  id: number;
  nome: string;
  categoria: string;
  preco: number;
  precoMaximo?: number;
  faixa: Faixa;
  /** % inteiro; null = custo não confirmado (só FORA). */
  teto: number | null;
};

const campo =
  "min-h-10 rounded-xl border border-borda bg-fundo px-2 py-1 outline-none focus:border-kambada-amarelo-escuro";

function Mensagem({ estado }: { estado: EstadoFaixas }) {
  if (!estado.erro && !estado.ok) return null;
  return (
    <div aria-live="polite" className="text-sm">
      <p className={estado.erro ? "text-red-500" : "font-semibold"}>{estado.erro ?? estado.ok}</p>
      {estado.avisos?.length ? (
        <ul className="mt-1 list-disc space-y-1 pl-5 text-texto-suave">
          {estado.avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * A tabela de faixas do painel (20/12/2026): o Alexandre troca a faixa de cada produto,
 * ou de uma categoria inteira de uma vez, e vê na hora o percentual e o preço final.
 * O servidor confere o teto de novo ao salvar.
 */
export default function TabelaFaixas({
  linhas,
  percentuaisIniciais,
}: {
  linhas: LinhaFaixa[];
  percentuaisIniciais: Record<Exclude<Faixa, "FORA">, number>;
}) {
  const [estado, salvar, salvando] = useActionState<EstadoFaixas, FormData>(salvarTabelaFaixas, {});
  const [estadoCarga, carregar, carregando] = useActionState<EstadoFaixas, FormData>(carregarPlanilhaFaixas, {});
  const [faixas, setFaixas] = useState<Record<number, Faixa>>(() => Object.fromEntries(linhas.map((l) => [l.id, l.faixa])));
  const [pcts, setPcts] = useState(percentuaisIniciais);

  const porCategoria = useMemo(() => {
    const m = new Map<string, LinhaFaixa[]>();
    for (const l of linhas) m.set(l.categoria, [...(m.get(l.categoria) ?? []), l]);
    return [...m.entries()];
  }, [linhas]);

  const pctDaFaixa = (f: Faixa) => (f === "FORA" ? 0 : pcts[f] ?? 0);
  const contagem = FAIXAS.map((f) => [f, Object.values(faixas).filter((x) => x === f).length] as const);

  return (
    <div className="space-y-8">
      <form action={carregar} className="rounded-3xl border border-borda bg-superficie p-6">
        <h2 className="font-display text-xl font-bold">Carregar a planilha do Fred</h2>
        <p className="mt-1 text-sm text-texto-suave">
          Lê a aba <strong>Produtos</strong>: a faixa vem do &quot;Desconto decidido&quot; (quando preenchido) ou da
          &quot;Faixa sugerida&quot;, e o teto do &quot;Desconto máx. sem prejuízo&quot;. Substitui as faixas de
          todos os produtos. &quot;Avaliar&quot; e peças sem custo entram em FORA.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <input name="planilha" type="file" accept=".xlsx" required className="text-sm" />
          <button
            type="submit"
            disabled={carregando}
            className="rounded-full border border-borda px-5 py-2 text-sm font-semibold hover:border-kambada-amarelo-escuro disabled:opacity-50"
          >
            {carregando ? "Carregando…" : "Carregar planilha"}
          </button>
        </div>
        <div className="mt-3">
          <Mensagem estado={estadoCarga} />
        </div>
      </form>

      <form action={salvar} className="space-y-6">
        <div className="rounded-3xl border border-borda bg-superficie p-6">
          <h2 className="font-display text-xl font-bold">Desconto de cada faixa</h2>
          <div className="mt-4 flex flex-wrap gap-4">
            {(["QUEIMA", "LENTO", "GIRANDO"] as const).map((f) => (
              <label key={f} className="text-sm font-semibold">
                {f}
                <span className="ml-2 inline-flex items-center gap-1">
                  <input
                    name={`pct-${f}`}
                    type="number"
                    min={1}
                    max={60}
                    required
                    value={pcts[f]}
                    onChange={(e) => setPcts({ ...pcts, [f]: Number(e.target.value) })}
                    className={`${campo} w-20`}
                  />
                  %
                </span>
              </label>
            ))}
            <span className="self-center text-sm text-texto-tenue">FORA = 0%</span>
          </div>
          <p className="mt-3 text-sm text-texto-suave">
            {contagem.map(([f, n]) => `${f}: ${n}`).join(" · ")}. Nenhuma peça passa do próprio teto; peça sem custo
            confirmado só pode ficar em FORA. Produto novo, que ainda não está aqui, fica em FORA.
          </p>
        </div>

        {porCategoria.map(([categoria, itens]) => (
          <section key={categoria} className="rounded-3xl border border-borda bg-superficie p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-lg font-bold">{categoria}</h3>
              <label className="text-sm">
                Todas desta categoria em{" "}
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const f = e.target.value as Faixa;
                    if (!f) return;
                    setFaixas((atual) => ({ ...atual, ...Object.fromEntries(itens.map((l) => [l.id, f])) }));
                    e.target.value = "";
                  }}
                  className={campo}
                >
                  <option value="">escolher…</option>
                  {FAIXAS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-texto-tenue">
                  <tr>
                    <th className="py-2 pr-3 font-normal">Produto</th>
                    <th className="py-2 pr-3 font-normal">Faixa</th>
                    <th className="py-2 pr-3 font-normal">Teto</th>
                    <th className="py-2 pr-3 font-normal">Desconto</th>
                    <th className="py-2 font-normal">Preço com cupom</th>
                  </tr>
                </thead>
                <tbody>
                  {itens.map((l) => {
                    const f = faixas[l.id] ?? "FORA";
                    const pct = pctDaFaixa(f);
                    const passa = f !== "FORA" && (l.teto === null || pct > l.teto);
                    const final = (v: number) => formatarReais(Math.round(Math.round(v * 100) * (100 - pct) / 100) / 100);
                    return (
                      <tr key={l.id} className="border-t border-borda">
                        <td className="py-2 pr-3">{l.nome}</td>
                        <td className="py-2 pr-3">
                          <select
                            name={`faixa-${l.id}`}
                            value={f}
                            onChange={(e) => setFaixas({ ...faixas, [l.id]: e.target.value as Faixa })}
                            className={`${campo} ${passa ? "border-red-500" : ""}`}
                            aria-invalid={passa}
                          >
                            {FAIXAS.map((x) => (
                              <option key={x} value={x}>
                                {x}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 pr-3">{l.teto === null ? <span className="text-texto-tenue">sem custo</span> : `${l.teto}%`}</td>
                        <td className="py-2 pr-3">
                          {passa ? (
                            <span className="font-semibold text-red-500">
                              {l.teto === null ? "sem custo: fica em FORA" : `passa do teto (${pct}% > ${l.teto}%)`}
                            </span>
                          ) : pct > 0 ? (
                            <strong>−{pct}%</strong>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-2 whitespace-nowrap">
                          {passa || pct === 0
                            ? formatarReais(l.preco)
                            : l.precoMaximo && l.precoMaximo !== l.preco
                              ? `${final(l.preco)} a ${final(l.precoMaximo)}`
                              : final(l.preco)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ))}

        <div className="sticky bottom-4 flex flex-wrap items-center gap-4 rounded-3xl border border-borda bg-superficie p-4">
          <button
            type="submit"
            disabled={salvando}
            className="rounded-full bg-kambada-amarelo px-6 py-3 font-display font-semibold text-kambada-grafite hover:bg-kambada-amarelo-escuro disabled:opacity-50"
          >
            {salvando ? "Salvando…" : "Salvar faixas"}
          </button>
          <Mensagem estado={estado} />
        </div>
      </form>
    </div>
  );
}
