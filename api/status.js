// GET /api/status?pedido=<id>  — a página de confirmação pergunta se o Pix/boleto já foi pago.
"use strict";
const { json, tratarErro } = require("./_lib/util");
const { buscarPedido, atualizarPedido } = require("./_lib/supabase");
const mp = require("./_lib/mercadopago");
const { seFoiPago } = require("./_lib/email");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

module.exports = async (req, res) => {
  try {
    const id = String((req.query && req.query.pedido) || new URL(req.url, "http://x").searchParams.get("pedido") || "");
    if (!UUID.test(id)) return json(res, 400, { erro: "Pedido inválido." });
    let p = await buscarPedido(id);
    if (!p) return json(res, 404, { erro: "Pedido não encontrado." });

    // Se ainda está aguardando, consulta o Mercado Pago (não depende só do aviso automático)
    if (p.status === "aguardando_pagamento" && p.mp_payment_id) {
      const pg = await mp.buscarPagamento(p.mp_payment_id);
      const novo = mp.statusDoPedido(pg.status);
      if (novo !== p.status || pg.status !== p.mp_status) {
        p = (await atualizarPedido(id, { status: novo, mp_status: pg.status, mp_status_detalhe: pg.status_detail })) || p;
        await seFoiPago(p);
      }
    }
    json(res, 200, { numero: p.numero, status: p.status, metodo: p.metodo_pagamento, total: Number(p.total) });
  } catch (err) {
    tratarErro(res, err, "status");
  }
};
