// Acesso ao banco (Supabase) pela API REST, só do lado do servidor.
"use strict";
const { env, ErroInterno } = require("./util");

function cabecalhos(extra = {}) {
  const chave = env("SUPABASE_SECRET_KEY");
  const h = { apikey: chave, "Content-Type": "application/json", ...extra };
  // Chaves antigas (service_role) são JWT e também vão no Authorization.
  if (chave.startsWith("eyJ")) h.Authorization = `Bearer ${chave}`;
  return h;
}

function base() {
  // Usa só o endereço do projeto (https://xxxx.supabase.co), mesmo que a
  // variável tenha sido colada com um caminho a mais (ex.: /rest/v1/).
  let url = env("SUPABASE_URL").trim();
  try { url = new URL(url).origin; } catch { url = url.replace(/\/+$/, ""); }
  if (!url || !env("SUPABASE_SECRET_KEY")) throw new ErroInterno("BANCO-CONFIG", "SUPABASE_URL ou SUPABASE_SECRET_KEY vazia");
  return `${url}/rest/v1/pedidos`;
}

async function pedir(url, opcoes) {
  const r = await fetch(url, opcoes);
  const txt = await r.text();
  if (!r.ok) {
    const err = new ErroInterno(`BANCO-${r.status}`, txt.slice(0, 300));
    let host = "";
    try { host = new URL(url).host; } catch {}
    let j = null;
    try { j = JSON.parse(txt); } catch {}
    if (j && j.code === "PGRST205") err.motivo = `a tabela pedidos não existe no projeto do Supabase ${host}`;
    else if (j && (j.message || j.msg)) err.motivo = `${String(j.message || j.msg).slice(0, 160)} (projeto ${host})`;
    else if (r.status === 404) err.motivo = `o endereço ${host} não respondeu como um projeto do Supabase; confira SUPABASE_URL`;
    else if (r.status === 401 || r.status === 403) err.motivo = `chave SUPABASE_SECRET_KEY recusada pelo projeto ${host}`;
    throw err;
  }
  return txt ? JSON.parse(txt) : null;
}

async function criarPedido(dados) {
  const linhas = await pedir(`${base()}?select=*`, {
    method: "POST",
    headers: cabecalhos({ Prefer: "return=representation" }),
    body: JSON.stringify(dados)
  });
  return linhas[0];
}

async function atualizarPedido(id, dados) {
  const linhas = await pedir(`${base()}?id=eq.${encodeURIComponent(id)}&select=*`, {
    method: "PATCH",
    headers: cabecalhos({ Prefer: "return=representation" }),
    body: JSON.stringify({ ...dados, atualizado_em: new Date().toISOString() })
  });
  return linhas[0] || null;
}

async function buscarPedido(id) {
  const linhas = await pedir(`${base()}?id=eq.${encodeURIComponent(id)}&select=*`, { headers: cabecalhos() });
  return linhas[0] || null;
}

// Marca o pedido como "e-mail enviado" só se ainda não estiver marcado.
// Devolve o pedido se a marcação foi feita agora (evita e-mails duplicados).
async function reservarAviso(id) {
  const linhas = await pedir(`${base()}?id=eq.${encodeURIComponent(id)}&email_enviado_em=is.null&select=*`, {
    method: "PATCH",
    headers: cabecalhos({ Prefer: "return=representation" }),
    body: JSON.stringify({ email_enviado_em: new Date().toISOString() })
  });
  return linhas[0] || null;
}

async function liberarAviso(id) {
  await pedir(`${base()}?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: cabecalhos(),
    body: JSON.stringify({ email_enviado_em: null })
  });
}

// Pedidos pagos que estão no Melhor Envio e ainda não foram entregues.
async function pedidosEmAndamento(limite = 100) {
  const desde = new Date(Date.now() - 90 * 864e5).toISOString();
  const q = `status=eq.pago&me_carrinho_id=not.is.null&entregue_em=is.null&criado_em=gte.${desde}&order=criado_em.asc&limit=${limite}&select=*`;
  return (await pedir(`${base()}?${q}`, { headers: cabecalhos() })) || [];
}

// Pedidos de um cliente (pelo e-mail), mais recentes primeiro.
async function pedidosDoCliente(email) {
  const q = `cliente_email=eq.${encodeURIComponent(String(email).toLowerCase())}&status=in.(pago,aguardando_pagamento,estornado,cancelado)&order=criado_em.desc&limit=50&select=*`;
  return (await pedir(`${base()}?${q}`, { headers: cabecalhos() })) || [];
}

// Todos os pedidos (área da editora), mais recentes primeiro.
async function todosPedidos(limite = 300) {
  return (await pedir(`${base()}?order=criado_em.desc&limit=${limite}&select=*`, { headers: cabecalhos() })) || [];
}

// Marca o e-mail de rastreio como enviado, só se ainda não estiver marcado.
async function reservarRastreio(id, codigo) {
  const linhas = await pedir(`${base()}?id=eq.${encodeURIComponent(id)}&rastreio_email_em=is.null&select=*`, {
    method: "PATCH",
    headers: cabecalhos({ Prefer: "return=representation" }),
    body: JSON.stringify({ rastreio_codigo: codigo, rastreio_email_em: new Date().toISOString() })
  });
  return linhas[0] || null;
}

module.exports = { criarPedido, atualizarPedido, buscarPedido, reservarAviso, liberarAviso, pedidosEmAndamento, pedidosDoCliente, todosPedidos, reservarRastreio };
