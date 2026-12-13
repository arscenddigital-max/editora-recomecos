// Pagamentos com o Mercado Pago (Checkout Transparente / Payment Brick).
"use strict";
const crypto = require("crypto");
const { env, ErroInterno } = require("./util");

const API = "https://api.mercadopago.com";

function token() {
  const t = env("MP_ACCESS_TOKEN");
  if (!t) throw new ErroInterno("PAGAMENTO-CONFIG", "MP_ACCESS_TOKEN vazia");
  return t;
}

async function criarPagamento(corpo, chaveIdempotencia) {
  const r = await fetch(`${API}/v1/payments`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token()}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": chaveIdempotencia
    },
    body: JSON.stringify(corpo)
  });
  const dados = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, dados };
}

async function buscarPagamento(id) {
  const r = await fetch(`${API}/v1/payments/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${token()}` }
  });
  if (!r.ok) throw new Error(`Mercado Pago ${r.status} ao consultar pagamento ${id}`);
  return r.json();
}

// Status do Mercado Pago -> status do pedido na editora
function statusDoPedido(mpStatus) {
  switch (mpStatus) {
    case "approved": return "pago";
    case "authorized":
    case "pending":
    case "in_process":
    case "in_mediation": return "aguardando_pagamento";
    case "rejected": return "recusado";
    case "cancelled": return "cancelado";
    case "refunded":
    case "charged_back": return "estornado";
    default: return "aguardando_pagamento";
  }
}

// Confere a assinatura do aviso (webhook), quando MP_WEBHOOK_SECRET estiver configurado.
function assinaturaValida(req, dataId) {
  const segredo = env("MP_WEBHOOK_SECRET");
  if (!segredo) return true; // sem segredo: o pagamento é sempre reconsultado no Mercado Pago
  const sig = String(req.headers["x-signature"] || "");
  const reqId = String(req.headers["x-request-id"] || "");
  const partes = Object.fromEntries(sig.split(",").map(p => p.trim().split("=")));
  if (!partes.ts || !partes.v1) return false;
  const manifesto = `id:${String(dataId).toLowerCase()};request-id:${reqId};ts:${partes.ts};`;
  const esperado = crypto.createHmac("sha256", segredo).update(manifesto).digest("hex");
  try { return crypto.timingSafeEqual(Buffer.from(esperado), Buffer.from(partes.v1)); } catch { return false; }
}

// Mensagens amigáveis para recusas de cartão
const MOTIVOS = {
  cc_rejected_bad_filled_card_number: "Confira o número do cartão.",
  cc_rejected_bad_filled_date: "Confira a data de validade do cartão.",
  cc_rejected_bad_filled_security_code: "Confira o código de segurança (CVV).",
  cc_rejected_bad_filled_other: "Confira os dados do cartão.",
  cc_rejected_insufficient_amount: "O cartão não tem limite suficiente.",
  cc_rejected_call_for_authorize: "O banco pediu para você autorizar o pagamento. Ligue para o banco e tente de novo.",
  cc_rejected_card_disabled: "O cartão não está ativo. Fale com o banco ou use outro cartão.",
  cc_rejected_duplicated_payment: "Já existe um pagamento igual a este. Se precisar pagar de novo, use outro cartão ou forma de pagamento.",
  cc_rejected_high_risk: "O pagamento foi recusado por segurança. Tente outra forma de pagamento, como o Pix.",
  cc_rejected_max_attempts: "Você atingiu o limite de tentativas. Use outro cartão ou o Pix.",
  cc_rejected_blacklist: "Não foi possível processar este cartão. Use outra forma de pagamento.",
  cc_rejected_other_reason: "O banco recusou o pagamento. Tente outro cartão ou o Pix."
};
const motivoRecusa = d => MOTIVOS[d] || "O pagamento não foi aprovado. Tente outro cartão ou pague com Pix.";

module.exports = { criarPagamento, buscarPagamento, statusDoPedido, assinaturaValida, motivoRecusa };
