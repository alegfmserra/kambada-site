"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { fracaoRolada, hojeSaoLuis, podeAparecerEm } from "@/lib/campanhas/black";
import { GATILHO_NATAL as GATILHO, NATAL, ecobagDeNatalDisponivel, natalNoAr } from "@/lib/campanhas/natal";
import { evento } from "@/lib/analytics/eventos";

const CHAVE = "kambada-natal-2026";
const CHAVE_PAGINAS = "kambada-natal-paginas";
/** Volta a aparecer, no máximo, de 12 em 12 horas por navegador. */
const VOLTA_EM_MS = 12 * 3_600_000;

function contarPagina(): number {
  try {
    const n = Number(sessionStorage.getItem(CHAVE_PAGINAS) ?? 0) + 1;
    sessionStorage.setItem(CHAVE_PAGINAS, String(n));
    return n;
  } catch {
    return 1;
  }
}

/**
 * Pop-up da Ecobag de Natal (edição limitada): quadrado de 5 × 5 polegadas no computador,
 * centralizado, com a foto e o botão que leva direto à peça. Mesma regra de intenção do
 * pop-up da Black (2ª página, metade da rolagem ou 25 s) e fora das mesmas páginas.
 * Não abre se a peça esgotou. `?natal=1` na URL força a abertura para conferir o visual.
 */
export default function PopupNatal() {
  const caminho = usePathname() ?? "/";
  const [aberto, setAberto] = useState(false);
  const dialogo = useRef<HTMLDialogElement>(null);
  const ultimoContado = useRef<string | null>(null);
  const paginas = useRef(0);

  useEffect(() => {
    if (caminho.startsWith("/kambadaplay")) return;
    if (ultimoContado.current !== caminho) {
      ultimoContado.current = caminho;
      paginas.current = contarPagina();
    }
    // Quem já está na página da própria ecobag não precisa do convite.
    if (!podeAparecerEm(caminho) || caminho.includes(String(NATAL.idBling))) return;

    const forcado = new URLSearchParams(window.location.search).get("natal") === "1";
    if (forcado) {
      const t = setTimeout(() => setAberto(true), 300);
      return () => clearTimeout(t);
    }
    if (!natalNoAr(hojeSaoLuis())) return;
    try {
      const ultima = Number(localStorage.getItem(CHAVE) ?? 0);
      if (Date.now() - ultima < VOLTA_EM_MS) return;
    } catch {
      /* sem armazenamento: mostra, só não lembra */
    }

    let vivo = true;
    const abrirSeDisponivel = () => {
      void ecobagDeNatalDisponivel().then((ok) => {
        if (vivo && ok) setAberto(true);
      });
    };
    if (paginas.current >= GATILHO.paginas) {
      const t = setTimeout(abrirSeDisponivel, 1200);
      return () => {
        vivo = false;
        clearTimeout(t);
      };
    }
    const t = setTimeout(() => abrir(), GATILHO.esperaMs);
    const limpar = () => {
      clearTimeout(t);
      window.removeEventListener("scroll", aoRolar);
    };
    const abrir = () => {
      limpar();
      abrirSeDisponivel();
    };
    function aoRolar() {
      if (fracaoRolada(window.scrollY, document.documentElement.scrollHeight, window.innerHeight) >= GATILHO.rolagem) abrir();
    }
    window.addEventListener("scroll", aoRolar, { passive: true });
    return () => {
      vivo = false;
      limpar();
    };
  }, [caminho]);

  function fechar() {
    setAberto(false);
    try {
      localStorage.setItem(CHAVE, String(Date.now()));
    } catch {
      /* ok */
    }
  }

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    evento("view_promotion", { promotion_name: NATAL.nome, creative_slot: "popup", creative_name: "ecobag-natal" });
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = anterior;
    };
  }, [aberto]);

  return (
    <dialog
      ref={dialogo}
      aria-labelledby="natal-titulo"
      aria-describedby="natal-texto"
      data-area="popup-natal"
      onCancel={(e) => {
        e.preventDefault();
        fechar();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) fechar();
      }}
      className="fixed inset-0 z-[70] m-0 h-dvh max-h-none w-screen max-w-none place-items-center bg-black/70 p-4 backdrop:bg-transparent open:grid"
    >
      {aberto && (
        <div className="relative max-h-[92dvh] w-[min(480px,92vw)] overflow-x-hidden overflow-y-auto overscroll-contain rounded-3xl bg-[#1d1e20] text-white shadow-2xl sm:aspect-square">
          <button
            type="button"
            onClick={fechar}
            aria-label="Fechar"
            data-alvo="fechar"
            className="absolute right-3 top-3 z-10 grid h-11 w-11 place-items-center rounded-full bg-black/60 text-xl font-bold hover:bg-black focus-visible:outline-[#FFCC29]"
          >
            ×
          </button>
          <div className="relative flex min-h-full flex-col gap-4 p-[5%] sm:flex-row sm:items-stretch sm:gap-5">
            <div className="relative mx-auto h-48 w-32 shrink-0 overflow-hidden rounded-2xl sm:mx-0 sm:h-auto sm:w-[44%]">
              <Image src={NATAL.foto} alt="Ecobag de Natal Kambada, nos tamanhos Mini e Grande" fill sizes="(min-width: 640px) 210px, 128px" className="object-cover" priority />
            </div>
            <div className="flex min-w-0 flex-1 flex-col justify-center gap-2 text-center sm:text-left">
              <Image src="/marca/kambada-logo-horizontal-amarelo.png" alt="Somos Kambada" width={160} height={48} className="mx-auto h-auto w-[34%] sm:mx-0 sm:w-[44%]" />
              <p className="w-fit self-center rounded-full bg-[#FFCC29] px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#1d1e20] sm:self-start">{NATAL.selo}</p>
              <h2 id="natal-titulo" className="font-display text-[clamp(1.7rem,7vw,2.3rem)] font-extrabold leading-[1.02]">
                Ecobag <span className="text-[#FFCC29]">Natalina</span>
              </h2>
              <p id="natal-texto" className="text-sm text-white/85">
                {NATAL.texto}
              </p>
              <p className="font-display text-sm font-bold text-[#F5821F]">{NATAL.precos}</p>
              <Link
                href={NATAL.href}
                data-evento="select_promotion"
                onClick={() => {
                  evento("select_promotion", { promotion_name: NATAL.nome, creative_slot: "popup", creative_name: "ver-a-ecobag" });
                  fechar();
                }}
                className="mt-1 block rounded-full bg-[#FFCC29] px-5 py-3 text-center font-extrabold text-[#1d1e20] hover:bg-[#e0af14] focus-visible:outline-white"
              >
                {NATAL.botao} →
              </Link>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
