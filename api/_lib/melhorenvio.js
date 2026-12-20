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

// Coloca o envio de um pedido pago no carrinho do Melhor Envio.
// NÃO paga nem gera a etiqueta: a editora confere e paga no painel do Melhor Envio.
async function adicionarAoCarrinho(pedido, itens) {
  const token = env("MELHOR_ENVIO_TOKEN");
  if (!token) throw new Error("MELHOR_ENVIO_TOKEN vazia");
  const rem = require("./remetente");
  const doc = soDigitos(env("MELHOR_ENVIO_DOCUMENTO"));
  const faltando = ["nome", "telefone", "rua", "numero", "bairro", "cidade", "uf"].filter(k => !String(rem[k] || "").trim());
  if (doc.length !== 11 && doc.length !== 14) faltando.push("MELHOR_ENVIO_DOCUMENTO");
  if (faltando.length) throw new Error(`dados do remetente incompletos (${faltando.join(", ")})`);

  const e = pedido.endereco || {};
  const from = {
    name: rem.nome, phone: soDigitos(rem.telefone), email: rem.email,
    address: rem.rua, number: rem.numero, complement: rem.complemento || "", district: rem.bairro,
    city: rem.cidade, state_abbr: rem.uf, country_id: "BR", postal_code: soDigitos(env("MELHOR_ENVIO_CEP_ORIGEM"))
  };
  if (doc.length === 14) from.company_document = doc; else from.document = doc;

  // Um único pacote: livros empilhados
  const volume = itens.reduce((v, i) => ({
    width: Math.max(v.width, i.medidas.largura),
    length: Math.max(v.length, i.medidas.comprimento),
    height: v.height + i.medidas.altura * i.qtd,
    weight: v.weight + (i.pesoGramas * i.qtd) / 1000
  }), { width: 0, length: 0, height: 0, weight: 0 });
  volume.height = Math.max(1, Math.round(volume.height));
  volume.weight = Math.round(volume.weight * 1000) / 1000;

  const valorProdutos = itens.reduce((t, i) => t + (i.precoCentavos * i.qtd) / 100, 0);
  const corpo = {
    service: Number(pedido.frete_servico_id),
    from,
    to: {
      name: pedido.cliente_nome, phone: soDigitos(pedido.cliente_telefone), email: pedido.cliente_email,
      document: soDigitos(pedido.cliente_cpf),
      address: e.rua, number: e.numero, complement: e.complemento || "", district: e.bairro,
      city: e.cidade, state_abbr: e.uf, country_id: "BR", postal_code: soDigitos(e.cep)
    },
    products: itens.map(i => ({ name: i.titulo, quantity: i.qtd, unitary_value: Math.max(0.01, i.precoCentavos / 100) })),
    volumes: [volume],
    options: {
      insurance_value: Math.max(0, Math.round(valorProdutos * 100) / 100),
      receipt: false, own_hand: false, reverse: false,
      non_commercial: true, // sem nota fiscal: vai com declaração de conteúdo
      platform: "Editora Recomeços",
      tags: [{ tag: `Pedido ${pedido.numero}`, url: "https://www.editorarecomecos.com" }]
    }
  };

  const r = await fetch(`${apiBase()}/api/v2/me/cart`, {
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
  let j = null;
  try { j = JSON.parse(txt); } catch {}
  if (!r.ok || !j || !j.id) {
    const campos = j && j.errors ? Object.entries(j.errors).map(([k, v]) => `${k}: ${[].concat(v).join(" ")}`).join(" | ") : "";
    const motivo = j ? [j.message || j.error || "", campos].filter(Boolean).join(" — ") : txt;
    throw new Error(`Melhor Envio ${r.status}: ${String(motivo).replace(/\s+/g, " ").slice(0, 250)}`);
  }
  return String(j.id);
}

// Consulta vários envios de uma vez: { idDoEnvio: { codigo, status } }
async function rastreios(ids) {
  const token = env("MELHOR_ENVIO_TOKEN");
  if (!token || !ids.length) return {};
  const r = await fetch(`${apiBase()}/api/v2/me/shipment/tracking`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "User-Agent": `Editora Recomecos (${env("MELHOR_ENVIO_EMAIL") || "contato@editorarecomecos.com"})`
    },
    body: JSON.stringify({ orders: ids })
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(`Melhor Envio ${r.status}: ${txt.replace(/\s+/g, " ").slice(0, 200)}`);
  let j = {};
  try { j = JSON.parse(txt); } catch {}
  const saida = {};
  for (const id of ids) {
    const o = (j && j[id]) || {};
    const status = String(o.status || "").toLowerCase();
    const codigo = !/cancel/.test(status) ? String(o.tracking || "").trim() : "";
    saida[id] = { codigo: codigo || null, status: status || null };
  }
  return saida;
}

module.exports = { cotar, adicionarAoCarrinho, rastreios };
