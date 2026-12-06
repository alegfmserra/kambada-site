import type { MetadataRoute } from "next";
import { artigosPublicados } from "@/lib/artigos";
import { CATEGORIAS } from "@/lib/catalogo";
import { buscarCatalogo } from "@/lib/bling/produtos";
import { NAV, SITE } from "@/lib/site";

/**
 * Sitemap com as páginas, as categorias, os 63 produtos (menos os ocultos) e
 * os artigos. Sem `lastModified` inventado: data só onde ela é real (artigos).
 */
// Artigos programados entram no sitemap no dia marcado.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // /kambadaplay fica de fora: sem conta ele redireciona (307) e o hub é noindex.
  // No lugar entram as portas públicas do Play: a apresentação, o quiz sem cadastro, os planos e como instalar o app.
  const paginas: MetadataRoute.Sitemap = [
    ...NAV.filter((item) => item.href !== "/kambadaplay").map((item) => ({
      url: new URL(item.href, SITE.url).toString(),
      changeFrequency: item.href === "/" ? ("weekly" as const) : ("monthly" as const),
      priority: item.href === "/" ? 1 : 0.8,
    })),
    { url: new URL("/kambadaplay/conheca", SITE.url).toString(), changeFrequency: "monthly", priority: 0.8 },
    { url: new URL("/kambadaplay/experimente", SITE.url).toString(), changeFrequency: "monthly", priority: 0.7 },
    { url: new URL("/kambadaplay/planos", SITE.url).toString(), changeFrequency: "monthly", priority: 0.6 },
    { url: new URL("/kambadaplay/instalar", SITE.url).toString(), changeFrequency: "monthly", priority: 0.5 },
  ];

  let produtos: MetadataRoute.Sitemap = [];
  try {
    const catalogo = await buscarCatalogo();
    produtos = catalogo.produtos
      .filter((p) => !p.oculto)
      .map((p) => ({
        url: new URL(`/loja/${p.categoria}/${p.slug}`, SITE.url).toString(),
        changeFrequency: "weekly" as const,
        priority: 0.6,
      }));
  } catch {
    // Catálogo indisponível: o sitemap sai sem produtos em vez de falhar.
  }

  const artigos: MetadataRoute.Sitemap = artigosPublicados().map((artigo) => ({
    url: new URL(`/cultura/${artigo.slug}`, SITE.url).toString(),
    lastModified: new Date(artigo.atualizado ?? artigo.data),
    changeFrequency: "yearly",
    priority: 0.6,
  }));

  const categorias: MetadataRoute.Sitemap = CATEGORIAS.map((categoria) => ({
    url: new URL(`/loja/${categoria.slug}`, SITE.url).toString(),
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  const politicas: MetadataRoute.Sitemap = [
    { url: new URL("/trocas-e-devolucoes", SITE.url).toString(), changeFrequency: "yearly", priority: 0.3 },
    { url: new URL("/privacidade", SITE.url).toString(), changeFrequency: "yearly", priority: 0.3 },
    { url: new URL("/termos", SITE.url).toString(), changeFrequency: "yearly", priority: 0.3 },
    { url: new URL("/direitos-autorais", SITE.url).toString(), changeFrequency: "yearly", priority: 0.3 },
  ];

  return [...paginas, ...categorias, ...produtos, ...artigos, ...politicas];
}
