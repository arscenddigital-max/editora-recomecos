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
  const url = env("SUPABASE_URL").replace(/\/+$/, "");
  if (!url || !env("SUPABASE_SECRET_KEY")) throw new ErroInterno("BANCO-CONFIG", "SUPABASE_URL ou SUPABASE_SECRET_KEY vazia");
  return `${url}/rest/v1/pedidos`;
}

async function pedir(url, opcoes) {
  const r = await fetch(url, opcoes);
  const txt = await r.text();
  if (!r.ok) throw new ErroInterno(`BANCO-${r.status}`, txt.slice(0, 300));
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

module.exports = { criarPedido, atualizarPedido, buscarPedido };
