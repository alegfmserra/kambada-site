import type { Metadata } from "next";
import Link from "next/link";
import LinkWhatsApp from "@/components/LinkWhatsApp";
import { notFound, permanentRedirect } from "next/navigation";
import AdicionarAoCarrinho from "@/components/carrinho/AdicionarAoCarrinho";
import FreteDaPeca from "@/components/frete/FreteDaPeca";
import FotoAtiva from "@/components/produto/FotoAtiva";
import { fotosDosSuportes } from "@/lib/fotosSuportes";
import GuiaDeTamanhos from "@/components/produto/GuiaDeTamanhos";
import SeloNotaDoSite from "@/components/loja/SeloNotaDoSite";
import AvaliacoesDaPeca from "@/components/avaliacoes/AvaliacoesDaPeca";
import { avaliacoesDoProduto, chaveDoProduto, listarAvaliacoes } from "@/lib/avaliacoes/avaliacoes";
import { ProvedorOpcaoAtiva } from "@/components/produto/OpcaoAtiva";
import { tabelaDeMedidas } from "@/lib/loja/medidas";
import { buscarCatalogo } from "@/lib/bling/produtos";
import { embalagemDe } from "@/lib/frete/embalagens";
import { fotoDaOpcao, fotoDoProduto, type FotoProduto, galeriaDoProduto } from "@/lib/fotoDoProduto";
import { destinoDoEnderecoAntigo } from "@/lib/loja/redirecionamentos";
import {
  categoriaPorSlug,
  disponibilidade,
  precoEmReais,
  precoExibido,
  type Produto,
} from "@/lib/catalogo";
import { ehEdicaoLimitada, ROTULO_EDICAO_LIMITADA } from "@/lib/loja/edicaoLimitada";
import { KAMBADA_2027 } from "@/lib/campanhas/kambada2027";
import { selosDeDesconto } from "@/lib/cupons/selos";
import { ehEstampadaSobPedido, ehPintadaAMao, TEXTO_POSTAGEM, textoDeProducao } from "@/lib/loja/prazos";
import { freteConfigurado } from "@/lib/frete/melhorEnvio";
import { FRETE_GRATIS_A_PARTIR_DE } from "@/lib/frete/regras";
import { TEXTO_REGRA_PARCELAS } from "@/lib/loja/parcelas";
import { formatarReais } from "@/lib/loja/dinheiro";
import { linkWhatsApp, SITE } from "@/lib/site";

/** Tipado à mão: PageProps só existe depois do build. */
type Props = { params: Promise<{ categoria: string; produto: string }> };

export const revalidate = 600;

/**
 * Nenhuma rota de produto é pré-gerada, de propósito.
 *
 * O catálogo vem do Bling e muda sem aviso: estampa nova entra, peça sai de
 * linha. Pré-gerar congelaria a lista no momento do build e produziria 404 em
 * produto que existe. Com a lista vazia, cada produto é renderizado sob
 * demanda e cacheado pelos mesmos 10 minutos do resto da loja.
 */
export function generateStaticParams() {
  return [];
}

async function acharProduto(
  categoria: string,
  slug: string,
): Promise<Produto | undefined> {
  const catalogo = await buscarCatalogo();
  return catalogo.produtos.find(
    (p) => p.slug === slug && p.categoria === categoria,
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { categoria: catSlug, produto: prodSlug } = await params;
  const produto = await acharProduto(catSlug, prodSlug);
  if (!produto) return { title: "Peça não encontrada" };

  const categoria = categoriaPorSlug(catSlug);
  // Descrição para o Google: até ~155 caracteres. Matracas têm dezenas de variações, que
  // estouravam o limite (1.874 caracteres em 02/11/2026); entram só as que couberem.
  const baseDescricao = `${produto.nome} — ${precoExibido(produto)}. Peça da Kambada, de São Luís do Maranhão.`;
  const comVariacoes = `${baseDescricao} ${produto.variacoes.slice(0, 3).join(", ")}.`;
  const semTextoProprio = produto.variacoes.length && comVariacoes.length <= 155 ? comVariacoes : baseDescricao;
  // Com texto próprio da peça (a descrição curta do Bling), é ele que vai para o
  // Google: o começo, cortado em palavra inteira, mais o preço.
  const inicio = inicioDoTexto(produto.descricao ?? "", 150);
  const descricao = inicio ? `${inicio} ${precoExibido(produto)}.` : semTextoProprio;
  const foto = fotoDoProduto(produto);
  // "Nome — Categoria" quando couber no resultado de busca (o layout ainda soma "| Somos Kambada").
  const comCategoria = categoria ? `${produto.nome} — ${categoria.nome}` : produto.nome;

  return {
    title: comCategoria.length <= 48 ? comCategoria : produto.nome,
    description: descricao,
    alternates: { canonical: `/loja/${catSlug}/${prodSlug}` },
    // Produto de teste: abre pelo link, mas não vai para o Google.
    ...(produto.oculto ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      title: `${produto.nome} — ${SITE.nome}`,
      description: descricao,
      type: "website",
      url: `/loja/${catSlug}/${prodSlug}`,
      siteName: SITE.nomeCompleto,
      locale: "pt_BR",
      // A foto da peça no link compartilhado (WhatsApp, Instagram). Sem foto,
      // vai a logo — antes o link saía sem imagem nenhuma.
      images: foto
        ? [{ url: foto.src, width: foto.largura, height: foto.altura, alt: produto.nome }]
        : [{ url: "/opengraph-image.png", width: 1200, height: 630, alt: SITE.nomeCompleto }],
    },
    other: {
      ...(categoria ? { "product:category": categoria.nome } : {}),
      // Preço da peça para quem lê Open Graph de produto (catálogos e redes): o menor, em reais.
      "product:price:amount": produto.preco.toFixed(2),
      "product:price:currency": "BRL",
    },
  };
}

/** Começo de um texto, sem quebra de linha, cortado em palavra inteira até `max` caracteres. */
function inicioDoTexto(texto: string, max: number): string {
  const limpo = texto.replace(/\s+/g, " ").trim();
  if (!limpo) return "";
  if (limpo.length <= max) return /[.!?…]$/.test(limpo) ? limpo : `${limpo}.`;
  const corte = limpo.slice(0, max + 1);
  const ate = corte.lastIndexOf(" ");
  return `${corte.slice(0, ate > 0 ? ate : max).replace(/[\s,;:.\-–—]+$/, "")}…`;
}

export default async function PaginaProduto({ params }: Props) {
  const { categoria: catSlug, produto: prodSlug } = await params;
  const produto = await acharProduto(catSlug, prodSlug);
  if (!produto) {
    // O endereço leva o ID do Bling no fim: se o nome mudou lá, ou se o produto
    // foi inativado e substituído (matracas, 21/10/2026), o link antigo
    // (WhatsApp, Instagram, Google) segue para a página nova em vez de dar 404.
    const destino = destinoDoEnderecoAntigo(prodSlug, (await buscarCatalogo()).produtos);
    if (destino) permanentRedirect(destino);
    notFound();
  }

  const categoria = categoriaPorSlug(catSlug);
  if (!categoria) notFound();

  const estoque = disponibilidade(produto);
  // Campanha "2027 de Kambada" (20/12/2026): desconto da faixa desta peça com o cupom.
  const desconto = produto.idBling ? ((await selosDeDesconto()).get(produto.idBling) ?? 0) : 0;
  const comCupom = (v: number) => formatarReais(Math.round(Math.round(v * 100) * (100 - desconto) / 100) / 100);
  const temFaixa =
    produto.precoMaximo !== undefined && produto.precoMaximo !== produto.preco;
  const umaVariacaoSo =
    produto.variacoes.length === 1 && produto.variacoes[0] === "Único";

  const foto = fotoDoProduto(produto);
  // Foto de cada opção (estampa) — a página troca ao escolher. Opção sem foto
  // própria nem de estampa fica de fora e mostra a foto do produto.
  const fotosPorOpcao: Record<number, FotoProduto> = {};
  for (const o of produto.opcoes ?? []) {
    const f = fotoDaOpcao(produto, o);
    if (f) fotosPorOpcao[o.idBling] = f;
  }
  // Abre mostrando a primeira opção disponível que tenha foto própria — não a
  // estampa esgotada do produto-pai.
  const primeiraComFoto = (produto.opcoes ?? []).find((o) => o.quantidade > 0 && fotosPorOpcao[o.idBling]);
  const fotoInicial = primeiraComFoto ? fotosPorOpcao[primeiraComFoto.idBling] : foto;
  const medidas = tabelaDeMedidas(produto);
  const avaliacoes = avaliacoesDoProduto(await listarAvaliacoes(), chaveDoProduto(produto));

  /**
   * Opções que podem ir para o carrinho: precisam de ID no Bling e de
   * embalagem conhecida para o frete. Peça sem nenhuma delas é vendida pelo
   * WhatsApp — melhor do que cotar frete com medida inventada.
   */
  const opcoesCompraveis = produto.idBling
    ? (produto.opcoes ?? []).filter((o) => embalagemDe(produto, o) !== null)
    : [];

  /**
   * Dado estruturado para o Google. Vale a pena mesmo sem carrinho: é o que
   * faz a peça aparecer com preço e disponibilidade no resultado de busca.
   */
  const descricaoDaPagina = `${produto.nome}, peça da Kambada, de São Luís do Maranhão.`;
  const urlDaPeca = `${SITE.url}/loja/${catSlug}/${prodSlug}`;
  const disponibilidadeSchema = produto.sobEncomenda
    ? "https://schema.org/BackOrder"
    : estoque.disponivel
      ? "https://schema.org/InStock"
      : "https://schema.org/OutOfStock";
  // Desistência em 7 dias (CDC art. 49), como em /trocas-e-devolucoes.
  const politicaDeDevolucao = {
    "@type": "MerchantReturnPolicy",
    applicableCountry: "BR",
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
    merchantReturnDays: 7,
    merchantReturnLink: `${SITE.url}/trocas-e-devolucoes`,
  };
  const migalhas = {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Início", item: SITE.url },
      { "@type": "ListItem", position: 2, name: "Loja", item: `${SITE.url}/loja` },
      { "@type": "ListItem", position: 3, name: categoria.nome, item: `${SITE.url}/loja/${categoria.slug}` },
      { "@type": "ListItem", position: 4, name: produto.nome, item: urlDaPeca },
    ],
  };
  const peca = {
    "@type": "Product",
    name: produto.nome,
    url: urlDaPeca,
    // Sem código próprio no catálogo do site: o identificador é o do produto no ERP.
    ...(produto.idBling ? { sku: String(produto.idBling) } : {}),
    category: categoria.nome,
    // O Google exige descrição; sem texto próprio do produto, cai na da página.
    description: produto.descricao?.trim() || descricaoDaPagina,
    brand: { "@type": "Brand", name: SITE.nome },
    ...(foto ? { image: `${SITE.url}${foto.src}` } : {}),
    // "MadeToOrder" não existe na lista do Google (aviso do Search Console,
    // 26/10): peça sob encomenda vai como BackOrder.
    // Peça com faixa de preço (opções de valores diferentes) vai como
    // AggregateOffer, com o menor e o maior; preço único, como Offer.
    offers: temFaixa
      ? {
          "@type": "AggregateOffer",
          lowPrice: produto.preco,
          highPrice: produto.precoMaximo,
          offerCount: produto.opcoes?.length || produto.variacoes.length || 1,
          priceCurrency: "BRL",
          url: urlDaPeca,
          availability: disponibilidadeSchema,
          hasMerchantReturnPolicy: politicaDeDevolucao,
        }
      : {
          "@type": "Offer",
          price: produto.preco,
          priceCurrency: "BRL",
          url: urlDaPeca,
          availability: disponibilidadeSchema,
          hasMerchantReturnPolicy: politicaDeDevolucao,
        },
    // Só avaliação de peça, de compra verificada, aprovada e autorizada —
    // a nota do SITE (selo) nunca entra aqui.
    ...(avaliacoes.media !== null
      ? {
          aggregateRating: { "@type": "AggregateRating", ratingValue: avaliacoes.media, reviewCount: avaliacoes.lista.length, bestRating: 5, worstRating: 1 },
          review: avaliacoes.lista.slice(0, 5).map((a) => ({
            "@type": "Review",
            author: { "@type": "Person", name: a.nome },
            datePublished: a.em.slice(0, 10),
            reviewRating: { "@type": "Rating", ratingValue: a.nota, bestRating: 5, worstRating: 1 },
            ...(a.texto ? { reviewBody: a.texto } : {}),
          })),
        }
      : {}),
  };
  const dadosEstruturados = { "@context": "https://schema.org", "@graph": [migalhas, peca] };

  return (
    <>
      <script
        type="application/ld+json"
        // Nome, descrição e avaliação vêm de fora (Bling e clientes): "<" vai
        // escapado para o texto nunca fechar a tag do script.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(dadosEstruturados).replace(/</g, "\\u003c") }}
      />

      <section className="border-b border-borda">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
          <nav aria-label="Trilha" data-area="produto-trilha" className="font-display text-sm font-semibold">
            <Link
              href="/loja"
              className="text-texto-tenue hover:text-kambada-amarelo-escuro"
            >
              Loja
            </Link>
            <span aria-hidden="true" className="px-2 text-texto-tenue">
              ›
            </span>
            <Link
              href={`/loja/${categoria.slug}`}
              className="text-texto-tenue hover:text-kambada-amarelo-escuro"
            >
              {categoria.nome}
            </Link>
          </nav>

          <ProvedorOpcaoAtiva inicial={opcoesCompraveis.length === 1 ? opcoesCompraveis[0].idBling : null}>
          <div className="mt-8 grid gap-10 lg:grid-cols-2 lg:gap-14">
            <FotoAtiva
              nome={produto.nome}
              padrao={fotoInicial}
              porOpcao={fotosPorOpcao}
              galeria={galeriaDoProduto(produto)}
              porSuporte={fotosDosSuportes(produto.nome)}
            />

            <div className="flex flex-col">
              {desconto > 0 && (
                <p className="mb-3 w-fit rounded-full bg-kambada-amarelo px-3 py-1 font-display text-sm font-extrabold text-kambada-grafite">
                  −{desconto}% com o cupom {KAMBADA_2027.codigo}
                </p>
              )}
              {ehEdicaoLimitada(produto.nome) && (
                <p className="mb-3 w-fit rounded-full bg-kambada-grafite px-3 py-1 text-xs font-bold uppercase tracking-wider text-kambada-amarelo">{ROTULO_EDICAO_LIMITADA}</p>
              )}
              <h1 className="font-display text-3xl leading-tight font-extrabold text-balance sm:text-4xl">
                {produto.nome}
              </h1>

              <p className="mt-5 font-display text-3xl font-bold">
                {precoExibido(produto)}
              </p>
              {desconto > 0 && (
                <p className="mt-1 text-sm font-semibold">
                  Com o cupom <span className="font-mono">{KAMBADA_2027.codigo}</span>:{" "}
                  {temFaixa && produto.precoMaximo ? `${comCupom(produto.preco)} a ${comCupom(produto.precoMaximo)}` : comCupom(produto.preco)}{" "}
                  até {KAMBADA_2027.fim.split("-").reverse().slice(0, 2).join("/")}. Digite o cupom no checkout.
                </p>
              )}
              {temFaixa && (
                <p className="mt-1 text-sm text-texto-tenue">
                  {(produto.opcoes ?? []).some((o) => o.atributos?.suporte)
                    ? "O preço muda com o suporte."
                    : "O preço varia conforme o tamanho escolhido."}
                </p>
              )}

              <p
                className={`mt-4 inline-flex w-fit rounded-full px-3 py-1 text-xs font-semibold ${
                  estoque.disponivel
                    ? "bg-kambada-amarelo text-kambada-grafite"
                    : "border border-borda text-texto-tenue"
                }`}
              >
                {estoque.texto}
              </p>
              {avaliacoes.media !== null ? (
                <a href="#avaliacoes" data-alvo="ver-avaliacoes" className="mt-3 inline-flex w-fit items-center gap-2 text-sm text-texto-suave hover:underline">
                  <span aria-hidden="true" className="text-kambada-amarelo-escuro">★</span>
                  <span>
                    <strong className="font-display text-texto">{avaliacoes.media.toFixed(1).replace(".", ",")}</strong> de 5 ·{" "}
                    {avaliacoes.lista.length} {avaliacoes.lista.length === 1 ? "avaliação" : "avaliações"} de quem comprou
                  </span>
                </a>
              ) : (
                <SeloNotaDoSite className="mt-3" />
              )}

              {opcoesCompraveis.length > 0 && estoque.disponivel && (
                <>
                  <AdicionarAoCarrinho
                    slug={produto.slug}
                    categoria={produto.categoria}
                    nome={produto.nome}
                    opcoes={opcoesCompraveis}
                    sobEncomenda={produto.sobEncomenda || produto.estoqueLivre}
                    temGuiaDeTamanhos={Boolean(medidas)}
                    fotosPorOpcao={Object.fromEntries(Object.entries(fotosPorOpcao).map(([id, f]) => [id, f.src]))}
                  />
                  {medidas && <GuiaDeTamanhos tabela={medidas} />}
                  <p className="mt-2 text-sm text-texto-suave">
                    Prefere conversar antes?{" "}
                    <LinkWhatsApp
                      origem="produto-duvida"
                      href={linkWhatsApp(`Oi! Tenho uma dúvida sobre a peça "${produto.nome}".`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-texto underline underline-offset-4 hover:text-kambada-amarelo-escuro"
                    >
                      Chame no WhatsApp
                    </LinkWhatsApp>
                  </p>
                  {/* Frete antes do carrinho (17/11/2026). Sem a cotação ligada, o campo não aparece. */}
                  {freteConfigurado() && (
                    <FreteDaPeca
                      opcoes={opcoesCompraveis.map((o) => ({ idBling: o.idBling, quantidade: o.quantidade }))}
                      semLimite={Boolean(produto.sobEncomenda || produto.estoqueLivre)}
                    />
                  )}
                </>
              )}

              {opcoesCompraveis.length === 0 && !umaVariacaoSo && (
                <div className="mt-8">
                  <h2 className="font-display text-sm font-semibold text-texto-tenue uppercase">
                    Opções disponíveis
                  </h2>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {produto.variacoes.map((v) => (
                      <li
                        key={v}
                        className="rounded-full border border-borda px-4 py-2 text-sm"
                      >
                        {v}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 text-sm text-texto-suave">
                    Diga qual quer na mensagem; a gente confirma na hora.
                  </p>
                </div>
              )}

              {/* Sem carrinho para esta peça (sem embalagem conhecida, ou
                  catálogo local sem ID do Bling): o WhatsApp é a compra. */}
              {!(opcoesCompraveis.length > 0 && estoque.disponivel) && (
              <div className="mt-10">
                {estoque.disponivel ? (
                  <LinkWhatsApp
                    origem="produto-pedir"
                    href={linkWhatsApp(
                      `Oi! Quero esta peça: ${produto.nome} — ${precoEmReais(produto.preco)}${
                        umaVariacaoSo
                          ? ""
                          : ` (opções: ${produto.variacoes.join(", ")})`
                      }. Ainda tem disponível?`,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block rounded-full bg-kambada-amarelo px-8 py-4 font-display font-semibold text-kambada-grafite transition-colors hover:bg-kambada-amarelo-escuro"
                  >
                    Pedir pelo WhatsApp
                  </LinkWhatsApp>
                ) : (
                  <>
                    <p className="inline-block rounded-full border border-borda px-8 py-4 font-display font-semibold text-texto-tenue">
                      {produto.emBreve ? "Em breve" : "Esgotado no momento"}
                    </p>
                    <p className="mt-4 text-sm text-texto-suave">
                      {produto.emBreve ? "Lançamento: esta peça está chegando." : "Esta peça é feita em lote pequeno."}{" "}
                      <LinkWhatsApp
                        origem="produto-esgotado"
                        href={linkWhatsApp(
                          produto.emBreve
                            ? `Oi! Vi a peça "${produto.nome}" no site, como lançamento. Me avisa quando chegar?`
                            : `Oi! A peça "${produto.nome}" está esgotada no site. Me avisa quando voltar?`,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-texto underline underline-offset-4 hover:text-kambada-amarelo-escuro"
                      >
                        {produto.emBreve ? "Me avise quando chegar" : "Me avise quando voltar"}
                      </LinkWhatsApp>
                    </p>
                  </>
                )}
              </div>
              )}

              {produto.descricao && (
                <div className="mt-8 border-t border-borda pt-6 leading-relaxed whitespace-pre-line">
                  {produto.descricao}
                </div>
              )}

              <ul className="mt-8 space-y-2 border-t border-borda pt-6 text-sm leading-relaxed text-texto-suave">
                {ehPintadaAMao(produto) && (
                  <li className="rounded-xl bg-superficie px-4 py-3 font-medium text-texto">
                    <span aria-hidden="true">🎨</span> {textoDeProducao(produto)}
                  </li>
                )}
                {ehEstampadaSobPedido(produto.nome) && (
                  <li className="rounded-xl bg-superficie px-4 py-3 font-medium text-texto">
                    <span aria-hidden="true">🆕</span> {textoDeProducao(produto)}
                  </li>
                )}
                <li><span aria-hidden="true">📦</span> {TEXTO_POSTAGEM}.</li>
                <li><span aria-hidden="true">🚚</span> Frete grátis a partir de {formatarReais(FRETE_GRATIS_A_PARTIR_DE)} na entrega mais barata.</li>
                <li><span aria-hidden="true">📍</span> Retirada grátis no ateliê, em São Luís.</li>
                <li><span aria-hidden="true">💳</span> {TEXTO_REGRA_PARCELAS}</li>
                <li>
                  <span aria-hidden="true">↩️</span> Trocas e devoluções pelo Código de Defesa do Consumidor —{" "}
                  <Link href="/trocas-e-devolucoes" data-alvo="trocas-e-devolucoes" className="font-semibold text-texto underline underline-offset-4">
                    veja como
                  </Link>
                  .
                </li>
              </ul>

              <p className="mt-6 text-sm leading-relaxed text-texto-suave">
                Feito em São Luís. Preço e estoque vêm direto do nosso sistema.
              </p>
            </div>
          </div>
          </ProvedorOpcaoAtiva>
        </div>
      </section>

      <AvaliacoesDaPeca media={avaliacoes.media} lista={avaliacoes.lista} />

      <section>
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <Link
            href={`/loja/${categoria.slug}`}
            data-alvo="ver-todas-da-categoria"
            className="font-display font-semibold text-texto underline underline-offset-4 hover:text-kambada-amarelo-escuro"
          >
            ← Ver todas as peças de {categoria.nome}
          </Link>
        </div>
      </section>
    </>
  );
}
