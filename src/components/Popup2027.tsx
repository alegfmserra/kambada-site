"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { evento } from "@/lib/analytics/eventos";
import { diaMes, fracaoRolada, guardarCupom, hojeSaoLuis, podeAparecerEm } from "@/lib/campanhas/black";
import { GATILHO_2027 as GATILHO, KAMBADA_2027, LINK_2027, campanha2027NoAr, maiorDesconto2027 } from "@/lib/campanhas/kambada2027";

const CHAVE = "kambada-2027";
const CHAVE_PAGINAS = "kambada-2027-paginas";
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
 * Pop-up do cupom 2027DEKAMBADA (24/12/2026, no lugar do pop-up da ecobag de Natal).
 * Mesmo formato e mesmas páginas dos anteriores. O "até X%" vem das faixas do painel;
 * com o cupom pausado ou fora da data, não abre. Copiar o código ou ir para a loja deixa
 * o campo de cupom do checkout preenchido. `?cupom2027=1` na URL abre na hora, sem
 * esperar o gatilho nem as 12 horas, para conferir o visual (o cupom precisa estar valendo).
 */
export default function Popup2027() {
  const caminho = usePathname() ?? "/";
  /** Maior desconto do cupom (%); null = fechado. */
  const [desconto, setDesconto] = useState<number | null>(null);
  const [copiado, setCopiado] = useState(false);
  const aberto = desconto !== null;
  const dialogo = useRef<HTMLDialogElement>(null);
  const ultimoContado = useRef<string | null>(null);
  const paginas = useRef(0);

  useEffect(() => {
    if (caminho.startsWith("/kambadaplay")) return;
    if (ultimoContado.current !== caminho) {
      ultimoContado.current = caminho;
      paginas.current = contarPagina();
    }
    if (!podeAparecerEm(caminho) || !campanha2027NoAr(hojeSaoLuis())) return;

    const forcado = new URLSearchParams(window.location.search).get("cupom2027") === "1";
    if (!forcado) {
      try {
        if (Date.now() - Number(localStorage.getItem(CHAVE) ?? 0) < VOLTA_EM_MS) return;
      } catch {
        /* sem armazenamento: mostra, só não lembra */
      }
    }

    let vivo = true;
    const limpar = () => {
      clearTimeout(t);
      window.removeEventListener("scroll", aoRolar);
    };
    const abrir = () => {
      limpar();
      void maiorDesconto2027().then((pct) => {
        if (vivo && pct > 0) setDesconto(pct);
      });
    };
    function aoRolar() {
      if (fracaoRolada(window.scrollY, document.documentElement.scrollHeight, window.innerHeight) >= GATILHO.rolagem) abrir();
    }
    const jaPasseando = paginas.current >= GATILHO.paginas;
    const t = setTimeout(abrir, forcado ? 300 : jaPasseando ? 1200 : GATILHO.esperaMs);
    if (!forcado && !jaPasseando) window.addEventListener("scroll", aoRolar, { passive: true });
    return () => {
      vivo = false;
      limpar();
    };
  }, [caminho]);

  function fechar() {
    setDesconto(null);
    setCopiado(false);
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
    evento("view_promotion", { promotion_name: KAMBADA_2027.nome, creative_slot: "popup", creative_name: "codigo" });
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = anterior;
    };
  }, [aberto]);

  async function copiar() {
    guardarCupom(KAMBADA_2027.codigo);
    evento("select_promotion", { promotion_name: KAMBADA_2027.nome, creative_slot: "popup", creative_name: "copiar-codigo" });
    try {
      await navigator.clipboard.writeText(KAMBADA_2027.codigo);
      setCopiado(true);
    } catch {
      /* o código está na tela para digitar */
    }
  }

  return (
    <dialog
      ref={dialogo}
      aria-labelledby="popup-2027-titulo"
      aria-describedby="popup-2027-texto"
      data-area="popup-2027"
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
          <svg aria-hidden className="absolute -right-12 -top-12 h-40 w-40 sm:-right-20 sm:-top-20 sm:h-60 sm:w-60 text-[#F5821F]" viewBox="0 0 200 200">
            <circle cx="100" cy="100" r="46" fill="currentColor" />
            {Array.from({ length: 16 }).map((_, i) => (
              <rect key={i} x="96" y="6" width="8" height="30" rx="4" fill="currentColor" transform={`rotate(${i * 22.5} 100 100)`} />
            ))}
          </svg>
          <button
            type="button"
            onClick={fechar}
            aria-label="Fechar"
            data-alvo="fechar"
            className="absolute right-3 top-3 z-10 grid h-11 w-11 place-items-center rounded-full bg-black/60 text-xl font-bold hover:bg-black focus-visible:outline-[#FFCC29]"
          >
            ×
          </button>
          <div className="relative flex min-h-full flex-col justify-between gap-5 p-[6%]">
            <Image src="/marca/kambada-logo-horizontal-amarelo.png" alt="Somos Kambada" width={160} height={48} className="h-auto w-[34%]" />
            <div>
              <h2 id="popup-2027-titulo" className="font-display font-extrabold">
                <span className="block text-[clamp(1.5rem,6.5vw,2rem)] leading-tight">
                  2027 de <span className="text-[#FFCC29]">Kambada</span>
                </span>
                <span className="mt-1 block text-[clamp(2.6rem,12vw,4rem)] leading-none">
                  Até {desconto}% <span className="text-[#F5821F]">OFF</span>
                </span>
              </h2>
              <p id="popup-2027-texto" className="mt-3 text-[clamp(0.85rem,3.6vw,1rem)] text-white/85">
                Entre no ano novo vestindo o Maranhão. O desconto de cada peça está no selo da foto, é só usar o cupom:
              </p>
            </div>
            <div className="space-y-3">
              <button
                type="button"
                onClick={copiar}
                data-evento="select_promotion"
                className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-[#FFCC29] px-4 py-2 text-left focus-visible:outline-white"
              >
                <span className="font-mono text-lg font-extrabold tracking-wider text-[#FFCC29]">{KAMBADA_2027.codigo}</span>
                <span className="text-right text-xs font-bold text-white/80" aria-live="polite">
                  {copiado ? "Copiado ✓" : "Toque para copiar"}
                </span>
              </button>
              <Link
                href={LINK_2027}
                data-evento="select_promotion"
                onClick={() => {
                  guardarCupom(KAMBADA_2027.codigo);
                  evento("select_promotion", { promotion_name: KAMBADA_2027.nome, creative_slot: "popup", creative_name: "ir-para-a-loja" });
                  fechar();
                }}
                className="block rounded-full bg-[#FFCC29] px-5 py-3 text-center font-extrabold text-[#1d1e20] hover:bg-[#e0af14] focus-visible:outline-white"
              >
                Ver peças com desconto →
              </Link>
              <p className="text-center text-[11px] text-white/70">
                Até {diaMes(KAMBADA_2027.fim)} · vale nas peças com selo de desconto, não no frete
              </p>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
