import type { Metadata } from "next";
import { DM_Sans, Poppins } from "next/font/google";
import Analytics from "@/components/Analytics";
import RegistrarOrigem from "@/components/Atribuicao";
import ContadorVisitas from "@/components/ContadorVisitas";
import MedidorDeVelocidade from "@/components/MedidorDeVelocidade";
import MedidorDeVisitas from "@/components/MedidorDeVisitas";
import BotaoWhatsApp from "@/components/BotaoWhatsApp";
import Cabecalho from "@/components/Cabecalho";
import AvisoAdicionado from "@/components/carrinho/AvisoAdicionado";
import { ProvedorCarrinho } from "@/components/carrinho/ProvedorCarrinho";
import PopupBlackKambada from "@/components/PopupBlackKambada";
import PopupNatal from "@/components/PopupNatal";
import PesquisaSatisfacao from "@/components/PesquisaSatisfacao";
import Rodape from "@/components/Rodape";
import { EH_PRODUCAO, SITE } from "@/lib/site";
import "./globals.css";

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  display: "swap",
});

/**
 * "optional" no texto corrido (08/10/2026): com "swap", no celular o
 * parágrafo de abertura era desenhado de novo quando a fonte chegava, 2,2 s
 * depois — e era isso que o Google media como fim do carregamento (LCP
 * 3,7 s). Com "optional", se a fonte não chega a tempo na primeira visita, o
 * texto fica na fonte do sistema (com medidas ajustadas pelo next/font) e não
 * pula; da segunda visita em diante, a fonte já está em cache.
 */
const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  display: "optional",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  // Manifesto da loja (rota em app/manifest.webmanifest); o layout do Play troca pelo do app.
  manifest: "/manifest.webmanifest",
  title: {
    default: "Moda Maranhense: Tradição e Identidade Cultural | Somos Kambada",
    template: "%s | Somos Kambada",
  },
  description: SITE.descricao,
  // Sem `url` e sem canonical aqui, de propósito: o que o layout declara é
  // herdado por todas as páginas, e toda página acabava dizendo ao Google que
  // o endereço dela era o da home. Cada página indexável declara os seus.
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: SITE.nomeCompleto,
  },
  robots: EH_PRODUCAO
    ? { index: true, follow: true }
    : { index: false, follow: false },
};

/**
 * Aplica o tema salvo antes de a página pintar, para não haver o flash de
 * fundo escuro em quem escolheu claro (e vice-versa). Precisa ser síncrono e
 * inline; por isso não passa pelo React.
 */
const SCRIPT_TEMA = `
(function () {
  try {
    var t = localStorage.getItem('kambada-tema');
    if (t === 'claro' || t === 'escuro') {
      document.documentElement.dataset.tema = t;
    }
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${poppins.variable} ${dmSans.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body className="flex min-h-full flex-col bg-fundo text-texto">
        <a
          href="#conteudo"
          className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-4 focus:rounded-md focus:bg-kambada-amarelo focus:px-4 focus:py-2 focus:font-semibold focus:text-kambada-grafite"
        >
          Pular para o conteúdo
        </a>
        <ProvedorCarrinho>
          <Cabecalho />
          <AvisoAdicionado />
          <main id="conteudo" className="flex-1">
            {children}
          </main>
          <Rodape />
          <BotaoWhatsApp />
          <PesquisaSatisfacao />
          <PopupBlackKambada />
          <PopupNatal />
        </ProvedorCarrinho>
        <Analytics />
        <RegistrarOrigem />
        <ContadorVisitas />
        <MedidorDeVisitas />
        <MedidorDeVelocidade />
      </body>
    </html>
  );
}
