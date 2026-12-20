// POST /api/admin/acao  { id, acao, codigo? } — ações da área da editora.
//   melhor-envio : tenta de novo colocar o envio no carrinho do Melhor Envio (não paga a etiqueta)
//   email-compra : reenvia ao cliente o e-mail "Compra confirmada"
//   rastreio     : informa o código de rastreio (etiqueta feita à mão) e avisa o cliente
//   entregue     : marca o pedido como entregue
"use strict";
const { json, lerCorpo, texto, tratarErro, ErroCliente } = require("../_lib/util");
const { buscarPedido, atualizarPedido } = require("../_lib/supabase");
const { passeDaRequisicao } = require("../_lib/acesso");
const { colocarNoCarrinho, enviarCompraCliente, enviarRastreioCliente } = require("../_lib/email");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

module.exports = async (req, res) => {
  if (req.method !== "POST") return json(res, 405, { erro: "Use POST." });
  try {
    if (!passeDaRequisicao(req, "editora")) return json(res, 401, { erro: "Seu acesso expirou. Peça um novo link." });
    const corpo = await lerCorpo(req);
    const id = String(corpo.id || "");
    if (!UUID.test(id)) throw new ErroCliente("Pedido inválido.");
    let p = await buscarPedido(id);
    if (!p) throw new ErroCliente("Pedido não encontrado.", 404);
    if (p.status !== "pago") throw new ErroCliente("Essa ação só vale para pedidos pagos.");
    const agora = new Date().toISOString();

    switch (corpo.acao) {
      case "melhor-envio": {
        if (p.me_carrinho_id) throw new ErroCliente("Este envio já está no Melhor Envio.");
        await colocarNoCarrinho(p);
        if (!p.me_carrinho_id) throw new ErroCliente(`Não foi possível: ${p.me_erro || "erro desconhecido"}`);
        return json(res, 200, { ok: true, mensagem: "Envio colocado no carrinho do Melhor Envio." });
      }
      case "email-compra": {
        await enviarCompraCliente(p);
        return json(res, 200, { ok: true, mensagem: `E-mail reenviado para ${p.cliente_email}.` });
      }
      case "rastreio": {
        const codigo = texto(corpo.codigo, 40).toUpperCase().replace(/\s+/g, "");
        if (codigo.length < 8) throw new ErroCliente("Informe o código de rastreio completo.");
        p = await atualizarPedido(id, { rastreio_codigo: codigo, enviado_em: p.enviado_em || agora });
        await enviarRastreioCliente(p, codigo);
        await atualizarPedido(id, { rastreio_email_em: agora });
        return json(res, 200, { ok: true, mensagem: `Rastreio salvo e enviado para ${p.cliente_email}.` });
      }
      case "entregue": {
        await atualizarPedido(id, { entregue_em: p.entregue_em || agora });
        return json(res, 200, { ok: true, mensagem: "Pedido marcado como entregue." });
      }
      default:
        throw new ErroCliente("Ação desconhecida.");
    }
  } catch (err) {
    tratarErro(res, err, "admin-acao");
  }
};
