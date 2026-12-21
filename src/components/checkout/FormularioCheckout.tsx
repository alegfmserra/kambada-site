"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { lerOrigemSalva } from "@/components/Atribuicao";
import { useCarrinho } from "@/components/carrinho/ProvedorCarrinho";
import LinkWhatsApp from "@/components/LinkWhatsApp";
import { mensagemWhatsApp, mensagemWhatsAppPedido } from "@/lib/carrinho/logica";
import { evento } from "@/lib/analytics/eventos";
import { gaDoNavegador } from "@/lib/analytics/cookiesGoogle";
import { rastrear } from "@/lib/visitas/rastrear";
import { lerCupomGuardado } from "@/lib/campanhas/black";
import { SIGLAS_DAS_UFS } from "@/lib/checkout/cliente";
import { CHAVE_RASCUNHO, mascaraCep } from "@/lib/checkout/rascunho";
import { detalheDaEntrega } from "@/lib/frete/exibir";
import { ID_RETIRADA, RETIRADA } from "@/lib/frete/retirada";
import { textoParcelas } from "@/lib/loja/parcelas";
import { formatarReais } from "@/lib/loja/dinheiro";
import { linkWhatsApp } from "@/lib/site";

type OpcaoFrete = {
  id: number;
  /** Nome pronto para exibir, montado no servidor. */
  nome: string;
  servico: string;
  transportadora: string;
  preco: number;
  precoOriginal: number;
  prazoDias: number;
  gratis: boolean;
  /** Retirada no ateliê: sem transporte, sem custo. */
  retirada?: boolean;
  /** Entrega por aplicativo na Grande São Luís: corrida combinada no WhatsApp. */
  local?: boolean;
};

type Campos = {
  nome: string;
  email: string;
  telefone: string;
  cpf: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
};

const VAZIO: Campos = {
  nome: "", email: "", telefone: "", cpf: "", cep: "", logradouro: "",
  numero: "", complemento: "", bairro: "", cidade: "", uf: "",
};

/** As 27 siglas: a mesma lista que o servidor valida. */
const UFS: readonly string[] = SIGLAS_DAS_UFS;

/** Campo de texto e seletor: borda com contraste de 3:1 e fundo de cartão. */
const CLASSE_CAMPO =
  "mt-1 min-h-11 w-full rounded-xl border border-borda-campo bg-superficie px-4 py-2.5 text-texto outline-none focus:border-kambada-amarelo-escuro aria-[invalid=true]:border-erro";

// Rascunho do formulário só nesta aba (some ao fechar; CPF nunca é salvo): a chave e a
// máscara do CEP moram em lib/checkout/rascunho, porque o carrinho e a página da peça
// gravam ali o CEP calculado e o checkout já abre com ele.
function mascaraCpf(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
}
function mascaraTelefone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export default function FormularioCheckout({ pagamentoOnline }: { pagamentoOnline: boolean }) {
  const { itens, pronto, subtotal } = useCarrinho();
  const iniciouCheckout = useRef(false);
  useEffect(() => {
    if (!pronto || iniciouCheckout.current || itens.length === 0) return;
    iniciouCheckout.current = true;
    rastrear({ tipo: "checkout" });
    evento("begin_checkout", { currency: "BRL", value: subtotal, items: itens.map((i) => ({ item_id: String(i.idBling), item_name: i.nome, price: i.preco, quantity: i.quantidade })) });
  }, [pronto, itens, subtotal]);
  const [campos, setCampos] = useState<Campos>(VAZIO);
  const [erros, setErros] = useState<Partial<Record<keyof Campos, string>>>({});
  const [opcoes, setOpcoes] = useState<OpcaoFrete[] | null>(null);
  const [freteId, setFreteId] = useState<number | null>(null);
  const [cotando, setCotando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [problemas, setProblemas] = useState<string[]>([]);
  // Cupom: o que o cliente digita e o que o servidor confirmou.
  const [codigoCupom, setCodigoCupom] = useState("");
  const [cupom, setCupom] = useState<{
    codigo: string;
    percentual: number;
    desconto: number;
    /** Cupom por faixa (2027 de Kambada): cada peça tem o seu percentual. */
    porFaixa?: boolean;
    porPeca?: Record<number, number>;
  } | null>(null);
  const [msgCupom, setMsgCupom] = useState<string | null>(null);
  const [aplicandoCupom, setAplicandoCupom] = useState(false);
  const ultimoCepCotado = useRef<string>("");
  const manterRetirada = useRef(false);
  const ultimoCepBuscado = useRef<string>("");
  const refAviso = useRef<HTMLDivElement>(null);

  const pedido = useMemo(
    () => itens.map((i) => ({ idBling: i.idBling, quantidade: i.quantidade })),
    [itens],
  );
  const chaveCarrinho = JSON.stringify(pedido);

  // Restaura o rascunho (sem CPF) se o cliente recarregar a página.
  useEffect(() => {
    try {
      const salvo = sessionStorage.getItem(CHAVE_RASCUNHO);
      // Rascunho só existe no navegador; por isso é lido depois de montar.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (salvo) setCampos((c) => ({ ...c, ...(JSON.parse(salvo) as Partial<Campos>), cpf: "" }));
    } catch {
      /* sem armazenamento: começa em branco */
    }
  }, []);

  // Código guardado pelo pop-up ou pela faixa da promoção: o campo de cupom já
  // abre preenchido. NÃO é aplicado sozinho: a pessoa confere e toca em "Aplicar".
  useEffect(() => {
    const guardado = lerCupomGuardado();
    if (!guardado) return;
    // O código guardado só existe no navegador; por isso é lido depois de montar.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCodigoCupom((atual) => atual || guardado);
    setMsgCupom((atual) => atual ?? `Código ${guardado} preenchido. Toque em Aplicar para usar.`);
  }, []);

  useEffect(() => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { cpf, ...semCpf } = campos;
      sessionStorage.setItem(CHAVE_RASCUNHO, JSON.stringify(semCpf));
    } catch {
      /* sem armazenamento */
    }
  }, [campos]);

  function alterar(campo: keyof Campos, valor: string) {
    const mascarado =
      campo === "cep" ? mascaraCep(valor)
      : campo === "cpf" ? mascaraCpf(valor)
      : campo === "telefone" ? mascaraTelefone(valor)
      : campo === "uf" ? valor.toUpperCase().slice(0, 2)
      : valor;
    setCampos((c) => ({ ...c, [campo]: mascarado }));
    setErros((e) => ({ ...e, [campo]: undefined }));
  }

  // CEP completo: preenche o endereço e cota o frete.
  const cepDigitos = campos.cep.replace(/\D/g, "");
  useEffect(() => {
    if (cepDigitos.length !== 8 || pedido.length === 0) return;

    if (ultimoCepBuscado.current !== cepDigitos) {
      ultimoCepBuscado.current = cepDigitos;
      fetch(`https://viacep.com.br/ws/${cepDigitos}/json/`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { logradouro?: string; bairro?: string; localidade?: string; uf?: string; erro?: boolean } | null) => {
          if (!d || d.erro) return;
          setCampos((c) => ({
            ...c,
            logradouro: c.logradouro || d.logradouro || "",
            bairro: c.bairro || d.bairro || "",
            cidade: d.localidade || c.cidade,
            uf: d.uf || c.uf,
          }));
        })
        .catch(() => {
          /* ViaCEP fora do ar: o cliente digita o endereço */
        });
    }

    const chave = `${cepDigitos}|${chaveCarrinho}|${cupom?.codigo ?? ""}`;
    if (ultimoCepCotado.current === chave) return;
    ultimoCepCotado.current = chave;

    setCotando(true);
    setOpcoes(null);
    // Quem marcou a retirada antes do CEP continua com ela depois da cotação.
    setFreteId((atual) => {
      manterRetirada.current = atual === ID_RETIRADA;
      return null;
    });
    setAviso(null);
    fetch("/api/frete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cep: cepDigitos, itens: pedido, cupom: cupom?.codigo, origem: lerOrigemSalva() }),
    })
      .then(async (r) => {
        const d = (await r.json()) as {
          opcoes?: OpcaoFrete[];
          erro?: string;
          aviso?: string;
          problemas?: string[];
        };
        if (!r.ok) {
          setAviso(d.erro ?? "Não conseguimos calcular o frete.");
          setProblemas(d.problemas ?? []);
          return;
        }
        const lista = d.opcoes ?? [];
        setOpcoes(lista);
        // Padrão: a entrega mais barata. A retirada só vem marcada se for a
        // única opção (transportadora fora do ar ou CEP sem atendimento).
        setFreteId(
          manterRetirada.current && lista.some((o) => o.retirada)
            ? ID_RETIRADA
            : ((lista.find((o) => !o.retirada) ?? lista[0])?.id ?? null),
        );
        if (d.aviso) setAviso(d.aviso);
      })
      .catch(() => setAviso("Sem conexão para calcular o frete. Tente de novo."))
      .finally(() => setCotando(false));
  }, [cepDigitos, chaveCarrinho, pedido, cupom]);

  // Carrinho mudou: o desconto calculado não vale mais — o cliente reaplica.
  const carrinhoDoCupom = useRef(chaveCarrinho);
  useEffect(() => {
    if (cupom && carrinhoDoCupom.current !== chaveCarrinho) {
      setCupom(null);
      setMsgCupom("O carrinho mudou — aplique o cupom de novo.");
    }
  }, [chaveCarrinho, cupom]);

  async function aplicarCupom() {
    if (!codigoCupom.trim()) return;
    setAplicandoCupom(true);
    setMsgCupom(null);
    try {
      const r = await fetch("/api/cupom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo: codigoCupom, itens: pedido }),
      });
      const d = (await r.json()) as {
        ok: boolean;
        codigo?: string;
        percentual?: number;
        desconto?: number;
        mensagem?: string;
        porFaixa?: boolean;
        itens?: { idBling: number; percentual: number }[];
      };
      if (d.ok && d.codigo && d.percentual && d.desconto) {
        setCupom({
          codigo: d.codigo,
          percentual: d.percentual,
          desconto: d.desconto,
          porFaixa: d.porFaixa === true,
          porPeca: Object.fromEntries((d.itens ?? []).map((x) => [x.idBling, x.percentual])),
        });
        // Medição: qual cupom funcionou (o código é da loja, não é dado de quem compra).
        evento("cupom_aplicado", { cupom: d.codigo, valido: true, percentual: d.percentual });
        carrinhoDoCupom.current = chaveCarrinho;
        setMsgCupom(
          d.porFaixa
            ? `Cupom ${d.codigo} aplicado: ${formatarReais(d.desconto)} de desconto nas peças da promoção.`
            : `Cupom ${d.codigo} aplicado: ${d.percentual}% de desconto nas peças.`,
        );
      } else {
        setCupom(null);
        // Cupom recusado: o código digitado NÃO vai para a medição (é texto livre).
        evento("cupom_aplicado", { valido: false });
        setMsgCupom(d.mensagem ?? "Cupom não encontrado.");
      }
    } catch {
      setMsgCupom("Sem conexão para conferir o cupom.");
    } finally {
      setAplicandoCupom(false);
    }
  }

  function removerCupom() {
    setCupom(null);
    setCodigoCupom("");
    setMsgCupom(null);
  }

  const freteEscolhido = opcoes?.find((o) => o.id === freteId) ?? null;
  const desconto = cupom?.desconto ?? 0;
  const total = Math.round((subtotal - desconto + (freteEscolhido?.preco ?? 0)) * 100) / 100;
  const whatsapp = linkWhatsApp(mensagemWhatsApp(itens));

  async function aoPagar(e: FormEvent) {
    e.preventDefault();
    if (!freteEscolhido) {
      setAviso("Informe o CEP e escolha a entrega.");
      refAviso.current?.focus();
      return;
    }

    // Medição: a entrega escolhida ao enviar o pedido (tipo e valor; nada de endereço).
    const itensGa = itens.map((i) => ({ item_id: String(i.idBling), item_name: i.nome, price: i.preco, quantity: i.quantidade }));
    const entregaGa = freteEscolhido.retirada ? "Retirada no ateliê" : freteEscolhido.local ? "Entrega por aplicativo" : freteEscolhido.servico;
    evento("add_shipping_info", { currency: "BRL", value: total, shipping_tier: entregaGa, ...(cupom ? { coupon: cupom.codigo } : {}), items: itensGa });

    // Pagamento pelo site ainda não ligado: o pedido vai pronto para o
    // WhatsApp. Pede só o que a mensagem usa — o resto a conversa resolve.
    if (!pagamentoOnline) {
      if (campos.nome.trim().split(/\s+/).length < 2) {
        setErros((er) => ({ ...er, nome: "Informe nome e sobrenome." }));
        setAviso("Informe seu nome para enviarmos o pedido.");
        refAviso.current?.focus();
        return;
      }
      evento("generate_lead", { origem: "checkout-pedido-whatsapp" });
      window.open(
        linkWhatsApp(
          mensagemWhatsAppPedido(
            itens,
            {
              descricao: freteEscolhido.nome,
              preco: freteEscolhido.preco,
              prazoDias: freteEscolhido.prazoDias,
              gratis: freteEscolhido.gratis,
            },
            { nome: campos.nome.trim(), cep: campos.cep, cidade: campos.cidade, uf: campos.uf },
          ),
        ),
        "_blank",
        "noopener,noreferrer",
      );
      return;
    }
    setEnviando(true);
    setAviso(null);
    setProblemas([]);
    try {
      const r = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // origem + ga: de onde veio a venda e a identificação da visita no Analytics. Antes só iam ao /api/frete
        // (que não os usa), então nenhum pedido guardava o canal (achado de 06/11/2026).
        body: JSON.stringify({ itens: pedido, freteId, cliente: campos, cupom: cupom?.codigo, origem: lerOrigemSalva(), ga: gaDoNavegador() }),
      });
      const d = (await r.json()) as {
        url?: string;
        erro?: string;
        campos?: Partial<Record<keyof Campos, string>>;
        problemas?: string[];
        motivo?: string;
      };
      if (r.ok && d.url) {
        // Vai para a página de pagamento: Pix ou cartão é escolhido lá, no Mercado Pago.
        evento("add_payment_info", { currency: "BRL", value: total, payment_type: "Mercado Pago", ...(cupom ? { coupon: cupom.codigo } : {}), items: itensGa });
        window.location.assign(d.url);
        return;
      }
      if (d.campos) setErros(d.campos);
      if (d.problemas) setProblemas(d.problemas);
      if (d.motivo === "frete_mudou") ultimoCepCotado.current = "";
      if (d.motivo === "cupom") {
        setCupom(null);
        setMsgCupom(d.erro ?? "O cupom não vale mais.");
      }
      setAviso(d.erro ?? "Não foi possível continuar.");
    } catch {
      setAviso("Sem conexão. Tente de novo em instantes.");
    } finally {
      setEnviando(false);
      refAviso.current?.focus();
    }
  }

  if (!pronto) return <p className="text-texto-suave">Carregando…</p>;

  if (itens.length === 0) {
    return (
      <p>
        Seu carrinho está vazio.{" "}
        <Link href="/loja" data-alvo="checkout-vazio-ver-a-loja" className="font-semibold text-texto underline underline-offset-4 hover:text-kambada-amarelo-escuro">
          Ver a loja
        </Link>
      </p>
    );
  }

  const campo = (
    nome: keyof Campos,
    rotulo: string,
    opcoesCampo: { tipo?: string; auto?: string; modo?: "numeric" | "email" | "tel" | "text"; largura?: string; obrigatorio?: boolean } = {},
  ) => (
    <div className={opcoesCampo.largura ?? "sm:col-span-2"}>
      <label htmlFor={`co-${nome}`} className="block text-sm font-semibold">
        {rotulo}
        {opcoesCampo.obrigatorio === false && <span className="font-normal text-texto-tenue"> (opcional)</span>}
      </label>
      <input
        id={`co-${nome}`}
        name={nome}
        type={opcoesCampo.tipo ?? "text"}
        inputMode={opcoesCampo.modo}
        autoComplete={opcoesCampo.auto}
        required={opcoesCampo.obrigatorio !== false}
        value={campos[nome]}
        onChange={(e) => alterar(nome, e.target.value)}
        aria-invalid={Boolean(erros[nome])}
        aria-describedby={erros[nome] ? `co-${nome}-erro` : undefined}
        className={CLASSE_CAMPO}
      />
      {erros[nome] && (
        <p id={`co-${nome}-erro`} className="mt-1 text-sm text-erro">
          {erros[nome]}
        </p>
      )}
    </div>
  );

  return (
    <form onSubmit={aoPagar} noValidate className="grid gap-10 lg:grid-cols-[1fr_22rem]" data-area="checkout">
      <div className="space-y-10">
        {!pagamentoOnline && (
          <p className="rounded-xl bg-superficie px-4 py-3 text-sm text-texto-suave">
            O pagamento pelo site entra em breve. Por enquanto, informe nome e CEP, veja o frete e o
            pedido vai pronto, com o total, para o nosso WhatsApp.
          </p>
        )}

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-4 font-display text-xl font-bold">1. Seus dados</legend>
          {campo("nome", "Nome completo", { auto: "name" })}
          {pagamentoOnline && (
            <>
              {campo("email", "E-mail", { tipo: "email", auto: "email", modo: "email", largura: "" })}
              {campo("telefone", "Celular com DDD", { tipo: "tel", auto: "tel", modo: "tel", largura: "" })}
              {campo("cpf", "CPF (para a nota fiscal)", { modo: "numeric", largura: "" })}
              <p className="text-xs leading-relaxed text-texto-suave sm:col-span-2">
                Usamos seus dados só para entregar o pedido, emitir a nota fiscal e falar com você.{" "}
                <Link href="/privacidade" target="_blank" data-alvo="politica-de-privacidade" className="font-semibold text-texto underline underline-offset-4">
                  Política de Privacidade
                </Link>
                .
              </p>
            </>
          )}
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-4 font-display text-xl font-bold">
            {freteEscolhido?.retirada ? "2. Endereço (para a nota fiscal)" : "2. Entrega"}
          </legend>
          {campo("cep", "CEP", { auto: "postal-code", modo: "numeric", largura: "" })}
          <div className="hidden sm:block" />
          {pagamentoOnline && (
            <>
              {campo("logradouro", "Rua", { auto: "address-line1" })}
              {campo("numero", "Número", { largura: "" })}
              {campo("complemento", "Complemento", { auto: "address-line2", largura: "", obrigatorio: false })}
              {campo("bairro", "Bairro", { auto: "address-level3", largura: "" })}
              {campo("cidade", "Cidade", { auto: "address-level2", largura: "" })}
              <div>
                <label htmlFor="co-uf" className="block text-sm font-semibold">
                  UF
                </label>
                <select
                  id="co-uf"
                  name="uf"
                  autoComplete="address-level1"
                  required
                  value={UFS.includes(campos.uf) ? campos.uf : ""}
                  onChange={(e) => alterar("uf", e.target.value)}
                  aria-invalid={Boolean(erros.uf)}
                  aria-describedby={erros.uf ? "co-uf-erro" : undefined}
                  className={CLASSE_CAMPO}
                >
                  <option value="">Escolha</option>
                  {UFS.map((uf) => (
                    <option key={uf} value={uf}>
                      {uf}
                    </option>
                  ))}
                </select>
                {erros.uf && (
                  <p id="co-uf-erro" className="mt-1 text-sm text-erro">
                    {erros.uf}
                  </p>
                )}
              </div>
            </>
          )}
        </fieldset>

        <fieldset>
          <legend className="mb-4 font-display text-xl font-bold">3. Forma de envio</legend>
          {cepDigitos.length !== 8 && (
            // Quem vai retirar no ateliê não precisa esperar o CEP para ver a
            // opção — mas o endereço continua obrigatório (vai na nota fiscal).
            <div className="space-y-2">
              <p className="text-sm text-texto-suave">Informe o CEP para ver as opções de entrega — ou retire no ateliê:</p>
              <label
                className={`flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-xl border px-4 py-3 ${
                  freteId === ID_RETIRADA ? "border-kambada-amarelo-escuro bg-superficie" : "border-borda"
                }`}
              >
                <span className="flex items-center gap-3">
                  <input
                    type="radio"
                    name="frete"
                    value={ID_RETIRADA}
                    checked={freteId === ID_RETIRADA}
                    onChange={() => setFreteId(ID_RETIRADA)}
                    className="h-5 w-5 accent-kambada-amarelo-escuro"
                  />
                  <span>
                    <span className="font-semibold">{RETIRADA.nome}</span>
                    <span className="block text-sm text-texto-suave">
                      {RETIRADA.explicacao} O endereço acima vai só para a nota fiscal.
                    </span>
                  </span>
                </span>
                <span className="text-right font-display font-bold">
                  <span className="destaque font-semibold">Grátis</span>
                </span>
              </label>
            </div>
          )}
          {cotando && <p className="text-sm text-texto-suave" aria-live="polite">Calculando o frete…</p>}
          {opcoes && (
            <div className="space-y-2" role="radiogroup" aria-label="Opções de entrega">
              {opcoes.map((o) => (
                <label
                  key={o.id}
                  className={`flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-xl border px-4 py-3 ${
                    freteId === o.id ? "border-kambada-amarelo-escuro bg-superficie" : "border-borda"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="frete"
                      value={o.id}
                      checked={freteId === o.id}
                      onChange={() => setFreteId(o.id)}
                      className="h-5 w-5 accent-kambada-amarelo-escuro"
                    />
                    <span>
                      <span className="font-semibold">
                        {o.nome}
                      </span>
                      <span className="block text-sm text-texto-suave">
                        {detalheDaEntrega(o)}
                      </span>
                    </span>
                  </span>
                  <span className="text-right font-display font-bold">
                    {o.retirada ? (
                      <span className="destaque font-semibold">Grátis</span>
                    ) : o.local && !o.gratis ? (
                      <span className="text-sm font-semibold">A combinar</span>
                    ) : o.gratis ? (
                      <>
                        <span className="destaque font-semibold">Grátis</span>
                        <span className="block text-xs font-normal text-texto-tenue line-through">
                          {formatarReais(o.precoOriginal)}
                        </span>
                      </>
                    ) : (
                      formatarReais(o.preco)
                    )}
                  </span>
                </label>
              ))}
            </div>
          )}
        </fieldset>
      </div>

      <aside className="h-fit rounded-3xl border border-borda bg-superficie p-6 lg:sticky lg:top-28">
        <h2 className="font-display text-lg font-bold">Seu pedido</h2>
        <ul className="mt-4 space-y-2 text-sm">
          {itens.map((i) => {
            // Desconto desta peça (cupom por faixa: cada uma tem o seu; os outros, o mesmo em todas).
            const pct = cupom ? (cupom.porPeca?.[i.idBling] ?? (cupom.porFaixa ? 0 : cupom.percentual)) : 0;
            const unitario = Math.round(Math.round(i.preco * 100) * (100 - pct) / 100) / 100;
            return (
              <li key={i.idBling} className="flex justify-between gap-3">
                <span>
                  {i.quantidade}× {i.nome}
                  {i.rotulo && i.rotulo !== "Único" ? ` (${i.rotulo})` : ""}
                  {cupom?.porFaixa && (
                    <span className={`ml-1 whitespace-nowrap text-xs font-semibold ${pct > 0 ? "rounded bg-kambada-amarelo px-1.5 text-kambada-grafite" : "text-texto-tenue"}`}>
                      {pct > 0 ? `−${pct}%` : "· fora da promoção"}
                    </span>
                  )}
                </span>
                {pct > 0 ? (
                  <span className="shrink-0 text-right">
                    <s className="block text-xs text-texto-tenue">{formatarReais(i.preco * i.quantidade)}</s>
                    {formatarReais(unitario * i.quantidade)}
                  </span>
                ) : (
                  <span className="shrink-0">{formatarReais(i.preco * i.quantidade)}</span>
                )}
              </li>
            );
          })}
        </ul>
        {pagamentoOnline && (
          <div className="mt-4 border-t border-borda pt-4">
            {cupom ? (
              <p className="flex items-center justify-between gap-3 text-sm">
                <span>
                  Cupom <strong>{cupom.codigo}</strong> aplicado
                </span>
                <button type="button" onClick={removerCupom} data-alvo="cupom-remover" className="min-h-11 underline underline-offset-4">
                  Remover
                </button>
              </p>
            ) : (
              <div>
                <label htmlFor="co-cupom" className="block text-sm font-semibold">
                  Cupom de desconto
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    id="co-cupom"
                    value={codigoCupom}
                    onChange={(e) => setCodigoCupom(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void aplicarCupom();
                      }
                    }}
                    autoComplete="off"
                    spellCheck={false}
                    className="min-h-11 w-full min-w-0 rounded-xl border border-borda bg-fundo px-3 py-2 font-mono uppercase outline-none focus:border-kambada-amarelo-escuro"
                  />
                  <button
                    type="button"
                    onClick={() => void aplicarCupom()}
                    disabled={aplicandoCupom || !codigoCupom.trim()}
                    data-evento="cupom_aplicado"
                    className="min-h-11 shrink-0 rounded-xl border border-borda px-4 text-sm font-semibold hover:border-kambada-amarelo-escuro disabled:opacity-50"
                  >
                    {aplicandoCupom ? "…" : "Aplicar"}
                  </button>
                </div>
              </div>
            )}
            <p aria-live="polite" className="mt-2 min-h-5 text-xs text-texto-suave">
              {msgCupom}
            </p>
          </div>
        )}
        <dl className="mt-4 space-y-1 border-t border-borda pt-4 text-sm">
          <div className="flex justify-between">
            <dt>Produtos</dt>
            <dd>{formatarReais(subtotal)}</dd>
          </div>
          {cupom && (
            <div className="flex justify-between font-semibold">
              <dt>Cupom {cupom.codigo}{cupom.porFaixa ? "" : ` (${cupom.percentual}%)`}</dt>
              <dd>−{formatarReais(cupom.desconto)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt>{freteEscolhido?.retirada ? "Retirada no ateliê" : freteEscolhido?.local ? "Corrida do app" : "Frete"}</dt>
            <dd>
              {freteEscolhido
                ? freteEscolhido.gratis || freteEscolhido.retirada
                  ? "Grátis"
                  : freteEscolhido.local
                    ? "Pix à parte"
                    : formatarReais(freteEscolhido.preco)
                : "—"}
            </dd>
          </div>
          <div className="flex justify-between pt-2 font-display text-lg font-bold">
            <dt>Total</dt>
            <dd aria-live="polite">{formatarReais(total)}</dd>
          </div>
        </dl>
        <p className="mt-2 text-sm text-texto-suave" aria-live="polite">
          💳 {textoParcelas(Math.round(total * 100))}
        </p>

        <div ref={refAviso} tabIndex={-1} aria-live="assertive" className="outline-none">
          {aviso && <p className="mt-4 rounded-xl bg-fundo px-4 py-3 text-sm">{aviso}</p>}
          {problemas.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-sm text-texto-suave">
              {problemas.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
        </div>

        <button
          type="submit"
          disabled={enviando || cotando || !freteEscolhido}
          data-evento={pagamentoOnline ? "add_payment_info" : "generate_lead"}
          className="mt-6 w-full rounded-full bg-kambada-amarelo px-6 py-4 font-display font-semibold text-kambada-grafite hover:bg-kambada-amarelo-escuro disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
        >
          {!pagamentoOnline
            ? "Enviar pedido pelo WhatsApp"
            : enviando
              ? "Abrindo o pagamento…"
              : "Pagar com Mercado Pago"}
        </button>
        {pagamentoOnline ? (
          <>
            <p className="mt-3 text-center text-xs text-texto-tenue">
              Pix ou cartão em até 3x. Você paga na página segura do Mercado Pago. Ao pagar, você
              concorda com os{" "}
              <Link href="/termos" target="_blank" data-alvo="termos-de-compra" className="font-semibold text-texto underline underline-offset-4">
                Termos de Compra
              </Link>
              .
            </p>
            <LinkWhatsApp
              origem="checkout-prefere-whatsapp"
              href={whatsapp}
              className="mt-4 block text-center text-sm text-texto-suave underline hover:text-texto"
            >
              Prefere fechar pelo WhatsApp?
            </LinkWhatsApp>
          </>
        ) : (
          <p className="mt-3 text-center text-xs text-texto-tenue">
            A mensagem abre no WhatsApp com peças, entrega e total. É só enviar.
          </p>
        )}
      </aside>
    </form>
  );
}
