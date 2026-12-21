import type { Metadata } from "next";
import { cookies } from "next/headers";
import FormularioLogin from "@/components/admin/FormularioLogin";
import MenuAdmin from "@/components/admin/MenuAdmin";
import TabelaFaixas, { type LinhaFaixa } from "@/components/admin/TabelaFaixas";
import { adminConfigurado, COOKIE_ADMIN, sessaoValida } from "@/lib/admin/sessao";
import { buscarCatalogo } from "@/lib/bling/produtos";
import { campanha2027NoAr, KAMBADA_2027 } from "@/lib/campanhas/kambada2027";
import { hojeEmSaoLuis, listarCuponsComCampanha } from "@/lib/cupons/cupons";
import { lerFaixas } from "@/lib/cupons/faixas";

export const metadata: Metadata = {
  title: "Faixas de desconto",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const data = (iso: string) => iso.split("-").reverse().join("/");

/**
 * Faixas de desconto (20/12/2026, campanha "2027 de Kambada"): em que faixa cada
 * produto entra no cupom por faixa. Mesma senha dos pedidos.
 */
export default async function PaginaFaixas() {
  if (!adminConfigurado()) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <h1 className="font-display text-3xl font-extrabold">Faixas de desconto</h1>
        <p className="mt-4 text-texto-suave">Configure a variável ADMIN_SENHA no painel da Hostinger.</p>
      </section>
    );
  }
  if (!sessaoValida((await cookies()).get(COOKIE_ADMIN)?.value)) {
    return (
      <section className="px-4 py-16 sm:px-6">
        <h1 className="mb-8 text-center font-display text-3xl font-extrabold">Faixas de desconto</h1>
        <FormularioLogin />
      </section>
    );
  }

  const [tabela, catalogo, cupons] = await Promise.all([lerFaixas(), buscarCatalogo(), listarCuponsComCampanha()]);
  const nomeCategoria = new Map(catalogo.categorias.map((c) => [c.slug, c.nome]));
  const ordemCategoria = new Map(catalogo.categorias.map((c, i) => [c.slug, i]));
  const linhas: LinhaFaixa[] = catalogo.produtos
    .filter((p) => p.idBling && !p.oculto)
    .sort((a, b) => (ordemCategoria.get(a.categoria) ?? 99) - (ordemCategoria.get(b.categoria) ?? 99) || a.nome.localeCompare(b.nome, "pt-BR"))
    .map((p) => {
      const gravado = tabela.produtos[String(p.idBling)];
      return {
        id: p.idBling as number,
        nome: p.nome,
        categoria: nomeCategoria.get(p.categoria) ?? p.categoria,
        preco: p.preco,
        precoMaximo: p.precoMaximo,
        faixa: gravado?.faixa ?? "FORA",
        teto: gravado?.teto ?? null,
      };
    });

  const cupom = cupons.find((c) => c.codigo === KAMBADA_2027.codigo);
  const hoje = hojeEmSaoLuis();
  const situacao = !cupom?.ativo
    ? "pausado em /admin/cupons"
    : campanha2027NoAr(hoje)
      ? "no ar: o selo aparece nas fotos e o cupom vale no checkout"
      : hoje < KAMBADA_2027.inicio
        ? `começa em ${data(KAMBADA_2027.inicio)}; até lá, nem selo nem cupom`
        : "encerrado";

  return (
    <section className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:px-6">
      <MenuAdmin ativa="faixas" />
      <div>
        <h1 className="font-display text-3xl font-extrabold">Faixas de desconto</h1>
        <p className="mt-1 text-texto-suave">
          Cupom <strong className="font-mono">{KAMBADA_2027.codigo}</strong> ({KAMBADA_2027.nome}), de{" "}
          {data(KAMBADA_2027.inicio)} a {data(KAMBADA_2027.fim)}: {situacao}. Cada peça leva o desconto da sua
          faixa; o frete não tem desconto.
        </p>
        <p className="mt-1 text-sm text-texto-tenue">
          {tabela.atualizadoEm
            ? `Última gravação: ${new Date(tabela.atualizadoEm).toLocaleString("pt-BR", { timeZone: "America/Fortaleza" })}${tabela.origem ? ` · planilha ${tabela.origem}` : ""}.`
            : "Nenhuma faixa gravada ainda: carregue a planilha do Fred para trazer as faixas e os tetos."}
        </p>
      </div>
      <TabelaFaixas key={tabela.atualizadoEm ?? "vazia"} linhas={linhas} percentuaisIniciais={tabela.percentuais} />
    </section>
  );
}
