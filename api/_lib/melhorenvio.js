// Cálculo de frete com o Melhor Envio.
"use strict";
const { env, ErroCliente, ErroInterno, soDigitos } = require("./util");

function apiBase() {
  return env("MELHOR_ENVIO_AMBIENTE").toLowerCase() === "producao"
    ? "https://melhorenvio.com.br"
    : "https://sandbox.melhorenvio.com.br";
}

// Devolve as opções de frete: [{id, nome, empresa, logo, centavos, prazoDias}]
async function cotar(cepDestino, itens) {
  const token = env("MELHOR_ENVIO_TOKEN");
  const origem = soDigitos(env("MELHOR_ENVIO_CEP_ORIGEM"));
  if (!token) throw new ErroInterno("FRETE-SEM-TOKEN", "variável MELHOR_ENVIO_TOKEN vazia");
  if (origem.length !== 8) throw new ErroInterno("FRETE-CEP-ORIGEM", `MELHOR_ENVIO_CEP_ORIGEM com ${origem.length} números (precisa de 8)`);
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

  let r;
  try {
    r = await fetch(`${apiBase()}/api/v2/me/shipment/calculate`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "User-Agent": `Editora Recomecos (${env("MELHOR_ENVIO_EMAIL") || "contato@editorarecomecos.com"})`
    },
    body: JSON.stringify(corpo)
    });
  } catch (e) {
    throw new ErroInterno("FRETE-CONEXAO", `sem resposta do Melhor Envio (${e.message})`);
  }
  const txt = await r.text();
  // 401 = token inválido ou de outro ambiente (token do Sandbox precisa de MELHOR_ENVIO_AMBIENTE=sandbox)
  if (!r.ok) {
    // Resumo do motivo (o Melhor Envio não devolve nada secreto aqui)
    let motivo = "";
    if (/cloudflare|just a moment|attention required|<!doctype|<html/i.test(txt)) motivo = "bloqueio do firewall do Melhor Envio";
    else {
      try {
        const j = JSON.parse(txt);
        const campos = j.errors ? Object.entries(j.errors).map(([k, v]) => `${k}: ${[].concat(v).join(" ")}`).join(" | ") : "";
        motivo = [j.message || j.error || "", campos].filter(Boolean).join(" — ");
      }
      catch { motivo = txt; }
    }
    motivo = String(motivo).replace(/\s+/g, " ").slice(0, 300);
    const e = new ErroInterno(`FRETE-ME${r.status}`, `${apiBase()} respondeu ${r.status}: ${txt.slice(0, 500)}`);
    e.motivo = motivo;
    throw e;
  }
  let lista;
  try { lista = JSON.parse(txt); } catch { throw new ErroInterno("FRETE-RESPOSTA", txt.slice(0, 200)); }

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
