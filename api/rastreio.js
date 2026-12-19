// /api/rastreio — chamado automaticamente algumas vezes por dia (agendamento no Supabase).
// Procura pedidos cuja etiqueta já foi gerada no Melhor Envio e manda ao cliente
// o e-mail "Seu livro está a caminho" com o link de rastreio (uma vez por pedido).
"use strict";
const { env, json } = require("./_lib/util");
const { pedidosSemRastreio } = require("./_lib/supabase");
const { rastreios } = require("./_lib/melhorenvio");
const { avisarEnvio } = require("./_lib/email");

module.exports = async (req, res) => {
  const segredo = env("CRON_SECRET");
  const enviado = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!segredo || enviado !== segredo) return json(res, 401, { erro: "não autorizado" });
  try {
    const pedidos = await pedidosSemRastreio();
    if (!pedidos.length) return json(res, 200, { ok: true, verificados: 0, enviados: 0 });
    const codigos = await rastreios(pedidos.map(p => p.me_carrinho_id));
    let enviados = 0;
    for (const p of pedidos) {
      const codigo = codigos[p.me_carrinho_id];
      if (codigo && (await avisarEnvio(p, codigo))) enviados++;
    }
    json(res, 200, { ok: true, verificados: pedidos.length, enviados });
  } catch (err) {
    console.error("[rastreio]", err);
    json(res, 500, { erro: "falha ao consultar" });
  }
};
