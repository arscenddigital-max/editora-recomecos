// Cálculo de frete com o Melhor Envio.
"use strict";
const { env, ErroCliente, soDigitos } = require("./util");

function apiBase() {
  return env("MELHOR_ENVIO_AMBIENTE").toLowerCase() === "producao"
    ? "https://melhorenvio.com.br"
    : "https://sandbox.melhorenvio.com.br";
}

// Devolve as opções de frete: [{id, nome, empresa, logo, centavos, prazoDias}]
async function cotar(cepDestino, itens) {
  const token = env("MELHOR_ENVIO_TOKEN");
  const origem = soDigitos(env("MELHOR_ENVIO_CEP_ORIGEM"));
  if (!token || origem.length !== 8) throw new Error("Melhor Envio não configurado (MELHOR_ENVIO_TOKEN / MELHOR_ENVIO_CEP_ORIGEM).");
  const destino = soDigitos(cepDestino);
  if (destino.length !== 8) throw new ErroCliente("Informe um CEP válido, com 8 números.");

  const corpo = {
    from: { postal_code: origem },
    to: { postal_code: destino },
    products: itens.map(i => ({
      id: i.id,
      width: i.medidas.largura,
      height: i.medidas.altura,
      length: i.medidas.comprimento,
      weight: i.pesoGramas / 1000,
      insurance_value: i.precoCentavos / 100,
      quantity: i.qtd
    })),
    options: { receipt: false, own_hand: false }
  };

  const r = await fetch(`${apiBase()}/api/v2/me/shipment/calculate`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "User-Agent": `Editora Recomecos (${env("MELHOR_ENVIO_EMAIL") || "contato@editorarecomecos.com"})`
    },
    body: JSON.stringify(corpo)
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(`Melhor Envio ${r.status}: ${txt.slice(0, 300)}`);
  const lista = JSON.parse(txt);

  const opcoes = (Array.isArray(lista) ? lista : [])
    .filter(s => !s.error && (s.custom_price || s.price))
    .map(s => ({
      id: Number(s.id),
      nome: String(s.name || ""),
      empresa: String(s.company && s.company.name || ""),
      logo: String(s.company && s.company.picture || ""),
      centavos: Math.round(Number(s.custom_price || s.price) * 100),
      prazoDias: Number(s.custom_delivery_time || s.delivery_time) || null
    }))
    .filter(o => o.centavos > 0)
    .sort((a, b) => a.centavos - b.centavos);

  if (!opcoes.length) throw new ErroCliente("Não encontramos opções de entrega para este CEP. Confira o CEP ou fale conosco pelo WhatsApp.");
  return opcoes;
}

module.exports = { cotar };
