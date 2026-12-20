// /api/rastreio — chamado automaticamente a cada 2 horas (agendamento no Supabase).
// Para os pedidos pagos que estão no Melhor Envio: guarda o rastreio, marca
// "enviado"/"entregue" e manda ao cliente o e-mail "Seu livro está a caminho" (uma vez).
"use strict";
const { env, json } = require("./_lib/util");
const { pedidosEmAndamento, atualizarPedido } = require("./_lib/supabase");
const { rastreios } = require("./_lib/melhorenvio");
const { avisarEnvio } = require("./_lib/email");

module.exports = async (req, res) => {
  const segredo = env("CRON_SECRET");
  const enviado = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!segredo || enviado !== segredo) return json(res, 401, { erro: "não autorizado" });
  try {
    const pedidos = await pedidosEmAndamento();
    if (!pedidos.length) return json(res, 200, { ok: true, verificados: 0, enviados: 0, entregues: 0 });
    const info = await rastreios(pedidos.map(p => p.me_carrinho_id));
    let enviados = 0, entregues = 0;
    for (const p of pedidos) {
      const { codigo, status } = info[p.me_carrinho_id] || {};
      if (codigo && !p.rastreio_email_em && (await avisarEnvio(p, codigo))) enviados++;
      const mudancas = {};
      if (status && status !== p.me_status) mudancas.me_status = status;
      if (codigo && codigo !== p.rastreio_codigo) mudancas.rastreio_codigo = codigo;
      if (codigo && !p.enviado_em) mudancas.enviado_em = new Date().toISOString();
      if (status === "delivered" && !p.entregue_em) { mudancas.entregue_em = new Date().toISOString(); entregues++; }
      if (Object.keys(mudancas).length) await atualizarPedido(p.id, mudancas);
    }
    json(res, 200, { ok: true, verificados: pedidos.length, enviados, entregues });
  } catch (err) {
    console.error("[rastreio]", err);
    json(res, 500, { erro: "falha ao consultar" });
  }
};
