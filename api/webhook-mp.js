// POST /api/webhook-mp — aviso automático do Mercado Pago quando um pagamento muda.
// Por segurança, o pagamento é sempre reconsultado no Mercado Pago antes de atualizar o pedido.
"use strict";
const { json, lerCorpo } = require("./_lib/util");
const { buscarPedido, atualizarPedido } = require("./_lib/supabase");
const mp = require("./_lib/mercadopago");
const { seFoiPago } = require("./_lib/email");

module.exports = async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    const corpo = await lerCorpo(req);
    const tipo = corpo.type || corpo.topic || url.searchParams.get("type") || url.searchParams.get("topic");
    const dataId = (corpo.data && corpo.data.id) || url.searchParams.get("data.id") || url.searchParams.get("id");
    if (tipo !== "payment" || !dataId) return json(res, 200, { ok: true, ignorado: true });
    if (!mp.assinaturaValida(req, dataId)) return json(res, 401, { erro: "assinatura inválida" });

    const pg = await mp.buscarPagamento(dataId);
    const pedidoId = pg.external_reference;
    if (!pedidoId) return json(res, 200, { ok: true });
    const p = await buscarPedido(pedidoId);
    if (!p) return json(res, 200, { ok: true });
    // Um pedido pode ter tido tentativas anteriores; só atualiza pelo pagamento atual ou se for aprovação.
    if (p.mp_payment_id && p.mp_payment_id !== String(pg.id) && pg.status !== "approved") return json(res, 200, { ok: true });
    const atualizado = await atualizarPedido(pedidoId, {
      status: mp.statusDoPedido(pg.status),
      mp_payment_id: String(pg.id),
      mp_status: pg.status,
      mp_status_detalhe: pg.status_detail
    });
    await seFoiPago(atualizado);
    json(res, 200, { ok: true });
  } catch (err) {
    console.error("[webhook-mp]", err);
    json(res, 500, { erro: "falha ao processar" });
  }
};
