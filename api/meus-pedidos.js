// GET /api/meus-pedidos  (Authorization: Bearer <passe do link de acesso>)
"use strict";
const { json, tratarErro } = require("./_lib/util");
const { pedidosDoCliente } = require("./_lib/supabase");
const { passeDaRequisicao } = require("./_lib/acesso");
const { paraCliente } = require("./_lib/andamento");

module.exports = async (req, res) => {
  try {
    const email = passeDaRequisicao(req, "cliente");
    if (!email) return json(res, 401, { erro: "Seu link de acesso expirou. Peça um novo abaixo." });
    const pedidos = await pedidosDoCliente(email);
    json(res, 200, { email, pedidos: pedidos.map(paraCliente) });
  } catch (err) {
    tratarErro(res, err, "meus-pedidos");
  }
};
