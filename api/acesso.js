// POST /api/acesso  { email, area: "cliente" | "editora" }
// Manda por e-mail um link de acesso sem senha. A resposta é sempre a mesma,
// para não revelar quais e-mails têm pedidos.
"use strict";
const { json, lerCorpo, texto, emailValido, tratarErro, ErroCliente } = require("./_lib/util");
const { pedidosDoCliente } = require("./_lib/supabase");
const { EDITORA, linkCliente, linkEditora } = require("./_lib/acesso");
const { enviarLinkAcesso } = require("./_lib/email");

module.exports = async (req, res) => {
  if (req.method !== "POST") return json(res, 405, { erro: "Use POST." });
  try {
    const corpo = await lerCorpo(req);
    const email = texto(corpo.email, 120).toLowerCase();
    const area = corpo.area === "editora" ? "editora" : "cliente";
    if (!emailValido(email)) throw new ErroCliente("Informe um e-mail válido.");
    try {
      if (area === "editora") {
        if (email === EDITORA()) await enviarLinkAcesso(email, linkEditora(3), "editora");
      } else {
        const pedidos = await pedidosDoCliente(email);
        if (pedidos.length) await enviarLinkAcesso(email, linkCliente(email, 7), "cliente");
      }
    } catch (err) {
      console.error("[acesso]", err.message);
    }
    json(res, 200, { ok: true });
  } catch (err) {
    tratarErro(res, err, "acesso");
  }
};
