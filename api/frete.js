// POST /api/frete  { cep, itens: [{id, qtd}] }  ->  { opcoes, subtotal }
"use strict";
const { json, tratarErro, lerCorpo } = require("./_lib/util");
const { montarItens, subtotalCentavos } = require("./_lib/catalogo");
const { cotar } = require("./_lib/melhorenvio");

module.exports = async (req, res) => {
  if (req.method !== "POST") return json(res, 405, { erro: "Use POST." });
  try {
    const corpo = await lerCorpo(req);
    const itens = montarItens(corpo.itens);
    const opcoes = await cotar(corpo.cep, itens);
    json(res, 200, { opcoes, subtotalCentavos: subtotalCentavos(itens) });
  } catch (err) {
    tratarErro(res, err, "frete");
  }
};
