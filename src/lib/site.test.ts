import { describe, expect, it } from "vitest";
import { ARTIGOS, artigoPorSlug, artigosPublicados, dataPorExtenso, estaPublicado, hojeEmSaoLuis } from "./artigos";
import { FOTOS, GALERIA_SOBRE } from "./fotos";
import {
  CATEGORIAS,
  PRODUTOS,
  categoriaPorSlug,
  disponibilidade,
  precoEmReais,
  precoExibido,
  produtosDaCategoria,
} from "./catalogo";
import { EH_PRODUCAO, NAV, REDES, SITE, WHATSAPP, linkWhatsApp } from "./site";

describe("linkWhatsApp", () => {
  it("monta o link com o número oficial da Kambada", () => {
    expect(linkWhatsApp()).toContain(`https://wa.me/${WHATSAPP.numero}?text=`);
  });

  it("usa a saudação padrão quando nenhuma mensagem é passada", () => {
    expect(linkWhatsApp()).toContain(encodeURIComponent(WHATSAPP.saudacao));
  });

  it("escapa acento, espaço e pontuação da mensagem", () => {
    const link = linkWhatsApp("Quero minha peça, e aí?");
    expect(link).toContain("Quero%20minha%20pe%C3%A7a%2C%20e%20a%C3%AD%3F");
    // Nada de caractere cru na query que quebre a URL.
    const query = link.slice(link.indexOf("?text=") + "?text=".length);
    expect(query).not.toMatch(/[ ç?&#]/);
  });

  it("preserva o emoji usado nas campanhas", () => {
    expect(linkWhatsApp("Bora 🦀")).toContain(encodeURIComponent("🦀"));
  });
});

describe("navegação", () => {
  it("aponta para as rotas que existem no projeto", () => {
    expect(NAV.map((i) => i.href)).toEqual([
      "/",
      "/loja",
      "/encomendas",
      "/sobre",
      "/cultura",
      "/kambadaplay",
      "/contato",
    ]);
  });

  it("não tem href duplicado", () => {
    const hrefs = NAV.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});

describe("artigos do blog", () => {
  it("tem dez artigos (três de Natal programados), o mais novo primeiro", () => {
    expect(ARTIGOS).toHaveLength(10);
    const datas = ARTIGOS.map((a) => a.data);
    expect([...datas].sort().reverse()).toEqual(datas);
  });

  it("toda foto de artigo tem texto alternativo, crédito e fonte", () => {
    for (const artigo of ARTIGOS) {
      const fotos = [artigo.capa, ...artigo.blocos.flatMap((b) => (b.tipo === "imagem" ? [b.imagem] : []))];
      for (const foto of fotos) {
        expect(foto.alt.length).toBeGreaterThan(20);
        expect(foto.credito.length).toBeGreaterThan(2);
        expect(foto.fonte).toMatch(/^https:\/\//);
      }
      // A capa não se repete no corpo do mesmo artigo.
      expect(fotos.slice(1).map((f) => f.src)).not.toContain(artigo.capa.src);
    }
  });

  it("todo artigo segue o padrão: perguntas, fontes, leia também e palavras-chave", () => {
    for (const artigo of ARTIGOS) {
      expect(artigo.perguntas.length).toBeGreaterThanOrEqual(3);
      expect(artigo.fontes.length).toBeGreaterThanOrEqual(2);
      expect(artigo.fontes.every((f) => f.href.startsWith("https://"))).toBe(true);
      expect(artigo.palavrasChave.length).toBeGreaterThanOrEqual(5);
      expect(artigo.blocos.some((b) => b.tipo === "links" && b.titulo === "Leia também")).toBe(true);
    }
  });

  it("publicação programada: artigo só aparece a partir da data, no horário de São Luís", () => {
    // 05/12 às 23h em São Luís ainda é 06/12 02h em UTC: o guia de Natal não pode aparecer antes.
    const vespera = new Date("2026-12-06T02:00:00Z");
    expect(hojeEmSaoLuis(vespera)).toBe("2026-12-05");
    expect(artigosPublicados(vespera).map((a) => a.slug)).not.toContain("natal-em-sao-luis-2026");
    const dia6 = new Date("2026-12-06T12:00:00Z");
    const publicados = artigosPublicados(dia6).map((a) => a.slug);
    expect(publicados).toContain("natal-em-sao-luis-2026");
    expect(publicados).not.toContain("natal-solidario-e-musica-sesc-sao-luis-2026");
    expect(publicados).not.toContain("roteiro-natal-centro-historico-sao-luis");
    expect(artigosPublicados(new Date("2026-12-11T12:00:00Z")).length).toBe(ARTIGOS.length);
  });

  it("artigo não aponta para outro que ainda não saiu na data dele", () => {
    for (const artigo of ARTIGOS) {
      for (const bloco of artigo.blocos) {
        if (bloco.tipo !== "links") continue;
        for (const link of bloco.itens.filter((l) => l.href.startsWith("/cultura/"))) {
          const alvo = artigoPorSlug(link.href.replace("/cultura/", ""));
          // Vale para artigo já no ar apontar para um mais novo que também já saiu.
          expect(!!alvo && (alvo.data <= artigo.data || estaPublicado(alvo)), `${artigo.slug} → ${link.href}`).toBe(true);
        }
      }
    }
  });

  it("links internos dos artigos apontam para artigos que existem", () => {
    for (const artigo of ARTIGOS) {
      for (const bloco of artigo.blocos) {
        if (bloco.tipo !== "links") continue;
        for (const link of bloco.itens.filter((l) => l.href.startsWith("/cultura/"))) {
          expect(artigoPorSlug(link.href.replace("/cultura/", ""))).toBeDefined();
        }
      }
    }
  });

  it("título para o Google cabe no resultado de busca", () => {
    for (const artigo of ARTIGOS) {
      expect((artigo.tituloSeo ?? artigo.titulo).length).toBeLessThanOrEqual(60);
    }
  });

  it("todo artigo tem descrição para o Google entre 70 e 160 caracteres", () => {
    for (const artigo of ARTIGOS) {
      expect(artigo.descricaoSeo, artigo.slug).toBeTruthy();
      expect(artigo.descricaoSeo!.length, artigo.slug).toBeGreaterThanOrEqual(70);
      expect(artigo.descricaoSeo!.length, artigo.slug).toBeLessThanOrEqual(160);
    }
  });

  it("cada artigo tem slug único, título, resumo e conteúdo", () => {
    const slugs = ARTIGOS.map((a) => a.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    for (const artigo of ARTIGOS) {
      expect(artigo.slug).toMatch(/^[a-z0-9-]+$/);
      expect(artigo.titulo.length).toBeGreaterThan(10);
      expect(artigo.resumo.length).toBeGreaterThan(40);
      expect(artigo.blocos.length).toBeGreaterThan(3);
      expect(artigo.data).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("localiza artigo pelo slug e devolve indefinido para slug inválido", () => {
    expect(artigoPorSlug(ARTIGOS[0].slug)?.titulo).toBe(ARTIGOS[0].titulo);
    expect(artigoPorSlug("nao-existe")).toBeUndefined();
  });

  it("formata a data em português sem escorregar de fuso", () => {
    // Fuso adiantado costuma jogar a data para o dia anterior; o formatador
    // fixa meio-dia UTC justamente para isso não acontecer.
    expect(dataPorExtenso("2026-08-30")).toContain("30");
    expect(dataPorExtenso("2026-08-30")).toContain("agosto");
  });
});

describe("fotos", () => {
  it("toda foto tem texto alternativo descritivo", () => {
    for (const [chave, foto] of Object.entries(FOTOS)) {
      expect(foto.arquivo, chave).toMatch(/^\/fotos\/[a-z0-9-]+\.webp$/);
      // Alt curto demais não descreve nada a quem usa leitor de tela.
      expect(foto.alt.length, chave).toBeGreaterThan(25);
      expect(foto.alt, chave).not.toMatch(/^(foto|imagem|img)\b/i);
      expect(foto.largura, chave).toBeGreaterThan(0);
      expect(foto.altura, chave).toBeGreaterThan(0);
    }
  });

  it("não repete a mesma foto dentro da galeria", () => {
    const arquivos = GALERIA_SOBRE.map((f) => f.arquivo);
    expect(new Set(arquivos).size).toBe(arquivos.length);
  });

  it("as fotos de categoria apontam para arquivos distintos", () => {
    const usadas = CATEGORIAS.filter((c) => c.foto).map((c) => c.foto!.arquivo);
    expect(usadas.length).toBeGreaterThan(0);
    expect(new Set(usadas).size).toBe(usadas.length);
  });
});

describe("catálogo", () => {
  it("todo produto tem slug único e pertence a uma categoria existente", () => {
    const slugs = PRODUTOS.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    const validas = new Set(CATEGORIAS.map((c) => c.slug));
    for (const p of PRODUTOS) {
      expect(p.slug).toMatch(/^[a-z0-9-]+$/);
      expect(validas.has(p.categoria), `categoria de ${p.slug}`).toBe(true);
      expect(p.preco).toBeGreaterThan(0);
      expect(p.variacoes.length).toBeGreaterThan(0);
    }
  });

  it("nenhuma categoria fica vazia — vitrine sem produto é link quebrado", () => {
    for (const c of CATEGORIAS) {
      expect(produtosDaCategoria(c.slug).length, c.nome).toBeGreaterThan(0);
    }
  });

  it("faixa de preço nunca é invertida", () => {
    for (const p of PRODUTOS) {
      if (p.precoMaximo) {
        expect(p.precoMaximo, p.slug).toBeGreaterThanOrEqual(p.preco);
      }
    }
  });

  it("formata preço em real brasileiro", () => {
    const formatado = precoEmReais(89.9);
    expect(formatado).toContain("89,90");
    expect(formatado).toContain("R$");
  });

  it("mostra faixa quando há variação de preço, e valor único quando não há", () => {
    const comFaixa = PRODUTOS.find((p) => p.precoMaximo);
    expect(comFaixa).toBeDefined();
    expect(precoExibido(comFaixa!)).toContain(" a ");

    const semFaixa = PRODUTOS.find((p) => !p.precoMaximo)!;
    expect(precoExibido(semFaixa)).not.toContain(" a ");
  });

  it("não expõe o saldo exato de estoque na vitrine", () => {
    const poucas = disponibilidade({ ...PRODUTOS[0], quantidade: 3 });
    expect(poucas.texto).toBe("Últimas unidades");
    expect(poucas.texto).not.toMatch(/\d/);

    expect(disponibilidade({ ...PRODUTOS[0], quantidade: 0 }).disponivel).toBe(
      false,
    );
    expect(disponibilidade({ ...PRODUTOS[0], quantidade: 40 }).texto).toBe(
      "Disponível",
    );
  });

  it("localiza categoria pelo slug e recusa slug inválido", () => {
    expect(categoriaPorSlug("camisas")?.nome).toBe("Camisas");
    expect(categoriaPorSlug("nao-existe")).toBeUndefined();
  });
});

describe("proteção contra indexação indevida", () => {
  it("não se considera produção sem NEXT_PUBLIC_SITE_URL definida", () => {
    // Nos testes a variável não existe — é exatamente o caso do endereço
    // temporário da Hostinger, que não pode competir no Google com o site
    // que está vendendo hoje.
    expect(process.env.NEXT_PUBLIC_SITE_URL).toBeUndefined();
    expect(EH_PRODUCAO).toBe(false);
  });

  it("o domínio oficial não tem barra final, que quebraria a comparação exata", () => {
    // EH_PRODUCAO compara a variável de ambiente com SITE.url por igualdade
    // estrita. Uma barra final aqui faria o site nunca se reconhecer como
    // produção, e ele ficaria invisível ao Google para sempre.
    const oficial: string = SITE.url;
    expect(oficial.endsWith("/")).toBe(false);
    expect(oficial).toBe(oficial.trim());
  });
});

describe("dados institucionais", () => {
  it("usa o domínio de produção, sem barra final", () => {
    expect(SITE.url).toBe("https://somoskambada.com.br");
    expect(SITE.url.endsWith("/")).toBe(false);
  });

  it("aponta todas as redes para https", () => {
    for (const rede of REDES) {
      expect(rede.url.startsWith("https://")).toBe(true);
    }
  });
});
