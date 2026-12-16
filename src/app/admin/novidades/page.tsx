import type { Metadata } from "next";
import Image from "next/image";
import { cookies } from "next/headers";
import FormularioLogin from "@/components/admin/FormularioLogin";
import MenuAdmin from "@/components/admin/MenuAdmin";
import BotaoComEspera from "@/components/admin/BotaoComEspera";
import { adminConfigurado, COOKIE_ADMIN, sessaoValida } from "@/lib/admin/sessao";
import { buscarCatalogo } from "@/lib/bling/produtos";
import { disponibilidade, precoExibido } from "@/lib/catalogo";
import { emailConfigurado, emailDaLoja } from "@/lib/email/enviar";
import { fotoDoProduto } from "@/lib/fotoDoProduto";
import { campanhaAberta, lerEstado, MAXIMO_DE_PECAS, pecasNaoAnunciadas, recebeNovidades } from "@/lib/novidades/novidades";
import { listarContas } from "@/lib/play/contas";
import { dispararNovidades, marcarNovidadesComoAntigas, testarNovidades } from "../acoes";

export const metadata: Metadata = {
  title: "Novidades por e-mail",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const BOTAO = "rounded-full border border-borda px-4 py-2 text-sm font-semibold hover:border-kambada-amarelo-escuro";
const BOTAO_FORTE = "rounded-full bg-kambada-amarelo px-5 py-2 text-sm font-semibold text-kambada-grafite hover:bg-kambada-amarelo-escuro";

const dataLocal = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * Novidades por e-mail (16/12/2026): modelos novos para quem aceitou receber
 * novidades. Ver lib/novidades/novidades.ts — o envio é sempre decisão daqui.
 */
export default async function PaginaNovidades({ searchParams }: { searchParams: Promise<{ aviso?: string }> }) {
  if (!adminConfigurado()) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <h1 className="font-display text-3xl font-extrabold">Novidades por e-mail</h1>
        <p className="mt-4 text-texto-suave">Configure a variável ADMIN_SENHA no painel da Hostinger.</p>
      </section>
    );
  }
  if (!sessaoValida((await cookies()).get(COOKIE_ADMIN)?.value)) {
    return (
      <section className="px-4 py-16 sm:px-6">
        <h1 className="mb-8 text-center font-display text-3xl font-extrabold">Novidades por e-mail</h1>
        <FormularioLogin />
      </section>
    );
  }

  const { aviso } = await searchParams;
  const [{ produtos }, estado, contas] = await Promise.all([buscarCatalogo(), lerEstado(), listarContas()]);
  const pecas = pecasNaoAnunciadas(produtos, estado);
  const destinatarios = contas.filter(recebeNovidades).length;
  const aberta = campanhaAberta(estado);
  const faltam = aberta ? contas.filter((c) => recebeNovidades(c) && !aberta.enviadosPara.includes(c.id)).length : 0;
  // Na primeira vez a lista é a loja inteira: nada vem marcado. Depois, o que aparecer é novo de verdade.
  const primeiraVez = estado.anunciados.length === 0 && estado.campanhas.length === 0;
  const emailLigado = emailConfigurado();

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <MenuAdmin ativa="novidades" />
      <h1 className="mt-8 font-display text-3xl font-extrabold">Novidades por e-mail</h1>
      <p className="mt-2 max-w-3xl text-texto-suave">
        Anuncie os modelos novos para quem aceitou receber novidades: <strong>{destinatarios}</strong>{" "}
        {destinatarios === 1 ? "pessoa" : "pessoas"} (e-mail confirmado, sem descadastro). Marque até {MAXIMO_DE_PECAS} peças, mande o
        teste para <strong>{emailDaLoja()}</strong>, confira e só então dispare. Peça anunciada sai desta lista.
      </p>
      {!emailLigado && (
        <p className="mt-4 rounded-xl border border-red-500 px-4 py-3 text-sm">
          O e-mail do site está desligado: configure EMAIL_SMTP_USUARIO e EMAIL_SMTP_SENHA.
        </p>
      )}
      {aviso && <p className="mt-4 rounded-xl bg-superficie px-4 py-3 text-sm font-semibold">{aviso}</p>}

      {aberta && (
        <form action={dispararNovidades} className="mt-6 space-y-2 rounded-2xl border border-red-500 p-5 text-sm">
          <p className="font-semibold">
            Um envio de {dataLocal(aberta.criadaEm)} parou no meio: {aberta.enviadosPara.length} já processados, faltam {faltam}. Continuar
            manda só para quem falta, com as mesmas peças.
          </p>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="confirmo" /> Confirmo o envio
          </label>
          <BotaoComEspera esperando="Enviando… não feche a página" className={BOTAO_FORTE}>
            Continuar o envio
          </BotaoComEspera>
        </form>
      )}

      {pecas.length === 0 ? (
        <p className="mt-10 text-texto-suave">Nenhuma peça nova à venda que ainda não tenha sido anunciada.</p>
      ) : (
        <form className="mt-8">
          {primeiraVez && (
            <p className="mb-4 rounded-xl bg-superficie px-4 py-3 text-sm text-texto-suave">
              Primeira vez aqui: a lista mostra a loja inteira, das peças cadastradas mais recentemente para as mais antigas. Marque as
              que são novidade e anuncie; depois marque o resto e use “Não são novidade”, para a lista ficar só com o que for chegando.
            </p>
          )}
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pecas.map((p) => {
              const foto = fotoDoProduto(p);
              return (
                <li key={p.idBling}>
                  <label className="flex h-full cursor-pointer gap-3 rounded-2xl border border-borda bg-superficie p-3 has-[:checked]:border-kambada-amarelo-escuro">
                    <input type="checkbox" name="peca" value={p.idBling} defaultChecked={!primeiraVez} className="mt-1 shrink-0" />
                    {foto ? (
                      <Image src={foto.src} alt="" width={64} height={80} className="h-20 w-16 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <span className="flex h-20 w-16 shrink-0 items-center justify-center rounded-lg border border-borda text-[10px] text-texto-tenue">
                        sem foto
                      </span>
                    )}
                    <span className="text-sm">
                      <span className="block font-semibold">{p.nome}</span>
                      <span className="block text-texto-suave">{precoExibido(p)}</span>
                      <span className="block text-xs text-texto-tenue">{p.emBreve && p.quantidade <= 0 ? "Em breve" : disponibilidade(p).texto}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>

          <div className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-borda p-4 text-sm">
            <BotaoComEspera formAction={testarNovidades} esperando="Enviando o teste…" className={BOTAO}>
              Enviar teste para a loja
            </BotaoComEspera>
            {!aberta && (
              <>
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="confirmo" /> Confirmo o envio
                </label>
                <BotaoComEspera formAction={dispararNovidades} esperando="Enviando… não feche a página" className={BOTAO_FORTE}>
                  Enviar para {destinatarios} {destinatarios === 1 ? "pessoa" : "pessoas"}
                </BotaoComEspera>
              </>
            )}
            <BotaoComEspera formAction={marcarNovidadesComoAntigas} esperando="Guardando…" className={`${BOTAO} ml-auto`}>
              Não são novidade (tirar da lista)
            </BotaoComEspera>
          </div>
        </form>
      )}

      {estado.campanhas.length > 0 && (
        <>
          <h2 className="mt-10 font-display text-xl font-bold">Envios anteriores</h2>
          <ul className="mt-3 space-y-1 text-sm text-texto-suave">
            {[...estado.campanhas].reverse().map((c) => (
              <li key={c.id}>
                {dataLocal(c.criadaEm)} · {c.produtos.length} {c.produtos.length === 1 ? "peça" : "peças"} ·{" "}
                {c.enviadosPara.length - c.falhas} enviados{c.falhas ? ` · ${c.falhas} falharam` : ""} ·{" "}
                {c.concluidaEm ? "concluído" : "parado no meio"}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
