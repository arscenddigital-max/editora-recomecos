// E-mails da loja (Resend): confirmação para o cliente e aviso de venda para a editora.
// Só é disparado quando o pedido fica "pago", e uma única vez por pedido
// (a coluna email_enviado_em no Supabase garante isso).
"use strict";
const { env } = require("./util");
const { reservarAviso, liberarAviso, atualizarPedido, reservarRastreio } = require("./supabase");
const { adicionarAoCarrinho } = require("./melhorenvio");
const { montarItens } = require("./catalogo");
const { linkCliente, linkEditora } = require("./acesso");
const { linkRastreio } = require("./andamento");

const AVISO_PADRAO = "editorarecomecos@gmail.com";
const REMETENTE_PADRAO = "Editora Recomeços <pedidos@editorarecomecos.com>";
const NAVY = "#0b1d3a", OURO = "#b8893a", FUNDO = "#f8f4ec";

const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const reais = v => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const METODO = { pix: "Pix", cartao: "Cartão de crédito", boleto: "Boleto" };

function linhaEndereco(e = {}) {
  const cep = String(e.cep || "").replace(/^(\d{5})(\d{3})$/, "$1-$2");
  return `${esc(e.rua)}, ${esc(e.numero)}${e.complemento ? " – " + esc(e.complemento) : ""}<br>${esc(e.bairro)} · ${esc(e.cidade)}/${esc(e.uf)}<br>CEP ${esc(cep)}`;
}

function tabelaItens(p) {
  const itens = Array.isArray(p.itens) ? p.itens : [];
  const linhas = itens.map(i => `
    <tr>
      <td style="padding:10px 0;border-bottom:1px solid #eadfca;">${esc(i.titulo)}<br><span style="color:#7a6f5c;font-size:13px;">${esc(i.qtd)} × ${reais(i.preco)}</span></td>
      <td style="padding:10px 0;border-bottom:1px solid #eadfca;text-align:right;white-space:nowrap;">${reais(Number(i.preco) * Number(i.qtd))}</td>
    </tr>`).join("");
  const prazo = p.frete_prazo_dias ? ` · até ${esc(p.frete_prazo_dias)} dias úteis` : "";
  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;color:${NAVY};">
    ${linhas}
    <tr><td style="padding:10px 0 4px;color:#5b5446;">Subtotal</td><td style="padding:10px 0 4px;text-align:right;">${reais(p.subtotal)}</td></tr>
    <tr><td style="padding:4px 0;color:#5b5446;">Frete (${esc(p.frete_servico)}${prazo})</td><td style="padding:4px 0;text-align:right;">${reais(p.frete_valor)}</td></tr>
    <tr><td style="padding:10px 0;font-weight:bold;font-size:17px;">Total</td><td style="padding:10px 0;text-align:right;font-weight:bold;font-size:17px;">${reais(p.total)}</td></tr>
  </table>`;
}

function moldura(titulo, corpo) {
  return `<!doctype html><html><body style="margin:0;background:${FUNDO};font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${FUNDO};padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fffdf8;border:1px solid #eadfca;border-radius:14px;overflow:hidden;">
        <tr><td style="background:${NAVY};padding:20px 28px;color:#fff;font-family:Georgia,serif;font-size:20px;">Editora <span style="color:${OURO};">Recomeços</span></td></tr>
        <tr><td style="padding:28px;color:${NAVY};font-size:15px;line-height:1.55;">
          <h1 style="margin:0 0 14px;font-family:Georgia,serif;font-weight:normal;font-size:24px;">${titulo}</h1>
          ${corpo}
        </td></tr>
        <tr><td style="padding:16px 28px;border-top:1px solid #eadfca;color:#7a6f5c;font-size:12px;">Editora Recomeços · Transformando histórias em livros · <a href="https://www.editorarecomecos.com" style="color:${OURO};">editorarecomecos.com</a></td></tr>
      </table>
    </td></tr>
  </table></body></html>`;
}

const botao = (href, texto, cor = OURO) => `<a href="${href}" style="display:inline-block;background:${cor};color:#fff;text-decoration:none;padding:13px 26px;border-radius:999px;font-weight:bold;">${texto}</a>`;
const botaoClaro = (href, texto) => `<a href="${href}" style="display:inline-block;border:1px solid ${OURO};color:${NAVY};text-decoration:none;padding:11px 22px;border-radius:999px;font-weight:bold;">${texto}</a>`;

function emailCliente(p) {
  const primeiro = esc(String(p.cliente_nome || "").split(" ")[0]);
  return moldura(`Compra confirmada!`, `
    <p style="margin:0 0 16px;">Olá, ${primeiro}! Recebemos o pagamento da sua compra. Obrigado por comprar com a Editora Recomeços.</p>
    ${tabelaItens(p)}
    <p style="margin:18px 0 4px;font-weight:bold;">Entrega</p>
    <p style="margin:0 0 16px;color:#5b5446;">${linhaEndereco(p.endereco)}</p>
    <p style="margin:0 0 20px;">Assim que o livro for postado, enviaremos o código de rastreio. Você pode acompanhar tudo pela página do seu pedido.</p>
    <p style="margin:0 0 20px;">${botao(linkCliente(p.cliente_email), "Ver meu pedido")}</p>
    <p style="margin:0;color:#7a6f5c;font-size:13px;">Dúvidas? É só responder este e-mail.</p>`);
}

function emailEditora(p) {
  const tel = String(p.cliente_telefone || "");
  return moldura(`Nova venda · pedido nº ${esc(p.numero)}`, `
    <p style="margin:0 0 12px;">Pagamento aprovado via <b>${esc(METODO[p.metodo_pagamento] || p.metodo_pagamento)}</b>.</p>
    ${p.me_carrinho_id
      ? `<p style="margin:0 0 16px;padding:12px 14px;background:#eef7ef;border-radius:8px;">O envio (<b>${esc(p.frete_servico)}</b>) já está no <b>carrinho do Melhor Envio</b>, com destinatário e medidas preenchidos. Confira, pague e imprima a etiqueta: <a href="https://melhorenvio.com.br/carrinho" style="color:${OURO};">abrir o carrinho</a>.</p>`
      : `<p style="margin:0 0 16px;padding:12px 14px;background:#fdf0e6;border-radius:8px;">Não foi possível colocar o envio no carrinho do Melhor Envio${p.me_erro ? ` (${esc(p.me_erro)})` : ""}. Gere a etiqueta manualmente com o serviço <b>${esc(p.frete_servico)}</b>.</p>`}
    ${tabelaItens(p)}
    <p style="margin:18px 0 4px;font-weight:bold;">Cliente</p>
    <p style="margin:0 0 12px;color:#5b5446;">${esc(p.cliente_nome)}<br>CPF ${esc(p.cliente_cpf)}<br>${esc(p.cliente_email)}<br><a href="https://wa.me/55${esc(tel)}" style="color:${OURO};">${esc(tel)}</a> (WhatsApp)</p>
    <p style="margin:0 0 4px;font-weight:bold;">Endereço de entrega</p>
    <p style="margin:0 0 16px;color:#5b5446;">${esc(p.cliente_nome)}<br>${linhaEndereco(p.endereco)}</p>
    <p style="margin:0 0 18px;">${botaoClaro(linkEditora(), "Ver na área da editora")}</p>
    <p style="margin:0;color:#7a6f5c;font-size:13px;">Mercado Pago: pagamento ${esc(p.mp_payment_id)} · pedido ${esc(p.id)}</p>`);
}

// Coloca o envio no carrinho do Melhor Envio (uma vez só). Não paga a etiqueta.
async function colocarNoCarrinho(p) {
  if (p.me_carrinho_id) return;
  try {
    const itens = montarItens((p.itens || []).map(i => ({ id: i.id, qtd: i.qtd })));
    p.me_carrinho_id = await adicionarAoCarrinho(p, itens);
    p.me_erro = null;
  } catch (err) {
    console.error("[melhor-envio carrinho]", err.message);
    p.me_erro = String(err.message).slice(0, 300);
  }
  try { await atualizarPedido(p.id, { me_carrinho_id: p.me_carrinho_id || null, me_erro: p.me_erro }); }
  catch (err) { console.error("[melhor-envio carrinho] não salvou no pedido", err.message); }
}

async function enviar(msg) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify(msg)
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

// Chamado sempre que um pedido é atualizado; só age quando ele está "pago".
// Nunca lança erro: falha de e-mail não pode atrapalhar a compra.
async function seFoiPago(pedido) {
  try {
    if (!pedido || pedido.status !== "pago" || pedido.email_enviado_em) return;
    if (!env("RESEND_API_KEY")) return console.warn("[email] RESEND_API_KEY vazia; e-mails não enviados");
    const p = await reservarAviso(pedido.id); // só um processo consegue reservar
    if (!p) return;
    await colocarNoCarrinho(p);
    const remetente = env("EMAIL_REMETENTE") || REMETENTE_PADRAO;
    const aviso = (env("EMAIL_AVISO") || AVISO_PADRAO).split(",").map(s => s.trim()).filter(Boolean);
    const responder = env("EMAIL_RESPONDER_PARA") || aviso[0];
    const envios = await Promise.allSettled([
      enviar({ from: remetente, to: [p.cliente_email], reply_to: responder, subject: `Compra confirmada · Editora Recomeços`, html: emailCliente(p) }),
      enviar({ from: remetente, to: aviso, reply_to: p.cliente_email, subject: `Nova venda no site · pedido nº ${p.numero} · ${reais(p.total)}`, html: emailEditora(p) })
    ]);
    envios.forEach((e, i) => { if (e.status === "rejected") console.error(`[email] falha no e-mail ${i ? "da editora" : "do cliente"}:`, e.reason.message); });
    if (envios.every(e => e.status === "rejected")) await liberarAviso(p.id); // permite tentar de novo depois
  } catch (err) {
    console.error("[email]", err);
  }
}


function emailEnviado(p, codigo) {
  const primeiro = esc(String(p.cliente_nome || "").split(" ")[0]);
  const itens = (Array.isArray(p.itens) ? p.itens : []).map(i => esc(i.titulo)).join(", ");
  const prazo = p.frete_prazo_dias ? ` O prazo estimado é de até ${esc(p.frete_prazo_dias)} dias úteis.` : "";
  return moldura("Seu livro está a caminho!", `
    <p style="margin:0 0 16px;">Olá, ${primeiro}! Sua compra (${itens}) foi postada pelo <b>${esc(p.frete_servico)}</b>.${prazo}</p>
    <p style="margin:0 0 6px;color:#5b5446;">Código de rastreio</p>
    <p style="margin:0 0 20px;font-size:20px;letter-spacing:1px;font-weight:bold;">${esc(codigo)}</p>
    <p style="margin:0 0 22px;">${botao(linkRastreio(codigo), "Acompanhar entrega")}&nbsp; ${botaoClaro(linkCliente(p.cliente_email), "Ver meu pedido")}</p>
    <p style="margin:0 0 6px;font-weight:bold;">Endereço de entrega</p>
    <p style="margin:0 0 16px;color:#5b5446;">${linhaEndereco(p.endereco)}</p>
    <p style="margin:0;">O rastreio pode levar algumas horas para mostrar a primeira movimentação. Dúvidas? É só responder este e-mail.</p>`);
}

const responderPara = () => env("EMAIL_RESPONDER_PARA") || (env("EMAIL_AVISO") || AVISO_PADRAO).split(",")[0].trim();
const de = () => env("EMAIL_REMETENTE") || REMETENTE_PADRAO;

// Envia (de novo) os e-mails ao cliente, sem checar se já foram — usado pela área da editora.
const enviarCompraCliente = p => enviar({ from: de(), to: [p.cliente_email], reply_to: responderPara(), subject: "Compra confirmada · Editora Recomeços", html: emailCliente(p) });
const enviarRastreioCliente = (p, codigo) => enviar({ from: de(), to: [p.cliente_email], reply_to: responderPara(), subject: "Seu livro está a caminho · Editora Recomeços", html: emailEnviado(p, codigo) });

// E-mail com o link de acesso (Meus pedidos ou área da editora).
function enviarLinkAcesso(email, link, area) {
  const titulo = area === "editora" ? "Acesso à área da editora" : "Acesse seus pedidos";
  const texto = area === "editora"
    ? "Use o botão abaixo para entrar na área de pedidos da editora. O link vale por 3 dias."
    : "Use o botão abaixo para ver suas compras, o andamento da entrega e o rastreio. O link vale por 7 dias.";
  return enviar({
    from: de(), to: [email], reply_to: responderPara(),
    subject: `${titulo} · Editora Recomeços`,
    html: moldura(titulo, `<p style="margin:0 0 22px;">${texto}</p><p style="margin:0 0 22px;">${botao(link, area === "editora" ? "Entrar na área da editora" : "Ver meus pedidos")}</p><p style="margin:0;color:#7a6f5c;font-size:13px;">Se você não pediu este acesso, pode ignorar este e-mail.</p>`)
  });
}

// Envia "Seu livro está a caminho" uma única vez por pedido.
async function avisarEnvio(pedido, codigo) {
  const p = await reservarRastreio(pedido.id, codigo);
  if (!p) return false;
  try {
    await enviarRastreioCliente(p, codigo);
    return true;
  } catch (err) {
    console.error("[email rastreio]", err.message);
    await atualizarPedido(p.id, { rastreio_email_em: null }); // tenta de novo na próxima consulta
    return false;
  }
}

module.exports = { seFoiPago, emailCliente, emailEditora, emailEnviado, avisarEnvio, colocarNoCarrinho, enviarCompraCliente, enviarRastreioCliente, enviarLinkAcesso };
