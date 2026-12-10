/**
 * Constantes do site. Ponto único de verdade para dados institucionais.
 * Nada aqui é inventado: tudo veio do site em produção (somoskambada.com.br,
 * lido em 2026-08-30) ou foi confirmado pelo Alexandre. Dado desconhecido
 * fica ausente e vira pendência — nunca é preenchido por suposição.
 */

import { FOTOS, type Foto } from "./fotos";

export const SITE = {
  nome: "Kambada",
  nomeCompleto: "Somos Kambada",
  razaoSocial: "Somos Kambada LTDA",
  cnpj: "51.894.535/0001-94",
  /** Inscrição estadual (MA), como sai no emitente das NF-e autorizadas (NF 44, 09/12/2026). */
  inscricaoEstadual: "128194383",
  descricao:
    "Marca maranhense que celebra o Bumba Meu Boi, o reggae e as tradições da Ilha do Amor. Moda e arte que vestem cultura.",
  url: "https://somoskambada.com.br",
  locale: "pt-BR",
} as const;

/**
 * O site só se declara "produção" quando NEXT_PUBLIC_SITE_URL for definida
 * explicitamente com o domínio oficial. Em qualquer outro lugar — endereço
 * temporário da Hostinger, pré-visualização, máquina local — o site pede
 * para não ser indexado.
 *
 * O padrão é fechado de propósito: enquanto o site atual estiver vendendo em
 * somoskambada.com.br, um endereço de teste indexado viraria conteúdo
 * duplicado e competiria com ele no Google.
 */
export const EH_PRODUCAO = process.env.NEXT_PUBLIC_SITE_URL === SITE.url;

/** Número oficial de atendimento, extraído dos links do site atual. */
export const WHATSAPP = {
  numero: "5598984435295",
  exibicao: "(98) 98443-5295",
  // Sem "Bom dia": o site é estático e a saudação não sabe que horas são.
  saudacao: "Bora vestir o Maranhão? Vim pelo site e quero conversar.",
} as const;

export function linkWhatsApp(mensagem: string = WHATSAPP.saudacao): string {
  return `https://wa.me/${WHATSAPP.numero}?text=${encodeURIComponent(mensagem)}`;
}

/**
 * Caixas da loja (criadas pelo Alexandre na Hostinger em 10/10/2026). Cada uma
 * tem um papel: pedidos@ só manda os e-mails automáticos; contato@ recebe
 * dúvidas e reclamações; encomendas@ recebe pedidos maiores (B2B, B2C, B2G).
 * Todas encaminham cópia para o Gmail da loja.
 */
export const EMAILS = {
  pedidos: "pedidos@somoskambada.com.br",
  contato: "contato@somoskambada.com.br",
  encomendas: "encomendas@somoskambada.com.br",
} as const;

export const REDES = [
  { nome: "Instagram", url: "https://www.instagram.com/somos.kambada" },
  { nome: "TikTok", url: "https://www.tiktok.com/@somos.kambada" },
  { nome: "Threads", url: "https://www.threads.com/@somos.kambada" },
] as const;

/**
 * Navegação. Todo item aponta para uma rota que existe de fato — há teste
 * garantindo isso, para nunca surgir link quebrado no menu.
 */
export const NAV = [
  { rotulo: "Início", href: "/" },
  { rotulo: "Loja", href: "/loja" },
  { rotulo: "Encomendas", href: "/encomendas" },
  { rotulo: "Sobre", href: "/sobre" },
  { rotulo: "Cultura", href: "/cultura" },
  { rotulo: "Play", href: "/kambadaplay" },
  { rotulo: "Contato", href: "/contato" },
] as const;

/** Pós-venda — no rodapé de todas as páginas. */
export const POS_VENDA = [
  { rotulo: "Acompanhar pedido", href: "/pedido" },
  { rotulo: "Reclamação, troca ou devolução", href: "/pedido/atendimento" },
  { rotulo: "Trocas e devoluções", href: "/trocas-e-devolucoes" },
  { rotulo: "Termos de Compra", href: "/termos" },
  { rotulo: "Política de Privacidade", href: "/privacidade" },
] as const;

/**
 * Casos de encomenda corporativa — kits, placas e porta-chaves feitos sob
 * medida para eventos e empresas.
 *
 * Cada nome aqui precisa de autorização do PRÓPRIO cliente, confirmada
 * pelo Alexandre — não basta a peça ter aparecido numa foto interna:
 *
 * - Senac: autorizado. Contrato assinado, autorização registrada no
 *   orçamento — confirmado pelo Alexandre em 2026-09-03.
 * - Ildo Rocha: autorização verbal existe, mas o Alexandre pediu
 *   explicitamente para NÃO publicar ainda (2026-09-03). Fica de fora até
 *   ele confirmar.
 *
 * Qualquer nome novo entra do mesmo jeito: só depois de confirmação
 * explícita, cliente a cliente.
 */
export type CasoEncomenda = {
  empresa: string;
  descricao: string;
  /** Prova visual — sem foto, "já fizemos" fica só na palavra. */
  fotos: Foto[];
};

export const ENCOMENDAS_PORTFOLIO: CasoEncomenda[] = [
  {
    empresa: "Senac Fecomércio Sesc",
    descricao:
      "Duas encomendas — Congresso Financeiro e Restaurante Escola — com kit de boas-vindas, matracas, ecobags e placas personalizadas para a comemoração dos 80 anos do Senac em São Luís.",
    fotos: [
      FOTOS.encomendaSenacMostruario,
      FOTOS.encomendaSenacIlhaDoAmor,
      FOTOS.encomendaSenacKitCompleto,
    ],
  },
];

/**
 * Medidores de analytics já em uso no site atual — migram na Fase 1.
 * Só carregam em produção.
 */
export const ANALYTICS = {
  ga4: "G-1LGMQVBGL3",
  googleAds: "AW-17510432449",
} as const;
