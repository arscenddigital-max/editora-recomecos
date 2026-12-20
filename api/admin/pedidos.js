// GET /api/admin/pedidos — lista de pedidos para a área da editora.
"use strict";
const { json, tratarErro } = require("../_lib/util");
const { todosPedidos } = require("../_lib/supabase");
const { passeDaRequisicao } = require("../_lib/acesso");
const { etapa, linkRastreio } = require("../_lib/andamento");

module.exports = async (req, res) => {
  try {
    if (!passeDaRequisicao(req, "editora")) return json(res, 401, { erro: "Seu acesso expirou. Peça um novo link." });
    const pedidos = (await todosPedidos()).map(p => ({
      ...p,
      etapa: etapa(p),
      rastreio_link: p.rastreio_codigo ? linkRastreio(p.rastreio_codigo) : null
    }));
    json(res, 200, { pedidos });
  } catch (err) {
    tratarErro(res, err, "admin-pedidos");
  }
};
