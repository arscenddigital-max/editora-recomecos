// Utilidades compartilhadas pelas funções do servidor (pasta api/).
// Arquivos e pastas que começam com "_" não viram endereços públicos na Vercel.
"use strict";

const env = nome => (process.env[nome] || "").trim();

function json(res, status, dados) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(dados));
}

// Erro com mensagem pronta para mostrar ao cliente.
class ErroCliente extends Error {
  constructor(mensagem, status = 400) { super(mensagem); this.status = status; this.publico = true; }
}

// Erro interno com um código curto (sem dados secretos) para facilitar o diagnóstico.
class ErroInterno extends Error {
  constructor(codigo, detalhe) { super(`${codigo}: ${detalhe}`); this.codigo = codigo; }
}

function tratarErro(res, err, contexto) {
  if (err && err.publico) return json(res, err.status, { erro: err.message });
  console.error(`[${contexto}]`, err);
  const codigo = (err && err.codigo) || "ERRO-INTERNO";
  const motivo = err && err.motivo ? ` Motivo: ${err.motivo}.` : "";
  return json(res, 500, { erro: `Não foi possível concluir agora (código ${codigo}).${motivo} Tente novamente em instantes ou fale conosco pelo WhatsApp.`, codigo });
}

async function lerCorpo(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch { return {}; } }
  const partes = [];
  for await (const p of req) partes.push(p);
  const txt = Buffer.concat(partes).toString("utf8");
  try { return txt ? JSON.parse(txt) : {}; } catch { return {}; }
}

const soDigitos = v => String(v ?? "").replace(/\D/g, "");
const texto = (v, max = 120) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);

function cpfValido(valor) {
  const c = soDigitos(valor);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  for (const t of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < t; i++) soma += Number(c[i]) * (t + 1 - i);
    const dig = ((soma * 10) % 11) % 10;
    if (dig !== Number(c[t])) return false;
  }
  return true;
}

const emailValido = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || ""));

// Endereço público do site (para o aviso automático do Mercado Pago).
function urlDoSite(req) {
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";
  const proto = req.headers["x-forwarded-proto"] || "https";
  return host ? `${proto}://${host}` : "";
}

const centavosParaReais = c => Math.round(c) / 100;

module.exports = { env, json, ErroCliente, ErroInterno, tratarErro, lerCorpo, soDigitos, texto, cpfValido, emailValido, urlDoSite, centavosParaReais };
