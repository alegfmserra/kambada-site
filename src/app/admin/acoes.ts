"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  COOKIE_ADMIN,
  DURACAO_SESSAO_S,
  podeTentar,
  registrarErro,
  senhaConfere,
  sessaoValida,
  valorDoCookie,
} from "@/lib/admin/sessao";
import { moderarAvaliacao } from "@/lib/avaliacoes/avaliacoes";
import { precoExibido } from "@/lib/catalogo";
import { emailConfigurado, emailDaLoja } from "@/lib/email/enviar";
import { fotoDoProduto } from "@/lib/fotoDoProduto";
import {
  campanhaAberta,
  lerEstado as lerEstadoNovidades,
  MAXIMO_DE_PECAS,
  pecaParaEmail,
  recebeNovidades,
  salvarEstado as salvarEstadoNovidades,
} from "@/lib/novidades/novidades";
import { listarContas } from "@/lib/play/contas";
import { enviarNovidades } from "@/lib/play/emails";
import { processarPagamento } from "@/lib/checkout/processar";
import { urlPublica } from "@/lib/checkout/posVenda";
import { FORMATO_RASTREIO, normalizarRastreio, TRANSPORTADORAS } from "@/lib/email/posVenda";
import { lerRegistro } from "@/lib/pedidos/registro";
import {
  avisarPostagemAoCliente,
  avisarProntoParaRetirada,
  cancelarPedido,
  concluirPedido,
  desfazerConclusao,
  iniciarProducao,
  marcarNotaResolvida,
  marcarPecaDevolvida,
  registrarProblemaEntrega,
  resolverProblemaEntrega,
  trocarPeca,
} from "@/lib/pedidos/posVendaLoja";
import { criarNotaDeDevolucao, enviarNotaDeDevolucao } from "@/lib/fiscal/devolucao";
import { buscarCatalogo } from "@/lib/bling/produtos";
import {
  ehFaixa,
  lerFaixas,
  lerPlanilhaDoFred,
  montarCarga,
  problemaDaFaixa,
  salvarFaixas as salvarFaixasEmDisco,
} from "@/lib/cupons/faixas";
import { indexarOpcoes } from "@/lib/carrinho/validar";
import { atualizarRastreio, gerarEtiqueta } from "@/lib/frete/etiqueta";
import {
  FORMATO_CODIGO,
  cupomDaCampanha2027,
  listarCupons,
  normalizarCodigo,
  salvarCupons,
  type Periodo,
} from "@/lib/cupons/cupons";

export type EstadoLogin = { erro?: string };

async function ipDoVisitante(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "sem-ip";
}

export async function entrar(_anterior: EstadoLogin, formulario: FormData): Promise<EstadoLogin> {
  const ip = await ipDoVisitante();
  if (!podeTentar(ip)) return { erro: "Muitas tentativas. Espere 15 minutos." };

  if (!senhaConfere(String(formulario.get("senha") ?? ""))) {
    registrarErro(ip);
    return { erro: "Senha incorreta." };
  }

  (await cookies()).set(COOKIE_ADMIN, valorDoCookie(), {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/admin",
    maxAge: DURACAO_SESSAO_S,
  });
  // Volta para a página onde a senha foi digitada (20/12/2026: quem entrava por
  // Novidades caía em Pedidos e achava que Novidades não carregava).
  redirect(destinoDepoisDoLogin(formulario.get("voltar")));
}

/** Só páginas do próprio painel (/admin/...); qualquer outra coisa vai para Pedidos. */
function destinoDepoisDoLogin(bruto: FormDataEntryValue | null): string {
  const v = typeof bruto === "string" ? bruto : "";
  return /^\/admin\/[a-z0-9-]+(\/[a-z0-9-]+)*$/.test(v) ? v : "/admin/pedidos";
}

export async function sair(): Promise<void> {
  (await cookies()).delete({ name: COOKIE_ADMIN, path: "/admin" });
  redirect("/admin/pedidos");
}

/**
 * Refaz as etapas que falharam (estoque, nota, e-mail) de um pedido. É o mesmo
 * processamento da página de sucesso: relê o pagamento e não duplica nada.
 */
export async function refazerPendencias(formulario: FormData): Promise<void> {
  if (!sessaoValida((await cookies()).get(COOKIE_ADMIN)?.value)) redirect("/admin/pedidos");
  const id = String(formulario.get("pagamento") ?? "");
  if (/^\d+$/.test(id)) {
    try {
      await processarPagamento(id, { posVendaAgora: true });
    } catch (e) {
      console.error("[admin] refazer pendências:", e instanceof Error ? e.message : e);
    }
  }
  redirect("/admin/pedidos");
}

/**
 * "Postamos": grava o código de rastreio no pedido e manda ao cliente o e-mail
 * com o link de acompanhamento (cópia oculta para a loja). Reenviar com outro
 * código substitui o anterior.
 */
export async function avisarPostagem(formulario: FormData): Promise<void> {
  if (!sessaoValida((await cookies()).get(COOKIE_ADMIN)?.value)) redirect("/admin/pedidos");
  const ref = String(formulario.get("ref") ?? "");
  const codigo = normalizarRastreio(String(formulario.get("codigo") ?? ""));
  const transportadora = String(formulario.get("transportadora") ?? "");
  if (!FORMATO_RASTREIO.test(codigo) || !(TRANSPORTADORAS as readonly string[]).includes(transportadora)) {
    redirect("/admin/pedidos?aviso=rastreio-invalido");
  }
  const r = await lerRegistro(ref).catch(() => null);
  if (!r) redirect("/admin/pedidos");
  await avisarPostagemAoCliente(ref, codigo, transportadora);
  await voltar(ref, "postado", "postados");
}

/** Compra a etiqueta no Melhor Envio (saldo da carteira) e devolve o link de impressão. */
export async function comprarEtiqueta(formulario: FormData): Promise<void> {
  const ref = await refDoFormulario(formulario);
  try {
    await gerarEtiqueta(ref, urlPublica());
  } catch (e) {
    console.error("[admin] etiqueta:", e instanceof Error ? e.message : e);
  }
  await voltar(ref, "etiqueta");
}

/** Lê agora a situação da etiqueta no Melhor Envio (sem esperar a conferência de hora em hora). */
export async function conferirRastreio(formulario: FormData): Promise<void> {
  const ref = await refDoFormulario(formulario);
  try {
    await atualizarRastreio(ref);
  } catch (e) {
    console.error("[admin] rastreio:", e instanceof Error ? e.message : e);
  }
  await voltar(ref, "rastreio");
}

// ---------------------------------------------------------------------------
// Produção, entrega/retirada e cancelamento (21/10/2026)
// ---------------------------------------------------------------------------

async function refDoFormulario(formulario: FormData): Promise<string> {
  if (!sessaoValida((await cookies()).get(COOKIE_ADMIN)?.value)) redirect("/admin/pedidos");
  const ref = String(formulario.get("ref") ?? "");
  if (!/^KMB-\d{8}-[0-9A-F]{6}$/.test(ref)) redirect("/admin/pedidos");
  return ref;
}

/** Volta à área de controle com o aviso do que acabou de acontecer, na aba onde o pedido está agora. */
async function voltar(ref: string, aviso?: string, filtro?: string): Promise<never> {
  revalidatePath("/admin/pedidos");
  const q = new URLSearchParams();
  if (filtro) q.set("filtro", filtro);
  if (aviso) q.set("aviso", aviso);
  q.set("ref", ref);
  redirect(`/admin/pedidos?${q}#${ref}`);
}

export async function marcarProducao(formulario: FormData): Promise<void> {
  const ref = await refDoFormulario(formulario);
  await iniciarProducao(ref, formulario.get("personalizado") === "on");
  await voltar(ref, "producao");
}

export async function marcarConclusao(formulario: FormData): Promise<void> {
  const ref = await refDoFormulario(formulario);
  const tipo = formulario.get("tipo") === "retirado" ? "retirado" : "entregue";
  await concluirPedido(ref, tipo);
  await voltar(ref, "concluido", "concluidos");
}

export async function marcarProblemaEntrega(formulario: FormData): Promise<void> {
  const ref = await refDoFormulario(formulario);
  const tipo = String(formulario.get("tipo") ?? "");
  if (tipo === "nao-entregue" || tipo === "devolvido" || tipo === "extravio") {
    await registrarProblemaEntrega(ref, tipo, "loja", String(formulario.get("observacao") ?? ""));
  }
  await voltar(ref, "problema");
}

export async function problemaResolvido(formulario: FormData): Promise<void> {
  const ref = await refDoFormulario(formulario);
  await resolverProblemaEntrega(ref);
  await voltar(ref);
}

/** Troca de peça: as duas opções precisam ser variações do MESMO produto no catálogo. */
export async function trocarPecaDoPedido(formulario: FormData): Promise<void> {
  const ref = await refDoFormulario(formulario);
  const de = Number(formulario.get("de"));
  const para = Number(formulario.get("para"));
  const quantidade = Number(formulario.get("quantidade") ?? 1);
  try {
    const indice = indexarOpcoes(await buscarCatalogo());
    const a = indice.get(de);
    const b = indice.get(para);
    if (!a || !b || a.produto.slug !== b.produto.slug || de === para) throw new Error("escolha outra variação do mesmo produto");
    const nome = (x: NonNullable<typeof a>) => `${x.produto.nome} (${x.opcao.rotulo})`;
    await trocarPeca(ref, { id: de, nome: nome(a) }, { id: para, nome: nome(b) }, quantidade);
  } catch (e) {
    console.error("[admin] troca:", e instanceof Error ? e.message : e);
    await voltar(ref, "troca-invalida");
  }
  await voltar(ref, "troca");
}

export async function marcarProntoRetirada(formulario: FormData): Promise<void> {
  const ref = await refDoFormulario(formulario);
  try {
    await avisarProntoParaRetirada(ref);
  } catch (e) {
    console.error("[admin] pronto para retirada:", e instanceof Error ? e.message : e);
  }
  await voltar(ref, "pronto");
}

export async function desfazerConclusaoPedido(formulario: FormData): Promise<void> {
  const ref = await refDoFormulario(formulario);
  await desfazerConclusao(ref);
  await voltar(ref);
}

/** Nota de devolução, passo 1: cria no Bling (rascunho) referenciando a nota de venda. */
export async function criarDevolucao(formulario: FormData): Promise<void> {
  const ref = await refDoFormulario(formulario);
  try {
    await criarNotaDeDevolucao(ref);
  } catch (e) {
    console.error("[admin] devolução:", e instanceof Error ? e.message : e);
  }
  await voltar(ref, "devolucao-criada", "cancelamento");
}

/** Nota de devolução, passo 2: a loja conferiu no Bling; envia à SEFAZ (exige "confirmo"). */
export async function enviarDevolucao(formulario: FormData): Promise<void> {
  const ref = await refDoFormulario(formulario);
  if (formulario.get("confirmo") !== "on") await voltar(ref, "confirmar-devolucao", "cancelamento");
  try {
    await enviarNotaDeDevolucao(ref);
  } catch (e) {
    console.error("[admin] devolução (envio):", e instanceof Error ? e.message : e);
  }
  await voltar(ref, "devolucao-enviada", "cancelamento");
}

/**
 * Arrependimento (até 7 dias do recebimento): a peça voltou ao ateliê. Registra,
 * estorna tudo (inclusive o frete), devolve o estoque e cancela no Bling; a
 * nota de devolução segue pelos dois passos acima.
 */
export async function registrarDevolucaoRecebida(formulario: FormData): Promise<void> {
  const ref = await refDoFormulario(formulario);
  if (formulario.get("confirmo") !== "on") await voltar(ref, "confirmar-cancelamento");
  try {
    await marcarPecaDevolvida(ref);
    await cancelarPedido(ref, 0);
  } catch (e) {
    console.error("[admin] devolução recebida:", e instanceof Error ? e.message : e);
  }
  await voltar(ref, "cancelado", "cancelamento");
}

/** Exige marcar "confirmo": estorno de dinheiro não se desfaz. */
export async function cancelarEEstornar(formulario: FormData): Promise<void> {
  const ref = await refDoFormulario(formulario);
  if (formulario.get("confirmo") !== "on") await voltar(ref, "confirmar-cancelamento");
  try {
    const reter = Number(String(formulario.get("reter") ?? "0").replace(",", ".")) || 0;
    await cancelarPedido(ref, reter);
  } catch (e) {
    console.error("[admin] cancelar:", e instanceof Error ? e.message : e);
  }
  await voltar(ref, "cancelado", "cancelamento");
}

export async function notaResolvida(formulario: FormData): Promise<void> {
  const ref = await refDoFormulario(formulario);
  await marcarNotaResolvida(ref);
  await voltar(ref, undefined, "cancelamento");
}

// ---------------------------------------------------------------------------
// Cupons
// ---------------------------------------------------------------------------

export type EstadoCupom = { erro?: string; ok?: string };

async function exigirSessao(): Promise<void> {
  if (!sessaoValida((await cookies()).get(COOKIE_ADMIN)?.value)) redirect("/admin/cupons");
}

const PERIODOS = ["total", "dia", "semana", "mes"] as const;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

export async function criarCupom(_anterior: EstadoCupom, formulario: FormData): Promise<EstadoCupom> {
  await exigirSessao();
  const codigo = normalizarCodigo(String(formulario.get("codigo") ?? ""));
  const percentual = Number(formulario.get("percentual"));
  const usos = Number(formulario.get("usos"));
  const periodo = String(formulario.get("periodo") ?? "");
  const parceiro = String(formulario.get("parceiro") ?? "").trim().slice(0, 60);
  const comissao = Number(formulario.get("comissao") || 0);
  const validoDe = String(formulario.get("validoDe") ?? "");
  const validoAte = String(formulario.get("validoAte") ?? "");

  if (!FORMATO_CODIGO.test(codigo)) return { erro: "Código: de 3 a 20 letras, números ou hífen." };
  if (!Number.isInteger(percentual) || percentual < 1 || percentual > 50) {
    return { erro: "Desconto: um número inteiro entre 1% e 50%." };
  }
  if (!Number.isInteger(usos) || usos < 1 || usos > 10000) return { erro: "Usos: um número inteiro a partir de 1." };
  if (!(PERIODOS as readonly string[]).includes(periodo)) return { erro: "Escolha o período do limite." };
  if (!Number.isFinite(comissao) || comissao < 0 || comissao > 50) return { erro: "Comissão: entre 0% e 50%." };
  if (validoDe && !DATA.test(validoDe)) return { erro: "Data de início inválida." };
  if (validoAte && !DATA.test(validoAte)) return { erro: "Data de fim inválida." };
  if (validoDe && validoAte && validoAte < validoDe) return { erro: "O fim vem antes do início." };

  const cupons = await listarCupons();
  if (cupons.some((c) => c.codigo === codigo)) return { erro: `Já existe um cupom ${codigo}.` };

  cupons.push({
    codigo,
    percentual,
    parceiro: parceiro || undefined,
    comissaoPercentual: comissao || undefined,
    limite: { usos, periodo: periodo as Periodo },
    validoDe: validoDe || undefined,
    validoAte: validoAte || undefined,
    ativo: true,
    criadoEm: new Date().toISOString(),
  });
  await salvarCupons(cupons);
  revalidatePath("/admin/cupons");
  return { ok: `Cupom ${codigo} criado.` };
}

export async function alternarCupom(formulario: FormData): Promise<void> {
  await exigirSessao();
  const codigo = normalizarCodigo(String(formulario.get("codigo") ?? ""));
  const cupons = await listarCupons();
  const c = cupons.find((x) => x.codigo === codigo);
  if (c) {
    c.ativo = !c.ativo;
    await salvarCupons(cupons);
  } else if (codigo === cupomDaCampanha2027().codigo) {
    // O cupom da campanha só entra no arquivo quando é pausado pela primeira vez.
    await salvarCupons([...cupons, { ...cupomDaCampanha2027(), ativo: false }]);
  }
  revalidatePath("/admin/cupons");
}

/** Excluir só apaga o cadastro; as vendas já feitas com ele continuam nos pedidos. */
export async function excluirCupom(formulario: FormData): Promise<void> {
  await exigirSessao();
  const codigo = normalizarCodigo(String(formulario.get("codigo") ?? ""));
  await salvarCupons((await listarCupons()).filter((x) => x.codigo !== codigo));
  revalidatePath("/admin/cupons");
}

/** Aprovar ou recusar uma avaliação de peça; a página da peça se refaz na hora. */
export async function moderarAvaliacaoDoPainel(formulario: FormData): Promise<void> {
  if (!sessaoValida((await cookies()).get(COOKIE_ADMIN)?.value)) redirect("/admin/avaliacoes");
  const decisao = String(formulario.get("decisao") ?? "");
  if (decisao !== "aprovada" && decisao !== "recusada") return;
  await moderarAvaliacao(String(formulario.get("id") ?? ""), decisao);
  revalidatePath("/admin/avaliacoes");
  revalidatePath("/loja/[categoria]/[produto]", "page");
}

// ---------------------------------------------------------------------------
// Novidades por e-mail (16/12/2026): teste, disparo e "marcar como antigas".
// ---------------------------------------------------------------------------

async function exigirSessaoNovidades(): Promise<void> {
  if (!sessaoValida((await cookies()).get(COOKIE_ADMIN)?.value)) redirect("/admin/novidades");
}

function idsDoFormulario(formulario: FormData): number[] {
  return [...new Set(formulario.getAll("peca").map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))];
}

async function pecasDoEnvio(ids: number[], base: string) {
  const { produtos } = await buscarCatalogo();
  const porId = new Map(produtos.filter((p) => p.idBling).map((p) => [p.idBling as number, p]));
  return ids
    .map((id) => porId.get(id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .map((p) => pecaParaEmail(p, base, precoExibido(p), fotoDoProduto(p)?.src));
}

const voltarNovidades = (aviso: string): never => redirect(`/admin/novidades?aviso=${encodeURIComponent(aviso)}`);

export async function testarNovidades(formulario: FormData): Promise<void> {
  await exigirSessaoNovidades();
  const ids = idsDoFormulario(formulario).slice(0, MAXIMO_DE_PECAS);
  if (!ids.length) voltarNovidades("Marque ao menos uma peça.");
  if (!emailConfigurado()) voltarNovidades("O e-mail do site está desligado (EMAIL_SMTP_USUARIO/EMAIL_SMTP_SENHA).");
  const base = urlPublica();
  const pecas = await pecasDoEnvio(ids, base);
  const destino = emailDaLoja();
  const ok = await enviarNovidades(base, { email: destino, nome: "Kambada" }, pecas, { teste: true }).catch(() => false);
  voltarNovidades(ok ? `Teste enviado para ${destino}. Confira antes de disparar.` : "O teste não saiu: confira o e-mail do site.");
}

export async function marcarNovidadesComoAntigas(formulario: FormData): Promise<void> {
  await exigirSessaoNovidades();
  const ids = idsDoFormulario(formulario);
  if (!ids.length) voltarNovidades("Marque as peças que não são novidade.");
  const estado = await lerEstadoNovidades();
  estado.anunciados = [...new Set([...estado.anunciados, ...ids])];
  await salvarEstadoNovidades(estado);
  voltarNovidades(`${ids.length} ${ids.length === 1 ? "peça saiu" : "peças saíram"} da lista de novidades, sem e-mail.`);
}

/**
 * Dispara para quem aceitou novidades. Com uma campanha pela metade (caiu no
 * meio), continua ela — as peças marcadas agora são ignoradas — sem repetir
 * ninguém: grava cada envio antes de seguir para o próximo.
 */
export async function dispararNovidades(formulario: FormData): Promise<void> {
  await exigirSessaoNovidades();
  if (formulario.get("confirmo") !== "on") voltarNovidades("Marque “Confirmo o envio” para disparar.");
  if (!emailConfigurado()) voltarNovidades("O e-mail do site está desligado (EMAIL_SMTP_USUARIO/EMAIL_SMTP_SENHA).");
  const estado = await lerEstadoNovidades();
  let campanha = campanhaAberta(estado);
  if (!campanha) {
    const ids = idsDoFormulario(formulario).slice(0, MAXIMO_DE_PECAS);
    if (!ids.length) voltarNovidades("Marque ao menos uma peça.");
    campanha = { id: new Date().toISOString(), criadaEm: new Date().toISOString(), produtos: ids, enviadosPara: [], falhas: 0 };
    estado.campanhas.push(campanha);
    await salvarEstadoNovidades(estado);
  }
  const base = urlPublica();
  const pecas = await pecasDoEnvio(campanha.produtos, base);
  if (!pecas.length) voltarNovidades("As peças desta campanha não estão mais no catálogo.");
  const ja = new Set(campanha.enviadosPara);
  const fila = (await listarContas()).filter((c) => recebeNovidades(c) && !ja.has(c.id));
  let enviados = 0;
  for (const conta of fila) {
    const ok = await enviarNovidades(base, { conta, email: conta.email, nome: conta.nome }, pecas).catch(() => false);
    // Marca mesmo na falha: repetir o disparo não pode virar e-mail em dobro para quem recebeu.
    campanha.enviadosPara.push(conta.id);
    if (ok) enviados += 1;
    else campanha.falhas += 1;
    await salvarEstadoNovidades(estado);
    await new Promise((r) => setTimeout(r, 400)); // folga para o SMTP não barrar como spam
  }
  campanha.concluidaEm = new Date().toISOString();
  estado.anunciados = [...new Set([...estado.anunciados, ...campanha.produtos])];
  await salvarEstadoNovidades(estado);
  voltarNovidades(
    `Novidades enviadas para ${enviados} ${enviados === 1 ? "cliente" : "clientes"}${campanha.falhas ? ` (${campanha.falhas} falharam)` : ""}.`,
  );
}

// ---------------------------------------------------------------------------
// Faixas de desconto (campanha "2027 de Kambada", 20/12/2026)
// ---------------------------------------------------------------------------

export type EstadoFaixas = { erro?: string; ok?: string; avisos?: string[] };

async function exigirSessaoFaixas(): Promise<void> {
  if (!sessaoValida((await cookies()).get(COOKIE_ADMIN)?.value)) redirect("/admin/faixas");
}

/** A vitrine (selo de desconto nas fotos) e o painel se refazem na hora. */
function refazerVitrine(): void {
  revalidatePath("/", "layout");
}

/** Carrega a planilha do Fred (aba "Produtos"): faixa sugerida/decidida e teto de cada peça. */
export async function carregarPlanilhaFaixas(_anterior: EstadoFaixas, formulario: FormData): Promise<EstadoFaixas> {
  await exigirSessaoFaixas();
  const arquivo = formulario.get("planilha");
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erro: "Escolha a planilha .xlsx do Fred." };
  if (arquivo.size > 5 * 1024 * 1024) return { erro: "Planilha grande demais (máx. 5 MB)." };
  let linhas;
  try {
    linhas = await lerPlanilhaDoFred(await arquivo.arrayBuffer());
  } catch (e) {
    return { erro: e instanceof Error ? e.message : "Não consegui ler a planilha." };
  }
  const [tabela, { produtos }] = await Promise.all([lerFaixas(), buscarCatalogo()]);
  const carga = montarCarga(
    linhas,
    produtos.filter((p) => !p.oculto),
    tabela.percentuais,
    Object.fromEntries(Object.entries(tabela.produtos).map(([id, p]) => [id, p.teto ?? null])),
  );
  await salvarFaixasEmDisco({ ...tabela, produtos: carga.produtos, origem: arquivo.name.slice(0, 120) });
  refazerVitrine();
  const avisos = [
    ...(carga.rebaixados.length ? [`Ficaram em FORA (passariam do teto): ${carga.rebaixados.join(", ")}.`] : []),
    ...(carga.semProdutoNoSite.length ? [`Na planilha, mas sem produto com o mesmo nome no site: ${carga.semProdutoNoSite.join(", ")}.`] : []),
    ...(carga.foraDaPlanilha.length ? [`No site, mas fora da planilha (ficam em FORA até você escolher a faixa): ${carga.foraDaPlanilha.join(", ")}.`] : []),
  ];
  return { ok: `${Object.keys(carga.produtos).length} produtos carregados da planilha.`, avisos };
}

/** Grava os percentuais das faixas e a faixa de cada produto (campos `faixa-<ID>`). */
export async function salvarTabelaFaixas(_anterior: EstadoFaixas, formulario: FormData): Promise<EstadoFaixas> {
  await exigirSessaoFaixas();
  const tabela = await lerFaixas();

  const percentuais = { ...tabela.percentuais };
  for (const f of ["QUEIMA", "LENTO", "GIRANDO"] as const) {
    const v = Number(formulario.get(`pct-${f}`));
    if (!Number.isInteger(v) || v < 1 || v > 60) return { erro: `${f}: um número inteiro entre 1% e 60%.` };
    percentuais[f] = v;
  }
  const nova = { ...tabela, percentuais, produtos: { ...tabela.produtos } };

  const { produtos } = await buscarCatalogo();
  const recusados: string[] = [];
  for (const p of produtos) {
    if (!p.idBling) continue;
    const bruto = formulario.get(`faixa-${p.idBling}`);
    if (bruto === null) continue;
    const faixa = String(bruto);
    if (!ehFaixa(faixa)) continue;
    const atual = nova.produtos[String(p.idBling)];
    const teto = atual?.teto ?? null;
    const problema = problemaDaFaixa(nova, faixa, teto);
    if (problema) {
      recusados.push(`${p.nome}: ${problema}`);
      continue;
    }
    nova.produtos[String(p.idBling)] = { faixa, teto, nome: p.nome };
  }
  // Mudar os percentuais pode fazer uma faixa já gravada passar do teto: essas peças caem para FORA.
  for (const [id, p] of Object.entries(nova.produtos)) {
    const problema = problemaDaFaixa(nova, p.faixa, p.teto);
    if (problema) {
      recusados.push(`${p.nome ?? id}: ${problema} (foi para FORA)`);
      nova.produtos[id] = { ...p, faixa: "FORA" };
    }
  }
  await salvarFaixasEmDisco(nova);
  refazerVitrine();
  return recusados.length
    ? { ok: "Faixas salvas, com exceções.", avisos: recusados }
    : { ok: "Faixas salvas. A vitrine já mostra o desconto novo." };
}
