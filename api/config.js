// GET /api/config — dados públicos que a página de checkout precisa.
"use strict";
const { env, json } = require("./_lib/util");

module.exports = (req, res) => {
  json(res, 200, {
    mpPublicKey: env("MP_PUBLIC_KEY") || null,
    modoTeste: env("MP_ACCESS_TOKEN").startsWith("TEST-") || env("MELHOR_ENVIO_AMBIENTE").toLowerCase() !== "producao",
    pronto: {
      pagamento: Boolean(env("MP_PUBLIC_KEY") && env("MP_ACCESS_TOKEN")),
      frete: Boolean(env("MELHOR_ENVIO_TOKEN") && env("MELHOR_ENVIO_CEP_ORIGEM")),
      pedidos: Boolean(env("SUPABASE_URL") && env("SUPABASE_SECRET_KEY"))
    }
  });
};
